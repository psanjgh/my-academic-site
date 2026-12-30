/**
 * Shared types, tab descriptors, formatting helpers, and `.mx3` import state
 * for the Stage 4 Unified Production Candidate (`/dev-tools/calc-final`).
 *
 * Split B compliant: imports zero heavy runtime modules (`exporters.ts`, `canvas2d.ts`,
 * or secondary/Stage 2 physics kernels). Zero `U+2014` em-dashes.
 */

import { biCopy } from '../../../utils/calculator/bi.ts';
import type { CalculatorExportBundleInput } from '../../../utils/calculator/exporters.ts';
import { localeSignal } from '../../../utils/calculator/runtime.ts';
import type { QuantityDeltaResult } from '../../../utils/calculator/snapshots.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type {
    BilingualCopy,
    CalculatorFieldKey,
    UnitSystemMode,
} from '../../../utils/calculator/types.ts';
import {
    convertFromSi,
    formatSiScientificNumber,
} from '../../../utils/calculator/units.ts';
import { resolveEffectiveGFactor } from '../../../utils/micromag/constants.ts';
import type { Mx3DiagnosticsReport } from '../../../utils/micromag/diagnostics.ts';
import type { PartialPresetFieldKey } from '../../../utils/micromag/materialsExplorer.ts';
import type {
    CoreStaticOutput,
    QuantityResult,
    ResolutionGrade,
} from '../../../utils/micromag/types.ts';

export type FinalDisclosureMode = 'basic' | 'advanced';

export type FinalTabId =
    | 'core-design'
    | 'param-converters'
    | 'plots-solvers'
    | 'dynamics-spintronics'
    | 'mx3-thermal'
    | 'exports-compare';

export type ParamConvertersSubTabId = 'squid-converter' | 'multiscale';
export type PlotsSubTabId = 'skyrmion-solver' | 'plots-1d' | 'topology-2d';
export type DynamicsSubTabId = 'spintronics' | 'fmr-dynamics';
export type Mx3ThermalSubTabId = 'mx3-audit' | 'ovf-post' | 'thermal';
export type ExportsSubTabId = 'exports' | 'ab-compare';

/** Legacy sub-tab union aliases preserved for backward-compatible SSR wrapper tests. */
export type ThermalSubTabId = 'thermal' | 'multiscale';
export type Mx3SubTabId = 'mx3-audit' | 'squid-converter';

export type AnyLabSubTabId =
    | ParamConvertersSubTabId
    | PlotsSubTabId
    | DynamicsSubTabId
    | Mx3ThermalSubTabId
    | ExportsSubTabId;

export type ParamConverterFocusTarget =
    | 'squid-ms'
    | 'lattice-ms'
    | 'lattice-aex'
    | 'lattice-ku1'
    | 'lattice-d'
    | 'lattice-dind'
    | 'lattice-dbulk';

export interface ParamConverterFocusRequest {
    readonly target: ParamConverterFocusTarget;
    readonly seq: number;
}

export interface Mx3LabRecommendation {
    readonly id: string;
    readonly tabId: FinalTabId;
    readonly subTabId?: AnyLabSubTabId;
    readonly buttonLabel: BilingualCopy;
    readonly reason: BilingualCopy;
}

export type FinalTabGroup = 'core' | 'lab';

export interface FinalTabDescriptor {
    readonly id: FinalTabId;
    readonly group: FinalTabGroup;
    readonly indexTag: BilingualCopy;
    readonly label: BilingualCopy;
    readonly shortLabel: BilingualCopy;
}

export const FINAL_TABS: readonly FinalTabDescriptor[] = Object.freeze([
    {
        id: 'core-design',
        group: 'core',
        indexTag: biCopy('CORE', '核心工作台'),
        label: biCopy('Simulation Design', '基础仿真设计'),
        shortLabel: biCopy('Simulation Design', '基础仿真设计'),
    },
    {
        id: 'param-converters',
        group: 'lab',
        indexTag: biCopy('MODULE 01', '模块 01'),
        label: biCopy('Parameter Converters & Lattice Mapping', '参数换算与晶格映射'),
        shortLabel: biCopy('Parameter Converters', '参数换算与映射'),
    },
    {
        id: 'plots-solvers',
        group: 'lab',
        indexTag: biCopy('MODULE 02', '模块 02'),
        label: biCopy('Plots & Variational Solvers', '图表与变分求解'),
        shortLabel: biCopy('Plots & Solvers', '图表与求解器'),
    },
    {
        id: 'dynamics-spintronics',
        group: 'lab',
        indexTag: biCopy('MODULE 03', '模块 03'),
        label: biCopy('Dynamics & Spintronics', '动力学与自旋力矩'),
        shortLabel: biCopy('Dynamics & Torque', '动力学与力矩'),
    },
    {
        id: 'mx3-thermal',
        group: 'lab',
        indexTag: biCopy('MODULE 04', '模块 04'),
        label: biCopy('.mx3 Audit, OVF Post-Processing & Thermal', '.mx3 脚本审计、OVF 工具与热效应'),
        shortLabel: biCopy('.mx3, OVF & Thermal', '.mx3 / OVF 与热效应'),
    },
    {
        id: 'exports-compare',
        group: 'lab',
        indexTag: biCopy('MODULE 05', '模块 05'),
        label: biCopy('State Exports & A/B Compare', '状态模板导出与 A/B 方案对比'),
        shortLabel: biCopy('Exports & Compare', '导出与 A/B 对比'),
    },
]);

export type FinalBadgeTone = 'ok' | 'warn' | 'fail' | 'accent' | 'muted';

export function gradeToBadgeTone(grade: ResolutionGrade): FinalBadgeTone {
    switch (grade) {
        case 'pass':
            return 'ok';
        case 'warn':
            return 'warn';
        case 'fail':
            return 'fail';
        case 'invalid':
            return 'muted';
    }
}

export function localizeResolutionGrade(grade: ResolutionGrade): BilingualCopy {
    switch (grade) {
        case 'pass':
            return biCopy('PASS', '通过');
        case 'warn':
            return biCopy('WARN', '警告');
        case 'fail':
            return biCopy('FAIL', '未通过');
        case 'invalid':
            return biCopy('N/A', '待评估');
    }
}

export interface Mx3ImportedState {
    readonly ok: boolean;
    readonly fileName: string;
    readonly script: string;
    readonly report: Mx3DiagnosticsReport | null;
    readonly appliedSummary: readonly string[];
    readonly recommendations: readonly Mx3LabRecommendation[];
    readonly message: BilingualCopy;
}

export const FIELD_TO_EXPLORER_KEY: Readonly<
    Partial<Record<CalculatorFieldKey, PartialPresetFieldKey>>
> = Object.freeze({
    M_s: 'M_s',
    A_ex: 'A_ex',
    K_u1: 'K_u1',
    K_s: 'K_s',
    D_ind: 'D',
    D_bulk: 'D',
    D_s: 'D_s',
    alpha: 'alpha',
    g_factor: 'g_factor',
    t: 'thickness_m',
    T: 'temperature_K',
});

export interface FormattedQuantityDisplay {
    readonly status: 'ok' | 'na' | 'invalid';
    readonly valueText: string;
    readonly displayUnit: string;
    /** Clean significant-figure SI scientific notation for inline UI `SI: ...` display. */
    readonly siPreviewText: string | null;
    /** Full-precision canonical SI scientific notation for one-click clipboard copy. */
    readonly siCopyText: string | null;
    readonly reasonText: string | null;
}

/**
 * Formats any raw SI numeric readout value in uniform SI scientific notation (`0` stays `'0'`,
 * exact integer counts optionally preserved as integers).
 */
export function formatSiReadoutValue(
    val: number | null | undefined,
    digits = 5,
    preserveInteger = false,
): string {
    if (val === null || val === undefined || !Number.isFinite(val)) {
        return 'N/A';
    }
    const clean = val === 0 ? 0 : val;
    if (clean === 0) {
        return '0';
    }
    if (preserveInteger && Number.isSafeInteger(clean)) {
        return String(clean);
    }
    return formatSiScientificNumber(clean, digits);
}

