import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    biCopy,
    convertFromSi,
    formatDisplayNumber,
    localeSignal,
    pickBilingual,
    runGuidedMeshAdvisorAsync,
    type CalculatorFieldKey,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import type { GuidedMeshAdvisorResult } from '../../../utils/micromag/diagnostics.ts';
import type {
    ChiralRegime,
    DemagMode,
    EasyAxisRegime,
    GammaMode,
} from '../../../utils/micromag/types.ts';
import { MathSym, TypoUnit } from './MathFormatting.tsx';
import {
    CopyButton,
    ProvenanceBanner,
    TypoDeltaCell,
    TypoInputRow,
    TypoInputTableHead,
    TypoMeshPairCell,
    TypoPill,
    TypoReadoutRow,
    TypoReadoutTableHead,
    ZeroAssumptionBanner,
    type PillTone,
    type TypoDisclosureMode,
} from './TypoSharedControls.tsx';

export interface TypoTwoColumnBodyProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: TypoDisclosureMode;
    readonly onSetDisclosureMode: (mode: TypoDisclosureMode) => void;
    readonly onOpenMaterialsModal: () => void;
}

function formatEasyAxisLabel(regime: EasyAxisRegime): { readonly en: string; readonly zh: string } {
    if (regime === 'perpendicular') return biCopy('Perpendicular (PMA)', '垂直易轴 (PMA)');
    if (regime === 'in-plane') return biCopy('In-Plane Easy Axis', '面内易磁化轴');
    if (regime === 'compensated') return biCopy('Demag Compensated', '退磁形状补偿');
    return biCopy('Invalid', '无效输入');
}

function formatChiralRegimeLabel(
    regime: ChiralRegime,
): { readonly en: string; readonly zh: string } {
    if (regime === 'spontaneous-chiral-stripe') {
        return biCopy('Chiral Stripe (\u03ba \u2265 1)', '自发螺旋条纹 (\u03ba \u2265 1)');
    }
    if (regime === 'metastable-chiral-pma') {
        return biCopy('Metastable Chiral (0 < \u03ba < 1)', '亚稳手性相 (0 < \u03ba < 1)');
    }
    if (regime === 'achiral-pma') {
        return biCopy('Achiral PMA (D = 0)', '无手性垂直相 (D = 0)');
    }
    if (regime === 'in-plane') {
        return biCopy('In-Plane Magnetization', '面内磁化区间');
    }
    return biCopy('Invalid', '无效输入');
}

function gradePillTone(grade: string): PillTone {
    if (grade === 'pass') return 'ok';
    if (grade === 'warn' || grade === 'refinement-advisory') return 'warn';
    if (grade === 'fail' || grade === 'undersampled' || grade === 'invalid') return 'fail';
    return 'muted';
}

function formatGradeCopy(grade: string): { readonly en: string; readonly zh: string } {
    if (grade === 'pass') return biCopy('Pass', '合格');
    if (grade === 'warn' || grade === 'refinement-advisory') return biCopy('Advisory', '建议加密');
    if (grade === 'fail' || grade === 'undersampled') return biCopy('Undersampled', '欠采样');
    return biCopy('Pending', '待计算');
}

const PRISM_FIELDS: readonly CalculatorFieldKey[] = ['Lx', 'Ly', 'Lz'];

const CORE_MATERIAL_COMPACT_LABELS: Readonly<
    Partial<Record<CalculatorFieldKey, { readonly en: string; readonly zh: string }>>
> = Object.freeze({
    M_s: biCopy('Saturation Magnetization', '饱和磁化强度'),
    A_ex: biCopy('Exchange Stiffness', '交换刚度常数'),
    K_u1: biCopy('Uniaxial Anisotropy', '单轴磁晶各向异性'),
    D_ind: biCopy('Interfacial DMI', '界面 DMI 常数'),
    D_bulk: biCopy('Bulk Chiral DMI', '体相 DMI 常数'),
    t: biCopy('Film Thickness', '磁性层厚度'),
    Lx: biCopy('Prism Length', '棱柱长度'),
    Ly: biCopy('Prism Width', '棱柱宽度'),
    Lz: biCopy('Prism Thickness', '棱柱厚度'),
});

const MESH_AXIS_PAIRS: ReadonlyArray<{
    readonly stepKey: CalculatorFieldKey;
    readonly stepLabel: { readonly en: string; readonly zh: string };
    readonly countKey: CalculatorFieldKey;
    readonly countLabel: { readonly en: string; readonly zh: string };
}> = Object.freeze([
    {
        stepKey: 'dx',
        stepLabel: biCopy('Cell Step X', 'X 步长'),
        countKey: 'Nx',
        countLabel: biCopy('Grid Cells X', 'X 格点数'),
    },
    {
        stepKey: 'dy',
        stepLabel: biCopy('Cell Step Y', 'Y 步长'),
        countKey: 'Ny',
        countLabel: biCopy('Grid Cells Y', 'Y 格点数'),
    },
    {
        stepKey: 'dz',
        stepLabel: biCopy('Cell Step Z', 'Z 步长'),
        countKey: 'Nz',
        countLabel: biCopy('Grid Cells Z', 'Z 格点数'),
    },
]);

const PBC_FIELDS: readonly CalculatorFieldKey[] = ['PBC_x', 'PBC_y', 'PBC_z'];

const ADVANCED_MATERIAL_CANDIDATES: readonly CalculatorFieldKey[] = [
    'D_ind',
    'D_bulk',
    'K_s',
    'D_s',
    'alpha',
    'g_factor',
    'Lx',
    'Ly',
    'Lz',
    'theta_B_deg',
    'B_z',
    'B_ext',
];

const SNAPSHOT_OUTPUT_UNITS: Readonly<
    Record<string, { readonly siUnit: string; readonly engUnit: string }>
> = Object.freeze({
    K_d: { siUnit: 'J/m^3', engUnit: 'kJ/m^3' },
    K_eff: { siUnit: 'J/m^3', engUnit: 'kJ/m^3' },
    Q: { siUnit: '', engUnit: '' },
    l_ex: { siUnit: 'm', engUnit: 'nm' },
    Delta_0: { siUnit: 'm', engUnit: 'nm' },
    Delta_eff: { siUnit: 'm', engUnit: 'nm' },
    delta_DW: { siUnit: 'm', engUnit: 'nm' },
    sigma_0: { siUnit: 'J/m^2', engUnit: 'mJ/m^2' },
    sigma_DW: { siUnit: 'J/m^2', engUnit: 'mJ/m^2' },
    D_c: { siUnit: 'J/m^2', engUnit: 'mJ/m^2' },
    kappa: { siUnit: '', engUnit: '' },
    l_c: { siUnit: 'm', engUnit: 'nm' },
    xi_DMI: { siUnit: 'm', engUnit: 'nm' },
    L_D: { siUnit: 'm', engUnit: 'nm' },
    B_s: { siUnit: 'T', engUnit: 'mT' },
    B_K: { siUnit: 'T', engUnit: 'mT' },
    B_Keff: { siUnit: 'T', engUnit: 'mT' },
    B_DMI: { siUnit: 'T', engUnit: 'mT' },
    B_sw: { siUnit: 'T', engUnit: 'mT' },
    l_min: { siUnit: 'm', engUnit: 'nm' },
    lateralResolutionRatio: { siUnit: '', engUnit: '' },
    activeResolutionRatio: { siUnit: '', engUnit: '' },
    dtheta_max_deg: { siUnit: 'deg', engUnit: 'deg' },
    vramEstimateMB: { siUnit: 'MB', engUnit: 'MB' },
});

