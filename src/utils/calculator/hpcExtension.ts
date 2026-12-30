/**
 * Reserved Architecture-Only HPC Throughput & GPU Working-Set Extension Contract
 * (`src/utils/calculator/hpcExtension.ts`).
 *
 * Designed from read-only architectural analysis of `zenith-mumax-hip` and upstream
 * `mumax3-hip` (`mag/demagkernel.go`, `engine/run.go`, `engine/temperature.go`) so
 * future empirical HPC step-time / throughput (`Gcells/s`) and 3-tier VRAM / host-RAM
 * estimators can plug into the calculator store without refactoring core state or
 * bundling hardware tables into the static client payload.
 *
 * Strict Negative Invariant:
 * - Contains ZERO GPU SKU tables, ZERO benchmark measurements, ZERO empirical fitting
 *   constants, and ZERO UI components.
 * - Imports ZERO runtime physics kernels from `src/utils/micromag/`, preserving Split B
 *   tree-shaking and `0` bytes in the calculator island unless explicitly imported.
 */

export type HpcBackendVendor = 'nvidia-cuda' | 'amd-rocm-hip' | 'generic-gpu';

export type HpcFftPrimeRadixTier =
    | 'power-of-two'
    | 'radix-2-3'
    | 'radix-2-3-5'
    | 'radix-2-3-5-7'
    | 'bluestein-prime-gt-7';

export type HpcSolverStepperId =
    | 'backward-euler'
    | 'euler'
    | 'heun'
    | 'rk23'
    | 'rk4'
    | 'rk45-dormand-prince'
    | 'rk56-fehlberg';

export type HpcCacheResidenceRegime =
    | 'l2-resident'
    | 'infinity-cache-or-mall-resident'
    | 'hbm-streaming'
    | 'exceeds-device-vram';

/**
 * Hardware topology descriptor supplied by a future external HPC estimator plugin
 * (never hardcoded in the core calculator bundle).
 */
export interface HpcGpuArchitectureProfile {
    readonly profileId: string;
    readonly displayName: string;
    readonly vendor: HpcBackendVendor;
    /** Usable device HBM / GDDR capacity per logical rank or GCD in bytes. */
    readonly vramCapacityBytes: number;
    /** Aggregate L2 cache capacity per logical rank or GCD in bytes (`null` if unknown). */
    readonly l2CacheBytes: number | null;
    /** Last-level fabric cache (e.g., Infinity Cache / MALL) in bytes (`null` if absent). */
    readonly lastLevelCacheBytes: number | null;
    /** Peak sustained device memory bandwidth in bytes/second (`null` if uncalibrated). */
    readonly peakMemoryBandwidthBytesPerSec: number | null;
    /** Compute-die / XCD / SM partition count per logical GPU rank (`1` for monolithic dies). */
    readonly computePartitionCount: number;
}

/**
 * Exact MuMax3 FFT zero-padding descriptor (`mag/demagkernel.go:411-433`, `SMALL_N = 5`)
 * capturing open-BC vs periodic-BC padded transform dimensions per axis.
 */
export interface HpcDemagPaddingDescriptor {
    readonly logicalGrid: readonly [Nx: number, Ny: number, Nz: number];
    readonly pbcRepeats: readonly [PBC_x: number, PBC_y: number, PBC_z: number];
    /**
     * Padded real-space FFT grid `[Px, Py, Pz]`:
     * - Periodic axis (`PBC_i > 0`): `P_i = N_i`.
     * - Open-BC lateral axes (`X`, `Y` with `PBC_i === 0`): `P_i = 2 * N_i` when `N_i > 1`, else `1` or `2` per kernel path.
     * - Open-BC thickness axis (`Z` with `PBC_z === 0`, upstream `SMALL_N = 5`):
     *   `Pz = 2 * Nz - 1` for `1 <= Nz <= 5` (`1 -> 1, 2 -> 3, 3 -> 5, 4 -> 7, 5 -> 9`), and `Pz = 2 * Nz` for `Nz > 5`.
     */
    readonly paddedFftGrid: readonly [Px: number, Py: number, Pz: number];
    readonly logicalCellCount: number;
    readonly paddedCellCount: number;
    readonly radixTierByAxis: readonly [
        rx: HpcFftPrimeRadixTier,
        ry: HpcFftPrimeRadixTier,
        rz: HpcFftPrimeRadixTier,
    ];
    readonly worstRadixTier: HpcFftPrimeRadixTier;
}