/**
 * Formats a `QuantityResult` in either Engineering or Pure SI units:
 * - In `'si'` mode: enforces uniform scientific notation across ALL non-zero readouts
 *   (`0` stays `'0'`), eliminating mixed `211366.353734` vs `5.04804349433e-9` displays.
 * - `siPreviewText` and `siCopyText` always format non-zero SI values in scientific notation.
 */
export function formatQuantityForDisplay(
    quantity: QuantityResult | null | undefined,
    options: {
        readonly siUnit: string;
        readonly engUnit?: string;
        readonly unitSystem: UnitSystemMode;
        readonly precisionDigits?: number;
    },
): FormattedQuantityDisplay {
    if (!quantity) {
        return {
            status: 'na',
            valueText: '--',
            displayUnit: '',
            siPreviewText: null,
            siCopyText: null,
            reasonText: 'Not computed',
        };
    }
    if (quantity.status !== 'ok' || quantity.value === null || !Number.isFinite(quantity.value)) {
        return {
            status: quantity.status === 'invalid' ? 'invalid' : 'na',
            valueText: quantity.status === 'invalid' ? 'Invalid' : 'N/A',
            displayUnit: '',
            siPreviewText: null,
            siCopyText: null,
            reasonText: quantity.reason ?? null,
        };
    }

    const cleanSiUnit = options.siUnit === '1' ? '' : options.siUnit;
    const cleanEngUnit =
        options.engUnit === '1'
            ? ''
            : options.engUnit !== undefined
              ? options.engUnit
              : undefined;

    const siVal = quantity.value === 0 ? 0 : quantity.value;
    const targetUnit =
        options.unitSystem === 'engineering' && cleanEngUnit !== undefined
            ? cleanEngUnit
            : cleanSiUnit;

    let displayVal = siVal;
    let resolvedUnit = cleanSiUnit;
    if (targetUnit && targetUnit !== cleanSiUnit) {
        const converted = convertFromSi(siVal, targetUnit);
        if (converted !== null && Number.isFinite(converted)) {
            displayVal = converted;
            resolvedUnit = targetUnit;
        }
    } else {
        resolvedUnit = targetUnit;
    }

    const digits = options.precisionDigits ?? 5;
    const clean = displayVal === 0 ? 0 : displayVal;
    const isTemperatureKelvin = cleanSiUnit === 'K';
    let valueText: string;
    if (clean === 0) {
        valueText = '0';
    } else if (isTemperatureKelvin) {
        valueText = Number(clean.toPrecision(digits)).toString();
    } else if (options.unitSystem === 'si') {
        valueText = formatSiScientificNumber(clean, digits);
    } else {
        const abs = Math.abs(clean);
        if (abs >= 1e5 || abs < 1e-3) {
            valueText = formatSiScientificNumber(clean, Math.max(2, digits - 1));
        } else {
            valueText = Number(clean.toPrecision(digits)).toString();
        }
    }

    return {
        status: 'ok',
        valueText,
        displayUnit: resolvedUnit,
        siPreviewText: isTemperatureKelvin
            ? Number(siVal.toPrecision(digits)).toString()
            : formatSiScientificNumber(siVal, digits),
        siCopyText: isTemperatureKelvin
            ? Number(siVal.toPrecision(12)).toString()
            : formatSiScientificNumber(siVal, 12),
        reasonText: quantity.note ?? null,
    };
}

export interface LocalizedQuantityInvalidity {
    readonly pill: BilingualCopy;
    readonly tone: FinalBadgeTone;
    readonly detail: BilingualCopy | null;
}

/**
 * Maps any non-`ok` `QuantityResult` to a compact localized status pill (shown inline)
 * and a complete bilingual physical explanation (shown strictly inside the `(i)` popover,
 * never dumped inline as raw multi-clause English).
 */
