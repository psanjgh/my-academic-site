/**
 * Core static micromagnetic length scales, energy densities, critical fields,
 * and MuMax3 finite-difference mesh / cuFFT / PBC diagnostics.
 *
 * Strict domain guards ensure no NaN, Infinity, or -Infinity ever escapes:
 * - Bare crystalline scales require K_u1 > 0 (never |K_u1|).
 * - Effective PMA scales require K_eff > 0; otherwise status is 'na' with
 *   reason 'In-plane / Q <= 1 (K_eff <= 0)'.
 * - Isolated-bubble dipolar length l_c is marked 'invalid' when kappa >= 1
 *   (sigma_DW <= 0, spontaneous chiral stripe/spiral regime) while preserving l_c_0.
 * - DMI scales require |D| > 0; otherwise status is 'na'.
 */

import { MU_0 } from './constants.ts';
import { computeDemagFactors } from './demag.ts';
import {
    invalidResult,
    isFiniteNumber,
    isNonNegativeFinite,
    isNonNegativeInteger,
    isPositiveFinite,
    isPositiveInteger,
    naResult,
    okResult,
    type ChiralRegime,
    type ControllingScaleName,
    type CoreStaticInput,
    type CoreStaticOutput,
    type DemagFactorsResult,
    type EasyAxisRegime,
    type MeshDiagnosticsInput,
    type MeshDiagnosticsOutput,
    type PeriodicSpiralWinding,
    type QuantityResult,
    type ResolutionGrade,
    type SevenSmoothCheck,
} from './types.ts';

export const IN_PLANE_PMA_NA_REASON = 'In-plane / Q <= 1 (K_eff <= 0)';

const DBL_MIN_NORMAL = 2.2250738585072014e-308;

/** Evaluates sqrt(a / b) for a >= 0, b > 0 without intermediate float64 overflow or subnormal loss. */
function safeSqrtRatio(a: number, b: number): number {
    const ratio = a / b;
    if (Number.isFinite(ratio) && (ratio >= DBL_MIN_NORMAL || a === 0)) {
        return Math.sqrt(ratio);
    }
    return Math.sqrt(a) / Math.sqrt(b);
}

/**
 * Resolves effective DMI magnitude |D| [J/m^2] from explicit scalar D or
 * orthogonal symmetry components (D_ind, D_bulk).
 */
export function resolveEffectiveDmiMagnitude(input: {
    D?: number;
    D_ind?: number;
    D_bulk?: number;
}): QuantityResult {
    if (
        (input.D_ind !== undefined && !isFiniteNumber(input.D_ind)) ||
        (input.D_bulk !== undefined && !isFiniteNumber(input.D_bulk))
    ) {
        return invalidResult('DMI constants D_ind and D_bulk must be finite numbers');
    }
    if (input.D !== undefined) {
        if (!isFiniteNumber(input.D)) {
            return invalidResult('DMI constant D must be a finite number');
        }
        return okResult(Math.abs(input.D));
    }
    const dInd = input.D_ind ?? 0;
    const dBulk = input.D_bulk ?? 0;
    return okResult(Math.hypot(dInd, dBulk));
}

/**
 * Computes Stoner-Wohlfarth coherent single-domain switching field [T]:
 * B_sw(theta_B) = |B_Keff| / (|cos(theta)|^(2/3) + |sin(theta)|^(2/3))^(3/2).
 *
 * Uses octant degree range reduction into [0, 45] deg so quadrantal angles
 * (0, 90, 180, 270 deg) do not amplify ~1e-17 float64 cos(pi/2) residuals into
 * ~1e-11 errors via the fractional 2/3 exponent.
 */
export function computeStonerWohlfarthField(
    B_Keff: number,
    theta_B_deg: number = 0,
): QuantityResult {
    if (!isFiniteNumber(B_Keff) || !isFiniteNumber(theta_B_deg)) {
        return invalidResult('B_Keff and theta_B_deg must be finite numbers');
    }
    let deg = Math.abs(theta_B_deg) % 180;
    if (deg > 90) {
        deg = 180 - deg;
    }
    let cosAbs: number;
    let sinAbs: number;
    if (deg <= 45) {
        const rad = (deg * Math.PI) / 180;
        cosAbs = Math.cos(rad);
        sinAbs = Math.sin(rad);
    } else {
        const compRad = ((90 - deg) * Math.PI) / 180;
        cosAbs = Math.sin(compRad);
        sinAbs = Math.cos(compRad);
    }
    const cosTerm = Math.pow(cosAbs, 2 / 3);
    const sinTerm = Math.pow(sinAbs, 2 / 3);
    const astroidDenom = Math.pow(cosTerm + sinTerm, 1.5);
    return okResult(Math.abs(B_Keff) / astroidDenom);
}

