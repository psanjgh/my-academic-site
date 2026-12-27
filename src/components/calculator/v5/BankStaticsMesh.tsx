import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    CALCULATOR_FIELD_SPECS,
    UnitLabel,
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
import {
    CompactMeshCell,
    ConsoleBadge,
    CopyTextButton,
    DeltaCell,
    ProvenanceOverlayBanner,
    ReadoutRow,
    ReadoutTableHead,
    RegisterInputRow,
    RegisterTableHead,
    ZeroAssumptionGateBanner,
    type BadgeTone,
    type ConsoleDisclosureMode,
} from './consoleShared.tsx';

export interface BankStaticsMeshProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: ConsoleDisclosureMode;
    readonly onSetDisclosureMode: (mode: ConsoleDisclosureMode) => void;
    readonly snapshotsSubBankOpen: boolean;
    readonly onToggleSnapshotsSubBank: () => void;
    readonly onJumpToSkyrmionSolver: () => void;
    readonly onOpenMaterialsModal: () => void;
}

function formatEasyAxisLabel(regime: EasyAxisRegime): { readonly en: string; readonly zh: string } {
    if (regime === 'perpendicular') return biCopy('Perpendicular (PMA)', '垂直易轴 (PMA)');
    if (regime === 'in-plane') return biCopy('In-Plane Easy Axis', '面内易磁化轴');
    if (regime === 'compensated') return biCopy('Compensated (K_eff = 0)', '退磁补偿 (K_eff = 0)');
    return biCopy('Invalid', '无效输入');
}

function formatChiralRegimeLabel(
    regime: ChiralRegime,
): { readonly en: string; readonly zh: string } {
    if (regime === 'spontaneous-chiral-stripe') {
        return biCopy('Chiral Stripe (kappa >= 1)', '自发螺旋/条纹 (kappa >= 1)');
    }
    if (regime === 'metastable-chiral-pma') {
        return biCopy('Metastable Chiral (0 < kappa < 1)', '亚稳手性相 (0 < kappa < 1)');
    }
    if (regime === 'achiral-pma') {
        return biCopy('Achiral PMA (D = 0)', '无手性垂直相 (D = 0)');
    }
    if (regime === 'in-plane') {
        return biCopy('In-Plane Magnetization', '面内磁化区间');
    }
    return biCopy('Invalid', '无效输入');
}

