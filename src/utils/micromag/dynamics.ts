/**
 * Magnetization dynamics, Kittel ferromagnetic resonance (FMR), Lorentzian FWHM vs.
 * derivative peak-to-peak linewidth, spin-wave stiffness, 1D domain-wall mobility,
 * and broadband sinc-pulse FFT spectroscopy diagnostics.
 */

import { E_CHARGE, HBAR, resolveGammaLL } from './constants.ts';
import { computeCoreStatics, IN_PLANE_PMA_NA_REASON } from './core.ts';
import {
    invalidResult,
    isFiniteNumber,
    isNonNegativeFinite,
    isPositiveFinite,
    isPositiveInteger,
    naResult,
    normalizeZero,
    okResult,
    type DynamicsInput,
    type DynamicsOutput,
    type ExchangeCflInput,
    type ExchangeCflOutput,
    type FftWindowInput,
    type FftWindowOutput,
    type QuantityResult,
    type Vector3Tuple,
} from './types.ts';

const DBL_MIN_NORMAL = 2.2250738585072014e-308;

function buildInvalidDynamicsOutput(reason: string): DynamicsOutput {
    const err = invalidResult(reason);
    return {
        valid: false,
        gammaLL: err,
        B_s: err,
        B_K: err,
        B_Keff: err,
        f_FMR_OOP: err,
        f_FMR_IP: err,
        f_FMR_ellipsoid: err,
        Delta_B_FWHM: err,
        Delta_B_pp: err,
        B_ref: err,
        T_Larmor: err,
        tau_rel: err,
        D_sw: err,
        D_sw_E_SI: err,
        D_sw_meV_A2: err,
        mu_DW: err,
    };
}

/**
 * Computes analytical FMR frequencies, linewidths, relaxation timescales,
 * spin-wave stiffness, and steady-state 1D domain-wall mobility in SI base units.
 */
