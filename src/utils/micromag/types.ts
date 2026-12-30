/**
 * Strict domain-guarded value types and interfaces for the micromagnetic
 * and MuMax3 calculation engine. All internal quantities use SI base units.
 */

export type QuantityStatus = 'ok' | 'na' | 'invalid';

export interface QuantityResult {
    value: number | null;
    status: QuantityStatus;
    reason?: string;
    note?: string;
}

export type Vector3Tuple = readonly [number, number, number];

/** Normalizes -0 to +0 and verifies finite IEEE-754 double values. */
export function normalizeZero(x: number): number {
    return x === 0 ? 0 : x;
}

export function isFiniteNumber(x: unknown): x is number {
    return typeof x === 'number' && Number.isFinite(x);
}

export function isPositiveFinite(x: unknown): x is number {
    return typeof x === 'number' && Number.isFinite(x) && x > 0;
}

export function isNonNegativeFinite(x: unknown): x is number {
    return typeof x === 'number' && Number.isFinite(x) && x >= 0;
}

export function isPositiveInteger(x: unknown): x is number {
    return typeof x === 'number' && Number.isSafeInteger(x) && x >= 1;
}

export function isNonNegativeInteger(x: unknown): x is number {
    return typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
}

export function okResult(value: number, note?: string): QuantityResult {
    if (!Number.isFinite(value)) {
        return {
            value: null,
            status: 'invalid',
            reason: 'Computed non-finite numerical result',
        };
    }
    const base: QuantityResult = {
        value: normalizeZero(value),
        status: 'ok',
    };
    if (note !== undefined) {
        base.note = note;
    }
    return base;
}

export function naResult(reason: string, note?: string): QuantityResult {
    const base: QuantityResult = {
        value: null,
        status: 'na',
        reason,
    };
    if (note !== undefined) {
        base.note = note;
    }
    return base;
}

export function invalidResult(reason: string, note?: string): QuantityResult {
    const base: QuantityResult = {
        value: null,
        status: 'invalid',
        reason,
    };
    if (note !== undefined) {
        base.note = note;
    }
    return base;
}

// ---------------------------------------------------------------------------
// 1. Constants & Gyromagnetic Ratio
// ---------------------------------------------------------------------------

export type GammaMode = 'mumax3' | 'codata' | 'g-factor';

export interface GammaConfig {
    mode: GammaMode;
    /** Required when mode === 'g-factor'; must satisfy g > 0. */
    g?: number;
}

// ---------------------------------------------------------------------------
// 2. Demagnetization
// ---------------------------------------------------------------------------

export type DemagMode = 'thin-film' | 'aharoni-prism';

export interface PrismDimensions {
    Lx: number;
    Ly: number;
    Lz: number;
}

export interface DemagFactorsResult {
    mode: DemagMode;
    Nx: QuantityResult;
    Ny: QuantityResult;
    Nz: QuantityResult;
    /** Trace invariant Nx + Ny + Nz (equals 1 for valid inputs). */
    trace: QuantityResult;
    /** Shape anisotropy factor dN = Nz - min(Nx, Ny) (equals 1 in thin-film mode). */
    dN: QuantityResult;
}

// ---------------------------------------------------------------------------
// 3 & 4. Core Statics: Lengths, Energies & Characteristic Fields
// ---------------------------------------------------------------------------

export type EasyAxisRegime = 'perpendicular' | 'in-plane' | 'compensated' | 'invalid';

export type ChiralRegime =
    | 'in-plane'
    | 'achiral-pma'
    | 'metastable-chiral-pma'
    | 'spontaneous-chiral-stripe'
    | 'invalid';

export interface CoreStaticInput {
    /** Saturation magnetization M_s [A/m], must be > 0. */
    M_s: number;
    /** Heisenberg exchange stiffness A_ex [J/m], must be > 0. */
    A_ex: number;
    /** First-order uniaxial magnetocrystalline anisotropy K_u1 [J/m^3]. */
    K_u1: number;
    /**
     * Effective scalar DMI constant D [J/m^2].
     * If omitted, resolved from D_ind and D_bulk as sqrt(D_ind^2 + D_bulk^2).
     */
    D?: number;
    /** Interfacial (Neel-type) DMI constant D_ind [J/m^2]. */
    D_ind?: number;
    /** Bulk (Bloch-type) DMI constant D_bulk [J/m^2]. */
    D_bulk?: number;
    /** Gilbert damping parameter alpha [1] (default 0, must be >= 0). */
    alpha?: number;
    /** Demagnetization geometry model (default 'thin-film'). */
    demagMode?: DemagMode;
    /** Sample prism dimensions [m]; required when demagMode === 'aharoni-prism'. */
    dimensions?: PrismDimensions;
    /**
     * Explicit film thickness t [m] for dimensionless t/l_c and t/l_c_0 ratios.
     * Falls back to dimensions.Lz when omitted and > 0.
     */
    t?: number;
    /** Polar angle theta_B [deg] for Stoner-Wohlfarth switching field (default 0). */
    theta_B_deg?: number;
}

export interface CoreStaticOutput {
    valid: boolean;
    demag: DemagFactorsResult;
    /** Resolved DMI magnitude |D| [J/m^2]. */
    D_abs: QuantityResult;
    /** Magnetostatic shape energy scale K_d = 0.5 * mu_0 * M_s^2 [J/m^3]. */
    K_d: QuantityResult;
    /** Effective perpendicular anisotropy K_eff = K_u1 - dN * K_d [J/m^3]. */
    K_eff: QuantityResult;
    /** Dimensionless quality factor Q = 2 * K_u1 / (mu_0 * M_s^2). */
    Q: QuantityResult;
    easyAxisRegime: EasyAxisRegime;
    chiralRegime: ChiralRegime;

    // Exchange lengths [m]
    /** MuMax3 / OOMMF magnetostatic exchange length sqrt(2 * A_ex / (mu_0 * M_s^2)) [m]. */
    l_ex: QuantityResult;
    /** Alternative exchange length l_ex / sqrt(2) = sqrt(A_ex / (mu_0 * M_s^2)) [m]. */
    l_ex_alt: QuantityResult;

