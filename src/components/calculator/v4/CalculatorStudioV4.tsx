import '@preact/signals';
/**
 * Root Preact Island Entry for Prototype V4: Task-Oriented Guided Studio
 * (`src/components/calculator/v4/CalculatorStudioV4.tsx`).
 *
 * Lifecycle & SSR Invariants:
 * - Line 1 MUST be `import '@preact/signals';` to activate reactive signal VNode subscriptions.
 * - Zero top-level `window`, `document`, `localStorage`, `navigator`, or `Worker` references.
 * - Inside `useEffect`, mounts `mountBrowserRuntime({ onDisposeCallbacks: [() => store.dispose()] })`,
 *   hydrates A/B snapshots from `localStorage`, and hydrates URL permalink query parameters.
 * - Lazy-loads the 33-preset Materials Explorer catalog (`loadMaterialsExplorerCatalogAsync()`)
 *   and specialized workflow shells (`MaterialsExplorerPanel`, `Workflow2`..`Workflow5`)
 *   strictly upon explicit user interaction to keep the initial entry bundle lean while
 *   preserving 100% Split B compliance.
 */

import type { ComponentType, JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
    Bi,
    DESIGN_CONTRACT,
    buildStonerWohlfarthAstroidPlot,
    createCalculatorStore,
    loadMaterialsExplorerCatalogAsync,
    mountBrowserRuntime,
    type CalculatorStore,
    type MaterialsExplorerCatalogSnapshot,
    type SvgPlotDocument,
} from '../../../utils/calculator/index.ts';
import type { MaterialsExplorerPanelProps } from './MaterialsExplorerPanel.tsx';
import { StudioDeliverablesDock } from './StudioDeliverablesDock.tsx';
import { StudioHeaderAndContext } from './StudioHeaderAndContext.tsx';
import { Workflow1DesignSim } from './Workflow1DesignSim.tsx';
import type { Workflow2SkyrmionTopologyProps } from './Workflow2SkyrmionTopology.tsx';
import type { Workflow3Props } from './Workflow3DynamicsSpintronicsThermal.tsx';
import type { Workflow4Mx3AuditProps } from './Workflow4Mx3Audit.tsx';
import type { Workflow5LabDataBridgeProps } from './Workflow5LabDataBridge.tsx';
import type { StudioDisclosureMode, StudioWorkflowId } from './types.ts';

