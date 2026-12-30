/**
 * Topological Spin Texture Math Kernel for Stage 2 of the standalone
 * micromagnetic and MuMax3 calculation engine.
 *
 * Implements:
 * 1. Unified polar analytical spin-texture ansatz m(rho, phi) covering standard
 *    pi-skyrmions, antiskyrmions, higher-order |m| >= 2 skyrmions, multi-pi k >= 2
 *    skyrmionium / target skyrmions, half-winding merons / antimerons (DeltaTheta = pi/2),
 *    and exact SO(3) 90-degree spin-rotated in-plane bimerons.
 * 2. Exact analytical topological charge Q = (m / 2) * (cos(Theta_0) - cos(Theta_R)).
 * 3. Discrete Berg-Luscher (1981) / Van Oosterom-Strackee solid-angle topological
 *    charge Q_BL over 2D grids or caller-supplied 2D spin vector fields, with
 *    neighbor-angle and exceptional-triangle discretization health diagnostics.
 * 4. Deterministic MuMax3 (.mx3) initialization hints and normal-incidence (zero-tilt)
 *    Fresnel LTEM magnetic contrast visibility classification.
 *
 * Pure SI base units internally (lengths in [m], angles in [rad]). Zero DOM/browser
 * APIs, zero external dependencies, and zero NaN / Infinity / -0 leaks.
 */

import {
    invalidResult,
    isFiniteNumber,
    isPositiveFinite,
    isPositiveInteger,
    naResult,
    normalizeZero,
    okResult,
    type QuantityResult,
} from './types.ts';

// ---------------------------------------------------------------------------
// Public Types (Prefixed for Collision-Free Barrel Re-Export)
// ---------------------------------------------------------------------------

/** Out-of-plane core spin polarity p = m_z(0) in {-1, +1} prior to optional SO(3) bimeron rotation. */
export type TopologyPolarity = 1 | -1;

/**
 * Radial polar-angle excursion mode:
 * - 'multi-pi': full multi-pi excursion DeltaTheta = k * pi (integer k >= 1; default k = 1).
 * - 'meron':    half-winding excursion DeltaTheta = pi / 2 (core m_z = p to equatorial vortex/antivortex m_z = 0).
 */
export type TopologyWindingMode = 'multi-pi' | 'meron';

export type TopologyGeometryMode = 'polar' | 'uniform' | 'domain-wall-1d';

/** Descriptive physical classification of the spin texture determined from ansatz parameters. */
export type SpinTextureKind =
    | 'uniform-domain'
    | 'domain-wall-1d'
    | 'skyrmion'
    | 'antiskyrmion'
    | 'higher-order-skyrmion'
    | 'skyrmionium'
    | 'target-skyrmion'
    | 'meron'
    | 'antimeron'
    | 'higher-order-meron'
    | 'bimeron'
    | 'higher-order-bimeron'
    | 'trivial-radial-texture';

/** Normalized 3D spin vector [mx, my, mz] (dimensionless unit vector on S^2). */
export type SpinVector3D = readonly [number, number, number];

/** Unified polar analytical spin-texture ansatz parameters (all lengths in SI meters [m], angles in [rad]). */
export interface TopologyAnsatzInput {
    /** Spatial texture geometry ('polar' default radial ansatz, 'uniform' single domain, or 'domain-wall-1d' Walker wall). */
    geometryMode?: TopologyGeometryMode;
    /** Core polarity p in {-1, +1}: Theta(0) = 0 (m_z(0) = +1) for p = +1; Theta(0) = pi (m_z(0) = -1) for p = -1. */
    polarity: TopologyPolarity;
    /** Azimuthal vorticity integer m in Z (e.g. +1 skyrmion, -1 antiskyrmion, |m| >= 2 higher-order, 0 trivial ring). */
    vorticity: number;
    /** Helicity offset gamma_h [rad] in Phi(phi) = m * phi + gamma_h (0/pi Neel, +-pi/2 Bloch). */
    helicityRad: number;
    /** Characteristic texture radius R_tex [m], strictly > 0. */
    characteristicRadius: number;
    /** Radial polar excursion mode ('multi-pi' default, or 'meron' for DeltaTheta = pi/2). */
    windingMode?: TopologyWindingMode;
    /**
     * Multi-pi radial winding integer k >= 1 when windingMode === 'multi-pi' (default 1):
     * k = 1 -> pi skyrmion, k = 2 -> 2*pi skyrmionium (Q = 0), k = 3 -> 3*pi target skyrmion.
     * Must be omitted or 1 when windingMode === 'meron'.
     */
    radialWindingK?: number;
    /** Texture center x0 [m] (default 0). */
    centerX?: number;
    /** Texture center y0 [m] (default 0). */
    centerY?: number;
    /**
     * Outer cutoff radius R_outer [m] (>= characteristicRadius) at which u(rho) smoothly reaches
     * DeltaTheta with C^2 vanishing derivatives. Defaults to 2 * characteristicRadius (or
     * characteristicRadius + wallWidth when wallWidth is specified).
     */
    outerRadius?: number;
    /**
     * Optional transition half-width w [m] (> 0). When supplied, u(rho) transitions smoothly
     * from 0 at max(0, R_tex - w) to DeltaTheta at R_outer (default R_tex + w).
     */
    wallWidth?: number;
    /**
     * Enable exact proper SO(3) +90-degree global spin-space rotation into the film plane
     * (R_z(psi_ip) * R_y(+pi/2)), mapping out-of-plane skyrmion states into in-plane bimerons
     * while preserving |m| = 1 and topological charge Q identically (default false).
     */
    inPlaneRotation?: boolean;
    /**
     * In-plane ferromagnetic background azimuth angle psi_ip [rad] applied after R_y(+pi/2)
     * when inPlaneRotation === true (default 0, where (mx, my, mz) -> (mz, my, -mx)).
     */
    inPlaneAzimuthRad?: number;
}

/** 2D Cartesian sampling box and mesh configuration (all lengths in SI meters [m]). */
export interface TopologyGridConfig {
    /** Grid cell count along x (safe integer >= 2). */
    Nx: number;
    /** Grid cell count along y (safe integer >= 2). */
    Ny: number;
    /** Physical box length along x [m] (> 0), spanning [-Lx/2, +Lx/2] around boxCenterX. */
    Lx: number;
    /** Physical box length along y [m] (> 0), spanning [-Ly/2, +Ly/2] around boxCenterY. */
    Ly: number;
    /** Optional sampling box center X [m] (default 0). */
    boxCenterX?: number;
    /** Optional sampling box center Y [m] (default 0). */
    boxCenterY?: number;
    /**
     * Whether Berg-Luscher plaquette integration wraps periodically across box boundaries
     * (default false: integrates interior cell-center plaquettes without artificial boundary jump walls).
     */
    periodic?: boolean;
}

/** Single-point analytical evaluation of the unified polar spin-texture ansatz at (x, y). */
export interface SpinTexturePointSample {
    /** Cartesian x coordinate [m]. */
    x: number;
    /** Cartesian y coordinate [m]. */
    y: number;
    /** Polar radial distance rho = hypot(x - x0, y - y0) [m]. */
    rho: number;
    /** Polar spatial angle phi = atan2(y - y0, x - x0) [rad] (0 at rho = 0). */
    phi: number;
    /** Radial polar excursion u(rho) in [0, DeltaTheta] [rad]. */
    u: number;
    /** Polar spin angle Theta(rho) [rad] prior to optional SO(3) in-plane rotation. */
    theta: number;
    /** Azimuthal spin angle Phi(phi) = m * phi + gamma_h [rad] prior to optional SO(3) rotation. */
    azimuthPhi: number;
    /** Unit spin vector [mx, my, mz] prior to optional SO(3) in-plane rotation. */
    spinBase: SpinVector3D;
    /** Final unit spin vector [mx, my, mz] after optional SO(3) bimeron rotation. */
    spin: SpinVector3D;
}

/** Sampled 2D cell-center spin field on an (Nx, Ny) grid over (Lx, Ly). */
export interface SpinTextureSampledGrid {
    valid: boolean;
    reason?: string;
    Nx: number;
    Ny: number;
    Lx: number;
    Ly: number;
    dx: number;
    dy: number;
    /** Cell-center x coordinates [m] of length Nx. */
    xCoords: readonly number[];
    /** Cell-center y coordinates [m] of length Ny. */
    yCoords: readonly number[];
    /** 2D spin array indexed as spins[ix][iy] -> [mx, my, mz]. */
    spins: readonly (readonly SpinVector3D[])[];
    /** Interleaved row-major Float64Array of length 3 * Nx * Ny: offset = 3 * (ix * Ny + iy). */
    flatSpins: Float64Array;
}

/**
 * Caller-supplied or sampled 2D vector field input for discrete Berg-Luscher topological
 * charge evaluation. Supports:
 * - 2D nested array `spins[ix][iy]` of shape `[Nx][Ny]`
 * - 1D row-major array `spins[ix * Ny + iy]` of length `Nx * Ny`
 * - Interleaved row-major `Float64Array` of length `3 * Nx * Ny` (`offset = 3 * (ix * Ny + iy)`)
 */
export interface BergLuscherFieldInput {
    /** Grid points along x (safe integer >= 2). */
    Nx: number;
    /** Grid points along y (safe integer >= 2). */
    Ny: number;
    /** 2D spin field in nested [Nx][Ny], flat [Nx * Ny], or interleaved Float64Array [3 * Nx * Ny] layout. */
    spins:
        | readonly (readonly SpinVector3D[])[]
        | readonly SpinVector3D[]
        | Float64Array;
    /** Optional periodic boundary wrap flag (default false). */
    periodic?: boolean;
    /** Optional exact analytical reference charge Q for error diagnostics. */
    analyticalCharge?: number;
}

/** Discretization health grade for lattice Berg-Luscher solid-angle evaluation. */
export type BergLuscherHealthStatus = 'healthy' | 'warning' | 'degraded' | 'invalid';

/** Result of discrete Berg-Luscher solid-angle topological charge integration on a 2D grid. */
export interface BergLuscherDiscretizationResult {
    valid: boolean;
    reason?: string;
    Nx: number;
    Ny: number;
    periodic: boolean;
    plaquetteCount: number;
    triangleCount: number;
    /** Count of triangles near/beyond the Berg-Luscher antipodal branch surface (1 + m1.m2 + m2.m3 + m3.m1 <= 0). */
    exceptionalTriangleCount: number;
    /** Discrete Berg-Luscher topological charge Q_BL = sum(Omega) / (4 * pi). */
    Q_BL: QuantityResult;
    /** Reference analytical topological charge Q (status 'na' if not supplied). */
    Q_analytical: QuantityResult;
    /** Absolute discretization discrepancy |Q_BL - Q_analytical| (status 'na' if Q_analytical omitted). */
    absError: QuantityResult;
    /** Relative discretization error |Q_BL - Q_analytical| / |Q_analytical| (status 'na' when Q_analytical === 0 or omitted). */
    relativeError: QuantityResult;
    /** Maximum nearest-neighbor spin angle across horizontal and vertical grid bonds [deg]. */
    maxNeighborAngleDeg: QuantityResult;
    /** Discretization health classification quantifying continuum resolution vs coarse-lattice breakdown. */
    health: BergLuscherHealthStatus;
    /** Human-readable discretization health explanation. */
    diagnosticsNote: string;
}

/** Qualitative normal-incidence (zero-tilt) Fresnel LTEM magnetic contrast visibility tier. */
export type LtemVisibilityLevel = 'visible' | 'partially-visible' | 'invisible';

/** Spatial symmetry pattern of Fresnel LTEM defocus magnetic contrast. */
export type LtemContrastPattern =
    | 'none-curl-free'
    | 'axisymmetric-spot'
    | 'axisymmetric-concentric-rings'
    | 'cloverleaf-quadrupolar'
    | 'multipolar-alternating-lobes'
    | 'bimeron-dipolar'
    | 'tilted-bipolar-crescent';

