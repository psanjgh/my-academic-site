import '@preact/signals';
import type { JSX } from 'preact';
import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import {
    Bi,
    createCalculatorStore,
    mountBrowserRuntime,
    type SvgPlotDocument,
} from '../../../utils/calculator/index.ts';
import type { MaterialsExplorerModalProps } from './MaterialsExplorerModal.tsx';
import { TabCoreMesh } from './TabCoreMesh.tsx';
import type { TabDynamicsSpintronicsProps } from './TabDynamicsSpintronics.tsx';
import type { TabExportsDiffProps } from './TabExportsDiff.tsx';
import type { TabMx3SquidProps } from './TabMx3Squid.tsx';
import type { TabPlotsSolversProps } from './TabPlotsSolvers.tsx';
import type { TabThermalMultiscaleProps } from './TabThermalMultiscale.tsx';
import type { V1DisclosureMode, V1TabId } from './v1Types.ts';
import { WorkbenchHeader } from './WorkbenchHeader.tsx';

type ExplorerModalComponent = (props: MaterialsExplorerModalProps) => JSX.Element | null;
type PlotsTabComponent = (props: TabPlotsSolversProps) => JSX.Element;
type DynamicsTabComponent = (props: TabDynamicsSpintronicsProps) => JSX.Element;
type ThermalTabComponent = (props: TabThermalMultiscaleProps) => JSX.Element;
type Mx3SquidTabComponent = (props: TabMx3SquidProps) => JSX.Element;
type ExportsTabComponent = (props: TabExportsDiffProps) => JSX.Element;

interface LazyLoadedPanels {
    ExplorerModal?: ExplorerModalComponent;
    PlotsTab?: PlotsTabComponent;
    DynamicsTab?: DynamicsTabComponent;
    ThermalTab?: ThermalTabComponent;
    Mx3SquidTab?: Mx3SquidTabComponent;
    ExportsTab?: ExportsTabComponent;
}

/**
 * Prototype V1: Compact Tabbed Scientific Workbench (`src/components/calculator/v1/CalculatorV1App.tsx`).
 *
 * Stage 3B-R2 Autonomous Polish & Bundle Discipline:
 * - Level 0 (`Basic` default): Cohesive WorkbenchHeader + deduplicated above-the-fold `TabCoreMesh`
 *   rendered 100% synchronously for instant SSR/hydration and zero layout shift.
 * - Level 2 Specialized Lab Tabs (`TabPlotsSolvers`, `TabDynamicsSpintronics`, `TabThermalMultiscale`,
 *   `TabMx3Squid`, `TabExportsDiff`) and `MaterialsExplorerModal` UI chunks load asynchronously
 *   on demand (with hover/focus preloading and synchronous Escape-key dialog shell fallback),
 *   cutting initial synchronous JS closure while preserving every Split B boundary.
 *
 * Lifecycle & SSR safety invariants:
 * - Line 1 imports `@preact/signals` so Preact subscribes natively to Stage 3A `@preact/signals-core`.
 * - Zero top-level `window`, `document`, `localStorage`, or `Worker` reads during SSR prerendering.
 */