function buildInvalidCoreOutput(
    reason: string,
    demag?: DemagFactorsResult,
): CoreStaticOutput {
    const err = invalidResult(reason);
    const fallbackDemag: DemagFactorsResult = demag ?? {
        mode: 'thin-film',
        Nx: err,
        Ny: err,
        Nz: err,
        trace: err,
        dN: err,
    };
    return {
        valid: false,
        demag: fallbackDemag,
        D_abs: err,
        K_d: err,
        K_eff: err,
        Q: err,
        easyAxisRegime: 'invalid',
        chiralRegime: 'invalid',
        l_ex: err,
        l_ex_alt: err,
        Delta_0: err,
        delta_w_bare: err,
        sigma_0_bare: err,
        t_c: err,
        l_c_bare: err,
        R_sd: err,
        Delta_eff: err,
        delta_DW: err,
        sigma_0: err,
        sigma_DW: err,
        D_c: err,
        kappa: err,
        l_c_0: err,
        l_c: err,
        t_over_l_c_0: err,
        t_over_l_c: err,
        xi_DMI: err,
        L_D: err,
        Q_sp: err,
        B_s: err,
        B_K: err,
        B_Keff: err,
        B_DMI: err,
        B_D: err,
        B_W_0: err,
        B_W_DMI: err,
        B_sw: err,
    };
}

/**
 * Computes all static micromagnetic characteristic lengths, energies, dimensionless
 * stability ratios, and critical magnetic fields in SI base units.
 */
