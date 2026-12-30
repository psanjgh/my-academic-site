/**
 * Thermal fluctuations (equipartition, Arrhenius barrier, Brown stochastic field RMS),
 * finite-temperature Callen-Callen power-law scaling piped through the core static engine,
 * Neel surface anisotropy, and local defect / strain domain-wall pinning modulation.
 */

import { E_CHARGE, K_BOLTZMANN, MU_0, resolveGammaLL } from './constants.ts';
import { computeCoreStatics } from './core.ts';
import {
    invalidResult,
    isFiniteNumber,
    isNonNegativeFinite,
    isPositiveFinite,
    naResult,
    normalizeZero,
    okResult,
    type CallenCallenInput,
    type CallenCallenOutput,
    type CoreStaticInput,
    type LocalDefectInput,
    type LocalDefectOutput,
    type QuantityResult,
    type RetentionStabilityRegime,
    type SingleDomainStabilityInput,
    type SingleDomainStabilityOutput,
    type SurfaceAnisotropyInput,
    type SurfaceAnisotropyOutput,
    type ThermalInput,
    type ThermalOutput,
} from './types.ts';

export const MUMAX3_THERMAL_SOLVER_NOTE =
    'Classic stochastic Langevin benchmarks in MuMax3 use fixed-step Heun (FixDt > 0 with SetSolver(2)), while upstream MuMax3 also supports adaptive thermal stepping (FixDt = 0) via per-step noise caching and sqrt(dt_old / dt_new) rejection rescaling (SetSolver(6) 6-stage Fehlberg recommended by Leliaert et al., AIP Adv. 7, 125010 (2017)); SetSolver(1) Euler is invalid at Temp > 0.';

const DBL_MIN_NORMAL = 2.2250738585072014e-308;

function safeSqrtRatio(a: number, b: number): number {
    const ratio = a / b;
    if (Number.isFinite(ratio) && (ratio >= DBL_MIN_NORMAL || a === 0)) {
        return Math.sqrt(ratio);
    }
    return Math.sqrt(a) / Math.sqrt(b);
}

/**
 * Computes thermal energy k_B*T, cell equipartition density, switching barrier E_b,
 * thermal stability factor Delta_th, and Brown stochastic field RMS B_th_rms.
 */
