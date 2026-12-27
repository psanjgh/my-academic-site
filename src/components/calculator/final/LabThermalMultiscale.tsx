/**
 * Specialized Lab 3: On-Demand Stochastic Thermal Fluctuations & Multiscale
 * Atomistic-to-Continuum Bridging (`LabThermalMultiscale.tsx`).
 *
 * Splits `thermal` and `multiscale` into independent architectural workspace modules
 * so Langevin/Callen-Callen/surface kernels and DFT/atomistic kernels execute strictly
 * on demand, with complete `(i)` info popovers on both inputs and derived outputs.
 * Zero `U+2014` em-dashes.
 */

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Bi, biCopy } from '../../../utils/calculator/bi.ts';
import {
    runAtomisticToContinuumAsync,
    runCallenCallenAsync,
    runLocalDefectModulationAsync,
    runSurfaceAnisotropyAsync,
    runThermalFluctuationsAsync,
    runUnitCellMagnetizationAsync,
} from '../../../utils/calculator/lazyEngines.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type { BilingualCopy } from '../../../utils/calculator/types.ts';
import type {
    AtomisticConvention,
    AtomisticOutput,
    CallenCallenOutput,
    CoreStaticInput,
    GammaConfig,
    HoneycombLengthMode,
    LatticeType,
    LocalDefectOutput,
    QuantityResult,
    SurfaceAnisotropyOutput,
    ThermalOutput,
} from '../../../utils/micromag/types.ts';
import {
    BTN_SECONDARY,
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalInputRow,
    FinalKpiBox,
    FinalPill,
    LabSubTabStrip,
    StandaloneInfoPopover,
    type LabSubTabItem,
} from './FinalPrimitives.tsx';
import { ChemUnit, MathSym, type DerivedInfoId } from './MathTokens.tsx';
import type { FinalDisclosureMode, ThermalSubTabId } from './finalTypes.ts';

export interface LabThermalMultiscaleProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly activeSubTab?: ThermalSubTabId;
    readonly onSelectSubTab?: (subTab: ThermalSubTabId) => void;
}

const THERMAL_SUBTABS: ReadonlyArray<LabSubTabItem<ThermalSubTabId>> = Object.freeze([
    {
        id: 'thermal',
        indexLabel: '01',
        label: biCopy('Thermal Noise & Scaling', '随机热涨落与温度标度'),
        subtitle: biCopy(
            'Brown Langevin cell RMS field, thermal barrier & Callen-Callen scaling',
            '单网格 Brown 随机热场、热稳定因子与温度幂律标度',
        ),
    },
    {
        id: 'multiscale',
        indexLabel: '02',
        label: biCopy('DFT / Atomistic-to-Continuum', '第一性原理与晶格参数映射'),
        subtitle: biCopy(
            'Heisenberg J, DMI d & unit-cell moment to continuum scales',
            '晶格交换常数、DMI 矢量与单胞磁矩至连续介质参数映射',
        ),
    },
]);

const LATTICE_LABEL: Readonly<Record<LatticeType, BilingualCopy>> = Object.freeze({
    honeycomb: biCopy('Honeycomb (2D)', '蜂窝晶格'),
    triangular: biCopy('Triangular (2D)', '三角晶格'),
    square: biCopy('Square (2D)', '四方晶格'),
    cubic: biCopy('Simple Cubic (3D)', '简单立方'),
});

const MEV_TO_J = 1.602176634e-22;
const ANGSTROM_TO_M = 1e-10;
const ANGSTROM3_TO_M3 = 1e-30;

function parseFiniteDraft(raw: string, fallback: number): number {
    const n = Number(raw.trim());
    return Number.isFinite(n) ? n : fallback;
}

function LocalScalarInput(props: {
    readonly id: string;
    readonly symbol: string;
    readonly infoId?: DerivedInfoId;
    readonly labelEn: string;
    readonly labelZh: string;
    readonly unit?: string;
    readonly value: string;
    readonly onInput: (val: string) => void;
}): JSX.Element {
    return (
        <div class="p-2.5 space-y-1 min-w-0 bg-background">
            <div class="flex items-center justify-between gap-1.5 flex-wrap min-w-0">
                <span class="inline-flex items-center gap-1.5 flex-wrap min-w-0">
                    <label
                        for={props.id}
                        class="text-xs font-medium text-foreground cursor-pointer"
                    >
                        <MathSym symbol={props.symbol} /> ·{' '}
                        <Bi en={props.labelEn} zh={props.labelZh} />
                    </label>
                    {props.infoId !== undefined ? (
                        <StandaloneInfoPopover
                            infoId={props.infoId}
                            symbolForAria={props.symbol}
                        />
                    ) : null}
                </span>
                {props.unit ? <ChemUnit unit={props.unit} className="text-text-muted" /> : null}
            </div>
            <input
                id={props.id}
                type="text"
                inputMode="decimal"
                value={props.value}
                onInput={(e) => props.onInput((e.currentTarget as HTMLInputElement).value)}
                class="cf-input w-full min-w-0 border border-border rounded bg-background px-2.5 py-1 text-foreground focus:border-accent focus:outline-none"
            />
        </div>
    );
}

