/**
 * Shared Workflow Metadata, Progressive Disclosure Modes, Formatting & Monochrome
 * Status Helpers for Prototype V4: Task-Oriented Guided Studio
 * (`src/components/calculator/v4/types.ts`).
 *
 * Strict Split B compliance: imports only from Stage 3A `../../../utils/calculator/`
 * and type-only subpaths from `../../../utils/micromag/*.ts`. Zero U+2014 characters.
 */

import {
    biCopy,
    convertFromSi,
    formatDisplayNumber,
    type BilingualCopy,
    type CalculatorFieldKey,
    type UnitSystemMode,
} from '../../../utils/calculator/index.ts';
import type { PartialPresetFieldKey } from '../../../utils/micromag/materialsExplorer.ts';
import type { QuantityResult } from '../../../utils/micromag/types.ts';

export type StudioDisclosureMode = 'basic' | 'advanced';

export type StudioWorkflowGroup = 'core' | 'specialized';

export type StudioWorkflowId =
    | 'design-mumax3'
    | 'skyrmion-topology'
    | 'dynamics-spintronics-thermal'
    | 'mx3-audit'
    | 'lab-data-bridge';

export interface StudioWorkflowDescriptor {
    readonly id: StudioWorkflowId;
    readonly stepNumber: string;
    readonly group: StudioWorkflowGroup;
    readonly shortTitle: BilingualCopy;
    readonly fullTitle: BilingualCopy;
    readonly subtitle: BilingualCopy;
}

export const CORE_STUDIO_WORKFLOW: StudioWorkflowDescriptor = Object.freeze({
    id: 'design-mumax3',
    stepNumber: '01',
    group: 'core',
    shortTitle: biCopy('Simulation Design', '仿真设计'),
    fullTitle: biCopy(
        '1. Design New MuMax3 Simulation',
        '1. 设计新建 MuMax3 微磁学仿真',
    ),
    subtitle: biCopy(
        'Core parameters, characteristic scales, mesh health, on-demand 1D curves & .mx3 export.',
        '核心内禀参数、特征长度尺度、网格离散健康度、按需一维曲线与 .mx3 导出。',
    ),
});

export const SPECIALIZED_STUDIO_WORKFLOWS: readonly StudioWorkflowDescriptor[] = Object.freeze([
    {
        id: 'skyrmion-topology',
        stepNumber: '02',
        group: 'specialized',
        shortTitle: biCopy('Skyrmion & 2D', '斯格明子拓扑'),
        fullTitle: biCopy(
            '2. Skyrmion & Chiral Topology Lab',
            '2. 有限厚度斯格明子与手性拓扑实验室',
        ),
        subtitle: biCopy(
            'Worker variational E(R) & bistable barriers, 2D spin textures, Berg-Luscher Q_BL & Fresnel L-TEM.',
            '后台线程变分能量景观与双稳态势垒、二维自旋织构、离散拓扑荷 Q_BL 与零倾角 L-TEM 衬度。',
        ),
    },
    {
        id: 'dynamics-spintronics-thermal',
        stepNumber: '03',
        group: 'specialized',
        shortTitle: biCopy('FMR & Torques', '共振与力矩'),
        fullTitle: biCopy(
            '3. FMR, Spintronics & Thermal Physics',
            '3. 铁磁共振谱学、自旋力矩与有限温热涨落',
        ),
        subtitle: biCopy(
            'Kittel dispersion & sinc-FFT windowing, SOT & Zhang-Li torques (g != 2 guard), Langevin & Callen-Callen.',
            'Kittel 色散与 sinc-FFT 窗函数诊断、SOT 与 Zhang-Li 力矩冲突防护、热涨落与温度标度律。',
        ),
    },
    {
        id: 'mx3-audit',
        stepNumber: '04',
        group: 'specialized',
        shortTitle: biCopy('.mx3 Audit', '.mx3 审计'),
        fullTitle: biCopy(
            '4. Audit & Repair .mx3 Script',
            '4. 静态审计与一键修复 .mx3 脚本',
        ),
        subtitle: biCopy(
            'Static arithmetic parser, 19-code physics diagnostics & 1-click 7-smooth Guided Mesh Advisor repair.',
            '本地静态算术解析器、19 项物理与离散化诊断以及保持盒尺寸的 7-光滑网格一键修复。',
        ),
    },
    {
        id: 'lab-data-bridge',
        stepNumber: '05',
        group: 'specialized',
        shortTitle: biCopy('Lab & Presets', '实验与文献'),
        fullTitle: biCopy(
            '5. Lab Data: Literature Presets, SQUID & Atomistic Bridge',
            '5. 实验与第一性原理桥接：文献库、SQUID 换算与原子尺度映射',
        ),
        subtitle: biCopy(
            '33 bilingual single-source presets, 118-element SQUID converter & DFT spin Hamiltonian bridge.',
            '33 组单源双语文献预设、118 元素 SQUID 磁化换算与原子哈密顿量连续化映射。',
        ),
    },
]);