    // Bare crystalline scales (gated strictly on K_u1 > 0)
    Delta_0: QuantityResult;
    delta_w_bare: QuantityResult;
    sigma_0_bare: QuantityResult;
    /** Weak-stripe critical thickness t_c = 2 * pi * sqrt(A_ex / K_u1) [m]. */
    t_c: QuantityResult;
    l_c_bare: QuantityResult;
    /** High-K sphere single-domain critical radius R_sd = 36 * sqrt(A_ex * K_u1) / (mu_0 * M_s^2) [m]. */
    R_sd: QuantityResult;

    // Thin-film / prism effective PMA scales (gated strictly on K_eff > 0)
    Delta_eff: QuantityResult;
    delta_DW: QuantityResult;
    sigma_0: QuantityResult;
    sigma_DW: QuantityResult;
    D_c: QuantityResult;
    kappa: QuantityResult;
    l_c_0: QuantityResult;
    l_c: QuantityResult;
    t_over_l_c_0: QuantityResult;
    t_over_l_c: QuantityResult;

    // DMI length & wavevector scales (gated strictly on |D| > 0)
    /** DMI exchange length xi_DMI = 2 * A_ex / |D| [m]. */
    xi_DMI: QuantityResult;
    /** Zero-field helical/cycloidal pitch L_D = 4 * pi * A_ex / |D| [m]. */
    L_D: QuantityResult;
    /** Intrinsic spiral wavevector Q_sp = |D| / (2 * A_ex) [rad/m]. */
    Q_sp: QuantityResult;

    // Characteristic & critical magnetic fields [T]
    /** Saturation demagnetizing induction B_s = mu_0 * M_s [T]. */
    B_s: QuantityResult;
    /** Bare uniaxial anisotropy field B_K = 2 * K_u1 / M_s [T]. */
    B_K: QuantityResult;
    /** Effective perpendicular anisotropy field B_Keff = 2 * K_eff / M_s [T]. */
    B_Keff: QuantityResult;
    /** Effective DMI field B_DMI = |D| / (M_s * Delta_eff) [T] (gated on K_eff > 0). */
    B_DMI: QuantityResult;
    /** Bulk conical saturation field B_D = D^2 / (2 * A_ex * M_s) [T]. */
    B_D: QuantityResult;
    /** Zero-DMI Schryer-Walker breakdown field B_W_0 = 0.5 * alpha * mu_0 * M_s [T]. */
    B_W_0: QuantityResult;
    /** Strong interfacial-DMI Neel-wall Walker field B_W_DMI = (pi / 2) * alpha * B_DMI [T]. */
    B_W_DMI: QuantityResult;
    /** Stoner-Wohlfarth coherent switching field B_sw(theta_B) [T]. */
    B_sw: QuantityResult;
}

// ---------------------------------------------------------------------------
// 5. Mesh, Discretization & MuMax3 Diagnostics
// ---------------------------------------------------------------------------

export type ResolutionGrade = 'pass' | 'warn' | 'fail' | 'invalid';

export type ControllingScaleName = 'l_ex' | 'Delta_eff' | 'Delta_0' | 'xi_DMI';

export interface SevenSmoothCheck {
    n: number;
    isSmooth: boolean;
    /** Greatest 7-smooth positive integer <= n. */
    lower: number;
    /** Least 7-smooth positive integer >= n. */
    upper: number;
}

export interface PeriodicSpiralWinding {
    axis: 'x' | 'y' | 'z';
    pbcRepeats: number;
    boxLength: number;
    N_wind: QuantityResult;
    quantizedPitch: QuantityResult;
    relativePitchMismatch: QuantityResult;
}

export interface MeshDiagnosticsInput {
    Nx: number;
    Ny: number;
    Nz: number;
    dx: number;
    dy: number;
    dz: number;
    PBC_x?: number;
    PBC_y?: number;
    PBC_z?: number;
    /** Supply either precomputed CoreStaticOutput or raw CoreStaticInput. */
    statics: CoreStaticOutput | CoreStaticInput;
}

export interface MeshDiagnosticsOutput {
    valid: boolean;
    boxSize: { Lx: QuantityResult; Ly: QuantityResult; Lz: QuantityResult };
    N_total: QuantityResult;
    V_cell: QuantityResult;
    l_min: QuantityResult;
    controllingScale: ControllingScaleName | null;
    maxCellSize: QuantityResult;
    cellResolutionRatio: QuantityResult;
    resolutionGrade: ResolutionGrade;
    cells_per_DW: QuantityResult;
    dtheta_max_deg: QuantityResult;
    dthetaScaleUsed: 'Delta_eff' | 'Delta_0-bare-fallback' | null;
    cellAspectRatio: QuantityResult;
    cufft: {
        Nx: SevenSmoothCheck | null;
        Ny: SevenSmoothCheck | null;
        Nz: SevenSmoothCheck | null;
        allSmooth: boolean;
    };
    ovfBinary4Bytes: QuantityResult;
    fftPaddedGrid: { Nx: number; Ny: number; Nz: number } | null;
    N_fft: QuantityResult;
    vramEstimateBytes: QuantityResult;
    vramEstimateMB: QuantityResult;
    spiralWinding: PeriodicSpiralWinding[];
    warnings: string[];
}

// ---------------------------------------------------------------------------
// 6. Dynamics, FMR & Spin Waves
// ---------------------------------------------------------------------------

export type FmrGeometry = 'OOP' | 'IP' | 'ellipsoid';

export interface DynamicsInput {
    M_s: number;
    A_ex: number;
    K_u1: number;
    /** Static external bias magnetic flux density B_ext [T]. */
    B_ext: number;
    /** Gilbert damping parameter alpha [1] (must be >= 0). */
    alpha: number;
    /** Gyromagnetic ratio configuration (default: MuMax3 built-in). */
    gamma?: GammaConfig;
    /** Demagnetization geometry mode for B_Keff (default 'thin-film'). */
    demagMode?: DemagMode;
    /** Prism dimensions [m] when demagMode === 'aharoni-prism'. */
    dimensions?: PrismDimensions;
    /** Explicit ellipsoid diagonal demagnetizing factors (Nx, Ny, Nz) for ellipsoid Kittel mode. */
    ellipsoidDemag?: { Nx: number; Ny: number; Nz: number };
    /** Active geometry used for linewidth and default B_ref resolution (default 'OOP'). */
    geometry?: FmrGeometry;
    /** Inhomogeneous linewidth broadening Delta_B0 [T] (FWHM convention, default 0). */
    Delta_B0?: number;
    /** Optional explicit frequency f [Hz] at which to evaluate FMR linewidth. */
    linewidthFreqHz?: number;
    /** Optional explicit reference field B_ref [T] for T_Larmor and tau_rel. */
    B_ref?: number;
}