export function computeDynamics(input: DynamicsInput): DynamicsOutput {
    if (!isPositiveFinite(input.M_s)) {
        return buildInvalidDynamicsOutput('M_s must be finite and > 0');
    }
    if (!isPositiveFinite(input.A_ex)) {
        return buildInvalidDynamicsOutput('A_ex must be finite and > 0');
    }
    if (!isFiniteNumber(input.K_u1)) {
        return buildInvalidDynamicsOutput('K_u1 must be a finite number');
    }
    if (!isFiniteNumber(input.B_ext)) {
        return buildInvalidDynamicsOutput('B_ext must be a finite number');
    }
    if (!isNonNegativeFinite(input.alpha)) {
        return buildInvalidDynamicsOutput('Gilbert damping alpha must be finite and >= 0');
    }

    const deltaB0 = input.Delta_B0 ?? 0;
    if (!isNonNegativeFinite(deltaB0)) {
        return buildInvalidDynamicsOutput('Inhomogeneous broadening Delta_B0 must be finite and >= 0');
    }

    const geometry = input.geometry ?? 'OOP';
    if (geometry !== 'OOP' && geometry !== 'IP' && geometry !== 'ellipsoid') {
        return buildInvalidDynamicsOutput(`Unsupported FMR geometry: ${String(geometry)}`);
    }

    if (input.ellipsoidDemag !== undefined) {
        const { Nx, Ny, Nz } = input.ellipsoidDemag;
        if (!isNonNegativeFinite(Nx) || !isNonNegativeFinite(Ny) || !isNonNegativeFinite(Nz)) {
            return buildInvalidDynamicsOutput(
                'Ellipsoid demagnetizing factors Nx, Ny, Nz must be finite and >= 0',
            );
        }
        const traceEllip = Nx + Ny + Nz;
        if (!Number.isFinite(traceEllip) || Math.abs(traceEllip - 1) > 0.05) {
            return buildInvalidDynamicsOutput(
                'Ellipsoid SI demagnetizing factors must satisfy trace Nx + Ny + Nz = 1 (within 0.05 rounding tolerance; convert CGS 4*pi*N by dividing by 4*pi)',
            );
        }
    }

    if (input.linewidthFreqHz !== undefined && !isNonNegativeFinite(input.linewidthFreqHz)) {
        return buildInvalidDynamicsOutput('Explicit linewidthFreqHz must be finite and >= 0');
    }

    if (input.B_ref !== undefined && !isPositiveFinite(input.B_ref)) {
        return buildInvalidDynamicsOutput('Explicit B_ref must be finite and > 0');
    }

    const gammaRes = resolveGammaLL(input.gamma);
    if (gammaRes.status !== 'ok' || gammaRes.value === null) {
        return buildInvalidDynamicsOutput(gammaRes.reason ?? 'Invalid gyromagnetic ratio configuration');
    }
    const gammaLL = gammaRes.value;

    const statics = computeCoreStatics({
        M_s: input.M_s,
        A_ex: input.A_ex,
        K_u1: input.K_u1,
        alpha: input.alpha,
        demagMode: input.demagMode ?? 'thin-film',
        dimensions: input.dimensions,
    });
    if (
        !statics.valid ||
        statics.B_s.value === null ||
        statics.B_K.value === null ||
        statics.B_Keff.value === null
    ) {
        return buildInvalidDynamicsOutput('Failed to resolve static anisotropy and demagnetizing fields');
    }

    const B_s = statics.B_s.value;
    const B_K = statics.B_K.value;
    const B_Keff = statics.B_Keff.value;
    const { B_ext, alpha, M_s, A_ex } = input;
    const gammaOver2Pi = gammaLL / (2 * Math.PI);

    // 1. Kittel FMR (OOP saturated, gated strictly on B_ext + B_Keff > 0)
    const oopStiffness = B_ext + B_Keff;
    if (!Number.isFinite(oopStiffness)) {
        return buildInvalidDynamicsOutput(
            'OOP effective stiffness field B_ext + B_Keff overflowed IEEE-754 double precision',
        );
    }
    const f_FMR_OOP: QuantityResult =
        oopStiffness > 0
            ? okResult(gammaOver2Pi * oopStiffness)
            : naResult('Unsaturated OOP regime (requires B_ext + B_Keff > 0)');

    // 2. Kittel FMR (IP saturated, gated strictly on B_ext > max(0, B_Keff))
    const ipThreshold = Math.max(0, B_Keff);
    let f_FMR_IP: QuantityResult;
    if (B_ext > ipThreshold) {
        const ipDiff = B_ext - B_Keff;
        if (!Number.isFinite(ipDiff)) {
            return buildInvalidDynamicsOutput(
                'IP effective stiffness field B_ext - B_Keff overflowed IEEE-754 double precision',
            );
        }
        // Factor sqrt(B_ext) * sqrt(B_ext - B_Keff) to prevent intermediate float64 product overflow
        f_FMR_IP = okResult(gammaOver2Pi * (Math.sqrt(B_ext) * Math.sqrt(ipDiff)));
    } else {
        f_FMR_IP = naResult('Unsaturated IP regime (requires B_ext > max(0, B_Keff))');
    }

    // 3. Generalized ellipsoid Kittel frequency saturated along +z
    let f_FMR_ellipsoid: QuantityResult;
    let ellipFactors: { Nx: number; Ny: number; Nz: number } | null = null;
    if (input.ellipsoidDemag !== undefined) {
        ellipFactors = input.ellipsoidDemag;
    } else if (
        input.demagMode === 'aharoni-prism' &&
        statics.demag.Nx.value !== null &&
        statics.demag.Ny.value !== null &&
        statics.demag.Nz.value !== null
    ) {
        ellipFactors = {
            Nx: statics.demag.Nx.value,
            Ny: statics.demag.Ny.value,
            Nz: statics.demag.Nz.value,
        };
    }

    if (ellipFactors !== null) {
        const stiffY = B_ext + B_K + (ellipFactors.Ny - ellipFactors.Nz) * B_s;
        const stiffX = B_ext + B_K + (ellipFactors.Nx - ellipFactors.Nz) * B_s;
        if (!Number.isFinite(stiffX) || !Number.isFinite(stiffY)) {
            return buildInvalidDynamicsOutput(
                'Ellipsoid transverse stiffness fields overflowed IEEE-754 double precision',
            );
        }
        // Both transverse restoring stiffnesses must be > 0; if both are < 0 their product
        // would be positive even though +z is an unstable energy maximum.
        if (stiffX > 0 && stiffY > 0) {
            f_FMR_ellipsoid = okResult(gammaOver2Pi * (Math.sqrt(stiffY) * Math.sqrt(stiffX)));
        } else {
            f_FMR_ellipsoid = naResult(
                'Unsaturated / unstable +z ellipsoid equilibrium (requires both transverse stiffness fields > 0)',
            );
        }
    } else {
        f_FMR_ellipsoid = naResult('Ellipsoid demagnetizing factors (Nx, Ny, Nz) not supplied');
    }

    // 4. Linewidth: FWHM vs Lorentzian derivative peak-to-peak (Delta_B_pp = Delta_B_FWHM / sqrt(3))
    let activeFreqRes: QuantityResult;
    if (input.linewidthFreqHz !== undefined) {
        activeFreqRes = okResult(input.linewidthFreqHz);
    } else if (geometry === 'IP') {
        activeFreqRes = f_FMR_IP;
    } else if (geometry === 'ellipsoid') {
        activeFreqRes = f_FMR_ellipsoid;
    } else {
        activeFreqRes = f_FMR_OOP;
    }

    let Delta_B_FWHM: QuantityResult;
    let Delta_B_pp: QuantityResult;
    if (activeFreqRes.status === 'ok' && activeFreqRes.value !== null) {
        const rawLwNumer = 4 * Math.PI * alpha * activeFreqRes.value;
        const gilbertLw =
            alpha === 0 || activeFreqRes.value === 0
                ? 0
                : Number.isFinite(rawLwNumer) && rawLwNumer >= DBL_MIN_NORMAL
                  ? rawLwNumer / gammaLL
                  : 4 * Math.PI * alpha * (activeFreqRes.value / gammaLL);
        const fwhm = deltaB0 + gilbertLw;
        Delta_B_FWHM = okResult(fwhm);
        Delta_B_pp = okResult(fwhm / Math.sqrt(3));
    } else if (activeFreqRes.status === 'invalid') {
        return buildInvalidDynamicsOutput(
            activeFreqRes.reason ?? 'Active FMR frequency overflowed IEEE-754 double precision',
        );
    } else {
        const reason = `Linewidth unavailable: ${activeFreqRes.reason ?? 'no valid FMR resonance frequency'}`;
        Delta_B_FWHM = naResult(reason);
        Delta_B_pp = naResult(reason);
    }

    // 5. Reference field B_ref, Larmor period T_Larmor, and Gilbert relaxation time tau_rel
    const bRefFromFreq = (f: number): number =>
        Number.isFinite(2 * Math.PI * f) ? (2 * Math.PI * f) / gammaLL : 2 * Math.PI * (f / gammaLL);

    let B_ref: QuantityResult;
    if (input.B_ref !== undefined) {
        B_ref = okResult(input.B_ref, 'Explicit user-provided B_ref');
    } else if (geometry === 'IP') {
        B_ref =
            f_FMR_IP.status === 'ok' && f_FMR_IP.value !== null && f_FMR_IP.value > 0
                ? okResult(bRefFromFreq(f_FMR_IP.value), 'Resolved from 2*pi*f_FMR_IP / gammaLL')
                : naResult('Cannot resolve IP B_ref: f_FMR_IP is unavailable');
    } else if (geometry === 'ellipsoid') {
        B_ref =
            f_FMR_ellipsoid.status === 'ok' && f_FMR_ellipsoid.value !== null && f_FMR_ellipsoid.value > 0
                ? okResult(
                      bRefFromFreq(f_FMR_ellipsoid.value),
                      'Resolved from 2*pi*f_FMR_ellipsoid / gammaLL',
                  )
                : naResult('Cannot resolve ellipsoid B_ref: f_FMR_ellipsoid is unavailable');
    } else {
        const absOop = Math.abs(oopStiffness);
        B_ref =
            absOop > 0
                ? okResult(absOop, 'Resolved from |B_ext + B_Keff| (OOP)')
                : naResult('B_ext + B_Keff === 0 (zero net OOP effective field)');
    }

    let T_Larmor: QuantityResult;
    let tau_rel: QuantityResult;
    if (B_ref.status === 'ok' && B_ref.value !== null) {
        const omegaLarmor = gammaLL * B_ref.value;
        const tLarmorVal = Number.isFinite(omegaLarmor)
            ? (2 * Math.PI) / omegaLarmor
            : (2 * Math.PI) / B_ref.value / gammaLL;
        T_Larmor = okResult(tLarmorVal);
        if (alpha > 0) {
            const denomTau = alpha * gammaLL * B_ref.value;
            const tauVal = isPositiveFinite(denomTau)
                ? 1 / denomTau
                : 1 / B_ref.value / (alpha * gammaLL);
            tau_rel = okResult(tauVal);
        } else {
            tau_rel = naResult('alpha === 0 (zero damping; infinite Gilbert relaxation time)');
        }
    } else if (B_ref.status === 'invalid') {
        return buildInvalidDynamicsOutput(
            B_ref.reason ?? 'Reference field B_ref overflowed IEEE-754 double precision',
        );
    } else {
        const reason = B_ref.reason ?? 'B_ref unavailable';
        T_Larmor = naResult(reason);
        tau_rel = naResult(reason);
    }

    // 6. Spin-wave stiffness D_sw [rad*m^2/s] and energy form D_sw_E = hbar * D_sw [J*m^2] -> [meV*A^2]
    // Dimensional check: [gammaLL]*[A_ex]/[M_s] = [rad/(s*T)]*[J/m]/[A/m] = [rad*m^2/s] (since 1 J = 1 A*T*m^2);
    // multiplying by hbar [J*s/rad] cancels rad and s identically to give [J*m^2], and 1 J*m^2 = (1e23 / e) meV*A^2.
    const dSwNumer = 2 * gammaLL * A_ex;
    const dSwVal =
        Number.isFinite(dSwNumer) && dSwNumer >= DBL_MIN_NORMAL
            ? dSwNumer / M_s
            : 2 * gammaLL * (A_ex / M_s);
    const dSwEnergySI = HBAR * dSwVal;
    const dSwMeVA2 = dSwVal * ((HBAR / E_CHARGE) * 1e23);
    if (!Number.isFinite(dSwVal) || !Number.isFinite(dSwEnergySI) || !Number.isFinite(dSwMeVA2)) {
        return buildInvalidDynamicsOutput('Spin-wave stiffness overflowed IEEE-754 double precision');
    }

    // 7. Steady-state 1D domain-wall mobility mu_DW = gammaLL * Delta_eff / alpha
    let mu_DW: QuantityResult;
    if (statics.Delta_eff.status !== 'ok' || statics.Delta_eff.value === null) {
        mu_DW = naResult(statics.Delta_eff.reason ?? IN_PLANE_PMA_NA_REASON);
    } else if (alpha <= 0) {
        mu_DW = naResult('alpha === 0 (steady-state domain-wall mobility requires alpha > 0)');
    } else {
        const rawMuNumer = gammaLL * statics.Delta_eff.value;
        const muVal =
            Number.isFinite(rawMuNumer) && rawMuNumer >= DBL_MIN_NORMAL
                ? rawMuNumer / alpha
                : gammaLL * (statics.Delta_eff.value / alpha);
        mu_DW = okResult(muVal);
    }

    const D_sw = okResult(dSwVal);
    const D_sw_E_SI = okResult(dSwEnergySI);
    const D_sw_meV_A2 = okResult(dSwMeVA2);

    const allOutputs: QuantityResult[] = [
        gammaRes,
        statics.B_s,
        statics.B_K,
        statics.B_Keff,
        f_FMR_OOP,
        f_FMR_IP,
        f_FMR_ellipsoid,
        Delta_B_FWHM,
        Delta_B_pp,
        B_ref,
        T_Larmor,
        tau_rel,
        D_sw,
        D_sw_E_SI,
        D_sw_meV_A2,
        mu_DW,
    ];
    if (allOutputs.some((r) => r.status === 'invalid')) {
        return buildInvalidDynamicsOutput(
            'Derived dynamical frequency, linewidth, timescale, or mobility overflowed IEEE-754 double precision',
        );
    }

    return {
        valid: true,
        gammaLL: gammaRes,
        B_s: statics.B_s,
        B_K: statics.B_K,
        B_Keff: statics.B_Keff,
        f_FMR_OOP,
        f_FMR_IP,
        f_FMR_ellipsoid,
        Delta_B_FWHM,
        Delta_B_pp,
        B_ref,
        T_Larmor,
        tau_rel,
        D_sw,
        D_sw_E_SI,
        D_sw_meV_A2,
        mu_DW,
    };
}