export const STUDIO_WORKFLOWS: readonly StudioWorkflowDescriptor[] = Object.freeze([
    CORE_STUDIO_WORKFLOW,
    ...SPECIALIZED_STUDIO_WORKFLOWS,
]);

export type MonochromeBadgeTone = 'pass' | 'warn' | 'fail' | 'info' | 'active';

/**
 * Monochromatic flat status badge styling aligned strictly with DESIGN-GUIDE.md:
 * differentiates states via border thickness, line style (solid/dashed/dotted),
 * font weight, and ASCII bracket prefixes with tabular numeric alignment.
 */
export function getMonochromeBadgeClass(tone: MonochromeBadgeTone): string {
    switch (tone) {
        case 'active':
            return 'inline-flex items-center gap-1 font-mono tabular-nums text-xs font-bold px-2 py-0.5 rounded bg-accent text-background border border-accent';
        case 'pass':
            return 'inline-flex items-center gap-1 font-mono tabular-nums text-xs font-semibold px-2 py-0.5 rounded bg-background text-foreground border border-foreground';
        case 'warn':
            return 'inline-flex items-center gap-1 font-mono tabular-nums text-xs font-semibold px-2 py-0.5 rounded bg-background text-accent border-2 border-dashed border-accent';
        case 'fail':
            return 'inline-flex items-center gap-1 font-mono tabular-nums text-xs font-bold px-2 py-0.5 rounded bg-background text-accent border-2 border-solid border-accent';
        case 'info':
            return 'inline-flex items-center gap-1 font-mono tabular-nums text-xs font-medium px-2 py-0.5 rounded bg-background text-text-muted border border-border';
    }
}

export const FIELD_TO_EXPLORER_PROVENANCE_KEY: Readonly<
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
    readonly primaryValue: string;
    readonly primaryUnit: string;
    readonly secondarySiText: string | null;
    readonly isOk: boolean;
    readonly fallbackReason: string | null;
}

export function formatQuantityForMode(
    q: QuantityResult | null | undefined,
    unitSystem: UnitSystemMode,
    engineeringUnit: string,
    siUnit: string,
    precisionDigits: number = 4,
): FormattedQuantityDisplay {
    if (!q) {
        return {
            primaryValue: 'N/A',
            primaryUnit: '',
            secondarySiText: null,
            isOk: false,
            fallbackReason: 'Not evaluated',
        };
    }
    if (q.status !== 'ok' || q.value === null || !Number.isFinite(q.value)) {
        return {
            primaryValue: q.status === 'invalid' ? 'Invalid' : 'N/A',
            primaryUnit: '',
            secondarySiText: null,
            isOk: false,
            fallbackReason: q.reason ?? null,
        };
    }

    const activeUnit = unitSystem === 'engineering' ? engineeringUnit : siUnit;
    const converted = activeUnit ? convertFromSi(q.value, activeUnit) : q.value;
    const numVal = converted !== null ? converted : q.value;
    const resolvedUnit = converted !== null ? activeUnit : siUnit;

    const cleanNum = numVal === 0 ? 0 : Number(numVal.toPrecision(precisionDigits));
    const abs = Math.abs(cleanNum);
    const primaryValue =
        cleanNum === 0
            ? '0'
            : abs >= 1e5 || (abs > 0 && abs < 1e-3)
              ? cleanNum.toExponential(Math.max(1, precisionDigits - 1))
              : formatDisplayNumber(cleanNum);

    const siFormatted =
        unitSystem === 'engineering' && engineeringUnit !== siUnit
            ? `= ${formatDisplayNumber(Number(q.value.toPrecision(precisionDigits)))}${siUnit ? ` ${siUnit}` : ''}`
            : null;

    return {
        primaryValue,
        primaryUnit: resolvedUnit,
        secondarySiText: siFormatted,
        isOk: true,
        fallbackReason: q.note ?? null,
    };
}

export async function copyTextToClipboardSafe(text: string): Promise<boolean> {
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
