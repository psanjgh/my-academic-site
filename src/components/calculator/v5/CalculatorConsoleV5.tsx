import '@preact/signals';
import type { ComponentType, JSX } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
    Bi,
    biCopy,
    buildStonerWohlfarthAstroidPlot,
    createCalculatorStore,
    loadMaterialsExplorerCatalogAsync,
    localeSignal,
    mountBrowserRuntime,
    pickBilingual,
    type BilingualCopy,
    type MaterialsExplorerCatalogSnapshot,
    type SvgPlotDocument,
} from '../../../utils/calculator/index.ts';
import type { BankMaterialsExportsProps } from './BankMaterialsExports.tsx';
import type { BankMx3SquidProps } from './BankMx3Squid.tsx';
import type { BankSecondaryEnginesProps } from './BankSecondaryEngines.tsx';
import { BankStaticsMesh } from './BankStaticsMesh.tsx';
import type { BankTier2VisualSolversProps } from './BankTier2VisualSolvers.tsx';
import { CONSOLE_BANKS, ConsoleCommandHeader } from './ConsoleCommandHeader.tsx';
import type { MaterialsExplorerModalProps } from './MaterialsExplorerModal.tsx';
import type { ConsoleBankId, ConsoleDisclosureMode } from './consoleShared.tsx';

function isEditableTarget(target: EventTarget | null): boolean {
    if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
        return false;
    }
    const tag = target.tagName;
    return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target.isContentEditable
    );
}

