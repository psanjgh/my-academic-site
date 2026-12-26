/**
 * Pure type protocol for the dedicated Vite ES Web Worker executing
 * `skyrmionVariational.ts` (`src/utils/calculator/skyrmionWorkerProtocol.ts`).
 *
 * Uses `import type` exclusively so zero solver or Bessel quadrature runtime
 * bytes ever enter the main-thread JavaScript bundle.
 */

import type {
    RadialProfileSample,
    SkyrmionInputSI,
    SkyrmionSolverResult,
} from '../micromag/skyrmionVariational.ts';

export interface SkyrmionWorkerSolveRequest {
    readonly type: 'solve';
    readonly requestId: number;
    readonly input: SkyrmionInputSI;
    /** Number of radial samples pre-computed per converged branch (default `160`). */
    readonly radialSamplePoints?: number;
}

export type SkyrmionWorkerRequest = SkyrmionWorkerSolveRequest;

export interface SkyrmionWorkerSuccessResponse {
    readonly type: 'result';
    readonly requestId: number;
    readonly result: SkyrmionSolverResult;
    /**
     * Pre-sampled radial spin profiles `m_z(r), m_r(r), m_phi(r)` indexed 1:1 with
     * `result.minima[i]`, computed inside the Web Worker so switching bistable branches
     * (`dmi-small` <-> `dipolar-large`) updates SVG plots in `0 ms` without importing
     * `skyrmionVariational.ts` on the main thread.
     */
    readonly branchProfiles: readonly (readonly RadialProfileSample[])[];
    /** Index of `result.primary` within `result.minima` (`-1` when `minima` is empty). */
    readonly primaryBranchIndex: number;
}

export interface SkyrmionWorkerErrorResponse {
    readonly type: 'error';
    readonly requestId: number;
    readonly message: string;
}

export type SkyrmionWorkerResponse =
    | SkyrmionWorkerSuccessResponse
    | SkyrmionWorkerErrorResponse;
