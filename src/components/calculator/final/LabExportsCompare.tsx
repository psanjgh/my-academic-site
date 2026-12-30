/**
 * Specialized Lab 5: State Exports (Rich Self-Documenting `.mx3`, Markdown, LaTeX, JSON,
 * PNG/SVG Figures) & Apple-Compare-Style Side-by-Side A/B Workspace
 * (`src/components/calculator/final/LabExportsCompare.tsx`).
 *
 * Role separation (Section 2.5 & 2.6):
 * - Sub-tab 01 (`exports`): Exports the current calculator state (commented `.mx3` template
 *   with inline units & workflow hints, Markdown, LaTeX `booktabs`, JSON v1.0, and figures),
 *   with a single clean cross-link to Tab 4 (`.mx3` Static Audit & OVF Tools).
 * - Sub-tab 02 (`ab-compare`): Side-by-side Column A vs Column B comparison supporting
 *   Current Core State, Saved Snapshots, Literature Presets, local `.mx3` import, and
 *   non-destructive inline "what-if" parameter editing. Defaults to NO active baseline
 *   (clean side-by-side numbers); clicking `Set as Baseline` on A or B activates semantic
 *   WCAG-AA directional deltas (`▲ +...%`, `▼ -...%`, `= 0%`) on the opposite column.
 * - Zero `U+2014` em-dashes, zero raw ASCII math leaks.
 */

import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Bi, biCopy, pickBilingual } from '../../../utils/calculator/bi.ts';
import type { SvgPlotDocument } from '../../../utils/calculator/chartsSvg.ts';
import {
    downloadBlobSafe,
    formatJsonExport,
    formatLatexExport,
    formatMarkdownExport,
    type ExportMx3ScriptResult,
} from '../../../utils/calculator/exporters.ts';
import {
    analyzeMx3ScriptAsync,
    loadFeaturedMaterialsCatalogAsync,
    loadMaterialsExplorerCatalogAsync,
} from '../../../utils/calculator/lazyEngines.ts';
import { localeSignal } from '../../../utils/calculator/runtime.ts';
import {
    computeAbPairComparison,
    evaluateAbColumnStatics,
    type AbColumnParameters,
    type AbComparisonInputKey,
    type AbComparisonOutputKey,
    type CalculatorPinnedSnapshot,
    type SnapshotSlotId,
} from '../../../utils/calculator/snapshots.ts';
import { DEFAULT_SVG_PLOT_BUILDERS } from '../../../utils/calculator/store.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type {
    BilingualCopy,
    CalculatorFieldKey,
    UnitSystemMode,
} from '../../../utils/calculator/types.ts';
import {
    formatSiScientificNumber,
    parseFieldInput,
} from '../../../utils/calculator/units.ts';
import type {
    MaterialsExplorerPreset,
    MaterialsExplorerPresetId,
} from '../../../utils/micromag/materialsExplorer.ts';
import type { QuantityResult } from '../../../utils/micromag/types.ts';
import {
    BTN_JUMP,
    BTN_PRIMARY,
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalCopyButton,
    FinalDeltaSpan,
    FinalPill,
    LabSubTabStrip,
    SoftWrapLogicalCodeView,
    StandaloneInfoPopover,
    ZeroAssumptionGateBanner,
    splitLogicalCodeLines,
    type LabSubTabItem,
} from './FinalPrimitives.tsx';
import { ChemUnit, MathSym, RichBiProse, type DerivedInfoId } from './MathTokens.tsx';
import {
    buildExportBundleFromStore,
    formatQuantityForDisplay,
    formatScalarReadout,
    localizeMx3CodegenWarning,
    type ExportsSubTabId,
    type FinalDisclosureMode,
} from './finalTypes.ts';

export interface LabExportsCompareProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly committedAstroidPlot: SvgPlotDocument | null;
    readonly activeSubTab?: ExportsSubTabId;
    readonly onSelectSubTab?: (subTab: ExportsSubTabId) => void;
    readonly onJumpToField?: (fieldKey: CalculatorFieldKey) => void;
    readonly onNavigateMx3Ovf?: () => void;
}

type ExportFormatTab = 'mx3' | 'markdown' | 'latex' | 'json';

const EXPORTS_SUBTABS: ReadonlyArray<LabSubTabItem<ExportsSubTabId>> = Object.freeze([
    {
        id: 'exports',
        indexLabel: '01',
        label: biCopy('State Template & Table Exports', '当前状态脚本与论文表格导出'),
        subtitle: biCopy(
            'Self-documenting MuMax3 .mx3 template, Markdown, LaTeX booktabs & JSON v1.0',
            '导出带完整单位与工作流注释的 .mx3 模板、Markdown、LaTeX 三线表与 JSON',
        ),
    },
    {
        id: 'ab-compare',
        indexLabel: '02',
        label: biCopy('Side-by-Side A/B Compare', '双栏并排 A/B 方案对比'),
        subtitle: biCopy(
            'Compare presets, .mx3 files, snapshots, or inline what-if edits side by side',
            '并排对比文献预设、本地 .mx3、已存快照或实时微调方案，按需指定对比基准',
        ),
    },
]);

interface AbInputFieldDescriptor {
    readonly key: AbComparisonInputKey;
    readonly infoId: DerivedInfoId;
    readonly label: BilingualCopy;
    readonly siUnit: string;
    readonly engUnit: string;
    readonly engScaleFromSi: number;
}

const AB_EDITABLE_INPUTS: ReadonlyArray<AbInputFieldDescriptor> = Object.freeze([
    {
        key: 'M_s',
        infoId: 'in_M_s',
        label: biCopy('Saturation Magnetization', '饱和磁化强度'),
        siUnit: 'A/m',
        engUnit: 'kA/m',
        engScaleFromSi: 1e-3,
    },
    {
        key: 'A_ex',
        infoId: 'in_A_ex',
        label: biCopy('Exchange Stiffness', '交换刚度'),
        siUnit: 'J/m',
        engUnit: 'pJ/m',
        engScaleFromSi: 1e12,
    },
    {
        key: 'K_u1',
        infoId: 'in_K_u1',
        label: biCopy('Uniaxial Anisotropy', '单轴各向异性'),
        siUnit: 'J/m^3',
        engUnit: 'kJ/m^3',
        engScaleFromSi: 1e-3,
    },
    {
        key: 'D_ind',
        infoId: 'in_D_ind',
        label: biCopy('Interfacial DMI', '界面 DMI'),
        siUnit: 'J/m^2',
        engUnit: 'mJ/m^2',
        engScaleFromSi: 1e3,
    },
    {
        key: 'D_bulk',
        infoId: 'in_D_bulk',
        label: biCopy('Bulk DMI', '体相 DMI'),
        siUnit: 'J/m^2',
        engUnit: 'mJ/m^2',
        engScaleFromSi: 1e3,
    },
    {
        key: 't',
        infoId: 'in_t',
        label: biCopy('Film Thickness', '薄膜厚度'),
        siUnit: 'm',
        engUnit: 'nm',
        engScaleFromSi: 1e9,
    },
    {
        key: 'alpha',
        infoId: 'in_alpha',
        label: biCopy('Gilbert Damping', 'Gilbert 阻尼'),
        siUnit: '',
        engUnit: '',
        engScaleFromSi: 1,
    },
]);

interface AbOutputRowDescriptor {
    readonly key: AbComparisonOutputKey;
    readonly symbol: string;
    readonly infoId: DerivedInfoId;
    readonly label: BilingualCopy;
    readonly siUnit: string;
    readonly engUnit?: string;
}