export interface DynamicsOutput {
    valid: boolean;
    gammaLL: QuantityResult;
    B_s: QuantityResult;
    B_K: QuantityResult;
    B_Keff: QuantityResult;
    /** OOP saturated Kittel frequency [Hz], gated on B_ext + B_Keff > 0. */
    f_FMR_OOP: QuantityResult;
    /** IP saturated Kittel frequency [Hz], gated on B_ext > max(0, B_Keff). */
    f_FMR_IP: QuantityResult;
    /** Generalized ellipsoid Kittel frequency [Hz] saturated along +z. */
    f_FMR_ellipsoid: QuantityResult;
    /** Full-width at half-maximum Lorentzian FMR linewidth [T]. */
    Delta_B_FWHM: QuantityResult;
    /** Derivative peak-to-peak Lorentzian FMR linewidth Delta_B_FWHM / sqrt(3) [T]. */
    Delta_B_pp: QuantityResult;
    /** Resolved reference field B_ref [T] used for precession and relaxation timescales. */
    B_ref: QuantityResult;
    /** Larmor precession period T_Larmor = 2 * pi / (gammaLL * B_ref) [s]. */
    T_Larmor: QuantityResult;
    /** Gilbert relaxation time tau_rel = 1 / (alpha * gammaLL * B_ref) [s]. */
    tau_rel: QuantityResult;
    /** Spin-wave exchange stiffness D_sw = 2 * gammaLL * A_ex / M_s [rad*m^2/s]. */
    D_sw: QuantityResult;
    /** Spin-wave stiffness energy form hbar * D_sw [J*m^2]. */
    D_sw_E_SI: QuantityResult;
    /** Spin-wave stiffness energy form converted to [meV * A^2]. */
    D_sw_meV_A2: QuantityResult;
    /** Steady-state 1D domain-wall mobility mu_DW = gammaLL * Delta_eff / alpha [m/(s*T)]. */
    mu_DW: QuantityResult;
}

export interface ExchangeCflInput {
    /** Saturation magnetization M_s [A/m], must be > 0. */
    M_s: number;
    /** Exchange stiffness A_ex [J/m], must be > 0. */
    A_ex: number;
    /** Cell step dx [m], must be > 0. */
    dx: number;
    /** Cell step dy [m], must be > 0. */
    dy: number;
    /** Cell step dz [m], must be > 0. */
    dz: number;
    /** Grid cell counts (Nx, Ny, Nz) used to identify active finite-difference axes (count > 1). */
    Nx?: number;
    Ny?: number;
    Nz?: number;
    /** Gilbert damping parameter alpha [1] (>= 0, default 0). */
    alpha?: number;
    /** Gyromagnetic ratio configuration (default: MuMax3 built-in). */
    gamma?: GammaConfig;
    /** Optional net static/anisotropy effective field scale B_eff [T] for Larmor period T_L. */
    B_eff?: number;
    /** Optional user-configured fixed step FixDt [s] to check against dt_CFL. */
    fixDt?: number;
}

export interface ExchangeCflOutput {
    valid: boolean;
    /** Active minimum cell size across dimensions with N_axis > 1 (or min(dx, dy) for 1x1x1) [m]. */
    d_min_active: QuantityResult;
    /** Maximum zone-boundary exchange stiffness field B_ex_max = (2 * A_ex / M_s) * sum_active(4 / d_i^2) [T]. */
    B_ex_max: QuantityResult;
    /** Highest zone-boundary exchange spin-wave frequency f_ex_max = gammaLL * B_ex_max / (2 * pi * sqrt(1 + alpha^2)) [Hz]. */
    f_ex_max: QuantityResult;
    /** Explicit Euler/Heun exchange stability ceiling dt_CFL = 2 * sqrt(1 + alpha^2) / (gammaLL * B_ex_max) [s]. */
    dt_CFL: QuantityResult;
    /** Recommended conservative fixed-step Heun upper bound (0.5 * dt_CFL) [s]. */
    dt_Heun_safe: QuantityResult;
    /** Uniform Larmor precession period T_L = 2 * pi / (gammaLL * |B_eff|) [s] when |B_eff| > 0. */
    T_Larmor: QuantityResult;
    /** True when supplied fixDt exceeds dt_CFL. */
    fixDtExceedsCfl: boolean;
}

export interface FftWindowInput {
    /** Table sampling interval dt_sample [s], must be > 0. */
    dt_sample: number;
    /** Total simulation ring-down window T_total [s], must be > 0. */
    T_total: number;
    /** Target sinc cutoff frequency f_max [Hz], must be > 0. */
    f_max: number;
    /** RF excitation pulse amplitude B_rf [T] (optional, for linear-regime check). */
    B_rf?: number;
    /** Effective anisotropy field B_Keff [T] (optional, for linear-regime check). */
    B_Keff?: number;
    /**
     * Static external bias field B_static [T], as either a scalar magnitude/component
     * or a 3D vector [Bx, By, Bz] (optional, combined with B_Keff for linear-regime check near SRT).
     */
    B_static?: number | Vector3Tuple;
    /**
     * Explicit net static restoring / reference stiffness field B_ref [T] (>= 0).
     * When provided, takes precedence over B_Keff / B_static in the linear-regime check.
     */
    B_ref?: number;
    /** Sinc temporal center delay t_0 [s] (optional, for main-lobe truncation check). */
    t_0?: number;
    /** Linear-regime threshold |B_rf| / B_restoring (default 0.05). */
    linearThreshold?: number;
}

