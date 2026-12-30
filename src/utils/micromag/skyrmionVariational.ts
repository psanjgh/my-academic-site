/**
 * Finite-Thickness Axisymmetric Skyrmion Variational Solver (Method B).
 *
 * Implements the 360-degree double-soliton Gudermannian ansatz with finite-thickness
 * nonlocal magnetostatic Hankel transforms (surface and volume charges), unified
 * interfacial and bulk DMI matching MuMax3 sign conventions, exact analytical
 * helicity elimination, uniform-core and step-function subtraction, exact total-
 * derivative core/tail DMI integration, dynamic q-segmented Gauss-Legendre
 * quadrature, adaptive low-field right-tail scan extension, 1D Brent + 2D
 * Nelder-Mead local polishing, and pairwise ripple barrier pruning.
 */

import {
    accumulateHankelJ0J1Pos,
    accumulateHankelJ0Pos,
    accumulateHankelSteppedJ0J1Pos,
    accumulateHankelSteppedJ0Pos,
    besselJ1,
} from './bessel.ts';
import { K_BOLTZMANN, MU_0 } from './constants.ts';
import { normalizeZero } from './types.ts';

// ---------------------------------------------------------------------------
// Public Types & Interfaces (Anti-Collision Prefixed Names for Barrel Safety)
// ---------------------------------------------------------------------------

export type HelicityMode = 'neel' | 'bloch' | 'free';
export type CorePolarity = -1 | 1;
export type SkyrmionSolverStatus = 'single' | 'bistable' | 'strip-out' | 'collapsed' | 'invalid';
export type QuadratureTier = 'exact' | 'scan';

export type SkyrmionWarningCode =
    | 'INVALID_INPUT_PARAMETERS'
    | 'NO_CONFINING_ENERGY_SCALE'
    | 'BACKGROUND_CANTING_UNSTABLE'
    | 'BISTABLE_DMI_DIPOLAR_BRANCHES'
    | 'STRIP_OUT_INSTABILITY'
    | 'SKYRMION_COLLAPSED'
    | 'SUBATOMIC_CORE_COLLAPSE_RISK'
    | 'NEGATIVE_ISOLATED_ENERGY_CROWDING'
    | 'NEAR_STRIP_OUT_THRESHOLD'
    | 'METASTABLE_VS_STRIP_OUT'
    | 'LOW_Q_3D_DISTORTION'
    | 'THICK_FILM_3D_BLOCH_TWIST'
    | 'MUMAX3_NO_SIMULTANEOUS_DIND_DBULK';

/** Spec Section 12.2 unprefixed contract aliases. */
export type SolverStatus = SkyrmionSolverStatus;
export type WarningCode = SkyrmionWarningCode;
export type EnergyBreakdown = SkyrmionEnergyBreakdown;
export type Mx3Advisor = SkyrmionMx3Advisor;

export interface SkyrmionInputSI {
    /** Exchange stiffness A [J/m], strictly > 0 */
    A: number;
    /** Uniaxial anisotropy K_u [J/m^3] (positive = easy axis along z) */
    K_u: number;
    /** Saturation magnetization M_s [A/m], >= 0 */
    M_s: number;
    /** Film thickness t [m], strictly > 0 */
    t: number;
    /** Interfacial DMI constant D_ind [J/m^2] (MuMax3 Dind convention) */
    D_ind: number;
    /** Bulk DMI constant D_bulk [J/m^2] (MuMax3 Dbulk convention) */
    D_bulk: number;
    /** Applied out-of-plane magnetic field B_z [T] (MuMax3 B_ext.z) */
    B_z: number;
    /** Core polarity p = m_z(0) in {-1, +1}; background is m_z(inf) = -p */
    polarity: CorePolarity;
    /** Helicity optimization mode */
    helicityMode: HelicityMode;
}

export interface SkyrmionEnergyBreakdown {
    /** Total isolated energy relative to uniform background [t*A dimensionless] */
    totalDimless: number;
    /** Total isolated energy [J] */
    totalJ: number;
    /** Total isolated energy [k_B * 300 K] */
    totalKBT300: number;
    /** Individual energy terms [t*A dimensionless] */
    exchange: number;
    dmi: number;
    anisotropy: number;
    zeeman: number;
    magnetostatic: number;
    magnetostaticLocal: number;
    magnetostaticSurfaceNonlocal: number;
    magnetostaticVolume: number;
}

export interface SkyrmionMx3Advisor {
    /** Recommended max lateral cell size [m] */
    dxMax: number;
    /** Recommended lateral cell size [m] (>= 0.25 nm) */
    dxRecommended: number;
    /** Recommended vertical cell size [m] */
    dz: number;
    /** CuFFT-friendly grid counts */
    nx: number;
    ny: number;
    nz: number;
    /** Minimum isolated lateral box width [m] */
    L_min: number;
    /** Actual box width nx * dxRecommended [m] */
    L_box: number;
    /** Ready-to-paste MuMax3 initialization statement */
    initSnippet: string;
}

export interface SkyrmionBranchSolution {
    /** Branch label for UI/bistability display */
    branchKind: 'unique' | 'dmi-small' | 'dipolar-large';
    /** Skyrmion radius R_Sk (m_z = 0 contour) [m] */
    R_Sk: number;
    /** 360-deg wall width parameter w [m] */
    w: number;
    /** Core shift parameter c [m] */
    c: number;
    /** Equilibrium helicity angle gamma_h in (-pi, pi] [rad] */
    gamma_h: number;
    /** True when +-gamma_h or 0/pi have identical energy (symmetry broken deterministically) */
    isDegenerateHelicity: boolean;
    /** Dimensionless aspect ratio R_Sk / w */
    aspectRatioRW: number;
    /** Full energy decomposition */
    energy: SkyrmionEnergyBreakdown;
    /** F0 and F1 Hankel Parseval relative residuals (target < 1e-10) */
    parsevalErrorF0: number;
    parsevalErrorF1: number;
    /** Quadrature node counts at the converged solution */
    nR: number;
    nQ: number;
    /** Branch-specific MuMax3 grid and initialization advisor */
    mx3Advisor: SkyrmionMx3Advisor;
}

export interface EnergyBarrier {
    /** Barrier radius R_barrier [m] */
    R_barrier: number;
    /** Wall width at barrier [m] */
    w_barrier: number;
    /** Core shift at barrier [m] */
    c_barrier: number;
    /** Barrier peak energy [t*A], [J], [k_B*300K] */
    E_dimless: number;
    E_J: number;
    E_kBT300: number;
    /** Barrier height measured from small branch (Min[0]) */
    deltaESmallToLargeDimless: number;
    deltaESmallToLargeKBT300: number;
    /** Barrier height measured from large branch (Min[1]) */
    deltaELargeToSmallDimless: number;
    deltaELargeToSmallKBT300: number;
    parsevalErrorF0: number;
}

export interface MicromagneticDiagnostics {
    /** Smooth internal reference length l_scale [m] */
    l_scale: number;
    /** Reduced parameters induced by l_scale (satisfy d_ind^2 + d_bulk^2 + |kappa| + dip + |h| = 1) */
    kappa: number;
    h: number;
    d_ind: number;
    d_bulk: number;
    dip: number;
    delta: number;
    /** Standard SI lengths (null when physically undefined, never Infinity/NaN) */
    l_ex: number | null;
    Delta_0: number | null;
    Delta_eff: number | null;
    /** Zero-field spiral pitch 4*pi*A/|D| [m] (null if D_mag === 0) */
    L_D: number | null;
    /** DMI length 2*A/|D| [m] (null if D_mag === 0) */
    xi_DMI: number | null;
    /** Quality factor Q = 2*K_u/(mu_0*M_s^2) (null if M_s === 0) */
    Q: number | null;
    /** 1D Rohart critical DMI (4/pi)*sqrt(A*K_eff) [J/m^2] (null if K_eff <= 0) */
    D_c_1d: number | null;
    /** Dimensionless ratio D_mag / D_c_1d (null if K_eff <= 0) */
    kappa_rohart: number | null;
    /** Film thickness to exchange length ratio t / l_ex (null if M_s === 0) */
    tOverLex: number | null;
    /** Stabilizing background-aligned field B_eff = -p * B_z [T] */
    B_eff: number;
    /** Topological skyrmion number Q_top = +p */
    topologicalCharge: CorePolarity;
}

export interface EnergyLandscapePoint {
    /** Skyrmion radius R_Sk [m] */
    R: number;
    /** Optimal wall width w(R) [m] */
    w: number;
    /** Optimal reduced energy E(R) [t*A] */
    E_dimless: number;
    /** Optimal energy E(R) [J] */
    E_J: number;
}

export interface RadialProfileSample {
    /** Radial coordinate r [m] uniformly sampled on [0, max(2.5*R_Sk + 4*w, 6*w)] (default 160 pts) */
    r: number;
    /** Physical polar angle Theta(r) in [0, pi] [rad] */
    theta: number;
    /** Out-of-plane component m_z(r) = cos(Theta) */
    mz: number;
    /** In-plane radial component m_r(r) = sin(Theta) * cos(gamma_h) */
    mRadial: number;
    /** In-plane azimuthal component m_phi(r) = sin(Theta) * sin(gamma_h) */
    mAzimuthal: number;
}

export interface SkyrmionSolverResult {
    status: SkyrmionSolverStatus;
    /** Converged equilibria sorted by ascending R_Sk (empty for strip-out/collapsed/invalid) */
    minima: SkyrmionBranchSolution[];
    /** Intervening energy barriers (length === max(0, minima.length - 1)) */
    barriers: EnergyBarrier[];
    /** Lowest-energy branch (null if minima is empty) */
    primary: SkyrmionBranchSolution | null;
    /** Micromagnetic reference scales and dimensionless diagnostics (null if invalid) */
    diagnostics: MicromagneticDiagnostics | null;
    /** Deterministic warning codes */
    warnings: SkyrmionWarningCode[];
    /** Sampled E(R) curve from global log-R scan + any adaptive tail points (ready for SVG plotting) */
    energyLandscape: EnergyLandscapePoint[];
    /** Sampled radial profile of `primary` branch (empty if no minimum; ready for SVG/visualizer) */
    radialProfile: RadialProfileSample[];
    /** Alias of `primary.mx3Advisor` for convenience (null if no minimum) */
    mx3Advisor: SkyrmionMx3Advisor | null;
    /** Solver telemetry */
    evalCount: number;
    besselCallCount: number;
    elapsedMs: number;
}

// ---------------------------------------------------------------------------
// Constants & Zero-Allocation Hot-Loop Scratch Buffers
// ---------------------------------------------------------------------------

const T_REF = 300.0;
const K_B_T300 = K_BOLTZMANN * T_REF; // 4.141947e-21 J
const ASINH_1 = Math.asinh(1.0); // 0.8813735870195430
const TWO_PI = 2.0 * Math.PI;
const DBL_MIN_NORMAL = 2.2250738585072014e-308;
/** Upper bound on dimensionless thickness delta = t / l_scale to keep q * r within IEEE-754 phase precision. */
const MAX_DIMENSIONLESS_DELTA = 1e12;
/** Upper bound on radial profile sample count to prevent unbounded memory allocation. */
const MAX_RADIAL_PROFILE_POINTS = 1_000_000;

const EXACT_R_OFFSETS = new Float64Array([
    -12.0, -8.0, -5.0, -2.5, -1.0, 0.0, 1.0, 2.5, 5.0, 8.0, 12.0,
]);
const SCAN_R_OFFSETS = new Float64Array([-6.0, -3.0, -1.2, 0.0, 1.2, 3.0, 6.0]);
const Q_LOW_MULTS = new Float64Array([0.25, 1.0, 3.0]);

// Module-level scratch buffers reused across quadrature evaluations (single-threaded worker/JS turn)
const R_EDGES_BUF = new Float64Array(16);
let R_BUF = new Float64Array(512);
let INV_R_BUF = new Float64Array(512);
let DR_BUF = new Float64Array(512);
let W0_BUF = new Float64Array(512);
let W1_BUF = new Float64Array(512);
let W0_ASYM_BUF = new Float64Array(512);
let W1_ASYM_BUF = new Float64Array(512);
let CP_CUR_BUF = new Float64Array(512);
let CM_CUR_BUF = new Float64Array(512);
let C_STEP_BUF = new Float64Array(512);
let S_STEP_BUF = new Float64Array(512);

let Q_EDGES_BUF = new Float64Array(256);
let Q_BUF = new Float64Array(8192);
let DQ_BUF = new Float64Array(8192);
const HANKEL_SUM_PAIR = new Float64Array(2);

function nowMs(): number {
    const perf = (globalThis as { performance?: { now?: () => number } }).performance;
    return perf !== undefined && typeof perf.now === 'function' ? perf.now() : Date.now();
}

