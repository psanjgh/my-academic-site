/**
 * Module Tab 04: Stochastic Thermal Fluctuations, Callen-Callen Scaling,
 * Surface Anisotropy, Local Defect Pinning & Multiscale Atomistic Bridging
 * (`src/components/calculator/v1/TabThermalMultiscale.tsx`).
 *
 * Lazy-loads `thermal.ts` and `multiscale.ts` via `lazyEngines.ts` strictly
 * when this tab is mounted/active.
 */

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
    Bi,
    biCopy,
    localeSignal,
    pickBilingual,
    runAtomisticToContinuumAsync,
    runCallenCallenAsync,
    runLocalDefectModulationAsync,
    runSurfaceAnisotropyAsync,
    runThermalFluctuationsAsync,
    runUnitCellMagnetizationAsync,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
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
    BTN_MICRO,
    BTN_PRIMARY,
    BTN_SECONDARY,
    KpiCard,
    NumericFieldCard,
    StatusBadge,
} from './SharedPrimitives.tsx';
import type { V1DisclosureMode } from './v1Types.ts';

export interface TabThermalMultiscaleProps {
    readonly store: CalculatorStore;
    readonly disclosureMode?: V1DisclosureMode;
}

const MEV_TO_J = 1.602176634e-22;
const ANGSTROM_TO_M = 1e-10;
const ANGSTROM3_TO_M3 = 1e-30;

function parseFiniteDraft(raw: string, fallback: number): number {
    const n = Number(raw.trim());
    return Number.isFinite(n) ? n : fallback;
}

function LocalDraftField(props: {
    readonly id: string;
    readonly symbol: string;
    readonly labelEn: string;
    readonly labelZh: string;
    readonly unit?: string;
    readonly value: string;
    readonly onInput: (val: string) => void;
}): JSX.Element {
    return (
        <div class="flex flex-col gap-1 min-w-0">
            <div class="flex items-center justify-between gap-1.5 min-w-0">
                <label
                    for={props.id}
                    class="font-mono text-xs font-bold text-foreground leading-none cursor-pointer"
                >
                    {props.symbol}
                </label>
                {props.unit ? (
                    <span class="shrink-0 inline-flex items-center bg-background text-text-muted border border-border rounded px-1.5 py-0.5 font-mono text-[11px] leading-tight select-none">
                        {props.unit}
                    </span>
                ) : null}
            </div>
            <label
                for={props.id}
                class="text-[11px] text-text-muted leading-tight cursor-pointer min-w-0"
            >
                <Bi en={props.labelEn} zh={props.labelZh} />
            </label>
            <input
                id={props.id}
                type="text"
                inputMode="decimal"
                value={props.value}
                onInput={(e) => props.onInput(e.currentTarget.value)}
                class="w-full min-w-0 bg-background text-foreground border border-border rounded px-2.5 py-1.5 font-mono tabular-nums text-sm font-semibold focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
            />
        </div>
    );
}