export function computeCoreStatics(input: CoreStaticInput): CoreStaticOutput {
    if (!isPositiveFinite(input.M_s)) {
        return buildInvalidCoreOutput('Saturation magnetization M_s must be finite and > 0');
    }
    if (!isPositiveFinite(input.A_ex)) {
        return buildInvalidCoreOutput('Exchange stiffness A_ex must be finite and > 0');
    }
    if (!isFiniteNumber(input.K_u1)) {
        return buildInvalidCoreOutput('Uniaxial anisotropy K_u1 must be a finite number');
    }

    const alpha = input.alpha ?? 0;
    if (!isNonNegativeFinite(alpha)) {
        return buildInvalidCoreOutput('Gilbert damping alpha must be finite and >= 0');
    }

    const thetaDeg = input.theta_B_deg ?? 0;
    if (!isFiniteNumber(thetaDeg)) {
        return buildInvalidCoreOutput('Field polar angle theta_B_deg must be a finite number');
    }

    if (input.t !== undefined && !isPositiveFinite(input.t)) {
        return buildInvalidCoreOutput('Film thickness t must be finite and > 0');
    }

    if (
        input.dimensions !== undefined &&
        (!isPositiveFinite(input.dimensions.Lx) ||
            !isPositiveFinite(input.dimensions.Ly) ||
            !isPositiveFinite(input.dimensions.Lz))
    ) {
        return buildInvalidCoreOutput(
            'Prism dimensions Lx, Ly, Lz must all be finite positive numbers (> 0)',
        );
    }

    const dmiRes = resolveEffectiveDmiMagnitude(input);
    if (dmiRes.status !== 'ok' || dmiRes.value === null) {
        return buildInvalidCoreOutput(dmiRes.reason ?? 'Invalid DMI input');
    }
    const D_abs = dmiRes.value;

    const demagMode = input.demagMode ?? 'thin-film';
    const demag = computeDemagFactors(demagMode, input.dimensions);
    if (demag.dN.status !== 'ok' || demag.dN.value === null) {
        return buildInvalidCoreOutput(demag.dN.reason ?? 'Invalid demagnetization geometry', demag);
    }
    const dN = demag.dN.value;

    const { M_s, A_ex, K_u1 } = input;
    const mu0Ms2 = MU_0 * M_s * M_s;
    if (!isPositiveFinite(mu0Ms2)) {
        return buildInvalidCoreOutput(
            'mu_0 * M_s^2 overflowed or underflowed IEEE-754 double precision',
            demag,
        );
    }
    const K_d_val = 0.5 * mu0Ms2;
    const K_eff_val = K_u1 - dN * K_d_val;
    const Q_val = Number.isFinite(2 * K_u1) ? (2 * K_u1) / mu0Ms2 : 2 * (K_u1 / mu0Ms2);

    const easyAxisRegime: EasyAxisRegime =
        K_eff_val > 0 ? 'perpendicular' : K_eff_val < 0 ? 'in-plane' : 'compensated';

    // Magnetostatic exchange lengths
    const lexRadicand = Number.isFinite(2 * A_ex) ? (2 * A_ex) / mu0Ms2 : 2 * (A_ex / mu0Ms2);
    const l_ex_val = Math.sqrt(lexRadicand);
    if (!isPositiveFinite(l_ex_val)) {
        return buildInvalidCoreOutput(
            'Magnetostatic exchange length l_ex overflowed or underflowed IEEE-754 double precision',
            demag,
        );
    }
    const l_ex = okResult(l_ex_val);
    const l_ex_alt = okResult(l_ex_val / Math.SQRT2, 'Alternative sqrt(A_ex / (mu_0 * M_s^2)) convention');

    // Bare crystalline scales (strictly gated on K_u1 > 0; never |K_u1|)
    let Delta_0: QuantityResult;
    let delta_w_bare: QuantityResult;
    let sigma_0_bare: QuantityResult;
    let t_c: QuantityResult;
    let l_c_bare: QuantityResult;
    let R_sd: QuantityResult;

    if (K_u1 > 0) {
        const delta0Val = safeSqrtRatio(A_ex, K_u1);
        // Factor sqrt(A_ex) * sqrt(K_u1) so A_ex * K_u1 > MAX_VALUE never overflows when sqrt product is finite
        const sqrtAK = Math.sqrt(A_ex) * Math.sqrt(K_u1);
        const sigma0BareVal = 4 * sqrtAK;
        const rSdVal = Number.isFinite(36 * sqrtAK)
            ? (36 * sqrtAK) / mu0Ms2
            : 36 * (sqrtAK / mu0Ms2);
        Delta_0 = okResult(delta0Val);
        delta_w_bare = okResult(Math.PI * delta0Val);
        sigma_0_bare = okResult(sigma0BareVal);
        t_c = okResult(2 * Math.PI * delta0Val);
        l_c_bare = okResult(sigma0BareVal / mu0Ms2);
        R_sd = okResult(rSdVal);
    } else {
        const bareNaReason = 'K_u1 <= 0 (no perpendicular uniaxial magnetocrystalline easy axis)';
        Delta_0 = naResult(bareNaReason);
        delta_w_bare = naResult(bareNaReason);
        sigma_0_bare = naResult(bareNaReason);
        t_c = naResult(bareNaReason);
        l_c_bare = naResult(bareNaReason);
        R_sd = naResult(bareNaReason);
    }

    // Thickness resolution for t / l_c and t / l_c_0 (both input.t and dimensions.Lz already validated > 0 if present)
    const resolvedThickness = input.t !== undefined ? input.t : input.dimensions?.Lz;

    // Effective PMA scales (strictly gated on K_eff > 0)
    let chiralRegime: ChiralRegime;
    let Delta_eff: QuantityResult;
    let delta_DW: QuantityResult;
    let sigma_0: QuantityResult;
    let sigma_DW: QuantityResult;
    let D_c: QuantityResult;
    let kappa: QuantityResult;
    let l_c_0: QuantityResult;
    let l_c: QuantityResult;
    let t_over_l_c_0: QuantityResult;
    let t_over_l_c: QuantityResult;
    let B_DMI: QuantityResult;
    let B_W_DMI: QuantityResult;

    if (K_eff_val > 0) {
        const deltaEffVal = safeSqrtRatio(A_ex, K_eff_val);
        const sqrtAKeff = Math.sqrt(A_ex) * Math.sqrt(K_eff_val);
        const sigma0Val = 4 * sqrtAKeff;
        const sigmaDwVal = sigma0Val - Math.PI * D_abs;
        const dcVal = (4 / Math.PI) * sqrtAKeff;
        const kappaVal = D_abs / dcVal;
        const lc0Val = sigma0Val / mu0Ms2;

        Delta_eff = okResult(deltaEffVal);
        delta_DW = okResult(Math.PI * deltaEffVal);
        sigma_0 = okResult(sigma0Val);
        D_c = okResult(dcVal);
        kappa = okResult(kappaVal);
        l_c_0 = okResult(lc0Val);

        if (resolvedThickness !== undefined) {
            t_over_l_c_0 = okResult(resolvedThickness / lc0Val);
        } else {
            t_over_l_c_0 = naResult('Film thickness t not provided');
        }

        if (kappaVal >= 1 || sigmaDwVal <= 0) {
            chiralRegime = 'spontaneous-chiral-stripe';
            sigma_DW = okResult(
                sigmaDwVal,
                'Spontaneous chiral stripe / spiral proliferation regime (kappa >= 1, sigma_DW <= 0)',
            );
            l_c = invalidResult(
                'kappa >= 1 (sigma_DW <= 0): spontaneous chiral stripe/spiral regime; isolated-bubble l_c interpretation is invalid',
            );
            t_over_l_c = invalidResult(
                'kappa >= 1 (sigma_DW <= 0): isolated-bubble t / l_c is undefined in negative-wall-energy regime',
            );
        } else {
            chiralRegime = D_abs > 0 ? 'metastable-chiral-pma' : 'achiral-pma';
            sigma_DW = okResult(sigmaDwVal);
            const lcVal = sigmaDwVal / mu0Ms2;
            l_c = okResult(lcVal);
            if (resolvedThickness !== undefined) {
                t_over_l_c = okResult(resolvedThickness / lcVal);
            } else {
                t_over_l_c = naResult('Film thickness t not provided');
            }
        }

        const msDelta = M_s * deltaEffVal;
        const bDmiVal =
            Number.isFinite(msDelta) && msDelta >= DBL_MIN_NORMAL
                ? D_abs / msDelta
                : (D_abs / M_s) / deltaEffVal;
        B_DMI = okResult(bDmiVal);
        B_W_DMI =
            D_abs > 0
                ? okResult((Math.PI / 2) * alpha * bDmiVal)
                : naResult('D === 0 (strong-DMI Neel-wall Walker field requires D != 0)');
    } else {
        chiralRegime = 'in-plane';
        Delta_eff = naResult(IN_PLANE_PMA_NA_REASON);
        delta_DW = naResult(IN_PLANE_PMA_NA_REASON);
        sigma_0 = naResult(IN_PLANE_PMA_NA_REASON);
        sigma_DW = naResult(IN_PLANE_PMA_NA_REASON);
        D_c = naResult(IN_PLANE_PMA_NA_REASON);
        kappa = naResult(IN_PLANE_PMA_NA_REASON);
        l_c_0 = naResult(IN_PLANE_PMA_NA_REASON);
        l_c = naResult(IN_PLANE_PMA_NA_REASON);
        t_over_l_c_0 = naResult(IN_PLANE_PMA_NA_REASON);
        t_over_l_c = naResult(IN_PLANE_PMA_NA_REASON);
        B_DMI = naResult(IN_PLANE_PMA_NA_REASON);
        B_W_DMI = naResult(IN_PLANE_PMA_NA_REASON);
    }

    // DMI length scales (gated on |D| > 0)
    let xi_DMI: QuantityResult;
    let L_D: QuantityResult;
    let Q_sp: QuantityResult;

    if (D_abs > 0) {
        const aOverD = A_ex / D_abs;
        xi_DMI = okResult(Number.isFinite(2 * A_ex) ? (2 * A_ex) / D_abs : 2 * aOverD);
        L_D = okResult(
            Number.isFinite(4 * Math.PI * A_ex) ? (4 * Math.PI * A_ex) / D_abs : 4 * Math.PI * aOverD,
        );
        Q_sp = okResult(Number.isFinite(2 * A_ex) ? D_abs / (2 * A_ex) : 0.5 * (D_abs / A_ex));
    } else {
        const dmiNaReason = 'D === 0 (no DMI present)';
        xi_DMI = naResult(dmiNaReason);
        L_D = naResult(dmiNaReason);
        Q_sp = naResult(dmiNaReason);
    }

    // Characteristic & critical magnetic fields [T]
    const B_s_val = MU_0 * M_s;
    const B_K_val = Number.isFinite(2 * K_u1) ? (2 * K_u1) / M_s : 2 * (K_u1 / M_s);
    const B_Keff_val = Number.isFinite(2 * K_eff_val)
        ? (2 * K_eff_val) / M_s
        : 2 * (K_eff_val / M_s);
    let B_D_val: number;
    if (D_abs === 0) {
        B_D_val = 0;
    } else {
        const numBD = D_abs * D_abs;
        const denBD = 2 * A_ex * M_s;
        if (
            Number.isFinite(numBD) &&
            numBD >= DBL_MIN_NORMAL &&
            Number.isFinite(denBD) &&
            denBD >= DBL_MIN_NORMAL
        ) {
            B_D_val = numBD / denBD;
        } else {
            const maxDen = Math.max(A_ex, M_s);
            const minDen = Math.min(A_ex, M_s);
            const r1 = D_abs / maxDen;
            const r2 = D_abs / minDen;
            B_D_val = Number.isFinite(r2) ? 0.5 * r1 * r2 : 0.5 * ((r1 * D_abs) / minDen);
        }
    }
    const B_W_0_val = 0.5 * alpha * B_s_val;

    if (
        !Number.isFinite(K_eff_val) ||
        !Number.isFinite(Q_val) ||
        !Number.isFinite(B_s_val) ||
        !Number.isFinite(B_K_val) ||
        !Number.isFinite(B_Keff_val) ||
        !Number.isFinite(B_D_val) ||
        !Number.isFinite(B_W_0_val)
    ) {
        return buildInvalidCoreOutput(
            'Derived static energy or magnetic field quantities overflowed IEEE-754 double precision',
            demag,
        );
    }

    const B_sw = computeStonerWohlfarthField(B_Keff_val, thetaDeg);
    if (B_sw.status !== 'ok') {
        return buildInvalidCoreOutput(
            B_sw.reason ?? 'Stoner-Wohlfarth switching field overflowed IEEE-754 double precision',
            demag,
        );
    }

    // Ensure no derived field (other than intentional l_c / t_over_l_c in kappa >= 1 stripe regime) is 'invalid'
    const nonStripeCheckedFields: QuantityResult[] = [
        demag.Nx,
        demag.Ny,
        demag.Nz,
        demag.trace,
        demag.dN,
        l_ex,
        l_ex_alt,
        Delta_0,
        delta_w_bare,
        sigma_0_bare,
        t_c,
        l_c_bare,
        R_sd,
        Delta_eff,
        delta_DW,
        sigma_0,
        sigma_DW,
        D_c,
        kappa,
        l_c_0,
        t_over_l_c_0,
        xi_DMI,
        L_D,
        Q_sp,
        B_DMI,
        B_W_DMI,
        B_sw,
    ];
    if (chiralRegime !== 'spontaneous-chiral-stripe') {
        nonStripeCheckedFields.push(l_c, t_over_l_c);
    }
    if (nonStripeCheckedFields.some((r) => r.status === 'invalid')) {
        return buildInvalidCoreOutput(
            'Derived static length, energy, or field quantity overflowed IEEE-754 double precision',
            demag,
        );
    }

    return {
        valid: true,
        demag,
        D_abs: okResult(D_abs),
        K_d: okResult(K_d_val),
        K_eff: okResult(K_eff_val),
        Q: okResult(Q_val),
        easyAxisRegime,
        chiralRegime,
        l_ex,
        l_ex_alt,
        Delta_0,
        delta_w_bare,
        sigma_0_bare,
        t_c,
        l_c_bare,
        R_sd,
        Delta_eff,
        delta_DW,
        sigma_0,
        sigma_DW,
        D_c,
        kappa,
        l_c_0,
        l_c,
        t_over_l_c_0,
        t_over_l_c,
        xi_DMI,
        L_D,
        Q_sp,
        B_s: okResult(B_s_val),
        B_K: okResult(B_K_val),
        B_Keff: okResult(B_Keff_val),
        B_DMI,
        B_D: okResult(B_D_val),
        B_W_0: okResult(B_W_0_val),
        B_W_DMI,
        B_sw,
    };
}

