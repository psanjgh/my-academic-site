import '@preact/signals';
import type { JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import {
    Bi,
    buildStonerWohlfarthAstroidPlot,
    createCalculatorStore,
    mountBrowserRuntime,
    type SvgPlotDocument,
} from '../../../utils/calculator/index.ts';
import { getMonoBadgeClass, type DisclosureMode } from './formatters.ts';
import { InspectorToolbar } from './InspectorToolbar.tsx';
import { LiveTelemetryInspector } from './LiveTelemetryInspector.tsx';
import type { MaterialsExplorerDrawerProps } from './MaterialsExplorerDrawer.tsx';
import { ParameterRail } from './ParameterRail.tsx';
import type { SecondaryToolsDeckProps } from './SecondaryToolsDeck.tsx';
import type { Tier2TabId, Tier2WorkspaceProps } from './Tier2Workspace.tsx';

/**
 * Prototype V2: Split-Pane Live Inspector (`src/components/calculator/v2/SplitPaneInspectorApp.tsx`).
 *
 * Stage 3B-R2 3-Level Progressive Disclosure & Lean Bundle Architecture:
 * - Level 0 (Default Basic, Synchronous): Calm dual-pane inspector with wide numeric + inline unit
 *   controls on the left and 3-tier tabular-nums characteristic scales + concise mesh status on the right,
 *   both comfortably above the 1440x900 fold.
 * - Level 1 (Advanced / Collapsible Drawers): DMI convention, custom g, 3D prism, detailed
 *   mesh diagnostics, plot peek, and lazy-loaded permalink/A-B snapshot/multi-format export dock.
 * - Level 2 (On-Demand Lazy Modules, Closed on Load): Lazy 33-preset Materials Explorer (`Escape`-dismissible),
 *   lazy Tier-2 1D/2D/Skyrmion Worker workspace, and lazy 6-engine Specialized Lab deck.
 */
export function SplitPaneInspectorApp(): JSX.Element {
    const store = useMemo(() => createCalculatorStore(), []);
    const [disclosureMode, setDisclosureMode] = useState<DisclosureMode>('basic');
    const [isExplorerOpen, setIsExplorerOpen] = useState(false);
    const [isTier2Open, setIsTier2Open] = useState(false);
    const [isLabDeckOpen, setIsLabDeckOpen] = useState(false);
    const [activeTier2Tab, setActiveTier2Tab] = useState<Tier2TabId>('plots');
    const [committedAstroid, setCommittedAstroid] = useState<SvgPlotDocument | null>(null);

    const [ExplorerComp, setExplorerComp] = useState<
        ((props: MaterialsExplorerDrawerProps) => JSX.Element | null) | null
    >(null);
    const [Tier2Comp, setTier2Comp] = useState<
        ((props: Tier2WorkspaceProps) => JSX.Element) | null
    >(null);
    const [LabDeckComp, setLabDeckComp] = useState<
        ((props: SecondaryToolsDeckProps) => JSX.Element) | null
    >(null);

    const prefetchExplorer = (): void => {
        if (ExplorerComp !== null) return;
        void import('./MaterialsExplorerDrawer.tsx').then((mod) => {
            setExplorerComp(() => mod.MaterialsExplorerDrawer);
        });
    };

    const prefetchTier2 = (): void => {
        if (Tier2Comp !== null) return;
        void import('./Tier2Workspace.tsx').then((mod) => {
            setTier2Comp(() => mod.Tier2Workspace);
        });
    };

    const prefetchLabDeck = (): void => {
        if (LabDeckComp !== null) return;
        void import('./SecondaryToolsDeck.tsx').then((mod) => {
            setLabDeckComp(() => mod.SecondaryToolsDeck);
        });
    };

    useEffect(() => {
        const runtime = mountBrowserRuntime({
            onDisposeCallbacks: [() => store.dispose()],
        });
        store.snapshots.hydrateFromStorage();
        if (typeof window !== 'undefined' && window.location) {
            void store.hydratePermalinkAsync(window.location.search);
        }
        return () => {
            runtime.dispose();
        };
    }, [store]);

    useEffect(() => {
        if (!isExplorerOpen) {
            return;
        }
        prefetchExplorer();
        if (typeof window === 'undefined') {
            return;
        }
        const handleKeyDown = (ev: KeyboardEvent): void => {
            if (ev.key === 'Escape') {
                ev.preventDefault();
                setIsExplorerOpen(false);
                if (typeof document !== 'undefined') {
                    document.getElementById('v2-explorer-trigger')?.focus();
                }
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isExplorerOpen]);

    const scrollToElementSmooth = (elementId: string): void => {
        if (typeof document === 'undefined') {
            return;
        }
        setTimeout(() => {
            const el = document.getElementById(elementId);
            el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 20);
    };

    const handleCommitPlots = (): void => {
        const staticsNow = store.coreStatics.value;
        const bKeffNow =
            staticsNow?.B_Keff.status === 'ok' && staticsNow.B_Keff.value !== null
                ? staticsNow.B_Keff.value
                : 0;
        const thetaNow = store.fields.theta_B_deg.siValue.value;

        const res = store.commitTier2Plots();
        if (res !== null) {
            setCommittedAstroid(
                buildStonerWohlfarthAstroidPlot({
                    B_Keff_T: bKeffNow,
                    activeThetaDeg: thetaNow,
                }),
            );
        }
    };

    const handleOpenPlotsWorkspace = (): void => {
        prefetchTier2();
        if (
            store.committedPlots.value === null &&
            store.promotionReadiness.coreStatics.value.ready
        ) {
            handleCommitPlots();
        }
        setActiveTier2Tab('plots');
        setIsTier2Open(true);
        scrollToElementSmooth('v2-tier2-workspace');
    };

    const handleFocusSkyrmionSolver = (): void => {
        prefetchTier2();
        setActiveTier2Tab('skyrmion');
        setIsTier2Open(true);
        scrollToElementSmooth('v2-tier2-workspace');
    };

    const skStatus = store.skyrmionWorker.status.value;
    const anyTier2Stale =
        store.plotsStaleGuard.isStale.value ||
        store.topologyStaleGuard.isStale.value ||
        store.skyrmionStaleGuard.isStale.value;

    return (
        <div class="space-y-3 min-w-0">
            {/* Compact Page Header */}
            <header class="border-b border-border pb-2 space-y-0.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="font-mono text-xs uppercase tracking-wider text-text-muted">
                        <Bi
                            en="Prototype V2 / Split-Pane Live Inspector"
                            zh="原型 V2 / 双栏实时检视器"
                        />
                    </span>
                    <a
                        href="/dev-tools/calc-compare"
                        class="no-underline hover:underline font-mono text-xs text-text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
                    >
                        <Bi en="All Prototypes (V1-V5)" zh="返回原型对比 (V1-V5)" />
                    </a>
                </div>
                <h1 class="text-lg sm:text-xl font-bold tracking-tight text-foreground m-0 leading-snug">
                    <Bi
                        en="Micromagnetic & MuMax3 Live Inspector"
                        zh="微磁学与 MuMax3 双栏实时检视器"
                    />
                </h1>
            </header>

            {/* Single Low-Noise Level-0 Utility Bar */}
            <InspectorToolbar
                store={store}
                disclosureMode={disclosureMode}
                onChangeDisclosureMode={setDisclosureMode}
                isExplorerOpen={isExplorerOpen}
                onPrefetchExplorer={prefetchExplorer}
                onToggleExplorer={() => {
                    prefetchExplorer();
                    setIsExplorerOpen((v) => !v);
                }}
            />

            {/* Level-2 On-Demand Literature Materials Explorer Drawer (Hidden & Unloaded by Default) */}
            {isExplorerOpen &&
                (ExplorerComp !== null ? (
                    <ExplorerComp
                        store={store}
                        isOpen={isExplorerOpen}
                        onClose={() => setIsExplorerOpen(false)}
                    />
                ) : (
                    <section
                        aria-label="Literature Materials Explorer"
                        class="border border-accent rounded bg-background p-3 flex flex-wrap items-center justify-between gap-2 min-w-0"
                    >
                        <span class="text-xs font-mono text-text-muted">
                            <Bi
                                en="Loading 33-preset Materials Explorer..."
                                zh="正在加载 33 组文献材料预设库..."
                            />
                        </span>
                        <button
                            type="button"
                            onClick={() => setIsExplorerOpen(false)}
                            class="border border-border rounded bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-accent hover:text-accent"
                        >
                            <Bi en="Close [Esc]" zh="收起 [Esc]" />
                        </button>
                    </section>
                ))}

            {/* Core Dual-Pane Live Inspector */}
            <div
                id="v2-inspector-split"
                class="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start min-w-0 scroll-mt-16"
            >
                <div class="xl:col-span-6 min-w-0">
                    <ParameterRail
                        store={store}
                        disclosureMode={disclosureMode}
                        onSwitchToAdvanced={() => setDisclosureMode('advanced')}
                    />
                </div>

                <div class="xl:col-span-6 min-w-0">
                    <LiveTelemetryInspector
                        store={store}
                        disclosureMode={disclosureMode}
                        onFocusSkyrmionSolver={handleFocusSkyrmionSolver}
                        onOpenPlotsWorkspace={handleOpenPlotsWorkspace}
                        onCommitPlots={handleCommitPlots}
                    />
                </div>
            </div>

            {/* Clearly Separated On-Demand Visual Solvers & Specialized Lab Modules */}
            <div class="pt-3 border-t border-border space-y-2.5 min-w-0">
                <div class="flex flex-wrap items-center justify-between gap-2 px-0.5">
                    <span class="font-mono text-xs uppercase tracking-wider text-text-muted">
                        <Bi
                            en="On-Demand Visual Solvers & Specialized Lab Modules"
                            zh="按需可视化求解与专业实验工具箱"
                        />
                    </span>
                </div>

                {/* Level-2 Tier-2 Visual Workspace (Collapsed & Unloaded by Default) */}
                {isTier2Open && Tier2Comp !== null ? (
                    <Tier2Comp
                        store={store}
                        isOpen={isTier2Open}
                        onToggleOpen={() => setIsTier2Open((v) => !v)}
                        activeTab={activeTier2Tab}
                        onSelectTab={setActiveTier2Tab}
                        committedAstroid={committedAstroid}
                        onCommitPlots={handleCommitPlots}
                        onFocusSkyrmionSolver={handleFocusSkyrmionSolver}
                    />
                ) : (
                    <section
                        id="v2-tier2-workspace"
                        aria-labelledby="v2-tier2-heading"
                        class="border border-border rounded bg-background min-w-0 scroll-mt-16"
                    >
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
                                    {anyTier2Stale && (
                                        <span class={getMonoBadgeClass('warn')}>[STALE]</span>
                                    )}
                                </div>
                                <h2
                                    id="v2-tier2-heading"
                                    class="text-sm font-bold text-foreground m-0"
                                >
                                    <Bi
                                        en="1D Analytical Plots, 2D Spin / Fresnel L-TEM & Skyrmion Web Worker"
                                        zh="一维解析图谱、二维自旋/L-TEM 衬度与斯格明子独立线程变分求解"
                                    />
                                </h2>
                            </div>

                            <div class="flex flex-wrap items-center gap-2 shrink-0">
                                {!isTier2Open && (
                                    <button
                                        type="button"
                                        onMouseEnter={prefetchTier2}
                                        onFocus={prefetchTier2}
                                        onClick={handleFocusSkyrmionSolver}
                                        class="border border-border rounded bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
                                    >
                                        <Bi en="Jump to Skyrmion Solver" zh="跳转斯格明子求解" />
                                    </button>
                                )}
                                <button
                                    type="button"
                                    aria-expanded={isTier2Open ? 'true' : 'false'}
                                    onMouseEnter={prefetchTier2}
                                    onFocus={prefetchTier2}
                                    onClick={() => {
                                        prefetchTier2();
                                        setIsTier2Open((v) => !v);
                                    }}
                                    class="bg-accent text-background border border-accent rounded px-3 py-1 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
                                >
                                    <Bi en="Open Visual Solvers [+]" zh="展开可视化工作区 [+]" />
                                </button>
                            </div>
                        </div>
                        {isTier2Open && (
                            <div class="border-t border-border p-4 text-xs font-mono text-text-muted">
                                <Bi
                                    en="Loading Tier-2 visual solvers..."
                                    zh="正在加载第二层可视化求解工作区..."
                                />
                            </div>
                        )}
                    </section>
                )}

                {/* Level-2 Secondary Tools Deck (Collapsed & Unloaded by Default) */}
                {isLabDeckOpen && LabDeckComp !== null ? (
                    <LabDeckComp
                        store={store}
                        isOpen={isLabDeckOpen}
                        onToggleOpen={() => setIsLabDeckOpen((v) => !v)}
                    />
                ) : (
                    <section
                        id="v2-lab-utilities"
                        aria-labelledby="v2-lab-heading"
                        class="border border-border rounded bg-background min-w-0 scroll-mt-16"
                    >
                        <div class="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-background">
                            <div class="min-w-0 space-y-0.5">
                                <span class="font-mono text-[11px] uppercase tracking-wider text-text-muted block">
                                    <Bi
                                        en="Specialized Lab Tools (6 Async Engines)"
                                        zh="专业物理内核与实验数据桥接（6 项异步模块）"
                                    />
                                </span>
                                <h2
                                    id="v2-lab-heading"
                                    class="text-sm font-bold text-foreground m-0"
                                >
                                    <Bi
                                        en=".mx3 Audit & Repair, SQUID 118-Element Converter, FMR, SOT/STT, Thermal & Multiscale"
                                        zh=".mx3 静态诊断修复、SQUID 磁化换算、铁磁共振、自旋力矩、热标度与跨尺度映射"
                                    />
                                </h2>
                            </div>

                            <button
                                type="button"
                                aria-expanded={isLabDeckOpen ? 'true' : 'false'}
                                onMouseEnter={prefetchLabDeck}
                                onFocus={prefetchLabDeck}
                                onClick={() => {
                                    prefetchLabDeck();
                                    setIsLabDeckOpen((v) => !v);
                                }}
                                class="border border-border rounded bg-background px-3 py-1 text-xs font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent shrink-0"
                            >
                                <Bi en="Open Lab Tools [+]" zh="展开实验工具箱 [+]" />
                            </button>
                        </div>
                        {isLabDeckOpen && (
                            <div class="border-t border-border p-4 text-xs font-mono text-text-muted">
                                <Bi
                                    en="Loading specialized lab engines..."
                                    zh="正在加载专业实验工具箱..."
                                />
                            </div>
                        )}
                    </section>
                )}
            </div>
        </div>
    );
}

export default SplitPaneInspectorApp;
