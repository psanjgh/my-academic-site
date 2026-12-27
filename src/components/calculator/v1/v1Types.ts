/**
 * Shared types, formatting helpers, monochromatic badge tokens, export bundle builder,
 * and provenance field mappings for Prototype V1 (Compact Tabbed Scientific Workbench).
 *
 * Strict Split B compliance: imports Stage 3A symbols via `utils/calculator` only.
 * Zero top-level browser globals. Zero U+2014 em-dashes.
 */

import {
    biCopy,
    convertFromSi,
    formatDisplayNumber,
    type BilingualCopy,
    type CalculatorExportBundleInput,
    type CalculatorFieldKey,
    type CalculatorStore,
    type QuantityDeltaResult,
    type UnitSystemMode,
} from '../../../utils/calculator/index.ts';
import type { PartialPresetFieldKey } from '../../../utils/micromag/materialsExplorer.ts';
import type {
    CoreStaticOutput,
    QuantityResult,
    ResolutionGrade,
} from '../../../utils/micromag/types.ts';

export type V1DisclosureMode = 'basic' | 'advanced';

export type V1TabId =
    | 'core-mesh'
    | 'plots-solvers'
    | 'dynamics-spintronics'
    | 'thermal-multiscale'
    | 'mx3-squid'
    | 'exports-diff';

export type V1TabGroup = 'core' | 'lab';

export interface V1TabDescriptor {
    readonly id: V1TabId;
    readonly group: V1TabGroup;
    readonly code: string;
    readonly label: BilingualCopy;
    readonly summary: BilingualCopy;
}

export const V1_TABS: readonly V1TabDescriptor[] = Object.freeze([
    {
        id: 'core-mesh',
        group: 'core',
        code: '01',
        label: biCopy('Core & Mesh', '核心与网格'),
        summary: biCopy(
            'Core micromagnetic constants, characteristic length scales, regime readout, and finite-difference mesh status.',
            '核心微磁材料常数、第一层特征尺度、磁各向异性区间判据与有限差分网格状态。',
        ),
    },
    {
        id: 'plots-solvers',
        group: 'lab',
        code: '02',
        label: biCopy('Plots & Solvers', '图表与求解器'),
        summary: biCopy(
            'On-demand Tier-2 1D SVG curves, 2D spin-texture & Fresnel L-TEM canvases, and Web Worker skyrmion solver.',
            '按需执行的第二层一维 SVG 曲线、二维自旋织构与 Fresnel L-TEM 画布及 Web Worker 斯格明子变分求解器。',
        ),
    },
    {
        id: 'dynamics-spintronics',
        group: 'lab',
        code: '03',
        label: biCopy('Dynamics & SOT', '动力学与力矩'),
        summary: biCopy(
            'Kittel FMR dispersion, spin-wave stiffness, sinc-FFT ring-down diagnostics, interfacial SOT, and bulk Zhang-Li STT.',
            'Kittel 铁磁共振、自旋波刚度、sinc-FFT 采样窗口诊断、界面 SOT 与体相 Zhang-Li 力矩。',
        ),
    },
    {
        id: 'thermal-multiscale',
        group: 'lab',
        code: '04',
        label: biCopy('Thermal & Lattice', '热涨落与多尺度'),
        summary: biCopy(
            'Brownian thermal field, Callen-Callen scaling, surface anisotropy, defect pinning, and atomistic bridging.',
            '随机热涨落场、Callen-Callen 温度标度、表面各向异性、缺陷钉扎与原子-连续多尺度映射。',
        ),
    },
    {
        id: 'mx3-squid',
        group: 'lab',
        code: '05',
        label: biCopy('.mx3 & SQUID', '.mx3 与磁矩'),
        summary: biCopy(
            'Static .mx3 script parser, 19-code physics diagnostics, Guided Mesh repair, and 118-element SQUID/VSM converter.',
            '静态 .mx3 脚本解析、19 类物理诊断、一键网格修复及 118 元素 SQUID/VSM 实验磁矩换算器。',
        ),
    },
    {
        id: 'exports-diff',
        group: 'lab',
        code: '06',
        label: biCopy('Exports & Diff', '导出与对比'),
        summary: biCopy(
            'Publication .mx3, Markdown, LaTeX booktabs, JSON, .svg exports, and side-by-side A/B snapshot deltas.',
            '论文级 .mx3、Markdown、LaTeX booktabs、JSON、.svg 导出与 A/B 基准快照差分矩阵。',
        ),
    },
]);

export type MonochromaticStatusTier = 'pass' | 'warn' | 'fail' | 'na' | 'accent';

/**
 * Monochromatic flat status badge style tokens (`DESIGN-GUIDE.md` compliant:
 * differentiated strictly by border weight, dash style, typography, and prefix text,
 * with zero drop shadows, 100% WCAG AA contrast in Light & Dark, and flex-wrap mobile safety).
 */