/**
 * Maximum physically valid thin-sample Fresnel LTEM specimen tilt angle |beta| [deg].
 * Angles exceeding 75 deg approach grazing incidence (cos(beta) -> 0, tan(beta) -> infinity)
 * where the thin-sample projection approximation breaks down.
 */
export const MAX_LTEM_TILT_DEG = 75;

/** Options for thin-sample tilted Fresnel LTEM effective phase-curl evaluation. */
export interface TiltedFresnelLtemOptions {
    /** Specimen tilt angle beta [deg] around the in-plane x-axis in [-75, +75] (default 0). */
    readonly tiltDeg?: number;
    /** Periodic finite-difference and y-projection wrap flag (default false). */
    readonly periodic?: boolean;
}

/**
 * Thin-sample tilted Fresnel LTEM projected phase-curl field on an (Nx, Ny) detector grid.
 * Combines the foreshortened in-plane curl (dm_y/dx - (1 / cos^2(beta)) * dm_x/dy) with the
 * out-of-plane magnetization gradient projection -(dm_z/dx)*tan(beta), resampled at
 * foreshortened sample coordinate y = Y / cos(beta) along the perpendicular axis.
 */
export interface TiltedFresnelFieldResult {
    readonly valid: boolean;
    readonly reason?: string;
    readonly Nx: number;
    readonly Ny: number;
    readonly tiltDeg: number;
    readonly tiltRad: number;
    readonly tanBeta: number;
    /** Perpendicular y-axis geometric foreshortening factor cos(beta) in (0, 1]. */
    readonly foreshorteningCosBeta: number;
    /** Maximum absolute zero-tilt curl |(dm_y/dx - dm_x/dy)| [1/m] on the sample grid. */
    readonly maxAbsZeroTiltCurlZ: number;
    /** Maximum absolute tilted effective phase-curl |C_eff(X, Y; beta)| [1/m] on the detector grid. */
    readonly maxAbsEffectiveCurlZ: number;
    /**
     * Detector-grid effective phase-curl field C_eff(X_ix, Y_iy; beta) [1/m] of length Nx * Ny
     * indexed as `ix * Ny + iy`.
     */
    readonly effectiveCurlField: Float64Array;
}

/** Normal-incidence (zero-tilt) Fresnel LTEM magnetic contrast analysis based on (curl m_perp)_z. */
export interface LtemFresnelVisibility {
    /** Visibility at zero sample tilt (electron beam parallel to surface normal z). */
    visibility: LtemVisibilityLevel;
    /** Expected defocus Fresnel intensity symmetry pattern. */
    pattern: LtemContrastPattern;
    /** True when zero-tilt contrast vanishes and sample tilt is required to project m_z induction. */
    requiresSampleTilt: boolean;
    /**
     * Normalized amplitude factor in [0, 1] governing zero-tilt (curl m_perp)_z strength
     * (equals |sin(gamma_h)| for axisymmetric m = +1 OOP textures; 1 for m != +1 and bimerons).
     */
    blochContrastAmplitudeFactor: number;
    /** Number of alternating bright/dark azimuthal lobes (0 for axisymmetric circular contrast; 2*|m - 1| for OOP m != +1). */
    azimuthalLobeCount: number;
    /** Number of radial contrast rings/core reversals (0 when invisible; 1 for k = 1 or meron; k for multi-pi k >= 2). */
    radialRingCount: number;
    /** Physical explanation linking (curl m_perp)_z = dm_y/dx - dm_x/dy and stray-field cancellation to Fresnel contrast. */
    curlMechanismSummary: string;
}

/** Deterministic MuMax3 (.mx3) initialization snippet and convention guidance. */
export interface TopologyMx3Hint {
    /** True only when stock MuMax3 built-in neelskyrmion / blochskyrmion covers the topological sector (m = +1, k = 1, OOP). */
    supportsNativeMx3Config: boolean;
    /** True when supportsNativeMx3Config is true AND helicity is pure Neel (sin(gamma_h) ~ 0) or pure Bloch (cos(gamma_h) ~ 0). */
    isExactNativeHelicity: boolean;
    /** Stock MuMax3 one-liner (e.g. 'm = neelskyrmion(1, -1)') when supportsNativeMx3Config is true; otherwise null. */
    nativeSnippet: string | null;
    /** Explicit coordinate-wise MuMax3 / OVF initialization recipe covering arbitrary (p, m, gamma_h, k, meron, bimeron). */
    coordinateRecipeSnippet: string;
    /** Notes clarifying MuMax3 built-in argument sign conventions and relaxation caveats. */
    conventionNotes: readonly string[];
}

/** Exact analytical topological charge evaluation output. */
export interface TopologyAnalyticalChargeResult {
    valid: boolean;
    reason?: string;
    textureKind: SpinTextureKind | null;
    /** Core polar angle Theta(0) [rad] prior to optional SO(3) rotation (0 for p = +1, pi for p = -1). */
    theta0Rad: QuantityResult;
    /** Outer boundary polar angle Theta(R_outer) [rad] prior to optional SO(3) rotation. */
    thetaOuterRad: QuantityResult;
    /** Total radial polar angle excursion DeltaTheta = |Theta(R_outer) - Theta(0)| [rad]. */
    deltaThetaRad: QuantityResult;
    /** Exact cos(Theta(0)) = p. */
    cosTheta0: QuantityResult;
    /** Exact cos(Theta(R_outer)). */
    cosThetaOuter: QuantityResult;
    /** Exact continuum Pontryagin topological charge Q = (m / 2) * (cos(Theta_0) - cos(Theta_R)). */
    Q: QuantityResult;
}

/** Combined input for full topological texture evaluation (ansatz + optional 2D discretization grid). */
export interface TopologyEvaluationInput {
    ansatz: TopologyAnsatzInput;
    /** Optional 2D mesh on which to sample m(x_i, y_j) and evaluate discrete Berg-Luscher Q_BL. */
    grid?: TopologyGridConfig;
}

/** Complete evaluation output for a topological spin texture. */
export interface TopologyEvaluationOutput {
    valid: boolean;
    reason?: string;
    textureKind: SpinTextureKind | null;
    analytical: TopologyAnalyticalChargeResult;
    /** Populated when `grid` is provided; null when analytical-only evaluation is requested. */
    discretization: BergLuscherDiscretizationResult | null;
    ltem: LtemFresnelVisibility | null;
    mx3Hint: TopologyMx3Hint | null;
}

// ---------------------------------------------------------------------------
// Internal Validated Representation & Exact Trigonometric Primitives
// ---------------------------------------------------------------------------

/** Angular tolerance [rad] (~0.0057 deg) for pure Neel / pure Bloch helicity classification. */
const HELICITY_PURE_TOL = 1e-4;

const RAD_TO_DEG = 180 / Math.PI;

/** Upper cap on 2D spin-grid site count Nx * Ny (2048 x 2048 = 4,194,304 spins) to prevent unbounded allocation / OOM. */
const MAX_TOPOLOGY_GRID_SITES = 4_194_304;

interface ValidatedAnsatz {
    geometryMode: TopologyGeometryMode;
    polarity: TopologyPolarity;
    vorticity: number;
    helicityRad: number;
    characteristicRadius: number;
    wallWidth1D: number;
    windingMode: TopologyWindingMode;
    radialWindingK: number;
    /** Excursion in multiples of pi: k for 'multi-pi', 0.5 for 'meron'. */
    windingPiFactor: number;
    deltaThetaRad: number;
    centerX: number;
    centerY: number;
    rIn: number;
    rOut: number;
    inPlaneRotation: boolean;
    inPlaneAzimuthRad: number;
    cosPsiIp: number;
    sinPsiIp: number;
}

/**
 * Computes [sin(pi * t), cos(pi * t)] with exact quadrant reduction around nearest
 * half-integers so multiples of 0.5 produce exact {0, +1, -1} without Math.PI drift.
 */
function sinCosPi(t: number): readonly [number, number] {
    const n = Math.round(2 * t);
    const r = t - 0.5 * n;
    const s = r === 0 ? 0 : Math.sin(Math.PI * r);
    const c = r === 0 ? 1 : Math.cos(Math.PI * r);
    const quadrant = ((n % 4) + 4) % 4;
    switch (quadrant) {
        case 0:
            return [normalizeZero(s), normalizeZero(c)];
        case 1:
            return [normalizeZero(c), normalizeZero(-s)];
        case 2:
            return [normalizeZero(-s), normalizeZero(-c)];
        default:
            return [normalizeZero(-c), normalizeZero(s)];
    }
}

/**
 * C^2 quintic Hermite smoothstep S_2(s) = 10*s^3 - 15*s^4 + 6*s^5 on [0, 1].
 * Satisfies S_2(0) = 0, S_2(0.5) = 0.5, S_2(1) = 1, and S_2'(0) = S_2''(0) = S_2'(1) = S_2''(1) = 0,
 * eliminating derivative kinks at both the texture core and the outer cutoff radius R_outer.
 */
function quinticSmoothstep(s: number): number {
    if (s <= 0) {
        return 0;
    }
    if (s >= 1) {
        return 1;
    }
    return normalizeZero(s * s * s * (10 + s * (-15 + 6 * s)));
}

function validateAnsatz(
    input: TopologyAnsatzInput,
): { ok: true; value: ValidatedAnsatz } | { ok: false; reason: string } {
    if (input === null || typeof input !== 'object') {
        return { ok: false, reason: 'Ansatz input must be a non-null object' };
    }
    if (input.polarity !== 1 && input.polarity !== -1) {
        return { ok: false, reason: 'Core polarity must be strictly +1 or -1' };
    }
    if (!Number.isSafeInteger(input.vorticity)) {
        return { ok: false, reason: 'Vorticity m must be a finite safe integer' };
    }
    if (!isFiniteNumber(input.helicityRad)) {
        return { ok: false, reason: 'Helicity gamma_h [rad] must be a finite number' };
    }
    if (!isPositiveFinite(input.characteristicRadius)) {
        return {
            ok: false,
            reason: 'Characteristic texture radius R_tex [m] must be a finite positive number (> 0)',
        };
    }

    const windingMode: TopologyWindingMode = input.windingMode ?? 'multi-pi';
    if (windingMode !== 'multi-pi' && windingMode !== 'meron') {
        return { ok: false, reason: 'windingMode must be either "multi-pi" or "meron"' };
    }

    let radialWindingK = 1;
    let windingPiFactor = 0.5;
    if (windingMode === 'multi-pi') {
        const kRaw = input.radialWindingK ?? 1;
        if (!isPositiveInteger(kRaw)) {
            return {
                ok: false,
                reason: 'radialWindingK must be a positive safe integer (k >= 1) in "multi-pi" mode',
            };
        }
        radialWindingK = kRaw;
        windingPiFactor = kRaw;
    } else if (input.radialWindingK !== undefined && input.radialWindingK !== 1) {
        return {
            ok: false,
            reason: 'radialWindingK cannot differ from 1 when windingMode is "meron" (DeltaTheta = pi/2)',
        };
    }

    const centerX = input.centerX ?? 0;
    const centerY = input.centerY ?? 0;
    if (!isFiniteNumber(centerX) || !isFiniteNumber(centerY)) {
        return { ok: false, reason: 'Texture center coordinates (centerX, centerY) must be finite numbers' };
    }

    if (input.outerRadius !== undefined) {
        if (!isPositiveFinite(input.outerRadius)) {
            return { ok: false, reason: 'outerRadius [m] must be a finite positive number (> 0)' };
        }
        if (input.outerRadius < input.characteristicRadius) {
            return {
                ok: false,
                reason: 'outerRadius [m] must be >= characteristicRadius [m]',
            };
        }
    }

    if (input.wallWidth !== undefined && !isPositiveFinite(input.wallWidth)) {
        return { ok: false, reason: 'wallWidth [m] must be a finite positive number (> 0)' };
    }

    let rIn = 0;
    let rOut: number;
    if (input.wallWidth !== undefined) {
        rIn = normalizeZero(Math.max(0, input.characteristicRadius - input.wallWidth));
        rOut = normalizeZero(input.outerRadius ?? input.characteristicRadius + input.wallWidth);
    } else {
        rIn = 0;
        rOut = normalizeZero(input.outerRadius ?? 2 * input.characteristicRadius);
    }

    if (!isPositiveFinite(rOut) || rOut <= rIn) {
        return {
            ok: false,
            reason: 'Resolved outer cutoff radius R_outer must be finite and strictly exceed inner transition radius',
        };
    }

    const inPlaneRotation = input.inPlaneRotation ?? false;
    if (typeof inPlaneRotation !== 'boolean') {
        return { ok: false, reason: 'inPlaneRotation must be a boolean' };
    }

    const inPlaneAzimuthRad = input.inPlaneAzimuthRad ?? 0;
    if (!isFiniteNumber(inPlaneAzimuthRad)) {
        return { ok: false, reason: 'inPlaneAzimuthRad [rad] must be a finite number' };
    }

    const psiClean = normalizeZero(inPlaneAzimuthRad);
    const cosPsiIp = psiClean === 0 ? 1 : normalizeZero(Math.cos(psiClean));
    const sinPsiIp = psiClean === 0 ? 0 : normalizeZero(Math.sin(psiClean));
    const deltaThetaRad = normalizeZero(windingPiFactor * Math.PI);
    if (!isPositiveFinite(deltaThetaRad)) {
        return { ok: false, reason: 'Polar excursion DeltaTheta overflowed double precision' };
    }

    const geometryMode: TopologyGeometryMode = input.geometryMode ?? 'polar';
    if (
        geometryMode !== 'polar' &&
        geometryMode !== 'uniform' &&
        geometryMode !== 'domain-wall-1d'
    ) {
        return { ok: false, reason: 'geometryMode must be "polar", "uniform", or "domain-wall-1d"' };
    }
    const wallWidth1D = normalizeZero(input.wallWidth ?? 0.5 * input.characteristicRadius);

    return {
        ok: true,
        value: {
            geometryMode,
            polarity: input.polarity,
            vorticity: input.vorticity,
            helicityRad: normalizeZero(input.helicityRad),
            characteristicRadius: normalizeZero(input.characteristicRadius),
            wallWidth1D,
            windingMode,
            radialWindingK,
            windingPiFactor,
            deltaThetaRad,
            centerX: normalizeZero(centerX),
            centerY: normalizeZero(centerY),
            rIn,
            rOut,
            inPlaneRotation,
            inPlaneAzimuthRad: psiClean,
            cosPsiIp,
            sinPsiIp,
        },
    };
}

