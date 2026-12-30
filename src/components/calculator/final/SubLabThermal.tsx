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
    runExchangeCflAdvisoryAsync,
    runLocalDefectModulationAsync,
    runSingleDomainStabilityAsync,
    runSurfaceAnisotropyAsync,
    runThermalFluctuationsAsync,
} from '../../../utils/calculator/lazyEngines.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import {
    formatLog10AsSiScientific,
    formatSiScientificNumber,
} from '../../../utils/calculator/units.ts';
import type {
    CallenCallenOutput,
    CoreStaticInput,
    ExchangeCflOutput,
    GammaConfig,
    LocalDefectOutput,
    SingleDomainStabilityOutput,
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
import {
    formatScalarReadout,
    type FinalDisclosureMode,
} from './finalTypes.ts';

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

    // Single-Domain Thermal Stability Delta & Neel-Arrhenius Lifetime state (Advanced Mode)
    const [stabGeomMode, setStabGeomMode] = useState<'cylinder' | 'mesh-box' | 'custom-vol'>(
        'cylinder',
    );
    const [pillarDiamNmDraft, setPillarDiamNmDraft] = useState('40');
    const [customVolNm3Draft, setCustomVolNm3Draft] = useState('2500');
    const [tau0NsDraft, setTau0NsDraft] = useState('1.0');

    const [thermalOut, setThermalOut] = useState<ThermalOutput | null>(null);
    const [stabilityOut, setStabilityOut] = useState<SingleDomainStabilityOutput | null>(null);
    const [cflOut, setCflOut] = useState<ExchangeCflOutput | null>(null);
    const [callenOut, setCallenOut] = useState<CallenCallenOutput | null>(null);
    const [surfOut, setSurfOut] = useState<SurfaceAnisotropyOutput | null>(null);
    const [defectOut, setDefectOut] = useState<LocalDefectOutput | null>(null);

    const ms = f.M_s.siValue.value;
    const aex = f.A_ex.siValue.value;
    const ku1 = f.K_u1.siValue.value;
    const ks = f.K_s.siValue.value;
    const ds = f.D_s.siValue.value;
    const alpha = f.alpha.siValue.value;
    const tVal = f.t.siValue.value;
    const tempK = f.T.siValue.value;
    const fixDt = f.dt.siValue.value;
    const callenM = f.callen_m.siValue.value;
    const dx = f.dx.siValue.value;
    const dy = f.dy.siValue.value;
    const dz = f.dz.siValue.value;
    const nx = f.Nx.siValue.value;
    const ny = f.Ny.siValue.value;
    const nz = f.Nz.siValue.value;
    const effDind = store.chiralityPreview.value.effectiveMuMax3Dind;
    const rawDbulk = f.D_bulk.siValue.value ?? 0;
    const kEffLive = store.coreStatics.value?.K_eff.value ?? null;
    const bKeffLive = store.coreStatics.value?.B_Keff.value ?? null;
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

        // Single-Domain Thermal Stability Factor Delta & Neel-Arrhenius Retention Lifetime (Advanced Mode)
        const effThickness =
            tVal ?? (nz !== null && dz !== null && nz > 0 && dz > 0 ? nz * dz : null);
        let resolvedVolM3: number | null = null;
        if (stabGeomMode === 'cylinder') {
            const diamNm = Number(pillarDiamNmDraft.trim());
            if (Number.isFinite(diamNm) && diamNm > 0 && effThickness !== null && effThickness > 0) {
                const rM = 0.5 * diamNm * 1e-9;
                resolvedVolM3 = Math.PI * rM * rM * effThickness;
            }
        } else if (stabGeomMode === 'mesh-box') {
            if (
                nx !== null &&
                ny !== null &&
                nz !== null &&
                dx !== null &&
                dy !== null &&
                dz !== null
            ) {
                resolvedVolM3 = nx * dx * (ny * dy) * (nz * dz);
            }
        } else {
            const volNm3 = Number(customVolNm3Draft.trim());
            if (Number.isFinite(volNm3) && volNm3 > 0) {
                resolvedVolM3 = volNm3 * 1e-27;
            }
        }
        const tau0Ns = Number(tau0NsDraft.trim());
        const tau0S = Number.isFinite(tau0Ns) && tau0Ns > 0 ? tau0Ns * 1e-9 : null;

        if (
            isAdvanced &&
            kEffLive !== null &&
            tempK !== null &&
            resolvedVolM3 !== null &&
            resolvedVolM3 > 0 &&
            tau0S !== null
        ) {
            void runSingleDomainStabilityAsync({
                K_eff: kEffLive,
                V: resolvedVolM3,
                T: tempK,
                tau_0: tau0S,
            })
                .then((res) => {
                    if (!cancelled) setStabilityOut(res);
                })
                .catch(() => {});
        } else {
            setStabilityOut(null);
        }

        if (
            isAdvanced &&
            ms !== null &&
            aex !== null &&
            dx !== null &&
            dy !== null &&
            dz !== null
        ) {
            void runExchangeCflAdvisoryAsync({
                M_s: ms,
                A_ex: aex,
                dx,
                dy,
                dz,
                ...(nx !== null ? { Nx: Math.round(nx) } : {}),
                ...(ny !== null ? { Ny: Math.round(ny) } : {}),
                ...(nz !== null ? { Nz: Math.round(nz) } : {}),
                ...(alpha !== null ? { alpha } : {}),
                ...(resolvedGamma !== undefined ? { gamma: resolvedGamma } : {}),
                ...(bKeffLive !== null ? { B_eff: Math.abs(bKeffLive) } : {}),
                ...(fixDt !== null && fixDt > 0 ? { fixDt } : {}),
            })
                .then((res) => {
                    if (!cancelled) setCflOut(res);
                })
                .catch(() => {});
        } else {
            setCflOut(null);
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
        nx,
        ny,
        nz,
        kEffLive,
        bKeffLive,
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
        stabGeomMode,
        pillarDiamNmDraft,
        customVolNm3Draft,
        tau0NsDraft,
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
                                en="MuMax3 supports Temp > 0 with Heun "
                                zh="MuMax3 支持在 Temp > 0 下使用 Heun "
                            />
                            <code class="cf-code">SetSolver(2)</code>
                            <Bi
                                en=", RK23 (3), RK45 (5), and adaptive RK56 "
                                zh="、RK23 (3)、RK45 (5) 与自适应 RK56 "
                            />
                            <code class="cf-code">SetSolver(6)</code>
                            <Bi
                                en=" (Euler SetSolver(1) is invalid; "
                                zh="（Euler SetSolver(1) 禁用；"
                            />
                            <code class="cf-code">FixDt &gt; 0</code> +{' '}
                            <code class="cf-code">SetSolver(2)</code>
                            <Bi
                                en=" is the classic fixed-step benchmark)."
                                zh=" 为经典定步长随机基准配置）。"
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
                            {/* Compact FixDt vs Exchange CFL Advisory inside Thermal */}
                            {cflOut?.valid && cflOut.dt_CFL.status === 'ok' ? (
                                <div
                                    data-thermal-cfl-check
                                    class={`border rounded px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs cf-tabular ${
                                        cflOut.fixDtExceedsCfl
                                            ? 'border-2 border-foreground bg-surface'
                                            : 'border-border bg-surface'
                                    }`}
                                >
                                    <span class="inline-flex items-center gap-1.5 text-text-muted">
                                        <Bi
                                            en="Heun FixDt vs Exchange CFL Ceiling:"
                                            zh="定步长 Heun FixDt 与交换 CFL 上限核验:"
                                        />
                                        <StandaloneInfoPopover
                                            infoId="dt_CFL"
                                            symbolForAria="dt_CFL"
                                        />
                                    </span>
                                    <span class="text-foreground">
                                        <MathSym symbol="dt_CFL" /> ={' '}
                                        <strong>
                                            {store.unitSystem.value === 'si'
                                                ? `${formatSiScientificNumber(cflOut.dt_CFL.value!, 4)} s`
                                                : `${formatScalarReadout(cflOut.dt_CFL.value! * 1e15, 4)} fs`}
                                        </strong>{' '}
                                        (
                                        <Bi en="Safe Heun ≤ " zh="推荐上限 ≤ " />
                                        {store.unitSystem.value === 'si'
                                            ? `${formatSiScientificNumber(cflOut.dt_Heun_safe.value!, 4)} s`
                                            : `${formatScalarReadout(cflOut.dt_Heun_safe.value! * 1e15, 4)} fs`}
                                        ){' '}
                                        {cflOut.fixDtExceedsCfl ? (
                                            <FinalPill tone="fail">
                                                <code class="cf-code">FixDt</code> &gt;{' '}
                                                <MathSym symbol="dt_CFL" />!
                                            </FinalPill>
                                        ) : null}
                                    </span>
                                </div>
                            ) : null}

                            {/* Single-Domain Thermal Stability Factor Delta & Neel-Arrhenius Retention Lifetime */}
                            <div
                                data-thermal-stability-card
                                class="border border-border rounded bg-background overflow-hidden min-w-0"
                            >
                                <div class="px-3 py-2 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap text-xs">
                                    <span class="font-semibold text-foreground inline-flex items-center gap-1.5">
                                        <Bi
                                            en="Single-Domain Thermal Stability Factor Δ & Néel-Arrhenius Lifetime"
                                            zh="单畴热稳定因子 Δ 与 Néel-Arrhenius 数据保持寿命"
                                        />
                                        <StandaloneInfoPopover
                                            infoId="Delta_stability"
                                            symbolForAria="Thermal stability factor Delta"
                                        />
                                    </span>
                                    {stabilityOut?.valid ? (
                                        <FinalPill
                                            tone={
                                                stabilityOut.regime === 'non-volatile-10yr'
                                                    ? 'ok'
                                                    : stabilityOut.regime ===
                                                        'intermediate-retention'
                                                      ? 'accent'
                                                      : 'warn'
                                            }
                                        >
                                            {stabilityOut.regime === 'non-volatile-10yr' ? (
                                                <Bi
                                                    en="Non-Volatile (≥ 10 yr)"
                                                    zh="非易失长寿命 (≥ 10 年)"
                                                />
                                            ) : stabilityOut.regime ===
                                              'intermediate-retention' ? (
                                                <Bi
                                                    en="Intermediate Retention (Δ ≥ 25)"
                                                    zh="中等保持寿命 (Δ ≥ 25)"
                                                />
                                            ) : stabilityOut.regime === 'superparamagnetic' ? (
                                                <Bi
                                                    en="Superparamagnetic Risk (Δ < 25)"
                                                    zh="超顺磁热翻转区 (Δ < 25)"
                                                />
                                            ) : stabilityOut.regime === 'unstable-keff' ? (
                                                <span>
                                                    <Bi en="N/A (" zh="不适用 (" />
                                                    <MathSym symbol="K_eff" />
                                                    <Bi
                                                        en=" ≤ 0, Easy-Plane)"
                                                        zh=" ≤ 0，无垂直能垒)"
                                                    />
                                                </span>
                                            ) : (
                                                <Bi
                                                    en="N/A (T = 0 K Limit)"
                                                    zh="不适用 (T = 0 K 零温极限)"
                                                />
                                            )}
                                        </FinalPill>
                                    ) : null}
                                </div>

                                <div class="p-3 space-y-3 text-xs">
                                    <div class="flex items-center justify-between gap-2 flex-wrap">
                                        <span class="text-text-muted">
                                            <Bi en="Activation Volume V:" zh="激活体积几何模型 V:" />
                                        </span>
                                        <div class="flex items-center gap-1.5 flex-wrap">
                                            {(
                                                [
                                                    {
                                                        id: 'cylinder',
                                                        en: 'Cylinder (D × t)',
                                                        zh: '纳米柱圆盘 (D × t)',
                                                    },
                                                    {
                                                        id: 'mesh-box',
                                                        en: 'Simulation Box',
                                                        zh: '当前模拟网格总体积',
                                                    },
                                                    {
                                                        id: 'custom-vol',
                                                        en: 'Custom V (nm³)',
                                                        zh: '自定义体积 V (nm³)',
                                                    },
                                                ] as const
                                            ).map((gm) => (
                                                <button
                                                    key={gm.id}
                                                    type="button"
                                                    data-stability-geom={gm.id}
                                                    aria-pressed={
                                                        stabGeomMode === gm.id ? 'true' : 'false'
                                                    }
                                                    onClick={() => setStabGeomMode(gm.id)}
                                                    class={
                                                        stabGeomMode === gm.id
                                                            ? BTN_SMALL_PRIMARY
                                                            : BTN_SMALL
                                                    }
                                                >
                                                    <Bi en={gm.en} zh={gm.zh} />
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    <div class="border border-border rounded grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
                                        {stabGeomMode === 'cylinder' ? (
                                            <ThermalScalarInput
                                                id="cf-stab-diam"
                                                symbol="D"
                                                labelEn="Nanopillar Diameter"
                                                labelZh="圆盘直径 (乘主计算器厚度 t)"
                                                unit="nm"
                                                value={pillarDiamNmDraft}
                                                onInput={setPillarDiamNmDraft}
                                            />
                                        ) : stabGeomMode === 'custom-vol' ? (
                                            <ThermalScalarInput
                                                id="cf-stab-vol"
                                                symbol="V"
                                                labelEn="Activation Volume"
                                                labelZh="单畴激活体积"
                                                unit="nm^3"
                                                value={customVolNm3Draft}
                                                onInput={setCustomVolNm3Draft}
                                            />
                                        ) : (
                                            <div class="p-2.5 flex flex-col justify-center bg-surface cf-tabular">
                                                <span class="text-text-muted">
                                                    <Bi
                                                        en="Active Mesh Box Volume"
                                                        zh="当前网格盒总体积"
                                                    />
                                                </span>
                                                <strong class="text-foreground">
                                                    {nx !== null &&
                                                    ny !== null &&
                                                    nz !== null &&
                                                    dx !== null &&
                                                    dy !== null &&
                                                    dz !== null
                                                        ? `${formatSiScientificNumber(nx * dx * ny * dy * nz * dz, 4)} m³`
                                                        : '--'}
                                                </strong>
                                            </div>
                                        )}
                                        <ThermalScalarInput
                                            id="cf-stab-tau0"
                                            symbol="tau_0"
                                            infoId="tau_Arrhenius"
                                            labelEn="Attempt Time (Default 1 ns)"
                                            labelZh="尝试时间 τ₀ (默认 1 ns)"
                                            unit="ns"
                                            value={tau0NsDraft}
                                            onInput={setTau0NsDraft}
                                        />
                                    </div>

                                    {stabilityOut?.valid ? (
                                        <>
                                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                                <FinalKpiBox
                                                    symbol="Delta_stab"
                                                    infoId="Delta_stability"
                                                    label={biCopy(
                                                        'Stability Factor Δ',
                                                        '单畴热稳定因子 Δ',
                                                    )}
                                                    quantity={stabilityOut.Delta}
                                                    siUnit=""
                                                    store={store}
                                                />
                                                <FinalKpiBox
                                                    symbol="E_b"
                                                    infoId="Delta_stability"
                                                    label={biCopy(
                                                        'Reversal Barrier',
                                                        '一致翻转能垒',
                                                    )}
                                                    quantity={
                                                        store.unitSystem.value === 'si'
                                                            ? stabilityOut.E_b_J
                                                            : stabilityOut.E_b_eV
                                                    }
                                                    siUnit={
                                                        store.unitSystem.value === 'si' ? 'J' : 'eV'
                                                    }
                                                    store={store}
                                                />
                                                <div class="border border-border rounded bg-background p-2.5 space-y-1 cf-tabular">
                                                    <div class="flex items-center justify-between gap-1 text-text-muted">
                                                        <span>
                                                            <MathSym symbol="tau_ret" /> ·{' '}
                                                            <Bi
                                                                en="Arrhenius Lifetime"
                                                                zh="保持寿命 τ"
                                                            />
                                                        </span>
                                                        <StandaloneInfoPopover
                                                            infoId="tau_Arrhenius"
                                                            symbolForAria="Arrhenius retention lifetime tau"
                                                        />
                                                    </div>
                                                    <div
                                                        data-arrhenius-lifetime-readout
                                                        class="cf-kpi-value text-foreground"
                                                    >
                                                        {stabilityOut.log10_tau_s.status !== 'ok' ||
                                                        stabilityOut.log10_tau_s.value === null ? (
                                                            <span class="text-text-muted font-normal text-xs">
                                                                N/A
                                                            </span>
                                                        ) : store.unitSystem.value === 'si' ? (
                                                            <>
                                                                {stabilityOut.tau_s.status === 'ok' &&
                                                                stabilityOut.tau_s.value !== null
                                                                    ? formatSiScientificNumber(
                                                                          stabilityOut.tau_s.value,
                                                                          4,
                                                                      )
                                                                    : formatLog10AsSiScientific(
                                                                          stabilityOut.log10_tau_s
                                                                              .value,
                                                                          4,
                                                                      )}{' '}
                                                                <span class="text-text-muted font-normal">
                                                                    s
                                                                </span>
                                                            </>
                                                        ) : stabilityOut.tau_s.status === 'ok' &&
                                                          stabilityOut.tau_s.value !== null &&
                                                          stabilityOut.tau_s.value < 31_557_600 ? (
                                                            stabilityOut.tau_s.value < 1 ? (
                                                                `${formatSiScientificNumber(stabilityOut.tau_s.value, 4)} s`
                                                            ) : (
                                                                `${formatScalarReadout(stabilityOut.tau_s.value, 4)} s`
                                                            )
                                                        ) : stabilityOut.log10_tau_years.value !==
                                                          null ? (
                                                            <>
                                                                {formatLog10AsSiScientific(
                                                                    stabilityOut.log10_tau_years
                                                                        .value,
                                                                    4,
                                                                )}{' '}
                                                                <span class="text-text-muted font-normal">
                                                                    <Bi en="yr" zh="年" />
                                                                </span>
                                                            </>
                                                        ) : (
                                                            <span class="text-text-muted font-normal text-xs">
                                                                N/A
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            <div class="text-[11.5px] text-text-muted leading-snug">
                                                <Bi
                                                    en={`10-year non-volatile storage criterion: Δ ≥ ${formatScalarReadout(stabilityOut.Delta_10yr_criterion.value, 3)} (single device) to 60 (memory array) at active τ₀.`}
                                                    zh={`10 年非易失性存储判据：当前 τ₀ 下单器件需 Δ ≥ ${formatScalarReadout(stabilityOut.Delta_10yr_criterion.value, 3)}（大容量存储阵列通常要求 Δ ≈ 40 至 60）。`}
                                                />
                                            </div>
                                        </>
                                    ) : null}
                                </div>
                            </div>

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
                            <Bi en="Interface Thickness Scaling (" zh="界面厚度标度 (" />
                            <MathSym symbol="K_s" /> / <MathSym symbol="t" />,{' '}
                            <MathSym symbol="D_s" /> / <MathSym symbol="t" />
                            <Bi
                                en=") & Local Defect Pinning Modulation"
                                zh=") 与局域缺陷钉扎调制"
                            />
                        </h2>
                        <div class="cf-sublabel text-text-muted">
                            <Bi en="MuMax3 uses volume " zh="MuMax3 原生仅接受体积各向异性 " />
                            <code class="cf-code">Ku1</code>
                            <Bi en=" and " zh=" 与界面 " />
                            <code class="cf-code">Dind</code>
                            <Bi en=" natively; convert experimental interfacial " zh="；在此将实验测得的界面能量常数 " />
                            <MathSym symbol="K_s" />
                            <Bi en=" and " zh=" 与 " />
                            <MathSym symbol="D_s" />
                            <Bi en=" across film thickness " zh=" 按薄膜厚度 " />
                            <MathSym symbol="t" />
                            <Bi en=" here." zh=" 换算并一键填入。" />
                        </div>
                    </div>
                    <div class="p-3.5 space-y-3.5">
                        <div class="border border-border rounded divide-y divide-border overflow-hidden">
                            <FinalInputRow store={store} fieldKey="K_s" showSiPreview />
                            <FinalInputRow store={store} fieldKey="D_s" showSiPreview />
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

                        {ds !== null && tVal !== null && tVal > 0 ? (
                            <div class="border border-border rounded bg-surface px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs cf-tabular">
                                <span>
                                    <Bi
                                        en="Scaled Interfacial DMI: "
                                        zh="厚度标度界面 DMI: "
                                    />
                                    <MathSym symbol="D_ind" /> = <MathSym symbol="D_s" /> /{' '}
                                    <MathSym symbol="t" /> ={' '}
                                    <strong class="text-foreground">
                                        {formatScalarReadout((ds / tVal) * 1e3, 4)}{' '}
                                        <ChemUnit unit="mJ/m^2" />
                                    </strong>{' '}
                                    <span class="cf-code text-text-muted">
                                        ({formatSiScientificNumber(ds / tVal, 4)} J/m²)
                                    </span>
                                </span>
                                <button
                                    type="button"
                                    data-action="apply-ds-over-t"
                                    onClick={() => {
                                        f.D_ind.setSiValue(ds / tVal, {
                                            displaySignificantDigits: 5,
                                        });
                                    }}
                                    class={BTN_SMALL_PRIMARY}
                                >
                                    <Bi en="Apply to Core " zh="填入主计算器 " />
                                    <MathSym symbol="D_ind" />
                                </button>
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
