import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
    Bi,
    paintFresnelLtemCanvas,
    paintSpinTextureCanvas,
    type CalculatorStore,
    type CanvasElementLike,
    type SkyrmionEnergyPlotUnit,
    type StaleResultGuard,
    type SvgPlotDocument,
} from '../../../utils/calculator/index.ts';
import type { HelicityMode } from '../../../utils/micromag/skyrmionVariational.ts';
import type { TopologyWindingMode } from '../../../utils/micromag/topology.ts';
import { copyTextSafe, formatCompactNumber, getMonoBadgeClass } from './formatters.ts';
import { ParameterFieldRow } from './ParameterFieldRow.tsx';
import { SvgPlotView } from './SvgPlotView.tsx';

export type Tier2TabId = 'plots' | 'topology' | 'skyrmion';

export interface Tier2WorkspaceProps {
    readonly store: CalculatorStore;
    readonly isOpen: boolean;
    readonly onToggleOpen: () => void;
    readonly activeTab: Tier2TabId;
    readonly onSelectTab: (tab: Tier2TabId) => void;
    readonly committedAstroid: SvgPlotDocument | null;
    readonly onCommitPlots: () => void;
    readonly onFocusSkyrmionSolver: () => void;
}

interface StaleBannerProps {
    readonly guard: StaleResultGuard<Record<string, unknown>>;
    readonly onRefresh: () => void;
    readonly busy?: boolean;
}

function StaleResultBanner({ guard, onRefresh, busy }: StaleBannerProps): JSX.Element | null {
    if (!guard.isStale.value) {
        return null;
    }
    const keys = guard.changedKeys.value;

    return (
        <div
            role="status"
            class="border-2 border-dashed border-accent rounded bg-background p-2.5 flex flex-wrap items-center justify-between gap-2"
        >
            <div class="space-y-1 min-w-0">
                <div class="text-xs font-bold text-foreground">
                    <span class="font-mono mr-1.5">[STALE RESULT]</span>
                    <Bi
                        en="Inputs changed since last Tier-2 calculation. Previous outputs remain visible until recomputed."
                        zh="输入参数自上次计算后已变更。重新执行前保留先前结果以供对照。"
                    />
                </div>
                <div class="flex flex-wrap items-center gap-1">
                    <span class="text-[11px] font-mono text-text-muted">
                        <Bi en="Changed keys:" zh="变更字段:" />
                    </span>
                    {keys.map((k) => (
                        <code
                            key={k}
                            class="font-mono text-[11px] px-1.5 py-0.5 border border-accent rounded text-accent"
                        >
                            {k}
                        </code>
                    ))}
                </div>
            </div>

            <button
                type="button"
                disabled={busy}
                onClick={onRefresh}
                class="bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold disabled:bg-background disabled:text-text-muted disabled:border-border disabled:border-dotted disabled:cursor-not-allowed shrink-0"
            >
                <Bi en="Recompute Now" zh="立即重新计算" />
            </button>
        </div>
    );
}

const INTERACTIVE_CANVAS_SIZE_PX = 280;