function classifyValidatedKind(v: ValidatedAnsatz): SpinTextureKind {
    if (v.geometryMode === 'uniform') {
        return 'uniform-domain';
    }
    if (v.geometryMode === 'domain-wall-1d') {
        return 'domain-wall-1d';
    }
    if (v.vorticity === 0) {
        return 'trivial-radial-texture';
    }
    if (v.inPlaneRotation) {
        if (Math.abs(v.vorticity) === 1 && v.windingMode === 'multi-pi' && v.radialWindingK === 1) {
            return 'bimeron';
        }
        return 'higher-order-bimeron';
    }
    if (v.windingMode === 'meron') {
        if (v.vorticity === 1) {
            return 'meron';
        }
        if (v.vorticity === -1) {
            return 'antimeron';
        }
        return 'higher-order-meron';
    }
    if (v.radialWindingK === 2) {
        return 'skyrmionium';
    }
    if (v.radialWindingK >= 3) {
        return 'target-skyrmion';
    }
    if (v.vorticity === 1) {
        return 'skyrmion';
    }
    if (v.vorticity === -1) {
        return 'antiskyrmion';
    }
    return 'higher-order-skyrmion';
}

function evaluateValidatedPoint(
    v: ValidatedAnsatz,
    x: number,
    y: number,
): SpinTexturePointSample | null {
    const dx = x - v.centerX;
    const dy = y - v.centerY;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
        return null;
    }
    const rho = normalizeZero(Math.hypot(dx, dy));
    if (!Number.isFinite(rho)) {
        return null;
    }
    const phi = rho === 0 ? 0 : normalizeZero(Math.atan2(dy, dx));

    if (v.geometryMode === 'uniform') {
        const theta = v.polarity === 1 ? 0 : Math.PI;
        const spinBase: SpinVector3D = [0, 0, v.polarity];
        const spin: SpinVector3D = !v.inPlaneRotation
            ? spinBase
            : [
                  normalizeZero(v.polarity * v.cosPsiIp),
                  normalizeZero(v.polarity * v.sinPsiIp),
                  0,
              ];
        return {
            x: normalizeZero(x),
            y: normalizeZero(y),
            rho,
            phi,
            u: 0,
            theta,
            azimuthPhi: v.helicityRad,
            spinBase,
            spin,
        };
    }

    if (v.geometryMode === 'domain-wall-1d') {
        const arg = dx / v.wallWidth1D;
        const theta0 =
            arg >= 40
                ? 0
                : arg <= -40
                  ? Math.PI
                  : 2 * Math.atan(Math.exp(-arg));
        const u = normalizeZero(Math.PI - theta0);
        const theta = normalizeZero(v.polarity === 1 ? theta0 : Math.PI - theta0);
        const sinTheta = normalizeZero(Math.sin(theta0));
        const cosTheta = normalizeZero(v.polarity * Math.cos(theta0));
        const mxBase = sinTheta === 0 ? 0 : normalizeZero(sinTheta * Math.cos(v.helicityRad));
        const myBase = sinTheta === 0 ? 0 : normalizeZero(sinTheta * Math.sin(v.helicityRad));
        const spinBase: SpinVector3D = [mxBase, myBase, cosTheta];
        return {
            x: normalizeZero(x),
            y: normalizeZero(y),
            rho,
            phi,
            u,
            theta,
            azimuthPhi: v.helicityRad,
            spinBase,
            spin: spinBase,
        };
    }

    const span = v.rOut - v.rIn;
    const sRaw = rho <= v.rIn ? 0 : rho >= v.rOut ? 1 : (rho - v.rIn) / span;
    const sigma = quinticSmoothstep(sRaw);
    const tPi = v.windingPiFactor * sigma;

    const u = normalizeZero(tPi * Math.PI);
    const theta = normalizeZero(v.polarity === 1 ? u : Math.PI - u);
    const azimuthPhi = normalizeZero(v.vorticity * phi + v.helicityRad);
    if (!Number.isFinite(u) || !Number.isFinite(theta) || !Number.isFinite(azimuthPhi)) {
        return null;
    }

    // Exact identity for all u: sin(pi - u) === sin(u) and cos(pi - u) === -cos(u).
    const [sinU, cosU] = sinCosPi(tPi);
    const sinTheta = sinU;
    const cosTheta = normalizeZero(v.polarity * cosU);

    let mxBase: number;
    let myBase: number;
    const mzBase = cosTheta;
    if (sinTheta === 0) {
        mxBase = 0;
        myBase = 0;
    } else {
        mxBase = normalizeZero(sinTheta * Math.cos(azimuthPhi));
        myBase = normalizeZero(sinTheta * Math.sin(azimuthPhi));
    }
    const spinBase: SpinVector3D = [mxBase, myBase, mzBase];

    let spin: SpinVector3D;
    if (!v.inPlaneRotation) {
        spin = spinBase;
    } else {
        // Proper SO(3) rotation R_z(psi_ip) * R_y(+pi/2):
        // R_y(+pi/2) maps (mx, my, mz) -> (mz, my, -mx) with det = +1.
        const x1 = mzBase;
        const y1 = myBase;
        const z1 = normalizeZero(-mxBase);
        if (v.inPlaneAzimuthRad === 0) {
            spin = [x1, y1, z1];
        } else {
            const rx = x1 * v.cosPsiIp - y1 * v.sinPsiIp;
            const ry = x1 * v.sinPsiIp + y1 * v.cosPsiIp;
            const rz = z1;
            const norm = Math.hypot(rx, ry, rz);
            spin = [
                normalizeZero(rx / norm),
                normalizeZero(ry / norm),
                normalizeZero(rz / norm),
            ];
        }
    }

    return {
        x: normalizeZero(x),
        y: normalizeZero(y),
        rho,
        phi,
        u,
        theta,
        azimuthPhi,
        spinBase,
        spin,
    };
}

function fmtMx3Scalar(x: number): string {
    const clean = normalizeZero(x);
    if (clean === 0) {
        return '0';
    }
    if (Number.isInteger(clean) && Math.abs(clean) < 1e6) {
        return clean.toString();
    }
    return Number(clean.toPrecision(8)).toString();
}

// ---------------------------------------------------------------------------
// Public API Functions
// ---------------------------------------------------------------------------

/**
 * Classifies the topological spin-texture family from unified ansatz parameters.
 * Returns `null` if input parameters fail boundary validation.
 */
export function classifySpinTextureKind(input: TopologyAnsatzInput): SpinTextureKind | null {
    const check = validateAnsatz(input);
    if (!check.ok) {
        return null;
    }
    return classifyValidatedKind(check.value);
}

/**
 * Evaluates the unified polar analytical spin-texture ansatz at Cartesian point (x, y) [m].
 * Returns `null` if ansatz parameters or coordinates (x, y) are non-finite / invalid.
 */
export function evaluateTopologicalSpinTexture(
    input: TopologyAnsatzInput,
    x: number,
    y: number,
): SpinTexturePointSample | null {
    if (!isFiniteNumber(x) || !isFiniteNumber(y)) {
        return null;
    }
    const check = validateAnsatz(input);
    if (!check.ok) {
        return null;
    }
    return evaluateValidatedPoint(check.value, x, y);
}

/**
 * Computes the exact continuum analytical Pontryagin topological charge:
 *   Q = (m / 2) * (cos(Theta(0)) - cos(Theta(R_outer)))
 * Note: Any proper global spin rotation in SO(3) (including Bimeron mode) has det(R) = +1
 * and therefore leaves Q identically invariant.
 */
export function computeAnalyticalTopologicalCharge(
    input: TopologyAnsatzInput,
): TopologyAnalyticalChargeResult {
    const check = validateAnsatz(input);
    if (!check.ok) {
        const inv = invalidResult(check.reason);
        return {
            valid: false,
            reason: check.reason,
            textureKind: null,
            theta0Rad: inv,
            thetaOuterRad: inv,
            deltaThetaRad: inv,
            cosTheta0: inv,
            cosThetaOuter: inv,
            Q: inv,
        };
    }

    const v = check.value;
    const textureKind = classifyValidatedKind(v);
    if (v.geometryMode === 'uniform') {
        const theta0 = v.polarity === 1 ? 0 : Math.PI;
        return {
            valid: true,
            textureKind,
            theta0Rad: okResult(theta0),
            thetaOuterRad: okResult(theta0),
            deltaThetaRad: okResult(0),
            cosTheta0: okResult(v.polarity),
            cosThetaOuter: okResult(v.polarity),
            Q: okResult(0, 'Spatially uniform ferromagnetic domain carries exact topological charge Q = 0'),
        };
    }
    if (v.geometryMode === 'domain-wall-1d') {
        const thetaLeft = v.polarity === 1 ? Math.PI : 0;
        const thetaRight = v.polarity === 1 ? 0 : Math.PI;
        return {
            valid: true,
            textureKind,
            theta0Rad: okResult(thetaLeft),
            thetaOuterRad: okResult(thetaRight),
            deltaThetaRad: okResult(Math.PI),
            cosTheta0: okResult(-v.polarity),
            cosThetaOuter: okResult(v.polarity),
            Q: okResult(0, '1D planar domain wall depends on a single coordinate x, so dm/dy = 0 and Q = 0 identically'),
        };
    }
    const theta0 = v.polarity === 1 ? 0 : Math.PI;
    const thetaOuter = normalizeZero(v.polarity === 1 ? v.deltaThetaRad : Math.PI - v.deltaThetaRad);

    // Exact boundary cosines without floating-point pi drift:
    const cos0 = v.polarity;
    const [, cosUOuter] = sinCosPi(v.windingPiFactor);
    const cosOuter = normalizeZero(v.polarity * cosUOuter);

    const qExact = normalizeZero(0.5 * v.vorticity * (cos0 - cosOuter));

    return {
        valid: true,
        textureKind,
        theta0Rad: okResult(theta0),
        thetaOuterRad: okResult(thetaOuter),
        deltaThetaRad: okResult(v.deltaThetaRad),
        cosTheta0: okResult(cos0),
        cosThetaOuter: okResult(cosOuter),
        Q: okResult(
            qExact,
            v.inPlaneRotation
                ? 'SO(3) global spin-space rotation preserves continuum topological charge Q identically'
                : undefined,
        ),
    };
}