/**
 * Resolves the minimum transverse static restoring stiffness field min(B_1, B_2) >= 0 [T]
 * at equilibrium for a uniaxial perpendicular effective anisotropy field B_Keff [T] (along z)
 * under an arbitrary 3D static external bias field B_static = [Bx, By, Bz] [T].
 * Returns null only if intermediate arithmetic overflows IEEE-754 double precision.
 */
function resolveUniaxialMinStiffness(B_Keff: number, B_static: Vector3Tuple): number | null {
    const bz = Math.abs(B_static[2]);
    const bPerp = Math.hypot(B_static[0], B_static[1]);
    if (!Number.isFinite(bPerp)) {
        return null;
    }

    // 1. Zero static external field
    if (bz === 0 && bPerp === 0) {
        return B_Keff > 0 ? B_Keff : 0;
    }

    // 2. Purely out-of-plane bias (parallel to anisotropy axis z)
    if (bPerp === 0) {
        const stiff = bz + B_Keff;
        if (!Number.isFinite(stiff)) {
            return null;
        }
        return stiff > 0 ? stiff : 0;
    }

    // 3. Purely in-plane bias (perpendicular to anisotropy axis z)
    if (bz === 0) {
        if (B_Keff <= bPerp) {
            const b1 = bPerp - B_Keff;
            if (!Number.isFinite(b1)) {
                return null;
            }
            return Math.min(b1, bPerp);
        }
        const sinTheta = bPerp / B_Keff;
        const b1 = B_Keff * (1 - sinTheta) * (1 + sinTheta);
        return Number.isFinite(b1) ? Math.max(0, b1) : null;
    }

    // 4. General oblique 3D bias (bz > 0 and bPerp > 0):
    // Unique first-quadrant equilibrium root theta_0 in (0, pi/2) of
    // g(theta) = (B_Keff * cos(theta) + bz) * sin(theta) - bPerp * cos(theta) = 0.
    let lo = 0;
    let hi = 0.5 * Math.PI;
    const initDen = bz + Math.max(0, B_Keff);
    let theta = Number.isFinite(initDen) ? Math.atan2(bPerp, initDen) : 0.25 * Math.PI;
    if (!(theta > lo && theta < hi)) {
        theta = 0.25 * Math.PI;
    }

    for (let iter = 0; iter < 60; iter++) {
        const s = Math.sin(theta);
        const c = Math.cos(theta);
        const val = (B_Keff * c + bz) * s - bPerp * c;
        if (!Number.isFinite(val)) {
            return null;
        }
        if (val === 0) {
            break;
        }
        if (val < 0) {
            lo = theta;
        } else {
            hi = theta;
        }
        const deriv = B_Keff * (c - s) * (c + s) + bz * c + bPerp * s;
        if (Number.isFinite(deriv) && deriv > 0) {
            const next = theta - val / deriv;
            theta = next > lo && next < hi ? next : 0.5 * (lo + hi);
        } else {
            theta = 0.5 * (lo + hi);
        }
        if (hi - lo <= 1e-15) {
            break;
        }
    }

    const s = Math.sin(theta);
    const c = Math.cos(theta);
    const b1 =
        s > 1e-6 && c > 1e-6
            ? bz * ((s * s) / c) + bPerp * ((c * c) / s)
            : Math.max(0, B_Keff * (c - s) * (c + s) + bz * c + bPerp * s);
    const b2 = s >= c ? bPerp / s : Math.max(0, B_Keff + bz / c);
    if (!Number.isFinite(b1) || !Number.isFinite(b2)) {
        return null;
    }
    return Math.max(0, Math.min(b1, b2));
}

