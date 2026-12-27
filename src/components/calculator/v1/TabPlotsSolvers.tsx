/**
 * Module Tab 02: On-Demand Tier-2 Visual & Variational Solver Workspaces
 * (`src/components/calculator/v1/TabPlotsSolvers.tsx`).
 *
 * Strictly enforces Two-Tier Execution:
 * (a) 1D Analytical SVG Plots (`store.commitTier2Plots()` + optional committed 2D Astroid
 *     via `buildStonerWohlfarthAstroidPlot`) rendered as pure Preact `<svg>` VNodes
 *     with `.svg` download and visible `store.plotsStaleGuard` banner.
 * (b) 2D Topological Spin-Texture & Fresnel L-TEM (`store.commitTier2TopologyAsync()`)
 *     painted via HiDPI `paintSpinTextureCanvas` & `paintFresnelLtemCanvas` (quiver toggle,
 *     defocus `+1/-1`, analytical `Q`, discrete Berg-Luscher `Q_BL`, L-TEM verdict, clamp
 *     notice, MuMax3 snippet) + `store.topologyStaleGuard` banner.
 * (c) Finite-Thickness Skyrmion Variational Web Worker Solver (`store.commitTier2SkyrmionAsync()`)
 *     with `store.skyrmionWorker.status.value`, real mid-solve Cancel (`store.cancelSkyrmionSolve()`),
 *     instant `0 ms` bistable branch switching (`store.selectSkyrmionBranch(idx)`), energy unit
 *     selector, `E(R)` & `m_z(r)` SVG plots, branch diagnostics/warnings/MuMax3 advisor, and
 *     `store.skyrmionStaleGuard` banner.
 */

import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
    Bi,
    biCopy,
    buildStonerWohlfarthAstroidPlot,
    localeSignal,
    paintFresnelLtemCanvas,
    paintSpinTextureCanvas,
    pickBilingual,
    type CalculatorStore,
    type CanvasElementLike,
    type SkyrmionEnergyPlotUnit,
    type SvgPlotDocument,
} from '../../../utils/calculator/index.ts';
import type {
    CorePolarity,
    HelicityMode,
} from '../../../utils/micromag/skyrmionVariational.ts';
import type { TopologyWindingMode } from '../../../utils/micromag/topology.ts';
import {
    BTN_MICRO,
    BTN_PRIMARY,
    BTN_SECONDARY,
    NumericFieldCard,
    PromotionGateBanner,
    StaleResultBanner,
    StatusBadge,
} from './SharedPrimitives.tsx';
import { SvgPlotView } from './SvgPlotView.tsx';
import { copyToClipboardSafe, formatScalarReadout, type V1DisclosureMode } from './v1Types.ts';

export interface TabPlotsSolversProps {
    readonly store: CalculatorStore;
    readonly disclosureMode?: V1DisclosureMode;
    readonly focusSkyrmionNonce: number;
    readonly showAstroid: boolean;
    readonly onToggleAstroid: (next: boolean) => void;
    readonly committedAstroidPlot: SvgPlotDocument | null;
    readonly onCommitAstroidPlot: (doc: SvgPlotDocument | null) => void;
}

const CANVAS_CSS_SIZE = 248;