/**
 * Samples the unified analytical spin texture at cell centers of a 2D Cartesian mesh
 * (Nx, Ny) spanning physical dimensions (Lx, Ly) [m].
 */
export function sampleSpinTextureGrid(
    input: TopologyAnsatzInput,
    grid: TopologyGridConfig,
): SpinTextureSampledGrid {
    const fail = (reason: string): SpinTextureSampledGrid => ({
        valid: false,
        reason,
        Nx: 0,
        Ny: 0,
        Lx: 0,
        Ly: 0,
        dx: 0,
        dy: 0,
        xCoords: [],
        yCoords: [],
        spins: [],
        flatSpins: new Float64Array(0),
    });

    const check = validateAnsatz(input);
    if (!check.ok) {
        return fail(check.reason);
    }
    if (grid === null || typeof grid !== 'object') {
        return fail('Grid configuration must be a non-null object');
    }
    if (!Number.isSafeInteger(grid.Nx) || grid.Nx < 2) {
        return fail('Grid Nx must be a safe integer >= 2');
    }
    if (!Number.isSafeInteger(grid.Ny) || grid.Ny < 2) {
        return fail('Grid Ny must be a safe integer >= 2');
    }
    const totalSites = grid.Nx * grid.Ny;
    if (!Number.isSafeInteger(totalSites) || totalSites > MAX_TOPOLOGY_GRID_SITES) {
        return fail(
            `Grid site count Nx * Ny (${totalSites}) exceeds maximum safe limit (${MAX_TOPOLOGY_GRID_SITES})`,
        );
    }
    if (!isPositiveFinite(grid.Lx) || !isPositiveFinite(grid.Ly)) {
        return fail('Physical box dimensions (Lx, Ly) [m] must be finite positive numbers (> 0)');
    }
    const boxCenterX = grid.boxCenterX ?? 0;
    const boxCenterY = grid.boxCenterY ?? 0;
    if (!isFiniteNumber(boxCenterX) || !isFiniteNumber(boxCenterY)) {
        return fail('Box center coordinates (boxCenterX, boxCenterY) must be finite numbers');
    }
    if (grid.periodic !== undefined && typeof grid.periodic !== 'boolean') {
        return fail('Grid periodic flag must be a boolean when supplied');
    }

    const { Nx, Ny } = grid;
    const Lx = normalizeZero(grid.Lx);
    const Ly = normalizeZero(grid.Ly);
    const dx = normalizeZero(Lx / Nx);
    const dy = normalizeZero(Ly / Ny);
    if (!isPositiveFinite(dx) || !isPositiveFinite(dy)) {
        return fail('Computed cell size (dx, dy) underflowed or overflowed double precision');
    }

    const xCoords: number[] = new Array<number>(Nx);
    const yCoords: number[] = new Array<number>(Ny);
    const halfNxMinus1 = 0.5 * (Nx - 1);
    const halfNyMinus1 = 0.5 * (Ny - 1);

    for (let ix = 0; ix < Nx; ix++) {
        const xc = normalizeZero(boxCenterX + (ix - halfNxMinus1) * dx);
        if (!Number.isFinite(xc)) {
            return fail('Grid x coordinate overflowed IEEE-754 double precision');
        }
        xCoords[ix] = xc;
    }
    for (let iy = 0; iy < Ny; iy++) {
        const yc = normalizeZero(boxCenterY + (iy - halfNyMinus1) * dy);
        if (!Number.isFinite(yc)) {
            return fail('Grid y coordinate overflowed IEEE-754 double precision');
        }
        yCoords[iy] = yc;
    }

    const v = check.value;
    const spins: SpinVector3D[][] = new Array<SpinVector3D[]>(Nx);
    const flatSpins = new Float64Array(3 * Nx * Ny);

    for (let ix = 0; ix < Nx; ix++) {
        const col = new Array<SpinVector3D>(Ny);
        const x = xCoords[ix]!;
        for (let iy = 0; iy < Ny; iy++) {
            const pt = evaluateValidatedPoint(v, x, yCoords[iy]!);
            if (pt === null) {
                return fail('Grid point spin evaluation overflowed IEEE-754 double precision');
            }
            col[iy] = pt.spin;
            const offset = 3 * (ix * Ny + iy);
            flatSpins[offset] = pt.spin[0];
            flatSpins[offset + 1] = pt.spin[1];
            flatSpins[offset + 2] = pt.spin[2];
        }
        spins[ix] = col;
    }

    return {
        valid: true,
        Nx,
        Ny,
        Lx,
        Ly,
        dx,
        dy,
        xCoords,
        yCoords,
        spins,
        flatSpins,
    };
}

/**
 * Prescales finite 3D spin components by max(|mx|, |my|, |mz|) before Euclidean
 * normalization so neither subnormal vectors (e.g. [5e-324, 5e-324, 0]) suffer
 * quantization error nor large finite vectors (e.g. [1.5e308, 1.5e308, 0]) overflow hypot.
 */
function normalizeSpinTuple(
    mx: number,
    my: number,
    mz: number,
): readonly [number, number, number] | null {
    if (!isFiniteNumber(mx) || !isFiniteNumber(my) || !isFiniteNumber(mz)) {
        return null;
    }
    const maxAbs = Math.max(Math.abs(mx), Math.abs(my), Math.abs(mz));
    if (!isPositiveFinite(maxAbs)) {
        return null;
    }
    const sx = mx / maxAbs;
    const sy = my / maxAbs;
    const sz = mz / maxAbs;
    const norm = Math.hypot(sx, sy, sz);
    if (!isPositiveFinite(norm)) {
        return null;
    }
    return [
        normalizeZero(sx / norm),
        normalizeZero(sy / norm),
        normalizeZero(sz / norm),
    ];
}

/**
 * Computes the signed spherical excess / solid angle Omega in (-2*pi, 2*pi) [sr] of an
 * oriented geodesic triangle (m1, m2, m3) on S^2 via Berg & Luscher (1981) / Van Oosterom & Strackee:
 *   Omega = 2 * atan2(m1 . (m2 x m3), 1 + m1.m2 + m2.m3 + m3.m1)
 */
export function computeBergLuscherSolidAngle(
    m1: SpinVector3D,
    m2: SpinVector3D,
    m3: SpinVector3D,
): QuantityResult {
    if (
        !Array.isArray(m1) ||
        !Array.isArray(m2) ||
        !Array.isArray(m3) ||
        m1.length !== 3 ||
        m2.length !== 3 ||
        m3.length !== 3 ||
        !isFiniteNumber(m1[0]) ||
        !isFiniteNumber(m1[1]) ||
        !isFiniteNumber(m1[2]) ||
        !isFiniteNumber(m2[0]) ||
        !isFiniteNumber(m2[1]) ||
        !isFiniteNumber(m2[2]) ||
        !isFiniteNumber(m3[0]) ||
        !isFiniteNumber(m3[1]) ||
        !isFiniteNumber(m3[2])
    ) {
        return invalidResult('Triangle vertices (m1, m2, m3) must be finite 3-element spin vectors');
    }
    const u1 = normalizeSpinTuple(m1[0], m1[1], m1[2]);
    const u2 = normalizeSpinTuple(m2[0], m2[1], m2[2]);
    const u3 = normalizeSpinTuple(m3[0], m3[1], m3[2]);
    if (u1 === null || u2 === null || u3 === null) {
        return invalidResult('Triangle spin vectors must be finite and non-zero');
    }

    const [u1x, u1y, u1z] = u1;
    const [u2x, u2y, u2z] = u2;
    const [u3x, u3y, u3z] = u3;

    const cx = u2y * u3z - u2z * u3y;
    const cy = u2z * u3x - u2x * u3z;
    const cz = u2x * u3y - u2y * u3x;
    const triple = normalizeZero(u1x * cx + u1y * cy + u1z * cz);

    const d12 = u1x * u2x + u1y * u2y + u1z * u2z;
    const d23 = u2x * u3x + u2y * u3y + u2z * u3z;
    const d31 = u3x * u1x + u3y * u1y + u3z * u1z;
    const denom = normalizeZero(1 + d12 + d23 + d31);

    const omega = normalizeZero(2 * Math.atan2(triple, denom));
    return okResult(omega);
}

/** Normalizes any supported 2D spin-field container into a validated unit-spin Float64Array [3 * Nx * Ny]. */
function extractNormalizedFlatSpins(
    Nx: number,
    Ny: number,
    spins: BergLuscherFieldInput['spins'],
): { ok: true; data: Float64Array } | { ok: false; reason: string } {
    const totalSites = Nx * Ny;
    if (!Number.isSafeInteger(totalSites) || !Number.isSafeInteger(3 * totalSites)) {
        return {
            ok: false,
            reason: `Grid dimensions Nx=${Nx}, Ny=${Ny} overflow safe integer indexing`,
        };
    }
    if (totalSites > MAX_TOPOLOGY_GRID_SITES) {
        return {
            ok: false,
            reason: `Grid site count Nx * Ny (${totalSites}) exceeds maximum safe limit (${MAX_TOPOLOGY_GRID_SITES})`,
        };
    }

    if (spins instanceof Float64Array) {
        if (spins.length !== 3 * totalSites) {
            return {
                ok: false,
                reason: `Float64Array spin field length (${spins.length}) must equal 3 * Nx * Ny (${3 * totalSites})`,
            };
        }
        const out = new Float64Array(3 * totalSites);
        for (let idx = 0; idx < totalSites; idx++) {
            const base = 3 * idx;
            const mx = spins[base];
            const my = spins[base + 1];
            const mz = spins[base + 2];
            if (!isFiniteNumber(mx) || !isFiniteNumber(my) || !isFiniteNumber(mz)) {
                return { ok: false, reason: `Non-finite spin component encountered at flat site index ${idx}` };
            }
            const unit = normalizeSpinTuple(mx, my, mz);
            if (unit === null) {
                return { ok: false, reason: `Zero-magnitude spin vector encountered at flat site index ${idx}` };
            }
            out[base] = unit[0];
            out[base + 1] = unit[1];
            out[base + 2] = unit[2];
        }
        return { ok: true, data: out };
    }

    if (!Array.isArray(spins)) {
        return { ok: false, reason: 'spins must be a 2D array, 1D tuple array, or Float64Array' };
    }

    // Because Nx >= 2 and Ny >= 2, Nx < Nx * Ny === totalSites strictly, so 2D [Nx][Ny] and 1D [Nx * Ny] lengths are disjoint.
    if (spins.length === Nx) {
        const grid2d = spins as readonly (readonly SpinVector3D[])[];
        for (let ix = 0; ix < Nx; ix++) {
            const col = grid2d[ix];
            if (!Array.isArray(col) || col.length !== Ny) {
                return {
                    ok: false,
                    reason: `2D spin column spins[${ix}] must be an array of length Ny (${Ny})`,
                };
            }
        }
        const out = new Float64Array(3 * totalSites);
        for (let ix = 0; ix < Nx; ix++) {
            const col = grid2d[ix];
            for (let iy = 0; iy < Ny; iy++) {
                const v = col[iy];
                if (!Array.isArray(v) || v.length !== 3) {
                    return {
                        ok: false,
                        reason: `Spin entry spins[${ix}][${iy}] must be a 3-element [mx, my, mz] tuple`,
                    };
                }
                const [mx, my, mz] = v;
                if (!isFiniteNumber(mx) || !isFiniteNumber(my) || !isFiniteNumber(mz)) {
                    return { ok: false, reason: `Non-finite spin component at spins[${ix}][${iy}]` };
                }
                const unit = normalizeSpinTuple(mx, my, mz);
                if (unit === null) {
                    return { ok: false, reason: `Zero-magnitude spin vector at spins[${ix}][${iy}]` };
                }
                const base = 3 * (ix * Ny + iy);
                out[base] = unit[0];
                out[base + 1] = unit[1];
                out[base + 2] = unit[2];
            }
        }
        return { ok: true, data: out };
    }

    if (spins.length === totalSites) {
        const flatTuples = spins as readonly SpinVector3D[];
        const out = new Float64Array(3 * totalSites);
        for (let idx = 0; idx < totalSites; idx++) {
            const v = flatTuples[idx];
            if (!Array.isArray(v) || v.length !== 3) {
                return {
                    ok: false,
                    reason: `Flat spin entry spins[${idx}] must be a 3-element [mx, my, mz] tuple`,
                };
            }
            const [mx, my, mz] = v;
            if (!isFiniteNumber(mx) || !isFiniteNumber(my) || !isFiniteNumber(mz)) {
                return { ok: false, reason: `Non-finite spin component at spins[${idx}]` };
            }
            const unit = normalizeSpinTuple(mx, my, mz);
            if (unit === null) {
                return { ok: false, reason: `Zero-magnitude spin vector at spins[${idx}]` };
            }
            const base = 3 * idx;
            out[base] = unit[0];
            out[base + 1] = unit[1];
            out[base + 2] = unit[2];
        }
        return { ok: true, data: out };
    }

    return {
        ok: false,
        reason: `Spin array dimensions do not match [Nx=${Nx}][Ny=${Ny}] or flat length Nx*Ny=${totalSites}`,
    };
}

