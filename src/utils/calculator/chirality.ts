/**
 * DMI sign-convention bridge (Damon-Eshbach BLS `D < 0` vs. MuMax3 Lifshitz `Dind > 0`),
 * live Neel skyrmion chirality preview (`outward` vs. `inward`), and spintronics
 * MuMax3 solver caveats (`g != 2` hardcoded Zhang-Li drift velocity & SOT thickness mismatch).
 *
 * Split B compliant: imports strictly from `../micromag/constants.ts` and `../micromag/types.ts`,
 * plus type-only imports from `../micromag/materialsExplorer.ts`.
 */

import { resolveEffectiveGFactor } from '../micromag/constants.ts';
import {
    isFiniteNumber,
    isPositiveFinite,
    normalizeZero,
    type GammaConfig,
} from '../micromag/types.ts';
import type { MaterialsExplorerDmiSignConvention } from '../micromag/materialsExplorer.ts';
import { biCopy } from './bi.ts';
import type {
    BilingualCopy,
    ChiralityPreview,
    CycloidHandedness,
    DmiSignConventionMode,
    NeelChiralityDirection,
} from './types.ts';

/**
 * Maps an input interfacial DMI constant `rawD` [J/m^2] into MuMax3 `Dind` [J/m^2]
 * under the selected sign convention without mutating frozen literature preset objects:
 * - `'mumax3-lifshitz'`: `Dind = rawD` (`Dind > 0` favors left-handed cycloids / `-z` core outward Neel).
 * - `'bls-cycloid'`: `Dind = -rawD` (flips Damon-Eshbach BLS literature sign `D_BLS < 0` into `Dind > 0`).
 */
export function resolveMuMax3Dind(
    rawD_ind: number,
    conventionMode: DmiSignConventionMode = 'mumax3-lifshitz',
    explicitMagnitudeSignOverride?: 1 | -1,
): number {
    if (!isFiniteNumber(rawD_ind) || rawD_ind === 0) {
        return 0;
    }
    const signedRaw =
        explicitMagnitudeSignOverride !== undefined
            ? Math.abs(rawD_ind) * explicitMagnitudeSignOverride
            : rawD_ind;
    return conventionMode === 'bls-cycloid'
        ? normalizeZero(-signedRaw)
        : normalizeZero(signedRaw);
}

/**
 * Computes the live Neel chirality preview (`outward` `gamma_h = 0` vs. `inward` `gamma_h = pi`)
 * consistent with MuMax3 `cuda/dmi.cu`, `Sampaio et al. (2013)`, and `solveSkyrmionVariational`:
 * - `Dind_mumax3 > 0` -> left-handed cycloid (`outward` `gamma_h = 0` for `p = -1` `-z` core;
 *   `inward` `gamma_h = pi` for `p = +1` `+z` core).
 * - `Dind_mumax3 < 0` -> right-handed cycloid (`inward` `gamma_h = pi` for `p = -1` `-z` core;
 *   `outward` `gamma_h = 0` for `p = +1` `+z` core).
 */