const AB_OUTPUT_ROWS: ReadonlyArray<AbOutputRowDescriptor> = Object.freeze([
    {
        key: 'l_ex',
        symbol: 'l_ex',
        infoId: 'l_ex',
        label: biCopy('Exchange Length', '交换特征长度'),
        siUnit: 'm',
        engUnit: 'nm',
    },
    {
        key: 'Delta_eff',
        symbol: 'Delta',
        infoId: 'Delta_eff',
        label: biCopy('Bloch Wall Parameter', '有效畴壁宽度参数'),
        siUnit: 'm',
        engUnit: 'nm',
    },
    {
        key: 'K_eff',
        symbol: 'K_eff',
        infoId: 'K_eff',
        label: biCopy('Effective PMA', '有效垂直各向异性'),
        siUnit: 'J/m^3',
        engUnit: 'kJ/m^3',
    },
    {
        key: 'sigma_DW',
        symbol: 'sigma_DW',
        infoId: 'sigma_DW',
        label: biCopy('Chiral Wall Energy', '手性畴壁比能'),
        siUnit: 'J/m^2',
        engUnit: 'mJ/m^2',
    },
    {
        key: 'D_c',
        symbol: 'D_c',
        infoId: 'D_c',
        label: biCopy('Critical DMI', '热力学临界 DMI'),
        siUnit: 'J/m^2',
        engUnit: 'mJ/m^2',
    },
    {
        key: 'Q',
        symbol: 'Q',
        infoId: 'Q',
        label: biCopy('Quality Factor', '磁各向异性品质因子'),
        siUnit: '',
    },
    {
        key: 'kappa',
        symbol: 'kappa',
        infoId: 'kappa',
        label: biCopy('DMI Stability Ratio', '手性失稳比'),
        siUnit: '',
    },
    {
        key: 'L_D',
        symbol: 'L_D',
        infoId: 'L_D',
        label: biCopy('Helical Period', '螺旋磁周期'),
        siUnit: 'm',
        engUnit: 'nm',
    },
    {
        key: 'B_s',
        symbol: 'B_s',
        infoId: 'B_s',
        label: biCopy('Saturation Induction', '饱和磁感应强度'),
        siUnit: 'T',
        engUnit: 'mT',
    },
    {
        key: 'B_Keff',
        symbol: 'B_K,eff',
        infoId: 'B_Keff',
        label: biCopy('Effective Anisotropy Field', '有效各向异性场'),
        siUnit: 'T',
        engUnit: 'mT',
    },
    {
        key: 'l_c',
        symbol: 'l_c',
        infoId: 'l_c',
        label: biCopy('Characteristic Length', 'Thiele 特征长度'),
        siUnit: 'm',
        engUnit: 'nm',
    },
]);

export type AbDmiChannel = 'D_ind' | 'D_bulk';

export interface AbSlotUiModel {
    readonly params: AbColumnParameters;
    readonly drafts: Readonly<Record<AbComparisonInputKey, string>>;
    readonly activeDmiChannel: AbDmiChannel;
    readonly invalidKeys?: Readonly<Partial<Record<AbComparisonInputKey, boolean>>>;
    /** Non-null strictly when populated directly from a literature preset with zero inline edits. */
    readonly sourcePresetId?: MaterialsExplorerPresetId | null;
    /** Set when an imported dual-DMI script/snapshot had its inactive DMI channel zeroed for MuMax3 exclusivity. */
    readonly dualDmiZeroedChannel?: AbDmiChannel | null;
}

/**
 * Resolves the active DMI channel for an A/B column (`D_bulk` when bulk DMI is non-zero
 * and interfacial DMI is zero; otherwise `D_ind`).
 */
export function resolveAbActiveDmiChannel(params: AbColumnParameters): AbDmiChannel {
    const dInd = params.D_ind ?? 0;
    const dBulk = params.D_bulk ?? 0;
    if (dBulk !== 0 && dInd === 0) {
        return 'D_bulk';
    }
    return 'D_ind';
}

/**
 * Enforces MuMax3 single-channel DMI exclusivity on an A/B column: at most ONE DMI
 * channel (`D_ind` or `D_bulk`) may be active/non-zero at any time.
 */
export function enforceSingleChannelAbParams(
    params: AbColumnParameters,
    preferredChannel?: AbDmiChannel,
): {
    readonly params: AbColumnParameters;
    readonly activeDmiChannel: AbDmiChannel;
    readonly dualDmiZeroedChannel: AbDmiChannel | null;
} {
    const activeDmiChannel = preferredChannel ?? resolveAbActiveDmiChannel(params);
    const hasNonZeroInd = params.D_ind !== null && params.D_ind !== 0;
    const hasNonZeroBulk = params.D_bulk !== null && params.D_bulk !== 0;

    if (activeDmiChannel === 'D_ind') {
        const dualZeroed: AbDmiChannel | null =
            hasNonZeroInd && hasNonZeroBulk ? 'D_bulk' : null;
        return {
            params: {
                ...params,
                D_bulk: params.D_ind !== null || hasNonZeroBulk ? 0 : null,
            },
            activeDmiChannel: 'D_ind',
            dualDmiZeroedChannel: dualZeroed,
        };
    }

    const dualZeroed: AbDmiChannel | null =
        hasNonZeroInd && hasNonZeroBulk ? 'D_ind' : null;
    return {
        params: {
            ...params,
            D_ind: params.D_bulk !== null || hasNonZeroInd ? 0 : null,
        },
        activeDmiChannel: 'D_bulk',
        dualDmiZeroedChannel: dualZeroed,
    };
}

/**
 * Returns true when both A and B columns are populated and use incompatible DMI
 * crystallographic symmetries (`D_ind` interfacial Néel vs `D_bulk` bulk Bloch).
 */
export function detectAbDmiSymmetryMismatch(
    colA: AbSlotUiModel | null,
    colB: AbSlotUiModel | null,
): boolean {
    if (!colA || !colB) return false;
    return colA.activeDmiChannel !== colB.activeDmiChannel;
}

interface CachedAbWorkspaceState {
    colA: AbSlotUiModel | null;
    colB: AbSlotUiModel | null;
    baselineSlot: SnapshotSlotId | null;
    lastSnapATime: string | null;
    lastSnapBTime: string | null;
    unitSystem: UnitSystemMode;
}

const abWorkspaceCache = new WeakMap<CalculatorStore, CachedAbWorkspaceState>();

function renderAbColumnLabel(label: string): ComponentChildren {
    if (label === 'Current Core State' || label === '当前主计算器方案') {
        return <Bi en="Current Core State" zh="当前主计算器方案" />;
    }
    if (label === 'Core Snapshot A' || label === '主计算器方案 A') {
        return <Bi en="Core Snapshot A" zh="主计算器方案 A" />;
    }
    if (label === 'Core Snapshot B' || label === '主计算器方案 B') {
        return <Bi en="Core Snapshot B" zh="主计算器方案 B" />;
    }
    if (label === 'Baseline A' || label === '快照基准 A') {
        return <Bi en="Baseline A" zh="快照基准 A" />;
    }
    if (label === 'Baseline B' || label === '快照基准 B') {
        return <Bi en="Baseline B" zh="快照基准 B" />;
    }
    if (label.endsWith(' (Core)')) {
        const stem = label.slice(0, -' (Core)'.length);
        return (
            <>
                {stem} <Bi en="(Core)" zh="(主计算器)" />
            </>
        );
    }
    if (label.endsWith(' (主计算器)')) {
        const stem = label.slice(0, -' (主计算器)'.length);
        return (
            <>
                {stem} <Bi en="(Core)" zh="(主计算器)" />
            </>
        );
    }
    return label;
}

function formatParamToDraft(
    siVal: number | null,
    desc: AbInputFieldDescriptor,
    unitSystem: UnitSystemMode,
): string {
    if (siVal === null || !Number.isFinite(siVal)) return '';
    if (unitSystem === 'si' || desc.engScaleFromSi === 1) {
        return desc.engScaleFromSi === 1
            ? formatScalarReadout(siVal, 5)
            : formatSiScientificNumber(siVal, 5);
    }
    return formatScalarReadout(siVal * desc.engScaleFromSi, 5);
}

export function buildAbUiModel(
    rawParams: AbColumnParameters,
    unitSystem: UnitSystemMode,
    sourcePresetId: MaterialsExplorerPresetId | null = null,
    preferredDmiChannel?: AbDmiChannel,
): AbSlotUiModel {
    const enforced = enforceSingleChannelAbParams(rawParams, preferredDmiChannel);
    const params = enforced.params;
    const drafts = {} as Record<AbComparisonInputKey, string>;
    for (const desc of AB_EDITABLE_INPUTS) {
        drafts[desc.key] = formatParamToDraft(params[desc.key], desc, unitSystem);
    }
    return {
        params,
        drafts,
        activeDmiChannel: enforced.activeDmiChannel,
        invalidKeys: {},
        sourcePresetId,
        dualDmiZeroedChannel: enforced.dualDmiZeroedChannel,
    };
}

/**
 * Loads an A/B comparison column into Core while preserving strict provenance & preset-state honesty:
 * - If the column represents an unmodified literature preset (`sourcePresetId !== null`), loads that
 *   clean single-source preset via `applyMaterialsPresetCleanAsync` (restoring its authentic toolbar
 *   citation, per-field provenance, unmeasured fields, and `magnitude-only` `|D|` gate).
 * - Otherwise (inline what-if edits, `.mx3` import, or custom snapshot), loads the 7 A/B material
 *   parameters via `store.loadAbParametersIntoForm` and clears all stale preset/provenance state.
 */
