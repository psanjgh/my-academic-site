/**
 * Current-driven spin-torque module:
 * 1. Interfacial spin-orbit torque (SOT) effective fields (B_DL, B_FL), precessional
 *    stabilization ratio eta_FL / alpha, MuMax3 native Slonczewski (Lambda = 1) parameter
 *    mapping, and custom AddFieldTerm polarization vector norm check.
 * 2. Bulk intralayer Zhang-Li spin-transfer torque (STT) drift velocity in both standard
 *    LLG form u_LLG and MuMax3 explicit LL form u_mx3 (strictly decoupling carrier Pol
 *    from SOT spin Hall angle theta_SH).
 * 3. Shared MuMax3 J / Pol register conflict check when both torques are enabled.
 */

import { E_CHARGE, HBAR, MU_BOHR, resolveEffectiveGFactor } from './constants.ts';
import {
    invalidResult,
    isFiniteNumber,
    isNonNegativeFinite,
    isPositiveFinite,
    naResult,
    normalizeZero,
    okResult,
    type QuantityResult,
    type SotInput,
    type SotOutput,
    type SpintronicsConflictCheck,
    type SpintronicsConflictInput,
    type Vector3Tuple,
    type ZhangLiInput,
    type ZhangLiOutput,
} from './types.ts';

const DBL_MIN_NORMAL = 2.2250738585072014e-308;

/**
 * Checks for MuMax3's shared global J and Pol register conflict when native
 * Slonczewski torque and bulk Zhang-Li torque are active simultaneously without
 * explicitly disabling one via DisableZhangLiTorque or DisableSlonczewskiTorque.
 */
export function checkSpintronicsRegisterConflict(
    input: SpintronicsConflictInput,
): SpintronicsConflictCheck {
    const slonActive = input.enableSlonczewski && !(input.disableSlonczewskiTorque ?? false);
    const zlActive = input.enableZhangLi && !(input.disableZhangLiTorque ?? false);

    if (slonActive && zlActive) {
        return {
            hasConflict: true,
            warning:
                'MuMax3 shared-register conflict: native Slonczewski and Zhang-Li torques share global J and Pol registers. Set DisableZhangLiTorque = true (for pure Slonczewski/SOT), DisableSlonczewskiTorque = true (for pure Zhang-Li), or implement SOT via decoupled AddFieldTerm.',
        };
    }
    return { hasConflict: false };
}

/**
 * Computes interfacial SOT effective fields, MuMax3 Lambda = 1 native Slonczewski
 * mapping, polarization vector normalization, and register-conflict warnings.
 */
