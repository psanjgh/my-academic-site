/**
 * Dedicated Vite ES Web Worker (`src/utils/calculator/skyrmion.worker.ts`).
 *
 * Exclusively owns runtime execution of `skyrmionVariational.ts` (and transitively
 * `bessel.ts`) off the main thread. Pre-samples `sampleRadialProfile` for every
 * converged equilibrium branch in `result.minima` before posting the message back
 * so bistable branch switching on the main thread requires zero solver imports.
 */

import {
    sampleRadialProfile,
    solveSkyrmionVariational,
    type RadialProfileSample,
} from '../micromag/skyrmionVariational.ts';
import type {
    SkyrmionWorkerRequest,
    SkyrmionWorkerResponse,
} from './skyrmionWorkerProtocol.ts';

const DEFAULT_RADIAL_SAMPLE_POINTS = 160;

/**
 * Pure request handler for unit verification and DedicatedWorkerGlobalScope dispatch.
 */
export function processSkyrmionWorkerRequest(
    request: SkyrmionWorkerRequest,
): SkyrmionWorkerResponse {
    const requestId =
        typeof request?.requestId === 'number' && Number.isSafeInteger(request.requestId)
            ? request.requestId
            : -1;

    if (!request || request.type !== 'solve' || !request.input) {
        return {
            type: 'error',
            requestId,
            message: 'Malformed skyrmion worker request payload.',
        };
    }

    try {
        const sampleCountRaw = request.radialSamplePoints ?? DEFAULT_RADIAL_SAMPLE_POINTS;
        const sampleCount =
            typeof sampleCountRaw === 'number' &&
            Number.isFinite(sampleCountRaw) &&
            sampleCountRaw >= 2 &&
            sampleCountRaw <= 4096
                ? Math.floor(sampleCountRaw)
                : DEFAULT_RADIAL_SAMPLE_POINTS;

        const result = solveSkyrmionVariational(request.input);
        const polarity = request.input.polarity;

        let primaryBranchIndex = -1;
        const branchProfiles: RadialProfileSample[][] = new Array<RadialProfileSample[]>(
            result.minima.length,
        );

        for (let i = 0; i < result.minima.length; i++) {
            const branch = result.minima[i]!;
            if (
                result.primary !== null &&
                primaryBranchIndex === -1 &&
                branch.branchKind === result.primary.branchKind &&
                branch.R_Sk === result.primary.R_Sk &&
                branch.w === result.primary.w
            ) {
                primaryBranchIndex = i;
            }
            if (
                i === primaryBranchIndex &&
                sampleCount === DEFAULT_RADIAL_SAMPLE_POINTS &&
                result.radialProfile.length === DEFAULT_RADIAL_SAMPLE_POINTS
            ) {
                branchProfiles[i] = result.radialProfile;
            } else {
                branchProfiles[i] = sampleRadialProfile(
                    branch.c,
                    branch.w,
                    branch.gamma_h,
                    polarity,
                    sampleCount,
                );
            }
        }

        if (primaryBranchIndex === -1 && result.minima.length > 0) {
            primaryBranchIndex = 0;
        }

        return {
            type: 'result',
            requestId,
            result,
            branchProfiles,
            primaryBranchIndex,
        };
    } catch (err) {
        return {
            type: 'error',
            requestId,
            message: err instanceof Error ? err.message : 'Unexpected skyrmion worker failure.',
        };
    }
}

interface WorkerGlobalLike {
    postMessage(message: SkyrmionWorkerResponse): void;
    addEventListener(
        type: 'message',
        listener: (ev: MessageEvent<SkyrmionWorkerRequest>) => void,
    ): void;
}

// Attach message listener strictly when running inside a Dedicated Web Worker scope
if (
    typeof self !== 'undefined' &&
    typeof document === 'undefined' &&
    typeof (self as unknown as WorkerGlobalLike).postMessage === 'function' &&
    typeof (self as unknown as WorkerGlobalLike).addEventListener === 'function'
) {
    const workerScope = self as unknown as WorkerGlobalLike;
    workerScope.addEventListener('message', (ev: MessageEvent<SkyrmionWorkerRequest>) => {
        const response = processSkyrmionWorkerRequest(ev.data);
        workerScope.postMessage(response);
    });
}
