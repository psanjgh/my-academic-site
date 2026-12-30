/**
 * SSR-Safe Skyrmion Variational Web Worker Client (`src/utils/calculator/skyrmionWorkerClient.ts`).
 *
 * Capabilities:
 * - Spawns `new Worker(new URL('./skyrmion.worker.ts', import.meta.url), { type: 'module' })`
 *   lazily on demand (zero top-level `Worker` / `document` / `window` globals during SSR,
 *   and never inline data-URI worker imports).
 * - Monotonic `requestId` guard ignoring stale responses.
 * - Real mid-solve cancellation via `worker.terminate()` (stopping busy quadrature immediately)
 *   paired with transparent lazy respawn on the next `solve()` call.
 * - Automatic `astro:before-swap` failsafe disposal for `<ClientRouter />` View Transitions.
 * - Reactive `@preact/signals-core` state exposing pre-sampled per-branch radial profiles so
 *   switching bistable equilibria (`dmi-small` <-> `dipolar-large`) updates plots in `0 ms`
 *   without ever importing `skyrmionVariational.ts` on the main thread.
 */

import { batch, computed, signal, type ReadonlySignal } from '@preact/signals-core';
import type {
    RadialProfileSample,
    SkyrmionBranchSolution,
    SkyrmionInputSI,
    SkyrmionMx3Advisor,
    SkyrmionSolverResult,
} from '../micromag/skyrmionVariational.ts';
import type {
    SkyrmionWorkerRequest,
    SkyrmionWorkerResponse,
    SkyrmionWorkerSuccessResponse,
} from './skyrmionWorkerProtocol.ts';

export type SkyrmionClientStatus = 'idle' | 'solving' | 'ready' | 'cancelled' | 'error';

export type SkyrmionSolveOutcome =
    | {
          readonly ok: true;
          readonly cancelled: false;
          readonly requestId: number;
          readonly response: SkyrmionWorkerSuccessResponse;
      }
    | {
          readonly ok: false;
          readonly cancelled: true;
          readonly requestId: number;
      }
    | {
          readonly ok: false;
          readonly cancelled: false;
          readonly requestId: number;
          readonly error: string;
      };

/** Minimal structural Web Worker contract allowing deterministic injection in Node unit tests. */
export interface WorkerPortLike {
    postMessage(message: SkyrmionWorkerRequest): void;
    terminate(): void;
    onmessage: ((ev: { data: SkyrmionWorkerResponse }) => void) | null;
    onerror: ((ev: { message?: string }) => void) | null;
}

export interface CreateSkyrmionWorkerClientOptions {
    /** Optional custom worker factory for headless Node unit tests. */
    readonly workerFactory?: () => WorkerPortLike;
    /** Optional event-target stub for `astro:before-swap` registration tests. */
    readonly swapEventTarget?: {
        addEventListener(type: string, listener: () => void): void;
        removeEventListener(type: string, listener: () => void): void;
    } | null;
}

export interface SkyrmionWorkerClient {
    readonly status: ReadonlySignal<SkyrmionClientStatus>;
    readonly activeRequestId: ReadonlySignal<number>;
    readonly lastResponse: ReadonlySignal<SkyrmionWorkerSuccessResponse | null>;
    readonly result: ReadonlySignal<SkyrmionSolverResult | null>;
    readonly selectedBranchIndex: ReadonlySignal<number>;
    readonly activeBranch: ReadonlySignal<SkyrmionBranchSolution | null>;
    readonly activeRadialProfile: ReadonlySignal<readonly RadialProfileSample[]>;
    readonly activeMx3Advisor: ReadonlySignal<SkyrmionMx3Advisor | null>;
    readonly errorMessage: ReadonlySignal<string | null>;
    solve(input: SkyrmionInputSI, options?: { radialSamplePoints?: number }): Promise<SkyrmionSolveOutcome>;
    /** Switches active converged branch (`0 .. minima.length - 1`) synchronously in `0 ms`. */
    selectBranch(branchIndex: number): void;
    /** Terminates any in-flight worker computation immediately while keeping committed plots intact. */
    cancel(): void;
    /** Terminates worker and unregisters `astro:before-swap` listeners. */
    dispose(): void;
}