export function localizeQuantityInvalidity(
    quantity: QuantityResult | null | undefined,
): LocalizedQuantityInvalidity {
    if (!quantity) {
        return {
            pill: biCopy('--', '--'),
            tone: 'muted',
            detail: null,
        };
    }

    const r = (quantity.reason ?? '').toLowerCase();

    if (
        r.includes('kappa >= 1') ||
        r.includes('sigma_dw <= 0') ||
        r.includes('negative-wall-energy')
    ) {
        return {
            pill: biCopy('N/A (\u03ba \u2265 1)', '\u4e0d\u9002\u7528 (\u03ba \u2265 1)'),
            tone: 'warn',
            detail: biCopy(
                'At \u03ba \u2265 1 (\u03c3_DW \u2264 0), negative chiral domain-wall energy drives spontaneous spin spirals or stripe domains; the isolated-bubble Thiele length l_c = \u03c3_DW / (\u03bc\u2080 M_s\u00b2) is non-positive and not applicable (inspect bare l_c,0 for reference).',
                '\u5f53 \u03ba \u2265 1 (\u03c3_DW \u2264 0) \u65f6\uff0c\u624b\u6027\u78c1\u7574\u58c1\u80fd\u4e3a\u8d1f\u5e76\u81ea\u53d1\u589e\u6b96\u4e3a\u87ba\u65cb\u6216\u8ff7\u5bab\u6761\u7eb9\u6001\uff1b\u5b64\u7acb\u78c1\u6ce1 Thiele \u7279\u5f81\u957f\u5ea6 l_c = \u03c3_DW / (\u03bc\u2080 M_s\u00b2) \u4e0d\u518d\u9002\u7528\uff08\u53ef\u53c2\u8003\u65e0\u624b\u6027\u57fa\u51c6\u5c3a\u5ea6 l_c,0\uff09\u3002',
            ),
        };
    }

    if (r.includes('k_eff <= 0') || r.includes('in-plane')) {
        return {
            pill: biCopy('N/A (K_eff \u2264 0)', '\u4e0d\u9002\u7528 (K_eff \u2264 0)'),
            tone: 'muted',
            detail: biCopy(
                'Effective perpendicular anisotropy K_eff \u2264 0 (easy-plane / in-plane magnetization regime); perpendicular PMA domain-wall scales do not apply.',
                '\u6709\u6548\u5782\u76f4\u5404\u5411\u5f02\u6027 K_eff \u2264 0\uff08\u5904\u4e8e\u6613\u9762/\u9762\u5185\u78c1\u5316\u533a\u95f4\uff09\uff0c\u5782\u76f4\u78c1\u5316 (PMA) \u7574\u58c1\u7279\u5f81\u91cf\u4e0d\u9002\u7528\u3002',
            ),
        };
    }

    if (r.includes('d === 0') || r.includes('d != 0') || r.includes('no dmi')) {
        return {
            pill: biCopy('N/A (D = 0)', '\u4e0d\u9002\u7528 (D = 0)'),
            tone: 'muted',
            detail: biCopy(
                'Effective DMI vanishes (D = 0); chiral helical pitch and DMI-driven wall scales are undefined in centrosymmetric systems.',
                '\u6709\u6548 DMI \u4e3a\u96f6 (D = 0)\uff0c\u4e2d\u5fc3\u5bf9\u79f0\u4f53\u7cfb\u4e0d\u5b58\u5728\u624b\u6027\u87ba\u65cb\u5468\u671f\u4e0e DMI \u884d\u751f\u7279\u5f81\u5c3a\u5ea6\u3002',
            ),
        };
    }

    if (r.includes('k_u1 <= 0')) {
        return {
            pill: biCopy('N/A (K_u1 \u2264 0)', '\u4e0d\u9002\u7528 (K_u1 \u2264 0)'),
            tone: 'muted',
            detail: biCopy(
                'Uniaxial magnetocrystalline constant K_u1 \u2264 0; bare perpendicular crystalline easy-axis scales do not apply.',
                '\u5355\u8f74\u78c1\u6676\u5404\u5411\u5f02\u6027\u5e38\u6570 K_u1 \u2264 0\uff0c\u672c\u5f81\u5355\u8f74\u5782\u76f4\u6613\u8f74\u7279\u5f81\u5c3a\u5ea6\u4e0d\u9002\u7528\u3002',
            ),
        };
    }

    if (r.includes('nz = 1') || r.includes('single 2d') || r.includes('single-layer')) {
        return {
            pill: biCopy('Bypassed (Nz = 1)', '\u5df2\u8c41\u514d (Nz = 1)'),
            tone: 'muted',
            detail: biCopy(
                'Single-layer 2D slab (Nz = 1) has zero vertical finite-difference derivative along z.',
                '\u4e8c\u7ef4\u5355\u5c42\u7f51\u683c (Nz = 1) \u5728\u539a\u5ea6 z \u65b9\u5411\u65e0\u6709\u9650\u5dee\u5206\u5bfc\u6570\uff0c\u7eb5\u5411\u6b65\u957f\u6bd4\u81ea\u52a8\u8c41\u514d\u3002',
            ),
        };
    }

    if (r.includes('thickness t not provided')) {
        return {
            pill: biCopy('N/A (No t)', '\u9700\u8f93\u5165\u539a\u5ea6 t'),
            tone: 'muted',
            detail: biCopy(
                'Film thickness t is required to evaluate thickness-dependent ratios.',
                '\u9700\u63d0\u4f9b\u8584\u819c\u539a\u5ea6 t \u65b9\u53ef\u8ba1\u7b97\u4e0e\u539a\u5ea6\u76f8\u5173\u7684\u65e0\u91cf\u7eb2\u6bd4\u503c\u3002',
            ),
        };
    }

    if (
        r.includes('saturat') ||
        r.includes('b_ext') ||
        r.includes('collinear') ||
        r.includes('stiffness')
    ) {
        return {
            pill: biCopy('Unsaturated', '\u672a\u8fbe\u9971\u548c\u573a'),
            tone: 'muted',
            detail: biCopy(
                'Applied bias field B_ext is below the collinear saturation threshold required for this Kittel FMR branch.',
                '\u5f53\u524d\u5916\u52a0\u504f\u7f6e\u573a B_ext \u4f4e\u4e8e\u8be5\u6784\u578b\u7684\u5171\u7ebf\u9971\u548c\u9608\u503c\uff0c\u9971\u548c\u6001 Kittel \u5171\u632f\u5206\u652f\u4e0d\u9002\u7528\u3002',
            ),
        };
    }

    if (r.includes('t === 0') || r.includes('requires t > 0')) {
        return {
            pill: biCopy('N/A (T = 0 K)', '\u4e0d\u9002\u7528 (T = 0 K)'),
            tone: 'muted',
            detail: biCopy(
                'Deterministic zero-temperature limit (T = 0 K); stochastic Brown thermal noise and thermal barrier ratio require T > 0 K.',
                '\u5f53\u524d\u4e3a\u96f6\u6e29\u786e\u5b9a\u6027\u6781\u9650 (T = 0 K)\uff0cBrown \u968f\u673a\u70ed\u573a\u5747\u65b9\u6839\u4e0e\u70ed\u7a33\u5b9a\u56e0\u5b50\u4ec5\u5728\u6709\u9650\u6e29\u5ea6 T > 0 K \u4e0b\u6709\u5b9a\u4e49\u3002',
            ),
        };
    }

    if (r.includes('v_cell, dt') || r.includes('brown stochastic')) {
        return {
            pill: biCopy('Needs \u0394t & \u03b1', '\u9700\u8f93\u5165 \u0394t \u4e0e \u03b1'),
            tone: 'muted',
            detail: biCopy(
                'Evaluating Brown stochastic thermal field RMS requires valid cell volume V_cell, fixed step \u0394t > 0, M_s > 0, and Gilbert damping \u03b1.',
                '\u8ba1\u7b97 Brown \u968f\u673a\u70ed\u573a\u5747\u65b9\u6839\u9700\u540c\u65f6\u63d0\u4f9b\u6709\u6548\u7f51\u683c\u4f53\u79ef V_cell\u3001\u56fa\u5b9a\u65f6\u95f4\u6b65\u957f \u0394t > 0\u3001M_s > 0 \u4e0e\u963b\u5c3c \u03b1\u3002',
            ),
        };
    }

    if (r.includes('alpha') && r.includes('0')) {
        return {
            pill: biCopy('N/A (\u03b1 = 0)', '\u4e0d\u9002\u7528 (\u03b1 = 0)'),
            tone: 'muted',
            detail: biCopy(
                'Requires positive Gilbert damping \u03b1 > 0 (diverges or vanishes at \u03b1 = 0).',
                '\u8be5\u52a8\u529b\u5b66\u7279\u5f81\u91cf\u9700\u8981\u6b63\u503c Gilbert \u963b\u5c3c \u03b1 > 0\uff08\u5728 \u03b1 = 0 \u65f6\u53d1\u6563\u6216\u9000\u5316\uff09\u3002',
            ),
        };
    }

    if (r.includes('spin-reorientation') || r.includes('no physical thickness') || r.includes('t_srt')) {
        return {
            pill: biCopy('No SRT', '\u65e0\u91cd\u53d6\u5411\u8f6c\u53d8'),
            tone: 'muted',
            detail: biCopy(
                'Surface and net volume/shape anisotropies do not oppose one another across positive film thickness (no spin-reorientation crossover t_SRT > 0).',
                '\u5f53\u524d\u754c\u9762\u5404\u5411\u5f02\u6027\u4e0e\u4f53\u76f8/\u9000\u78c1\u9879\u5728\u6b63\u819c\u539a\u533a\u95f4\u4e0d\u53d1\u751f\u7b26\u53f7\u62b5\u6d88\uff0c\u4e0d\u5b58\u5728\u6b63\u503c\u81ea\u65cb\u91cd\u53d6\u5411\u4e34\u754c\u539a\u5ea6 t_SRT\u3002',
            ),
        };
    }

    return {
        pill:
            quantity.status === 'invalid'
                ? biCopy('Invalid', '\u53c2\u6570\u65e0\u6548')
                : biCopy('N/A', '\u4e0d\u9002\u7528'),
        tone: quantity.status === 'invalid' ? 'warn' : 'muted',
        detail:
            quantity.status === 'invalid'
                ? biCopy(
                      'Quantity lies outside the valid physical domain for the current input parameters.',
                      '\u5f53\u524d\u8f93\u5165\u53c2\u6570\u7ec4\u5408\u8d85\u51fa\u8be5\u7269\u7406\u91cf\u7684\u6709\u6548\u5b9a\u4e49\u57df\u3002',
                  )
                : biCopy(
                      'Quantity is not applicable under the active symmetry, regime, or parameter tuple.',
                      '\u8be5\u7269\u7406\u91cf\u5728\u5f53\u524d\u5bf9\u79f0\u6027\u3001\u78c1\u76f8\u533a\u95f4\u6216\u53c2\u6570\u8bbe\u5b9a\u4e0b\u4e0d\u9002\u7528\u3002',
                  ),
    };
}

export function formatScalarReadout(val: number | null | undefined, digits = 5): string {
    if (val === null || val === undefined || !Number.isFinite(val)) {
        return 'N/A';
    }
    const clean = val === 0 ? 0 : val;
    if (clean === 0) {
        return '0';
    }
    const abs = Math.abs(clean);
    if (abs >= 1e5 || abs < 1e-3) {
        return formatSiScientificNumber(clean, Math.max(2, digits - 1));
    }
    return Number(clean.toPrecision(digits)).toString();
}

export function formatDeltaBadgeText(delta: QuantityDeltaResult | undefined): string | null {
    if (!delta || !delta.comparable || delta.absDelta === null) {
        return null;
    }
    if (delta.direction === 'unchanged' || delta.absDelta === 0) {
        return '0%';
    }
    const sign = delta.absDelta > 0 ? '+' : '';
    if (delta.percentDelta !== null) {
        return `${sign}${Number(delta.percentDelta.toPrecision(3))}%`;
    }
    if (delta.zeroBaselineNonZeroDelta) {
        return `${sign}${formatScalarReadout(delta.absDelta, 3)} (from 0)`;
    }
    return `${sign}${formatScalarReadout(delta.absDelta, 3)}`;
}