/** Kahan's numerically stable angle [rad] in [0, pi] between two unit vectors. */
function unitVectorAngleRad(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
): number {
    const diffNorm = Math.hypot(ax - bx, ay - by, az - bz);
    const sumNorm = Math.hypot(ax + bx, ay + by, az + bz);
    return 2 * Math.atan2(diffNorm, sumNorm);
}

/**
 * Evaluates the discrete Berg-Luscher (1981) solid-angle topological charge Q_BL on a 2D
 * spin vector field by triangulating each elementary plaquette (i, j) -> (i+1, j) ->
 * (i+1, j+1) -> (i, j+1) into two positively oriented counter-clockwise triangles:
 *   T1 = (m_{i,j}, m_{i+1,j}, m_{i+1,j+1})
 *   T2 = (m_{i,j}, m_{i+1,j+1}, m_{i,j+1})
 */
export function computeBergLuscherTopologicalCharge(
    field: BergLuscherFieldInput,
): BergLuscherDiscretizationResult {
    const makeInvalid = (reason: string): BergLuscherDiscretizationResult => {
        const inv = invalidResult(reason);
        return {
            valid: false,
            reason,
            Nx: 0,
            Ny: 0,
            periodic: false,
            plaquetteCount: 0,
            triangleCount: 0,
            exceptionalTriangleCount: 0,
            Q_BL: inv,
            Q_analytical: inv,
            absError: inv,
            relativeError: inv,
            maxNeighborAngleDeg: inv,
            health: 'invalid',
            diagnosticsNote: reason,
        };
    };

    if (field === null || typeof field !== 'object') {
        return makeInvalid('Berg-Luscher field input must be a non-null object');
    }
    if (!Number.isSafeInteger(field.Nx) || field.Nx < 2) {
        return makeInvalid('Grid Nx must be a safe integer >= 2');
    }
    if (!Number.isSafeInteger(field.Ny) || field.Ny < 2) {
        return makeInvalid('Grid Ny must be a safe integer >= 2');
    }
    const periodic = field.periodic ?? false;
    if (typeof periodic !== 'boolean') {
        return makeInvalid('periodic flag must be a boolean');
    }
    if (field.analyticalCharge !== undefined && !isFiniteNumber(field.analyticalCharge)) {
        return makeInvalid('analyticalCharge must be a finite number when supplied');
    }

    const extracted = extractNormalizedFlatSpins(field.Nx, field.Ny, field.spins);
    if (!extracted.ok) {
        return makeInvalid(extracted.reason);
    }

    const { Nx, Ny } = field;
    const data = extracted.data;
    const iLimit = periodic ? Nx : Nx - 1;
    const jLimit = periodic ? Ny : Ny - 1;

    let omegaSum = 0;
    let omegaComp = 0; // Kahan-Babushka compensated summation for high-resolution grids
    let exceptionalCount = 0;

    const addOmega = (o1: number, o2: number, o3: number): void => {
        const m1x = data[o1];
        const m1y = data[o1 + 1];
        const m1z = data[o1 + 2];
        const m2x = data[o2];
        const m2y = data[o2 + 1];
        const m2z = data[o2 + 2];
        const m3x = data[o3];
        const m3y = data[o3 + 1];
        const m3z = data[o3 + 2];

        const cx = m2y * m3z - m2z * m3y;
        const cy = m2z * m3x - m2x * m3z;
        const cz = m2x * m3y - m2y * m3x;
        const triple = normalizeZero(m1x * cx + m1y * cy + m1z * cz);

        const d12 = m1x * m2x + m1y * m2y + m1z * m2z;
        const d23 = m2x * m3x + m2y * m3y + m2z * m3z;
        const d31 = m3x * m1x + m3y * m1y + m3z * m1z;
        const denom = normalizeZero(1 + d12 + d23 + d31);

        if (denom <= 0) {
            exceptionalCount += 1;
        }

        const omega = 2 * Math.atan2(triple, denom);
        const y = omega - omegaComp;
        const t = omegaSum + y;
        omegaComp = t - omegaSum - y;
        omegaSum = t;
    };

    for (let ix = 0; ix < iLimit; ix++) {
        const ixNext = (ix + 1) % Nx;
        for (let iy = 0; iy < jLimit; iy++) {
            const iyNext = (iy + 1) % Ny;
            const o00 = 3 * (ix * Ny + iy);
            const o10 = 3 * (ixNext * Ny + iy);
            const o11 = 3 * (ixNext * Ny + iyNext);
            const o01 = 3 * (ix * Ny + iyNext);

            // T1 = (m_{i,j}, m_{i+1,j}, m_{i+1,j+1})
            addOmega(o00, o10, o11);
            // T2 = (m_{i,j}, m_{i+1,j+1}, m_{i,j+1})
            addOmega(o00, o11, o01);
        }
    }

    // Nearest-neighbor orthogonal bond angles across active horizontal and vertical links:
    let maxAngleRad = 0;
    for (let ix = 0; ix < iLimit; ix++) {
        const ixNext = (ix + 1) % Nx;
        for (let iy = 0; iy < Ny; iy++) {
            const oA = 3 * (ix * Ny + iy);
            const oB = 3 * (ixNext * Ny + iy);
            const ang = unitVectorAngleRad(
                data[oA],
                data[oA + 1],
                data[oA + 2],
                data[oB],
                data[oB + 1],
                data[oB + 2],
            );
            if (ang > maxAngleRad) {
                maxAngleRad = ang;
            }
        }
    }
    for (let ix = 0; ix < Nx; ix++) {
        for (let iy = 0; iy < jLimit; iy++) {
            const iyNext = (iy + 1) % Ny;
            const oA = 3 * (ix * Ny + iy);
            const oB = 3 * (ix * Ny + iyNext);
            const ang = unitVectorAngleRad(
                data[oA],
                data[oA + 1],
                data[oA + 2],
                data[oB],
                data[oB + 1],
                data[oB + 2],
            );
            if (ang > maxAngleRad) {
                maxAngleRad = ang;
            }
        }
    }

    const qBL = normalizeZero(omegaSum / (4 * Math.PI));
    const maxNeighborAngleDeg = normalizeZero(maxAngleRad * RAD_TO_DEG);
    const plaquetteCount = iLimit * jLimit;
    const triangleCount = 2 * plaquetteCount;

    let qAnalyticalRes: QuantityResult;
    let absErrorRes: QuantityResult;
    let relErrorRes: QuantityResult;
    let absErrVal: number | null = null;

    if (field.analyticalCharge === undefined) {
        const reason = 'Analytical reference charge Q was not provided for raw spin-field evaluation';
        qAnalyticalRes = naResult(reason);
        absErrorRes = naResult(reason);
        relErrorRes = naResult(reason);
    } else {
        const qExact = normalizeZero(field.analyticalCharge);
        absErrVal = normalizeZero(Math.abs(qBL - qExact));
        qAnalyticalRes = okResult(qExact);
        absErrorRes = okResult(absErrVal);
        if (qExact === 0) {
            relErrorRes = naResult(
                'Analytical topological charge Q = 0; relative error is undefined (inspect absError)',
            );
        } else {
            relErrorRes = okResult(normalizeZero(absErrVal / Math.abs(qExact)));
        }
    }

    let health: BergLuscherHealthStatus;
    let diagnosticsNote: string;

    if (
        exceptionalCount > 0 ||
        maxNeighborAngleDeg > 60 ||
        (absErrVal !== null && absErrVal > 0.1)
    ) {
        health = 'degraded';
        diagnosticsNote =
            `Coarse-grid lattice degradation detected (max neighbor spin angle = ${maxNeighborAngleDeg.toFixed(2)} deg` +
            `, exceptional triangles = ${exceptionalCount}` +
            (absErrVal !== null ? `, |Q_BL - Q| = ${absErrVal.toExponential(3)}` : '') +
            '): refine mesh (Nx, Ny) or enlarge sampling box to prevent topological charge loss / antipodal folding.';
    } else if (maxNeighborAngleDeg > 30 || (absErrVal !== null && absErrVal > 0.02)) {
        health = 'warning';
        diagnosticsNote =
            `Moderate lattice coarseness (max neighbor spin angle = ${maxNeighborAngleDeg.toFixed(2)} deg` +
            (absErrVal !== null ? `, |Q_BL - Q| = ${absErrVal.toExponential(3)}` : '') +
            '): topological sector is resolved, but continuum exchange/DMI finite differences require finer cells (< 30 deg).';
    } else {
        health = 'healthy';
        diagnosticsNote =
            `Well-resolved continuum spin texture (max neighbor spin angle = ${maxNeighborAngleDeg.toFixed(2)} deg <= 30 deg, 0 exceptional triangles` +
            (absErrVal !== null ? `, |Q_BL - Q| = ${absErrVal.toExponential(3)}` : '') +
            ').';
    }

    return {
        valid: true,
        Nx,
        Ny,
        periodic,
        plaquetteCount,
        triangleCount,
        exceptionalTriangleCount: exceptionalCount,
        Q_BL: okResult(qBL),
        Q_analytical: qAnalyticalRes,
        absError: absErrorRes,
        relativeError: relErrorRes,
        maxNeighborAngleDeg: okResult(maxNeighborAngleDeg),
        health,
        diagnosticsNote,
    };
}

/**
 * Classifies qualitative zero-tilt (normal-incidence) Fresnel LTEM magnetic contrast
 * visibility and spatial symmetry from the z-component of the in-plane magnetization curl:
 *   (curl m_perp)_z = dm_y/dx - dm_x/dy.
 * Returns `null` if ansatz parameters fail boundary validation.
 */