export function LabThermalMultiscale(props: LabThermalMultiscaleProps): JSX.Element {
    const { store, disclosureMode } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const f = store.fields;

    const [internalSubTab, setInternalSubTab] = useState<ThermalSubTabId>(
        props.activeSubTab ?? 'thermal',
    );
    const currentSubTab: ThermalSubTabId = props.activeSubTab ?? internalSubTab;

    const handleSelectSubTab = (next: ThermalSubTabId): void => {
        setInternalSubTab(next);
        props.onSelectSubTab?.(next);
    };

    const [pADraft, setPADraft] = useState('2');
    const [pKDraft, setPKDraft] = useState('3');
    const [pDDraft, setPDDraft] = useState('2');
    const [nSurf, setNSurf] = useState<1 | 2>(1);
    const [betaKDraft, setBetaKDraft] = useState('0.5');
    const [betaDDraft, setBetaDDraft] = useState('1.0');
    const [scaleADraft, setScaleADraft] = useState('1.0');

    const [zFuDraft, setZFuDraft] = useState('2');
    const [muFuDraft, setMuFuDraft] = useState('4.8');
    const [vUcA3Draft, setVUcA3Draft] = useState('238.5');
    const [ucMsResult, setUcMsResult] = useState<QuantityResult | null>(null);

    const [lattice, setLattice] = useState<LatticeType>('honeycomb');
    const [convention, setConvention] = useState<AtomisticConvention>('half-sum');
    const [honeycombMode, setHoneycombMode] = useState<HoneycombLengthMode>('lattice');
    const [jMevDraft, setJMevDraft] = useState('15.0');
    const [dMevDraft, setDMevDraft] = useState('0.8');
    const [kuMevDraft, setKuMevDraft] = useState('0.35');
    const [muSBohrDraft, setMuSBohrDraft] = useState('2.0');
    const [aAngDraft, setAAngDraft] = useState('4.02');
    const [tzAngDraft, setTzAngDraft] = useState('8.15');
    const [appliedAtomNotice, setAppliedAtomNotice] = useState(false);

    const [thermalOut, setThermalOut] = useState<ThermalOutput | null>(null);
    const [callenOut, setCallenOut] = useState<CallenCallenOutput | null>(null);
    const [surfOut, setSurfOut] = useState<SurfaceAnisotropyOutput | null>(null);
    const [defectOut, setDefectOut] = useState<LocalDefectOutput | null>(null);
    const [atomOut, setAtomOut] = useState<AtomisticOutput | null>(null);

    const ms = f.M_s.siValue.value;
    const aex = f.A_ex.siValue.value;
    const ku1 = f.K_u1.siValue.value;
    const ks = f.K_s.siValue.value;
    const alpha = f.alpha.siValue.value;
    const tVal = f.t.siValue.value;
    const tempK = f.T.siValue.value;
    const fixDt = f.dt.siValue.value;
    const callenM = f.callen_m.siValue.value;
    const dx = f.dx.siValue.value;
    const dy = f.dy.siValue.value;
    const dz = f.dz.siValue.value;
    const effDind = store.chiralityPreview.value.effectiveMuMax3Dind;
    const rawDbulk = f.D_bulk.siValue.value ?? 0;
    const kEffLive = store.coreStatics.value?.K_eff.value ?? null;
    const gammaMode = store.gammaMode.value;
    const gFac = f.g_factor.siValue.value;
    const fallbackGamma = store.confirmedFallbackGamma.value;

    // On-demand execution: Thermal kernels run ONLY when `thermal` sub-tab is active
    useEffect(() => {
        if (currentSubTab !== 'thermal') return;
        let cancelled = false;
        const resolvedGamma: GammaConfig | undefined =
            gammaMode === 'g-factor'
                ? gFac !== null && gFac > 0
                    ? { mode: 'g-factor', g: gFac }
                    : fallbackGamma !== null
                      ? { mode: fallbackGamma }
                      : undefined
                : { mode: gammaMode };

        if (tempK !== null) {
            const vCell =
                dx !== null && dy !== null && dz !== null && dx > 0 && dy > 0 && dz > 0
                    ? dx * dy * dz
                    : undefined;
            void runThermalFluctuationsAsync({
                T: tempK,
                ...(vCell !== undefined ? { V_cell: vCell } : {}),
                ...(kEffLive !== null ? { K_eff: kEffLive } : {}),
                ...(ms !== null ? { M_s: ms } : {}),
                ...(alpha !== null ? { alpha } : {}),
                ...(fixDt !== null ? { dt: fixDt } : {}),
                ...(resolvedGamma !== undefined ? { gamma: resolvedGamma } : {}),
            })
                .then((res) => {
                    if (!cancelled) setThermalOut(res);
                })
                .catch(() => {});
        } else {
            setThermalOut(null);
        }

        if (isAdvanced && ms !== null && aex !== null && ku1 !== null) {
            const baseInput: CoreStaticInput = {
                M_s: ms,
                A_ex: aex,
                K_u1: ku1,
                D_ind: effDind,
                D_bulk: rawDbulk,
                ...(alpha !== null ? { alpha } : {}),
                ...(tVal !== null ? { t: tVal } : {}),
                demagMode: store.demagMode.value,
            };

            if (callenM !== null && callenM > 0 && callenM <= 1) {
                void runCallenCallenAsync({
                    reference: baseInput,
                    m: callenM,
                    pA: parseFiniteDraft(pADraft, 2),
                    pK: parseFiniteDraft(pKDraft, 3),
                    pD: parseFiniteDraft(pDDraft, 2),
                })
                    .then((res) => {
                        if (!cancelled) setCallenOut(res);
                    })
                    .catch(() => {});
            } else {
                setCallenOut(null);
            }

            void runLocalDefectModulationAsync({
                baseline: baseInput,
                beta_K: parseFiniteDraft(betaKDraft, 0.5),
                beta_D: parseFiniteDraft(betaDDraft, 1.0),
                scale_A: parseFiniteDraft(scaleADraft, 1.0),
            })
                .then((res) => {
                    if (!cancelled) setDefectOut(res);
                })
                .catch(() => {});
        } else if (!isAdvanced) {
            setCallenOut(null);
            setDefectOut(null);
        }

        if (isAdvanced && ku1 !== null && ks !== null && tVal !== null && tVal > 0) {
            void runSurfaceAnisotropyAsync({
                K_v: ku1,
                K_s: ks,
                t: tVal,
                n_surf: nSurf,
                ...(ms !== null ? { M_s: ms } : {}),
            })
                .then((res) => {
                    if (!cancelled) setSurfOut(res);
                })
                .catch(() => {});
        } else {
            setSurfOut(null);
        }

        return () => {
            cancelled = true;
        };
    }, [
        currentSubTab,
        isAdvanced,
        tempK,
        fixDt,
        dx,
        dy,
        dz,
        kEffLive,
        ms,
        aex,
        ku1,
        ks,
        alpha,
        tVal,
        callenM,
        effDind,
        rawDbulk,
        gammaMode,
        gFac,
        fallbackGamma,
        pADraft,
        pKDraft,
        pDDraft,
        nSurf,
        betaKDraft,
        betaDDraft,
        scaleADraft,
    ]);

    // On-demand execution: Multiscale atomistic & unit-cell kernels run ONLY when `multiscale` is active
    useEffect(() => {
        if (currentSubTab !== 'multiscale') return;
        let cancelled = false;
        setAppliedAtomNotice(false);
        const jMev = parseFiniteDraft(jMevDraft, NaN);
        const dMev = parseFiniteDraft(dMevDraft, 0);
        const kuMev = parseFiniteDraft(kuMevDraft, 0);
        const muS = parseFiniteDraft(muSBohrDraft, NaN);
        const aAng = parseFiniteDraft(aAngDraft, NaN);
        const tzAng = parseFiniteDraft(tzAngDraft, NaN);

        if (Number.isFinite(jMev) && Number.isFinite(muS) && muS >= 0 && aAng > 0) {
            void runAtomisticToContinuumAsync({
                lattice,
                convention,
                J_J: jMev * MEV_TO_J,
                d_J: dMev * MEV_TO_J,
                k_u_J: kuMev * MEV_TO_J,
                mu_s_bohr: muS,
                a: aAng * ANGSTROM_TO_M,
                ...(lattice !== 'cubic' && tzAng > 0 ? { t_z: tzAng * ANGSTROM_TO_M } : {}),
                ...(lattice === 'honeycomb' ? { honeycombLengthMode: honeycombMode } : {}),
            })
                .then((res) => {
                    if (!cancelled) setAtomOut(res);
                })
                .catch(() => {});
        } else {
            setAtomOut(null);
        }

        if (isAdvanced) {
            const zFu = parseFiniteDraft(zFuDraft, 0);
            const muFu = parseFiniteDraft(muFuDraft, -1);
            const vUcA3 = parseFiniteDraft(vUcA3Draft, 0);
            if (zFu > 0 && muFu >= 0 && vUcA3 > 0) {
                void runUnitCellMagnetizationAsync({
                    Z_fu: zFu,
                    mu_fu: muFu,
                    V_uc: vUcA3 * ANGSTROM3_TO_M3,
                })
                    .then((res) => {
                        if (!cancelled) setUcMsResult(res);
                    })
                    .catch(() => {});
            } else {
                setUcMsResult(null);
            }
        }

        return () => {
            cancelled = true;
        };
    }, [
        currentSubTab,
        isAdvanced,
        lattice,
        convention,
        honeycombMode,
        jMevDraft,
        dMevDraft,
        kuMevDraft,
        muSBohrDraft,
        aAngDraft,
        tzAngDraft,
        zFuDraft,
        muFuDraft,
        vUcA3Draft,
    ]);

    return (
        <div
            id="cf-panel-thermal-multiscale"
            role="tabpanel"
            aria-labelledby="cf-tab-thermal-multiscale"
            class="space-y-3.5 min-w-0"
        >
            <LabSubTabStrip
                ariaLabel="Thermal and Multiscale Sub-Modules"
                items={THERMAL_SUBTABS}
                activeId={currentSubTab}
                onSelect={handleSelectSubTab}
            />

            {/* ==============================================================
                SUB-MODULE 1: Brownian Thermal Field & Callen-Callen Scaling
               ============================================================== */}
            {currentSubTab === 'thermal' ? (
                <div
                    id="cf-subpanel-thermal"
                    role="tabpanel"
                    aria-labelledby="cf-subtab-thermal"
                    class="space-y-3.5 min-w-0"
                >
                    <section class="border border-border rounded bg-background overflow-hidden min-w-0">
                        <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                            <div>
                                <h2 class="cf-section-title m-0 text-foreground">
                                    <Bi
                                        en="Stochastic Thermal Field ("
                                        zh="随机热涨落有效场 ("
                                    />
                                    <MathSym symbol="B_th_rms" />
                                    <Bi
                                        en=") & Langevin Stability"
                                        zh=") 与 Langevin 稳定性评估"
                                    />
                                </h2>
                                <div class="cf-sublabel text-text-muted">
                                    <Bi
                                        en="MuMax3 Langevin simulations require explicit "
                                        zh="MuMax3 有限温度随机动力学必须显式指定 "
                                    />
                                    <code class="cf-code">FixDt &gt; 0</code>
                                    <Bi en=" with " zh=" 并搭配 " />
                                    <code class="cf-code">SetSolver(2)</code>
                                    <Bi
                                        en=" (Heun stochastic solver)."
                                        zh=" (Heun 随机积分器)。"
                                    />
                                </div>
                            </div>
                            {thermalOut?.valid ? (
                                <FinalPill tone={thermalOut.highNoiseWarning ? 'warn' : 'ok'}>
                                    {thermalOut.highNoiseWarning ? (
                                        <Bi en="High Thermal Noise" zh="强热噪声预警" />
                                    ) : (
                                        <Bi en="Thermal Stable" zh="热涨落稳定" />
                                    )}
                                </FinalPill>
                            ) : null}
                        </div>

                        <div class="p-3.5 space-y-3.5">
                            <div class="border border-border rounded divide-y divide-border overflow-hidden">
                                <FinalInputRow store={store} fieldKey="T" />
                                <FinalInputRow
                                    store={store}
                                    fieldKey="dt"
                                    showSiPreview={isAdvanced}
                                />
                                {isAdvanced ? (
                                    <FinalInputRow store={store} fieldKey="callen_m" />
                                ) : null}
                            </div>

                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                <FinalKpiBox
                                    symbol="k_BT"
                                    infoId="k_BT"
                                    label={biCopy('Thermal Energy', '热涨落能量')}
                                    quantity={thermalOut?.E_th_meV}
                                    siUnit="meV"
                                    store={store}
                                />
                                <FinalKpiBox
                                    symbol="B_th_rms"
                                    infoId="B_th_rms"
                                    label={biCopy('Cell RMS Noise Field', '单网格随机场均方根')}
                                    quantity={thermalOut?.B_th_rms}
                                    siUnit="T"
                                    engUnit="mT"
                                    store={store}
                                    showSiCopy={isAdvanced}
                                />
                                <FinalKpiBox
                                    symbol="Delta_th"
                                    infoId="Delta_th"
                                    label={biCopy('Cell Thermal Stability', '单网格热稳定因子')}
                                    quantity={thermalOut?.Delta_th}
                                    siUnit=""
                                    store={store}
                                />
                            </div>

                            {/* Advanced Only: Callen-Callen Temperature-Scaled Parameters & Exponents */}
                            {isAdvanced ? (
                                <div class="space-y-3">
                                    {callenOut?.valid ? (
                                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                            <FinalKpiBox
                                                symbol="A_ex(T)"
                                                infoId="A_ex_T"
                                                label={biCopy('Scaled Exchange', '温度折减交换刚度')}
                                                quantity={callenOut.A_ex_T}
                                                siUnit="J/m"
                                                engUnit="pJ/m"
                                                store={store}
                                            />
                                            <FinalKpiBox
                                                symbol="K_u1(T)"
                                                infoId="K_u1_T"
                                                label={biCopy(
                                                    'Scaled Anisotropy',
                                                    '温度折减各向异性',
                                                )}
                                                quantity={callenOut.K_u1_T}
                                                siUnit="J/m^3"
                                                engUnit="kJ/m^3"
                                                store={store}
                                            />
                                            <FinalKpiBox
                                                symbol="D(T)"
                                                infoId="D_T"
                                                label={biCopy('Scaled DMI', '温度折减 DMI')}
                                                quantity={callenOut.D_T}
                                                siUnit="J/m^2"
                                                engUnit="mJ/m^2"
                                                store={store}
                                            />
                                        </div>
                                    ) : null}

                                    <div class="border border-border rounded bg-background overflow-hidden min-w-0">
                                        <div class="px-3 py-2 bg-surface border-b border-border text-xs font-medium text-foreground">
                                            <Bi
                                                en="Callen-Callen Power-Law Exponents ("
                                                zh="Callen-Callen 幂律标度指数设定 ("
                                            />
                                            <MathSym symbol="p_A" />, <MathSym symbol="p_K" />,{' '}
                                            <MathSym symbol="p_D" />)
                                        </div>
                                        <div class="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border">
                                            <LocalScalarInput
                                                id="cf-cc-pa"
                                                symbol="p_A"
                                                infoId="in_p_A"
                                                labelEn="Exchange Exponent"
                                                labelZh="交换幂指数"
                                                value={pADraft}
                                                onInput={setPADraft}
                                            />
                                            <LocalScalarInput
                                                id="cf-cc-pk"
                                                symbol="p_K"
                                                infoId="in_p_K"
                                                labelEn="Uniaxial Exponent"
                                                labelZh="单轴各向异性指数"
                                                value={pKDraft}
                                                onInput={setPKDraft}
                                            />
                                            <LocalScalarInput
                                                id="cf-cc-pd"
                                                symbol="p_D"
                                                infoId="in_p_D"
                                                labelEn="DMI Exponent"
                                                labelZh="DMI 幂指数"
                                                value={pDDraft}
                                                onInput={setPDDraft}
                                            />
                                        </div>
                                    </div>
                                </div>
                            ) : null}
                        </div>
                    </section>

                    {/* Advanced Only: Surface Anisotropy & Local Defect Pinning */}
                    {isAdvanced ? (
                        <section class="border border-border rounded bg-background overflow-hidden min-w-0">
                            <div class="px-3.5 py-2.5 bg-surface border-b border-border">
                                <h2 class="cf-section-title m-0 text-foreground">
                                    <Bi
                                        en="Surface Anisotropy ("
                                        zh="界面各向异性厚度标度 ("
                                    />
                                    <MathSym symbol="K_s" /> / <MathSym symbol="t" />
                                    <Bi
                                        en=") & Local Defect Pinning Modulation"
                                        zh=") 与局域缺陷钉扎调制"
                                    />
                                </h2>
                            </div>
                            <div class="p-3.5 space-y-3.5">
                                <div class="border border-border rounded divide-y divide-border overflow-hidden">
                                    <FinalInputRow store={store} fieldKey="K_s" showSiPreview />
                                    <div class="px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs">
                                        <span class="text-text-muted">
                                            <Bi
                                                en="Active Heavy-Metal Interfaces ("
                                                zh="贡献重金属界面数 ("
                                            />
                                            <MathSym symbol="n" />
                                            ):
                                        </span>
                                        <div class="inline-flex items-center gap-1.5 flex-wrap">
                                            {([1, 2] as const).map((n) => (
                                                <button
                                                    key={n}
                                                    type="button"
                                                    onClick={() => setNSurf(n)}
                                                    class={
                                                        nSurf === n ? BTN_SMALL_PRIMARY : BTN_SMALL
                                                    }
                                                >
                                                    <var class="cf-math-base">n</var> = {n}
                                                </button>
                                            ))}
                                            <StandaloneInfoPopover
                                                infoId="in_n_surf"
                                                symbolForAria="Active heavy-metal interfaces n"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {surfOut?.valid ? (
                                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        <FinalKpiBox
                                            symbol="K_u,tot"
                                            infoId="K_u_tot"
                                            label={biCopy(
                                                'Total Uniaxial Anisotropy',
                                                '总有效单轴各向异性',
                                            )}
                                            quantity={surfOut.K_eff_surf}
                                            siUnit="J/m^3"
                                            engUnit="kJ/m^3"
                                            store={store}
                                        />
                                        <FinalKpiBox
                                            symbol="t_SRT"
                                            infoId="t_SRT"
                                            label={biCopy(
                                                'Spin-Reorientation Thickness',
                                                '自旋重取向临界厚度',
                                            )}
                                            quantity={surfOut.t_SRT}
                                            siUnit="m"
                                            engUnit="nm"
                                            store={store}
                                        />
                                    </div>
                                ) : null}

                                <div class="border border-border rounded grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
                                    <LocalScalarInput
                                        id="cf-def-bk"
                                        symbol="beta_K"
                                        infoId="in_beta_K"
                                        labelEn="Defect Anisotropy Ratio"
                                        labelZh="缺陷各向异性倍率"
                                        value={betaKDraft}
                                        onInput={setBetaKDraft}
                                    />
                                    <LocalScalarInput
                                        id="cf-def-bd"
                                        symbol="beta_D"
                                        infoId="in_beta_D"
                                        labelEn="Defect DMI Ratio"
                                        labelZh="缺陷 DMI 倍率"
                                        value={betaDDraft}
                                        onInput={setBetaDDraft}
                                    />
                                    <LocalScalarInput
                                        id="cf-def-sa"
                                        symbol="eta_A"
                                        infoId="in_eta_A"
                                        labelEn="Defect Exchange Ratio"
                                        labelZh="缺陷交换刚度倍率"
                                        value={scaleADraft}
                                        onInput={setScaleADraft}
                                    />
                                </div>

                                {defectOut?.valid ? (
                                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        <FinalKpiBox
                                            symbol="sigma_def"
                                            infoId="sigma_def"
                                            label={biCopy('Defect Wall Energy', '缺陷区手性畴壁能')}
                                            quantity={defectOut.sigma_DW_loc}
                                            siUnit="J/m^2"
                                            engUnit="mJ/m^2"
                                            store={store}
                                        />
                                        <FinalKpiBox
                                            symbol="dsigma"
                                            infoId="dsigma_def"
                                            label={biCopy(
                                                'Wall Energy Shift \u0394\u03c3',
                                                '畴壁钉扎能势差',
                                            )}
                                            quantity={defectOut.Delta_sigma_DW}
                                            siUnit="J/m^2"
                                            engUnit="mJ/m^2"
                                            store={store}
                                        />
                                    </div>
                                ) : null}
                            </div>
                        </section>
                    ) : null}
                </div>
            ) : null}

            {/* ==============================================================
                SUB-MODULE 2: Multiscale Atomistic-to-Continuum & Unit-Cell Bridge
               ============================================================== */}
            {currentSubTab === 'multiscale' ? (
                <section
                    id="cf-subpanel-multiscale"
                    role="tabpanel"
                    aria-labelledby="cf-subtab-multiscale"
                    class="border border-border rounded bg-background overflow-hidden min-w-0"
                >
                    <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                        <div>
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi
                                    en="Multiscale DFT / Atomistic-to-Continuum Bridge"
                                    zh="第一性原理 / 原子级自旋哈密顿量至连续微磁参数映射"
                                />
                            </h2>
                            <div class="cf-sublabel text-text-muted">
                                <Bi en="Maps Heisenberg " zh="将晶格 Heisenberg 交换 " />
                                <MathSym symbol="J_ij" />
                                <Bi en=", DM vector " zh="、DM 矢量 " />
                                <MathSym symbol="d_ij" />
                                <Bi en=", single-ion " zh="、单格点各向异性 " />
                                <MathSym symbol="k_u" />
                                <Bi en=" & site moment into continuum " zh=" 与磁矩换算为连续介质 " />
                                <MathSym symbol="A_ex" />, <MathSym symbol="D" />,{' '}
                                <MathSym symbol="K_u1" />, <MathSym symbol="M_s" />.
                            </div>
                        </div>

                        <div class="flex items-center gap-1.5 flex-wrap">
                            {(isAdvanced
                                ? (['honeycomb', 'triangular', 'square', 'cubic'] as ReadonlyArray<LatticeType>)
                                : (['honeycomb', 'triangular', 'cubic'] as ReadonlyArray<LatticeType>)
                            ).map((lat) => (
                                <button
                                    key={lat}
                                    type="button"
                                    aria-pressed={lattice === lat ? 'true' : 'false'}
                                    onClick={() => setLattice(lat)}
                                    class={lattice === lat ? BTN_SMALL_PRIMARY : BTN_SMALL}
                                >
                                    <Bi text={LATTICE_LABEL[lat]} />
                                </button>
                            ))}
                            {isAdvanced ? (
                                <>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setConvention(
                                                convention === 'half-sum'
                                                    ? 'double-sum'
                                                    : 'half-sum',
                                            )
                                        }
                                        class={BTN_SMALL}
                                    >
                                        {convention === 'half-sum' ? (
                                            <>
                                                1/2 ∑ <MathSym symbol="J_ij" />{' '}
                                                <Bi en="(pair once)" zh="(单计键)" />
                                            </>
                                        ) : (
                                            <>
                                                ∑ <MathSym symbol="J_ij" />{' '}
                                                <Bi en="(double sum)" zh="(双计键)" />
                                            </>
                                        )}
                                    </button>
                                    {lattice === 'honeycomb' ? (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setHoneycombMode(
                                                    honeycombMode === 'lattice'
                                                        ? 'bond'
                                                        : 'lattice',
                                                )
                                            }
                                            class={BTN_SMALL}
                                        >
                                            {honeycombMode === 'lattice' ? (
                                                <>
                                                    <MathSym symbol="a" />{' '}
                                                    <Bi en="= lattice" zh="= 晶格常数" />
                                                </>
                                            ) : (
                                                <>
                                                    <MathSym symbol="a" />{' '}
                                                    <Bi en="= NN bond" zh="= 近邻键长" />
                                                </>
                                            )}
                                        </button>
                                    ) : null}
                                </>
                            ) : null}
                            <StandaloneInfoPopover
                                infoId="in_atom_conv"
                                symbolForAria="Atomistic Heisenberg lattice and summation convention"
                            />
                        </div>
                    </div>

                    <div class="p-3.5 space-y-3.5">
                        <div class="border border-border rounded grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
                            <LocalScalarInput
                                id="cf-at-j"
                                symbol="J_ij"
                                infoId="in_J_ij"
                                labelEn="Exchange Coupling"
                                labelZh="最近邻交换"
                                unit="meV"
                                value={jMevDraft}
                                onInput={setJMevDraft}
                            />
                            <LocalScalarInput
                                id="cf-at-d"
                                symbol="d_ij"
                                infoId="in_d_ij"
                                labelEn="Bond DMI Vector"
                                labelZh="键合 DMI 幅值"
                                unit="meV"
                                value={dMevDraft}
                                onInput={setDMevDraft}
                            />
                            <LocalScalarInput
                                id="cf-at-ku"
                                symbol="k_u"
                                infoId="in_k_u"
                                labelEn="Single-Ion Anisotropy"
                                labelZh="单格点各向异性"
                                unit="meV"
                                value={kuMevDraft}
                                onInput={setKuMevDraft}
                            />
                        </div>
                        <div class="border border-border rounded grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
                            <LocalScalarInput
                                id="cf-at-mus"
                                symbol="mu_s"
                                infoId="in_mu_s"
                                labelEn="Site Moment"
                                labelZh="格点磁矩"
                                unit="uB"
                                value={muSBohrDraft}
                                onInput={setMuSBohrDraft}
                            />
                            <LocalScalarInput
                                id="cf-at-a"
                                symbol="a"
                                infoId="in_a_lat"
                                labelEn="Lattice Constant"
                                labelZh="面内晶格常数"
                                unit="angstrom"
                                value={aAngDraft}
                                onInput={setAAngDraft}
                            />
                            <LocalScalarInput
                                id="cf-at-tz"
                                symbol="t_z"
                                infoId="in_t_z"
                                labelEn="Layer Spacing"
                                labelZh="层间有效厚度"
                                unit="angstrom"
                                value={tzAngDraft}
                                onInput={setTzAngDraft}
                            />
                        </div>

                        {atomOut?.valid ? (
                            <div class="space-y-2.5">
                                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                    <FinalKpiBox
                                        symbol="A_ex"
                                        infoId="A_ex_atom"
                                        label={biCopy('Continuum Exchange', '连续交换刚度')}
                                        quantity={atomOut.A_ex}
                                        siUnit="J/m"
                                        engUnit="pJ/m"
                                        store={store}
                                        showSiCopy={isAdvanced}
                                    />
                                    <FinalKpiBox
                                        symbol="D"
                                        infoId="D_atom"
                                        label={biCopy('Continuum DMI', '连续 DMI 常数')}
                                        quantity={atomOut.D}
                                        siUnit="J/m^2"
                                        engUnit="mJ/m^2"
                                        store={store}
                                        showSiCopy={isAdvanced}
                                    />
                                    <FinalKpiBox
                                        symbol="K_u1"
                                        infoId="K_u1_atom"
                                        label={biCopy('Continuum Anisotropy', '连续单轴各向异性')}
                                        quantity={atomOut.K_u1}
                                        siUnit="J/m^3"
                                        engUnit="kJ/m^3"
                                        store={store}
                                        showSiCopy={isAdvanced}
                                    />
                                    <FinalKpiBox
                                        symbol="M_s"
                                        infoId="M_s_atom"
                                        label={biCopy(
                                            'Continuum Magnetization',
                                            '连续饱和磁化强度',
                                        )}
                                        quantity={atomOut.M_s}
                                        siUnit="A/m"
                                        engUnit="kA/m"
                                        store={store}
                                        showSiCopy={isAdvanced}
                                    />
                                </div>
                                <div class="flex items-center gap-2 flex-wrap">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (
                                                atomOut.A_ex.status === 'ok' &&
                                                atomOut.A_ex.value !== null &&
                                                atomOut.A_ex.value > 0
                                            ) {
                                                f.A_ex.setSiValue(atomOut.A_ex.value, {
                                                    displaySignificantDigits: 5,
                                                });
                                            }
                                            if (
                                                atomOut.D.status === 'ok' &&
                                                atomOut.D.value !== null
                                            ) {
                                                f.D_ind.setSiValue(atomOut.D.value, {
                                                    displaySignificantDigits: 5,
                                                });
                                            }
                                            if (
                                                atomOut.K_u1.status === 'ok' &&
                                                atomOut.K_u1.value !== null
                                            ) {
                                                f.K_u1.setSiValue(atomOut.K_u1.value, {
                                                    displaySignificantDigits: 5,
                                                });
                                            }
                                            if (
                                                atomOut.M_s.status === 'ok' &&
                                                atomOut.M_s.value !== null &&
                                                atomOut.M_s.value > 0
                                            ) {
                                                f.M_s.setSiValue(atomOut.M_s.value, {
                                                    displaySignificantDigits: 5,
                                                });
                                            }
                                            setAppliedAtomNotice(true);
                                        }}
                                        class={BTN_SECONDARY}
                                    >
                                        <Bi
                                            en="Apply Mapped Parameters to Calculator"
                                            zh="将映射连续参数填入主计算器"
                                        />
                                    </button>
                                    {appliedAtomNotice ? (
                                        <span class="text-xs text-accent">
                                            <Bi en="Applied " zh="已填入 " />
                                            <MathSym symbol="A_ex" />, <MathSym symbol="D" />,{' '}
                                            <MathSym symbol="K_u1" />, <MathSym symbol="M_s" />
                                        </span>
                                    ) : null}
                                </div>
                            </div>
                        ) : null}

                        {/* Advanced Only: Direct Unit-Cell Z_fu * mu_fu / V_uc helper */}
                        {isAdvanced ? (
                            <div class="border border-border rounded bg-background overflow-hidden min-w-0">
                                <div class="px-3 py-2 bg-surface border-b border-border text-xs font-medium text-foreground">
                                    <Bi
                                        en="Direct Crystallographic Unit-Cell Magnetization ("
                                        zh="晶体学晶胞磁矩直接换算 ("
                                    />
                                    <MathSym symbol="Z_fu" /> · <MathSym symbol="mu_fu" /> /{' '}
                                    <MathSym symbol="V_uc" />)
                                </div>
                                <div class="grid grid-cols-1 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border items-center">
                                    <LocalScalarInput
                                        id="cf-uc-z"
                                        symbol="Z_fu"
                                        infoId="in_Z_fu"
                                        labelEn="Formula Units / Cell"
                                        labelZh="单胞化学式数"
                                        value={zFuDraft}
                                        onInput={setZFuDraft}
                                    />
                                    <LocalScalarInput
                                        id="cf-uc-mu"
                                        symbol="mu_fu"
                                        infoId="in_mu_fu"
                                        labelEn="Moment / f.u."
                                        labelZh="每化学式磁矩"
                                        unit="uB"
                                        value={muFuDraft}
                                        onInput={setMuFuDraft}
                                    />
                                    <LocalScalarInput
                                        id="cf-uc-v"
                                        symbol="V_uc"
                                        infoId="in_V_uc"
                                        labelEn="Unit-Cell Volume"
                                        labelZh="晶胞体积"
                                        unit="Å^3"
                                        value={vUcA3Draft}
                                        onInput={setVUcA3Draft}
                                    />
                                    <div class="p-2.5">
                                        <FinalKpiBox
                                            symbol="M_s"
                                            infoId="M_s_uc"
                                            label={biCopy(
                                                'Unit-Cell Magnetization',
                                                '晶胞换算饱和磁化',
                                            )}
                                            quantity={ucMsResult}
                                            siUnit="A/m"
                                            engUnit="kA/m"
                                            store={store}
                                        />
                                    </div>
                                </div>
                            </div>
                        ) : null}
                    </div>
                </section>
            ) : null}
        </div>
    );
}