// ---------------------------------------------------------------------------
// 5. Mesh, cuFFT 7-Smooth Factorization & MuMax3 Discretization Diagnostics
// ---------------------------------------------------------------------------

/** Returns true iff n >= 1 is an integer whose prime factors lie strictly in {2, 3, 5, 7}. */
export function isSevenSmooth(n: number): boolean {
    if (!isPositiveInteger(n)) {
        return false;
    }
    let rem = n;
    for (const p of [2, 3, 5, 7] as const) {
        while (rem % p === 0) {
            rem /= p;
        }
    }
    return rem === 1;
}

/**
 * Checks whether grid count n >= 1 is 7-smooth for MuMax3 cuFFT efficiency and finds
 * the tight lower (<= n) and upper (>= n) 7-smooth integer bounds via pruned prime-power
 * enumeration in sub-millisecond time for all safe integers.
 */
export function checkSevenSmooth(n: number): SevenSmoothCheck | null {
    if (!isPositiveInteger(n)) {
        return null;
    }
    if (isSevenSmooth(n)) {
        return { n, isSmooth: true, lower: n, upper: n };
    }

    // Power-of-2 brackets are guaranteed 7-smooth initial bounds.
    const floorExp2 = Math.floor(Math.log2(n));
    let lower = Math.max(1, Math.pow(2, floorExp2));
    while (lower > n) {
        lower /= 2;
    }
    let upper = lower * 2;
    while (upper < n) {
        upper *= 2;
    }

    for (let p7 = 1; p7 <= upper && Number.isSafeInteger(p7); p7 *= 7) {
        for (let p5 = p7; p5 <= upper && Number.isSafeInteger(p5); p5 *= 5) {
            for (let p3 = p5; p3 <= upper && Number.isSafeInteger(p3); p3 *= 3) {
                const approxExp2 = Math.max(0, Math.floor(Math.log2(n / p3)));
                const minK = Math.max(0, approxExp2 - 1);
                const maxK = approxExp2 + 2;
                for (let k = minK; k <= maxK; k++) {
                    const candidate = p3 * Math.pow(2, k);
                    if (!Number.isSafeInteger(candidate) || candidate < 1) {
                        continue;
                    }
                    if (candidate <= n && candidate > lower) {
                        lower = candidate;
                    }
                    if (candidate >= n && candidate < upper) {
                        upper = candidate;
                    }
                }
            }
        }
    }

    return {
        n,
        isSmooth: false,
        lower,
        upper,
    };
}