export async function applyAbSlotModelToCoreAsync(
    store: CalculatorStore,
    model: AbSlotUiModel,
): Promise<void> {
    if (model.sourcePresetId !== undefined && model.sourcePresetId !== null) {
        store.setDmiSignConvention('mumax3-lifshitz');
        await store.applyMaterialsPresetCleanAsync(model.sourcePresetId);
        return;
    }
    store.loadAbParametersIntoForm(model.params);
    const targetCoreSymmetry = model.activeDmiChannel === 'D_bulk' ? 'bulk' : 'interfacial';
    if (store.activeDmiSymmetry.value !== targetCoreSymmetry) {
        store.setActiveDmiSymmetry(targetCoreSymmetry);
    }
}

export function extractParamsFromSnapshot(snap: CalculatorPinnedSnapshot): AbColumnParameters {
    const dInd = snap.inputs.D_ind ?? null;
    const dBulk = snap.inputs.D_bulk ?? (dInd !== null ? 0 : null);
    return {
        label: snap.label,
        M_s: snap.inputs.M_s ?? null,
        A_ex: snap.inputs.A_ex ?? null,
        K_u1: snap.inputs.K_u1 ?? null,
        D_ind: dInd,
        D_bulk: dBulk,
        t: snap.inputs.t ?? null,
        alpha: snap.inputs.alpha ?? null,
    };
}

function resolveCoreSourcePresetId(store: CalculatorStore): MaterialsExplorerPresetId | null {
    const singleId = store.singleSourcePresetId.value;
    if (singleId === null) {
        return null;
    }
    // Preserve custom +/-|D| sign confirmation when user already confirmed a magnitude-only preset sign
    if (store.dmiSignState.value === 'magnitude-only' && store.magnitudeSignConfirmed.value) {
        return null;
    }
    return singleId;
}

export function extractParamsFromStore(store: CalculatorStore, label: string): AbColumnParameters {
    const f = store.fields;
    const rawDind = f.D_ind.siValue.value;
    const rawDbulk = f.D_bulk.siValue.value;
    const effDind =
        rawDind !== null ? store.chiralityPreview.value.effectiveMuMax3Dind : null;
    const zeroAssumed =
        effDind === null &&
        rawDbulk === null &&
        store.confirmedZeroDmi.value;
    const resolvedDind = effDind ?? (zeroAssumed ? 0 : null);
    const resolvedDbulk =
        rawDbulk ?? (resolvedDind !== null ? 0 : null);
    return {
        label,
        M_s: f.M_s.siValue.value,
        A_ex: f.A_ex.siValue.value,
        K_u1: f.K_u1.siValue.value,
        D_ind: resolvedDind,
        D_bulk: resolvedDbulk,
        t:
            f.t.siValue.value ??
            (f.Nz.siValue.value !== null && f.dz.siValue.value !== null
                ? f.Nz.siValue.value * f.dz.siValue.value
                : null),
        alpha: f.alpha.siValue.value,
    };
}

export function extractParamsFromPreset(preset: MaterialsExplorerPreset): AbColumnParameters {
    const p = preset.params;
    const isBulk = p.D_type === 'bulk';
    const rawD = p.D;
    // If preset reports BLS negative D_ind convention (`D_sign_convention === 'bls-cycloid'`),
    // keep canonical MuMax3 Lifshitz D_ind consistent with Core Lifshitz convention (`p.D` in catalog is stored in MuMax3/paper signed convention).
    return {
        label: `${preset.formula} (${preset.citation.shortCitation})`,
        M_s: p.M_s,
        A_ex: p.A_ex,
        K_u1: p.K_u1,
        D_ind: rawD === null ? null : isBulk ? 0 : rawD,
        D_bulk: rawD === null ? null : isBulk ? rawD : 0,
        t: p.thickness_m,
        alpha: p.alpha,
    };
}

export function parseAbInlineDraft(
    rawText: string,
    key: AbComparisonInputKey,
    unitSystem: UnitSystemMode,
): { readonly siValue: number | null; readonly isInvalid: boolean } {
    const desc = AB_EDITABLE_INPUTS.find((d) => d.key === key);
    const trimmed = rawText.trim();
    if (!desc || trimmed === '') {
        return { siValue: null, isInvalid: false };
    }
    const activeUnit = unitSystem === 'si' ? desc.siUnit : desc.engUnit;
    const parsed = parseFieldInput(rawText, key, activeUnit);
    if (parsed.ok) {
        return { siValue: parsed.siValue, isInvalid: false };
    }
    return {
        siValue: null,
        isInvalid: parsed.error.code !== 'incomplete-number',
    };
}