export function classifyLtemFresnelVisibility(
    input: TopologyAnsatzInput,
): LtemFresnelVisibility | null {
    const check = validateAnsatz(input);
    if (!check.ok) {
        return null;
    }
    const v = check.value;
    if (v.geometryMode === 'uniform') {
        return {
            visibility: 'invisible',
            pattern: 'none-curl-free',
            requiresSampleTilt: false,
            blochContrastAmplitudeFactor: 0,
            azimuthalLobeCount: 0,
            radialRingCount: 0,
            curlMechanismSummary:
                'Spatially uniform single-domain magnetization has zero spatial gradients (dm/dx = dm/dy = 0), producing zero Fresnel defocus magnetic contrast at both zero tilt and tilted incidence.',
        };
    }
    if (v.geometryMode === 'domain-wall-1d') {
        const absSin = normalizeZero(Math.abs(Math.sin(v.helicityRad)));
        const absCos = normalizeZero(Math.abs(Math.cos(v.helicityRad)));
        if (absSin <= HELICITY_PURE_TOL) {
            return {
                visibility: 'invisible',
                pattern: 'none-curl-free',
                requiresSampleTilt: true,
                blochContrastAmplitudeFactor: 0,
                azimuthalLobeCount: 0,
                radialRingCount: 0,
                curlMechanismSummary:
                    '1D pure Neel wall (m_x != 0, m_y = 0 along x) is curl-free ((curl m_perp)_z = dm_y/dx - dm_x/dy = 0) and invisible in zero-tilt Fresnel LTEM; tilting the specimen around x projects -(dm_z/dx)*tan(beta) into a bright or dark Fresnel wall line.',
            };
        }
        if (absCos <= HELICITY_PURE_TOL) {
            return {
                visibility: 'visible',
                pattern: 'axisymmetric-spot',
                requiresSampleTilt: false,
                blochContrastAmplitudeFactor: 1,
                azimuthalLobeCount: 1,
                radialRingCount: 1,
                curlMechanismSummary:
                    '1D pure Bloch wall (m_y != 0 parallel to wall) generates non-zero (curl m_perp)_z = dm_y/dx across x = x0, deflecting Lorentz electrons convergently or divergently into a classic bright or dark Fresnel domain-wall line at zero sample tilt.',
            };
        }
        return {
            visibility: 'partially-visible',
            pattern: 'axisymmetric-spot',
            requiresSampleTilt: false,
            blochContrastAmplitudeFactor: absSin,
            azimuthalLobeCount: 1,
            radialRingCount: 1,
            curlMechanismSummary:
                `1D mixed Bloch-Neel domain wall exhibits zero-tilt Fresnel wall contrast proportional to its tangential Bloch component |sin(gamma_h)| = ${absSin.toFixed(4)}.`,
        };
    }
    const ringCount = v.windingMode === 'meron' ? 1 : v.radialWindingK;

    if (v.inPlaneRotation) {
        const lobes = 2 * Math.max(1, Math.abs(v.vorticity));
        return {
            visibility: 'visible',
            pattern: 'bimeron-dipolar',
            requiresSampleTilt: false,
            blochContrastAmplitudeFactor: 1,
            azimuthalLobeCount: lobes,
            radialRingCount: ringCount,
            curlMechanismSummary:
                'In-plane SO(3)-rotated Bimeron embeds paired meron/antimeron vortex-antivortex circulation within an in-plane ferromagnetic background, producing non-zero (curl m_perp)_z = dm_y/dx - dm_x/dy and asymmetric paired bright/dark dipolar Fresnel LTEM contrast at zero sample tilt.',
        };
    }

    if (v.vorticity === 1) {
        const absSinGamma = normalizeZero(Math.abs(Math.sin(v.helicityRad)));
        const absCosGamma = normalizeZero(Math.abs(Math.cos(v.helicityRad)));
        const ringPattern: LtemContrastPattern =
            ringCount >= 2 ? 'axisymmetric-concentric-rings' : 'axisymmetric-spot';

        if (absSinGamma <= HELICITY_PURE_TOL) {
            return {
                visibility: 'invisible',
                pattern: 'none-curl-free',
                requiresSampleTilt: true,
                blochContrastAmplitudeFactor: 0,
                azimuthalLobeCount: 0,
                radialRingCount: 0,
                curlMechanismSummary:
                    'Axisymmetric m = +1 pure Neel texture (sin(gamma_h) = 0) has purely radial, curl-free in-plane magnetization ((curl m_perp)_z = 0 everywhere). Surface demagnetizing stray fields cancel the internal in-plane magnetic induction along the normal electron beam, rendering zero-tilt Fresnel LTEM contrast invisible; sample tilt is required to project m_z.',
            };
        }

        if (absCosGamma <= HELICITY_PURE_TOL) {
            const signNote = Math.sin(v.helicityRad) >= 0 ? 'CCW (+pi/2)' : 'CW (-pi/2)';
            return {
                visibility: 'visible',
                pattern: ringPattern,
                requiresSampleTilt: false,
                blochContrastAmplitudeFactor: 1,
                azimuthalLobeCount: 0,
                radialRingCount: ringCount,
                curlMechanismSummary:
                    ringCount >= 2
                        ? `Axisymmetric m = +1 pure Bloch multi-pi texture (${signNote}, |sin(gamma_h)| = 1, k = ${ringCount}) generates alternating azimuthal solenoid-like (curl m_perp)_z rings, producing ${ringCount} strong concentric bright/dark Fresnel LTEM rings at zero tilt (reversing contrast sign with sin(gamma_h) and defocus).`
                        : `Axisymmetric m = +1 pure Bloch texture (${signNote}, |sin(gamma_h)| = 1) maximizes tangential circulation (curl m_perp)_z, producing strong circular bright/dark Fresnel LTEM spot contrast at zero sample tilt (reversing contrast sign with sin(gamma_h) and defocus).`,
            };
        }

        return {
            visibility: 'partially-visible',
            pattern: ringPattern,
            requiresSampleTilt: false,
            blochContrastAmplitudeFactor: absSinGamma,
            azimuthalLobeCount: 0,
            radialRingCount: ringCount,
            curlMechanismSummary:
                `Axisymmetric m = +1 mixed Bloch-Neel helicity exhibits partial zero-tilt circular Fresnel LTEM contrast scaling with |sin(gamma_h)| = ${absSinGamma.toFixed(4)}; only the tangential Bloch component contributes to (curl m_perp)_z at normal incidence while the radial Neel component cos(gamma_h) remains curl-free.`,
        };
    }

    const lobeCount = 2 * Math.abs(v.vorticity - 1);
    if (v.vorticity === -1) {
        return {
            visibility: 'visible',
            pattern: 'cloverleaf-quadrupolar',
            requiresSampleTilt: false,
            blochContrastAmplitudeFactor: 1,
            azimuthalLobeCount: 4,
            radialRingCount: ringCount,
            curlMechanismSummary:
                'Antiskyrmion / antimeron vorticity (m = -1) sweeps alternating Bloch and Neel cross-sections around the azimuth ((curl m_perp)_z ~ sin(-2*phi + gamma_h)), producing a 4-lobe (2 bright + 2 dark) cloverleaf Fresnel LTEM contrast pattern at zero tilt for all helicities gamma_h (changing gamma_h rigidly rotates the cloverleaf in-plane).',
        };
    }

    return {
        visibility: 'visible',
        pattern: 'multipolar-alternating-lobes',
        requiresSampleTilt: false,
        blochContrastAmplitudeFactor: 1,
        azimuthalLobeCount: lobeCount,
        radialRingCount: ringCount,
        curlMechanismSummary:
            `Non-unit vorticity (m = ${v.vorticity}) modulates (curl m_perp)_z proportional to sin((${v.vorticity - 1})*phi + gamma_h), producing ${lobeCount} azimuthally alternating bright/dark multipolar Fresnel LTEM lobes (2*|m - 1|-fold lobe count) visible at zero sample tilt.`,
    };
}

/**
 * Classifies Fresnel LTEM magnetic contrast visibility under specimen tilt angle `tiltDeg` [deg]
 * around the in-plane x-axis in the thin-sample projection approximation (`|tiltDeg| <= 75`).
 * At `tiltDeg = 0`, matches `classifyLtemFresnelVisibility` identically.
 * Returns `null` if ansatz parameters or `tiltDeg` fail boundary validation.
 */
export function classifyTiltedLtemFresnelVisibility(
    input: TopologyAnsatzInput,
    tiltDeg = 0,
): LtemFresnelVisibility | null {
    if (!isFiniteNumber(tiltDeg) || Math.abs(tiltDeg) > MAX_LTEM_TILT_DEG) {
        return null;
    }
    const cleanTiltDeg = normalizeZero(tiltDeg);
    const zeroTilt = classifyLtemFresnelVisibility(input);
    if (zeroTilt === null || cleanTiltDeg === 0) {
        return zeroTilt;
    }

    const check = validateAnsatz(input);
    if (!check.ok) {
        return null;
    }
    const v = check.value;
    if (v.geometryMode === 'uniform') {
        return zeroTilt;
    }
    if (v.geometryMode === 'domain-wall-1d') {
        const signLabel = cleanTiltDeg > 0 ? `+${cleanTiltDeg}` : `${cleanTiltDeg}`;
        return {
            visibility: 'visible',
            pattern: 'tilted-bipolar-crescent',
            requiresSampleTilt: false,
            blochContrastAmplitudeFactor: zeroTilt.blochContrastAmplitudeFactor,
            azimuthalLobeCount: 1,
            radialRingCount: 1,
            curlMechanismSummary:
                `Under specimen tilt beta = ${signLabel} deg around the x-axis, -(dm_z/dx)*tan(beta) projects the out-of-plane domain transition across x = x0 into visible Fresnel wall contrast (revealing pure 1D Neel walls and inverting OOP contrast under beta -> -beta).`,
        };
    }
    const ringCount = v.windingMode === 'meron' ? 1 : v.radialWindingK;
    const signLabel = cleanTiltDeg > 0 ? `+${cleanTiltDeg}` : `${cleanTiltDeg}`;

    if (!v.inPlaneRotation && v.vorticity === 1) {
        const absSinGamma = normalizeZero(Math.abs(Math.sin(v.helicityRad)));
        if (absSinGamma <= HELICITY_PURE_TOL) {
            return {
                visibility: 'visible',
                pattern: 'tilted-bipolar-crescent',
                requiresSampleTilt: false,
                blochContrastAmplitudeFactor: 0,
                azimuthalLobeCount: 2,
                radialRingCount: ringCount,
                curlMechanismSummary:
                    `Under thin-sample specimen tilt beta = ${signLabel} deg around the x-axis, the projected path length t/cos(beta) and foreshortened derivative d/dY = (1/cos(beta))*d/dy yield C_eff = (dm_y/dx - (1/cos^2(beta))*dm_x/dy) - (dm_z/dx)*tan(beta) at y = Y/cos(beta), breaking radial curl cancellation of pure Neel textures and producing dominant bipolar bright/dark crescent Fresnel LTEM contrast whose OOP gradient term inverts sign under beta -> -beta.`,
            };
        }
        return {
            visibility: 'visible',
            pattern:
                absSinGamma < 1 - HELICITY_PURE_TOL
                    ? 'tilted-bipolar-crescent'
                    : zeroTilt.pattern,
            requiresSampleTilt: false,
            blochContrastAmplitudeFactor: zeroTilt.blochContrastAmplitudeFactor,
            azimuthalLobeCount: absSinGamma < 1 - HELICITY_PURE_TOL ? 2 : 0,
            radialRingCount: ringCount,
            curlMechanismSummary:
                `Under thin-sample specimen tilt beta = ${signLabel} deg around the x-axis, C_eff = (dm_y/dx - (1/cos^2(beta))*dm_x/dy) - (dm_z/dx)*tan(beta) superposes the foreshortened in-plane curl term with the tilt-projected OOP gradient -(dm_z/dx)*tan(beta) at y = Y/cos(beta).`,
        };
    }

    return {
        ...zeroTilt,
        requiresSampleTilt: false,
        curlMechanismSummary:
            `${zeroTilt.curlMechanismSummary} Under specimen tilt beta = ${signLabel} deg, C_eff = (dm_y/dx - (1/cos^2(beta))*dm_x/dy) - (dm_z/dx)*tan(beta) includes projected path-length and d/dY foreshortening along y.`,
    };
}

