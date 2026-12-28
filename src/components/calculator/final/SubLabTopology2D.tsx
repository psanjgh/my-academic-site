/**
 * On-Demand Sub-Module: 2D Topological Spin Texture, Discrete Berg-Lüscher Charge &
 * Thin-Sample Tilted Fresnel L-TEM Contrast Simulator (`SubLabTopology2D.tsx`).
 *
 * Lazy-loaded strictly when the user selects the `topology-2d` sub-tab inside `LabPlotsSolvers`,
 * keeping 2D grid sampling and canvas rasterization unmounted while inspecting 1D curves or
 * running the Skyrmion Variational Web Worker solver. Zero `U+2014` em-dashes.
 */

import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Bi, biCopy, pickBilingual } from '../../../utils/calculator/bi.ts';
import { localeSignal } from '../../../utils/calculator/runtime.ts';
import {
    paintFresnelLtemCanvas,
    paintSpinTextureCanvas,
    type CanvasElementLike,
} from '../../../utils/calculator/canvas2d.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type { BilingualCopy } from '../../../utils/calculator/types.ts';
import type { TopologyWindingMode } from '../../../utils/micromag/topology.ts';
import {
    Canvas2DLightboxModal,
    MagnifyingGlassZoomButton,
    computeFitted2DFrame,
    download2DTextureAsHiDpiPng,
    download2DTextureAsHybridSvg,
    type Canvas2DExportOptions,
} from './ChartExportLightbox.tsx';
import {
    BTN_PRIMARY,
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalCopyButton,
    FinalInputRow,
    FinalPill,
    StandaloneInfoPopover,
    StaleResultBanner,
} from './FinalPrimitives.tsx';
import { MathSym } from './MathTokens.tsx';
import {
    buildActiveParameterSubtitle,
    formatScalarReadout,
    type FinalDisclosureMode,
} from './finalTypes.ts';

export interface SubLabTopology2DProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
}

const CANVAS_CSS_SIZE = 264;
const TILT_PRESETS_DEG: readonly number[] = [-15, 0, 15];

interface TopologyQuickPresetSpec {
    readonly id: 'neel' | 'bloch' | 'antiskyrmion' | 'skyrmionium' | 'meron' | 'bimeron';
    readonly polarity: 1 | -1;
    readonly m: number;
    readonly helicityDeg: number;
    readonly windingMode: TopologyWindingMode;
    readonly k: number;
    readonly bimeron: boolean;
}

const TOPOLOGY_QUICK_PRESETS: readonly TopologyQuickPresetSpec[] = Object.freeze([
    {
        id: 'neel',
        polarity: -1,
        m: 1,
        helicityDeg: 0,
        windingMode: 'multi-pi',
        k: 1,
        bimeron: false,
    },
    {
        id: 'bloch',
        polarity: -1,
        m: 1,
        helicityDeg: 90,
        windingMode: 'multi-pi',
        k: 1,
        bimeron: false,
    },
    {
        id: 'antiskyrmion',
        polarity: -1,
        m: -1,
        helicityDeg: 0,
        windingMode: 'multi-pi',
        k: 1,
        bimeron: false,
    },
    {
        id: 'skyrmionium',
        polarity: -1,
        m: 1,
        helicityDeg: 90,
        windingMode: 'multi-pi',
        k: 2,
        bimeron: false,
    },
    {
        id: 'meron',
        polarity: -1,
        m: 1,
        helicityDeg: 90,
        windingMode: 'meron',
        k: 1,
        bimeron: false,
    },
    {
        id: 'bimeron',
        polarity: -1,
        m: 1,
        helicityDeg: 0,
        windingMode: 'multi-pi',
        k: 1,
        bimeron: true,
    },
]);

const TEXTURE_KIND_LABEL: Readonly<Record<string, BilingualCopy>> = Object.freeze({
    skyrmion: biCopy('Skyrmion', '斯格明子'),
    antiskyrmion: biCopy('Antiskyrmion', '反斯格明子'),
    skyrmionium: biCopy('Skyrmionium (2\u03c0)', '斯格明子偶 (2\u03c0)'),
    'target-skyrmion': biCopy('Target Skyrmion (k\u03c0)', '靶状多环斯格明子'),
    meron: biCopy('Meron (\u03c0/2)', '麦纫 (\u03c0/2)'),
    antimeron: biCopy('Antimeron (\u03c0/2)', '反麦纫 (\u03c0/2)'),
    bimeron: biCopy('In-Plane Bimeron', '面内双麦纫'),
    trivial: biCopy('Trivial / Uniform', '拓扑平庸态'),
});

function normalizeAngleDeg360(deg: number): number {
    const rem = deg % 360;
    return rem < 0 ? rem + 360 : rem;
}

function detectActiveQuickPresetId(
    mVal: number | null,
    helicityDegVal: number | null,
    windingMode: TopologyWindingMode,
    kVal: number,
    bimeron: boolean,
): TopologyQuickPresetSpec['id'] | null {
    if (mVal === null || helicityDegVal === null) return null;
    if (!Number.isFinite(mVal) || !Number.isFinite(helicityDegVal)) return null;
    const normHel = normalizeAngleDeg360(helicityDegVal);
    for (const preset of TOPOLOGY_QUICK_PRESETS) {
        if (Math.round(mVal) !== preset.m) continue;
        if (windingMode !== preset.windingMode) continue;
        if (windingMode === 'multi-pi' && kVal !== preset.k) continue;
        if (bimeron !== preset.bimeron) continue;
        const targetHel = normalizeAngleDeg360(preset.helicityDeg);
        const diff = Math.abs(normHel - targetHel);
        if (diff <= 1e-4 || Math.abs(diff - 360) <= 1e-4) {
            return preset.id;
        }
    }
    return null;
}