function ensureRadialCapacity(needed: number): void {
    if (needed > R_BUF.length) {
        let cap = R_BUF.length;
        while (cap < needed) {
            cap *= 2;
        }
        R_BUF = new Float64Array(cap);
        INV_R_BUF = new Float64Array(cap);
        DR_BUF = new Float64Array(cap);
        W0_BUF = new Float64Array(cap);
        W1_BUF = new Float64Array(cap);
        W0_ASYM_BUF = new Float64Array(cap);
        W1_ASYM_BUF = new Float64Array(cap);
        CP_CUR_BUF = new Float64Array(cap);
        CM_CUR_BUF = new Float64Array(cap);
        C_STEP_BUF = new Float64Array(cap);
        S_STEP_BUF = new Float64Array(cap);
    }
}

function ensureWavevectorCapacity(needed: number): void {
    if (needed > Q_BUF.length) {
        let cap = Q_BUF.length;
        while (cap < needed) {
            cap *= 2;
        }
        Q_BUF = new Float64Array(cap);
        DQ_BUF = new Float64Array(cap);
    }
}

// ---------------------------------------------------------------------------
// 1. Pure Zero-Dependency Newton-Raphson Gauss-Legendre Generator & Cache
// ---------------------------------------------------------------------------

interface GlRule {
    readonly nodes: Float64Array;
    readonly weights: Float64Array;
}

const GL_CACHE = new Map<number, GlRule>();

function getGaussLegendre(n: number): GlRule {
    const cached = GL_CACHE.get(n);
    if (cached !== undefined) {
        return cached;
    }
    const nodes = new Float64Array(n);
    const weights = new Float64Array(n);
    const m = Math.floor((n + 1) / 2);
    for (let i = 0; i < m; i++) {
        let z = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5));
        let pp = 0.0;
        for (let iter = 0; iter < 12; iter++) {
            let p1 = 1.0;
            let p2 = 0.0;
            for (let j = 1; j <= n; j++) {
                const p3 = p2;
                p2 = p1;
                p1 = ((2.0 * j - 1.0) * z * p2 - (j - 1.0) * p3) / j;
            }
            pp = (n * (z * p1 - p2)) / (z * z - 1.0);
            const dz = p1 / pp;
            z -= dz;
            if (Math.abs(dz) <= 1e-15) {
                break;
            }
        }
        const w = 2.0 / ((1.0 - z * z) * pp * pp);
        nodes[i] = normalizeZero(-z);
        nodes[n - 1 - i] = normalizeZero(z);
        weights[i] = w;
        weights[n - 1 - i] = w;
    }
    const rule: GlRule = { nodes, weights };
    GL_CACHE.set(n, rule);
    return rule;
}

for (const order of [16, 24, 32, 48]) {
    getGaussLegendre(order);
}

// ---------------------------------------------------------------------------
// 2. Internal Length Scaling & Double-Soliton Radius Mapping
// ---------------------------------------------------------------------------

function isValidInputParameters(input: SkyrmionInputSI): boolean {
    if (input === null || typeof input !== 'object') {
        return false;
    }
    const { A, K_u, M_s, t, D_ind, D_bulk, B_z, polarity, helicityMode } = input;
    if (
        !Number.isFinite(A) ||
        !Number.isFinite(K_u) ||
        !Number.isFinite(M_s) ||
        !Number.isFinite(t) ||
        !Number.isFinite(D_ind) ||
        !Number.isFinite(D_bulk) ||
        !Number.isFinite(B_z)
    ) {
        return false;
    }
    if (A <= 0.0 || t <= 0.0 || M_s < 0.0) {
        return false;
    }
    if (polarity !== -1 && polarity !== 1) {
        return false;
    }
    if (helicityMode !== 'neel' && helicityMode !== 'bloch' && helicityMode !== 'free') {
        return false;
    }
    return true;
}

function computeConfiningScales(
    A: number,
    K_u: number,
    M_s: number,
    D_ind: number,
    D_bulk: number,
    B_z: number,
): { K_scale: number; l_scale: number } | null {
    const dMag = Math.hypot(D_ind, D_bulk);
    let dmiTerm = 0.0;
    if (dMag > 0.0) {
        const dSq = dMag * dMag;
        if (Number.isFinite(dSq) && dSq >= DBL_MIN_NORMAL) {
            dmiTerm = dSq / A;
        } else {
            const dOverA = dMag / A;
            dmiTerm = Number.isFinite(dOverA) ? dOverA * dMag : dMag * (dMag / A);
        }
    }
    const dipTerm = M_s === 0.0 ? 0.0 : 0.5 * MU_0 * M_s * M_s;
    const zeeTerm = B_z === 0.0 || M_s === 0.0 ? 0.0 : Math.abs(B_z) * M_s;
    const K_scale = dmiTerm + Math.abs(K_u) + dipTerm + zeeTerm;
    if (K_scale <= 0.0 || !Number.isFinite(K_scale)) {
        return null;
    }
    const ratio = A / K_scale;
    const l_scale =
        Number.isFinite(ratio) && ratio >= DBL_MIN_NORMAL
            ? Math.sqrt(ratio)
            : Math.sqrt(A) / Math.sqrt(K_scale);
    if (!Number.isFinite(l_scale) || l_scale <= 0.0) {
        return null;
    }
    return { K_scale, l_scale };
}

/** Evaluates (D * l_scale) / A in [-1, 1] without intermediate product underflow or quotient overflow. */
function computeReducedDmiSafe(D: number, l_scale: number, A: number): number {
    if (D === 0.0) {
        return 0.0;
    }
    const prod = D * l_scale;
    if (Number.isFinite(prod) && Math.abs(prod) >= DBL_MIN_NORMAL) {
        return prod / A;
    }
    const dOverA = D / A;
    if (Number.isFinite(dOverA) && Math.abs(dOverA) >= DBL_MIN_NORMAL) {
        return dOverA * l_scale;
    }
    const lOverA = l_scale / A;
    if (Number.isFinite(lOverA) && lOverA >= DBL_MIN_NORMAL) {
        return D * lOverA;
    }
    return Math.abs(D) <= l_scale ? dOverA * l_scale : D * lOverA;
}

/** Evaluates (B_eff * M_s) / K_scale in [-1, 1] without intermediate product underflow. */
function computeReducedZeemanSafe(B_eff: number, M_s: number, K_scale: number): number {
    if (B_eff === 0.0 || M_s === 0.0) {
        return 0.0;
    }
    const prod = B_eff * M_s;
    if (Number.isFinite(prod) && Math.abs(prod) >= DBL_MIN_NORMAL) {
        return prod / K_scale;
    }
    const bOverK = B_eff / K_scale;
    if (Number.isFinite(bOverK) && Math.abs(bOverK) >= DBL_MIN_NORMAL) {
        return bOverK * M_s;
    }
    const mOverK = M_s / K_scale;
    if (Number.isFinite(mOverK) && mOverK >= DBL_MIN_NORMAL) {
        return B_eff * mOverK;
    }
    return Math.abs(B_eff) <= M_s ? bOverK * M_s : B_eff * mOverK;
}

/** Evaluates (0.5 * mu_0 * M_s^2) / K_scale in [0, 1] without subnormal M_s^2 precision loss. */
function computeReducedDipSafe(M_s: number, K_scale: number): number {
    if (M_s === 0.0) {
        return 0.0;
    }
    const kd = 0.5 * MU_0 * M_s * M_s;
    if (Number.isFinite(kd) && kd >= DBL_MIN_NORMAL) {
        return kd / K_scale;
    }
    return 0.5 * MU_0 * M_s * (M_s / K_scale);
}

/** Exact solution of theta_0(R_Sk) = pi / 2: R_Sk = (w / 2) * asinh(cosh(2c / w)). */
function rSkyFromCW(c: number, w: number): number {
    const hw = 0.5 * w;
    const x = c / hw;
    if (x > 20.0) {
        return c;
    }
    return hw * Math.asinh(Math.cosh(x));
}

/**
 * Exact inverse of rSkyFromCW; returns 0.0 smoothly at exact c = 0 boundary,
 * or -1.0 if strictly infeasible (w > 2 * r_sk / asinh(1) beyond 1e-12 margin).
 */
function cFromRW(rSk: number, w: number): number {
    const hw = 0.5 * w;
    const x = rSk / hw;
    if (x > 20.0) {
        return rSk;
    }
    const sh = Math.sinh(x);
    if (sh < 1.0) {
        if (1.0 - sh <= 1e-12) {
            return 0.0;
        }
        return -1.0;
    }
    return hw * Math.acosh(sh);
}

// ---------------------------------------------------------------------------
// 3. Dynamic Segmented Gauss-Legendre Grids (Allocation-Free)
// ---------------------------------------------------------------------------

interface RadialGridInfo {
    readonly r_c: number;
    readonly r_hi: number;
    readonly nR: number;
}

function buildRGridInto(c: number, w: number, tier: QuadratureTier): RadialGridInfo {
    const isScan = tier === 'scan';
    const r_c = Math.max(0.0, c - (isScan ? 6.0 : 12.0) * w);
    const r_hi = Math.max(c + (isScan ? 6.0 : 12.0) * w, (isScan ? 8.0 : 14.0) * w);
    const offsets = isScan ? SCAN_R_OFFSETS : EXACT_R_OFFSETS;

    let nEdges = 0;
    R_EDGES_BUF[nEdges++] = r_c;
    const guard = 1e-12 * w;
    for (let k = 0; k < offsets.length; k++) {
        const p = c + offsets[k]! * w;
        if (p > r_c + guard && p < r_hi - guard) {
            R_EDGES_BUF[nEdges++] = p;
        }
    }
    R_EDGES_BUF[nEdges++] = r_hi;

    let nR = 0;
    for (let s = 0; s < nEdges - 1; s++) {
        const a = R_EDGES_BUF[s]!;
        const b = R_EDGES_BUF[s + 1]!;
        const ww = (b - a) / w;
        let order: number;
        if (isScan) {
            if (ww <= 1.3) {
                order = 16;
            } else if (ww <= 2.2) {
                order = 24;
            } else {
                order = 32;
            }
        } else {
            const midDist = Math.abs(0.5 * (a + b) - c) / w;
            if (midDist > 8.0) {
                order = 24;
            } else if (ww <= 1.1) {
                order = 16;
            } else if (ww <= 1.8) {
                order = 24;
            } else if (ww <= 2.6) {
                order = 32;
            } else {
                order = 48;
            }
        }
        ensureRadialCapacity(nR + order);
        const { nodes, weights } = getGaussLegendre(order);
        const half = 0.5 * (b - a);
        const mid = 0.5 * (b + a);
        for (let k = 0; k < order; k++) {
            R_BUF[nR] = half * nodes[k]! + mid;
            DR_BUF[nR] = half * weights[k]!;
            nR++;
        }
    }

    return { r_c, r_hi, nR };
}

interface WavevectorGridInfo {
    readonly nQ: number;
    readonly qMax: number;
    readonly uniformQStart: number;
    readonly uniformSegCount: number;
    readonly uniformOrder: number;
    readonly uniformChunk: number;
}

