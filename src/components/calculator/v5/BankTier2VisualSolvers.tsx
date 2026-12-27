import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
    Bi,
    biCopy,
    formatDisplayNumber,
    paintFresnelLtemCanvas,
    paintSpinTextureCanvas,
    untracked,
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
import { SvgPlotPanel } from './ConsoleSvgPlotPanel.tsx';
import {
    ConsoleBadge,
    CopyTextButton,
    RegisterInputRow,
    RegisterTableHead,
    StaleResultBanner,
    ZeroAssumptionGateBanner,
    type ConsoleDisclosureMode,
} from './consoleShared.tsx';

export interface BankTier2VisualSolversProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: ConsoleDisclosureMode;
    readonly committedAstroidPlot: SvgPlotDocument | null;
    readonly onCommitPlots: () => void;
}

export function BankTier2VisualSolvers(props: BankTier2VisualSolversProps): JSX.Element {
    const { store, disclosureMode, committedAstroidPlot, onCommitPlots } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const isWide = store.wideView.value;
    const showDelta = isAdvanced && store.activeSnapshotComparison.value !== null;

    // 3A. 1D Analytical SVG Plots + Optional 2D Astroid
    const committedPlots = store.committedPlots.value;
    const [showAstroid, setShowAstroid] = useState(true);

    // 3B. 2D Topological Spin-Texture & Zero-Tilt Fresnel L-TEM
    const committedTopo = store.committedTopology.value;
    const [topoBusy, setTopoBusy] = useState(false);
    const [showQuiver, setShowQuiver] = useState(true);
    const [defocusSign, setDefocusSign] = useState<1 | -1>(1);
    const spinCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const ltemCanvasRef = useRef<HTMLCanvasElement | null>(null);

    const handleCommitTopology = async (): Promise<void> => {
        setTopoBusy(true);
        try {
            await store.commitTier2TopologyAsync();
        } finally {
            setTopoBusy(false);
        }
    };

    useEffect(() => {
        const grid = committedTopo?.sampledGrid;
        if (!grid || !grid.valid) return;

        if (spinCanvasRef.current !== null) {
            paintSpinTextureCanvas(
                spinCanvasRef.current as unknown as CanvasElementLike,
                grid,
                {
                    cssWidth: 272,
                    cssHeight: 272,
                    showQuiver,
                    targetArrowsPerAxis: 16,
                },
            );
        }
        if (ltemCanvasRef.current !== null) {
            const rTexCommitted = untracked(() => {
                const cp = store.topologyStaleGuard.committedParams.value;
                const rawR = cp?.R_tex;
                return typeof rawR === 'number' && rawR > 0 ? rawR : undefined;
            });
            paintFresnelLtemCanvas(
                ltemCanvasRef.current as unknown as CanvasElementLike,
                grid,
                {
                    cssWidth: 272,
                    cssHeight: 272,
                    defocusSign,
                    periodic:
                        grid.Nx > 0 && Boolean(committedTopo?.evaluation.discretization?.periodic),
                    ...(rTexCommitted !== undefined
                        ? { characteristicLength_m: rTexCommitted }
                        : {}),
                },
            );
        }
    }, [committedTopo, showQuiver, defocusSign, store]);

    // 3C. Finite-Thickness Skyrmion Variational Web Worker Solver
    const skStatus = store.skyrmionWorker.status.value;
    const skResult = store.skyrmionWorker.result.value;
    const skBranchIdx = store.skyrmionWorker.selectedBranchIndex.value;
    const skActiveBranch = store.skyrmionWorker.activeBranch.value;
    const skAdvisor = store.skyrmionWorker.activeMx3Advisor.value;
    const skErr = store.skyrmionWorker.errorMessage.value;
    const skReady = store.promotionReadiness.skyrmionSolver.value;

    const handleCommitSkyrmion = (): void => {
        void store.commitTier2SkyrmionAsync();
    };

    return (
        <div
            id="v5-panel-visuals"
            role="tabpanel"
            aria-labelledby="v5-tab-visuals"
            class="space-y-3 min-w-0"
        >
            {/* ==============================================================
                SECTION 3A: 1D Analytical SVG Plots + 2D SW Astroid
               ============================================================== */}
            <section class="border border-border rounded bg-background divide-y divide-border overflow-hidden">
                <div class="px-2.5 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-2 flex-wrap">
                        <span class="font-mono text-xs font-bold uppercase text-foreground">
                            <Bi
                                en="TIER2_3A // 1D Analytical SVG Plots & Stoner-Wohlfarth Astroid"
                                zh="TIER2_3A // 一维解析 SVG 曲线与 Stoner-Wohlfarth 临界星形线"
                            />
                        </span>
                        <ConsoleBadge
                            prefix={
                                !committedPlots
                                    ? 'UNCOMMITTED'
                                    : store.plotsStaleGuard.isStale.value
                                      ? 'STALE'
                                      : 'SYNCED'
                            }
                            tone={
                                !committedPlots
                                    ? 'muted'
                                    : store.plotsStaleGuard.isStale.value
                                      ? 'warn'
                                      : 'ok'
                            }
                        />
                    </div>

                    <div class="flex items-center gap-2 flex-wrap">
                        <button
                            type="button"
                            onClick={() => setShowAstroid(!showAstroid)}
                            aria-pressed={showAstroid ? 'true' : 'false'}
                            class={`rounded border bg-background px-2 py-1 font-mono text-xs focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                showAstroid
                                    ? 'border-foreground font-semibold text-foreground'
                                    : 'border-border text-text-muted hover:border-accent'
                            }`}
                        >
                            <Bi
                                en={showAstroid ? '2D Astroid: ON' : '2D Astroid: OFF'}
                                zh={showAstroid ? '二维星形线: 显示' : '二维星形线: 隐藏'}
                            />
                        </button>

                        <button
                            type="button"
                            onClick={onCommitPlots}
                            disabled={!store.coreStatics.value?.valid}
                            class="bg-accent text-background border border-accent rounded px-3 py-1 font-mono text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                        >
                            <Bi
                                en="Commit 1D Analytical Plots"
                                zh="生成 / 更新一维解析图表"
                            />
                        </button>
                    </div>
                </div>

                {store.plotsStaleGuard.isStale.value ? (
                    <div class="p-2 bg-background">
                        <StaleResultBanner
                            guard={store.plotsStaleGuard}
                            onRecommit={onCommitPlots}
                            ctaLabel={biCopy('Re-Commit 1D Plots', '重新提交一维图表')}
                        />
                    </div>
                ) : null}

                {committedPlots ? (
                    <div class="p-2.5 grid grid-cols-1 lg:grid-cols-2 gap-3 bg-background">
                        <SvgPlotPanel
                            plot={committedPlots.domainWall}
                            filenamePrefix="domain_wall_profile"
                        />
                        <SvgPlotPanel
                            plot={committedPlots.kittelFmr}
                            filenamePrefix="kittel_fmr_dispersion"
                        />
                        <SvgPlotPanel
                            plot={committedPlots.stonerWohlfarth}
                            filenamePrefix="stoner_wohlfarth_switching"
                        />
                        <SvgPlotPanel
                            plot={committedPlots.callenCallen}
                            filenamePrefix="callen_callen_scaling"
                        />
                        {showAstroid && committedAstroidPlot ? (
                            <div class="lg:col-span-2 max-w-xl">
                                <SvgPlotPanel
                                    plot={committedAstroidPlot}
                                    filenamePrefix="stoner_wohlfarth_astroid"
                                />
                            </div>
                        ) : null}
                    </div>
                ) : (
                    <div class="p-3 font-mono text-xs text-text-muted bg-background">
                        <Bi
                            en="Tier-2 plots render on explicit commit so live typing never triggers layout thrashing. Click [Commit 1D Analytical Plots] above."
                            zh="第二层图表按需显式提交渲染，确保高频修改参数时零卡顿。请点击上方按钮生成图表。"
                        />
                    </div>
                )}
            </section>

            {/* ==============================================================
                SECTION 3B: 2D Topological Spin-Texture & Fresnel L-TEM
               ============================================================== */}
            <section class="border border-border rounded bg-background divide-y divide-border overflow-hidden">
                <div class="px-2.5 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-2 flex-wrap">
                        <span class="font-mono text-xs font-bold uppercase text-foreground">
                            <Bi
                                en="TIER2_3B // 2D Topological Spin-Texture & Zero-Tilt Fresnel L-TEM"
                                zh="TIER2_3B // 二维拓扑自旋织构与零倾角 Fresnel L-TEM 衬度仿真"
                            />
                        </span>
                        <ConsoleBadge
                            prefix={
                                !committedTopo
                                    ? 'UNCOMMITTED'
                                    : store.topologyStaleGuard.isStale.value
                                      ? 'STALE'
                                      : 'SYNCED'
                            }
                            tone={
                                !committedTopo
                                    ? 'muted'
                                    : store.topologyStaleGuard.isStale.value
                                      ? 'warn'
                                      : 'ok'
                            }
                        />
                    </div>

                    <button
                        type="button"
                        onClick={() => void handleCommitTopology()}
                        disabled={topoBusy}
                        class="bg-accent text-background border border-accent rounded px-3 py-1 font-mono text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                    >
                        <Bi
                            en={topoBusy ? 'Sampling Grid...' : 'Commit 2D Spin Texture & L-TEM'}
                            zh={topoBusy ? '网格采样中...' : '提交二维自旋织构与 L-TEM 仿真'}
                        />
                    </button>
                </div>

                {store.topologyStaleGuard.isStale.value ? (
                    <div class="p-2 bg-background">
                        <StaleResultBanner
                            guard={store.topologyStaleGuard}
                            onRecommit={() => void handleCommitTopology()}
                            ctaLabel={biCopy('Re-Commit 2D Topology', '重新提交二维拓扑')}
                        />
                    </div>
                ) : null}

                {/* Ansatz Mode Switches */}
                <div class="px-2.5 py-2 flex items-center justify-between gap-2 flex-wrap font-mono text-xs bg-background">
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="text-[11px] text-text-muted">
                            <Bi en="POLARITY p:" zh="核极性 p:" />
                        </span>
                        {([-1, 1] as const).map((p) => (
                            <button
                                key={p}
                                type="button"
                                onClick={() => {
                                    store.topologyPolarity.value = p;
                                }}
                                class={`rounded border px-2 py-0.5 text-[11px] focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                    store.topologyPolarity.value === p
                                        ? 'bg-accent text-background border-accent font-bold'
                                        : 'bg-background border-border text-foreground hover:border-accent'
                                }`}
                            >
                                {p === -1 ? 'p = -1 (-z)' : 'p = +1 (+z)'}
                            </button>
                        ))}

                        <span class="text-[11px] text-text-muted ml-1">
                            <Bi en="WINDING:" zh="径向缠绕:" />
                        </span>
                        {(['multi-pi', 'meron'] as readonly TopologyWindingMode[]).map((wm) => (
                            <button
                                key={wm}
                                type="button"
                                onClick={() => {
                                    store.topologyWindingMode.value = wm;
                                }}
                                class={`rounded border px-2 py-0.5 text-[11px] focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                    store.topologyWindingMode.value === wm
                                        ? 'bg-accent text-background border-accent font-bold'
                                        : 'bg-background border-border text-foreground hover:border-accent'
                                }`}
                            >
                                {wm === 'multi-pi' ? 'k*pi (Skyrmion)' : 'pi/2 (Meron)'}
                            </button>
                        ))}

                        {store.topologyWindingMode.value === 'multi-pi' ? (
                            <select
                                aria-label="Radial winding integer k"
                                value={String(store.topologyRadialWindingK.value)}
                                onChange={(e) => {
                                    store.topologyRadialWindingK.value = Number(
                                        (e.currentTarget as HTMLSelectElement).value,
                                    );
                                }}
                                class="rounded border border-border bg-background px-1.5 py-0.5 text-[11px] text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            >
                                <option value="1">k = 1 (pi skyrmion)</option>
                                <option value="2">k = 2 (2*pi skyrmionium Q=0)</option>
                                <option value="3">k = 3 (3*pi target)</option>
                            </select>
                        ) : null}

                        <button
                            type="button"
                            onClick={() => {
                                store.topologyInPlaneBimeron.value =
                                    !store.topologyInPlaneBimeron.value;
                            }}
                            class={`rounded border px-2 py-0.5 text-[11px] focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                store.topologyInPlaneBimeron.value
                                    ? 'bg-accent text-background border-accent font-bold'
                                    : 'bg-background border-border text-foreground hover:border-accent'
                            }`}
                        >
                            <Bi
                                en={`SO(3) Bimeron: ${store.topologyInPlaneBimeron.value ? 'ON' : 'OFF'}`}
                                zh={`双半子旋转: ${store.topologyInPlaneBimeron.value ? '开' : '关'}`}
                            />
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                store.topologyPeriodic.value = !store.topologyPeriodic.value;
                            }}
                            class={`rounded border bg-background px-2 py-0.5 text-[11px] focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                store.topologyPeriodic.value
                                    ? 'border-foreground font-bold text-foreground'
                                    : 'border-border text-text-muted hover:border-accent'
                            }`}
                        >
                            PBC_BL: {store.topologyPeriodic.value ? 'ON' : 'OFF'}
                        </button>
                    </div>

                    <div class="flex items-center gap-1 flex-wrap text-[11px]">
                        <span class="text-text-muted">
                            <Bi en="GAMMA_H:" zh="螺旋角预设:" />
                        </span>
                        {[
                            { deg: 0, label: '0 Neel-Out' },
                            { deg: 180, label: '180 Neel-In' },
                            { deg: 90, label: '+90 Bloch-CCW' },
                            { deg: -90, label: '-90 Bloch-CW' },
                        ].map((hp) => (
                            <button
                                key={hp.deg}
                                type="button"
                                onClick={() => store.fields.helicity_deg.setSiValue(hp.deg)}
                                class="border border-border rounded bg-background px-1.5 py-0.5 text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                            >
                                {hp.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div
                    class={
                        isWide
                            ? 'grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-border'
                            : 'grid grid-cols-1 divide-y divide-border'
                    }
                >
                    {/* Topology Ansatz Register Matrix */}
                    <div class={`${isWide ? 'xl:col-span-6' : ''} min-w-0`}>
                        <RegisterTableHead
                            showProvenance={false}
                            showSiPreview={isAdvanced}
                            showDelta={showDelta}
                        />
                        <div class="divide-y divide-border">
                            {(
                                [
                                    'm',
                                    'helicity_deg',
                                    'R_tex',
                                    'topo_Nx',
                                    'topo_Ny',
                                    'topo_Lx',
                                    'topo_Ly',
                                ] as const
                            ).map((fk) => (
                                <RegisterInputRow
                                    key={fk}
                                    store={store}
                                    fieldKey={fk}
                                    showProvenance={false}
                                    showSiPreview={isAdvanced}
                                    showDelta={showDelta}
                                />
                            ))}
                        </div>
                    </div>

                    {/* Dual HiDPI Canvas Readouts + Berg-Luscher Q_BL & L-TEM Diagnostics */}
                    <div class={`${isWide ? 'xl:col-span-6' : ''} p-2.5 space-y-3 min-w-0 bg-background`}>
                        {committedTopo ? (
                            <>
                                {committedTopo.gridClamp?.wasClamped &&
                                committedTopo.gridClamp.clampNotice ? (
                                    <div class="border border-dashed border-accent rounded p-2 font-mono text-[11px] text-foreground">
                                        <ConsoleBadge
                                            prefix="GRID CLAMPED <=256"
                                            tone="warn"
                                            className="mr-1.5"
                                        />
                                        <Bi text={committedTopo.gridClamp.clampNotice} />
                                    </div>
                                ) : null}

                                <div class="flex items-center justify-between gap-2 flex-wrap font-mono text-xs">
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <ConsoleBadge
                                            prefix={`KIND:${(committedTopo.evaluation.textureKind ?? 'unknown').toUpperCase()}`}
                                            tone="accent"
                                        />
                                        <ConsoleBadge
                                            prefix={`Q = ${
                                                committedTopo.evaluation.analytical.Q.value !== null
                                                    ? formatDisplayNumber(
                                                          committedTopo.evaluation.analytical.Q
                                                              .value,
                                                      )
                                                    : 'N/A'
                                            }`}
                                            tone="ok"
                                        />
                                        {committedTopo.evaluation.discretization ? (
                                            <ConsoleBadge
                                                prefix={`Q_BL = ${
                                                    committedTopo.evaluation.discretization.Q_BL
                                                        .value !== null
                                                        ? committedTopo.evaluation.discretization.Q_BL.value.toFixed(
                                                              5,
                                                          )
                                                        : 'N/A'
                                                } (${committedTopo.evaluation.discretization.health.toUpperCase()})`}
                                                tone={
                                                    committedTopo.evaluation.discretization
                                                        .health === 'healthy'
                                                        ? 'ok'
                                                        : committedTopo.evaluation.discretization
                                                                .health === 'warning'
                                                          ? 'warn'
                                                          : 'fail'
                                                }
                                            />
                                        ) : null}
                                    </div>

                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <button
                                            type="button"
                                            onClick={() => setShowQuiver(!showQuiver)}
                                            class="border border-border rounded bg-background px-2 py-0.5 text-[11px] text-foreground hover:border-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                        >
                                            <Bi
                                                en={`Quiver: ${showQuiver ? 'ON' : 'OFF'}`}
                                                zh={`矢量箭头: ${showQuiver ? '开' : '关'}`}
                                            />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setDefocusSign(defocusSign === 1 ? -1 : 1)
                                            }
                                            class="border border-border rounded bg-background px-2 py-0.5 text-[11px] text-foreground hover:border-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                        >
                                            <Bi
                                                en={`Defocus: ${defocusSign === 1 ? '+1 Over' : '-1 Under'}`}
                                                zh={`离焦符号: ${defocusSign === 1 ? '+1 过焦' : '-1 欠焦'}`}
                                            />
                                        </button>
                                    </div>
                                </div>

                                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div class="border border-border rounded p-2 space-y-1.5">
                                        <div class="font-mono text-[11px] font-semibold text-foreground">
                                            <Bi
                                                en="HSL Spin Texture m(x, y) + Quiver"
                                                zh="HSL 实空间自旋分布 m(x, y) 与矢量场"
                                            />
                                        </div>
                                        <div class="flex justify-center border border-border rounded bg-background p-1">
                                            <canvas
                                                ref={spinCanvasRef}
                                                width={272}
                                                height={272}
                                                aria-label="2D Spin texture HSL and quiver canvas"
                                                class="block max-w-full"
                                            />
                                        </div>
                                    </div>

                                    <div class="border border-border rounded p-2 space-y-1.5">
                                        <div class="font-mono text-[11px] font-semibold text-foreground flex items-center justify-between gap-1 flex-wrap">
                                            <span>
                                                <Bi
                                                    en="Zero-Tilt Fresnel L-TEM (curl m_perp)_z"
                                                    zh="零倾角 Fresnel L-TEM 离焦衬度"
                                                />
                                            </span>
                                            {committedTopo.evaluation.ltem ? (
                                                <ConsoleBadge
                                                    prefix={committedTopo.evaluation.ltem.visibility.toUpperCase()}
                                                    tone={
                                                        committedTopo.evaluation.ltem.visibility ===
                                                        'visible'
                                                            ? 'ok'
                                                            : committedTopo.evaluation.ltem
                                                                    .visibility === 'invisible'
                                                              ? 'muted'
                                                              : 'warn'
                                                    }
                                                />
                                            ) : null}
                                        </div>
                                        <div class="flex justify-center border border-border rounded bg-background p-1">
                                            <canvas
                                                ref={ltemCanvasRef}
                                                width={272}
                                                height={272}
                                                aria-label="Simulated zero-tilt Fresnel L-TEM defocus micrograph"
                                                class="block max-w-full"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div class="border border-border rounded divide-y divide-border font-mono text-[11px] tabular-nums">
                                    {committedTopo.evaluation.discretization ? (
                                        <div class="p-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                                            <div>
                                                <span class="text-text-muted block">|Q_BL - Q|</span>
                                                <span class="font-semibold text-foreground">
                                                    {committedTopo.evaluation.discretization
                                                        .absError.value !== null
                                                        ? committedTopo.evaluation.discretization.absError.value.toExponential(
                                                              2,
                                                          )
                                                        : 'N/A'}
                                                </span>
                                            </div>
                                            <div>
                                                <span class="text-text-muted block">
                                                    <Bi en="Max Bond Angle" zh="最大键角" />
                                                </span>
                                                <span class="font-semibold text-foreground">
                                                    {committedTopo.evaluation.discretization
                                                        .maxNeighborAngleDeg.value !== null
                                                        ? `${committedTopo.evaluation.discretization.maxNeighborAngleDeg.value.toFixed(1)} deg`
                                                        : 'N/A'}
                                                </span>
                                            </div>
                                            <div>
                                                <span class="text-text-muted block">
                                                    <Bi en="Exceptional Tri" zh="奇异三角元" />
                                                </span>
                                                <span class="font-semibold text-foreground">
                                                    {
                                                        committedTopo.evaluation.discretization
                                                            .exceptionalTriangleCount
                                                    }{' '}
                                                    /{' '}
                                                    {
                                                        committedTopo.evaluation.discretization
                                                            .triangleCount
                                                    }
                                                </span>
                                            </div>
                                            <div>
                                                <span class="text-text-muted block">
                                                    <Bi en="Grid" zh="采样网格" />
                                                </span>
                                                <span class="font-semibold text-foreground">
                                                    {committedTopo.evaluation.discretization.Nx} x{' '}
                                                    {committedTopo.evaluation.discretization.Ny}
                                                </span>
                                            </div>
                                        </div>
                                    ) : null}

                                    {committedTopo.evaluation.ltem ? (
                                        <div class="p-2 space-y-0.5 text-text-muted">
                                            <div class="text-foreground font-semibold break-words">
                                                L-TEM Pattern:{' '}
                                                {committedTopo.evaluation.ltem.pattern} | Tilt
                                                Required:{' '}
                                                {committedTopo.evaluation.ltem.requiresSampleTilt
                                                    ? 'YES (curl-free at 0 tilt)'
                                                    : 'NO (visible at 0 tilt)'}
                                            </div>
                                            <div class="break-words">
                                                {
                                                    committedTopo.evaluation.ltem
                                                        .curlMechanismSummary
                                                }
                                            </div>
                                        </div>
                                    ) : null}

                                    {committedTopo.evaluation.mx3Hint ? (
                                        <div class="p-2 space-y-1">
                                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                                <span class="font-semibold text-foreground">
                                                    <Bi
                                                        en="MuMax3 Initialization Recipe"
                                                        zh="MuMax3 初态构造代码"
                                                    />
                                                </span>
                                                <CopyTextButton
                                                    copyText={
                                                        committedTopo.evaluation.mx3Hint
                                                            .nativeSnippet ??
                                                        committedTopo.evaluation.mx3Hint
                                                            .coordinateRecipeSnippet
                                                    }
                                                    label={
                                                        <Bi
                                                            en="[COPY .MX3 INIT]"
                                                            zh="[复制初态代码]"
                                                        />
                                                    }
                                                />
                                            </div>
                                            {committedTopo.evaluation.mx3Hint.nativeSnippet ? (
                                                <pre class="m-0 border border-border rounded p-1.5 overflow-x-auto bg-background text-foreground">
                                                    {committedTopo.evaluation.mx3Hint.nativeSnippet}
                                                </pre>
                                            ) : null}
                                            <pre class="m-0 border border-border rounded p-1.5 overflow-x-auto bg-background text-text-muted">
                                                {
                                                    committedTopo.evaluation.mx3Hint
                                                        .coordinateRecipeSnippet
                                                }
                                            </pre>
                                        </div>
                                    ) : null}
                                </div>
                            </>
                        ) : (
                            <div class="font-mono text-xs text-text-muted py-4">
                                <Bi
                                    en="Configure vorticity m, helicity gamma_h, radius R_tex, and sampling grid, then click [Commit 2D Spin Texture & L-TEM]."
                                    zh="请配置拓扑涡度 m、螺旋度角 gamma_h、半径 R_tex 与采样网格，然后点击上方提交按钮绘制二维自旋织构与 L-TEM 衬度图。"
                                />
                            </div>
                        )}
                    </div>
                </div>
            </section>

            {/* ==============================================================
                SECTION 3C: Finite-Thickness Skyrmion Variational Web Worker Solver
               ============================================================== */}
            <section
                id="v5-skyrmion-solver"
                tabIndex={-1}
                class="border border-border rounded bg-background divide-y divide-border overflow-hidden"
            >
                <div class="px-2.5 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-2 flex-wrap">
                        <span class="font-mono text-xs font-bold uppercase text-foreground">
                            <Bi
                                en="TIER2_3C // Finite-Thickness Skyrmion Variational Solver (Web Worker)"
                                zh="TIER2_3C // 有限厚度非局域静磁斯格明子变分求解器 (独立 Web Worker)"
                            />
                        </span>
                        <ConsoleBadge
                            prefix={`WORKER:${skStatus.toUpperCase()}`}
                            tone={
                                skStatus === 'ready'
                                    ? 'ok'
                                    : skStatus === 'solving'
                                      ? 'accent'
                                      : skStatus === 'error'
                                        ? 'fail'
                                        : 'muted'
                            }
                        />
                        {skResult ? (
                            <ConsoleBadge
                                prefix={`STATE:${skResult.status.toUpperCase()}`}
                                tone={
                                    skResult.status === 'single' || skResult.status === 'bistable'
                                        ? 'ok'
                                        : 'warn'
                                }
                            />
                        ) : null}
                    </div>

                    <div class="flex items-center gap-1.5 flex-wrap">
                        {skStatus === 'solving' ? (
                            <button
                                type="button"
                                onClick={() => store.cancelSkyrmionSolve()}
                                class="border-2 border-foreground rounded bg-background px-2.5 py-1 font-mono text-xs font-bold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                            >
                                <Bi en="Cancel Mid-Solve" zh="立即终止求解" />
                            </button>
                        ) : null}

                        <button
                            type="button"
                            onClick={handleCommitSkyrmion}
                            disabled={!skReady.ready}
                            class="bg-accent text-background border border-accent rounded px-3 py-1 font-mono text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                        >
                            <Bi
                                en={
                                    skStatus === 'solving'
                                        ? 'Restart Skyrmion Solve'
                                        : 'Solve Skyrmion Variational (Worker)'
                                }
                                zh={
                                    skStatus === 'solving'
                                        ? '重新启动变分求解'
                                        : '启动斯格明子变分求解 (Worker)'
                                }
                            />
                        </button>
                    </div>
                </div>

                {!skReady.ready ? (
                    <div class="p-2.5 bg-background">
                        <ZeroAssumptionGateBanner store={store} />
                    </div>
                ) : null}

                {store.skyrmionStaleGuard.isStale.value ? (
                    <div class="p-2 bg-background">
                        <StaleResultBanner
                            guard={store.skyrmionStaleGuard}
                            onRecommit={handleCommitSkyrmion}
                            ctaLabel={biCopy('Re-Solve Skyrmion Worker', '重新执行变分求解')}
                        />
                    </div>
                ) : null}

                {skErr ? (
                    <div class="p-2 font-mono text-xs border-l-2 border-l-foreground text-foreground bg-background break-words">
                        [WORKER ERROR] {skErr}
                    </div>
                ) : null}

                {/* Solver Mode Controls */}
                <div class="px-2.5 py-2 flex items-center justify-between gap-2 flex-wrap font-mono text-xs bg-background">
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="text-[11px] text-text-muted">
                            <Bi en="CORE POLARITY:" zh="核极性:" />
                        </span>
                        {([-1, 1] as readonly CorePolarity[]).map((cp) => (
                            <button
                                key={cp}
                                type="button"
                                onClick={() => {
                                    store.skyrmionPolarity.value = cp;
                                }}
                                class={`rounded border px-2 py-0.5 text-[11px] focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                    store.skyrmionPolarity.value === cp
                                        ? 'bg-accent text-background border-accent font-bold'
                                        : 'bg-background border-border text-foreground hover:border-accent'
                                }`}
                            >
                                {cp === -1 ? 'p = -1 (-z core)' : 'p = +1 (+z core)'}
                            </button>
                        ))}

                        <span class="text-[11px] text-text-muted ml-1">
                            <Bi en="HELICITY:" zh="螺旋模式:" />
                        </span>
                        {(['neel', 'bloch', 'free'] as readonly HelicityMode[]).map((hm) => (
                            <button
                                key={hm}
                                type="button"
                                onClick={() => {
                                    store.skyrmionHelicityMode.value = hm;
                                }}
                                class={`rounded border px-2 py-0.5 text-[11px] focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                    store.skyrmionHelicityMode.value === hm
                                        ? 'bg-accent text-background border-accent font-bold'
                                        : 'bg-background border-border text-foreground hover:border-accent'
                                }`}
                            >
                                {hm.toUpperCase()}
                            </button>
                        ))}
                    </div>

                    <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="text-[11px] text-text-muted">
                            <Bi en="E(R) UNIT:" zh="能量单位:" />
                        </span>
                        {(
                            [
                                { id: 'kBT300', label: 'k_B*T_300' },
                                { id: 'dimless-tA', label: 'E / (t*A)' },
                                { id: 'J', label: 'Joules [J]' },
                            ] as ReadonlyArray<{
                                readonly id: SkyrmionEnergyPlotUnit;
                                readonly label: string;
                            }>
                        ).map((eu) => (
                            <button
                                key={eu.id}
                                type="button"
                                onClick={() => {
                                    store.skyrmionEnergyPlotUnit.value = eu.id;
                                }}
                                class={`rounded border bg-background px-2 py-0.5 text-[11px] focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                    store.skyrmionEnergyPlotUnit.value === eu.id
                                        ? 'border-foreground font-bold text-foreground'
                                        : 'border-border text-text-muted hover:border-accent'
                                }`}
                            >
                                {eu.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Compact Skyrmion Solver Input Register Mirror */}
                <div>
                    <RegisterTableHead
                        showProvenance={isAdvanced}
                        showSiPreview={isAdvanced}
                        showDelta={showDelta}
                    />
                    <div class="divide-y divide-border">
                        {(['M_s', 'A_ex', 'K_u1', 't', 'D_ind', 'D_bulk', 'B_z'] as const).map(
                            (fk) => (
                                <RegisterInputRow
                                    key={fk}
                                    store={store}
                                    fieldKey={fk}
                                    showProvenance={isAdvanced}
                                    showSiPreview={isAdvanced}
                                    showDelta={showDelta}
                                />
                            ),
                        )}
                    </div>
                </div>

                {/* Instant 0 ms Bistable Equilibrium Branch Switcher */}
                {skResult && skResult.minima.length > 0 ? (
                    <div class="px-2.5 py-2 flex items-center justify-between gap-2 flex-wrap font-mono text-xs tabular-nums bg-background">
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="text-[11px] font-semibold text-text-muted uppercase">
                                <Bi
                                    en="Equilibrium Branches (0 ms Switch):"
                                    zh="收敛平衡态分支 (0 ms 切换):"
                                />
                            </span>
                            {skResult.minima.map((br, idx) => {
                                const isSel = idx === skBranchIdx;
                                return (
                                    <button
                                        key={`${br.branchKind}-${idx}`}
                                        type="button"
                                        onClick={() => store.selectSkyrmionBranch(idx)}
                                        class={`rounded border px-2.5 py-1 text-xs focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                            isSel
                                                ? 'bg-accent text-background border-accent font-bold'
                                                : 'bg-background border-border text-foreground hover:border-accent'
                                        }`}
                                    >
                                        [{idx}] {br.branchKind}: R_Sk ={' '}
                                        {formatDisplayNumber(
                                            Number((br.R_Sk * 1e9).toPrecision(4)),
                                        )}{' '}
                                        nm (
                                        {formatDisplayNumber(
                                            Number(br.energy.totalKBT300.toPrecision(4)),
                                        )}{' '}
                                        k_B T)
                                    </button>
                                );
                            })}
                        </div>
                        <span class="text-[11px] text-text-muted">
                            {skResult.elapsedMs.toFixed(1)} ms | {skResult.evalCount} evals |{' '}
                            {skResult.besselCallCount} Bessel calls
                        </span>
                    </div>
                ) : null}

                {/* Skyrmion E(R) Landscape & Radial Profile m_z(r) SVG Plots */}
                <div class="p-2.5 grid grid-cols-1 lg:grid-cols-2 gap-3 bg-background">
                    <SvgPlotPanel
                        plot={store.skyrmionEnergyPlot.value}
                        filenamePrefix="skyrmion_energy_landscape"
                    />
                    <SvgPlotPanel
                        plot={store.skyrmionRadialPlot.value}
                        filenamePrefix="skyrmion_radial_profile"
                    />
                </div>

                {/* Detailed Branch Energy Decomposition, Warnings, Barriers & MuMax3 Advisor */}
                {skResult ? (
                    <div class="p-2.5 space-y-3 font-mono text-xs tabular-nums bg-background">
                        {skResult.warnings.length > 0 ? (
                            <div class="flex items-center gap-1.5 flex-wrap">
                                {skResult.warnings.map((wCode) => (
                                    <ConsoleBadge key={wCode} prefix={wCode} tone="warn" />
                                ))}
                            </div>
                        ) : null}

                        {skActiveBranch ? (
                            <div
                                class={
                                    isWide
                                        ? 'grid grid-cols-1 xl:grid-cols-2 gap-3 min-w-0'
                                        : 'grid grid-cols-1 gap-3 min-w-0'
                                }
                            >
                                <div class="border border-border rounded overflow-x-auto min-w-0">
                                    <div class="border-b border-border bg-surface px-2 py-1 font-bold text-[11px] uppercase text-foreground">
                                        <Bi
                                            en={`Active Branch [${skActiveBranch.branchKind}] Geometry & Energy Terms`}
                                            zh={`当前分支 [${skActiveBranch.branchKind}] 几何与能量分解`}
                                        />
                                    </div>
                                    <table class="w-full border-collapse text-[11px] bg-background">
                                        <tbody class="divide-y divide-border">
                                            <tr class="divide-x divide-border">
                                                <td class="px-2 py-1 text-text-muted">
                                                    R_Sk / w / c
                                                </td>
                                                <td class="px-2 py-1 font-semibold">
                                                    {formatDisplayNumber(skActiveBranch.R_Sk * 1e9)}{' '}
                                                    nm /{' '}
                                                    {formatDisplayNumber(skActiveBranch.w * 1e9)} nm
                                                    / {formatDisplayNumber(skActiveBranch.c * 1e9)}{' '}
                                                    nm (R/w ={' '}
                                                    {skActiveBranch.aspectRatioRW.toFixed(3)})
                                                </td>
                                            </tr>
                                            <tr class="divide-x divide-border">
                                                <td class="px-2 py-1 text-text-muted">
                                                    Helicity gamma_h
                                                </td>
                                                <td class="px-2 py-1 font-semibold">
                                                    {(
                                                        (skActiveBranch.gamma_h * 180) /
                                                        Math.PI
                                                    ).toFixed(2)}{' '}
                                                    deg (
                                                    {skActiveBranch.isDegenerateHelicity
                                                        ? 'degenerate'
                                                        : 'chiral locked'}
                                                    )
                                                </td>
                                            </tr>
                                            <tr class="divide-x divide-border">
                                                <td class="px-2 py-1 text-text-muted">
                                                    Total Isolated E
                                                </td>
                                                <td class="px-2 py-1 font-semibold">
                                                    {skActiveBranch.energy.totalKBT300.toFixed(2)}{' '}
                                                    k_B*T_300 (
                                                    {skActiveBranch.energy.totalDimless.toFixed(4)}{' '}
                                                    t*A |{' '}
                                                    {skActiveBranch.energy.totalJ.toExponential(3)}{' '}
                                                    J)
                                                </td>
                                            </tr>
                                            <tr class="divide-x divide-border">
                                                <td class="px-2 py-1 text-text-muted">
                                                    E_ex / E_DMI / E_anis / E_Z [t*A]
                                                </td>
                                                <td class="px-2 py-1">
                                                    {skActiveBranch.energy.exchange.toFixed(3)} /{' '}
                                                    {skActiveBranch.energy.dmi.toFixed(3)} /{' '}
                                                    {skActiveBranch.energy.anisotropy.toFixed(3)} /{' '}
                                                    {skActiveBranch.energy.zeeman.toFixed(3)}
                                                </td>
                                            </tr>
                                            <tr class="divide-x divide-border">
                                                <td class="px-2 py-1 text-text-muted">
                                                    E_demag (loc / surfNL / vol) [t*A]
                                                </td>
                                                <td class="px-2 py-1">
                                                    {skActiveBranch.energy.magnetostatic.toFixed(3)}{' '}
                                                    (
                                                    {skActiveBranch.energy.magnetostaticLocal.toFixed(
                                                        3,
                                                    )}{' '}
                                                    /{' '}
                                                    {skActiveBranch.energy.magnetostaticSurfaceNonlocal.toFixed(
                                                        3,
                                                    )}{' '}
                                                    /{' '}
                                                    {skActiveBranch.energy.magnetostaticVolume.toFixed(
                                                        3,
                                                    )}
                                                    )
                                                </td>
                                            </tr>
                                            <tr class="divide-x divide-border">
                                                <td class="px-2 py-1 text-text-muted">
                                                    Parseval (F0, F1) &amp; Nodes
                                                </td>
                                                <td class="px-2 py-1">
                                                    F0=
                                                    {skActiveBranch.parsevalErrorF0.toExponential(
                                                        2,
                                                    )}
                                                    , F1=
                                                    {skActiveBranch.parsevalErrorF1.toExponential(
                                                        2,
                                                    )}{' '}
                                                    (nR={skActiveBranch.nR}, nQ={skActiveBranch.nQ})
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>

                                {/* Branch MuMax3 Grid & Initialization Advisor */}
                                {skAdvisor ? (
                                    <div class="border border-border rounded p-2.5 space-y-2 min-w-0 bg-background">
                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                            <span class="font-bold text-[11px] uppercase text-foreground">
                                                <Bi
                                                    en="Branch MuMax3 7-Smooth Grid & Init Advisor"
                                                    zh="当前分支 MuMax3 7-Smooth 网格与初态建议"
                                                />
                                            </span>
                                            <div class="flex items-center gap-1.5 flex-wrap">
                                                <CopyTextButton
                                                    copyText={skAdvisor.initSnippet}
                                                    label={
                                                        <Bi
                                                            en="[COPY INIT]"
                                                            zh="[复制初态]"
                                                        />
                                                    }
                                                />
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
                                                    class="bg-accent text-background border border-accent rounded px-2 py-0.5 text-[11px] font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                                                >
                                                    <Bi
                                                        en="Apply Mesh to Console"
                                                        zh="应用建议网格至控制台"
                                                    />
                                                </button>
                                            </div>
                                        </div>
                                        <div class="text-[11px] text-text-muted space-y-0.5">
                                            <div>
                                                Grid: {skAdvisor.nx} x {skAdvisor.ny} x{' '}
                                                {skAdvisor.nz} | dx_rec ={' '}
                                                {formatDisplayNumber(
                                                    skAdvisor.dxRecommended * 1e9,
                                                )}{' '}
                                                nm (dx_max ={' '}
                                                {formatDisplayNumber(skAdvisor.dxMax * 1e9)} nm), dz
                                                = {formatDisplayNumber(skAdvisor.dz * 1e9)} nm
                                            </div>
                                            <div>
                                                Isolated Box L_box ={' '}
                                                {formatDisplayNumber(skAdvisor.L_box * 1e9)} nm
                                                (L_min ={' '}
                                                {formatDisplayNumber(skAdvisor.L_min * 1e9)} nm)
                                            </div>
                                        </div>
                                        <pre class="m-0 border border-border rounded p-2 text-[11px] overflow-x-auto bg-background text-foreground">
                                            {skAdvisor.initSnippet}
                                        </pre>
                                    </div>
                                ) : null}
                            </div>
                        ) : null}

                        {skResult.barriers.length > 0 ? (
                            <div class="border border-border rounded p-2 text-[11px] bg-background">
                                <strong class="block mb-1 text-foreground">
                                    <Bi
                                        en="Bistable Saddle Energy Barriers:"
                                        zh="双稳态鞍点能垒:"
                                    />
                                </strong>
                                {skResult.barriers.map((bar, i) => (
                                    <div key={i} class="text-text-muted break-words">
                                        Barrier[{i}] at R ={' '}
                                        {formatDisplayNumber(bar.R_barrier * 1e9)} nm:
                                        dE(small-&gt;large) ={' '}
                                        {bar.deltaESmallToLargeKBT300.toFixed(2)} k_B*T_300 |
                                        dE(large-&gt;small) ={' '}
                                        {bar.deltaELargeToSmallKBT300.toFixed(2)} k_B*T_300
                                    </div>
                                ))}
                            </div>
                        ) : null}
                    </div>
                ) : null}
            </section>
        </div>
    );
}