export interface FftWindowOutput {
    valid: boolean;
    f_Nyquist: QuantityResult;
    df_res: QuantityResult;
    N_samples: QuantityResult;
    aliasingWarning: boolean;
    linearRegimeWarning: boolean;
    sincTruncationWarning: boolean;
    warnings: string[];
}

// ---------------------------------------------------------------------------
// 7. Spintronics: SOT & Zhang-Li STT
// ---------------------------------------------------------------------------

export interface SotInput {
    /** Saturation magnetization M_s [A/m], must be > 0. */
    M_s: number;
    /** Ferromagnetic layer thickness t_FM [m], must be > 0. */
    t_FM: number;
    /** Charge current density J [A/m^2]. */
    J: number;
    /** Spin Hall angle / damping-like SOT efficiency theta_SH [1]. */
    theta_SH: number;
    /** Field-like to damping-like torque ratio eta_FL = B_FL / B_DL [1] (default 0). */
    eta_FL?: number;
    /** Gilbert damping parameter alpha [1] (optional, for eta_FL / alpha). */
    alpha?: number;
    /** Spin-polarization vector p_vec (px, py, pz) (default [0, -1, 0]). */
    p_vec?: Vector3Tuple;
    /** Whether custom AddFieldTerm expressions are being constructed (default false). */
    useCustomField?: boolean;
    /** Whether bulk Zhang-Li STT is also enabled simultaneously (default false). */
    enableZhangLi?: boolean;
    /** MuMax3 DisableZhangLiTorque flag state (default false). */
    disableZhangLiTorque?: boolean;
    /** MuMax3 DisableSlonczewskiTorque flag state (default false). */
    disableSlonczewskiTorque?: boolean;
}

export interface SotOutput {
    valid: boolean;
    B_DL: QuantityResult;
    B_FL: QuantityResult;
    eta_FL_over_alpha: QuantityResult;
    slonczewskiMapping: {
        Lambda: number;
        Pol: QuantityResult;
        EpsilonPrime: QuantityResult;
        FreeLayerThickness: QuantityResult;
    };
    pNorm: QuantityResult;
    p_hat: Vector3Tuple | null;
    pNormWarning: boolean;
    registerConflictWarning: boolean;
    warnings: string[];
}

export interface ZhangLiInput {
    /** Saturation magnetization M_s [A/m], must be > 0. */
    M_s: number;
    /** In-plane charge current density J [A/m^2]. */
    J: number;
    /** Bulk carrier spin polarization Pol [1] (strictly distinct from SOT theta_SH). */
    Pol: number;
    /** Non-adiabaticity parameter xi (beta_NA) [1] (default 0). */
    xi?: number;
    /** Gilbert damping parameter alpha [1] (optional, for xi / alpha). */
    alpha?: number;
    /** Gyromagnetic ratio configuration (used to resolve Lande g-factor if g is omitted). */
    gamma?: GammaConfig;
    /** Explicit Lande g-factor override for u_LLG (must be > 0 if supplied). */
    g?: number;
    /** Whether native Slonczewski torque is also active simultaneously (default false). */
    enableSlonczewski?: boolean;
    /** MuMax3 DisableSlonczewskiTorque flag state (default false). */
    disableSlonczewskiTorque?: boolean;
    /** MuMax3 DisableZhangLiTorque flag state (default false). */
    disableZhangLiTorque?: boolean;
}

export interface ZhangLiOutput {
    valid: boolean;
    g_resolved: QuantityResult;
    /** Standard LLG spin-drift velocity u_LLG = (g * mu_B * Pol * J) / (2 * e * M_s) [m/s]. */
    u_LLG: QuantityResult;
    /** MuMax3 explicit LL implementation u_mx3 = (mu_B * Pol * J) / (e * M_s * (1 + xi^2)) [m/s] (assumes g = 2). */
    u_mx3: QuantityResult;
    xi_over_alpha: QuantityResult;
    registerConflictWarning: boolean;
    warnings: string[];
}

export interface SpintronicsConflictInput {
    enableSlonczewski: boolean;
    enableZhangLi: boolean;
    disableZhangLiTorque?: boolean;
    disableSlonczewskiTorque?: boolean;
}

export interface SpintronicsConflictCheck {
    hasConflict: boolean;
    warning?: string;
}

export interface OrbitalTorqueInput {
    /** Saturation magnetization M_s [A/m], must be > 0. */
    M_s: number;
    /** Ferromagnetic layer thickness t_FM [m], must be > 0. */
    t_FM: number;
    /** Charge current density J [A/m^2]. */
    J: number;
    /** Bulk orbital Hall efficiency / orbital Hall angle theta_OH [1]. */
    theta_OH: number;
    /** Interfacial orbital transmission factor T_int [1] in [0, 1] (default 1). */
    T_int?: number;
    /** Ferromagnet orbital-to-spin conversion efficiency eta_LS [1]. */
    eta_LS: number;
    /** Orbital field-like to damping-like ratio eta_FL_OT = B_FL_OT / B_DL_OT [1] (default 0). */
    eta_FL_OT?: number;
    /** Optional companion spin Hall angle theta_SH [1] for combined SOT + OT comparison. */
    theta_SH?: number;
    /** Orbital/spin polarization vector p_vec (px, py, pz) (default [0, -1, 0]). */
    p_vec?: Vector3Tuple;
}

export interface OrbitalTorqueOutput {
    valid: boolean;
    /** Net effective orbital torque efficiency xi_OT = theta_OH * T_int * eta_LS [1]. */
    xi_OT: QuantityResult;
    /** Damping-like orbital torque effective field B_DL_OT = (hbar * xi_OT * J) / (2 * e * M_s * t_FM) [T]. */
    B_DL_OT: QuantityResult;
    /** Field-like orbital torque effective field B_FL_OT = eta_FL_OT * B_DL_OT [T]. */
    B_FL_OT: QuantityResult;
    /** Combined damping-like efficiency xi_DL_total = theta_SH + xi_OT when theta_SH is supplied [1]. */
    xi_DL_total: QuantityResult;
    /** Combined damping-like effective field B_DL_total [T] when theta_SH is supplied. */
    B_DL_total: QuantityResult;
    /** Normalized polarization unit vector p_hat. */
    p_hat: Vector3Tuple | null;
    /** Ready-to-paste MuMax3 decoupled AddFieldTerm snippet (MuMax3 has no native OT keyword). */
    mx3CustomFieldSnippet: string;
    warnings: string[];
}

