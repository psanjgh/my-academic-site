/**
 * Workflow 2: Skyrmion & Chiral Topology Lab (`src/components/calculator/v4/Workflow2SkyrmionTopology.tsx`).
 *
 * Level-2 Specialized Module with Progressive Disclosure:
 * - Focused sub-task switcher between:
 *   * 2A: Finite-Thickness Skyrmion Variational Web Worker Solver
 *   * 2B: Interactive 2D Spin-Texture, Berg-Luscher Q_BL & Zero-Tilt Fresnel L-TEM Simulator
 * - Primary task controls crisp at top; secondary bulk DMI, 2D sampling grid/winding,
 *   12-term energy decomposition, and MuMax3 initialization snippets folded into clean
 *   collapsible panels.
 */

import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
    Bi,
    DESIGN_CONTRACT,
    biCopy,
    formatDisplayNumber,
    localeSignal,
    paintFresnelLtemCanvas,
    paintSpinTextureCanvas,
    themeSignal,
    type CalculatorFieldKey,
    type CalculatorStore,
    type CanvasElementLike,
    type SkyrmionEnergyPlotUnit,
} from '../../../utils/calculator/index.ts';
import type { CorePolarity, HelicityMode } from '../../../utils/micromag/skyrmionVariational.ts';
import type { TopologyWindingMode } from '../../../utils/micromag/topology.ts';
import {
    CollapsibleSection,
    FieldInputCard,
    ReadinessGateCard,
    StaleResultBanner,
} from './SharedPrimitives.tsx';
import { SvgPlotPanel } from './SvgPlotPanel.tsx';
import {
    copyTextToClipboardSafe,
    getMonochromeBadgeClass,
    type StudioDisclosureMode,
} from './types.ts';

type Workflow2SubTab = 'skyrmion-worker' | 'topology-ltem';

const TOPOLOGY_GRID_FIELDS: readonly CalculatorFieldKey[] = Object.freeze([
    'topo_Nx',
    'topo_Ny',
    'topo_Lx',
    'topo_Ly',
]);

export interface Workflow2SkyrmionTopologyProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: StudioDisclosureMode;
}

