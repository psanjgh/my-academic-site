/**
 * Specialized Lab 1: On-Demand 1D Analytical SVG Plots, Lazy 2D Spin Texture & Tilted
 * Fresnel L-TEM, and Finite-Thickness Skyrmion Variational Web Worker Solver
 * (`LabPlotsSolvers.tsx`).
 *
 * Splits the 3 tools into independent architectural workspace modules (`plots-1d`,
 * `topology-2d`, `skyrmion-solver`) so compute and rendering kernels mount strictly
 * when selected, and differentiates `Basic` vs `Advanced` disclosure across every module.
 * Zero `U+2014` em-dashes.
 */

import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Bi, biCopy } from '../../../utils/calculator/bi.ts';
import {
    buildStonerWohlfarthAstroidPlot,
    type SkyrmionEnergyPlotUnit,
    type SvgPlotDocument,
} from '../../../utils/calculator/chartsSvg.ts';
import { DEFAULT_SVG_PLOT_BUILDERS } from '../../../utils/calculator/store.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type {
    BilingualCopy,
    CalculatorFieldKey,
} from '../../../utils/calculator/types.ts';
import { formatSiScientificNumber } from '../../../utils/calculator/units.ts';
import type {
    CorePolarity,
    HelicityMode,
    SkyrmionBranchSolution,
    SkyrmionSolverStatus,
} from '../../../utils/micromag/skyrmionVariational.ts';
import { SvgPlotCardWithLightbox } from './ChartExportLightbox.tsx';
import {
    BTN_PRIMARY,
    BTN_SECONDARY,
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalCopyButton,
    FinalInputRow,
    FinalPill,
    LabSubTabStrip,
    StandaloneInfoPopover,
    StaleResultBanner,
    ZeroAssumptionGateBanner,
    type LabSubTabItem,
} from './FinalPrimitives.tsx';
import { ChemUnit, MathSym } from './MathTokens.tsx';
import { finalAsyncViews, useFinalAsyncViewsVersion } from './asyncViewLoader.ts';
import {
    buildActiveParameterSubtitle,
    formatScalarReadout,
    type FinalDisclosureMode,
    type PlotsSubTabId,
} from './finalTypes.ts';

export interface LabPlotsSolversProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly committedAstroidPlot: SvgPlotDocument | null;
    readonly onCommitAstroidPlot: (doc: SvgPlotDocument | null) => void;
    readonly activeSubTab?: PlotsSubTabId;
    readonly onSelectSubTab?: (subTab: PlotsSubTabId) => void;
    readonly onJumpToField?: (fieldKey: CalculatorFieldKey) => void;
}

const HELICITY_MODE_LABEL: Readonly<Record<'neel' | 'bloch', BilingualCopy>> = Object.freeze({
    neel: biCopy('N\u00e9el (0\u00b0/180\u00b0)', 'N\u00e9el (0\u00b0/180\u00b0)'),
    bloch: biCopy('Bloch (\u00b190\u00b0)', 'Bloch (\u00b190\u00b0)'),
});

const SKYRMION_STATUS_LABEL: Readonly<Record<SkyrmionSolverStatus, BilingualCopy>> = Object.freeze({
    single: biCopy('Single Equilibrium', '单稳态极小值'),
    bistable: biCopy('Bistable Minima', '双稳态分支'),
    'strip-out': biCopy('Strip-Out Unstable', '条纹发散失稳'),
    collapsed: biCopy('Collapsed to FM', '坍缩至铁磁态'),
    invalid: biCopy('Invalid Domain', '参数无效'),
});

const BRANCH_KIND_LABEL: Readonly<
    Record<SkyrmionBranchSolution['branchKind'], BilingualCopy>
> = Object.freeze({
    unique: biCopy('Equilibrium', '平衡态'),
    'dmi-small': biCopy('Compact DMI', 'DMI 紧凑支'),
    'dipolar-large': biCopy('Dipolar Bubble', '偶极磁泡支'),
});

