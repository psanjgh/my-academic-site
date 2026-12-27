import '@preact/signals';
import type { ComponentType, JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import {
    Bi,
    createCalculatorStore,
    localeSignal,
    mountBrowserRuntime,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import {
    NotebookSectionCard,
    StatusBadge,
    formatScalarValue,
    gradeToBadgeTone,
    type NotebookDisclosureMode,
    type NotebookSectionId,
} from './NotebookPrimitives.tsx';
import { Section1Provenance } from './Section1Provenance.tsx';
import { Section2CoreScales } from './Section2CoreScales.tsx';

type LazySectionBodyProps = {
    readonly store: CalculatorStore;
    readonly disclosureMode: NotebookDisclosureMode;
};

type LazyBodyMap = {
    readonly sec3: ComponentType<LazySectionBodyProps> | null;
    readonly sec4: ComponentType<LazySectionBodyProps> | null;
    readonly sec5: ComponentType<LazySectionBodyProps> | null;
    readonly sec6: ComponentType<LazySectionBodyProps> | null;
};

const INITIAL_SECTION_OPEN: Readonly<Record<NotebookSectionId, boolean>> = Object.freeze({
    sec1: true,
    sec2: true,
    sec3: false,
    sec4: false,
    sec5: false,
    sec6: false,
});

const SECTION_ANCHOR_IDS: Readonly<Record<NotebookSectionId, string>> = Object.freeze({
    sec1: 'v3-sec-1',
    sec2: 'v3-sec-2',
    sec3: 'v3-sec-3',
    sec4: 'v3-sec-4',
    sec5: 'v3-sec-5',
    sec6: 'v3-sec-6',
});

export default function LabNotebookApp(): JSX.Element {
    const store = useMemo(() => createCalculatorStore(), []);
    const [disclosureMode, setDisclosureMode] = useState<NotebookDisclosureMode>('basic');
    const [openSections, setOpenSections] =
        useState<Readonly<Record<NotebookSectionId, boolean>>>(INITIAL_SECTION_OPEN);
    const [lazyBodies, setLazyBodies] = useState<LazyBodyMap>({
        sec3: null,
        sec4: null,
        sec5: null,
        sec6: null,
    });
    const [pendingScrollDomId, setPendingScrollDomId] = useState<string | null>(null);

    useEffect(() => {
        const runtimeHandle = mountBrowserRuntime({
            onDisposeCallbacks: [() => store.dispose()],
        });
        store.snapshots.hydrateFromStorage();
        if (typeof window !== 'undefined') {
            void store.hydratePermalinkAsync(window.location.search);
        }
        return () => {
            runtimeHandle.dispose();
        };
    }, [store]);

    // On-demand lazy chunk loading for §03-§06 expanded UI shells
    useEffect(() => {
        let cancelled = false;
        if (openSections.sec3 && lazyBodies.sec3 === null) {
            void import('./Section3MeshAndMx3.tsx').then((mod) => {
                if (!cancelled) {
                    setLazyBodies((prev) => ({ ...prev, sec3: mod.Section3MeshAndMx3Body }));
                }
            });
        }
        if (openSections.sec4 && lazyBodies.sec4 === null) {
            void import('./Section4Extensions.tsx').then((mod) => {
                if (!cancelled) {
                    setLazyBodies((prev) => ({ ...prev, sec4: mod.Section4ExtensionsBody }));
                }
            });
        }
        if (openSections.sec5 && lazyBodies.sec5 === null) {
            void import('./Section5Tier2Visuals.tsx').then((mod) => {
                if (!cancelled) {
                    setLazyBodies((prev) => ({ ...prev, sec5: mod.Section5Tier2VisualsBody }));
                }
            });
        }
        if (openSections.sec6 && lazyBodies.sec6 === null) {
            void import('./Section6Reproducibility.tsx').then((mod) => {
                if (!cancelled) {
                    setLazyBodies((prev) => ({ ...prev, sec6: mod.Section6ReproducibilityBody }));
                }
            });
        }
        return () => {
            cancelled = true;
        };
    }, [
        openSections.sec3,
        openSections.sec4,
        openSections.sec5,
        openSections.sec6,
        lazyBodies.sec3,
        lazyBodies.sec4,
        lazyBodies.sec5,
        lazyBodies.sec6,
    ]);

    // Smooth scroll to cell/section anchor once target lazy body mounts
    useEffect(() => {
        if (!pendingScrollDomId || typeof window === 'undefined' || typeof document === 'undefined') {
            return;
        }
        const raf = window.requestAnimationFrame(() => {
            const el = document.getElementById(pendingScrollDomId);
            if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                setPendingScrollDomId(null);
            }
        });
        return () => {
            window.cancelAnimationFrame(raf);
        };
    }, [pendingScrollDomId, lazyBodies, openSections]);

    const toggleSection = (id: NotebookSectionId): void => {
        setOpenSections((prev) => ({
            ...prev,
            [id]: !prev[id],
        }));
    };

    const setAllSections = (open: boolean): void => {
        setOpenSections({
            sec1: open,
            sec2: open,
            sec3: open,
            sec4: open,
            sec5: open,
            sec6: open,
        });
    };

    const resetToCoreSections = (): void => {
        setOpenSections(INITIAL_SECTION_OPEN);
    };

    const jumpToSectionOrCell = (sectionId: NotebookSectionId, targetDomId?: string): void => {
        setOpenSections((prev) => (prev[sectionId] ? prev : { ...prev, [sectionId]: true }));
        const domId = targetDomId ?? SECTION_ANCHOR_IDS[sectionId];
        setPendingScrollDomId(domId);
    };

    const locale = localeSignal.value;
    const isEng = store.unitSystem.value === 'engineering';
    const isWide = store.wideView.value;
    const mh = store.meshHealth.value;
    const workerStatus = store.skyrmionWorker.status.value;
    const committedPlots = store.committedPlots.value;
    const committedTopo = store.committedTopology.value;
    const skyResult = store.skyrmionWorker.result.value;
    const activeBranch = store.skyrmionWorker.activeBranch.value;
    const slotA = store.snapshots.slotA.value;
    const slotB = store.snapshots.slotB.value;
    const mx3Ready = store.promotionReadiness.mx3Codegen.value.ready;

    const anyTier2Stale =
        store.plotsStaleGuard.isStale.value ||
        store.topologyStaleGuard.isStale.value ||
        store.skyrmionStaleGuard.isStale.value;

    const tocItems: ReadonlyArray<{
        readonly id: NotebookSectionId;
        readonly num: string;
        readonly titleEn: string;
        readonly titleZh: string;
    }> = [
        { id: 'sec1', num: '01', titleEn: 'Provenance & Presets', titleZh: '溯源与预设' },
        { id: 'sec2', num: '02', titleEn: 'Core Scales', titleZh: '核心尺度' },
        { id: 'sec3', num: '03', titleEn: 'Mesh & .mx3 Audit', titleZh: '网格与审计' },
        { id: 'sec4', num: '04', titleEn: 'Extensions', titleZh: '进阶模块' },
        { id: 'sec5', num: '05', titleEn: 'Tier-2 Visuals & Skyrmion', titleZh: '图像与变分' },
        { id: 'sec6', num: '06', titleEn: 'A/B & Export', titleZh: '快照与导出' },
    ];

    // §03-§06 collapsed summary & badge telemetry (reactive straight from store)
    const nxVal = store.fields.Nx.siValue.value ?? 256;
    const nyVal = store.fields.Ny.siValue.value ?? 256;
    const nzVal = store.fields.Nz.siValue.value ?? 1;

    const sec3Badge = mh?.valid ? (
        <StatusBadge
            tone={gradeToBadgeTone(mh.activeGrade)}
            prefix={`MESH:${mh.activeGrade.toUpperCase()}`}
            monoText={mh.raw.cufft.allSmooth ? '7-smooth' : 'non-smooth'}
        />
    ) : (
        <StatusBadge tone="neutral" prefix="MESH" en="Pending Statics" zh="待静磁参数" />
    );

    const sec3CollapsedSummary = mh?.valid ? (
        <span>
            {nxVal}x{nyVal}x{nzVal} | max(dx,dy)/l_min ={' '}
            {formatScalarValue(mh.lateralResolutionRatio.value, 3)} | dtheta ={' '}
            {mh.raw.dtheta_max_deg.status === 'ok' && mh.raw.dtheta_max_deg.value !== null
                ? `${formatScalarValue(mh.raw.dtheta_max_deg.value, 3)} deg`
                : 'IP'}{' '}
            | {mh.raw.cufft.allSmooth ? 'cuFFT:7-smooth' : 'cuFFT:non-smooth'} |{' '}
            {formatScalarValue(mh.raw.vramEstimateMB.value, 3)} MB
        </span>
    ) : (
        <Bi
            en="Pending valid core statics & positive grid | Includes 19-code .mx3 auditor"
            zh="待完善核心静磁参数与网格尺寸 | 含 19 类 .mx3 静态审计修复"
        />
    );

    const sec4Badge =
        store.enableSot.value || store.enableZhangLi.value ? (
            <StatusBadge
                tone="active"
                prefix="TORQUES"
                monoText={[
                    store.enableSot.value ? 'SOT' : '',
                    store.enableZhangLi.value ? 'Zhang-Li' : '',
                ]
                    .filter(Boolean)
                    .join('+')}
            />
        ) : (
            <StatusBadge tone="neutral" prefix="LAZY" en="4 Modules" zh="4 组按需模块" />
        );

    const bExtVal = store.fields.B_ext.siValue.value ?? 0;
    const tempVal = store.fields.T.siValue.value ?? 300;
    const sec4CollapsedSummary = (
        <Bi
            en={`FMR (B_ext = ${formatScalarValue(bExtVal * 1e3, 3)} mT) | SOT:${store.enableSot.value ? 'ON' : 'off'} ZL:${store.enableZhangLi.value ? 'ON' : 'off'} | T = ${formatScalarValue(tempVal, 4)} K | Atomistic Bridge`}
            zh={`铁磁共振 (B_ext = ${formatScalarValue(bExtVal * 1e3, 3)} mT) | SOT:${store.enableSot.value ? '开' : '关'} ZL:${store.enableZhangLi.value ? '开' : '关'} | T = ${formatScalarValue(tempVal, 4)} K | 跨尺度原子桥接`}
        />
    );

    const sec5Badge =
        workerStatus === 'solving' ? (
            <StatusBadge tone="active" prefix="WORKER" en="Solving..." zh="变分求解中..." />
        ) : anyTier2Stale ? (
            <StatusBadge tone="warn" prefix="STALE" en="Re-run Needed" zh="上游已变更" />
        ) : committedPlots || committedTopo || skyResult ? (
            <StatusBadge tone="pass" prefix="TIER-2" en="Committed" zh="已渲染" />
        ) : (
            <StatusBadge tone="neutral" prefix="ON-DEMAND" en="Explicit Run" zh="按需执行" />
        );

    const plotsSummary = store.plotsStaleGuard.isStale.value
        ? 'STALE'
        : committedPlots
          ? '4 SVG'
          : 'idle';
    const topoSummary = store.topologyStaleGuard.isStale.value
        ? 'STALE'
        : committedTopo
          ? `Q_BL=${formatScalarValue(committedTopo.evaluation.discretization?.Q_BL.value, 3)}`
          : 'idle';
    const skySummary =
        workerStatus === 'solving'
            ? 'SOLVING'
            : store.skyrmionStaleGuard.isStale.value
              ? 'STALE'
              : activeBranch
                ? `R_Sk=${formatScalarValue(activeBranch.R_Sk * 1e9, 3)} nm`
                : 'idle';

    const sec5CollapsedSummary = (
        <Bi
            en={`1D Plots: ${plotsSummary} | 2D L-TEM: ${topoSummary} | Skyrmion Worker: ${skySummary}`}
            zh={`一维曲线: ${plotsSummary} | 二维电镜: ${topoSummary} | 斯格明子变分: ${skySummary}`}
        />
    );

    const sec6Badge =
        slotA !== null || slotB !== null ? (
            <StatusBadge
                tone="active"
                prefix="SNAPSHOTS"
                monoText={[slotA ? 'A' : '', slotB ? 'B' : ''].filter(Boolean).join('+')}
            />
        ) : (
            <StatusBadge
                tone={mx3Ready ? 'pass' : 'warn'}
                prefix={mx3Ready ? 'EXPORT:READY' : 'EXPORT:GATE'}
                en="5 Formats"
                zh="5 种格式"
            />
        );

    const sec6CollapsedSummary = (
        <Bi
            en={`Slots: A=${slotA ? slotA.label : 'empty'} | B=${slotB ? slotB.label : 'empty'} | .mx3:${mx3Ready ? 'READY' : 'HOLD'} | .mx3 / .tex / .md / .json / .svg`}
            zh={`快照: A=${slotA ? slotA.label : '空'} | B=${slotB ? slotB.label : '空'} | .mx3:${mx3Ready ? '就绪' : '门控'} | .mx3 / .tex / .md / .json / .svg`}
        />
    );

    const Sec3Body = lazyBodies.sec3;
    const Sec4Body = lazyBodies.sec4;
    const Sec5Body = lazyBodies.sec5;
    const Sec6Body = lazyBodies.sec6;

    return (
        <div class="space-y-1.5 min-w-0 max-w-full">
            {/* Deduplicated Single-Row Sticky Lab Notebook Toolbar (Section TOC + Sheet Controls) */}
            <nav
                aria-label={
                    locale === 'zh-CN'
                        ? '科研计算单章节索引与全局模式控制'
                        : 'Lab notebook section index and sheet controls'
                }
                class="sticky top-0 lg:top-12 z-10 border border-border rounded bg-background px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5 min-w-0"
            >
                {/* Left: Compact §01-§06 Section Jump TOC + Core/All Disclosure */}
                <div class="flex items-center gap-1 flex-wrap min-w-0">
                    {tocItems.map((item) => (
                        <button
                            key={item.id}
                            type="button"
                            title={locale === 'zh-CN' ? `§${item.num} ${item.titleZh}` : `§${item.num} ${item.titleEn}`}
                            onClick={() => jumpToSectionOrCell(item.id)}
                            class={`font-mono tabular-nums text-xs px-2 py-0.5 rounded border cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                                openSections[item.id]
                                    ? 'border-foreground text-foreground font-semibold bg-background hover:border-accent hover:text-accent'
                                    : 'border-border text-text-muted bg-background hover:border-accent hover:text-accent'
                            }`}
                        >
                            §{item.num}
                        </button>
                    ))}

                    <button
                        type="button"
                        onClick={resetToCoreSections}
                        class="font-mono text-xs px-2 py-0.5 border border-border rounded bg-background text-text-muted hover:border-accent hover:text-accent cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                        <Bi en="Core" zh="仅核心" />
                    </button>
                    <button
                        type="button"
                        onClick={() => setAllSections(true)}
                        class="font-mono text-xs px-2 py-0.5 border border-border rounded bg-background text-text-muted hover:border-accent hover:text-accent cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                        <Bi en="All" zh="全展开" />
                    </button>

                    {store.invalidDraftFields.value.length > 0 && (
                        <StatusBadge
                            tone="fail"
                            prefix="INPUT ERR"
                            monoText={store.invalidDraftFields.value.join(', ')}
                        />
                    )}
                </div>

                {/* Right: Basic / Advanced Disclosure, Unit System & Wide View */}
                <div class="flex items-center gap-1.5 flex-wrap">
                    <div
                        role="group"
                        aria-label={
                            locale === 'zh-CN' ? '计算单信息披露层级' : 'Notebook disclosure level'
                        }
                        class="inline-flex items-center border border-border rounded overflow-hidden"
                    >
                        <button
                            type="button"
                            aria-pressed={disclosureMode === 'basic'}
                            onClick={() => setDisclosureMode('basic')}
                            class={`text-xs px-2 py-0.5 cursor-pointer transition-colors ${
                                disclosureMode === 'basic'
                                    ? 'bg-accent text-background font-semibold'
                                    : 'bg-background text-foreground hover:text-accent'
                            }`}
                        >
                            <Bi en="Basic" zh="常用" />
                        </button>
                        <button
                            type="button"
                            aria-pressed={disclosureMode === 'advanced'}
                            onClick={() => setDisclosureMode('advanced')}
                            class={`text-xs px-2 py-0.5 border-l border-border cursor-pointer transition-colors ${
                                disclosureMode === 'advanced'
                                    ? 'bg-accent text-background font-semibold'
                                    : 'bg-background text-foreground hover:text-accent'
                            }`}
                        >
                            <Bi en="Advanced" zh="高级" />
                        </button>
                    </div>

                    <div
                        role="group"
                        aria-label={locale === 'zh-CN' ? '单位制切换' : 'Unit system mode'}
                        class="inline-flex items-center border border-border rounded overflow-hidden font-mono"
                    >
                        <button
                            type="button"
                            aria-pressed={isEng}
                            onClick={() => store.setUnitSystem('engineering')}
                            class={`text-xs px-2 py-0.5 cursor-pointer transition-colors ${
                                isEng
                                    ? 'bg-accent text-background font-semibold'
                                    : 'bg-background text-foreground hover:text-accent'
                            }`}
                        >
                            <Bi en="Eng" zh="工程" />
                        </button>
                        <button
                            type="button"
                            aria-pressed={!isEng}
                            onClick={() => store.setUnitSystem('si')}
                            class={`text-xs px-2 py-0.5 border-l border-border cursor-pointer transition-colors ${
                                !isEng
                                    ? 'bg-accent text-background font-semibold'
                                    : 'bg-background text-foreground hover:text-accent'
                            }`}
                        >
                            <Bi en="SI" zh="纯 SI" />
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={() => {
                            store.wideView.value = !store.wideView.value;
                        }}
                        aria-pressed={isWide}
                        class={`text-xs font-mono px-2 py-0.5 border rounded cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                            isWide
                                ? 'border-foreground text-foreground font-semibold bg-background hover:border-accent hover:text-accent'
                                : 'border-border text-text-muted bg-background hover:border-accent hover:text-accent'
                        }`}
                    >
                        {isWide ? (
                            <Bi en="Standard" zh="标准宽" />
                        ) : (
                            <Bi en="Wide" zh="宽屏" />
                        )}
                    </button>
                </div>
            </nav>

            {/* §01-§02 Synchronous Core Notebook Sheets (Both Clearly Visible Above y = 900px) */}
            <Section1Provenance
                store={store}
                disclosureMode={disclosureMode}
            />

            <Section2CoreScales
                store={store}
                isOpen={openSections.sec2}
                onToggle={() => toggleSection('sec2')}
                disclosureMode={disclosureMode}
                onJumpToMeshAudit={() => jumpToSectionOrCell('sec3')}
                onJumpToSkyrmionSolver={() => jumpToSectionOrCell('sec5', 'v3-cell-skyrmion')}
            />

            {/* §03-§06 Progressive Notebook Sheets (Collapsed by Default with Lazy-Split Expanded Bodies) */}
            <NotebookSectionCard
                id="v3-sec-3"
                sectionNumber="03"
                titleEn="Finite-Difference Mesh Discretization Health & .mx3 Script Auditor"
                titleZh="有限差分网格离散健康度诊断与本地 .mx3 脚本审计修复器"
                subtitleEn="Transparent lateral vs. active-vertical (Nz = 1) discretization checks, <= 20 deg wall angle guard, 7-smooth cuFFT prime audit, and static 19-code .mx3 repair."
                subtitleZh="透明区分横向与有效纵向（Nz = 1 零 z 导数）网格判据、<= 20 deg 畴壁相邻转角、7-smooth cuFFT 质因数校验及本地 19 类 .mx3 静态诊断与一键修复。"
                collapsedSummary={sec3CollapsedSummary}
                isOpen={openSections.sec3}
                onToggle={() => toggleSection('sec3')}
                statusBadge={sec3Badge}
            >
                {Sec3Body ? (
                    <Sec3Body store={store} disclosureMode={disclosureMode} />
                ) : (
                    <div class="text-xs font-mono text-text-muted">
                        <Bi en="Loading mesh & .mx3 worksheet..." zh="正在加载网格与脚本审计工作单..." />
                    </div>
                )}
            </NotebookSectionCard>

            <NotebookSectionCard
                id="v3-sec-4"
                sectionNumber="04"
                titleEn="Dynamics, Spintronics, Thermal & Multiscale Extensions"
                titleZh="磁动力学、自旋电子学力矩、热涨落标度与跨尺度原子桥接"
                subtitleEn="Split B lazy-loaded physical worksheets for Kittel FMR & sinc-FFT spectral sampling, SOT & Zhang-Li torques, Brown thermal noise & Callen-Callen scaling, and Heisenberg atomistic mapping."
                subtitleZh="按需异步加载的进阶物理工作单：Kittel 铁磁共振与 sinc-FFT 频谱采样诊断、SOT 与 Zhang-Li 自旋转移力矩、Brown 热噪声与 Callen-Callen 温度标度及原子晶格哈密顿量映射。"
                collapsedSummary={sec4CollapsedSummary}
                isOpen={openSections.sec4}
                onToggle={() => toggleSection('sec4')}
                statusBadge={sec4Badge}
            >
                {Sec4Body ? (
                    <Sec4Body store={store} disclosureMode={disclosureMode} />
                ) : (
                    <div class="text-xs font-mono text-text-muted">
                        <Bi en="Loading extension worksheets..." zh="正在加载进阶物理工作单..." />
                    </div>
                )}
            </NotebookSectionCard>

            <NotebookSectionCard
                id="v3-sec-5"
                sectionNumber="05"
                titleEn="Tier-2 Analytical Plots, 2D Spin-Texture / L-TEM & Skyrmion Variational Solver"
                titleZh="第二层解析曲线、二维自旋织构与洛伦兹电镜画布及有限厚度斯格明子变分求解器"
                subtitleEn="Two-tier on-demand visual & numerical kernels: pure Preact <svg> figures, HiDPI <canvas> spin & zero-tilt Fresnel L-TEM painters, and cancellable Web Worker Hankel-Bessel variational minimization."
                subtitleZh="两层显式触发计算架构：纯 Preact <svg> 矢量图、HiDPI <canvas> 实空间自旋与零倾角 Fresnel L-TEM 模拟画布，以及支持中途取消的 Web Worker 有限厚度非局域静磁变分求解器。"
                collapsedSummary={sec5CollapsedSummary}
                isOpen={openSections.sec5}
                onToggle={() => toggleSection('sec5')}
                statusBadge={sec5Badge}
            >
                {Sec5Body ? (
                    <Sec5Body store={store} disclosureMode={disclosureMode} />
                ) : (
                    <div class="text-xs font-mono text-text-muted">
                        <Bi en="Loading Tier-2 visual & solver worksheets..." zh="正在加载第二层图像与变分求解器..." />
                    </div>
                )}
            </NotebookSectionCard>

            <NotebookSectionCard
                id="v3-sec-6"
                sectionNumber="06"
                titleEn="Reproducibility Record: A/B Baseline Diffs, Permalink & Publication Exports"
                titleZh="科研可复现记录：A/B 基线快照差分、永久分享链接与出版级多格式导出"
                subtitleEn="Pin A/B reference baselines in localStorage with live relative deltas, generate deterministic schema-versioned URLs, and download .mx3, LaTeX booktabs, Markdown, JSON, and vector .svg artifacts."
                subtitleZh="支持本地持久化 A/B 参考快照与实时相对偏差表、确定性 URL 参数编码，以及一键安全下载 .mx3 仿真脚本、LaTeX booktabs 三线表、Markdown、JSON 与独立出版级 .svg。"
                collapsedSummary={sec6CollapsedSummary}
                isOpen={openSections.sec6}
                onToggle={() => toggleSection('sec6')}
                statusBadge={sec6Badge}
            >
                {Sec6Body ? (
                    <Sec6Body store={store} disclosureMode={disclosureMode} />
                ) : (
                    <div class="text-xs font-mono text-text-muted">
                        <Bi en="Loading reproducibility & export tools..." zh="正在加载快照与导出工作单..." />
                    </div>
                )}
            </NotebookSectionCard>
        </div>
    );
}