function gradeBadgeTone(grade: string): BadgeTone {
    if (grade === 'pass') return 'ok';
    if (grade === 'warn' || grade === 'refinement-advisory') return 'warn';
    if (grade === 'fail' || grade === 'undersampled' || grade === 'invalid') return 'fail';
    return 'muted';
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
    Lx: biCopy('Prism Length Lx', '棱柱长度 Lx'),
    Ly: biCopy('Prism Width Ly', '棱柱宽度 Ly'),
    Lz: biCopy('Prism Thickness Lz', '棱柱厚度 Lz'),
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

export function BankStaticsMesh(props: BankStaticsMeshProps): JSX.Element {
    const {
        store,
        disclosureMode,
        onSetDisclosureMode,
        snapshotsSubBankOpen,
        onToggleSnapshotsSubBank,
        onJumpToSkyrmionSolver,
        onOpenMaterialsModal,
    } = props;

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

    // Progressive sub-bank expand/collapse states (all collapsed by default in BASIC)
    const [meshOpenInBasic, setMeshOpenInBasic] = useState(false);
    const [meshCollapsedInAdv, setMeshCollapsedInAdv] = useState(false);
    const [extOutOpenInBasic, setExtOutOpenInBasic] = useState(false);
    const [extOutCollapsedInAdv, setExtOutCollapsedInAdv] = useState(false);
    const [advRegsCollapsedInAdv, setAdvRegsCollapsedInAdv] = useState(false);
    const [snapCollapsedInAdv, setSnapCollapsedInAdv] = useState(false);

    const showMeshDetails = isAdvanced ? !meshCollapsedInAdv : meshOpenInBasic;
    const showExtendedOutputs = isAdvanced ? !extOutCollapsedInAdv : extOutOpenInBasic;
    const showAdvRegisters = isAdvanced && !advRegsCollapsedInAdv;
    const showSnapshotsPanel = isAdvanced ? !snapCollapsedInAdv : snapshotsSubBankOpen;

    // Inline source tags and canonical SI equivalence stay hidden on default BASIC load
    const showProvenance = isAdvanced;
    const showSi = isAdvanced;
    const showDelta = showSnapshotsPanel && store.activeSnapshotComparison.value !== null;

    const handleToggleMeshDetails = (): void => {
        if (isAdvanced) {
            setMeshCollapsedInAdv(!meshCollapsedInAdv);
        } else {
            setMeshOpenInBasic(!meshOpenInBasic);
        }
    };

    const handleToggleExtendedOutputs = (): void => {
        if (isAdvanced) {
            setExtOutCollapsedInAdv(!extOutCollapsedInAdv);
        } else {
            setExtOutOpenInBasic(!extOutOpenInBasic);
        }
    };

    const handleToggleSnapshotsPanel = (): void => {
        if (isAdvanced) {
            setSnapCollapsedInAdv(!snapCollapsedInAdv);
        } else {
            onToggleSnapshotsSubBank();
        }
    };

    // Guided 7-Smooth Mesh Advisor state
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

    // Snapshot & Permalink state inside SNAP_01 sub-bank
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

    // Level-0 Core Material Registers: M_s, A_ex, K_u1, active D (D_ind or D_bulk), t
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
    // Safety Exception: surface any hidden advanced field that currently has an invalid numeric draft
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

    // Collect changed items for SNAP_01 side-by-side comparison table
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

    return (
        <div
            id="v5-panel-statics"
            role="tabpanel"
            aria-labelledby="v5-tab-statics"
            class="space-y-3 min-w-0"
        >
            {/* Mandatory Zero-Assumption Gate & Partial-Preset CARRIED/NULL Provenance Strip (0px on default clean load) */}
            <ZeroAssumptionGateBanner store={store} />
            <ProvenanceOverlayBanner store={store} onOpenMaterialsModal={onOpenMaterialsModal} />

            {/* =====================================================================
                LEVEL 0: Core Two-Column Precision Register Matrix (7/5 Split)
               ===================================================================== */}
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
                {/* Left Column (7/12): Level-0 Core Material & Discretization Input Registers */}
                <div class="lg:col-span-7 min-w-0 space-y-3">
                    {/* REG_01: Core Material & Film Geometry Registers */}
                    <section class="border border-border rounded bg-background overflow-hidden">
                        <div class="border-b border-border px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap bg-surface">
                            <span class="font-mono text-xs font-bold uppercase text-foreground">
                                <Bi
                                    en="REG_01 // Core Material & Film"
                                    zh="REG_01 // 核心材料与薄膜几何"
                                />
                            </span>
                            <div
                                role="group"
                                aria-label={pickBilingual(
                                    biCopy('Demagnetization geometry mode', '退磁几何模式'),
                                    locale,
                                )}
                                class="inline-flex items-center rounded border border-border overflow-hidden font-mono text-[11px]"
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
                                            class={`px-2 py-0.5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent cursor-pointer ${
                                                idx > 0 ? 'border-l border-border ' : ''
                                            }${
                                                demagMode === m
                                                    ? 'bg-accent text-background font-bold'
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

                        <RegisterTableHead
                            showProvenance={showProvenance}
                            showSiPreview={showSi}
                            showDelta={showDelta}
                        />
                        <div class="divide-y divide-border">
                            {coreMaterialFields.map((fk) => (
                                <RegisterInputRow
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

                    {/* REG_02: Paired Axis Mesh Step & Grid Count Matrix ((dx,Nx), (dy,Ny), (dz,Nz)) */}
                    <section class="border border-border rounded bg-background overflow-hidden">
                        <div class="border-b border-border px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap bg-surface">
                            <span class="font-mono text-xs font-bold uppercase text-foreground">
                                <Bi
                                    en="REG_02 // Core Mesh Cell & Grid"
                                    zh="REG_02 // 核心网格步长与格点"
                                />
                            </span>
                            {mh?.valid && mh.raw.boxSize.Lx.value !== null ? (
                                <span class="border border-border rounded bg-background px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-foreground">
                                    <Bi en="Box:" zh="尺寸:" />{' '}
                                    {formatDisplayNumber(
                                        Number((mh.raw.boxSize.Lx.value * 1e9).toPrecision(4)),
                                    )}{' '}
                                    x{' '}
                                    {formatDisplayNumber(
                                        Number(
                                            ((mh.raw.boxSize.Ly.value ?? 0) * 1e9).toPrecision(4),
                                        ),
                                    )}{' '}
                                    x{' '}
                                    {formatDisplayNumber(
                                        Number(
                                            ((mh.raw.boxSize.Lz.value ?? 0) * 1e9).toPrecision(4),
                                        ),
                                    )}{' '}
                                    nm
                                </span>
                            ) : null}
                        </div>

                        <div class="divide-y divide-border">
                            {MESH_AXIS_PAIRS.map((pair) => (
                                <div
                                    key={pair.stepKey}
                                    class="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-border"
                                >
                                    <CompactMeshCell
                                        store={store}
                                        fieldKey={pair.stepKey}
                                        shortLabel={pair.stepLabel}
                                        showSiPreview={showSi}
                                        showDelta={showDelta}
                                    />
                                    <CompactMeshCell
                                        store={store}
                                        fieldKey={pair.countKey}
                                        shortLabel={pair.countLabel}
                                        showSiPreview={showSi}
                                        showDelta={showDelta}
                                    />
                                </div>
                            ))}
                            {surfacedInvalidPbcFields.map((fk) => (
                                <RegisterInputRow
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

                {/* Right Column (5/12): Level-0 Primary Tier-1 Output Scales & Concise Mesh Summary */}
                <div class="lg:col-span-5 min-w-0 space-y-3">
                    {/* OUT_01: Primary Tier-1 Characteristic Scales & Magnetic Regime */}
                    <section class="border border-border rounded bg-background overflow-hidden">
                        <div class="border-b border-border px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap bg-surface">
                            <span class="font-mono text-xs font-bold uppercase text-foreground">
                                <Bi
                                    en="OUT_01 // Primary Tier-1 Scales"
                                    zh="OUT_01 // 核心特征尺度与磁相"
                                />
                            </span>
                            {statics?.valid && statics.demag.dN.value !== null ? (
                                <span class="border border-border rounded bg-background px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-foreground">
                                    dN = {statics.demag.dN.value.toFixed(4)}
                                </span>
                            ) : null}
                        </div>

                        {statics?.valid ? (
                            <>
                                {/* Concise Regime Classification Strip (bg-background for strict WCAG AA contrast) */}
                                <div class="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-border border-b border-border bg-background">
                                    <div class="px-2.5 py-1.5 min-w-0">
                                        <div class="text-[11px] text-text-muted">
                                            <Bi en="Easy-Axis Regime" zh="易磁化轴取向" />
                                        </div>
                                        <div class="mt-0.5 font-mono text-xs font-bold text-foreground leading-tight break-words">
                                            <Bi text={formatEasyAxisLabel(statics.easyAxisRegime)} />
                                        </div>
                                    </div>
                                    <div class="px-2.5 py-1.5 min-w-0">
                                        <div class="text-[11px] text-text-muted">
                                            <Bi en="Chiral Stability" zh="手性相态分类" />
                                        </div>
                                        <div class="mt-0.5 font-mono text-xs font-bold text-foreground leading-tight break-words">
                                            <Bi text={formatChiralRegimeLabel(statics.chiralRegime)} />
                                        </div>
                                    </div>
                                </div>

                                <ReadoutTableHead showSi={showSi} showDelta={showDelta} />
                                <div class="divide-y divide-border">
                                    <ReadoutRow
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
                                    <ReadoutRow
                                        store={store}
                                        symbol="Delta_eff"
                                        label={biCopy(
                                            'Wall Param sqrt(A/K_eff)',
                                            '有效畴壁参数 sqrt(A/K_eff)',
                                        )}
                                        quantity={statics.Delta_eff}
                                        siUnit="m"
                                        engUnit="nm"
                                        deltaKey="Delta_eff"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="delta_DW"
                                        label={biCopy(
                                            'Lilley Width pi*Delta_eff',
                                            'Lilley 畴壁全宽',
                                        )}
                                        quantity={statics.delta_DW}
                                        siUnit="m"
                                        engUnit="nm"
                                        deltaKey="delta_DW"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="Q"
                                        label={biCopy('Quality Factor K_u1/K_d', '磁静品质因数')}
                                        quantity={statics.Q}
                                        siUnit=""
                                        deltaKey="Q"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="K_eff"
                                        label={biCopy(
                                            'Effective PMA K_u1-dN*K_d',
                                            '有效垂直各向异性',
                                        )}
                                        quantity={statics.K_eff}
                                        siUnit="J/m^3"
                                        engUnit="kJ/m^3"
                                        deltaKey="K_eff"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="kappa"
                                        label={biCopy('Chiral Stability |D|/D_c', '手性稳定参量')}
                                        quantity={statics.kappa}
                                        siUnit=""
                                        deltaKey="kappa"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="L_D"
                                        label={biCopy(
                                            'Helical Pitch 4*pi*A/|D|',
                                            '零场螺旋周期',
                                        )}
                                        quantity={statics.L_D}
                                        siUnit="m"
                                        engUnit="nm"
                                        deltaKey="L_D"
                                        showSi={showSi}
                                        showDelta={showDelta}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="B_Keff"
                                        label={biCopy(
                                            'Anisotropy Field 2*K_eff/M_s',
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

                                {/* Level-1 Disclosure Trigger for Remaining 16 Derived Static Scales */}
                                <div class="border-t border-border px-2.5 py-1.5 bg-background flex items-center justify-between gap-2 flex-wrap">
                                    <span class="text-[11px] text-text-muted">
                                        <Bi
                                            en="16 energies, critical DMI & fields"
                                            zh="其余 16 项能量密度与临界场"
                                        />
                                    </span>
                                    <button
                                        type="button"
                                        aria-expanded={showExtendedOutputs ? 'true' : 'false'}
                                        onClick={handleToggleExtendedOutputs}
                                        class="border border-border rounded bg-background px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                    >
                                        {showExtendedOutputs ? (
                                            <Bi en="[- Hide Extended]" zh="[- 收起扩展读数]" />
                                        ) : (
                                            <Bi en="[+ Show All (16)]" zh="[+ 展开全部 (16)]" />
                                        )}
                                    </button>
                                </div>

                                {showExtendedOutputs ? (
                                    <div class="border-t border-border divide-y divide-border">
                                        <ReadoutRow
                                            store={store}
                                            symbol="K_d"
                                            label={biCopy(
                                                'Dipole Shape Energy 0.5*mu_0*M_s^2',
                                                '静磁形状能标度 0.5*mu_0*M_s^2',
                                            )}
                                            quantity={statics.K_d}
                                            siUnit="J/m^3"
                                            engUnit="kJ/m^3"
                                            deltaKey="K_d"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
                                            store={store}
                                            symbol="Delta_0"
                                            label={biCopy(
                                                'Bare Wall Parameter sqrt(A_ex/K_u1)',
                                                '本征晶格畴壁参数 sqrt(A_ex/K_u1)',
                                            )}
                                            quantity={statics.Delta_0}
                                            siUnit="m"
                                            engUnit="nm"
                                            deltaKey="Delta_0"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
                                            store={store}
                                            symbol="sigma_0"
                                            label={biCopy(
                                                'Achiral Wall Energy 4*sqrt(A*K_eff)',
                                                '无手性畴壁能密度 4*sqrt(A*K_eff)',
                                            )}
                                            quantity={statics.sigma_0}
                                            siUnit="J/m^2"
                                            engUnit="mJ/m^2"
                                            deltaKey="sigma_0"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
                                            store={store}
                                            symbol="sigma_DW"
                                            label={biCopy(
                                                'Chiral Wall Energy sigma_0 - pi*|D|',
                                                '手性畴壁能密度 sigma_0 - pi*|D|',
                                            )}
                                            quantity={statics.sigma_DW}
                                            siUnit="J/m^2"
                                            engUnit="mJ/m^2"
                                            deltaKey="sigma_DW"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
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
                                        <ReadoutRow
                                            store={store}
                                            symbol="xi_DMI"
                                            label={biCopy(
                                                'DMI Exchange Length 2*A_ex/|D|',
                                                'DMI 交换特征长度 2*A_ex/|D|',
                                            )}
                                            quantity={statics.xi_DMI}
                                            siUnit="m"
                                            engUnit="nm"
                                            deltaKey="xi_DMI"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
                                            store={store}
                                            symbol="l_c"
                                            label={biCopy(
                                                'Thiele Length sigma_DW/(mu_0*M_s^2)',
                                                'Thiele 特征长度',
                                            )}
                                            quantity={statics.l_c}
                                            siUnit="m"
                                            engUnit="nm"
                                            deltaKey="l_c"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
                                            store={store}
                                            symbol="t_c"
                                            label={biCopy(
                                                'Weak-Stripe Thickness 2*pi*Delta_0',
                                                '弱条纹畴临界厚度',
                                            )}
                                            quantity={statics.t_c}
                                            siUnit="m"
                                            engUnit="nm"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
                                            store={store}
                                            symbol="R_sd"
                                            label={biCopy(
                                                'Single-Domain Sphere Radius',
                                                '球形单畴临界半径 R_sd',
                                            )}
                                            quantity={statics.R_sd}
                                            siUnit="m"
                                            engUnit="nm"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
                                            store={store}
                                            symbol="B_s"
                                            label={biCopy(
                                                'Saturation Induction mu_0*M_s',
                                                '饱和退磁磁感应强度',
                                            )}
                                            quantity={statics.B_s}
                                            siUnit="T"
                                            engUnit="mT"
                                            deltaKey="B_s"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
                                            store={store}
                                            symbol="B_K"
                                            label={biCopy(
                                                'Bare Anisotropy Field 2*K_u1/M_s',
                                                '本征各向异性场',
                                            )}
                                            quantity={statics.B_K}
                                            siUnit="T"
                                            engUnit="mT"
                                            deltaKey="B_K"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
                                            store={store}
                                            symbol="B_DMI"
                                            label={biCopy(
                                                'Effective DMI Field |D|/(M_s*Delta_eff)',
                                                '有效 DMI 等效场',
                                            )}
                                            quantity={statics.B_DMI}
                                            siUnit="T"
                                            engUnit="mT"
                                            deltaKey="B_DMI"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
                                            store={store}
                                            symbol="B_D"
                                            label={biCopy(
                                                'Conical Saturation D^2/(2*A*M_s)',
                                                '锥相饱和场',
                                            )}
                                            quantity={statics.B_D}
                                            siUnit="T"
                                            engUnit="mT"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
                                            store={store}
                                            symbol="B_W_0"
                                            label={biCopy(
                                                'Achiral Walker Breakdown Field',
                                                '无手性 Schryer-Walker 击穿场',
                                            )}
                                            quantity={statics.B_W_0}
                                            siUnit="T"
                                            engUnit="mT"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
                                            store={store}
                                            symbol="B_W_DMI"
                                            label={biCopy(
                                                'DMI-Stabilized Walker Breakdown',
                                                '强 DMI 畴壁击穿场',
                                            )}
                                            quantity={statics.B_W_DMI}
                                            siUnit="T"
                                            engUnit="mT"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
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
                            <div class="p-3 font-mono text-xs text-text-muted">
                                <Bi
                                    en="Core 1D static outputs are paused until required parameters and any zero-assumption confirmations above are satisfied."
                                    zh="请先满足上方零静默假设确认与核心必填参数后，自动显示核心一维静磁计算结果。"
                                />
                            </div>
                        )}
                    </section>

                    {/* DIAG_01: Concise Mesh Health Summary Row + Expandable Level-1 Diagnostics Sub-Bank */}
                    <section class="border border-border rounded bg-background divide-y divide-border overflow-hidden">
                        <div class="px-2.5 py-2 flex items-center justify-between gap-2 flex-wrap bg-surface">
                            <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                                <span class="font-mono text-xs font-bold uppercase text-foreground">
                                    <Bi en="DIAG_01 // Mesh" zh="DIAG_01 // 网格健康" />
                                </span>
                                {mh?.valid ? (
                                    <>
                                        <ConsoleBadge
                                            prefix={mh.activeGrade.toUpperCase()}
                                            tone={gradeBadgeTone(mh.activeGrade)}
                                        />
                                        {mh.lateralResolutionRatio.value !== null ? (
                                            <span class="border border-border rounded bg-background px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-foreground">
                                                dx/l_min={mh.lateralResolutionRatio.value.toFixed(3)}
                                            </span>
                                        ) : null}
                                        {caveat.triggered ? (
                                            <ConsoleBadge prefix="t > l_ex" tone="warn" />
                                        ) : null}
                                    </>
                                ) : (
                                    <ConsoleBadge prefix="AWAITING INPUTS" tone="muted" />
                                )}
                            </div>

                            <button
                                type="button"
                                aria-expanded={showMeshDetails ? 'true' : 'false'}
                                onClick={handleToggleMeshDetails}
                                class="border border-border rounded bg-background px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                            >
                                {showMeshDetails ? (
                                    <Bi en="[- Hide]" zh="[- 收起]" />
                                ) : (
                                    <Bi en="[+ Diagnostics]" zh="[+ 详细诊断]" />
                                )}
                            </button>
                        </div>

                        {/* Level-1 Detailed Mesh Diagnostics Breakdown (Collapsed on Default Load) */}
                        {showMeshDetails ? (
                            mh?.valid ? (
                                <>
                                    <div class="grid grid-cols-2 divide-x divide-y divide-border font-mono text-xs bg-background">
                                        <div class="p-2 space-y-1 min-w-0">
                                            <div class="text-[11px] text-text-muted">
                                                <Bi en="Lateral Ratio" zh="横向比值" />
                                            </div>
                                            <div class="text-xs font-bold tabular-nums text-foreground">
                                                {mh.lateralResolutionRatio.value !== null
                                                    ? mh.lateralResolutionRatio.value.toFixed(3)
                                                    : 'N/A'}
                                            </div>
                                            <ConsoleBadge
                                                prefix={`LAT:${mh.lateralGrade.toUpperCase()}`}
                                                tone={gradeBadgeTone(mh.lateralGrade)}
                                            />
                                        </div>

                                        <div class="p-2 space-y-1 min-w-0">
                                            <div class="text-[11px] text-text-muted">
                                                <Bi
                                                    en={
                                                        mh.isSingle2DLayer
                                                            ? 'Vertical (Nz=1)'
                                                            : 'Vertical dz/l_min'
                                                    }
                                                    zh={
                                                        mh.isSingle2DLayer
                                                            ? '纵向 (Nz=1 二维)'
                                                            : '纵向 dz/l_min'
                                                    }
                                                />
                                            </div>
                                            <div class="text-xs font-bold tabular-nums text-foreground">
                                                {mh.isSingle2DLayer
                                                    ? '0 (2D)'
                                                    : mh.activeVerticalResolutionRatio.value !==
                                                        null
                                                      ? mh.activeVerticalResolutionRatio.value.toFixed(
                                                            3,
                                                        )
                                                      : 'N/A'}
                                            </div>
                                            <ConsoleBadge
                                                prefix={
                                                    mh.isSingle2DLayer
                                                        ? 'VERT:PASS'
                                                        : `VERT:${mh.verticalGrade.toUpperCase()}`
                                                }
                                                tone={gradeBadgeTone(mh.verticalGrade)}
                                            />
                                        </div>

                                        <div class="p-2 space-y-1 min-w-0">
                                            <div class="text-[11px] text-text-muted">
                                                <Bi en="DW Angle" zh="畴壁相邻转角" />
                                            </div>
                                            <div class="text-xs font-bold tabular-nums text-foreground">
                                                {mh.raw.dtheta_max_deg.status === 'ok' &&
                                                mh.raw.dtheta_max_deg.value !== null
                                                    ? `${mh.raw.dtheta_max_deg.value.toFixed(2)} deg`
                                                    : 'N/A'}
                                            </div>
                                            <ConsoleBadge
                                                prefix={
                                                    mh.wallAngleStatus === 'refinement-advisory'
                                                        ? 'ADV >20 DEG'
                                                        : mh.wallAngleStatus.toUpperCase()
                                                }
                                                tone={gradeBadgeTone(mh.wallAngleStatus)}
                                            />
                                        </div>

                                        <div class="p-2 space-y-1 min-w-0">
                                            <div class="text-[11px] text-text-muted">
                                                <Bi en="cuFFT & VRAM" zh="cuFFT 与显存" />
                                            </div>
                                            <div class="text-xs font-bold tabular-nums text-foreground">
                                                {mh.raw.vramEstimateMB.value !== null
                                                    ? `${mh.raw.vramEstimateMB.value.toFixed(2)} MB`
                                                    : 'N/A'}
                                            </div>
                                            <ConsoleBadge
                                                prefix={
                                                    mh.raw.cufft.allSmooth
                                                        ? '7-SMOOTH'
                                                        : 'NON-SMOOTH'
                                                }
                                                tone={mh.raw.cufft.allSmooth ? 'ok' : 'warn'}
                                            />
                                        </div>
                                    </div>

                                    {/* Thick-Flake 1D Magnetostatic Caveat Details (Level 1) */}
                                    {caveat.triggered && caveat.headline && caveat.body ? (
                                        <div class="p-2.5 space-y-2 bg-background">
                                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                                <div class="flex items-center gap-2 flex-wrap">
                                                    <ConsoleBadge
                                                        prefix="CAVEAT: t > l_ex"
                                                        tone="fail"
                                                    />
                                                    <strong class="font-mono text-xs text-foreground">
                                                        <Bi text={caveat.headline} />
                                                    </strong>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={onJumpToSkyrmionSolver}
                                                    class="bg-accent text-background border border-accent rounded px-2.5 py-1 font-mono text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                                                >
                                                    <Bi
                                                        en="Open Skyrmion Solver [B3] ->"
                                                        zh="跳转斯格明子求解器 [B3] ->"
                                                    />
                                                </button>
                                            </div>
                                            <div class="text-xs text-text-muted leading-snug">
                                                <Bi text={caveat.body} />
                                            </div>
                                        </div>
                                    ) : null}

                                    {mh.transparencyNote ? (
                                        <div class="px-2.5 py-2 font-mono text-xs leading-snug text-foreground bg-background">
                                            <span class="font-bold text-accent">[MESH NOTE] </span>
                                            <Bi text={mh.transparencyNote} />
                                        </div>
                                    ) : null}

                                    <ReadoutTableHead showSi={showSi} showDelta={showDelta} />
                                    <div class="divide-y divide-border">
                                        <ReadoutRow
                                            store={store}
                                            symbol={`l_min (${mh.raw.controllingScale ?? '-'})`}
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
                                        <ReadoutRow
                                            store={store}
                                            symbol="max(dx,dy)/l_min"
                                            label={biCopy(
                                                'Lateral Ratio (< 0.50 target)',
                                                '横向分辨率比值 (< 0.50)',
                                            )}
                                            quantity={mh.lateralResolutionRatio}
                                            siUnit=""
                                            deltaKey="lateralResolutionRatio"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
                                            store={store}
                                            symbol="d_act / l_min"
                                            label={biCopy(
                                                'Active FD Resolution Ratio',
                                                '有效有限差分步长比值',
                                            )}
                                            quantity={mh.activeResolutionRatio}
                                            siUnit=""
                                            deltaKey="activeResolutionRatio"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
                                            store={store}
                                            symbol="dtheta_max"
                                            label={biCopy(
                                                'Max Wall Angle (< 20 deg)',
                                                '畴壁最大相邻转角 (< 20 deg)',
                                            )}
                                            quantity={mh.raw.dtheta_max_deg}
                                            siUnit="deg"
                                            engUnit="deg"
                                            deltaKey="dtheta_max_deg"
                                            showSi={showSi}
                                            showDelta={showDelta}
                                        />
                                        <ReadoutRow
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
                                        <ReadoutRow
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

                                    {/* 7-Smooth cuFFT Per-Axis Breakdown & Guided Mesh Advisor */}
                                    <div class="px-2.5 py-2 font-mono text-xs tabular-nums flex items-center justify-between gap-2 flex-wrap bg-background">
                                        <span class="text-text-muted break-words min-w-0">
                                            7-SMOOTH: [
                                            {(['Nx', 'Ny', 'Nz'] as const)
                                                .map((ax) => {
                                                    const c = mh.raw.cufft[ax];
                                                    if (!c) return `${ax}:?`;
                                                    return c.isSmooth
                                                        ? `${ax}=${c.n}(OK)`
                                                        : `${ax}=${c.n}->${c.lower}|${c.upper}`;
                                                })
                                                .join(', ')}
                                            ]
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => void handleRunMeshAdvisor()}
                                            disabled={advisorBusy || !statics?.valid}
                                            class="border border-border rounded bg-background px-2.5 py-1 font-mono text-xs font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                                        >
                                            <Bi
                                                en={
                                                    advisorBusy
                                                        ? 'Checking...'
                                                        : '7-Smooth Mesh Advisor'
                                                }
                                                zh={
                                                    advisorBusy
                                                        ? '计算中...'
                                                        : '7-Smooth 网格顾问'
                                                }
                                            />
                                        </button>
                                    </div>

                                    {mh.raw.spiralWinding.length > 0 ? (
                                        <div class="px-2.5 py-2 font-mono text-xs tabular-nums space-y-0.5 bg-background">
                                            {mh.raw.spiralWinding.map((sw) => (
                                                <div key={sw.axis} class="text-text-muted">
                                                    [PBC_{sw.axis.toUpperCase()}={sw.pbcRepeats}]
                                                    N_wind=
                                                    {sw.N_wind.value !== null
                                                        ? sw.N_wind.value.toFixed(3)
                                                        : 'N/A'}
                                                    , pitch mismatch=
                                                    {sw.relativePitchMismatch.value !== null
                                                        ? `${(sw.relativePitchMismatch.value * 100).toFixed(1)}%`
                                                        : 'N/A'}
                                                </div>
                                            ))}
                                        </div>
                                    ) : null}

                                    {advisorRes !== null ? (
                                        <div class="p-2.5 space-y-2 font-mono text-xs bg-background">
                                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                                <ConsoleBadge
                                                    prefix={
                                                        advisorRes.triggered
                                                            ? 'ADVISOR: REFINEMENT AVAILABLE'
                                                            : 'ADVISOR: MESH OPTIMAL'
                                                    }
                                                    tone={advisorRes.triggered ? 'warn' : 'ok'}
                                                />
                                                {advisorRes.suggestion ? (
                                                    <div class="flex items-center gap-1.5 flex-wrap">
                                                        <CopyTextButton
                                                            copyText={
                                                                advisorRes.suggestion.mx3Snippet
                                                            }
                                                            label={
                                                                <Bi
                                                                    en="[COPY .MX3]"
                                                                    zh="[复制 .MX3]"
                                                                />
                                                            }
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const aft =
                                                                    advisorRes.suggestion?.after;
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
                                                            class="bg-accent text-background border border-accent rounded px-2.5 py-1 font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                                                        >
                                                            <Bi
                                                                en="Apply 7-Smooth Mesh"
                                                                zh="应用 7-Smooth 网格"
                                                            />
                                                        </button>
                                                    </div>
                                                ) : null}
                                            </div>
                                            {advisorRes.suggestion ? (
                                                <pre class="m-0 border border-border rounded p-2 text-[11px] overflow-x-auto bg-background text-foreground">
                                                    {advisorRes.suggestion.mx3Snippet}
                                                </pre>
                                            ) : null}
                                        </div>
                                    ) : null}
                                </>
                            ) : (
                                <div class="p-3 font-mono text-xs text-text-muted">
                                    <Bi
                                        en="Complete required core statics & positive grid cells to evaluate mesh discretization health."
                                        zh="请补全核心材料参数与有效网格尺寸以计算离散化健康诊断。"
                                    />
                                </div>
                            )
                        ) : null}
                    </section>
                </div>
            </div>

            {/* =====================================================================
                LEVEL 1: Progressive Disclosure Gate Bar (Visible in BASIC Mode)
               ===================================================================== */}
            {!isAdvanced ? (
                <div class="border border-border rounded bg-background px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap">
                    <span class="text-xs text-text-muted">
                        <Bi
                            en="Sub-banks: 3D prism, Lande g, DMI convention, PBC, provenance & A/B diffs."
                            zh="子寄存器组: 三维棱柱、g 因子、DMI 符号约定、周期边界、文献溯源与 A/B 差分。"
                        />
                    </span>
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <button
                            type="button"
                            aria-expanded={showSnapshotsPanel ? 'true' : 'false'}
                            onClick={handleToggleSnapshotsPanel}
                            class="border border-border rounded bg-background px-2 py-1 font-mono text-xs font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            {showSnapshotsPanel ? (
                                <Bi en="[- A/B Snapshots]" zh="[- 收起 A/B 快照]" />
                            ) : (
                                <Bi en="[+ A/B Snapshots & URL]" zh="[+ A/B 快照与链接]" />
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => onSetDisclosureMode('advanced')}
                            class="bg-accent text-background border border-accent rounded px-2.5 py-1 font-mono text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Unlock ADV Sub-Banks ->" zh="开启高级子寄存器组 (ADV) ->" />
                        </button>
                    </div>
                </div>
            ) : null}

            {/* =====================================================================
                LEVEL 1 SUB-BANK ADV_01: Advanced Physics, DMI Chirality, PBC & Provenance
               ===================================================================== */}
            {isAdvanced ? (
                <section class="border border-border rounded bg-background divide-y divide-border overflow-hidden">
                    <div class="px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap bg-surface">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="font-mono text-xs font-bold uppercase text-foreground">
                                <Bi
                                    en="ADV_01 // Advanced Physics, DMI Chirality, Prism, PBC & Provenance"
                                    zh="ADV_01 // 高级物理参数、DMI 符号约定、三维棱柱、周期边界与文献溯源"
                                />
                            </span>
                            <ConsoleBadge
                                prefix={`CARRIED:${store.carriedOverFields.value.length} NULL:${store.unmeasuredFields.value.length}`}
                                tone={
                                    store.unmeasuredFields.value.length > 0
                                        ? 'fail'
                                        : store.carriedOverFields.value.length > 0
                                          ? 'warn'
                                          : 'muted'
                                }
                            />
                        </div>
                        <button
                            type="button"
                            aria-expanded={showAdvRegisters ? 'true' : 'false'}
                            onClick={() => setAdvRegsCollapsedInAdv(!advRegsCollapsedInAdv)}
                            class="border border-border rounded bg-background px-2 py-0.5 font-mono text-xs font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            {showAdvRegisters ? (
                                <Bi en="[- Collapse ADV_01]" zh="[- 收起 ADV_01]" />
                            ) : (
                                <Bi en="[+ Expand ADV_01]" zh="[+ 展开 ADV_01]" />
                            )}
                        </button>
                    </div>

                    {showAdvRegisters ? (
                        <>
                            <div class="p-2.5 space-y-2 font-mono text-xs bg-background">
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    <div class="flex items-center gap-2 flex-wrap">
                                        <span class="text-xs text-text-muted uppercase">
                                            <Bi en="DMI Sign Convention:" zh="DMI 符号约定:" />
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
                                            class="border border-border rounded bg-surface px-2.5 py-1 font-mono text-xs font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                        >
                                            {dmiMode === 'mumax3-lifshitz'
                                                ? 'MuMax3 Lifshitz (Dind > 0 -> L)'
                                                : 'BLS Cycloid (D_BLS < 0 -> Dind > 0)'}
                                        </button>
                                        <ConsoleBadge
                                            prefix="CHIRALITY"
                                            label={<Bi text={chir.badgeLabel} />}
                                            tone={
                                                chir.requiresExplicitSignConfirmation
                                                    ? 'warn'
                                                    : 'accent'
                                            }
                                        />
                                    </div>

                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <span class="text-xs text-text-muted uppercase">
                                            GAMMA_LL:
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
                                                class={`rounded border px-2 py-0.5 text-xs focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                                    gammaMode === gm
                                                        ? 'bg-accent text-background border-accent font-bold'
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

                                <div class="text-xs text-text-muted leading-snug">
                                    <Bi text={chir.detailNote} />
                                </div>
                            </div>

                            {/* Wide-aware Advanced Registers Grid (1-col in 736px standard, 2-col in 1080px wideView) */}
                            <div
                                class={
                                    isWide
                                        ? 'grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-border'
                                        : 'grid grid-cols-1 divide-y divide-border'
                                }
                            >
                                <div class="min-w-0 divide-y divide-border">
                                    <div class="px-2.5 py-1.5 bg-surface font-mono text-[11px] font-semibold uppercase text-foreground">
                                        <Bi
                                            en="DMI Variants, Surface Terms, Damping & Fields"
                                            zh="DMI 分量、界面项、阻尼与外场倾角"
                                        />
                                    </div>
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
                                        <RegisterInputRow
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
                                    <div class="px-2.5 py-1.5 bg-surface font-mono text-[11px] font-semibold uppercase text-foreground">
                                        <Bi
                                            en="3D Aharoni Prism Dimensions & Periodic Boundaries (PBC)"
                                            zh="Aharoni 三维棱柱尺寸与周期性边界条件 (PBC)"
                                        />
                                    </div>
                                    {([...PRISM_FIELDS, ...PBC_FIELDS] as const).map((fk) => (
                                        <RegisterInputRow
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

            {/* =====================================================================
                LEVEL 1 SUB-BANK SNAP_01: A/B Baseline Snapshots, Diff & Permalink
               ===================================================================== */}
            {showSnapshotsPanel ? (
                <section class="border border-border rounded bg-background divide-y divide-border overflow-hidden">
                    <div class="px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap bg-surface">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="font-mono text-xs font-bold uppercase text-foreground">
                                <Bi
                                    en="SNAP_01 // A/B Baseline Snapshots, Diff & Session Controls"
                                    zh="SNAP_01 // A/B 基准快照锁定、差分对比与会话控制"
                                />
                            </span>
                            {activeComp ? (
                                <ConsoleBadge
                                    prefix={`DIFF VS ${activeComp.slot}`}
                                    label={activeComp.baselineLabel}
                                    tone="accent"
                                />
                            ) : (
                                <ConsoleBadge prefix="DIFF: OFF" tone="muted" />
                            )}
                        </div>

                        <button
                            type="button"
                            aria-expanded="true"
                            onClick={handleToggleSnapshotsPanel}
                            class="border border-border rounded bg-background px-2 py-0.5 font-mono text-xs font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="[- Collapse SNAP_01]" zh="[- 收起 SNAP_01]" />
                        </button>
                    </div>

                    <div class="p-2.5 space-y-2.5 font-mono text-xs bg-background">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                                <input
                                    type="text"
                                    value={snapLabelDraft}
                                    onInput={(e) =>
                                        setSnapLabelDraft(
                                            (e.currentTarget as HTMLInputElement).value,
                                        )
                                    }
                                    placeholder={pickBilingual(
                                        biCopy('Snapshot label...', '可选快照标签...'),
                                        locale,
                                    )}
                                    aria-label={pickBilingual(
                                        biCopy('Snapshot label', '基准快照名称'),
                                        locale,
                                    )}
                                    class="w-40 max-w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                                />
                                <button
                                    type="button"
                                    onClick={() => handlePinSnapshot('A')}
                                    class="border border-border rounded bg-surface px-2.5 py-1 font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                >
                                    <Bi en="[PIN -> A]" zh="[锁定至 A]" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handlePinSnapshot('B')}
                                    class="border border-border rounded bg-surface px-2.5 py-1 font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                >
                                    <Bi en="[PIN -> B]" zh="[锁定至 B]" />
                                </button>
                            </div>

                            <div class="flex items-center gap-1.5 flex-wrap">
                                <button
                                    type="button"
                                    onClick={handleSyncCopyPermalink}
                                    class="border border-border rounded bg-surface px-2.5 py-1 font-medium text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                >
                                    {urlCopied ? (
                                        <Bi en="[URL COPIED]" zh="[链接已复制]" />
                                    ) : (
                                        <Bi en="Permalink Sync/Copy" zh="同步并复制链接" />
                                    )}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => store.resetToDefaultBaseline()}
                                    class="border border-border rounded bg-background px-2.5 py-1 text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                >
                                    <Bi en="Reset Default" zh="恢复默认" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => store.resetFormToEmpty()}
                                    class="border border-border rounded bg-background px-2.5 py-1 text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                >
                                    <Bi en="Clear Empty" zh="清空未测" />
                                </button>
                            </div>
                        </div>

                        <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="text-xs text-text-muted">
                                <Bi en="Compare Against:" zh="对比基准:" />
                            </span>
                            <button
                                type="button"
                                onClick={() => store.snapshots.selectComparisonSlot(null)}
                                class={`rounded border bg-background px-2 py-0.5 text-xs focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                    activeDiffSlot === null
                                        ? 'border-foreground font-bold text-foreground'
                                        : 'border-border text-text-muted hover:border-accent'
                                }`}
                            >
                                <Bi en="OFF" zh="关闭" />
                            </button>
                            <button
                                type="button"
                                disabled={slotA === null}
                                onClick={() => store.snapshots.selectComparisonSlot('A')}
                                class={`rounded border px-2 py-0.5 text-xs focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 cursor-pointer ${
                                    activeDiffSlot === 'A'
                                        ? 'bg-accent text-background border-accent font-bold'
                                        : 'bg-background border-border text-foreground hover:border-accent'
                                }`}
                            >
                                A{slotA ? ` (${slotA.label.slice(0, 18)})` : ' (-)'}
                            </button>
                            <button
                                type="button"
                                disabled={slotB === null}
                                onClick={() => store.snapshots.selectComparisonSlot('B')}
                                class={`rounded border px-2 py-0.5 text-xs focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 cursor-pointer ${
                                    activeDiffSlot === 'B'
                                        ? 'bg-accent text-background border-accent font-bold'
                                        : 'bg-background border-border text-foreground hover:border-accent'
                                }`}
                            >
                                B{slotB ? ` (${slotB.label.slice(0, 18)})` : ' (-)'}
                            </button>
                            {slotA !== null ? (
                                <button
                                    type="button"
                                    onClick={() => store.snapshots.clearSlot('A')}
                                    class="border border-border rounded bg-background px-2 py-0.5 text-xs text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                >
                                    [CLR A]
                                </button>
                            ) : null}
                            {slotB !== null ? (
                                <button
                                    type="button"
                                    onClick={() => store.snapshots.clearSlot('B')}
                                    class="border border-border rounded bg-background px-2 py-0.5 text-xs text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                >
                                    [CLR B]
                                </button>
                            ) : null}
                        </div>
                    </div>

                    {activeComp ? (
                        changedInputEntries.length > 0 || changedOutputEntries.length > 0 ? (
                            <div class="divide-y divide-border font-mono text-xs tabular-nums bg-background">
                                <div class="hidden sm:grid sm:grid-cols-12 sm:divide-x sm:divide-border bg-surface text-[10px] uppercase tracking-wider text-foreground">
                                    <div class="sm:col-span-4 px-3 py-1 font-semibold">
                                        <Bi en="Changed Quantity" zh="变更物理量" />
                                    </div>
                                    <div class="sm:col-span-3 px-3 py-1 font-semibold">
                                        <Bi
                                            en={`Baseline ${activeComp.slot}`}
                                            zh={`基准 ${activeComp.slot}`}
                                        />
                                    </div>
                                    <div class="sm:col-span-2 px-3 py-1 font-semibold">
                                        <Bi en="Current" zh="当前值" />
                                    </div>
                                    <div class="sm:col-span-3 px-3 py-1 font-semibold">
                                        <Bi en="Delta (%)" zh="差值 (%)" />
                                    </div>
                                </div>

                                {changedInputEntries.map(([rawKey, delta]) => {
                                    const fk = rawKey as CalculatorFieldKey;
                                    const spec = CALCULATOR_FIELD_SPECS[fk];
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
                                                <span class="font-semibold text-foreground">
                                                    [IN] {spec ? spec.symbolAscii : rawKey}
                                                </span>
                                            </div>
                                            <div class="sm:col-span-3 px-3 py-1 sm:py-1.5 text-text-muted">
                                                {bScaled !== null
                                                    ? formatDisplayNumber(
                                                          Number(bScaled.toPrecision(5)),
                                                      )
                                                    : '--'}{' '}
                                                {u ? <UnitLabel unit={u} /> : null}
                                            </div>
                                            <div class="sm:col-span-2 px-3 py-1 sm:py-1.5 font-bold text-foreground">
                                                {cScaled !== null
                                                    ? formatDisplayNumber(
                                                          Number(cScaled.toPrecision(5)),
                                                      )
                                                    : '--'}{' '}
                                                {u ? (
                                                    <UnitLabel
                                                        unit={u}
                                                        className="text-text-muted font-normal"
                                                    />
                                                ) : null}
                                            </div>
                                            <div class="sm:col-span-3 px-3 py-1.5">
                                                <DeltaCell delta={delta} displayUnit={u} />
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
                                                <span class="font-semibold text-foreground">
                                                    [OUT] {outKey}
                                                </span>
                                            </div>
                                            <div class="sm:col-span-3 px-3 py-1 sm:py-1.5 text-text-muted">
                                                {bScaled !== null
                                                    ? formatDisplayNumber(
                                                          Number(bScaled.toPrecision(5)),
                                                      )
                                                    : '--'}{' '}
                                                {u ? <UnitLabel unit={u} /> : null}
                                            </div>
                                            <div class="sm:col-span-2 px-3 py-1 sm:py-1.5 font-bold text-foreground">
                                                {cScaled !== null
                                                    ? formatDisplayNumber(
                                                          Number(cScaled.toPrecision(5)),
                                                      )
                                                    : '--'}{' '}
                                                {u ? (
                                                    <UnitLabel
                                                        unit={u}
                                                        className="text-text-muted font-normal"
                                                    />
                                                ) : null}
                                            </div>
                                            <div class="sm:col-span-3 px-3 py-1.5">
                                                <DeltaCell delta={delta} displayUnit={u} />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div class="px-3 py-2 font-mono text-xs text-text-muted bg-background">
                                <Bi
                                    en={`All comparable registers match Baseline ${activeComp.slot} (${activeComp.baselineLabel}).`}
                                    zh={`当前全部可比物理量与基准 ${activeComp.slot} (${activeComp.baselineLabel}) 完全一致 (= 0.00%)。`}
                                />
                            </div>
                        )
                    ) : null}
                </section>
            ) : null}
        </div>
    );
}