export function resolveStatusBadgeClass(tier: MonochromaticStatusTier): string {
    switch (tier) {
        case 'pass':
            return 'inline-flex items-center flex-wrap max-w-full gap-1 border border-accent text-accent bg-background rounded px-1.5 py-0.5 font-mono tabular-nums text-[11px] font-semibold leading-tight';
        case 'accent':
            return 'inline-flex items-center flex-wrap max-w-full gap-1 border border-accent bg-accent text-background rounded px-1.5 py-0.5 font-mono tabular-nums text-[11px] font-semibold leading-tight';
        case 'warn':
            return 'inline-flex items-center flex-wrap max-w-full gap-1 border border-dashed border-foreground text-foreground bg-background rounded px-1.5 py-0.5 font-mono tabular-nums text-[11px] font-semibold leading-tight';
        case 'fail':
            return 'inline-flex items-center flex-wrap max-w-full gap-1 border-2 border-foreground bg-foreground text-background rounded px-1.5 py-0.5 font-mono tabular-nums text-[11px] font-bold leading-tight';
        case 'na':
            return 'inline-flex items-center flex-wrap max-w-full gap-1 border border-dotted border-border text-text-muted bg-background rounded px-1.5 py-0.5 font-mono tabular-nums text-[11px] font-normal leading-tight';
    }
}

export function gradeToStatusTier(grade: ResolutionGrade): MonochromaticStatusTier {
    switch (grade) {
        case 'pass':
            return 'pass';
        case 'warn':
            return 'warn';
        case 'fail':
            return 'fail';
        case 'invalid':
            return 'na';
    }
}

export interface MagneticRegimeSummary {
    readonly pillLabel: BilingualCopy;
    readonly headline: BilingualCopy;
    readonly detail: BilingualCopy;
    readonly tier: MonochromaticStatusTier;
}

/**
 * Produces human-readable bilingual summaries for the active Tier-1 magnetic regime
 * (Crontab.guru-style immediate plain-language readout).
 */
export function describeMagneticRegime(
    statics: CoreStaticOutput | null | undefined,
): MagneticRegimeSummary {
    if (!statics || !statics.valid) {
        return {
            pillLabel: biCopy('Awaiting inputs', '等待有效输入'),
            headline: biCopy('Awaiting valid material inputs', '等待有效的微磁材料参数'),
            detail: biCopy(
                'Enter positive M_s and A_ex with finite K_u1 to compute characteristic scales.',
                '请输入正值 M_s、A_ex 与有限值 K_u1 以实时计算特征尺度。',
            ),
            tier: 'na',
        };
    }

    const qText =
        statics.Q.status === 'ok' && statics.Q.value !== null
            ? formatScalarReadout(statics.Q.value, 3)
            : 'N/A';
    const kappaText =
        statics.kappa.status === 'ok' && statics.kappa.value !== null
            ? formatScalarReadout(statics.kappa.value, 3)
            : null;

    let axisEn = 'Perpendicular Easy-Axis (PMA)';
    let axisZh = '垂直易轴各向异性 (PMA)';
    let axisShortEn = 'PMA';
    let axisShortZh = '垂直易轴 PMA';

    if (statics.easyAxisRegime === 'in-plane') {
        axisEn = 'In-Plane Easy-Plane / Easy-Axis';
        axisZh = '面内易面 / 易轴状态';
        axisShortEn = 'In-Plane';
        axisShortZh = '面内易轴';
    } else if (statics.easyAxisRegime === 'compensated') {
        axisEn = 'Compensated Anisotropy (K_eff = 0)';
        axisZh = '退磁补偿临界态 (K_eff = 0)';
        axisShortEn = 'K_eff = 0';
        axisShortZh = '各向异性补偿';
    }

    let chiralShortEn = 'Achiral';
    let chiralShortZh = '无手性';
    let detailEn = `Quality factor Q = ${qText}. Zero effective DMI; symmetric Bloch/Neel walls.`;
    let detailZh = `品质因数 Q = ${qText}。有效 DMI 为零，对应传统对称畴壁。`;
    let tier: MonochromaticStatusTier = 'pass';

    if (statics.chiralRegime === 'spontaneous-chiral-stripe') {
        chiralShortEn = 'Chiral Stripe / Spiral';
        chiralShortZh = '自发手性螺旋/条纹畴';
        detailEn = `Q = ${qText}, kappa = ${kappaText ?? '> 1'} (>= 1): negative wall energy drives spontaneous spin spirals or skyrmion lattices.`;
        detailZh = `Q = ${qText}，kappa = ${kappaText ?? '> 1'} (>= 1)：畴壁能为负，倾向自发形成手性螺旋态或斯格明子晶格。`;
        tier = 'warn';
    } else if (
        statics.chiralRegime === 'metastable-chiral-pma' ||
        (kappaText !== null && statics.kappa.value !== null && statics.kappa.value > 0)
    ) {
        chiralShortEn = 'Chiral DW / Skyrmion';
        chiralShortZh = '亚稳手性畴壁/斯格明子';
        detailEn = `Q = ${qText}${kappaText ? `, kappa = ${kappaText}` : ''}: positive chiral wall energy supports metastable domain walls and skyrmions.`;
        detailZh = `Q = ${qText}${kappaText ? `，kappa = ${kappaText}` : ''}：正手性畴壁能区间，支持孤立亚稳态手性畴壁与斯格明子。`;
    } else if (statics.easyAxisRegime === 'in-plane') {
        chiralShortEn = 'Shape-Demag Dominated';
        chiralShortZh = '退磁能主导';
        detailEn = `Q = ${qText}: magnetostatic shape anisotropy overcomes K_u1 (K_eff < 0).`;
        detailZh = `Q = ${qText}：静磁退磁能超过 K_u1 (K_eff < 0)，磁化倾向面内分布。`;
    }

    return {
        pillLabel: biCopy(`${axisShortEn} · ${chiralShortEn}`, `${axisShortZh} · ${chiralShortZh}`),
        headline: biCopy(`${axisEn} · ${chiralShortEn}`, `${axisZh} · ${chiralShortZh}`),
        detail: biCopy(detailEn, detailZh),
        tier,
    };
}