export function LabPlotsSolvers(props: LabPlotsSolversProps): JSX.Element {
    const {
        store,
        disclosureMode,
        committedAstroidPlot,
        onCommitAstroidPlot,
        onJumpToField,
    } = props;
    const isAdvanced = disclosureMode === 'advanced';

    // Register 1D & Skyrmion SVG plot builders lazily inside useEffect (never mutate signals mid-render)
    useEffect(() => {
        store.registerPlotBuilders(DEFAULT_SVG_PLOT_BUILDERS);
    }, [store]);

    const [internalSubTab, setInternalSubTab] = useState<PlotsSubTabId>(
        props.activeSubTab ?? 'plots-1d',
    );
    const currentSubTab: PlotsSubTabId = props.activeSubTab ?? internalSubTab;

    useFinalAsyncViewsVersion();

    const handleSelectSubTab = (next: PlotsSubTabId): void => {
        if (next === 'topology-2d') {
            void finalAsyncViews.load('topology-2d').catch(() => {});
        }
        setInternalSubTab(next);
        props.onSelectSubTab?.(next);
    };

    // Race-safe on-demand loading for 2D Topology & Tilted L-TEM sub-module
    useEffect(() => {
        if (currentSubTab !== 'topology-2d') return;
        if (
            !finalAsyncViews.getResolved('topology-2d') &&
            !finalAsyncViews.isLoading('topology-2d') &&
            finalAsyncViews.getError('topology-2d') === null
        ) {
            void finalAsyncViews.load('topology-2d').catch(() => {});
        }
    }, [currentSubTab]);

    const subTabItems = useMemo<ReadonlyArray<LabSubTabItem<PlotsSubTabId>>>(
        () => [
            {
                id: 'plots-1d',
                indexLabel: '01',
                label: biCopy('1D Analytical Curves', '一维解析曲线'),
                subtitle: biCopy(
                    'Domain-wall profile, Kittel FMR dispersion & SW switching',
                    '一维畴壁离散剖面、Kittel 频散与翻转场曲线',
                ),
            },
            {
                id: 'topology-2d',
                indexLabel: '02',
                label: biCopy('2D Topology & Tilted L-TEM', '二维拓扑织构与倾角 L-TEM'),
                subtitle: biCopy(
                    'Real-space ansatz spin texture & Fresnel defocus micrograph',
                    '实空间拓扑拟设织构与倾角洛伦兹电镜散焦衬度',
                ),
                onWarm: () => finalAsyncViews.warm('topology-2d'),
            },
            {
                id: 'skyrmion-solver',
                indexLabel: '03',
                label: biCopy('Skyrmion Variational Solver', '斯格明子变分求解器'),
                subtitle: biCopy(
                    'Finite-thickness non-local dipolar E(R) variational minimization',
                    '有限厚度非局域偶极能量变分极小化与势垒求解',
                ),
            },
        ],
        [],
    );

    const [showAstroid, setShowAstroid] = useState(false);

    const committedPlots = store.committedPlots.value;

    const skStatus = store.skyrmionWorker.status.value;
    const skResult = store.skyrmionWorker.result.value;
    const skSelectedIdx = store.skyrmionWorker.selectedBranchIndex.value;
    const skActiveBranch = store.skyrmionWorker.activeBranch.value;
    const skAdvisor = store.skyrmionWorker.activeMx3Advisor.value;
    const skErr = store.skyrmionWorker.errorMessage.value;
    const skEnergyUnit = store.skyrmionEnergyPlotUnit.value;

    const handleCommitPlots = (): void => {
        store.registerPlotBuilders(DEFAULT_SVG_PLOT_BUILDERS);
        const bKeffNow =
            store.coreStatics.value?.B_Keff.status === 'ok' &&
            store.coreStatics.value.B_Keff.value !== null
                ? store.coreStatics.value.B_Keff.value
                : 0;
        const res = store.commitTier2Plots();
        if (res !== null) {
            onCommitAstroidPlot(buildStonerWohlfarthAstroidPlot({ B_Keff_T: bKeffNow }));
        }
    };

    const paramSubtitle1D = buildActiveParameterSubtitle(store);
    const paramSubtitleSk = buildActiveParameterSubtitle(
        store,
        `B_z=${formatScalarReadout((store.fields.B_z.siValue.value ?? 0) * 1e3, 3)} mT, p=${store.skyrmionPolarity.value === 1 ? '+1' : '-1'}`,
    );

    const TopologySubMod = finalAsyncViews.getResolved('topology-2d');
    const topologyLoadErr = finalAsyncViews.getError('topology-2d');

    return (
        <div
            id="cf-panel-plots-solvers"
            role="tabpanel"
            aria-labelledby="cf-tab-plots-solvers"
            class="space-y-3.5 min-w-0"
        >
            <LabSubTabStrip
                ariaLabel="Plots and Solvers Sub-Modules"
                items={subTabItems}
                activeId={currentSubTab}
                onSelect={handleSelectSubTab}
            />

            {/* ==============================================================
                SUB-MODULE 1: 1D Analytical SVG Profiles & Resonance Curves
               ============================================================== */}
            {currentSubTab === 'plots-1d' ? (
                <section
                    id="cf-subpanel-plots-1d"
                    role="tabpanel"
                    aria-labelledby="cf-subtab-plots-1d"
                    class="border border-border rounded bg-background overflow-hidden min-w-0"
                >
                    <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                        <div class="space-y-0.5 min-w-0">
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi
                                    en="Analytical 1D Domain-Wall, Kittel FMR & Switching Curves"
                                    zh="一维解析畴壁剖面、Kittel 铁磁共振与翻转角曲线"
                                />
                            </h2>
                            <div class="cf-sublabel text-text-muted">
                                <Bi
                                    en="Click any curve or its zoom button to inspect in Lightbox; export HiDPI PNG or Vector SVG."
                                    zh="点击曲线或图卡放大按钮全屏检视，支持直接下载含图例与参数摘要的高清 PNG 或矢量 SVG。"
                                />
                            </div>
                        </div>

                        <div class="flex items-center gap-2 flex-wrap">
                            {isAdvanced ? (
                                <label class="inline-flex items-center gap-1.5 text-xs cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={showAstroid}
                                        onChange={(e) => setShowAstroid(e.currentTarget.checked)}
                                        class="accent-accent"
                                    />
                                    <Bi en="2D SW Astroid" zh="包含二维 SW 星形线" />
                                </label>
                            ) : null}
                            <button
                                type="button"
                                data-action="generate-1d-plots"
                                disabled={!store.coreStatics.value?.valid}
                                onClick={handleCommitPlots}
                                class={BTN_PRIMARY}
                            >
                                <Bi
                                    en={committedPlots ? 'Refresh 1D Plots' : 'Generate 1D Plots'}
                                    zh={committedPlots ? '刷新一维曲线' : '生成一维曲线'}
                                />
                            </button>
                        </div>
                    </div>

                    <div class="p-3.5 space-y-3">
                        {/* Advanced Only: Curve Operating-Point & Scaling Controls */}
                        {isAdvanced ? (
                            <div class="border border-border rounded bg-background overflow-hidden min-w-0">
                                <div class="px-3 py-1.5 bg-surface border-b border-border text-xs font-medium text-foreground">
                                    <Bi
                                        en="Curve Operating-Point & Thermal Scaling Controls"
                                        zh="曲线偏置工作点与温度标度指数设置"
                                    />
                                </div>
                                <div class="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-border">
                                    <FinalInputRow store={store} fieldKey="B_ext" />
                                    <FinalInputRow store={store} fieldKey="theta_B_deg" />
                                    <FinalInputRow store={store} fieldKey="callen_m" />
                                </div>
                            </div>
                        ) : null}

                        <StaleResultBanner
                            guard={store.plotsStaleGuard}
                            workspaceLabel={biCopy('1D Analytical Curves', '一维解析曲线')}
                            ctaLabel={biCopy('Refresh 1D Plots', '立即刷新')}
                            onRecompute={handleCommitPlots}
                            disabled={!store.coreStatics.value?.valid}
                        />

                        {!committedPlots ? (
                            <div class="border border-dashed border-border rounded p-5 text-center text-xs text-text-muted">
                                <Bi
                                    en="Select 'Generate 1D Plots' to render domain-wall discretization, Kittel FMR dispersion, and Stoner-Wohlfarth switching curves."
                                    zh="点击“生成一维曲线”绘制畴壁网格离散剖面、Kittel FMR 色散与 Stoner-Wohlfarth 翻转场曲线。"
                                />
                            </div>
                        ) : (
                            <div class="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                                <SvgPlotCardWithLightbox
                                    plot={committedPlots.domainWall}
                                    filenameBase="domain_wall_profile"
                                    subtitle={paramSubtitle1D}
                                />
                                <SvgPlotCardWithLightbox
                                    plot={committedPlots.kittelFmr}
                                    filenameBase="kittel_fmr_dispersion"
                                    subtitle={paramSubtitle1D}
                                />
                                <SvgPlotCardWithLightbox
                                    plot={committedPlots.stonerWohlfarth}
                                    filenameBase="stoner_wohlfarth_switching"
                                    subtitle={paramSubtitle1D}
                                />
                                {isAdvanced ? (
                                    <SvgPlotCardWithLightbox
                                        plot={committedPlots.callenCallen}
                                        filenameBase="callen_callen_scaling"
                                        subtitle={paramSubtitle1D}
                                    />
                                ) : null}
                                {isAdvanced && showAstroid && committedAstroidPlot ? (
                                    <div class="lg:col-span-2 max-w-xl mx-auto w-full min-w-0">
                                        <SvgPlotCardWithLightbox
                                            plot={committedAstroidPlot}
                                            filenameBase="stoner_wohlfarth_astroid"
                                            subtitle={paramSubtitle1D}
                                        />
                                    </div>
                                ) : null}
                            </div>
                        )}
                    </div>
                </section>
            ) : null}

            {/* ==============================================================
                SUB-MODULE 2: Lazy 2D Spin Texture & Tilted Fresnel L-TEM
               ============================================================== */}
            {currentSubTab === 'topology-2d' ? (
                TopologySubMod ? (
                    <TopologySubMod store={store} disclosureMode={disclosureMode} />
                ) : topologyLoadErr !== null ? (
                    <div
                        role="status"
                        data-sublab-load-error="topology-2d"
                        class="border-2 border-foreground rounded bg-background p-4 flex items-center justify-between gap-2 flex-wrap text-xs"
                    >
                        <span class="text-foreground font-medium">
                            <Bi
                                en="Failed to load 2D topological texture & Fresnel L-TEM module."
                                zh="加载二维拓扑织构与倾角 Fresnel L-TEM 模块失败。"
                            />
                        </span>
                        <button
                            type="button"
                            onClick={() => {
                                void finalAsyncViews.retry('topology-2d').catch(() => {});
                            }}
                            class={BTN_SMALL_PRIMARY}
                        >
                            <Bi en="Retry Load" zh="重试加载" />
                        </button>
                    </div>
                ) : (
                    <div
                        role="status"
                        aria-busy="true"
                        class="border border-border rounded bg-background p-6 text-center text-xs text-text-muted cf-skeleton-pulse"
                    >
                        <Bi
                            en="Loading 2D topological ansatz & Fresnel L-TEM module..."
                            zh="正在按需加载二维拓扑织构与倾角 Fresnel L-TEM 模块..."
                        />
                    </div>
                )
            ) : null}

            {/* ==============================================================
                SUB-MODULE 3: Finite-Thickness Skyrmion Variational Solver
               ============================================================== */}
            {currentSubTab === 'skyrmion-solver' ? (
                <section
                    id="cf-subpanel-skyrmion-solver"
                    role="tabpanel"
                    aria-labelledby="cf-subtab-skyrmion-solver"
                    class="border border-border rounded bg-background overflow-hidden min-w-0"
                >
                    <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                        <div class="space-y-0.5 min-w-0">
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi
                                    en="Finite-Thickness Skyrmion Variational Solver"
                                    zh="有限厚度斯格明子能量变分求解器"
                                />
                            </h2>
                            <div class="cf-sublabel text-text-muted">
                                <Bi
                                    en="Non-local Bessel dipolar + exchange + anisotropy + DMI + Zeeman E(R) minimization with 0 ms branch switching."
                                    zh="含非局域 Bessel 偶极退磁核的完整 E(R) 变分极小化，支持双稳态分支 0 ms 瞬时切换与中途取消。"
                                />
                            </div>
                        </div>

                        <div class="flex items-center gap-2 flex-wrap">
                            {skStatus === 'solving' ? (
                                <button
                                    type="button"
                                    data-action="cancel-skyrmion"
                                    onClick={() => store.cancelSkyrmionSolve()}
                                    class={BTN_SECONDARY}
                                >
                                    <Bi en="Cancel Solve" zh="取消求解" />
                                </button>
                            ) : null}
                            <button
                                type="button"
                                data-action="run-skyrmion-solver"
                                disabled={
                                    skStatus === 'solving' ||
                                    !store.promotionReadiness.skyrmionSolver.value.ready
                                }
                                onClick={() => {
                                    store.registerPlotBuilders(DEFAULT_SVG_PLOT_BUILDERS);
                                    void store.commitTier2SkyrmionAsync();
                                }}
                                class={BTN_PRIMARY}
                            >
                                <Bi
                                    en={
                                        skStatus === 'solving'
                                            ? 'Solving E(R)...'
                                            : 'Solve Skyrmion E(R)'
                                    }
                                    zh={
                                        skStatus === 'solving'
                                            ? '正在求解 E(R)...'
                                            : '执行斯格明子变分求解'
                                    }
                                />
                            </button>
                        </div>
                    </div>

                    <div class="p-3.5 space-y-3.5">
                        <ZeroAssumptionGateBanner
                            store={store}
                            target="skyrmionSolver"
                            targetLabel={biCopy(
                                'Skyrmion Variational Solver',
                                '斯格明子能量变分求解器',
                            )}
                            onJumpToField={onJumpToField}
                        />

                        <div class="border border-border rounded divide-y divide-border overflow-hidden">
                            <div class="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-border">
                                <FinalInputRow store={store} fieldKey="B_z" />
                                <div class="px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs bg-background">
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <span class="text-text-muted inline-flex items-center gap-1">
                                            <Bi en="Core:" zh="极性:" />
                                        </span>
                                        {([-1, 1] as ReadonlyArray<CorePolarity>).map((pol) => (
                                            <button
                                                key={pol}
                                                type="button"
                                                aria-pressed={
                                                    store.skyrmionPolarity.value === pol
                                                        ? 'true'
                                                        : 'false'
                                                }
                                                onClick={() => {
                                                    store.skyrmionPolarity.value = pol;
                                                }}
                                                class={
                                                    store.skyrmionPolarity.value === pol
                                                        ? BTN_SMALL_PRIMARY
                                                        : BTN_SMALL
                                                }
                                            >
                                                <var class="cf-math-base">p</var> ={' '}
                                                {pol === 1 ? '+1' : '\u22121'}
                                            </button>
                                        ))}
                                        <StandaloneInfoPopover
                                            infoId="in_polarity"
                                            symbolForAria="Skyrmion core polarity p"
                                        />
                                    </div>
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <span class="text-text-muted inline-flex items-center gap-1">
                                            <Bi en="Helicity:" zh="手性模式:" />
                                        </span>
                                        {(
                                            ['neel', 'bloch', 'free'] as ReadonlyArray<HelicityMode>
                                        ).map((hm) => (
                                            <button
                                                key={hm}
                                                type="button"
                                                aria-pressed={
                                                    store.skyrmionHelicityMode.value === hm
                                                        ? 'true'
                                                        : 'false'
                                                }
                                                onClick={() => {
                                                    store.skyrmionHelicityMode.value = hm;
                                                }}
                                                class={
                                                    store.skyrmionHelicityMode.value === hm
                                                        ? BTN_SMALL_PRIMARY
                                                        : BTN_SMALL
                                                }
                                            >
                                                {hm === 'free' ? (
                                                    <>
                                                        <Bi en="Free " zh="自由 " />
                                                        <MathSym symbol="helicity_deg" />
                                                    </>
                                                ) : (
                                                    <Bi text={HELICITY_MODE_LABEL[hm]} />
                                                )}
                                            </button>
                                        ))}
                                        <StandaloneInfoPopover
                                            infoId="in_helicity_mode"
                                            symbolForAria="Skyrmion helicity mode"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        <StaleResultBanner
                            guard={store.skyrmionStaleGuard}
                            workspaceLabel={biCopy('Skyrmion E(R) Solution', '斯格明子变分解')}
                            ctaLabel={biCopy('Re-Solve E(R)', '重新求解')}
                            onRecompute={() => {
                                void store.commitTier2SkyrmionAsync();
                            }}
                            disabled={
                                skStatus === 'solving' ||
                                !store.promotionReadiness.skyrmionSolver.value.ready
                            }
                        />

                        {skErr ? (
                            <div class="border-2 border-foreground rounded p-3 text-xs text-foreground">
                                {skErr}
                            </div>
                        ) : null}

                        {skResult ? (
                            <div class="space-y-3">
                                {/* Branch Switcher (0 ms) & Advanced Energy Unit Selector */}
                                <div class="flex items-center justify-between gap-2 flex-wrap text-xs">
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <FinalPill
                                            tone={
                                                skResult.status === 'single' ||
                                                skResult.status === 'bistable'
                                                    ? 'ok'
                                                    : 'warn'
                                            }
                                        >
                                            <Bi text={SKYRMION_STATUS_LABEL[skResult.status]} />
                                        </FinalPill>
                                        {skResult.minima.map((br, idx) => (
                                            <button
                                                key={idx}
                                                type="button"
                                                onClick={() => store.selectSkyrmionBranch(idx)}
                                                class={
                                                    skSelectedIdx === idx
                                                        ? BTN_SMALL_PRIMARY
                                                        : BTN_SMALL
                                                }
                                            >
                                                <Bi text={BRANCH_KIND_LABEL[br.branchKind]} /> (
                                                <var class="cf-math-base">R</var> ={' '}
                                                {store.unitSystem.value === 'si'
                                                    ? `${formatSiScientificNumber(br.R_Sk, 4)} m`
                                                    : `${formatScalarReadout(br.R_Sk * 1e9, 4)} nm`}
                                                )
                                            </button>
                                        ))}
                                    </div>

                                    {isAdvanced ? (
                                        <div class="flex items-center gap-1 flex-wrap">
                                            <span class="text-text-muted mr-1">
                                                <Bi en="Energy Unit:" zh="能量单位:" />
                                            </span>
                                            {(
                                                [
                                                    {
                                                        id: 'kBT300',
                                                        node: (
                                                            <span>
                                                                <MathSym symbol="k_BT" /> (300 K)
                                                            </span>
                                                        ),
                                                    },
                                                    {
                                                        id: 'dimless-tA',
                                                        node: (
                                                            <span>
                                                                <MathSym symbol="t" />·
                                                                <MathSym symbol="A_ex" />
                                                            </span>
                                                        ),
                                                    },
                                                    { id: 'J', node: 'J (SI)' },
                                                ] as ReadonlyArray<{
                                                    id: SkyrmionEnergyPlotUnit;
                                                    node: ComponentChildren;
                                                }>
                                            ).map((eu) => (
                                                <button
                                                    key={eu.id}
                                                    type="button"
                                                    onClick={() => {
                                                        store.skyrmionEnergyPlotUnit.value = eu.id;
                                                    }}
                                                    class={
                                                        skEnergyUnit === eu.id
                                                            ? BTN_SMALL_PRIMARY
                                                            : BTN_SMALL
                                                    }
                                                >
                                                    {eu.node}
                                                </button>
                                            ))}
                                        </div>
                                    ) : null}
                                </div>

                                {skActiveBranch ? (
                                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs cf-tabular">
                                        <div class="border border-border rounded p-2.5 space-y-1">
                                            <div class="flex items-center justify-between gap-1 flex-wrap text-text-muted">
                                                <span>
                                                    <Bi en="Equilibrium Radius " zh="平衡半径 " />
                                                    <MathSym symbol="R_Sk" />
                                                </span>
                                                <StandaloneInfoPopover
                                                    infoId="R_Sk"
                                                    symbolForAria="R_Sk"
                                                />
                                            </div>
                                            <div class="cf-kpi-value">
                                                {store.unitSystem.value === 'si' ? (
                                                    <>
                                                        {formatSiScientificNumber(
                                                            skActiveBranch.R_Sk,
                                                            5,
                                                        )}{' '}
                                                        <ChemUnit
                                                            unit="m"
                                                            className="text-text-muted font-normal"
                                                        />
                                                    </>
                                                ) : (
                                                    <>
                                                        {formatScalarReadout(
                                                            skActiveBranch.R_Sk * 1e9,
                                                            4,
                                                        )}{' '}
                                                        <ChemUnit
                                                            unit="nm"
                                                            className="text-text-muted font-normal"
                                                        />
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                        <div class="border border-border rounded p-2.5 space-y-1">
                                            <div class="flex items-center justify-between gap-1 flex-wrap text-text-muted">
                                                <span>
                                                    <Bi en="Wall Width " zh="壁宽参数 " />
                                                    <MathSym symbol="w" />
                                                </span>
                                                <StandaloneInfoPopover
                                                    infoId="w_Sk"
                                                    symbolForAria="w"
                                                />
                                            </div>
                                            <div class="cf-kpi-value">
                                                {store.unitSystem.value === 'si' ? (
                                                    <>
                                                        {formatSiScientificNumber(
                                                            skActiveBranch.w,
                                                            5,
                                                        )}{' '}
                                                        <ChemUnit
                                                            unit="m"
                                                            className="text-text-muted font-normal"
                                                        />
                                                    </>
                                                ) : (
                                                    <>
                                                        {formatScalarReadout(
                                                            skActiveBranch.w * 1e9,
                                                            4,
                                                        )}{' '}
                                                        <ChemUnit
                                                            unit="nm"
                                                            className="text-text-muted font-normal"
                                                        />
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                        <div class="border border-border rounded p-2.5 space-y-1">
                                            <div class="flex items-center justify-between gap-1 flex-wrap text-text-muted">
                                                <span>
                                                    <Bi en="Energy " zh="相对铁磁态能量 " />
                                                    <MathSym symbol="E_tot" />
                                                </span>
                                                <StandaloneInfoPopover
                                                    infoId="E_Sk"
                                                    symbolForAria="E_Sk"
                                                />
                                            </div>
                                            <div class="cf-kpi-value">
                                                {store.unitSystem.value === 'si' ||
                                                (isAdvanced && skEnergyUnit === 'J') ? (
                                                    <>
                                                        {formatSiScientificNumber(
                                                            skActiveBranch.energy.totalJ,
                                                            5,
                                                        )}{' '}
                                                        <ChemUnit
                                                            unit="J"
                                                            className="text-text-muted font-normal"
                                                        />
                                                    </>
                                                ) : isAdvanced &&
                                                  skEnergyUnit === 'dimless-tA' ? (
                                                    <>
                                                        {formatScalarReadout(
                                                            skActiveBranch.energy.totalDimless,
                                                            4,
                                                        )}{' '}
                                                        <span class="text-xs text-text-muted font-normal">
                                                            <MathSym symbol="t" />·
                                                            <MathSym symbol="A_ex" />
                                                        </span>
                                                    </>
                                                ) : (
                                                    <>
                                                        {formatScalarReadout(
                                                            skActiveBranch.energy.totalKBT300,
                                                            4,
                                                        )}{' '}
                                                        <span class="text-text-muted font-normal">
                                                            <MathSym symbol="k_BT" />
                                                        </span>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                        <div class="border border-border rounded p-2.5 space-y-1">
                                            <div class="flex items-center justify-between gap-1 flex-wrap text-text-muted">
                                                <span>
                                                    <Bi en="Optimal Helicity " zh="最优螺旋角 " />
                                                    <MathSym symbol="helicity_deg" />
                                                </span>
                                                <StandaloneInfoPopover
                                                    infoId="gamma_Sk"
                                                    symbolForAria="gamma_h"
                                                />
                                            </div>
                                            <div class="cf-kpi-value">
                                                {formatScalarReadout(
                                                    (skActiveBranch.gamma_h * 180) / Math.PI,
                                                    4,
                                                )}
                                                {'\u00b0'}
                                            </div>
                                        </div>
                                    </div>
                                ) : null}

                                {/* Advanced Only: 5-Term Dimensionless Energy Decomposition */}
                                {isAdvanced && skActiveBranch ? (
                                    <div class="border border-border rounded bg-surface p-3 space-y-2 text-xs cf-tabular">
                                        <div class="font-medium text-foreground">
                                            <Bi
                                                en="5-Term Energy Decomposition (in units of "
                                                zh="五项能量分量分解（以无量纲 "
                                            />
                                            <MathSym symbol="t" />·<MathSym symbol="A_ex" />
                                            <Bi en=")" zh=" 为单位）" />
                                        </div>
                                        <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                            <div>
                                                <span class="text-text-muted">
                                                    <Bi en="Exchange: " zh="交换能: " />
                                                </span>
                                                <strong>
                                                    {formatScalarReadout(
                                                        skActiveBranch.energy.exchange,
                                                        4,
                                                    )}
                                                </strong>
                                            </div>
                                            <div>
                                                <span class="text-text-muted">DMI: </span>
                                                <strong>
                                                    {formatScalarReadout(
                                                        skActiveBranch.energy.dmi,
                                                        4,
                                                    )}
                                                </strong>
                                            </div>
                                            <div>
                                                <span class="text-text-muted">
                                                    <Bi en="Anisotropy: " zh="各向异性: " />
                                                </span>
                                                <strong>
                                                    {formatScalarReadout(
                                                        skActiveBranch.energy.anisotropy,
                                                        4,
                                                    )}
                                                </strong>
                                            </div>
                                            <div>
                                                <span class="text-text-muted">Zeeman: </span>
                                                <strong>
                                                    {formatScalarReadout(
                                                        skActiveBranch.energy.zeeman,
                                                        4,
                                                    )}
                                                </strong>
                                            </div>
                                            <div>
                                                <span class="text-text-muted">
                                                    <Bi en="Dipolar: " zh="偶极退磁: " />
                                                </span>
                                                <strong>
                                                    {formatScalarReadout(
                                                        skActiveBranch.energy.magnetostatic,
                                                        4,
                                                    )}
                                                </strong>
                                            </div>
                                        </div>
                                    </div>
                                ) : null}

                                <div class="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                                    <SvgPlotCardWithLightbox
                                        plot={store.skyrmionEnergyPlot.value}
                                        filenameBase="skyrmion_energy_landscape"
                                        subtitle={paramSubtitleSk}
                                    />
                                    <SvgPlotCardWithLightbox
                                        plot={store.skyrmionRadialPlot.value}
                                        filenameBase="skyrmion_radial_profile"
                                        subtitle={paramSubtitleSk}
                                    />
                                </div>

                                {isAdvanced && skAdvisor ? (
                                    <div class="border border-border rounded bg-background p-3 space-y-2 text-xs">
                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                            <span class="font-medium text-foreground">
                                                <Bi
                                                    en="Recommended MuMax3 Skyrmion Box & Relaxation Snippet"
                                                    zh="推荐 MuMax3 斯格明子模拟盒与弛豫脚本"
                                                />
                                            </span>
                                            <FinalCopyButton copyText={skAdvisor.initSnippet} />
                                        </div>
                                        <pre class="cf-code m-0 p-2.5 border border-border rounded bg-surface overflow-x-auto">
                                            {skAdvisor.initSnippet}
                                        </pre>
                                    </div>
                                ) : null}
                            </div>
                        ) : null}
                    </div>
                </section>
            ) : null}
        </div>
    );
}