/**
 * Active simulation workload descriptor extracted from `CalculatorStore` or `.mx3` static audit.
 */
export interface HpcActivePhysicsWorkload {
    readonly grid: readonly [Nx: number, Ny: number, Nz: number];
    readonly cellSize_m: readonly [dx: number, dy: number, dz: number];
    readonly pbcRepeats: readonly [PBC_x: number, PBC_y: number, PBC_z: number];
    readonly solver: HpcSolverStepperId;
    readonly torqueEvaluationsPerAcceptedStep: number;
    readonly enableDemag: boolean;
    readonly dmiChannel: 'none' | 'interfacial' | 'bulk';
    readonly enableThermalNoise: boolean;
    readonly enableSlonczewskiSot: boolean;
    readonly enableZhangLiStt: boolean;
    readonly customFieldTermCount: number;
    readonly activeRegionCount: number;
    readonly streamingDemagKernelInit?: boolean;
}

/**
 * Three-tier device & host memory footprint model aligned with `zenith-mumax-hip`:
 * - Tier A: Intra-FFT complex/real transform planes + FFT library (`cuFFT` / `rocFFT`) scratch workspace.
 * - Tier B: Cross-pass persistent demagnetizing kernel tensor symmetries (`K_xx..K_zz`) and field buffers.
 * - Tier C: Persistent magnetization, geometry/region masks, and Runge-Kutta stage buffers
 *   (e.g., `36 B/cell` for 2-stage Heun vs `96 B/cell` for 6-stage RK45 Dormand-Prince).
 */
export interface HpcWorkingSetTierBreakdown {
    readonly tierAFftAndScratchBytes: number;
    readonly tierBDemagKernelAndFieldBytes: number;
    readonly tierCSolverStagesAndStateBytes: number;
    readonly totalPeakDeviceVramBytes: number;
    readonly estimatedHostInitRamBytes: number;
    readonly cacheResidenceRegime: HpcCacheResidenceRegime;
}

export type HpcScaleCeilingCode =
    | 'INT32_TOTAL_CELL_CEILING'
    | 'LEGACY_2D_SYM_KERNEL_CEILING'
    | 'THERMAL_ODD_CELL_CURAND_PARITY'
    | 'VTK_BINARY_UINT32_OFFSET_CEILING'
    | 'BLUESTEIN_NON_SEVEN_SMOOTH_AXIS';

export interface HpcScaleCeilingAdvisory {
    readonly code: HpcScaleCeilingCode;
    readonly severity: 'info' | 'warning' | 'error';
    readonly thresholdCells: number | null;
    readonly actualCells: number;
    readonly detail: string;
}

/**
 * Asymmetric empirical distribution summary (`Median [P25, P75]`) avoiding Gaussian
 * `Mean +- SD` assumptions on skewed GPU kernel timing distributions.
 */
export interface HpcThroughputQuantileEstimate {
    readonly medianGcellsPerSec: number;
    readonly p25GcellsPerSec: number;
    readonly p75GcellsPerSec: number;
    readonly medianStepWallTimeMs: number;
    readonly p25StepWallTimeMs: number;
    readonly p75StepWallTimeMs: number;
}

export interface HpcEstimationResult {
    readonly profileId: string;
    readonly demagPadding: HpcDemagPaddingDescriptor;
    readonly workingSet: HpcWorkingSetTierBreakdown;
    /** `null` when the provider operates in analytical VRAM-only mode without calibrated hardware timings. */
    readonly throughput: HpcThroughputQuantileEstimate | null;
    readonly ceilingAdvisories: readonly HpcScaleCeilingAdvisory[];
}

/**
 * Pluggable provider contract for external HPC performance & VRAM estimation plugins.
 */
export interface HpcPerformanceEstimatorProvider {
    readonly providerId: string;
    readonly providerVersion: string;
    listSupportedProfiles(): readonly HpcGpuArchitectureProfile[];
    estimateWorkload(
        workload: HpcActivePhysicsWorkload,
        profileId: string,
    ): HpcEstimationResult | null;
}

const MUMAX3_SMALL_N_Z_PAD_THRESHOLD = 5;