/**
 * Evaluates the thin-sample tilted Fresnel LTEM effective phase-curl source field on an
 * `(Nx, Ny)` detector grid for specimen tilt angle `beta` (`tiltDeg` in `[-75, +75]` deg)
 * around the in-plane x-axis:
 *
 *   C_eff(X, Y; beta) = [(dm_y/dx - (1 / cos^2(beta)) * dm_x/dy) - (dm_z/dx) * tan(beta)]_{(x = X, y = Y / cos(beta))}
 *
 * The `1 / cos^2(beta)` factor combines the tilted beam path length `t / cos(beta)` on `M_X = M_s m_x`
 * with the foreshortened detector derivative `d/dY = (1 / cos(beta)) d/dy` (whereas on
 * `M_Y = M_s (m_y cos(beta) - m_z sin(beta))`, `cos(beta)` cancels `1 / cos(beta)` in `m_y`
 * and yields `-m_z tan(beta)`). Preserves exact IEEE-754 parity with zero-tilt
 * `(curl m_perp)_z = dm_y/dx - dm_x/dy` at `tiltDeg = 0`, produces bipolar bright/dark crescent
 * contrast on pure Neel skyrmions at non-zero tilt, and satisfies exact sign inversion
 * `C_eff(X, Y; -beta) = -C_eff(X, Y; +beta)` whenever `m_x = m_y = 0` (or along `dm_y/dx = dm_x/dy = 0`).
 */
export function computeTiltedFresnelPhaseGradientGrid(
    grid: SpinTextureSampledGrid,
    options?: TiltedFresnelLtemOptions,
): TiltedFresnelFieldResult {
    const fail = (reason: string): TiltedFresnelFieldResult => ({
        valid: false,
        reason,
        Nx: 0,
        Ny: 0,
        tiltDeg: 0,
        tiltRad: 0,
        tanBeta: 0,
        foreshorteningCosBeta: 1,
        maxAbsZeroTiltCurlZ: 0,
        maxAbsEffectiveCurlZ: 0,
        effectiveCurlField: new Float64Array(0),
    });

    if (grid === null || typeof grid !== 'object' || !grid.valid) {
        return fail('Sampled spin-texture grid must be a valid SpinTextureSampledGrid');
    }
    const { Nx, Ny, dx, dy, flatSpins } = grid;
    if (
        !Number.isSafeInteger(Nx) ||
        Nx < 2 ||
        !Number.isSafeInteger(Ny) ||
        Ny < 2 ||
        !isPositiveFinite(dx) ||
        !isPositiveFinite(dy) ||
        !(flatSpins instanceof Float64Array) ||
        flatSpins.length !== 3 * Nx * Ny
    ) {
        return fail('Sampled spin-texture grid has invalid dimensions, cell spacing, or flatSpins buffer');
    }
    const totalSites = Nx * Ny;
    if (!Number.isSafeInteger(totalSites) || totalSites > MAX_TOPOLOGY_GRID_SITES) {
        return fail(`Grid site count Nx * Ny (${totalSites}) exceeds maximum safe limit (${MAX_TOPOLOGY_GRID_SITES})`);
    }

    if (options !== undefined && (options === null || typeof options !== 'object')) {
        return fail('TiltedFresnelLtemOptions must be an object when supplied');
    }
    const rawTiltDeg = options?.tiltDeg ?? 0;
    if (!isFiniteNumber(rawTiltDeg)) {
        return fail('Specimen tilt angle tiltDeg [deg] must be a finite number');
    }
    if (Math.abs(rawTiltDeg) > MAX_LTEM_TILT_DEG) {
        return fail(
            `Specimen tilt angle |tiltDeg| (${Math.abs(rawTiltDeg)} deg) exceeds thin-sample limit (${MAX_LTEM_TILT_DEG} deg)`,
        );
    }
    if (options?.periodic !== undefined && typeof options.periodic !== 'boolean') {
        return fail('periodic option must be a boolean when supplied');
    }

    const periodic = options?.periodic === true;
    const cleanTiltDeg = normalizeZero(rawTiltDeg);
    const tiltRad = cleanTiltDeg === 0 ? 0 : normalizeZero((cleanTiltDeg * Math.PI) / 180);
    const tanBeta = cleanTiltDeg === 0 ? 0 : normalizeZero(Math.tan(tiltRad));
    const cosBeta = cleanTiltDeg === 0 ? 1 : normalizeZero(Math.cos(tiltRad));
    const invCos2Beta = cleanTiltDeg === 0 ? 1 : 1 / (cosBeta * cosBeta);

    if (!isFiniteNumber(tanBeta) || !isPositiveFinite(cosBeta) || !isPositiveFinite(invCos2Beta)) {
        return fail('Computed tilt projection factors tan(beta) or cos(beta) are out of domain');
    }

    const getComp = (ix: number, iy: number, comp: 0 | 1 | 2): number =>
        flatSpins[3 * (ix * Ny + iy) + comp] ?? 0;
    const wrapX = (i: number): number => ((i % Nx) + Nx) % Nx;
    const wrapY = (j: number): number => ((j % Ny) + Ny) % Ny;

    const derivX = (iy: number, ix: number, comp: 0 | 1 | 2): number => {
        if (periodic && Nx >= 5) {
            return (
                (-getComp(wrapX(ix + 2), iy, comp) +
                    8 * getComp(wrapX(ix + 1), iy, comp) -
                    8 * getComp(wrapX(ix - 1), iy, comp) +
                    getComp(wrapX(ix - 2), iy, comp)) /
                (12 * dx)
            );
        }
        if (ix >= 2 && ix <= Nx - 3) {
            return (
                (-getComp(ix + 2, iy, comp) +
                    8 * getComp(ix + 1, iy, comp) -
                    8 * getComp(ix - 1, iy, comp) +
                    getComp(ix - 2, iy, comp)) /
                (12 * dx)
            );
        }
        if (ix >= 1 && ix <= Nx - 2) {
            return (getComp(ix + 1, iy, comp) - getComp(ix - 1, iy, comp)) / (2 * dx);
        }
        if (ix === 0) {
            return (getComp(1, iy, comp) - getComp(0, iy, comp)) / dx;
        }
        return (getComp(Nx - 1, iy, comp) - getComp(Nx - 2, iy, comp)) / dx;
    };

    const derivY = (ix: number, iy: number, comp: 0 | 1 | 2): number => {
        if (periodic && Ny >= 5) {
            return (
                (-getComp(ix, wrapY(iy + 2), comp) +
                    8 * getComp(ix, wrapY(iy + 1), comp) -
                    8 * getComp(ix, wrapY(iy - 1), comp) +
                    getComp(ix, wrapY(iy - 2), comp)) /
                (12 * dy)
            );
        }
        if (iy >= 2 && iy <= Ny - 3) {
            return (
                (-getComp(ix, iy + 2, comp) +
                    8 * getComp(ix, iy + 1, comp) -
                    8 * getComp(ix, iy - 1, comp) +
                    getComp(ix, iy - 2, comp)) /
                (12 * dy)
            );
        }
        if (iy >= 1 && iy <= Ny - 2) {
            return (getComp(ix, iy + 1, comp) - getComp(ix, iy - 1, comp)) / (2 * dy);
        }
        if (iy === 0) {
            return (getComp(ix, 1, comp) - getComp(ix, 0, comp)) / dy;
        }
        return (getComp(ix, Ny - 1, comp) - getComp(ix, Ny - 2, comp)) / dy;
    };

    const sampleCurl = new Float64Array(totalSites);
    let maxAbsZeroCurl = 0;

    for (let ix = 0; ix < Nx; ix++) {
        for (let iy = 0; iy < Ny; iy++) {
            const dmyDx = derivX(iy, ix, 1);
            const dmxDy = derivY(ix, iy, 0);
            const zeroCurlRaw = dmyDx - dmxDy;
            const zeroCurl = Number.isFinite(zeroCurlRaw) ? normalizeZero(zeroCurlRaw) : 0;
            const absZero = Math.abs(zeroCurl);
            if (absZero > maxAbsZeroCurl) {
                maxAbsZeroCurl = absZero;
            }

            let cEffSample = zeroCurl;
            if (cleanTiltDeg !== 0) {
                const dmzDx = derivX(iy, ix, 2);
                const tiltedRaw = dmyDx - invCos2Beta * dmxDy - dmzDx * tanBeta;
                cEffSample = Number.isFinite(tiltedRaw) ? normalizeZero(tiltedRaw) : 0;
            }
            sampleCurl[ix * Ny + iy] = cEffSample;
        }
    }

    if (cleanTiltDeg === 0) {
        return {
            valid: true,
            Nx,
            Ny,
            tiltDeg: 0,
            tiltRad: 0,
            tanBeta: 0,
            foreshorteningCosBeta: 1,
            maxAbsZeroTiltCurlZ: normalizeZero(maxAbsZeroCurl),
            maxAbsEffectiveCurlZ: normalizeZero(maxAbsZeroCurl),
            effectiveCurlField: sampleCurl,
        };
    }

    // Resample onto detector grid with geometric foreshortening Y = y * cos(beta) -> y = Y / cos(beta)
    const detectorCurl = new Float64Array(totalSites);
    const halfNyMinus1 = 0.5 * (Ny - 1);
    let maxAbsDetectorCurl = 0;

    for (let iyDet = 0; iyDet < Ny; iyDet++) {
        const uY = halfNyMinus1 + (iyDet - halfNyMinus1) / cosBeta;
        if (periodic) {
            const wrapped = ((uY % Ny) + Ny) % Ny;
            const j0 = Math.floor(wrapped) % Ny;
            const j1 = (j0 + 1) % Ny;
            const frac = wrapped - Math.floor(wrapped);
            const w0 = 1 - frac;
            for (let ix = 0; ix < Nx; ix++) {
                const base = ix * Ny;
                const interp = w0 * (sampleCurl[base + j0] ?? 0) + frac * (sampleCurl[base + j1] ?? 0);
                const cleanVal = Number.isFinite(interp) ? normalizeZero(interp) : 0;
                detectorCurl[base + iyDet] = cleanVal;
                const absVal = Math.abs(cleanVal);
                if (absVal > maxAbsDetectorCurl) {
                    maxAbsDetectorCurl = absVal;
                }
            }
        } else if (uY >= 0 && uY <= Ny - 1) {
            const j0 = Math.min(Ny - 1, Math.floor(uY));
            const j1 = Math.min(Ny - 1, j0 + 1);
            const frac = uY - j0;
            const w0 = 1 - frac;
            for (let ix = 0; ix < Nx; ix++) {
                const base = ix * Ny;
                const interp = w0 * (sampleCurl[base + j0] ?? 0) + frac * (sampleCurl[base + j1] ?? 0);
                const cleanVal = Number.isFinite(interp) ? normalizeZero(interp) : 0;
                detectorCurl[base + iyDet] = cleanVal;
                const absVal = Math.abs(cleanVal);
                if (absVal > maxAbsDetectorCurl) {
                    maxAbsDetectorCurl = absVal;
                }
            }
        }
        // Outside [0, Ny - 1] in non-periodic uniform background: gradient vanishes -> detectorCurl = 0
    }

    return {
        valid: true,
        Nx,
        Ny,
        tiltDeg: cleanTiltDeg,
        tiltRad,
        tanBeta,
        foreshorteningCosBeta: cosBeta,
        maxAbsZeroTiltCurlZ: normalizeZero(maxAbsZeroCurl),
        maxAbsEffectiveCurlZ: normalizeZero(maxAbsDetectorCurl),
        effectiveCurlField: detectorCurl,
    };
}

/**
 * Generates deterministic MuMax3 (.mx3) initialization snippets and convention notes.
 * Emits built-in `neelskyrmion(chirality, core_pol)` or `blochskyrmion(chirality, core_pol)`
 * when applicable (`m = +1, k = 1, OOP`), plus explicit coordinate-wise `.mx3` / OVF recipes
 * for antiskyrmions, higher-order skyrmions, multi-pi skyrmionium/target textures, merons, and bimerons.
 */