export type ConciseRegimeAxisKind = 'pma' | 'in-plane' | 'compensated' | 'pending';

export interface ConciseRegimeSummary {
    readonly axisKind: ConciseRegimeAxisKind;
    readonly axisBadge: BilingualCopy;
    readonly chiralBadge: BilingualCopy;
    readonly summaryLine: BilingualCopy;
    readonly tone: FinalBadgeTone;
}

export function describeConciseRegime(
    statics: CoreStaticOutput | null | undefined,
): ConciseRegimeSummary {
    if (!statics || !statics.valid) {
        return {
            axisKind: 'pending',
            axisBadge: biCopy('Awaiting Inputs', '等待有效输入'),
            chiralBadge: biCopy('Pending', '待计算'),
            summaryLine: biCopy(
                'Provide positive saturation magnetization and exchange stiffness with finite uniaxial anisotropy to classify magnetic stability.',
                '请输入正值饱和磁化强度、交换刚度与有限单轴各向异性以判定磁相稳定区间。',
            ),
            tone: 'muted',
        };
    }

    const qText =
        statics.Q.status === 'ok' && statics.Q.value !== null
            ? formatScalarReadout(statics.Q.value, 3)
            : 'N/A';
    const kappaVal =
        statics.kappa.status === 'ok' && statics.kappa.value !== null ? statics.kappa.value : null;
    const kappaText = kappaVal !== null ? formatScalarReadout(kappaVal, 3) : null;

    let axisKind: ConciseRegimeAxisKind = 'pma';
    let axisBadge = biCopy('PMA', '垂直易轴 PMA');
    if (statics.easyAxisRegime === 'in-plane') {
        axisKind = 'in-plane';
        axisBadge = biCopy('Easy-Plane', '易面状态');
    } else if (statics.easyAxisRegime === 'compensated') {
        axisKind = 'compensated';
        axisBadge = biCopy('Compensated', '退磁补偿态');
    }

    if (statics.chiralRegime === 'spontaneous-chiral-stripe') {
        return {
            axisKind,
            axisBadge,
            chiralBadge: biCopy('Chiral Stripe / Spiral', '自发手性条纹/螺旋'),
            summaryLine: biCopy(
                `Q = ${qText}, \u03ba = ${kappaText ?? '\u2265 1'} (\u2265 1): negative domain-wall energy drives spontaneous spin spirals or skyrmion lattices.`,
                `Q = ${qText}，\u03ba = ${kappaText ?? '\u2265 1'} (\u2265 1)：手性畴壁能为负，倾向自发形成螺旋自旋态或斯格明子晶格。`,
            ),
            tone: 'warn',
        };
    }

    if (
        statics.chiralRegime === 'metastable-chiral-pma' ||
        (kappaVal !== null &&
            kappaVal > 0 &&
            statics.K_eff.value !== null &&
            statics.K_eff.value > 0)
    ) {
        return {
            axisKind,
            axisBadge,
            chiralBadge: biCopy('Metastable Skyrmion / DW', '亚稳手性畴壁/斯格明子'),
            summaryLine: biCopy(
                `Q = ${qText}${kappaText ? `, \u03ba = ${kappaText}` : ''} (0 < \u03ba < 1): positive chiral wall energy stabilizes isolated skyrmions and chiral walls.`,
                `Q = ${qText}${kappaText ? `，\u03ba = ${kappaText}` : ''} (0 < \u03ba < 1)：正手性畴壁能区间，支持孤立亚稳斯格明子与手性畴壁。`,
            ),
            tone: 'ok',
        };
    }

    if (statics.easyAxisRegime === 'in-plane') {
        return {
            axisKind,
            axisBadge,
            chiralBadge: biCopy('Demag-Dominated In-Plane', '静磁退磁主导面内'),
            summaryLine: biCopy(
                `Q = ${qText} (< 1): magnetostatic shape demagnetization overcomes uniaxial anisotropy.`,
                `Q = ${qText} (< 1)：静磁形状退磁能超过单轴磁晶各向异性，磁化倾向面内。`,
            ),
            tone: 'ok',
        };
    }

    return {
        axisKind,
        axisBadge,
        chiralBadge: biCopy('Achiral Symmetric DW', '无手性对称畴壁'),
        summaryLine: biCopy(
            `Q = ${qText}, D = 0: centrosymmetric regime with classical Bloch/N\u00e9el domain walls.`,
            `Q = ${qText}，有效 DMI 为零：中心对称体系，形成经典对称畴壁。`,
        ),
        tone: 'ok',
    };
}

const GAMMA_MUMAX3_REF = 1.7595e11;
const GAMMA_CODATA_REF = 1.76085963023e11;
const G_CODATA_REF = 2.00231930436256;

function findCaseInsensitiveScalar(
    scalars: Readonly<Record<string, number>>,
    candidates: readonly string[],
): number | undefined {
    const entries = Object.entries(scalars);
    for (const cand of candidates) {
        const target = cand.toLowerCase();
        for (const [k, v] of entries) {
            if (k.toLowerCase() === target && Number.isFinite(v)) {
                return v;
            }
        }
    }
    return undefined;
}

/**
 * Builds a concise active physical parameter summary string for 1D/2D chart Lightbox
 * headers and downloaded `.png` / `.svg` metadata headers.
 */
export function buildActiveParameterSubtitle(
    store: CalculatorStore,
    extraClause?: string,
): string {
    const f = store.fields;
    const parts: string[] = [];
    const ms = f.M_s.siValue.value;
    const aex = f.A_ex.siValue.value;
    const ku1 = f.K_u1.siValue.value;
    const dInd = f.D_ind.siValue.value;
    const dBulk = f.D_bulk.siValue.value;
    const tVal = f.t.siValue.value;

    if (ms !== null && Number.isFinite(ms)) {
        parts.push(`M_s=${formatScalarReadout(ms * 1e-3, 4)} kA/m`);
    }
    if (aex !== null && Number.isFinite(aex)) {
        parts.push(`A_ex=${formatScalarReadout(aex * 1e12, 4)} pJ/m`);
    }
    if (ku1 !== null && Number.isFinite(ku1)) {
        parts.push(`K_u1=${formatScalarReadout(ku1 * 1e-3, 4)} kJ/m\u00b3`);
    }
    if (dBulk !== null && dBulk !== 0) {
        parts.push(`D_bulk=${formatScalarReadout(dBulk * 1e3, 4)} mJ/m\u00b2`);
    } else if (dInd !== null && Number.isFinite(dInd)) {
        const convTag = store.dmiSignConvention.value === 'bls-cycloid' ? 'BLS' : 'MuMax3';
        parts.push(`D_ind=${formatScalarReadout(dInd * 1e3, 4)} mJ/m\u00b2 (${convTag})`);
    }
    if (tVal !== null && Number.isFinite(tVal) && tVal > 0) {
        parts.push(`t=${formatScalarReadout(tVal * 1e9, 3)} nm`);
    }
    const isZh = localeSignal.value === 'zh-CN';
    parts.push(
        store.demagMode.value === 'aharoni-prism'
            ? isZh
                ? '三维棱柱'
                : '3D Prism'
            : isZh
              ? '无限大薄膜'
              : 'Thin-Film',
    );
    if (extraClause && extraClause.trim().length > 0) {
        parts.push(extraClause.trim());
    }
    return parts.join(' | ');
}

/**
 * Applies all supported extracted `.mx3` parameters (statics, mesh, PBC, spintronics/SOT/STT,
 * thermal, GammaLL, and dynamic/FMR `sinc` excitations) from `Mx3DiagnosticsReport` into
 * `CalculatorStore`, returning a human-readable summary of populated parameter assignments.
 */
