import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
    Bi,
    CSS_VAR_SVG_PALETTE,
    DESIGN_CONTRACT,
    buildStonerWohlfarthAstroidPlot,
    downloadBlobSafe,
    localeSignal,
    paintFresnelLtemCanvas,
    paintSpinTextureCanvas,
    pickBilingual,
    serializePublicationSvg,
    themeSignal,
    type CalculatorFieldKey,
    type CalculatorStore,
    type CanvasElementLike,
    type SkyrmionEnergyPlotUnit,
    type SvgDashStyle,
    type SvgPlotDocument,
    type SvgStrokeToken,
} from '../../../utils/calculator/index.ts';
import type { HelicityMode } from '../../../utils/micromag/skyrmionVariational.ts';
import type { TopologyWindingMode } from '../../../utils/micromag/topology.ts';
import {
    AssumptionGatePanel,
    NotebookCell,
    NotebookFieldInput,
    StaleResultBanner,
    StatusBadge,
    copyTextSafe,
    formatScalarValue,
    type NotebookDisclosureMode,
} from './NotebookPrimitives.tsx';

const TOPO_GRID_FIELDS: readonly CalculatorFieldKey[] = Object.freeze([
    'topo_Nx',
    'topo_Ny',
    'topo_Lx',
    'topo_Ly',
]);

function resolveSvgToken(token: SvgStrokeToken | 'background'): string {
    switch (token) {
        case 'accent':
            return CSS_VAR_SVG_PALETTE.accent;
        case 'foreground':
            return CSS_VAR_SVG_PALETTE.foreground;
        case 'muted':
            return CSS_VAR_SVG_PALETTE.muted;
        case 'border':
            return CSS_VAR_SVG_PALETTE.border;
        case 'background':
            return CSS_VAR_SVG_PALETTE.background;
    }
}

function resolveDashArray(dash: SvgDashStyle): string | undefined {
    if (dash === 'dashed') return '6 4';
    if (dash === 'dotted') return '2 3';
    return undefined;
}

/**
 * Pure Preact `<svg>` VNode renderer consuming `SvgPlotDocument` directly as JSX elements,
 * paired with standalone publication `.svg` export via `serializePublicationSvg` + `downloadBlobSafe`.
 */
