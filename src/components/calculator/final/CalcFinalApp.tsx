import '@preact/signals';
import './calc-final.css';

import type { JSX } from 'preact';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Bi, biCopy } from '../../../utils/calculator/bi.ts';
import type { SvgPlotDocument } from '../../../utils/calculator/chartsSvg.ts';
import { analyzeMx3ScriptAsync } from '../../../utils/calculator/lazyEngines.ts';
import { localeSignal, mountBrowserRuntime } from '../../../utils/calculator/runtime.ts';
import {
    createCalculatorStoreCore,
    type CalculatorStore,
} from '../../../utils/calculator/storeCore.ts';
import type { CalculatorFieldKey } from '../../../utils/calculator/types.ts';
import { CoreDesignView, type CoreFocusFieldRequest } from './CoreDesignView.tsx';
import { BTN_SMALL, BTN_SMALL_PRIMARY, FinalPill } from './FinalPrimitives.tsx';
import { FinalToolbarHeader } from './FinalToolbarHeader.tsx';
import type { ImportedOvfPayload } from './SubLabOvfPost.tsx';
import { finalAsyncViews, useFinalAsyncViewsVersion } from './asyncViewLoader.ts';
import {
    FINAL_TABS,
    applyExtractedMx3ToStore,
    recommendLabsForMx3Report,
    type AnyLabSubTabId,
    type DynamicsSubTabId,
    type ExportsSubTabId,
    type FinalDisclosureMode,
    type FinalTabId,
    type Mx3ImportedState,
    type Mx3ThermalSubTabId,
    type ParamConverterFocusRequest,
    type ParamConverterFocusTarget,
    type ParamConvertersSubTabId,
    type PlotsSubTabId,
} from './finalTypes.ts';

const ADVANCED_ONLY_CORE_FIELDS: ReadonlySet<CalculatorFieldKey> = new Set<CalculatorFieldKey>([
    'Lx',
    'Ly',
    'Lz',
    'g_factor',
    'B_ext',
    'theta_B_deg',
    'phi_B_deg',
    'B_z',
]);

function hasDraggedFiles(dt: DataTransfer | null | undefined): boolean {
    if (!dt || !dt.types) return false;
    const typesList = Array.from(dt.types);
    for (let i = 0; i < typesList.length; i++) {
        const t = typesList[i];
        if (t === 'Files' || t === 'application/x-moz-file') {
            return true;
        }
    }
    return false;
}

function LabWorkspaceLoadingSkeleton(props: { readonly tabId: FinalTabId }): JSX.Element {
    const tabMeta = FINAL_TABS.find((t) => t.id === props.tabId);
    return (
        <div
            id={`cf-panel-${props.tabId}`}
            role="tabpanel"
            aria-labelledby={`cf-tab-${props.tabId}`}
            aria-busy="true"
            data-lab-loading={props.tabId}
            class="space-y-3 min-w-0"
        >
            <div class="cf-module-deck p-2.5 space-y-2 cf-skeleton-pulse">
                <div class="flex items-center justify-between gap-2 text-xs">
                    <span class="font-semibold text-foreground">
                        {tabMeta ? <Bi text={tabMeta.label} /> : null}
                    </span>
                    <span class="text-text-muted">
                        <Bi
                            en="Loading specialized workspace module..."
                            zh="正在按需加载专项计算模块..."
                        />
                    </span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div class="h-12 rounded border border-border bg-background" />
                    <div class="h-12 rounded border border-border bg-background" />
                </div>
            </div>
            <div class="border border-border rounded bg-background p-4 space-y-3 cf-skeleton-pulse">
                <div class="h-5 w-48 rounded bg-surface border border-border" />
                <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <div class="lg:col-span-5 h-44 rounded bg-surface border border-border" />
                    <div class="lg:col-span-7 h-44 rounded bg-surface border border-border" />
                </div>
            </div>
        </div>
    );
}