export function Tier2Workspace({
    store,
    isOpen,
    onToggleOpen,
    activeTab,
    onSelectTab,
    committedAstroid,
    onCommitPlots,
    onFocusSkyrmionSolver,
}: Tier2WorkspaceProps): JSX.Element {
    const [showAstroid, setShowAstroid] = useState(false);

    const [topoBusy, setTopoBusy] = useState(false);
    const [showQuiver, setShowQuiver] = useState(true);
    const [defocusSign, setDefocusSign] = useState<1 | -1>(1);
    const [copiedTopoMx3, setCopiedTopoMx3] = useState(false);

    const [copiedSkMx3, setCopiedSkMx3] = useState(false);

    const spinCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const ltemCanvasRef = useRef<HTMLCanvasElement | null>(null);

    const committedPlots = store.committedPlots.value;
    const committedTopo = store.committedTopology.value;
    const skWorker = store.skyrmionWorker;
    const skStatus = skWorker.status.value;
    const skResult = skWorker.result.value;
    const skBranch = skWorker.activeBranch.value;
    const skAdvisor = skWorker.activeMx3Advisor.value;
    const skGate = store.promotionReadiness.skyrmionSolver.value;
    const coreGate = store.promotionReadiness.coreStatics.value;
    const committedTopoParams = store.topologyStaleGuard.committedParams.value;
    const committedRtex =
        typeof committedTopoParams?.R_tex === 'number' &&
        Number.isFinite(committedTopoParams.R_tex) &&
        committedTopoParams.R_tex > 0
            ? committedTopoParams.R_tex
            : undefined;

    const anyStale =
        store.plotsStaleGuard.isStale.value ||
        store.topologyStaleGuard.isStale.value ||
        store.skyrmionStaleGuard.isStale.value;

    const handleCommitPlots = onCommitPlots;

    const handleCommitTopology = (): void => {
        setTopoBusy(true);
        void store
            .commitTier2TopologyAsync()
            .then(() => {
                setTopoBusy(false);
            })
            .catch(() => {
                setTopoBusy(false);
            });
    };

    const handleCommitSkyrmion = (): void => {
        void store.commitTier2SkyrmionAsync();
    };

    const applyTopologyQuickPreset = (preset: {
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

    // Paint 2D Spin-Texture & Zero-Tilt Fresnel L-TEM Canvases whenever open and committed grid changes
    useEffect(() => {
        if (!isOpen || activeTab !== 'topology') {
            return;
        }
        const grid = committedTopo?.sampledGrid;
        if (!grid || !grid.valid) {
            return;
        }
        const spinEl = spinCanvasRef.current;
        const ltemEl = ltemCanvasRef.current;
        if (spinEl) {
            paintSpinTextureCanvas(spinEl as unknown as CanvasElementLike, grid, {
                cssWidth: INTERACTIVE_CANVAS_SIZE_PX,
                cssHeight: INTERACTIVE_CANVAS_SIZE_PX,
                showQuiver,
            });
        }
        if (ltemEl) {
            paintFresnelLtemCanvas(ltemEl as unknown as CanvasElementLike, grid, {
                cssWidth: INTERACTIVE_CANVAS_SIZE_PX,
                cssHeight: INTERACTIVE_CANVAS_SIZE_PX,
                defocusSign,
                periodic: committedTopo.evaluation.discretization?.periodic ?? false,
                ...(committedRtex !== undefined
                    ? { characteristicLength_m: committedRtex }
                    : {}),
            });
        }
    }, [isOpen, activeTab, committedTopo, showQuiver, defocusSign, committedRtex]);

    return (
        <section
            id="v2-tier2-workspace"
            aria-labelledby="v2-tier2-heading"
            class="border border-border rounded bg-background min-w-0 scroll-mt-16"
        >
            {/* On-Demand Section Bar (Collapsed by Default on Initial Load) */}
            <div class="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-background">
                <div class="min-w-0 space-y-0.5">
                    <div class="flex flex-wrap items-center gap-2">
                        <span class="font-mono text-[11px] uppercase tracking-wider text-text-muted">
                            <Bi
                                en="Tier-2 Visual Solvers"
                                zh="第二层按需可视化与变分求解"
                            />
                        </span>
                        {skStatus === 'solving' && (
                            <span class={getMonoBadgeClass('accent')}>[SOLVING]</span>
                        )}
                        {anyStale && <span class={getMonoBadgeClass('warn')}>[STALE]</span>}
                    </div>
                    <h2 id="v2-tier2-heading" class="text-sm font-bold text-foreground m-0">
                        <Bi
                            en="1D Analytical Plots, 2D Spin / Fresnel L-TEM & Skyrmion Web Worker"
                            zh="一维解析图谱、二维自旋/L-TEM 衬度与斯格明子独立线程变分求解"
                        />
                    </h2>
                </div>

                <div class="flex flex-wrap items-center gap-2 shrink-0">
                    {!isOpen && (
                        <button
                            type="button"
                            onClick={onFocusSkyrmionSolver}
                            class="border border-border rounded bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-accent hover:text-accent"
                        >
                            <Bi en="Jump to Skyrmion Solver" zh="跳转斯格明子求解" />
                        </button>
                    )}
                    <button
                        type="button"
                        aria-expanded={isOpen ? 'true' : 'false'}
                        onClick={onToggleOpen}
                        class={
                            isOpen
                                ? 'border border-border rounded bg-background px-3 py-1 text-xs font-mono text-foreground hover:border-accent hover:text-accent'
                                : 'bg-accent text-background border border-accent rounded px-3 py-1 text-xs font-semibold'
                        }
                    >
                        {isOpen ? (
                            <Bi en="Collapse [-]" zh="收起工作区 [-]" />
                        ) : (
                            <Bi en="Open Visual Solvers [+]" zh="展开可视化工作区 [+]" />
                        )}
                    </button>
                </div>
            </div>

            {isOpen && (
                <div class="border-t border-border p-4 space-y-4">
                    {/* Sub-Module Tab Switcher */}
                    <div
                        role="tablist"
                        aria-label="Tier-2 Visual Solvers"
                        class="flex flex-wrap items-center gap-1.5 border-b border-border pb-3"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'plots' ? 'true' : 'false'}
                            onClick={() => onSelectTab('plots')}
                            class={
                                activeTab === 'plots'
                                    ? 'bg-accent text-background border border-accent rounded px-3 py-1.5 text-xs font-semibold'
                                    : 'border border-border rounded bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:border-accent hover:text-accent'
                            }
                        >
                            <Bi en="1D Analytical Plots" zh="一维解析图谱" />
                            {store.plotsStaleGuard.isStale.value && (
                                <span class="font-mono ml-1">[STALE]</span>
                            )}
                        </button>

                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'topology' ? 'true' : 'false'}
                            onClick={() => onSelectTab('topology')}
                            class={
                                activeTab === 'topology'
                                    ? 'bg-accent text-background border border-accent rounded px-3 py-1.5 text-xs font-semibold'
                                    : 'border border-border rounded bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:border-accent hover:text-accent'
                            }
                        >
                            <Bi en="2D Spin & Fresnel L-TEM" zh="二维自旋与 L-TEM" />
                            {store.topologyStaleGuard.isStale.value && (
                                <span class="font-mono ml-1">[STALE]</span>
                            )}
                        </button>

                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'skyrmion' ? 'true' : 'false'}
                            onClick={() => onSelectTab('skyrmion')}
                            class={
                                activeTab === 'skyrmion'
                                    ? 'bg-accent text-background border border-accent rounded px-3 py-1.5 text-xs font-semibold'
                                    : 'border border-border rounded bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:border-accent hover:text-accent'
                            }
                        >
                            <Bi en="Skyrmion Variational Worker" zh="斯格明子变分求解" />
                            {skStatus === 'solving' && (
                                <span class="font-mono ml-1">[SOLVING]</span>
                            )}
                            {store.skyrmionStaleGuard.isStale.value && skStatus !== 'solving' && (
                                <span class="font-mono ml-1">[STALE]</span>
                            )}
                        </button>
                    </div>

                    {/* TAB 1: 1D SVG Analytical Plots */}
                    {activeTab === 'plots' && (
                        <div class="space-y-3">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <div class="flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        disabled={!coreGate.ready}
                                        onClick={handleCommitPlots}
                                        class="bg-accent text-background border border-accent rounded px-3 py-1.5 text-xs font-semibold disabled:bg-background disabled:text-text-muted disabled:border-border disabled:border-dotted disabled:cursor-not-allowed"
                                    >
                                        <Bi
                                            en="Compute / Refresh 1D Plots"
                                            zh="计算 / 刷新一维解析图谱"
                                        />
                                    </button>

                                    <label class="inline-flex items-center gap-1.5 text-xs text-foreground cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={showAstroid}
                                            onChange={(e) =>
                                                setShowAstroid(
                                                    (e.currentTarget as HTMLInputElement).checked,
                                                )
                                            }
                                            class="accent-accent"
                                        />
                                        <Bi
                                            en="Include 2D Stoner-Wohlfarth Astroid"
                                            zh="包含二维 Stoner-Wohlfarth 星形线"
                                        />
                                    </label>
                                </div>

                                <span class="text-xs text-text-muted">
                                    <Bi
                                        en="Declarative SVG rendering + standalone .svg export"
                                        zh="声明式 SVG 渲染，支持独立出版级 .svg 导出"
                                    />
                                </span>
                            </div>

                            <StaleResultBanner
                                guard={store.plotsStaleGuard}
                                onRefresh={handleCommitPlots}
                            />

                            {committedPlots === null ? (
                                <div class="border border-dashed border-border rounded p-6 text-center text-xs text-text-muted">
                                    <Bi
                                        en="Click 'Compute / Refresh 1D Plots' to render Walker domain-wall discretization, Kittel FMR dispersion, Stoner-Wohlfarth switching, and Callen-Callen thermal scaling."
                                        zh="点击“计算 / 刷新一维解析图谱”以绘制 Walker 畴壁网格采样、Kittel 铁磁共振色散、Stoner-Wohlfarth 翻转场及 Callen-Callen 热标度曲线。"
                                    />
                                </div>
                            ) : (
                                <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                    <SvgPlotView
                                        doc={committedPlots.domainWall}
                                        filenameBase="walker_domain_wall_profile"
                                    />
                                    <SvgPlotView
                                        doc={committedPlots.kittelFmr}
                                        filenameBase="kittel_fmr_dispersion"
                                    />
                                    <SvgPlotView
                                        doc={committedPlots.stonerWohlfarth}
                                        filenameBase="stoner_wohlfarth_switching"
                                    />
                                    {showAstroid && committedAstroid !== null && (
                                        <SvgPlotView
                                            doc={committedAstroid}
                                            filenameBase="stoner_wohlfarth_astroid_2d"
                                        />
                                    )}
                                    <SvgPlotView
                                        doc={committedPlots.callenCallen}
                                        filenameBase="callen_callen_thermal_scaling"
                                    />
                                </div>
                            )}
                        </div>
                    )}

                    {/* TAB 2: 2D Topological Spin-Texture & Zero-Tilt Fresnel L-TEM */}
                    {activeTab === 'topology' && (
                        <div class="space-y-3">
                            <div class="flex flex-wrap items-center gap-1.5">
                                <span class="text-xs font-semibold text-text-muted mr-1">
                                    <Bi en="Quick Templates:" zh="拓扑模板:" />
                                </span>
                                {(
                                    [
                                        [
                                            'Neel Skyrmion',
                                            'Neel 斯格明子',
                                            {
                                                polarity: -1 as const,
                                                m: 1,
                                                helicityDeg: 0,
                                                windingMode: 'multi-pi' as const,
                                                k: 1,
                                                bimeron: false,
                                            },
                                        ],
                                        [
                                            'Bloch Skyrmion',
                                            'Bloch 斯格明子',
                                            {
                                                polarity: -1 as const,
                                                m: 1,
                                                helicityDeg: 90,
                                                windingMode: 'multi-pi' as const,
                                                k: 1,
                                                bimeron: false,
                                            },
                                        ],
                                        [
                                            'Antiskyrmion (m=-1)',
                                            '反斯格明子 (m=-1)',
                                            {
                                                polarity: -1 as const,
                                                m: -1,
                                                helicityDeg: 0,
                                                windingMode: 'multi-pi' as const,
                                                k: 1,
                                                bimeron: false,
                                            },
                                        ],
                                        [
                                            'Skyrmionium (k=2)',
                                            '斯格明子偶素 (k=2)',
                                            {
                                                polarity: -1 as const,
                                                m: 1,
                                                helicityDeg: 90,
                                                windingMode: 'multi-pi' as const,
                                                k: 2,
                                                bimeron: false,
                                            },
                                        ],
                                        [
                                            'Meron (pi/2)',
                                            '半子 Meron (pi/2)',
                                            {
                                                polarity: -1 as const,
                                                m: 1,
                                                helicityDeg: 90,
                                                windingMode: 'meron' as const,
                                                k: 1,
                                                bimeron: false,
                                            },
                                        ],
                                        [
                                            'In-Plane Bimeron',
                                            '面内双半子 Bimeron',
                                            {
                                                polarity: -1 as const,
                                                m: 1,
                                                helicityDeg: 0,
                                                windingMode: 'multi-pi' as const,
                                                k: 1,
                                                bimeron: true,
                                            },
                                        ],
                                    ] as const
                                ).map(([enL, zhL, preset]) => (
                                    <button
                                        key={enL}
                                        type="button"
                                        onClick={() => applyTopologyQuickPreset(preset)}
                                        class="border border-border rounded bg-background px-2 py-0.5 text-[11px] font-mono text-foreground hover:border-accent hover:text-accent"
                                    >
                                        <Bi en={enL} zh={zhL} />
                                    </button>
                                ))}
                            </div>

                            <div class="flex flex-wrap items-center gap-2 border border-border rounded p-2 text-xs">
                                <select
                                    aria-label="2D Texture Core Polarity"
                                    value={String(store.topologyPolarity.value)}
                                    onChange={(e) => {
                                        store.topologyPolarity.value =
                                            (e.currentTarget as HTMLSelectElement).value === '1'
                                                ? 1
                                                : -1;
                                    }}
                                    class="border border-border rounded bg-background px-2 py-1 text-xs font-mono text-foreground"
                                >
                                    <option value="-1">Core p = -1 (-z)</option>
                                    <option value="1">Core p = +1 (+z)</option>
                                </select>

                                <select
                                    aria-label="2D Radial Winding Mode"
                                    value={store.topologyWindingMode.value}
                                    onChange={(e) => {
                                        store.topologyWindingMode.value = (
                                            e.currentTarget as HTMLSelectElement
                                        ).value as TopologyWindingMode;
                                    }}
                                    class="border border-border rounded bg-background px-2 py-1 text-xs font-mono text-foreground"
                                >
                                    <option value="multi-pi">Winding: k*pi</option>
                                    <option value="meron">Winding: Meron (pi/2)</option>
                                </select>

                                {store.topologyWindingMode.value === 'multi-pi' && (
                                    <select
                                        aria-label="Multi-pi Winding Integer k"
                                        value={String(store.topologyRadialWindingK.value)}
                                        onChange={(e) => {
                                            store.topologyRadialWindingK.value = Number(
                                                (e.currentTarget as HTMLSelectElement).value,
                                            );
                                        }}
                                        class="border border-border rounded bg-background px-2 py-1 text-xs font-mono text-foreground"
                                    >
                                        <option value="1">k = 1 (Skyrmion)</option>
                                        <option value="2">k = 2 (Skyrmionium)</option>
                                        <option value="3">k = 3 (Target)</option>
                                    </select>
                                )}

                                <label class="inline-flex items-center gap-1 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={store.topologyInPlaneBimeron.value}
                                        onChange={(e) => {
                                            store.topologyInPlaneBimeron.value = (
                                                e.currentTarget as HTMLInputElement
                                            ).checked;
                                        }}
                                        class="accent-accent"
                                    />
                                    <Bi en="SO(3) In-Plane Bimeron" zh="面内旋转双半子" />
                                </label>

                                <label class="inline-flex items-center gap-1 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={store.topologyPeriodic.value}
                                        onChange={(e) => {
                                            store.topologyPeriodic.value = (
                                                e.currentTarget as HTMLInputElement
                                            ).checked;
                                        }}
                                        class="accent-accent"
                                    />
                                    <Bi en="Periodic Boundary Q_BL" zh="周期性边界 Q_BL" />
                                </label>
                            </div>

                            <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                                <ParameterFieldRow store={store} fieldKey="m" />
                                <ParameterFieldRow store={store} fieldKey="helicity_deg" />
                                <ParameterFieldRow store={store} fieldKey="R_tex" />
                                <ParameterFieldRow store={store} fieldKey="topo_Nx" />
                                <ParameterFieldRow store={store} fieldKey="topo_Ny" />
                                <ParameterFieldRow
                                    store={store}
                                    fieldKey="topo_Lx"
                                    compactUnitStatic
                                />
                                <ParameterFieldRow
                                    store={store}
                                    fieldKey="topo_Ly"
                                    compactUnitStatic
                                />
                            </div>

                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <div class="flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        disabled={topoBusy}
                                        onClick={handleCommitTopology}
                                        class="bg-accent text-background border border-accent rounded px-3 py-1.5 text-xs font-semibold disabled:bg-background disabled:text-text-muted disabled:border-border disabled:border-dotted disabled:cursor-not-allowed"
                                    >
                                        {topoBusy ? (
                                            <Bi
                                                en="Sampling 2D Grid..."
                                                zh="正在采样二维自旋场..."
                                            />
                                        ) : (
                                            <Bi
                                                en="Evaluate 2D Spin-Texture & Fresnel L-TEM"
                                                zh="计算二维自旋织构与 Fresnel L-TEM"
                                            />
                                        )}
                                    </button>

                                    <label class="inline-flex items-center gap-1.5 text-xs text-foreground cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={showQuiver}
                                            onChange={(e) =>
                                                setShowQuiver(
                                                    (e.currentTarget as HTMLInputElement).checked,
                                                )
                                            }
                                            class="accent-accent"
                                        />
                                        <Bi en="Show Quiver Vectors" zh="叠加面内箭头场" />
                                    </label>

                                    <div
                                        role="group"
                                        aria-label="L-TEM Defocus Sign"
                                        class="inline-flex border border-border rounded overflow-hidden"
                                    >
                                        <button
                                            type="button"
                                            onClick={() => setDefocusSign(1)}
                                            class={
                                                defocusSign === 1
                                                    ? 'bg-accent text-background px-2 py-1 text-xs font-mono font-semibold'
                                                    : 'bg-background text-foreground px-2 py-1 text-xs font-mono hover:text-accent'
                                            }
                                        >
                                            <Bi en="Defocus +1 (Over)" zh="过焦 +1" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setDefocusSign(-1)}
                                            class={
                                                defocusSign === -1
                                                    ? 'bg-accent text-background px-2 py-1 text-xs font-mono font-semibold border-l border-border'
                                                    : 'bg-background text-foreground px-2 py-1 text-xs font-mono border-l border-border hover:text-accent'
                                            }
                                        >
                                            <Bi en="Defocus -1 (Under)" zh="欠焦 -1" />
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <StaleResultBanner
                                guard={store.topologyStaleGuard}
                                onRefresh={handleCommitTopology}
                                busy={topoBusy}
                            />

                            {committedTopo?.gridClamp?.wasClamped &&
                                committedTopo.gridClamp.clampNotice && (
                                    <div class="border border-dashed border-accent rounded p-2 text-xs text-foreground">
                                        <span class="font-mono font-bold mr-1">[GRID CLAMP]</span>
                                        <Bi text={committedTopo.gridClamp.clampNotice} />
                                    </div>
                                )}

                            {committedTopo === null ? (
                                <div class="border border-dashed border-border rounded p-6 text-center text-xs text-text-muted">
                                    <Bi
                                        en="Click 'Evaluate 2D Spin-Texture & Fresnel L-TEM' to sample the analytical S^2 spin field, compute Berg-Luscher solid-angle charge Q_BL, and simulate normal-incidence Lorentz TEM contrast."
                                        zh="点击“计算二维自旋织构与 Fresnel L-TEM”以采样二维自旋场、积分离散 Berg-Luscher 拓扑荷 Q_BL 并模拟零倾角洛伦兹电镜离焦衬度。"
                                    />
                                </div>
                            ) : (
                                <div class="space-y-3">
                                    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                                        <div class="border border-border rounded bg-background p-3 space-y-2 flex flex-col items-center min-w-0">
                                            <div class="w-full flex items-center justify-between gap-2 text-xs font-bold">
                                                <span>
                                                    <Bi
                                                        en="2D Spin Texture (HSL Azimuth + m_z)"
                                                        zh="二维实空间自旋分布 (HSL 方位角 + m_z)"
                                                    />
                                                </span>
                                                <span class="font-mono tabular-nums text-[11px] text-text-muted">
                                                    {committedTopo.sampledGrid?.Nx ?? 0} x{' '}
                                                    {committedTopo.sampledGrid?.Ny ?? 0}
                                                </span>
                                            </div>
                                            <div class="max-w-full overflow-x-auto flex justify-center">
                                                <canvas
                                                    ref={spinCanvasRef}
                                                    width={INTERACTIVE_CANVAS_SIZE_PX}
                                                    height={INTERACTIVE_CANVAS_SIZE_PX}
                                                    aria-label="2D Spin Texture Canvas"
                                                    class="border border-border rounded block max-w-full h-auto"
                                                />
                                            </div>
                                        </div>

                                        <div class="border border-border rounded bg-background p-3 space-y-2 flex flex-col items-center min-w-0">
                                            <div class="w-full flex items-center justify-between gap-2 text-xs font-bold">
                                                <span>
                                                    <Bi
                                                        en="Zero-Tilt Fresnel L-TEM Contrast"
                                                        zh="零倾角 Fresnel L-TEM 离焦磁衬度"
                                                    />
                                                </span>
                                                {committedTopo.evaluation.ltem && (
                                                    <span
                                                        class={getMonoBadgeClass(
                                                            committedTopo.evaluation.ltem
                                                                .visibility === 'visible'
                                                                ? 'ok'
                                                                : committedTopo.evaluation.ltem
                                                                        .visibility ===
                                                                    'partially-visible'
                                                                  ? 'warn'
                                                                  : 'muted',
                                                        )}
                                                    >
                                                        [
                                                        {committedTopo.evaluation.ltem.visibility.toUpperCase()}
                                                        ]
                                                    </span>
                                                )}
                                            </div>
                                            <div class="max-w-full overflow-x-auto flex justify-center">
                                                <canvas
                                                    ref={ltemCanvasRef}
                                                    width={INTERACTIVE_CANVAS_SIZE_PX}
                                                    height={INTERACTIVE_CANVAS_SIZE_PX}
                                                    aria-label="Simulated Zero-Tilt Fresnel L-TEM Canvas"
                                                    class="border border-border rounded block max-w-full h-auto"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                                        <div class="border border-border rounded p-3 space-y-1.5">
                                            <div class="flex flex-wrap items-center justify-between gap-1">
                                                <strong class="font-bold">
                                                    <Bi
                                                        en="Pontryagin Q vs Discrete Berg-Luscher Q_BL"
                                                        zh="连续拓扑荷 Q 与离散格点 Berg-Luscher Q_BL"
                                                    />
                                                </strong>
                                                <span class={getMonoBadgeClass('accent')}>
                                                    {committedTopo.evaluation.textureKind ??
                                                        'unknown'}
                                                </span>
                                            </div>
                                            <div class="grid grid-cols-2 gap-2 font-mono tabular-nums">
                                                <div>
                                                    Analytical Q ={' '}
                                                    <strong>
                                                        {committedTopo.evaluation.analytical.Q
                                                            .value !== null
                                                            ? formatCompactNumber(
                                                                  committedTopo.evaluation
                                                                      .analytical.Q.value,
                                                                  5,
                                                              )
                                                            : 'N/A'}
                                                    </strong>
                                                </div>
                                                <div>
                                                    Lattice Q_BL ={' '}
                                                    <strong>
                                                        {committedTopo.evaluation.discretization
                                                            ?.Q_BL.value !== null &&
                                                        committedTopo.evaluation.discretization
                                                            ?.Q_BL.value !== undefined
                                                            ? formatCompactNumber(
                                                                  committedTopo.evaluation
                                                                      .discretization.Q_BL.value,
                                                                  5,
                                                              )
                                                            : 'N/A'}
                                                    </strong>
                                                </div>
                                                <div>
                                                    |Q_BL - Q| ={' '}
                                                    {committedTopo.evaluation.discretization
                                                        ?.absError.value !== null &&
                                                    committedTopo.evaluation.discretization
                                                        ?.absError.value !== undefined
                                                        ? formatCompactNumber(
                                                              committedTopo.evaluation
                                                                  .discretization.absError.value,
                                                              3,
                                                          )
                                                        : 'N/A'}
                                                </div>
                                                <div>
                                                    Max bond angle ={' '}
                                                    {committedTopo.evaluation.discretization
                                                        ?.maxNeighborAngleDeg.value !== null &&
                                                    committedTopo.evaluation.discretization
                                                        ?.maxNeighborAngleDeg.value !== undefined
                                                        ? `${committedTopo.evaluation.discretization.maxNeighborAngleDeg.value.toFixed(1)} deg`
                                                        : 'N/A'}
                                                </div>
                                            </div>
                                            {committedTopo.evaluation.discretization && (
                                                <div class="text-[11px] text-text-muted">
                                                    [
                                                    {
                                                        committedTopo.evaluation.discretization
                                                            .health
                                                    }
                                                    ] (
                                                    {
                                                        committedTopo.evaluation.discretization
                                                            .exceptionalTriangleCount
                                                    }{' '}
                                                    exceptional triangles):{' '}
                                                    {
                                                        committedTopo.evaluation.discretization
                                                            .diagnosticsNote
                                                    }
                                                </div>
                                            )}
                                        </div>

                                        <div class="border border-border rounded p-3 space-y-1.5">
                                            <strong class="font-bold block">
                                                <Bi
                                                    en="Normal-Incidence Fresnel L-TEM Verdict"
                                                    zh="正入射 Fresnel L-TEM 洛伦兹磁衬度判据"
                                                />
                                            </strong>
                                            {committedTopo.evaluation.ltem && (
                                                <>
                                                    <div class="font-mono tabular-nums text-[11px] text-foreground">
                                                        Pattern:{' '}
                                                        {committedTopo.evaluation.ltem.pattern} |
                                                        Tilt required:{' '}
                                                        {String(
                                                            committedTopo.evaluation.ltem
                                                                .requiresSampleTilt,
                                                        )}{' '}
                                                        | Lobes:{' '}
                                                        {
                                                            committedTopo.evaluation.ltem
                                                                .azimuthalLobeCount
                                                        }{' '}
                                                        | Rings:{' '}
                                                        {
                                                            committedTopo.evaluation.ltem
                                                                .radialRingCount
                                                        }
                                                    </div>
                                                    <div class="text-[11px] text-text-muted">
                                                        {
                                                            committedTopo.evaluation.ltem
                                                                .curlMechanismSummary
                                                        }
                                                    </div>
                                                </>
                                            )}
                                        </div>
                                    </div>

                                    {committedTopo.evaluation.mx3Hint && (
                                        <div class="border border-border rounded p-3 space-y-1.5 text-xs">
                                            <div class="flex flex-wrap items-center justify-between gap-2">
                                                <strong class="font-bold">
                                                    <Bi
                                                        en="MuMax3 Spin-Texture Initialization Recipe"
                                                        zh="MuMax3 初始磁化织构脚本片段"
                                                    />
                                                </strong>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const snippet =
                                                            committedTopo.evaluation.mx3Hint!
                                                                .nativeSnippet ??
                                                            committedTopo.evaluation.mx3Hint!
                                                                .coordinateRecipeSnippet;
                                                        void copyTextSafe(snippet).then((ok) => {
                                                            if (ok) {
                                                                setCopiedTopoMx3(true);
                                                                setTimeout(
                                                                    () => setCopiedTopoMx3(false),
                                                                    1200,
                                                                );
                                                            }
                                                        });
                                                    }}
                                                    class="border border-border rounded px-2 py-0.5 text-[11px] font-mono text-foreground hover:border-accent hover:text-accent"
                                                >
                                                    {copiedTopoMx3 ? (
                                                        <Bi en="Copied" zh="已复制" />
                                                    ) : (
                                                        <Bi
                                                            en="Copy Snippet"
                                                            zh="复制初始化代码"
                                                        />
                                                    )}
                                                </button>
                                            </div>
                                            {committedTopo.evaluation.mx3Hint.nativeSnippet && (
                                                <div class="font-mono text-[11px] text-accent">
                                                    Stock MuMax3:{' '}
                                                    <code>
                                                        {
                                                            committedTopo.evaluation.mx3Hint
                                                                .nativeSnippet
                                                        }
                                                    </code>
                                                </div>
                                            )}
                                            <pre class="m-0 p-2 border border-border rounded bg-background text-[11px] font-mono overflow-x-auto max-h-36 overflow-y-auto">
                                                <code>
                                                    {
                                                        committedTopo.evaluation.mx3Hint
                                                            .coordinateRecipeSnippet
                                                    }
                                                </code>
                                            </pre>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* TAB 3: Skyrmion Variational Web Worker Solver */}
                    {activeTab === 'skyrmion' && (
                        <div class="space-y-3">
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <ParameterFieldRow store={store} fieldKey="B_z" />
                                <ParameterFieldRow store={store} fieldKey="t" />

                                <div class="space-y-1 min-w-0">
                                    <span class="text-xs text-text-muted block">
                                        <Bi en="Core Polarity & Helicity" zh="核极性与螺旋度" />
                                    </span>
                                    <div class="flex flex-wrap items-center gap-1.5">
                                        <select
                                            aria-label="Skyrmion Core Polarity"
                                            value={String(store.skyrmionPolarity.value)}
                                            onChange={(e) => {
                                                store.skyrmionPolarity.value =
                                                    (e.currentTarget as HTMLSelectElement).value ===
                                                    '1'
                                                        ? 1
                                                        : -1;
                                            }}
                                            class="border border-border rounded bg-background px-2 py-1.5 text-xs font-mono text-foreground"
                                        >
                                            <option value="-1">p = -1 (-z)</option>
                                            <option value="1">p = +1 (+z)</option>
                                        </select>

                                        <select
                                            aria-label="Skyrmion Helicity Optimization Mode"
                                            value={store.skyrmionHelicityMode.value}
                                            onChange={(e) => {
                                                store.skyrmionHelicityMode.value = (
                                                    e.currentTarget as HTMLSelectElement
                                                ).value as HelicityMode;
                                            }}
                                            class="border border-border rounded bg-background px-2 py-1.5 text-xs font-mono text-foreground"
                                        >
                                            <option value="neel">Neel</option>
                                            <option value="bloch">Bloch</option>
                                            <option value="free">Free gamma_h</option>
                                        </select>
                                    </div>
                                </div>

                                <div class="space-y-1 min-w-0">
                                    <span class="text-xs text-text-muted block">
                                        <Bi en="Energy Landscape Unit" zh="能量纵轴单位" />
                                    </span>
                                    <select
                                        aria-label="Skyrmion Energy Plot Unit"
                                        value={store.skyrmionEnergyPlotUnit.value}
                                        onChange={(e) => {
                                            store.skyrmionEnergyPlotUnit.value = (
                                                e.currentTarget as HTMLSelectElement
                                            ).value as SkyrmionEnergyPlotUnit;
                                        }}
                                        class="w-full border border-border rounded bg-background px-2 py-1.5 text-xs font-mono text-foreground"
                                    >
                                        <option value="kBT300">k_B * T_300 (Thermal)</option>
                                        <option value="dimless-tA">E / (t * A_ex) (Reduced)</option>
                                        <option value="J">Joules [J] (SI)</option>
                                    </select>
                                </div>
                            </div>

                            {!skGate.ready && skGate.prompt && (
                                <div class="border-2 border-foreground rounded p-2.5 text-xs">
                                    <span class="font-mono font-bold mr-1">[GATE]</span>
                                    <Bi text={skGate.prompt} />
                                </div>
                            )}

                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <div class="flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        disabled={!skGate.ready || skStatus === 'solving'}
                                        onClick={handleCommitSkyrmion}
                                        class="bg-accent text-background border border-accent rounded px-3 py-1.5 text-xs font-semibold disabled:bg-background disabled:text-text-muted disabled:border-border disabled:border-dotted disabled:cursor-not-allowed"
                                    >
                                        {skStatus === 'solving' ? (
                                            <Bi
                                                en="Solving in Web Worker..."
                                                zh="正在 Web Worker 中求解..."
                                            />
                                        ) : (
                                            <Bi
                                                en="Run Skyrmion Variational Solver"
                                                zh="运行有限厚度斯格明子变分求解"
                                            />
                                        )}
                                    </button>

                                    <button
                                        type="button"
                                        disabled={skStatus !== 'solving'}
                                        onClick={() => store.cancelSkyrmionSolve()}
                                        class="border border-foreground rounded bg-background px-2.5 py-1.5 text-xs font-mono font-bold text-foreground hover:border-accent hover:text-accent disabled:text-text-muted disabled:border-border disabled:border-dotted disabled:cursor-not-allowed"
                                    >
                                        <Bi en="Cancel Solve" zh="中断求解" />
                                    </button>

                                    <span
                                        class={getMonoBadgeClass(
                                            skStatus === 'ready'
                                                ? 'ok'
                                                : skStatus === 'solving'
                                                  ? 'accent'
                                                  : skStatus === 'error'
                                                    ? 'fail'
                                                    : 'muted',
                                        )}
                                    >
                                        [WORKER: {skStatus.toUpperCase()}]
                                    </span>
                                </div>

                                {skWorker.errorMessage.value && (
                                    <span class="font-mono text-xs text-foreground">
                                        [ERR] {skWorker.errorMessage.value}
                                    </span>
                                )}
                            </div>

                            <StaleResultBanner
                                guard={store.skyrmionStaleGuard}
                                onRefresh={handleCommitSkyrmion}
                                busy={skStatus === 'solving'}
                            />

                            {skResult !== null && (
                                <div class="border border-border rounded p-2.5 space-y-2">
                                    <div class="flex flex-wrap items-center justify-between gap-2">
                                        <div class="flex flex-wrap items-center gap-2">
                                            <span class={getMonoBadgeClass('accent')}>
                                                Status: {skResult.status}
                                            </span>
                                            <span class="text-xs font-semibold">
                                                <Bi
                                                    en={`Equilibrium Branches (${skResult.minima.length}):`}
                                                    zh={`收敛平衡态分支 (${skResult.minima.length}):`}
                                                />
                                            </span>
                                        </div>

                                        <div class="flex flex-wrap items-center gap-1.5">
                                            {skResult.minima.map((br, idx) => {
                                                const isSelected =
                                                    skWorker.selectedBranchIndex.value === idx;
                                                return (
                                                    <button
                                                        key={`${br.branchKind}-${idx}`}
                                                        type="button"
                                                        onClick={() =>
                                                            store.selectSkyrmionBranch(idx)
                                                        }
                                                        class={
                                                            isSelected
                                                                ? 'bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-mono tabular-nums font-semibold'
                                                                : 'border border-border rounded bg-background px-2.5 py-1 text-xs font-mono tabular-nums text-foreground hover:border-accent hover:text-accent'
                                                        }
                                                    >
                                                        #{idx + 1} {br.branchKind}: R_Sk=
                                                        {formatCompactNumber(br.R_Sk * 1e9, 4)} nm (
                                                        {formatCompactNumber(
                                                            br.energy.totalKBT300,
                                                            3,
                                                        )}{' '}
                                                        k_B*T)
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {skResult.barriers.length > 0 && (
                                        <div class="text-[11px] font-mono tabular-nums text-text-muted border-t border-border pt-1.5">
                                            {skResult.barriers.map((bar, bi) => (
                                                <div key={bi}>
                                                    Barrier #{bi + 1}: R_b ={' '}
                                                    {formatCompactNumber(bar.R_barrier * 1e9, 4)} nm
                                                    | dE(small-&gt;large) ={' '}
                                                    {formatCompactNumber(
                                                        bar.deltaESmallToLargeKBT300,
                                                        4,
                                                    )}{' '}
                                                    k_B*T_300 | dE(large-&gt;small) ={' '}
                                                    {formatCompactNumber(
                                                        bar.deltaELargeToSmallKBT300,
                                                        4,
                                                    )}{' '}
                                                    k_B*T_300
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {skResult.warnings.length > 0 && (
                                        <div class="flex flex-wrap items-center gap-1 pt-1">
                                            {skResult.warnings.map((wCode) => (
                                                <span
                                                    key={wCode}
                                                    class={getMonoBadgeClass('warn')}
                                                >
                                                    [{wCode}]
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                <SvgPlotView
                                    doc={store.skyrmionEnergyPlot.value}
                                    filenameBase="skyrmion_variational_energy_ER"
                                />
                                <SvgPlotView
                                    doc={store.skyrmionRadialPlot.value}
                                    filenameBase="skyrmion_radial_spin_profile"
                                />
                            </div>

                            {skBranch !== null && (
                                <div class="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                                    <div class="border border-border rounded p-3 space-y-1.5">
                                        <strong class="font-bold block">
                                            <Bi
                                                en={`Active Branch (${skBranch.branchKind}) Parameters & Energy`}
                                                zh={`当前分支 (${skBranch.branchKind}) 平衡几何与能量分解`}
                                            />
                                        </strong>
                                        <div class="grid grid-cols-2 gap-1.5 font-mono tabular-nums text-[11px]">
                                            <div>
                                                R_Sk = {formatCompactNumber(skBranch.R_Sk * 1e9, 4)}{' '}
                                                nm
                                            </div>
                                            <div>
                                                w = {formatCompactNumber(skBranch.w * 1e9, 4)} nm
                                            </div>
                                            <div>
                                                gamma_h ={' '}
                                                {((skBranch.gamma_h * 180) / Math.PI).toFixed(1)}{' '}
                                                deg
                                            </div>
                                            <div>
                                                R_Sk / w ={' '}
                                                {formatCompactNumber(skBranch.aspectRatioRW, 3)}
                                            </div>
                                            <div>
                                                E_tot ={' '}
                                                {formatCompactNumber(
                                                    skBranch.energy.totalKBT300,
                                                    4,
                                                )}{' '}
                                                k_B*T_300
                                            </div>
                                            <div>
                                                E/(t*A) ={' '}
                                                {formatCompactNumber(
                                                    skBranch.energy.totalDimless,
                                                    4,
                                                )}
                                            </div>
                                            <div>
                                                E_ex/(t*A) ={' '}
                                                {formatCompactNumber(skBranch.energy.exchange, 4)}
                                            </div>
                                            <div>
                                                E_DMI/(t*A) ={' '}
                                                {formatCompactNumber(skBranch.energy.dmi, 4)}
                                            </div>
                                            <div>
                                                E_anis/(t*A) ={' '}
                                                {formatCompactNumber(
                                                    skBranch.energy.anisotropy,
                                                    4,
                                                )}
                                            </div>
                                            <div>
                                                E_Z/(t*A) ={' '}
                                                {formatCompactNumber(skBranch.energy.zeeman, 4)}
                                            </div>
                                            <div>
                                                E_demag/(t*A) ={' '}
                                                {formatCompactNumber(
                                                    skBranch.energy.magnetostatic,
                                                    4,
                                                )}
                                            </div>
                                            <div>
                                                Parseval F0 ={' '}
                                                {formatCompactNumber(skBranch.parsevalErrorF0, 2)}
                                            </div>
                                        </div>
                                    </div>

                                    {skAdvisor !== null && (
                                        <div class="border border-border rounded p-3 space-y-2">
                                            <div class="flex flex-wrap items-center justify-between gap-2">
                                                <strong class="font-bold">
                                                    <Bi
                                                        en="Branch MuMax3 Grid & Init Advisor"
                                                        zh="分支专属 MuMax3 网格与初始化建议"
                                                    />
                                                </strong>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        store.applyGuidedMeshValues({
                                                            Nx: skAdvisor.nx,
                                                            Ny: skAdvisor.ny,
                                                            Nz: skAdvisor.nz,
                                                            dx: skAdvisor.dxRecommended,
                                                            dy: skAdvisor.dxRecommended,
                                                            dz: skAdvisor.dz,
                                                        })
                                                    }
                                                    class="bg-accent text-background border border-accent rounded px-2.5 py-1 text-[11px] font-semibold"
                                                >
                                                    <Bi
                                                        en="Apply Branch Mesh"
                                                        zh="应用此分支推荐网格"
                                                    />
                                                </button>
                                            </div>

                                            <div class="font-mono tabular-nums text-[11px] text-text-muted">
                                                Grid: {skAdvisor.nx} x {skAdvisor.ny} x{' '}
                                                {skAdvisor.nz} | dx ={' '}
                                                {formatCompactNumber(
                                                    skAdvisor.dxRecommended * 1e9,
                                                    3,
                                                )}{' '}
                                                nm (max{' '}
                                                {formatCompactNumber(skAdvisor.dxMax * 1e9, 3)} nm)
                                                | L_box ={' '}
                                                {formatCompactNumber(skAdvisor.L_box * 1e9, 3)} nm
                                            </div>

                                            <div class="flex items-center justify-between gap-2 border border-border rounded p-2 font-mono text-[11px]">
                                                <code class="truncate">
                                                    {skAdvisor.initSnippet}
                                                </code>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        void copyTextSafe(
                                                            skAdvisor.initSnippet,
                                                        ).then((ok) => {
                                                            if (ok) {
                                                                setCopiedSkMx3(true);
                                                                setTimeout(
                                                                    () => setCopiedSkMx3(false),
                                                                    1200,
                                                                );
                                                            }
                                                        });
                                                    }}
                                                    class="border border-border rounded px-2 py-0.5 text-[10px] shrink-0 hover:border-accent hover:text-accent"
                                                >
                                                    {copiedSkMx3 ? (
                                                        <Bi en="Copied" zh="已复制" />
                                                    ) : (
                                                        <Bi en="Copy" zh="复制" />
                                                    )}
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}
        </section>
    );
}