export default function CalculatorConsoleV5(): JSX.Element {
    const [store] = useState(() => createCalculatorStore());
    const [activeBank, setActiveBank] = useState<ConsoleBankId>('statics');
    const [visitedBanks, setVisitedBanks] = useState<ReadonlySet<ConsoleBankId>>(
        () => new Set<ConsoleBankId>(['statics']),
    );
    const [disclosureMode, setDisclosureMode] = useState<ConsoleDisclosureMode>('basic');
    const [snapshotsOpenInBasic, setSnapshotsOpenInBasic] = useState(false);
    const [committedAstroidPlot, setCommittedAstroidPlot] = useState<SvgPlotDocument | null>(null);
    const [materialsModalOpen, setMaterialsModalOpen] = useState(false);
    const [cmdHelpOpen, setCmdHelpOpen] = useState(false);
    const [cmdFeedback, setCmdFeedback] = useState<BilingualCopy | null>(null);

    // Lazy UI bank shell components ([B2]..[B5] split out of initial sync JS closure)
    const [SecondaryComp, setSecondaryComp] =
        useState<ComponentType<BankSecondaryEnginesProps> | null>(null);
    const [VisualsComp, setVisualsComp] =
        useState<ComponentType<BankTier2VisualSolversProps> | null>(null);
    const [Mx3SquidComp, setMx3SquidComp] = useState<ComponentType<BankMx3SquidProps> | null>(null);
    const [MaterialsExportsComp, setMaterialsExportsComp] =
        useState<ComponentType<BankMaterialsExportsProps> | null>(null);
    const [MaterialsModalComp, setMaterialsModalComp] =
        useState<ComponentType<MaterialsExplorerModalProps> | null>(null);
    const modalRequestedRef = useRef(false);
    const bankRequestedRef = useRef<Set<ConsoleBankId>>(new Set<ConsoleBankId>(['statics']));

    const ensureMaterialsModalLoaded = useCallback((): void => {
        if (modalRequestedRef.current) return;
        modalRequestedRef.current = true;
        void import('./MaterialsExplorerModal.tsx').then((m) => {
            setMaterialsModalComp(() => m.MaterialsExplorerModal);
        });
    }, []);

    const ensureBankModuleLoaded = useCallback((bank: ConsoleBankId): void => {
        if (bank === 'statics' || bankRequestedRef.current.has(bank)) return;
        bankRequestedRef.current.add(bank);
        if (bank === 'secondary') {
            void import('./BankSecondaryEngines.tsx').then((m) => {
                setSecondaryComp(() => m.BankSecondaryEngines);
            });
        } else if (bank === 'visuals') {
            void import('./BankTier2VisualSolvers.tsx').then((m) => {
                setVisualsComp(() => m.BankTier2VisualSolvers);
            });
        } else if (bank === 'mx3-squid') {
            void import('./BankMx3Squid.tsx').then((m) => {
                setMx3SquidComp(() => m.BankMx3Squid);
            });
        } else if (bank === 'materials-exports') {
            void import('./BankMaterialsExports.tsx').then((m) => {
                setMaterialsExportsComp(() => m.BankMaterialsExports);
            });
        }
    }, []);

    const handleSetDisclosureMode = useCallback((mode: ConsoleDisclosureMode): void => {
        setDisclosureMode(mode);
        if (mode === 'basic') {
            setSnapshotsOpenInBasic(false);
        }
    }, []);

    const handleCommitPlots = useCallback((): void => {
        const bKeffAtCommit = store.coreStatics.value?.B_Keff.value ?? 0;
        const committed = store.commitTier2Plots();
        if (committed !== null) {
            setCommittedAstroidPlot(buildStonerWohlfarthAstroidPlot({ B_Keff_T: bKeffAtCommit }));
        }
    }, [store]);

    // Lazy Materials Explorer catalog state (loaded strictly on user interaction)
    const [catalog, setCatalog] = useState<MaterialsExplorerCatalogSnapshot | null>(null);
    const [catalogLoading, setCatalogLoading] = useState(false);
    const [catalogError, setCatalogError] = useState<string | null>(null);
    const catalogRequestedRef = useRef(false);

    const requestLoadCatalog = useCallback((): void => {
        if (catalogRequestedRef.current) return;
        catalogRequestedRef.current = true;
        setCatalogLoading(true);
        setCatalogError(null);
        void loadMaterialsExplorerCatalogAsync()
            .then((snap) => {
                setCatalog(snap);
            })
            .catch((err: unknown) => {
                catalogRequestedRef.current = false;
                setCatalogError(
                    err instanceof Error ? err.message : 'Failed to load Materials Explorer chunk.',
                );
            })
            .finally(() => {
                setCatalogLoading(false);
            });
    }, []);

    const handleOpenMaterialsModal = useCallback((): void => {
        ensureMaterialsModalLoaded();
        requestLoadCatalog();
        setMaterialsModalOpen(true);
    }, [ensureMaterialsModalLoaded, requestLoadCatalog]);

    const handleCloseMaterialsModal = useCallback((): void => {
        setMaterialsModalOpen(false);
        setTimeout(() => {
            if (typeof document !== 'undefined') {
                const trigger = document.getElementById('v5-preset-trigger');
                if (trigger && typeof trigger.focus === 'function') {
                    trigger.focus({ preventScroll: true });
                }
            }
        }, 0);
    }, []);

    const activateBank = useCallback(
        (bank: ConsoleBankId): void => {
            ensureBankModuleLoaded(bank);
            setActiveBank(bank);
            setVisitedBanks((prev) => {
                if (prev.has(bank)) return prev;
                const next = new Set(prev);
                next.add(bank);
                return next;
            });
        },
        [ensureBankModuleLoaded],
    );

    const handleSelectBank = useCallback(
        (bank: ConsoleBankId, fromUserInteraction: boolean): void => {
            activateBank(bank);
            if (fromUserInteraction && bank === 'materials-exports') {
                requestLoadCatalog();
            }
        },
        [activateBank, requestLoadCatalog],
    );

    const handleJumpToSkyrmionSolver = useCallback((): void => {
        activateBank('visuals');
        setTimeout(() => {
            if (typeof document !== 'undefined') {
                const el = document.getElementById('v5-skyrmion-solver');
                if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    if (typeof el.focus === 'function') {
                        el.focus({ preventScroll: true });
                    }
                }
            }
        }, 60);
    }, [activateBank]);

    // Stable refs for global keyboard listener so runtime mount never tears down on modal/help toggles
    const stateRef = useRef({
        materialsModalOpen,
        cmdHelpOpen,
        cmdFeedback,
    });
    stateRef.current = {
        materialsModalOpen,
        cmdHelpOpen,
        cmdFeedback,
    };

    useEffect(() => {
        const runtime = mountBrowserRuntime({
            onDisposeCallbacks: [() => store.dispose()],
        });
        store.snapshots.hydrateFromStorage();
        if (typeof window !== 'undefined') {
            void store.hydratePermalinkAsync(window.location.search);
        }

        const onGlobalKeyDown = (ev: KeyboardEvent): void => {
            if (ev.key === 'Escape') {
                if (stateRef.current.materialsModalOpen) {
                    ev.preventDefault();
                    handleCloseMaterialsModal();
                    return;
                }
                if (stateRef.current.cmdHelpOpen) {
                    ev.preventDefault();
                    setCmdHelpOpen(false);
                    return;
                }
                const cliEl =
                    typeof document !== 'undefined'
                        ? document.getElementById('v5-cli-input')
                        : null;
                const cliFocused =
                    cliEl !== null &&
                    typeof document !== 'undefined' &&
                    document.activeElement === cliEl;
                if (cliFocused || stateRef.current.cmdFeedback !== null) {
                    ev.preventDefault();
                    setCmdFeedback(null);
                    if (cliFocused && cliEl instanceof HTMLElement) {
                        cliEl.blur();
                    }
                }
                return;
            }

            if (ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
                const idx = Number(ev.key);
                if (idx >= 1 && idx <= CONSOLE_BANKS.length) {
                    const target = CONSOLE_BANKS[idx - 1];
                    if (target) {
                        ev.preventDefault();
                        handleSelectBank(target.id, true);
                    }
                }
                return;
            }

            if (
                ev.key === '/' &&
                !ev.altKey &&
                !ev.ctrlKey &&
                !ev.metaKey &&
                !isEditableTarget(ev.target)
            ) {
                if (typeof document !== 'undefined') {
                    const cliEl = document.getElementById('v5-cli-input');
                    if (cliEl && typeof cliEl.focus === 'function') {
                        ev.preventDefault();
                        cliEl.focus();
                    }
                }
            }
        };

        if (typeof window !== 'undefined') {
            window.addEventListener('keydown', onGlobalKeyDown);
        }

        return () => {
            if (typeof window !== 'undefined') {
                window.removeEventListener('keydown', onGlobalKeyDown);
            }
            runtime.dispose();
            store.dispose();
        };
    }, [store, handleSelectBank, handleCloseMaterialsModal]);

    const handleExecuteCommand = useCallback(
        (rawCmd: string): BilingualCopy => {
            const normalized = rawCmd.trim().replace(/^:/, '').toLowerCase();
            if (normalized === 'help' || normalized === '?') {
                setCmdHelpOpen(true);
                return biCopy(
                    'Opened keyboard & CMD> quick reference (Esc to close).',
                    '已展开快捷键与 CMD> 命令速查（按 Esc 关闭）。',
                );
            }
            if (normalized === 'presets' || normalized === 'preset' || normalized === 'cat') {
                handleOpenMaterialsModal();
                return biCopy(
                    'Opened Materials Explorer overlay (33 literature presets).',
                    '已打开文献溯源材料预设弹窗（33 项）。',
                );
            }
            if (normalized === 'b1' || normalized === 'bank 1' || normalized === 'statics') {
                handleSelectBank('statics', true);
                return biCopy('Switched to [B1] Core Statics & Mesh.', '已切换至 [B1] 静磁与网格。');
            }
            if (normalized === 'b2' || normalized === 'bank 2' || normalized === 'dyn') {
                handleSelectBank('secondary', true);
                return biCopy(
                    'Switched to [B2] Dynamics / Spintronics / Thermal / Multiscale.',
                    '已切换至 [B2] 动力学 / 自旋电子 / 热涨落 / 多尺度。',
                );
            }
            if (normalized === 'b3' || normalized === 'bank 3' || normalized === 'plots') {
                handleSelectBank('visuals', true);
                return biCopy(
                    'Switched to [B3] Tier-2 Plots / Topology / Skyrmion.',
                    '已切换至 [B3] 图表 / 拓扑织构 / 斯格明子。',
                );
            }
            if (normalized === 'b4' || normalized === 'bank 4' || normalized === 'mx3') {
                handleSelectBank('mx3-squid', true);
                return biCopy(
                    'Switched to [B4] .mx3 Audit & SQUID Converter.',
                    '已切换至 [B4] .mx3 诊断与 SQUID 换算。',
                );
            }
            if (
                normalized === 'b5' ||
                normalized === 'bank 5' ||
                normalized === 'materials' ||
                normalized === 'export'
            ) {
                handleSelectBank('materials-exports', true);
                return biCopy(
                    'Switched to [B5] Materials Catalog (33) & Exports.',
                    '已切换至 [B5] 材料库 (33) 与多格式导出。',
                );
            }
            if (normalized === 'basic') {
                handleSetDisclosureMode('basic');
                return biCopy(
                    'Disclosure mode set to BASIC (Level-0 core instrument view).',
                    '显示级别已切换为常用 (BASIC) 核心仪器视图。',
                );
            }
            if (normalized === 'adv' || normalized === 'advanced') {
                handleSetDisclosureMode('advanced');
                return biCopy(
                    'Disclosure mode set to ADV (structured sub-banks unlocked).',
                    '显示级别已切换为高级 (ADV)，已展开高级子寄存器组。',
                );
            }
            if (normalized === 'si') {
                store.setUnitSystem('si');
                return biCopy('Unit system set to Pure SI.', '单位制已切换为纯 SI 国际单位制。');
            }
            if (normalized === 'eng') {
                store.setUnitSystem('engineering');
                return biCopy(
                    'Unit system set to Engineering units.',
                    '单位制已切换为常用微磁工程单位制。',
                );
            }
            if (normalized === 'wide') {
                store.wideView.value = !store.wideView.value;
                return biCopy(
                    `Wide View toggled ${store.wideView.value ? 'ON (90rem)' : 'OFF (6xl)'}.`,
                    `宽屏视图已${store.wideView.value ? '开启 (90rem)' : '关闭 (6xl)'}。`,
                );
            }
            if (normalized === 'pin a') {
                store.pinCurrentSnapshot('A');
                setSnapshotsOpenInBasic(true);
                return biCopy('Pinned current state to Baseline A.', '已将当前寄存器锁定至基准 A。');
            }
            if (normalized === 'pin b') {
                store.pinCurrentSnapshot('B');
                setSnapshotsOpenInBasic(true);
                return biCopy('Pinned current state to Baseline B.', '已将当前寄存器锁定至基准 B。');
            }
            if (normalized === 'plot') {
                handleSelectBank('visuals', true);
                handleCommitPlots();
                return biCopy('Committed 1D analytical SVG plots.', '已提交生成一维解析 SVG 图表。');
            }
            if (normalized === 'topo') {
                handleSelectBank('visuals', true);
                void store.commitTier2TopologyAsync();
                return biCopy(
                    'Committed 2D topological spin texture & L-TEM.',
                    '已提交二维拓扑自旋织构与 L-TEM 仿真。',
                );
            }
            if (normalized === 'sk' || normalized === 'skyrmion') {
                handleJumpToSkyrmionSolver();
                void store.commitTier2SkyrmionAsync();
                return biCopy(
                    'Dispatched Skyrmion Variational Web Worker solve.',
                    '已向 Web Worker 发送斯格明子变分求解任务。',
                );
            }
            if (normalized === 'reset') {
                store.resetToDefaultBaseline();
                return biCopy(
                    'Reset registers to Sampaio 2013 Pt/Co baseline.',
                    '已恢复至默认 Pt/Co 基线参数。',
                );
            }
            if (normalized === 'empty' || normalized === 'clear') {
                store.resetFormToEmpty();
                return biCopy('Cleared patchable material registers to empty.', '已清空可配置材料寄存器。');
            }
            return biCopy(
                'Commands: :b1..:b5, :presets, :basic, :adv, :si, :eng, :wide, :pin a, :pin b, :plot, :topo, :sk, :reset, :empty, :help.',
                '可用命令: :b1..:b5, :presets, :basic, :adv, :si, :eng, :wide, :pin a, :pin b, :plot, :topo, :sk, :reset, :empty, :help。',
            );
        },
        [
            store,
            handleOpenMaterialsModal,
            handleSelectBank,
            handleSetDisclosureMode,
            handleJumpToSkyrmionSolver,
            handleCommitPlots,
        ],
    );

    return (
        <div class="space-y-3 min-w-0">
            <ConsoleCommandHeader
                store={store}
                activeBank={activeBank}
                disclosureMode={disclosureMode}
                materialsModalOpen={materialsModalOpen}
                cmdHelpOpen={cmdHelpOpen}
                cmdFeedback={cmdFeedback}
                onOpenMaterialsModal={handleOpenMaterialsModal}
                onToggleCmdHelp={() => setCmdHelpOpen((prev) => !prev)}
                onSetCmdFeedback={setCmdFeedback}
                onSetDisclosureMode={handleSetDisclosureMode}
                onSelectBank={handleSelectBank}
                onPrefetchBank={ensureBankModuleLoaded}
                onExecuteCommand={handleExecuteCommand}
            />

            <div class={activeBank === 'statics' ? 'block min-w-0' : 'hidden'}>
                <BankStaticsMesh
                    store={store}
                    disclosureMode={disclosureMode}
                    onSetDisclosureMode={handleSetDisclosureMode}
                    snapshotsSubBankOpen={snapshotsOpenInBasic}
                    onToggleSnapshotsSubBank={() => setSnapshotsOpenInBasic((prev) => !prev)}
                    onJumpToSkyrmionSolver={handleJumpToSkyrmionSolver}
                    onOpenMaterialsModal={handleOpenMaterialsModal}
                />
            </div>

            {visitedBanks.has('secondary') ? (
                <div class={activeBank === 'secondary' ? 'block min-w-0' : 'hidden'}>
                    {SecondaryComp ? (
                        <SecondaryComp store={store} disclosureMode={disclosureMode} />
                    ) : (
                        <div
                            id="v5-panel-secondary"
                            role="tabpanel"
                            aria-labelledby="v5-tab-secondary"
                            class="border border-border rounded bg-background p-3 font-mono text-xs text-text-muted"
                        >
                            <Bi
                                en="Loading [B2] Dynamics, Spintronics, Thermal & Multiscale bank..."
                                zh="正在加载 [B2] 动力学、自旋电子、热效应与多尺度寄存器组..."
                            />
                        </div>
                    )}
                </div>
            ) : null}

            {visitedBanks.has('visuals') ? (
                <div class={activeBank === 'visuals' ? 'block min-w-0' : 'hidden'}>
                    {VisualsComp ? (
                        <VisualsComp
                            store={store}
                            disclosureMode={disclosureMode}
                            committedAstroidPlot={committedAstroidPlot}
                            onCommitPlots={handleCommitPlots}
                        />
                    ) : (
                        <div
                            id="v5-panel-visuals"
                            role="tabpanel"
                            aria-labelledby="v5-tab-visuals"
                            class="border border-border rounded bg-background p-3 font-mono text-xs text-text-muted"
                        >
                            <Bi
                                en="Loading [B3] Tier-2 Plots, 2D Topology & Skyrmion Worker bank..."
                                zh="正在加载 [B3] 解析图表、二维拓扑与斯格明子求解器寄存器组..."
                            />
                        </div>
                    )}
                </div>
            ) : null}

            {visitedBanks.has('mx3-squid') ? (
                <div class={activeBank === 'mx3-squid' ? 'block min-w-0' : 'hidden'}>
                    {Mx3SquidComp ? (
                        <Mx3SquidComp store={store} />
                    ) : (
                        <div
                            id="v5-panel-mx3-squid"
                            role="tabpanel"
                            aria-labelledby="v5-tab-mx3-squid"
                            class="border border-border rounded bg-background p-3 font-mono text-xs text-text-muted"
                        >
                            <Bi
                                en="Loading [B4] .mx3 Diagnostic Scanner & SQUID Converter bank..."
                                zh="正在加载 [B4] .mx3 诊断扫描器与 SQUID 换算寄存器组..."
                            />
                        </div>
                    )}
                </div>
            ) : null}

            {visitedBanks.has('materials-exports') ? (
                <div class={activeBank === 'materials-exports' ? 'block min-w-0' : 'hidden'}>
                    {MaterialsExportsComp ? (
                        <MaterialsExportsComp
                            store={store}
                            catalog={catalog}
                            catalogLoading={catalogLoading}
                            catalogError={catalogError}
                            onRequestLoadCatalog={requestLoadCatalog}
                            committedAstroidPlot={committedAstroidPlot}
                        />
                    ) : (
                        <div
                            id="v5-panel-materials-exports"
                            role="tabpanel"
                            aria-labelledby="v5-tab-materials-exports"
                            class="border border-border rounded bg-background p-3 font-mono text-xs text-text-muted"
                        >
                            <Bi
                                en="Loading [B5] Materials Catalog & Multi-Format Exports bank..."
                                zh="正在加载 [B5] 材料预设目录与多格式导出寄存器组..."
                            />
                        </div>
                    )}
                </div>
            ) : null}

            {materialsModalOpen ? (
                MaterialsModalComp ? (
                    <MaterialsModalComp
                        open={materialsModalOpen}
                        onClose={handleCloseMaterialsModal}
                        store={store}
                        catalog={catalog}
                        catalogLoading={catalogLoading}
                        catalogError={catalogError}
                        onRequestLoadCatalog={requestLoadCatalog}
                    />
                ) : (
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label={pickBilingual(
                            biCopy('Materials Explorer', '文献溯源材料预设目录'),
                            localeSignal.value,
                        )}
                        onClick={(e) => {
                            if (e.target === e.currentTarget) {
                                handleCloseMaterialsModal();
                            }
                        }}
                        style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
                        class="fixed inset-0 z-50 flex items-center justify-center p-4"
                    >
                        <div class="w-full max-w-xl border border-foreground rounded bg-background p-3 flex items-center justify-between gap-2 font-mono text-xs text-foreground">
                            <span>
                                <Bi
                                    en="Loading Materials Explorer (33 presets)..."
                                    zh="正在加载文献溯源材料预设库 (33 项)..."
                                />
                            </span>
                            <button
                                type="button"
                                onClick={handleCloseMaterialsModal}
                                class="border border-foreground rounded bg-background px-2 py-0.5 font-bold hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                            >
                                <Bi en="[ESC / CLOSE]" zh="[ESC / 关闭]" />
                            </button>
                        </div>
                    </div>
                )
            ) : null}
        </div>
    );
}