function buildQGridInto(
    rSk: number,
    w: number,
    delta: number,
    tier: QuadratureTier,
): WavevectorGridInfo {
    const isScan = tier === 'scan';
    const rEff = Math.max(rSk, 0.25 * w, 1e-4);
    const wEff = Math.max(w, 1e-4);
    const qOsc = Math.PI / rEff;
    const qWall = 1.0 / wEff;
    const qThick = 1.0 / Math.max(delta, 1e-4);
    const qMax = (isScan ? 14.0 : 22.0) * qWall;

    let nEdges = 0;
    Q_EDGES_BUF[nEdges++] = 0.0;
    let qCur = 0.0;
    const qLow = Math.min(qOsc, 0.5 * qWall, qThick);
    for (let k = 0; k < Q_LOW_MULTS.length; k++) {
        const qNext = Q_LOW_MULTS[k]! * qLow;
        if (qCur < qNext && qNext < qMax) {
            Q_EDGES_BUF[nEdges++] = qNext;
            qCur = qNext;
        }
    }
    if (qCur < qOsc && qOsc < qMax) {
        Q_EDGES_BUF[nEdges++] = qOsc;
        qCur = qOsc;
    }

    const rem = Math.max(qMax - qCur, 0.0);
    const periodsPerSeg = isScan ? 5.5 : 5.0;
    const chunkNom = Math.min(periodsPerSeg * qOsc, Math.max(0.25 * rem, 1e-12));
    const capSegs = isScan ? 60 : 120;
    const chunk = rem > 0.0 ? Math.max(chunkNom, rem / capSegs) : 1.0;

    const selectQOrder = (nPeriods: number): number => {
        if (isScan) {
            if (nPeriods <= 1.0) {
                return 16;
            }
            if (nPeriods <= 2.5) {
                return 24;
            }
            return 32;
        }
        if (nPeriods <= 0.7) {
            return 16;
        }
        if (nPeriods <= 2.0) {
            return 24;
        }
        if (nPeriods <= 3.5) {
            return 32;
        }
        return 48;
    };

    const uniformSegStart = nEdges - 1;
    const qUniformOrigin = qCur;
    let uniformSegCount = 0;
    let stillUniform = true;
    while (qCur < qMax - 1e-12 * qMax) {
        const nextSegCount = uniformSegCount + 1;
        const rawNext = stillUniform ? qUniformOrigin + nextSegCount * chunk : qCur + chunk;
        const qNext = Math.min(rawNext, qMax);
        if (stillUniform && rawNext <= qMax + 1e-13 * chunk) {
            uniformSegCount = nextSegCount;
        } else {
            stillUniform = false;
        }
        if (nEdges >= Q_EDGES_BUF.length) {
            const grown = new Float64Array(Q_EDGES_BUF.length * 2);
            grown.set(Q_EDGES_BUF);
            Q_EDGES_BUF = grown;
        }
        Q_EDGES_BUF[nEdges++] = qNext;
        qCur = qNext;
    }

    const uniformSegEnd = uniformSegStart + uniformSegCount;
    const uniformOrder = uniformSegCount > 0 ? selectQOrder(chunk / qOsc) : 0;

    let nQ = 0;
    for (let s = 0; s < uniformSegStart; s++) {
        const a = Q_EDGES_BUF[s]!;
        const b = Q_EDGES_BUF[s + 1]!;
        const order = selectQOrder((b - a) / qOsc);
        ensureWavevectorCapacity(nQ + order);
        const { nodes, weights } = getGaussLegendre(order);
        const half = 0.5 * (b - a);
        const mid = 0.5 * (b + a);
        for (let k = 0; k < order; k++) {
            Q_BUF[nQ] = half * nodes[k]! + mid;
            DQ_BUF[nQ] = half * weights[k]!;
            nQ++;
        }
    }

    const uniformQStart = nQ;
    if (uniformSegCount > 0) {
        ensureWavevectorCapacity(nQ + uniformSegCount * uniformOrder);
        const { nodes, weights } = getGaussLegendre(uniformOrder);
        const half = 0.5 * chunk;
        const firstMid = qUniformOrigin + half;
        for (let k = 0; k < uniformOrder; k++) {
            Q_BUF[nQ + k] = half * nodes[k]! + firstMid;
            DQ_BUF[nQ + k] = half * weights[k]!;
        }
        for (let m = 1; m < uniformSegCount; m++) {
            const segOffset = m * chunk;
            const baseIdx = nQ + m * uniformOrder;
            for (let k = 0; k < uniformOrder; k++) {
                Q_BUF[baseIdx + k] = Q_BUF[nQ + k]! + segOffset;
                DQ_BUF[baseIdx + k] = DQ_BUF[nQ + k]!;
            }
        }
        nQ += uniformSegCount * uniformOrder;
    }

    for (let s = uniformSegEnd; s < nEdges - 1; s++) {
        const a = Q_EDGES_BUF[s]!;
        const b = Q_EDGES_BUF[s + 1]!;
        const order = selectQOrder((b - a) / qOsc);
        ensureWavevectorCapacity(nQ + order);
        const { nodes, weights } = getGaussLegendre(order);
        const half = 0.5 * (b - a);
        const mid = 0.5 * (b + a);
        for (let k = 0; k < order; k++) {
            Q_BUF[nQ] = half * nodes[k]! + mid;
            DQ_BUF[nQ] = half * weights[k]!;
            nQ++;
        }
    }

    return {
        nQ,
        qMax,
        uniformQStart,
        uniformSegCount,
        uniformOrder,
        uniformChunk: chunk,
    };
}

// ---------------------------------------------------------------------------
// 4. Optimization Primitives & Exact Helicity Elimination
// ---------------------------------------------------------------------------