export function computeSot(input: SotInput): SotOutput {
    const etaFL = input.eta_FL ?? 0;
    const pVec: Vector3Tuple = input.p_vec ?? [0, -1, 0];

    if (
        !isPositiveFinite(input.M_s) ||
        !isPositiveFinite(input.t_FM) ||
        !isFiniteNumber(input.J) ||
        !isFiniteNumber(input.theta_SH) ||
        !isFiniteNumber(etaFL) ||
        (input.alpha !== undefined && !isNonNegativeFinite(input.alpha)) ||
        !isFiniteNumber(pVec[0]) ||
        !isFiniteNumber(pVec[1]) ||
        !isFiniteNumber(pVec[2])
    ) {
        const reason =
            'M_s > 0, t_FM > 0, finite J, theta_SH, eta_FL, p_vec, and non-negative alpha (if provided) are required';
        const err = invalidResult(reason);
        return {
            valid: false,
            B_DL: err,
            B_FL: err,
            eta_FL_over_alpha: err,
            slonczewskiMapping: {
                Lambda: 1,
                Pol: err,
                EpsilonPrime: err,
                FreeLayerThickness: err,
            },
            pNorm: err,
            p_hat: null,
            pNormWarning: false,
            registerConflictWarning: false,
            warnings: [reason],
        };
    }

    const warnings: string[] = [];
    const pNormVal = Math.hypot(pVec[0], pVec[1], pVec[2]);
    if (!isPositiveFinite(pNormVal)) {
        const reason =
            pNormVal === 0
                ? 'Spin-polarization vector p_vec cannot have zero magnitude (|p_vec| === 0)'
                : 'Spin-polarization vector magnitude |p_vec| overflowed IEEE-754 double precision';
        const err = invalidResult(reason);
        return {
            valid: false,
            B_DL: err,
            B_FL: err,
            eta_FL_over_alpha: err,
            slonczewskiMapping: {
                Lambda: 1,
                Pol: err,
                EpsilonPrime: err,
                FreeLayerThickness: err,
            },
            pNorm: err,
            p_hat: null,
            pNormWarning: pNormVal === 0,
            registerConflictWarning: false,
            warnings: [reason],
        };
    }

    const p_hat: Vector3Tuple = [
        normalizeZero(pVec[0] / pNormVal),
        normalizeZero(pVec[1] / pNormVal),
        normalizeZero(pVec[2] / pNormVal),
    ];

    let pNormWarning = false;
    if (Math.abs(pNormVal - 1) > 1e-6 && (input.useCustomField ?? false)) {
        pNormWarning = true;
        warnings.push(
            `Unnormalized polarization vector: |p_vec| = ${pNormVal.toFixed(6)} != 1. Custom AddFieldTerm expressions scale effective fields by |p_vec| unless p_hat is normalized.`,
        );
    }

    const conflict = checkSpintronicsRegisterConflict({
        enableSlonczewski: !(input.useCustomField ?? false),
        enableZhangLi: input.enableZhangLi ?? false,
        disableZhangLiTorque: input.disableZhangLiTorque,
        disableSlonczewskiTorque: input.disableSlonczewskiTorque,
    });
    if (conflict.hasConflict && conflict.warning) {
        warnings.push(conflict.warning);
    }

    const { M_s, t_FM, J, theta_SH } = input;
    let bDlVal: number;
    if (theta_SH === 0 || J === 0) {
        bDlVal = 0;
    } else {
        // Fully signed B_DL = (hbar * theta_SH * J) / (2 * e * M_s * t_FM) [T]
        const rawSotNum = HBAR * theta_SH * J;
        const rawSotDen = 2 * E_CHARGE * M_s * t_FM;
        if (
            Number.isFinite(rawSotNum) &&
            Math.abs(rawSotNum) >= DBL_MIN_NORMAL &&
            Number.isFinite(rawSotDen) &&
            rawSotDen >= DBL_MIN_NORMAL
        ) {
            bDlVal = rawSotNum / rawSotDen;
        } else {
            const cSot = HBAR / (2 * E_CHARGE);
            const r1 = theta_SH / M_s;
            const r2 = J / t_FM;
            const ratioProd = r1 * r2;
            if (Number.isFinite(ratioProd) && Math.abs(ratioProd) >= DBL_MIN_NORMAL) {
                bDlVal = cSot * ratioProd;
            } else if (Number.isFinite(r1) && Number.isFinite(r2)) {
                bDlVal = (cSot * r1) * r2;
            } else {
                const altProd = (theta_SH / t_FM) * (J / M_s);
                bDlVal = Number.isFinite(altProd)
                    ? cSot * altProd
                    : (cSot * (theta_SH / t_FM)) * (J / M_s);
            }
        }
    }
    const bFlVal = etaFL * bDlVal;
    const polMapped = theta_SH;
    const epsPrimeMapped = 0.5 * polMapped * etaFL;

    let eta_FL_over_alpha: QuantityResult;
    if (input.alpha === undefined) {
        eta_FL_over_alpha = naResult('Gilbert damping alpha not provided');
    } else if (input.alpha === 0) {
        eta_FL_over_alpha = naResult('alpha === 0 (division by zero in eta_FL / alpha)');
    } else {
        eta_FL_over_alpha = okResult(etaFL / input.alpha);
    }

    if (
        !Number.isFinite(bDlVal) ||
        !Number.isFinite(bFlVal) ||
        !Number.isFinite(epsPrimeMapped) ||
        eta_FL_over_alpha.status === 'invalid'
    ) {
        const reason = 'SOT effective fields or eta_FL / alpha overflowed IEEE-754 double precision';
        const err = invalidResult(reason);
        return {
            valid: false,
            B_DL: err,
            B_FL: err,
            eta_FL_over_alpha: err,
            slonczewskiMapping: {
                Lambda: 1,
                Pol: err,
                EpsilonPrime: err,
                FreeLayerThickness: err,
            },
            pNorm: err,
            p_hat: null,
            pNormWarning: false,
            registerConflictWarning: false,
            warnings: [reason],
        };
    }

    return {
        valid: true,
        B_DL: okResult(bDlVal),
        B_FL: okResult(bFlVal),
        eta_FL_over_alpha,
        slonczewskiMapping: {
            Lambda: 1,
            Pol: okResult(polMapped),
            EpsilonPrime: okResult(epsPrimeMapped),
            FreeLayerThickness: okResult(t_FM),
        },
        pNorm: okResult(pNormVal),
        p_hat,
        pNormWarning,
        registerConflictWarning: conflict.hasConflict,
        warnings,
    };
}