function classifyAxisPrimeRadixTier(n: number): HpcFftPrimeRadixTier {
    if (!Number.isSafeInteger(n) || n < 1) {
        return 'bluestein-prime-gt-7';
    }
    let rem = n;
    let maxPrime = 2;
    while (rem % 2 === 0) rem /= 2;
    if (rem % 3 === 0) {
        maxPrime = 3;
        while (rem % 3 === 0) rem /= 3;
    }
    if (rem % 5 === 0) {
        maxPrime = 5;
        while (rem % 5 === 0) rem /= 5;
    }
    if (rem % 7 === 0) {
        maxPrime = 7;
        while (rem % 7 === 0) rem /= 7;
    }
    if (rem !== 1) {
        return 'bluestein-prime-gt-7';
    }
    switch (maxPrime) {
        case 2:
            return 'power-of-two';
        case 3:
            return 'radix-2-3';
        case 5:
            return 'radix-2-3-5';
        default:
            return 'radix-2-3-5-7';
    }
}

const RADIX_TIER_RANK: Readonly<Record<HpcFftPrimeRadixTier, number>> = Object.freeze({
    'power-of-two': 0,
    'radix-2-3': 1,
    'radix-2-3-5': 2,
    'radix-2-3-5-7': 3,
    'bluestein-prime-gt-7': 4,
});

/**
 * Computes exact upstream MuMax3 demagnetizing FFT padded grid dimensions
 * (`upstream/mumax3-hip/mag/demagkernel.go:411-433`, including `SMALL_N = 5`
 * open-BC Z-axis `2*Nz - 1` padding) and per-axis prime-radix tiers.
 */
export function computeMuMax3DemagFftPadding(
    logicalGrid: readonly [Nx: number, Ny: number, Nz: number],
    pbcRepeats: readonly [PBC_x: number, PBC_y: number, PBC_z: number] = [0, 0, 0],
): HpcDemagPaddingDescriptor | null {
    const [nx, ny, nz] = logicalGrid;
    const [rx, ry, rz] = pbcRepeats;
    if (
        !Number.isSafeInteger(nx) ||
        nx < 1 ||
        !Number.isSafeInteger(ny) ||
        ny < 1 ||
        !Number.isSafeInteger(nz) ||
        nz < 1 ||
        !Number.isSafeInteger(rx) ||
        rx < 0 ||
        !Number.isSafeInteger(ry) ||
        ry < 0 ||
        !Number.isSafeInteger(rz) ||
        rz < 0
    ) {
        return null;
    }

    // Matches upstream `mag/demagkernel.go:411-433` (`padSize`):
    // - If `periodic[i] != 0`, no zero-padding (`size[i]`).
    // - Else if `i == Z && size[Z] <= SMALL_N (5)`, `2 * size[Z] - 1` (`Nz=1 -> 1`, `Nz=2 -> 3`, ..., `Nz=5 -> 9`).
    // - Else `2 * size[i]`.
    const px = rx > 0 ? nx : 2 * nx;
    const py = ry > 0 ? ny : 2 * ny;
    const pz =
        rz > 0
            ? nz
            : nz <= MUMAX3_SMALL_N_Z_PAD_THRESHOLD
              ? 2 * nz - 1
              : 2 * nz;

    const logicalCellCount = nx * ny * nz;
    const paddedCellCount = px * py * pz;
    if (!Number.isSafeInteger(logicalCellCount) || !Number.isSafeInteger(paddedCellCount)) {
        return null;
    }

    const tierX = classifyAxisPrimeRadixTier(px);
    const tierY = classifyAxisPrimeRadixTier(py);
    const tierZ = classifyAxisPrimeRadixTier(pz);
    let worstRadixTier: HpcFftPrimeRadixTier = tierX;
    for (const cand of [tierY, tierZ] as const) {
        if (RADIX_TIER_RANK[cand] > RADIX_TIER_RANK[worstRadixTier]) {
            worstRadixTier = cand;
        }
    }

    return Object.freeze({
        logicalGrid: Object.freeze([nx, ny, nz] as const),
        pbcRepeats: Object.freeze([rx, ry, rz] as const),
        paddedFftGrid: Object.freeze([px, py, pz] as const),
        logicalCellCount,
        paddedCellCount,
        radixTierByAxis: Object.freeze([tierX, tierY, tierZ] as const),
        worstRadixTier,
    });
}

let activeHpcEstimatorProvider: HpcPerformanceEstimatorProvider | null = null;

/**
 * Registers an external HPC performance/VRAM estimator plugin at runtime.
 * Defaults to `null` in the public academic portfolio build (zero UI surface).
 */
export function registerHpcEstimatorProvider(
    provider: HpcPerformanceEstimatorProvider | null,
): void {
    activeHpcEstimatorProvider = provider;
}

export function getRegisteredHpcEstimatorProvider(): HpcPerformanceEstimatorProvider | null {
    return activeHpcEstimatorProvider;
}
