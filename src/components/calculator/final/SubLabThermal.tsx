/**
 * Sub-Module: Stochastic Brown Thermal Fluctuations, Langevin Stability,
 * Callen-Callen Power-Law Temperature Scaling & Surface/Defect Pinning
 * (`src/components/calculator/final/SubLabThermal.tsx`).
 *
 * Zero `U+2014` em-dashes, zero raw ASCII math leaks.
 */

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Bi, biCopy } from '../../../utils/calculator/bi.ts';
import {
    runCallenCallenAsync,
    runLocalDefectModulationAsync,
    runSurfaceAnisotropyAsync,
    runThermalFluctuationsAsync,
} from '../../../utils/calculator/lazyEngines.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type {
    CallenCallenOutput,
    CoreStaticInput,
    GammaConfig,
    LocalDefectOutput,
    SurfaceAnisotropyOutput,
    ThermalOutput,
} from '../../../utils/micromag/types.ts';
import {
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalInputRow,
    FinalKpiBox,
    FinalPill,
    StandaloneInfoPopover,
} from './FinalPrimitives.tsx';
import { ChemUnit, MathSym, type DerivedInfoId } from './MathTokens.tsx';
import type { FinalDisclosureMode } from './finalTypes.ts';

export interface SubLabThermalProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
}

function parseFiniteDraft(raw: string, fallback: number): number {
    const n = Number(raw.trim());
    return Number.isFinite(n) ? n : fallback;
}

function ThermalScalarInput(props: {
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

export function SubLabThermal(props: SubLabThermalProps): JSX.Element {
    const { store, disclosureMode } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const f = store.fields;

    const [pADraft, setPADraft] = useState('2');
    const [pKDraft, setPKDraft] = useState('3');
    const [pDDraft, setPDDraft] = useState('2');
    const [nSurf, setNSurf] = useState<1 | 2>(1);
    const [betaKDraft, setBetaKDraft] = useState('0.5');
    const [betaDDraft, setBetaDDraft] = useState('1.0');
    const [scaleADraft, setScaleADraft] = useState('1.0');

    const [thermalOut, setThermalOut] = useState<ThermalOutput | null>(null);
    const [callenOut, setCallenOut] = useState<CallenCallenOutput | null>(null);
    const [surfOut, setSurfOut] = useState<SurfaceAnisotropyOutput | null>(null);
    const [defectOut, setDefectOut] = useState<LocalDefectOutput | null>(null);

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

    return (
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
                            <Bi en="Stochastic Thermal Field (" zh="随机热涨落有效场 (" />
                            <MathSym symbol="B_th_rms" />
                            <Bi en=") & Langevin Stability" zh=") 与 Langevin 稳定性评估" />
                        </h2>
                        <div class="cf-sublabel text-text-muted">
                            <Bi
                                en="MuMax3 Langevin simulations require explicit "
                                zh="MuMax3 有限温度随机动力学必须显式指定 "
                            />
                            <code class="cf-code">FixDt &gt; 0</code>
                            <Bi en=" with " zh=" 并搭配 " />
                            <code class="cf-code">SetSolver(2)</code>
                            <Bi en=" (Heun stochastic solver)." zh=" (Heun 随机积分器)。" />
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
                        <FinalInputRow store={store} fieldKey="dt" showSiPreview={isAdvanced} />
                        {isAdvanced ? <FinalInputRow store={store} fieldKey="callen_m" /> : null}
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <FinalKpiBox
                            symbol="k_BT"
                            infoId="k_BT"
                            label={biCopy('Thermal Energy', '热涨落能量')}
                            quantity={
                                store.unitSystem.value === 'si'
                                    ? thermalOut?.E_th_J
                                    : thermalOut?.E_th_meV
                            }
                            siUnit={store.unitSystem.value === 'si' ? 'J' : 'meV'}
                            store={store}
                            showSiCopy={isAdvanced && store.unitSystem.value === 'si'}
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
                                        label={biCopy('Scaled Anisotropy', '温度折减各向异性')}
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
                                    <ThermalScalarInput
                                        id="cf-cc-pa"
                                        symbol="p_A"
                                        infoId="in_p_A"
                                        labelEn="Exchange Exponent"
                                        labelZh="交换幂指数"
                                        value={pADraft}
                                        onInput={setPADraft}
                                    />
                                    <ThermalScalarInput
                                        id="cf-cc-pk"
                                        symbol="p_K"
                                        infoId="in_p_K"
                                        labelEn="Uniaxial Exponent"
                                        labelZh="单轴各向异性指数"
                                        value={pKDraft}
                                        onInput={setPKDraft}
                                    />
                                    <ThermalScalarInput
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

            {isAdvanced ? (
                <section class="border border-border rounded bg-background overflow-hidden min-w-0">
                    <div class="px-3.5 py-2.5 bg-surface border-b border-border">
                        <h2 class="cf-section-title m-0 text-foreground">
                            <Bi en="Surface Anisotropy (" zh="界面各向异性厚度标度 (" />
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
                                            class={nSurf === n ? BTN_SMALL_PRIMARY : BTN_SMALL}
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
                            <ThermalScalarInput
                                id="cf-def-bk"
                                symbol="beta_K"
                                infoId="in_beta_K"
                                labelEn="Defect Anisotropy Ratio"
                                labelZh="缺陷各向异性倍率"
                                value={betaKDraft}
                                onInput={setBetaKDraft}
                            />
                            <ThermalScalarInput
                                id="cf-def-bd"
                                symbol="beta_D"
                                infoId="in_beta_D"
                                labelEn="Defect DMI Ratio"
                                labelZh="缺陷 DMI 倍率"
                                value={betaDDraft}
                                onInput={setBetaDDraft}
                            />
                            <ThermalScalarInput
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
    );
}