/**
 * Computes bulk Zhang-Li spin-transfer torque drift velocities:
 * - Standard LLG velocity: u_LLG = (g * mu_B * Pol * J) / (2 * e * M_s)
 * - MuMax3 explicit LL velocity: u_mx3 = (mu_B * Pol * J) / (e * M_s * (1 + xi^2))
 *   (reflecting MuMax3's hardcoded g = 2 and 1/(1 + xi^2) prefactor in cuda/zhangli2.cu).
 */
export function computeZhangLi(input: ZhangLiInput): ZhangLiOutput {
    const xi = input.xi ?? 0;

    if (
        !isPositiveFinite(input.M_s) ||
        !isFiniteNumber(input.J) ||
        !isFiniteNumber(input.Pol) ||
        !isFiniteNumber(xi) ||
        (input.alpha !== undefined && !isNonNegativeFinite(input.alpha))
    ) {
        const reason =
            'M_s > 0, finite J, Pol, xi, and non-negative alpha (if provided) are required';
        const err = invalidResult(reason);
        return {
            valid: false,
            g_resolved: err,
            u_LLG: err,
            u_mx3: err,
            xi_over_alpha: err,
            registerConflictWarning: false,
            warnings: [reason],
        };
    }

    let gRes: QuantityResult;
    if (input.g !== undefined) {
        if (!isPositiveFinite(input.g)) {
            const reason = 'Explicit Lande g-factor must be finite and > 0';
            const err = invalidResult(reason);
            return {
                valid: false,
                g_resolved: err,
                u_LLG: err,
                u_mx3: err,
                xi_over_alpha: err,
                registerConflictWarning: false,
                warnings: [reason],
            };
        }
        gRes = okResult(input.g, 'Explicit Lande g-factor override');
    } else {
        gRes = resolveEffectiveGFactor(input.gamma);
        if (gRes.status !== 'ok' || gRes.value === null) {
            const reason = gRes.reason ?? 'Invalid gyromagnetic ratio configuration';
            const err = invalidResult(reason);
            return {
                valid: false,
                g_resolved: err,
                u_LLG: err,
                u_mx3: err,
                xi_over_alpha: err,
                registerConflictWarning: false,
                warnings: [reason],
            };
        }
    }

    const warnings: string[] = [];
    const conflict = checkSpintronicsRegisterConflict({
        enableSlonczewski: input.enableSlonczewski ?? false,
        enableZhangLi: true,
        disableZhangLiTorque: input.disableZhangLiTorque,
        disableSlonczewskiTorque: input.disableSlonczewskiTorque,
    });
    if (conflict.hasConflict && conflict.warning) {
        warnings.push(conflict.warning);
    }

    const gVal = gRes.value!;
    const { M_s, J, Pol } = input;

    let uLlgVal: number;
    if (Pol === 0 || J === 0) {
        uLlgVal = 0;
    } else {
        const rawUllgNum = gVal * MU_BOHR * Pol * J;
        const rawUllgDen = 2 * E_CHARGE * M_s;
        if (
            Number.isFinite(rawUllgNum) &&
            Math.abs(rawUllgNum) >= DBL_MIN_NORMAL &&
            Number.isFinite(rawUllgDen) &&
            rawUllgDen >= DBL_MIN_NORMAL
        ) {
            uLlgVal = rawUllgNum / rawUllgDen;
        } else {
            const cUllg = MU_BOHR / (2 * E_CHARGE);
            const jOverMs = J / M_s;
            const prod = Number.isFinite(jOverMs)
                ? gVal * (Pol * jOverMs)
                : (gVal * J) * (Pol / M_s);
            uLlgVal =
                Number.isFinite(prod) && Math.abs(prod) >= DBL_MIN_NORMAL
                    ? cUllg * prod
                    : (cUllg * gVal) * Pol * (J / M_s);
        }
    }

    let uMx3Val: number;
    if (Pol === 0 || J === 0) {
        uMx3Val = 0;
    } else {
        const onePlusXi2 = 1 + xi * xi;
        const rawUmx3Num = MU_BOHR * Pol * J;
        const rawUmx3Den = E_CHARGE * M_s * onePlusXi2;
        if (
            Number.isFinite(rawUmx3Num) &&
            Math.abs(rawUmx3Num) >= DBL_MIN_NORMAL &&
            Number.isFinite(rawUmx3Den) &&
            rawUmx3Den >= DBL_MIN_NORMAL
        ) {
            uMx3Val = rawUmx3Num / rawUmx3Den;
        } else {
            const cUmx3 = MU_BOHR / E_CHARGE;
            const jOverMs = J / M_s;
            const polJOverMs = Pol * jOverMs;
            const base = Number.isFinite(jOverMs)
                ? Number.isFinite(polJOverMs) && Math.abs(polJOverMs) >= DBL_MIN_NORMAL
                    ? cUmx3 * polJOverMs
                    : (cUmx3 * Pol) * jOverMs
                : ((cUmx3 * Pol) / M_s) * J;
            uMx3Val = Number.isFinite(onePlusXi2) ? base / onePlusXi2 : base / xi / xi;
        }
    }

    let xi_over_alpha: QuantityResult;
    if (input.alpha === undefined) {
        xi_over_alpha = naResult('Gilbert damping alpha not provided');
    } else if (input.alpha === 0) {
        xi_over_alpha = naResult('alpha === 0 (division by zero in xi / alpha)');
    } else {
        xi_over_alpha = okResult(xi / input.alpha);
    }

    if (
        !Number.isFinite(uLlgVal) ||
        !Number.isFinite(uMx3Val) ||
        xi_over_alpha.status === 'invalid'
    ) {
        const reason = 'Zhang-Li spin-drift velocity or xi / alpha overflowed IEEE-754 double precision';
        const err = invalidResult(reason);
        return {
            valid: false,
            g_resolved: err,
            u_LLG: err,
            u_mx3: err,
            xi_over_alpha: err,
            registerConflictWarning: false,
            warnings: [reason],
        };
    }

    return {
        valid: true,
        g_resolved: gRes,
        u_LLG: okResult(uLlgVal),
        u_mx3: okResult(
            uMx3Val,
            'MuMax3 explicit LL implementation (assumes Lande g = 2 and includes 1 / (1 + xi^2))',
        ),
        xi_over_alpha,
        registerConflictWarning: conflict.hasConflict,
        warnings,
    };
}
