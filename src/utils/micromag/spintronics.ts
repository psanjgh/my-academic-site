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

import { E_CHARGE, HBAR, MU_BOHR, resolveEffectiveGFactor, resolveGammaLL } from './constants.ts';
import {
    invalidResult,
    isFiniteNumber,
    isNonNegativeFinite,
    isPositiveFinite,
    naResult,
    normalizeZero,
    okResult,
    type MtjSlonczewskiInput,
    type MtjSlonczewskiOutput,
    type OrbitalTorqueInput,
    type OrbitalTorqueOutput,
    type QuantityResult,
    type SkyrmionThieleInput,
    type SkyrmionThieleOutput,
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

/**
 * Computes interfacial Orbital Torque (OT) effective fields from the three-step
 * orbital-Hall / interface-transmission / ferromagnet-SOC mechanism:
 * - Net effective orbital torque efficiency: xi_OT = theta_OH * T_int * eta_LS [1]
 * - Damping-like orbital effective field: B_DL_OT = (hbar * xi_OT * J) / (2 * e * M_s * t_FM) [T]
 * - Field-like orbital effective field: B_FL_OT = eta_FL_OT * B_DL_OT [T]
 * - Optional combined SOT + OT efficiency xi_DL_total = theta_SH + xi_OT and B_DL_total [T]
 * - Ready-to-copy MuMax3 custom AddFieldTerm snippet (MuMax3 has no native OT keyword).
 */
export function computeOrbitalTorque(input: OrbitalTorqueInput): OrbitalTorqueOutput {
    const tInt = input.T_int ?? 1;
    const etaFlOt = input.eta_FL_OT ?? 0;
    const pVec: Vector3Tuple = input.p_vec ?? [0, -1, 0];

    if (
        !isPositiveFinite(input.M_s) ||
        !isPositiveFinite(input.t_FM) ||
        !isFiniteNumber(input.J) ||
        !isFiniteNumber(input.theta_OH) ||
        !isFiniteNumber(tInt) ||
        tInt < 0 ||
        tInt > 1 ||
        !isFiniteNumber(input.eta_LS) ||
        !isFiniteNumber(etaFlOt) ||
        (input.theta_SH !== undefined && !isFiniteNumber(input.theta_SH)) ||
        !isFiniteNumber(pVec[0]) ||
        !isFiniteNumber(pVec[1]) ||
        !isFiniteNumber(pVec[2])
    ) {
        const reason =
            'M_s > 0, t_FM > 0, finite J, theta_OH, eta_LS, eta_FL_OT, p_vec, and T_int in [0, 1] are required';
        const err = invalidResult(reason);
        return {
            valid: false,
            xi_OT: err,
            B_DL_OT: err,
            B_FL_OT: err,
            xi_DL_total: err,
            B_DL_total: err,
            p_hat: null,
            mx3CustomFieldSnippet: '',
            warnings: [reason],
        };
    }

    const pNorm = Math.hypot(pVec[0], pVec[1], pVec[2]);
    if (!isPositiveFinite(pNorm)) {
        const reason = 'Orbital polarization vector p_vec cannot have zero magnitude';
        const err = invalidResult(reason);
        return {
            valid: false,
            xi_OT: err,
            B_DL_OT: err,
            B_FL_OT: err,
            xi_DL_total: err,
            B_DL_total: err,
            p_hat: null,
            mx3CustomFieldSnippet: '',
            warnings: [reason],
        };
    }

    const p_hat: Vector3Tuple = [
        normalizeZero(pVec[0] / pNorm),
        normalizeZero(pVec[1] / pNorm),
        normalizeZero(pVec[2] / pNorm),
    ];

    const xiOt = normalizeZero(input.theta_OH * tInt * input.eta_LS);
    const { M_s, t_FM, J } = input;

    const evalTorqField = (effAngle: number): number => {
        if (effAngle === 0 || J === 0) {
            return 0;
        }
        const rawNum = HBAR * effAngle * J;
        const rawDen = 2 * E_CHARGE * M_s * t_FM;
        if (
            Number.isFinite(rawNum) &&
            Math.abs(rawNum) >= DBL_MIN_NORMAL &&
            Number.isFinite(rawDen) &&
            rawDen >= DBL_MIN_NORMAL
        ) {
            return rawNum / rawDen;
        }
        const cOt = HBAR / (2 * E_CHARGE);
        return (cOt * (effAngle / M_s)) * (J / t_FM);
    };

    const bDlOt = evalTorqField(xiOt);
    const bFlOt = normalizeZero(etaFlOt * bDlOt);

    let xiTotalRes: QuantityResult;
    let bDlTotalRes: QuantityResult;
    if (input.theta_SH !== undefined) {
        const xiTot = normalizeZero(input.theta_SH + xiOt);
        const bDlTot = evalTorqField(xiTot);
        xiTotalRes = okResult(xiTot);
        bDlTotalRes = okResult(bDlTot);
    } else {
        xiTotalRes = naResult('Companion spin Hall angle theta_SH not provided');
        bDlTotalRes = naResult('Companion spin Hall angle theta_SH not provided');
    }

    if (
        !Number.isFinite(xiOt) ||
        !Number.isFinite(bDlOt) ||
        !Number.isFinite(bFlOt) ||
        xiTotalRes.status === 'invalid' ||
        bDlTotalRes.status === 'invalid'
    ) {
        const reason = 'Orbital torque effective fields overflowed IEEE-754 double precision';
        const err = invalidResult(reason);
        return {
            valid: false,
            xi_OT: err,
            B_DL_OT: err,
            B_FL_OT: err,
            xi_DL_total: err,
            B_DL_total: err,
            p_hat: null,
            mx3CustomFieldSnippet: '',
            warnings: [reason],
        };
    }

    const fmtNum = (x: number): string => {
        const clean = normalizeZero(x);
        return clean === 0 ? '0' : Number(clean.toPrecision(12)).toString();
    };

    const warnings: string[] = [];
    if (Math.abs(pNorm - 1) > 1e-6) {
        warnings.push(
            `Normalized non-unit orbital polarization vector |p_vec| = ${pNorm.toFixed(6)} to unit vector p_hat.`,
        );
    }

    const bDlVec: Vector3Tuple = [
        normalizeZero(bDlOt * p_hat[0]),
        normalizeZero(bDlOt * p_hat[1]),
        normalizeZero(bDlOt * p_hat[2]),
    ];
    const bFlVec: Vector3Tuple = [
        normalizeZero(bFlOt * p_hat[0]),
        normalizeZero(bFlOt * p_hat[1]),
        normalizeZero(bFlOt * p_hat[2]),
    ];

    const snippetLines: string[] = [
        '// --- Orbital Torque (OT via Decoupled Custom AddFieldTerm; Experimental, no native MuMax3 OT keyword) ---',
        `// xi_OT = theta_OH * T_int * eta_LS = ${fmtNum(xiOt)}, J = ${fmtNum(J)} A/m^2, t_FM = ${fmtNum(t_FM)} m`,
        '// Non-double-counting rule: RemoveCustomFields() clears append-only customTerms so sweeps never stack 2x,',
        '// and uniform field-like OT uses ConstVector directly (do not duplicate via a second Mul custom field).',
        'RemoveCustomFields()',
        `AddFieldTerm(Cross(m, ConstVector(${fmtNum(bDlVec[0])}, ${fmtNum(bDlVec[1])}, ${fmtNum(bDlVec[2])}))) // B_OT_DL = B_DL_OT * (m x p_hat), Unit: T`,
    ];
    if (bFlOt !== 0) {
        snippetLines.push(
            '// WARNING: Do NOT also fold B_OT_FL into B_ext above (or remove ConstVector below if folded into B_ext) to avoid 2x double-counting.',
            `AddFieldTerm(ConstVector(${fmtNum(bFlVec[0])}, ${fmtNum(bFlVec[1])}, ${fmtNum(bFlVec[2])})) // Uniform field-like OT B_OT_FL, Unit: T`,
        );
    }
    const mx3CustomFieldSnippet = snippetLines.join('\n');

    return {
        valid: true,
        xi_OT: okResult(xiOt),
        B_DL_OT: okResult(bDlOt),
        B_FL_OT: okResult(bFlOt),
        xi_DL_total: xiTotalRes,
        B_DL_total: bDlTotalRes,
        p_hat,
        mx3CustomFieldSnippet,
        warnings,
    };
}

/**
 * Computes perpendicular Magnetic Tunnel Junction (MTJ) Slonczewski spin-transfer torque
 * matching upstream MuMax3 `cuda/slonczewski2.cu` with general angular asymmetry Lambda != 1:
 *   beta = s_pos * (hbar / e) * J_z / (M_s * t_FM) [T]
 *   epsilon(theta) = Pol * Lambda^2 / ((Lambda^2 + 1) + (Lambda^2 - 1) * cos(theta))
 *   B_DL(theta) = beta * epsilon(theta) [T],  B_FL = beta * EpsilonPrime [T]
 */
export function computeMtjSlonczewski(input: MtjSlonczewskiInput): MtjSlonczewskiOutput {
    const lambda = input.Lambda ?? 1.5;
    const epsPrime = input.EpsilonPrime ?? 0;
    const pVec: Vector3Tuple = input.p_vec ?? [0, 0, 1];
    const pos = input.fixedLayerPosition ?? 'TOP';

    if (
        !isPositiveFinite(input.M_s) ||
        !isPositiveFinite(input.t_FM) ||
        !isFiniteNumber(input.J_z) ||
        !isFiniteNumber(input.Pol) ||
        Math.abs(input.Pol) > 1 ||
        !isPositiveFinite(lambda) ||
        !isFiniteNumber(epsPrime) ||
        (pos !== 'TOP' && pos !== 'BOTTOM') ||
        (input.alpha !== undefined && !isNonNegativeFinite(input.alpha)) ||
        (input.B_eff_z !== undefined && !isFiniteNumber(input.B_eff_z)) ||
        !isFiniteNumber(pVec[0]) ||
        !isFiniteNumber(pVec[1]) ||
        !isFiniteNumber(pVec[2])
    ) {
        const reason =
            'M_s > 0, t_FM > 0, Lambda > 0, finite J_z, Pol, EpsilonPrime, p_vec, valid TOP/BOTTOM position, and alpha >= 0 (if provided) are required';
        const err = invalidResult(reason);
        return {
            valid: false,
            beta_T: err,
            epsilon_P: err,
            epsilon_90: err,
            epsilon_AP: err,
            asymmetryRatio: err,
            B_DL_90: err,
            B_DL_P: err,
            B_DL_AP: err,
            B_FL: err,
            J_c0_P_to_AP: err,
            J_c0_AP_to_P: err,
            p_hat: null,
            mx3Snippet: '',
            warnings: [reason],
        };
    }

    const pNorm = Math.hypot(pVec[0], pVec[1], pVec[2]);
    if (!isPositiveFinite(pNorm)) {
        const reason = 'MTJ reference-layer vector p_vec cannot have zero magnitude';
        const err = invalidResult(reason);
        return {
            valid: false,
            beta_T: err,
            epsilon_P: err,
            epsilon_90: err,
            epsilon_AP: err,
            asymmetryRatio: err,
            B_DL_90: err,
            B_DL_P: err,
            B_DL_AP: err,
            B_FL: err,
            J_c0_P_to_AP: err,
            J_c0_AP_to_P: err,
            p_hat: null,
            mx3Snippet: '',
            warnings: [reason],
        };
    }

    const p_hat: Vector3Tuple = [
        normalizeZero(pVec[0] / pNorm),
        normalizeZero(pVec[1] / pNorm),
        normalizeZero(pVec[2] / pNorm),
    ];

    const warnings: string[] = [];
    if (Math.abs(pNorm - 1) > 1e-6) {
        warnings.push(
            `Normalized non-unit MTJ reference-layer vector |p_vec| = ${pNorm.toFixed(6)} to unit FixedLayer.`,
        );
    }

    const sPos = pos === 'BOTTOM' ? -1 : 1;
    const { M_s, t_FM, J_z, Pol } = input;
    let betaVal: number;
    if (J_z === 0) {
        betaVal = 0;
    } else {
        const rawNum = sPos * HBAR * J_z;
        const rawDen = E_CHARGE * M_s * t_FM;
        if (
            Number.isFinite(rawNum) &&
            Math.abs(rawNum) >= DBL_MIN_NORMAL &&
            Number.isFinite(rawDen) &&
            rawDen >= DBL_MIN_NORMAL
        ) {
            betaVal = rawNum / rawDen;
        } else {
            const cSlon = (sPos * HBAR) / E_CHARGE;
            betaVal = (cSlon * (J_z / M_s)) / t_FM;
        }
    }

    const l2 = lambda * lambda;
    const epsP = normalizeZero(0.5 * Pol);
    const eps90 = normalizeZero((Pol * l2) / (l2 + 1));
    const epsAP = normalizeZero(0.5 * Pol * l2);

    const bDl90 = normalizeZero(betaVal * eps90);
    const bDlP = normalizeZero(betaVal * epsP);
    const bDlAP = normalizeZero(betaVal * epsAP);
    const bFl = normalizeZero(betaVal * epsPrime);

    if (
        !Number.isFinite(betaVal) ||
        !Number.isFinite(l2) ||
        !Number.isFinite(epsP) ||
        !Number.isFinite(eps90) ||
        !Number.isFinite(epsAP) ||
        !Number.isFinite(bDl90) ||
        !Number.isFinite(bDlP) ||
        !Number.isFinite(bDlAP) ||
        !Number.isFinite(bFl)
    ) {
        const reason = 'MTJ Slonczewski effective fields or Lambda^2 overflowed IEEE-754 double precision';
        const err = invalidResult(reason);
        return {
            valid: false,
            beta_T: err,
            epsilon_P: err,
            epsilon_90: err,
            epsilon_AP: err,
            asymmetryRatio: err,
            B_DL_90: err,
            B_DL_P: err,
            B_DL_AP: err,
            B_FL: err,
            J_c0_P_to_AP: err,
            J_c0_AP_to_P: err,
            p_hat: null,
            mx3Snippet: '',
            warnings: [reason],
        };
    }

    let J_c0_P_to_AP: QuantityResult;
    let J_c0_AP_to_P: QuantityResult;
    if (input.alpha === undefined || input.B_eff_z === undefined) {
        const r = naResult('Provide Gilbert damping alpha and net collinear stiffness field B_eff_z for macrospin J_c0');
        J_c0_P_to_AP = r;
        J_c0_AP_to_P = r;
    } else if (input.alpha === 0) {
        const r = naResult('alpha === 0 (zero-damping macrospin threshold J_c0 = 0)');
        J_c0_P_to_AP = r;
        J_c0_AP_to_P = r;
    } else if (Pol === 0) {
        const r = naResult('Pol === 0 (zero spin polarization cannot drive STT switching)');
        J_c0_P_to_AP = r;
        J_c0_AP_to_P = r;
    } else if (input.B_eff_z === 0) {
        const r = naResult('B_eff_z === 0 (vanishing collinear restoring stiffness)');
        J_c0_P_to_AP = r;
        J_c0_AP_to_P = r;
    } else {
        const jc0P =
            ((2 * E_CHARGE) / HBAR) *
            ((input.alpha * Math.abs(input.B_eff_z)) / Math.abs(Pol)) *
            (M_s * t_FM);
        const jc0AP = jc0P / l2;
        if (!Number.isFinite(jc0P) || !Number.isFinite(jc0AP)) {
            const r = naResult('Macrospin critical current density J_c0 overflowed double precision');
            J_c0_P_to_AP = r;
            J_c0_AP_to_P = r;
        } else {
            J_c0_P_to_AP = okResult(normalizeZero(jc0P));
            J_c0_AP_to_P = okResult(normalizeZero(jc0AP));
        }
    }

    const fmtNum = (x: number): string => {
        const clean = normalizeZero(x);
        return clean === 0 ? '0' : Number(clean.toPrecision(12)).toString();
    };

    const zeroPolNonZeroJ = Pol === 0 && J_z !== 0;
    if (zeroPolNonZeroJ) {
        warnings.push(
            'MuMax3 engine/torque.go panics if J != 0 while Pol == 0 ("spin polarization should not be 0"); emitted J = vector(0, 0, 0) to keep the script runnable.',
        );
    }

    const mx3SnippetLines = [
        '// --- Perpendicular MTJ Slonczewski STT (MuMax3 Native Asymmetric Mode) ---',
        'DisableZhangLiTorque = true',
        `Lambda = ${fmtNum(lambda)} // Angular asymmetry parameter (epsilon_AP / epsilon_P = Lambda^2)`,
        `Pol = ${fmtNum(Pol)} // Tunnel spin polarization P`,
        `EpsilonPrime = ${fmtNum(epsPrime)} // Secondary field-like Slonczewski term`,
        `FreeLayerThickness = ${fmtNum(t_FM)} // Unit: m`,
        `FixedLayerPosition = ${pos === 'BOTTOM' ? 'FIXEDLAYER_BOTTOM' : 'FIXEDLAYER_TOP'}`,
        `FixedLayer = vector(${fmtNum(p_hat[0])}, ${fmtNum(p_hat[1])}, ${fmtNum(p_hat[2])}) // Unit reference-layer direction`,
        zeroPolNonZeroJ
            ? `J = vector(0, 0, 0) // Guarded from J_z = ${fmtNum(J_z)} A/m^2: MuMax3 engine/torque.go asserts Pol != 0 when J != 0`
            : `J = vector(0, 0, ${fmtNum(J_z)}) // Perpendicular tunnel current density, Unit: A/m^2`,
    ];
    if (zeroPolNonZeroJ && bFl !== 0) {
        mx3SnippetLines.push(
            `// Pure EpsilonPrime field-like contribution at Pol = 0: fold B_FL = (${fmtNum(bFl * p_hat[0])}, ${fmtNum(bFl * p_hat[1])}, ${fmtNum(bFl * p_hat[2])}) T into B_ext`,
        );
    }
    const mx3Snippet = mx3SnippetLines.join('\n');

    return {
        valid: true,
        beta_T: okResult(normalizeZero(betaVal)),
        epsilon_P: okResult(epsP),
        epsilon_90: okResult(eps90),
        epsilon_AP: okResult(epsAP),
        asymmetryRatio: okResult(normalizeZero(l2)),
        B_DL_90: okResult(bDl90),
        B_DL_P: okResult(bDlP),
        B_DL_AP: okResult(bDlAP),
        B_FL: okResult(bFl),
        J_c0_P_to_AP,
        J_c0_AP_to_P,
        p_hat,
        mx3Snippet,
        warnings,
    };
}

// 16-point Gauss-Legendre rule on [-1, 1] for composite radial Thiele integration
const GL16_NODES = [
    -0.9894009349916499, -0.9445750230732326, -0.8656312023878318, -0.755404408355003,
    -0.6178762444026438, -0.4580167776572274, -0.2816035507792589, -0.0950125098376374,
    0.0950125098376374, 0.2816035507792589, 0.4580167776572274, 0.6178762444026438,
    0.755404408355003, 0.8656312023878318, 0.9445750230732326, 0.9894009349916499,
] as const;

const GL16_WEIGHTS = [
    0.0271524594117541, 0.0622535239386479, 0.0951585116824928, 0.1246289712555339,
    0.1495959888165767, 0.1691565193950025, 0.1826034150449236, 0.1894506104550685,
    0.1894506104550685, 0.1826034150449236, 0.1691565193950025, 0.1495959888165767,
    0.1246289712555339, 0.0951585116824928, 0.0622535239386479, 0.0271524594117541,
] as const;

function sechSafe(u: number): number {
    const a = Math.abs(u);
    if (a > 700) {
        return 0;
    }
    const e = Math.exp(-a);
    return (2 * e) / (1 + e * e);
}

/**
 * Evaluates rigid-skyrmion steady-state Thiele dynamics from the converged 360-degree
 * double-soliton radial profile Theta(r; c, w) (m = +1 axisymmetric skyrmion):
 * - Topological charge Q = p in {-1, +1} and gyroconstant G = 4 * pi * Q
 * - Dimensionless dissipation dyadic D_xx = pi * int_0^inf [r*(dTheta/dr)^2 + sin^2(Theta)/r] dr
 * - Radial SOT overlap length I_SOT = (pi / 2) * int_0^inf |2*r*(dTheta/dr) + sin(2*Theta)| dr [m]
 *   (so F_SOT_mag = gammaLL * |B_DL| * I_SOT * |p_perp|, matching 1D SOT wall v = (pi/2)*gamma*Delta*B_DL/alpha for R_Sk >> w)
 * - SOT Skyrmion Hall Angle theta_SkH^SOT = atan2(G, alpha * D_xx) [deg]
 * - Zhang-Li STT Skyrmion Hall Angle theta_SkH^STT = atan2(G * (xi - alpha) * D_xx, G^2 + alpha * xi * D_xx^2) [deg]
 *   (vanishing identically at the Galilean-invariant point xi === alpha).
 */
export function computeSkyrmionThieleDynamics(input: SkyrmionThieleInput): SkyrmionThieleOutput {
    const buildInvalid = (reason: string): SkyrmionThieleOutput => {
        const err = invalidResult(reason);
        return {
            valid: false,
            Q_top: err,
            G_gyro: err,
            D_xx: err,
            I_SOT_m: err,
            theta_SkH_SOT_deg: err,
            v_SOT_mag: err,
            v_SOT_vec: null,
            theta_SkH_STT_deg: err,
            v_STT_mag: err,
            v_STT_vec: null,
        };
    };

    if (
        !isNonNegativeFinite(input.c) ||
        !isPositiveFinite(input.w) ||
        (input.polarity !== 1 && input.polarity !== -1) ||
        !isFiniteNumber(input.gamma_h) ||
        !isNonNegativeFinite(input.alpha) ||
        (input.B_DL_sot !== undefined && !isFiniteNumber(input.B_DL_sot)) ||
        (input.u_LLG_stt !== undefined && !isFiniteNumber(input.u_LLG_stt)) ||
        (input.xi_stt !== undefined && !isFiniteNumber(input.xi_stt))
    ) {
        return buildInvalid(
            'c >= 0, w > 0, polarity in {-1, +1}, finite gamma_h, and alpha >= 0 are required for Thiele skyrmion dynamics',
        );
    }

    const gammaRes = resolveGammaLL(input.gamma);
    if (gammaRes.status !== 'ok' || gammaRes.value === null) {
        return buildInvalid(gammaRes.reason ?? 'Invalid gyromagnetic ratio configuration');
    }
    const gammaLL = gammaRes.value;

    const pSot: Vector3Tuple = input.p_sot ?? [0, -1, 0];
    if (!isFiniteNumber(pSot[0]) || !isFiniteNumber(pSot[1]) || !isFiniteNumber(pSot[2])) {
        return buildInvalid('p_sot components must be finite numbers');
    }
    const pNorm = Math.hypot(pSot[0], pSot[1], pSot[2]);
    if (!isPositiveFinite(pNorm)) {
        return buildInvalid('p_sot cannot have zero magnitude');
    }
    const pxHat = pSot[0] / pNorm;
    const pyHat = pSot[1] / pNorm;
    const pPerpMag = Math.hypot(pxHat, pyHat);

    const hw = 0.5 * input.w;
    if (!isPositiveFinite(hw)) {
        return buildInvalid('Wall half-width w / 2 underflowed IEEE-754 double precision');
    }
    const alphaC = input.c / hw;
    if (!Number.isFinite(alphaC)) {
        return buildInvalid('Dimensionless core ratio 2c / w overflowed IEEE-754 double precision');
    }

    // Build adaptive segmented radial intervals in dimensionless rho = 2r / w around rho = 0 and rho = alphaC
    const rhoLo = Math.max(0, alphaC - 14);
    const rhoHi = Math.max(alphaC + 14, 16);
    const rawKnots = [
        0,
        rhoLo,
        alphaC - 6,
        alphaC - 2.5,
        alphaC - 0.8,
        alphaC,
        alphaC + 0.8,
        alphaC + 2.5,
        alphaC + 6,
        rhoHi,
    ];
    const sortedKnots = rawKnots
        .filter((v) => v >= 0 && v <= rhoHi)
        .sort((a, b) => a - b);
    const edges: number[] = [0];
    for (const k of sortedKnots) {
        if (k - edges[edges.length - 1]! > 1e-9) {
            edges.push(k);
        }
    }

    // Note: if alphaC > 28, [0, rhoLo] has dtheta0/drho ~ 0 and sin(theta0) ~ 0, but integrating [0, rhoLo]
    // with one 16-pt segment costs negligible time and captures 100% of core-to-wall overlap cleanly.
    let dxxIntegral = 0;
    let sotSignedRhoIntegral = 0;

    for (let seg = 0; seg < edges.length - 1; seg++) {
        const a = edges[seg]!;
        const b = edges[seg + 1]!;
        const half = 0.5 * (b - a);
        const mid = 0.5 * (b + a);
        for (let k = 0; k < 16; k++) {
            const rho = mid + half * GL16_NODES[k]!;
            const wt = half * GL16_WEIGHTS[k]!;
            if (rho <= 0) {
                continue;
            }
            const u1 = -rho + alphaC;
            const u2 = -rho - alphaC;
            const e1 = Math.exp(-Math.abs(u1));
            const e2 = Math.exp(-Math.abs(u2));
            let sinTheta0: number;
            let cosTheta0: number;
            if (u1 > 0) {
                const deltaPi = 2 * Math.atan(e1) - 2 * Math.atan(e2);
                sinTheta0 = Math.sin(deltaPi);
                cosTheta0 = -Math.cos(deltaPi);
            } else {
                const theta0 = 2 * Math.atan(e1) + 2 * Math.atan(e2);
                sinTheta0 = Math.sin(theta0);
                cosTheta0 = Math.cos(theta0);
            }
            const dTheta0dRho = -(sechSafe(rho - alphaC) + sechSafe(rho + alphaC));
            dxxIntegral += wt * (rho * dTheta0dRho * dTheta0dRho + (sinTheta0 * sinTheta0) / rho);
            // dTheta/dr = -p * (1/hw) * dTheta0/dRho, sin(2*Theta) = -p * 2 * sinTheta0 * cosTheta0:
            // int_0^inf [r * (dTheta/dr) + 0.5 * sin(2*Theta)] dr
            // = hw * (-p) * int_0^inf [rho * dTheta0/dRho + sinTheta0 * cosTheta0] dRho
            sotSignedRhoIntegral += wt * (rho * dTheta0dRho + sinTheta0 * cosTheta0);
        }
    }

    const D_xx_val = Math.PI * dxxIntegral;
    // Signed radial SOT integral I_signed = pi * int_0^inf (r * dTheta/dr + sin(2*Theta)/2) dr [m]
    const iSotSignedM = Math.PI * hw * (-input.polarity * sotSignedRhoIntegral);
    const iSotAbsM = Math.abs(iSotSignedM);

    if (!isPositiveFinite(D_xx_val) || !Number.isFinite(iSotAbsM)) {
        return buildInvalid('Thiele radial quadrature overflowed IEEE-754 double precision');
    }

    const qTop = input.polarity;
    const gGyro = 4 * Math.PI * qTop;
    const alphaD = input.alpha * D_xx_val;
    const radToDeg = 180 / Math.PI;

    // 1. SOT Thiele Hall angle & steady-state velocity:
    // Projecting LLG dm/dt = -gamma_LL m x (B_eff + B_DL (m x p_hat)) + alpha m x dm/dt
    // onto rigid translation dm/dt = -(v . grad) m with G = 4 * pi * Q and z x v = (-v_y, +v_x):
    //   +(G * z) x v + alpha * D_xx * v = F_SOT
    //   => (alpha*D*v_x - G*v_y, G*v_x + alpha*D*v_y) = (F_x, F_y)
    //   => v_x = (alpha*D * F_x + G * F_y) / (G^2 + (alpha*D)^2)
    //      v_y = (alpha*D * F_y - G * F_x) / (G^2 + (alpha*D)^2)
    // where F_i = +gamma_LL * B_DL * (p_hat . int (m x d_i m) d^2r).
    // Relative to F_SOT: tan(theta_SkH^SOT) = (F x v)_z / (F . v) = -G / (alpha * D_xx) = -4*pi*Q / (alpha * D_xx),
    // matching the non-adiabatic Zhang-Li limit theta_SkH^STT(xi >> alpha) -> atan2(-4*pi*Q, alpha * D_xx).
    const thetaSotDeg = normalizeZero(Math.atan2(-gGyro, alphaD) * radToDeg);
    const denomSotSq = gGyro * gGyro + alphaD * alphaD;
    const denomSot = Math.hypot(gGyro, alphaD);

    let v_SOT_mag: QuantityResult;
    let v_SOT_vec: readonly [number, number] | null = null;
    if (input.B_DL_sot === undefined) {
        v_SOT_mag = naResult('Provide SOT damping-like field B_DL_sot to evaluate SOT skyrmion velocity');
    } else {
        const cosG = Math.cos(input.gamma_h);
        const sinG = Math.sin(input.gamma_h);
        const fScale = gammaLL * input.B_DL_sot * iSotSignedM;
        const fx = fScale * (-pxHat * sinG + pyHat * cosG);
        const fy = fScale * (-pxHat * cosG - pyHat * sinG);
        const vx = (alphaD * fx + gGyro * fy) / denomSotSq;
        const vy = (alphaD * fy - gGyro * fx) / denomSotSq;
        const vMag = (Math.abs(gammaLL * input.B_DL_sot) * iSotAbsM * pPerpMag) / denomSot;
        if (!Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vMag)) {
            return buildInvalid('SOT Thiele skyrmion velocity overflowed IEEE-754 double precision');
        }
        v_SOT_mag = okResult(normalizeZero(vMag));
        v_SOT_vec = [normalizeZero(vx), normalizeZero(vy)];
    }

    // 2. Zhang-Li STT Thiele Hall angle & steady-state velocity:
    // +(G * z) x (v - u) + D_xx * (alpha * v - xi * u) = 0  (for u = (u_x, 0), G = 4 * pi * Q)
    // x: -G * v_y + alpha * D_xx * v_x = xi * D_xx * u_x
    // y: +G * (v_x - u_x) + alpha * D_xx * v_y = 0
    // => v_x = [(G^2 + alpha * xi * D_xx^2) / (G^2 + alpha^2 * D_xx^2)] * u_x
    //    v_y = [G * (alpha - xi) * D_xx / (G^2 + alpha^2 * D_xx^2)] * u_x
    // Check: when xi === alpha, v_x === u_x and v_y === 0 => theta_SkH^STT === 0 deg identically!
    const xi = input.xi_stt ?? 0;
    const sttParFactor = gGyro * gGyro + input.alpha * xi * D_xx_val * D_xx_val;
    const sttPerpFactor = gGyro * (input.alpha - xi) * D_xx_val;
    const thetaSttDeg =
        xi === input.alpha
            ? 0
            : normalizeZero(Math.atan2(sttPerpFactor, sttParFactor) * radToDeg);

    let v_STT_mag: QuantityResult;
    let v_STT_vec: readonly [number, number] | null = null;
    if (input.u_LLG_stt === undefined) {
        v_STT_mag = naResult('Provide Zhang-Li drift velocity u_LLG_stt to evaluate STT skyrmion velocity');
    } else {
        const u = input.u_LLG_stt;
        const vPar = (sttParFactor / denomSotSq) * u;
        const vPerp = (sttPerpFactor / denomSotSq) * u;
        const vMag = Math.hypot(vPar, vPerp);
        if (!Number.isFinite(vPar) || !Number.isFinite(vPerp) || !Number.isFinite(vMag)) {
            return buildInvalid('Zhang-Li STT Thiele skyrmion velocity overflowed IEEE-754 double precision');
        }
        v_STT_mag = okResult(normalizeZero(vMag));
        v_STT_vec = [normalizeZero(vPar), normalizeZero(vPerp)];
    }

    return {
        valid: true,
        Q_top: okResult(qTop),
        G_gyro: okResult(normalizeZero(gGyro)),
        D_xx: okResult(normalizeZero(D_xx_val)),
        I_SOT_m: okResult(normalizeZero(iSotAbsM)),
        theta_SkH_SOT_deg: okResult(thetaSotDeg),
        v_SOT_mag,
        v_SOT_vec,
        theta_SkH_STT_deg: okResult(thetaSttDeg),
        v_STT_mag,
        v_STT_vec,
    };
}