export function applyExtractedMx3ToStore(
    store: CalculatorStore,
    report: Mx3DiagnosticsReport,
): readonly string[] {
    const ext = report.parseResult.extracted;
    const scalars = report.parseResult.scalars;
    const f = store.fields;
    const applied: string[] = [];

    const hasPrimaryMaterialAssignment =
        (ext.Msat !== undefined && Number.isFinite(ext.Msat.value) && ext.Msat.value > 0) ||
        (ext.Aex !== undefined && Number.isFinite(ext.Aex.value) && ext.Aex.value > 0);

    if (ext.Msat && Number.isFinite(ext.Msat.value) && ext.Msat.value > 0) {
        f.M_s.setSiValue(ext.Msat.value);
        applied.push(`Msat=${formatScalarReadout(ext.Msat.value, 4)} A/m`);
    }
    if (ext.Aex && Number.isFinite(ext.Aex.value) && ext.Aex.value > 0) {
        f.A_ex.setSiValue(ext.Aex.value);
        applied.push(`Aex=${formatScalarReadout(ext.Aex.value, 4)} J/m`);
    }
    if (ext.Ku1 && Number.isFinite(ext.Ku1.value)) {
        f.K_u1.setSiValue(ext.Ku1.value);
        applied.push(`Ku1=${formatScalarReadout(ext.Ku1.value, 4)} J/m\u00b3`);
    } else if (hasPrimaryMaterialAssignment) {
        // In MuMax3 engine semantics, omitted Ku1 defaults to 0 J/m^3 (never retain a stale prior preset's anisotropy).
        f.K_u1.setSiValue(0);
    }
    if (
        ext.Dind &&
        Number.isFinite(ext.Dind.value) &&
        ext.Dbulk &&
        Number.isFinite(ext.Dbulk.value) &&
        ext.Dind.value !== 0 &&
        ext.Dbulk.value !== 0
    ) {
        // Keep Core form in a valid single-channel DMI state while static .mx3 audit still flags the script error.
        store.setDmiSignConvention('mumax3-lifshitz');
        store.setActiveDmiSymmetry('interfacial');
        f.D_ind.setSiValue(ext.Dind.value);
        f.D_bulk.setSiValue(0);
        applied.push(`Dind=${formatScalarReadout(ext.Dind.value, 4)} J/m\u00b2`);
    } else {
        if (ext.Dind && Number.isFinite(ext.Dind.value)) {
            store.setDmiSignConvention('mumax3-lifshitz');
            if (!ext.Dbulk) {
                store.setActiveDmiSymmetry('interfacial');
                f.D_bulk.setSiValue(0);
            }
            f.D_ind.setSiValue(ext.Dind.value);
            applied.push(`Dind=${formatScalarReadout(ext.Dind.value, 4)} J/m\u00b2`);
        }
        if (ext.Dbulk && Number.isFinite(ext.Dbulk.value)) {
            if (!ext.Dind) {
                store.setActiveDmiSymmetry('bulk');
                f.D_ind.setSiValue(0);
            }
            f.D_bulk.setSiValue(ext.Dbulk.value);
            applied.push(`Dbulk=${formatScalarReadout(ext.Dbulk.value, 4)} J/m\u00b2`);
        }
    }
    if (!ext.Dind && !ext.Dbulk && hasPrimaryMaterialAssignment) {
        // In MuMax3 engine semantics, omitted Dind and Dbulk default to 0 J/m^2.
        store.setDmiSignConvention('mumax3-lifshitz');
        f.D_ind.setSiValue(0);
        f.D_bulk.setSiValue(0);
    }
    if (ext.alpha && Number.isFinite(ext.alpha.value) && ext.alpha.value >= 0) {
        f.alpha.setSiValue(ext.alpha.value);
        applied.push(`\u03b1=${formatScalarReadout(ext.alpha.value, 4)}`);
    } else if (hasPrimaryMaterialAssignment) {
        f.alpha.setSiValue(0);
    }
    if (ext.GammaLL && Number.isFinite(ext.GammaLL.value) && ext.GammaLL.value > 0) {
        const gVal = ext.GammaLL.value;
        if (Math.abs(gVal - GAMMA_MUMAX3_REF) / GAMMA_MUMAX3_REF <= 1e-4) {
            store.gammaMode.value = 'mumax3';
        } else if (Math.abs(gVal - GAMMA_CODATA_REF) / GAMMA_CODATA_REF <= 1e-4) {
            store.gammaMode.value = 'codata';
        } else {
            const effG = (gVal / GAMMA_CODATA_REF) * G_CODATA_REF;
            if (Number.isFinite(effG) && effG > 0) {
                store.gammaMode.value = 'g-factor';
                f.g_factor.setSiValue(effG);
            }
        }
        applied.push(`GammaLL=${formatScalarReadout(gVal, 4)} rad/(s\u00b7T)`);
    } else if (hasPrimaryMaterialAssignment) {
        // MuMax3 defaults omitted GammaLL to 1.7595e11 rad/(s*T) ('mumax3' mode).
        store.gammaMode.value = 'mumax3';
    }
    if (ext.Temp && Number.isFinite(ext.Temp.value) && ext.Temp.value >= 0) {
        f.T.setSiValue(ext.Temp.value);
        applied.push(`Temp=${formatScalarReadout(ext.Temp.value, 4)} K`);
    }
    if (ext.FixDt && Number.isFinite(ext.FixDt.value) && ext.FixDt.value > 0) {
        f.dt.setSiValue(ext.FixDt.value);
        applied.push(`FixDt=${formatScalarReadout(ext.FixDt.value, 4)} s`);
    }

    // Static or dynamic/sinc B_ext + FMR FFT sampling parameters
    const applyBiasVector = (bx: number, by: number, bz: number): void => {
        if (!Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz)) return;
        f.B_z.setSiValue(bz);
        const bMag = Math.hypot(bx, by, bz);
        if (Number.isFinite(bMag)) {
            f.B_ext.setSiValue(bMag);
            store.enableStaticBext.value = bMag > 0;
            if (bMag > 0) {
                const xyMag = Math.hypot(bx, by);
                const thetaDeg = (Math.atan2(xyMag, bz) * 180) / Math.PI;
                if (Number.isFinite(thetaDeg)) {
                    f.theta_B_deg.setSiValue(thetaDeg);
                }
                const phiDeg = xyMag > 0 ? (Math.atan2(by, bx) * 180) / Math.PI : 0;
                if (Number.isFinite(phiDeg)) {
                    f.phi_B_deg.setSiValue(phiDeg);
                }
            }
        }
    };

    if (ext.B_ext) {
        const [bx, by, bz] = ext.B_ext.value;
        applyBiasVector(bx, by, bz);
        applied.push(`B_ext=(${formatScalarReadout(bx, 3)},${formatScalarReadout(by, 3)},${formatScalarReadout(bz, 3)}) T`);
    } else if (ext.dynamicExcitation) {
        const dyn = ext.dynamicExcitation;
        const [bx, by, bz] = dyn.staticBias;
        applyBiasVector(bx, by, bz);
        const rfAmp = dyn.rfAmplitude ?? findCaseInsensitiveScalar(scalars, ['B_rf', 'Brf', 'b_rf']);
        const fMax = dyn.fMaxHz ?? findCaseInsensitiveScalar(scalars, ['f_max', 'fmax', 'f_cut', 'fcut']);
        const t0Val = dyn.t0Sec ?? findCaseInsensitiveScalar(scalars, ['t_0', 't0']);

        if (rfAmp !== undefined && Number.isFinite(rfAmp) && rfAmp >= 0) {
            f.B_rf.setSiValue(rfAmp);
        }
        if (fMax !== undefined && Number.isFinite(fMax) && fMax > 0) {
            f.f_max.setSiValue(fMax);
        }
        if (t0Val !== undefined && Number.isFinite(t0Val) && t0Val >= 0) {
            f.t_0.setSiValue(t0Val);
        }
        applied.push(
            fMax !== undefined && fMax > 0
                ? `B_ext(${dyn.kind}, f_max=${formatScalarReadout(fMax * 1e-9, 3)} GHz)`
                : `B_ext(${dyn.kind})`,
        );
    }

    if (
        ext.tableAutoSaveDt &&
        Number.isFinite(ext.tableAutoSaveDt.value) &&
        ext.tableAutoSaveDt.value > 0
    ) {
        f.dt_sample.setSiValue(ext.tableAutoSaveDt.value);
        if (ext.dynamicExcitation) {
            applied.push(`dt_samp=${formatScalarReadout(ext.tableAutoSaveDt.value * 1e12, 3)} ps`);
        }
    }
    if (
        ext.dynamicExcitation &&
        ext.runDuration &&
        Number.isFinite(ext.runDuration.value) &&
        ext.runDuration.value > 0
    ) {
        f.T_total.setSiValue(ext.runDuration.value);
        applied.push(`T_tot=${formatScalarReadout(ext.runDuration.value * 1e9, 3)} ns`);
    }

    // Current / SOT (Slonczewski) / Zhang-Li STT extraction
    if (
        ext.FreeLayerThickness &&
        Number.isFinite(ext.FreeLayerThickness.value) &&
        ext.FreeLayerThickness.value > 0
    ) {
        f.t_FM.setSiValue(ext.FreeLayerThickness.value);
        applied.push(`tFM=${formatScalarReadout(ext.FreeLayerThickness.value * 1e9, 3)} nm`);
    }

    const hasFixedLayer =
        ext.FixedLayer !== undefined &&
        Math.hypot(ext.FixedLayer.value[0], ext.FixedLayer.value[1], ext.FixedLayer.value[2]) > 0;
    const hasSlonIndicators =
        hasFixedLayer ||
        (ext.FreeLayerThickness !== undefined && ext.FreeLayerThickness.value > 0) ||
        ext.FixedLayerPosition !== undefined ||
        ext.Lambda !== undefined ||
        ext.EpsilonPrime !== undefined;
    const disableZl = ext.DisableZhangLiTorque?.value === true;
    const disableSlon = ext.DisableSlonczewskiTorque?.value === true;

    if (ext.J) {
        const [jx, jy, jz] = ext.J.value;
        if (Number.isFinite(jx) && Number.isFinite(jy) && Number.isFinite(jz)) {
            const jMag = Math.hypot(jx, jy, jz);
            const signedScalarJ =
                jx === 0 && jy === 0 ? jz : jy === 0 && jz === 0 ? jx : jMag;
            if (Number.isFinite(signedScalarJ)) {
                f.J.setSiValue(signedScalarJ);
                applied.push(`J=${formatScalarReadout(signedScalarJ, 4)} A/m\u00b2`);
            }
        }
    }

    const hasInPlaneCurrent =
        ext.J !== undefined && (ext.J.value[0] !== 0 || ext.J.value[1] !== 0);
    const parsedLambda =
        ext.Lambda !== undefined && Number.isFinite(ext.Lambda.value) && ext.Lambda.value > 0
            ? ext.Lambda.value
            : 1;
    const fixedVec = ext.FixedLayer?.value;
    const fixedNorm =
        fixedVec !== undefined ? Math.hypot(fixedVec[0], fixedVec[1], fixedVec[2]) : 0;
    const hasOutOfPlaneFixedLayer =
        fixedVec !== undefined && fixedNorm > 0 && Math.abs(fixedVec[2]) / fixedNorm > 0.25;
    // Distinguish perpendicular / asymmetric MTJ Slonczewski STT (Lambda != 1 or OOP FixedLayer)
    // from Lambda = 1 in-plane-spin-Hall SOT mapping (`FixedLayer = vector(0, -1, 0)`, `Lambda = 1`).
    const isNativeMtjSlon =
        !disableSlon &&
        hasSlonIndicators &&
        (Math.abs(parsedLambda - 1) > 1e-6 || hasOutOfPlaneFixedLayer);
    const isNativeSlonSot = !disableSlon && hasSlonIndicators && !isNativeMtjSlon;
    const isCustomFieldSot =
        ext.hasCustomFieldTerm &&
        (findCaseInsensitiveScalar(scalars, ['theta_SH', 'B_SOT_DL']) !== undefined ||
            report.parseResult.variables.some((v) => v.name.toLowerCase().includes('sot')) ||
            report.parseResult.skipped.some((s) => /\b(p_sot|b_sot)\b/i.test(s.statement)));
    const isSotActive = isNativeSlonSot || isCustomFieldSot;
    const isZhangLiActive =
        !disableZl &&
        (ext.xi !== undefined ||
            disableSlon ||
            (!hasSlonIndicators && hasInPlaneCurrent && ext.Pol !== undefined));

    if (isNativeMtjSlon) {
        store.enableMtj.value = true;
        store.mtjLambda.value = parsedLambda;
        if (ext.EpsilonPrime && Number.isFinite(ext.EpsilonPrime.value)) {
            store.mtjEpsilonPrime.value = ext.EpsilonPrime.value;
        }
        if (ext.FixedLayerPosition?.value === 'FIXEDLAYER_BOTTOM') {
            store.mtjFixedLayerPos.value = 'BOTTOM';
        } else if (ext.FixedLayerPosition?.value === 'FIXEDLAYER_TOP') {
            store.mtjFixedLayerPos.value = 'TOP';
        }
        if (fixedVec !== undefined && fixedNorm > 0) {
            store.mtjFixedLayerVec.value = [
                fixedVec[0] / fixedNorm,
                fixedVec[1] / fixedNorm,
                fixedVec[2] / fixedNorm,
            ];
        }
        if (!isCustomFieldSot) {
            store.enableSot.value = false;
        }
    } else if (disableSlon) {
        store.enableMtj.value = false;
    }

    if (isSotActive) {
        store.enableSot.value = true;
    } else if (disableSlon) {
        store.enableSot.value = false;
    }
    if (isZhangLiActive) {
        store.enableZhangLi.value = true;
    } else if (disableZl) {
        store.enableZhangLi.value = false;
    }

    if (ext.Pol && Number.isFinite(ext.Pol.value)) {
        const polVal = ext.Pol.value;
        if (isNativeSlonSot && Math.abs(polVal) <= 2) {
            f.theta_SH.setSiValue(polVal);
            if (
                ext.EpsilonPrime &&
                Number.isFinite(ext.EpsilonPrime.value) &&
                polVal !== 0
            ) {
                // MuMax3 cuda/slonczewski2.cu: at m perp p, epsilon = Pol * Lambda^2 / (Lambda^2 + 1)
                // (= Pol / 2 for Lambda = 1), while epsilonPrime is unscaled, so eta_FL = ((Lambda^2 + 1) / Lambda^2) * EpsilonPrime / Pol.
                const lam = parsedLambda;
                const slonScale = (lam * lam + 1) / (lam * lam);
                const etaRatio = (slonScale * ext.EpsilonPrime.value) / polVal;
                if (Number.isFinite(etaRatio) && Math.abs(etaRatio) <= 10) {
                    f.eta_FL.setSiValue(etaRatio);
                }
            }
        }
        if ((isNativeMtjSlon || isZhangLiActive || !isNativeSlonSot) && Math.abs(polVal) <= 1) {
            f.Pol.setSiValue(polVal);
        }
        applied.push(`Pol=${formatScalarReadout(polVal, 4)}`);
    }
    if (ext.xi && Number.isFinite(ext.xi.value)) {
        f.xi.setSiValue(ext.xi.value);
        applied.push(`\u03be=${formatScalarReadout(ext.xi.value, 4)}`);
    }
    if (ext.Lambda && Number.isFinite(ext.Lambda.value) && ext.Lambda.value > 0) {
        applied.push(`Lambda=${formatScalarReadout(ext.Lambda.value, 4)}`);
    }
    if (hasFixedLayer && ext.FixedLayer) {
        const [fx, fy, fz] = ext.FixedLayer.value;
        applied.push(
            `FixedLayer=(${formatScalarReadout(fx, 2)},${formatScalarReadout(fy, 2)},${formatScalarReadout(fz, 2)})`,
        );
    }

    if (ext.grid && ext.cellSize) {
        f.Nx.setSiValue(ext.grid.Nx);
        f.Ny.setSiValue(ext.grid.Ny);
        f.Nz.setSiValue(ext.grid.Nz);
        f.dx.setSiValue(ext.cellSize.dx);
        f.dy.setSiValue(ext.cellSize.dy);
        f.dz.setSiValue(ext.cellSize.dz);
        if (ext.cellSize.dx > 0 && ext.grid.Nx >= 1) {
            f.Lx.setSiValue(ext.grid.Nx * ext.cellSize.dx);
        }
        if (ext.cellSize.dy > 0 && ext.grid.Ny >= 1) {
            f.Ly.setSiValue(ext.grid.Ny * ext.cellSize.dy);
        }
        if (ext.cellSize.dz > 0 && ext.grid.Nz >= 1) {
            const slabLz = ext.grid.Nz * ext.cellSize.dz;
            f.Lz.setSiValue(slabLz);
            f.t.setSiValue(slabLz);
        }
        applied.push(
            `Grid=${ext.grid.Nx}\u00d7${ext.grid.Ny}\u00d7${ext.grid.Nz} (${formatScalarReadout(ext.cellSize.dx * 1e9, 3)} nm)`,
        );
    } else if (ext.grid) {
        f.Nx.setSiValue(ext.grid.Nx);
        f.Ny.setSiValue(ext.grid.Ny);
        f.Nz.setSiValue(ext.grid.Nz);
        applied.push(`Grid=${ext.grid.Nx}\u00d7${ext.grid.Ny}\u00d7${ext.grid.Nz}`);
    } else if (ext.cellSize) {
        f.dx.setSiValue(ext.cellSize.dx);
        f.dy.setSiValue(ext.cellSize.dy);
        f.dz.setSiValue(ext.cellSize.dz);
        applied.push(`Cell=${formatScalarReadout(ext.cellSize.dx * 1e9, 3)} nm`);
    }
    if (ext.pbc) {
        f.PBC_x.setSiValue(ext.pbc.rx);
        f.PBC_y.setSiValue(ext.pbc.ry);
        f.PBC_z.setSiValue(ext.pbc.rz);
        applied.push(`PBC=(${ext.pbc.rx},${ext.pbc.ry},${ext.pbc.rz})`);
    } else if (hasPrimaryMaterialAssignment && (ext.grid || ext.cellSize)) {
        f.PBC_x.setSiValue(0);
        f.PBC_y.setSiValue(0);
        f.PBC_z.setSiValue(0);
    }
    if (ext.pbc || ext.grid || ext.cellSize) {
        store.setDemagOverrideMode('auto');
    }

    if (applied.length > 0) {
        store.clearPresetAttributionForCustomImport();
    }

    return Object.freeze(applied);
}