function buildCompactMx3Preview(store: CalculatorStore): string {
    const nx = store.fields.Nx.siValue.value ?? 128;
    const ny = store.fields.Ny.siValue.value ?? 128;
    const nz = store.fields.Nz.siValue.value ?? 1;
    const dx = store.fields.dx.siValue.value ?? 2e-9;
    const dy = store.fields.dy.siValue.value ?? 2e-9;
    const dz = store.fields.dz.siValue.value ?? 0.6e-9;
    const ms = store.fields.M_s.siValue.value;
    const aex = store.fields.A_ex.siValue.value;
    const ku1 = store.fields.K_u1.siValue.value;
    const dind = store.chiralityPreview.value.effectiveMuMax3Dind;
    const dbulk = store.fields.D_bulk.siValue.value ?? 0;

    const lines: string[] = [
        `SetGridsize(${Math.round(nx)}, ${Math.round(ny)}, ${Math.round(nz)})`,
        `SetCellsize(${formatDisplayNumber(dx)}, ${formatDisplayNumber(dy)}, ${formatDisplayNumber(dz)})`,
        `Msat = ${ms !== null ? formatDisplayNumber(ms) : '0'}; Aex = ${aex !== null ? formatDisplayNumber(aex) : '0'}; Ku1 = ${ku1 !== null ? formatDisplayNumber(ku1) : '0'}`,
    ];
    if (dbulk !== 0 && dind === 0) {
        lines.push(`Dbulk = ${formatDisplayNumber(dbulk)}; anisU = vector(0, 0, 1)`);
    } else {
        lines.push(`Dind = ${formatDisplayNumber(dind)}; anisU = vector(0, 0, 1)`);
    }
    return lines.join('\n');
}