export function computeThermalFluctuations(input: ThermalInput): ThermalOutput {
    if (!isNonNegativeFinite(input.T)) {
        const reason = 'Temperature T must be a finite non-negative number (T >= 0 K)';
        const err = invalidResult(reason);
        return {
            valid: false,
            E_th_J: err,
            E_th_meV: err,
            e_th_grid: err,
            E_b_J: err,
            E_b_eV: err,
            Delta_th: err,
            B_th_rms: err,
            highNoiseWarning: false,
            solverNote: MUMAX3_THERMAL_SOLVER_NOTE,
            warnings: [reason],
        };
    }

    const warnings: string[] = [];
    const { T } = input;
    const eThJ = K_BOLTZMANN * T;
    const eThMeV =
        eThJ >= DBL_MIN_NORMAL || T === 0
            ? eThJ / (E_CHARGE * 1e-3)
            : T * (K_BOLTZMANN / (E_CHARGE * 1e-3));
    const E_th_J = okResult(eThJ);
    const E_th_meV = okResult(eThMeV);

    // 1. Classical grid equipartition energy density e_th_grid = k_B * T / V_cell
    let e_th_grid: QuantityResult;
    if (input.V_cell === undefined) {
        e_th_grid = naResult('Cell volume V_cell not provided');
    } else if (!isPositiveFinite(input.V_cell)) {
        e_th_grid = invalidResult('Cell volume V_cell must be finite and > 0');
    } else {
        const gridVal =
            eThJ >= DBL_MIN_NORMAL || T === 0
                ? eThJ / input.V_cell
                : (T / input.V_cell) * K_BOLTZMANN;
        e_th_grid = okResult(gridVal);
    }

    // 2. Energy barrier E_b = |K_eff| * V and thermal stability factor Delta_th = E_b / (k_B * T)
    const volForBarrier = input.V !== undefined ? input.V : input.V_cell;
    let E_b_J: QuantityResult;
    let E_b_eV: QuantityResult;
    let Delta_th: QuantityResult;

    if (input.K_eff !== undefined && !isFiniteNumber(input.K_eff)) {
        const r = invalidResult('K_eff must be a finite number');
        E_b_J = r;
        E_b_eV = r;
        Delta_th = r;
    } else if (input.V !== undefined && !isPositiveFinite(input.V)) {
        const r = invalidResult('Volume V must be finite and > 0');
        E_b_J = r;
        E_b_eV = r;
        Delta_th = r;
    } else if (input.K_eff === undefined) {
        const r = naResult('K_eff not provided');
        E_b_J = r;
        E_b_eV = r;
        Delta_th = r;
    } else if (volForBarrier === undefined) {
        const r = naResult('Volume V (or V_cell) not provided');
        E_b_J = r;
        E_b_eV = r;
        Delta_th = r;
    } else if (!isPositiveFinite(volForBarrier)) {
        const r = invalidResult('Volume V must be finite and > 0');
        E_b_J = r;
        E_b_eV = r;
        Delta_th = r;
    } else {
        const absKeff = Math.abs(input.K_eff);
        const ebVal = absKeff * volForBarrier;
        const ebEvVal =
            ebVal >= DBL_MIN_NORMAL || absKeff === 0
                ? ebVal / E_CHARGE
                : (absKeff / E_CHARGE) * volForBarrier;
        E_b_J = okResult(ebVal);
        E_b_eV = okResult(ebEvVal);
        if (T > 0) {
            let deltaThVal: number;
            if (absKeff === 0) {
                deltaThVal = 0;
            } else if (
                Number.isFinite(ebVal) &&
                ebVal >= DBL_MIN_NORMAL &&
                Number.isFinite(eThJ) &&
                eThJ >= DBL_MIN_NORMAL
            ) {
                deltaThVal = ebVal / eThJ;
            } else {
                const kOverT = absKeff / T;
                const vOverKb = volForBarrier / K_BOLTZMANN;
                deltaThVal =
                    Number.isFinite(kOverT) && Number.isFinite(vOverKb)
                        ? kOverT * vOverKb
                        : (absKeff / K_BOLTZMANN) * (volForBarrier / T);
            }
            Delta_th = okResult(deltaThVal);
        } else {
            Delta_th = naResult('T === 0 (thermal stability factor Delta_th requires T > 0 K)');
        }
    }

    // 3. Brown stochastic thermal field RMS: B_th_rms = sqrt(2 * alpha * k_B * T / (gammaLL * M_s * V_cell * dt))
    let B_th_rms: QuantityResult;
    let highNoiseWarning = false;

    const gammaRes = resolveGammaLL(input.gamma);
    if (gammaRes.status !== 'ok' || gammaRes.value === null) {
        B_th_rms = invalidResult(gammaRes.reason ?? 'Invalid gyromagnetic ratio configuration');
    } else if (input.V_cell !== undefined && !isPositiveFinite(input.V_cell)) {
        B_th_rms = invalidResult('V_cell must be finite and > 0');
    } else if (input.dt !== undefined && !isPositiveFinite(input.dt)) {
        B_th_rms = invalidResult('Integration time step dt must be finite and > 0');
    } else if (input.M_s !== undefined && !isPositiveFinite(input.M_s)) {
        B_th_rms = invalidResult('M_s must be finite and > 0');
    } else if (input.alpha !== undefined && !isNonNegativeFinite(input.alpha)) {
        B_th_rms = invalidResult('Gilbert damping alpha must be finite and >= 0');
    } else if (T === 0) {
        B_th_rms = naResult('T === 0 (deterministic zero-temperature limit; Brown field requires T > 0 K)');
    } else if (
        input.V_cell === undefined ||
        input.dt === undefined ||
        input.M_s === undefined ||
        input.alpha === undefined
    ) {
        B_th_rms = naResult('V_cell, dt, M_s, and alpha are all required to evaluate Brown stochastic field RMS');
    } else {
        const gammaLL = gammaRes.value;
        const numer = 2 * input.alpha * eThJ;
        const denom = gammaLL * input.M_s * input.V_cell * input.dt;
        let radicand: number;
        if (input.alpha === 0) {
            radicand = 0;
        } else if (
            Number.isFinite(numer) &&
            numer >= DBL_MIN_NORMAL &&
            Number.isFinite(denom) &&
            denom >= DBL_MIN_NORMAL
        ) {
            radicand = numer / denom;
        } else {
            const eThOverV =
                Number.isFinite(eThJ) && eThJ >= DBL_MIN_NORMAL
                    ? eThJ / input.V_cell
                    : (T / input.V_cell) * K_BOLTZMANN;
            const tOverDt = T / input.dt;
            radicand = Number.isFinite(eThOverV)
                ? ((2 / gammaLL) * (input.alpha / input.M_s) * eThOverV) / input.dt
                : ((2 * K_BOLTZMANN) / gammaLL) * (input.alpha / input.M_s) * (tOverDt / input.V_cell);
        }
        const bThVal = Math.sqrt(radicand);
        B_th_rms = okResult(bThVal, MUMAX3_THERMAL_SOLVER_NOTE);

        if (B_th_rms.status === 'ok') {
            const gammaBth = gammaLL * bThVal;
            const singleStepAngleRad = Number.isFinite(gammaBth)
                ? gammaBth * input.dt
                : (gammaLL * input.dt) * bThVal;
            const bSat = MU_0 * input.M_s;
            if (singleStepAngleRad > 0.05 || bThVal > 0.1 * bSat) {
                highNoiseWarning = true;
                warnings.push(
                    `High stochastic thermal noise amplitude: B_th_rms = ${bThVal.toFixed(4)} T (single-step precession jump ${(singleStepAngleRad * (180 / Math.PI)).toFixed(2)} deg); verify FixDt stability and cell-size UV cutoff.`,
                );
            }
        }
    }

    const anyInvalid =
        E_th_J.status === 'invalid' ||
        E_th_meV.status === 'invalid' ||
        e_th_grid.status === 'invalid' ||
        E_b_J.status === 'invalid' ||
        E_b_eV.status === 'invalid' ||
        Delta_th.status === 'invalid' ||
        B_th_rms.status === 'invalid';

    return {
        valid: !anyInvalid,
        E_th_J,
        E_th_meV,
        e_th_grid,
        E_b_J,
        E_b_eV,
        Delta_th,
        B_th_rms,
        highNoiseWarning,
        solverNote: MUMAX3_THERMAL_SOLVER_NOTE,
        warnings,
    };
}