function SvgPlotRenderer(props: {
    readonly plot: SvgPlotDocument;
    readonly filenameBase: string;
}): JSX.Element {
    const { plot } = props;
    const b = plot.plotBox;
    const locale = localeSignal.value;

    const handleDownloadSvg = (): void => {
        const xml = serializePublicationSvg(plot, {
            theme: themeSignal.value,
            includeBackgroundRect: true,
        });
        downloadBlobSafe({
            content: xml,
            filename: `${props.filenameBase}.svg`,
            mimeType: 'image/svg+xml;charset=utf-8',
        });
    };

    return (
        <figure class="border border-border rounded p-2.5 bg-background m-0 space-y-2 min-w-0">
            <div class="flex items-center justify-between gap-2 flex-wrap">
                <figcaption class="text-xs font-bold text-foreground break-words">
                    {plot.title}
                </figcaption>
                <button
                    type="button"
                    disabled={!plot.valid}
                    onClick={handleDownloadSvg}
                    title={
                        locale === 'zh-CN'
                            ? '导出独立出版级矢量 .svg'
                            : 'Export standalone publication .svg'
                    }
                    class="font-mono text-xs px-2 py-0.5 border border-border rounded bg-background text-foreground hover:border-accent hover:text-accent disabled:opacity-40 cursor-pointer"
                >
                    <Bi en="Export .svg" zh="导出 .svg" />
                </button>
            </div>

            <div class="w-full overflow-x-auto">
                <svg
                    viewBox={plot.viewBox}
                    width={plot.width}
                    height={plot.height}
                    role="img"
                    aria-label={plot.ariaLabel}
                    class="w-full h-auto block max-w-full bg-background"
                >
                    <title>{plot.title}</title>
                    {!plot.valid ? (
                        <g>
                            <rect
                                x={b.left}
                                y={b.top}
                                width={b.width}
                                height={b.height}
                                fill="none"
                                stroke={CSS_VAR_SVG_PALETTE.border}
                                stroke-width={1}
                            />
                            <text
                                x={Number((plot.width * 0.5).toFixed(2))}
                                y={Number((plot.height * 0.5).toFixed(2))}
                                text-anchor="middle"
                                fill={CSS_VAR_SVG_PALETTE.muted}
                                font-size="12"
                            >
                                {plot.emptyReason ??
                                    pickBilingual(
                                        {
                                            en: 'No plot data available',
                                            zh: '暂无可用曲线数据',
                                        },
                                        locale,
                                    )}
                            </text>
                        </g>
                    ) : (
                        <g>
                            {plot.gridlines.map((g, idx) =>
                                g.orientation === 'vertical' ? (
                                    <line
                                        key={`gv-${idx}`}
                                        x1={g.positionPx}
                                        y1={b.top}
                                        x2={g.positionPx}
                                        y2={b.bottom}
                                        stroke={CSS_VAR_SVG_PALETTE.border}
                                        stroke-width={1}
                                        stroke-opacity={g.kind === 'dx-cell' ? 0.45 : 1}
                                    />
                                ) : (
                                    <line
                                        key={`gh-${idx}`}
                                        x1={b.left}
                                        y1={g.positionPx}
                                        x2={b.right}
                                        y2={g.positionPx}
                                        stroke={CSS_VAR_SVG_PALETTE.border}
                                        stroke-width={1}
                                        stroke-opacity={g.kind === 'dx-cell' ? 0.45 : 1}
                                    />
                                ),
                            )}

                            {plot.referenceLines.map((r) =>
                                r.orientation === 'vertical' ? (
                                    <line
                                        key={r.id}
                                        x1={r.positionPx}
                                        y1={b.top}
                                        x2={r.positionPx}
                                        y2={b.bottom}
                                        stroke={resolveSvgToken(r.strokeToken)}
                                        stroke-width={1}
                                        stroke-dasharray={resolveDashArray(r.dashStyle)}
                                    />
                                ) : (
                                    <line
                                        key={r.id}
                                        x1={b.left}
                                        y1={r.positionPx}
                                        x2={b.right}
                                        y2={r.positionPx}
                                        stroke={resolveSvgToken(r.strokeToken)}
                                        stroke-width={1}
                                        stroke-dasharray={resolveDashArray(r.dashStyle)}
                                    />
                                ),
                            )}

                            <rect
                                x={b.left}
                                y={b.top}
                                width={b.width}
                                height={b.height}
                                fill="none"
                                stroke={CSS_VAR_SVG_PALETTE.border}
                                stroke-width={1}
                            />

                            {plot.series.map((s) =>
                                s.pathD ? (
                                    <path
                                        key={s.id}
                                        d={s.pathD}
                                        fill="none"
                                        stroke={resolveSvgToken(s.strokeToken)}
                                        stroke-width={s.strokeWidth}
                                        stroke-linecap="round"
                                        stroke-linejoin="round"
                                        stroke-dasharray={resolveDashArray(s.dashStyle)}
                                    />
                                ) : null,
                            )}

                            {plot.markers.map((m) => {
                                const stroke = resolveSvgToken(m.strokeToken);
                                const fill = resolveSvgToken(m.fillToken);
                                const r = m.radiusPx;
                                if (m.shape === 'diamond') {
                                    const pts = `${m.xPx.toFixed(2)},${(m.yPx - r).toFixed(2)} ${(m.xPx + r).toFixed(2)},${m.yPx.toFixed(2)} ${m.xPx.toFixed(2)},${(m.yPx + r).toFixed(2)} ${(m.xPx - r).toFixed(2)},${m.yPx.toFixed(2)}`;
                                    return (
                                        <polygon
                                            key={m.id}
                                            points={pts}
                                            fill={fill}
                                            stroke={stroke}
                                            stroke-width={1.5}
                                        />
                                    );
                                }
                                if (m.shape === 'square') {
                                    return (
                                        <rect
                                            key={m.id}
                                            x={Number((m.xPx - r).toFixed(2))}
                                            y={Number((m.yPx - r).toFixed(2))}
                                            width={Number((2 * r).toFixed(2))}
                                            height={Number((2 * r).toFixed(2))}
                                            fill={fill}
                                            stroke={stroke}
                                            stroke-width={1.5}
                                        />
                                    );
                                }
                                return (
                                    <circle
                                        key={m.id}
                                        cx={m.xPx}
                                        cy={m.yPx}
                                        r={r}
                                        fill={fill}
                                        stroke={stroke}
                                        stroke-width={1.5}
                                    />
                                );
                            })}

                            {plot.xTicks.map((t, idx) => (
                                <g key={`xt-${idx}`}>
                                    <line
                                        x1={t.positionPx}
                                        y1={b.bottom}
                                        x2={t.positionPx}
                                        y2={b.bottom + 4}
                                        stroke={CSS_VAR_SVG_PALETTE.foreground}
                                        stroke-width={1}
                                    />
                                    <text
                                        x={t.positionPx}
                                        y={b.bottom + 17}
                                        text-anchor="middle"
                                        fill={CSS_VAR_SVG_PALETTE.muted}
                                        font-family={CSS_VAR_SVG_PALETTE.fontMono}
                                        font-size="11"
                                    >
                                        {t.label}
                                    </text>
                                </g>
                            ))}

                            {plot.yTicks.map((t, idx) => (
                                <g key={`yt-${idx}`}>
                                    <line
                                        x1={b.left - 4}
                                        y1={t.positionPx}
                                        x2={b.left}
                                        y2={t.positionPx}
                                        stroke={CSS_VAR_SVG_PALETTE.foreground}
                                        stroke-width={1}
                                    />
                                    <text
                                        x={b.left - 8}
                                        y={t.positionPx + 3.5}
                                        text-anchor="end"
                                        fill={CSS_VAR_SVG_PALETTE.muted}
                                        font-family={CSS_VAR_SVG_PALETTE.fontMono}
                                        font-size="11"
                                    >
                                        {t.label}
                                    </text>
                                </g>
                            ))}

                            <text
                                x={Number((b.left + b.width * 0.5).toFixed(2))}
                                y={plot.height - 10}
                                text-anchor="middle"
                                fill={CSS_VAR_SVG_PALETTE.foreground}
                                font-family={CSS_VAR_SVG_PALETTE.fontSans}
                                font-size="12"
                                font-weight="600"
                            >
                                {plot.xAxisLabel}
                            </text>

                            <text
                                x={16}
                                y={Number((b.top + b.height * 0.5).toFixed(2))}
                                text-anchor="middle"
                                transform={`rotate(-90 16 ${Number((b.top + b.height * 0.5).toFixed(2))})`}
                                fill={CSS_VAR_SVG_PALETTE.foreground}
                                font-family={CSS_VAR_SVG_PALETTE.fontSans}
                                font-size="12"
                                font-weight="600"
                            >
                                {plot.yAxisLabel}
                            </text>
                        </g>
                    )}
                </svg>
            </div>

            {plot.valid && (plot.series.length > 0 || plot.markers.some((m) => m.label)) && (
                <div class="flex flex-wrap items-center gap-2.5 pt-1 border-t border-border text-xs font-mono tabular-nums text-text-muted">
                    {plot.series.map((s) => (
                        <span key={s.id} class="inline-flex items-center gap-1.5">
                            <span
                                class="inline-block w-4 border-t-2"
                                style={{
                                    borderColor: resolveSvgToken(s.strokeToken),
                                    borderTopStyle:
                                        s.dashStyle === 'dashed'
                                            ? 'dashed'
                                            : s.dashStyle === 'dotted'
                                              ? 'dotted'
                                              : 'solid',
                                }}
                            />
                            <span class="text-foreground">{s.label}</span>
                        </span>
                    ))}
                    {plot.markers
                        .filter((m) => Boolean(m.label))
                        .map((m) => (
                            <span
                                key={m.id}
                                class="border border-border rounded px-1.5 py-0.5 text-[11px]"
                            >
                                {m.label}
                            </span>
                        ))}
                </div>
            )}
        </figure>
    );
}

