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
export type CurrentDensityUnit = 'A/m^2' | 'A/cm^2' | 'MA/cm^2';

export interface UnitCellMagnetizationInput {
    /** Formula units per crystallographic unit cell Z_fu (> 0). */
    Z_fu: number;
    /** Magnetic moment per formula unit mu_fu in Bohr magnetons [mu_B] (>= 0). */
    mu_fu: number;
    /** Unit-cell volume V_uc [m^3] (> 0). */
    V_uc: number;
}

export type LatticeType = 'square' | 'cubic' | 'triangular' | 'honeycomb';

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
 * Interpretation of input length `a` on the 2D bipartite honeycomb lattice:
 * - 'bond':    `a` is the nearest-neighbor bond length r_nn (Bravais a_lat = sqrt(3) * r_nn).
 * - 'lattice': `a` is the 2D Bravais lattice constant a_lat (r_nn = a_lat / sqrt(3)).
 * Note: A_ex = c_conv * J / (2 * sqrt(3) * t_z) is invariant between both modes.
 */
export type HoneycombLengthMode = 'bond' | 'lattice';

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
    /** Nearest-neighbor bond length a [m] (or Bravais a_lat on honeycomb when honeycombLengthMode === 'lattice'). */
    a: number;
    /** Effective layer spacing / monolayer thickness t_z [m] (ignored on 3D 'cubic', where t_z = a). */
    t_z?: number;
    /** Length convention for honeycomb `a` (default 'bond'). */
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