/**
 * Applies Callen-Callen power-law temperature rescaling for reduced magnetization
 * m = M_s(T) / M_s0 in (0, 1] with configurable exponents (pA = 2, pK = 3, pD = 2 default),
 * piping the rescaled parameters directly through computeCoreStatics.
 */
export function computeCallenCallenScaling(input: CallenCallenInput): CallenCallenOutput {
    const pA = input.pA ?? 2;
    const pK = input.pK ?? 3;
    const pD = input.pD ?? 2;
    const exponentsFinite = isFiniteNumber(pA) && isFiniteNumber(pK) && isFiniteNumber(pD);
    const cleanExponents = exponentsFinite
        ? {
              pA: normalizeZero(pA),
              pK: normalizeZero(pK),
              pD: normalizeZero(pD),
          }
        : null;

    if (
        !isFiniteNumber(input.m) ||
        input.m <= 0 ||
        input.m > 1 ||
        cleanExponents === null
    ) {
        const reason =
            'Reduced magnetization m must lie strictly in (0, 1] and scaling exponents (pA, pK, pD) must be finite numbers';
        const err = invalidResult(reason);
        const invalidStatics = computeCoreStatics({
            M_s: -1,
            A_ex: -1,
            K_u1: 0,
        });
        return {
            valid: false,
            m: err,
            exponents: cleanExponents,
            M_s_T: err,
            A_ex_T: err,
            K_u1_T: err,
            D_T: err,
            statics: invalidStatics,
        };
    }

    const baseStatics = computeCoreStatics(input.reference);
    if (!baseStatics.valid || baseStatics.D_abs.value === null) {
        const reason = 'Reference T = 0 core static parameters are invalid';
        const err = invalidResult(reason);
        return {
            valid: false,
            m: okResult(input.m),
            exponents: cleanExponents,
            M_s_T: err,
            A_ex_T: err,
            K_u1_T: err,
            D_T: err,
            statics: baseStatics,
        };
    }

    const { m, reference } = input;
    const scaleA = Math.pow(m, cleanExponents.pA);
    const scaleK = Math.pow(m, cleanExponents.pK);
    const scaleD = Math.pow(m, cleanExponents.pD);

    if (!Number.isFinite(scaleA) || !Number.isFinite(scaleK) || !Number.isFinite(scaleD)) {
        const reason =
            'Callen-Callen power-law scaling factor m^p overflowed IEEE-754 double precision';
        const err = invalidResult(reason);
        const invalidStatics = computeCoreStatics({
            M_s: -1,
            A_ex: -1,
            K_u1: 0,
        });
        return {
            valid: false,
            m: okResult(m),
            exponents: cleanExponents,
            M_s_T: err,
            A_ex_T: err,
            K_u1_T: err,
            D_T: err,
            statics: invalidStatics,
        };
    }

    const msT = reference.M_s * m;
    const aexT = reference.A_ex * scaleA;
    const ku1T = reference.K_u1 * scaleK;

    const rescaledInput: CoreStaticInput = {
        ...reference,
        M_s: msT,
        A_ex: aexT,
        K_u1: ku1T,
    };

    let dSignedOrMagT: number;
    let dComponentsFinite = true;
    if (reference.D !== undefined) {
        dSignedOrMagT = reference.D * scaleD;
        rescaledInput.D = dSignedOrMagT;
    } else {
        const rawDInd = reference.D_ind ?? 0;
        const rawDBulk = reference.D_bulk ?? 0;
        const dIndT = rawDInd * scaleD;
        const dBulkT = rawDBulk * scaleD;
        dComponentsFinite = Number.isFinite(dIndT) && Number.isFinite(dBulkT);
        rescaledInput.D_ind = dIndT;
        rescaledInput.D_bulk = dBulkT;
        if (rawDBulk === 0) {
            dSignedOrMagT = dIndT;
        } else if (rawDInd === 0) {
            dSignedOrMagT = dBulkT;
        } else {
            dSignedOrMagT = Math.hypot(dIndT, dBulkT);
        }
    }

    if (
        !isPositiveFinite(msT) ||
        !isPositiveFinite(aexT) ||
        !Number.isFinite(ku1T) ||
        !dComponentsFinite ||
        !Number.isFinite(dSignedOrMagT)
    ) {
        const reason =
            'Callen-Callen temperature-rescaled parameters overflowed or underflowed IEEE-754 double precision';
        const err = invalidResult(reason);
        const invalidStatics = computeCoreStatics({
            M_s: -1,
            A_ex: -1,
            K_u1: 0,
        });
        return {
            valid: false,
            m: okResult(m),
            exponents: cleanExponents,
            M_s_T: err,
            A_ex_T: err,
            K_u1_T: err,
            D_T: err,
            statics: invalidStatics,
        };
    }

    const rescaledStatics = computeCoreStatics(rescaledInput);
    if (!rescaledStatics.valid) {
        const reason =
            'Rescaled finite-temperature static quantities overflowed or underflowed IEEE-754 double precision';
        const err = invalidResult(reason);
        return {
            valid: false,
            m: okResult(m),
            exponents: cleanExponents,
            M_s_T: err,
            A_ex_T: err,
            K_u1_T: err,
            D_T: err,
            statics: rescaledStatics,
        };
    }

    return {
        valid: true,
        m: okResult(m),
        exponents: cleanExponents,
        M_s_T: okResult(msT),
        A_ex_T: okResult(aexT),
        K_u1_T: okResult(ku1T),
        D_T: okResult(dSignedOrMagT),
        statics: rescaledStatics,
    };
}