export function TabThermalMultiscale(props: TabThermalMultiscaleProps): JSX.Element {
    const { store, disclosureMode = 'basic' } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const isWide = store.wideView.value;
    const f = store.fields;
    const unitMode = store.unitSystem.value;

    // Callen-Callen power-law exponents
    const [pADraft, setPADraft] = useState('2');
    const [pKDraft, setPKDraft] = useState('3');
    const [pDDraft, setPDDraft] = useState('2');

    // Surface anisotropy interface multiplicity (1 or 2)
    const [nSurf, setNSurf] = useState<1 | 2>(1);

    // Local defect multipliers
    const [betaKDraft, setBetaKDraft] = useState('0.5');
    const [betaDDraft, setBetaDDraft] = useState('1.0');
    const [scaleADraft, setScaleADraft] = useState('1.0');

    // Multiscale Unit-Cell Magnetization
    const [zFuDraft, setZFuDraft] = useState('2');
    const [muFuDraft, setMuFuDraft] = useState('4.8');
    const [vUcA3Draft, setVUcA3Draft] = useState('238.5');
    const [ucMsResult, setUcMsResult] = useState<QuantityResult | null>(null);

    // Multiscale Atomistic-to-Continuum
    const [lattice, setLattice] = useState<LatticeType>('honeycomb');
    const [convention, setConvention] = useState<AtomisticConvention>('half-sum');
    const [honeycombMode, setHoneycombMode] = useState<HoneycombLengthMode>('lattice');
    const [jMevDraft, setJMevDraft] = useState('15.0');
    const [dMevDraft, setDMevDraft] = useState('0.8');
    const [kuMevDraft, setKuMevDraft] = useState('0.35');
    const [muSBohrDraft, setMuSBohrDraft] = useState('2.0');
    const [aAngDraft, setAAngDraft] = useState('4.02');
    const [tzAngDraft, setTzAngDraft] = useState('8.15');
    const [atomOut, setAtomOut] = useState<AtomisticOutput | null>(null);

    const [thermalOut, setThermalOut] = useState<ThermalOutput | null>(null);
    const [callenOut, setCallenOut] = useState<CallenCallenOutput | null>(null);
    const [surfOut, setSurfOut] = useState<SurfaceAnisotropyOutput | null>(null);
    const [defectOut, setDefectOut] = useState<LocalDefectOutput | null>(null);

    // Read reactive signals during render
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

    useEffect(() => {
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
            }).then((res) => {
                if (!cancelled) setThermalOut(res);
            });
        } else {
            setThermalOut(null);
        }

        if (ms !== null && aex !== null && ku1 !== null) {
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
                }).then((res) => {
                    if (!cancelled) setCallenOut(res);
                });
            } else {
                setCallenOut(null);
            }

            void runLocalDefectModulationAsync({
                baseline: baseInput,
                beta_K: parseFiniteDraft(betaKDraft, 0.5),
                beta_D: parseFiniteDraft(betaDDraft, 1.0),
                scale_A: parseFiniteDraft(scaleADraft, 1.0),
            }).then((res) => {
                if (!cancelled) setDefectOut(res);
            });
        } else {
            setCallenOut(null);
            setDefectOut(null);
        }

        if (ku1 !== null && ks !== null && tVal !== null && tVal > 0) {
            void runSurfaceAnisotropyAsync({
                K_v: ku1,
                K_s: ks,
                t: tVal,
                n_surf: nSurf,
                ...(ms !== null ? { M_s: ms } : {}),
            }).then((res) => {
                if (!cancelled) setSurfOut(res);
            });
        } else {
            setSurfOut(null);
        }

        return () => {
            cancelled = true;
        };
    }, [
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

    useEffect(() => {
        let cancelled = false;
        const zFu = parseFiniteDraft(zFuDraft, 0);
        const muFu = parseFiniteDraft(muFuDraft, -1);
        const vUcA3 = parseFiniteDraft(vUcA3Draft, 0);
        if (zFu > 0 && muFu >= 0 && vUcA3 > 0) {
            void runUnitCellMagnetizationAsync({
                Z_fu: zFu,
                mu_fu: muFu,
                V_uc: vUcA3 * ANGSTROM3_TO_M3,
            }).then((res) => {
                if (!cancelled) setUcMsResult(res);
            });
        } else {
            setUcMsResult(null);
        }
        return () => {
            cancelled = true;
        };
    }, [zFuDraft, muFuDraft, vUcA3Draft]);

    useEffect(() => {
        let cancelled = false;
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
            }).then((res) => {
                if (!cancelled) setAtomOut(res);
            });
        } else {
            setAtomOut(null);
        }
        return () => {
            cancelled = true;
        };
    }, [
        lattice,
        convention,
        honeycombMode,
        jMevDraft,
        dMevDraft,
        kuMevDraft,
        muSBohrDraft,
        aAngDraft,
        tzAngDraft,
    ]);

    return (
        <div
            id="v1-panel-thermal-multiscale"
            role="tabpanel"
            aria-labelledby="v1-tab-thermal-multiscale"
            class="space-y-5 min-w-0"
        >
            {/* Zone 1: Brownian Thermal Fluctuations & Callen-Callen Scaling */}
            <section class="border border-border rounded bg-background overflow-hidden">
                <div class="px-4 py-2.5 bg-background border-b border-border">
                    <h2 class="text-sm font-bold m-0">
                        <Bi
                            en="1. Brownian Thermal Field (B_therm) & Callen-Callen Temperature Scaling"
                            zh="1. 随机热涨落有效场 (B_therm) 与 Callen-Callen 幂律温度标度"
                        />
                    </h2>
                    <div class="text-xs text-text-muted">
                        <Bi
                            en="Evaluates single-cell Langevin RMS noise B_th_rms (requires FixDt with RK23/Heun) and finite-temperature K_u1(T), A_ex(T), D(T) scaling."
                            zh="评估单网格 Langevin 随机场均方根幅值 B_th_rms（需配合 FixDt 与随机积分器）及有限温度参数幂律折减。"
                        />
                    </div>
                </div>

                <div class="p-4 space-y-4">
                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <NumericFieldCard
                            field={f.T}
                            store={store}
                            compact
                            showExtendedMeta={isAdvanced}
                        />
                        <NumericFieldCard
                            field={f.dt}
                            store={store}
                            compact
                            showExtendedMeta={isAdvanced}
                        />
                        <NumericFieldCard
                            field={f.callen_m}
                            store={store}
                            compact
                            showExtendedMeta={isAdvanced}
                        />

                        <LocalDraftField
                            id="v1-cc-pa"
                            symbol="p_A"
                            labelEn="A_ex ~ m^pA"
                            labelZh="交换幂指数"
                            value={pADraft}
                            onInput={setPADraft}
                        />
                        <LocalDraftField
                            id="v1-cc-pk"
                            symbol="p_K"
                            labelEn="K_u1 ~ m^pK"
                            labelZh="各向异性指数"
                            value={pKDraft}
                            onInput={setPKDraft}
                        />
                        <LocalDraftField
                            id="v1-cc-pd"
                            symbol="p_D"
                            labelEn="D ~ m^pD"
                            labelZh="DMI 幂指数"
                            value={pDDraft}
                            onInput={setPDDraft}
                        />
                    </div>

                    {thermalOut?.valid ? (
                        <div class="space-y-2.5 pt-3 border-t border-border">
                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                <span class="text-xs font-bold text-foreground">
                                    <Bi
                                        en="Stochastic Langevin Diagnostics"
                                        zh="随机热场诊断指标"
                                    />
                                </span>
                                <StatusBadge
                                    tier={thermalOut.highNoiseWarning ? 'warn' : 'pass'}
                                    prefix="B_TH_RMS"
                                    label={thermalOut.highNoiseWarning ? 'HIGH NOISE' : 'STABLE'}
                                />
                            </div>
                            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                                <KpiCard
                                    symbol="k_B T"
                                    label={biCopy('Thermal Energy', '热涨落能量')}
                                    quantity={thermalOut.E_th_meV}
                                    siUnit="meV"
                                    unitSystem={unitMode}
                                    showSiCopy={isAdvanced}
                                />
                                <KpiCard
                                    symbol="B_th_rms"
                                    label={biCopy('Langevin RMS Field', '单格点随机场均方根')}
                                    quantity={thermalOut.B_th_rms}
                                    siUnit="T"
                                    engUnit="mT"
                                    unitSystem={unitMode}
                                    showSiCopy={isAdvanced}
                                />
                                <KpiCard
                                    symbol="Delta_th"
                                    label={biCopy('Cell Stability E_b/(k_B T)', '单格点热稳定因子')}
                                    quantity={thermalOut.Delta_th}
                                    siUnit=""
                                    unitSystem={unitMode}
                                    showSiCopy={isAdvanced}
                                />
                                <KpiCard
                                    symbol="E_b"
                                    label={biCopy('Cell Barrier', '单格点各向异性势垒')}
                                    quantity={thermalOut.E_b_eV}
                                    siUnit="eV"
                                    unitSystem={unitMode}
                                    showSiCopy={isAdvanced}
                                />
                            </div>
                            <div class="text-[11px] font-mono text-text-muted">
                                {thermalOut.solverNote}
                            </div>
                        </div>
                    ) : null}

                    {callenOut?.valid ? (
                        <div class="space-y-2.5 pt-3 border-t border-border">
                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                <span class="text-xs font-bold text-foreground">
                                    <Bi
                                        en="Callen-Callen Scaled Parameters at m(T)"
                                        zh="Callen-Callen 有限温度折减参数"
                                    />
                                </span>
                                <StatusBadge
                                    tier="pass"
                                    prefix="REGIME(T)"
                                    label={`${callenOut.statics.easyAxisRegime} / ${callenOut.statics.chiralRegime}`}
                                />
                            </div>
                            <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                                <KpiCard
                                    symbol="M_s(T)"
                                    label={biCopy('Scaled M_s', '折减 M_s')}
                                    quantity={callenOut.M_s_T}
                                    siUnit="A/m"
                                    engUnit="kA/m"
                                    unitSystem={unitMode}
                                    showSiCopy={isAdvanced}
                                />
                                <KpiCard
                                    symbol="A_ex(T)"
                                    label={biCopy('Scaled A_ex', '折减 A_ex')}
                                    quantity={callenOut.A_ex_T}
                                    siUnit="J/m"
                                    engUnit="pJ/m"
                                    unitSystem={unitMode}
                                    showSiCopy={isAdvanced}
                                />
                                <KpiCard
                                    symbol="K_u1(T)"
                                    label={biCopy('Scaled K_u1', '折减 K_u1')}
                                    quantity={callenOut.K_u1_T}
                                    siUnit="J/m^3"
                                    engUnit="kJ/m^3"
                                    unitSystem={unitMode}
                                    showSiCopy={isAdvanced}
                                />
                                <KpiCard
                                    symbol="K_eff(T)"
                                    label={biCopy('Scaled K_eff', '折减 K_eff')}
                                    quantity={callenOut.statics.K_eff}
                                    siUnit="J/m^3"
                                    engUnit="kJ/m^3"
                                    unitSystem={unitMode}
                                    showSiCopy={isAdvanced}
                                />
                                <KpiCard
                                    symbol="Delta_eff(T)"
                                    label={biCopy('Wall Width', '折减畴壁参数')}
                                    quantity={callenOut.statics.Delta_eff}
                                    siUnit="m"
                                    engUnit="nm"
                                    unitSystem={unitMode}
                                    showSiCopy={isAdvanced}
                                />
                                <KpiCard
                                    symbol="kappa(T)"
                                    label={biCopy('Chiral Ratio', '折减手性比')}
                                    quantity={callenOut.statics.kappa}
                                    siUnit=""
                                    unitSystem={unitMode}
                                    showSiCopy={isAdvanced}
                                />
                            </div>
                        </div>
                    ) : null}
                </div>
            </section>

            {/* Zone 2: Surface Anisotropy & Local Defect Pinning */}
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <section class="border border-border rounded bg-background overflow-hidden">
                    <div class="px-4 py-2.5 bg-background border-b border-border flex items-center justify-between gap-2 flex-wrap">
                        <h2 class="text-sm font-bold m-0">
                            <Bi
                                en="2A. Surface Anisotropy & SRT Thickness"
                                zh="2A. 界面表面各向异性与重取向临界厚度 t_SRT"
                            />
                        </h2>
                        <div class="flex items-center gap-1">
                            {([1, 2] as const).map((n) => (
                                <button
                                    key={n}
                                    type="button"
                                    onClick={() => setNSurf(n)}
                                    class={nSurf === n ? BTN_PRIMARY : BTN_MICRO}
                                >
                                    n_surf = {n}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div class="p-4 space-y-3">
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <NumericFieldCard
                                field={f.K_s}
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
                        </div>

                        {surfOut?.valid ? (
                            <div class="space-y-2.5 pt-2.5 border-t border-border">
                                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    <KpiCard
                                        symbol="K_u_surf"
                                        label={biCopy('K_v + n*K_s/t', '总单轴各向异性')}
                                        quantity={surfOut.K_eff_surf}
                                        siUnit="J/m^3"
                                        engUnit="kJ/m^3"
                                        unitSystem={unitMode}
                                        showSiCopy={isAdvanced}
                                    />
                                    <KpiCard
                                        symbol="K_eff_net"
                                        label={biCopy('K_u_surf - K_d', '净垂直 K_eff')}
                                        quantity={surfOut.K_eff_net_thinFilm}
                                        siUnit="J/m^3"
                                        engUnit="kJ/m^3"
                                        unitSystem={unitMode}
                                        showSiCopy={isAdvanced}
                                    />
                                    <KpiCard
                                        symbol="t_SRT"
                                        label={biCopy('Critical SRT', '临界厚度 t_SRT')}
                                        quantity={surfOut.t_SRT}
                                        siUnit="m"
                                        engUnit="nm"
                                        unitSystem={unitMode}
                                        showSiCopy={isAdvanced}
                                    />
                                </div>
                                {surfOut.K_eff_surf.status === 'ok' &&
                                surfOut.K_eff_surf.value !== null ? (
                                    <button
                                        type="button"
                                        onClick={() => f.K_u1.setSiValue(surfOut.K_eff_surf.value)}
                                        class={BTN_SECONDARY}
                                    >
                                        <Bi
                                            en="Apply K_u_surf -> K_u1"
                                            zh="将总 K_u_surf 写入 K_u1"
                                        />
                                    </button>
                                ) : null}
                            </div>
                        ) : (
                            <div class="text-xs text-text-muted">
                                <Bi
                                    en="Set a non-null surface anisotropy K_s (e.g. 1.0 mJ/m^2) and film thickness t to compute K_u_surf(t) and t_SRT."
                                    zh="请输入非空表面各向异性常数 K_s（如 1.0 mJ/m^2）与膜厚 t 以计算临界重取向厚度 t_SRT。"
                                />
                            </div>
                        )}
                    </div>
                </section>

                <section class="border border-border rounded bg-background overflow-hidden">
                    <div class="px-4 py-2.5 bg-background border-b border-border">
                        <h2 class="text-sm font-bold m-0">
                            <Bi
                                en="2B. Local Defect Modulation & Wall Pinning"
                                zh="2B. 局域缺陷参数调制与畴壁钉扎势阶"
                            />
                        </h2>
                    </div>

                    <div class="p-4 space-y-3">
                        <div
                            class={`grid grid-cols-1 sm:grid-cols-2 ${
                                isWide ? 'xl:grid-cols-3' : ''
                            } gap-2.5`}
                        >
                            <LocalDraftField
                                id="v1-def-bk"
                                symbol="beta_K"
                                labelEn="K_loc / K_u1"
                                labelZh="各向异性比"
                                value={betaKDraft}
                                onInput={setBetaKDraft}
                            />
                            <LocalDraftField
                                id="v1-def-bd"
                                symbol="beta_D"
                                labelEn="D_loc / D"
                                labelZh="DMI 调制比"
                                value={betaDDraft}
                                onInput={setBetaDDraft}
                            />
                            <LocalDraftField
                                id="v1-def-sa"
                                symbol="scale_A"
                                labelEn="A_loc / A_ex"
                                labelZh="交换刚度比"
                                value={scaleADraft}
                                onInput={setScaleADraft}
                            />
                        </div>

                        {defectOut?.valid ? (
                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2.5 border-t border-border">
                                <KpiCard
                                    symbol="sigma_loc"
                                    label={biCopy('Local Wall Energy', '缺陷区畴壁能')}
                                    quantity={defectOut.sigma_DW_loc}
                                    siUnit="J/m^2"
                                    engUnit="mJ/m^2"
                                    unitSystem={unitMode}
                                    showSiCopy={isAdvanced}
                                />
                                <KpiCard
                                    symbol="d_sigma"
                                    label={biCopy('Pinning Step', '钉扎能阶差')}
                                    quantity={defectOut.Delta_sigma_DW}
                                    siUnit="J/m^2"
                                    engUnit="mJ/m^2"
                                    unitSystem={unitMode}
                                    showSiCopy={isAdvanced}
                                />
                                <KpiCard
                                    symbol="d_crit_2dw"
                                    label={biCopy('2-Wall Critical Size', '双壁临界尺寸')}
                                    quantity={defectOut.d_crit_2dw}
                                    siUnit="m"
                                    engUnit="nm"
                                    unitSystem={unitMode}
                                    showSiCopy={isAdvanced}
                                />
                            </div>
                        ) : null}
                    </div>
                </section>
            </div>

            {/* Zone 3: Multiscale Bridging (Unit-Cell M_s & DFT Atomistic-to-Continuum) */}
            <section class="border border-border rounded bg-background overflow-hidden">
                <div class="px-4 py-2.5 bg-background border-b border-border">
                    <h2 class="text-sm font-bold m-0">
                        <Bi
                            en="3. Multiscale Bridging: Crystallographic Unit-Cell & Atomistic Spin-Hamiltonian Mapper"
                            zh="3. 多尺度桥接：晶胞磁化强度与 DFT 原子自旋哈密顿量映射器"
                        />
                    </h2>
                    <div class="text-xs text-text-muted">
                        <Bi
                            en="Converts DFT Heisenberg/DMI bond couplings (VAMPIRE/Spirit half-sum vs UppASD/LKAG double-sum) directly into continuum M_s, A_ex, K_u1, and D."
                            zh="严格区分半求和 (VAMPIRE/Spirit) 与有序对双求和 (LKAG/UppASD) 哈密顿量约定，将第一性原理原子耦合参数映射为连续微磁参数。"
                        />
                    </div>
                </div>

                <div class="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
                    {/* 3A. Unit-Cell Magnetization */}
                    <div class="lg:col-span-4 border border-border rounded bg-background p-3.5 space-y-3 min-w-0">
                        <h3 class="text-xs font-bold m-0">
                            <Bi
                                en="Unit-Cell Magnetization (Z_fu * mu_fu / V_uc)"
                                zh="晶体单胞饱和磁化强度换算"
                            />
                        </h3>
                        <div class="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2.5">
                            <LocalDraftField
                                id="v1-uc-z"
                                symbol="Z_fu"
                                labelEn="Formula units"
                                labelZh="单胞化学式数"
                                value={zFuDraft}
                                onInput={setZFuDraft}
                            />
                            <LocalDraftField
                                id="v1-uc-mu"
                                symbol="mu_fu"
                                labelEn="Moment / f.u."
                                labelZh="每化学式磁矩"
                                unit="mu_B"
                                value={muFuDraft}
                                onInput={setMuFuDraft}
                            />
                            <LocalDraftField
                                id="v1-uc-v"
                                symbol="V_uc"
                                labelEn="Unit-cell vol."
                                labelZh="晶胞体积"
                                unit="A^3"
                                value={vUcA3Draft}
                                onInput={setVUcA3Draft}
                            />
                        </div>

                        <KpiCard
                            symbol="M_s (UC)"
                            label={biCopy('Continuum M_s', '晶胞推导 M_s')}
                            quantity={ucMsResult}
                            siUnit="A/m"
                            engUnit="kA/m"
                            unitSystem={unitMode}
                            showSiCopy={isAdvanced}
                        />

                        {ucMsResult?.status === 'ok' &&
                        ucMsResult.value !== null &&
                        ucMsResult.value > 0 ? (
                            <button
                                type="button"
                                onClick={() => f.M_s.setSiValue(ucMsResult.value)}
                                class={BTN_PRIMARY}
                            >
                                <Bi en="Apply M_s to Calculator" zh="将 M_s 应用至计算器" />
                            </button>
                        ) : null}
                    </div>

                    {/* 3B. Atomistic Spin Hamiltonian -> Continuum */}
                    <div class="lg:col-span-8 border border-border rounded bg-background p-3.5 space-y-3 min-w-0">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <h3 class="text-xs font-bold m-0">
                                <Bi
                                    en="Atomistic Spin Hamiltonian -> Continuum (M_s, A_ex, K_u1, D)"
                                    zh="原子自旋哈密顿量 -> 连续微磁参数转换"
                                />
                            </h3>
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <select
                                    value={lattice}
                                    aria-label="Crystal lattice geometry"
                                    onChange={(e) =>
                                        setLattice(e.currentTarget.value as LatticeType)
                                    }
                                    class="bg-background text-foreground border border-border rounded px-2 py-1 font-mono text-xs focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent max-w-full"
                                >
                                    <option value="honeycomb">
                                        {pickBilingual(
                                            { en: '2D Honeycomb (z=3)', zh: '二维蜂窝晶格 (z=3)' },
                                            localeSignal.value,
                                        )}
                                    </option>
                                    <option value="triangular">
                                        {pickBilingual(
                                            { en: '2D Triangular (z=6)', zh: '二维三角晶格 (z=6)' },
                                            localeSignal.value,
                                        )}
                                    </option>
                                    <option value="square">
                                        {pickBilingual(
                                            { en: '2D Square (z=4)', zh: '二维四方晶格 (z=4)' },
                                            localeSignal.value,
                                        )}
                                    </option>
                                    <option value="cubic">
                                        {pickBilingual(
                                            { en: '3D Simple Cubic (z=6)', zh: '三维简立方 (z=6)' },
                                            localeSignal.value,
                                        )}
                                    </option>
                                </select>

                                <select
                                    value={convention}
                                    aria-label="Hamiltonian pair-summation convention"
                                    onChange={(e) =>
                                        setConvention(
                                            e.currentTarget.value as AtomisticConvention,
                                        )
                                    }
                                    class="bg-background text-foreground border border-border rounded px-2 py-1 font-mono text-xs focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent max-w-full"
                                >
                                    <option value="half-sum">
                                        {pickBilingual(
                                            {
                                                en: 'Half-Sum 1/2 (VAMPIRE/Spirit)',
                                                zh: '1/2 半求和 (VAMPIRE/Spirit)',
                                            },
                                            localeSignal.value,
                                        )}
                                    </option>
                                    <option value="unique-bond">
                                        {pickBilingual(
                                            {
                                                en: 'Unique Bond <i<j>',
                                                zh: '无向单键求和 <i<j>',
                                            },
                                            localeSignal.value,
                                        )}
                                    </option>
                                    <option value="double-sum">
                                        {pickBilingual(
                                            {
                                                en: 'Double-Sum (UppASD/LKAG, 2x)',
                                                zh: '有序对双求和 (UppASD/LKAG, 2x)',
                                            },
                                            localeSignal.value,
                                        )}
                                    </option>
                                </select>

                                {lattice === 'honeycomb' ? (
                                    <select
                                        value={honeycombMode}
                                        aria-label="Honeycomb length interpretation"
                                        onChange={(e) =>
                                            setHoneycombMode(
                                                e.currentTarget.value as HoneycombLengthMode,
                                            )
                                        }
                                        class="bg-background text-foreground border border-border rounded px-2 py-1 font-mono text-xs focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent max-w-full"
                                    >
                                        <option value="lattice">a = Bravais a_lat</option>
                                        <option value="bond">a = NN bond r_nn</option>
                                    </select>
                                ) : null}
                            </div>
                        </div>

                        <div
                            class={`grid grid-cols-1 sm:grid-cols-2 ${
                                isWide ? 'xl:grid-cols-3' : ''
                            } gap-2.5`}
                        >
                            <LocalDraftField
                                id="v1-at-j"
                                symbol="J"
                                labelEn="Exchange"
                                labelZh="交换耦合"
                                unit="meV"
                                value={jMevDraft}
                                onInput={setJMevDraft}
                            />
                            <LocalDraftField
                                id="v1-at-d"
                                symbol="d_DMI"
                                labelEn="Bond DMI"
                                labelZh="键 DMI"
                                unit="meV"
                                value={dMevDraft}
                                onInput={setDMevDraft}
                            />
                            <LocalDraftField
                                id="v1-at-ku"
                                symbol="k_u"
                                labelEn="Site SIA"
                                labelZh="单离子各向异性"
                                unit="meV"
                                value={kuMevDraft}
                                onInput={setKuMevDraft}
                            />
                            <LocalDraftField
                                id="v1-at-mu"
                                symbol="mu_s"
                                labelEn="Site moment"
                                labelZh="格点磁矩"
                                unit="mu_B"
                                value={muSBohrDraft}
                                onInput={setMuSBohrDraft}
                            />
                            <LocalDraftField
                                id="v1-at-a"
                                symbol="a"
                                labelEn="Lattice a"
                                labelZh="晶格常数"
                                unit="A"
                                value={aAngDraft}
                                onInput={setAAngDraft}
                            />
                            {lattice !== 'cubic' ? (
                                <LocalDraftField
                                    id="v1-at-tz"
                                    symbol="t_z"
                                    labelEn="Layer spacing"
                                    labelZh="层间距 t_z"
                                    unit="A"
                                    value={tzAngDraft}
                                    onInput={setTzAngDraft}
                                />
                            ) : null}
                        </div>

                        {atomOut?.valid ? (
                            <div class="space-y-2.5 pt-3 border-t border-border">
                                <div class="font-mono tabular-nums text-[11px] text-text-muted">
                                    {atomOut.hamiltonianEquation} (z = {atomOut.coordinationNumber},
                                    bond factor = {atomOut.bondMultiplicity}x)
                                </div>
                                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                                    <KpiCard
                                        symbol="M_s"
                                        label={biCopy('Mapped M_s', '连续 M_s')}
                                        quantity={atomOut.M_s}
                                        siUnit="A/m"
                                        engUnit="kA/m"
                                        unitSystem={unitMode}
                                        showSiCopy={isAdvanced}
                                    />
                                    <KpiCard
                                        symbol="A_ex"
                                        label={biCopy('Mapped A_ex', '连续 A_ex')}
                                        quantity={atomOut.A_ex}
                                        siUnit="J/m"
                                        engUnit="pJ/m"
                                        unitSystem={unitMode}
                                        showSiCopy={isAdvanced}
                                    />
                                    <KpiCard
                                        symbol="K_u1"
                                        label={biCopy('Mapped K_u1', '连续 K_u1')}
                                        quantity={atomOut.K_u1}
                                        siUnit="J/m^3"
                                        engUnit="kJ/m^3"
                                        unitSystem={unitMode}
                                        showSiCopy={isAdvanced}
                                    />
                                    <KpiCard
                                        symbol="D"
                                        label={biCopy('Mapped DMI', '连续 DMI')}
                                        quantity={atomOut.D}
                                        siUnit="J/m^2"
                                        engUnit="mJ/m^2"
                                        unitSystem={unitMode}
                                        showSiCopy={isAdvanced}
                                    />
                                </div>
                                <button
                                    type="button"
                                    disabled={
                                        atomOut.M_s.value === null ||
                                        atomOut.M_s.value <= 0 ||
                                        atomOut.A_ex.value === null ||
                                        atomOut.A_ex.value <= 0
                                    }
                                    onClick={() => {
                                        if (
                                            atomOut.M_s.value !== null &&
                                            atomOut.M_s.value > 0 &&
                                            atomOut.A_ex.value !== null &&
                                            atomOut.A_ex.value > 0
                                        ) {
                                            f.M_s.setSiValue(atomOut.M_s.value);
                                            f.A_ex.setSiValue(atomOut.A_ex.value);
                                            if (atomOut.K_u1.value !== null) {
                                                f.K_u1.setSiValue(atomOut.K_u1.value);
                                            }
                                            if (atomOut.D.value !== null) {
                                                f.D_ind.setSiValue(atomOut.D.value);
                                                f.D_bulk.setSiValue(0);
                                            }
                                        }
                                    }}
                                    class={BTN_PRIMARY}
                                >
                                    <Bi
                                        en="Apply Mapped (M_s, A_ex, K_u1, D_ind) to Calculator"
                                        zh="一键将连续微磁参数组写入主计算器"
                                    />
                                </button>
                            </div>
                        ) : null}
                    </div>
                </div>
            </section>
        </div>
    );
}