export function LabExportsCompare(props: LabExportsCompareProps): JSX.Element {
    const {
        store,
        disclosureMode,
        onJumpToField,
        onNavigateMx3Ovf,
    } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const locale = localeSignal.value;
    const unitSystem = store.unitSystem.value;

    // Register SVG plot builders lazily inside useEffect (never mutate signals mid-render)
    useEffect(() => {
        store.registerPlotBuilders(DEFAULT_SVG_PLOT_BUILDERS);
    }, [store]);

    const [internalSubTab, setInternalSubTab] = useState<ExportsSubTabId>(
        props.activeSubTab ?? 'exports',
    );
    // Fix jump-from-Core bug: always sync internalSubTab when props.activeSubTab updates!
    useEffect(() => {
        if (props.activeSubTab) {
            setInternalSubTab(props.activeSubTab);
        }
    }, [props.activeSubTab]);
    const currentSubTab: ExportsSubTabId = props.activeSubTab ?? internalSubTab;

    const handleSelectSubTab = (next: ExportsSubTabId): void => {
        setInternalSubTab(next);
        props.onSelectSubTab?.(next);
    };

    const [activeFormat, setActiveFormat] = useState<ExportFormatTab>('mx3');
    const [mx3Preview, setMx3Preview] = useState<ExportMx3ScriptResult | null>(null);

    const mx3Ready = store.promotionReadiness.mx3Codegen.value.ready;
    const livePlotsSig = store.plotsStaleGuard.liveSignature.value;
    const enSot = store.enableSot.value;
    const enMtj = store.enableMtj.value;
    const mtjLam = store.mtjLambda.value;
    const mtjEps = store.mtjEpsilonPrime.value;
    const mtjPos = store.mtjFixedLayerPos.value;
    const mtjVec = store.mtjFixedLayerVec.value;
    const enZl = store.enableZhangLi.value;
    const enOt = store.enableOt.value;
    const otTheta = store.otThetaOh.value;
    const otTint = store.otTint.value;
    const otLs = store.otEtaLs.value;
    const otFl = store.otEtaFl.value;
    const otVec = store.otPvec.value;
    const enStaticBext = store.enableStaticBext.value;
    const nx = store.fields.Nx.siValue.value;
    const ny = store.fields.Ny.siValue.value;
    const nz = store.fields.Nz.siValue.value;
    const dx = store.fields.dx.siValue.value;
    const dy = store.fields.dy.siValue.value;
    const dz = store.fields.dz.siValue.value;
    const alpha = store.fields.alpha.siValue.value;
    const gFac = store.fields.g_factor.siValue.value;
    const gammaMode = store.gammaMode.value;
    const jCurr = store.fields.J.siValue.value;
    const thetaSh = store.fields.theta_SH.siValue.value;
    const etaFl = store.fields.eta_FL.siValue.value;
    const tFm = store.fields.t_FM.siValue.value;
    const pol = store.fields.Pol.siValue.value;
    const xi = store.fields.xi.siValue.value;
    const pbcX = store.fields.PBC_x.siValue.value;
    const pbcY = store.fields.PBC_y.siValue.value;
    const pbcZ = store.fields.PBC_z.siValue.value;
    const bExt = store.fields.B_ext.siValue.value;
    const thetaB = store.fields.theta_B_deg.siValue.value;
    const phiB = store.fields.phi_B_deg.siValue.value;
    const dmiMode = store.dmiSignConvention.value;

    // On-demand execution: generate rich commented .mx3 preview strictly when `exports` sub-tab is active
    useEffect(() => {
        if (currentSubTab !== 'exports') return;
        let cancelled = false;
        if (!mx3Ready) {
            setMx3Preview(null);
            return;
        }
        void store.exportMx3ScriptAsync().then((res) => {
            if (!cancelled) {
                setMx3Preview(res);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [
        currentSubTab,
        store,
        mx3Ready,
        livePlotsSig,
        enSot,
        enMtj,
        mtjLam,
        mtjEps,
        mtjPos,
        mtjVec,
        enZl,
        enOt,
        otTheta,
        otTint,
        otLs,
        otFl,
        otVec,
        enStaticBext,
        nx,
        ny,
        nz,
        dx,
        dy,
        dz,
        alpha,
        gFac,
        gammaMode,
        jCurr,
        thetaSh,
        etaFl,
        tFm,
        pol,
        xi,
        pbcX,
        pbcY,
        pbcZ,
        bExt,
        thetaB,
        phiB,
        dmiMode,
    ]);

    const bundle =
        currentSubTab === 'exports' && activeFormat !== 'mx3'
            ? buildExportBundleFromStore(store)
            : null;
    const mx3Placeholder = pickBilingual(
        biCopy(
            '// Complete the Zero-Assumption Physics Gate prompt (including positive alpha and grid dimensions) to generate a self-documenting .mx3 template.',
            '// 请先完成零假设物理约定确认（包含正值阻尼 alpha 与网格尺寸）以生成带完整单位与弛豫工作流注释的 .mx3 模板。',
        ),
        locale,
    );

    const activePreviewText =
        activeFormat === 'mx3'
            ? (mx3Preview?.script ?? mx3Placeholder)
            : bundle === null
              ? ''
              : activeFormat === 'markdown'
                ? formatMarkdownExport(bundle)
                : activeFormat === 'latex'
                  ? formatLatexExport(bundle)
                  : formatJsonExport(bundle);

    const handleDownloadActive = (): void => {
        if (activeFormat === 'mx3') {
            if (!mx3Preview || !mx3Preview.valid) return;
            downloadBlobSafe({
                content: mx3Preview.script,
                filename: 'simulation_setup.mx3',
                mimeType: 'text/plain;charset=utf-8',
            });
        } else if (activeFormat === 'markdown') {
            downloadBlobSafe({
                content: activePreviewText,
                filename: 'micromag_summary.md',
                mimeType: 'text/markdown;charset=utf-8',
            });
        } else if (activeFormat === 'latex') {
            downloadBlobSafe({
                content: activePreviewText,
                filename: 'micromag_table.tex',
                mimeType: 'application/x-tex;charset=utf-8',
            });
        } else {
            downloadBlobSafe({
                content: activePreviewText,
                filename: 'micromag_reproducibility.json',
                mimeType: 'application/json;charset=utf-8',
            });
        }
    };

    const formatTabs: ReadonlyArray<{ id: ExportFormatTab; label: BilingualCopy }> = [
        { id: 'mx3', label: biCopy('MuMax3 Template (.mx3)', 'MuMax3 注释模板 (.mx3)') },
        { id: 'markdown', label: biCopy('Markdown (.md)', 'Markdown 摘要 (.md)') },
        { id: 'latex', label: biCopy('LaTeX booktabs (.tex)', 'LaTeX 三线表 (.tex)') },
        { id: 'json', label: biCopy('JSON v1.0 (.json)', 'JSON 可复现包 (.json)') },
    ];

    // =========================================================================
    // Apple-Compare-Style Side-by-Side A/B Workspace State
    // =========================================================================
    const snapA = store.snapshots.slotA.value;
    const snapB = store.snapshots.slotB.value;
    const cachedAb = abWorkspaceCache.get(store);

    const [colA, setColA] = useState<AbSlotUiModel | null>(() => {
        if (cachedAb !== undefined) {
            return cachedAb.unitSystem === unitSystem || cachedAb.colA === null
                ? cachedAb.colA
                : buildAbUiModel(
                      cachedAb.colA.params,
                      unitSystem,
                      cachedAb.colA.sourcePresetId ?? null,
                  );
        }
        return snapA
            ? buildAbUiModel(extractParamsFromSnapshot(snapA), unitSystem)
            : buildAbUiModel(
                  extractParamsFromStore(store, 'Current Core State'),
                  unitSystem,
                  resolveCoreSourcePresetId(store),
              );
    });
    const [colB, setColB] = useState<AbSlotUiModel | null>(() => {
        if (cachedAb !== undefined) {
            return cachedAb.unitSystem === unitSystem || cachedAb.colB === null
                ? cachedAb.colB
                : buildAbUiModel(
                      cachedAb.colB.params,
                      unitSystem,
                      cachedAb.colB.sourcePresetId ?? null,
                  );
        }
        return snapB ? buildAbUiModel(extractParamsFromSnapshot(snapB), unitSystem) : null;
    });

    // Default = NO Baseline Active (clean side-by-side numbers until user clicks Set as Baseline!)
    const [baselineSlot, setBaselineSlot] = useState<SnapshotSlotId | null>(
        () => cachedAb?.baselineSlot ?? null,
    );
    const [presetsList, setPresetsList] = useState<readonly MaterialsExplorerPreset[]>([]);
    const [allPresetsLoaded, setAllPresetsLoaded] = useState(false);
    const [loadedNoticeSlot, setLoadedNoticeSlot] = useState<SnapshotSlotId | null>(null);

    const fileInputARef = useRef<HTMLInputElement | null>(null);
    const fileInputBRef = useRef<HTMLInputElement | null>(null);

    // Sync saved snapshots from Core (`Save as A` / `Save as B` / `Delete`) into Column A / B
    const lastSnapATimeRef = useRef<string | null>(
        cachedAb !== undefined ? cachedAb.lastSnapATime : (snapA?.pinnedAtISO ?? null),
    );
    useEffect(() => {
        const nextIso = snapA?.pinnedAtISO ?? null;
        if (nextIso !== lastSnapATimeRef.current) {
            lastSnapATimeRef.current = nextIso;
            setColA(snapA ? buildAbUiModel(extractParamsFromSnapshot(snapA), unitSystem) : null);
            if (!snapA && baselineSlot === 'A') {
                setBaselineSlot(null);
            }
        }
    }, [snapA, unitSystem, baselineSlot]);

    const lastSnapBTimeRef = useRef<string | null>(
        cachedAb !== undefined ? cachedAb.lastSnapBTime : (snapB?.pinnedAtISO ?? null),
    );
    useEffect(() => {
        const nextIso = snapB?.pinnedAtISO ?? null;
        if (nextIso !== lastSnapBTimeRef.current) {
            lastSnapBTimeRef.current = nextIso;
            setColB(snapB ? buildAbUiModel(extractParamsFromSnapshot(snapB), unitSystem) : null);
            if (!snapB && baselineSlot === 'B') {
                setBaselineSlot(null);
            }
        }
    }, [snapB, unitSystem, baselineSlot]);

    // Refresh formatted draft strings when global unitSystem toggles between Eng and SI
    const prevUnitSysRef = useRef<UnitSystemMode>(unitSystem);
    useEffect(() => {
        if (prevUnitSysRef.current !== unitSystem) {
            prevUnitSysRef.current = unitSystem;
            setColA((prev) =>
                prev
                    ? buildAbUiModel(
                          prev.params,
                          unitSystem,
                          prev.sourcePresetId ?? null,
                          prev.activeDmiChannel,
                      )
                    : null,
            );
            setColB((prev) =>
                prev
                    ? buildAbUiModel(
                          prev.params,
                          unitSystem,
                          prev.sourcePresetId ?? null,
                          prev.activeDmiChannel,
                      )
                    : null,
            );
        }
    }, [unitSystem]);

    // Keep per-store A/B workspace cache updated across Tab 1..5 navigation
    useEffect(() => {
        abWorkspaceCache.set(store, {
            colA,
            colB,
            baselineSlot,
            lastSnapATime: lastSnapATimeRef.current,
            lastSnapBTime: lastSnapBTimeRef.current,
            unitSystem,
        });
    }, [store, colA, colB, baselineSlot, unitSystem]);

    // Lazy-load curated featured presets when `ab-compare` sub-tab mounts
    useEffect(() => {
        if (currentSubTab !== 'ab-compare' || presetsList.length > 0) return;
        let cancelled = false;
        void loadFeaturedMaterialsCatalogAsync()
            .then((cat) => {
                if (!cancelled) {
                    setPresetsList(cat.featuredPresetList);
                }
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [currentSubTab, presetsList.length]);

    const handleExpandAllPresets = async (): Promise<void> => {
        if (allPresetsLoaded) return;
        const cat = await loadMaterialsExplorerCatalogAsync();
        setPresetsList(cat.presetList);
        setAllPresetsLoaded(true);
    };

    const staticsA = useMemo(
        () => evaluateAbColumnStatics(colA?.params ?? null),
        [colA?.params],
    );
    const staticsB = useMemo(
        () => evaluateAbColumnStatics(colB?.params ?? null),
        [colB?.params],
    );
    const pairDiff = useMemo(
        () =>
            computeAbPairComparison(
                colA?.params ?? null,
                staticsA,
                colB?.params ?? null,
                staticsB,
                baselineSlot,
            ),
        [colA?.params, staticsA, colB?.params, staticsB, baselineSlot],
    );
    const hasDmiSymmetryMismatch = detectAbDmiSymmetryMismatch(colA, colB);

    const setSlotModel = (slot: SnapshotSlotId, next: AbSlotUiModel | null): void => {
        if (slot === 'A') {
            setColA(next);
        } else {
            setColB(next);
        }
        if (next === null && baselineSlot === slot) {
            setBaselineSlot(null);
        }
    };

    const handlePopulateSlotFromCore = (slot: SnapshotSlotId): void => {
        const coreSourcePresetId = resolveCoreSourcePresetId(store);
        const corePrefChannel: AbDmiChannel =
            store.activeDmiSymmetry.value === 'bulk' ? 'D_bulk' : 'D_ind';
        const lbl =
            store.lastLoadedPreset.value !== null
                ? `${store.lastLoadedPreset.value.formula} (Core)`
                : `Core Snapshot ${slot}`;
        const wasComparing = store.snapshots.activeComparisonSlot.value;
        const pinned = store.pinCurrentSnapshot(slot, lbl);
        store.snapshots.selectComparisonSlot(wasComparing);
        lastSnapATimeRef.current =
            slot === 'A' ? pinned.pinnedAtISO : lastSnapATimeRef.current;
        lastSnapBTimeRef.current =
            slot === 'B' ? pinned.pinnedAtISO : lastSnapBTimeRef.current;
        setSlotModel(
            slot,
            buildAbUiModel(
                extractParamsFromSnapshot(pinned),
                unitSystem,
                coreSourcePresetId,
                corePrefChannel,
            ),
        );
    };

    const handlePopulateSlotFromPreset = async (
        slot: SnapshotSlotId,
        presetId: string,
    ): Promise<void> => {
        if (!presetId) return;
        if (presetId === '__all_33__') {
            await handleExpandAllPresets();
            return;
        }
        let found = presetsList.find((p) => p.id === presetId);
        if (!found) {
            const cat = await loadMaterialsExplorerCatalogAsync();
            setPresetsList(cat.presetList);
            setAllPresetsLoaded(true);
            found = cat.presetList.find((p) => p.id === presetId);
        }
        if (found) {
            const presetChannel: AbDmiChannel =
                found.params.D_type === 'bulk' ? 'D_bulk' : 'D_ind';
            setSlotModel(
                slot,
                buildAbUiModel(
                    extractParamsFromPreset(found),
                    unitSystem,
                    found.id,
                    presetChannel,
                ),
            );
        }
    };

    const handleImportMx3IntoSlot = async (
        slot: SnapshotSlotId,
        file: File | undefined,
    ): Promise<void> => {
        if (!file) return;
        const text = await file.text();
        if (!text.trim()) return;
        const rep = await analyzeMx3ScriptAsync(text, {
            demagMode: store.demagMode.value,
        });
        const ext = rep.parseResult.extracted;
        const extNz = ext.grid?.Nz ?? null;
        const extDz = ext.cellSize?.dz ?? null;
        const meshT =
            extNz !== null && extDz !== null && extNz > 0 && extDz > 0
                ? extNz * extDz
                : null;
        // Pure .mx3 extraction: never contaminate imported file with unrelated previous-slot material numbers.
        // In MuMax3 engine semantics, omitted Ku1/Dind/Dbulk/alpha default to 0, whereas Msat & Aex must be defined.
        const params: AbColumnParameters = {
            label: file.name,
            M_s: ext.Msat?.value ?? null,
            A_ex: ext.Aex?.value ?? null,
            K_u1: ext.Ku1?.value ?? 0,
            D_ind: ext.Dind?.value ?? 0,
            D_bulk: ext.Dbulk?.value ?? 0,
            t: meshT,
            alpha: ext.alpha?.value ?? 0,
        };
        setSlotModel(slot, buildAbUiModel(params, unitSystem));
    };

    const handleSwitchSlotDmiChannel = (
        slot: SnapshotSlotId,
        nextChannel: AbDmiChannel,
    ): void => {
        const cur = slot === 'A' ? colA : colB;
        if (!cur || cur.activeDmiChannel === nextChannel) return;
        const inactiveKey: AbDmiChannel = nextChannel === 'D_ind' ? 'D_bulk' : 'D_ind';
        const bothUnmeasured =
            cur.params.D_ind === null && cur.params.D_bulk === null;
        const nextParams: AbColumnParameters = bothUnmeasured
            ? {
                  ...cur.params,
                  D_ind: null,
                  D_bulk: null,
              }
            : {
                  ...cur.params,
                  [inactiveKey]: 0,
                  [nextChannel]: cur.params[nextChannel] ?? 0,
              };
        const activeDesc = AB_EDITABLE_INPUTS.find((d) => d.key === nextChannel)!;
        const nextDrafts = {
            ...cur.drafts,
            [inactiveKey]: bothUnmeasured ? '' : '0',
            [nextChannel]: formatParamToDraft(nextParams[nextChannel], activeDesc, unitSystem),
        };
        const nextInvalid = { ...(cur.invalidKeys ?? {}), [inactiveKey]: false };
        setSlotModel(slot, {
            params: nextParams,
            drafts: nextDrafts,
            activeDmiChannel: nextChannel,
            invalidKeys: nextInvalid,
            sourcePresetId: null,
            dualDmiZeroedChannel: null,
        });
    };

    const handleInlineParamEdit = (
        slot: SnapshotSlotId,
        desc: AbInputFieldDescriptor,
        rawText: string,
    ): void => {
        const cur = slot === 'A' ? colA : colB;
        if (!cur) return;
        const isDmiEdit = desc.key === 'D_ind' || desc.key === 'D_bulk';
        const activeDmiChannel: AbDmiChannel = isDmiEdit
            ? desc.key
            : cur.activeDmiChannel;
        const inactiveDmiKey: AbDmiChannel =
            activeDmiChannel === 'D_ind' ? 'D_bulk' : 'D_ind';
        const nextDrafts = {
            ...cur.drafts,
            [desc.key]: rawText,
            ...(isDmiEdit ? { [inactiveDmiKey]: '0' } : {}),
        };
        const { siValue: nextSi, isInvalid } = parseAbInlineDraft(
            rawText,
            desc.key,
            unitSystem,
        );
        const nextInvalid = {
            ...(cur.invalidKeys ?? {}),
            [desc.key]: isInvalid,
            ...(isDmiEdit ? { [inactiveDmiKey]: false } : {}),
        };
        setSlotModel(slot, {
            params: {
                ...cur.params,
                [desc.key]: nextSi,
                ...(isDmiEdit ? { [inactiveDmiKey]: 0 } : {}),
            },
            drafts: nextDrafts,
            activeDmiChannel,
            invalidKeys: nextInvalid,
            sourcePresetId: null,
            dualDmiZeroedChannel: null,
        });
    };

    const handleLoadColumnIntoCore = async (slot: SnapshotSlotId): Promise<void> => {
        const cur = slot === 'A' ? colA : colB;
        if (!cur) return;
        await applyAbSlotModelToCoreAsync(store, cur);
        setLoadedNoticeSlot(slot);
        setTimeout(() => setLoadedNoticeSlot(null), 1800);
    };

    const handleClearColumn = (slot: SnapshotSlotId): void => {
        if (slot === 'A') {
            lastSnapATimeRef.current = null;
        } else {
            lastSnapBTimeRef.current = null;
        }
        store.snapshots.clearSlot(slot);
        setSlotModel(slot, null);
    };

    const extLabel =
        activeFormat === 'markdown'
            ? 'md'
            : activeFormat === 'latex'
              ? 'tex'
              : activeFormat;

    const renderAbColumn = (slot: SnapshotSlotId): JSX.Element => {
        const model = slot === 'A' ? colA : colB;
        const statics = slot === 'A' ? staticsA : staticsB;
        const savedSnap = slot === 'A' ? snapA : snapB;
        const fileInputRef = slot === 'A' ? fileInputARef : fileInputBRef;
        const isBaseline = baselineSlot === slot;
        const showDeltasOnThisColumn =
            pairDiff !== null && pairDiff.targetSlot === slot;

        return (
            <div
                key={slot}
                data-ab-column={slot}
                class={`border rounded bg-background overflow-hidden flex flex-col min-w-0 ${
                    isBaseline ? 'border-accent' : 'border-border'
                }`}
            >
                {/* Column Header & Source Picker Controls */}
                <div class="px-3 py-2.5 bg-surface border-b border-border space-y-2">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <div class="flex items-center gap-1.5 min-w-0">
                            <span class="inline-flex items-center justify-center w-5 h-5 rounded bg-accent text-background text-xs font-bold shrink-0">
                                {slot}
                            </span>
                            <span class="font-semibold text-xs text-foreground truncate">
                                {model ? (
                                    renderAbColumnLabel(model.params.label)
                                ) : (
                                    <Bi
                                        en={`Slot ${slot} (Empty)`}
                                        zh={`方案 ${slot}（未填入）`}
                                    />
                                )}
                            </span>
                        </div>

                        <div class="flex items-center gap-1.5 flex-wrap">
                            {model ? (
                                <button
                                    type="button"
                                    data-ab-baseline={slot}
                                    aria-pressed={isBaseline ? 'true' : 'false'}
                                    onClick={() =>
                                        setBaselineSlot(isBaseline ? null : slot)
                                    }
                                    class={isBaseline ? BTN_SMALL_PRIMARY : BTN_SMALL}
                                >
                                    {isBaseline ? (
                                        <Bi en="Baseline ✓" zh="当前基准 ✓" />
                                    ) : (
                                        <Bi en="Set as Baseline" zh="设为对比基准" />
                                    )}
                                </button>
                            ) : null}
                            {model ? (
                                <button
                                    type="button"
                                    data-ab-clear={slot}
                                    onClick={() => handleClearColumn(slot)}
                                    class={BTN_SMALL}
                                >
                                    <Bi en="Delete / Clear" zh="删除 / 清空" />
                                </button>
                            ) : null}
                        </div>
                    </div>

                    {/* Multi-Source Picker Bar: Pull Core | Revert to Saved Snapshot | Preset | Local .mx3 */}
                    <div class="flex items-center gap-1.5 flex-wrap text-xs">
                        <button
                            type="button"
                            data-ab-source-core={slot}
                            title={pickBilingual(
                                biCopy(
                                    `Copy active Core calculator parameters into Slot ${slot}`,
                                    `将当前主计算器参数读入对比方案 ${slot}`,
                                ),
                                locale,
                            )}
                            onClick={() => handlePopulateSlotFromCore(slot)}
                            class={BTN_SMALL}
                        >
                            <Bi
                                en={`Pull Core \u2192 Slot ${slot}`}
                                zh={`从主计算器读入方案 ${slot}`}
                            />
                        </button>
                        {savedSnap ? (
                            <button
                                type="button"
                                data-ab-source-saved={slot}
                                title={pickBilingual(
                                    biCopy(
                                        `Discard inline What-If edits and reload saved Snapshot ${slot}`,
                                        `撤销本栏临时微调并还原为已存快照 ${slot}（不修改主计算器）`,
                                    ),
                                    locale,
                                )}
                                onClick={() =>
                                    setSlotModel(
                                        slot,
                                        buildAbUiModel(
                                            extractParamsFromSnapshot(savedSnap),
                                            unitSystem,
                                        ),
                                    )
                                }
                                class={BTN_SMALL}
                            >
                                <Bi
                                    en={`Revert to Saved ${slot}`}
                                    zh={`还原已存快照 ${slot}`}
                                />
                            </button>
                        ) : null}
                        <select
                            aria-label={`Select literature preset for Slot ${slot}`}
                            data-ab-preset-select={slot}
                            value=""
                            onChange={(e) => {
                                const val = (e.currentTarget as HTMLSelectElement).value;
                                (e.currentTarget as HTMLSelectElement).value = '';
                                void handlePopulateSlotFromPreset(slot, val);
                            }}
                            class="cf-select h-7 max-w-[11.5rem] border border-border rounded bg-background pl-2 pr-1 text-xs text-foreground cursor-pointer"
                        >
                            <option value="">
                                {pickBilingual(
                                    biCopy('Literature Preset ▾', '选择文献预设 ▾'),
                                    locale,
                                )}
                            </option>
                            {presetsList.map((p) => {
                                const featTag =
                                    p.tier === 'featured'
                                        ? pickBilingual(
                                              biCopy(' (Featured)', ' (精选)'),
                                              locale,
                                          )
                                        : '';
                                return (
                                    <option key={p.id} value={p.id}>
                                        {p.formula} ({p.citation.shortCitation}){featTag}
                                    </option>
                                );
                            })}
                            {!allPresetsLoaded ? (
                                <option value="__all_33__">
                                    {pickBilingual(
                                        biCopy(
                                            '+ Load all 33 presets...',
                                            '+ 展开全部 33 组文献预设...',
                                        ),
                                        locale,
                                    )}
                                </option>
                            ) : null}
                        </select>

                        <input
                            ref={fileInputRef}
                            type="file"
                            data-ab-mx3-file={slot}
                            accept=".mx3,.txt"
                            onChange={(e) => {
                                const fObj = (e.currentTarget as HTMLInputElement).files?.[0];
                                void handleImportMx3IntoSlot(slot, fObj);
                                (e.currentTarget as HTMLInputElement).value = '';
                            }}
                            class="hidden"
                        />
                        <button
                            type="button"
                            data-ab-import-mx3={slot}
                            onClick={() => fileInputRef.current?.click()}
                            class={BTN_SMALL}
                        >
                            <Bi en="Import .mx3" zh="导入 .mx3" />
                        </button>
                    </div>
                </div>

                {!model ? (
                    <div class="p-6 text-center space-y-2 text-xs text-text-muted flex-1 flex flex-col justify-center">
                        <div class="font-medium text-foreground">
                            <Bi
                                en={`Slot ${slot} is empty.`}
                                zh={`方案 ${slot} 当前为空。`}
                            />
                        </div>
                        <div>
                            <Bi
                                en={`Click "Pull Core \u2192 Slot ${slot}", choose a Literature Preset, or import a local .mx3 file above to compare side by side.`}
                                zh={`请点击上方“从主计算器读入方案 ${slot}”、选择任意文献预设或导入本地 .mx3 文件以开启双栏并排对比。`}
                            />
                        </div>
                    </div>
                ) : (
                    <div class="divide-y divide-border text-xs">
                        {/* Non-destructive Inline Editable Material Inputs */}
                        <div class="p-2.5 bg-surface flex items-center justify-between gap-2 flex-wrap">
                            <span class="font-semibold text-foreground">
                                <Bi
                                    en="Editable Material Parameters (What-If)"
                                    zh="材料参数（支持直接试算，不覆盖主计算器）"
                                />
                            </span>
                            <div class="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    data-ab-load-core={slot}
                                    title={pickBilingual(
                                        biCopy(
                                            `Push Slot ${slot} parameters into the main Core calculator`,
                                            `将方案 ${slot} 的参数写回主计算器`,
                                        ),
                                        locale,
                                    )}
                                    onClick={() => {
                                        void handleLoadColumnIntoCore(slot);
                                    }}
                                    class={BTN_SMALL_PRIMARY}
                                >
                                    <Bi
                                        en={`Apply Slot ${slot} \u2192 Core`}
                                        zh={`将方案 ${slot} 写入主计算器 \u2192`}
                                    />
                                </button>
                                {loadedNoticeSlot === slot ? (
                                    <span class="text-accent font-semibold">{'\u2713'}</span>
                                ) : null}
                            </div>
                        </div>

                        {/* Exclusive Single-Channel DMI Symmetry Selector per Column (MuMax3 Rule) */}
                        <div
                            data-ab-dmi-channel-row={slot}
                            class="px-2.5 py-1.5 bg-background flex items-center justify-between gap-2"
                        >
                            <span class="text-[11.5px] text-text-muted truncate">
                                <Bi
                                    en="Active DMI Channel (Exclusive):"
                                    zh="有效 DMI 通道（单通道互斥）:"
                                />
                            </span>
                            <div
                                role="group"
                                aria-label={`Slot ${slot} exclusive DMI channel`}
                                class="inline-flex items-stretch h-6 border border-border rounded overflow-hidden bg-background shrink-0"
                            >
                                <button
                                    type="button"
                                    data-ab-dmi-mode={`${slot}-D_ind`}
                                    aria-pressed={
                                        model.activeDmiChannel === 'D_ind' ? 'true' : 'false'
                                    }
                                    onClick={() => handleSwitchSlotDmiChannel(slot, 'D_ind')}
                                    class={`cf-seg-btn px-2 text-[11px] cursor-pointer ${
                                        model.activeDmiChannel === 'D_ind'
                                            ? 'bg-accent text-background font-semibold'
                                            : 'bg-background text-foreground hover:text-accent'
                                    }`}
                                >
                                    <Bi en="Néel " zh="界面 " />
                                    <MathSym symbol="D_ind" />
                                </button>
                                <button
                                    type="button"
                                    data-ab-dmi-mode={`${slot}-D_bulk`}
                                    aria-pressed={
                                        model.activeDmiChannel === 'D_bulk' ? 'true' : 'false'
                                    }
                                    onClick={() => handleSwitchSlotDmiChannel(slot, 'D_bulk')}
                                    class={`cf-seg-btn px-2 text-[11px] border-l border-border cursor-pointer ${
                                        model.activeDmiChannel === 'D_bulk'
                                            ? 'bg-accent text-background font-semibold'
                                            : 'bg-background text-foreground hover:text-accent'
                                    }`}
                                >
                                    <Bi en="Bulk " zh="体相 " />
                                    <MathSym symbol="D_bulk" />
                                </button>
                            </div>
                        </div>

                        {model.dualDmiZeroedChannel ? (
                            <div
                                role="status"
                                data-ab-dual-dmi-zeroed={slot}
                                class="px-2.5 py-1.5 bg-surface text-[11px] text-accent leading-snug"
                            >
                                <Bi
                                    en="Dual non-zero DMI detected on import: enforced single active MuMax3 DMI channel and set inactive channel to 0."
                                    zh="导入脚本同时含两类非零 DMI：已按 MuMax3 单通道互斥规则保留当前激活通道并将另一通道置 0。"
                                />
                            </div>
                        ) : null}

                        <div class="divide-y divide-border">
                            {AB_EDITABLE_INPUTS.filter((desc) =>
                                desc.key === 'D_ind'
                                    ? model.activeDmiChannel === 'D_ind'
                                    : desc.key === 'D_bulk'
                                      ? model.activeDmiChannel === 'D_bulk'
                                      : true,
                            ).map((desc) => {
                                const displayUnit =
                                    unitSystem === 'si' ? desc.siUnit : desc.engUnit;
                                const isDmiRow =
                                    desc.key === 'D_ind' || desc.key === 'D_bulk';
                                const inDelta =
                                    showDeltasOnThisColumn &&
                                    pairDiff &&
                                    !(isDmiRow && hasDmiSymmetryMismatch)
                                        ? pairDiff.inputDeltas[desc.key]
                                        : null;
                                return (
                                    <div
                                        key={desc.key}
                                        data-ab-input-row={`${slot}-${desc.key}`}
                                        class="px-2.5 py-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 bg-background"
                                    >
                                        <div class="min-w-0">
                                            <div class="h-5 flex items-center gap-1.5 min-w-0 overflow-hidden">
                                                <MathSym
                                                    symbol={desc.key}
                                                    className="font-semibold text-foreground shrink-0"
                                                />
                                                <StandaloneInfoPopover
                                                    infoId={desc.infoId}
                                                    symbolForAria={desc.key}
                                                />
                                                {isDmiRow &&
                                                showDeltasOnThisColumn &&
                                                hasDmiSymmetryMismatch ? (
                                                    <span class="cf-delta cf-delta-flat cf-delta-compact">
                                                        <Bi en="≠ Type" zh="异类 DMI" />
                                                    </span>
                                                ) : inDelta && inDelta.comparable ? (
                                                    <FinalDeltaSpan
                                                        delta={inDelta}
                                                        compact
                                                    />
                                                ) : null}
                                            </div>
                                            <label
                                                for={`cf-ab-${slot}-${desc.key}`}
                                                class="block text-[11.5px] leading-4 text-text-muted truncate cursor-pointer"
                                            >
                                                <Bi text={desc.label} />
                                            </label>
                                        </div>
                                        <div class="flex items-center gap-1.5 shrink-0">
                                            <input
                                                id={`cf-ab-${slot}-${desc.key}`}
                                                type="text"
                                                inputMode={
                                                    unitSystem === 'si' ? 'text' : 'decimal'
                                                }
                                                aria-invalid={
                                                    model.invalidKeys?.[desc.key]
                                                        ? 'true'
                                                        : 'false'
                                                }
                                                placeholder={pickBilingual(
                                                    biCopy('Unmeasured', '未测'),
                                                    locale,
                                                )}
                                                data-ab-input={`${slot}-${desc.key}`}
                                                value={model.drafts[desc.key]}
                                                onInput={(e) =>
                                                    handleInlineParamEdit(
                                                        slot,
                                                        desc,
                                                        (e.currentTarget as HTMLInputElement)
                                                            .value,
                                                    )
                                                }
                                                class={`cf-input w-24 sm:w-28 lg:w-24 xl:w-28 h-7 border rounded px-2 py-0.5 text-right text-xs cf-tabular ${
                                                    model.invalidKeys?.[desc.key]
                                                        ? 'border-2 border-foreground'
                                                        : 'border-border'
                                                }`}
                                            />
                                            {displayUnit ? (
                                                <span class="w-11 text-text-muted text-[11px] whitespace-nowrap">
                                                    <ChemUnit unit={displayUnit} />
                                                </span>
                                            ) : (
                                                <span class="w-11 text-text-muted text-[11px]" />
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Derived Physical Scales & Thresholds */}
                        <div class="px-2.5 py-1.5 bg-surface font-semibold text-foreground flex items-center justify-between gap-2 min-h-[2rem]">
                            <span class="truncate">
                                <Bi en="Derived Physical Quantities" zh="导出特征物理量" />
                            </span>
                            {isBaseline ? (
                                <FinalPill tone="accent">
                                    <Bi en="Reference Baseline" zh="对比基准列" />
                                </FinalPill>
                            ) : showDeltasOnThisColumn && pairDiff ? (
                                <span class="inline-flex items-center gap-1 text-[11px] font-normal text-text-muted shrink-0">
                                    <Bi
                                        en={`Shift vs ${pairDiff.baselineSlot}`}
                                        zh={`相对方案 ${pairDiff.baselineSlot}`}
                                    />
                                    <StandaloneInfoPopover
                                        infoId="delta_AB"
                                        symbolForAria="A/B Shift"
                                    />
                                </span>
                            ) : null}
                        </div>

                        <div class="divide-y divide-border cf-tabular">
                            {AB_OUTPUT_ROWS.filter((row) =>
                                isAdvanced
                                    ? true
                                    : (
                                          [
                                              'l_ex',
                                              'Delta_eff',
                                              'K_eff',
                                              'sigma_DW',
                                              'D_c',
                                              'L_D',
                                              'B_s',
                                          ] as ReadonlyArray<string>
                                      ).includes(row.key),
                            ).map((row) => {
                                const qty = statics
                                    ? (statics[
                                          row.key as keyof typeof statics
                                      ] as QuantityResult)
                                    : null;
                                const fmt = formatQuantityForDisplay(qty, {
                                    siUnit: row.siUnit,
                                    ...(row.engUnit !== undefined
                                        ? { engUnit: row.engUnit }
                                        : {}),
                                    unitSystem,
                                    precisionDigits: 4,
                                });
                                const outDelta =
                                    showDeltasOnThisColumn && pairDiff
                                        ? pairDiff.outputDeltas[row.key]
                                        : null;
                                return (
                                    <div
                                        key={row.key}
                                        data-ab-output={`${slot}-${row.key}`}
                                        class="px-2.5 py-1.5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 bg-background"
                                    >
                                        <div class="min-w-0">
                                            <div class="h-5 flex items-center gap-1.5 min-w-0 overflow-hidden">
                                                <MathSym
                                                    symbol={row.symbol}
                                                    className="text-foreground font-semibold shrink-0"
                                                />
                                                <StandaloneInfoPopover
                                                    infoId={row.infoId}
                                                    symbolForAria={row.symbol}
                                                />
                                                {outDelta && outDelta.comparable ? (
                                                    <FinalDeltaSpan
                                                        delta={outDelta}
                                                        compact
                                                    />
                                                ) : null}
                                            </div>
                                            <span class="block text-[11.5px] leading-4 text-text-muted truncate">
                                                <Bi text={row.label} />
                                            </span>
                                        </div>
                                        <span class="shrink-0 text-right whitespace-nowrap">
                                            {fmt.status === 'ok' ? (
                                                <strong class="text-foreground">
                                                    {fmt.valueText}
                                                    {fmt.displayUnit ? (
                                                        <>
                                                            {' '}
                                                            <ChemUnit
                                                                unit={fmt.displayUnit}
                                                                className="text-text-muted font-normal"
                                                            />
                                                        </>
                                                    ) : null}
                                                </strong>
                                            ) : (
                                                <span class="text-text-muted">N/A</span>
                                            )}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
            </div>
        );
    };

    return (
        <div
            id="cf-panel-exports-compare"
            role="tabpanel"
            aria-labelledby="cf-tab-exports-compare"
            class="space-y-3.5 min-w-0"
        >
            <LabSubTabStrip
                ariaLabel="Exporters and Side-by-Side A/B Comparison Sub-Modules"
                items={EXPORTS_SUBTABS}
                activeId={currentSubTab}
                onSelect={handleSelectSubTab}
            />

            {/* ==============================================================
                SUB-MODULE 1: Multi-Format Simulation & Manuscript Exporters
               ============================================================== */}
            {currentSubTab === 'exports' ? (
                <section
                    id="cf-subpanel-exports"
                    role="tabpanel"
                    aria-labelledby="cf-subtab-exports"
                    class="border border-border rounded bg-background overflow-hidden min-w-0"
                >
                    <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                        <div>
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi
                                    en="Current State Commented .mx3 Template & Manuscript Table Exporters"
                                    zh="当前计算器状态注释版 .mx3 模板与论文三线表导出"
                                />
                            </h2>
                            <div class="cf-sublabel text-text-muted">
                                <Bi
                                    en="Generates self-documenting MuMax3 .mx3 templates (with inline SI units & optional relaxation/run blocks), Markdown, LaTeX booktabs, and JSON v1.0."
                                    zh="一键导出自带国际单位行内注释与可选弛豫/动力学工作流块的 MuMax3 .mx3 模板、Markdown 摘要、LaTeX 三线表与 JSON 档案。"
                                />
                            </div>
                        </div>

                        <div class="flex items-center gap-1.5 flex-wrap">
                            <FinalCopyButton copyText={activePreviewText} />
                            <button
                                type="button"
                                disabled={
                                    activeFormat === 'mx3' &&
                                    (!mx3Preview || !mx3Preview.valid)
                                }
                                onClick={handleDownloadActive}
                                class={BTN_PRIMARY}
                            >
                                <Bi en={`Download .${extLabel}`} zh={`下载 .${extLabel}`} />
                            </button>
                        </div>
                    </div>

                    <div class="p-3.5 space-y-3 min-w-0 max-w-full">
                        {/* Single Clean Role-Separation Cross-Link to Tab 4 (.mx3 Static Audit & OVF Tools) */}
                        {onNavigateMx3Ovf ? (
                            <div
                                data-mx3-role-crosslink="to-audit"
                                class="border border-border rounded bg-surface px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs"
                            >
                                <span class="cf-sublabel text-text-muted">
                                    <Bi
                                        en="Have an existing local .mx3 script to diagnose/repair, or an .ovf magnetization file to convert?"
                                        zh="若需对已有的本地 .mx3 脚本做静态物理审计/7-Smooth 网格修复，或转换/检视 .ovf 磁化文件："
                                    />
                                </span>
                                <button
                                    type="button"
                                    data-action="jump-exports-to-mx3-audit"
                                    onClick={onNavigateMx3Ovf}
                                    class={BTN_JUMP}
                                >
                                    <Bi
                                        en="Audit Existing .mx3 & Convert OVF →"
                                        zh="前往 .mx3 脚本审计与 OVF 工具 →"
                                    />
                                </button>
                            </div>
                        ) : null}

                        <ZeroAssumptionGateBanner
                            store={store}
                            target="mx3Codegen"
                            targetLabel={biCopy(
                                'MuMax3 .mx3 Script Codegen',
                                'MuMax3 .mx3 脚本生成',
                            )}
                            onJumpToField={onJumpToField}
                        />

                        <div class="flex items-center gap-1.5 flex-wrap">
                            {formatTabs.map((t) => (
                                <button
                                    key={t.id}
                                    type="button"
                                    data-export-format={t.id}
                                    aria-pressed={activeFormat === t.id ? 'true' : 'false'}
                                    onClick={() => setActiveFormat(t.id)}
                                    class={
                                        activeFormat === t.id ? BTN_SMALL_PRIMARY : BTN_SMALL
                                    }
                                >
                                    <Bi text={t.label} />
                                </button>
                            ))}
                        </div>

                        {activeFormat === 'mx3' &&
                        mx3Preview &&
                        mx3Preview.warnings.length > 0 ? (
                            <div class="border border-dashed border-accent rounded p-2.5 text-xs cf-sublabel space-y-0.5">
                                {mx3Preview.warnings.map((w: string, idx: number) => (
                                    <div key={idx}>
                                        <RichBiProse text={localizeMx3CodegenWarning(w)} />
                                    </div>
                                ))}
                            </div>
                        ) : null}

                        <SoftWrapLogicalCodeView
                            code={activePreviewText}
                            dataExportFormat={activeFormat}
                            maxHeightClass="max-h-[380px]"
                            headerNote={
                                <Bi
                                    en={`${splitLogicalCodeLines(activePreviewText).length} logical \\n lines · soft-wrapped preview (Copy / Download preserves exact raw lines)`}
                                    zh={`共 ${splitLogicalCodeLines(activePreviewText).length} 个真实 \\n 物理行 · 自动折行预览（复制或下载严格保持原始未换行文本）`}
                                />
                            }
                        />
                    </div>
                </section>
            ) : null}

            {/* ==============================================================
                SUB-MODULE 2: Apple-Compare-Style Side-by-Side A/B Workspace
               ============================================================== */}
            {currentSubTab === 'ab-compare' ? (
                <section
                    id="cf-subpanel-ab-compare"
                    role="tabpanel"
                    aria-labelledby="cf-subtab-ab-compare"
                    class="border border-border rounded bg-background overflow-hidden min-w-0"
                >
                    <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                        <div>
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi
                                    en="Side-by-Side A/B Material & Regime Comparison"
                                    zh="双栏并排 A/B 材料方案与物理判据对比"
                                />
                            </h2>
                            <div class="cf-sublabel text-text-muted">
                                <Bi
                                    en="Populate Slot A and Slot B from Core, Presets, or .mx3 files and tweak parameters inline. Click 'Set as Baseline' on A or B to inspect relative shifts."
                                    zh="支持从主计算器、文献预设或本地 .mx3 载入方案并在栏内直接试算微调；默认仅并排展示数值，点击任一栏“设为对比基准”即可显示方向与百分比差分。"
                                />
                            </div>
                        </div>

                        <div class="flex items-center gap-1.5 flex-wrap">
                            {baselineSlot !== null ? (
                                <button
                                    type="button"
                                    data-action="ab-clear-baseline"
                                    onClick={() => setBaselineSlot(null)}
                                    class={BTN_SMALL}
                                >
                                    <Bi
                                        en={`Turn Off Baseline (${baselineSlot})`}
                                        zh={`取消对比基准 (${baselineSlot})`}
                                    />
                                </button>
                            ) : (
                                <span
                                    data-ab-baseline-status="none"
                                    class="text-xs text-text-muted"
                                >
                                    <Bi
                                        en="No baseline active (side-by-side view)"
                                        zh="当前未设基准（纯并排数值对照）"
                                    />
                                </span>
                            )}
                        </div>
                    </div>

                    <div class="p-3.5 space-y-3 min-w-0">
                        {hasDmiSymmetryMismatch && colA && colB ? (
                            <div
                                role="status"
                                data-ab-dmi-mismatch="true"
                                class="border border-dashed border-accent rounded bg-surface px-3 py-2 text-xs leading-snug text-foreground"
                            >
                                <strong class="text-accent">
                                    <Bi
                                        en="Cross-Column DMI Symmetry Mismatch: "
                                        zh="跨栏 DMI 对称性不匹配警告："
                                    />
                                </strong>
                                <Bi en="Slot A uses " zh="方案 A 当前采用 " />
                                {colA.activeDmiChannel === 'D_ind' ? (
                                    <>
                                        <Bi en="Interfacial Néel " zh="界面型 Néel " />
                                        <MathSym symbol="D_ind" />
                                    </>
                                ) : (
                                    <>
                                        <Bi en="Bulk Bloch " zh="体相型 Bloch " />
                                        <MathSym symbol="D_bulk" />
                                    </>
                                )}
                                <Bi en=" while Slot B uses " zh="，而方案 B 采用 " />
                                {colB.activeDmiChannel === 'D_ind' ? (
                                    <>
                                        <Bi en="Interfacial Néel " zh="界面型 Néel " />
                                        <MathSym symbol="D_ind" />
                                    </>
                                ) : (
                                    <>
                                        <Bi en="Bulk Bloch " zh="体相型 Bloch " />
                                        <MathSym symbol="D_bulk" />
                                    </>
                                )}
                                <Bi
                                    en=". Interfacial and bulk DMI tensors govern distinct crystallographic chiralities and cannot be compared directly by percentage; direct DMI deltas are suppressed."
                                    zh="。界面型与体相型 DMI 张量对应不同晶体点群与手性畴壁构型，不可直接做 DMI 常数百分比对比（已自动屏蔽跨通道 DMI 百分比差值）。"
                                />
                            </div>
                        ) : null}

                        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start min-w-0">
                            {renderAbColumn('A')}
                            {renderAbColumn('B')}
                        </div>
                    </div>
                </section>
            ) : null}
        </div>
    );
}