function isValidBStatic(
    bStatic: unknown,
): bStatic is number | Vector3Tuple {
    if (typeof bStatic === 'number') {
        return isFiniteNumber(bStatic);
    }
    if (Array.isArray(bStatic) && bStatic.length === 3) {
        return (
            isFiniteNumber(bStatic[0]) &&
            isFiniteNumber(bStatic[1]) &&
            isFiniteNumber(bStatic[2]) &&
            Number.isFinite(Math.hypot(bStatic[0], bStatic[1], bStatic[2]))
        );
    }
    return false;
}

/**
 * Evaluates broadband sinc-pulse FFT sampling diagnostics (Nyquist cutoff, spectral
 * resolution, sample count, aliasing check, small-angle linear-regime check, and sinc delay).
 */
export function computeFftWindowDiagnostics(input: FftWindowInput): FftWindowOutput {
    const { dt_sample, T_total, f_max } = input;
    if (
        !isPositiveFinite(dt_sample) ||
        !isPositiveFinite(T_total) ||
        !isPositiveFinite(f_max)
    ) {
        const reason = 'dt_sample, T_total, and f_max must all be finite positive numbers (> 0)';
        const err = invalidResult(reason);
        return {
            valid: false,
            f_Nyquist: err,
            df_res: err,
            N_samples: err,
            aliasingWarning: false,
            linearRegimeWarning: false,
            sincTruncationWarning: false,
            warnings: [reason],
        };
    }

    const linearThreshold = input.linearThreshold ?? 0.05;
    if (!isPositiveFinite(linearThreshold)) {
        const reason = 'linearThreshold must be finite and > 0';
        const err = invalidResult(reason);
        return {
            valid: false,
            f_Nyquist: err,
            df_res: err,
            N_samples: err,
            aliasingWarning: false,
            linearRegimeWarning: false,
            sincTruncationWarning: false,
            warnings: [reason],
        };
    }

    const warnings: string[] = [];
    const f_Nyquist = 1 / (2 * dt_sample);
    const df_res = 1 / T_total;
    const rawSamples = T_total / dt_sample;
    if (!Number.isFinite(f_Nyquist) || !Number.isFinite(df_res) || !Number.isFinite(rawSamples)) {
        const reason = 'FFT window parameters overflowed IEEE-754 double precision';
        const err = invalidResult(reason);
        return {
            valid: false,
            f_Nyquist: err,
            df_res: err,
            N_samples: err,
            aliasingWarning: false,
            linearRegimeWarning: false,
            sincTruncationWarning: false,
            warnings: [reason],
        };
    }
    const N_samples = Math.floor(rawSamples);

    if (N_samples < 2) {
        warnings.push(
            `Total window T_total produces only N_samples = ${N_samples} sample(s); increase T_total or decrease dt_sample.`,
        );
    }

    const aliasingWarning = f_Nyquist <= f_max;
    if (aliasingWarning) {
        warnings.push(
            `FFT aliasing risk: f_Nyquist (${(f_Nyquist * 1e-9).toFixed(2)} GHz) <= sinc cutoff f_max (${(f_max * 1e-9).toFixed(2)} GHz); require dt_sample < ${(1 / (2 * f_max)).toExponential(3)} s.`,
        );
    }

    if (
        (input.B_rf !== undefined && !isFiniteNumber(input.B_rf)) ||
        (input.B_Keff !== undefined && !isFiniteNumber(input.B_Keff)) ||
        (input.B_ref !== undefined && !isNonNegativeFinite(input.B_ref)) ||
        (input.B_static !== undefined && !isValidBStatic(input.B_static))
    ) {
        const reason =
            'Optional B_rf, B_Keff, B_static must be finite values and optional B_ref must be finite and >= 0';
        const err = invalidResult(reason);
        return {
            valid: false,
            f_Nyquist: err,
            df_res: err,
            N_samples: err,
            aliasingWarning: false,
            linearRegimeWarning: false,
            sincTruncationWarning: false,
            warnings: [reason],
        };
    }

    let linearRegimeWarning = false;
    const hasRestoringScale =
        input.B_ref !== undefined || input.B_static !== undefined || input.B_Keff !== undefined;

    if (input.B_rf !== undefined && hasRestoringScale) {
        const absBRf = Math.abs(input.B_rf);
        let bRestoring: number | null = null;
        let scaleLabel = '|B_Keff|';

        if (input.B_ref !== undefined) {
            bRestoring = input.B_ref;
            scaleLabel = 'B_ref';
        } else if (input.B_static !== undefined && input.B_Keff !== undefined) {
            scaleLabel = 'B_restoring';
            if (typeof input.B_static === 'number') {
                const absStatic = Math.abs(input.B_static);
                if (input.B_Keff >= 0) {
                    const sum = absStatic + input.B_Keff;
                    bRestoring = Number.isFinite(sum) ? sum : null;
                } else {
                    // For easy-plane anisotropy (B_Keff < 0), azimuthal in-plane stiffness is |B_static|
                    // (vanishing at B_static = 0, matching B_static = [0, 0, 0] and continuous as B_static -> 0).
                    bRestoring = absStatic;
                }
            } else {
                bRestoring = resolveUniaxialMinStiffness(input.B_Keff, input.B_static);
            }
        } else if (input.B_static !== undefined) {
            scaleLabel = '|B_static|';
            bRestoring =
                typeof input.B_static === 'number'
                    ? Math.abs(input.B_static)
                    : Math.hypot(input.B_static[0], input.B_static[1], input.B_static[2]);
        } else if (input.B_Keff !== undefined) {
            scaleLabel = '|B_Keff|';
            bRestoring = Math.abs(input.B_Keff);
        }

        if (bRestoring === null || !Number.isFinite(bRestoring)) {
            const reason = 'Effective static restoring field overflowed IEEE-754 double precision';
            const err = invalidResult(reason);
            return {
                valid: false,
                f_Nyquist: err,
                df_res: err,
                N_samples: err,
                aliasingWarning: false,
                linearRegimeWarning: false,
                sincTruncationWarning: false,
                warnings: [reason],
            };
        }

        if (bRestoring > 0) {
            const ratio = absBRf / bRestoring;
            if (ratio > linearThreshold) {
                const ratioText = Number.isFinite(ratio) ? ratio.toFixed(3) : '> 1e308';
                linearRegimeWarning = true;
                warnings.push(
                    `Nonlinear FMR excitation risk: |B_rf| / ${scaleLabel} = ${ratioText} exceeds linear small-angle threshold (${linearThreshold}).`,
                );
            }
        } else if (absBRf > 0) {
            linearRegimeWarning = true;
            warnings.push(
                `Nonlinear FMR excitation risk: net static restoring field (${scaleLabel} === 0) vanishes while |B_rf| > 0; verify external static bias B_ext greatly exceeds B_rf to remain in the linear FMR regime.`,
            );
        }
    }

    let sincTruncationWarning = false;
    if (input.t_0 !== undefined) {
        if (!isNonNegativeFinite(input.t_0)) {
            const reason = 'Optional sinc center delay t_0 must be finite and >= 0';
            const err = invalidResult(reason);
            return {
                valid: false,
                f_Nyquist: err,
                df_res: err,
                N_samples: err,
                aliasingWarning: false,
                linearRegimeWarning: false,
                sincTruncationWarning: false,
                warnings: [reason],
            };
        }
        if (input.t_0 * f_max < 3) {
            sincTruncationWarning = true;
            warnings.push(
                `Sinc main-lobe truncation warning: t_0 * f_max = ${(input.t_0 * f_max).toFixed(2)} < 3 lobes; increase t_0 (typically >= 6 / f_max) for a flat broadband spectrum.`,
            );
        }
    }

    return {
        valid: true,
        f_Nyquist: okResult(f_Nyquist),
        df_res: okResult(df_res),
        N_samples: okResult(N_samples),
        aliasingWarning,
        linearRegimeWarning,
        sincTruncationWarning,
        warnings,
    };
}