export const FIELD_KEY_TO_EXPLORER_KEY: Readonly<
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
    readonly siCopyText: string | null;
    readonly reasonText: string | null;
}

/**
 * Formats a `QuantityResult` in either Engineering or Pure SI units with
 * clean readable scientific formatting and zero `-0`/`NaN`/`Infinity`.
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
            valueText: 'N/A',
            displayUnit: '',
            siCopyText: null,
            reasonText: 'Not computed',
        };
    }
    if (quantity.status !== 'ok' || quantity.value === null || !Number.isFinite(quantity.value)) {
        return {
            status: quantity.status === 'invalid' ? 'invalid' : 'na',
            valueText: quantity.status === 'invalid' ? 'INVALID' : 'N/A',
            displayUnit: '',
            siCopyText: null,
            reasonText: quantity.reason ?? null,
        };
    }

    const siVal = quantity.value === 0 ? 0 : quantity.value;
    const targetUnit =
        options.unitSystem === 'engineering' && options.engUnit !== undefined
            ? options.engUnit
            : options.siUnit;

    let displayVal = siVal;
    let resolvedUnit = options.siUnit;
    if (targetUnit && targetUnit !== options.siUnit) {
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
    let valueText: string;
    if (clean === 0) {
        valueText = '0';
    } else {
        const abs = Math.abs(clean);
        if (abs >= 1e5 || abs < 1e-3) {
            valueText = Number(clean.toPrecision(Math.max(2, digits - 1)))
                .toExponential()
                .replace('e+', 'e');
        } else {
            valueText = Number(clean.toPrecision(digits)).toString();
        }
    }

    return {
        status: 'ok',
        valueText,
        displayUnit: resolvedUnit,
        siCopyText: formatDisplayNumber(siVal),
        reasonText: quantity.note ?? null,
    };
}

/** Formats a scalar number cleanly for readouts (never `NaN`/`Infinity`/`-0`). */
export function formatScalarReadout(val: number | null | undefined, digits: number = 5): string {
    if (val === null || val === undefined || !Number.isFinite(val)) {
        return 'N/A';
    }
    const clean = val === 0 ? 0 : val;
    if (clean === 0) {
        return '0';
    }
    const abs = Math.abs(clean);
    if (abs >= 1e5 || abs < 1e-3) {
        return Number(clean.toPrecision(Math.max(2, digits - 1)))
            .toExponential()
            .replace('e+', 'e');
    }
    return Number(clean.toPrecision(digits)).toString();
}

/** Formats an A/B snapshot delta compactly for KPI cards and diff rows. */
export function formatDeltaBadgeText(delta: QuantityDeltaResult | undefined): string | null {
    if (!delta || !delta.comparable || delta.absDelta === null) {
        return null;
    }
    if (delta.direction === 'unchanged') {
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

/** Builds a Stage 3A reproducibility export bundle from current store signals. */
export function buildExportBundleFromStore(store: CalculatorStore): CalculatorExportBundleInput {
    const fieldsObj: Partial<Record<CalculatorFieldKey, number | null>> = {};
    for (const k of Object.keys(store.fields) as CalculatorFieldKey[]) {
        fieldsObj[k] = store.fields[k].siValue.value;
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
        title: 'Micromagnetic & MuMax3 Scientific Workbench Summary',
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

/** SSR-safe clipboard copy helper invoked exclusively from client click handlers. */
export async function copyToClipboardSafe(text: string): Promise<boolean> {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            return false;
        }
    }
    return false;
}