export function CalculatorStudioV4(): JSX.Element {
    const store: CalculatorStore = useMemo(() => createCalculatorStore(), []);
    const presetsButtonRef = useRef<HTMLButtonElement>(null);

    const [activeWorkflow, setActiveWorkflow] = useState<StudioWorkflowId>('design-mumax3');
    const [disclosureMode, setDisclosureMode] = useState<StudioDisclosureMode>('basic');
    const [showPresetsDrawer, setShowPresetsDrawer] = useState<boolean>(false);
    const [showDeliverablesDock, setShowDeliverablesDock] = useState<boolean>(false);
    const [catalog, setCatalog] = useState<MaterialsExplorerCatalogSnapshot | null>(null);
    const [catalogLoading, setCatalogLoading] = useState<boolean>(false);
    const [catalogError, setCatalogError] = useState<string | null>(null);
    const [committedAstroid, setCommittedAstroid] = useState<SvgPlotDocument | null>(null);

    // On-demand Split-B-safe UI component shells for specialized modules & drawer
    const [ExplorerComp, setExplorerComp] =
        useState<ComponentType<MaterialsExplorerPanelProps> | null>(null);
    const [Wf2Comp, setWf2Comp] =
        useState<ComponentType<Workflow2SkyrmionTopologyProps> | null>(null);
    const [Wf3Comp, setWf3Comp] = useState<ComponentType<Workflow3Props> | null>(null);
    const [Wf4Comp, setWf4Comp] =
        useState<ComponentType<Workflow4Mx3AuditProps> | null>(null);
    const [Wf5Comp, setWf5Comp] =
        useState<ComponentType<Workflow5LabDataBridgeProps> | null>(null);

    const handleCommitTier2Plots = (): void => {
        const staticsSnapshot = store.coreStatics.value;
        const thetaSnapshot = store.fields.theta_B_deg.siValue.value;
        const committed = store.commitTier2Plots();
        if (committed !== null && staticsSnapshot?.valid) {
            const bKeff =
                staticsSnapshot.B_Keff.status === 'ok' && staticsSnapshot.B_Keff.value !== null
                    ? staticsSnapshot.B_Keff.value
                    : 0;
            setCommittedAstroid(
                buildStonerWohlfarthAstroidPlot({
                    B_Keff_T: bKeff,
                    activeThetaDeg: thetaSnapshot,
                }),
            );
        }
    };

    useEffect(() => {
        const runtime = mountBrowserRuntime({
            onDisposeCallbacks: [() => store.dispose()],
        });
        store.snapshots.hydrateFromStorage();
        void store.hydratePermalinkAsync(window.location.search);
        return () => {
            runtime.dispose();
        };
    }, [store]);

    const closePresetsDrawerAndRestoreFocus = (): void => {
        setShowPresetsDrawer(false);
        presetsButtonRef.current?.focus();
    };

    // Global Escape dismissal whenever Materials Explorer drawer is open
    useEffect(() => {
        if (!showPresetsDrawer) {
            return;
        }
        const onKeyDown = (e: KeyboardEvent): void => {
            if (e.key === 'Escape') {
                e.preventDefault();
                setShowPresetsDrawer(false);
                presetsButtonRef.current?.focus();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [showPresetsDrawer]);

    const ensureExplorerComponentLoaded = (): void => {
        if (ExplorerComp !== null) return;
        void import('./MaterialsExplorerPanel.tsx').then((mod) => {
            setExplorerComp(() => mod.MaterialsExplorerPanel);
        });
    };

    const ensureWorkflowShellLoaded = (wf: StudioWorkflowId): void => {
        if (wf === 'skyrmion-topology' && Wf2Comp === null) {
            void import('./Workflow2SkyrmionTopology.tsx').then((mod) => {
                setWf2Comp(() => mod.Workflow2SkyrmionTopology);
            });
        } else if (wf === 'dynamics-spintronics-thermal' && Wf3Comp === null) {
            void import('./Workflow3DynamicsSpintronicsThermal.tsx').then((mod) => {
                setWf3Comp(() => mod.Workflow3DynamicsSpintronicsThermal);
            });
        } else if (wf === 'mx3-audit' && Wf4Comp === null) {
            void import('./Workflow4Mx3Audit.tsx').then((mod) => {
                setWf4Comp(() => mod.Workflow4Mx3Audit);
            });
        } else if (wf === 'lab-data-bridge' && Wf5Comp === null) {
            void import('./Workflow5LabDataBridge.tsx').then((mod) => {
                setWf5Comp(() => mod.Workflow5LabDataBridge);
            });
        }
    };

    const triggerLazyCatalogLoad = (): void => {
        if (catalog !== null || catalogLoading) {
            return;
        }
        setCatalogLoading(true);
        setCatalogError(null);
        void loadMaterialsExplorerCatalogAsync()
            .then((snap) => {
                setCatalog(snap);
            })
            .catch((err: unknown) => {
                setCatalogError(
                    err instanceof Error
                        ? err.message
                        : 'Failed to load Materials Explorer catalog.',
                );
            })
            .finally(() => {
                setCatalogLoading(false);
            });
    };

    const handleSelectWorkflow = (next: StudioWorkflowId): void => {
        setActiveWorkflow(next);
        ensureWorkflowShellLoaded(next);
        if (next === 'lab-data-bridge') {
            setShowPresetsDrawer(false);
            triggerLazyCatalogLoad();
        }
    };

    const handleTogglePresetsDrawer = (): void => {
        const nextOpen = !showPresetsDrawer;
        setShowPresetsDrawer(nextOpen);
        if (nextOpen) {
            ensureExplorerComponentLoaded();
            triggerLazyCatalogLoad();
        }
    };

    const renderLazyShellFallback = (): JSX.Element => (
        <div
            role="status"
            class="border border-border rounded bg-background p-4 text-xs font-mono text-text-muted"
        >
            <Bi en="Loading studio module..." zh="正在按需加载专项模块..." />
        </div>
    );

    return (
        <div class="space-y-2.5 pb-8 min-w-0">
            <StudioHeaderAndContext
                store={store}
                activeWorkflow={activeWorkflow}
                disclosureMode={disclosureMode}
                showPresetsDrawer={showPresetsDrawer}
                showDeliverablesDock={showDeliverablesDock}
                presetsButtonRef={presetsButtonRef}
                onSelectWorkflow={handleSelectWorkflow}
                onChangeDisclosureMode={setDisclosureMode}
                onTogglePresetsDrawer={handleTogglePresetsDrawer}
                onToggleDeliverablesDock={() => setShowDeliverablesDock(!showDeliverablesDock)}
            />

            {/* Level-2 On-Demand Materials Explorer Drawer (Dismissible via Escape or Close [x]) */}
            {showPresetsDrawer && activeWorkflow !== 'lab-data-bridge' ? (
                ExplorerComp !== null ? (
                    <ExplorerComp
                        store={store}
                        catalog={catalog}
                        catalogLoading={catalogLoading}
                        catalogError={catalogError}
                        onLoadCatalog={triggerLazyCatalogLoad}
                        onCloseDrawer={closePresetsDrawerAndRestoreFocus}
                    />
                ) : (
                    <section
                        id="v4-materials-explorer-drawer"
                        aria-label="Materials Explorer Catalog"
                        class="border border-border rounded bg-background p-3.5 flex items-center justify-between gap-2 min-w-0"
                    >
                        <span class="text-xs font-mono text-text-muted">
                            <Bi
                                en="Loading 33-Preset Materials Explorer..."
                                zh="正在按需加载 33 组文献材料预设库..."
                            />
                        </span>
                        <button
                            type="button"
                            onClick={closePresetsDrawerAndRestoreFocus}
                            class={`${DESIGN_CONTRACT.secondaryButtonClass} !px-2.5 !py-1 text-xs font-mono`}
                        >
                            <Bi en="Close [Esc]" zh="关闭 [Esc]" />
                        </button>
                    </section>
                )
            ) : null}

            {activeWorkflow === 'design-mumax3' ? (
                <Workflow1DesignSim
                    store={store}
                    disclosureMode={disclosureMode}
                    committedAstroid={committedAstroid}
                    onCommitTier2Plots={handleCommitTier2Plots}
                    onJumpToSkyrmionLab={() => handleSelectWorkflow('skyrmion-topology')}
                />
            ) : null}

            {activeWorkflow === 'skyrmion-topology'
                ? Wf2Comp !== null
                    ? (
                        <Wf2Comp store={store} disclosureMode={disclosureMode} />
                    )
                    : renderLazyShellFallback()
                : null}

            {activeWorkflow === 'dynamics-spintronics-thermal'
                ? Wf3Comp !== null
                    ? (
                        <Wf3Comp
                            store={store}
                            disclosureMode={disclosureMode}
                            onCommitTier2Plots={handleCommitTier2Plots}
                        />
                    )
                    : renderLazyShellFallback()
                : null}

            {activeWorkflow === 'mx3-audit'
                ? Wf4Comp !== null
                    ? (
                        <Wf4Comp store={store} disclosureMode={disclosureMode} />
                    )
                    : renderLazyShellFallback()
                : null}

            {activeWorkflow === 'lab-data-bridge'
                ? Wf5Comp !== null
                    ? (
                        <Wf5Comp
                            store={store}
                            disclosureMode={disclosureMode}
                            catalog={catalog}
                            catalogLoading={catalogLoading}
                            catalogError={catalogError}
                            onLoadCatalog={triggerLazyCatalogLoad}
                            onJumpToWorkflow1={() => handleSelectWorkflow('design-mumax3')}
                        />
                    )
                    : renderLazyShellFallback()
                : null}

            {/* Level-1 Default-Collapsed A/B Snapshots, Permalinks & Multi-Format Exports Dock */}
            <StudioDeliverablesDock
                store={store}
                open={showDeliverablesDock}
                onToggle={() => setShowDeliverablesDock(!showDeliverablesDock)}
            />
        </div>
    );
}

export default CalculatorStudioV4;