function LabWorkspaceErrorCard(props: {
    readonly tabId: Exclude<FinalTabId, 'core-design'>;
    readonly errorMessage: string;
    readonly onRetry: () => void;
    readonly onBackToCore: () => void;
}): JSX.Element {
    const tabMeta = FINAL_TABS.find((t) => t.id === props.tabId);
    return (
        <div
            id={`cf-panel-${props.tabId}`}
            role="tabpanel"
            aria-labelledby={`cf-tab-${props.tabId}`}
            data-lab-load-error={props.tabId}
            class="border-2 border-foreground rounded bg-background p-4 space-y-2.5 text-xs min-w-0"
        >
            <div class="flex items-center gap-2 flex-wrap">
                <FinalPill tone="fail">
                    <Bi en="Module Load Failed" zh="专项模块加载失败" />
                </FinalPill>
                {tabMeta ? (
                    <span class="font-semibold text-foreground">
                        <Bi text={tabMeta.label} />
                    </span>
                ) : null}
            </div>
            <p class="m-0 cf-sublabel text-text-muted break-words">
                <Bi
                    en={`Network or module loading error (${props.errorMessage}). Select "Retry Load" or switch to another workspace without losing your active parameters.`}
                    zh={`网络或专项模块加载异常（${props.errorMessage}）。点击“重试加载模块”即可重新请求，当前所有物理参数均安全保留。`}
                />
            </p>
            <div class="flex items-center gap-2 flex-wrap">
                <button
                    type="button"
                    data-action="retry-lab-load"
                    onClick={props.onRetry}
                    class={BTN_SMALL_PRIMARY}
                >
                    <Bi en="Retry Load" zh="重试加载模块" />
                </button>
                <button type="button" onClick={props.onBackToCore} class={BTN_SMALL}>
                    <Bi en="Return to Core Design" zh="返回基础仿真设计" />
                </button>
            </div>
        </div>
    );
}

export interface LocaleDocumentMeta {
    readonly titleEn: string;
    readonly titleZh: string;
    readonly descriptionEn: string;
    readonly descriptionZh: string;
}

/**
 * Ensures at least one Thiele-driving torque channel (`SOT` or bulk `Zhang-Li`) is active
 * before jumping from Module 02 Skyrmion Variational Solver to `#cf-skyrmion-thiele`,
 * enabling `SOT` when neither channel is ON so the jump never lands on a hidden panel.
 * Returns `true` if `SOT` was auto-enabled, or `false` if a driving channel was already ON.
 */
export function ensureThieleDrivingTorqueForJump(store: CalculatorStore): boolean {
    if (!store.enableSot.value && !store.enableZhangLi.value) {
        store.enableSot.value = true;
        return true;
    }
    return false;
}

export interface CalcFinalAppProps {
    readonly localeDocumentMeta?: LocaleDocumentMeta;
}