export function Workflow2SkyrmionTopology(props: Workflow2SkyrmionTopologyProps): JSX.Element {
    const { store, disclosureMode } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const isWide = store.wideView.value;

    const [subTab, setSubTab] = useState<Workflow2SubTab>('skyrmion-worker');
    const [showSkAdvancedLocal, setShowSkAdvancedLocal] = useState(false);
    const [showBranchDetailsLocal, setShowBranchDetailsLocal] = useState(false);
    const [showTopoGridLocal, setShowTopoGridLocal] = useState(false);
    const [showTopoRecipeLocal, setShowTopoRecipeLocal] = useState(false);
    const [showQuiver, setShowQuiver] = useState(true);
    const [defocusSign, setDefocusSign] = useState<1 | -1>(1);
    const [copiedSkyrmionMx3, setCopiedSkyrmionMx3] = useState(false);
    const [copiedTopoMx3, setCopiedTopoMx3] = useState(false);
    const [topoBusy, setTopoBusy] = useState(false);

    const spinCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const ltemCanvasRef = useRef<HTMLCanvasElement | null>(null);

    const locale = localeSignal.value;
    const activeTheme = themeSignal.value;
    const skReady = store.promotionReadiness.skyrmionSolver.value;
    const chirality = store.chiralityPreview.value;
    const workerStatus = store.skyrmionWorker.status.value;
    const workerResult = store.skyrmionWorker.result.value;
    const workerError = store.skyrmionWorker.errorMessage.value;
    const selectedBranchIdx = store.skyrmionWorker.selectedBranchIndex.value;
    const activeBranch = store.skyrmionWorker.activeBranch.value;
    const activeAdvisor = store.skyrmionWorker.activeMx3Advisor.value;
    const energyUnit = store.skyrmionEnergyPlotUnit.value;
    const committedTopo = store.committedTopology.value;
    const invalidDrafts = store.invalidDraftFields.value;

    const skAdvancedOpen =
        isAdvanced || showSkAdvancedLocal || invalidDrafts.includes('D_bulk');
    const branchDetailsOpen = isAdvanced || showBranchDetailsLocal;
    const topoGridOpen =
        isAdvanced ||
        showTopoGridLocal ||
        invalidDrafts.some((k) => TOPOLOGY_GRID_FIELDS.includes(k));
    const topoRecipeOpen = isAdvanced || showTopoRecipeLocal;

    useEffect(() => {
        if (subTab !== 'topology-ltem') {
            return;
        }
        const grid = committedTopo?.sampledGrid;
        if (!grid || !grid.valid) {
            return;
        }
        const cssSize = 264;
        const committedParams = store.topologyStaleGuard.committedParams.value;
        const committedRtex =
            typeof committedParams?.R_tex === 'number' && committedParams.R_tex > 0
                ? committedParams.R_tex
                : null;
        const committedPeriodic =
            typeof committedParams?.periodic === 'boolean'
                ? committedParams.periodic
                : (committedTopo?.evaluation.discretization?.periodic ?? false);

        if (spinCanvasRef.current) {
            paintSpinTextureCanvas(spinCanvasRef.current as unknown as CanvasElementLike, grid, {
                cssWidth: cssSize,
                cssHeight: cssSize,
                showQuiver,
                targetArrowsPerAxis: 16,
            });
        }
        if (ltemCanvasRef.current) {
            paintFresnelLtemCanvas(ltemCanvasRef.current as unknown as CanvasElementLike, grid, {
                cssWidth: cssSize,
                cssHeight: cssSize,
                defocusSign,
                periodic: committedPeriodic,
                ...(committedRtex !== null ? { characteristicLength_m: committedRtex } : {}),
            });
        }
    }, [subTab, committedTopo, showQuiver, defocusSign, activeTheme, store]);

    const handleCommitTopology = async (): Promise<void> => {
        setTopoBusy(true);
        try {
            await store.commitTier2TopologyAsync();
        } finally {
            setTopoBusy(false);
        }
    };

    const applyTexturePreset = (preset: {
        polarity: 1 | -1;
        m: number;
        helicityDeg: number;
        windingMode: TopologyWindingMode;
        k: number;
        bimeron: boolean;
    }): void => {
        store.topologyPolarity.value = preset.polarity;
        store.fields.m.setSiValue(preset.m);
        store.fields.helicity_deg.setSiValue(preset.helicityDeg);
        store.topologyWindingMode.value = preset.windingMode;
        store.topologyRadialWindingK.value = preset.k;
        store.topologyInPlaneBimeron.value = preset.bimeron;
    };

    return (
        <div class="space-y-4 min-w-0">
            {/* Sub-Task Selector Bar */}
            <div class="border border-border rounded bg-background p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div class="flex items-center gap-2 flex-wrap">
                    <button
                        type="button"
                        aria-pressed={subTab === 'skyrmion-worker'}
                        onClick={() => setSubTab('skyrmion-worker')}
                        class={`text-xs font-semibold px-3 py-1.5 rounded border transition-colors ${
                            subTab === 'skyrmion-worker'
                                ? 'bg-accent text-background border-accent'
                                : 'bg-surface text-foreground border-border hover:border-accent'
                        }`}
                    >
                        <Bi
                            en="2A. Skyrmion Energy Solver (Worker)"
                            zh="2A. 有限厚度斯格明子变分求解 (Worker)"
                        />
                    </button>
                    <button
                        type="button"
                        aria-pressed={subTab === 'topology-ltem'}
                        onClick={() => setSubTab('topology-ltem')}
                        class={`text-xs font-semibold px-3 py-1.5 rounded border transition-colors ${
                            subTab === 'topology-ltem'
                                ? 'bg-accent text-background border-accent'
                                : 'bg-surface text-foreground border-border hover:border-accent'
                        }`}
                    >
                        <Bi
                            en="2B. 2D Spin Texture & Fresnel L-TEM"
                            zh="2B. 二维自旋织构与洛伦兹电镜模拟"
                        />
                    </button>
                </div>

                <span class={getMonochromeBadgeClass('info')}>
                    <Bi text={chirality.badgeLabel} />
                </span>
            </div>

            {subTab === 'skyrmion-worker' ? (
                <div class="space-y-4 min-w-0">
                    {/* Mandatory Safety Exception: Blocking Skyrmion Solver Gate */}
                    {!skReady.ready ? (
                        <ReadinessGateCard
                            store={store}
                            title={biCopy(
                                'Skyrmion Variational Solver Zero-Assumption Gate',
                                '斯格明子变分求解器零隐式假设门控',
                            )}
                            readiness={skReady}
                            compact={true}
                        />
                    ) : null}

                    {/* Primary Skyrmion Solver Card */}
                    <section class="border border-border rounded bg-background p-4 space-y-4 min-w-0">
                        <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-border pb-3">
                            <div class="space-y-0.5 min-w-0">
                                <div class="flex items-center gap-2 flex-wrap">
                                    <h2 class="text-base font-bold m-0 text-foreground">
                                        <Bi
                                            en="Finite-Thickness Skyrmion Variational Solver"
                                            zh="有限厚度轴对称斯格明子变分求解器"
                                        />
                                    </h2>
                                    <span
                                        class={getMonochromeBadgeClass(
                                            workerStatus === 'ready'
                                                ? 'pass'
                                                : workerStatus === 'solving' ||
                                                    workerStatus === 'cancelled'
                                                  ? 'warn'
                                                  : workerStatus === 'error'
                                                    ? 'fail'
                                                    : 'info',
                                        )}
                                    >
                                        [WORKER: {workerStatus.toUpperCase()}]
                                    </span>
                                </div>
                                <div class="text-xs text-text-muted">
                                    <Bi
                                        en="Nonlocal Hankel magnetostatics (surface + volume charges) offloaded to a dedicated Web Worker."
                                        zh="含非局域表面磁荷与体磁荷 Hankel 变换，全程运行于后台独立 Web Worker 线程。"
                                    />
                                </div>
                            </div>

                            <div class="flex items-center gap-2 flex-wrap shrink-0">
                                <select
                                    aria-label="Skyrmion E(R) energy unit"
                                    value={energyUnit}
                                    onChange={(e) => {
                                        store.skyrmionEnergyPlotUnit.value = (
                                            e.currentTarget as HTMLSelectElement
                                        ).value as SkyrmionEnergyPlotUnit;
                                    }}
                                    class="font-mono text-xs px-2 py-1.5 rounded border border-border bg-surface text-foreground"
                                >
                                    <option value="kBT300">E(R) [k_B * T_300]</option>
                                    <option value="dimless-tA">E(R) / (t * A_ex)</option>
                                    <option value="J">E(R) [J]</option>
                                </select>

                                <button
                                    type="button"
                                    disabled={!skReady.ready || workerStatus === 'solving'}
                                    onClick={() => void store.commitTier2SkyrmionAsync()}
                                    class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs disabled:opacity-50`}
                                >
                                    <Bi
                                        en="Solve Skyrmion Equilibria"
                                        zh="启动斯格明子变分求解"
                                    />
                                </button>

                                <button
                                    type="button"
                                    disabled={workerStatus !== 'solving'}
                                    onClick={() => store.cancelSkyrmionSolve()}
                                    class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs font-mono disabled:opacity-50`}
                                >
                                    <Bi en="Cancel" zh="终止求解" />
                                </button>
                            </div>
                        </div>

                        {/* Core Variational Inputs */}
                        <div
                            class={`grid grid-cols-1 sm:grid-cols-2 ${
                                isWide ? 'xl:grid-cols-3' : ''
                            } gap-2.5`}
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
                                fieldKey="t"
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
                                fieldKey="B_z"
                                compact={true}
                                disclosureMode={disclosureMode}
                            />
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div class="border border-border rounded p-2.5 space-y-1">
                                <label htmlFor="v4-sk-polarity" class="block text-xs text-text-muted">
                                    <span class="font-mono font-bold text-foreground mr-1.5">p</span>
                                    <Bi en="Core Polarity m_z(0)" zh="斯格明子核极性 m_z(0)" />
                                </label>
                                <select
                                    id="v4-sk-polarity"
                                    value={String(store.skyrmionPolarity.value)}
                                    onChange={(e) => {
                                        store.skyrmionPolarity.value = (
                                            Number(
                                                (e.currentTarget as HTMLSelectElement).value,
                                            ) === 1
                                                ? 1
                                                : -1
                                        ) as CorePolarity;
                                    }}
                                    class="w-full font-mono text-xs px-2 py-1.5 rounded border border-border bg-surface text-foreground"
                                >
                                    <option value="-1">p = -1 (-z core in +z FM background)</option>
                                    <option value="1">p = +1 (+z core in -z FM background)</option>
                                </select>
                            </div>

                            <div class="border border-border rounded p-2.5 space-y-1">
                                <label htmlFor="v4-sk-helicity" class="block text-xs text-text-muted">
                                    <span class="font-mono font-bold text-foreground mr-1.5">
                                        gamma_h
                                    </span>
                                    <Bi en="Helicity Ansatz Mode" zh="螺旋度优化模式" />
                                </label>
                                <select
                                    id="v4-sk-helicity"
                                    value={store.skyrmionHelicityMode.value}
                                    onChange={(e) => {
                                        store.skyrmionHelicityMode.value = (
                                            e.currentTarget as HTMLSelectElement
                                        ).value as HelicityMode;
                                    }}
                                    class="w-full font-mono text-xs px-2 py-1.5 rounded border border-border bg-surface text-foreground"
                                >
                                    <option value="neel">Neel (gamma_h in {'{0, pi}'})</option>
                                    <option value="bloch">Bloch (gamma_h = +-pi/2)</option>
                                    <option value="free">Free (Exact analytical gamma_h*)</option>
                                </select>
                            </div>
                        </div>

                        {workerError ? (
                            <div
                                role="alert"
                                class="border-2 border-solid border-accent rounded p-3 text-xs font-mono text-accent"
                            >
                                [SOLVER ERROR] {workerError}
                            </div>
                        ) : null}

                        <StaleResultBanner
                            guard={store.skyrmionStaleGuard}
                            targetName={biCopy(
                                'Skyrmion Variational Landscape & Radial Profile',
                                '斯格明子变分能量曲线与径向自旋剖面',
                            )}
                            ctaLabel={biCopy('Re-run Skyrmion Solver', '重新求解斯格明子')}
                            onRecommit={() => void store.commitTier2SkyrmionAsync()}
                            disabled={!skReady.ready || workerStatus === 'solving'}
                        />

                        {/* Solved Branch Selector, Primary 3-Tier Tabular KPIs & On-Demand Plots */}
                        {workerResult !== null ? (
                            <div class="space-y-4 pt-2 border-t border-border">
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    <div class="flex items-center gap-2 flex-wrap">
                                        <span class={getMonochromeBadgeClass('pass')}>
                                            [{workerResult.status.toUpperCase()}]
                                        </span>
                                        <span class="text-xs text-text-muted font-mono tabular-nums">
                                            Branches: {workerResult.minima.length} | Barriers:{' '}
                                            {workerResult.barriers.length}
                                        </span>
                                    </div>

                                    {workerResult.minima.length > 0 ? (
                                        <div class="flex items-center gap-1.5 flex-wrap">
                                            <span class="text-xs font-semibold text-text-muted mr-1">
                                                <Bi
                                                    en="Branch (0 ms):"
                                                    zh="切换双稳态分支 (0 ms)："
                                                />
                                            </span>
                                            {workerResult.minima.map((b, idx) => {
                                                const isActive = idx === selectedBranchIdx;
                                                return (
                                                    <button
                                                        key={`${b.branchKind}-${idx}`}
                                                        type="button"
                                                        onClick={() =>
                                                            store.selectSkyrmionBranch(idx)
                                                        }
                                                        class={`text-xs font-mono tabular-nums px-2.5 py-1 rounded border ${
                                                            isActive
                                                                ? 'bg-accent text-background border-accent font-bold'
                                                                : 'bg-surface text-foreground border-border hover:border-accent'
                                                        }`}
                                                    >
                                                        #{idx + 1} {b.branchKind} (
                                                        {(b.R_Sk * 1e9).toFixed(2)} nm)
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ) : null}
                                </div>

                                {activeBranch !== null ? (
                                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                        <div class="border border-border rounded p-3 space-y-1">
                                            <div class="text-xs text-text-muted">
                                                <Bi en="Skyrmion Radius" zh="平衡斯格明子半径" />{' '}
                                                <span class="font-mono">R_Sk</span>
                                            </div>
                                            <div class="font-mono tabular-nums text-lg font-bold text-foreground">
                                                {(activeBranch.R_Sk * 1e9).toFixed(2)}
                                                <span class="text-xs font-normal text-text-muted ml-1">
                                                    nm
                                                </span>
                                            </div>
                                        </div>
                                        <div class="border border-border rounded p-3 space-y-1">
                                            <div class="text-xs text-text-muted">
                                                <Bi en="Domain-Wall Width" zh="变分壁宽参数" />{' '}
                                                <span class="font-mono">w</span>
                                            </div>
                                            <div class="font-mono tabular-nums text-lg font-bold text-foreground">
                                                {(activeBranch.w * 1e9).toFixed(2)}
                                                <span class="text-xs font-normal text-text-muted ml-1">
                                                    nm
                                                </span>
                                            </div>
                                        </div>
                                        <div class="border border-border rounded p-3 space-y-1">
                                            <div class="text-xs text-text-muted">
                                                <Bi en="Total Energy" zh="相对铁磁基态总能量" />{' '}
                                                <span class="font-mono">E_tot</span>
                                            </div>
                                            <div class="font-mono tabular-nums text-lg font-bold text-foreground">
                                                {activeBranch.energy.totalKBT300.toFixed(2)}
                                                <span class="text-xs font-normal text-text-muted ml-1">
                                                    k_B T_300
                                                </span>
                                            </div>
                                        </div>
                                        <div class="border border-border rounded p-3 space-y-1">
                                            <div class="text-xs text-text-muted">
                                                <Bi en="Helicity Angle" zh="平衡螺旋角" />{' '}
                                                <span class="font-mono">gamma_h</span>
                                            </div>
                                            <div class="font-mono tabular-nums text-lg font-bold text-foreground">
                                                {((activeBranch.gamma_h * 180) / Math.PI).toFixed(1)}
                                                <span class="text-xs font-normal text-text-muted ml-1">
                                                    deg
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                ) : null}

                                <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                    <SvgPlotPanel
                                        plot={store.skyrmionEnergyPlot.value}
                                        heading={biCopy(
                                            'Variational Energy Landscape E(R)',
                                            '孤立斯格明子变分能量景观 E(R)',
                                        )}
                                        filenameBase="skyrmion_energy_landscape"
                                    />
                                    <SvgPlotPanel
                                        plot={store.skyrmionRadialPlot.value}
                                        heading={biCopy(
                                            'Equilibrium Radial Spin Profile m(r)',
                                            '平衡态径向自旋分量剖面 m(r)',
                                        )}
                                        filenameBase="skyrmion_radial_profile"
                                    />
                                </div>
                            </div>
                        ) : (
                            <div class="border border-dotted border-border rounded p-4 text-center text-xs text-text-muted">
                                <Bi
                                    en="Click 'Solve Skyrmion Equilibria' above to compute finite-thickness E(R), bistable branches, and radial profiles."
                                    zh="点击上方“启动斯格明子变分求解”按钮，按需计算有限厚度能量景观 E(R)、双稳态分支与径向自旋剖面。"
                                />
                            </div>
                        )}
                    </section>

                    {/* Collapsible Secondary Panel: Bulk DMI & Chiral Reference */}
                    <CollapsibleSection
                        title={biCopy(
                            'Bulk C_n/D_2d DMI & Chirality Convention Options',
                            '体对称性 DMI (D_bulk) 与手性符号约定选项',
                        )}
                        badgeText="OPTIONAL"
                        open={skAdvancedOpen}
                        onToggle={() => setShowSkAdvancedLocal(!skAdvancedOpen)}
                    >
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                            <FieldInputCard
                                store={store}
                                fieldKey="D_bulk"
                                compact={true}
                                disclosureMode="advanced"
                            />
                            <div class="border border-border rounded p-3 space-y-1.5 text-xs">
                                <div class="font-bold text-foreground">
                                    <Bi
                                        en="Active Interfacial DMI Sign Convention:"
                                        zh="当前界面 DMI 符号约定："
                                    />
                                </div>
                                <div class="flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            store.setDmiSignConvention('mumax3-lifshitz')
                                        }
                                        class={`flex-1 font-mono py-1 px-2 rounded border ${
                                            store.dmiSignConvention.value === 'mumax3-lifshitz'
                                                ? 'bg-accent text-background border-accent font-bold'
                                                : 'bg-surface text-foreground border-border'
                                        }`}
                                    >
                                        MuMax3 Dind
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => store.setDmiSignConvention('bls-cycloid')}
                                        class={`flex-1 font-mono py-1 px-2 rounded border ${
                                            store.dmiSignConvention.value === 'bls-cycloid'
                                                ? 'bg-accent text-background border-accent font-bold'
                                                : 'bg-surface text-foreground border-border'
                                        }`}
                                    >
                                        BLS (D &lt; 0)
                                    </button>
                                </div>
                            </div>
                        </div>
                    </CollapsibleSection>

                    {/* Collapsible Energy Decomposition & Branch-Specific MuMax3 Advisor */}
                    {workerResult !== null && activeBranch !== null ? (
                        <CollapsibleSection
                            title={biCopy(
                                'Energy Decomposition, Bistable Barriers & MuMax3 Grid Advisor',
                                '五项能量分解、双稳态跃迁势垒与当前分支 MuMax3 初始化建议',
                            )}
                            badgeText={activeBranch.branchKind.toUpperCase()}
                            badgeTone="pass"
                            open={branchDetailsOpen}
                            onToggle={() => setShowBranchDetailsLocal(!branchDetailsOpen)}
                        >
                            {workerResult.warnings.length > 0 ? (
                                <div class="border border-dashed border-accent rounded p-2.5 flex items-center gap-2 flex-wrap text-xs font-mono">
                                    <span class="font-bold text-accent">[SOLVER DIAGNOSTICS]</span>
                                    {workerResult.warnings.map((wCode) => (
                                        <span
                                            key={wCode}
                                            class="px-1.5 py-0.5 border border-border rounded text-foreground"
                                        >
                                            {wCode}
                                        </span>
                                    ))}
                                </div>
                            ) : null}

                            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                <div class="border border-border rounded p-3 space-y-2">
                                    <h4 class="text-xs font-bold uppercase tracking-wide m-0 text-text-muted">
                                        <Bi
                                            en={`Active Branch (${activeBranch.branchKind}) Dimensionless Energy Terms`}
                                            zh={`当前分支（${activeBranch.branchKind}）无量纲能量分解`}
                                        />
                                    </h4>
                                    <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono tabular-nums text-xs">
                                        <div>R_Sk/w = {activeBranch.aspectRatioRW.toFixed(2)}</div>
                                        <div>
                                            E/(t*A) = {activeBranch.energy.totalDimless.toFixed(4)}
                                        </div>
                                        <div>
                                            E_ex/(tA) = {activeBranch.energy.exchange.toFixed(3)}
                                        </div>
                                        <div>E_DMI/(tA) = {activeBranch.energy.dmi.toFixed(3)}</div>
                                        <div>
                                            E_anis/(tA) ={' '}
                                            {activeBranch.energy.anisotropy.toFixed(3)}
                                        </div>
                                        <div>E_Z/(tA) = {activeBranch.energy.zeeman.toFixed(3)}</div>
                                        <div>
                                            E_demag/(tA) ={' '}
                                            {activeBranch.energy.magnetostatic.toFixed(3)}
                                        </div>
                                        <div>
                                            Vol.Charge ={' '}
                                            {activeBranch.energy.magnetostaticVolume.toFixed(3)}
                                        </div>
                                        {workerResult.diagnostics ? (
                                            <div>
                                                Q_top = {workerResult.diagnostics.topologicalCharge}
                                            </div>
                                        ) : null}
                                    </div>

                                    {workerResult.barriers.length > 0 ? (
                                        <div class="pt-2 border-t border-dotted border-border font-mono tabular-nums text-xs space-y-1">
                                            {workerResult.barriers.map((bar, bIdx) => (
                                                <div key={bIdx}>
                                                    [Barrier #{bIdx + 1}] R_b ={' '}
                                                    {(bar.R_barrier * 1e9).toFixed(2)} nm |
                                                    dE(small-&gt;large) ={' '}
                                                    {bar.deltaESmallToLargeKBT300.toFixed(2)} k_B
                                                    T_300 | dE(large-&gt;small) ={' '}
                                                    {bar.deltaELargeToSmallKBT300.toFixed(2)} k_B
                                                    T_300
                                                </div>
                                            ))}
                                        </div>
                                    ) : null}
                                </div>

                                {activeAdvisor !== null ? (
                                    <div class="border border-border rounded p-3 space-y-2.5 flex flex-col justify-between min-w-0">
                                        <div class="space-y-1.5 min-w-0">
                                            <h4 class="text-xs font-bold uppercase tracking-wide m-0 text-text-muted">
                                                <Bi
                                                    en="Branch-Specific MuMax3 Grid & Initialization Advisor"
                                                    zh="当前平衡分支专属 MuMax3 网格与初态建议"
                                                />
                                            </h4>
                                            <div class="font-mono tabular-nums text-xs space-y-0.5">
                                                <div>
                                                    Grid: {activeAdvisor.nx} x {activeAdvisor.ny} x{' '}
                                                    {activeAdvisor.nz} (7-smooth cuFFT)
                                                </div>
                                                <div>
                                                    Cell: dx = dy ={' '}
                                                    {(activeAdvisor.dxRecommended * 1e9).toFixed(3)}{' '}
                                                    nm, dz = {(activeAdvisor.dz * 1e9).toFixed(3)}{' '}
                                                    nm
                                                </div>
                                                <div>
                                                    Isolated Box L_box ={' '}
                                                    {(activeAdvisor.L_box * 1e9).toFixed(1)} nm
                                                </div>
                                            </div>
                                            <pre class="m-0 p-2 rounded border border-border bg-surface font-mono text-xs overflow-x-auto max-w-full">
                                                <code>{activeAdvisor.initSnippet}</code>
                                            </pre>
                                        </div>

                                        <div class="flex items-center gap-2 flex-wrap">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    store.applyGuidedMeshValues({
                                                        Nx: activeAdvisor.nx,
                                                        Ny: activeAdvisor.ny,
                                                        Nz: activeAdvisor.nz,
                                                        dx: activeAdvisor.dxRecommended,
                                                        dy: activeAdvisor.dxRecommended,
                                                        dz: activeAdvisor.dz,
                                                    })
                                                }
                                                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs`}
                                            >
                                                <Bi
                                                    en="Apply Advisor Mesh to Store"
                                                    zh="同步推荐网格至主状态库"
                                                />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    const ok = await copyTextToClipboardSafe(
                                                        activeAdvisor.initSnippet,
                                                    );
                                                    if (ok) {
                                                        setCopiedSkyrmionMx3(true);
                                                        setTimeout(
                                                            () => setCopiedSkyrmionMx3(false),
                                                            1400,
                                                        );
                                                    }
                                                }}
                                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                                            >
                                                {copiedSkyrmionMx3 ? (
                                                    <Bi en="Copied" zh="已复制" />
                                                ) : (
                                                    <Bi
                                                        en="Copy Init Snippet"
                                                        zh="复制初始化语句"
                                                    />
                                                )}
                                            </button>
                                        </div>
                                    </div>
                                ) : null}
                            </div>
                        </CollapsibleSection>
                    ) : null}
                </div>
            ) : (
                <div class="space-y-4 min-w-0">
                    {/* Part 2B: 2D Topological Spin-Texture & Fresnel L-TEM Simulator */}
                    <section class="border border-border rounded bg-background p-4 space-y-4 min-w-0">
                        <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-border pb-3">
                            <div class="min-w-0">
                                <h2 class="text-base font-bold m-0 text-foreground">
                                    <Bi
                                        en="2D Spin-Texture, Berg-Luscher Q_BL & Zero-Tilt Fresnel L-TEM"
                                        zh="二维拓扑自旋织构、离散 Berg-Luscher 拓扑荷与零倾角 L-TEM 模拟"
                                    />
                                </h2>
                                <div class="text-xs text-text-muted">
                                    <Bi
                                        en="Compare analytical continuum Q against lattice Q_BL and simulate normal-incidence Lorentz TEM contrast."
                                        zh="对比连续体拓扑荷 Q 与晶格离散立体角 Q_BL，并模拟垂直入射洛伦兹电镜散焦衬度。"
                                    />
                                </div>
                            </div>

                            <button
                                type="button"
                                disabled={topoBusy}
                                onClick={() => void handleCommitTopology()}
                                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs shrink-0 disabled:opacity-50`}
                            >
                                <Bi
                                    en="Evaluate 2D Texture & Fresnel L-TEM"
                                    zh="计算二维自旋织构与 L-TEM 图像"
                                />
                            </button>
                        </div>

                        {/* Canonical Texture Quick-Presets */}
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="text-xs font-semibold text-text-muted mr-1">
                                <Bi en="Quick Ansatz:" zh="典型织构：" />
                            </span>
                            <button
                                type="button"
                                onClick={() =>
                                    applyTexturePreset({
                                        polarity: -1,
                                        m: 1,
                                        helicityDeg: 0,
                                        windingMode: 'multi-pi',
                                        k: 1,
                                        bimeron: false,
                                    })
                                }
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                            >
                                Neel (m=+1, 0 deg)
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    applyTexturePreset({
                                        polarity: -1,
                                        m: 1,
                                        helicityDeg: 90,
                                        windingMode: 'multi-pi',
                                        k: 1,
                                        bimeron: false,
                                    })
                                }
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                            >
                                Bloch (m=+1, 90 deg)
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    applyTexturePreset({
                                        polarity: -1,
                                        m: -1,
                                        helicityDeg: 0,
                                        windingMode: 'multi-pi',
                                        k: 1,
                                        bimeron: false,
                                    })
                                }
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                            >
                                Antiskyrmion (m=-1)
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    applyTexturePreset({
                                        polarity: -1,
                                        m: 1,
                                        helicityDeg: 90,
                                        windingMode: 'multi-pi',
                                        k: 2,
                                        bimeron: false,
                                    })
                                }
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                            >
                                2*pi Skyrmionium (Q=0)
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    applyTexturePreset({
                                        polarity: -1,
                                        m: 1,
                                        helicityDeg: 90,
                                        windingMode: 'meron',
                                        k: 1,
                                        bimeron: false,
                                    })
                                }
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                            >
                                Meron (Q=-1/2)
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    applyTexturePreset({
                                        polarity: -1,
                                        m: 1,
                                        helicityDeg: 0,
                                        windingMode: 'multi-pi',
                                        k: 1,
                                        bimeron: true,
                                    })
                                }
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                            >
                                In-Plane Bimeron
                            </button>
                        </div>

                        {/* Primary Ansatz Controls */}
                        <div
                            class={`grid grid-cols-1 sm:grid-cols-2 ${
                                isWide ? 'xl:grid-cols-4' : ''
                            } gap-2.5`}
                        >
                            <FieldInputCard
                                store={store}
                                fieldKey="m"
                                compact={true}
                                disclosureMode={disclosureMode}
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="helicity_deg"
                                compact={true}
                                disclosureMode={disclosureMode}
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="R_tex"
                                compact={true}
                                disclosureMode={disclosureMode}
                            />

                            <div class="border border-border rounded p-2.5 space-y-1.5 bg-background flex flex-col justify-between">
                                <label htmlFor="v4-topo-pol" class="text-xs text-text-muted">
                                    <span class="font-mono font-bold text-foreground mr-1.5">
                                        p
                                    </span>
                                    <Bi en="Core Polarity" zh="核极性" />
                                </label>
                                <select
                                    id="v4-topo-pol"
                                    value={String(store.topologyPolarity.value)}
                                    onChange={(e) => {
                                        store.topologyPolarity.value =
                                            Number(
                                                (e.currentTarget as HTMLSelectElement).value,
                                            ) === 1
                                                ? 1
                                                : -1;
                                    }}
                                    class="w-full font-mono text-xs px-2 py-1.5 rounded border border-border bg-surface text-foreground"
                                >
                                    <option value="-1">p = -1 (-z core)</option>
                                    <option value="1">p = +1 (+z core)</option>
                                </select>
                            </div>
                        </div>

                        <StaleResultBanner
                            guard={store.topologyStaleGuard}
                            targetName={biCopy(
                                '2D Spin-Texture & Fresnel L-TEM Canvases',
                                '二维自旋织构与洛伦兹电镜画布',
                            )}
                            ctaLabel={biCopy('Re-evaluate 2D Texture', '更新二维自旋织构')}
                            onRecommit={() => void handleCommitTopology()}
                            disabled={topoBusy}
                        />

                        {committedTopo?.gridClamp?.wasClamped &&
                        committedTopo.gridClamp.clampNotice ? (
                            <div class="border-2 border-dashed border-accent rounded p-2.5 text-xs font-mono text-accent">
                                [GRID CLAMP] <Bi text={committedTopo.gridClamp.clampNotice} />
                            </div>
                        ) : null}

                        {committedTopo !== null && committedTopo.sampledGrid?.valid ? (
                            <div class="space-y-4">
                                {/* Dual HiDPI Canvases */}
                                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div class="border border-border rounded p-3 space-y-2.5 flex flex-col items-center min-w-0">
                                        <div class="w-full flex items-center justify-between gap-2 flex-wrap">
                                            <strong class="text-xs font-bold text-foreground">
                                                <Bi
                                                    en="2D Spin Field (HSL + m_z)"
                                                    zh="二维自旋矢量场 (HSL + m_z)"
                                                />
                                            </strong>
                                            <label class="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={showQuiver}
                                                    onChange={(e) =>
                                                        setShowQuiver(
                                                            (e.currentTarget as HTMLInputElement)
                                                                .checked,
                                                        )
                                                    }
                                                />
                                                <Bi en="Quiver Arrows" zh="面内箭头" />
                                            </label>
                                        </div>
                                        <canvas
                                            ref={spinCanvasRef}
                                            aria-label="2D Spin Texture Canvas"
                                            class="border border-border rounded block max-w-full"
                                        />
                                    </div>

                                    <div class="border border-border rounded p-3 space-y-2.5 flex flex-col items-center min-w-0">
                                        <div class="w-full flex items-center justify-between gap-2 flex-wrap">
                                            <strong class="text-xs font-bold text-foreground">
                                                <Bi
                                                    en="Zero-Tilt Fresnel L-TEM"
                                                    zh="零倾角 Fresnel L-TEM 散焦像"
                                                />
                                            </strong>
                                            <div class="flex items-center gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => setDefocusSign(1)}
                                                    class={`font-mono text-[11px] px-2 py-0.5 rounded border ${
                                                        defocusSign === 1
                                                            ? 'bg-accent text-background border-accent font-bold'
                                                            : 'bg-surface text-foreground border-border'
                                                    }`}
                                                >
                                                    +df
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setDefocusSign(-1)}
                                                    class={`font-mono text-[11px] px-2 py-0.5 rounded border ${
                                                        defocusSign === -1
                                                            ? 'bg-accent text-background border-accent font-bold'
                                                            : 'bg-surface text-foreground border-border'
                                                    }`}
                                                >
                                                    -df
                                                </button>
                                            </div>
                                        </div>
                                        <canvas
                                            ref={ltemCanvasRef}
                                            aria-label="Simulated Zero-Tilt Fresnel L-TEM Micrograph"
                                            class="border border-border rounded block max-w-full"
                                        />
                                    </div>
                                </div>

                                {/* 3-Tier Tabular Topological Charge & L-TEM Readouts */}
                                <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                    <div class="border border-border rounded p-3 space-y-1">
                                        <div class="text-xs text-text-muted">
                                            <Bi en="Analytical Charge" zh="连续体拓扑荷" />{' '}
                                            <span class="font-mono">Q</span>
                                        </div>
                                        <div class="font-mono tabular-nums text-lg font-bold text-foreground">
                                            {committedTopo.evaluation.analytical.Q.value !== null
                                                ? formatDisplayNumber(
                                                      committedTopo.evaluation.analytical.Q.value,
                                                  )
                                                : 'N/A'}
                                        </div>
                                    </div>
                                    <div class="border border-border rounded p-3 space-y-1">
                                        <div class="text-xs text-text-muted">
                                            <Bi en="Discrete Berg-Luscher" zh="离散晶格拓扑荷" />{' '}
                                            <span class="font-mono">Q_BL</span>
                                        </div>
                                        <div class="font-mono tabular-nums text-lg font-bold text-foreground">
                                            {committedTopo.evaluation.discretization?.Q_BL.value !==
                                                null &&
                                            committedTopo.evaluation.discretization?.Q_BL.value !==
                                                undefined
                                                ? committedTopo.evaluation.discretization.Q_BL.value.toFixed(
                                                      4,
                                                  )
                                                : 'N/A'}
                                        </div>
                                    </div>
                                    <div class="border border-border rounded p-3 space-y-1">
                                        <div class="text-xs text-text-muted">
                                            <Bi en="Max Neighbor Angle" zh="晶格相邻最大夹角" />
                                        </div>
                                        <div class="font-mono tabular-nums text-lg font-bold text-foreground">
                                            {committedTopo.evaluation.discretization
                                                ?.maxNeighborAngleDeg.value !== null &&
                                            committedTopo.evaluation.discretization
                                                ?.maxNeighborAngleDeg.value !== undefined ? (
                                                <>
                                                    {committedTopo.evaluation.discretization.maxNeighborAngleDeg.value.toFixed(
                                                        1,
                                                    )}
                                                    <span class="text-xs font-normal text-text-muted ml-1">
                                                        deg
                                                    </span>
                                                </>
                                            ) : (
                                                'N/A'
                                            )}
                                        </div>
                                    </div>
                                    <div class="border border-border rounded p-3 space-y-1">
                                        <div class="text-xs text-text-muted">
                                            <Bi en="Zero-Tilt L-TEM" zh="零倾角 L-TEM 可见性" />
                                        </div>
                                        <div class="font-mono text-sm font-bold text-foreground">
                                            {committedTopo.evaluation.ltem
                                                ? committedTopo.evaluation.ltem.visibility.toUpperCase()
                                                : 'N/A'}
                                        </div>
                                        {committedTopo.evaluation.ltem?.requiresSampleTilt ? (
                                            <div class="text-[11px] text-accent font-medium">
                                                <Bi
                                                    en="Sample tilt required"
                                                    zh="需倾转样品台观察"
                                                />
                                            </div>
                                        ) : null}
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div class="border border-dotted border-border rounded p-4 text-center text-xs text-text-muted">
                                <Bi
                                    en="Click 'Evaluate 2D Texture & Fresnel L-TEM' above to sample the 2D lattice and paint both canvases."
                                    zh="点击上方“计算二维自旋织构与 L-TEM 图像”按钮生成自旋晶格采样与双画布显微衬度图像。"
                                />
                            </div>
                        )}
                    </section>

                    {/* Collapsible 2D Lattice Grid & Winding Options */}
                    <CollapsibleSection
                        title={biCopy(
                            '2D Sampling Grid, Multi-pi Winding & Bimeron Options',
                            '二维采样网格尺寸、多 pi 径向缠绕与面内双半子选项',
                        )}
                        badgeText={
                            topoGridOpen &&
                            invalidDrafts.some((k) => TOPOLOGY_GRID_FIELDS.includes(k))
                                ? 'ERR'
                                : 'GRID & WINDING'
                        }
                        badgeTone={
                            invalidDrafts.some((k) => TOPOLOGY_GRID_FIELDS.includes(k))
                                ? 'fail'
                                : 'info'
                        }
                        open={topoGridOpen}
                        onToggle={() => setShowTopoGridLocal(!topoGridOpen)}
                    >
                        <div
                            class={`grid grid-cols-1 sm:grid-cols-2 ${
                                isWide ? 'xl:grid-cols-4' : ''
                            } gap-2.5`}
                        >
                            <FieldInputCard
                                store={store}
                                fieldKey="topo_Nx"
                                compact={true}
                                disclosureMode="advanced"
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="topo_Ny"
                                compact={true}
                                disclosureMode="advanced"
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="topo_Lx"
                                compact={true}
                                disclosureMode="advanced"
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="topo_Ly"
                                compact={true}
                                disclosureMode="advanced"
                            />
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div class="border border-border rounded p-2.5 flex items-center justify-between gap-2">
                                <label htmlFor="v4-topo-wind" class="text-xs font-bold text-foreground">
                                    <Bi en="Radial Winding Mode" zh="径向缠绕模式" />
                                </label>
                                <select
                                    id="v4-topo-wind"
                                    value={store.topologyWindingMode.value}
                                    onChange={(e) => {
                                        store.topologyWindingMode.value = (
                                            e.currentTarget as HTMLSelectElement
                                        ).value as TopologyWindingMode;
                                    }}
                                    class="font-mono text-xs px-2 py-1 rounded border border-border bg-surface text-foreground"
                                >
                                    <option value="multi-pi">k * pi (Full)</option>
                                    <option value="meron">pi / 2 (Meron)</option>
                                </select>
                            </div>

                            {store.topologyWindingMode.value === 'multi-pi' ? (
                                <div class="border border-border rounded p-2.5 flex items-center justify-between gap-2">
                                    <label htmlFor="v4-topo-k" class="text-xs font-bold text-foreground">
                                        <Bi en="Multi-pi Factor k" zh="多 pi 阶数 k" />
                                    </label>
                                    <select
                                        id="v4-topo-k"
                                        value={String(store.topologyRadialWindingK.value)}
                                        onChange={(e) => {
                                            store.topologyRadialWindingK.value = Number(
                                                (e.currentTarget as HTMLSelectElement).value,
                                            );
                                        }}
                                        class="font-mono text-xs px-2 py-1 rounded border border-border bg-surface text-foreground"
                                    >
                                        <option value="1">k = 1 (pi skyrmion)</option>
                                        <option value="2">k = 2 (2*pi skyrmionium)</option>
                                        <option value="3">k = 3 (3*pi target)</option>
                                    </select>
                                </div>
                            ) : null}
                        </div>

                        <div class="flex items-center gap-4 flex-wrap text-xs">
                            <label class="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                                <input
                                    type="checkbox"
                                    checked={store.topologyInPlaneBimeron.value}
                                    onChange={(e) => {
                                        store.topologyInPlaneBimeron.value = (
                                            e.currentTarget as HTMLInputElement
                                        ).checked;
                                    }}
                                />
                                <Bi
                                    en="SO(3) +90 deg In-Plane Bimeron Rotation"
                                    zh="SO(3) +90 deg 面内双半子 (Bimeron) 全局旋转"
                                />
                            </label>

                            <label class="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                                <input
                                    type="checkbox"
                                    checked={store.topologyPeriodic.value}
                                    onChange={(e) => {
                                        store.topologyPeriodic.value = (
                                            e.currentTarget as HTMLInputElement
                                        ).checked;
                                    }}
                                />
                                <Bi
                                    en="Periodic Plaquette Boundary Wrap"
                                    zh="周期性晶格边界环绕积分"
                                />
                            </label>
                        </div>
                    </CollapsibleSection>

                    {/* Collapsible MuMax3 Texture Initialization Recipe & Curl Mechanism Note */}
                    {committedTopo?.evaluation.mx3Hint ? (
                        <CollapsibleSection
                            title={biCopy(
                                'MuMax3 Texture Initialization Recipe & L-TEM Mechanism',
                                'MuMax3 织构初态构造代码与 L-TEM 旋度成像机理',
                            )}
                            badgeText=".MX3 RECIPE"
                            open={topoRecipeOpen}
                            onToggle={() => setShowTopoRecipeLocal(!topoRecipeOpen)}
                        >
                            {committedTopo.evaluation.ltem ? (
                                <div class="text-xs text-text-muted leading-relaxed">
                                    {committedTopo.evaluation.ltem.curlMechanismSummary}
                                </div>
                            ) : null}

                            <div class="space-y-2">
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    <strong class="text-xs font-bold text-foreground">
                                        <Bi
                                            en="MuMax3 Coordinate Recipe"
                                            zh="MuMax3 坐标表达式初态代码"
                                        />
                                    </strong>
                                    <button
                                        type="button"
                                        onClick={async () => {
                                            const text =
                                                committedTopo.evaluation.mx3Hint?.nativeSnippet ??
                                                committedTopo.evaluation.mx3Hint
                                                    ?.coordinateRecipeSnippet ??
                                                '';
                                            const ok = await copyTextToClipboardSafe(text);
                                            if (ok) {
                                                setCopiedTopoMx3(true);
                                                setTimeout(() => setCopiedTopoMx3(false), 1400);
                                            }
                                        }}
                                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                                    >
                                        {copiedTopoMx3 ? (
                                            <Bi en="Copied" zh="已复制" />
                                        ) : (
                                            <Bi en="Copy .mx3 Init" zh="复制初态代码" />
                                        )}
                                    </button>
                                </div>

                                {committedTopo.evaluation.mx3Hint.nativeSnippet ? (
                                    <div class="font-mono text-xs p-2 rounded border border-border bg-surface">
                                        {committedTopo.evaluation.mx3Hint.nativeSnippet}
                                    </div>
                                ) : null}

                                <pre class="m-0 p-2.5 rounded border border-border bg-surface font-mono text-xs overflow-x-auto max-h-40 max-w-full">
                                    <code>
                                        {committedTopo.evaluation.mx3Hint.coordinateRecipeSnippet}
                                    </code>
                                </pre>

                                {committedTopo.evaluation.mx3Hint.conventionNotes.length > 0 ? (
                                    <div class="text-xs text-text-muted">
                                        {locale === 'zh-CN' ? '提示：' : 'Note: '}
                                        {committedTopo.evaluation.mx3Hint.conventionNotes[0]}
                                    </div>
                                ) : null}
                            </div>
                        </CollapsibleSection>
                    ) : null}
                </div>
            )}
        </div>
    );
}