export function SubLabTopology2D(props: SubLabTopology2DProps): JSX.Element {
    const { store, disclosureMode } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const f = store.fields;
    const locale = localeSignal.value;

    const [topoBusy, setTopoBusy] = useState(false);
    const [showQuiver, setShowQuiver] = useState(true);
    const [defocusSign, setDefocusSign] = useState<1 | -1>(1);
    const [ltemTiltDeg, setLtemTiltDeg] = useState<number>(0);
    const [ltemMetrics, setLtemMetrics] = useState<{
        maxAbsCurlZ: number;
        maxGrayDeviation: number;
        effectiveTiltDeg: number;
        foreshorteningCosBeta: number;
    } | null>(null);
    const [activeCanvasLightbox, setActiveCanvasLightbox] = useState<
        'spin-texture' | 'fresnel-ltem' | null
    >(null);

    const spinCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const ltemCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const spinZoomTriggerRef = useRef<HTMLButtonElement | null>(null);
    const ltemZoomTriggerRef = useRef<HTMLButtonElement | null>(null);

    const committedTopo = store.committedTopology.value;

    // Auto-seed initial 2D ansatz texture strictly when this sub-module mounts on demand
    const autoSeededRef = useRef(false);
    useEffect(() => {
        if (!autoSeededRef.current && store.committedTopology.value === null) {
            autoSeededRef.current = true;
            void store.commitTier2TopologyAsync();
        }
    }, [store]);

    const committedR =
        (store.topologyStaleGuard.committedParams.value?.R_tex as number | undefined) ?? undefined;
    const committedPeriodic =
        (store.topologyStaleGuard.committedParams.value?.periodic as boolean | undefined) ?? false;

    useEffect(() => {
        const grid = committedTopo?.sampledGrid;
        if (!grid || !grid.valid) {
            setLtemMetrics(null);
            return;
        }
        const fitted = computeFitted2DFrame(grid.Lx, grid.Ly, CANVAS_CSS_SIZE);
        if (spinCanvasRef.current) {
            paintSpinTextureCanvas(
                spinCanvasRef.current as unknown as CanvasElementLike,
                grid,
                {
                    cssWidth: fitted.widthPx,
                    cssHeight: fitted.heightPx,
                    showQuiver,
                    targetArrowsPerAxis: 16,
                },
            );
        }
    }, [committedTopo, showQuiver]);

    // Decoupled Fresnel L-TEM canvas effect: tilting beta or toggling defocus never repaints spinCanvasRef
    useEffect(() => {
        const grid = committedTopo?.sampledGrid;
        if (!grid || !grid.valid) {
            setLtemMetrics(null);
            return;
        }
        const fitted = computeFitted2DFrame(grid.Lx, grid.Ly, CANVAS_CSS_SIZE);
        if (ltemCanvasRef.current) {
            const res = paintFresnelLtemCanvas(
                ltemCanvasRef.current as unknown as CanvasElementLike,
                grid,
                {
                    cssWidth: fitted.widthPx,
                    cssHeight: fitted.heightPx,
                    defocusSign,
                    tiltDeg: ltemTiltDeg,
                    ...(committedR !== undefined && committedR > 0
                        ? { characteristicLength_m: committedR }
                        : {}),
                    periodic: committedPeriodic,
                },
            );
            setLtemMetrics({
                maxAbsCurlZ: res.maxAbsCurlZ,
                maxGrayDeviation: res.maxGrayDeviation,
                effectiveTiltDeg: res.effectiveTiltDeg,
                foreshorteningCosBeta: res.foreshorteningCosBeta,
            });
        }
    }, [
        committedTopo,
        defocusSign,
        ltemTiltDeg,
        committedR,
        committedPeriodic,
    ]);

    const handleCommitTopology = async (): Promise<void> => {
        setTopoBusy(true);
        try {
            await store.commitTier2TopologyAsync();
        } finally {
            setTopoBusy(false);
        }
    };

    const applyTopologyQuickPreset = (preset: TopologyQuickPresetSpec): void => {
        store.topologyPolarity.value = preset.polarity;
        f.m.setSiValue(preset.m);
        f.helicity_deg.setSiValue(preset.helicityDeg);
        store.topologyWindingMode.value = preset.windingMode;
        store.topologyRadialWindingK.value = preset.k;
        store.topologyInPlaneBimeron.value = preset.bimeron;
        void handleCommitTopology();
    };

    const activePresetId = detectActiveQuickPresetId(
        f.m.siValue.value,
        f.helicity_deg.siValue.value,
        store.topologyWindingMode.value,
        store.topologyRadialWindingK.value,
        store.topologyInPlaneBimeron.value,
    );

    const sampledGrid = committedTopo?.sampledGrid ?? null;
    const ansatzMetaClause = [
        `Ansatz R=${formatScalarReadout((f.R_tex.siValue.value ?? 15e-9) * 1e9, 3)} nm`,
        `p=${store.topologyPolarity.value === 1 ? '+1' : '-1'}`,
        `m=${f.m.displayText.value}`,
        `\u03b3_h=${f.helicity_deg.displayText.value}\u00b0`,
    ].join(', ');

    const spinTitleText = pickBilingual(
        biCopy(
            '2D Analytical Spin Texture m(x, y)',
            '二维解析拓扑自旋织构 m(x, y)',
        ),
        locale,
    );
    const tiltLabelStr = ltemTiltDeg > 0 ? `+${ltemTiltDeg}` : `${ltemTiltDeg}`;
    const ltemTitleText = pickBilingual(
        biCopy(
            `Simulated Fresnel L-TEM Micrograph (Tilt \u03b2 = ${tiltLabelStr}\u00b0)`,
            `模拟 Fresnel L-TEM 散焦衬度图 (倾角 \u03b2 = ${tiltLabelStr}\u00b0)`,
        ),
        locale,
    );

    const rawKind = committedTopo?.evaluation.textureKind ?? 'skyrmion';
    const localizedKind = TEXTURE_KIND_LABEL[rawKind] ?? biCopy(rawKind, rawKind);
    const kindText = pickBilingual(localizedKind, locale);

    const spinExportOpts: Canvas2DExportOptions | null =
        sampledGrid && sampledGrid.valid
            ? {
                  kind: 'spin-texture',
                  grid: sampledGrid,
                  filenameBase: 'spin_texture_2d',
                  title: pickBilingual(
                      biCopy(
                          '2D Topological Spin Texture m(x, y) [Analytical Reference Ansatz]',
                          '二维拓扑自旋织构 m(x, y) [理想解析参考拟设]',
                      ),
                      locale,
                  ),
                  subtitle: pickBilingual(
                      biCopy(
                          `Kind: ${kindText} | Q = ${formatScalarReadout(committedTopo?.evaluation.analytical.Q.value ?? null, 4)} | Q_BL = ${formatScalarReadout(committedTopo?.evaluation.discretization?.Q_BL.value ?? null, 4)}`,
                          `拓扑类别: ${kindText} | Q = ${formatScalarReadout(committedTopo?.evaluation.analytical.Q.value ?? null, 4)} | Q_BL = ${formatScalarReadout(committedTopo?.evaluation.discretization?.Q_BL.value ?? null, 4)}`,
                      ),
                      locale,
                  ),
                  paramSummary: buildActiveParameterSubtitle(store, ansatzMetaClause),
                  showQuiver,
                  periodic: committedPeriodic,
              }
            : null;

    const ltemExportOpts: Canvas2DExportOptions | null =
        sampledGrid && sampledGrid.valid
            ? {
                  kind: 'fresnel-ltem',
                  grid: sampledGrid,
                  filenameBase: `fresnel_ltem_tilt_${ltemTiltDeg >= 0 ? `plus${ltemTiltDeg}` : `minus${Math.abs(ltemTiltDeg)}`}deg`,
                  title: pickBilingual(
                      biCopy(
                          `Simulated Fresnel L-TEM Micrograph (Tilt \u03b2 = ${tiltLabelStr}\u00b0) [Analytical Reference Ansatz]`,
                          `模拟 Fresnel L-TEM 散焦衬度图 (倾角 \u03b2 = ${tiltLabelStr}\u00b0) [理想解析参考拟设]`,
                      ),
                      locale,
                  ),
                  subtitle: pickBilingual(
                      biCopy(
                          `Thin-sample projection (1/cos\u00b2\u03b2) | cos \u03b2 = ${formatScalarReadout(ltemMetrics?.foreshorteningCosBeta ?? 1, 4)} | ${defocusSign === 1 ? 'Overfocus (+\u0394f)' : 'Underfocus (\u2212\u0394f)'}`,
                          `薄样品精确倾角投影 (1/cos\u00b2\u03b2) | cos \u03b2 = ${formatScalarReadout(ltemMetrics?.foreshorteningCosBeta ?? 1, 4)} | ${defocusSign === 1 ? '过焦 (+\u0394f)' : '欠焦 (\u2212\u0394f)'}`,
                      ),
                      locale,
                  ),
                  paramSummary: buildActiveParameterSubtitle(
                      store,
                      `${ansatzMetaClause}, \u03b2=${tiltLabelStr}\u00b0`,
                  ),
                  defocusSign,
                  tiltDeg: ltemTiltDeg,
                  ...(committedR !== undefined && committedR > 0
                      ? { characteristicLength_m: committedR }
                      : {}),
                  periodic: committedPeriodic,
              }
            : null;
    const maxNeighborAngleDegVal =
        committedTopo?.evaluation.discretization?.maxNeighborAngleDeg.value ?? null;
    const absChargeErrorVal =
        committedTopo?.evaluation.discretization?.absError.value ?? null;

    return (
        <section
            id="cf-subpanel-topology-2d"
            role="tabpanel"
            aria-labelledby="cf-subtab-topology-2d"
            class="border border-border rounded bg-background overflow-hidden min-w-0"
        >
            <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                <div class="space-y-0.5 min-w-0">
                    <h2 class="cf-section-title m-0 text-foreground">
                        <Bi
                            en="2D Topological Spin Texture, Discrete Berg-Lüscher Charge & Tilted Fresnel L-TEM"
                            zh="二维拓扑自旋织构、离散拓扑荷与倾角 Fresnel L-TEM 衬度模拟"
                        />
                    </h2>
                    <div class="cf-sublabel text-text-muted">
                        <Bi
                            en="Switch specimen tilt (-15°, 0°, +15°) to inspect Néel skyrmion zero-tilt invisibility and bipolar crescent contrast reversal."
                            zh="切换样品倾角 (-15°, 0°, +15°) 可直观检视 Néel 斯格明子零倾角消光与正负倾角黑白双极新月衬度反转。"
                        />
                    </div>
                </div>

                <button
                    type="button"
                    data-action="compute-2d-topology"
                    disabled={topoBusy}
                    onClick={() => {
                        void handleCommitTopology();
                    }}
                    class={BTN_PRIMARY}
                >
                    <Bi
                        en={
                            topoBusy
                                ? 'Sampling...'
                                : committedTopo
                                  ? 'Refresh 2D Texture'
                                  : 'Compute 2D Texture'
                        }
                        zh={
                            topoBusy
                                ? '正在采样...'
                                : committedTopo
                                  ? '刷新二维织构'
                                  : '计算二维织构'
                        }
                    />
                </button>
            </div>

            <div class="p-3.5 space-y-3.5">
                {/* Explicit Analytical Reference-Model Disclaimer */}
                <div
                    role="note"
                    data-topology-reference-disclaimer
                    class="border border-border border-l-2 border-l-accent rounded bg-surface px-3 py-2 text-xs text-foreground leading-snug"
                >
                    <span class="font-semibold text-accent">
                        <Bi
                            en="Analytical Reference Model Notice: "
                            zh="理想解析参考模型声明："
                        />
                    </span>
                    <Bi
                        en="The 2D spin texture and Fresnel L-TEM image are generated from an ideal analytical ansatz reference model (for mesh discretization check and L-TEM contrast reference), not a real-time micromagnetic equilibrium simulation of the core material parameters."
                        zh="此处二维自旋织构与 Fresnel L-TEM 图像由理想解析拟设参考模型（Analytical Ansatz）生成，仅供网格离散化检验与洛伦兹电镜散焦衬度对照，并非基于核心材料参数的实时微磁学平衡态数值模拟。"
                    />
                </div>

                {/* Quick Topological Sector Templates (Default Néel visibly selected) */}
                <div
                    role="group"
                    aria-label="2D topological ansatz presets"
                    class="flex items-center gap-1.5 flex-wrap"
                >
                    <span class="text-xs text-text-muted mr-1">
                        <Bi en="Quick Texture:" zh="快捷拓扑态:" />
                    </span>
                    {TOPOLOGY_QUICK_PRESETS.map((preset) => {
                        const isSelected = activePresetId === preset.id;
                        return (
                            <button
                                key={preset.id}
                                type="button"
                                data-topo-preset={preset.id}
                                aria-pressed={isSelected ? 'true' : 'false'}
                                onClick={() => applyTopologyQuickPreset(preset)}
                                class={isSelected ? BTN_SMALL_PRIMARY : BTN_SMALL}
                            >
                                {preset.id === 'neel' ? (
                                    <>
                                        <Bi en="Néel Skyrmion (" zh="Néel 斯格明子 (" />
                                        <MathSym symbol="helicity_deg" /> = 0°)
                                    </>
                                ) : preset.id === 'bloch' ? (
                                    <>
                                        <Bi en="Bloch Skyrmion (" zh="Bloch 斯格明子 (" />
                                        <MathSym symbol="helicity_deg" /> = 90°)
                                    </>
                                ) : preset.id === 'antiskyrmion' ? (
                                    <Bi en="Antiskyrmion (m = -1)" zh="反斯格明子 (m = -1)" />
                                ) : preset.id === 'skyrmionium' ? (
                                    <Bi en="Skyrmionium (2π)" zh="斯格明子偶 (2π)" />
                                ) : preset.id === 'meron' ? (
                                    <Bi en="Meron (π/2)" zh="麦纫 (π/2)" />
                                ) : (
                                    <Bi en="In-Plane Bimeron" zh="面内双麦纫" />
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* Primary Controls (Basic: R_tex + Polarity; Advanced: adds m, helicity_deg, winding k, Bimeron, Periodic) */}
                <div class="border border-border rounded divide-y divide-border overflow-hidden">
                    {isAdvanced ? (
                        <div class="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-border">
                            <FinalInputRow store={store} fieldKey="m" />
                            <FinalInputRow store={store} fieldKey="helicity_deg" />
                            <FinalInputRow store={store} fieldKey="R_tex" />
                        </div>
                    ) : (
                        <div class="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-border">
                            <FinalInputRow store={store} fieldKey="R_tex" />
                            <div class="px-3 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap text-xs">
                                <span class="text-text-muted inline-flex items-center gap-1.5">
                                    <Bi en="Core Polarity:" zh="核心极性:" />
                                </span>
                                <div class="flex items-center gap-1.5 flex-wrap">
                                    {([-1, 1] as const).map((p) => (
                                        <button
                                            key={p}
                                            type="button"
                                            aria-pressed={
                                                store.topologyPolarity.value === p
                                                    ? 'true'
                                                    : 'false'
                                            }
                                            onClick={() => {
                                                store.topologyPolarity.value = p;
                                                void handleCommitTopology();
                                            }}
                                            class={
                                                store.topologyPolarity.value === p
                                                    ? BTN_SMALL_PRIMARY
                                                    : BTN_SMALL
                                            }
                                        >
                                            <var class="cf-math-base">p</var> ={' '}
                                            {p === 1 ? '+1' : '\u22121'}
                                        </button>
                                    ))}
                                    <StandaloneInfoPopover
                                        infoId="in_polarity"
                                        symbolForAria="Core polarity p"
                                    />
                                </div>
                            </div>
                        </div>
                    )}

                    {isAdvanced ? (
                        <div class="px-3 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap text-xs">
                            <div class="flex items-center gap-2 flex-wrap">
                                <span class="text-text-muted">
                                    <Bi en="Core Polarity:" zh="核心极性:" />
                                </span>
                                {([-1, 1] as const).map((p) => (
                                    <button
                                        key={p}
                                        type="button"
                                        aria-pressed={
                                            store.topologyPolarity.value === p ? 'true' : 'false'
                                        }
                                        onClick={() => {
                                            store.topologyPolarity.value = p;
                                        }}
                                        class={
                                            store.topologyPolarity.value === p
                                                ? BTN_SMALL_PRIMARY
                                                : BTN_SMALL
                                        }
                                    >
                                        <var class="cf-math-base">p</var> ={' '}
                                        {p === 1 ? '+1' : '\u22121'}
                                    </button>
                                ))}
                                <StandaloneInfoPopover
                                    infoId="in_polarity"
                                    symbolForAria="Core polarity p"
                                />
                                <select
                                    aria-label="Radial winding mode"
                                    value={store.topologyWindingMode.value}
                                    onChange={(e) => {
                                        store.topologyWindingMode.value = (
                                            e.currentTarget as HTMLSelectElement
                                        ).value as TopologyWindingMode;
                                    }}
                                    class="cf-select h-7 border border-border rounded bg-background pl-2 py-0.5 text-xs text-foreground cursor-pointer"
                                >
                                    <option value="multi-pi">
                                        {pickBilingual(
                                            biCopy('k\u00b7\u03c0 (Skyrmion)', 'k\u00b7\u03c0 (斯格明子族)'),
                                            locale,
                                        )}
                                    </option>
                                    <option value="meron">
                                        {pickBilingual(
                                            biCopy('\u03c0/2 (Meron)', '\u03c0/2 (半整数麦纫)'),
                                            locale,
                                        )}
                                    </option>
                                </select>
                                {store.topologyWindingMode.value === 'multi-pi' ? (
                                    <select
                                        aria-label="Radial multi-pi integer k"
                                        value={String(store.topologyRadialWindingK.value)}
                                        onChange={(e) => {
                                            store.topologyRadialWindingK.value = Number(
                                                (e.currentTarget as HTMLSelectElement).value,
                                            );
                                        }}
                                        class="cf-select h-7 border border-border rounded bg-background pl-2 py-0.5 text-xs text-foreground cursor-pointer"
                                    >
                                        <option value="1">k = 1</option>
                                        <option value="2">k = 2 (2{'\u03c0'})</option>
                                        <option value="3">k = 3 (3{'\u03c0'})</option>
                                    </select>
                                ) : null}
                                <StandaloneInfoPopover
                                    infoId="in_winding_order"
                                    symbolForAria="Radial winding mode and multi-pi order k"
                                />
                            </div>

                            <div class="flex items-center gap-3 flex-wrap">
                                <label class="inline-flex items-center gap-1.5 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={store.topologyInPlaneBimeron.value}
                                        onChange={(e) => {
                                            store.topologyInPlaneBimeron.value =
                                                e.currentTarget.checked;
                                        }}
                                        class="accent-accent"
                                    />
                                    <Bi en="Bimeron SO(3)" zh="面内双麦纫旋转" />
                                </label>
                                <label class="inline-flex items-center gap-1.5 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={store.topologyPeriodic.value}
                                        onChange={(e) => {
                                            store.topologyPeriodic.value = e.currentTarget.checked;
                                        }}
                                        class="accent-accent"
                                    />
                                    <Bi en="Periodic Box" zh="周期边界" />
                                </label>
                            </div>
                        </div>
                    ) : null}
                </div>

                {/* Advanced Only: 2D Sampling Box Resolution & Field of View */}
                {isAdvanced ? (
                    <div class="border border-border rounded bg-background overflow-hidden min-w-0">
                        <div class="px-3 py-2 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                            <span class="cf-section-title text-xs text-foreground">
                                <Bi
                                    en="2D Sampling Box Resolution & Field of View"
                                    zh="二维采样网格分辨率与视场尺寸"
                                />
                            </span>
                            <FinalPill tone="muted">
                                {f.topo_Nx.displayText.value} {'\u00d7'}{' '}
                                {f.topo_Ny.displayText.value}
                            </FinalPill>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-border">
                            <div class="divide-y divide-border">
                                <FinalInputRow store={store} fieldKey="topo_Nx" />
                                <FinalInputRow store={store} fieldKey="topo_Lx" />
                            </div>
                            <div class="divide-y divide-border">
                                <FinalInputRow store={store} fieldKey="topo_Ny" />
                                <FinalInputRow store={store} fieldKey="topo_Ly" />
                            </div>
                        </div>
                    </div>
                ) : null}

                <StaleResultBanner
                    guard={store.topologyStaleGuard}
                    workspaceLabel={biCopy('2D Spin Texture & L-TEM', '二维自旋织构与 L-TEM')}
                    ctaLabel={biCopy('Refresh 2D Texture', '刷新二维织构')}
                    onRecompute={() => {
                        void handleCommitTopology();
                    }}
                    disabled={topoBusy}
                />

                {/* Side-by-Side 2D Canvases: Spin Texture + Tilted Fresnel L-TEM */}
                {committedTopo && sampledGrid && sampledGrid.valid ? (
                    <div class="space-y-3">
                        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            {/* Figure A: 2D Spin Texture Canvas */}
                            <figure
                                data-canvas-card="spin-texture"
                                class="m-0 border border-border rounded bg-background p-3 space-y-2.5 min-w-0"
                            >
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    <figcaption class="text-xs font-semibold text-foreground">
                                        <Bi en="Real-Space Spin Texture " zh="实空间自旋织构 " />
                                        <var class="cf-math-base">m</var>(
                                        <var class="cf-math-base">x</var>,{' '}
                                        <var class="cf-math-base">y</var>)
                                    </figcaption>
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <label class="inline-flex items-center gap-1 text-xs cursor-pointer mr-1">
                                            <input
                                                type="checkbox"
                                                checked={showQuiver}
                                                onChange={(e) =>
                                                    setShowQuiver(e.currentTarget.checked)
                                                }
                                                class="accent-accent"
                                            />
                                            <Bi en="Arrows" zh="矢量箭头" />
                                        </label>
                                        <button
                                            type="button"
                                            data-canvas-png="spin-texture"
                                            onClick={() => {
                                                if (spinExportOpts) {
                                                    void download2DTextureAsHiDpiPng(
                                                        spinExportOpts,
                                                    );
                                                }
                                            }}
                                            class={BTN_SMALL}
                                        >
                                            <Bi en="Download PNG Image" zh="下载 PNG 图像" />
                                        </button>
                                        <button
                                            type="button"
                                            data-canvas-svg="spin-texture"
                                            onClick={() => {
                                                if (spinExportOpts) {
                                                    download2DTextureAsHybridSvg(spinExportOpts);
                                                }
                                            }}
                                            class={BTN_SMALL}
                                        >
                                            <Bi en="Download SVG Image" zh="下载 SVG 图像" />
                                        </button>
                                    </div>
                                </div>

                                <div class="relative flex justify-center min-w-0">
                                    <MagnifyingGlassZoomButton
                                        buttonRef={spinZoomTriggerRef}
                                        dataZoomId="spin-texture"
                                        dataAttrName="data-canvas-zoom"
                                        titleText={spinTitleText}
                                        onClick={() => setActiveCanvasLightbox('spin-texture')}
                                    />
                                    <canvas
                                        ref={spinCanvasRef}
                                        data-canvas="spin-texture"
                                        onClick={() => setActiveCanvasLightbox('spin-texture')}
                                        class="border border-border rounded cursor-zoom-in block max-w-full"
                                    />
                                </div>

                                {/* Visible Inline Colorbar Legend */}
                                <div
                                    data-chart-legend
                                    class="flex items-center gap-2 text-[11px] text-text-muted"
                                >
                                    <span class="shrink-0">
                                        <MathSym symbol="m_z" /> = {'\u2212'}1
                                    </span>
                                    <div
                                        class="flex-1 h-2 rounded-sm border border-border"
                                        style={{
                                            background:
                                                'linear-gradient(90deg, #0a0a0a 0%, #dc2626 50%, #f8fafc 100%)',
                                        }}
                                    />
                                    <span class="cf-code shrink-0">+1</span>
                                    <span class="shrink-0">
                                        <Bi en="(HSL wheel)" zh="(HSL 方位角色轮)" />
                                    </span>
                                </div>

                                <div class="flex items-center justify-between gap-2 flex-wrap text-xs cf-tabular text-text-muted">
                                    <div class="flex items-center gap-2 flex-wrap">
                                        <span class="inline-flex items-center gap-1">
                                            <MathSym symbol="Q" /> ={' '}
                                            <strong class="text-foreground">
                                                {formatScalarReadout(
                                                    committedTopo.evaluation.analytical.Q.value,
                                                    4,
                                                )}
                                            </strong>
                                            <StandaloneInfoPopover
                                                infoId="Q_topo"
                                                symbolForAria="Q"
                                            />
                                        </span>
                                        <span>|</span>
                                        <span class="inline-flex items-center gap-1">
                                            <MathSym symbol="Q_BL" /> ={' '}
                                            <strong class="text-foreground">
                                                {formatScalarReadout(
                                                    committedTopo.evaluation.discretization?.Q_BL
                                                        .value ?? null,
                                                    4,
                                                )}
                                            </strong>
                                            <StandaloneInfoPopover
                                                infoId="Q_BL"
                                                symbolForAria="Q_BL"
                                            />
                                        </span>
                                    </div>
                                    <FinalPill
                                        tone={
                                            committedTopo.evaluation.discretization?.health ===
                                            'healthy'
                                                ? 'ok'
                                                : 'warn'
                                        }
                                    >
                                        <Bi text={localizedKind} />
                                    </FinalPill>
                                </div>
                            </figure>

                            {/* Figure B: Tilted Fresnel L-TEM Visualizer (-15 / 0 / +15 deg) */}
                            <figure
                                data-canvas-card="fresnel-ltem"
                                class="m-0 border border-border rounded bg-background p-3 space-y-2.5 min-w-0"
                            >
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    <figcaption class="text-xs font-semibold text-foreground inline-flex items-center gap-1.5">
                                        <Bi
                                            en="Fresnel L-TEM Defocus Contrast"
                                            zh="Fresnel L-TEM 散焦洛伦兹电镜衬度"
                                        />
                                        <StandaloneInfoPopover
                                            infoId="C_eff_LTEM"
                                            symbolForAria="C_eff L-TEM"
                                        />
                                    </figcaption>
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setDefocusSign(defocusSign === 1 ? -1 : 1)
                                            }
                                            class={BTN_SMALL}
                                        >
                                            {defocusSign === 1 ? (
                                                <Bi en="Overfocus (+Δf)" zh="过焦 (+Δf)" />
                                            ) : (
                                                <Bi en="Underfocus (−Δf)" zh="欠焦 (−Δf)" />
                                            )}
                                        </button>
                                        <button
                                            type="button"
                                            data-canvas-png="fresnel-ltem"
                                            onClick={() => {
                                                if (ltemExportOpts) {
                                                    void download2DTextureAsHiDpiPng(
                                                        ltemExportOpts,
                                                    );
                                                }
                                            }}
                                            class={BTN_SMALL}
                                        >
                                            <Bi en="Download PNG Image" zh="下载 PNG 图像" />
                                        </button>
                                        <button
                                            type="button"
                                            data-canvas-svg="fresnel-ltem"
                                            onClick={() => {
                                                if (ltemExportOpts) {
                                                    download2DTextureAsHybridSvg(ltemExportOpts);
                                                }
                                            }}
                                            class={BTN_SMALL}
                                        >
                                            <Bi en="Download SVG Image" zh="下载 SVG 图像" />
                                        </button>
                                    </div>
                                </div>

                                {/* Specimen Tilt Selector (-15 deg | 0 deg | +15 deg + fine angle control) */}
                                <div class="px-2.5 py-1.5 border border-border rounded bg-surface flex items-center justify-between gap-2 flex-wrap text-xs">
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <span class="text-text-muted">
                                            <Bi en="Tilt " zh="样品倾角 " />
                                            <MathSym symbol="beta" />:
                                        </span>
                                        <div
                                            role="group"
                                            aria-label="L-TEM specimen tilt presets"
                                            class="inline-flex items-stretch h-7 border border-border rounded overflow-hidden bg-background"
                                        >
                                            {TILT_PRESETS_DEG.map((deg, idx) => {
                                                const lbl =
                                                    deg > 0 ? `+${deg}\u00b0` : `${deg}\u00b0`;
                                                return (
                                                    <button
                                                        key={deg}
                                                        type="button"
                                                        data-ltem-tilt={String(deg)}
                                                        aria-pressed={
                                                            ltemTiltDeg === deg ? 'true' : 'false'
                                                        }
                                                        onClick={() => setLtemTiltDeg(deg)}
                                                        class={`cf-seg-btn px-2 text-xs cursor-pointer ${
                                                            idx > 0
                                                                ? 'border-l border-border'
                                                                : ''
                                                        } ${
                                                            ltemTiltDeg === deg
                                                                ? 'bg-accent text-background'
                                                                : 'bg-background text-foreground hover:text-accent'
                                                        }`}
                                                    >
                                                        {lbl}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        <StandaloneInfoPopover
                                            infoId="in_ltem_tilt"
                                            symbolForAria="L-TEM specimen tilt beta and defocus"
                                        />
                                    </div>

                                    <div class="flex items-center gap-1.5">
                                        <input
                                            type="range"
                                            min={-45}
                                            max={45}
                                            step={1}
                                            value={ltemTiltDeg}
                                            aria-label="Fine L-TEM specimen tilt angle in degrees"
                                            onInput={(e) =>
                                                setLtemTiltDeg(
                                                    Number(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    ),
                                                )
                                            }
                                            class="w-20 accent-accent cursor-pointer"
                                        />
                                        <span class="cf-tabular text-foreground w-10 text-right">
                                            {tiltLabelStr}
                                            {'\u00b0'}
                                        </span>
                                    </div>
                                </div>

                                <div class="relative flex justify-center min-w-0">
                                    <MagnifyingGlassZoomButton
                                        buttonRef={ltemZoomTriggerRef}
                                        dataZoomId="fresnel-ltem"
                                        dataAttrName="data-canvas-zoom"
                                        titleText={ltemTitleText}
                                        onClick={() => setActiveCanvasLightbox('fresnel-ltem')}
                                    />
                                    <canvas
                                        ref={ltemCanvasRef}
                                        data-canvas="fresnel-ltem"
                                        onClick={() => setActiveCanvasLightbox('fresnel-ltem')}
                                        class="border border-border rounded cursor-zoom-in block max-w-full"
                                    />
                                </div>

                                {/* Visible Inline Grayscale Colorbar Legend */}
                                <div
                                    data-chart-legend
                                    class="flex items-center gap-2 text-[11px] text-text-muted"
                                >
                                    <span class="cf-code shrink-0">−ΔI</span>
                                    <div
                                        class="flex-1 h-2 rounded-sm border border-border"
                                        style={{
                                            background:
                                                'linear-gradient(90deg, #0a0a0a 0%, #808080 50%, #f8fafc 100%)',
                                        }}
                                    />
                                    <span class="cf-code shrink-0">+ΔI</span>
                                    <span class="shrink-0">
                                        <Bi en="(Fresnel I/I₀)" zh="(散焦强度 I/I₀)" />
                                    </span>
                                </div>

                                <div class="space-y-1">
                                    <div class="flex items-center justify-between gap-2 flex-wrap text-xs cf-tabular">
                                        <span class="text-text-muted">
                                            cos {'\u03b2'} ={' '}
                                            <strong class="text-foreground">
                                                {formatScalarReadout(
                                                    ltemMetrics?.foreshorteningCosBeta ?? 1,
                                                    3,
                                                )}
                                            </strong>{' '}
                                            | {'\u0394'}I<sub>max</sub> ={' '}
                                            <strong class="text-foreground">
                                                {ltemMetrics
                                                    ? `${ltemMetrics.maxGrayDeviation} / 127`
                                                    : '--'}
                                            </strong>
                                        </span>
                                        <FinalPill
                                            tone={
                                                (ltemMetrics?.maxGrayDeviation ?? 0) <= 2
                                                    ? 'muted'
                                                    : 'accent'
                                            }
                                        >
                                            {(ltemMetrics?.maxGrayDeviation ?? 0) <= 2 ? (
                                                <Bi
                                                    en="Zero-Contrast (Curl-Free)"
                                                    zh="无散焦衬度 (零旋度)"
                                                />
                                            ) : ltemTiltDeg !== 0 ? (
                                                <Bi
                                                    en={`Tilted Contrast (${tiltLabelStr}\u00b0)`}
                                                    zh={`倾角投影衬度 (${tiltLabelStr}\u00b0)`}
                                                />
                                            ) : (
                                                <Bi
                                                    en="Normal-Incidence Contrast"
                                                    zh="正入射散焦衬度"
                                                />
                                            )}
                                        </FinalPill>
                                    </div>
                                    <p class="m-0 cf-sublabel text-[11.5px] text-text-muted leading-snug">
                                        <Bi
                                            en="Exact thin-sample tilt projection: "
                                            zh="薄样品精确倾角投影旋度："
                                        />
                                        (∂<sub>x</sub>
                                        <var class="cf-math-base">m</var>
                                        <sub>y</sub> − (1 / cos<sup>2</sup>
                                        <var class="cf-math-base">β</var>) ∂<sub>y</sub>
                                        <var class="cf-math-base">m</var>
                                        <sub>x</sub>) − (∂<sub>x</sub>
                                        <var class="cf-math-base">m</var>
                                        <sub>z</sub>) tan <var class="cf-math-base">β</var>
                                        <Bi
                                            en=" sampled at (X, Y / cos β)."
                                            zh="，于投影坐标 (X, Y / cos β) 处采样。"
                                        />
                                    </p>
                                </div>
                            </figure>
                        </div>

                        {/* Advanced Diagnostics: Berg-Lüscher Lattice Discretization & MuMax3 Init Recipe */}
                        {isAdvanced ? (
                            <div class="space-y-3">
                                <div class="border border-border rounded bg-surface px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs cf-tabular">
                                    <span class="text-text-muted">
                                        <Bi
                                            en="Discrete Berg-Lüscher Lattice Audit:"
                                            zh="离散 Berg-Lüscher 晶格拓扑荷审计:"
                                        />
                                    </span>
                                    <span class="text-foreground">
                                        <Bi en="Max neighbor angle " zh="最大近邻夹角 " />
                                        <var class="cf-math-base">θ</var>
                                        <sub>max</sub> ={' '}
                                        <strong>
                                            {formatScalarReadout(maxNeighborAngleDegVal, 3)}
                                            {'\u00b0'}
                                        </strong>{' '}
                                        | |<MathSym symbol="Q_BL" /> − <MathSym symbol="Q" />| ={' '}
                                        <strong>
                                            {formatScalarReadout(absChargeErrorVal, 4)}
                                        </strong>
                                    </span>
                                </div>

                                {committedTopo.evaluation.mx3Hint ? (
                                    <div class="border border-border rounded bg-background p-3 space-y-2 text-xs">
                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                            <span class="font-medium text-foreground">
                                                <Bi
                                                    en="MuMax3 Spin-Texture Initialization Recipe"
                                                    zh="MuMax3 初始磁化织构脚本片段"
                                                />
                                            </span>
                                            <FinalCopyButton
                                                copyText={
                                                    committedTopo.evaluation.mx3Hint
                                                        .nativeSnippet ??
                                                    committedTopo.evaluation.mx3Hint
                                                        .coordinateRecipeSnippet
                                                }
                                            />
                                        </div>
                                        <pre class="cf-code m-0 p-2.5 border border-border rounded bg-surface overflow-x-auto max-h-[160px]">
                                            {committedTopo.evaluation.mx3Hint.nativeSnippet ??
                                                committedTopo.evaluation.mx3Hint
                                                    .coordinateRecipeSnippet}
                                        </pre>
                                    </div>
                                ) : null}
                            </div>
                        ) : null}
                    </div>
                ) : null}
            </div>

            {/* 2D Canvas Lightbox Modal */}
            {activeCanvasLightbox === 'spin-texture' && spinExportOpts ? (
                <Canvas2DLightboxModal
                    open
                    onClose={() => {
                        setActiveCanvasLightbox(null);
                        spinZoomTriggerRef.current?.focus({ preventScroll: true });
                    }}
                    exportOpts={spinExportOpts}
                />
            ) : null}
            {activeCanvasLightbox === 'fresnel-ltem' && ltemExportOpts ? (
                <Canvas2DLightboxModal
                    open
                    onClose={() => {
                        setActiveCanvasLightbox(null);
                        ltemZoomTriggerRef.current?.focus({ preventScroll: true });
                    }}
                    exportOpts={ltemExportOpts}
                />
            ) : null}
        </section>
    );
}