function defaultSpawnViteModuleWorker(): WorkerPortLike {
    if (typeof Worker === 'undefined') {
        throw new Error('Web Worker API is unavailable in the current runtime environment.');
    }
    return new Worker(new URL('./skyrmion.worker.ts', import.meta.url), {
        type: 'module',
    }) as unknown as WorkerPortLike;
}

const EMPTY_RADIAL_PROFILE: readonly RadialProfileSample[] = Object.freeze([]);

export function createSkyrmionWorkerClient(
    options?: CreateSkyrmionWorkerClientOptions,
): SkyrmionWorkerClient {
    const spawnWorker = options?.workerFactory ?? defaultSpawnViteModuleWorker;

    const statusSig = signal<SkyrmionClientStatus>('idle');
    const requestIdSig = signal<number>(0);
    const responseSig = signal<SkyrmionWorkerSuccessResponse | null>(null);
    const branchIdxSig = signal<number>(-1);
    const errorSig = signal<string | null>(null);

    const resultSig = computed<SkyrmionSolverResult | null>(
        () => responseSig.value?.result ?? null,
    );

    const activeBranchSig = computed<SkyrmionBranchSolution | null>(() => {
        const resp = responseSig.value;
        const idx = branchIdxSig.value;
        if (!resp || idx < 0 || idx >= resp.result.minima.length) {
            return null;
        }
        return resp.result.minima[idx] ?? null;
    });

    const activeRadialProfileSig = computed<readonly RadialProfileSample[]>(() => {
        const resp = responseSig.value;
        const idx = branchIdxSig.value;
        if (!resp || idx < 0 || idx >= resp.branchProfiles.length) {
            return EMPTY_RADIAL_PROFILE;
        }
        return resp.branchProfiles[idx] ?? EMPTY_RADIAL_PROFILE;
    });

    const activeMx3AdvisorSig = computed<SkyrmionMx3Advisor | null>(
        () => activeBranchSig.value?.mx3Advisor ?? null,
    );

    let workerInstance: WorkerPortLike | null = null;
    let monotonicSeq = 0;
    let inFlightRequestId: number | null = null;
    let inFlightResolve: ((outcome: SkyrmionSolveOutcome) => void) | null = null;
    let swapTargetBound = false;

    const resolveSwapTarget = () => {
        if (options?.swapEventTarget !== undefined) {
            return options.swapEventTarget;
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            return document;
        }
        return null;
    };

    const terminateWorkerOnly = (): void => {
        if (workerInstance !== null) {
            const w = workerInstance;
            workerInstance = null;
            w.onmessage = null;
            w.onerror = null;
            w.terminate();
        }
    };

    const cancelInFlightInternal = (nextStatus: SkyrmionClientStatus): void => {
        const pendingResolve = inFlightResolve;
        const pendingId = inFlightRequestId;
        inFlightResolve = null;
        inFlightRequestId = null;
        terminateWorkerOnly();
        statusSig.value = nextStatus;
        if (pendingResolve !== null && pendingId !== null) {
            pendingResolve({
                ok: false,
                cancelled: true,
                requestId: pendingId,
            });
        }
    };

    const onBeforeSwap = (): void => {
        dispose();
    };

    const ensureSwapFailsafeBound = (): void => {
        if (swapTargetBound) {
            return;
        }
        const target = resolveSwapTarget();
        if (target !== null) {
            target.addEventListener('astro:before-swap', onBeforeSwap);
            swapTargetBound = true;
        }
    };

    const ensureWorker = (): WorkerPortLike => {
        if (workerInstance !== null) {
            return workerInstance;
        }
        ensureSwapFailsafeBound();
        const w = spawnWorker();
        w.onmessage = (ev: { data: SkyrmionWorkerResponse }) => {
            const msg = ev.data;
            if (!msg || msg.requestId !== inFlightRequestId) {
                // Strictly ignore stale or out-of-order requestIds
                return;
            }
            const resolver = inFlightResolve;
            inFlightResolve = null;
            inFlightRequestId = null;

            if (msg.type === 'result') {
                batch(() => {
                    responseSig.value = msg;
                    branchIdxSig.value = msg.primaryBranchIndex;
                    errorSig.value = null;
                    statusSig.value = 'ready';
                });
                resolver?.({
                    ok: true,
                    cancelled: false,
                    requestId: msg.requestId,
                    response: msg,
                });
            } else {
                const errText = msg.message || 'Skyrmion variational solver returned an error.';
                batch(() => {
                    errorSig.value = errText;
                    statusSig.value = 'error';
                });
                resolver?.({
                    ok: false,
                    cancelled: false,
                    requestId: msg.requestId,
                    error: errText,
                });
            }
        };

        w.onerror = (ev: { message?: string }) => {
            const failedId = inFlightRequestId;
            const resolver = inFlightResolve;
            inFlightResolve = null;
            inFlightRequestId = null;
            terminateWorkerOnly();
            const errText = ev?.message || 'Unhandled exception inside skyrmion variational solver.';
            batch(() => {
                errorSig.value = errText;
                statusSig.value = 'error';
            });
            if (resolver !== null && failedId !== null) {
                resolver({
                    ok: false,
                    cancelled: false,
                    requestId: failedId,
                    error: errText,
                });
            }
        };

        workerInstance = w;
        return w;
    };

    function cancel(): void {
        if (inFlightRequestId !== null || workerInstance !== null) {
            cancelInFlightInternal('cancelled');
        }
    }

    function dispose(): void {
        if (inFlightRequestId !== null) {
            cancelInFlightInternal('cancelled');
        } else {
            terminateWorkerOnly();
        }
        if (swapTargetBound) {
            const target = resolveSwapTarget();
            target?.removeEventListener('astro:before-swap', onBeforeSwap);
            swapTargetBound = false;
        }
    }

    return {
        status: statusSig,
        activeRequestId: requestIdSig,
        lastResponse: responseSig,
        result: resultSig,
        selectedBranchIndex: branchIdxSig,
        activeBranch: activeBranchSig,
        activeRadialProfile: activeRadialProfileSig,
        activeMx3Advisor: activeMx3AdvisorSig,
        errorMessage: errorSig,

        solve(
            input: SkyrmionInputSI,
            solveOptions?: { radialSamplePoints?: number },
        ): Promise<SkyrmionSolveOutcome> {
            // If an earlier solve is still running in the worker thread, terminate it immediately
            // so zero CPU cycles are wasted finishing an obsolete quadrature scan.
            if (inFlightRequestId !== null) {
                cancelInFlightInternal('solving');
            }

            const requestId = ++monotonicSeq;
            batch(() => {
                requestIdSig.value = requestId;
                errorSig.value = null;
                statusSig.value = 'solving';
            });

            let worker: WorkerPortLike;
            try {
                worker = ensureWorker();
            } catch (err) {
                const msg = err instanceof Error ? err.message : 'Failed to initialize skyrmion variational solver.';
                batch(() => {
                    errorSig.value = msg;
                    statusSig.value = 'error';
                });
                return Promise.resolve({
                    ok: false,
                    cancelled: false,
                    requestId,
                    error: msg,
                });
            }

            return new Promise<SkyrmionSolveOutcome>((resolve) => {
                inFlightRequestId = requestId;
                inFlightResolve = resolve;
                const payload: SkyrmionWorkerRequest =
                    solveOptions?.radialSamplePoints !== undefined
                        ? {
                              type: 'solve',
                              requestId,
                              input,
                              radialSamplePoints: solveOptions.radialSamplePoints,
                          }
                        : {
                              type: 'solve',
                              requestId,
                              input,
                          };
                worker.postMessage(payload);
            });
        },

        selectBranch(branchIndex: number): void {
            const resp = responseSig.value;
            if (!resp || !Number.isSafeInteger(branchIndex)) {
                return;
            }
            if (branchIndex >= 0 && branchIndex < resp.result.minima.length) {
                branchIdxSig.value = branchIndex;
            }
        },

        cancel,
        dispose,
    };
}