export interface MtjSlonczewskiInput {
    /** Free-layer saturation magnetization M_s [A/m], must be > 0. */
    M_s: number;
    /** Free-layer thickness t_FM [m], must be > 0. */
    t_FM: number;
    /** Perpendicular tunnel current density J_z [A/m^2]. */
    J_z: number;
    /** Tunnel spin polarization Pol (P) [1]. */
    Pol: number;
    /** Slonczewski angular asymmetry parameter Lambda [1], must be > 0 (default 1.5 for asymmetric MTJ). */
    Lambda?: number;
    /** Secondary field-like Slonczewski parameter EpsilonPrime (epsilon') [1] (default 0). */
    EpsilonPrime?: number;
    /** Reference/fixed-layer polarization vector p_vec (px, py, pz) (default [0, 0, 1]). */
    p_vec?: Vector3Tuple;
    /** Reference-layer stack position ('TOP' = FIXEDLAYER_TOP, 'BOTTOM' = FIXEDLAYER_BOTTOM; default 'TOP'). */
    fixedLayerPosition?: 'TOP' | 'BOTTOM';
    /** Optional Gilbert damping parameter alpha [1] (>= 0) for collinear macrospin switching current J_c0. */
    alpha?: number;
    /** Optional net collinear effective stiffness field B_eff_z [T] (e.g. B_Keff + B_ext_z) for J_c0. */
    B_eff_z?: number;
}

export interface MtjSlonczewskiOutput {
    valid: boolean;
    /** Slonczewski prefactor beta = s_pos * (hbar / e) * J_z / (M_s * t_FM) [T]. */
    beta_T: QuantityResult;
    /** Parallel-state efficiency epsilon(0 deg) = P / 2 [1]. */
    epsilon_P: QuantityResult;
    /** Orthogonal-state efficiency epsilon(90 deg) = P * Lambda^2 / (Lambda^2 + 1) [1]. */
    epsilon_90: QuantityResult;
    /** Antiparallel-state efficiency epsilon(180 deg) = P * Lambda^2 / 2 [1]. */
    epsilon_AP: QuantityResult;
    /** Asymmetry enhancement ratio epsilon_AP / epsilon_P = Lambda^2 [1]. */
    asymmetryRatio: QuantityResult;
    /** Damping-like effective field at 90 deg: B_DL_90 = beta * epsilon(90 deg) [T]. */
    B_DL_90: QuantityResult;
    /** Damping-like effective field in Parallel limit (theta -> 0 deg): B_DL_P = beta * P / 2 [T]. */
    B_DL_P: QuantityResult;
    /** Damping-like effective field in Antiparallel limit (theta -> 180 deg): B_DL_AP = beta * P * Lambda^2 / 2 [T]. */
    B_DL_AP: QuantityResult;
    /** Secondary field-like effective field B_FL = beta * EpsilonPrime [T]. */
    B_FL: QuantityResult;
    /** Collinear macrospin critical switching current density |J_c0(P -> AP)| [A/m^2] when alpha > 0 and B_eff_z != 0. */
    J_c0_P_to_AP: QuantityResult;
    /** Collinear macrospin critical switching current density |J_c0(AP -> P)| = |J_c0(P -> AP)| / Lambda^2 [A/m^2]. */
    J_c0_AP_to_P: QuantityResult;
    /** Normalized fixed-layer unit vector p_hat. */
    p_hat: Vector3Tuple | null;
    /** Ready-to-paste MuMax3 native Slonczewski MTJ snippet. */
    mx3Snippet: string;
    warnings: string[];
}

export interface SkyrmionThieleInput {
    /** Variational double-soliton core parameter c [m], must be >= 0. */
    c: number;
    /** Variational domain-wall width parameter w [m], must be > 0. */
    w: number;
    /** Core polarity p (+1 for +z core, -1 for -z core; background m_z(infinity) = -p). */
    polarity: 1 | -1;
    /** Equilibrium skyrmion helicity angle gamma_h [rad] (0 = outward Neel, pi = inward Neel, +-pi/2 = Bloch). */
    gamma_h: number;
    /** Gilbert damping parameter alpha [1], must be >= 0. */
    alpha: number;
    /** Gyromagnetic ratio configuration (default: MuMax3 built-in). */
    gamma?: GammaConfig;
    /** Optional SOT damping-like effective field B_DL [T] (signed, from computeSot). */
    B_DL_sot?: number;
    /** Optional SOT in-plane spin-polarization vector p_sot (default [0, -1, 0] for J_c along +x). */
    p_sot?: Vector3Tuple;
    /** Optional Zhang-Li physical spin-drift velocity u_LLG [m/s] along +x (signed, from computeZhangLi). */
    u_LLG_stt?: number;
    /** Optional Zhang-Li non-adiabaticity parameter xi [1] (default 0). */
    xi_stt?: number;
}