export function TabPlotsSolvers(props: TabPlotsSolversProps): JSX.Element {
    const {
        store,
        disclosureMode = 'basic',
        focusSkyrmionNonce,
        showAstroid,
        onToggleAstroid,
        committedAstroidPlot,
        onCommitAstroidPlot,
    } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const isWide = store.wideView.value;
    const f = store.fields;

    // 2D Topology Workspace local UI state
    const [topoBusy, setTopoBusy] = useState(false);
    const [showSamplingBoxControls, setShowSamplingBoxControls] = useState(false);
    const [showQuiver, setShowQuiver] = useState(true);
    const [defocusSign, setDefocusSign] = useState<1 | -1>(1);
    const [ltemMetrics, setLtemMetrics] = useState<{
        maxAbsCurlZ: number;
        maxGrayDeviation: number;
    } | null>(null);
    const [copiedTopoSnippet, setCopiedTopoSnippet] = useState(false);
    const spinCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const ltemCanvasRef = useRef<HTMLCanvasElement | null>(null);

    // Skyrmion Variational Solver local UI state
    const [copiedSkyrmionSnippet, setCopiedSkyrmionSnippet] = useState(false);
    const skyrmionSectionRef = useRef<HTMLElement | null>(null);

    useEffect(() => {
        if (focusSkyrmionNonce > 0 && skyrmionSectionRef.current) {
            skyrmionSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }, [focusSkyrmionNonce]);

    const committedPlots = store.committedPlots.value;
    const committedTopo = store.committedTopology.value;
    const skStatus = store.skyrmionWorker.status.value;
    const skResult = store.skyrmionWorker.result.value;
    const skSelectedIdx = store.skyrmionWorker.selectedBranchIndex.value;
    const skActiveBranch = store.skyrmionWorker.activeBranch.value;
    const skAdvisor = store.skyrmionWorker.activeMx3Advisor.value;
    const skErr = store.skyrmionWorker.errorMessage.value;
    const skEnergyUnit = store.skyrmionEnergyPlotUnit.value;

    // Re-paint committed 2D Spin Texture & Fresnel L-TEM canvases whenever committed grid or view flags change
    useEffect(() => {
        const grid = committedTopo?.sampledGrid;
        if (!grid || !grid.valid) {
            setLtemMetrics(null);
            return;
        }
        if (spinCanvasRef.current) {
            paintSpinTextureCanvas(
                spinCanvasRef.current as unknown as CanvasElementLike,
                grid,
                {
                    cssWidth: CANVAS_CSS_SIZE,
                    cssHeight: CANVAS_CSS_SIZE,
                    showQuiver,
                    targetArrowsPerAxis: 16,
                },
            );
        }
        if (ltemCanvasRef.current) {
            const committedR =
                (store.topologyStaleGuard.committedParams.value?.R_tex as number | undefined) ??
                undefined;
            const committedPeriodic =
                (store.topologyStaleGuard.committedParams.value?.periodic as boolean | undefined) ??
                false;
            const res = paintFresnelLtemCanvas(
                ltemCanvasRef.current as unknown as CanvasElementLike,
                grid,
                {
                    cssWidth: CANVAS_CSS_SIZE,
                    cssHeight: CANVAS_CSS_SIZE,
                    defocusSign,
                    ...(committedR !== undefined && committedR > 0
                        ? { characteristicLength_m: committedR }
                        : {}),
                    periodic: committedPeriodic,
                },
            );
            setLtemMetrics({
                maxAbsCurlZ: res.maxAbsCurlZ,
                maxGrayDeviation: res.maxGrayDeviation,
            });
        }
    }, [committedTopo, showQuiver, defocusSign, store.topologyStaleGuard.committedParams]);

    const handleCommitPlots = (): void => {
        const bKeffNow =
            store.coreStatics.value?.B_Keff.status === 'ok' &&
            store.coreStatics.value.B_Keff.value !== null
                ? store.coreStatics.value.B_Keff.value
                : 0;
        const res = store.commitTier2Plots();
        if (res !== null) {
            onCommitAstroidPlot(
                buildStonerWohlfarthAstroidPlot({
                    B_Keff_T: bKeffNow,
                }),
            );
        }
    };

    const handleCommitTopology = async (): Promise<void> => {
        setTopoBusy(true);
        try {
            await store.commitTier2TopologyAsync();
        } finally {
            setTopoBusy(false);
        }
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
        f.m.setSiValue(preset.m);
        f.helicity_deg.setSiValue(preset.helicityDeg);
        store.topologyWindingMode.value = preset.windingMode;
        store.topologyRadialWindingK.value = preset.k;
        store.topologyInPlaneBimeron.value = preset.bimeron;
    };

    const hasTopoBoxErr =
        f.topo_Nx.validationError.value !== null ||
        f.topo_Ny.validationError.value !== null ||
        f.topo_Lx.validationError.value !== null ||
        f.topo_Ly.validationError.value !== null;

    return (
        <div
            id="v1-panel-plots-solvers"
            role="tabpanel"
            aria-labelledby="v1-tab-plots-solvers"
            class="space-y-5 min-w-0"
        >
            {/* ==============================================================
                WORKSPACE A: 1D Analytical SVG Plots + Optional 2D SW Astroid
               ============================================================== */}
            <section class="border border-border rounded bg-background overflow-hidden">
                <div class="px-4 py-2.5 bg-background border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div class="space-y-0.5 min-w-0">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="font-mono text-xs font-bold text-accent">TIER-2A</span>
                            <h2 class="text-sm font-bold m-0">
                                <Bi
                                    en="1D Analytical Profiles & Resonance Curves (Pure SVG)"
                                    zh="一维解析畴壁、铁磁共振、翻转场与热标度曲线 (纯矢量 SVG)"
                                />
                            </h2>
                        </div>
                        <div class="text-xs text-text-muted">
                            <Bi
                                en="On-demand execution: plots remain pinned across live Tier-1 edits so you can inspect parameter sensitivity before refreshing."
                                zh="按需触发绘图：编辑第一层参数不会清空已生成曲线，便于对比并按需刷新。"
                            />
                        </div>
                    </div>

                    <div class="flex items-center gap-2 flex-wrap shrink-0">
                        <label class="inline-flex items-center gap-1.5 text-xs cursor-pointer select-none">
                            <input
                                type="checkbox"
                                checked={showAstroid}
                                onChange={(e) => onToggleAstroid(e.currentTarget.checked)}
                                class="accent-accent"
                            />
                            <Bi en="Include 2D SW Astroid" zh="包含二维 SW 星形线" />
                        </label>
                        <button
                            type="button"
                            disabled={!store.coreStatics.value?.valid}
                            onClick={handleCommitPlots}
                            class={BTN_PRIMARY}
                        >
                            <Bi
                                en={
                                    committedPlots
                                        ? 'Refresh 1D SVG Plots'
                                        : 'Generate 1D SVG Plots'
                                }
                                zh={committedPlots ? '刷新一维 SVG 曲线' : '生成一维 SVG 曲线'}
                            />
                        </button>
                    </div>
                </div>

                <div class="p-4 space-y-4">
                    <StaleResultBanner
                        guard={store.plotsStaleGuard}
                        workspaceLabel={biCopy('1D Analytical SVG Plots', '一维解析 SVG 图表')}
                        ctaLabel={biCopy('Refresh 1D Plots', '立即刷新图表')}
                        onRecompute={handleCommitPlots}
                        disabled={!store.coreStatics.value?.valid}
                    />

                    {!committedPlots ? (
                        <div class="border border-dashed border-border rounded bg-background p-6 text-center text-xs text-text-muted">
                            <Bi
                                en="Click 'Generate 1D SVG Plots' above to render Walker domain-wall discretization, Kittel FMR dispersion, Stoner-Wohlfarth switching, and Callen-Callen scaling."
                                zh="点击上方“生成一维 SVG 曲线”按钮，绘制畴壁网格采样剖面、Kittel FMR 色散、Stoner-Wohlfarth 翻转角依赖与 Callen-Callen 温度标度图。"
                            />
                        </div>
                    ) : (
                        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            <SvgPlotView
                                plot={committedPlots.domainWall}
                                filenameBase="domain_wall_profile"
                            />
                            <SvgPlotView
                                plot={committedPlots.kittelFmr}
                                filenameBase="kittel_fmr_dispersion"
                            />
                            <SvgPlotView
                                plot={committedPlots.stonerWohlfarth}
                                filenameBase="stoner_wohlfarth_switching"
                            />
                            <SvgPlotView
                                plot={committedPlots.callenCallen}
                                filenameBase="callen_callen_scaling"
                            />
                            {showAstroid && committedAstroidPlot ? (
                                <div class="lg:col-span-2 max-w-xl mx-auto w-full min-w-0">
                                    <SvgPlotView
                                        plot={committedAstroidPlot}
                                        filenameBase="stoner_wohlfarth_astroid"
                                    />
                                </div>
                            ) : null}
                        </div>
                    )}
                </div>
            </section>

            {/* ==============================================================
                WORKSPACE B: 2D Topological Spin-Texture & Fresnel L-TEM Lab
               ============================================================== */}
            <section class="border border-border rounded bg-background overflow-hidden">
                <div class="px-4 py-2.5 bg-background border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div class="space-y-0.5 min-w-0">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="font-mono text-xs font-bold text-accent">TIER-2B</span>
                            <h2 class="text-sm font-bold m-0">
                                <Bi
                                    en="2D Topological Spin-Texture, Berg-Luscher Q_BL & Zero-Tilt Fresnel L-TEM"
                                    zh="二维拓扑自旋织构、Berg-Luscher 离散拓扑荷与零倾角 Fresnel L-TEM 衬度"
                                />
                            </h2>
                        </div>
                        <div class="text-xs text-text-muted">
                            <Bi
                                en="Evaluates continuum Pontryagin Q vs lattice solid-angle Q_BL and simulates normal-incidence Fresnel defocus contrast governed by (curl m_perp)_z."
                                zh="对比连续极限拓扑荷 Q 与晶格立体角拓扑荷 Q_BL，并基于面内旋度 (curl m_perp)_z 模拟正入射洛伦兹电镜散焦衬度。"
                            />
                        </div>
                    </div>

                    <button
                        type="button"
                        disabled={topoBusy}
                        onClick={() => {
                            void handleCommitTopology();
                        }}
                        class={`${BTN_PRIMARY} shrink-0`}
                    >
                        <Bi
                            en={
                                topoBusy
                                    ? 'Sampling 2D Grid...'
                                    : committedTopo
                                      ? 'Refresh 2D Spin Texture'
                                      : 'Compute & Paint 2D Texture'
                            }
                            zh={
                                topoBusy
                                    ? '正在采样二维网格...'
                                    : committedTopo
                                      ? '刷新二维自旋织构'
                                      : '计算并绘制二维自旋织构'
                            }
                        />
                    </button>
                </div>

                <div class="p-4 space-y-4">
                    {/* Quick Topological Sector Templates */}
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="font-mono text-[11px] text-text-muted mr-1">
                                <Bi en="Ansatz:" zh="快捷拓扑态:" />
                            </span>
                            <button
                                type="button"
                                onClick={() =>
                                    applyTopologyQuickPreset({
                                        polarity: -1,
                                        m: 1,
                                        helicityDeg: 0,
                                        windingMode: 'multi-pi',
                                        k: 1,
                                        bimeron: false,
                                    })
                                }
                                class={BTN_MICRO}
                            >
                                Neel (m=1, gamma=0)
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    applyTopologyQuickPreset({
                                        polarity: -1,
                                        m: 1,
                                        helicityDeg: 90,
                                        windingMode: 'multi-pi',
                                        k: 1,
                                        bimeron: false,
                                    })
                                }
                                class={BTN_MICRO}
                            >
                                Bloch (m=1, gamma=90)
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    applyTopologyQuickPreset({
                                        polarity: -1,
                                        m: -1,
                                        helicityDeg: 0,
                                        windingMode: 'multi-pi',
                                        k: 1,
                                        bimeron: false,
                                    })
                                }
                                class={BTN_MICRO}
                            >
                                Antiskyrmion (m=-1)
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    applyTopologyQuickPreset({
                                        polarity: -1,
                                        m: 1,
                                        helicityDeg: 90,
                                        windingMode: 'multi-pi',
                                        k: 2,
                                        bimeron: false,
                                    })
                                }
                                class={BTN_MICRO}
                            >
                                Skyrmionium (k=2)
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    applyTopologyQuickPreset({
                                        polarity: -1,
                                        m: 1,
                                        helicityDeg: 90,
                                        windingMode: 'meron',
                                        k: 1,
                                        bimeron: false,
                                    })
                                }
                                class={BTN_MICRO}
                            >
                                Meron (pi/2)
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    applyTopologyQuickPreset({
                                        polarity: -1,
                                        m: 1,
                                        helicityDeg: 0,
                                        windingMode: 'multi-pi',
                                        k: 1,
                                        bimeron: true,
                                    })
                                }
                                class={BTN_MICRO}
                            >
                                Bimeron SO(3)
                            </button>
                        </div>

                        {!isAdvanced ? (
                            <button
                                type="button"
                                aria-expanded={showSamplingBoxControls}
                                onClick={() =>
                                    setShowSamplingBoxControls(!showSamplingBoxControls)
                                }
                                class={BTN_MICRO}
                            >
                                {showSamplingBoxControls ? (
                                    <Bi en="Hide Sampling Box" zh="收起采样网格盒" />
                                ) : (
                                    <Bi en="Sampling Box (Nx, Lx)" zh="采样网格盒设置" />
                                )}
                            </button>
                        ) : null}
                    </div>

                    {/* Primary Topology Ansatz Controls */}
                    <div
                        class={`grid grid-cols-1 sm:grid-cols-2 ${
                            isWide ? 'xl:grid-cols-4' : ''
                        } gap-3`}
                    >
                        <NumericFieldCard
                            field={f.m}
                            store={store}
                            compact
                            showExtendedMeta={isAdvanced}
                        />
                        <NumericFieldCard
                            field={f.helicity_deg}
                            store={store}
                            compact
                            showExtendedMeta={isAdvanced}
                        />
                        <NumericFieldCard
                            field={f.R_tex}
                            store={store}
                            compact
                            showExtendedMeta={isAdvanced}
                        />

                        <div class="border border-border rounded bg-background p-2.5 space-y-1.5 min-w-0">
                            <div class="text-xs text-text-muted">
                                <Bi en="Polarity & Winding" zh="核心极性与径向卷绕" />
                            </div>
                            <div class="flex items-center gap-1 flex-wrap">
                                {([-1, 1] as const).map((p) => (
                                    <button
                                        key={p}
                                        type="button"
                                        onClick={() => {
                                            store.topologyPolarity.value = p;
                                        }}
                                        class={
                                            store.topologyPolarity.value === p
                                                ? BTN_PRIMARY
                                                : BTN_MICRO
                                        }
                                    >
                                        p={p === 1 ? '+1' : '-1'}
                                    </button>
                                ))}
                                <select
                                    value={store.topologyWindingMode.value}
                                    aria-label="Radial winding excursion mode"
                                    onChange={(e) => {
                                        store.topologyWindingMode.value = e.currentTarget
                                            .value as TopologyWindingMode;
                                    }}
                                    class="bg-background text-foreground border border-border rounded px-1.5 py-0.5 font-mono text-[11px] focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent max-w-full"
                                >
                                    <option value="multi-pi">multi-pi (k*pi)</option>
                                    <option value="meron">meron (pi/2)</option>
                                </select>
                                {store.topologyWindingMode.value === 'multi-pi' ? (
                                    <select
                                        value={String(store.topologyRadialWindingK.value)}
                                        aria-label="Multi-pi winding integer k"
                                        onChange={(e) => {
                                            store.topologyRadialWindingK.value = Number(
                                                e.currentTarget.value,
                                            );
                                        }}
                                        class="bg-background text-foreground border border-border rounded px-1.5 py-0.5 font-mono text-[11px] focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
                                    >
                                        <option value="1">k=1</option>
                                        <option value="2">k=2</option>
                                        <option value="3">k=3</option>
                                    </select>
                                ) : null}
                            </div>
                            <div class="flex items-center gap-3 pt-0.5 text-[11px]">
                                <label class="inline-flex items-center gap-1 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={store.topologyInPlaneBimeron.value}
                                        onChange={(e) => {
                                            store.topologyInPlaneBimeron.value =
                                                e.currentTarget.checked;
                                        }}
                                        class="accent-accent"
                                    />
                                    <span>Bimeron SO(3)</span>
                                </label>
                                <label class="inline-flex items-center gap-1 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={store.topologyPeriodic.value}
                                        onChange={(e) => {
                                            store.topologyPeriodic.value =
                                                e.currentTarget.checked;
                                        }}
                                        class="accent-accent"
                                    />
                                    <span>PBC</span>
                                </label>
                            </div>
                        </div>
                    </div>

                    {/* Level-1 Sampling Box Grid Controls */}
                    {isAdvanced || showSamplingBoxControls || hasTopoBoxErr ? (
                        <div
                            class={`grid grid-cols-1 sm:grid-cols-2 ${
                                isWide ? 'xl:grid-cols-4' : ''
                            } gap-2.5 pt-3 border-t border-border`}
                        >
                            <NumericFieldCard
                                field={f.topo_Nx}
                                store={store}
                                compact
                                showExtendedMeta={isAdvanced}
                            />
                            <NumericFieldCard
                                field={f.topo_Ny}
                                store={store}
                                compact
                                showExtendedMeta={isAdvanced}
                            />
                            <NumericFieldCard
                                field={f.topo_Lx}
                                store={store}
                                compact
                                showExtendedMeta={isAdvanced}
                            />
                            <NumericFieldCard
                                field={f.topo_Ly}
                                store={store}
                                compact
                                showExtendedMeta={isAdvanced}
                            />
                        </div>
                    ) : null}

                    <StaleResultBanner
                        guard={store.topologyStaleGuard}
                        workspaceLabel={biCopy(
                            '2D Spin Texture & Fresnel L-TEM',
                            '二维拓扑织构与 L-TEM',
                        )}
                        ctaLabel={biCopy('Refresh 2D Texture', '刷新二维自旋画布')}
                        onRecompute={() => {
                            void handleCommitTopology();
                        }}
                        disabled={topoBusy}
                    />

                    {committedTopo?.gridClamp?.wasClamped &&
                    committedTopo.gridClamp.clampNotice ? (
                        <div class="border border-dashed border-foreground rounded p-2 text-xs">
                            <StatusBadge tier="warn" prefix="GRID CAP" />{' '}
                            <Bi text={committedTopo.gridClamp.clampNotice} />
                        </div>
                    ) : null}

                    {!committedTopo ? (
                        <div class="border border-dashed border-border rounded bg-background p-6 text-center text-xs text-text-muted">
                            <Bi
                                en="Click 'Compute & Paint 2D Texture' above to sample the 2D spin field, evaluate Berg-Luscher Q_BL, and render HiDPI HSL + Fresnel L-TEM canvases."
                                zh="点击上方“计算并绘制二维自旋织构”按钮，对二维自旋场采样并渲染高分屏 HSL 磁化图与零倾角洛伦兹电镜散焦图。"
                            />
                        </div>
                    ) : (
                        <div class="grid grid-cols-1 xl:grid-cols-12 gap-4 pt-3 border-t border-border">
                            {/* Dual HiDPI Canvases */}
                            <div class="xl:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                                <div class="border border-border rounded bg-background p-3 space-y-2 flex flex-col items-center min-w-0">
                                    <div class="w-full flex items-center justify-between gap-2">
                                        <span class="text-xs font-bold">
                                            <Bi
                                                en="2D HSL Spin Field m(x, y)"
                                                zh="二维 HSL 自旋矢量场"
                                            />
                                        </span>
                                        <label class="inline-flex items-center gap-1 text-[11px] font-mono cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={showQuiver}
                                                onChange={(e) =>
                                                    setShowQuiver(e.currentTarget.checked)
                                                }
                                                class="accent-accent"
                                            />
                                            <span>Quiver</span>
                                        </label>
                                    </div>
                                    <canvas
                                        ref={spinCanvasRef}
                                        class="border border-border rounded block max-w-full"
                                    />
                                    <div class="w-full text-[11px] font-mono text-text-muted text-center">
                                        <Bi
                                            en="White: +z | Black: -z | Hue: atan2(m_y, m_x)"
                                            zh="白: +z | 黑: -z | 色相: atan2(m_y, m_x)"
                                        />
                                    </div>
                                </div>

                                <div class="border border-border rounded bg-background p-3 space-y-2 flex flex-col items-center min-w-0">
                                    <div class="w-full flex items-center justify-between gap-2">
                                        <span class="text-xs font-bold">
                                            <Bi
                                                en="Zero-Tilt Fresnel L-TEM"
                                                zh="零倾角 Fresnel L-TEM"
                                            />
                                        </span>
                                        <div class="flex items-center gap-1">
                                            {([1, -1] as const).map((df) => (
                                                <button
                                                    key={df}
                                                    type="button"
                                                    onClick={() => setDefocusSign(df)}
                                                    class={
                                                        defocusSign === df
                                                            ? BTN_PRIMARY
                                                            : BTN_MICRO
                                                    }
                                                >
                                                    {df === 1 ? '+df' : '-df'}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <canvas
                                        ref={ltemCanvasRef}
                                        class="border border-border rounded block max-w-full"
                                    />
                                    <div class="w-full text-[11px] font-mono tabular-nums text-text-muted text-center">
                                        {ltemMetrics
                                            ? `max |(curl m)_z| = ${formatScalarReadout(ltemMetrics.maxAbsCurlZ, 3)} 1/m | dGray = ${ltemMetrics.maxGrayDeviation}`
                                            : 'dI/I_0 ~ -df * (dm_y/dx - dm_x/dy)'}
                                    </div>
                                </div>
                            </div>

                            {/* Topological Charge, L-TEM Visibility Verdict & MuMax3 Recipe */}
                            <div class="xl:col-span-5 space-y-3 text-xs min-w-0">
                                <div class="border border-border rounded bg-background p-3 space-y-2.5">
                                    <div class="flex items-center justify-between gap-2 flex-wrap">
                                        <span class="font-mono font-bold text-accent uppercase">
                                            {committedTopo.evaluation.textureKind ?? 'texture'}
                                        </span>
                                        {committedTopo.evaluation.discretization ? (
                                            <StatusBadge
                                                tier={
                                                    committedTopo.evaluation.discretization
                                                        .health === 'healthy'
                                                        ? 'pass'
                                                        : committedTopo.evaluation.discretization
                                                                .health === 'warning'
                                                          ? 'warn'
                                                          : 'fail'
                                                }
                                                prefix="LATTICE"
                                                label={
                                                    committedTopo.evaluation.discretization.health
                                                }
                                            />
                                        ) : null}
                                    </div>

                                    <div class="grid grid-cols-2 gap-2">
                                        <div class="border border-border rounded bg-background p-2.5 space-y-1">
                                            <div class="text-xs text-text-muted">
                                                <Bi
                                                    en="Analytical Charge Q"
                                                    zh="连续极限拓扑荷 Q"
                                                />
                                            </div>
                                            <div class="text-base font-bold text-foreground font-mono tabular-nums">
                                                {formatScalarReadout(
                                                    committedTopo.evaluation.analytical.Q.value,
                                                    6,
                                                )}
                                            </div>
                                        </div>
                                        <div class="border border-border rounded bg-background p-2.5 space-y-1">
                                            <div class="text-xs text-text-muted">
                                                <Bi
                                                    en="Berg-Luscher Q_BL"
                                                    zh="晶格拓扑荷 Q_BL"
                                                />
                                            </div>
                                            <div class="text-base font-bold text-foreground font-mono tabular-nums">
                                                {formatScalarReadout(
                                                    committedTopo.evaluation.discretization?.Q_BL
                                                        .value ?? null,
                                                    6,
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {committedTopo.evaluation.discretization ? (
                                        <div class="font-mono tabular-nums text-[11px] text-text-muted space-y-0.5">
                                            <div>
                                                |Q_BL - Q| ={' '}
                                                {formatScalarReadout(
                                                    committedTopo.evaluation.discretization
                                                        .absError.value,
                                                    4,
                                                )}{' '}
                                                | max bond angle ={' '}
                                                {formatScalarReadout(
                                                    committedTopo.evaluation.discretization
                                                        .maxNeighborAngleDeg.value,
                                                    3,
                                                )}{' '}
                                                deg | exceptional ={' '}
                                                {
                                                    committedTopo.evaluation.discretization
                                                        .exceptionalTriangleCount
                                                }
                                            </div>
                                            <div>
                                                {
                                                    committedTopo.evaluation.discretization
                                                        .diagnosticsNote
                                                }
                                            </div>
                                        </div>
                                    ) : null}
                                </div>

                                {committedTopo.evaluation.ltem ? (
                                    <div class="border border-border rounded bg-background p-3 space-y-1.5">
                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                            <span class="font-bold">
                                                <Bi
                                                    en="Zero-Tilt Fresnel L-TEM Verdict"
                                                    zh="零倾角 Fresnel L-TEM 可见性判据"
                                                />
                                            </span>
                                            <StatusBadge
                                                tier={
                                                    committedTopo.evaluation.ltem.visibility ===
                                                    'visible'
                                                        ? 'pass'
                                                        : committedTopo.evaluation.ltem
                                                                .visibility === 'partially-visible'
                                                          ? 'warn'
                                                          : 'na'
                                                }
                                                label={committedTopo.evaluation.ltem.visibility.toUpperCase()}
                                            />
                                        </div>
                                        <div class="font-mono text-[11px] text-text-muted">
                                            Pattern: {committedTopo.evaluation.ltem.pattern} | Tilt
                                            required:{' '}
                                            {committedTopo.evaluation.ltem.requiresSampleTilt
                                                ? 'YES'
                                                : 'NO'}
                                        </div>
                                        <div class="text-xs text-foreground leading-snug">
                                            {committedTopo.evaluation.ltem.curlMechanismSummary}
                                        </div>
                                    </div>
                                ) : null}

                                {committedTopo.evaluation.mx3Hint ? (
                                    <div class="border border-border rounded bg-background p-3 space-y-1.5 min-w-0">
                                        <div class="flex items-center justify-between gap-2">
                                            <span class="font-bold">
                                                <Bi
                                                    en="MuMax3 Initialization Recipe"
                                                    zh="MuMax3 初始磁化态配置片段"
                                                />
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const text =
                                                        committedTopo.evaluation.mx3Hint
                                                            ?.nativeSnippet ??
                                                        committedTopo.evaluation.mx3Hint
                                                            ?.coordinateRecipeSnippet ??
                                                        '';
                                                    void copyToClipboardSafe(text).then((ok) => {
                                                        if (ok) {
                                                            setCopiedTopoSnippet(true);
                                                            setTimeout(
                                                                () =>
                                                                    setCopiedTopoSnippet(false),
                                                                1400,
                                                            );
                                                        }
                                                    });
                                                }}
                                                class={BTN_MICRO}
                                            >
                                                {copiedTopoSnippet ? (
                                                    '[COPIED]'
                                                ) : (
                                                    <Bi en="Copy .mx3" zh="复制 .mx3" />
                                                )}
                                            </button>
                                        </div>
                                        {committedTopo.evaluation.mx3Hint.nativeSnippet ? (
                                            <pre class="m-0 p-2 border border-border rounded bg-background font-mono text-[11px] overflow-x-auto">
                                                {committedTopo.evaluation.mx3Hint.nativeSnippet}
                                            </pre>
                                        ) : null}
                                        <pre class="m-0 p-2 border border-border rounded bg-background font-mono text-[11px] overflow-x-auto max-h-28">
                                            {
                                                committedTopo.evaluation.mx3Hint
                                                    .coordinateRecipeSnippet
                                            }
                                        </pre>
                                    </div>
                                ) : null}
                            </div>
                        </div>
                    )}
                </div>
            </section>

            {/* ==============================================================
                WORKSPACE C: Finite-Thickness Skyrmion Variational Web Worker Solver
               ============================================================== */}
            <section
                id="v1-skyrmion-solver"
                ref={skyrmionSectionRef}
                class="border border-border rounded bg-background overflow-hidden"
            >
                <div class="px-4 py-2.5 bg-background border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div class="space-y-0.5 min-w-0">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="font-mono text-xs font-bold text-accent">TIER-2C</span>
                            <h2 class="text-sm font-bold m-0">
                                <Bi
                                    en="Finite-Thickness Skyrmion Variational Solver (Web Worker)"
                                    zh="有限厚度轴对称斯格明子非局域静磁变分求解器 (独立 Web Worker)"
                                />
                            </h2>
                            <StatusBadge
                                tier={
                                    skStatus === 'ready'
                                        ? 'pass'
                                        : skStatus === 'solving'
                                          ? 'accent'
                                          : skStatus === 'error'
                                            ? 'fail'
                                            : skStatus === 'cancelled'
                                              ? 'warn'
                                              : 'na'
                                }
                                prefix="WORKER"
                                label={skStatus.toUpperCase()}
                            />
                        </div>
                        <div class="text-xs text-text-muted">
                            <Bi
                                en="360-deg double-soliton ansatz with nonlocal Hankel surface/volume magnetostatics. Runs off-main-thread with real mid-solve cancellation and 0 ms bistable branch switching."
                                zh="基于 360 度双孤子拟设与非局域 Hankel 表面/体磁荷积分；在后台 Worker 线程运行，支持随时中断求解与 0 ms 双稳态分支切换。"
                            />
                        </div>
                    </div>

                    <div class="flex items-center gap-2 shrink-0 flex-wrap">
                        {skStatus === 'solving' ? (
                            <button
                                type="button"
                                onClick={() => store.cancelSkyrmionSolve()}
                                class="inline-flex items-center justify-center border-2 border-foreground bg-foreground text-background rounded px-3 py-1.5 text-xs font-bold cursor-pointer"
                            >
                                <Bi en="Cancel Worker Solve" zh="立即中断求解" />
                            </button>
                        ) : null}
                        <button
                            type="button"
                            disabled={
                                !store.promotionReadiness.skyrmionSolver.value.ready ||
                                skStatus === 'solving'
                            }
                            onClick={() => {
                                void store.commitTier2SkyrmionAsync();
                            }}
                            class={BTN_PRIMARY}
                        >
                            <Bi
                                en={
                                    skStatus === 'solving'
                                        ? 'Solving E(R, w)...'
                                        : 'Run Skyrmion Variational Solver'
                                }
                                zh={
                                    skStatus === 'solving'
                                        ? '正在变分求解...'
                                        : '运行斯格明子变分求解器'
                                }
                            />
                        </button>
                    </div>
                </div>

                <div class="p-4 space-y-4">
                    <PromotionGateBanner
                        readiness={store.promotionReadiness.skyrmionSolver.value}
                        targetName={biCopy(
                            'Skyrmion Variational Solver',
                            '斯格明子变分求解器',
                        )}
                        store={store}
                    />

                    {/* Solver Controls */}
                    <div
                        class={`grid grid-cols-1 sm:grid-cols-2 ${
                            isWide ? 'xl:grid-cols-4' : ''
                        } gap-3`}
                    >
                        <NumericFieldCard
                            field={f.B_z}
                            store={store}
                            compact
                            showExtendedMeta={isAdvanced}
                        />
                        <NumericFieldCard
                            field={f.t}
                            store={store}
                            compact
                            showExtendedMeta={isAdvanced}
                        />

                        <div class="border border-border rounded bg-background p-2.5 space-y-1.5">
                            <div class="text-xs text-text-muted">
                                <Bi en="Core Polarity & Helicity" zh="核心极性与螺旋度自由度" />
                            </div>
                            <div class="flex items-center gap-1 flex-wrap">
                                {([-1, 1] as readonly CorePolarity[]).map((p) => (
                                    <button
                                        key={p}
                                        type="button"
                                        onClick={() => {
                                            store.skyrmionPolarity.value = p;
                                        }}
                                        class={
                                            store.skyrmionPolarity.value === p
                                                ? BTN_PRIMARY
                                                : BTN_MICRO
                                        }
                                    >
                                        {p === -1 ? 'p = -1 (-z)' : 'p = +1 (+z)'}
                                    </button>
                                ))}
                            </div>
                            <div class="flex items-center gap-1 flex-wrap pt-0.5">
                                {(['neel', 'bloch', 'free'] as readonly HelicityMode[]).map(
                                    (hm) => (
                                        <button
                                            key={hm}
                                            type="button"
                                            onClick={() => {
                                                store.skyrmionHelicityMode.value = hm;
                                            }}
                                            class={
                                                store.skyrmionHelicityMode.value === hm
                                                    ? BTN_PRIMARY
                                                    : BTN_MICRO
                                            }
                                        >
                                            {hm}
                                        </button>
                                    ),
                                )}
                            </div>
                        </div>

                        <div class="border border-border rounded bg-background p-2.5 space-y-1.5">
                            <div class="text-xs text-text-muted">
                                <Bi en="Energy Landscape E(R) Unit" zh="能量曲线 E(R) 单位" />
                            </div>
                            <div class="flex items-center gap-1 flex-wrap">
                                {(
                                    [
                                        {
                                            u: 'kBT300' as SkyrmionEnergyPlotUnit,
                                            label: 'k_B*300K',
                                        },
                                        {
                                            u: 'dimless-tA' as SkyrmionEnergyPlotUnit,
                                            label: 'E/(t*A)',
                                        },
                                        { u: 'J' as SkyrmionEnergyPlotUnit, label: 'Joules [J]' },
                                    ] as const
                                ).map((item) => (
                                    <button
                                        key={item.u}
                                        type="button"
                                        onClick={() => {
                                            store.skyrmionEnergyPlotUnit.value = item.u;
                                        }}
                                        class={skEnergyUnit === item.u ? BTN_PRIMARY : BTN_MICRO}
                                    >
                                        {item.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    <StaleResultBanner
                        guard={store.skyrmionStaleGuard}
                        workspaceLabel={biCopy(
                            'Skyrmion Variational Solver',
                            '斯格明子变分求解器',
                        )}
                        ctaLabel={biCopy('Re-Solve Skyrmion', '重新运行变分求解')}
                        onRecompute={() => {
                            void store.commitTier2SkyrmionAsync();
                        }}
                        disabled={
                            !store.promotionReadiness.skyrmionSolver.value.ready ||
                            skStatus === 'solving'
                        }
                    />

                    {skErr ? (
                        <div class="border-2 border-foreground rounded p-3 text-xs font-mono">
                            [WORKER ERROR] {skErr}
                        </div>
                    ) : null}

                    {/* Bistable Branch Selector (0 ms switching) */}
                    {skResult ? (
                        <div class="border border-border rounded bg-background p-3 space-y-3">
                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                <div class="flex items-center gap-2 flex-wrap">
                                    <StatusBadge
                                        tier={
                                            skResult.status === 'single' ||
                                            skResult.status === 'bistable'
                                                ? 'pass'
                                                : skResult.status === 'invalid'
                                                  ? 'fail'
                                                  : 'warn'
                                        }
                                        prefix="SOLVER STATUS"
                                        label={skResult.status.toUpperCase()}
                                    />
                                    <span class="font-mono tabular-nums text-xs text-text-muted">
                                        {skResult.minima.length} branch(es) |{' '}
                                        {skResult.elapsedMs.toFixed(1)} ms ({skResult.evalCount}{' '}
                                        evals)
                                    </span>
                                </div>

                                {skResult.minima.length > 0 ? (
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <span class="font-mono text-[11px] text-text-muted">
                                            <Bi en="Branch:" zh="平衡分支 (0 ms 切换):" />
                                        </span>
                                        {skResult.minima.map((br, idx) => (
                                            <button
                                                key={`${br.branchKind}-${idx}`}
                                                type="button"
                                                onClick={() => store.selectSkyrmionBranch(idx)}
                                                class={
                                                    skSelectedIdx === idx
                                                        ? BTN_PRIMARY
                                                        : BTN_SECONDARY
                                                }
                                            >
                                                #{idx + 1} {br.branchKind} (R_Sk ={' '}
                                                {formatScalarReadout(br.R_Sk * 1e9, 4)} nm)
                                            </button>
                                        ))}
                                    </div>
                                ) : null}
                            </div>

                            {skResult.warnings.length > 0 ? (
                                <div class="flex items-center gap-1.5 flex-wrap">
                                    {skResult.warnings.map((wCode) => (
                                        <StatusBadge
                                            key={wCode}
                                            tier="warn"
                                            prefix="WARN"
                                            label={wCode}
                                        />
                                    ))}
                                </div>
                            ) : null}

                            {skResult.barriers.length > 0 ? (
                                <div class="border border-dashed border-border rounded bg-background p-2 font-mono tabular-nums text-xs">
                                    {skResult.barriers.map((bar, idx) => (
                                        <div key={idx}>
                                            Saddle Barrier #{idx + 1}: R_barrier ={' '}
                                            {formatScalarReadout(bar.R_barrier * 1e9, 4)} nm |
                                            dE(small -&gt; large) ={' '}
                                            {formatScalarReadout(
                                                bar.deltaESmallToLargeKBT300,
                                                4,
                                            )}{' '}
                                            k_B T_300 | dE(large -&gt; small) ={' '}
                                            {formatScalarReadout(
                                                bar.deltaELargeToSmallKBT300,
                                                4,
                                            )}{' '}
                                            k_B T_300
                                        </div>
                                    ))}
                                </div>
                            ) : null}
                        </div>
                    ) : null}

                    {/* Skyrmion E(R) & Radial Profile m_z(r) SVG Plots */}
                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <SvgPlotView
                            plot={store.skyrmionEnergyPlot.value}
                            filenameBase="skyrmion_energy_landscape"
                        />
                        <SvgPlotView
                            plot={store.skyrmionRadialPlot.value}
                            filenameBase="skyrmion_radial_profile"
                        />
                    </div>

                    {/* Active Converged Branch Breakdown & MuMax3 Advisor */}
                    {skActiveBranch ? (
                        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-border">
                            <div class="border border-border rounded bg-background p-3.5 space-y-2.5 text-xs min-w-0">
                                <div class="font-bold text-foreground">
                                    <Bi
                                        en={`Converged Branch Diagnostics (${skActiveBranch.branchKind})`}
                                        zh={`当前选中平衡分支诊断 (${skActiveBranch.branchKind})`}
                                    />
                                </div>
                                <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                    <div class="border border-border rounded bg-background p-2.5 space-y-1">
                                        <div class="text-xs text-text-muted">R_Sk</div>
                                        <div class="flex items-baseline gap-1">
                                            <span class="text-base font-bold text-foreground font-mono tabular-nums">
                                                {formatScalarReadout(skActiveBranch.R_Sk * 1e9, 5)}
                                            </span>
                                            <span class="text-xs text-text-muted font-mono">
                                                nm
                                            </span>
                                        </div>
                                    </div>
                                    <div class="border border-border rounded bg-background p-2.5 space-y-1">
                                        <div class="text-xs text-text-muted">
                                            <Bi en="Wall Width w" zh="畴壁宽度 w" />
                                        </div>
                                        <div class="flex items-baseline gap-1">
                                            <span class="text-base font-bold text-foreground font-mono tabular-nums">
                                                {formatScalarReadout(skActiveBranch.w * 1e9, 5)}
                                            </span>
                                            <span class="text-xs text-text-muted font-mono">
                                                nm
                                            </span>
                                        </div>
                                    </div>
                                    <div class="border border-border rounded bg-background p-2.5 space-y-1">
                                        <div class="text-xs text-text-muted">R_Sk / w</div>
                                        <div class="text-base font-bold text-foreground font-mono tabular-nums">
                                            {formatScalarReadout(skActiveBranch.aspectRatioRW, 4)}
                                        </div>
                                    </div>
                                    <div class="border border-border rounded bg-background p-2.5 space-y-1">
                                        <div class="text-xs text-text-muted">
                                            <Bi en="Helicity gamma_h" zh="螺旋角 gamma_h" />
                                        </div>
                                        <div class="flex items-baseline gap-1">
                                            <span class="text-base font-bold text-foreground font-mono tabular-nums">
                                                {formatScalarReadout(
                                                    (skActiveBranch.gamma_h * 180) / Math.PI,
                                                    4,
                                                )}
                                            </span>
                                            <span class="text-xs text-text-muted font-mono">
                                                deg
                                            </span>
                                        </div>
                                    </div>
                                    <div class="border border-border rounded bg-background p-2.5 space-y-1">
                                        <div class="text-xs text-text-muted">E_tot</div>
                                        <div class="flex items-baseline gap-1">
                                            <span class="text-base font-bold text-foreground font-mono tabular-nums">
                                                {formatScalarReadout(
                                                    skActiveBranch.energy.totalKBT300,
                                                    5,
                                                )}
                                            </span>
                                            <span class="text-xs text-text-muted font-mono">
                                                k_BT
                                            </span>
                                        </div>
                                    </div>
                                    <div class="border border-border rounded bg-background p-2.5 space-y-1">
                                        <div class="text-xs text-text-muted">E_tot / (t*A)</div>
                                        <div class="text-base font-bold text-foreground font-mono tabular-nums">
                                            {formatScalarReadout(
                                                skActiveBranch.energy.totalDimless,
                                                5,
                                            )}
                                        </div>
                                    </div>
                                </div>
                                <div class="font-mono tabular-nums text-[11px] text-text-muted">
                                    Terms [t*A]: Ex=
                                    {formatScalarReadout(skActiveBranch.energy.exchange, 4)}, DMI=
                                    {formatScalarReadout(skActiveBranch.energy.dmi, 4)}, Anis=
                                    {formatScalarReadout(skActiveBranch.energy.anisotropy, 4)},
                                    Zeeman={formatScalarReadout(skActiveBranch.energy.zeeman, 4)},
                                    Demag=
                                    {formatScalarReadout(skActiveBranch.energy.magnetostatic, 4)} |
                                    Parseval F0=
                                    {formatScalarReadout(skActiveBranch.parsevalErrorF0, 2)}
                                </div>
                            </div>

                            {skAdvisor ? (
                                <div class="border border-border rounded bg-background p-3.5 space-y-2.5 text-xs min-w-0">
                                    <div class="flex items-center justify-between gap-2 flex-wrap">
                                        <span class="font-bold text-foreground">
                                            <Bi
                                                en="Branch-Specific 7-Smooth MuMax3 Advisor"
                                                zh="分支专属 7-Smooth MuMax3 孤立盒与网格建议"
                                            />
                                        </span>
                                        <div class="flex items-center gap-1.5">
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
                                                class={BTN_PRIMARY}
                                                title={pickBilingual(
                                                    {
                                                        en: 'Copy branch recommended grid/cell dimensions into main calculator mesh',
                                                        zh: '将该分支推荐的网格数与步长写入主计算器网格字段',
                                                    },
                                                    localeSignal.value,
                                                )}
                                            >
                                                <Bi en="Apply Mesh" zh="应用此网格" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    void copyToClipboardSafe(
                                                        skAdvisor.initSnippet,
                                                    ).then((ok) => {
                                                        if (ok) {
                                                            setCopiedSkyrmionSnippet(true);
                                                            setTimeout(
                                                                () =>
                                                                    setCopiedSkyrmionSnippet(
                                                                        false,
                                                                    ),
                                                                1400,
                                                            );
                                                        }
                                                    });
                                                }}
                                                class={BTN_MICRO}
                                            >
                                                {copiedSkyrmionSnippet ? (
                                                    '[COPIED]'
                                                ) : (
                                                    <Bi en="Copy Init" zh="复制初态" />
                                                )}
                                            </button>
                                        </div>
                                    </div>

                                    <div class="font-mono tabular-nums text-[11px] text-text-muted">
                                        Grid: {skAdvisor.nx} x {skAdvisor.ny} x {skAdvisor.nz} | dx
                                        = {formatScalarReadout(skAdvisor.dxRecommended * 1e9, 4)} nm
                                        (max {formatScalarReadout(skAdvisor.dxMax * 1e9, 4)} nm), dz
                                        = {formatScalarReadout(skAdvisor.dz * 1e9, 4)} nm | Box L ={' '}
                                        {formatScalarReadout(skAdvisor.L_box * 1e9, 4)} nm
                                    </div>

                                    <pre class="m-0 p-2 border border-border rounded bg-background font-mono tabular-nums text-[11px] overflow-x-auto">
                                        {skAdvisor.initSnippet}
                                    </pre>
                                </div>
                            ) : null}
                        </div>
                    ) : null}
                </div>
            </section>
        </div>
    );
}