/**
 * Generates feature-aware Specialized Lab navigation recommendations based on the
 * actual physical mechanisms and diagnostics detected in an imported `.mx3` script.
 */
export function recommendLabsForMx3Report(
    report: Mx3DiagnosticsReport,
): readonly Mx3LabRecommendation[] {
    const ext = report.parseResult.extracted;
    const recs: Mx3LabRecommendation[] = [];

    const hasCustomSot =
        ext.hasCustomFieldTerm &&
        (report.parseResult.variables.some((v) => v.name.toLowerCase().includes('sot')) ||
            report.parseResult.skipped.some((s) => /\b(p_sot|b_sot)\b/i.test(s.statement)));

    const hasSpintronics =
        hasCustomSot ||
        ext.J !== undefined ||
        ext.Pol !== undefined ||
        ext.xi !== undefined ||
        ext.FixedLayer !== undefined ||
        ext.FixedLayerPosition !== undefined ||
        ext.Lambda !== undefined ||
        ext.EpsilonPrime !== undefined ||
        (ext.FreeLayerThickness !== undefined && ext.FreeLayerThickness.value > 0);

    if (hasSpintronics) {
        recs.push({
            id: 'rec-spintronics',
            tabId: 'dynamics-spintronics',
            subTabId: 'spintronics',
            buttonLabel: biCopy('Dynamics & Spintronics (SOT/STT) \u2192', '\u524d\u5f80\u81ea\u65cb\u529b\u77e9\u4e0e\u7535\u6d41\u6a21\u5757 \u2192'),
            reason: biCopy(
                'Detected current / spin-torque parameters (J, Pol, FixedLayer, xi)',
                '\u68c0\u6d4b\u5230\u7535\u6d41\u4e0e\u81ea\u65cb\u529b\u77e9\u53c2\u6570 (J, Pol, FixedLayer, \u03be)',
            ),
        });
    }

    if (ext.dynamicExcitation !== undefined) {
        recs.push({
            id: 'rec-fmr',
            tabId: 'dynamics-spintronics',
            subTabId: 'fmr-dynamics',
            buttonLabel: biCopy('FMR & FFT Diagnostics \u2192', '\u524d\u5f80\u94c1\u78c1\u5171\u632f\u4e0e FFT \u8bca\u65ad \u2192'),
            reason: biCopy(
                `Detected ${ext.dynamicExcitation.kind} RF excitation on B_ext`,
                `\u68c0\u6d4b\u5230 B_ext \u9ad8\u9891\u5c04\u9891 / ${ext.dynamicExcitation.kind} \u52a8\u6001\u6fc0\u53d1`,
            ),
        });
    }

    if (
        (ext.Temp !== undefined && ext.Temp.value > 0) ||
        ext.ThermSeed !== undefined
    ) {
        recs.push({
            id: 'rec-thermal',
            tabId: 'mx3-thermal',
            subTabId: 'thermal',
            buttonLabel: biCopy('Thermal Fluctuations & Stability \u2192', '\u524d\u5f80\u70ed\u6da8\u843d\u4e0e\u6e29\u5ea6\u6807\u5ea6 \u2192'),
            reason: biCopy(
                `Detected finite-temperature Langevin settings (Temp = ${ext.Temp ? formatScalarReadout(ext.Temp.value, 4) : '>0'} K)`,
                `\u68c0\u6d4b\u5230\u6709\u9650\u6e29\u5ea6\u968f\u673a\u70ed\u6da8\u843d\u8bbe\u7f6e (Temp = ${ext.Temp ? formatScalarReadout(ext.Temp.value, 4) : '>0'} K)`,
            ),
        });
    }

    if (
        (ext.Dind !== undefined && ext.Dind.value !== 0) ||
        (ext.Dbulk !== undefined && ext.Dbulk.value !== 0)
    ) {
        recs.push({
            id: 'rec-skyrmion',
            tabId: 'plots-solvers',
            subTabId: 'skyrmion-solver',
            buttonLabel: biCopy('Skyrmion & 2D L-TEM Solver \u2192', '\u524d\u5f80\u65af\u683c\u660e\u5b50\u4e0e L-TEM \u6c42\u89e3 \u2192'),
            reason: biCopy(
                'Detected chiral DMI (Dind / Dbulk): solve skyrmion E(R) or 2D L-TEM',
                '\u68c0\u6d4b\u5230\u624b\u6027 DMI\uff1a\u53ef\u6c42\u89e3\u65af\u683c\u660e\u5b50 E(R) \u6216 L-TEM \u886c\u5ea6',
            ),
        });
    }

    if (
        report.counts.error > 0 ||
        report.counts.warning > 0 ||
        report.guidedMeshAdvisor?.triggered
    ) {
        recs.push({
            id: 'rec-mx3-audit',
            tabId: 'mx3-thermal',
            subTabId: 'mx3-audit',
            buttonLabel: biCopy('.mx3 Physics Audit & Repair \u2192', '\u67e5\u770b .mx3 \u8bca\u65ad\u4e0e\u7f51\u683c\u4fee\u590d \u2192'),
            reason: biCopy(
                `Audit found ${report.counts.error} error(s) and ${report.counts.warning} warning(s)`,
                `\u9759\u6001\u5ba1\u8ba1\u68c0\u51fa ${report.counts.error} \u9879\u9519\u8bef\u3001${report.counts.warning} \u9879\u8b66\u544a`,
            ),
        });
    }

    return Object.freeze(recs);
}