export function Section5Tier2VisualsBody(props: {
    readonly store: CalculatorStore;
    readonly disclosureMode: NotebookDisclosureMode;
}): JSX.Element {
    const { store, disclosureMode } = props;
    const locale = localeSignal.value;
    const isAdvMode = disclosureMode === 'advanced';
    const isWide = store.wideView.value;

    // 5.1 1D SVG Plots state
    const [showSwAstroid, setShowSwAstroid] = useState(true);
    const [committedAstroid, setCommittedAstroid] = useState<SvgPlotDocument | null>(null);
    const committedPlots = store.committedPlots.value;

    // 5.2 2D Spin Texture & Fresnel L-TEM Canvas state
    const spinCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const ltemCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const [showQuiver, setShowQuiver] = useState(true);
    const [defocusSign, setDefocusSign] = useState<1 | -1>(1);
    const [topoBusy, setTopoBusy] = useState(false);
    const [copiedTopoMx3, setCopiedTopoMx3] = useState(false);
    const [topoGridOpen, setTopoGridOpen] = useState<boolean>(isAdvMode);
    const committedTopo = store.committedTopology.value;

    useEffect(() => {
        setTopoGridOpen(isAdvMode);
    }, [isAdvMode]);

    const effectiveTopoGridOpen =
        topoGridOpen ||
        store.invalidDraftFields.value.some((k) => TOPO_GRID_FIELDS.includes(k));

    // 5.3 Skyrmion Variational Web Worker state
    const [copiedSkyMx3, setCopiedSkyMx3] = useState(false);
    const workerStatus = store.skyrmionWorker.status.value;
    const skyResult = store.skyrmionWorker.result.value;
    const activeBranch = store.skyrmionWorker.activeBranch.value;
    const activeBranchIdx = store.skyrmionWorker.selectedBranchIndex.value;
    const activeSkyAdvisor = store.skyrmionWorker.activeMx3Advisor.value;
    const workerErr = store.skyrmionWorker.errorMessage.value;

    // Re-paint HiDPI canvases whenever committedTopology, showQuiver, or defocusSign updates
    useEffect(() => {
        const grid = committedTopo?.sampledGrid;
        if (!grid || !grid.valid) return;

        const spinEl = spinCanvasRef.current;
        if (spinEl !== null) {
            paintSpinTextureCanvas(spinEl as unknown as CanvasElementLike, grid, {
                cssWidth: 280,
                cssHeight: 280,
                showQuiver,
                targetArrowsPerAxis: 16,
            });
        }

        const ltemEl = ltemCanvasRef.current;
        if (ltemEl !== null) {
            const committedTopoParams = store.topologyStaleGuard.committedParams.value;
            const committedPeriodic = committedTopoParams?.periodic === true;
            const committedRtex =
                typeof committedTopoParams?.R_tex === 'number' && committedTopoParams.R_tex > 0
                    ? committedTopoParams.R_tex
                    : undefined;
            paintFresnelLtemCanvas(ltemEl as unknown as CanvasElementLike, grid, {
                cssWidth: 280,
                cssHeight: 280,
                defocusSign,
                periodic: grid.Nx > 0 ? committedPeriodic : false,
                ...(committedRtex !== undefined ? { characteristicLength_m: committedRtex } : {}),
            });
        }
    }, [
        committedTopo,
        showQuiver,
        defocusSign,
        store.topologyStaleGuard.committedParams.value,
    ]);

    const handleCommitPlots = (): void => {
        const nextPlots = store.commitTier2Plots();
        if (nextPlots === null) {
            return;
        }
        const bKeff = store.coreStatics.value?.B_Keff.value ?? 0;
        setCommittedAstroid(buildStonerWohlfarthAstroidPlot({ B_Keff_T: bKeff }));
    };

    const handleRunTopology = async (): Promise<void> => {
        setTopoBusy(true);
        try {
            await store.commitTier2TopologyAsync();
        } finally {
            setTopoBusy(false);
        }
    };

    return (
        <>
            {/* Cell 5.1: Tier-2 1D Analytical SVG Plots */}
            <NotebookCell
                cellTag="In/Out 5.1"
                titleEn="1D Analytical SVG Figures (Walker Wall, Kittel FMR, Stoner-Wohlfarth & Callen-Callen)"
                titleZh="一维解析物理矢量图组（Walker 畴壁采样、Kittel 色散、S-W 翻转曲线与星形线、热标度）"
                headerExtra={
                    <div class="flex items-center gap-2 flex-wrap">
                        <label class="text-xs inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={showSwAstroid}
                                onChange={(e) =>
                                    setShowSwAstroid((e.currentTarget as HTMLInputElement).checked)
                                }
                            />
                            <Bi en="2D S-W Astroid" zh="附加二维 S-W 星形线" />
                        </label>
                        <button
                            type="button"
                            disabled={!store.coreStatics.value?.valid}
                            onClick={handleCommitPlots}
                            class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer disabled:opacity-40`}
                        >
                            <Bi
                                en="Compute & Render 1D Plots"
                                zh="计算并渲染一维解析图组"
                            />
                        </button>
                    </div>
                }
            >
                <StaleResultBanner
                    guard={store.plotsStaleGuard}
                    onRecommit={handleCommitPlots}
                    actionLabelEn="Refresh 1D Plots"
                    actionLabelZh="更新一维解析图组"
                />

                {committedPlots === null ? (
                    <div class="text-xs text-text-muted">
                        <Bi
                            en="Tier-2 plots render on explicit request so typing in Section 02 never triggers unsolicited chart reflows. Click Compute & Render 1D Plots above."
                            zh="第二层图表采用显式按钮触发，确保在第 02 节连续输入参数时零卡顿。请点击上方“计算并渲染一维解析图组”。"
                        />
                    </div>
                ) : (
                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        <SvgPlotRenderer
                            plot={committedPlots.domainWall}
                            filenameBase="micromag_domain_wall_profile"
                        />
                        <SvgPlotRenderer
                            plot={committedPlots.kittelFmr}
                            filenameBase="micromag_kittel_fmr_dispersion"
                        />
                        <SvgPlotRenderer
                            plot={committedPlots.stonerWohlfarth}
                            filenameBase="micromag_stoner_wohlfarth_switching"
                        />
                        <SvgPlotRenderer
                            plot={committedPlots.callenCallen}
                            filenameBase="micromag_callen_callen_scaling"
                        />
                        {showSwAstroid && committedAstroid && (
                            <div class="lg:col-span-2 max-w-xl">
                                <SvgPlotRenderer
                                    plot={committedAstroid}
                                    filenameBase="micromag_stoner_wohlfarth_astroid"
                                />
                            </div>
                        )}
                    </div>
                )}
            </NotebookCell>

            {/* Cell 5.2: Tier-2 2D Spin Texture & Zero-Tilt Fresnel L-TEM */}
            <NotebookCell
                cellTag="In/Out 5.2"
                titleEn="2D Topological Spin-Texture Ansatz, Berg-Luscher Q_BL & Zero-Tilt Fresnel L-TEM"
                titleZh="二维拓扑自旋织构解析拟设、离散 Berg-Luscher 拓扑荷 Q_BL 与零倾角洛伦兹电镜模拟"
                equationAscii="Q = (m/2)*(cos Theta_0 - cos Theta_R) | Delta I / I_0 ~ -Delta_f * (curl m_perp)_z"
                headerExtra={
                    <button
                        type="button"
                        disabled={topoBusy}
                        onClick={() => void handleRunTopology()}
                        class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer`}
                    >
                        {topoBusy ? (
                            <Bi en="Sampling 2D Grid..." zh="正在采样二维自旋场..." />
                        ) : (
                            <Bi
                                en="Sample 2D Spin Texture & L-TEM"
                                zh="采样二维自旋织构与 L-TEM 衬度"
                            />
                        )}
                    </button>
                }
            >
                <StaleResultBanner
                    guard={store.topologyStaleGuard}
                    onRecommit={() => void handleRunTopology()}
                    actionLabelEn="Re-sample 2D Texture"
                    actionLabelZh="重新采样二维织构"
                />

                {/* Core Ansatz Inputs (m, helicity_deg, R_tex) */}
                <div
                    class={
                        isWide
                            ? 'grid grid-cols-1 sm:grid-cols-3 gap-2.5'
                            : 'grid grid-cols-1 sm:grid-cols-2 gap-2'
                    }
                >
                    <NotebookFieldInput field={store.fields.m} store={store} />
                    <NotebookFieldInput field={store.fields.helicity_deg} store={store} />
                    <NotebookFieldInput field={store.fields.R_tex} store={store} />
                </div>

                {/* Quick Helicity Presets */}
                <div class="flex items-center gap-1.5 flex-wrap text-xs font-mono">
                    <span class="text-text-muted">
                        <Bi en="Quick Helicity gamma_h:" zh="快捷螺旋角 gamma_h:" />
                    </span>
                    {[
                        { deg: 0, en: '0 deg (Outward Neel)', zh: '0 deg (外发散 Neel)' },
                        { deg: 180, en: '180 deg (Inward Neel)', zh: '180 deg (内汇聚 Neel)' },
                        { deg: 90, en: '+90 deg (CCW Bloch)', zh: '+90 deg (逆时针 Bloch)' },
                        { deg: -90, en: '-90 deg (CW Bloch)', zh: '-90 deg (顺时针 Bloch)' },
                    ].map((preset) => (
                        <button
                            key={preset.deg}
                            type="button"
                            onClick={() => store.fields.helicity_deg.setSiValue(preset.deg)}
                            class="px-2 py-0.5 border border-border rounded bg-background text-foreground hover:border-accent hover:text-accent cursor-pointer"
                        >
                            <Bi en={preset.en} zh={preset.zh} />
                        </button>
                    ))}
                </div>

                {/* Collapsible Level-1 Sampling Grid & Sector Options */}
                <NotebookCell
                    cellTag="5.2b"
                    titleEn="2D Sampling Grid & Topological Sector Options"
                    titleZh="二维采样网格尺寸与拓扑扇区边界条件"
                    collapsible={true}
                    isOpen={effectiveTopoGridOpen}
                    onToggle={() => setTopoGridOpen((v) => !v)}
                    collapsedSummary={`${store.fields.topo_Nx.siValue.value ?? 64}x${store.fields.topo_Ny.siValue.value ?? 64} | p=${store.topologyPolarity.value} | ${store.topologyWindingMode.value}`}
                >
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <NotebookFieldInput field={store.fields.topo_Nx} store={store} />
                        <NotebookFieldInput field={store.fields.topo_Ny} store={store} />
                        <NotebookFieldInput field={store.fields.topo_Lx} store={store} />
                        <NotebookFieldInput field={store.fields.topo_Ly} store={store} />
                    </div>

                    <div class="border border-border rounded p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div class="flex flex-wrap items-center gap-1.5 font-mono">
                            <button
                                type="button"
                                onClick={() => {
                                    store.topologyPolarity.value =
                                        store.topologyPolarity.value === -1 ? 1 : -1;
                                }}
                                class="px-2 py-0.5 border border-border rounded hover:border-accent cursor-pointer bg-background text-foreground"
                            >
                                p = {store.topologyPolarity.value === 1 ? '+1' : '-1'}
                            </button>
                            <select
                                aria-label={
                                    locale === 'zh-CN' ? '径向缠绕模式' : 'Radial winding mode'
                                }
                                value={store.topologyWindingMode.value}
                                onChange={(e) => {
                                    store.topologyWindingMode.value = (
                                        e.currentTarget as HTMLSelectElement
                                    ).value as TopologyWindingMode;
                                }}
                                class="px-1.5 py-0.5 border border-border rounded bg-background text-foreground max-w-full min-w-0"
                            >
                                <option value="multi-pi">k*pi Multi-pi</option>
                                <option value="meron">pi/2 Meron</option>
                            </select>
                            {store.topologyWindingMode.value === 'multi-pi' && (
                                <select
                                    aria-label={
                                        locale === 'zh-CN'
                                            ? '多重 pi 径向数 k'
                                            : 'Radial multi-pi integer k'
                                    }
                                    value={String(store.topologyRadialWindingK.value)}
                                    onChange={(e) => {
                                        store.topologyRadialWindingK.value = Number(
                                            (e.currentTarget as HTMLSelectElement).value,
                                        );
                                    }}
                                    class="px-1.5 py-0.5 border border-border rounded bg-background text-foreground max-w-full min-w-0"
                                >
                                    <option value="1">k=1 (Skyrmion)</option>
                                    <option value="2">k=2 (Skyrmionium)</option>
                                    <option value="3">k=3 (Target)</option>
                                </select>
                            )}
                        </div>
                        <div class="flex flex-wrap gap-3">
                            <label class="inline-flex items-center gap-1 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={store.topologyInPlaneBimeron.value}
                                    onChange={(e) => {
                                        store.topologyInPlaneBimeron.value = (
                                            e.currentTarget as HTMLInputElement
                                        ).checked;
                                    }}
                                />
                                <Bi en="In-Plane Bimeron" zh="面内双半子旋转" />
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
                                />
                                <Bi en="PBC Wrap" zh="周期边界" />
                            </label>
                        </div>
                    </div>
                </NotebookCell>

                {committedTopo === null ? (
                    <div class="text-xs text-text-muted">
                        <Bi
                            en="Click Sample 2D Spin Texture & L-TEM to evaluate analytical Q, discrete Berg-Luscher Q_BL, and paint HiDPI real-space spin + zero-tilt Fresnel defocus micrographs."
                            zh="点击“采样二维自旋织构与 L-TEM 衬度”，计算连续极限拓扑荷 Q、格点 Berg-Luscher Q_BL 并绘制 HiDPI 实空间自旋场与零倾角 Fresnel 离焦电子显微模拟像。"
                        />
                    </div>
                ) : (
                    <div class="space-y-3 pt-2 border-t border-border min-w-0">
                        {committedTopo.gridClamp?.wasClamped &&
                            committedTopo.gridClamp.clampNotice && (
                                <div class="border border-dashed border-foreground rounded p-2 text-xs font-mono break-words">
                                    [GRID CAP] <Bi text={committedTopo.gridClamp.clampNotice} />
                                </div>
                            )}

                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div class="flex items-center gap-2 flex-wrap">
                                <StatusBadge
                                    tone="active"
                                    prefix="TEXTURE"
                                    monoText={committedTopo.evaluation.textureKind ?? 'custom'}
                                />
                                {committedTopo.evaluation.discretization && (
                                    <StatusBadge
                                        tone={
                                            committedTopo.evaluation.discretization.health ===
                                            'healthy'
                                                ? 'pass'
                                                : committedTopo.evaluation.discretization.health ===
                                                    'warning'
                                                  ? 'warn'
                                                  : 'fail'
                                        }
                                        prefix={`Q_BL:${committedTopo.evaluation.discretization.health.toUpperCase()}`}
                                    />
                                )}
                            </div>
                            <div class="flex items-center gap-2 flex-wrap text-xs font-mono">
                                <label class="inline-flex items-center gap-1.5 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={showQuiver}
                                        onChange={(e) =>
                                            setShowQuiver(
                                                (e.currentTarget as HTMLInputElement).checked,
                                            )
                                        }
                                    />
                                    <Bi en="Show In-Plane Quiver" zh="显示面内自旋矢量箭头" />
                                </label>
                                <button
                                    type="button"
                                    onClick={() => setDefocusSign(defocusSign === 1 ? -1 : 1)}
                                    class="px-2 py-0.5 border border-border rounded bg-background text-foreground hover:border-accent cursor-pointer"
                                >
                                    {defocusSign === 1 ? (
                                        <Bi
                                            en="Defocus: +1 (Overfocus)"
                                            zh="离焦: +1 (过焦)"
                                        />
                                    ) : (
                                        <Bi
                                            en="Defocus: -1 (Underfocus)"
                                            zh="离焦: -1 (欠焦)"
                                        />
                                    )}
                                </button>
                            </div>
                        </div>

                        <div class="grid grid-cols-1 lg:grid-cols-3 gap-3 items-start">
                            {/* Canvas 1: Spin Texture */}
                            <div class="border border-border rounded p-2.5 bg-background flex flex-col items-center space-y-2 min-w-0 overflow-hidden">
                                <div class="text-xs font-bold self-start">
                                    <Bi
                                        en="Real-Space Spin Field m(x, y)"
                                        zh="实空间二维自旋场 m(x, y)"
                                    />
                                </div>
                                <canvas
                                    ref={spinCanvasRef}
                                    width={280}
                                    height={280}
                                    class="border border-border rounded block max-w-full h-auto"
                                />
                                <div class="text-[11px] font-mono text-text-muted self-start break-words">
                                    <Bi
                                        en="HSL azimuth (atan2(m_y, m_x)) + lightness m_z (+1 white, -1 black)"
                                        zh="HSL 色相表征面内方位角，明度表征 m_z (+1 白, -1 黑)"
                                    />
                                </div>
                            </div>

                            {/* Canvas 2: Simulated Fresnel L-TEM */}
                            <div class="border border-border rounded p-2.5 bg-background flex flex-col items-center space-y-2 min-w-0 overflow-hidden">
                                <div class="text-xs font-bold self-start">
                                    <Bi
                                        en="Zero-Tilt Fresnel L-TEM Contrast"
                                        zh="零倾角 Fresnel L-TEM 模拟衬度像"
                                    />
                                </div>
                                <canvas
                                    ref={ltemCanvasRef}
                                    width={280}
                                    height={280}
                                    class="border border-border rounded block max-w-full h-auto"
                                />
                                <div class="text-[11px] font-mono text-text-muted self-start break-words">
                                    <Bi
                                        en="Governed by (curl m_perp)_z = dm_y/dx - dm_x/dy (mid-gray = curl-free)"
                                        zh="取决于面内旋度 (curl m_perp)_z（纯径向 Neel 态旋度为零呈均匀灰底）"
                                    />
                                </div>
                            </div>

                            {/* Column 3: Topological Charge & L-TEM Diagnostics */}
                            <div class="border border-border rounded p-2.5 bg-background space-y-2 text-xs min-w-0">
                                <div class="font-bold border-b border-border pb-1">
                                    <Bi
                                        en="Topological Invariant & L-TEM Verdict"
                                        zh="拓扑荷离散精度与电镜可见性判据"
                                    />
                                </div>
                                <div class="font-mono tabular-nums space-y-1">
                                    <div>
                                        Analytical Q ={' '}
                                        <strong>
                                            {formatScalarValue(
                                                committedTopo.evaluation.analytical.Q.value,
                                                6,
                                            )}
                                        </strong>
                                    </div>
                                    {committedTopo.evaluation.discretization && (
                                        <>
                                            <div>
                                                Berg-Luscher Q_BL ={' '}
                                                <strong>
                                                    {formatScalarValue(
                                                        committedTopo.evaluation.discretization.Q_BL
                                                            .value,
                                                        6,
                                                    )}
                                                </strong>
                                            </div>
                                            <div class="text-text-muted break-words">
                                                |Q_BL - Q| ={' '}
                                                {formatScalarValue(
                                                    committedTopo.evaluation.discretization.absError
                                                        .value,
                                                    4,
                                                )}{' '}
                                                | max dtheta ={' '}
                                                {formatScalarValue(
                                                    committedTopo.evaluation.discretization
                                                        .maxNeighborAngleDeg.value,
                                                    3,
                                                )}{' '}
                                                deg | exc. tri ={' '}
                                                {
                                                    committedTopo.evaluation.discretization
                                                        .exceptionalTriangleCount
                                                }
                                            </div>
                                        </>
                                    )}
                                </div>

                                {committedTopo.evaluation.ltem && (
                                    <div class="border-t border-border pt-2 space-y-1">
                                        <div class="flex items-center gap-1.5 flex-wrap font-mono">
                                            <span>Zero-Tilt L-TEM:</span>
                                            <strong>
                                                {committedTopo.evaluation.ltem.visibility}
                                            </strong>
                                            <span>({committedTopo.evaluation.ltem.pattern})</span>
                                        </div>
                                        {committedTopo.evaluation.ltem.requiresSampleTilt && (
                                            <div class="font-mono text-[11px] border border-dashed border-foreground rounded px-2 py-1">
                                                <Bi
                                                    en="Sample tilt required in L-TEM (curl-free radial Neel texture)."
                                                    zh="零倾角下磁衬度相消，实验观测需倾转样品台以投影面外磁化分量。"
                                                />
                                            </div>
                                        )}
                                        <div class="text-[11px] text-text-muted break-words">
                                            {committedTopo.evaluation.ltem.curlMechanismSummary}
                                        </div>
                                    </div>
                                )}

                                {committedTopo.evaluation.mx3Hint && (
                                    <div class="border-t border-border pt-2 space-y-1 min-w-0">
                                        <div class="flex items-center justify-between gap-2">
                                            <span class="font-semibold">
                                                <Bi en="MuMax3 Recipe:" zh="MuMax3 初始化片段:" />
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const h = committedTopo.evaluation.mx3Hint!;
                                                    const txt =
                                                        h.nativeSnippet ??
                                                        h.coordinateRecipeSnippet;
                                                    void copyTextSafe(txt).then((ok) => {
                                                        if (ok) {
                                                            setCopiedTopoMx3(true);
                                                            setTimeout(
                                                                () => setCopiedTopoMx3(false),
                                                                1200,
                                                            );
                                                        }
                                                    });
                                                }}
                                                class="font-mono text-[11px] px-1.5 py-0.5 border border-border rounded hover:border-accent cursor-pointer bg-background text-foreground"
                                            >
                                                {copiedTopoMx3 ? (
                                                    <Bi en="Copied" zh="已复制" />
                                                ) : (
                                                    <Bi en="Copy" zh="复制" />
                                                )}
                                            </button>
                                        </div>
                                        {committedTopo.evaluation.mx3Hint.nativeSnippet && (
                                            <code class="block text-[11px] border border-border rounded p-1.5 break-words">
                                                {committedTopo.evaluation.mx3Hint.nativeSnippet}
                                            </code>
                                        )}
                                        <pre class="font-mono text-[11px] border border-border rounded p-1.5 overflow-x-auto max-w-full max-h-28 m-0">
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
                        </div>
                    </div>
                )}
            </NotebookCell>

            {/* Cell 5.3: Finite-Thickness Skyrmion Variational Web Worker Solver */}
            <NotebookCell
                id="v3-cell-skyrmion"
                cellTag="In/Out 5.3"
                titleEn="Finite-Thickness Axisymmetric Skyrmion Variational Solver (Web Worker)"
                titleZh="有限厚度轴对称斯格明子非局域静磁变分求解器 (独立 Web Worker)"
                equationAscii="360-deg double-soliton ansatz + Hankel J_0/J_1 surface & volume magnetostatics"
                headerExtra={
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <StatusBadge
                            tone={
                                workerStatus === 'ready'
                                    ? 'pass'
                                    : workerStatus === 'solving'
                                      ? 'active'
                                      : workerStatus === 'error'
                                        ? 'fail'
                                        : 'neutral'
                            }
                            prefix="WORKER"
                            monoText={workerStatus.toUpperCase()}
                        />
                        {workerStatus === 'solving' && (
                            <button
                                type="button"
                                onClick={() => store.cancelSkyrmionSolve()}
                                class="font-mono text-xs font-bold px-2.5 py-1 border-2 border-foreground rounded bg-background text-foreground hover:border-accent hover:text-accent cursor-pointer"
                            >
                                <Bi en="Cancel Solve" zh="立即终止求解" />
                            </button>
                        )}
                        <button
                            type="button"
                            disabled={!store.promotionReadiness.skyrmionSolver.value.ready}
                            onClick={() => void store.commitTier2SkyrmionAsync()}
                            class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer disabled:opacity-40`}
                        >
                            <Bi
                                en="Run Skyrmion Variational Solver"
                                zh="启动斯格明子变分求解"
                            />
                        </button>
                    </div>
                }
            >
                <AssumptionGatePanel store={store} target="skyrmion-solver" />

                <StaleResultBanner
                    guard={store.skyrmionStaleGuard}
                    onRecommit={() => void store.commitTier2SkyrmionAsync()}
                    actionLabelEn="Re-solve Skyrmion Equilibrium"
                    actionLabelZh="重新求解斯格明子平衡态"
                />

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <NotebookFieldInput
                        field={store.fields.t}
                        store={store}
                        idPrefix="v3-sec5"
                    />
                    <NotebookFieldInput
                        field={store.fields.B_z}
                        store={store}
                        idPrefix="v3-sec5"
                    />

                    <div class="border border-border rounded p-2.5 space-y-1.5 text-xs">
                        <span class="text-text-muted block">
                            <Bi en="Core Polarity & Helicity Mode" zh="核极性与螺旋角优化模式" />
                        </span>
                        <div class="flex flex-wrap gap-1.5 font-mono">
                            <button
                                type="button"
                                onClick={() => {
                                    store.skyrmionPolarity.value = -1;
                                }}
                                class={`px-2 py-0.5 rounded border cursor-pointer ${
                                    store.skyrmionPolarity.value === -1
                                        ? 'bg-accent text-background border-accent font-semibold'
                                        : 'bg-background text-foreground border-border'
                                }`}
                            >
                                p = -1 (-z)
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    store.skyrmionPolarity.value = 1;
                                }}
                                class={`px-2 py-0.5 rounded border cursor-pointer ${
                                    store.skyrmionPolarity.value === 1
                                        ? 'bg-accent text-background border-accent font-semibold'
                                        : 'bg-background text-foreground border-border'
                                }`}
                            >
                                p = +1 (+z)
                            </button>
                        </div>
                        <div class="flex flex-wrap gap-1 font-mono pt-0.5">
                            {(
                                ['neel', 'bloch', 'free'] as const satisfies readonly HelicityMode[]
                            ).map((hm) => (
                                <button
                                    key={hm}
                                    type="button"
                                    onClick={() => {
                                        store.skyrmionHelicityMode.value = hm;
                                    }}
                                    class={`px-2 py-0.5 rounded border cursor-pointer ${
                                        store.skyrmionHelicityMode.value === hm
                                            ? 'bg-accent text-background border-accent font-semibold'
                                            : 'bg-background text-foreground border-border'
                                    }`}
                                >
                                    {hm}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div class="border border-border rounded p-2.5 space-y-1.5 text-xs">
                        <span class="text-text-muted block">
                            <Bi en="E(R) Plot Energy Unit" zh="E(R) 能量景观纵轴单位" />
                        </span>
                        <div class="flex flex-wrap gap-1 font-mono">
                            {(
                                [
                                    { key: 'kBT300', label: 'k_B T_300' },
                                    { key: 'dimless-tA', label: 'E / (t*A)' },
                                    { key: 'J', label: 'Joules [J]' },
                                ] as const satisfies ReadonlyArray<{
                                    readonly key: SkyrmionEnergyPlotUnit;
                                    readonly label: string;
                                }>
                            ).map((u) => (
                                <button
                                    key={u.key}
                                    type="button"
                                    onClick={() => {
                                        store.skyrmionEnergyPlotUnit.value = u.key;
                                    }}
                                    class={`px-2 py-0.5 rounded border cursor-pointer ${
                                        store.skyrmionEnergyPlotUnit.value === u.key
                                            ? 'bg-accent text-background border-accent font-semibold'
                                            : 'bg-background text-foreground border-border'
                                    }`}
                                >
                                    {u.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                {workerErr && (
                    <p
                        role="alert"
                        class="text-xs font-mono border-2 border-foreground rounded p-2 m-0 break-words"
                    >
                        [WORKER ERROR] {workerErr}
                    </p>
                )}

                {skyResult === null ? (
                    <div class="text-xs text-text-muted">
                        <Bi
                            en="Runs completely off the main thread inside a dedicated ES module Web Worker (skyrmion.worker.ts). Click Run Skyrmion Variational Solver to locate isolated DMI and dipolar skyrmion equilibria, bistable saddle barriers, and radial profiles."
                            zh="求解过程完全运行于独立 ES 模块 Web Worker 线程（不阻塞主界面且可随时取消）。点击“启动斯格明子变分求解”以搜索紧致 DMI 分支、大尺寸偶极稳定分支、双稳态势垒及径向自旋剖面。"
                        />
                    </div>
                ) : (
                    <div class="space-y-3 pt-2 border-t border-border min-w-0">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div class="flex items-center gap-2 flex-wrap">
                                <StatusBadge
                                    tone={
                                        skyResult.status === 'single' ||
                                        skyResult.status === 'bistable'
                                            ? 'pass'
                                            : skyResult.status === 'invalid'
                                              ? 'fail'
                                              : 'warn'
                                    }
                                    prefix="EQUILIBRIUM"
                                    monoText={skyResult.status.toUpperCase()}
                                />
                                <span class="font-mono tabular-nums text-xs text-text-muted">
                                    {skyResult.minima.length} branch(es) | {skyResult.evalCount}{' '}
                                    evals | {skyResult.elapsedMs.toFixed(1)} ms
                                </span>
                            </div>

                            {skyResult.minima.length > 0 && (
                                <div class="flex items-center gap-1.5 flex-wrap font-mono tabular-nums text-xs">
                                    <span class="text-text-muted">
                                        <Bi
                                            en="Active Branch (0 ms):"
                                            zh="当前平衡分支 (0 ms 切换):"
                                        />
                                    </span>
                                    {skyResult.minima.map((m, idx) => (
                                        <button
                                            key={`${m.branchKind}-${idx}`}
                                            type="button"
                                            onClick={() => store.selectSkyrmionBranch(idx)}
                                            class={`px-2.5 py-1 rounded border cursor-pointer ${
                                                activeBranchIdx === idx
                                                    ? 'bg-accent text-background border-accent font-semibold'
                                                    : 'bg-background text-foreground border-border hover:border-accent'
                                            }`}
                                        >
                                            #{idx + 1} {m.branchKind} (R_Sk ={' '}
                                            {formatScalarValue(m.R_Sk * 1e9, 4)} nm)
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        {skyResult.warnings.length > 0 && (
                            <div class="border border-dashed border-foreground rounded p-2.5 text-xs font-mono space-y-1">
                                {skyResult.warnings.map((wCode) => (
                                    <div key={wCode} class="break-words">
                                        [SOLVER NOTE] {wCode}
                                    </div>
                                ))}
                            </div>
                        )}

                        {activeBranch && (
                            <div class="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                                <div class="border border-border rounded p-2.5 space-y-1.5 text-xs font-mono tabular-nums min-w-0">
                                    <div class="font-bold font-sans border-b border-border pb-1">
                                        <Bi
                                            en={`Converged Branch Parameters (${activeBranch.branchKind})`}
                                            zh={`收敛平衡态结构参数 (${activeBranch.branchKind})`}
                                        />
                                    </div>
                                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                        <span>
                                            R_Sk ={' '}
                                            <strong>
                                                {formatScalarValue(activeBranch.R_Sk * 1e9, 5)} nm
                                            </strong>
                                        </span>
                                        <span>
                                            w ={' '}
                                            <strong>
                                                {formatScalarValue(activeBranch.w * 1e9, 5)} nm
                                            </strong>
                                        </span>
                                        <span>
                                            R_Sk / w ={' '}
                                            <strong>
                                                {formatScalarValue(activeBranch.aspectRatioRW, 4)}
                                            </strong>
                                        </span>
                                        <span>
                                            gamma_h ={' '}
                                            <strong>
                                                {formatScalarValue(
                                                    (activeBranch.gamma_h * 180) / Math.PI,
                                                    4,
                                                )}{' '}
                                                deg
                                            </strong>
                                        </span>
                                        <span>
                                            E_tot ={' '}
                                            <strong>
                                                {formatScalarValue(
                                                    activeBranch.energy.totalKBT300,
                                                    5,
                                                )}{' '}
                                                k_B T_300
                                            </strong>
                                        </span>
                                        <span>
                                            E / (t*A) ={' '}
                                            <strong>
                                                {formatScalarValue(
                                                    activeBranch.energy.totalDimless,
                                                    5,
                                                )}
                                            </strong>
                                        </span>
                                    </div>
                                    <div class="text-[11px] text-text-muted pt-1 border-t border-border break-words">
                                        Hankel Parseval residuals: F0 ={' '}
                                        {formatScalarValue(activeBranch.parsevalErrorF0, 3)}, F1 ={' '}
                                        {formatScalarValue(activeBranch.parsevalErrorF1, 3)} (nR=
                                        {activeBranch.nR}, nQ={activeBranch.nQ})
                                    </div>
                                </div>

                                <div class="border border-border rounded p-2.5 space-y-1.5 text-xs font-mono tabular-nums min-w-0">
                                    <div class="font-bold font-sans border-b border-border pb-1">
                                        <Bi
                                            en="Energy Decomposition [in units of t * A]"
                                            zh="各物理相互作用能量分解 [无量纲单位 t * A]"
                                        />
                                    </div>
                                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-1">
                                        <span>
                                            E_ex = {formatScalarValue(activeBranch.energy.exchange, 5)}
                                        </span>
                                        <span>
                                            E_DMI = {formatScalarValue(activeBranch.energy.dmi, 5)}
                                        </span>
                                        <span>
                                            E_anis ={' '}
                                            {formatScalarValue(activeBranch.energy.anisotropy, 5)}
                                        </span>
                                        <span>
                                            E_Zeeman ={' '}
                                            {formatScalarValue(activeBranch.energy.zeeman, 5)}
                                        </span>
                                        <span>
                                            E_demag,tot ={' '}
                                            {formatScalarValue(
                                                activeBranch.energy.magnetostatic,
                                                5,
                                            )}
                                        </span>
                                        <span>
                                            E_vol ={' '}
                                            {formatScalarValue(
                                                activeBranch.energy.magnetostaticVolume,
                                                5,
                                            )}
                                        </span>
                                    </div>
                                    {skyResult.barriers.length > 0 && (
                                        <div class="pt-1 border-t border-border text-[11px] break-words">
                                            {skyResult.barriers.map((bar, bIdx) => (
                                                <div key={bIdx}>
                                                    Saddle Barrier @ R ={' '}
                                                    {formatScalarValue(bar.R_barrier * 1e9, 4)} nm:
                                                    dE(small{'->'}large) ={' '}
                                                    {formatScalarValue(
                                                        bar.deltaESmallToLargeKBT300,
                                                        4,
                                                    )}{' '}
                                                    k_B T_300 | dE(large{'->'}small) ={' '}
                                                    {formatScalarValue(
                                                        bar.deltaELargeToSmallKBT300,
                                                        4,
                                                    )}{' '}
                                                    k_B T_300
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                            <SvgPlotRenderer
                                plot={store.skyrmionEnergyPlot.value}
                                filenameBase="micromag_skyrmion_energy_landscape"
                            />
                            <SvgPlotRenderer
                                plot={store.skyrmionRadialPlot.value}
                                filenameBase="micromag_skyrmion_radial_profile"
                            />
                        </div>

                        {activeSkyAdvisor && (
                            <div class="border border-border rounded p-2.5 bg-background space-y-2 text-xs min-w-0">
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    <span class="font-bold">
                                        <Bi
                                            en="Branch-Specific MuMax3 Isolation Box & 7-Smooth Mesh Advisor"
                                            zh="当前平衡分支专属 MuMax3 隔离盒子尺寸与 7-Smooth 网格建议"
                                        />
                                    </span>
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                store.applyGuidedMeshValues({
                                                    Nx: activeSkyAdvisor.nx,
                                                    Ny: activeSkyAdvisor.ny,
                                                    Nz: activeSkyAdvisor.nz,
                                                    dx: activeSkyAdvisor.dxRecommended,
                                                    dy: activeSkyAdvisor.dxRecommended,
                                                    dz: activeSkyAdvisor.dz,
                                                })
                                            }
                                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                                        >
                                            <Bi
                                                en="Apply Advisor Mesh"
                                                zh="将建议网格填入计算器"
                                            />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                void copyTextSafe(
                                                    activeSkyAdvisor.initSnippet,
                                                ).then((ok) => {
                                                    if (ok) {
                                                        setCopiedSkyMx3(true);
                                                        setTimeout(
                                                            () => setCopiedSkyMx3(false),
                                                            1200,
                                                        );
                                                    }
                                                });
                                            }}
                                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                                        >
                                            {copiedSkyMx3 ? (
                                                <Bi en="Copied" zh="已复制" />
                                            ) : (
                                                <Bi en="Copy Snippet" zh="复制片段" />
                                            )}
                                        </button>
                                    </div>
                                </div>
                                <div class="font-mono tabular-nums text-text-muted break-words">
                                    Grid: {activeSkyAdvisor.nx} x {activeSkyAdvisor.ny} x{' '}
                                    {activeSkyAdvisor.nz} | dx ={' '}
                                    {formatScalarValue(activeSkyAdvisor.dxRecommended * 1e9, 4)} nm,
                                    dz = {formatScalarValue(activeSkyAdvisor.dz * 1e9, 4)} nm | Box
                                    L = {formatScalarValue(activeSkyAdvisor.L_box * 1e9, 4)} nm
                                </div>
                                <pre class="font-mono text-xs border border-border rounded p-2 overflow-x-auto max-w-full m-0">
                                    <code>{activeSkyAdvisor.initSnippet}</code>
                                </pre>
                            </div>
                        )}
                    </div>
                )}
            </NotebookCell>
        </>
    );
}