export interface SkyrmionThieleOutput {
    valid: boolean;
    /** Topological skyrmion charge Q_top = p (for m = +1 vorticity) [1]. */
    Q_top: QuantityResult;
    /** Dimensionless gyrovector component G = -4 * pi * Q_top (or |G| = 4 * pi; Thiele force G_z * (z x v)) [1]. */
    G_gyro: QuantityResult;
    /** Numerically integrated dimensionless isotropic dissipation dyadic D_xx = D_yy = pi * int_0^inf [r*(dTheta/dr)^2 + sin^2(Theta)/r] dr [1]. */
    D_xx: QuantityResult;
    /** Radial SOT overlap integral I_SOT = (pi / 2) * int_0^inf [r * dTheta/dr + sin(2*Theta)/2] dr [m]. */
    I_SOT_m: QuantityResult;
    /** SOT skyrmion Hall angle theta_SkH^SOT = atan2(G_gyro, alpha * D_xx) relative to SOT driving force F_SOT [deg]. */
    theta_SkH_SOT_deg: QuantityResult;
    /** Steady-state SOT skyrmion speed |v_SOT| [m/s] when B_DL_sot is provided. */
    v_SOT_mag: QuantityResult;
    /** Steady-state SOT velocity components [v_x, v_y] [m/s] accounting for helicity gamma_h and p_sot. */
    v_SOT_vec: readonly [number, number] | null;
    /** Zhang-Li STT skyrmion Hall angle theta_SkH^STT = atan2(G_gyro * (xi - alpha) * D_xx, G_gyro^2 + alpha * xi * D_xx^2) relative to drift u [deg] (identically 0 when xi === alpha). */
    theta_SkH_STT_deg: QuantityResult;
    /** Steady-state Zhang-Li STT skyrmion speed |v_STT| [m/s] when u_LLG_stt is provided. */
    v_STT_mag: QuantityResult;
    /** Steady-state Zhang-Li STT velocity components [v_parallel, v_perp] [m/s] relative to drift direction u. */
    v_STT_vec: readonly [number, number] | null;
}

// ---------------------------------------------------------------------------
// 8. Thermal Fluctuations, Callen-Callen Scaling & Local Modulation
// ---------------------------------------------------------------------------

export interface ThermalInput {
    /** Bath temperature T [K], must be >= 0. */
    T: number;
    /** Discretization cell volume V_cell [m^3] (optional; required for e_th_grid and B_th_rms). */
    V_cell?: number;
    /** Effective anisotropy K_eff [J/m^3] (optional; required for E_b and Delta_th). */
    K_eff?: number;
    /** Switching / element volume V [m^3] (optional; defaults to V_cell if omitted for E_b). */
    V?: number;
    /** Saturation magnetization M_s [A/m] (required for B_th_rms). */
    M_s?: number;
    /** Gilbert damping parameter alpha [1] (required for B_th_rms). */
    alpha?: number;
    /** Fixed integration time step dt [s] (required for B_th_rms). */
    dt?: number;
    /** Gyromagnetic ratio configuration (default: MuMax3 built-in). */
    gamma?: GammaConfig;
}

export interface ThermalOutput {
    valid: boolean;
    E_th_J: QuantityResult;
    E_th_meV: QuantityResult;
    e_th_grid: QuantityResult;
    E_b_J: QuantityResult;
    E_b_eV: QuantityResult;
    Delta_th: QuantityResult;
    B_th_rms: QuantityResult;
    highNoiseWarning: boolean;
    solverNote: string;
    warnings: string[];
}

export interface SingleDomainStabilityInput {
    /** Effective uniaxial anisotropy energy density K_eff [J/m^3]. */
    K_eff: number;
    /** Switching volume V [m^3], must be > 0. */
    V: number;
    /** Bath temperature T [K], must be >= 0. */
    T: number;
    /** Attempt time tau_0 [s], must be > 0 (default 1e-9 s = 1 ns). */
    tau_0?: number;
}

export type RetentionStabilityRegime =
    | 'non-volatile-10yr'
    | 'intermediate-retention'
    | 'superparamagnetic'
    | 'unstable-keff'
    | 'zero-temperature'
    | 'invalid';

export interface SingleDomainStabilityOutput {
    valid: boolean;
    /** Coherent macrospin energy barrier E_b = K_eff * V [J] (gated on K_eff > 0). */
    E_b_J: QuantityResult;
    /** Coherent macrospin energy barrier E_b [eV] (gated on K_eff > 0). */
    E_b_eV: QuantityResult;
    /** Dimensionless thermal stability factor Delta = K_eff * V / (k_B * T) (gated on K_eff > 0 and T > 0). */
    Delta: QuantityResult;
    /** Neel-Arrhenius mean retention lifetime tau = tau_0 * exp(Delta) [s] (capped or overflow-safe; use log10_tau_s for astronomic Delta > 700). */
    tau_s: QuantityResult;
    /** Overflow-safe base-10 logarithm log10(tau / 1 s) = log10(tau_0) + Delta / ln(10) [1]. */
    log10_tau_s: QuantityResult;
    /** Overflow-safe base-10 logarithm log10(tau / 1 year) [1] (1 Julian year = 31,557,600 s; >= 1 corresponds to >= 10 years). */
    log10_tau_years: QuantityResult;
    /** Minimum stability factor Delta_10yr = ln(10 yr / tau_0) required for 10-year retention at the active tau_0 (~40.4 for tau_0 = 1 ns). */
    Delta_10yr_criterion: QuantityResult;
    /** Physical retention classification against the 10-year non-volatile memory criterion (Delta >= 40-60). */
    regime: RetentionStabilityRegime;
}

export interface CallenCallenInput {
    /** Reference T = 0 core static parameters. */
    reference: CoreStaticInput;
    /** Reduced magnetization m = M_s(T) / M_s0, strictly in (0, 1]. */
    m: number;
    /** Exchange scaling exponent pA: A_ex(T) = A_ex0 * m^pA (default 2). */
    pA?: number;
    /** Uniaxial anisotropy scaling exponent pK: K_u1(T) = K_u1_0 * m^pK (default 3). */
    pK?: number;
    /** DMI scaling exponent pD: D(T) = D_0 * m^pD (default 2). */
    pD?: number;
}

export interface CallenCallenOutput {
    valid: boolean;
    m: QuantityResult;
    exponents: { pA: number; pK: number; pD: number } | null;
    M_s_T: QuantityResult;
    A_ex_T: QuantityResult;
    K_u1_T: QuantityResult;
    D_T: QuantityResult;
    statics: CoreStaticOutput;
}

export interface SurfaceAnisotropyInput {
    /** Bulk volume anisotropy K_v [J/m^3]. */
    K_v: number;
    /** Interfacial / surface anisotropy energy density K_s [J/m^2]. */
    K_s: number;
    /** Ferromagnetic film thickness t [m], must be > 0. */
    t: number;
    /** Number of contributing symmetry-equivalent interfaces (1 or 2, default 1). */
    n_surf?: 1 | 2;
    /** Optional saturation magnetization M_s [A/m] to compute net K_eff_total = K_eff_surf - K_d. */
    M_s?: number;
}