export function computeNeelChiralityPreview(params: {
    rawD_ind: number | null;
    conventionMode?: DmiSignConventionMode;
    corePolarity?: 1 | -1;
    presetSignConvention?: MaterialsExplorerDmiSignConvention | null;
    explicitMagnitudeSignConfirmed?: boolean;
    explicitMagnitudeSign?: 1 | -1;
}): ChiralityPreview {
    const conventionMode: DmiSignConventionMode = params.conventionMode ?? 'mumax3-lifshitz';
    const corePolarity: 1 | -1 = params.corePolarity === 1 ? 1 : -1;
    const rawClean =
        params.rawD_ind !== null && isFiniteNumber(params.rawD_ind)
            ? normalizeZero(params.rawD_ind)
            : 0;

    const isMagnitudeOnly =
        rawClean !== 0 &&
        params.presetSignConvention === 'magnitude-only' &&
        params.explicitMagnitudeSignConfirmed !== true;

    const magSignOverride =
        params.presetSignConvention === 'magnitude-only' &&
        params.explicitMagnitudeSignConfirmed === true
            ? params.explicitMagnitudeSign
            : undefined;

    const effectiveDind = resolveMuMax3Dind(
        rawClean,
        conventionMode,
        magSignOverride,
    );
    const signFlipped = rawClean !== 0 && conventionMode === 'bls-cycloid';

    if (effectiveDind === 0) {
        return {
            rawD_ind: rawClean,
            effectiveMuMax3Dind: 0,
            conventionMode,
            corePolarity,
            signFlippedForMuMax3: false,
            requiresExplicitSignConfirmation: false,
            neelDirection: 'achiral',
            equilibriumHelicityRad: null,
            cycloidHandedness: 'achiral',
            badgeLabel: biCopy(
                'Achiral (D_ind = 0: Bloch-favored by dipolar flux closure)',
                '无手性（D_ind = 0：偶极磁通闭合偏好 Bloch 型）',
            ),
            detailNote: biCopy(
                'Interfacial DMI is zero; domain walls and skyrmions lack a preferred Neel radial handedness.',
                '界面 DMI 为零；畴壁与斯格明子无偏好的径向 Neel 手性。',
            ),
        };
    }

    const cycloidHandedness: CycloidHandedness =
        effectiveDind > 0 ? 'left-handed' : 'right-handed';
    // From `skyrmionVariational.ts`: `a1 = -p * d_ind * I_DMI` with `I_DMI < 0`,
    // so `a1` has sign `+p * effectiveDind`; `E_DMI = a1 * cos(gamma_h)` is minimized at
    // `gamma_h = 0` (`outward`) when `-p * effectiveDind > 0` and `gamma_h = pi` (`inward`) otherwise.
    const favorsOutward = -corePolarity * effectiveDind > 0;
    const neelDirection: NeelChiralityDirection = favorsOutward ? 'outward' : 'inward';
    const equilibriumHelicityRad = favorsOutward ? 0 : Math.PI;
    const coreLabel = corePolarity === -1 ? '-z' : '+z';
    const gammaLabel = favorsOutward ? '0' : 'pi';

    const badgeLabel = favorsOutward
        ? biCopy(
              `Outward Neel (gamma_h = ${gammaLabel}, ${coreLabel} core, ${cycloidHandedness})`,
              `向外径向 Neel（gamma_h = ${gammaLabel}, ${coreLabel} 核, ${cycloidHandedness === 'left-handed' ? '左旋摆线' : '右旋摆线'}）`,
          )
        : biCopy(
              `Inward Neel (gamma_h = ${gammaLabel}, ${coreLabel} core, ${cycloidHandedness})`,
              `向内径向 Neel（gamma_h = ${gammaLabel}, ${coreLabel} 核, ${cycloidHandedness === 'left-handed' ? '左旋摆线' : '右旋摆线'}）`,
          );

    let detailNote: BilingualCopy;
    if (isMagnitudeOnly) {
        detailNote = biCopy(
            `Active preset reports |D| magnitude only (domain-width fit without chirality sign). Confirm +|D| or -|D| stacking sign explicitly before 2D/3D MuMax3 promotion.`,
            `当前预设仅给出条纹畴宽拟合幅值 |D|（不含手性正负号）。提升至二维或三维 MuMax3 模拟前请显式确认叠层对应的 +|D| 或 -|D| 符号。`,
        );
    } else if (signFlipped) {
        detailNote = biCopy(
            `BLS cycloid sign convention active: literature D = ${(rawClean * 1e3).toFixed(3)} mJ/m^2 mapped to MuMax3 Dind = ${(effectiveDind * 1e3).toFixed(3)} mJ/m^2.`,
            `已启用 BLS 自旋波文献符号约定：文献 D = ${(rawClean * 1e3).toFixed(3)} mJ/m^2 已映射为 MuMax3 Dind = ${(effectiveDind * 1e3).toFixed(3)} mJ/m^2。`,
        );
    } else {
        detailNote = biCopy(
            `MuMax3 Lifshitz convention active: Dind = ${(effectiveDind * 1e3).toFixed(3)} mJ/m^2 (${cycloidHandedness} cycloid).`,
            `已启用 MuMax3 Lifshitz 符号约定：Dind = ${(effectiveDind * 1e3).toFixed(3)} mJ/m^2（${cycloidHandedness === 'left-handed' ? '左旋' : '右旋'}摆线手性）。`,
        );
    }

    return {
        rawD_ind: rawClean,
        effectiveMuMax3Dind: effectiveDind,
        conventionMode,
        corePolarity,
        signFlippedForMuMax3: signFlipped,
        requiresExplicitSignConfirmation: isMagnitudeOnly,
        neelDirection,
        equilibriumHelicityRad,
        cycloidHandedness,
        badgeLabel,
        detailNote,
    };
}