/** Wrap angle to (-pi, pi] using true floor modulo for negative arguments. */
function normalizeAnglePi(gamma: number): number {
    let g = (((gamma + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI - Math.PI;
    if (g <= -Math.PI) {
        g += TWO_PI;
    }
    return normalizeZero(g);
}

/**
 * Zero-dependency 1D Brent minimization seeded with a known interior point
 * (xSeed, fxSeed) and endpoint values (fa, fb) to enable parabolic
 * interpolation on the very first iteration without redundant re-evaluation.
 */
function brentMinimizeSeeded(
    f: (x: number) => number,
    aIn: number,
    bIn: number,
    xSeed: number,
    fxSeed: number,
    wSeed: number,
    fwSeed: number,
    vSeed: number,
    fvSeed: number,
    tol: number = 1e-6,
    maxIter: number = 100,
): [number, number] {
    let a = aIn < bIn ? aIn : bIn;
    let b = aIn < bIn ? bIn : aIn;
    const cg = 0.3819660112501051;
    let x = xSeed;
    let fx = fxSeed;
    let w = wSeed;
    let fw = fwSeed;
    let v = vSeed;
    let fv = fvSeed;
    let d = 0.0;
    let e = b - a;

    for (let iter = 0; iter < maxIter; iter++) {
        const xm = 0.5 * (a + b);
        const tol1 = tol * Math.abs(x) + 1e-12;
        const tol2 = 2.0 * tol1;
        if (Math.abs(x - xm) <= tol2 - 0.5 * (b - a)) {
            return [x, fx];
        }
        let useGolden = true;
        if (Math.abs(e) > tol1) {
            const r = (x - w) * (fx - fv);
            let q = (x - v) * (fx - fw);
            let p = (x - v) * q - (x - w) * r;
            q = 2.0 * (q - r);
            if (q > 0.0) {
                p = -p;
            }
            q = Math.abs(q);
            const etemp = e;
            e = d;
            if (Math.abs(p) < Math.abs(0.5 * q * etemp) && p > q * (a - x) && p < q * (b - x)) {
                d = p / q;
                const uTest = x + d;
                if (uTest - a < tol2 || b - uTest < tol2) {
                    d = x < xm ? tol1 : -tol1;
                }
                useGolden = false;
            }
        }
        if (useGolden) {
            e = x < xm ? b - x : a - x;
            d = cg * e;
        }
        const u = Math.abs(d) >= tol1 ? x + d : x + (d > 0.0 ? tol1 : -tol1);
        const fu = f(u);
        if (fu <= fx) {
            if (u >= x) {
                a = x;
            } else {
                b = x;
            }
            v = w;
            fv = fw;
            w = x;
            fw = fx;
            x = u;
            fx = fu;
        } else {
            if (u < x) {
                a = u;
            } else {
                b = u;
            }
            if (fu <= fw || w === x) {
                v = w;
                fv = fw;
                w = u;
                fw = fu;
            } else if (fu <= fv || v === x || v === w) {
                v = u;
                fv = fu;
            }
        }
    }
    return [x, fx];
}

/** Zero-dependency 1D Brent minimization (golden section + parabolic interpolation). */
function brentMinimize(
    f: (x: number) => number,
    aIn: number,
    bIn: number,
    tol: number = 1e-6,
    maxIter: number = 100,
): [number, number] {
    const a = aIn < bIn ? aIn : bIn;
    const b = aIn < bIn ? bIn : aIn;
    const cg = 0.3819660112501051; // (3 - sqrt(5)) / 2
    const x = a + cg * (b - a);
    const fx = f(x);
    return brentMinimizeSeeded(f, a, b, x, fx, x, fx, x, fx, tol, maxIter);
}

/** Exact global minimization of f(gamma) = A1*cos(gamma) + A2*sin(gamma) + B_vol*cos^2(gamma). */
function optimizeHelicityExact(
    A1: number,
    A2: number,
    B_vol: number,
    mode: HelicityMode,
): [number, boolean] {
    if (mode === 'neel') {
        if (Math.abs(A1) <= 1e-15) {
            return [0.0, true];
        }
        return [A1 < 0.0 ? 0.0 : Math.PI, false];
    }

    if (mode === 'bloch') {
        if (Math.abs(A2) <= 1e-15) {
            return [0.5 * Math.PI, true];
        }
        return [A2 < 0.0 ? 0.5 * Math.PI : -0.5 * Math.PI, false];
    }

    if (Math.abs(A1) <= 1e-15 && Math.abs(A2) <= 1e-15) {
        return [0.5 * Math.PI, true];
    }

    if (Math.abs(A1) <= 1e-15) {
        return [A2 < 0.0 ? 0.5 * Math.PI : -0.5 * Math.PI, false];
    }

    if (Math.abs(A2) <= 1e-15) {
        if (B_vol <= 1e-15) {
            return [A1 < 0.0 ? 0.0 : Math.PI, false];
        }
        const uStar = -A1 / (2.0 * B_vol);
        if (uStar >= 1.0) {
            return [0.0, false];
        }
        if (uStar <= -1.0) {
            return [Math.PI, false];
        }
        return [normalizeZero(Math.acos(uStar)), true];
    }

    const f = (g: number): number => {
        const cg = Math.cos(g);
        const sg = Math.sin(g);
        return A1 * cg + A2 * sg + B_vol * cg * cg;
    };

    const nGrid = 32;
    const step = TWO_PI / nGrid;
    let bestG = 0.0;
    let bestV = Infinity;
    for (let i = 0; i < nGrid; i++) {
        const g0 = -Math.PI + i * step;
        const v = f(g0);
        if (v < bestV) {
            bestV = v;
            bestG = g0;
        }
    }

    const [gOpt] = brentMinimize(f, bestG - step, bestG + step, 1e-13);
    return [normalizeAnglePi(gOpt), false];
}

type SimplexVertex = [number, number, number];

/** Zero-dependency 2D Nelder-Mead simplex optimizer. */
function nelderMead2d(
    f: (x: number, y: number) => number,
    x0: number,
    y0: number,
    stepX: number,
    stepY: number,
    xtol: number = 1e-8,
    ftol: number = 1e-10,
    maxIter: number = 300,
): SimplexVertex {
    const pts: [SimplexVertex, SimplexVertex, SimplexVertex] = [
        [x0, y0, f(x0, y0)],
        [x0 + stepX, y0, f(x0 + stepX, y0)],
        [x0, y0 + stepY, f(x0, y0 + stepY)],
    ];

    for (let iter = 0; iter < maxIter; iter++) {
        pts.sort((a, b) => a[2] - b[2]);
        const p0 = pts[0];
        const p1 = pts[1];
        const p2 = pts[2];
        const dx = Math.max(Math.abs(p1[0] - p0[0]), Math.abs(p2[0] - p0[0]));
        const dy = Math.max(Math.abs(p1[1] - p0[1]), Math.abs(p2[1] - p0[1]));
        const df = Math.abs(p2[2] - p0[2]);
        if (dx < xtol && dy < xtol && df < ftol) {
            break;
        }
        const cx = 0.5 * (p0[0] + p1[0]);
        const cy = 0.5 * (p0[1] + p1[1]);
        const rx = cx + (cx - p2[0]);
        const ry = cy + (cy - p2[1]);
        const fr = f(rx, ry);
        if (p0[2] <= fr && fr < p1[2]) {
            pts[2] = [rx, ry, fr];
        } else if (fr < p0[2]) {
            const ex = cx + 2.0 * (rx - cx);
            const ey = cy + 2.0 * (ry - cy);
            const fe = f(ex, ey);
            pts[2] = fe < fr ? [ex, ey, fe] : [rx, ry, fr];
        } else {
            let kx: number;
            let ky: number;
            if (fr < p2[2]) {
                kx = cx + 0.5 * (rx - cx);
                ky = cy + 0.5 * (ry - cy);
            } else {
                kx = cx + 0.5 * (p2[0] - cx);
                ky = cy + 0.5 * (p2[1] - cy);
            }
            const fk = f(kx, ky);
            if (fk < Math.min(fr, p2[2])) {
                pts[2] = [kx, ky, fk];
            } else {
                for (const idx of [1, 2] as const) {
                    const px = p0[0] + 0.5 * (pts[idx][0] - p0[0]);
                    const py = p0[1] + 0.5 * (pts[idx][1] - p0[1]);
                    pts[idx] = [px, py, f(px, py)];
                }
            }
        }
    }
    pts.sort((a, b) => a[2] - b[2]);
    return pts[0];
}

// ---------------------------------------------------------------------------
// 5. Method B Dimensionless Energy Functional (Zero-Allocation Hot Loop)
// ---------------------------------------------------------------------------

interface ReducedParams {
    readonly l_scale: number;
    readonly kappa: number;
    readonly h: number;
    readonly d_ind: number;
    readonly d_bulk: number;
    readonly dip: number;
    readonly delta: number;
    readonly p: CorePolarity;
    readonly mode: HelicityMode;
}

interface InternalEvalResult {
    readonly valid: boolean;
    readonly E_tot: number;
    readonly E_ex: number;
    readonly E_dmi: number;
    readonly E_anis: number;
    readonly E_zee: number;
    readonly E_mag: number;
    readonly E_mag_local: number;
    readonly E_mag_surf_nl: number;
    readonly E_mag_vol: number;
    readonly gamma_h: number;
    readonly is_degen_helicity: boolean;
    readonly parseval_err: number;
    readonly parseval_err_f1: number;
    readonly nR: number;
    readonly nQ: number;
}

function evaluateEnergyInternal(
    c: number,
    w: number,
    rp: ReducedParams,
    checkParseval: boolean,
    tier: QuadratureTier,
): InternalEvalResult {
    if (w <= 1e-4 || c < 0.0 || !Number.isFinite(c) || !Number.isFinite(w)) {
        return {
            valid: false,
            E_tot: 1e30,
            E_ex: 0.0,
            E_dmi: 0.0,
            E_anis: 0.0,
            E_zee: 0.0,
            E_mag: 0.0,
            E_mag_local: 0.0,
            E_mag_surf_nl: 0.0,
            E_mag_vol: 0.0,
            gamma_h: 0.0,
            is_degen_helicity: false,
            parseval_err: 0.0,
            parseval_err_f1: 0.0,
            nR: 0,
            nQ: 0,
        };
    }

    const rSk = rSkyFromCW(c, w);
    const { r_c, r_hi, nR } = buildRGridInto(c, w, tier);
    const hw = 0.5 * w;
    const invHw = 1.0 / hw;

    let sumEx = 0.0;
    let sumDmi = 0.0;
    let sumSin2 = 0.0;
    let sumOneMCos = 0.0;
    let sumOneMCos2 = 0.0;

    const needDipOrParseval = rp.dip > 0.0 || checkParseval;

    for (let j = 0; j < nR; j++) {
        const rj = R_BUF[j]!;
        const invRj = 1.0 / rj;
        const rdr = rj * DR_BUF[j]!;
        const u1 = (-rj + c) * invHw;
        const u2 = (-rj - c) * invHw;
        const e1 = Math.exp(-Math.abs(u1));
        const e2 = Math.exp(-Math.abs(u2));
        const sech1 = (2.0 * e1) / (1.0 + e1 * e1);
        const sech2 = (2.0 * e2) / (1.0 + e2 * e2);
        const dtheta = -invHw * (sech1 + sech2);

        let sinT: number;
        let cosT: number;
        let oneMCos: number;
        if (u1 > 0.0) {
            const deltaPi = 2.0 * Math.atan(e1) - 2.0 * Math.atan(e2);
            sinT = Math.sin(deltaPi);
            cosT = -Math.cos(deltaPi);
            const sHalf = Math.sin(0.5 * deltaPi);
            oneMCos = 2.0 - 2.0 * sHalf * sHalf;
        } else {
            const th = 2.0 * Math.atan(e1) + 2.0 * Math.atan(e2);
            sinT = Math.sin(th);
            cosT = Math.cos(th);
            const sHalf = Math.sin(0.5 * th);
            oneMCos = 2.0 * sHalf * sHalf;
        }

        const sin2T = sinT * sinT;
        sumEx += (dtheta * dtheta + sin2T * invRj * invRj) * rdr;
        sumDmi += (dtheta + sinT * cosT * invRj) * rdr;
        sumSin2 += sin2T * rdr;
        sumOneMCos += oneMCos * rdr;
        if (checkParseval) {
            sumOneMCos2 += oneMCos * oneMCos * rdr;
        }

        if (needDipOrParseval) {
            const gRes = rj < c ? 2.0 - oneMCos : -oneMCos;
            const w0 = gRes * rdr;
            const w1 = sinT * rdr;
            const invSqrtRj = Math.sqrt(invRj);
            INV_R_BUF[j] = invRj;
            W0_BUF[j] = w0;
            W1_BUF[j] = w1;
            W0_ASYM_BUF[j] = w0 * invSqrtRj;
            W1_ASYM_BUF[j] = w1 * invSqrtRj;
        }
    }

    const eEx = TWO_PI * sumEx;

    // Exact total-derivative analytical core [0, r_c] + tail [r_hi, inf) correction for I_DMI
    let iDmiCore = 0.0;
    if (r_c > 0.0) {
        const deltaPiRc =
            2.0 * Math.atan(Math.exp(-(c - r_c) * invHw)) -
            2.0 * Math.atan(Math.exp(-(c + r_c) * invHw));
        iDmiCore = -TWO_PI * r_c * deltaPiRc;
    }
    const thHi =
        2.0 * Math.atan(Math.exp(-(r_hi - c) * invHw)) +
        2.0 * Math.atan(Math.exp(-(r_hi + c) * invHw));
    const iDmiTail = -TWO_PI * r_hi * thHi;
    const iDmi = TWO_PI * sumDmi + iDmiCore + iDmiTail;

    const eAnis = rp.kappa === 0.0 ? 0.0 : TWO_PI * rp.kappa * sumSin2;
    const eZee = rp.h === 0.0 ? 0.0 : TWO_PI * rp.h * (r_c * r_c + sumOneMCos);
    const eMagLocal = rp.dip === 0.0 ? 0.0 : -TWO_PI * rp.dip * sumSin2;

    let eMagSurfNl = 0.0;
    let bVol = 0.0;
    let parsevalErr0 = 0.0;
    let parsevalErr1 = 0.0;
    let nQ = 0;

    if (needDipOrParseval) {
        const qGrid = buildQGridInto(rSk, w, rp.delta, tier);
        nQ = qGrid.nQ;
        const needVol =
            rp.dip > 0.0 && rp.mode !== 'bloch' && !(rp.mode === 'free' && rp.d_ind === 0.0);
        const needF1 = needVol || checkParseval;

        let sumSurfNl = 0.0;
        let sumVol = 0.0;
        let lhs0 = 0.0;
        let lhs1 = 0.0;
        const twoCSq = 2.0 * c * c;

        const accumulateQContribution = (qi: number, qdqi: number, f0Acc: number, f1Acc: number): void => {
            let f0Step = 0.0;
            if (c > 0.0) {
                const qc = qi * c;
                let j1OverX: number;
                if (qc < 1e-4) {
                    const qc2 = qc * qc;
                    j1OverX = 0.5 - qc2 / 16.0 + (qc2 * qc2) / 384.0;
                } else {
                    j1OverX = besselJ1(qc) / qc;
                }
                f0Step = -twoCSq * j1OverX;
            }

            const f0 = f0Step + f0Acc;
            if (checkParseval) {
                lhs0 += f0 * f0 * qdqi;
                lhs1 += f1Acc * f1Acc * qdqi;
            }

            if (rp.dip > 0.0) {
                const qd = qi * rp.delta;
                let nPar: number;
                if (qd < 1e-4) {
                    const qd2 = qd * qd;
                    nPar = 0.5 * qd - qd2 / 6.0 + (qd2 * qd) / 24.0 - (qd2 * qd2) / 120.0;
                } else {
                    nPar = 1.0 - (1.0 - Math.exp(-qd)) / qd;
                }
                sumSurfNl += nPar * f0 * f0 * qdqi;
                if (needVol) {
                    sumVol += nPar * f1Acc * f1Acc * qdqi;
                }
            }
        };

        const evalSingleQ = (i: number): void => {
            const qi = Q_BUF[i]!;
            const qdqi = qi * DQ_BUF[i]!;
            if (needF1) {
                accumulateHankelJ0J1Pos(
                    qi,
                    nR,
                    R_BUF,
                    INV_R_BUF,
                    W0_BUF,
                    W0_ASYM_BUF,
                    W1_BUF,
                    W1_ASYM_BUF,
                    HANKEL_SUM_PAIR,
                );
                accumulateQContribution(qi, qdqi, HANKEL_SUM_PAIR[0]!, HANKEL_SUM_PAIR[1]!);
            } else {
                const f0Acc = accumulateHankelJ0Pos(qi, nR, R_BUF, INV_R_BUF, W0_BUF, W0_ASYM_BUF);
                accumulateQContribution(qi, qdqi, f0Acc, 0.0);
            }
        };

        const useSteppedUniform =
            qGrid.uniformSegCount >= 3 &&
            qGrid.uniformOrder > 0 &&
            qGrid.uniformChunk * r_hi <= 512.0 &&
            qGrid.qMax * r_hi <= 1e5;

        if (!useSteppedUniform) {
            for (let i = 0; i < nQ; i++) {
                evalSingleQ(i);
            }
        } else {
            const uStart = qGrid.uniformQStart;
            const uSegs = qGrid.uniformSegCount;
            const uOrder = qGrid.uniformOrder;
            const uEnd = uStart + uSegs * uOrder;
            const chunk = qGrid.uniformChunk;

            for (let i = 0; i < uStart; i++) {
                evalSingleQ(i);
            }

            for (let j = 0; j < nR; j++) {
                const dPhi = chunk * R_BUF[j]!;
                C_STEP_BUF[j] = Math.cos(dPhi);
                S_STEP_BUF[j] = Math.sin(dPhi);
            }

            for (let k = 0; k < uOrder; k++) {
                for (let m = 0; m < uSegs; m++) {
                    const idx = uStart + m * uOrder + k;
                    const qi = Q_BUF[idx]!;
                    const qdqi = qi * DQ_BUF[idx]!;

                    if ((m & 15) === 0) {
                        for (let j = 0; j < nR; j++) {
                            const x = qi * R_BUF[j]!;
                            const cx = Math.cos(x);
                            const sx = Math.sin(x);
                            CP_CUR_BUF[j] = cx + sx;
                            CM_CUR_BUF[j] = sx - cx;
                        }
                    }

                    const advancePhase = m + 1 < uSegs && ((m + 1) & 15) !== 0;
                    if (needF1) {
                        accumulateHankelSteppedJ0J1Pos(
                            qi,
                            nR,
                            R_BUF,
                            INV_R_BUF,
                            W0_BUF,
                            W0_ASYM_BUF,
                            W1_BUF,
                            W1_ASYM_BUF,
                            CP_CUR_BUF,
                            CM_CUR_BUF,
                            C_STEP_BUF,
                            S_STEP_BUF,
                            advancePhase,
                            HANKEL_SUM_PAIR,
                        );
                        accumulateQContribution(qi, qdqi, HANKEL_SUM_PAIR[0]!, HANKEL_SUM_PAIR[1]!);
                    } else {
                        const f0Acc = accumulateHankelSteppedJ0Pos(
                            qi,
                            nR,
                            R_BUF,
                            INV_R_BUF,
                            W0_BUF,
                            W0_ASYM_BUF,
                            CP_CUR_BUF,
                            CM_CUR_BUF,
                            C_STEP_BUF,
                            S_STEP_BUF,
                            advancePhase,
                        );
                        accumulateQContribution(qi, qdqi, f0Acc, 0.0);
                    }
                }
            }

            for (let i = uEnd; i < nQ; i++) {
                evalSingleQ(i);
            }
        }

        if (checkParseval) {
            const rhs0 = 2.0 * r_c * r_c + sumOneMCos2;
            parsevalErr0 = Math.abs(lhs0 - rhs0) / Math.max(rhs0, 1e-30);
            const rhs1 = sumSin2;
            parsevalErr1 = Math.abs(lhs1 - rhs1) / Math.max(rhs1, 1e-30);
        }

        if (rp.dip > 0.0) {
            eMagSurfNl = -TWO_PI * rp.dip * sumSurfNl;
            if (needVol) {
                bVol = TWO_PI * rp.dip * sumVol;
            }
        }
    }

    const a1 = -rp.p * rp.d_ind * iDmi;
    const a2 = -rp.p * rp.d_bulk * iDmi;
    const [gammaH, isDegen] = optimizeHelicityExact(a1, a2, bVol, rp.mode);
    const cg = Math.cos(gammaH);
    const sg = Math.sin(gammaH);

    const eDmi = a1 * cg + a2 * sg;
    const eMagVol = bVol * cg * cg;
    const eMag = eMagLocal + eMagSurfNl + eMagVol;
    const eTot = eEx + eDmi + eAnis + eZee + eMag;
    if (
        !Number.isFinite(eTot) ||
        !Number.isFinite(eEx) ||
        !Number.isFinite(eDmi) ||
        !Number.isFinite(eAnis) ||
        !Number.isFinite(eZee) ||
        !Number.isFinite(eMag) ||
        !Number.isFinite(parsevalErr0) ||
        !Number.isFinite(parsevalErr1)
    ) {
        return {
            valid: false,
            E_tot: 1e30,
            E_ex: 0.0,
            E_dmi: 0.0,
            E_anis: 0.0,
            E_zee: 0.0,
            E_mag: 0.0,
            E_mag_local: 0.0,
            E_mag_surf_nl: 0.0,
            E_mag_vol: 0.0,
            gamma_h: 0.0,
            is_degen_helicity: false,
            parseval_err: 0.0,
            parseval_err_f1: 0.0,
            nR: 0,
            nQ: 0,
        };
    }

    return {
        valid: true,
        E_tot: eTot,
        E_ex: eEx,
        E_dmi: eDmi,
        E_anis: eAnis,
        E_zee: eZee,
        E_mag: eMag,
        E_mag_local: eMagLocal,
        E_mag_surf_nl: eMagSurfNl,
        E_mag_vol: eMagVol,
        gamma_h: gammaH,
        is_degen_helicity: isDegen,
        parseval_err: parsevalErr0,
        parseval_err_f1: parsevalErr1,
        nR,
        nQ,
    };
}

function scaleDimlessToKBT300(eDim: number, scaleJ: number): number {
    const eJ = eDim * scaleJ;
    if (Number.isFinite(eJ) && (Math.abs(eJ) >= DBL_MIN_NORMAL || eDim === 0.0)) {
        return eJ / K_B_T300;
    }
    return eDim * (scaleJ / K_B_T300);
}

function buildEnergyBreakdown(ev: InternalEvalResult, t: number, A: number): SkyrmionEnergyBreakdown {
    const scaleJ = t * A;
    return {
        totalDimless: normalizeZero(ev.E_tot),
        totalJ: normalizeZero(ev.E_tot * scaleJ),
        totalKBT300: normalizeZero(scaleDimlessToKBT300(ev.E_tot, scaleJ)),
        exchange: normalizeZero(ev.E_ex),
        dmi: normalizeZero(ev.E_dmi),
        anisotropy: normalizeZero(ev.E_anis),
        zeeman: normalizeZero(ev.E_zee),
        magnetostatic: normalizeZero(ev.E_mag),
        magnetostaticLocal: normalizeZero(ev.E_mag_local),
        magnetostaticSurfaceNonlocal: normalizeZero(ev.E_mag_surf_nl),
        magnetostaticVolume: normalizeZero(ev.E_mag_vol),
    };
}

function isValidEnergyBreakdown(eb: SkyrmionEnergyBreakdown): boolean {
    return (
        Number.isFinite(eb.totalDimless) &&
        Number.isFinite(eb.totalJ) &&
        Number.isFinite(eb.totalKBT300) &&
        Number.isFinite(eb.exchange) &&
        Number.isFinite(eb.dmi) &&
        Number.isFinite(eb.anisotropy) &&
        Number.isFinite(eb.zeeman) &&
        Number.isFinite(eb.magnetostatic) &&
        Number.isFinite(eb.magnetostaticLocal) &&
        Number.isFinite(eb.magnetostaticSurfaceNonlocal) &&
        Number.isFinite(eb.magnetostaticVolume)
    );
}

// ---------------------------------------------------------------------------
// 6. Per-Branch .mx3 Advisor (5-Smooth {2, 3, 5} CuFFT Grid Selection)
// ---------------------------------------------------------------------------

function tryNextCufftSmooth(n: number): number | null {
    if (!Number.isFinite(n) || n > Number.MAX_SAFE_INTEGER) {
        return null;
    }
    const target = Math.max(Math.ceil(n), 16);
    const maxMul2 = Math.floor(Number.MAX_SAFE_INTEGER / 2);
    const maxMul3 = Math.floor(Number.MAX_SAFE_INTEGER / 3);
    const maxMul5 = Math.floor(Number.MAX_SAFE_INTEGER / 5);
    let best = Infinity;
    for (let a = 1; a < best; ) {
        for (let b = a; b < best; ) {
            let c = b;
            let overflowed = false;
            while (c < target) {
                if (c > maxMul5) {
                    overflowed = true;
                    break;
                }
                c *= 5;
            }
            if (!overflowed && c < best) {
                best = c;
            }
            if (b > maxMul3) {
                break;
            }
            b *= 3;
        }
        if (a > maxMul2) {
            break;
        }
        a *= 2;
    }
    return Number.isSafeInteger(best) ? best : null;
}

/**
 * Smallest integer >= max(ceil(n), 16) of the form 2^a * 3^b * 5^c
 * (Section 9.2 5-smooth CuFFT grid sizing).
 */
export function nextCufftSmooth(n: number): number {
    if (!Number.isFinite(n) || n > Number.MAX_SAFE_INTEGER) {
        throw new RangeError('nextCufftSmooth requires a finite number <= Number.MAX_SAFE_INTEGER');
    }
    const smooth = tryNextCufftSmooth(n);
    if (smooth === null) {
        throw new RangeError(`No 5-smooth safe integer exists >= ${Math.max(Math.ceil(n), 16)}`);
    }
    return smooth;
}

function computeBranchMx3Advisor(
    t: number,
    D_mag: number,
    D_bulk: number,
    p: CorePolarity,
    l_ex: number | null,
    Delta_0: number | null,
    xi_DMI: number | null,
    R_ref: number,
    w_ref: number,
    gamma_ref: number,
): SkyrmionMx3Advisor | null {
    const cands: number[] = [];
    if (l_ex !== null && l_ex > 0.0) {
        cands.push(0.5 * l_ex);
    }
    if (Delta_0 !== null && Delta_0 > 0.0) {
        cands.push(0.5 * Delta_0);
    }
    if (xi_DMI !== null && xi_DMI > 0.0) {
        cands.push(0.25 * xi_DMI);
    }
    if (w_ref > 0.0) {
        cands.push(0.25 * w_ref);
    }
    if (R_ref > 0.0) {
        cands.push(0.25 * R_ref);
    }

    const dxMax = cands.length > 0 ? Math.min(...cands) : 2e-9;
    const dxRecommended = Math.max(0.25e-9, dxMax);
    if (
        !Number.isFinite(dxMax) ||
        dxMax <= 0.0 ||
        !Number.isFinite(dxRecommended) ||
        dxRecommended <= 0.0
    ) {
        return null;
    }

    const thinCands: number[] = [];
    if (l_ex !== null && l_ex > 0.0) {
        thinCands.push(0.5 * l_ex);
    }
    if (Delta_0 !== null && Delta_0 > 0.0) {
        thinCands.push(0.5 * Delta_0);
    }
    const thinLimit = thinCands.length > 0 ? Math.min(...thinCands) : Infinity;

    let nz: number;
    let dz: number;
    if (t <= thinLimit && D_bulk === 0.0) {
        nz = 1;
        dz = t;
    } else {
        const dzCands: number[] = [];
        if (l_ex !== null && l_ex > 0.0) {
            dzCands.push(0.5 * l_ex);
        }
        if (Delta_0 !== null && Delta_0 > 0.0) {
            dzCands.push(0.5 * Delta_0);
        }
        if (xi_DMI !== null && xi_DMI > 0.0) {
            dzCands.push(0.25 * xi_DMI);
        }
        const dzMax = dzCands.length > 0 ? Math.min(...dzCands) : t / 4.0;
        if (!Number.isFinite(dzMax) || dzMax <= 0.0) {
            return null;
        }
        const nzRaw = Math.ceil(t / dzMax);
        if (!Number.isFinite(nzRaw) || nzRaw > Number.MAX_SAFE_INTEGER) {
            return null;
        }
        nz = Math.max(4, nzRaw);
        dz = t / nz;
    }
    if (!Number.isSafeInteger(nz) || nz < 1 || !Number.isFinite(dz) || dz <= 0.0) {
        return null;
    }

    const L_min = Math.max(8.0 * R_ref + 6.0 * w_ref, 6.0 * t, 64.0 * dxRecommended);
    if (!Number.isFinite(L_min) || L_min <= 0.0) {
        return null;
    }
    const nx = tryNextCufftSmooth(Math.ceil(L_min / dxRecommended));
    if (nx === null) {
        return null;
    }
    const L_box = nx * dxRecommended;
    if (!Number.isFinite(L_box) || L_box <= 0.0) {
        return null;
    }

    // Section 9.2 Item 4: pure dipolar bubbles (D_mag === 0) relax to Bloch walls in MuMax3
    // even if tested in forced 'neel' mode (seeding NeelSkyrmion at D_mag = 0 traps MuMax3's
    // precessional-free minimize() on the unstable gamma_h = 0 mirror-symmetry saddle).
    let initSnippet: string;
    if (D_mag > 0.0 && Math.abs(Math.cos(gamma_ref)) >= Math.abs(Math.sin(gamma_ref))) {
        const cInit = Math.cos(gamma_ref) >= 0.0 ? 1 : -1;
        initSnippet = `m = NeelSkyrmion(${cInit}, ${p})`;
    } else {
        const cInit = Math.sin(gamma_ref) >= 0.0 ? 1 : -1;
        initSnippet = `m = BlochSkyrmion(${cInit}, ${p})`;
    }

    return {
        dxMax: normalizeZero(dxMax),
        dxRecommended: normalizeZero(dxRecommended),
        dz: normalizeZero(dz),
        nx,
        ny: nx,
        nz,
        L_min: normalizeZero(L_min),
        L_box: normalizeZero(L_box),
        initSnippet,
    };
}

// ---------------------------------------------------------------------------
// 7. Public Entry Points
// ---------------------------------------------------------------------------

/** Pure helper to generate radial profile samples for any converged branch (safe on main thread). */
export function sampleRadialProfile(
    c_m: number,
    w_m: number,
    gamma_h: number,
    polarity: CorePolarity,
    numPoints: number = 160,
): RadialProfileSample[] {
    if (
        !Number.isFinite(c_m) ||
        c_m < 0.0 ||
        !Number.isFinite(w_m) ||
        w_m <= 0.0 ||
        !Number.isFinite(gamma_h) ||
        (polarity !== -1 && polarity !== 1) ||
        !Number.isFinite(numPoints) ||
        numPoints <= 0.0 ||
        numPoints > MAX_RADIAL_PROFILE_POINTS
    ) {
        throw new RangeError('Invalid arguments to sampleRadialProfile');
    }

    const hw = 0.5 * w_m;
    if (hw <= 0.0) {
        throw new RangeError('Wall half-width w_m / 2 underflowed IEEE-754 double precision');
    }
    const N = Math.max(2, Math.floor(numPoints));
    const R_Sk = rSkyFromCW(c_m, w_m);
    const rMax = Math.max(2.5 * R_Sk + 4.0 * w_m, 6.0 * w_m);
    if (!Number.isFinite(rMax) || rMax <= 0.0) {
        throw new RangeError('Radial sampling outer radius overflowed IEEE-754 double precision');
    }
    const cosGamma = Math.cos(gamma_h);
    const sinGamma = Math.sin(gamma_h);
    const samples: RadialProfileSample[] = new Array<RadialProfileSample>(N);
    let prevR = -1.0;

    for (let k = 0; k < N; k++) {
        const r =
            k === 0
                ? 0.0
                : k === N - 1
                  ? rMax
                  : Number.isFinite(rMax * k)
                    ? (rMax * k) / (N - 1)
                    : (k / (N - 1)) * rMax;
        if (r <= prevR) {
            throw new RangeError('Radial sampling step rMax / (N - 1) underflowed IEEE-754 double precision');
        }
        prevR = r;
        let theta0: number;
        let sinTheta0: number;
        let cosTheta0: number;

        if (k === 0) {
            theta0 = Math.PI;
            sinTheta0 = 0.0;
            cosTheta0 = -1.0;
        } else {
            const u1 = (-r + c_m) / hw;
            const u2 = (-r - c_m) / hw;
            const e1 = Math.exp(-Math.abs(u1));
            const e2 = Math.exp(-Math.abs(u2));
            if (u1 > 0.0) {
                const deltaPi = 2.0 * Math.atan(e1) - 2.0 * Math.atan(e2);
                theta0 = Math.PI - deltaPi;
                sinTheta0 = Math.sin(deltaPi);
                cosTheta0 = -Math.cos(deltaPi);
            } else {
                theta0 = 2.0 * Math.atan(e1) + 2.0 * Math.atan(e2);
                sinTheta0 = Math.sin(theta0);
                cosTheta0 = Math.cos(theta0);
            }
        }

        const theta = polarity === -1 ? theta0 : Math.PI - theta0;
        const mz = -polarity * cosTheta0;
        const mRadial = sinTheta0 * cosGamma;
        const mAzimuthal = sinTheta0 * sinGamma;

        samples[k] = {
            r: normalizeZero(r),
            theta: normalizeZero(theta),
            mz: normalizeZero(mz),
            mRadial: normalizeZero(mRadial),
            mAzimuthal: normalizeZero(mAzimuthal),
        };
    }

    return samples;
}

/**
 * Low-level evaluator for unit tests (Parseval self-checks, custom sweeps).
 * Throws RangeError if `input` fails validation or if `c_m < 0`, `w_m <= 0`, or non-finite.
 */
export function evaluateSkyrmionEnergy(
    input: SkyrmionInputSI,
    c_m: number,
    w_m: number,
    options?: { tier?: QuadratureTier; checkParseval?: boolean },
): {
    energy: SkyrmionEnergyBreakdown;
    gamma_h: number;
    isDegenerateHelicity: boolean;
    parsevalErrorF0: number;
    parsevalErrorF1: number;
    nR: number;
    nQ: number;
} {
    if (!isValidInputParameters(input)) {
        throw new RangeError('Invalid SkyrmionInputSI parameters');
    }
    if (!Number.isFinite(c_m) || c_m < 0.0 || !Number.isFinite(w_m) || w_m <= 0.0) {
        throw new RangeError('c_m must be >= 0 and w_m must be > 0 and finite');
    }
    const tier = options?.tier ?? 'exact';
    if (tier !== 'exact' && tier !== 'scan') {
        throw new RangeError(`Unsupported QuadratureTier: ${String(tier)}`);
    }
    const checkParseval = options?.checkParseval ?? false;

    const { A, K_u, M_s, t, D_ind, D_bulk, B_z, polarity, helicityMode } = input;
    if (M_s > 0.0 && !Number.isFinite(MU_0 * M_s * M_s)) {
        throw new RangeError('Magnetostatic energy density mu_0 * M_s^2 overflowed IEEE-754 double precision');
    }
    const scaleJ = t * A;
    if (!Number.isFinite(scaleJ) || scaleJ <= 0.0 || !Number.isFinite(scaleJ / K_B_T300)) {
        throw new RangeError('Energy scale t * A overflowed or underflowed IEEE-754 double precision');
    }
    const scales = computeConfiningScales(A, K_u, M_s, D_ind, D_bulk, B_z);
    if (scales === null) {
        throw new RangeError('No confining energy scale (K_scale <= 0)');
    }
    const { K_scale, l_scale } = scales;
    const delta = t / l_scale;
    if (!Number.isFinite(delta) || delta <= 0.0 || delta > MAX_DIMENSIONLESS_DELTA) {
        throw new RangeError('Dimensionless thickness t / l_scale is out of representable range');
    }

    const cDim = c_m / l_scale;
    const wDim = w_m / l_scale;
    if (!Number.isFinite(cDim) || !Number.isFinite(wDim) || wDim <= 1e-4) {
        throw new RangeError('Dimensionless wall width w / l_scale must exceed 1e-4 and be finite');
    }

    const B_eff = -polarity * B_z;
    const dIndDim = computeReducedDmiSafe(D_ind, l_scale, A);
    const dBulkDim = computeReducedDmiSafe(D_bulk, l_scale, A);
    const rp: ReducedParams = {
        l_scale,
        kappa: K_u / K_scale,
        h: computeReducedZeemanSafe(B_eff, M_s, K_scale),
        d_ind: dIndDim,
        d_bulk: dBulkDim,
        dip: computeReducedDipSafe(M_s, K_scale),
        delta,
        p: polarity,
        mode: helicityMode,
    };

    const ev = evaluateEnergyInternal(cDim, wDim, rp, checkParseval, tier);
    if (!ev.valid) {
        throw new RangeError('Evaluated skyrmion energy overflowed IEEE-754 double precision');
    }
    const energy = buildEnergyBreakdown(ev, t, A);
    if (!isValidEnergyBreakdown(energy)) {
        throw new RangeError('Evaluated skyrmion energy overflowed IEEE-754 double precision');
    }
    return {
        energy,
        gamma_h: normalizeZero(ev.gamma_h),
        isDegenerateHelicity: ev.is_degen_helicity,
        parsevalErrorF0: normalizeZero(ev.parseval_err),
        parsevalErrorF1: normalizeZero(ev.parseval_err_f1),
        nR: ev.nR,
        nQ: ev.nQ,
    };
}

interface RawPolishedMinimum {
    readonly rDimless: number;
    readonly wDimless: number;
    readonly cDimless: number;
    branch: SkyrmionBranchSolution;
}

/** Main solver entry point (run inside Web Worker for interactive UI). */
export function solveSkyrmionVariational(input: SkyrmionInputSI): SkyrmionSolverResult {
    const t0 = nowMs();

    const makeInvalidResult = (code: SkyrmionWarningCode): SkyrmionSolverResult => ({
        status: 'invalid',
        minima: [],
        barriers: [],
        primary: null,
        diagnostics: null,
        warnings: [code],
        energyLandscape: [],
        radialProfile: [],
        mx3Advisor: null,
        evalCount: 0,
        besselCallCount: 0,
        elapsedMs: normalizeZero(Math.max(0.0, nowMs() - t0)),
    });

    if (!isValidInputParameters(input)) {
        return makeInvalidResult('INVALID_INPUT_PARAMETERS');
    }

    const { A, K_u, M_s, t, D_ind, D_bulk, B_z, polarity, helicityMode } = input;
    const scaleJ = t * A;
    if (!Number.isFinite(scaleJ) || scaleJ <= 0.0 || !Number.isFinite(scaleJ / K_B_T300)) {
        return makeInvalidResult('INVALID_INPUT_PARAMETERS');
    }
    const scales = computeConfiningScales(A, K_u, M_s, D_ind, D_bulk, B_z);
    if (scales === null) {
        return makeInvalidResult('NO_CONFINING_ENERGY_SCALE');
    }
    const { K_scale, l_scale } = scales;
    const deltaRaw = t / l_scale;
    if (!Number.isFinite(deltaRaw) || deltaRaw <= 0.0 || deltaRaw > MAX_DIMENSIONLESS_DELTA) {
        return makeInvalidResult('INVALID_INPUT_PARAMETERS');
    }

    const B_eff = normalizeZero(-polarity * B_z);
    const dIndRaw = computeReducedDmiSafe(D_ind, l_scale, A);
    const dBulkRaw = computeReducedDmiSafe(D_bulk, l_scale, A);
    const rp: ReducedParams = {
        l_scale,
        kappa: normalizeZero(K_u / K_scale),
        h: normalizeZero(computeReducedZeemanSafe(B_eff, M_s, K_scale)),
        d_ind: normalizeZero(dIndRaw),
        d_bulk: normalizeZero(dBulkRaw),
        dip: normalizeZero(computeReducedDipSafe(M_s, K_scale)),
        delta: normalizeZero(deltaRaw),
        p: polarity,
        mode: helicityMode,
    };

    // Micromagnetic reference scales (strictly null when physically undefined or non-representable)
    const mu0Ms2 = M_s > 0.0 ? MU_0 * M_s * M_s : 0.0;
    if (!Number.isFinite(mu0Ms2)) {
        return makeInvalidResult('INVALID_INPUT_PARAMETERS');
    }
    const K_d = 0.5 * mu0Ms2;
    const K_eff = K_u - K_d;
    let Q: number | null = null;
    if (M_s > 0.0) {
        if (K_u === 0.0) {
            Q = 0.0;
        } else if (K_d >= DBL_MIN_NORMAL) {
            const qRaw = K_u / K_d;
            if (Number.isFinite(qRaw)) {
                Q = normalizeZero(qRaw);
            }
        } else {
            const halfMu0Ms = 0.5 * MU_0 * M_s;
            const qRaw = halfMu0Ms > 0.0 ? K_u / M_s / halfMu0Ms : Infinity;
            if (Number.isFinite(qRaw)) {
                Q = normalizeZero(qRaw);
            }
        }
    }

    let l_ex: number | null = null;
    if (M_s > 0.0) {
        const lexRad =
            mu0Ms2 >= DBL_MIN_NORMAL
                ? Number.isFinite(2.0 * A)
                    ? (2.0 * A) / mu0Ms2
                    : 2.0 * (A / mu0Ms2)
                : NaN;
        const lexRaw =
            Number.isFinite(lexRad) && lexRad >= DBL_MIN_NORMAL
                ? Math.sqrt(lexRad)
                : (Math.SQRT2 / Math.sqrt(MU_0)) * (Math.sqrt(A) / M_s);
        if (Number.isFinite(lexRaw) && lexRaw > 0.0) {
            l_ex = normalizeZero(lexRaw);
        }
    }

    let Delta_0: number | null = null;
    if (K_u > 0.0) {
        const d0Raw =
            Number.isFinite(A / K_u) && A / K_u >= DBL_MIN_NORMAL
                ? Math.sqrt(A / K_u)
                : Math.sqrt(A) / Math.sqrt(K_u);
        if (Number.isFinite(d0Raw) && d0Raw > 0.0) {
            Delta_0 = normalizeZero(d0Raw);
        }
    }

    let Delta_eff: number | null = null;
    if (K_eff > 0.0) {
        const deffRaw =
            Number.isFinite(A / K_eff) && A / K_eff >= DBL_MIN_NORMAL
                ? Math.sqrt(A / K_eff)
                : Math.sqrt(A) / Math.sqrt(K_eff);
        if (Number.isFinite(deffRaw) && deffRaw > 0.0) {
            Delta_eff = normalizeZero(deffRaw);
        }
    }

    const D_mag = Math.hypot(D_ind, D_bulk);
    let L_D: number | null = null;
    let xi_DMI: number | null = null;
    if (D_mag > 0.0) {
        const aOverD = A / D_mag;
        const ldRaw = Number.isFinite(4.0 * Math.PI * A)
            ? (4.0 * Math.PI * A) / D_mag
            : 4.0 * Math.PI * aOverD;
        if (Number.isFinite(ldRaw) && ldRaw > 0.0) {
            L_D = normalizeZero(ldRaw);
        }
        const xiRaw = Number.isFinite(2.0 * A) ? (2.0 * A) / D_mag : 2.0 * aOverD;
        if (Number.isFinite(xiRaw) && xiRaw > 0.0) {
            xi_DMI = normalizeZero(xiRaw);
        }
    }

    let D_c_1d: number | null = null;
    if (K_eff > 0.0) {
        const dcRaw = (4.0 / Math.PI) * (Math.sqrt(A) * Math.sqrt(K_eff));
        if (Number.isFinite(dcRaw) && dcRaw > 0.0) {
            D_c_1d = normalizeZero(dcRaw);
        }
    }
    const kappa_rohart: number | null =
        D_c_1d !== null && D_c_1d > 0.0 && Number.isFinite(D_mag / D_c_1d)
            ? normalizeZero(D_mag / D_c_1d)
            : null;
    const tOverLex: number | null =
        l_ex !== null && l_ex > 0.0 && Number.isFinite(t / l_ex) ? normalizeZero(t / l_ex) : null;

    const diagnostics: MicromagneticDiagnostics = {
        l_scale: normalizeZero(l_scale),
        kappa: rp.kappa,
        h: rp.h,
        d_ind: rp.d_ind,
        d_bulk: rp.d_bulk,
        dip: rp.dip,
        delta: rp.delta,
        l_ex,
        Delta_0,
        Delta_eff,
        L_D,
        xi_DMI,
        Q,
        D_c_1d,
        kappa_rohart,
        tOverLex,
        B_eff,
        topologicalCharge: polarity,
    };

    let evalCount = 0;
    let besselCallCount = 0;

    const minWAtR = (
        rTarget: number,
        tol: number,
        wHint: number | null,
        tier: QuadratureTier,
    ): [number, number, boolean] => {
        const wMax = (2.0 * rTarget) / ASINH_1;
        const wLo = Math.min(0.35, 0.1 * wMax);
        const logLo = Math.log(wLo);
        const logHi = Math.log(wMax);

        const evalAtLogW = (logW: number): [number, boolean] => {
            evalCount += 1;
            const w = Math.exp(logW);
            const c = cFromRW(rTarget, w);
            if (c < 0.0) {
                return [1e30, false];
            }
            const ev = evaluateEnergyInternal(c, w, rp, false, tier);
            besselCallCount += ev.nR * ev.nQ;
            return [ev.E_tot, ev.valid];
        };

        let lastBrentValid = false;
        const obj = (logW: number): number => {
            const [energyVal, isValid] = evalAtLogW(logW);
            lastBrentValid = isValid;
            return energyVal;
        };

        let gridLw: number[];
        let gridE: number[];
        let gridValid: boolean[];
        let bestI = 0;
        let aLw: number;
        let bLw: number;
        let lwOpt: number;
        let eOpt: number;

        if (wHint !== null && wLo < wHint && wHint < wMax) {
            const lwHint = Math.log(wHint);
            const dTight = 0.28;
            const tLo = Math.max(logLo, lwHint - dTight);
            const tHi = Math.min(logHi, lwHint + dTight);

            if (tLo < lwHint - 1e-7 && lwHint < tHi - 1e-7) {
                const [eMid, vMid] = evalAtLogW(lwHint);
                const [eLo, vLo] = evalAtLogW(tLo);
                const [eHi, vHi] = evalAtLogW(tHi);

                if (vMid && eMid < eLo && eMid < eHi) {
                    gridLw = [tLo, lwHint, tHi];
                    gridE = [eLo, eMid, eHi];
                    gridValid = [vLo, vMid, vHi];
                    bestI = 1;
                    lastBrentValid = vMid;
                    const wSeed = eLo <= eHi ? tLo : tHi;
                    const fwSeed = eLo <= eHi ? eLo : eHi;
                    const vSeed = eLo <= eHi ? tHi : tLo;
                    const fvSeed = eLo <= eHi ? eHi : eLo;
                    [lwOpt, eOpt] = brentMinimizeSeeded(
                        obj,
                        tLo,
                        tHi,
                        lwHint,
                        eMid,
                        wSeed,
                        fwSeed,
                        vSeed,
                        fvSeed,
                        tol,
                    );
                    let validOpt = lastBrentValid && eOpt < 1e29;
                    if (gridE[bestI]! < eOpt) {
                        lwOpt = gridLw[bestI]!;
                        eOpt = gridE[bestI]!;
                        validOpt = gridValid[bestI]!;
                    } else if (!validOpt) {
                        const wCheck = Math.exp(lwOpt);
                        const cCheck = cFromRW(rTarget, wCheck);
                        validOpt =
                            cCheck >= 0.0 &&
                            evaluateEnergyInternal(cCheck, wCheck, rp, false, tier).valid;
                    }
                    return [eOpt, Math.exp(lwOpt), validOpt];
                }
            }

            const locLo = Math.max(logLo, lwHint - Math.log(3.0));
            const locHi = Math.min(logHi, lwHint + Math.log(3.0));
            const nBr = 5;
            gridLw = new Array<number>(nBr);
            gridE = new Array<number>(nBr);
            gridValid = new Array<boolean>(nBr);
            for (let i = 0; i < nBr; i++) {
                const lw = locLo + (i * (locHi - locLo)) / (nBr - 1);
                gridLw[i] = lw;
                const [ei, vi] = evalAtLogW(lw);
                gridE[i] = ei;
                gridValid[i] = vi;
                if (ei < gridE[bestI]!) {
                    bestI = i;
                }
            }
            if (
                (bestI === 0 && locLo > logLo + 1e-9) ||
                (bestI === nBr - 1 && locHi < logHi - 1e-9)
            ) {
                aLw = logLo;
                bLw = logHi;
            } else {
                aLw = gridLw[Math.max(0, bestI - 1)]!;
                bLw = gridLw[Math.min(nBr - 1, bestI + 1)]!;
            }
        } else {
            const nBr = 7;
            gridLw = new Array<number>(nBr);
            gridE = new Array<number>(nBr);
            gridValid = new Array<boolean>(nBr);
            for (let i = 0; i < nBr; i++) {
                const lw = logLo + (i * (logHi - logLo)) / (nBr - 1);
                gridLw[i] = lw;
                const [ei, vi] = evalAtLogW(lw);
                gridE[i] = ei;
                gridValid[i] = vi;
                if (ei < gridE[bestI]!) {
                    bestI = i;
                }
            }
            aLw = gridLw[Math.max(0, bestI - 1)]!;
            bLw = gridLw[Math.min(nBr - 1, bestI + 1)]!;
        }

        [lwOpt, eOpt] = brentMinimize(obj, aLw, bLw, tol);
        let validOpt = lastBrentValid && eOpt < 1e29;
        // Mandatory c = 0 boundary guard: never return worse energy than the best bracket point
        if (gridE[bestI]! < eOpt) {
            lwOpt = gridLw[bestI]!;
            eOpt = gridE[bestI]!;
            validOpt = gridValid[bestI]!;
        } else if (!validOpt) {
            const wCheck = Math.exp(lwOpt);
            const cCheck = cFromRW(rTarget, wCheck);
            validOpt = cCheck >= 0.0 && evaluateEnergyInternal(cCheck, wCheck, rp, false, tier).valid;
        }
        return [eOpt, Math.exp(lwOpt), validOpt];
    };

    // Global log-R scan (warm-started in w, using 'scan' quadrature tier)
    const rMin = 0.15;
    const rMaxBase = Math.max(140.0, 6.0 * rp.delta);
    const nScanBase = 36;
    const stepRatio = Math.pow(rMaxBase / rMin, 1.0 / (nScanBase - 1));

    const rGrid: number[] = [];
    const eGrid: number[] = [];
    const wGrid: number[] = [];
    const vGrid: boolean[] = [];
    let prevW: number | null = null;
    let prevPrevW: number | null = null;

    for (let i = 0; i < nScanBase; i++) {
        const rg = rMin * Math.pow(stepRatio, i);
        let wPred = prevW;
        if (prevW !== null && prevPrevW !== null && prevPrevW > 0.0) {
            const ratio = Math.min(Math.max(prevW / prevPrevW, 0.72), 1.38);
            wPred = prevW * ratio;
        }
        const [ei, wi, vi] = minWAtR(rg, 3e-3, wPred, 'scan');
        rGrid.push(rg);
        eGrid.push(ei);
        wGrid.push(wi);
        vGrid.push(vi);
        prevPrevW = prevW;
        prevW = wi;
    }

    // Adaptive right-tail extension when h > 0 and energy is still falling at rMaxBase
    const rHardCap = 1500.0;
    if (rp.h > 0.0 && eGrid[eGrid.length - 1]! < eGrid[eGrid.length - 2]!) {
        let turnedUp = false;
        while (rGrid[rGrid.length - 1]! * stepRatio <= rHardCap) {
            const rNext = rGrid[rGrid.length - 1]! * stepRatio;
            const [ei, wi, vi] = minWAtR(rNext, 3e-3, prevW, 'scan');
            rGrid.push(rNext);
            eGrid.push(ei);
            wGrid.push(wi);
            vGrid.push(vi);
            prevW = wi;
            if (turnedUp) {
                break;
            }
            if (eGrid[eGrid.length - 1]! > eGrid[eGrid.length - 2]!) {
                turnedUp = true;
            }
        }
    }

    const nScan = rGrid.length;
    const energyLandscape: EnergyLandscapePoint[] = new Array<EnergyLandscapePoint>(nScan);
    for (let i = 0; i < nScan; i++) {
        const R_pt = normalizeZero(rGrid[i]! * l_scale);
        const w_pt = normalizeZero(wGrid[i]! * l_scale);
        const eDim = eGrid[i]!;
        const eJ = eDim * scaleJ;
        if (
            !vGrid[i] ||
            !Number.isFinite(R_pt) ||
            R_pt <= 0.0 ||
            !Number.isFinite(w_pt) ||
            w_pt <= 0.0 ||
            !Number.isFinite(eDim) ||
            !Number.isFinite(eJ)
        ) {
            return makeInvalidResult('INVALID_INPUT_PARAMETERS');
        }
        energyLandscape[i] = {
            R: R_pt,
            w: w_pt,
            E_dimless: normalizeZero(eDim),
            E_J: normalizeZero(eJ),
        };
    }

    // Detect all interior local minima and polish via two-stage ('scan' -> 'exact') 2D simplex
    const rawMinima: RawPolishedMinimum[] = [];
    for (let i = 1; i < nScan - 1; i++) {
        if (eGrid[i]! < eGrid[i - 1]! && eGrid[i]! <= eGrid[i + 1]!) {
            const rLoBasin = rGrid[i - 1]!;
            const rHiBasin = rGrid[i + 1]!;
            const wLocalHint = wGrid[i]!;
            const cSeed0 = Math.max(0.0, cFromRW(rGrid[i]!, wLocalHint));

            let cInit: number;
            let lwInit: number;
            if (cSeed0 > 0.05 * wLocalHint) {
                const obj2dScan = (cVal: number, lwVal: number): number => {
                    evalCount += 1;
                    if (cVal < 0.0) {
                        return 1e30 + 1e10 * Math.abs(cVal);
                    }
                    const wVal = Math.exp(lwVal);
                    const rVal = rSkyFromCW(cVal, wVal);
                    if (rVal < rLoBasin) {
                        return 1e28 + 1e8 * (rLoBasin - rVal);
                    }
                    if (rVal > rHiBasin) {
                        return 1e28 + 1e8 * (rVal - rHiBasin);
                    }
                    const ev = evaluateEnergyInternal(cVal, wVal, rp, false, 'scan');
                    besselCallCount += ev.nR * ev.nQ;
                    return ev.E_tot;
                };
                const [cScanOpt, lwScanOpt] = nelderMead2d(
                    obj2dScan,
                    cSeed0,
                    Math.log(wLocalHint),
                    Math.max(0.08 * Math.max(cSeed0, wLocalHint), 5e-3),
                    0.06,
                    2e-5,
                    1e-8,
                    160,
                );
                cInit = Math.max(0.0, cScanOpt);
                lwInit = lwScanOpt;
            } else {
                const [lrOpt] = brentMinimize(
                    (lr: number) => minWAtR(Math.exp(lr), 1e-4, wLocalHint, 'scan')[0],
                    Math.log(rLoBasin),
                    Math.log(rHiBasin),
                    1e-4,
                );
                const rOpt = Math.exp(lrOpt);
                const [, wOpt] = minWAtR(rOpt, 1e-5, wLocalHint, 'scan');
                cInit = Math.max(0.0, cFromRW(rOpt, wOpt));
                lwInit = Math.log(wOpt);
            }
            const wInit = Math.exp(lwInit);

            const obj2d = (cVal: number, lwVal: number): number => {
                evalCount += 1;
                if (cVal < 0.0) {
                    return 1e30 + 1e10 * Math.abs(cVal);
                }
                const ev = evaluateEnergyInternal(cVal, Math.exp(lwVal), rp, false, 'exact');
                besselCallCount += ev.nR * ev.nQ;
                return ev.E_tot;
            };

            let cCur = cInit;
            let lwCur = lwInit;
            let newtonConverged = false;

            // Fast 7-point central-Hessian 2D Newton polish for interior minima (c > 0),
            // falling back to 2D Nelder-Mead if non-convex or near the c = 0 boundary.
            if (cCur > 1e-2 * wInit) {
                let fBest = obj2d(cCur, lwCur);
                for (let nIt = 0; nIt < 3; nIt++) {
                    const wCur = Math.exp(lwCur);
                    const scaleFactor = nIt === 0 ? 5e-4 : nIt === 1 ? 8e-5 : 3e-5;
                    const hc = Math.max(scaleFactor * Math.max(cCur, wCur), 1e-5);
                    const hlw = scaleFactor;
                    if (cCur <= 2.0 * hc) {
                        break;
                    }
                    const f00 = fBest;
                    const fp0 = obj2d(cCur + hc, lwCur);
                    const fm0 = obj2d(cCur - hc, lwCur);
                    const f0p = obj2d(cCur, lwCur + hlw);
                    const f0m = obj2d(cCur, lwCur - hlw);
                    const fpp = obj2d(cCur + hc, lwCur + hlw);
                    const fmm = obj2d(cCur - hc, lwCur - hlw);

                    const gc = (fp0 - fm0) / (2.0 * hc);
                    const gl = (f0p - f0m) / (2.0 * hlw);
                    const hcc = (fp0 - 2.0 * f00 + fm0) / (hc * hc);
                    const hll = (f0p - 2.0 * f00 + f0m) / (hlw * hlw);
                    const hcl = (fpp + fmm - fp0 - fm0 - f0p - f0m + 2.0 * f00) / (2.0 * hc * hlw);
                    const det = hcc * hll - hcl * hcl;

                    if (
                        !Number.isFinite(det) ||
                        hcc <= 0.0 ||
                        hll <= 0.0 ||
                        det <= 1e-10 * hcc * hll
                    ) {
                        break;
                    }

                    const dc = -(hll * gc - hcl * gl) / det;
                    const dl = -(-hcl * gc + hcc * gl) / det;
                    if (
                        !Number.isFinite(dc) ||
                        !Number.isFinite(dl) ||
                        Math.abs(dc) > 20.0 * hc ||
                        Math.abs(dl) > 20.0 * hlw ||
                        cCur + dc <= 0.0
                    ) {
                        break;
                    }

                    const cCand = cCur + dc;
                    const lwCand = lwCur + dl;
                    const fCand = obj2d(cCand, lwCand);
                    if (fCand <= fBest + 1e-12 * Math.max(1.0, Math.abs(fBest))) {
                        cCur = cCand;
                        lwCur = lwCand;
                        fBest = fCand;
                        if (
                            Math.abs(dc) <= 1e-7 * Math.max(1.0, cCur) &&
                            Math.abs(dl) <= 1e-7
                        ) {
                            newtonConverged = true;
                            break;
                        }
                    } else {
                        break;
                    }
                }
            }

            let cFin = cCur;
            let lwFin = lwCur;
            if (!newtonConverged) {
                const wSeedExact = Math.exp(lwCur);
                [cFin, lwFin] = nelderMead2d(
                    obj2d,
                    cCur,
                    lwCur,
                    Math.max(1e-3 * Math.max(cCur, wSeedExact), 2e-4),
                    1e-3,
                    1e-8,
                    1e-10,
                    300,
                );
            }
            const wFin = Math.exp(lwFin);
            const rFin = rSkyFromCW(cFin, wFin);
            const detail = evaluateEnergyInternal(cFin, wFin, rp, true, 'exact');
            if (!detail.valid) {
                return makeInvalidResult('INVALID_INPUT_PARAMETERS');
            }

            const R_m = normalizeZero(rFin * l_scale);
            const w_m = normalizeZero(wFin * l_scale);
            const c_m = normalizeZero(cFin * l_scale);
            const aspectRW = normalizeZero(rFin / wFin);
            const rProfileMax = Math.max(2.5 * R_m + 4.0 * w_m, 6.0 * w_m);
            if (
                !Number.isFinite(R_m) ||
                R_m <= 0.0 ||
                !Number.isFinite(w_m) ||
                w_m <= 0.0 ||
                0.5 * w_m <= 0.0 ||
                !Number.isFinite(c_m) ||
                c_m < 0.0 ||
                !Number.isFinite(aspectRW) ||
                !Number.isFinite(rProfileMax) ||
                rProfileMax <= 0.0 ||
                rProfileMax / 159.0 <= 0.0
            ) {
                return makeInvalidResult('INVALID_INPUT_PARAMETERS');
            }

            const branchEnergy = buildEnergyBreakdown(detail, t, A);
            if (!isValidEnergyBreakdown(branchEnergy)) {
                return makeInvalidResult('INVALID_INPUT_PARAMETERS');
            }

            const branchAdvisor = computeBranchMx3Advisor(
                t,
                D_mag,
                D_bulk,
                polarity,
                l_ex,
                Delta_0,
                xi_DMI,
                R_m,
                w_m,
                detail.gamma_h,
            );
            if (branchAdvisor === null) {
                return makeInvalidResult('INVALID_INPUT_PARAMETERS');
            }

            rawMinima.push({
                rDimless: rFin,
                wDimless: wFin,
                cDimless: cFin,
                branch: {
                    branchKind: 'unique',
                    R_Sk: R_m,
                    w: w_m,
                    c: c_m,
                    gamma_h: normalizeZero(detail.gamma_h),
                    isDegenerateHelicity: detail.is_degen_helicity,
                    aspectRatioRW: aspectRW,
                    energy: branchEnergy,
                    parsevalErrorF0: normalizeZero(detail.parseval_err),
                    parsevalErrorF1: normalizeZero(detail.parseval_err_f1),
                    nR: detail.nR,
                    nQ: detail.nQ,
                    mx3Advisor: branchAdvisor,
                },
            });
        }
    }

    // Deduplicate minima closer than 5% in R
    rawMinima.sort((a, b) => a.rDimless - b.rDimless);
    const deduped: RawPolishedMinimum[] = [];
    for (const m of rawMinima) {
        const last = deduped[deduped.length - 1];
        if (last === undefined || Math.abs(Math.log(m.rDimless / last.rDimless)) > 0.05) {
            deduped.push(m);
        } else if (m.branch.energy.totalDimless < last.branch.energy.totalDimless) {
            deduped[deduped.length - 1] = m;
        }
    }

    const computeBarrier = (
        m1: RawPolishedMinimum,
        m2: RawPolishedMinimum,
    ): EnergyBarrier | null => {
        const r1 = m1.rDimless;
        const r2 = m2.rDimless;
        let jMax = -1;
        for (let k = 0; k < nScan; k++) {
            const rk = rGrid[k]!;
            if (rk > r1 && rk < r2) {
                if (jMax === -1 || eGrid[k]! > eGrid[jMax]!) {
                    jMax = k;
                }
            }
        }

        let loLr: number;
        let hiLr: number;
        let wBHint: number;
        if (jMax !== -1) {
            loLr = Math.max(Math.log(rGrid[Math.max(0, jMax - 1)]!), Math.log(r1));
            hiLr = Math.min(Math.log(rGrid[Math.min(nScan - 1, jMax + 1)]!), Math.log(r2));
            wBHint = wGrid[jMax]!;
        } else {
            loLr = Math.log(r1);
            hiLr = Math.log(r2);
            wBHint = 0.5 * (m1.wDimless + m2.wDimless);
        }

        const [lrB] = brentMinimize(
            (lr: number) => -minWAtR(Math.exp(lr), 1e-5, wBHint, 'exact')[0],
            loLr,
            hiLr,
            1e-5,
        );
        const rB = Math.exp(lrB);
        const [, wB] = minWAtR(rB, 1e-6, wBHint, 'exact');
        const cB = Math.max(0.0, cFromRW(rB, wB));
        const detB = evaluateEnergyInternal(cB, wB, rp, true, 'exact');
        if (!detB.valid) {
            return null;
        }

        const dE12 = detB.E_tot - m1.branch.energy.totalDimless;
        const dE21 = detB.E_tot - m2.branch.energy.totalDimless;

        const R_barrier = normalizeZero(rB * l_scale);
        const w_barrier = normalizeZero(wB * l_scale);
        const c_barrier = normalizeZero(cB * l_scale);
        const E_dimless = normalizeZero(detB.E_tot);
        const E_J = normalizeZero(detB.E_tot * scaleJ);
        const E_kBT300 = normalizeZero(scaleDimlessToKBT300(detB.E_tot, scaleJ));
        const deltaESmallToLargeDimless = normalizeZero(dE12);
        const deltaESmallToLargeKBT300 = normalizeZero(scaleDimlessToKBT300(dE12, scaleJ));
        const deltaELargeToSmallDimless = normalizeZero(dE21);
        const deltaELargeToSmallKBT300 = normalizeZero(scaleDimlessToKBT300(dE21, scaleJ));
        const parsevalErrorF0 = normalizeZero(detB.parseval_err);

        if (
            !Number.isFinite(R_barrier) ||
            R_barrier <= 0.0 ||
            !Number.isFinite(w_barrier) ||
            w_barrier <= 0.0 ||
            !Number.isFinite(c_barrier) ||
            c_barrier < 0.0 ||
            !Number.isFinite(E_dimless) ||
            !Number.isFinite(E_J) ||
            !Number.isFinite(E_kBT300) ||
            !Number.isFinite(deltaESmallToLargeDimless) ||
            !Number.isFinite(deltaESmallToLargeKBT300) ||
            !Number.isFinite(deltaELargeToSmallDimless) ||
            !Number.isFinite(deltaELargeToSmallKBT300) ||
            !Number.isFinite(parsevalErrorF0)
        ) {
            return null;
        }

        return {
            R_barrier,
            w_barrier,
            c_barrier,
            E_dimless,
            E_J,
            E_kBT300,
            deltaESmallToLargeDimless,
            deltaESmallToLargeKBT300,
            deltaELargeToSmallDimless,
            deltaELargeToSmallKBT300,
            parsevalErrorF0,
        };
    };

    // Barrier detection + pairwise ripple pruning (< 1e-4 t*A)
    let barriers: EnergyBarrier[] = [];
    for (let i = 0; i < deduped.length - 1; i++) {
        const b = computeBarrier(deduped[i]!, deduped[i + 1]!);
        if (b === null) {
            return makeInvalidResult('INVALID_INPUT_PARAMETERS');
        }
        barriers.push(b);
    }

    while (deduped.length >= 2) {
        let rippleIdx = -1;
        for (let i = 0; i < barriers.length; i++) {
            const b = barriers[i]!;
            if (Math.min(b.deltaESmallToLargeDimless, b.deltaELargeToSmallDimless) < 1e-4) {
                rippleIdx = i;
                break;
            }
        }
        if (rippleIdx === -1) {
            break;
        }
        if (
            deduped[rippleIdx]!.branch.energy.totalDimless <=
            deduped[rippleIdx + 1]!.branch.energy.totalDimless
        ) {
            deduped.splice(rippleIdx + 1, 1);
        } else {
            deduped.splice(rippleIdx, 1);
        }
        barriers = [];
        for (let i = 0; i < deduped.length - 1; i++) {
            const b = computeBarrier(deduped[i]!, deduped[i + 1]!);
            if (b === null) {
                return makeInvalidResult('INVALID_INPUT_PARAMETERS');
            }
            barriers.push(b);
        }
    }

    // Assign branchKind deterministically
    const minima: SkyrmionBranchSolution[] = deduped.map((item, idx) => {
        const branchKind: SkyrmionBranchSolution['branchKind'] =
            deduped.length === 1 ? 'unique' : idx === 0 ? 'dmi-small' : 'dipolar-large';
        return {
            ...item.branch,
            branchKind,
        };
    });

    // Deterministic status classification
    let status: SkyrmionSolverStatus;
    if (minima.length >= 2) {
        status = 'bistable';
    } else if (minima.length === 1) {
        status = 'single';
    } else if (eGrid[nScan - 1]! < eGrid[nScan - 2]! && eGrid[nScan - 1]! < eGrid[0]!) {
        status = 'strip-out';
    } else {
        status = 'collapsed';
    }

    // Select lowest-energy primary branch
    let primary: SkyrmionBranchSolution | null = null;
    for (const m of minima) {
        if (primary === null || m.energy.totalDimless < primary.energy.totalDimless) {
            primary = m;
        }
    }

    // Deterministic null-safe warning codes (Section 9.1 exact order)
    const warnings: SkyrmionWarningCode[] = [];
    if (K_eff + 0.5 * M_s * B_eff <= 0.0) {
        warnings.push('BACKGROUND_CANTING_UNSTABLE');
    }

    if (status === 'bistable') {
        warnings.push('BISTABLE_DMI_DIPOLAR_BRANCHES');
    }

    if (status === 'strip-out') {
        warnings.push('STRIP_OUT_INSTABILITY');
    } else if (status === 'collapsed') {
        warnings.push('SKYRMION_COLLAPSED');
    }

    if (primary !== null) {
        if (primary.R_Sk < 1.0e-9) {
            warnings.push('SUBATOMIC_CORE_COLLAPSE_RISK');
        }
        if (primary.energy.totalDimless < 0.0) {
            warnings.push('NEGATIVE_ISOLATED_ENERGY_CROWDING');
        }

        const eEnd = eGrid[nScan - 1]!;
        const rEnd = rGrid[nScan - 1]!;
        const primaryRDimless = primary.R_Sk / l_scale;
        const isMetastableStrip =
            eEnd < primary.energy.totalDimless || (B_eff < 0.0 && M_s > 0.0);
        if (isMetastableStrip) {
            warnings.push('METASTABLE_VS_STRIP_OUT');
        } else if (
            (D_c_1d !== null &&
                kappa_rohart !== null &&
                kappa_rohart >= 0.85 &&
                Math.abs(B_eff) < 1e-6) ||
            (eEnd - primary.energy.totalDimless < 5.0 &&
                rEnd > 2.0 * primaryRDimless &&
                eEnd < eGrid[nScan - 2]!)
        ) {
            warnings.push('NEAR_STRIP_OUT_THRESHOLD');
        }

        if (Q !== null && Q < 1.0) {
            warnings.push('LOW_Q_3D_DISTORTION');
        }

        const dipToDmi =
            Math.abs(primary.energy.magnetostaticSurfaceNonlocal) /
            Math.max(Math.abs(primary.energy.dmi), 1e-12);
        if (
            tOverLex !== null &&
            tOverLex >= 4.0 &&
            (D_mag === 0.0 || dipToDmi >= 0.5 || (Q !== null && Q < 2.0))
        ) {
            warnings.push('THICK_FILM_3D_BLOCH_TWIST');
        }
    }

    if (D_ind !== 0.0 && D_bulk !== 0.0) {
        warnings.push('MUMAX3_NO_SIMULTANEOUS_DIND_DBULK');
    }

    const radialProfile =
        primary !== null
            ? sampleRadialProfile(primary.c, primary.w, primary.gamma_h, polarity, 160)
            : [];

    const elapsedMs = normalizeZero(Math.max(0.0, nowMs() - t0));

    return {
        status,
        minima,
        barriers,
        primary,
        diagnostics,
        warnings,
        energyLandscape,
        radialProfile,
        mx3Advisor: primary !== null ? primary.mx3Advisor : null,
        evalCount,
        besselCallCount,
        elapsedMs,
    };
}