function buildInvalidSurfaceOutput(reason: string): SurfaceAnisotropyOutput {
    const err = invalidResult(reason);
    return {
        valid: false,
        K_eff_surf: err,
        K_eff_net_thinFilm: err,
        t_SRT: err,
    };
}

/**
 * Evaluates phenomenological Neel surface anisotropy:
 * K_eff_surf(t) = K_v + (n_surf * K_s) / t, with n_surf in {1, 2}.
 */
export function computeSurfaceAnisotropy(
    input: SurfaceAnisotropyInput,
): SurfaceAnisotropyOutput {
    const nSurf = input.n_surf ?? 1;
    if (
        !isFiniteNumber(input.K_v) ||
        !isFiniteNumber(input.K_s) ||
        !isPositiveFinite(input.t) ||
        (nSurf !== 1 && nSurf !== 2) ||
        (input.M_s !== undefined && !isPositiveFinite(input.M_s))
    ) {
        return buildInvalidSurfaceOutput(
            'Finite K_v and K_s, thickness t > 0, n_surf in {1, 2}, and M_s > 0 (if provided) are required',
        );
    }

    const surfTerm = Number.isFinite(nSurf * input.K_s)
        ? (nSurf * input.K_s) / input.t
        : nSurf * (input.K_s / input.t);
    const kSurfVal = input.K_v + surfTerm;
    if (!Number.isFinite(kSurfVal)) {
        return buildInvalidSurfaceOutput(
            'Surface anisotropy K_eff_surf(t) overflowed IEEE-754 double precision',
        );
    }

    let K_eff_net_thinFilm: QuantityResult;
    let t_SRT: QuantityResult;

    if (input.M_s !== undefined) {
        const mu0Ms2 = MU_0 * input.M_s * input.M_s;
        if (!isPositiveFinite(mu0Ms2)) {
            return buildInvalidSurfaceOutput(
                'Magnetostatic energy density mu_0 * M_s^2 overflowed or underflowed IEEE-754 double precision',
            );
        }
        const kD = 0.5 * mu0Ms2;
        const kNetVal = kSurfVal - kD;
        if (!Number.isFinite(kNetVal)) {
            return buildInvalidSurfaceOutput(
                'Net thin-film anisotropy K_eff_net overflowed IEEE-754 double precision',
            );
        }
        K_eff_net_thinFilm = okResult(kNetVal);

        // Crossover where K_v + n_surf * K_s / t_SRT = K_d => t_SRT = n_surf * K_s / (K_d - K_v)
        const denom = kD - input.K_v;
        if (!Number.isFinite(denom)) {
            return buildInvalidSurfaceOutput(
                'Spin-reorientation denominator (K_d - K_v) overflowed IEEE-754 double precision',
            );
        }
        if (denom === 0 || input.K_s === 0 || Math.sign(input.K_s) !== Math.sign(denom)) {
            t_SRT = naResult('No positive spin-reorientation crossover thickness for given K_v, K_s, and M_s');
        } else {
            const tSrtVal = Number.isFinite(nSurf * input.K_s)
                ? (nSurf * input.K_s) / denom
                : nSurf * (input.K_s / denom);
            if (!isPositiveFinite(tSrtVal)) {
                return buildInvalidSurfaceOutput(
                    'Spin-reorientation thickness t_SRT overflowed or underflowed IEEE-754 double precision',
                );
            }
            t_SRT = okResult(tSrtVal);
        }
    } else {
        K_eff_net_thinFilm = naResult('M_s not provided');
        t_SRT = naResult('M_s not provided');
    }

    return {
        valid: true,
        K_eff_surf: okResult(kSurfVal),
        K_eff_net_thinFilm,
        t_SRT,
    };
}