export function TypoTwoColumnBody(props: TypoTwoColumnBodyProps): JSX.Element {
    const { store, disclosureMode, onSetDisclosureMode, onOpenMaterialsModal } = props;

    const statics = store.coreStatics.value;
    const mh = store.meshHealth.value;
    const caveat = store.thickFlake1DCaveat.value;
    const chir = store.chiralityPreview.value;
    const demagMode = store.demagMode.value;
    const gammaMode = store.gammaMode.value;
    const dmiMode = store.dmiSignConvention.value;
    const isEng = store.unitSystem.value === 'engineering';
    const isWide = store.wideView.value;
    const invalidDrafts = store.invalidDraftFields.value;
    const locale = localeSignal.value;

    const isAdvanced = disclosureMode === 'advanced';

    const [meshOpenInBasic, setMeshOpenInBasic] = useState(false);
    const [meshCollapsedInAdv, setMeshCollapsedInAdv] = useState(false);
    const [extOutOpenInBasic, setExtOutOpenInBasic] = useState(false);
    const [extOutCollapsedInAdv, setExtOutCollapsedInAdv] = useState(false);
    const [advRegsCollapsedInAdv, setAdvRegsCollapsedInAdv] = useState(false);
    const [snapshotsOpenInBasic, setSnapshotsOpenInBasic] = useState(false);
    const [snapCollapsedInAdv, setSnapCollapsedInAdv] = useState(false);

    const showMeshDetails = isAdvanced ? !meshCollapsedInAdv : meshOpenInBasic;
    const showExtendedOutputs = isAdvanced ? !extOutCollapsedInAdv : extOutOpenInBasic;
    const showAdvRegisters = isAdvanced && !advRegsCollapsedInAdv;
    const showSnapshotsPanel = isAdvanced ? !snapCollapsedInAdv : snapshotsOpenInBasic;

    const showProvenance = isAdvanced;
    const showSi = isAdvanced;
    const showDelta = showSnapshotsPanel && store.activeSnapshotComparison.value !== null;

    const [advisorRes, setAdvisorRes] = useState<GuidedMeshAdvisorResult | null>(null);
    const [advisorBusy, setAdvisorBusy] = useState(false);

    const handleRunMeshAdvisor = async (): Promise<void> => {
        const nx = store.fields.Nx.siValue.value;
        const ny = store.fields.Ny.siValue.value;
        const nz = store.fields.Nz.siValue.value;
        const dx = store.fields.dx.siValue.value;
        const dy = store.fields.dy.siValue.value;
        const dz = store.fields.dz.siValue.value;
        const s = store.coreStatics.value;
        if (
            !s ||
            !s.valid ||
            nx === null ||
            ny === null ||
            nz === null ||
            dx === null ||
            dy === null ||
            dz === null
        ) {
            return;
        }
        setAdvisorBusy(true);
        try {
            const res = await runGuidedMeshAdvisorAsync({
                Nx: nx,
                Ny: ny,
                Nz: nz,
                dx,
                dy,
                dz,
                PBC_x: store.fields.PBC_x.siValue.value ?? 0,
                PBC_y: store.fields.PBC_y.siValue.value ?? 0,
                PBC_z: store.fields.PBC_z.siValue.value ?? 0,
                statics: s,
                ...(mh ? { baselineMesh: mh.raw } : {}),
            });
            setAdvisorRes(res);
        } finally {
            setAdvisorBusy(false);
        }
    };

    const [snapLabelDraft, setSnapLabelDraft] = useState('');
    const [urlCopied, setUrlCopied] = useState(false);
    const slotA = store.snapshots.slotA.value;
    const slotB = store.snapshots.slotB.value;
    const activeDiffSlot = store.snapshots.activeComparisonSlot.value;
    const activeComp = store.activeSnapshotComparison.value;

    const handlePinSnapshot = (slot: 'A' | 'B'): void => {
        const cleanLabel = snapLabelDraft.trim();
        store.pinCurrentSnapshot(slot, cleanLabel.length > 0 ? cleanLabel : undefined);
        setSnapLabelDraft('');
    };

    const handleSyncCopyPermalink = (): void => {
        const query = store.syncPermalinkToHistory();
        const fullUrl =
            typeof window !== 'undefined'
                ? `${window.location.origin}${window.location.pathname}${query ?? store.encodePermalink(window.location.search)}`
                : (query ?? store.encodePermalink());
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
            void navigator.clipboard.writeText(fullUrl).then(
                () => {
                    setUrlCopied(true);
                    setTimeout(() => setUrlCopied(false), 1400);
                },
                () => {
                    setUrlCopied(false);
                },
            );
        }
    };

    const useBulkDmiAsPrimary =
        (store.fields.D_bulk.siValue.value ?? 0) !== 0 &&
        (store.fields.D_ind.siValue.value ?? 0) === 0;
    const primaryDmiKey: CalculatorFieldKey = useBulkDmiAsPrimary ? 'D_bulk' : 'D_ind';

    const coreMaterialFields: CalculatorFieldKey[] = ['M_s', 'A_ex', 'K_u1', primaryDmiKey, 't'];
    if (!isAdvanced && demagMode === 'aharoni-prism') {
        for (const pf of PRISM_FIELDS) {
            coreMaterialFields.push(pf);
        }
    }
    if (!isAdvanced && invalidDrafts.length > 0) {
        for (const fk of ADVANCED_MATERIAL_CANDIDATES) {
            if (!coreMaterialFields.includes(fk) && invalidDrafts.includes(fk)) {
                coreMaterialFields.push(fk);
            }
        }
    }

    const surfacedInvalidPbcFields: CalculatorFieldKey[] = [];
    if (!isAdvanced && invalidDrafts.length > 0) {
        for (const pk of PBC_FIELDS) {
            if (invalidDrafts.includes(pk)) {
                surfacedInvalidPbcFields.push(pk);
            }
        }
    }

    const changedInputEntries = activeComp
        ? Object.entries(activeComp.inputDeltas).filter(
              ([, d]) =>
                  d.comparable &&
                  d.direction !== 'unchanged' &&
                  d.absDelta !== null &&
                  d.absDelta !== 0,
          )
        : [];
    const changedOutputEntries = activeComp
        ? Object.entries(activeComp.outputDeltas).filter(
              ([, d]) =>
                  d.comparable &&
                  d.direction !== 'unchanged' &&
                  d.absDelta !== null &&
                  d.absDelta !== 0,
          )
        : [];

    const mx3Snippet = buildCompactMx3Preview(store);

    return (
        <div class="space-y-3 min-w-0">
            <ZeroAssumptionBanner store={store} />
            <ProvenanceBanner store={store} onOpenMaterialsModal={onOpenMaterialsModal} />

            {/* Core Two-Column Layout (7/5 Split preserving V5 structural proportions) */}
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
                {/* Left Column (7/12): Core Material & Mesh Input Parameters */}
                <div class="lg:col-span-7 min-w-0 space-y-3">
                    <section class="border border-border rounded bg-background overflow-hidden">
                        <div class="typo-section-header border-b border-border px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap bg-surface">
                            <h2 class="typo-section-title text-sm text-foreground m-0">
                                <Bi
                                    en="Core Material & Film Geometry"
                                    zh="核心材料与薄膜几何"
                                />
                            </h2>
                            <div
                                role="group"
                                aria-label={pickBilingual(
                                    biCopy('Demagnetization geometry mode', '退磁几何模式'),
                                    locale,
                                )}
                                class="inline-flex items-center rounded border border-border overflow-hidden text-xs"
                            >
                                {(['thin-film', 'aharoni-prism'] as readonly DemagMode[]).map(
                                    (m, idx) => (
                                        <button
                                            key={m}
                                            type="button"
                                            aria-pressed={demagMode === m ? 'true' : 'false'}
                                            onClick={() => {
                                                store.demagMode.value = m;
                                            }}
                                            class={`typo-seg-btn px-2 py-0.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent cursor-pointer ${
                                                idx > 0 ? 'border-l border-border ' : ''
                                            }${
                                                demagMode === m
                                                    ? 'bg-accent text-background font-semibold'
                                                    : 'bg-background text-foreground hover:text-accent'
                                            }`}
                                        >
                                            {m === 'thin-film' ? (
                                                <Bi en="Thin-Film" zh="超薄膜" />
                                            ) : (
                                                <Bi en="3D Prism" zh="三维棱柱" />
                                            )}
                                        </button>
                                    ),
                                )}
                            </div>
                        </div>

                        <TypoInputTableHead
                            showProvenance={showProvenance}
                            showSiPreview={showSi}
                            showDelta={showDelta}
                        />
                        <div class="divide-y divide-border">
                            {coreMaterialFields.map((fk) => (
                                <TypoInputRow
                                    key={fk}
                                    store={store}
                                    fieldKey={fk}
                                    compactLabel={CORE_MATERIAL_COMPACT_LABELS[fk]}
                                    showProvenance={showProvenance}
                                    showSiPreview={showSi}
                                    showDelta={showDelta}
                                />
                            ))}
                        </div>
                    </section>

                    <section class="border border-border rounded bg-background overflow-hidden">
                        <div class="typo-section-header border-b border-border px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap bg-surface">
                            <h2 class="typo-section-title text-sm text-foreground m-0">
                                <Bi
                                    en="Mesh Cell Step & Grid Count"
                                    zh="网格步长与格点划分"
                                />
                            </h2>
                            {mh?.valid && mh.raw.boxSize.Lx.value !== null ? (
                                <span class="typo-tabular border border-border rounded bg-background px-2 py-0.5 text-xs text-foreground">
                                    <span class="text-text-muted">
                                        <Bi en="Volume:" zh="尺寸:" />
                                    </span>{' '}
                                    {formatDisplayNumber(
                                        Number((mh.raw.boxSize.Lx.value * 1e9).toPrecision(4)),
                                    )}
                                    {' \u00d7 '}
                                    {formatDisplayNumber(
                                        Number(
                                            ((mh.raw.boxSize.Ly.value ?? 0) * 1e9).toPrecision(4),
                                        ),
                                    )}
                                    {' \u00d7 '}
                                    {formatDisplayNumber(
                                        Number(
                                            ((mh.raw.boxSize.Lz.value ?? 0) * 1e9).toPrecision(4),
                                        ),
                                    )}{' '}
                                    <TypoUnit unit="nm" className="text-text-muted" />
                                </span>
                            ) : null}
                        </div>

                        <div class="divide-y divide-border">
                            {MESH_AXIS_PAIRS.map((pair) => (
                                <div
                                    key={pair.stepKey}
                                    class="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-border"
                                >
                                    <TypoMeshPairCell
                                        store={store}
                                        fieldKey={pair.stepKey}
                                        shortLabel={pair.stepLabel}
                                        showSiPreview={showSi}
                                        showDelta={showDelta}
                                    />
                                    <TypoMeshPairCell
                                        store={store}
                                        fieldKey={pair.countKey}
                                        shortLabel={pair.countLabel}
                                        showSiPreview={showSi}
                                        showDelta={showDelta}
                                    />
                                </div>
                            ))}
                            {surfacedInvalidPbcFields.map((fk) => (
                                <TypoInputRow
                                    key={fk}
                                    store={store}
                                    fieldKey={fk}
                                    showProvenance={false}
                                    showSiPreview={showSi}
                                    showDelta={showDelta}
                                />
                            ))}
                        </div>
                    </section>
                </div>

                {/* Right Column (5/12): Characteristic Scales, Mesh Health & .mx3 Code Sample */}
                <div class="lg:col-span-5 min-w-0 space-y-3">
                    <section class="border border-border rounded bg-background overflow-hidden">
                        <div class="typo-section-header border-b border-border px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap bg-surface">
                            <h2 class="typo-section-title text-sm text-foreground m-0">
                                <Bi
                                    en="Characteristic Scales & Regime"
                                    zh="核心特征尺度与磁相"
                                />
                            </h2>
                            {statics?.valid && statics.demag.dN.value !== null ? (
                                <span class="typo-tabular border border-border rounded bg-background px-1.5 py-0.5 text-xs text-foreground">
                                    <MathSym symbol="dN" /> = {statics.demag.dN.value.toFixed(4)}
                                </span>
                            ) : null}
                        </div>

                        {statics?.valid ? (
                            <>
                                <div class="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-border border-b border-border bg-background">
                                    <div class="px-2.5 py-1.5 min-w-0">
                                        <div class="typo-sublabel text-[11px] text-text-muted">
                                            <Bi en="Easy-Axis Regime" zh="易磁化轴取向" />
                                        </div>
                                        <div class="typo-regime-value mt-0.5 text-xs text-foreground leading-snug break-words">
                                            <Bi text={formatEasyAxisLabel(statics.easyAxisRegime)} />
                                        </div>
                                    </div>
                                    <div class="px-2.5 py-1.5 min-w-0">
                                        <div class="typo-sublabel text-[11px] text-text-muted">
                                            <Bi en="Chiral Stability" zh="手性相态分类" />
                                        </div>
                                        <div class="typo-regime-value mt-0.5 text-xs text-foreground leading-snug break-words">
                                            <Bi text={formatChiralRegimeLabel(statics.chiralRegime)} />
                                        </div>
                                    </div>
                                </div>

                                <TypoReadoutTableHead showSi={showSi} showDelta={showDelta} />
                                <div class="divide-y divide-border">
                                    <TypoReadoutRow
                                        store={store}
                                        symbol="l_ex"
                                        label={biCopy('Exchange Length', '静磁交换长度')}
                                        quantity={statics.l_ex}
                                        siUnit="m"
                                        engUnit="nm"
                                        deltaKey="l_ex"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <TypoReadoutRow
                                        store={store}
                                        symbol="Delta_eff"
                                        label={biCopy(
                                            'Effective Wall Width Parameter',
                                            '有效畴壁宽度参数',
                                        )}
                                        quantity={statics.Delta_eff}
                                        siUnit="m"
                                        engUnit="nm"
                                        deltaKey="Delta_eff"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <TypoReadoutRow
                                        store={store}
                                        symbol="delta_DW"
                                        label={biCopy(
                                            'Lilley Domain-Wall Width',
                                            'Lilley 畴壁全宽',
                                        )}
                                        quantity={statics.delta_DW}
                                        siUnit="m"
                                        engUnit="nm"
                                        deltaKey="delta_DW"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <TypoReadoutRow
                                        store={store}
                                        symbol="Q"
                                        label={biCopy(
                                            'Magnetostatic Quality Factor',
                                            '磁静品质因数',
                                        )}
                                        quantity={statics.Q}
                                        siUnit=""
                                        deltaKey="Q"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <TypoReadoutRow
                                        store={store}
                                        symbol="K_eff"
                                        label={biCopy(
                                            'Effective Uniaxial Anisotropy',
                                            '有效垂直各向异性',
                                        )}
                                        quantity={statics.K_eff}
                                        siUnit="J/m^3"
                                        engUnit="kJ/m^3"
                                        deltaKey="K_eff"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <TypoReadoutRow
                                        store={store}
                                        symbol="kappa"
                                        label={biCopy(
                                            'Chiral Stability Parameter',
                                            '手性稳定参量',
                                        )}
                                        quantity={statics.kappa}
                                        siUnit=""
                                        deltaKey="kappa"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <TypoReadoutRow
                                        store={store}
                                        symbol="L_D"
                                        label={biCopy('Zero-Field Helical Pitch', '零场螺旋周期')}
                                        quantity={statics.L_D}
                                        siUnit="m"
                                        engUnit="nm"
                                        deltaKey="L_D"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <TypoReadoutRow
                                        store={store}
                                        symbol="B_Keff"
                                        label={biCopy(
                                            'Effective Anisotropy Field',
                                            '有效各向异性场',
                                        )}
                                        quantity={statics.B_Keff}
                                        siUnit="T"
                                        engUnit="mT"
                                        deltaKey="B_Keff"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                </div>

                                <div class="border-t border-border px-2.5 py-1.5 bg-background flex items-center justify-between gap-2 flex-wrap">
                                    <span class="typo-sublabel text-[11px] text-text-muted">
                                        <Bi
                                            en="16 wall energies, critical DMI & fields"
                                            zh="其余 16 项能量密度与临界场"
                                        />
                                    </span>
                                    <button
                                        type="button"
                                        aria-expanded={showExtendedOutputs ? 'true' : 'false'}
                                        onClick={() => {
                                            if (isAdvanced) {
                                                setExtOutCollapsedInAdv(!extOutCollapsedInAdv);
                                            } else {
                                                setExtOutOpenInBasic(!extOutOpenInBasic);
                                            }
                                        }}
                                        class="typo-btn border border-border rounded bg-background px-2 py-0.5 text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                    >
                                        {showExtendedOutputs ? (
                                            <Bi en="Hide Extended" zh="收起扩展读数" />
                                        ) : (
                                            <Bi en="Show All (16)" zh="展开全部 (16)" />
                                        )}
                                    </button>
                                </div>

                                {showExtendedOutputs ? (
                                    <div class="border-t border-border divide-y divide-border">
                                        <TypoReadoutRow
                                            store={store}
                                            symbol="K_d"
                                            label={biCopy(
                                                'Dipolar Shape Energy Scale',
                                                '静磁形状能标度',
                                            )}
                                            quantity={statics.K_d}
                                            siUnit="J/m^3"
                                            engUnit="kJ/m^3"
                                            deltaKey="K_d"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <TypoReadoutRow
                                            store={store}
                                            symbol="Delta_0"
                                            label={biCopy(
                                                'Intrinsic Wall Width Parameter',
                                                '本征晶格畴壁参数',
                                            )}
                                            quantity={statics.Delta_0}
                                            siUnit="m"
                                            engUnit="nm"
                                            deltaKey="Delta_0"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <TypoReadoutRow
                                            store={store}
                                            symbol="sigma_0"
                                            label={biCopy(
                                                'Achiral Domain-Wall Energy',
                                                '无手性畴壁能密度',
                                            )}
                                            quantity={statics.sigma_0}
                                            siUnit="J/m^2"
                                            engUnit="mJ/m^2"
                                            deltaKey="sigma_0"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <TypoReadoutRow
                                            store={store}
                                            symbol="sigma_DW"
                                            label={biCopy(
                                                'Chiral Domain-Wall Energy',
                                                '手性畴壁能密度',
                                            )}
                                            quantity={statics.sigma_DW}
                                            siUnit="J/m^2"
                                            engUnit="mJ/m^2"
                                            deltaKey="sigma_DW"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <TypoReadoutRow
                                            store={store}
                                            symbol="D_c"
                                            label={biCopy(
                                                'Rohart-Thiaville Critical DMI',
                                                'Rohart-Thiaville 临界 DMI',
                                            )}
                                            quantity={statics.D_c}
                                            siUnit="J/m^2"
                                            engUnit="mJ/m^2"
                                            deltaKey="D_c"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <TypoReadoutRow
                                            store={store}
                                            symbol="xi_DMI"
                                            label={biCopy('DMI Exchange Length', 'DMI 交换特征长度')}
                                            quantity={statics.xi_DMI}
                                            siUnit="m"
                                            engUnit="nm"
                                            deltaKey="xi_DMI"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <TypoReadoutRow
                                            store={store}
                                            symbol="l_c"
                                            label={biCopy(
                                                'Thiele Characteristic Length',
                                                'Thiele 特征长度',
                                            )}
                                            quantity={statics.l_c}
                                            siUnit="m"
                                            engUnit="nm"
                                            deltaKey="l_c"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <TypoReadoutRow
                                            store={store}
                                            symbol="t_c"
                                            label={biCopy(
                                                'Weak-Stripe Critical Thickness',
                                                '弱条纹畴临界厚度',
                                            )}
                                            quantity={statics.t_c}
                                            siUnit="m"
                                            engUnit="nm"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <TypoReadoutRow
                                            store={store}
                                            symbol="R_sd"
                                            label={biCopy(
                                                'Single-Domain Sphere Radius',
                                                '球形单畴临界半径',
                                            )}
                                            quantity={statics.R_sd}
                                            siUnit="m"
                                            engUnit="nm"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <TypoReadoutRow
                                            store={store}
                                            symbol="B_s"
                                            label={biCopy(
                                                'Saturation Demag Induction',
                                                '饱和退磁磁感应强度',
                                            )}
                                            quantity={statics.B_s}
                                            siUnit="T"
                                            engUnit="mT"
                                            deltaKey="B_s"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <TypoReadoutRow
                                            store={store}
                                            symbol="B_K"
                                            label={biCopy(
                                                'Intrinsic Anisotropy Field',
                                                '本征各向异性场',
                                            )}
                                            quantity={statics.B_K}
                                            siUnit="T"
                                            engUnit="mT"
                                            deltaKey="B_K"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <TypoReadoutRow
                                            store={store}
                                            symbol="B_DMI"
                                            label={biCopy('Effective DMI Field', '有效 DMI 等效场')}
                                            quantity={statics.B_DMI}
                                            siUnit="T"
                                            engUnit="mT"
                                            deltaKey="B_DMI"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <TypoReadoutRow
                                            store={store}
                                            symbol="B_D"
                                            label={biCopy(
                                                'Conical Saturation Field',
                                                '锥相饱和场',
                                            )}
                                            quantity={statics.B_D}
                                            siUnit="T"
                                            engUnit="mT"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <TypoReadoutRow
                                            store={store}
                                            symbol="B_W_0"
                                            label={biCopy(
                                                'Achiral Walker Breakdown Field',
                                                '无手性 Walker 击穿场',
                                            )}
                                            quantity={statics.B_W_0}
                                            siUnit="T"
                                            engUnit="mT"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <TypoReadoutRow
                                            store={store}
                                            symbol="B_W_DMI"
                                            label={biCopy(
                                                'DMI-Stabilized Walker Field',
                                                'DMI 稳定畴壁击穿场',
                                            )}
                                            quantity={statics.B_W_DMI}
                                            siUnit="T"
                                            engUnit="mT"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <TypoReadoutRow
                                            store={store}
                                            symbol="B_sw(theta_B)"
                                            label={biCopy(
                                                'Stoner-Wohlfarth Switching Field',
                                                'Stoner-Wohlfarth 相干翻转场',
                                            )}
                                            quantity={statics.B_sw}
                                            siUnit="T"
                                            engUnit="mT"
                                            deltaKey="B_sw"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                    </div>
                                ) : null}
                            </>
                        ) : (
                            <div class="p-3 text-xs text-text-muted">
                                <Bi
                                    en="Characteristic scales pause until required core inputs and any zero-assumption confirmations are complete."
                                    zh="请先完成必填参数与上方零静默假设确认，即可实时显示一维静磁特征尺度。"
                                />
                            </div>
                        )}
                    </section>

                    {/* Mesh Discretization Health */}
                    <section class="border border-border rounded bg-background divide-y divide-border overflow-hidden">
                        <div class="typo-section-header px-2.5 py-2 flex items-center justify-between gap-2 flex-wrap bg-surface">
                            <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                                <h2 class="typo-section-title text-sm text-foreground m-0">
                                    <Bi en="Mesh Health" zh="网格离散健康" />
                                </h2>
                                {mh?.valid ? (
                                    <>
                                        <TypoPill tone={gradePillTone(mh.activeGrade)}>
                                            <Bi text={formatGradeCopy(mh.activeGrade)} />
                                        </TypoPill>
                                        {mh.lateralResolutionRatio.value !== null ? (
                                            <span class="typo-tabular border border-border rounded bg-background px-1.5 py-0.5 text-xs text-foreground">
                                                <MathSym symbol="dx/l_min" /> ={' '}
                                                {mh.lateralResolutionRatio.value.toFixed(3)}
                                            </span>
                                        ) : null}
                                        {caveat.triggered ? (
                                            <TypoPill tone="warn">
                                                <MathSym symbol="t" /> &gt;{' '}
                                                <MathSym symbol="l_ex" />
                                            </TypoPill>
                                        ) : null}
                                    </>
                                ) : (
                                    <TypoPill tone="muted">
                                        <Bi en="Awaiting Inputs" zh="等待参数" />
                                    </TypoPill>
                                )}
                            </div>

                            <button
                                type="button"
                                aria-expanded={showMeshDetails ? 'true' : 'false'}
                                onClick={() => {
                                    if (isAdvanced) {
                                        setMeshCollapsedInAdv(!meshCollapsedInAdv);
                                    } else {
                                        setMeshOpenInBasic(!meshOpenInBasic);
                                    }
                                }}
                                class="typo-btn border border-border rounded bg-background px-2 py-0.5 text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                            >
                                {showMeshDetails ? (
                                    <Bi en="Hide" zh="收起" />
                                ) : (
                                    <Bi en="Diagnostics" zh="详细诊断" />
                                )}
                            </button>
                        </div>

                        {showMeshDetails && mh?.valid ? (
                            <>
                                <TypoReadoutTableHead showSi={showSi} showDelta={showDelta} />
                                <div class="divide-y divide-border">
                                    <TypoReadoutRow
                                        store={store}
                                        symbol="l_min"
                                        symbolExtra={mh.raw.controllingScale ?? undefined}
                                        label={biCopy(
                                            'Controlling Continuum Scale',
                                            '主控连续介质特征长度',
                                        )}
                                        quantity={mh.raw.l_min}
                                        siUnit="m"
                                        engUnit="nm"
                                        deltaKey="l_min"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <TypoReadoutRow
                                        store={store}
                                        symbol="max(dx,dy)/l_min"
                                        label={biCopy(
                                            'Lateral Step Ratio (< 0.50)',
                                            '横向离散比值 (< 0.50)',
                                        )}
                                        quantity={mh.lateralResolutionRatio}
                                        siUnit=""
                                        deltaKey="lateralResolutionRatio"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <TypoReadoutRow
                                        store={store}
                                        symbol="dtheta_max"
                                        label={biCopy(
                                            'Adjacent Wall Angle (< 20\u00b0)',
                                            '畴壁最大相邻转角 (< 20\u00b0)',
                                        )}
                                        quantity={mh.raw.dtheta_max_deg}
                                        siUnit="deg"
                                        engUnit="deg"
                                        deltaKey="dtheta_max_deg"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <TypoReadoutRow
                                        store={store}
                                        symbol="cells / DW"
                                        label={biCopy(
                                            'Cells Across Lilley Wall',
                                            'Lilley 畴壁内网格点数',
                                        )}
                                        quantity={mh.raw.cells_per_DW}
                                        siUnit=""
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <TypoReadoutRow
                                        store={store}
                                        symbol="VRAM_est"
                                        label={biCopy(
                                            'Estimated MuMax3 GPU VRAM',
                                            'MuMax3 预估显存占用',
                                        )}
                                        quantity={mh.raw.vramEstimateMB}
                                        siUnit="MB"
                                        deltaKey="vramEstimateMB"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                </div>

                                <div class="px-2.5 py-2 text-xs flex items-center justify-between gap-2 flex-wrap bg-background">
                                    <span class="typo-tabular text-text-muted break-words min-w-0">
                                        <Bi en="7-Smooth cuFFT:" zh="7-Smooth 网格:" />{' '}
                                        {(['Nx', 'Ny', 'Nz'] as const)
                                            .map((ax) => {
                                                const c = mh.raw.cufft[ax];
                                                if (!c) return `${ax}: ?`;
                                                return c.isSmooth
                                                    ? `${ax}=${c.n}`
                                                    : `${ax}=${c.n} \u2192 ${c.lower}|${c.upper}`;
                                            })
                                            .join(', ')}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => void handleRunMeshAdvisor()}
                                        disabled={advisorBusy || !statics?.valid}
                                        class="typo-btn border border-border rounded bg-background px-2.5 py-1 text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                                    >
                                        <Bi
                                            en={
                                                advisorBusy
                                                    ? 'Checking...'
                                                    : '7-Smooth Mesh Advisor'
                                            }
                                            zh={advisorBusy ? '计算中...' : '7-Smooth 网格顾问'}
                                        />
                                    </button>
                                </div>

                                {advisorRes?.suggestion ? (
                                    <div class="p-2.5 space-y-2 text-xs bg-background">
                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                            <TypoPill tone={advisorRes.triggered ? 'warn' : 'ok'}>
                                                <Bi
                                                    en={
                                                        advisorRes.triggered
                                                            ? 'Refinement Available'
                                                            : 'Mesh Optimal'
                                                    }
                                                    zh={
                                                        advisorRes.triggered
                                                            ? '可优化为 7-Smooth'
                                                            : '当前网格已最优'
                                                    }
                                                />
                                            </TypoPill>
                                            <div class="flex items-center gap-1.5 flex-wrap">
                                                <CopyButton
                                                    copyText={advisorRes.suggestion.mx3Snippet}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const aft = advisorRes.suggestion?.after;
                                                        if (aft) {
                                                            store.applyGuidedMeshValues({
                                                                Nx: aft.Nx,
                                                                Ny: aft.Ny,
                                                                Nz: aft.Nz,
                                                                dx: aft.dx,
                                                                dy: aft.dy,
                                                                dz: aft.dz,
                                                            });
                                                            setAdvisorRes(null);
                                                        }
                                                    }}
                                                    class="typo-btn bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                                                >
                                                    <Bi
                                                        en="Apply 7-Smooth"
                                                        zh="应用 7-Smooth 网格"
                                                    />
                                                </button>
                                            </div>
                                        </div>
                                        <pre class="typo-code m-0 border border-border rounded p-2 text-[11.5px] overflow-x-auto bg-background text-foreground">
                                            {advisorRes.suggestion.mx3Snippet}
                                        </pre>
                                    </div>
                                ) : null}
                            </>
                        ) : null}
                    </section>

                    {/* Compact MuMax3 .mx3 Code Preview (demonstrates .typo-code monospace across T1..T5) */}
                    <section class="border border-border rounded bg-background overflow-hidden">
                        <div class="typo-section-header border-b border-border px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap bg-surface">
                            <h2 class="typo-section-title text-sm text-foreground m-0">
                                <Bi en="MuMax3 .mx3 Snippet" zh="MuMax3 .mx3 脚本片段" />
                            </h2>
                            <CopyButton
                                copyText={mx3Snippet}
                                label={<Bi en="Copy .mx3" zh="复制 .mx3" />}
                            />
                        </div>
                        <pre
                            data-testid="typo-mx3-code"
                            class="typo-code m-0 px-2.5 py-2 text-xs leading-relaxed overflow-x-auto bg-background text-foreground"
                        >
                            {mx3Snippet}
                        </pre>
                    </section>
                </div>
            </div>

            {/* Progressive Disclosure Footer Bar in Basic Mode */}
            {!isAdvanced ? (
                <div class="border border-border rounded bg-background px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap">
                    <span class="typo-sublabel text-xs text-text-muted">
                        <Bi
                            en="Additional parameters: 3D prism, Lande g-factor, DMI sign convention, PBC & A/B baseline diffs."
                            zh="更多参数: 三维棱柱、g 因子、DMI 符号约定、周期边界条件与 A/B 基准对比。"
                        />
                    </span>
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <button
                            type="button"
                            aria-expanded={showSnapshotsPanel ? 'true' : 'false'}
                            onClick={() => setSnapshotsOpenInBasic(!snapshotsOpenInBasic)}
                            class="typo-btn border border-border rounded bg-background px-2.5 py-1 text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            {showSnapshotsPanel ? (
                                <Bi en="Hide A/B Diff" zh="收起 A/B 对比" />
                            ) : (
                                <Bi en="A/B Diff & Share URL" zh="A/B 对比与分享链接" />
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => onSetDisclosureMode('advanced')}
                            class="typo-btn bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Show Advanced Parameters" zh="展开高级物理参数" />
                        </button>
                    </div>
                </div>
            ) : null}

            {/* Advanced Physics, DMI Chirality, 3D Prism & PBC */}
            {isAdvanced ? (
                <section class="border border-border rounded bg-background divide-y divide-border overflow-hidden">
                    <div class="typo-section-header px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap bg-surface">
                        <h2 class="typo-section-title text-sm text-foreground m-0">
                            <Bi
                                en="Advanced Physics, DMI Convention, 3D Prism & PBC"
                                zh="高级物理参数、DMI 符号约定、三维棱柱与周期边界"
                            />
                        </h2>
                        <button
                            type="button"
                            aria-expanded={showAdvRegisters ? 'true' : 'false'}
                            onClick={() => setAdvRegsCollapsedInAdv(!advRegsCollapsedInAdv)}
                            class="typo-btn border border-border rounded bg-background px-2 py-0.5 text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            {showAdvRegisters ? (
                                <Bi en="Collapse" zh="收起" />
                            ) : (
                                <Bi en="Expand" zh="展开" />
                            )}
                        </button>
                    </div>

                    {showAdvRegisters ? (
                        <>
                            <div class="p-2.5 space-y-2 text-xs bg-background">
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    <div class="flex items-center gap-2 flex-wrap">
                                        <span class="text-text-muted">
                                            <Bi en="DMI Convention:" zh="DMI 符号约定:" />
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                store.setDmiSignConvention(
                                                    dmiMode === 'mumax3-lifshitz'
                                                        ? 'bls-cycloid'
                                                        : 'mumax3-lifshitz',
                                                )
                                            }
                                            class="typo-btn border border-border rounded bg-surface px-2.5 py-1 text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                        >
                                            {dmiMode === 'mumax3-lifshitz'
                                                ? 'MuMax3 Lifshitz'
                                                : 'BLS Cycloid'}
                                        </button>
                                        <TypoPill
                                            tone={
                                                chir.requiresExplicitSignConfirmation
                                                    ? 'warn'
                                                    : 'accent'
                                            }
                                        >
                                            <Bi text={chir.badgeLabel} />
                                        </TypoPill>
                                    </div>

                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <span class="text-text-muted">
                                            <Bi en="Gyromagnetic \u03b3:" zh="旋磁比 \u03b3:" />
                                        </span>
                                        {(
                                            ['mumax3', 'codata', 'g-factor'] as readonly GammaMode[]
                                        ).map((gm) => (
                                            <button
                                                key={gm}
                                                type="button"
                                                onClick={() => {
                                                    store.gammaMode.value = gm;
                                                }}
                                                class={`typo-seg-btn rounded border px-2 py-0.5 text-xs focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                                    gammaMode === gm
                                                        ? 'bg-accent text-background border-accent font-semibold'
                                                        : 'bg-background border-border text-foreground hover:border-accent'
                                                }`}
                                            >
                                                {gm === 'mumax3'
                                                    ? 'MuMax3'
                                                    : gm === 'codata'
                                                      ? 'CODATA'
                                                      : 'Lande g'}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            <div
                                class={
                                    isWide
                                        ? 'grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-border'
                                        : 'grid grid-cols-1 divide-y divide-border'
                                }
                            >
                                <div class="min-w-0 divide-y divide-border">
                                    {(
                                        [
                                            'D_ind',
                                            'D_bulk',
                                            'K_s',
                                            'D_s',
                                            'alpha',
                                            'g_factor',
                                            'theta_B_deg',
                                            'B_z',
                                            'B_ext',
                                        ] as const
                                    ).map((fk) => (
                                        <TypoInputRow
                                            key={fk}
                                            store={store}
                                            fieldKey={fk}
                                            showProvenance={true}
                                            showSiPreview={true}
                                            showDelta={showDelta}
                                        />
                                    ))}
                                </div>

                                <div class="min-w-0 divide-y divide-border">
                                    {([...PRISM_FIELDS, ...PBC_FIELDS] as const).map((fk) => (
                                        <TypoInputRow
                                            key={fk}
                                            store={store}
                                            fieldKey={fk}
                                            showProvenance={false}
                                            showSiPreview={true}
                                            showDelta={showDelta}
                                        />
                                    ))}
                                </div>
                            </div>
                        </>
                    ) : null}
                </section>
            ) : null}

            {/* A/B Baseline Snapshots & Permalink Sub-Panel */}
            {showSnapshotsPanel || isAdvanced ? (
                <section class="border border-border rounded bg-background divide-y divide-border overflow-hidden">
                    <div class="typo-section-header px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap bg-surface">
                        <h2 class="typo-section-title text-sm text-foreground m-0">
                            <Bi
                                en="A/B Baseline Comparison & Permalink"
                                zh="A/B 基准对比与永久链接"
                            />
                        </h2>
                        <button
                            type="button"
                            aria-expanded={showSnapshotsPanel ? 'true' : 'false'}
                            onClick={() => {
                                if (isAdvanced) {
                                    setSnapCollapsedInAdv(!snapCollapsedInAdv);
                                } else {
                                    setSnapshotsOpenInBasic(!snapshotsOpenInBasic);
                                }
                            }}
                            class="typo-btn border border-border rounded bg-background px-2 py-0.5 text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            {showSnapshotsPanel ? (
                                <Bi en="Collapse" zh="收起" />
                            ) : (
                                <Bi en="Expand" zh="展开" />
                            )}
                        </button>
                    </div>

                    {showSnapshotsPanel ? (
                        <>
                            <div class="p-2.5 space-y-2 text-xs bg-background">
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <input
                                            type="text"
                                            value={snapLabelDraft}
                                            onInput={(e) =>
                                                setSnapLabelDraft(
                                                    (e.currentTarget as HTMLInputElement).value,
                                                )
                                            }
                                            placeholder={pickBilingual(
                                                biCopy('Optional snapshot label', '可选快照名称'),
                                                locale,
                                            )}
                                            aria-label={pickBilingual(
                                                biCopy('Snapshot label', '快照标签名称'),
                                                locale,
                                            )}
                                            class="w-40 rounded border border-border bg-background px-2 py-1 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => handlePinSnapshot('A')}
                                            class="typo-btn border border-border rounded bg-background px-2 py-1 text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                        >
                                            <Bi en="Pin Baseline A" zh="锁定基准 A" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handlePinSnapshot('B')}
                                            class="typo-btn border border-border rounded bg-background px-2 py-1 text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                        >
                                            <Bi en="Pin Baseline B" zh="锁定基准 B" />
                                        </button>
                                    </div>

                                    <button
                                        type="button"
                                        onClick={handleSyncCopyPermalink}
                                        class="typo-btn bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                                    >
                                        {urlCopied ? (
                                            <Bi en="URL Copied" zh="链接已复制" />
                                        ) : (
                                            <Bi en="Sync & Copy URL" zh="同步并复制链接" />
                                        )}
                                    </button>
                                </div>

                                <div class="flex items-center gap-1.5 flex-wrap">
                                    <span class="text-text-muted">
                                        <Bi en="Compare Against:" zh="对比基准:" />
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => store.snapshots.selectComparisonSlot(null)}
                                        class={`typo-btn rounded border bg-background px-2 py-0.5 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                            activeDiffSlot === null
                                                ? 'border-foreground font-semibold text-foreground'
                                                : 'border-border text-text-muted hover:border-accent'
                                        }`}
                                    >
                                        <Bi en="Off" zh="关闭" />
                                    </button>
                                    <button
                                        type="button"
                                        disabled={slotA === null}
                                        onClick={() => store.snapshots.selectComparisonSlot('A')}
                                        class={`typo-btn rounded border px-2 py-0.5 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 cursor-pointer ${
                                            activeDiffSlot === 'A'
                                                ? 'bg-accent text-background border-accent font-semibold'
                                                : 'bg-background border-border text-foreground hover:border-accent'
                                        }`}
                                    >
                                        A{slotA ? ` (${slotA.label.slice(0, 18)})` : ''}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={slotB === null}
                                        onClick={() => store.snapshots.selectComparisonSlot('B')}
                                        class={`typo-btn rounded border px-2 py-0.5 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 cursor-pointer ${
                                            activeDiffSlot === 'B'
                                                ? 'bg-accent text-background border-accent font-semibold'
                                                : 'bg-background border-border text-foreground hover:border-accent'
                                        }`}
                                    >
                                        B{slotB ? ` (${slotB.label.slice(0, 18)})` : ''}
                                    </button>
                                </div>
                            </div>

                            {activeComp ? (
                                changedInputEntries.length > 0 ||
                                changedOutputEntries.length > 0 ? (
                                    <div class="divide-y divide-border text-xs bg-background">
                                        {changedInputEntries.map(([rawKey, delta]) => {
                                            const fk = rawKey as CalculatorFieldKey;
                                            const u = store.fields[fk]?.displayUnit.value ?? '';
                                            const bScaled =
                                                delta.baselineValue !== null
                                                    ? u
                                                        ? (convertFromSi(delta.baselineValue, u) ??
                                                          delta.baselineValue)
                                                        : delta.baselineValue
                                                    : null;
                                            const cScaled =
                                                delta.currentValue !== null
                                                    ? u
                                                        ? (convertFromSi(delta.currentValue, u) ??
                                                          delta.currentValue)
                                                        : delta.currentValue
                                                    : null;
                                            return (
                                                <div
                                                    key={`in-${rawKey}`}
                                                    class="grid grid-cols-1 sm:grid-cols-12 sm:divide-x sm:divide-border"
                                                >
                                                    <div class="sm:col-span-4 px-3 py-1.5 min-w-0">
                                                        <MathSym symbol={fk} />
                                                    </div>
                                                    <div class="sm:col-span-3 px-3 py-1.5 typo-tabular text-text-muted">
                                                        {bScaled !== null
                                                            ? formatDisplayNumber(
                                                                  Number(bScaled.toPrecision(5)),
                                                              )
                                                            : '--'}{' '}
                                                        {u ? <TypoUnit unit={u} /> : null}
                                                    </div>
                                                    <div class="sm:col-span-2 px-3 py-1.5 typo-kpi-value text-foreground">
                                                        {cScaled !== null
                                                            ? formatDisplayNumber(
                                                                  Number(cScaled.toPrecision(5)),
                                                              )
                                                            : '--'}{' '}
                                                        {u ? (
                                                            <TypoUnit
                                                                unit={u}
                                                                className="text-text-muted"
                                                            />
                                                        ) : null}
                                                    </div>
                                                    <div class="sm:col-span-3 px-3 py-1.5">
                                                        <TypoDeltaCell
                                                            delta={delta}
                                                            displayUnit={u}
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        })}

                                        {changedOutputEntries.map(([outKey, delta]) => {
                                            const unitPair = SNAPSHOT_OUTPUT_UNITS[outKey];
                                            const u = unitPair
                                                ? isEng
                                                    ? unitPair.engUnit
                                                    : unitPair.siUnit
                                                : '';
                                            const bScaled =
                                                delta.baselineValue !== null
                                                    ? u
                                                        ? (convertFromSi(delta.baselineValue, u) ??
                                                          delta.baselineValue)
                                                        : delta.baselineValue
                                                    : null;
                                            const cScaled =
                                                delta.currentValue !== null
                                                    ? u
                                                        ? (convertFromSi(delta.currentValue, u) ??
                                                          delta.currentValue)
                                                        : delta.currentValue
                                                    : null;
                                            return (
                                                <div
                                                    key={`out-${outKey}`}
                                                    class="grid grid-cols-1 sm:grid-cols-12 sm:divide-x sm:divide-border"
                                                >
                                                    <div class="sm:col-span-4 px-3 py-1.5 min-w-0">
                                                        <MathSym symbol={outKey} />
                                                    </div>
                                                    <div class="sm:col-span-3 px-3 py-1.5 typo-tabular text-text-muted">
                                                        {bScaled !== null
                                                            ? formatDisplayNumber(
                                                                  Number(bScaled.toPrecision(5)),
                                                              )
                                                            : '--'}{' '}
                                                        {u ? <TypoUnit unit={u} /> : null}
                                                    </div>
                                                    <div class="sm:col-span-2 px-3 py-1.5 typo-kpi-value text-foreground">
                                                        {cScaled !== null
                                                            ? formatDisplayNumber(
                                                                  Number(cScaled.toPrecision(5)),
                                                              )
                                                            : '--'}{' '}
                                                        {u ? (
                                                            <TypoUnit
                                                                unit={u}
                                                                className="text-text-muted"
                                                            />
                                                        ) : null}
                                                    </div>
                                                    <div class="sm:col-span-3 px-3 py-1.5">
                                                        <TypoDeltaCell
                                                            delta={delta}
                                                            displayUnit={u}
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div class="px-3 py-2 text-xs text-text-muted bg-background">
                                        <Bi
                                            en={`All comparable quantities match Baseline ${activeComp.slot}.`}
                                            zh={`当前全部可比物理量与基准 ${activeComp.slot} 一致。`}
                                        />
                                    </div>
                                )
                            ) : null}
                        </>
                    ) : null}
                </section>
            ) : null}
        </div>
    );
}