export interface ZhangLiGFactorMismatchWarning {
    readonly triggered: boolean;
    readonly severity: 'none' | 'info' | 'warning';
    readonly gEffective: number | null;
    /** Ratio `g_eff / 2` comparing physical `u_LLG` against MuMax3 `cuda/zhangli2.cu` hardcoded `g = 2`. */
    readonly gOver2Ratio: number | null;
    /** Signed relative drift-velocity offset `(g_eff - 2) / 2` (e.g. `+0.1217` -> `+12.2%` for `g = 2.2435`). */
    readonly relativeDriftVelocityOffset: number | null;
    /** Scaled polarization `Pol_mx3 = Pol * (g_eff / 2)` needed in MuMax3 to match physical `u_LLG` (`null` if `Pol` omitted). */
    readonly compensatedMuMax3Pol: number | null;
    readonly message: BilingualCopy | null;
    readonly mx3CommentLine: string | null;
}

/**
 * Evaluates MuMax3 `cuda/zhangli2.cu` hardcoded `g = 2` vs. custom `GammaLL` / `g != 2`
 * spin-drift velocity discrepancy (`STAGE2_TO_STAGE3_HANDOFF.md` Section 3.2).
 *
 * Triggers a primary UI warning when `enableZhangLi === true` and `|g_eff - 2| > threshold`
 * (default `0.02`, i.e. `> 1%` drift-velocity offset, such as `g = 2.17` on Pt/Co or `g = 2.243` on Py).
 */
export function evaluateZhangLiGFactorMismatch(params: {
    enableZhangLi: boolean;
    gamma?: GammaConfig;
    explicitG?: number | null;
    Pol?: number | null;
    warningThresholdAbsDeltaG?: number;
}): ZhangLiGFactorMismatchWarning {
    if (!params.enableZhangLi) {
        return {
            triggered: false,
            severity: 'none',
            gEffective: null,
            gOver2Ratio: null,
            relativeDriftVelocityOffset: null,
            compensatedMuMax3Pol: null,
            message: null,
            mx3CommentLine: null,
        };
    }

    let gEff: number | null = null;
    if (params.explicitG !== undefined && params.explicitG !== null) {
        if (isPositiveFinite(params.explicitG)) {
            gEff = normalizeZero(params.explicitG);
        }
    } else {
        const resolved = resolveEffectiveGFactor(params.gamma);
        if (resolved.status === 'ok' && resolved.value !== null) {
            gEff = resolved.value;
        }
    }

    if (gEff === null) {
        return {
            triggered: false,
            severity: 'none',
            gEffective: null,
            gOver2Ratio: null,
            relativeDriftVelocityOffset: null,
            compensatedMuMax3Pol: null,
            message: null,
            mx3CommentLine: null,
        };
    }

    const absDeltaG = Math.abs(gEff - 2);
    const threshold = params.warningThresholdAbsDeltaG ?? 0.02;
    const ratio = normalizeZero(gEff / 2);
    const relOffset = normalizeZero((gEff - 2) / 2);
    const compPol =
        params.Pol !== undefined && params.Pol !== null && isFiniteNumber(params.Pol)
            ? normalizeZero(params.Pol * ratio)
            : null;

    if (absDeltaG <= 1e-4) {
        return {
            triggered: false,
            severity: 'none',
            gEffective: gEff,
            gOver2Ratio: ratio,
            relativeDriftVelocityOffset: relOffset,
            compensatedMuMax3Pol: compPol,
            message: null,
            mx3CommentLine: null,
        };
    }

    const pctStr = `${relOffset >= 0 ? '+' : ''}${(relOffset * 100).toFixed(2)}%`;
    const gStr = Number(gEff.toPrecision(6)).toString();
    const isMajor = absDeltaG > threshold;
    const polHintEn =
        compPol !== null
            ? ` Scale MuMax3 Pol to ${Number(compPol.toPrecision(6))} (Pol * g / 2) if exact u_LLG parity is required.`
            : ' Scale MuMax3 Pol by (g / 2) if exact u_LLG parity is required.';
    const polHintZh =
        compPol !== null
            ? `若需严格对齐物理漂移速度 u_LLG，可将 MuMax3 中的 Pol 缩放为 ${Number(compPol.toPrecision(6))}（即 Pol * g / 2）。`
            : '若需严格对齐物理漂移速度 u_LLG，可将 MuMax3 中的 Pol 按 (g / 2) 缩放。';

    return {
        triggered: isMajor,
        severity: isMajor ? 'warning' : 'info',
        gEffective: gEff,
        gOver2Ratio: ratio,
        relativeDriftVelocityOffset: relOffset,
        compensatedMuMax3Pol: compPol,
        message: biCopy(
            `MuMax3 cuda/zhangli2.cu hardcodes Lande g = 2 in u_mx3, whereas active g = ${gStr} shifts physical u_LLG by ${pctStr}.${polHintEn}`,
            `MuMax3 内核 cuda/zhangli2.cu 在计算 u_mx3 时硬编码了 g = 2，而当前有效 g = ${gStr} 会使物理漂移速度 u_LLG 偏移 ${pctStr}。${polHintZh}`,
        ),
        mx3CommentLine: `// Zhang-Li g-factor note: cuda/zhangli2.cu assumes g = 2, whereas active g = ${gStr} (${pctStr} u_LLG offset).`,
    };
}

