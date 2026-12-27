/**
 * Workflow 1: Design New MuMax3 Simulation (`src/components/calculator/v4/Workflow1DesignSim.tsx`).
 *
 * Strict 3-Level Information Hierarchy & Above-the-Fold Discipline (Stage 3B-R2):
 * - Level 0 (Basic Mode Default, 1440x900 above y = 900px):
 *   * Primary Tier-1 summary readouts: essential length scales (`l_ex`, `Delta_eff`), energetics &
 *     regime (`K_eff`, `Q`, `kappa`, `B_Keff`), and guided single-row mesh health indicator.
 *   * Core micromagnetic inputs: `M_s`, `A_ex`, `K_u1`, `D_ind`, film thickness `t` + geometry mode
 *     (2-column grid in standard ~736px width so every `<input>` inner width >= 210px+; 3-column in
 *     `wideView`), and core finite-difference mesh (`Nx, Ny, Nz`, `dx, dy, dz` in aligned X/Y/Z
 *     columns with >= 144px+ inner `<input>` width).
 * - Level 1 (Gated behind Basic/Advanced switch & default-collapsed disclosure panels):
 *   * Advanced physics (`alpha`, `D_bulk`, `theta_B_deg`, Lande `g`, BLS vs MuMax3 DMI sign, PBC).
 *   * Extended 22-quantity Tier-1 static matrix.
 *   * Detailed mesh diagnostics breakdown & 7-smooth cuFFT Guided Mesh Advisor.
 *   * Default-collapsed Tier-2 1D Analytical SVG Plots panel.
 * - Mandatory Safety Exceptions:
 *   * Active blocking readiness gates (`!coreReady.ready || !mx3Ready.ready`), magnitude-only `|D|`
 *     sign confirmation, partial-fill preset provenance (`mixedNotice`), and `[ERR]` invalid drafts
 *     surface immediately inline even in Basic mode.
 */

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    DESIGN_CONTRACT,
    biCopy,
    formatDisplayNumber,
    localeSignal,
    pickBilingual,
    runGuidedMeshAdvisorAsync,
    type CalculatorFieldKey,
    type CalculatorStore,
    type SvgPlotDocument,
} from '../../../utils/calculator/index.ts';
import type { GuidedMeshAdvisorResult } from '../../../utils/micromag/diagnostics.ts';
import type { DemagMode, GammaMode } from '../../../utils/micromag/types.ts';
import {
    CollapsibleSection,
    FieldInputCard,
    QuantityReadoutCard,
    ReadinessGateCard,
    StaleResultBanner,
} from './SharedPrimitives.tsx';
import { SvgPlotPanel } from './SvgPlotPanel.tsx';
import { getMonochromeBadgeClass, type StudioDisclosureMode } from './types.ts';

const WORKFLOW1_ADVANCED_FIELDS: readonly CalculatorFieldKey[] = Object.freeze([
    'alpha',
    'D_bulk',
    'theta_B_deg',
    'g_factor',
    'Lx',
    'Ly',
    'Lz',
    'PBC_x',
    'PBC_y',
    'PBC_z',
]);

export interface Workflow1DesignSimProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: StudioDisclosureMode;
    readonly committedAstroid: SvgPlotDocument | null;
    readonly onCommitTier2Plots: () => void;
    readonly onJumpToSkyrmionLab: () => void;
}