export interface SurfaceAnisotropyOutput {
    valid: boolean;
    /** Total uniaxial anisotropy K_u_surf(t) = K_v + (n_surf * K_s) / t [J/m^3]. */
    K_eff_surf: QuantityResult;
    /** Net perpendicular anisotropy after subtracting thin-film K_d when M_s is provided [J/m^3]. */
    K_eff_net_thinFilm: QuantityResult;
    /** Critical PMA spin-reorientation thickness t_SRT [m] where K_eff_surf(t) === K_d. */
    t_SRT: QuantityResult;
}

export interface LocalDefectInput {
    /** Baseline homogeneous static parameters. */
    baseline: CoreStaticInput;
    /** Local uniaxial anisotropy multiplier beta_K = K_loc / K_u1 (default 1). */
    beta_K?: number;
    /** Local DMI multiplier beta_D = D_loc / D (default 1). */
    beta_D?: number;
    /** Local exchange stiffness multiplier scale_A = A_loc / A_ex (default 1, must be > 0). */
    scale_A?: number;
}

export interface LocalDefectOutput {
    valid: boolean;
    A_loc: QuantityResult;
    K_loc: QuantityResult;
    K_eff_loc: QuantityResult;
    D_loc: QuantityResult;
    sigma_DW_base: QuantityResult;
    sigma_DW_loc: QuantityResult;
    /** Pinning energy step Delta_sigma_DW = sigma_DW_loc - sigma_DW [J/m^2]. */
    Delta_sigma_DW: QuantityResult;
    /** Double-wall nucleation critical defect size d_crit_2dw = 2 * pi * sqrt(A_loc / K_eff_loc) [m]. */
    d_crit_2dw: QuantityResult;
}

// ---------------------------------------------------------------------------
// 9. Units, Multiscale Bridging, Codegen & Presets
// ---------------------------------------------------------------------------

export type MagnetizationUnit = 'A/m' | 'kA/m' | 'MA/m' | 'emu/cm^3';
export type ExchangeUnit = 'J/m' | 'pJ/m' | 'erg/cm';
export type AnisotropyUnit = 'J/m^3' | 'kJ/m^3' | 'MJ/m^3' | 'erg/cm^3';
export type SurfaceEnergyUnit = 'J/m^2' | 'mJ/m^2' | 'erg/cm^2';
export type FieldUnit = 'T' | 'mT' | 'Oe';
export type CurrentDensityUnit =
    | 'A/cm^2'
    | 'kA/cm^2'
    | 'GA/m^2'
    | 'MA/cm^2'
    | 'TA/m^2'
    | 'A/m^2';

export interface UnitCellMagnetizationInput {
    /** Formula units per crystallographic unit cell Z_fu (> 0). */
    Z_fu: number;
    /** Magnetic moment per formula unit mu_fu in Bohr magnetons [mu_B] (>= 0). */
    mu_fu: number;
    /** Unit-cell volume V_uc [m^3] (> 0). */
    V_uc: number;
}

export type LatticeType =
    | 'square'
    | 'cubic'
    | 'bcc'
    | 'fcc'
    | 'hexagonal'
    | 'triangular'
    | 'honeycomb';

/**
 * Spin Hamiltonian pair-summation convention (normalized unit spins |s_i| = 1):
 * - 'half-sum':    H = -(1/2) sum_{i != j} J s_i.s_j + (1/2) sum_{i != j} d_ij.(s_i x s_j)
 *                  (VAMPIRE / Spirit convention; energy per undirected bond = -J s_i.s_j).
 * - 'unique-bond': H = -sum_{<i < j>} J s_i.s_j + sum_{<i < j>} d_ij.(s_i x s_j)
 *                  (sum over unique undirected bonds; energy per undirected bond = -J s_i.s_j,
 *                  mathematically identical to 'half-sum', i.e. 1/2 * 2 = 1).
 * - 'double-sum':  H = -sum_{i != j} J s_i.s_j + sum_{i != j} d_ij.(s_i x s_j)
 *                  (ordered-pair double sum without 1/2, e.g. LKAG / UppASD; energy per
 *                  undirected bond = -2 J s_i.s_j, yielding 2x A_ex and 2x D relative to
 *                  'half-sum' and 'unique-bond').
 */
export type AtomisticConvention = 'half-sum' | 'unique-bond' | 'double-sum';

/**
 * Interpretation of input length `a` across crystal lattices:
 * - 'lattice': `a` is the conventional Bravais lattice constant a_0
 *              (honeycomb: a_0 = sqrt(3)*d_nn; BCC: a_0 = (2/sqrt(3))*d_nn; FCC: a_0 = sqrt(2)*d_nn;
 *               simple cubic / square / triangular / HCP basal: a_0 = d_nn).
 * - 'bond':    `a` is the nearest-neighbor spin-spin bond distance d_nn = r_nn.
 */
export type LatticeLengthMode = 'bond' | 'lattice';
export type HoneycombLengthMode = LatticeLengthMode;

export interface AtomisticInput {
    lattice: LatticeType;
    convention: AtomisticConvention;
    /** Isotropic nearest-neighbor Heisenberg exchange J [J] (SI). */
    J_J: number;
    /** Nearest-neighbor DMI vector magnitude d [J] (SI, default 0). */
    d_J?: number;
    /** On-site uniaxial anisotropy energy per magnetic site k_u [J] (SI, default 0). */
    k_u_J?: number;
    /** Atomic spin magnetic moment per magnetic site mu_s [mu_B] (>= 0). */
    mu_s_bohr: number;
    /** Input crystal length a [m] interpreted per lengthMode / honeycombLengthMode. */
    a: number;
    /**
     * Effective layer spacing / monolayer thickness t_z [m]:
     * - Required (> 0) for 2D layered lattices ('square', 'triangular', 'honeycomb').
     * - Optional on 3D 'hexagonal' (HCP monolayer spacing t_z = c / 2; defaults to ideal close-packed sqrt(2/3) * a_0 when omitted).
     * - Ignored on 3D cubic lattices ('cubic', 'bcc', 'fcc').
     */
    t_z?: number;
    /** General length convention for input `a` ('lattice' = Bravais a_0, 'bond' = nearest-neighbor d_nn). */
    lengthMode?: LatticeLengthMode;
    /** Backward-compatible alias for `lengthMode` on honeycomb (default 'bond' when both omitted). */
    honeycombLengthMode?: HoneycombLengthMode;
}