export interface SotThicknessMismatchWarning {
    readonly triggered: boolean;
    readonly t_FM_m: number | null;
    readonly meshThickness_m: number | null;
    readonly ratioMeshOverSot: number | null;
    readonly message: BilingualCopy | null;
}

/**
 * Evaluates interfacial SOT active spin-absorption thickness `t_FM` vs. total mesh
 * slab thickness `Nz * dz` (`STAGE2_TO_STAGE3_HANDOFF.md` Section 3.1).
 */
export function evaluateSotThicknessMismatch(params: {
    enableSot: boolean;
    t_FM: number | null;
    Nz: number | null;
    dz: number | null;
}): SotThicknessMismatchWarning {
    if (
        !params.enableSot ||
        params.t_FM === null ||
        params.Nz === null ||
        params.dz === null ||
        !isPositiveFinite(params.t_FM) ||
        !isPositiveFinite(params.Nz) ||
        !isPositiveFinite(params.dz)
    ) {
        return {
            triggered: false,
            t_FM_m: null,
            meshThickness_m: null,
            ratioMeshOverSot: null,
            message: null,
        };
    }
    const meshT = normalizeZero(params.Nz * params.dz);
    const ratio = normalizeZero(meshT / params.t_FM);
    const relDiff = Math.abs(meshT - params.t_FM) / meshT;

    if (!Number.isFinite(ratio) || relDiff <= 0.05) {
        return {
            triggered: false,
            t_FM_m: normalizeZero(params.t_FM),
            meshThickness_m: meshT,
            ratioMeshOverSot: ratio,
            message: null,
        };
    }

    return {
        triggered: true,
        t_FM_m: normalizeZero(params.t_FM),
        meshThickness_m: meshT,
        ratioMeshOverSot: ratio,
        message: biCopy(
            `Interfacial SOT thickness t_FM (${(params.t_FM * 1e9).toFixed(2)} nm) differs from total mesh thickness Nz * dz (${(meshT * 1e9).toFixed(2)} nm, ${ratio.toFixed(2)}x). Apply DefRegion interfacial layer masking in 3D slabs to avoid ${ratio.toFixed(2)}x integrated torque amplification.`,
            `界面 SOT 作用厚度 t_FM（${(params.t_FM * 1e9).toFixed(2)} nm）与总网格厚度 Nz * dz（${(meshT * 1e9).toFixed(2)} nm，相差 ${ratio.toFixed(2)} 倍）不一致。在三维厚片中请结合 DefRegion 仅对界面层施加力矩，避免总积分力矩被放大 ${ratio.toFixed(2)} 倍。`,
        ),
    };
}