export default function CalculatorV1App(): JSX.Element {
    const store = useMemo(() => createCalculatorStore(), []);
    const [activeTab, setActiveTab] = useState<V1TabId>('core-mesh');
    const [disclosureMode, setDisclosureMode] = useState<V1DisclosureMode>('basic');
    const [isExplorerOpen, setIsExplorerOpen] = useState(false);
    const [focusSkyrmionNonce, setFocusSkyrmionNonce] = useState(0);
    const [showAstroid, setShowAstroid] = useState(false);
    const [committedAstroidPlot, setCommittedAstroidPlot] = useState<SvgPlotDocument | null>(null);
    const [panels, setPanels] = useState<LazyLoadedPanels>({});

    useEffect(() => {
        const runtimeHandle = mountBrowserRuntime({
            onDisposeCallbacks: [() => store.dispose()],
        });
        store.snapshots.hydrateFromStorage();
        void store.hydratePermalinkAsync(window.location.search);
        return () => {
            runtimeHandle.dispose();
        };
    }, [store]);

    // Synchronous top-level Escape key dismissal so modal closes immediately even while chunk hydrates
    useEffect(() => {
        if (!isExplorerOpen) return;
        const onKeyDown = (ev: KeyboardEvent): void => {
            if (ev.key === 'Escape') {
                ev.preventDefault();
                setIsExplorerOpen(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isExplorerOpen]);

    const preloadExplorer = useCallback((): void => {
        if (panels.ExplorerModal) return;
        void import('./MaterialsExplorerModal.tsx').then((m) => {
            setPanels((prev) =>
                prev.ExplorerModal ? prev : { ...prev, ExplorerModal: m.MaterialsExplorerModal },
            );
        });
    }, [panels.ExplorerModal]);

    const preloadTab = useCallback(
        (tab: V1TabId): void => {
            if (tab === 'core-mesh') return;
            if (tab === 'plots-solvers' && !panels.PlotsTab) {
                void import('./TabPlotsSolvers.tsx').then((m) => {
                    setPanels((prev) =>
                        prev.PlotsTab ? prev : { ...prev, PlotsTab: m.TabPlotsSolvers },
                    );
                });
            } else if (tab === 'dynamics-spintronics' && !panels.DynamicsTab) {
                void import('./TabDynamicsSpintronics.tsx').then((m) => {
                    setPanels((prev) =>
                        prev.DynamicsTab
                            ? prev
                            : { ...prev, DynamicsTab: m.TabDynamicsSpintronics },
                    );
                });
            } else if (tab === 'thermal-multiscale' && !panels.ThermalTab) {
                void import('./TabThermalMultiscale.tsx').then((m) => {
                    setPanels((prev) =>
                        prev.ThermalTab ? prev : { ...prev, ThermalTab: m.TabThermalMultiscale },
                    );
                });
            } else if (tab === 'mx3-squid' && !panels.Mx3SquidTab) {
                void import('./TabMx3Squid.tsx').then((m) => {
                    setPanels((prev) =>
                        prev.Mx3SquidTab ? prev : { ...prev, Mx3SquidTab: m.TabMx3Squid },
                    );
                });
            } else if (tab === 'exports-diff' && !panels.ExportsTab) {
                void import('./TabExportsDiff.tsx').then((m) => {
                    setPanels((prev) =>
                        prev.ExportsTab ? prev : { ...prev, ExportsTab: m.TabExportsDiff },
                    );
                });
            }
        },
        [
            panels.PlotsTab,
            panels.DynamicsTab,
            panels.ThermalTab,
            panels.Mx3SquidTab,
            panels.ExportsTab,
        ],
    );

    useEffect(() => {
        if (isExplorerOpen) {
            preloadExplorer();
        }
    }, [isExplorerOpen, preloadExplorer]);

    useEffect(() => {
        if (activeTab !== 'core-mesh') {
            preloadTab(activeTab);
        }
    }, [activeTab, preloadTab]);

    const handleSelectTab = useCallback(
        (nextTab: V1TabId): void => {
            preloadTab(nextTab);
            setActiveTab(nextTab);
        },
        [preloadTab],
    );

    const handleOpenExplorer = useCallback((): void => {
        preloadExplorer();
        setIsExplorerOpen(true);
    }, [preloadExplorer]);

    const handleJumpToSkyrmionSolver = useCallback((): void => {
        preloadTab('plots-solvers');
        setActiveTab('plots-solvers');
        setFocusSkyrmionNonce((n) => n + 1);
    }, [preloadTab]);

    const renderTabLoadingFallback = (tabId: V1TabId): JSX.Element => (
        <div
            id={`v1-panel-${tabId}`}
            role="tabpanel"
            aria-labelledby={`v1-tab-${tabId}`}
            class="border border-dashed border-border rounded bg-background p-6 text-center text-xs font-mono text-text-muted"
        >
            <Bi en="Loading scientific lab module..." zh="正在按需加载专项物理实验室模块..." />
        </div>
    );

    const ExplorerModalComp = panels.ExplorerModal;
    const PlotsTabComp = panels.PlotsTab;
    const DynamicsTabComp = panels.DynamicsTab;
    const ThermalTabComp = panels.ThermalTab;
    const Mx3SquidTabComp = panels.Mx3SquidTab;
    const ExportsTabComp = panels.ExportsTab;

    return (
        <div class="space-y-3 min-w-0">
            <WorkbenchHeader
                store={store}
                activeTab={activeTab}
                onSelectTab={handleSelectTab}
                onPreloadTab={preloadTab}
                disclosureMode={disclosureMode}
                onSetDisclosureMode={setDisclosureMode}
                onOpenExplorer={handleOpenExplorer}
                onPreloadExplorer={preloadExplorer}
            />

            {isExplorerOpen ? (
                ExplorerModalComp ? (
                    <ExplorerModalComp
                        isOpen={isExplorerOpen}
                        onClose={() => setIsExplorerOpen(false)}
                        store={store}
                    />
                ) : (
                    <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
                        <div
                            aria-hidden="true"
                            onClick={() => setIsExplorerOpen(false)}
                            class="fixed inset-0 bg-foreground opacity-25"
                        />
                        <div
                            role="dialog"
                            aria-modal="true"
                            aria-label="Materials Explorer"
                            class="relative z-10 w-full max-w-lg border-2 border-foreground rounded bg-background text-foreground p-4 flex items-center justify-between gap-3 text-xs font-mono"
                        >
                            <span>
                                <Bi
                                    en="Loading Materials Explorer (33 presets)..."
                                    zh="正在加载材料预设库 (33 组)..."
                                />
                            </span>
                            <button
                                type="button"
                                onClick={() => setIsExplorerOpen(false)}
                                class="border border-accent bg-accent text-background rounded px-2.5 py-1 font-semibold cursor-pointer"
                            >
                                <Bi en="Close [Esc]" zh="关闭 [Esc]" />
                            </button>
                        </div>
                    </div>
                )
            ) : null}

            {/* Active Module Workspace */}
            {activeTab === 'core-mesh' ? (
                <TabCoreMesh
                    store={store}
                    disclosureMode={disclosureMode}
                    onSetDisclosureMode={setDisclosureMode}
                    onJumpToSkyrmionSolver={handleJumpToSkyrmionSolver}
                />
            ) : null}

            {activeTab === 'plots-solvers' ? (
                PlotsTabComp ? (
                    <PlotsTabComp
                        store={store}
                        disclosureMode={disclosureMode}
                        focusSkyrmionNonce={focusSkyrmionNonce}
                        showAstroid={showAstroid}
                        onToggleAstroid={setShowAstroid}
                        committedAstroidPlot={committedAstroidPlot}
                        onCommitAstroidPlot={setCommittedAstroidPlot}
                    />
                ) : (
                    renderTabLoadingFallback('plots-solvers')
                )
            ) : null}

            {activeTab === 'dynamics-spintronics' ? (
                DynamicsTabComp ? (
                    <DynamicsTabComp store={store} disclosureMode={disclosureMode} />
                ) : (
                    renderTabLoadingFallback('dynamics-spintronics')
                )
            ) : null}

            {activeTab === 'thermal-multiscale' ? (
                ThermalTabComp ? (
                    <ThermalTabComp store={store} disclosureMode={disclosureMode} />
                ) : (
                    renderTabLoadingFallback('thermal-multiscale')
                )
            ) : null}

            {activeTab === 'mx3-squid' ? (
                Mx3SquidTabComp ? (
                    <Mx3SquidTabComp store={store} />
                ) : (
                    renderTabLoadingFallback('mx3-squid')
                )
            ) : null}

            {activeTab === 'exports-diff' ? (
                ExportsTabComp ? (
                    <ExportsTabComp store={store} committedAstroidPlot={committedAstroidPlot} />
                ) : (
                    renderTabLoadingFallback('exports-diff')
                )
            ) : null}
        </div>
    );
}