export interface AtomisticOutput {
    valid: boolean;
    lattice: LatticeType;
    convention: AtomisticConvention;
    /** Undirected bond energy multiplicity (1 for 'half-sum' and 'unique-bond', 2 for 'double-sum'). */
    bondMultiplicity: 1 | 2;
    hamiltonianEquation: string;
    coordinationNumber: number;
    /** Conventional Bravais lattice constant a_0 [m]. */
    a_0?: QuantityResult;
    /** Nearest-neighbor bond length d_nn = r_nn [m]. */
    r_nn: QuantityResult;
    V_site: QuantityResult;
    M_s: QuantityResult;
    A_ex: QuantityResult;
    K_u1: QuantityResult;
    D: QuantityResult;
}

export type Mx3SotMode = 'slonczewski' | 'custom-field' | 'both';

export interface Mx3CodegenInput {
    grid: {
        Nx: number;
        Ny: number;
        Nz: number;
        dx: number;
        dy: number;
        dz: number;
        PBC_x?: number;
        PBC_y?: number;
        PBC_z?: number;
        edgeSmooth?: number;
    };
    material: {
        M_s: number;
        A_ex: number;
        K_u1: number;
        anisU?: Vector3Tuple;
        D_ind?: number;
        D_bulk?: number;
        alpha: number;
        gamma?: GammaConfig;
        /** Optional static external magnetic field vector [Bx, By, Bz] [T] (emitted when fmr is absent). */
        B_ext?: Vector3Tuple;
    };
    thermal?: {
        Temp: number;
        thermSeed?: number;
        fixDt?: number;
    };
    sot?: {
        mode: Mx3SotMode;
        J: number;
        theta_SH: number;
        eta_FL?: number;
        t_FM: number;
        p_vec?: Vector3Tuple;
        fixedLayerPosition?: 'TOP' | 'BOTTOM';
    };
    mtj?: {
        J_z: number;
        Pol: number;
        Lambda: number;
        EpsilonPrime?: number;
        t_FM: number;
        p_vec?: Vector3Tuple;
        fixedLayerPosition?: 'TOP' | 'BOTTOM';
    };
    ot?: {
        J: number;
        theta_OH: number;
        T_int?: number;
        eta_LS: number;
        eta_FL_OT?: number;
        t_FM: number;
        p_vec?: Vector3Tuple;
    };
    zhangLi?: {
        J_vec: Vector3Tuple;
        Pol: number;
        xi?: number;
    };
    fmr?: {
        /** Static bias field vector [Bx, By, Bz] [T]. */
        B_static: Vector3Tuple;
        /** RF sinc excitation direction unit vector (default [1, 0, 0]). */
        rfDirection?: Vector3Tuple;
        /** RF sinc amplitude B_rf [T]. */
        B_rf: number;
        /** Cutoff frequency f_max [Hz]. */
        f_max: number;
        /** Temporal center delay t_0 [s]. */
        t_0: number;
        /** Table sampling step dt_sample [s]. */
        dt_sample: number;
        /** Total run duration T_total [s]. */
        T_total: number;
    };
}

export interface Mx3CodegenOutput {
    valid: boolean;
    script: string;
    blocks: {
        header: string;
        sot?: string;
        mtj?: string;
        ot?: string;
        zhangLi?: string;
        fmr?: string;
    };
    warnings: string[];
}

/**
 * @internal Synthetic solver regression fixture IDs only. Do NOT consume in Stage 3 UI;
 * use `MaterialsExplorerPresetId` and `MaterialsExplorerRegimeId` instead.
 */
export type MaterialPresetId =
    | 'permalloy-thin-film'
    | 'copt-pma-dmi'
    | 'chiral-stripe-high-dmi'
    | 'fe3gete2-vdw-pma';

/**
 * @internal Synthetic solver regression fixture interface only. Do NOT consume in Stage 3 UI;
 * use `MaterialsExplorerPreset` instead.
 */
export interface MaterialPreset {
    id: MaterialPresetId;
    name: string;
    formula: string;
    regimeSummary: string;
    description: string;
    input: CoreStaticInput;
    recommendedMesh: {
        Nx: number;
        Ny: number;
        Nz: number;
        dx: number;
        dy: number;
        dz: number;
    };
}

export type {
    BilingualText,
    CoreStaticResolutionOptions,
    CoreStaticResolutionResult,
    MaterialsExplorerCaveat,
    MaterialsExplorerCaveatKind,
    MaterialsExplorerChiralRegime,
    MaterialsExplorerCitation,
    MaterialsExplorerCompleteness,
    MaterialsExplorerDmiSignConvention,
    MaterialsExplorerDmiType,
    MaterialsExplorerEasyAxisRegime,
    MaterialsExplorerEvaluationOutput,
    MaterialsExplorerMaterialSystem,
    MaterialsExplorerMeshProvenance,
    MaterialsExplorerMeshRecommendation,
    MaterialsExplorerParameterKey,
    MaterialsExplorerParameterProvenanceMap,
    MaterialsExplorerParameters,
    MaterialsExplorerPreset,
    MaterialsExplorerPresetId,
    MaterialsExplorerPresetTier,
    MaterialsExplorerRegimeGroup,
    MaterialsExplorerRegimeId,
    MaterialsExplorerSourceDataset,
    Mx3AssumedDefaultTag,
    Mx3MaterialResolutionOptions,
    Mx3MaterialResolutionResult,
    Mx3MissingFieldTag,
    ParameterProvenance,
    ParameterSourceKind,
    PartialPresetCalculatorPatch,
    PartialPresetFieldKey,
    PartialPresetMixedStateNotice,
    PartialPresetPatchOptions,
    PartialPresetPatchResult,
    PartialPresetSolverFieldKey,
} from './materialsExplorer.ts';