function buildInvalidLocalDefectOutput(reason: string): LocalDefectOutput {
    const err = invalidResult(reason);
    return {
        valid: false,
        A_loc: err,
        K_loc: err,
        K_eff_loc: err,
        D_loc: err,
        sigma_DW_base: err,
        sigma_DW_loc: err,
        Delta_sigma_DW: err,
        d_crit_2dw: err,
    };
}

/**
 * Computes local defect / strain modulation of domain-wall surface energy sigma_DW_loc,
 * pinning step Delta_sigma_DW = sigma_DW_loc - sigma_DW (vanishing identically at
 * beta_K = beta_D = scale_A = 1), and double-wall nucleation critical width
 * d_crit_2dw = 2 * pi * sqrt(A_loc / K_eff_loc) (= 2 * delta_DW_loc).
 */
export function computeLocalDefectModulation(
    input: LocalDefectInput,
): LocalDefectOutput {
    const betaK = input.beta_K ?? 1;
    const betaD = input.beta_D ?? 1;
    const scaleA = input.scale_A ?? 1;

    const baseStatics = computeCoreStatics(input.baseline);
    if (
        !baseStatics.valid ||
        baseStatics.D_abs.value === null ||
        baseStatics.K_d.value === null ||
        baseStatics.demag.dN.value === null ||
        !isFiniteNumber(betaK) ||
        !isFiniteNumber(betaD) ||
        !isPositiveFinite(scaleA)
    ) {
        return buildInvalidLocalDefectOutput(
            'Valid baseline static parameters, finite beta_K and beta_D, and positive exchange scale_A > 0 are required',
        );
    }

    const aLoc = scaleA * input.baseline.A_ex;
    const kLoc = betaK * input.baseline.K_u1;
    const rawDInd = input.baseline.D_ind ?? 0;
    const rawDBulk = input.baseline.D_bulk ?? 0;
    const baseSignedOrMagD =
        input.baseline.D !== undefined
            ? input.baseline.D
            : rawDBulk === 0
              ? rawDInd
              : rawDInd === 0
                ? rawDBulk
                : baseStatics.D_abs.value;
    const dLoc = betaD * baseSignedOrMagD;
    const dLocAbs = Math.abs(betaD) * baseStatics.D_abs.value;

    if (
        !isPositiveFinite(aLoc) ||
        !Number.isFinite(kLoc) ||
        !Number.isFinite(dLoc) ||
        !Number.isFinite(dLocAbs)
    ) {
        return buildInvalidLocalDefectOutput(
            'Local modulated exchange, anisotropy, or DMI parameters overflowed or underflowed IEEE-754 double precision',
        );
    }

    const kEffLoc = kLoc - baseStatics.demag.dN.value * baseStatics.K_d.value;
    if (!Number.isFinite(kEffLoc)) {
        return buildInvalidLocalDefectOutput(
            'Local effective anisotropy K_eff_loc overflowed IEEE-754 double precision',
        );
    }

    let sigma_DW_loc: QuantityResult;
    let Delta_sigma_DW: QuantityResult;

    if (kEffLoc > 0) {
        // Factor sqrt(aLoc) * sqrt(kEffLoc) consistently with computeCoreStatics
        const sigmaLocVal = 4 * (Math.sqrt(aLoc) * Math.sqrt(kEffLoc)) - Math.PI * dLocAbs;
        sigma_DW_loc = okResult(sigmaLocVal);
        if (baseStatics.sigma_DW.status === 'ok' && baseStatics.sigma_DW.value !== null) {
            Delta_sigma_DW = okResult(sigmaLocVal - baseStatics.sigma_DW.value);
        } else {
            Delta_sigma_DW = naResult(
                'Baseline region is in-plane (K_eff <= 0); baseline sigma_DW is not defined',
            );
        }
    } else {
        sigma_DW_loc = naResult('Local modulated region is in-plane (K_eff_loc <= 0)');
        Delta_sigma_DW = naResult('Local modulated region is in-plane (K_eff_loc <= 0)');
    }

    const d_crit_2dw: QuantityResult =
        kEffLoc > 0
            ? okResult(2 * Math.PI * safeSqrtRatio(aLoc, kEffLoc))
            : naResult(
                  'K_eff_loc <= 0 (local region is in-plane; double-wall nucleation threshold requires K_eff_loc > 0)',
              );

    if (
        sigma_DW_loc.status === 'invalid' ||
        Delta_sigma_DW.status === 'invalid' ||
        d_crit_2dw.status === 'invalid'
    ) {
        return buildInvalidLocalDefectOutput(
            'Derived local domain-wall energy or nucleation threshold overflowed IEEE-754 double precision',
        );
    }

    return {
        valid: true,
        A_loc: okResult(aLoc),
        K_loc: okResult(kLoc),
        K_eff_loc: okResult(kEffLoc),
        D_loc: okResult(dLoc),
        sigma_DW_base: baseStatics.sigma_DW,
        sigma_DW_loc,
        Delta_sigma_DW,
        d_crit_2dw,
    };
}