/**
 * Computes the explicit finite-difference exchange spin-wave CFL timestep ceiling
 * dt_CFL = 2 * sqrt(1 + alpha^2) / (gammaLL * B_ex_max) (where B_ex_max sums 8 * A_ex / (M_s * d_i^2)
 * over active grid axes with N_i > 1), conservative fixed-step Heun upper bound 0.5 * dt_CFL,
 * and uniform Larmor precession period T_L = 2 * pi / (gammaLL * |B_eff|).
 */
export function computeExchangeCflAdvisory(input: ExchangeCflInput): ExchangeCflOutput {
    const buildInvalid = (reason: string): ExchangeCflOutput => {
        const err = invalidResult(reason);
        return {
            valid: false,
            d_min_active: err,
            B_ex_max: err,
            f_ex_max: err,
            dt_CFL: err,
            dt_Heun_safe: err,
            T_Larmor: err,
            fixDtExceedsCfl: false,
        };
    };

    const alpha = input.alpha ?? 0;
    if (
        !isPositiveFinite(input.M_s) ||
        !isPositiveFinite(input.A_ex) ||
        !isPositiveFinite(input.dx) ||
        !isPositiveFinite(input.dy) ||
        !isPositiveFinite(input.dz) ||
        !isNonNegativeFinite(alpha) ||
        (input.Nx !== undefined && !isPositiveInteger(input.Nx)) ||
        (input.Ny !== undefined && !isPositiveInteger(input.Ny)) ||
        (input.Nz !== undefined && !isPositiveInteger(input.Nz)) ||
        (input.B_eff !== undefined && !isFiniteNumber(input.B_eff)) ||
        (input.fixDt !== undefined && !isPositiveFinite(input.fixDt))
    ) {
        return buildInvalid(
            'M_s > 0, A_ex > 0, dx/dy/dz > 0, alpha >= 0, positive integer Nx/Ny/Nz (if provided), and fixDt > 0 (if provided) are required',
        );
    }

    const gammaRes = resolveGammaLL(input.gamma);
    if (gammaRes.status !== 'ok' || gammaRes.value === null) {
        return buildInvalid(gammaRes.reason ?? 'Invalid gyromagnetic ratio configuration');
    }
    const gammaLL = gammaRes.value;

    const nx = input.Nx ?? 2;
    const ny = input.Ny ?? 2;
    const nz = input.Nz ?? 2;

    const activeSteps: number[] = [];
    if (nx > 1) activeSteps.push(input.dx);
    if (ny > 1) activeSteps.push(input.dy);
    if (nz > 1) activeSteps.push(input.dz);

    let T_Larmor: QuantityResult;
    if (input.B_eff === undefined || input.B_eff === 0) {
        T_Larmor = naResult('Net effective field |B_eff| === 0 (or B_eff not provided)');
    } else {
        const absBeff = Math.abs(input.B_eff);
        const omegaL = gammaLL * absBeff;
        const tL = Number.isFinite(omegaL) ? (2 * Math.PI) / omegaL : (2 * Math.PI) / absBeff / gammaLL;
        if (!isPositiveFinite(tL)) {
            return buildInvalid('Larmor period T_Larmor overflowed or underflowed IEEE-754 double precision');
        }
        T_Larmor = okResult(normalizeZero(tL));
    }

    if (activeSteps.length === 0) {
        const dRef = Math.min(input.dx, input.dy);
        const na = naResult('Single-cell 1x1x1 macrospin grid has no inter-cell exchange stencil');
        return {
            valid: true,
            d_min_active: okResult(normalizeZero(dRef)),
            B_ex_max: na,
            f_ex_max: na,
            dt_CFL: na,
            dt_Heun_safe: na,
            T_Larmor,
            fixDtExceedsCfl: false,
        };
    }

    const dMin = Math.min(...activeSteps);
    let invDSqSum = 0;
    for (const d of activeSteps) {
        invDSqSum += 4 / (d * d);
    }
    const bExMax = ((2 * input.A_ex) / input.M_s) * invDSqSum;
    const dampScale = Math.hypot(1, alpha);
    const fExMax = (gammaLL * bExMax) / (2 * Math.PI * dampScale);
    const dtCfl = (2 * dampScale) / (gammaLL * bExMax);
    const dtHeunSafe = 0.5 * dtCfl;

    if (
        !isPositiveFinite(bExMax) ||
        !isPositiveFinite(fExMax) ||
        !isPositiveFinite(dtCfl) ||
        !isPositiveFinite(dtHeunSafe)
    ) {
        return buildInvalid('Exchange CFL stiffness field or timestep ceiling overflowed IEEE-754 double precision');
    }

    const fixDtExceedsCfl = input.fixDt !== undefined && input.fixDt > dtCfl;

    return {
        valid: true,
        d_min_active: okResult(normalizeZero(dMin)),
        B_ex_max: okResult(normalizeZero(bExMax)),
        f_ex_max: okResult(normalizeZero(fExMax)),
        dt_CFL: okResult(normalizeZero(dtCfl)),
        dt_Heun_safe: okResult(normalizeZero(dtHeunSafe)),
        T_Larmor,
        fixDtExceedsCfl,
    };
}