/** Localizes `.mx3` exporter codegen warnings so Chinese mode never displays raw English warning dumps. */
export function localizeMx3CodegenWarning(warningEn: string): BilingualCopy {
    const w = warningEn.toLowerCase();
    if (w.includes('zhangli2.cu')) {
        const gMatch = /active g = ([^\s]+)/i.exec(warningEn);
        const pctMatch = /by ([+-]?\d+(?:\.\d+)?%)/i.exec(warningEn);
        const polMatch = /Pol to ([^\s]+)/i.exec(warningEn);
        const gStr = gMatch?.[1] ?? 'g';
        const pctStr = pctMatch?.[1] ?? '';
        const polTail = polMatch?.[1]
            ? `若需严格对齐物理漂移速度 u_LLG，可将 MuMax3 中的 Pol 缩放为 ${polMatch[1]}（即 Pol * g / 2）。`
            : '若需严格对齐物理漂移速度 u_LLG，可将 MuMax3 中的 Pol 按 (g / 2) 缩放。';
        return biCopy(
            warningEn,
            `MuMax3 内核 cuda/zhangli2.cu 在计算 u_mx3 时硬编码了 g = 2，而当前有效 g = ${gStr} 会使物理漂移速度 u_LLG 偏移 ${pctStr}。${polTail}`,
        );
    }
    if (w.includes('dind') && w.includes('dbulk') && w.includes('simultaneously')) {
        return biCopy(
            warningEn,
            'MuMax3 不支持同时开启界面型 DMI (Dind) 与体相型 DMI (Dbulk)（底层 engine/exchange.go 会报错退出），请将其中一项设为 0。',
        );
    }
    if (w.includes('temp > 0') && w.includes('fixdt')) {
        return biCopy(
            warningEn,
            '已启用有限温度 Temp > 0 但未指定固定时间步长 FixDt：请在 MuMax3 中设置显式 FixDt > 0 并搭配 SetSolver(2) 以确保随机热场方差正确。',
        );
    }
    if (w.includes('shared-register conflict')) {
        return biCopy(
            warningEn,
            'MuMax3 全局寄存器冲突：内置 Slonczewski 与 Zhang-Li 力矩共用 J 与 Pol 寄存器，建议禁用其中一项或通过 AddFieldTerm 解耦 SOT。',
        );
    }
    if (w.includes('spin polarization should not be 0') || w.includes('pol == 0')) {
        return biCopy(
            warningEn,
            'MuMax3 运行时断言保护：底层 engine/torque.go 在 J != 0 且 Pol == 0 时会触发致命断言退出 ("spin polarization should not be 0")；当前极化率为 0 时自旋力矩为零，导出脚本已自动将 J 置为 vector(0, 0, 0)。',
        );
    }
    if (w.includes('fixedlayer_bottom')) {
        return biCopy(
            warningEn,
            'MuMax3 FIXEDLAYER_BOTTOM 极性提示：底层 slonczewski2.cu 会对底部固定层的 J_z 取反，使用时请核对类阻尼力矩符号约定。',
        );
    }
    if (w.includes('unnormalized polarization')) {
        return biCopy(
            warningEn,
            '自旋极化方向矢量未归一化 (|p| != 1)：自定义有效场表达式已按单位矢量 p_hat 归一化。',
        );
    }
    if (w.includes('aliasing') || w.includes('nyquist')) {
        return biCopy(
            warningEn,
            'FFT 频谱混叠警告：采样步长对应的 Nyquist 截止频率低于激励截止频率 f_max，请减小 TableAutoSave 采样间隔。',
        );
    }
    if (w.includes('truncat') || w.includes('t_0')) {
        return biCopy(
            warningEn,
            'Sinc 脉冲截断提示：中心延迟 t_0 偏短，建议取 t_0 >= 6 / f_max 以抑制主瓣截断频谱波纹。',
        );
    }
    if (w.includes('nonlinear') || w.includes('b_rf')) {
        return biCopy(
            warningEn,
            'FMR 射频激励幅值 B_rf 偏大，可能偏离小角度线性响应区间，建议将 B_rf 降至有效恢复场的 1% 以下。',
        );
    }
    return biCopy(
        warningEn,
        'MuMax3 脚本生成提示：请结合当前物理参数、时间步长与寄存器约定核对生成的 .mx3 配置。',
    );
}