export default function CalcFinalApp(props?: CalcFinalAppProps): JSX.Element {
    const store = useMemo(() => createCalculatorStoreCore(), []);
    const activeLocale = localeSignal.value;
    const docMeta = props?.localeDocumentMeta;
    const rootRef = useRef<HTMLDivElement | null>(null);

    // Keep live browser document.title and head description/OpenGraph metadata reactive on `en` <-> `zh-CN`
    // while strictly guarding `rootRef.current?.isConnected` and detaching on `astro:before-swap` so
    // Preact's post-paint `useEffect` cleanup never overwrites another route's `<head>` on View Transitions.
    useEffect(() => {
        if (!docMeta || typeof document === 'undefined') return;
        let detachedForSwap = false;
        const syncDocMeta = (): void => {
            if (detachedForSwap || !rootRef.current || !rootRef.current.isConnected) {
                return;
            }
            const htmlLang = document.documentElement?.getAttribute('lang') ?? activeLocale;
            const isZh = htmlLang.toLowerCase().startsWith('zh') || activeLocale === 'zh-CN';
            const nextTitle = isZh ? docMeta.titleZh : docMeta.titleEn;
            const nextDesc = isZh ? docMeta.descriptionZh : docMeta.descriptionEn;
            const nextOgLocale = isZh ? 'zh_CN' : 'en_US';
            const nextOgAlt = isZh ? 'en_US' : 'zh_CN';

            if (nextTitle) {
                document.title = nextTitle;
            }
            const updateMetaContent = (selector: string, content: string): void => {
                if (!content) return;
                const el = document.head?.querySelector<HTMLMetaElement>(selector);
                if (el) {
                    el.setAttribute('content', content);
                }
            };
            updateMetaContent('meta[name="title"]', nextTitle);
            updateMetaContent('meta[name="description"]', nextDesc);
            updateMetaContent('meta[property="og:title"]', nextTitle);
            updateMetaContent('meta[property="og:description"]', nextDesc);
            updateMetaContent('meta[property="og:locale"]', nextOgLocale);
            updateMetaContent('meta[property="og:locale:alternate"]', nextOgAlt);
            updateMetaContent('meta[name="twitter:title"]', nextTitle);
            updateMetaContent('meta[name="twitter:description"]', nextDesc);
        };

        let langObserver: MutationObserver | null = null;
        const detachMetaSync = (): void => {
            detachedForSwap = true;
            document.removeEventListener('astro:page-load', syncDocMeta);
            document.removeEventListener('astro:before-swap', detachMetaSync);
            langObserver?.disconnect();
            langObserver = null;
        };

        syncDocMeta();
        document.addEventListener('astro:page-load', syncDocMeta);
        document.addEventListener('astro:before-swap', detachMetaSync);
        if (typeof MutationObserver !== 'undefined' && document.documentElement) {
            langObserver = new MutationObserver(() => {
                syncDocMeta();
            });
            langObserver.observe(document.documentElement, {
                attributes: true,
                attributeFilter: ['lang'],
            });
        }
        return () => {
            detachMetaSync();
        };
    }, [activeLocale, docMeta]);

    const [activeTab, setActiveTab] = useState<FinalTabId>('core-design');
    const [paramConvSubTab, setParamConvSubTab] =
        useState<ParamConvertersSubTabId>('squid-converter');
    const [plotsSubTab, setPlotsSubTab] = useState<PlotsSubTabId>('plots-1d');
    const [dynamicsSubTab, setDynamicsSubTab] = useState<DynamicsSubTabId>('spintronics');
    const [mx3ThermalSubTab, setMx3ThermalSubTab] = useState<Mx3ThermalSubTabId>('mx3-audit');
    const [exportsSubTab, setExportsSubTab] = useState<ExportsSubTabId>('exports');
    const [converterFocusReq, setConverterFocusReq] =
        useState<ParamConverterFocusRequest | null>(null);

    const [disclosureMode, setDisclosureMode] = useState<FinalDisclosureMode>('basic');
    const [materialsOpen, setMaterialsOpen] = useState(false);
    const [committedAstroidPlot, setCommittedAstroidPlot] = useState<SvgPlotDocument | null>(null);
    const [mx3ImportState, setMx3ImportState] = useState<Mx3ImportedState | null>(null);
    const [importedOvfState, setImportedOvfState] = useState<ImportedOvfPayload | null>(null);
    const [isDraggingFile, setIsDraggingFile] = useState(false);
    const [focusFieldRequest, setFocusFieldRequest] = useState<CoreFocusFieldRequest | null>(null);

    // Subscribe to race-safe, tear-free async view registry transitions
    useFinalAsyncViewsVersion();

    const modalTriggerRef = useRef<HTMLButtonElement | null>(null);
    const dragDepthRef = useRef(0);

    const handleNavigateTab = useCallback((tab: FinalTabId, subTab?: AnyLabSubTabId): void => {
        if (tab !== 'core-design') {
            void finalAsyncViews.load(tab).catch(() => {
                // Captured inside finalAsyncViews.getError(tab) for retry UI.
            });
            if (tab === 'plots-solvers' && subTab === 'topology-2d') {
                void finalAsyncViews.load('topology-2d').catch(() => {});
            }
            if (tab === 'mx3-thermal' && subTab === 'ovf-post') {
                void finalAsyncViews.load('ovf-post').catch(() => {});
            }
        }
        if (subTab !== undefined) {
            if (subTab === 'squid-converter' || subTab === 'multiscale') {
                setParamConvSubTab(subTab);
            } else if (
                subTab === 'plots-1d' ||
                subTab === 'topology-2d' ||
                subTab === 'skyrmion-solver'
            ) {
                setPlotsSubTab(subTab);
            } else if (subTab === 'fmr-dynamics' || subTab === 'spintronics') {
                setDynamicsSubTab(subTab);
            } else if (
                subTab === 'mx3-audit' ||
                subTab === 'ovf-post' ||
                subTab === 'thermal'
            ) {
                setMx3ThermalSubTab(subTab);
            } else if (subTab === 'exports' || subTab === 'ab-compare') {
                setExportsSubTab(subTab);
            }
        }
        setActiveTab(tab);
    }, []);

    const handleJumpToKittelPlot = useCallback((): void => {
        const loadTask = finalAsyncViews.load('plots-solvers').catch(() => {});
        setDisclosureMode('advanced');
        setPlotsSubTab('plots-1d');
        setActiveTab('plots-solvers');
        if (typeof window !== 'undefined') {
            void loadTask.then(() => {
                window.setTimeout(() => {
                    document
                        .getElementById('cf-plot-kittel-fmr')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }, 60);
            });
        }
    }, []);

    const handleJumpToSkyrmionSolver = useCallback((): void => {
        const loadTask = finalAsyncViews.load('plots-solvers').catch(() => {});
        setPlotsSubTab('skyrmion-solver');
        setActiveTab('plots-solvers');
        if (typeof window !== 'undefined') {
            void loadTask.then(() => {
                window.setTimeout(() => {
                    document
                        .getElementById('cf-subpanel-skyrmion-solver')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 60);
            });
        }
    }, []);

    const handleJumpToThieleDynamics = useCallback((): void => {
        const loadTask = finalAsyncViews.load('dynamics-spintronics').catch(() => {});
        ensureThieleDrivingTorqueForJump(store);
        setDisclosureMode('advanced');
        setDynamicsSubTab('spintronics');
        setActiveTab('dynamics-spintronics');
        if (typeof window !== 'undefined') {
            void loadTask.then(() => {
                window.setTimeout(() => {
                    document
                        .getElementById('cf-skyrmion-thiele')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }, 60);
            });
        }
    }, [store]);
    const handleOpenParamConverter = useCallback((target: ParamConverterFocusTarget): void => {
        const subTab: ParamConvertersSubTabId =
            target === 'squid-ms' ? 'squid-converter' : 'multiscale';
        void finalAsyncViews.load('param-converters').catch(() => {});
        setParamConvSubTab(subTab);
        setActiveTab('param-converters');
        setConverterFocusReq((prev) => ({
            target,
            seq: (prev?.seq ?? 0) + 1,
        }));
    }, []);

    const handleJumpToField = useCallback(
        (fieldKey: CalculatorFieldKey): void => {
            if (
                fieldKey === 'Lx' ||
                fieldKey === 'Ly' ||
                fieldKey === 'Lz'
            ) {
                store.setDemagOverrideMode('aharoni-prism');
            }
            if (ADVANCED_ONLY_CORE_FIELDS.has(fieldKey)) {
                void finalAsyncViews.load('core-advanced-drawers').catch(() => {});
                setDisclosureMode('advanced');
            }
            setActiveTab('core-design');
            setFocusFieldRequest((prev) => ({
                fieldKey,
                seq: (prev?.seq ?? 0) + 1,
            }));
        },
        [store],
    );

    // Ensure active lab chunk is requested if activeTab changes via non-click pathway
    useEffect(() => {
        if (activeTab === 'core-design') return;
        if (
            !finalAsyncViews.getResolved(activeTab) &&
            !finalAsyncViews.isLoading(activeTab) &&
            finalAsyncViews.getError(activeTab) === null
        ) {
            void finalAsyncViews.load(activeTab).catch(() => {});
        }
    }, [activeTab]);

    // Mount browser runtime, hydrate localStorage snapshots WITHOUT auto-activating stale comparison deltas,
    // and hydrate URL query permalink on client mount.
    useEffect(() => {
        const runtime = mountBrowserRuntime();
        store.snapshots.hydrateFromStorage();
        // Clean A/B diff rule: never auto-enable snapshot deltas on initial load
        store.snapshots.selectComparisonSlot(null);

        if (typeof window !== 'undefined' && window.location.search.length > 1) {
            void store.hydratePermalinkAsync(window.location.search);
        }

        return () => {
            runtime.dispose();
            store.dispose();
        };
    }, [store]);

    const handleOpenMaterialsModal = useCallback((triggerEl: HTMLButtonElement | null): void => {
        modalTriggerRef.current = triggerEl;
        setMaterialsOpen(true);
        void finalAsyncViews.load('materials-modal').catch(() => {});
    }, []);

    const handleCloseMaterialsModal = useCallback((): void => {
        setMaterialsOpen(false);
        const isCoarseTouch =
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(hover: none) and (pointer: coarse)').matches;
        if (!isCoarseTouch) {
            modalTriggerRef.current?.focus({ preventScroll: true });
        }
    }, []);

    const handleImportMx3Text = useCallback(
        async (fileName: string, rawText: string): Promise<void> => {
            const trimmed = rawText.trim();
            if (trimmed.length === 0) {
                setMx3ImportState({
                    ok: false,
                    fileName,
                    script: '',
                    report: null,
                    appliedSummary: [],
                    recommendations: [],
                    message: biCopy(
                        'File is empty; existing calculator parameters were kept unchanged.',
                        '文件为空，未导入任何参数，当前计算器设置保持不变。',
                    ),
                });
                return;
            }

            // Guard against binary files (> 0 NUL bytes in probe window)
            let nulCount = 0;
            const probeLen = Math.min(trimmed.length, 2048);
            for (let i = 0; i < probeLen; i++) {
                if (trimmed.charCodeAt(i) === 0) nulCount++;
            }
            if (nulCount > 0) {
                setMx3ImportState({
                    ok: false,
                    fileName,
                    script: '',
                    report: null,
                    appliedSummary: [],
                    recommendations: [],
                    message: biCopy(
                        'Binary or non-text file rejected; please select a UTF-8 .mx3 script.',
                        '检测到二进制或非文本文件，请选择 UTF-8 编码的 .mx3 脚本。',
                    ),
                });
                return;
            }

            try {
                const report = await analyzeMx3ScriptAsync(rawText, {
                    demagMode: store.demagMode.value,
                });
                const applied = applyExtractedMx3ToStore(store, report);
                const recommendations = recommendLabsForMx3Report(report);

                if (applied.length === 0) {
                    setMx3ImportState({
                        ok: false,
                        fileName,
                        script: rawText,
                        report,
                        appliedSummary: [],
                        recommendations,
                        message: biCopy(
                            'No recognized MuMax3 parameter assignments found; existing inputs preserved.',
                            '未识别到有效的 MuMax3 参数赋值，当前输入保持不变。',
                        ),
                    });
                    return;
                }

                setMx3ImportState({
                    ok: true,
                    fileName,
                    script: rawText,
                    report,
                    appliedSummary: applied,
                    recommendations,
                    message: biCopy(
                        `Applied ${applied.length} group(s)`,
                        `已填入 ${applied.length} 组参数`,
                    ),
                });
            } catch (err: unknown) {
                setMx3ImportState({
                    ok: false,
                    fileName,
                    script: '',
                    report: null,
                    appliedSummary: [],
                    recommendations: [],
                    message: biCopy(
                        `Could not parse .mx3 file: ${err instanceof Error ? err.message : String(err)}`,
                        `解析 .mx3 文件失败: ${err instanceof Error ? err.message : String(err)}`,
                    ),
                });
            }
        },
        [store],
    );

    const MAX_MX3_IMPORT_BYTES = 5 * 1024 * 1024;
    const MAX_OVF_IMPORT_BYTES = 128 * 1024 * 1024;

    const handleImportMx3File = useCallback(
        (file: File): void => {
            if (/\.(ovf|omf|ohf|oef)$/i.test(file.name)) {
                if (file.size > MAX_OVF_IMPORT_BYTES) {
                    setImportedOvfState((prev) => ({
                        fileName: file.name,
                        buffer: null,
                        oversizedBytes: file.size,
                        seq: (prev?.seq ?? 0) + 1,
                    }));
                    handleNavigateTab('mx3-thermal', 'ovf-post');
                    return;
                }
                void file.arrayBuffer().then(
                    (buffer) => {
                        setImportedOvfState((prev) => ({
                            fileName: file.name,
                            buffer,
                            seq: (prev?.seq ?? 0) + 1,
                        }));
                        handleNavigateTab('mx3-thermal', 'ovf-post');
                    },
                    () => {
                        setImportedOvfState((prev) => ({
                            fileName: file.name,
                            buffer: null,
                            readError: true,
                            seq: (prev?.seq ?? 0) + 1,
                        }));
                        handleNavigateTab('mx3-thermal', 'ovf-post');
                    },
                );
                return;
            }

            if (file.size > MAX_MX3_IMPORT_BYTES) {
                setMx3ImportState({
                    ok: false,
                    fileName: file.name,
                    script: '',
                    report: null,
                    appliedSummary: [],
                    recommendations: [],
                    message: biCopy(
                        'File exceeds 5 MB limit; please select a plain-text .mx3 script.',
                        '文件超过 5 MB 大小上限，请选择纯文本 .mx3 脚本。',
                    ),
                });
                return;
            }
            void file.text().then(
                (text) => handleImportMx3Text(file.name, text),
                () => {
                    setMx3ImportState({
                        ok: false,
                        fileName: file.name,
                        script: '',
                        report: null,
                        appliedSummary: [],
                        recommendations: [],
                        message: biCopy(
                            'Failed to read local file from disk.',
                            '读取本地文件失败。',
                        ),
                    });
                },
            );
        },
        [handleImportMx3Text, handleNavigateTab],
    );

    const handleDragEnter = useCallback((e: DragEvent): void => {
        if (!hasDraggedFiles(e.dataTransfer)) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setIsDraggingFile(true);
    }, []);

    const handleDragOver = useCallback((e: DragEvent): void => {
        if (!hasDraggedFiles(e.dataTransfer)) return;
        e.preventDefault();
        if (e.dataTransfer) {
            e.dataTransfer.dropEffect = 'copy';
        }
        setIsDraggingFile(true);
    }, []);

    const handleDragLeave = useCallback((e: DragEvent): void => {
        if (!hasDraggedFiles(e.dataTransfer) && dragDepthRef.current === 0) return;
        e.preventDefault();
        if (e.relatedTarget === null || (e.clientX <= 0 && e.clientY <= 0)) {
            dragDepthRef.current = 0;
            setIsDraggingFile(false);
            return;
        }
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) {
            setIsDraggingFile(false);
        }
    }, []);

    const handleDragEnd = useCallback((): void => {
        dragDepthRef.current = 0;
        setIsDraggingFile(false);
    }, []);

    const handleDrop = useCallback(
        (e: DragEvent): void => {
            if (!hasDraggedFiles(e.dataTransfer) && dragDepthRef.current === 0) return;
            e.preventDefault();
            dragDepthRef.current = 0;
            setIsDraggingFile(false);
            const file = e.dataTransfer?.files?.[0];
            if (!file) return;
            handleImportMx3File(file);
        },
        [handleImportMx3File],
    );

    useEffect(() => {
        if (typeof window === 'undefined') return;
        window.addEventListener('dragenter', handleDragEnter);
        window.addEventListener('dragover', handleDragOver);
        window.addEventListener('dragleave', handleDragLeave);
        window.addEventListener('dragend', handleDragEnd);
        window.addEventListener('drop', handleDrop);
        return () => {
            window.removeEventListener('dragenter', handleDragEnter);
            window.removeEventListener('dragover', handleDragOver);
            window.removeEventListener('dragleave', handleDragLeave);
            window.removeEventListener('dragend', handleDragEnd);
            window.removeEventListener('drop', handleDrop);
        };
    }, [handleDragEnter, handleDragOver, handleDragLeave, handleDragEnd, handleDrop]);

    const MaterialsModalComp = finalAsyncViews.getResolved('materials-modal');
    const materialsLoadError = finalAsyncViews.getError('materials-modal');

    const renderActiveWorkspace = (): JSX.Element => {
        if (activeTab === 'core-design') {
            return (
                <CoreDesignView
                    store={store}
                    disclosureMode={disclosureMode}
                    onSelectTab={handleNavigateTab}
                    onOpenConverter={handleOpenParamConverter}
                    onJumpToField={handleJumpToField}
                    focusFieldRequest={focusFieldRequest}
                />
            );
        }

        // Always check cached resolved view FIRST so returning to a loaded lab is 0 ms instant
        // even while another background chunk from a prior click is still in flight.
        if (activeTab === 'param-converters') {
            const Comp = finalAsyncViews.getResolved('param-converters');
            if (Comp) {
                return (
                    <Comp
                        store={store}
                        disclosureMode={disclosureMode}
                        activeSubTab={paramConvSubTab}
                        onSelectSubTab={setParamConvSubTab}
                        onReturnToCore={() => handleNavigateTab('core-design')}
                        focusRequest={converterFocusReq}
                        onRequestFocusTarget={setConverterFocusReq}
                    />
                );
            }
        } else if (activeTab === 'plots-solvers') {
            const Comp = finalAsyncViews.getResolved('plots-solvers');
            if (Comp) {
                return (
                    <Comp
                        store={store}
                        disclosureMode={disclosureMode}
                        committedAstroidPlot={committedAstroidPlot}
                        onCommitAstroidPlot={setCommittedAstroidPlot}
                        activeSubTab={plotsSubTab}
                        onSelectSubTab={setPlotsSubTab}
                        onJumpToField={handleJumpToField}
                        onJumpToThieleDynamics={handleJumpToThieleDynamics}
                    />
                );
            }
        } else if (activeTab === 'dynamics-spintronics') {
            const Comp = finalAsyncViews.getResolved('dynamics-spintronics');
            if (Comp) {
                return (
                    <Comp
                        store={store}
                        disclosureMode={disclosureMode}
                        activeSubTab={dynamicsSubTab}
                        onSelectSubTab={setDynamicsSubTab}
                        onJumpToKittelPlot={handleJumpToKittelPlot}
                        onJumpToSkyrmionSolver={handleJumpToSkyrmionSolver}
                    />
                );
            }
        } else if (activeTab === 'mx3-thermal') {
            const Comp = finalAsyncViews.getResolved('mx3-thermal');
            if (Comp) {
                return (
                    <Comp
                        store={store}
                        disclosureMode={disclosureMode}
                        importedMx3State={mx3ImportState}
                        importedOvf={importedOvfState}
                        activeSubTab={mx3ThermalSubTab}
                        onSelectSubTab={setMx3ThermalSubTab}
                        onJumpToField={handleJumpToField}
                        onNavigateExports={() =>
                            handleNavigateTab('exports-compare', 'exports')
                        }
                    />
                );
            }
        } else if (activeTab === 'exports-compare') {
            const Comp = finalAsyncViews.getResolved('exports-compare');
            if (Comp) {
                return (
                    <Comp
                        store={store}
                        disclosureMode={disclosureMode}
                        committedAstroidPlot={committedAstroidPlot}
                        activeSubTab={exportsSubTab}
                        onSelectSubTab={setExportsSubTab}
                        onJumpToField={handleJumpToField}
                        onNavigateMx3Ovf={() =>
                            handleNavigateTab('mx3-thermal', 'mx3-audit')
                        }
                    />
                );
            }
        }

        const labErr: unknown = finalAsyncViews.getError(activeTab);
        if (labErr !== null) {
            const errMsg = labErr instanceof Error ? labErr.message : String(labErr);
            return (
                <LabWorkspaceErrorCard
                    tabId={activeTab}
                    errorMessage={errMsg}
                    onRetry={() => {
                        void finalAsyncViews.retry(activeTab).catch(() => {});
                    }}
                    onBackToCore={() => handleNavigateTab('core-design')}
                />
            );
        }

        return <LabWorkspaceLoadingSkeleton tabId={activeTab} />;
    };

    return (
        <div ref={rootRef} data-calc-final-root class="cf-root relative space-y-2 min-w-0">
            {/* Global .mx3 Drag-and-Drop Dashed Overlay */}
            {isDraggingFile ? (
                <div
                    data-mx3-drop-overlay
                    class="fixed inset-4 z-40 pointer-events-none border-2 border-dashed border-accent rounded bg-background flex items-center justify-center p-6"
                    style={{ opacity: 0.96 }}
                >
                    <div class="text-center space-y-1">
                        <div class="cf-section-title text-base text-accent">
                            <Bi
                                en="Drop .mx3 Script or .ovf File for Local Audit & Conversion"
                                zh="松开鼠标以导入 .mx3 脚本或 .ovf 磁化文件进行本地解析"
                            />
                        </div>
                        <div class="cf-sublabel text-text-muted">
                            <Bi
                                en="100% local browser parsing (Msat, Aex, Ku1, Dind/Dbulk, J/SOT, Temp, FMR sinc, SetGridsize)"
                                zh="纯浏览器本地静态解析（自动提取 Msat, Aex, Ku1, Dind/Dbulk, 电流/SOT, 温度, FMR sinc 与网格设置）"
                            />
                        </div>
                    </div>
                </div>
            ) : null}

            <FinalToolbarHeader
                store={store}
                activeTab={activeTab}
                onSelectTab={handleNavigateTab}
                disclosureMode={disclosureMode}
                onChangeDisclosureMode={setDisclosureMode}
                onOpenMaterialsModal={handleOpenMaterialsModal}
                onImportMx3File={handleImportMx3File}
                mx3ImportState={mx3ImportState}
                onDismissMx3Import={() => setMx3ImportState(null)}
                onJumpToMx3AuditLab={() => handleNavigateTab('mx3-thermal', 'mx3-audit')}
            />

            {/* Main Active Workspace */}
            {renderActiveWorkspace()}

            {/* Lazy-Loaded Materials / Literature Preset Modal */}
            {materialsOpen ? (
                MaterialsModalComp ? (
                    <MaterialsModalComp
                        open={materialsOpen}
                        onClose={handleCloseMaterialsModal}
                        store={store}
                    />
                ) : (
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Loading presets"
                        onClick={(e) => {
                            if (e.target === e.currentTarget) handleCloseMaterialsModal();
                        }}
                        style={{ backgroundColor: 'rgba(0, 0, 0, 0.52)' }}
                        class="fixed inset-0 z-50 flex items-center justify-center p-4"
                    >
                        <div class="border border-foreground rounded bg-background px-5 py-4 space-y-2 text-xs text-text-muted">
                            {materialsLoadError !== null ? (
                                <>
                                    <div class="text-foreground font-medium">
                                        <Bi
                                            en="Failed to load literature presets dialog."
                                            zh="加载文献材料预设窗口失败。"
                                        />
                                    </div>
                                    <div class="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                void finalAsyncViews
                                                    .retry('materials-modal')
                                                    .catch(() => {});
                                            }}
                                            class={BTN_SMALL_PRIMARY}
                                        >
                                            <Bi en="Retry" zh="重试" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleCloseMaterialsModal}
                                            class={BTN_SMALL}
                                        >
                                            <Bi en="Close" zh="关闭" />
                                        </button>
                                    </div>
                                </>
                            ) : (
                                <Bi
                                    en="Loading literature presets..."
                                    zh="正在加载文献材料预设..."
                                />
                            )}
                        </div>
                    </div>
                )
            ) : null}
        </div>
    );
}