export function Workflow1DesignSim(props: Workflow1DesignSimProps): JSX.Element {
    const {
        store,
        disclosureMode,
        committedAstroid,
        onCommitTier2Plots,
        onJumpToSkyrmionLab,
    } = props;

    const [showAdvancedInputsLocal, setShowAdvancedInputsLocal] = useState(false);
    const [showExtendedStaticsLocal, setShowExtendedStaticsLocal] = useState(false);
    const [showMeshDiagnosticsLocal, setShowMeshDiagnosticsLocal] = useState(false);
    const [showTier2Plots, setShowTier2Plots] = useState(false);
    const [showAstroid, setShowAstroid] = useState(false);
    const [advisorState, setAdvisorState] = useState<GuidedMeshAdvisorResult | null>(null);
    const [advisorBusy, setAdvisorBusy] = useState(false);

    const isAdvanced = disclosureMode === 'advanced';
    const isWide = store.wideView.value;
    const locale = localeSignal.value;
    const coreReady = store.promotionReadiness.coreStatics.value;
    const mx3Ready = store.promotionReadiness.mx3Codegen.value;
    const statics = store.coreStatics.value;
    const mesh = store.meshHealth.value;
    const thickCaveat = store.thickFlake1DCaveat.value;
    const chirality = store.chiralityPreview.value;
    const mixedNotice = store.mixedStateNotice.value;
    const committedPlots = store.committedPlots.value;
    const plotsStale = store.plotsStaleGuard.isStale.value;
    const demagMode = store.demagMode.value;
    const gammaMode = store.gammaMode.value;
    const dmiConv = store.dmiSignConvention.value;
    const invalidDrafts = store.invalidDraftFields.value;

    const hasInvalidAdvancedField = invalidDrafts.some((k) =>
        WORKFLOW1_ADVANCED_FIELDS.includes(k),
    );
    const advancedInputsOpen =
        isAdvanced || showAdvancedInputsLocal || hasInvalidAdvancedField;
    const extendedStaticsOpen = isAdvanced || showExtendedStaticsLocal;
    const meshDiagnosticsOpen = isAdvanced || showMeshDiagnosticsLocal;

    const handleRunInlineMeshAdvisor = async (): Promise<void> => {
        const nx = store.fields.Nx.siValue.value;
        const ny = store.fields.Ny.siValue.value;
        const nz = store.fields.Nz.siValue.value;
        const dx = store.fields.dx.siValue.value;
        const dy = store.fields.dy.siValue.value;
        const dz = store.fields.dz.siValue.value;
        if (
            !statics ||
            !statics.valid ||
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
                statics,
                ...(mesh?.valid ? { baselineMesh: mesh.raw } : {}),
            });
            setAdvisorState(res);
        } finally {
            setAdvisorBusy(false);
        }
    };

    const handleQuickOptimizeMesh = (): void => {
        setShowMeshDiagnosticsLocal(true);
        void handleRunInlineMeshAdvisor();
    };

    const astroidPlot = showAstroid ? committedAstroid : null;
    const meshNeedsAttention =
        mesh?.valid === true &&
        (mesh.activeGrade !== 'pass' || !mesh.raw.cufft.allSmooth);

    return (
        <div class="space-y-2.5 min-w-0">
            {/* Mandatory Safety Exception: Blocking Readiness Gates, Chirality Sign Gate, or Partial-Fill Provenance Banner */}
            {(!coreReady.ready ||
                !mx3Ready.ready ||
                chirality.requiresExplicitSignConfirmation ||
                mixedNotice !== null) ? (
                <section aria-label="Active Readiness & Provenance Gates" class="space-y-2 min-w-0">
                    {mixedNotice !== null ? (
                        <div
                            role="status"
                            class="border-2 border-dashed border-accent rounded bg-background p-2.5 space-y-1 min-w-0"
                        >
                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                <span class="font-mono text-xs font-bold text-accent">
                                    [PROMOTION GATE / PARTIAL PRESET]{' '}
                                    {pickBilingual(mixedNotice.headline, locale)}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => store.resetToDefaultBaseline()}
                                    class={`${DESIGN_CONTRACT.secondaryButtonClass} !px-2 !py-0.5 text-xs`}
                                >
                                    <Bi en="Reset Pt/Co" zh="恢复 Pt/Co" />
                                </button>
                            </div>
                            <div class="text-xs text-foreground leading-snug">
                                {pickBilingual(mixedNotice.body, locale)}
                            </div>
                            {mixedNotice.chiralitySignNote ? (
                                <div class="text-xs text-accent font-medium">
                                    {pickBilingual(mixedNotice.chiralitySignNote, locale)}
                                </div>
                            ) : null}
                        </div>
                    ) : null}

                    {(!coreReady.ready || !mx3Ready.ready) ? (
                        <div class="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                            {!coreReady.ready ? (
                                <ReadinessGateCard
                                    store={store}
                                    title={biCopy(
                                        'Gate A: 1D Core Statics Readiness',
                                        '门控 A：一维核心静磁就绪确认',
                                    )}
                                    readiness={coreReady}
                                    compact={true}
                                />
                            ) : null}
                            {!mx3Ready.ready ? (
                                <ReadinessGateCard
                                    store={store}
                                    title={biCopy(
                                        'Gate B: MuMax3 .mx3 Script Readiness',
                                        '门控 B：MuMax3 .mx3 脚本导出确认',
                                    )}
                                    readiness={mx3Ready}
                                    compact={true}
                                />
                            ) : null}
                        </div>
                    ) : null}

                    {chirality.requiresExplicitSignConfirmation &&
                    coreReady.ready &&
                    mx3Ready.ready ? (
                        <div
                            role="alert"
                            class="border-2 border-dashed border-accent rounded bg-background p-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                        >
                            <div class="text-xs text-foreground">
                                <span class="font-mono font-bold text-accent mr-1.5">
                                    <Bi
                                        en="[CHIRALITY SIGN REQUIRED]"
                                        zh="[需显式确认手性符号]"
                                    />
                                </span>
                                <Bi text={chirality.detailNote} />
                            </div>
                            <div class="flex items-center gap-1.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => store.confirmAssumptions({ magnitudeSign: 1 })}
                                    class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs`}
                                >
                                    <Bi en="Confirm +|D|" zh="确认 +|D|" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => store.confirmAssumptions({ magnitudeSign: -1 })}
                                    class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                                >
                                    <Bi en="Confirm -|D|" zh="确认 -|D|" />
                                </button>
                            </div>
                        </div>
                    ) : null}
                </section>
            ) : null}

            {/* Level-0 Section 1: Primary Tier-1 Live Scales, Regime & Guided Mesh Health */}
            <section
                aria-label="Primary Tier-1 Outputs"
                class="border border-border rounded bg-background p-3 space-y-2 min-w-0"
            >
                <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-1.5">
                    <h2 class="text-sm font-bold m-0 text-foreground">
                        <Bi
                            en="Tier-1 Key Scales, Regime & Mesh Health"
                            zh="第一层核心特征尺度、磁相区与网格健康度"
                        />
                    </h2>
                    {statics?.valid ? (
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <span class={getMonochromeBadgeClass('pass')}>
                                {statics.easyAxisRegime.toUpperCase()}
                            </span>
                            <span class={getMonochromeBadgeClass('info')}>
                                {statics.chiralRegime}
                            </span>
                        </div>
                    ) : (
                        <span class={getMonochromeBadgeClass('warn')}>
                            <Bi en="Awaiting Gate A" zh="等待门控 A" />
                        </span>
                    )}
                </div>

                {/* Primary 6-Card 3-Tier Tabular Readout Summary */}
                <div
                    class={`grid grid-cols-2 sm:grid-cols-3 ${
                        isWide ? 'xl:grid-cols-6' : ''
                    } gap-2`}
                >
                    <QuantityReadoutCard
                        store={store}
                        symbol="l_ex"
                        label={biCopy('Exchange Length', '静磁交换长度')}
                        quantity={statics?.l_ex}
                        engineeringUnit="nm"
                        siUnit="m"
                        snapshotKey="l_ex"
                        formulaNote="sqrt(2A/(mu_0*M_s^2))"
                        disclosureMode={disclosureMode}
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="Delta_eff"
                        label={biCopy('Wall Width', '有效畴壁宽度')}
                        quantity={statics?.Delta_eff}
                        engineeringUnit="nm"
                        siUnit="m"
                        snapshotKey="Delta_eff"
                        formulaNote="sqrt(A/K_eff)"
                        disclosureMode={disclosureMode}
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="K_eff"
                        label={biCopy('Effective PMA', '有效垂直各向异性')}
                        quantity={statics?.K_eff}
                        engineeringUnit="kJ/m^3"
                        siUnit="J/m^3"
                        snapshotKey="K_eff"
                        formulaNote="K_u1 - dN*K_d"
                        disclosureMode={disclosureMode}
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="Q"
                        label={biCopy('Quality Factor', '品质因数')}
                        quantity={statics?.Q}
                        engineeringUnit=""
                        siUnit=""
                        snapshotKey="Q"
                        formulaNote="2*K_u1/(mu_0*M_s^2)"
                        disclosureMode={disclosureMode}
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="kappa"
                        label={biCopy('Chiral Stability', '手性稳定参量')}
                        quantity={statics?.kappa}
                        engineeringUnit=""
                        siUnit=""
                        snapshotKey="kappa"
                        formulaNote="|D|/D_c"
                        disclosureMode={disclosureMode}
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="B_Keff"
                        label={biCopy('Anisotropy Field', '有效各向异性场')}
                        quantity={statics?.B_Keff}
                        engineeringUnit="mT"
                        siUnit="T"
                        snapshotKey="B_Keff"
                        formulaNote="2*K_eff/M_s"
                        disclosureMode={disclosureMode}
                    />
                </div>

                {/* Guided Single-Row Mesh Health Summary Bar */}
                {mesh?.valid ? (
                    <div class="border border-border rounded px-2.5 py-1.5 bg-background flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div class="flex items-center gap-2 flex-wrap font-mono tabular-nums">
                            <span
                                class={getMonochromeBadgeClass(
                                    mesh.activeGrade === 'pass'
                                        ? 'pass'
                                        : mesh.activeGrade === 'warn'
                                          ? 'warn'
                                          : 'fail',
                                )}
                            >
                                [MESH {mesh.activeGrade.toUpperCase()}
                                {mesh.isSingle2DLayer ? ' Nz=1' : ''}]
                            </span>
                            <span class="text-foreground font-semibold">
                                max(dx,dy)/l_min ={' '}
                                {mesh.lateralResolutionRatio.value?.toFixed(3) ?? 'N/A'}
                            </span>
                            <span class="text-text-muted">
                                (l_min ={' '}
                                {mesh.raw.l_min.value !== null
                                    ? `${(mesh.raw.l_min.value * 1e9).toFixed(2)} nm`
                                    : 'N/A'}
                                )
                            </span>
                            <span class="text-text-muted">
                                |{' '}
                                {mesh.raw.cufft.allSmooth ? (
                                    <Bi en="cuFFT: 7-Smooth" zh="cuFFT: 7-光滑" />
                                ) : (
                                    <Bi en="cuFFT: Non-7-Smooth" zh="cuFFT: 非 7-光滑" />
                                )}
                            </span>
                        </div>

                        <div class="flex items-center gap-2 flex-wrap">
                            {thickCaveat.triggered ? (
                                <button
                                    type="button"
                                    onClick={onJumpToSkyrmionLab}
                                    class="font-mono text-xs font-semibold text-accent underline focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                >
                                    <Bi
                                        en="[t > l_ex: Task 02]"
                                        zh="[t > l_ex: 跳转 02]"
                                    />
                                </button>
                            ) : null}

                            {meshNeedsAttention ? (
                                <button
                                    type="button"
                                    onClick={handleQuickOptimizeMesh}
                                    class="font-mono text-xs font-bold text-accent underline focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                >
                                    <Bi
                                        en="Optimize 7-Smooth ->"
                                        zh="一键 7-光滑优化 ->"
                                    />
                                </button>
                            ) : !isAdvanced ? (
                                <button
                                    type="button"
                                    aria-expanded={meshDiagnosticsOpen}
                                    onClick={() =>
                                        setShowMeshDiagnosticsLocal(!showMeshDiagnosticsLocal)
                                    }
                                    class="font-mono text-xs underline text-foreground hover:text-accent focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                >
                                    {meshDiagnosticsOpen ? (
                                        <Bi en="Hide Mesh Details" zh="收起网格诊断" />
                                    ) : (
                                        <Bi en="Diagnostics & Advisor" zh="详细诊断与顾问" />
                                    )}
                                </button>
                            ) : null}
                        </div>
                    </div>
                ) : null}
            </section>

            {/* Level-0 Section 2: Core Material, Film Thickness & Finite-Difference Mesh */}
            <section
                aria-label="Core Parameter Inputs"
                class="border border-border rounded bg-background p-3 space-y-2 min-w-0"
            >
                <div class="flex items-center justify-between gap-2 flex-wrap border-b border-border pb-1.5">
                    <div class="flex items-baseline gap-2 flex-wrap min-w-0">
                        <h2 class="text-sm font-bold m-0 text-foreground">
                            <Bi
                                en="Core Material & Finite-Difference Mesh"
                                zh="核心材料参数与有限差分网格"
                            />
                        </h2>
                        <span class="text-xs text-text-muted">
                            <Bi
                                en="Up/Down to step; paste w/ units"
                                zh="方向键微调；支持带单位粘贴"
                            />
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            const tVal = store.fields.t.siValue.value;
                            if (tVal !== null && tVal > 0) {
                                store.fields.Nz.setSiValue(1);
                                store.fields.dz.setSiValue(tVal);
                            }
                        }}
                        class="font-mono text-xs px-2 py-0.5 rounded border border-border bg-surface text-foreground hover:bg-background hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                    >
                        <Bi en="Sync Nz=1, dz:=t" zh="同步 Nz=1, dz:=t" />
                    </button>
                </div>

                {/* Core Material & Film Geometry: 2 columns in standard ~736px width (>= 210px inner input width!), 3 columns in wideView */}
                <div
                    class={`grid grid-cols-1 sm:grid-cols-2 ${
                        isWide ? 'xl:grid-cols-3' : ''
                    } gap-2`}
                >
                    <FieldInputCard
                        store={store}
                        fieldKey="M_s"
                        compact={true}
                        disclosureMode={disclosureMode}
                    />
                    <FieldInputCard
                        store={store}
                        fieldKey="A_ex"
                        compact={true}
                        disclosureMode={disclosureMode}
                    />
                    <FieldInputCard
                        store={store}
                        fieldKey="K_u1"
                        compact={true}
                        disclosureMode={disclosureMode}
                    />
                    <FieldInputCard
                        store={store}
                        fieldKey="D_ind"
                        compact={true}
                        disclosureMode={disclosureMode}
                    />
                    <FieldInputCard
                        store={store}
                        fieldKey="t"
                        compact={true}
                        disclosureMode={disclosureMode}
                    />

                    {/* Compact Geometry Mode Selector */}
                    <div class="border border-border rounded bg-background px-2 py-1.5 space-y-1 min-w-0 flex flex-col justify-between">
                        <label htmlFor="v4-demag-mode" class="block text-xs leading-tight">
                            <span class="font-mono font-bold text-foreground mr-1.5">Demag</span>
                            <span class="text-text-muted">
                                <Bi en="Geometry" zh="退磁几何" />
                            </span>
                        </label>
                        <select
                            id="v4-demag-mode"
                            value={demagMode}
                            onChange={(e) => {
                                store.demagMode.value = (
                                    e.currentTarget as HTMLSelectElement
                                ).value as DemagMode;
                            }}
                            class="w-full font-mono text-xs font-semibold px-2 py-1.5 rounded border border-border bg-surface text-foreground focus:outline-none focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                        >
                            <option value="thin-film">
                                {locale === 'zh-CN'
                                    ? '超薄膜极限 (dN = 1)'
                                    : 'Thin Film (dN = 1)'}
                            </option>
                            <option value="aharoni-prism">
                                {locale === 'zh-CN'
                                    ? '三维棱柱 (Aharoni)'
                                    : '3D Prism (Aharoni)'}
                            </option>
                        </select>
                    </div>
                </div>

                {/* Expose Aharoni Lx, Ly, Lz inline ONLY if user actively selects 3D prism mode in Basic mode */}
                {demagMode === 'aharoni-prism' && !advancedInputsOpen ? (
                    <div class="border border-dashed border-accent rounded p-2.5 space-y-2">
                        <div class="flex items-center justify-between gap-2 flex-wrap text-xs">
                            <strong class="font-bold text-foreground">
                                <Bi
                                    en="3D Rectangular Prism Dimensions (Lx, Ly, Lz)"
                                    zh="三维矩形棱柱尺寸 (Lx, Ly, Lz)"
                                />
                            </strong>
                            {statics?.valid ? (
                                <span class="font-mono tabular-nums text-text-muted">
                                    dN = {statics.demag.dN.value?.toFixed(4) ?? 'N/A'}
                                </span>
                            ) : null}
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <FieldInputCard
                                store={store}
                                fieldKey="Lx"
                                compact={true}
                                disclosureMode={disclosureMode}
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="Ly"
                                compact={true}
                                disclosureMode={disclosureMode}
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="Lz"
                                compact={true}
                                disclosureMode={disclosureMode}
                            />
                        </div>
                    </div>
                ) : null}

                {/* Core Mesh Grid & Cell Size (2 compact rows of 3 aligned X, Y, Z columns; short units keep inner input >= 144px+) */}
                <div class="pt-2 border-t border-border grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <FieldInputCard
                        store={store}
                        fieldKey="Nx"
                        compact={true}
                        disclosureMode={disclosureMode}
                    />
                    <FieldInputCard
                        store={store}
                        fieldKey="Ny"
                        compact={true}
                        disclosureMode={disclosureMode}
                    />
                    <FieldInputCard
                        store={store}
                        fieldKey="Nz"
                        compact={true}
                        disclosureMode={disclosureMode}
                    />
                    <FieldInputCard
                        store={store}
                        fieldKey="dx"
                        compact={true}
                        disclosureMode={disclosureMode}
                    />
                    <FieldInputCard
                        store={store}
                        fieldKey="dy"
                        compact={true}
                        disclosureMode={disclosureMode}
                    />
                    <FieldInputCard
                        store={store}
                        fieldKey="dz"
                        compact={true}
                        disclosureMode={disclosureMode}
                    />
                </div>
            </section>

            {/* Level-1 Panel A: Advanced Physics, DMI Convention, Lande g, 3D Prism & PBC */}
            <CollapsibleSection
                title={biCopy(
                    'Advanced Physics, DMI Sign Convention, Lande g & PBC',
                    '高级物理选项：DMI 符号手性约定、Lande g 因子、三维棱柱与周期边界',
                )}
                subtitle={biCopy(
                    'Gilbert damping alpha, bulk DMI, field tilt theta_B, BLS vs MuMax3 chirality mapping, and periodic boundary repeats.',
                    'Gilbert 阻尼 alpha、体 DMI、外场倾角 theta_B、BLS 与 MuMax3 手性符号映射及周期性边界重复次数。',
                )}
                badgeText={
                    hasInvalidAdvancedField
                        ? 'ERR'
                        : dmiConv === 'bls-cycloid'
                          ? 'BLS (D<0)'
                          : 'MUMAX3 DIND'
                }
                badgeTone={hasInvalidAdvancedField ? 'fail' : 'info'}
                open={advancedInputsOpen}
                onToggle={() => setShowAdvancedInputsLocal(!advancedInputsOpen)}
            >
                {/* DMI Convention, GammaLL Standard & Chirality Preview */}
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div class="border border-border rounded p-3 space-y-1.5">
                        <label htmlFor="v4-gamma-mode" class="block text-xs font-bold text-foreground">
                            <Bi en="Gyromagnetic Ratio Standard" zh="旋磁比标准 (GammaLL Mode)" />
                        </label>
                        <select
                            id="v4-gamma-mode"
                            value={gammaMode}
                            onChange={(e) => {
                                store.gammaMode.value = (
                                    e.currentTarget as HTMLSelectElement
                                ).value as GammaMode;
                            }}
                            class="w-full font-mono text-xs px-2.5 py-1.5 rounded border border-border bg-surface text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                        >
                            <option value="mumax3">
                                {locale === 'zh-CN'
                                    ? 'MuMax3 默认值 (1.7595e11)'
                                    : 'MuMax3 Default (1.7595e11)'}
                            </option>
                            <option value="codata">
                                {locale === 'zh-CN'
                                    ? 'CODATA 自由电子 (1.7609e11)'
                                    : 'CODATA Free-Electron (1.7609e11)'}
                            </option>
                            <option value="g-factor">
                                {locale === 'zh-CN'
                                    ? '自定义 Lande g 因子'
                                    : 'Custom Lande g-Factor'}
                            </option>
                        </select>
                    </div>

                    <div class="border border-border rounded p-3 space-y-1.5">
                        <span class="block text-xs font-bold text-foreground">
                            <Bi
                                en="Interfacial DMI Sign Convention"
                                zh="界面 DMI 符号约定 (BLS vs MuMax3)"
                            />
                        </span>
                        <div class="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => store.setDmiSignConvention('mumax3-lifshitz')}
                                class={`flex-1 text-xs font-mono py-1.5 px-2 rounded border focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent ${
                                    dmiConv === 'mumax3-lifshitz'
                                        ? 'bg-accent text-background border-accent font-bold'
                                        : 'bg-surface text-foreground border-border'
                                }`}
                            >
                                MuMax3 Dind
                            </button>
                            <button
                                type="button"
                                onClick={() => store.setDmiSignConvention('bls-cycloid')}
                                class={`flex-1 text-xs font-mono py-1.5 px-2 rounded border focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent ${
                                    dmiConv === 'bls-cycloid'
                                        ? 'bg-accent text-background border-accent font-bold'
                                        : 'bg-surface text-foreground border-border'
                                }`}
                            >
                                BLS (D &lt; 0)
                            </button>
                        </div>
                    </div>
                </div>

                {/* Neel Chirality & Cycloid Handedness Preview */}
                <div class="border border-border rounded p-3 bg-background flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div class="space-y-1 min-w-0">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span
                                class={getMonochromeBadgeClass(
                                    chirality.requiresExplicitSignConfirmation ? 'warn' : 'pass',
                                )}
                            >
                                <Bi text={chirality.badgeLabel} />
                            </span>
                            <span class="font-mono tabular-nums text-xs text-text-muted">
                                MuMax3 Dind ={' '}
                                {formatDisplayNumber(chirality.effectiveMuMax3Dind * 1e3)} mJ/m^2
                            </span>
                        </div>
                        <div class="text-xs text-text-muted leading-relaxed">
                            <Bi text={chirality.detailNote} />
                        </div>
                    </div>
                </div>

                {/* Secondary Material & Field Inputs: 2 columns in standard width for generous input room */}
                <div
                    class={`grid grid-cols-1 sm:grid-cols-2 ${
                        isWide ? 'xl:grid-cols-4' : ''
                    } gap-2.5`}
                >
                    <FieldInputCard
                        store={store}
                        fieldKey="alpha"
                        compact={true}
                        disclosureMode="advanced"
                    />
                    <FieldInputCard
                        store={store}
                        fieldKey="D_bulk"
                        compact={true}
                        disclosureMode="advanced"
                    />
                    <FieldInputCard
                        store={store}
                        fieldKey="theta_B_deg"
                        compact={true}
                        disclosureMode="advanced"
                    />
                    {gammaMode === 'g-factor' ? (
                        <FieldInputCard
                            store={store}
                            fieldKey="g_factor"
                            compact={true}
                            disclosureMode="advanced"
                        />
                    ) : null}
                </div>

                {/* Aharoni 3D Prism Dimensions */}
                {demagMode === 'aharoni-prism' ? (
                    <div class="border border-dashed border-accent rounded p-3 space-y-2.5">
                        <div class="flex items-center justify-between gap-2 flex-wrap text-xs">
                            <strong class="font-bold text-foreground">
                                <Bi
                                    en="Aharoni (1998) Exact Rectangular Prism Dimensions (Lx, Ly, Lz)"
                                    zh="Aharoni (1998) 矩形棱柱三维几何尺寸 (Lx, Ly, Lz)"
                                />
                            </strong>
                            {statics?.valid ? (
                                <span class="font-mono tabular-nums text-text-muted">
                                    Nx={statics.demag.Nx.value?.toFixed(4) ?? 'N/A'}, Ny=
                                    {statics.demag.Ny.value?.toFixed(4) ?? 'N/A'}, Nz=
                                    {statics.demag.Nz.value?.toFixed(4) ?? 'N/A'} | dN=
                                    {statics.demag.dN.value?.toFixed(4) ?? 'N/A'}
                                </span>
                            ) : null}
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <FieldInputCard
                                store={store}
                                fieldKey="Lx"
                                compact={true}
                                disclosureMode="advanced"
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="Ly"
                                compact={true}
                                disclosureMode="advanced"
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="Lz"
                                compact={true}
                                disclosureMode="advanced"
                            />
                        </div>
                    </div>
                ) : null}

                {/* Periodic Boundary Conditions */}
                <div class="space-y-2 pt-2 border-t border-border">
                    <span class="block text-xs font-bold text-foreground">
                        <Bi
                            en="Periodic Boundary Macro-Image Repeats (SetPBC)"
                            zh="周期性边界镜像重复次数 (SetPBC)"
                        />
                    </span>
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <FieldInputCard
                            store={store}
                            fieldKey="PBC_x"
                            compact={true}
                            disclosureMode="advanced"
                        />
                        <FieldInputCard
                            store={store}
                            fieldKey="PBC_y"
                            compact={true}
                            disclosureMode="advanced"
                        />
                        <FieldInputCard
                            store={store}
                            fieldKey="PBC_z"
                            compact={true}
                            disclosureMode="advanced"
                        />
                    </div>
                </div>
            </CollapsibleSection>

            {/* Level-1 Panel B: Extended 22-Quantity Tier-1 Static Readouts */}
            <CollapsibleSection
                title={biCopy(
                    'All 22 Characteristic Scales, Wall Energies & Critical Fields',
                    '完整 22 项特征长度、畴壁面能与临界翻转场矩阵',
                )}
                subtitle={biCopy(
                    'Dipolar scale K_d, Lilley wall width, achiral/chiral wall energies, helical pitch L_D, Thiele l_c, and Walker/SW critical fields.',
                    '退磁能密度 K_d、Lilley 畴壁宽、无手性/手性畴壁能、螺旋周期 L_D、Thiele 特征长度与 Walker/SW 临界场。',
                )}
                badgeText="16 MORE SCALES"
                badgeTone="info"
                open={extendedStaticsOpen}
                onToggle={() => setShowExtendedStaticsLocal(!extendedStaticsOpen)}
            >
                <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                    <QuantityReadoutCard
                        store={store}
                        symbol="K_d"
                        label={biCopy('Dipolar Shape Scale', '静磁退磁能量密度')}
                        quantity={statics?.K_d}
                        engineeringUnit="kJ/m^3"
                        siUnit="J/m^3"
                        snapshotKey="K_d"
                        formulaNote="0.5*mu_0*M_s^2"
                        disclosureMode="advanced"
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="Delta_0"
                        label={biCopy('Bare Wall Parameter', '本征晶格畴壁参数')}
                        quantity={statics?.Delta_0}
                        engineeringUnit="nm"
                        siUnit="m"
                        snapshotKey="Delta_0"
                        formulaNote="sqrt(A/K_u1)"
                        disclosureMode="advanced"
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="delta_DW"
                        label={biCopy('Lilley Wall Width', 'Lilley pi*Delta 畴壁宽')}
                        quantity={statics?.delta_DW}
                        engineeringUnit="nm"
                        siUnit="m"
                        snapshotKey="delta_DW"
                        formulaNote="pi*Delta_eff"
                        disclosureMode="advanced"
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="sigma_0"
                        label={biCopy('Achiral Wall Energy', '无手性畴壁面能')}
                        quantity={statics?.sigma_0}
                        engineeringUnit="mJ/m^2"
                        siUnit="J/m^2"
                        snapshotKey="sigma_0"
                        formulaNote="4*sqrt(A*K_eff)"
                        disclosureMode="advanced"
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="sigma_DW"
                        label={biCopy('Chiral Wall Energy', '含 DMI 畴壁面能')}
                        quantity={statics?.sigma_DW}
                        engineeringUnit="mJ/m^2"
                        siUnit="J/m^2"
                        snapshotKey="sigma_DW"
                        formulaNote="sigma_0 - pi*|D|"
                        disclosureMode="advanced"
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="D_c"
                        label={biCopy('Critical DMI D_c', '临界条纹化 DMI')}
                        quantity={statics?.D_c}
                        engineeringUnit="mJ/m^2"
                        siUnit="J/m^2"
                        snapshotKey="D_c"
                        formulaNote="(4/pi)*sqrt(A*K_eff)"
                        disclosureMode="advanced"
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="xi_DMI"
                        label={biCopy('DMI Exchange Length', 'DMI 特征交换长度')}
                        quantity={statics?.xi_DMI}
                        engineeringUnit="nm"
                        siUnit="m"
                        snapshotKey="xi_DMI"
                        formulaNote="2*A/|D|"
                        disclosureMode="advanced"
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="L_D"
                        label={biCopy('Helical Pitch L_D', '零场螺旋周期')}
                        quantity={statics?.L_D}
                        engineeringUnit="nm"
                        siUnit="m"
                        snapshotKey="L_D"
                        formulaNote="4*pi*A/|D|"
                        disclosureMode="advanced"
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="l_c"
                        label={biCopy('Thiele Length l_c', 'Thiele 特征长度')}
                        quantity={statics?.l_c}
                        engineeringUnit="nm"
                        siUnit="m"
                        snapshotKey="l_c"
                        formulaNote="sigma_DW/(mu_0*M_s^2)"
                        disclosureMode="advanced"
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="t_c"
                        label={biCopy('Weak-Stripe t_c', '弱条纹畴临界膜厚')}
                        quantity={statics?.t_c}
                        engineeringUnit="nm"
                        siUnit="m"
                        formulaNote="2*pi*Delta_0"
                        disclosureMode="advanced"
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="R_sd"
                        label={biCopy('Single-Domain R_sd', '球形单畴临界半径')}
                        quantity={statics?.R_sd}
                        engineeringUnit="nm"
                        siUnit="m"
                        disclosureMode="advanced"
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="B_s"
                        label={biCopy('Saturation Induction', '饱和磁感应强度')}
                        quantity={statics?.B_s}
                        engineeringUnit="mT"
                        siUnit="T"
                        snapshotKey="B_s"
                        formulaNote="mu_0*M_s"
                        disclosureMode="advanced"
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="B_DMI"
                        label={biCopy('Effective DMI Field', '有效 DMI 等效场')}
                        quantity={statics?.B_DMI}
                        engineeringUnit="mT"
                        siUnit="T"
                        snapshotKey="B_DMI"
                        formulaNote="|D|/(M_s*Delta_eff)"
                        disclosureMode="advanced"
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="B_D"
                        label={biCopy('Conical Sat. Field', '锥相饱和临界场')}
                        quantity={statics?.B_D}
                        engineeringUnit="mT"
                        siUnit="T"
                        formulaNote="D^2/(2*A*M_s)"
                        disclosureMode="advanced"
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="B_W"
                        label={biCopy('Walker Breakdown', 'Walker 击穿临界场')}
                        quantity={
                            statics?.B_W_DMI.status === 'ok' && (statics.D_abs.value ?? 0) > 0
                                ? statics.B_W_DMI
                                : statics?.B_W_0
                        }
                        engineeringUnit="mT"
                        siUnit="T"
                        disclosureMode="advanced"
                    />
                    <QuantityReadoutCard
                        store={store}
                        symbol="B_sw"
                        label={biCopy('Stoner-Wohlfarth', 'SW 角度翻转场')}
                        quantity={statics?.B_sw}
                        engineeringUnit="mT"
                        siUnit="T"
                        snapshotKey="B_sw"
                        disclosureMode="advanced"
                    />
                </div>
            </CollapsibleSection>

            {/* Level-1 Panel C: Detailed Mesh Diagnostics Breakdown & 7-Smooth Guided Mesh Advisor */}
            <CollapsibleSection
                title={biCopy(
                    'Detailed Mesh Diagnostics & 7-Smooth Guided Mesh Advisor',
                    '详细网格离散化诊断与 7-光滑 cuFFT 智能顾问',
                )}
                subtitle={biCopy(
                    'Lateral vs Nz=1 vertical discretization, < 20 deg wall-angle sampling, 7-smooth cuFFT factors, GPU VRAM, and thick-flake caveats.',
                    '横向与 Nz=1 纵向离散解耦、畴壁 < 20 deg 相邻转角、7-光滑 cuFFT 因子、显存估算与厚膜三维扭转判据。',
                )}
                badgeText={
                    mesh?.valid ? `MESH: ${mesh.activeGrade.toUpperCase()}` : 'AWAITING MESH'
                }
                badgeTone={
                    mesh?.valid
                        ? mesh.activeGrade === 'pass'
                            ? 'pass'
                            : mesh.activeGrade === 'warn'
                              ? 'warn'
                              : 'fail'
                        : 'info'
                }
                open={meshDiagnosticsOpen}
                onToggle={() => setShowMeshDiagnosticsLocal(!meshDiagnosticsOpen)}
            >
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <div class="text-xs text-text-muted">
                        <Bi
                            en="Compute a box-preserving 7-smooth cuFFT grid that satisfies exchange & wall-angle bounds:"
                            zh="计算保持物理盒尺寸不变且满足交换长度与畴壁采样角的 7-光滑 cuFFT 网格方案："
                        />
                    </div>
                    <button
                        type="button"
                        disabled={!statics?.valid || advisorBusy}
                        onClick={() => void handleRunInlineMeshAdvisor()}
                        class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs disabled:opacity-50`}
                    >
                        <Bi
                            en="Run 7-Smooth Guided Mesh Advisor"
                            zh="运行 7-光滑网格智能顾问"
                        />
                    </button>
                </div>

                {mesh?.valid ? (
                    <div class="space-y-3">
                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {/* 1. Lateral Grade */}
                            <div class="border border-border rounded p-3 space-y-1">
                                <div class="flex items-center justify-between gap-1">
                                    <span class="text-xs text-text-muted">
                                        <Bi en="Lateral Cell Ratio" zh="横向网格分辨率比" />
                                    </span>
                                    <span
                                        class={getMonochromeBadgeClass(
                                            mesh.lateralGrade === 'pass'
                                                ? 'pass'
                                                : mesh.lateralGrade === 'warn'
                                                  ? 'warn'
                                                  : 'fail',
                                        )}
                                    >
                                        [{mesh.lateralGrade.toUpperCase()}]
                                    </span>
                                </div>
                                <div class="font-mono tabular-nums text-base font-bold text-foreground">
                                    {mesh.lateralResolutionRatio.value?.toFixed(3) ?? 'N/A'}
                                    <span class="text-xs font-normal text-text-muted ml-1">
                                        * l_min
                                    </span>
                                </div>
                                <div class="font-mono tabular-nums text-xs text-text-muted">
                                    l_min ({mesh.raw.controllingScale ?? 'scale'}) ={' '}
                                    {mesh.raw.l_min.value !== null
                                        ? `${(mesh.raw.l_min.value * 1e9).toFixed(2)} nm`
                                        : 'N/A'}
                                </div>
                            </div>

                            {/* 2. Active Vertical Discretization */}
                            <div class="border border-border rounded p-3 space-y-1">
                                <div class="flex items-center justify-between gap-1">
                                    <span class="text-xs text-text-muted">
                                        <Bi en="Vertical Discretization" zh="纵向离散化状态" />
                                    </span>
                                    <span
                                        class={getMonochromeBadgeClass(
                                            mesh.verticalGrade === 'pass'
                                                ? 'pass'
                                                : mesh.verticalGrade === 'warn'
                                                  ? 'warn'
                                                  : 'fail',
                                        )}
                                    >
                                        {mesh.isSingle2DLayer
                                            ? '[Nz=1 2D]'
                                            : `[${mesh.verticalGrade.toUpperCase()}]`}
                                    </span>
                                </div>
                                <div class="font-mono tabular-nums text-base font-bold text-foreground">
                                    {mesh.isSingle2DLayer ? (
                                        <Bi en="0 z-derivatives" zh="无 z 向差分导数" />
                                    ) : (
                                        <>
                                            {mesh.activeVerticalResolutionRatio.value?.toFixed(3) ??
                                                'N/A'}
                                            <span class="text-xs font-normal text-text-muted ml-1">
                                                * l_min
                                            </span>
                                        </>
                                    )}
                                </div>
                                <div class="font-mono text-xs text-text-muted">
                                    {mesh.nz1VerticalPenaltyBypassed ? (
                                        <Bi
                                            en="Nz=1 slab penalty bypassed"
                                            zh="已豁免 Nz=1 膜厚假性惩罚"
                                        />
                                    ) : (
                                        `Active grade: ${mesh.activeGrade.toUpperCase()}`
                                    )}
                                </div>
                            </div>

                            {/* 3. Domain-Wall Neighbor Angle */}
                            <div class="border border-border rounded p-3 space-y-1">
                                <div class="flex items-center justify-between gap-1">
                                    <span class="text-xs text-text-muted">
                                        <Bi en="Max Wall Neighbor Angle" zh="畴壁相邻自旋转角" />
                                    </span>
                                    <span
                                        class={getMonochromeBadgeClass(
                                            mesh.wallAngleStatus === 'pass'
                                                ? 'pass'
                                                : mesh.wallAngleStatus === 'na'
                                                  ? 'info'
                                                  : 'warn',
                                        )}
                                    >
                                        [{mesh.wallAngleStatus.toUpperCase()}]
                                    </span>
                                </div>
                                <div class="font-mono tabular-nums text-base font-bold text-foreground">
                                    {mesh.raw.dtheta_max_deg.status === 'ok' &&
                                    mesh.raw.dtheta_max_deg.value !== null ? (
                                        <>
                                            {mesh.raw.dtheta_max_deg.value.toFixed(1)}
                                            <span class="text-xs font-normal text-text-muted ml-1">
                                                deg
                                            </span>
                                        </>
                                    ) : (
                                        'N/A (In-Plane)'
                                    )}
                                </div>
                                <div class="font-mono tabular-nums text-xs text-text-muted">
                                    <Bi en="Target < 20 deg" zh="目标 < 20 deg" />
                                    {mesh.raw.cells_per_DW.value !== null
                                        ? ` | ${mesh.raw.cells_per_DW.value.toFixed(1)} cells/DW`
                                        : ''}
                                </div>
                            </div>

                            {/* 4. 7-Smooth cuFFT */}
                            <div class="border border-border rounded p-3 space-y-1">
                                <div class="flex items-center justify-between gap-1">
                                    <span class="text-xs text-text-muted">cuFFT 7-Smooth</span>
                                    <span
                                        class={getMonochromeBadgeClass(
                                            mesh.raw.cufft.allSmooth ? 'pass' : 'warn',
                                        )}
                                    >
                                        {mesh.raw.cufft.allSmooth ? '[SMOOTH]' : '[NON-7-SMOOTH]'}
                                    </span>
                                </div>
                                <div class="font-mono tabular-nums text-sm font-bold text-foreground">
                                    Nx:
                                    {mesh.raw.cufft.Nx?.isSmooth
                                        ? 'OK'
                                        : `->${mesh.raw.cufft.Nx?.upper ?? '?'}`}{' '}
                                    Ny:
                                    {mesh.raw.cufft.Ny?.isSmooth
                                        ? 'OK'
                                        : `->${mesh.raw.cufft.Ny?.upper ?? '?'}`}{' '}
                                    Nz:
                                    {mesh.raw.cufft.Nz?.isSmooth
                                        ? 'OK'
                                        : `->${mesh.raw.cufft.Nz?.upper ?? '?'}`}
                                </div>
                                <div class="font-mono tabular-nums text-xs text-text-muted">
                                    Box:{' '}
                                    {mesh.raw.boxSize.Lx.value !== null
                                        ? `${formatDisplayNumber(Number((mesh.raw.boxSize.Lx.value * 1e9).toPrecision(4)))} x ${formatDisplayNumber(Number(((mesh.raw.boxSize.Ly.value ?? 0) * 1e9).toPrecision(4)))} x ${formatDisplayNumber(Number(((mesh.raw.boxSize.Lz.value ?? 0) * 1e9).toPrecision(4)))} nm`
                                        : 'N/A'}
                                </div>
                            </div>

                            {/* 5. GPU VRAM & OVF Footprint */}
                            <div class="border border-border rounded p-3 space-y-1">
                                <div class="flex items-center justify-between gap-1">
                                    <span class="text-xs text-text-muted">
                                        <Bi en="GPU VRAM & OVF" zh="显存与 OVF 估算" />
                                    </span>
                                    <span class={getMonochromeBadgeClass('info')}>[MEMORY]</span>
                                </div>
                                <div class="font-mono tabular-nums text-base font-bold text-foreground">
                                    {mesh.raw.vramEstimateMB.value !== null ? (
                                        <>
                                            {mesh.raw.vramEstimateMB.value.toFixed(1)}
                                            <span class="text-xs font-normal text-text-muted ml-1">
                                                MB
                                            </span>
                                        </>
                                    ) : (
                                        'N/A'
                                    )}
                                </div>
                                <div class="font-mono tabular-nums text-xs text-text-muted">
                                    Cells: {mesh.raw.N_total.value?.toLocaleString() ?? 'N/A'} |
                                    OVF:{' '}
                                    {mesh.raw.ovfBinary4Bytes.value !== null
                                        ? `${(mesh.raw.ovfBinary4Bytes.value / (1024 * 1024)).toFixed(2)} MiB`
                                        : 'N/A'}
                                </div>
                            </div>
                        </div>

                        {mesh.transparencyNote ? (
                            <div class="border border-dashed border-accent rounded p-3 text-xs text-foreground leading-relaxed">
                                <span class="font-mono font-bold mr-1.5">[MESH NOTE]</span>
                                <Bi text={mesh.transparencyNote} />
                            </div>
                        ) : null}

                        {mesh.raw.spiralWinding.length > 0 ? (
                            <div class="border border-border rounded p-3 font-mono tabular-nums text-xs space-y-1">
                                <div class="font-bold text-foreground">
                                    <Bi
                                        en="PBC Helical Spiral Winding Commensurability:"
                                        zh="周期性边界螺旋周期通约性检验："
                                    />
                                </div>
                                {mesh.raw.spiralWinding.map((sw) => (
                                    <div key={sw.axis} class="text-text-muted">
                                        Axis {sw.axis.toUpperCase()} (PBC={sw.pbcRepeats}): N_wind ={' '}
                                        {sw.N_wind.value?.toFixed(2) ?? 'N/A'}, mismatch ={' '}
                                        {sw.relativePitchMismatch.value !== null
                                            ? `${(sw.relativePitchMismatch.value * 100).toFixed(1)}%`
                                            : 'N/A'}
                                    </div>
                                ))}
                            </div>
                        ) : null}

                        {thickCaveat.triggered && thickCaveat.headline && thickCaveat.body ? (
                            <div class="border-2 border-solid border-accent rounded bg-background p-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                                <div class="space-y-1">
                                    <div class="flex items-center gap-2 flex-wrap">
                                        <span class={getMonochromeBadgeClass('warn')}>
                                            [THICK-SLAB CAVEAT]
                                        </span>
                                        <strong class="text-xs font-bold text-foreground">
                                            <Bi text={thickCaveat.headline} />
                                        </strong>
                                    </div>
                                    <div class="text-xs text-foreground leading-relaxed">
                                        <Bi text={thickCaveat.body} />
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={onJumpToSkyrmionLab}
                                    class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs shrink-0`}
                                >
                                    <Bi
                                        en="Open Task 02: Skyrmion Lab ->"
                                        zh="跳转任务 02：斯格明子实验室 ->"
                                    />
                                </button>
                            </div>
                        ) : null}

                        {advisorState !== null ? (
                            <div class="border border-accent rounded p-3 space-y-2 bg-background">
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    <span class="font-mono text-xs font-bold text-foreground">
                                        {advisorState.triggered
                                            ? '[GUIDED MESH ADVISOR SUGGESTION]'
                                            : '[GUIDED MESH ADVISOR: CURRENT MESH ALREADY OPTIMAL]'}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setAdvisorState(null)}
                                        class="text-xs font-mono text-text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                    >
                                        [x]
                                    </button>
                                </div>
                                {advisorState.triggered && advisorState.suggestion ? (
                                    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                                        <div class="space-y-1 text-xs font-mono tabular-nums">
                                            <div>{advisorState.suggestion.mx3Lines.setGridsize}</div>
                                            <div>{advisorState.suggestion.mx3Lines.setCellsize}</div>
                                            <div class="text-text-muted">
                                                Grade:{' '}
                                                {advisorState.suggestion.after.resolutionGrade.toUpperCase()}{' '}
                                                | 7-Smooth:{' '}
                                                {String(advisorState.suggestion.after.allSevenSmooth)}{' '}
                                                | VRAM:{' '}
                                                {advisorState.suggestion.after.vramEstimateMB.toFixed(
                                                    1,
                                                )}{' '}
                                                MB
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const aft = advisorState.suggestion!.after;
                                                store.applyGuidedMeshValues({
                                                    Nx: aft.Nx,
                                                    Ny: aft.Ny,
                                                    Nz: aft.Nz,
                                                    dx: aft.dx,
                                                    dy: aft.dy,
                                                    dz: aft.dz,
                                                });
                                                setAdvisorState(null);
                                            }}
                                            class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs shrink-0`}
                                        >
                                            <Bi
                                                en="Apply Suggested 7-Smooth Mesh"
                                                zh="一键应用推荐 7-光滑网格"
                                            />
                                        </button>
                                    </div>
                                ) : (
                                    <div class="text-xs text-text-muted">
                                        <Bi
                                            en="Active grid already satisfies cell resolution, domain-wall angle, and 7-smooth cuFFT checks."
                                            zh="当前网格已同时满足交换分辨率、畴壁采样角与 7-光滑 cuFFT 判据。"
                                        />
                                    </div>
                                )}
                            </div>
                        ) : null}
                    </div>
                ) : null}
            </CollapsibleSection>

            {/* Level-1 Panel D: Default-Collapsed Tier-2 1D Analytical SVG Plots */}
            <CollapsibleSection
                title={biCopy(
                    'Tier-2 On-Demand 1D Analytical Curves & dx Sampling Plots',
                    '按需第二层：一维解析曲线与有限差分 dx 采样矢量图表',
                )}
                subtitle={biCopy(
                    'Walker domain-wall profile, Stoner-Wohlfarth switching & 2D astroid, Kittel FMR dispersion, and Callen-Callen thermal scaling.',
                    'Walker 畴壁剖面、Stoner-Wohlfarth 翻转场与二维星形线、Kittel 共振色散与 Callen-Callen 热标度图。',
                )}
                badgeText={
                    plotsStale
                        ? 'STALE'
                        : committedPlots !== null
                          ? 'COMMITTED'
                          : 'ON-DEMAND'
                }
                badgeTone={plotsStale ? 'warn' : committedPlots !== null ? 'pass' : 'info'}
                open={showTier2Plots}
                onToggle={() => setShowTier2Plots(!showTier2Plots)}
            >
                <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <label class="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer border border-border rounded px-2.5 py-1.5">
                        <input
                            type="checkbox"
                            checked={showAstroid}
                            onChange={(e) =>
                                setShowAstroid((e.currentTarget as HTMLInputElement).checked)
                            }
                        />
                        <Bi en="Include 2D SW Astroid" zh="同时显示二维 SW 星形线" />
                    </label>

                    <button
                        type="button"
                        disabled={!statics?.valid}
                        onClick={onCommitTier2Plots}
                        class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs disabled:opacity-50`}
                    >
                        <Bi
                            en="Commit & Plot 1D Analytical Curves"
                            zh="提交并绘制一维解析曲线"
                        />
                    </button>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <FieldInputCard
                        store={store}
                        fieldKey="B_ext"
                        compact={true}
                        disclosureMode={disclosureMode}
                        hint={biCopy(
                            'Operating-point marker on Kittel FMR dispersion curve',
                            'Kittel 铁磁共振色散曲线上的工作点标记磁场',
                        )}
                    />
                    <FieldInputCard
                        store={store}
                        fieldKey="callen_m"
                        compact={true}
                        disclosureMode={disclosureMode}
                        hint={biCopy(
                            'Reduced magnetization m(T) = M_s(T)/M_s(0) in (0, 1] for Callen-Callen marker',
                            'Callen-Callen 热标度曲线上的约化磁化工作点 m(T) in (0, 1]',
                        )}
                    />
                </div>

                {/* Mandatory Safety Exception: Stale Tier-2 banner surfaces inline whenever plot view is open */}
                <StaleResultBanner
                    guard={store.plotsStaleGuard}
                    targetName={biCopy('1D Analytical SVG Plots', '一维解析矢量图表')}
                    ctaLabel={biCopy('Re-commit 1D Plots', '更新一维图表')}
                    onRecommit={onCommitTier2Plots}
                    disabled={!statics?.valid}
                />

                {committedPlots !== null ? (
                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <SvgPlotPanel
                            plot={committedPlots.domainWall}
                            heading={biCopy(
                                '1D Walker Domain-Wall Profile & dx Sampling',
                                '一维 Walker 畴壁剖面与有限差分 dx 采样格点',
                            )}
                            filenameBase="domain_wall_profile"
                        />
                        <SvgPlotPanel
                            plot={committedPlots.stonerWohlfarth}
                            heading={biCopy(
                                'Stoner-Wohlfarth Angular Switching B_sw(theta_B)',
                                'Stoner-Wohlfarth 角度依赖翻转场 B_sw(theta_B)',
                            )}
                            filenameBase="stoner_wohlfarth_switching"
                        />
                        {astroidPlot !== null ? (
                            <SvgPlotPanel
                                plot={astroidPlot}
                                heading={biCopy(
                                    'Stoner-Wohlfarth 2D Critical Astroid',
                                    'Stoner-Wohlfarth 二维临界翻转星形线',
                                )}
                                filenameBase="stoner_wohlfarth_astroid"
                            />
                        ) : null}
                        <SvgPlotPanel
                            plot={committedPlots.kittelFmr}
                            heading={biCopy(
                                'Kittel FMR Dispersion f(B_ext) (OOP & IP)',
                                'Kittel 铁磁共振色散曲线 f(B_ext)（面外与面内分支）',
                            )}
                            filenameBase="kittel_fmr_dispersion"
                        />
                        <SvgPlotPanel
                            plot={committedPlots.callenCallen}
                            heading={biCopy(
                                'Callen-Callen Thermal Scaling & Chiral Crossover kappa(m)',
                                'Callen-Callen 热幂律标度与手性阈值交叉 kappa(m)',
                            )}
                            filenameBase="callen_callen_scaling"
                        />
                    </div>
                ) : (
                    <div class="border border-dotted border-border rounded p-4 text-center text-xs text-text-muted">
                        <Bi
                            en="Click 'Commit & Plot 1D Analytical Curves' above to render pure Preact vector charts."
                            zh="点击上方“提交并绘制一维解析曲线”按钮生成纯矢量科研图表。"
                        />
                    </div>
                )}
            </CollapsibleSection>
        </div>
    );
}