/** Builds a Stage 3A reproducibility export bundle using pure type-only contract imports. */
export function buildExportBundleFromStore(store: CalculatorStore): CalculatorExportBundleInput {
    const fieldsObj: Partial<Record<CalculatorFieldKey, number | null>> = {};
    for (const k of Object.keys(store.fields) as CalculatorFieldKey[]) {
        fieldsObj[k] = store.fields[k].siValue.value;
    }
    if (store.gammaMode.value !== 'g-factor') {
        const effG = resolveEffectiveGFactor({ mode: store.gammaMode.value });
        if (effG.status === 'ok' && effG.value !== null) {
            fieldsObj.g_factor = effG.value;
        }
    }
    const assumed: string[] = [];
    if (
        store.confirmedZeroDmi.value &&
        store.fields.D_ind.siValue.value === null &&
        store.fields.D_bulk.siValue.value === null
    ) {
        assumed.push('D=0');
    }
    if (store.confirmedZeroAlpha.value && store.fields.alpha.siValue.value === null) {
        assumed.push('alpha=0 (1D statics)');
    }
    if (store.confirmedFallbackGamma.value !== null) {
        assumed.push(`gamma=${store.confirmedFallbackGamma.value}`);
    }
    if (
        store.lastLoadedPreset.value?.params.D_sign_convention === 'magnitude-only' &&
        store.magnitudeSignConfirmed.value
    ) {
        assumed.push(`D_sign=${store.magnitudeSignChoice.value === 1 ? '+|D|' : '-|D|'}`);
    }

    const singleId = store.singleSourcePresetId.value;
    return {
        title: 'Micromagnetic & MuMax3 Simulation Design Summary',
        presetId: singleId,
        presetCitation:
            singleId !== null
                ? (store.lastLoadedPreset.value?.citation.shortCitation ?? null)
                : null,
        dmiConvention: store.dmiSignConvention.value,
        assumedDefaults: assumed,
        fields: fieldsObj,
        statics: store.coreStatics.value,
        meshHealth: store.meshHealth.value,
        skyrmionResult: store.skyrmionWorker.result.value,
    };
}

/**
 * SSR-safe clipboard copy helper.
 * Prefers the Async Clipboard API and falls back to an offscreen read-only `<textarea>`
 * (`execCommand('copy')`) with focus preservation when `navigator.clipboard.writeText`
 * is unavailable or permission-restricted (e.g., LAN HTTP preview or headless browser).
 */
export async function copyToClipboardSafe(text: string): Promise<boolean> {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            // Fall through to offscreen textarea copy fallback.
        }
    }
    if (typeof document !== 'undefined' && document.body) {
        const prevActive =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.setAttribute('aria-hidden', 'true');
        ta.tabIndex = -1;
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        ta.style.left = '-9999px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        try {
            ta.focus({ preventScroll: true });
            ta.select();
            ta.setSelectionRange(0, text.length);
            const legacyExec = Reflect.get(document, 'execCommand') as
                | ((commandId: string) => boolean)
                | undefined;
            return typeof legacyExec === 'function' ? Boolean(legacyExec.call(document, 'copy')) : false;
        } catch {
            return false;
        } finally {
            ta.remove();
            prevActive?.focus({ preventScroll: true });
        }
    }
    return false;
}