function isCoreStaticOutput(x: CoreStaticOutput | CoreStaticInput): x is CoreStaticOutput {
    return typeof (x as CoreStaticOutput).valid === 'boolean' && 'l_ex' in x;
}

/**
 * Evaluates MuMax3 mesh discretization accuracy, domain-wall sampling, cuFFT 7-smooth
 * sizing, OVF/VRAM footprint (with 2x non-periodic zero-padding), and PBC spiral quantization.
 */
export function computeMeshDiagnostics(input: MeshDiagnosticsInput): MeshDiagnosticsOutput {
    const { Nx, Ny, Nz, dx, dy, dz } = input;
    const pbcX = input.PBC_x ?? 0;
    const pbcY = input.PBC_y ?? 0;
    const pbcZ = input.PBC_z ?? 0;

    const statics = isCoreStaticOutput(input.statics)
        ? input.statics
        : computeCoreStatics(input.statics);

    if (
        !isPositiveInteger(Nx) ||
        !isPositiveInteger(Ny) ||
        !isPositiveInteger(Nz) ||
        !isPositiveFinite(dx) ||
        !isPositiveFinite(dy) ||
        !isPositiveFinite(dz) ||
        !isNonNegativeInteger(pbcX) ||
        !isNonNegativeInteger(pbcY) ||
        !isNonNegativeInteger(pbcZ) ||
        !statics.valid
    ) {
        const reason = !statics.valid
            ? 'Core static parameters are invalid'
            : 'Grid counts (Nx, Ny, Nz >= 1), cell sizes (dx, dy, dz > 0), and PBC repeats (>= 0) must be valid finite values';
        const err = invalidResult(reason);
        return {
            valid: false,
            boxSize: { Lx: err, Ly: err, Lz: err },
            N_total: err,
            V_cell: err,
            l_min: err,
            controllingScale: null,
            maxCellSize: err,
            cellResolutionRatio: err,
            resolutionGrade: 'invalid',
            cells_per_DW: err,
            dtheta_max_deg: err,
            dthetaScaleUsed: null,
            cellAspectRatio: err,
            cufft: { Nx: null, Ny: null, Nz: null, allSmooth: false },
            ovfBinary4Bytes: err,
            fftPaddedGrid: null,
            N_fft: err,
            vramEstimateBytes: err,
            vramEstimateMB: err,
            spiralWinding: [],
            warnings: [reason],
        };
    }

    const warnings: string[] = [];

    const Lx = Nx * dx;
    const Ly = Ny * dy;
    const Lz = Nz * dz;
    const N_total = Nx * Ny * Nz;
    const V_cell = dx * dy * dz;

    // Controlling minimum length l_min = min over valid positive {l_ex, Delta_eff ?? Delta_0, xi_DMI}
    const candidates: Array<{ name: ControllingScaleName; value: number }> = [];
    if (statics.l_ex.status === 'ok' && statics.l_ex.value !== null && statics.l_ex.value > 0) {
        candidates.push({ name: 'l_ex', value: statics.l_ex.value });
    }
    if (statics.Delta_eff.status === 'ok' && statics.Delta_eff.value !== null && statics.Delta_eff.value > 0) {
        candidates.push({ name: 'Delta_eff', value: statics.Delta_eff.value });
    } else if (statics.Delta_0.status === 'ok' && statics.Delta_0.value !== null && statics.Delta_0.value > 0) {
        candidates.push({ name: 'Delta_0', value: statics.Delta_0.value });
    }
    if (statics.xi_DMI.status === 'ok' && statics.xi_DMI.value !== null && statics.xi_DMI.value > 0) {
        candidates.push({ name: 'xi_DMI', value: statics.xi_DMI.value });
    }

    if (candidates.length === 0) {
        const reason = 'No positive characteristic length scale available to evaluate mesh resolution';
        const err = invalidResult(reason);
        return {
            valid: false,
            boxSize: { Lx: err, Ly: err, Lz: err },
            N_total: err,
            V_cell: err,
            l_min: err,
            controllingScale: null,
            maxCellSize: err,
            cellResolutionRatio: err,
            resolutionGrade: 'invalid',
            cells_per_DW: err,
            dtheta_max_deg: err,
            dthetaScaleUsed: null,
            cellAspectRatio: err,
            cufft: { Nx: null, Ny: null, Nz: null, allSmooth: false },
            ovfBinary4Bytes: err,
            fftPaddedGrid: null,
            N_fft: err,
            vramEstimateBytes: err,
            vramEstimateMB: err,
            spiralWinding: [],
            warnings: [reason],
        };
    }

    let controlling = candidates[0]!;
    for (let i = 1; i < candidates.length; i++) {
        if (candidates[i]!.value < controlling.value) {
            controlling = candidates[i]!;
        }
    }

    const l_min_val = controlling.value;
    const maxCell = Math.max(dx, dy, dz);
    const minCell = Math.min(dx, dy, dz);
    const maxLateralCell = Math.max(dx, dy);

    const cellRatio = maxCell / l_min_val;
    const aspectVal = maxCell / minCell;
    const ovfBytes = 12 * N_total;
    const fftNx = pbcX === 0 && Nx > 1 ? 2 * Nx : Nx;
    const fftNy = pbcY === 0 && Ny > 1 ? 2 * Ny : Ny;
    const fftNz = pbcZ === 0 && Nz > 1 ? 2 * Nz : Nz;
    const N_fft = fftNx * fftNy * fftNz;
    const vramBytes = 112 * N_total + 36 * N_fft;
    const vramMB = vramBytes / (1024 * 1024);

    if (
        !isPositiveFinite(Lx) ||
        !isPositiveFinite(Ly) ||
        !isPositiveFinite(Lz) ||
        !isPositiveFinite(N_total) ||
        !isPositiveFinite(V_cell) ||
        !Number.isFinite(cellRatio) ||
        !Number.isFinite(aspectVal) ||
        !Number.isFinite(ovfBytes) ||
        !Number.isFinite(N_fft) ||
        !Number.isFinite(vramBytes) ||
        !Number.isFinite(vramMB)
    ) {
        const reason = 'Mesh dimensions, cell volume, or memory metrics overflowed or underflowed IEEE-754 double precision';
        const err = invalidResult(reason);
        return {
            valid: false,
            boxSize: { Lx: err, Ly: err, Lz: err },
            N_total: err,
            V_cell: err,
            l_min: err,
            controllingScale: null,
            maxCellSize: err,
            cellResolutionRatio: err,
            resolutionGrade: 'invalid',
            cells_per_DW: err,
            dtheta_max_deg: err,
            dthetaScaleUsed: null,
            cellAspectRatio: err,
            cufft: { Nx: null, Ny: null, Nz: null, allSmooth: false },
            ovfBinary4Bytes: err,
            fftPaddedGrid: null,
            N_fft: err,
            vramEstimateBytes: err,
            vramEstimateMB: err,
            spiralWinding: [],
            warnings: [reason],
        };
    }
    let resolutionGrade: ResolutionGrade;
    if (cellRatio < 0.5) {
        resolutionGrade = 'pass';
    } else if (cellRatio <= 0.75) {
        resolutionGrade = 'warn';
        warnings.push(
            `Marginal cell resolution: max(dx,dy,dz)/l_min = ${cellRatio.toFixed(3)} (between 0.50 and 0.75; controlling scale: ${controlling.name}).`,
        );
    } else {
        resolutionGrade = 'fail';
        warnings.push(
            `Insufficient cell resolution: max(dx,dy,dz)/l_min = ${cellRatio.toFixed(3)} > 0.75 (risk of artificial lattice pinning; controlling scale: ${controlling.name}).`,
        );
    }

    // Domain-wall lateral sampling cells_per_DW = delta_DW / max(dx, dy)
    let cells_per_DW: QuantityResult;
    if (statics.delta_DW.status === 'ok' && statics.delta_DW.value !== null) {
        const cpdw = statics.delta_DW.value / maxLateralCell;
        cells_per_DW = okResult(cpdw);
        if (cpdw < 4) {
            warnings.push(
                `Undersampled domain wall: cells_per_DW = ${cpdw.toFixed(2)} < 4 across delta_DW.`,
            );
        }
    } else {
        cells_per_DW = naResult(statics.delta_DW.reason ?? IN_PLANE_PMA_NA_REASON);
    }

    // Max neighbor spin angle dtheta_max_deg = (max(dx, dy) / Delta_eff) * (180 / pi), fallback to Delta_0 if bare-only
    let dtheta_max_deg: QuantityResult;
    let dthetaScaleUsed: 'Delta_eff' | 'Delta_0-bare-fallback' | null = null;
    if (statics.Delta_eff.status === 'ok' && statics.Delta_eff.value !== null) {
        const dtheta = (maxLateralCell / statics.Delta_eff.value) * (180 / Math.PI);
        dthetaScaleUsed = 'Delta_eff';
        dtheta_max_deg = okResult(dtheta, 'Evaluated using effective wall width parameter Delta_eff');
        if (dtheta > 20) {
            warnings.push(
                `Excessive neighbor spin angle across domain wall: dtheta_max = ${dtheta.toFixed(1)} deg > 20 deg (using Delta_eff).`,
            );
        }
    } else if (statics.Delta_0.status === 'ok' && statics.Delta_0.value !== null) {
        const dtheta = (maxLateralCell / statics.Delta_0.value) * (180 / Math.PI);
        dthetaScaleUsed = 'Delta_0-bare-fallback';
        dtheta_max_deg = okResult(
            dtheta,
            'Bare-crystalline fallback using Delta_0 (K_eff <= 0, K_u1 > 0)',
        );
        if (dtheta > 20) {
            warnings.push(
                `Excessive neighbor spin angle (bare Delta_0 fallback): dtheta_max = ${dtheta.toFixed(1)} deg > 20 deg.`,
            );
        }
    } else {
        dtheta_max_deg = naResult('Neither Delta_eff nor bare Delta_0 is active (K_eff <= 0 and K_u1 <= 0)');
    }

    // Cell aspect ratio
    const cellAspectRatio = okResult(aspectVal);
    if (aspectVal > 4) {
        warnings.push(
            `High cell aspect ratio: max/min cell dimension = ${aspectVal.toFixed(2)} > 4 (may degrade demag kernel integration accuracy).`,
        );
    }

    // cuFFT 7-smooth check
    const smoothX = checkSevenSmooth(Nx)!;
    const smoothY = checkSevenSmooth(Ny)!;
    const smoothZ = checkSevenSmooth(Nz)!;
    const allSmooth = smoothX.isSmooth && smoothY.isSmooth && smoothZ.isSmooth;
    if (!smoothX.isSmooth) {
        warnings.push(
            `Nx = ${Nx} has prime factors > 7 (slow cuFFT); nearest 7-smooth sizes: ${smoothX.lower} or ${smoothX.upper}.`,
        );
    }
    if (!smoothY.isSmooth) {
        warnings.push(
            `Ny = ${Ny} has prime factors > 7 (slow cuFFT); nearest 7-smooth sizes: ${smoothY.lower} or ${smoothY.upper}.`,
        );
    }
    if (!smoothZ.isSmooth) {
        warnings.push(
            `Nz = ${Nz} has prime factors > 7 (slow cuFFT); nearest 7-smooth sizes: ${smoothZ.lower} or ${smoothZ.upper}.`,
        );
    }

    // Binary-4 vector OVF single-frame payload (~12 * N_total bytes) & FP32 GPU VRAM estimate
    // MuMax3 zero-pads non-periodic axes (PBC === 0) by 2x when N_axis > 1 (2D Nz === 1 needs no Z padding).
    // Coarse FP32 VRAM model: ~28 FP32 scalars per active cell (m, B_eff, RK45 stages, geom)
    // + ~9 FP32 scalars per padded FFT cell (3-component complex FFT buffers, symmetric demag kernel, cuFFT workspace).

    // Periodic spiral winding check when PBC > 0 and D != 0
    const spiralWinding: PeriodicSpiralWinding[] = [];
    if (statics.L_D.status === 'ok' && statics.L_D.value !== null && statics.L_D.value > 0) {
        const L_D = statics.L_D.value;
        const axes: Array<{ axis: 'x' | 'y' | 'z'; pbc: number; length: number }> = [
            { axis: 'x', pbc: pbcX, length: Lx },
            { axis: 'y', pbc: pbcY, length: Ly },
            { axis: 'z', pbc: pbcZ, length: Lz },
        ];
        for (const item of axes) {
            if (item.pbc > 0) {
                const nWind = Math.round(item.length / L_D);
                if (nWind <= 0) {
                    warnings.push(
                        `Periodic box along ${item.axis} (L_${item.axis} = ${(item.length * 1e9).toFixed(2)} nm) is smaller than L_D / 2 (${(0.5 * L_D * 1e9).toFixed(2)} nm); N_wind = 0 frustrates spiral periodicity.`,
                    );
                    spiralWinding.push({
                        axis: item.axis,
                        pbcRepeats: item.pbc,
                        boxLength: item.length,
                        N_wind: okResult(0, 'Box smaller than half intrinsic pitch L_D / 2'),
                        quantizedPitch: naResult(
                            'N_wind === 0 (periodic box too small to accommodate one full spiral period)',
                        ),
                        relativePitchMismatch: naResult('N_wind === 0'),
                    });
                } else {
                    const qPitch = item.length / nWind;
                    const mismatch = (qPitch - L_D) / L_D;
                    if (Math.abs(mismatch) > 0.05) {
                        warnings.push(
                            `PBC spiral commensurability mismatch along ${item.axis}: quantized pitch ${(qPitch * 1e9).toFixed(2)} nm differs from intrinsic L_D ${(L_D * 1e9).toFixed(2)} nm by ${(mismatch * 100).toFixed(1)}%.`,
                        );
                    }
                    spiralWinding.push({
                        axis: item.axis,
                        pbcRepeats: item.pbc,
                        boxLength: item.length,
                        N_wind: okResult(nWind),
                        quantizedPitch: okResult(qPitch),
                        relativePitchMismatch: okResult(mismatch),
                    });
                }
            }
        }
    }

    if (
        cells_per_DW.status === 'invalid' ||
        dtheta_max_deg.status === 'invalid' ||
        spiralWinding.some(
            (w) =>
                w.N_wind.status === 'invalid' ||
                w.quantizedPitch.status === 'invalid' ||
                w.relativePitchMismatch.status === 'invalid',
        )
    ) {
        const reason = 'Derived mesh domain-wall sampling or spiral winding metrics overflowed IEEE-754 double precision';
        const err = invalidResult(reason);
        return {
            valid: false,
            boxSize: { Lx: err, Ly: err, Lz: err },
            N_total: err,
            V_cell: err,
            l_min: err,
            controllingScale: null,
            maxCellSize: err,
            cellResolutionRatio: err,
            resolutionGrade: 'invalid',
            cells_per_DW: err,
            dtheta_max_deg: err,
            dthetaScaleUsed: null,
            cellAspectRatio: err,
            cufft: { Nx: null, Ny: null, Nz: null, allSmooth: false },
            ovfBinary4Bytes: err,
            fftPaddedGrid: null,
            N_fft: err,
            vramEstimateBytes: err,
            vramEstimateMB: err,
            spiralWinding: [],
            warnings: [reason],
        };
    }

    return {
        valid: true,
        boxSize: { Lx: okResult(Lx), Ly: okResult(Ly), Lz: okResult(Lz) },
        N_total: okResult(N_total),
        V_cell: okResult(V_cell),
        l_min: okResult(l_min_val, `Controlled by ${controlling.name}`),
        controllingScale: controlling.name,
        maxCellSize: okResult(maxCell),
        cellResolutionRatio: okResult(cellRatio),
        resolutionGrade,
        cells_per_DW,
        dtheta_max_deg,
        dthetaScaleUsed,
        cellAspectRatio,
        cufft: {
            Nx: smoothX,
            Ny: smoothY,
            Nz: smoothZ,
            allSmooth,
        },
        ovfBinary4Bytes: okResult(ovfBytes, '3 components * 4-byte float32 * N_total payload'),
        fftPaddedGrid: { Nx: fftNx, Ny: fftNy, Nz: fftNz },
        N_fft: okResult(N_fft),
        vramEstimateBytes: okResult(
            vramBytes,
            `Coarse FP32 estimate with FFT grid (${fftNx}, ${fftNy}, ${fftNz})`,
        ),
        vramEstimateMB: okResult(vramMB),
        spiralWinding,
        warnings,
    };
}