const JULIAN_YEAR_SECONDS = 31_557_600; // 365.25 * 86,400 s
const TEN_YEARS_SECONDS = 10 * JULIAN_YEAR_SECONDS;
const FLOAT64_MAX_LN = 709.782712893384;

/**
 * Evaluates coherent single-domain macrospin thermal stability factor
 * Delta = K_eff * V / (k_B * T) and Neel-Arrhenius retention lifetime
 * tau = tau_0 * exp(Delta) (default tau_0 = 1 ns) against the 10-year non-volatile
 * storage criterion (Delta ~ 40-60), cleanly guarding K_eff <= 0, T === 0 K, and
 * astronomic exp(Delta) float64 overflow via exact log10(tau).
 */
export function computeSingleDomainThermalStability(
    input: SingleDomainStabilityInput,
): SingleDomainStabilityOutput {
    const tau0 = input.tau_0 ?? 1e-9;
    if (
        !isFiniteNumber(input.K_eff) ||
        !isPositiveFinite(input.V) ||
        !isNonNegativeFinite(input.T) ||
        !isPositiveFinite(tau0)
    ) {
        const reason = 'Finite K_eff, volume V > 0, temperature T >= 0 K, and attempt time tau_0 > 0 are required';
        const err = invalidResult(reason);
        return {
            valid: false,
            E_b_J: err,
            E_b_eV: err,
            Delta: err,
            tau_s: err,
            log10_tau_s: err,
            log10_tau_years: err,
            Delta_10yr_criterion: err,
            regime: 'invalid',
        };
    }

    const delta10yr = Math.max(0, Math.log(TEN_YEARS_SECONDS) - Math.log(tau0));
    const Delta_10yr_criterion = okResult(normalizeZero(delta10yr));

    if (input.K_eff <= 0) {
        const na = naResult(
            'K_eff <= 0 (no perpendicular uniaxial energy barrier; coherent OOP retention requires K_eff > 0)',
        );
        return {
            valid: true,
            E_b_J: na,
            E_b_eV: na,
            Delta: na,
            tau_s: na,
            log10_tau_s: na,
            log10_tau_years: na,
            Delta_10yr_criterion,
            regime: 'unstable-keff',
        };
    }

    const ebJ = input.K_eff * input.V;
    const ebEv =
        ebJ >= DBL_MIN_NORMAL ? ebJ / E_CHARGE : (input.K_eff / E_CHARGE) * input.V;
    if (!Number.isFinite(ebJ) || !Number.isFinite(ebEv)) {
        const reason = 'Macrospin energy barrier E_b = K_eff * V overflowed IEEE-754 double precision';
        const err = invalidResult(reason);
        return {
            valid: false,
            E_b_J: err,
            E_b_eV: err,
            Delta: err,
            tau_s: err,
            log10_tau_s: err,
            log10_tau_years: err,
            Delta_10yr_criterion: err,
            regime: 'invalid',
        };
    }

    if (input.T === 0) {
        const naZeroT = naResult(
            'T === 0 K (deterministic zero-temperature limit; thermal barrier ratio Delta = E_b / (k_B T) diverges as T -> 0+)',
        );
        return {
            valid: true,
            E_b_J: okResult(normalizeZero(ebJ)),
            E_b_eV: okResult(normalizeZero(ebEv)),
            Delta: naZeroT,
            tau_s: naZeroT,
            log10_tau_s: naZeroT,
            log10_tau_years: naZeroT,
            Delta_10yr_criterion,
            regime: 'zero-temperature',
        };
    }

    const eThJ = K_BOLTZMANN * input.T;
    let deltaVal: number;
    if (ebJ >= DBL_MIN_NORMAL && Number.isFinite(eThJ) && eThJ >= DBL_MIN_NORMAL) {
        deltaVal = ebJ / eThJ;
    } else {
        const kOverT = input.K_eff / input.T;
        const vOverKb = input.V / K_BOLTZMANN;
        deltaVal =
            Number.isFinite(kOverT) && Number.isFinite(vOverKb)
                ? kOverT * vOverKb
                : (input.K_eff / K_BOLTZMANN) * (input.V / input.T);
    }

    if (!Number.isFinite(deltaVal) || deltaVal < 0) {
        const reason = 'Thermal stability factor Delta overflowed IEEE-754 double precision';
        const err = invalidResult(reason);
        return {
            valid: false,
            E_b_J: err,
            E_b_eV: err,
            Delta: err,
            tau_s: err,
            log10_tau_s: err,
            log10_tau_years: err,
            Delta_10yr_criterion: err,
            regime: 'invalid',
        };
    }

    const log10TauS = Math.log10(tau0) + deltaVal / Math.LN10;
    const log10TauYears = log10TauS - Math.log10(JULIAN_YEAR_SECONDS);
    if (!Number.isFinite(log10TauS) || !Number.isFinite(log10TauYears)) {
        const reason = 'log10(tau) overflowed IEEE-754 double precision';
        const err = invalidResult(reason);
        return {
            valid: false,
            E_b_J: err,
            E_b_eV: err,
            Delta: err,
            tau_s: err,
            log10_tau_s: err,
            log10_tau_years: err,
            Delta_10yr_criterion: err,
            regime: 'invalid',
        };
    }

    const lnTauS = Math.log(tau0) + deltaVal;
    const tau_s: QuantityResult =
        lnTauS <= FLOAT64_MAX_LN
            ? okResult(normalizeZero(Math.exp(lnTauS)))
            : naResult(
                  'Retention lifetime tau exceeds IEEE-754 float64 ceiling (> 1.8e308 s); refer to exact log10(tau)',
              );

    let regime: RetentionStabilityRegime;
    if (deltaVal >= Math.max(40, delta10yr)) {
        regime = 'non-volatile-10yr';
    } else if (deltaVal >= 25) {
        regime = 'intermediate-retention';
    } else {
        regime = 'superparamagnetic';
    }

    return {
        valid: true,
        E_b_J: okResult(normalizeZero(ebJ)),
        E_b_eV: okResult(normalizeZero(ebEv)),
        Delta: okResult(normalizeZero(deltaVal)),
        tau_s,
        log10_tau_s: okResult(normalizeZero(log10TauS)),
        log10_tau_years: okResult(normalizeZero(log10TauYears)),
        Delta_10yr_criterion,
        regime,
    };
}