export function buildTopologyMx3Hint(input: TopologyAnsatzInput): TopologyMx3Hint | null {
    const check = validateAnsatz(input);
    if (!check.ok) {
        return null;
    }
    const v = check.value;
    const kind = classifyValidatedKind(v);

    if (v.geometryMode === 'uniform') {
        const snippet = !v.inPlaneRotation
            ? `m = Uniform(0, 0, ${v.polarity})`
            : `m = Uniform(${fmtMx3Scalar(v.polarity * v.cosPsiIp)}, ${fmtMx3Scalar(v.polarity * v.sinPsiIp)}, 0)`;
        return {
            supportsNativeMx3Config: true,
            isExactNativeHelicity: true,
            nativeSnippet: snippet,
            coordinateRecipeSnippet: snippet,
            conventionNotes: [
                'Uniform(mx, my, mz) initializes a homogeneous single-domain ferromagnetic state (Q = 0) across all active cells.',
            ],
        };
    }

    if (v.geometryMode === 'domain-wall-1d') {
        const cosG = normalizeZero(Math.cos(v.helicityRad));
        const sinG = normalizeZero(Math.sin(v.helicityRad));
        const absSin = Math.abs(sinG);
        const absCos = Math.abs(cosG);
        const isExact = absSin <= HELICITY_PURE_TOL || absCos <= HELICITY_PURE_TOL;
        const leftZ = v.polarity === 1 ? -1 : 1;
        const rightZ = v.polarity === 1 ? 1 : -1;
        const wx = absSin <= HELICITY_PURE_TOL ? (cosG >= 0 ? 1 : -1) : fmtMx3Scalar(cosG);
        const wy = absCos <= HELICITY_PURE_TOL ? (sinG >= 0 ? 1 : -1) : fmtMx3Scalar(sinG);
        const baseTwoDomain = `m = TwoDomain(0, 0, ${leftZ},  ${wx}, ${wy}, 0,  0, 0, ${rightZ})`;
        const nativeSnippet =
            v.centerX !== 0
                ? `${baseTwoDomain}.Transl(${fmtMx3Scalar(v.centerX)}, 0, 0)`
                : baseTwoDomain;
        return {
            supportsNativeMx3Config: true,
            isExactNativeHelicity: isExact,
            nativeSnippet,
            coordinateRecipeSnippet: `${nativeSnippet}\nrelax() // Relaxes initial step profile to equilibrium Walker width Delta`,
            conventionNotes: [
                'MuMax3 TwoDomain(mx1,my1,mz1, wx,wy,wz, mx2,my2,mz2) seeds left domain (-x), central wall spin orientation (wx, wy, wz) ((+-1,0,0) = Neel, (0,+-1,0) = Bloch), and right domain (+x).',
            ],
        };
    }

    const isStandardOopSkyrmion =
        !v.inPlaneRotation &&
        v.windingMode === 'multi-pi' &&
        v.radialWindingK === 1 &&
        v.vorticity === 1;

    let nativeSnippet: string | null = null;
    let isExactNativeHelicity = false;
    const conventionNotes: string[] = [];

    if (isStandardOopSkyrmion) {
        const cosG = Math.cos(v.helicityRad);
        const sinG = Math.sin(v.helicityRad);
        const absCos = Math.abs(cosG);
        const absSin = Math.abs(sinG);

        if (absSin <= HELICITY_PURE_TOL) {
            isExactNativeHelicity = true;
            const chiralityArg = cosG >= 0 ? 1 : -1;
            nativeSnippet = `m = neelskyrmion(${chiralityArg}, ${v.polarity})`;
        } else if (absCos <= HELICITY_PURE_TOL) {
            isExactNativeHelicity = true;
            const chiralityArg = sinG >= 0 ? 1 : -1;
            nativeSnippet = `m = blochskyrmion(${chiralityArg}, ${v.polarity})`;
        } else if (absCos >= absSin) {
            const chiralityArg = cosG >= 0 ? 1 : -1;
            nativeSnippet = `m = neelskyrmion(${chiralityArg}, ${v.polarity})`;
        } else {
            const chiralityArg = sinG >= 0 ? 1 : -1;
            nativeSnippet = `m = blochskyrmion(${chiralityArg}, ${v.polarity})`;
        }

        conventionNotes.push(
            'MuMax3 argument convention: in neelskyrmion(chirality, core_pol) and blochskyrmion(chirality, core_pol), the 1st argument (+/-1) sets radial/tangential in-plane chirality (NOT topological charge Q; vorticity is fixed at m = +1), and the 2nd argument sets core polarity m_z(0) = core_pol with background m_z(inf) = -core_pol (giving Q = core_pol).',
        );
        if (!isExactNativeHelicity) {
            conventionNotes.push(
                'Intermediate helicity gamma_h: native snippet seeds the dominant Neel/Bloch branch; follow with relax() or minimize() under your DMI/dipolar Hamiltonian (or use the cell-wise recipe) to settle to the exact canted helicity.',
            );
        }
        if (v.centerX !== 0 || v.centerY !== 0) {
            nativeSnippet = `${nativeSnippet}.Transl(${fmtMx3Scalar(v.centerX)}, ${fmtMx3Scalar(v.centerY)}, 0)`;
        }
    } else {
        conventionNotes.push(
            `Stock MuMax3 built-in neelskyrmion/blochskyrmion only construct OOP m = +1, k = 1 skyrmions and cannot directly initialize ${kind} (m = ${v.vorticity}, DeltaTheta = ${v.windingMode === 'meron' ? '0.5*pi' : `${v.radialWindingK}*pi`}${v.inPlaneRotation ? ', SO(3) in-plane rotated' : ''}).`,
        );
        if (v.inPlaneRotation) {
            conventionNotes.push(
                'Stock MuMax3 Config provides spatial 2D .RotZ(angle) but no native 3D spin-space .RotY(pi/2) method; initialize in-plane bimerons via an explicit cell-wise m.SetCell(...) loop or m.LoadFile("bimeron_init.ovf") with SO(3)-rotated spins.',
            );
        }
    }

    const recipeLines: string[] = [
        `// Coordinate-wise MuMax3 initialization recipe for ${kind} (p = ${v.polarity}, m = ${v.vorticity}, gamma_h = ${fmtMx3Scalar(v.helicityRad)} rad, R_outer = ${fmtMx3Scalar(v.rOut)} m)`,
        '// Requires user scalar variables Nx, Ny, Nz, dx, dy matching SetGridsize(Nx, Ny, Nz) and SetCellsize(dx, dy, dz)',
        `x0 := ${fmtMx3Scalar(v.centerX)}`,
        `y0 := ${fmtMx3Scalar(v.centerY)}`,
        `r_in := ${fmtMx3Scalar(v.rIn)}`,
        `r_out := ${fmtMx3Scalar(v.rOut)}`,
        `delta_theta := ${v.windingMode === 'meron' ? '0.5 * pi' : `${v.radialWindingK} * pi`}`,
        'for ix := 0; ix < Nx; ix++ {',
        '    for iy := 0; iy < Ny; iy++ {',
        '        x := ( ix - 0.5*(Nx - 1) )*dx - x0',
        '        y := ( iy - 0.5*(Ny - 1) )*dy - y0',
        '        rho := sqrt(x*x + y*y)',
        '        phi := atan2(y, x)',
        '        s := 0.0',
        '        if rho >= r_out { s = 1.0 } else if rho > r_in { s = (rho - r_in) / (r_out - r_in) }',
        '        u := delta_theta * s * s * s * (10.0 - 15.0*s + 6.0*s*s)',
        `        theta := ${v.polarity === 1 ? 'u' : 'pi - u'}`,
        `        psi := ${v.vorticity}*phi + (${fmtMx3Scalar(v.helicityRad)})`,
        '        mx0 := sin(theta) * cos(psi)',
        '        my0 := sin(theta) * sin(psi)',
        '        mz0 := cos(theta)',
    ];

    if (!v.inPlaneRotation) {
        recipeLines.push(
            '        for iz := 0; iz < Nz; iz++ { m.SetCell(ix, iy, iz, vector(mx0, my0, mz0)) }',
        );
    } else if (v.inPlaneAzimuthRad === 0) {
        recipeLines.push(
            '        // Exact SO(3) R_y(+pi/2) bimeron spin rotation: (mx0, my0, mz0) -> (mz0, my0, -mx0)',
            '        for iz := 0; iz < Nz; iz++ { m.SetCell(ix, iy, iz, vector(mz0, my0, -mx0)) }',
        );
    } else {
        recipeLines.push(
            `        // Exact SO(3) R_z(${fmtMx3Scalar(v.inPlaneAzimuthRad)}) * R_y(+pi/2) bimeron spin rotation`,
            `        psi_ip := ${fmtMx3Scalar(v.inPlaneAzimuthRad)}`,
            '        mx_rot := mz0*cos(psi_ip) - my0*sin(psi_ip)',
            '        my_rot := mz0*sin(psi_ip) + my0*cos(psi_ip)',
            '        mz_rot := -mx0',
            '        for iz := 0; iz < Nz; iz++ { m.SetCell(ix, iy, iz, vector(mx_rot, my_rot, mz_rot)) }',
        );
    }
    recipeLines.push('    }', '}');

    return {
        supportsNativeMx3Config: isStandardOopSkyrmion,
        isExactNativeHelicity,
        nativeSnippet,
        coordinateRecipeSnippet: recipeLines.join('\n'),
        conventionNotes,
    };
}

/**
 * Full end-to-end evaluation of a topological spin texture:
 * validates parameters, computes exact analytical topological charge Q, optionally samples
 * a 2D mesh and integrates discrete Berg-Luscher solid-angle charge Q_BL, and produces
 * normal-incidence Fresnel LTEM contrast classification and MuMax3 initialization hints.
 */
export function analyzeTopologicalTexture(
    input: TopologyEvaluationInput,
): TopologyEvaluationOutput {
    if (input === null || typeof input !== 'object') {
        const reason = 'Topology evaluation input must be a non-null object';
        const inv = invalidResult(reason);
        return {
            valid: false,
            reason,
            textureKind: null,
            analytical: {
                valid: false,
                reason,
                textureKind: null,
                theta0Rad: inv,
                thetaOuterRad: inv,
                deltaThetaRad: inv,
                cosTheta0: inv,
                cosThetaOuter: inv,
                Q: inv,
            },
            discretization: null,
            ltem: null,
            mx3Hint: null,
        };
    }

    const analytical = computeAnalyticalTopologicalCharge(input.ansatz);
    if (!analytical.valid || analytical.Q.value === null) {
        return {
            valid: false,
            reason: analytical.reason,
            textureKind: null,
            analytical,
            discretization: null,
            ltem: null,
            mx3Hint: null,
        };
    }

    const ltem = classifyLtemFresnelVisibility(input.ansatz);
    const mx3Hint = buildTopologyMx3Hint(input.ansatz);

    if (input.grid === undefined) {
        return {
            valid: true,
            textureKind: analytical.textureKind,
            analytical,
            discretization: null,
            ltem,
            mx3Hint,
        };
    }

    const sampled = sampleSpinTextureGrid(input.ansatz, input.grid);
    if (!sampled.valid) {
        const inv = invalidResult(sampled.reason ?? 'Invalid 2D sampling grid');
        const badDisc: BergLuscherDiscretizationResult = {
            valid: false,
            reason: sampled.reason,
            Nx: 0,
            Ny: 0,
            periodic: false,
            plaquetteCount: 0,
            triangleCount: 0,
            exceptionalTriangleCount: 0,
            Q_BL: inv,
            Q_analytical: analytical.Q,
            absError: inv,
            relativeError: inv,
            maxNeighborAngleDeg: inv,
            health: 'invalid',
            diagnosticsNote: sampled.reason ?? 'Invalid 2D sampling grid',
        };
        return {
            valid: false,
            reason: sampled.reason,
            textureKind: analytical.textureKind,
            analytical,
            discretization: badDisc,
            ltem,
            mx3Hint,
        };
    }

    const discretization = computeBergLuscherTopologicalCharge({
        Nx: sampled.Nx,
        Ny: sampled.Ny,
        spins: sampled.flatSpins,
        periodic: input.grid.periodic ?? false,
        analyticalCharge: analytical.Q.value,
    });

    return {
        valid: discretization.valid,
        reason: discretization.reason,
        textureKind: analytical.textureKind,
        analytical,
        discretization,
        ltem,
        mx3Hint,
    };
}
