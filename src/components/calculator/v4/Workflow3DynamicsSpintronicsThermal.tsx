/**
 * Workflow 3: FMR, Spintronics & Thermal Physics
 * (`src/components/calculator/v4/Workflow3DynamicsSpintronicsThermal.tsx`).
 *
 * Level-2 Specialized Module with Focused Engine Sub-Navigation & Progressive Disclosure:
 * - 3A: FMR Kittel Spectroscopy & Sinc-Pulse FFT Window Diagnostics
 * - 3B: Spintronics (Interfacial SOT & Bulk Zhang-Li STT + g != 2 Guard)
 * - 3C: Thermal Langevin Fluctuations, Callen-Callen Scaling, Surface t_SRT & Defect Pinning
 */

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    DESIGN_CONTRACT,
    biCopy,
    checkSpintronicsConflictAsync,
    runCallenCallenAsync,
    runDynamicsAsync,
    runFftWindowDiagnosticsAsync,
    runLocalDefectModulationAsync,
    runSotAsync,
    runSurfaceAnisotropyAsync,
    runThermalFluctuationsAsync,
    runZhangLiAsync,
    type CalculatorFieldKey,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import type {
    CallenCallenOutput,
    DynamicsOutput,
    FftWindowOutput,
    FmrGeometry,
    GammaConfig,
    GammaMode,
    LocalDefectOutput,
    SotOutput,
    SpintronicsConflictCheck,
    SurfaceAnisotropyOutput,
    ThermalOutput,
    ZhangLiOutput,
} from '../../../utils/micromag/types.ts';
import {
    CollapsibleSection,
    FieldInputCard,
    QuantityReadoutCard,
    StaleResultBanner,
} from './SharedPrimitives.tsx';
import { SvgPlotPanel } from './SvgPlotPanel.tsx';
import { getMonochromeBadgeClass, type StudioDisclosureMode } from './types.ts';

type Workflow3SubTab = 'fmr-dynamics' | 'spintronics' | 'thermal-surface';

const FFT_ADVANCED_FIELDS: readonly CalculatorFieldKey[] = Object.freeze([
    'Delta_B0',
    'g_factor',
    'B_rf',
    'f_max',
    'dt_sample',
    'T_total',
    't_0',
]);

const SPINTRONICS_SECONDARY_FIELDS: readonly CalculatorFieldKey[] = Object.freeze([
    'eta_FL',
    't_FM',
    'xi',
]);

export interface Workflow3Props {
    readonly store: CalculatorStore;
    readonly disclosureMode: StudioDisclosureMode;
    readonly onCommitTier2Plots: () => void;
}

export function Workflow3DynamicsSpintronicsThermal(props: Workflow3Props): JSX.Element {
    const { store, disclosureMode, onCommitTier2Plots } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const isWide = store.wideView.value;

    const [subTab, setSubTab] = useState<Workflow3SubTab>('fmr-dynamics');

    // 3A local state
    const [fmrGeometry, setFmrGeometry] = useState<FmrGeometry>('OOP');
    const [showFftOptionsLocal, setShowFftOptionsLocal] = useState(false);
    const [showKittelPlot, setShowKittelPlot] = useState(false);
    const [dynOut, setDynOut] = useState<DynamicsOutput | null>(null);
    const [fftOut, setFftWindowOut] = useState<FftWindowOutput | null>(null);
    const [dynError, setDynError] = useState<string | null>(null);

    // 3B local state
    const [showSpinSecondaryLocal, setShowSpinSecondaryLocal] = useState(false);
    const [sotOut, setSotOut] = useState<SotOutput | null>(null);
    const [zlOut, setZlOut] = useState<ZhangLiOutput | null>(null);
    const [conflictOut, setConflictOut] = useState<SpintronicsConflictCheck | null>(null);
    const [spinError, setSpinError] = useState<string | null>(null);

    // 3C local state
    const [showThermalExponentsLocal, setShowThermalExponentsLocal] = useState(false);
    const [showCallenPlot, setShowCallenPlot] = useState(false);
    const [pA, setPA] = useState('2');
    const [pK, setPK] = useState('3');
    const [pD, setPD] = useState('2');
    const [nSurf, setNSurf] = useState<1 | 2>(1);
    const [betaK, setBetaK] = useState('0.5');
    const [betaD, setBetaD] = useState('1.0');
    const [scaleA, setScaleA] = useState('1.0');
    const [thermalOut, setThermalOut] = useState<ThermalOutput | null>(null);
    const [callenOut, setCallenOut] = useState<CallenCallenOutput | null>(null);
    const [surfOut, setSurfOut] = useState<SurfaceAnisotropyOutput | null>(null);
    const [defectOut, setDefectOut] = useState<LocalDefectOutput | null>(null);
    const [thermalError, setThermalError] = useState<string | null>(null);

    const invalidDrafts = store.invalidDraftFields.value;
    const fftOptionsOpen =
        isAdvanced ||
        showFftOptionsLocal ||
        invalidDrafts.some((k) => FFT_ADVANCED_FIELDS.includes(k));
    const spinSecondaryOpen =
        isAdvanced ||
        showSpinSecondaryLocal ||
        invalidDrafts.some((k) => SPINTRONICS_SECONDARY_FIELDS.includes(k));
    const thermalExponentsOpen = isAdvanced || showThermalExponentsLocal;

    const resolveGammaCfg = (): GammaConfig | undefined => {
        const gm = store.gammaMode.value;
        if (gm === 'g-factor') {
            const gVal = store.fields.g_factor.siValue.value;
            if (gVal !== null && gVal > 0) return { mode: 'g-factor', g: gVal };
            const fb = store.confirmedFallbackGamma.value;
            return fb !== null ? { mode: fb } : undefined;
        }
        return { mode: gm };
    };

    const handleRunDynamicsAndFft = async (): Promise<void> => {
        setDynError(null);
        const ms = store.fields.M_s.siValue.value;
        const aex = store.fields.A_ex.siValue.value;
        const ku1 = store.fields.K_u1.siValue.value;
        const alpha = store.fields.alpha.siValue.value;
        const bExt = store.fields.B_ext.siValue.value;

        if (ms === null || aex === null || ku1 === null || alpha === null || bExt === null) {
            setDynError(
                'M_s, A_ex, K_u1, alpha, and B_ext must all be defined to evaluate FMR dynamics.',
            );
            return;
        }

        const gamma = resolveGammaCfg();
        const dMode = store.demagMode.value;
        const lx = store.fields.Lx.siValue.value;
        const ly = store.fields.Ly.siValue.value;
        const lz = store.fields.Lz.siValue.value;

        const nextDyn = await runDynamicsAsync({
            M_s: ms,
            A_ex: aex,
            K_u1: ku1,
            B_ext: bExt,
            alpha,
            geometry: fmrGeometry,
            demagMode: dMode,
            ...(dMode === 'aharoni-prism' && lx && ly && lz
                ? { dimensions: { Lx: lx, Ly: ly, Lz: lz } }
                : {}),
            ...(gamma !== undefined ? { gamma } : {}),
            ...(store.fields.Delta_B0.siValue.value !== null
                ? { Delta_B0: store.fields.Delta_B0.siValue.value }
                : {}),
        });
        setDynOut(nextDyn);

        const dtSample = store.fields.dt_sample.siValue.value;
        const tTotal = store.fields.T_total.siValue.value;
        const fMax = store.fields.f_max.siValue.value;
        if (dtSample !== null && tTotal !== null && fMax !== null) {
            const nextFft = await runFftWindowDiagnosticsAsync({
                dt_sample: dtSample,
                T_total: tTotal,
                f_max: fMax,
                ...(store.fields.B_rf.siValue.value !== null
                    ? { B_rf: store.fields.B_rf.siValue.value }
                    : {}),
                ...(nextDyn.B_Keff.value !== null ? { B_Keff: nextDyn.B_Keff.value } : {}),
                B_static: bExt,
                ...(store.fields.t_0.siValue.value !== null
                    ? { t_0: store.fields.t_0.siValue.value }
                    : {}),
            });
            setFftWindowOut(nextFft);
        }
    };

    const handleRunSpintronics = async (): Promise<void> => {
        setSpinError(null);
        const ms = store.fields.M_s.siValue.value;
        const jVal = store.fields.J.siValue.value;
        const alpha = store.fields.alpha.siValue.value;

        if (ms === null || jVal === null) {
            setSpinError(
                'M_s and Charge Current Density J are required to evaluate spintronic torques.',
            );
            return;
        }

        const conflict = await checkSpintronicsConflictAsync({
            enableSlonczewski: store.enableSot.value,
            enableZhangLi: store.enableZhangLi.value,
        });
        setConflictOut(conflict);

        const thetaSh = store.fields.theta_SH.siValue.value;
        const nz = store.fields.Nz.siValue.value;
        const dz = store.fields.dz.siValue.value;
        const tFm =
            store.fields.t_FM.siValue.value ??
            (nz !== null && dz !== null ? nz * dz : store.fields.t.siValue.value);

        if (thetaSh !== null && tFm !== null && tFm > 0) {
            const resSot = await runSotAsync({
                M_s: ms,
                t_FM: tFm,
                J: jVal,
                theta_SH: thetaSh,
                ...(store.fields.eta_FL.siValue.value !== null
                    ? { eta_FL: store.fields.eta_FL.siValue.value }
                    : {}),
                ...(alpha !== null ? { alpha } : {}),
                enableZhangLi: store.enableZhangLi.value,
            });
            setSotOut(resSot);
        }

        const polVal = store.fields.Pol.siValue.value;
        if (polVal !== null) {
            const gamma = resolveGammaCfg();
            const resZl = await runZhangLiAsync({
                M_s: ms,
                J: jVal,
                Pol: polVal,
                ...(store.fields.xi.siValue.value !== null
                    ? { xi: store.fields.xi.siValue.value }
                    : {}),
                ...(alpha !== null ? { alpha } : {}),
                ...(gamma !== undefined ? { gamma } : {}),
                ...(store.gammaMode.value === 'g-factor' &&
                store.fields.g_factor.siValue.value !== null
                    ? { g: store.fields.g_factor.siValue.value }
                    : {}),
                enableSlonczewski: store.enableSot.value,
            });
            setZlOut(resZl);
        }
    };

    const handleRunThermalAll = async (): Promise<void> => {
        setThermalError(null);
        const ms = store.fields.M_s.siValue.value;
        const aex = store.fields.A_ex.siValue.value;
        const ku1 = store.fields.K_u1.siValue.value;
        const tempK = store.fields.T.siValue.value;

        if (tempK === null) {
            setThermalError('Bath temperature T [K] must be specified.');
            return;
        }

        const dx = store.fields.dx.siValue.value;
        const dy = store.fields.dy.siValue.value;
        const dz = store.fields.dz.siValue.value;
        const vCell = dx !== null && dy !== null && dz !== null ? dx * dy * dz : undefined;
        const statics = store.coreStatics.value;
        const kEff =
            statics?.K_eff.status === 'ok' && statics.K_eff.value !== null
                ? statics.K_eff.value
                : undefined;
        const gamma = resolveGammaCfg();

        const nextTherm = await runThermalFluctuationsAsync({
            T: tempK,
            ...(vCell !== undefined ? { V_cell: vCell } : {}),
            ...(kEff !== undefined ? { K_eff: kEff } : {}),
            ...(ms !== null ? { M_s: ms } : {}),
            ...(store.fields.alpha.siValue.value !== null
                ? { alpha: store.fields.alpha.siValue.value }
                : {}),
            ...(store.fields.dt.siValue.value !== null
                ? { dt: store.fields.dt.siValue.value }
                : {}),
            ...(gamma !== undefined ? { gamma } : {}),
        });
        setThermalOut(nextTherm);

        if (ms !== null && aex !== null && ku1 !== null) {
            const dInd = store.chiralityPreview.value.effectiveMuMax3Dind;
            const dBulk = store.fields.D_bulk.siValue.value ?? 0;
            const baseInput = {
                M_s: ms,
                A_ex: aex,
                K_u1: ku1,
                D_ind: dInd,
                D_bulk: dBulk,
                alpha: store.fields.alpha.siValue.value ?? 0,
                demagMode: store.demagMode.value,
                ...(store.fields.t.siValue.value !== null
                    ? { t: store.fields.t.siValue.value }
                    : {}),
            };

            const mRed = store.fields.callen_m.siValue.value;
            if (mRed !== null && mRed > 0 && mRed <= 1) {
                const nextCc = await runCallenCallenAsync({
                    reference: baseInput,
                    m: mRed,
                    pA: Number(pA) || 2,
                    pK: Number(pK) || 3,
                    pD: Number(pD) || 2,
                });
                setCallenOut(nextCc);
            }

            const ksVal = store.fields.K_s.siValue.value;
            const tVal = store.fields.t.siValue.value;
            if (ksVal !== null && tVal !== null && tVal > 0) {
                const nextSurf = await runSurfaceAnisotropyAsync({
                    K_v: ku1,
                    K_s: ksVal,
                    t: tVal,
                    n_surf: nSurf,
                    M_s: ms,
                });
                setSurfOut(nextSurf);
            }

            const nextDef = await runLocalDefectModulationAsync({
                baseline: baseInput,
                beta_K: Number(betaK),
                beta_D: Number(betaD),
                scale_A: Number(scaleA),
            });
            setDefectOut(nextDef);
        }
    };

    const sotWarn = store.sotThicknessWarning.value;
    const zlWarn = store.zhangLiGFactorWarning.value;
    const committedPlots = store.committedPlots.value;

    return (
        <div class="space-y-4 min-w-0">
            {/* Sub-Engine Navigation Pills */}
            <div class="border border-border rounded bg-background p-3 flex items-center gap-2 flex-wrap">
                <button
                    type="button"
                    aria-pressed={subTab === 'fmr-dynamics'}
                    onClick={() => setSubTab('fmr-dynamics')}
                    class={`text-xs font-semibold px-3 py-1.5 rounded border transition-colors ${
                        subTab === 'fmr-dynamics'
                            ? 'bg-accent text-background border-accent'
                            : 'bg-surface text-foreground border-border hover:border-accent'
                    }`}
                >
                    <Bi
                        en="3A. FMR & Sinc-FFT Spectroscopy"
                        zh="3A. 铁磁共振与 Sinc-FFT 谱学"
                    />
                </button>
                <button
                    type="button"
                    aria-pressed={subTab === 'spintronics'}
                    onClick={() => setSubTab('spintronics')}
                    class={`text-xs font-semibold px-3 py-1.5 rounded border transition-colors ${
                        subTab === 'spintronics'
                            ? 'bg-accent text-background border-accent'
                            : 'bg-surface text-foreground border-border hover:border-accent'
                    }`}
                >
                    <Bi
                        en="3B. SOT & Zhang-Li Torques"
                        zh="3B. SOT 与 Zhang-Li 自旋力矩"
                    />
                </button>
                <button
                    type="button"
                    aria-pressed={subTab === 'thermal-surface'}
                    onClick={() => setSubTab('thermal-surface')}
                    class={`text-xs font-semibold px-3 py-1.5 rounded border transition-colors ${
                        subTab === 'thermal-surface'
                            ? 'bg-accent text-background border-accent'
                            : 'bg-surface text-foreground border-border hover:border-accent'
                    }`}
                >
                    <Bi
                        en="3C. Thermal, Surface & Pinning"
                        zh="3C. 热涨落、界面重取向与缺陷钉扎"
                    />
                </button>
            </div>

            {/* 3A: FMR Dynamics & Sinc-FFT Window Diagnostics */}
            {subTab === 'fmr-dynamics' ? (
                <div class="space-y-4 min-w-0">
                    <section class="border border-border rounded bg-background p-4 space-y-4 min-w-0">
                        <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-border pb-3">
                            <div class="min-w-0">
                                <h2 class="text-base font-bold m-0 text-foreground">
                                    <Bi
                                        en="3A. FMR Kittel Spectroscopy & Spin-Wave Dynamics"
                                        zh="3A. 铁磁共振 Kittel 谱学与自旋波动力学"
                                    />
                                </h2>
                                <div class="text-xs text-text-muted">
                                    <Bi
                                        en="Compute OOP/IP Kittel frequencies, Gilbert linewidths, Larmor relaxation, and spin-wave stiffness D_sw."
                                        zh="计算面外/面内 Kittel 共振频率、Gilbert 洛伦兹线宽、阻尼弛豫时间与自旋波刚度 D_sw。"
                                    />
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => void handleRunDynamicsAndFft()}
                                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs shrink-0`}
                            >
                                <Bi
                                    en="Evaluate FMR & Sinc-FFT"
                                    zh="计算铁磁共振与 FFT 采样窗"
                                />
                            </button>
                        </div>

                        <div
                            class={`grid grid-cols-1 sm:grid-cols-2 ${
                                isWide ? 'xl:grid-cols-3' : ''
                            } gap-2.5`}
                        >
                            <FieldInputCard
                                store={store}
                                fieldKey="B_ext"
                                compact={true}
                                disclosureMode={disclosureMode}
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="alpha"
                                compact={true}
                                disclosureMode={disclosureMode}
                            />

                            <div class="border border-border rounded p-2.5 space-y-1.5 bg-background flex flex-col justify-between">
                                <label htmlFor="v4-fmr-geom" class="text-xs text-text-muted">
                                    <span class="font-mono font-bold text-foreground mr-1.5">
                                        Geom
                                    </span>
                                    <Bi en="Saturation Geometry" zh="饱和磁化几何" />
                                </label>
                                <select
                                    id="v4-fmr-geom"
                                    value={fmrGeometry}
                                    onChange={(e) =>
                                        setFmrGeometry(
                                            (e.currentTarget as HTMLSelectElement)
                                                .value as FmrGeometry,
                                        )
                                    }
                                    class="w-full font-mono text-xs px-2 py-1.5 rounded border border-border bg-surface text-foreground"
                                >
                                    <option value="OOP">Out-of-Plane (OOP along z)</option>
                                    <option value="IP">In-Plane (IP film saturation)</option>
                                </select>
                            </div>
                        </div>

                        {dynError ? (
                            <div
                                role="alert"
                                class="text-xs font-mono text-accent border-l-2 border-accent pl-2"
                            >
                                [ERROR] {dynError}
                            </div>
                        ) : null}

                        {dynOut !== null ? (
                            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                <QuantityReadoutCard
                                    store={store}
                                    symbol="f_OOP"
                                    label={biCopy('OOP Kittel Freq', '面外共振频率')}
                                    quantity={dynOut.f_FMR_OOP}
                                    engineeringUnit="GHz"
                                    siUnit="Hz"
                                    disclosureMode={disclosureMode}
                                />
                                <QuantityReadoutCard
                                    store={store}
                                    symbol="f_IP"
                                    label={biCopy('IP Kittel Freq', '面内共振频率')}
                                    quantity={dynOut.f_FMR_IP}
                                    engineeringUnit="GHz"
                                    siUnit="Hz"
                                    disclosureMode={disclosureMode}
                                />
                                <QuantityReadoutCard
                                    store={store}
                                    symbol="dB_FWHM"
                                    label={biCopy('FWHM Linewidth', '半高全宽线宽')}
                                    quantity={dynOut.Delta_B_FWHM}
                                    engineeringUnit="mT"
                                    siUnit="T"
                                    disclosureMode={disclosureMode}
                                />
                                <QuantityReadoutCard
                                    store={store}
                                    symbol="dB_pp"
                                    label={biCopy('Peak-to-Peak', '微分峰峰线宽')}
                                    quantity={dynOut.Delta_B_pp}
                                    engineeringUnit="mT"
                                    siUnit="T"
                                    disclosureMode={disclosureMode}
                                />
                                <QuantityReadoutCard
                                    store={store}
                                    symbol="T_Larmor"
                                    label={biCopy('Larmor Period', '进动周期')}
                                    quantity={dynOut.T_Larmor}
                                    engineeringUnit="ps"
                                    siUnit="s"
                                    disclosureMode={disclosureMode}
                                />
                                <QuantityReadoutCard
                                    store={store}
                                    symbol="tau_rel"
                                    label={biCopy('Relaxation Time', '阻尼弛豫时间')}
                                    quantity={dynOut.tau_rel}
                                    engineeringUnit="ns"
                                    siUnit="s"
                                    disclosureMode={disclosureMode}
                                />
                                <QuantityReadoutCard
                                    store={store}
                                    symbol="D_sw"
                                    label={biCopy('SW Stiffness', '自旋波刚度 (meV*A^2)')}
                                    quantity={dynOut.D_sw_meV_A2}
                                    engineeringUnit=""
                                    siUnit=""
                                    disclosureMode={disclosureMode}
                                />
                                <QuantityReadoutCard
                                    store={store}
                                    symbol="mu_DW"
                                    label={biCopy('1D Wall Mobility', '畴壁迁移率 m/(s*T)')}
                                    quantity={dynOut.mu_DW}
                                    engineeringUnit=""
                                    siUnit=""
                                    disclosureMode={disclosureMode}
                                />
                            </div>
                        ) : null}

                        {fftOut !== null ? (
                            <div class="border border-border rounded p-3 space-y-2">
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    <strong class="text-xs font-bold text-foreground">
                                        <Bi
                                            en="Sinc-Pulse Ring-Down FFT Sampling Diagnostics"
                                            zh="宽带 Sinc 脉冲采样与 FFT 频谱分辨率诊断"
                                        />
                                    </strong>
                                    <span
                                        class={getMonochromeBadgeClass(
                                            fftOut.aliasingWarning ||
                                                fftOut.linearRegimeWarning ||
                                                fftOut.sincTruncationWarning
                                                ? 'warn'
                                                : 'pass',
                                        )}
                                    >
                                        {fftOut.warnings.length === 0
                                            ? '[FFT CLEAN]'
                                            : '[FFT ADVISORY]'}
                                    </span>
                                </div>
                                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono tabular-nums text-xs">
                                    <div>
                                        f_Nyquist ={' '}
                                        {fftOut.f_Nyquist.value !== null
                                            ? `${(fftOut.f_Nyquist.value * 1e-9).toFixed(2)} GHz`
                                            : 'N/A'}
                                    </div>
                                    <div>
                                        df_res ={' '}
                                        {fftOut.df_res.value !== null
                                            ? `${(fftOut.df_res.value * 1e-9).toFixed(4)} GHz`
                                            : 'N/A'}
                                    </div>
                                    <div>
                                        N_samples ={' '}
                                        {fftOut.N_samples.value?.toLocaleString() ?? 'N/A'}
                                    </div>
                                </div>
                                {fftOut.warnings.length > 0 ? (
                                    <div class="space-y-1 text-xs text-accent">
                                        {fftOut.warnings.map((w, idx) => (
                                            <div key={idx} class="border-l-2 border-accent pl-2">
                                                {w}
                                            </div>
                                        ))}
                                    </div>
                                ) : null}
                            </div>
                        ) : null}
                    </section>

                    {/* Collapsible Sinc-Pulse FFT Window & Linewidth Options */}
                    <CollapsibleSection
                        title={biCopy(
                            'Sinc-Pulse Ring-Down FFT Window, Linewidth & GammaLL Options',
                            '宽带 Sinc 脉冲 FFT 采样窗、非均匀展宽与旋磁比选项',
                        )}
                        badgeText="FFT & GAMMA"
                        open={fftOptionsOpen}
                        onToggle={() => setShowFftOptionsLocal(!fftOptionsOpen)}
                    >
                        <div
                            class={`grid grid-cols-1 sm:grid-cols-2 ${
                                isWide ? 'xl:grid-cols-3' : ''
                            } gap-2.5`}
                        >
                            <FieldInputCard
                                store={store}
                                fieldKey="Delta_B0"
                                compact={true}
                                disclosureMode="advanced"
                            />
                            <div class="border border-border rounded p-2.5 space-y-1.5 bg-background flex flex-col justify-between">
                                <label htmlFor="v4-fmr-gamma" class="text-xs font-bold text-foreground">
                                    <Bi en="GammaLL Standard" zh="旋磁比标准" />
                                </label>
                                <select
                                    id="v4-fmr-gamma"
                                    value={store.gammaMode.value}
                                    onChange={(e) => {
                                        store.gammaMode.value = (
                                            e.currentTarget as HTMLSelectElement
                                        ).value as GammaMode;
                                    }}
                                    class="w-full font-mono text-xs px-2 py-1.5 rounded border border-border bg-surface text-foreground"
                                >
                                    <option value="mumax3">MuMax3 (1.7595e11)</option>
                                    <option value="codata">CODATA Free-Electron</option>
                                    <option value="g-factor">Custom Lande g-Factor</option>
                                </select>
                            </div>
                            {store.gammaMode.value === 'g-factor' ? (
                                <FieldInputCard
                                    store={store}
                                    fieldKey="g_factor"
                                    compact={true}
                                    disclosureMode="advanced"
                                />
                            ) : null}
                            <FieldInputCard
                                store={store}
                                fieldKey="B_rf"
                                compact={true}
                                disclosureMode="advanced"
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="f_max"
                                compact={true}
                                disclosureMode="advanced"
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="dt_sample"
                                compact={true}
                                disclosureMode="advanced"
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="T_total"
                                compact={true}
                                disclosureMode="advanced"
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="t_0"
                                compact={true}
                                disclosureMode="advanced"
                            />
                        </div>
                    </CollapsibleSection>

                    {/* Default-Collapsed On-Demand Kittel SVG Plot */}
                    <CollapsibleSection
                        title={biCopy(
                            'On-Demand Kittel FMR Dispersion Plot f(B_ext)',
                            '按需绘制 Kittel 铁磁共振色散曲线 f(B_ext)',
                        )}
                        badgeText={
                            store.plotsStaleGuard.isStale.value
                                ? 'STALE'
                                : committedPlots !== null
                                  ? 'COMMITTED'
                                  : 'PLOT'
                        }
                        badgeTone={
                            store.plotsStaleGuard.isStale.value
                                ? 'warn'
                                : committedPlots !== null
                                  ? 'pass'
                                  : 'info'
                        }
                        open={showKittelPlot}
                        onToggle={() => setShowKittelPlot(!showKittelPlot)}
                    >
                        <div class="flex justify-end">
                            <button
                                type="button"
                                disabled={!store.coreStatics.value?.valid}
                                onClick={onCommitTier2Plots}
                                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs disabled:opacity-50`}
                            >
                                <Bi en="Commit & Render Kittel SVG" zh="提交并绘制 Kittel 曲线" />
                            </button>
                        </div>

                        <StaleResultBanner
                            guard={store.plotsStaleGuard}
                            targetName={biCopy(
                                'Kittel FMR Dispersion Plot',
                                'Kittel 铁磁共振色散曲线',
                            )}
                            ctaLabel={biCopy('Update Plot', '更新图表')}
                            onRecommit={onCommitTier2Plots}
                        />

                        {committedPlots ? (
                            <SvgPlotPanel
                                plot={committedPlots.kittelFmr}
                                heading={biCopy(
                                    'Kittel FMR Dispersion f(B_ext)',
                                    'Kittel 铁磁共振色散曲线 f(B_ext)',
                                )}
                                filenameBase="kittel_fmr_dispersion"
                            />
                        ) : (
                            <div class="border border-dotted border-border rounded p-4 text-center text-xs text-text-muted">
                                <Bi
                                    en="Click 'Commit & Render Kittel SVG' above to generate the OOP/IP dispersion plot."
                                    zh="点击上方按钮生成面外与面内铁磁共振色散矢量图。"
                                />
                            </div>
                        )}
                    </CollapsibleSection>
                </div>
            ) : null}

            {/* 3B: Spintronics (Interfacial SOT & Bulk Zhang-Li STT) */}
            {subTab === 'spintronics' ? (
                <div class="space-y-4 min-w-0">
                    <section class="border border-border rounded bg-background p-4 space-y-4 min-w-0">
                        <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-border pb-3">
                            <div class="min-w-0">
                                <h2 class="text-base font-bold m-0 text-foreground">
                                    <Bi
                                        en="3B. Spintronics: Interfacial SOT & Bulk Zhang-Li STT"
                                        zh="3B. 自旋电子学：界面 SOT 与体相 Zhang-Li 自旋转移力矩"
                                    />
                                </h2>
                                <div class="text-xs text-text-muted">
                                    <Bi
                                        en="Enabling SOT or Zhang-Li configures exported .mx3 scripts with automatic AddFieldTerm register decoupling."
                                        zh="开启 SOT 或 Zhang-Li 将自动同步至 .mx3 导出器（双力矩共存时自动通过 AddFieldTerm 解耦全局寄存器冲突）。"
                                    />
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => void handleRunSpintronics()}
                                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs shrink-0`}
                            >
                                <Bi
                                    en="Evaluate SOT & Zhang-Li Torques"
                                    zh="计算 SOT 与 Zhang-Li 力矩"
                                />
                            </button>
                        </div>

                        <div class="flex items-center gap-3 flex-wrap text-xs">
                            <label class="inline-flex items-center gap-1.5 font-semibold cursor-pointer border border-border rounded px-3 py-1.5">
                                <input
                                    type="checkbox"
                                    checked={store.enableSot.value}
                                    onChange={(e) => {
                                        store.enableSot.value = (
                                            e.currentTarget as HTMLInputElement
                                        ).checked;
                                    }}
                                />
                                <Bi
                                    en="Enable Interfacial SOT in .mx3"
                                    zh="在 .mx3 中启用界面 SOT"
                                />
                            </label>

                            <label class="inline-flex items-center gap-1.5 font-semibold cursor-pointer border border-border rounded px-3 py-1.5">
                                <input
                                    type="checkbox"
                                    checked={store.enableZhangLi.value}
                                    onChange={(e) => {
                                        store.enableZhangLi.value = (
                                            e.currentTarget as HTMLInputElement
                                        ).checked;
                                    }}
                                />
                                <Bi
                                    en="Enable Bulk Zhang-Li STT in .mx3"
                                    zh="在 .mx3 中启用体相 Zhang-Li"
                                />
                            </label>
                        </div>

                        {/* Mandatory Safety Exceptions: SOT Thickness Mismatch & Zhang-Li g != 2 */}
                        {sotWarn.triggered && sotWarn.message ? (
                            <div
                                role="alert"
                                class="border-2 border-dashed border-accent rounded p-3 text-xs space-y-1"
                            >
                                <div class="font-mono font-bold text-accent">
                                    [SOT THICKNESS MISMATCH WARNING]
                                </div>
                                <div class="text-foreground">
                                    <Bi text={sotWarn.message} />
                                </div>
                            </div>
                        ) : null}

                        {zlWarn.severity !== 'none' && zlWarn.message ? (
                            <div
                                role="alert"
                                class={`rounded p-3 text-xs space-y-1 ${
                                    zlWarn.triggered
                                        ? 'border-2 border-solid border-accent'
                                        : 'border border-dashed border-border'
                                }`}
                            >
                                <div class="font-mono font-bold text-accent">
                                    [MUMAX3 ZHANG-LI g != 2 DRIFT VELOCITY CAVEAT]
                                </div>
                                <div class="text-foreground">
                                    <Bi text={zlWarn.message} />
                                </div>
                            </div>
                        ) : null}

                        {/* Primary Torque Inputs */}
                        <div
                            class={`grid grid-cols-1 sm:grid-cols-2 ${
                                isWide ? 'xl:grid-cols-3' : ''
                            } gap-2.5`}
                        >
                            <FieldInputCard
                                store={store}
                                fieldKey="J"
                                compact={true}
                                disclosureMode={disclosureMode}
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="theta_SH"
                                compact={true}
                                disclosureMode={disclosureMode}
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="Pol"
                                compact={true}
                                disclosureMode={disclosureMode}
                            />
                        </div>

                        {spinError ? (
                            <div
                                role="alert"
                                class="text-xs font-mono text-accent border-l-2 border-accent pl-2"
                            >
                                [ERROR] {spinError}
                            </div>
                        ) : null}

                        {conflictOut?.hasConflict ? (
                            <div class="border border-dashed border-accent rounded p-3 text-xs space-y-1">
                                <div class="font-mono font-bold text-accent">
                                    [SLONCZEWSKI + ZHANG-LI REGISTER CONFLICT GUARD]
                                </div>
                                <div class="text-foreground">{conflictOut.warning}</div>
                                <div class="text-text-muted">
                                    <Bi
                                        en="Studio .mx3 exporter resolves this automatically by emitting SOT via AddFieldTerm when both toggles are active."
                                        zh="工作室 .mx3 导出器已自动修复此问题：当两者同时开启时，SOT 自动改写为 AddFieldTerm 自定义有效场。"
                                    />
                                </div>
                            </div>
                        ) : null}

                        {sotOut !== null || zlOut !== null ? (
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {sotOut !== null ? (
                                    <div class="border border-border rounded p-3 space-y-2">
                                        <strong class="text-xs font-bold text-foreground block">
                                            <Bi
                                                en="Interfacial SOT Effective Fields"
                                                zh="界面 SOT 等效有效场与 Slonczewski 映射"
                                            />
                                        </strong>
                                        <div class="grid grid-cols-2 gap-2">
                                            <QuantityReadoutCard
                                                store={store}
                                                symbol="B_DL"
                                                label={biCopy('Damping-Like', '类阻尼有效场')}
                                                quantity={sotOut.B_DL}
                                                engineeringUnit="mT"
                                                siUnit="T"
                                                disclosureMode={disclosureMode}
                                            />
                                            <QuantityReadoutCard
                                                store={store}
                                                symbol="B_FL"
                                                label={biCopy('Field-Like', '类场有效场')}
                                                quantity={sotOut.B_FL}
                                                engineeringUnit="mT"
                                                siUnit="T"
                                                disclosureMode={disclosureMode}
                                            />
                                        </div>
                                        <div class="font-mono tabular-nums text-xs text-text-muted">
                                            Lambda = {sotOut.slonczewskiMapping.Lambda}, Pol ={' '}
                                            {sotOut.slonczewskiMapping.Pol.value?.toPrecision(4) ??
                                                'N/A'}
                                            , EpsilonPrime ={' '}
                                            {sotOut.slonczewskiMapping.EpsilonPrime.value?.toPrecision(
                                                4,
                                            ) ?? 'N/A'}
                                        </div>
                                    </div>
                                ) : null}

                                {zlOut !== null ? (
                                    <div class="border border-border rounded p-3 space-y-2">
                                        <strong class="text-xs font-bold text-foreground block">
                                            <Bi
                                                en="Bulk Zhang-Li Spin-Drift Velocity"
                                                zh="体相 Zhang-Li 自旋漂移速度 (u_LLG vs u_mx3)"
                                            />
                                        </strong>
                                        <div class="grid grid-cols-2 gap-2">
                                            <div class="border border-border rounded p-2.5 space-y-1">
                                                <div class="text-xs text-text-muted font-mono tabular-nums">
                                                    u_LLG (g=
                                                    {zlOut.g_resolved.value?.toPrecision(3) ?? '2'})
                                                </div>
                                                <div class="font-mono tabular-nums text-base font-bold text-foreground">
                                                    {zlOut.u_LLG.value !== null
                                                        ? zlOut.u_LLG.value.toFixed(3)
                                                        : 'N/A'}
                                                    <span class="text-xs font-normal text-text-muted ml-1">
                                                        m/s
                                                    </span>
                                                </div>
                                            </div>
                                            <div class="border border-border rounded p-2.5 space-y-1">
                                                <div class="text-xs text-text-muted font-mono">
                                                    u_mx3 (g=2)
                                                </div>
                                                <div class="font-mono tabular-nums text-base font-bold text-foreground">
                                                    {zlOut.u_mx3.value !== null
                                                        ? zlOut.u_mx3.value.toFixed(3)
                                                        : 'N/A'}
                                                    <span class="text-xs font-normal text-text-muted ml-1">
                                                        m/s
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                        <div class="font-mono tabular-nums text-xs text-text-muted">
                                            xi / alpha ={' '}
                                            {zlOut.xi_over_alpha.value?.toPrecision(4) ?? 'N/A'}
                                        </div>
                                    </div>
                                ) : null}
                            </div>
                        ) : null}
                    </section>

                    <CollapsibleSection
                        title={biCopy(
                            'Secondary Torque Parameters (Field-Like Ratio eta_FL, t_FM, Non-Adiabatic xi)',
                            '次级力矩参数（类场比 eta_FL、有效铁磁层厚 t_FM、非绝热度 xi）',
                        )}
                        badgeText="SECONDARY"
                        open={spinSecondaryOpen}
                        onToggle={() => setShowSpinSecondaryLocal(!spinSecondaryOpen)}
                    >
                        <div
                            class={`grid grid-cols-1 sm:grid-cols-2 ${
                                isWide ? 'xl:grid-cols-3' : ''
                            } gap-2.5`}
                        >
                            <FieldInputCard
                                store={store}
                                fieldKey="eta_FL"
                                compact={true}
                                disclosureMode="advanced"
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="t_FM"
                                compact={true}
                                disclosureMode="advanced"
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="xi"
                                compact={true}
                                disclosureMode="advanced"
                            />
                        </div>
                    </CollapsibleSection>
                </div>
            ) : null}

            {/* 3C: Thermal Fluctuations, Callen-Callen, Surface Anisotropy & Defect Pinning */}
            {subTab === 'thermal-surface' ? (
                <div class="space-y-4 min-w-0">
                    <section class="border border-border rounded bg-background p-4 space-y-4 min-w-0">
                        <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-border pb-3">
                            <div class="min-w-0">
                                <h2 class="text-base font-bold m-0 text-foreground">
                                    <Bi
                                        en="3C. Langevin Thermal Field, Callen-Callen, Surface t_SRT & Pinning"
                                        zh="3C. 有限温热涨落、Callen-Callen 温度标度、重取向膜厚 t_SRT 与缺陷钉扎"
                                    />
                                </h2>
                                <div class="text-xs text-text-muted">
                                    <Bi
                                        en="Evaluate Brown stochastic thermal fields (FixDt required in MuMax3), power-law thermal scaling, and pinning steps."
                                        zh="计算 Brown 随机热涨落有效场（MuMax3 需配合 FixDt）、热幂律标度与局域缺陷畴壁面能阶跃。"
                                    />
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => void handleRunThermalAll()}
                                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs shrink-0`}
                            >
                                <Bi
                                    en="Evaluate Thermal, Surface & Defect Models"
                                    zh="计算热涨落、界面与缺陷模型"
                                />
                            </button>
                        </div>

                        <div
                            class={`grid grid-cols-1 sm:grid-cols-2 ${
                                isWide ? 'xl:grid-cols-4' : ''
                            } gap-2.5`}
                        >
                            <FieldInputCard
                                store={store}
                                fieldKey="T"
                                compact={true}
                                disclosureMode={disclosureMode}
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="dt"
                                compact={true}
                                disclosureMode={disclosureMode}
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="callen_m"
                                compact={true}
                                disclosureMode={disclosureMode}
                            />
                            <FieldInputCard
                                store={store}
                                fieldKey="K_s"
                                compact={true}
                                disclosureMode={disclosureMode}
                            />
                        </div>

                        {thermalError ? (
                            <div
                                role="alert"
                                class="text-xs font-mono text-accent border-l-2 border-accent pl-2"
                            >
                                [ERROR] {thermalError}
                            </div>
                        ) : null}

                        {thermalOut !== null ? (
                            <div class="border border-border rounded p-3 space-y-2.5">
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    <strong class="text-xs font-bold text-foreground">
                                        <Bi
                                            en="Brown Stochastic Langevin Field & Cell Thermal Stability"
                                            zh="Brown 随机热涨落有效场与单格点热稳定性"
                                        />
                                    </strong>
                                    {thermalOut.highNoiseWarning ? (
                                        <span class={getMonochromeBadgeClass('warn')}>
                                            [HIGH NOISE]
                                        </span>
                                    ) : (
                                        <span class={getMonochromeBadgeClass('pass')}>
                                            [EVALUATED]
                                        </span>
                                    )}
                                </div>
                                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                    <QuantityReadoutCard
                                        store={store}
                                        symbol="k_B*T"
                                        label={biCopy('Thermal Energy (meV)', '热能 (meV)')}
                                        quantity={thermalOut.E_th_meV}
                                        engineeringUnit=""
                                        siUnit=""
                                        disclosureMode={disclosureMode}
                                    />
                                    <QuantityReadoutCard
                                        store={store}
                                        symbol="B_th,rms"
                                        label={biCopy('RMS Thermal Field', '均方根随机热场')}
                                        quantity={thermalOut.B_th_rms}
                                        engineeringUnit="mT"
                                        siUnit="T"
                                        disclosureMode={disclosureMode}
                                    />
                                    <QuantityReadoutCard
                                        store={store}
                                        symbol="Delta_th"
                                        label={biCopy('Stability E_b/(k_B*T)', '热稳定性因子')}
                                        quantity={thermalOut.Delta_th}
                                        engineeringUnit=""
                                        siUnit=""
                                        disclosureMode={disclosureMode}
                                    />
                                    <QuantityReadoutCard
                                        store={store}
                                        symbol="E_b"
                                        label={biCopy('Cell Barrier (eV)', '单格点势垒 (eV)')}
                                        quantity={thermalOut.E_b_eV}
                                        engineeringUnit=""
                                        siUnit=""
                                        disclosureMode={disclosureMode}
                                    />
                                </div>
                                <div class="text-xs text-text-muted font-mono">
                                    {thermalOut.solverNote}
                                </div>
                            </div>
                        ) : null}

                        {callenOut !== null || surfOut !== null || defectOut !== null ? (
                            <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {callenOut !== null && callenOut.valid ? (
                                    <div class="border border-border rounded p-3 space-y-1.5 text-xs font-mono tabular-nums">
                                        <strong class="font-sans font-bold text-foreground block">
                                            Callen-Callen (m = {callenOut.m.value?.toFixed(3)})
                                        </strong>
                                        <div>
                                            M_s(T) ={' '}
                                            {((callenOut.M_s_T.value ?? 0) * 1e-3).toFixed(2)} kA/m
                                        </div>
                                        <div>
                                            A_ex(T) ={' '}
                                            {((callenOut.A_ex_T.value ?? 0) * 1e12).toFixed(3)} pJ/m
                                        </div>
                                        <div>
                                            K_u1(T) ={' '}
                                            {((callenOut.K_u1_T.value ?? 0) * 1e-3).toFixed(2)}{' '}
                                            kJ/m^3
                                        </div>
                                        <div>
                                            K_eff(T) ={' '}
                                            {callenOut.statics.K_eff.value !== null
                                                ? `${(callenOut.statics.K_eff.value * 1e-3).toFixed(2)} kJ/m^3`
                                                : 'N/A'}
                                        </div>
                                        <div>
                                            kappa(T) ={' '}
                                            {callenOut.statics.kappa.value?.toFixed(3) ?? 'N/A'} (
                                            {callenOut.statics.chiralRegime})
                                        </div>
                                    </div>
                                ) : null}

                                {surfOut !== null && surfOut.valid ? (
                                    <div class="border border-border rounded p-3 space-y-1.5 text-xs font-mono tabular-nums">
                                        <strong class="font-sans font-bold text-foreground block">
                                            <Bi
                                                en="Surface Anisotropy & t_SRT"
                                                zh="界面各向异性与临界重取向厚度"
                                            />
                                        </strong>
                                        <div>
                                            K_u,surf(t) ={' '}
                                            {surfOut.K_eff_surf.value !== null
                                                ? `${(surfOut.K_eff_surf.value * 1e-3).toFixed(2)} kJ/m^3`
                                                : 'N/A'}
                                        </div>
                                        <div>
                                            K_eff,net(t) ={' '}
                                            {surfOut.K_eff_net_thinFilm.value !== null
                                                ? `${(surfOut.K_eff_net_thinFilm.value * 1e-3).toFixed(2)} kJ/m^3`
                                                : 'N/A'}
                                        </div>
                                        <div>
                                            t_SRT ={' '}
                                            {surfOut.t_SRT.value !== null
                                                ? `${(surfOut.t_SRT.value * 1e9).toFixed(3)} nm`
                                                : (surfOut.t_SRT.reason ?? 'N/A')}
                                        </div>
                                    </div>
                                ) : null}

                                {defectOut !== null && defectOut.valid ? (
                                    <div class="border border-border rounded p-3 space-y-1.5 text-xs font-mono tabular-nums">
                                        <strong class="font-sans font-bold text-foreground block">
                                            <Bi
                                                en="Local Defect Wall Pinning"
                                                zh="局域缺陷畴壁钉扎面能阶跃"
                                            />
                                        </strong>
                                        <div>
                                            sigma_DW(base) ={' '}
                                            {defectOut.sigma_DW_base.value !== null
                                                ? `${(defectOut.sigma_DW_base.value * 1e3).toFixed(3)} mJ/m^2`
                                                : 'N/A'}
                                        </div>
                                        <div>
                                            sigma_DW(loc) ={' '}
                                            {defectOut.sigma_DW_loc.value !== null
                                                ? `${(defectOut.sigma_DW_loc.value * 1e3).toFixed(3)} mJ/m^2`
                                                : 'N/A'}
                                        </div>
                                        <div>
                                            Delta_sigma ={' '}
                                            {defectOut.Delta_sigma_DW.value !== null
                                                ? `${(defectOut.Delta_sigma_DW.value * 1e3).toFixed(3)} mJ/m^2`
                                                : 'N/A'}
                                        </div>
                                        <div>
                                            d_crit,2DW ={' '}
                                            {defectOut.d_crit_2dw.value !== null
                                                ? `${(defectOut.d_crit_2dw.value * 1e9).toFixed(2)} nm`
                                                : 'N/A'}
                                        </div>
                                    </div>
                                ) : null}
                            </div>
                        ) : null}
                    </section>

                    <CollapsibleSection
                        title={biCopy(
                            'Callen-Callen Exponents, Interface Count & Defect Multipliers',
                            'Callen-Callen 幂律指数、界面重数与局域缺陷调制系数',
                        )}
                        badgeText="EXPONENTS"
                        open={thermalExponentsOpen}
                        onToggle={() => setShowThermalExponentsLocal(!thermalExponentsOpen)}
                    >
                        <div
                            class={`grid grid-cols-1 sm:grid-cols-2 ${
                                isWide ? 'xl:grid-cols-4' : ''
                            } gap-2.5 text-xs font-mono tabular-nums`}
                        >
                            <label class="border border-border rounded p-2 block">
                                <span class="block text-text-muted mb-1">
                                    <Bi en="p_A (A ~ m^pA)" zh="交换指数 p_A (A ~ m^pA)" />
                                </span>
                                <input
                                    type="text"
                                    value={pA}
                                    onInput={(e) =>
                                        setPA((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full text-sm font-semibold px-2 py-1 border border-border rounded bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                />
                            </label>
                            <label class="border border-border rounded p-2 block">
                                <span class="block text-text-muted mb-1">
                                    <Bi en="p_K (K ~ m^pK)" zh="各向异性指数 p_K (K ~ m^pK)" />
                                </span>
                                <input
                                    type="text"
                                    value={pK}
                                    onInput={(e) =>
                                        setPK((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full text-sm font-semibold px-2 py-1 border border-border rounded bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                />
                            </label>
                            <label class="border border-border rounded p-2 block">
                                <span class="block text-text-muted mb-1">
                                    <Bi en="p_D (D ~ m^pD)" zh="DMI 指数 p_D (D ~ m^pD)" />
                                </span>
                                <input
                                    type="text"
                                    value={pD}
                                    onInput={(e) =>
                                        setPD((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full text-sm font-semibold px-2 py-1 border border-border rounded bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                />
                            </label>
                            <label class="border border-border rounded p-2 block">
                                <span class="block text-text-muted mb-1">
                                    <Bi en="Interfaces n_surf" zh="界面数 n_surf" />
                                </span>
                                <select
                                    value={String(nSurf)}
                                    onChange={(e) =>
                                        setNSurf(
                                            Number(
                                                (e.currentTarget as HTMLSelectElement).value,
                                            ) === 2
                                                ? 2
                                                : 1,
                                        )
                                    }
                                    class="w-full text-xs px-2 py-1.5 border border-border rounded bg-surface text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                >
                                    <option value="1">1 interface</option>
                                    <option value="2">2 symmetric</option>
                                </select>
                            </label>
                            <label class="border border-border rounded p-2 block">
                                <span class="block text-text-muted mb-1">
                                    <Bi en="Defect K_loc/K_u1" zh="缺陷调制 K_loc/K_u1" />
                                </span>
                                <input
                                    type="text"
                                    value={betaK}
                                    onInput={(e) =>
                                        setBetaK((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full text-sm font-semibold px-2 py-1 border border-border rounded bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                />
                            </label>
                            <label class="border border-border rounded p-2 block">
                                <span class="block text-text-muted mb-1">
                                    <Bi en="Defect D_loc/D" zh="缺陷调制 D_loc/D" />
                                </span>
                                <input
                                    type="text"
                                    value={betaD}
                                    onInput={(e) =>
                                        setBetaD((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full text-sm font-semibold px-2 py-1 border border-border rounded bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                />
                            </label>
                            <label class="border border-border rounded p-2 block">
                                <span class="block text-text-muted mb-1">
                                    <Bi en="Defect A_loc/A_ex" zh="缺陷调制 A_loc/A_ex" />
                                </span>
                                <input
                                    type="text"
                                    value={scaleA}
                                    onInput={(e) =>
                                        setScaleA((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full text-sm font-semibold px-2 py-1 border border-border rounded bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                />
                            </label>
                        </div>
                    </CollapsibleSection>

                    <CollapsibleSection
                        title={biCopy(
                            'On-Demand Callen-Callen Thermal Scaling Plot X(m)',
                            '按需绘制 Callen-Callen 热幂律标度与手性交叉图 X(m)',
                        )}
                        badgeText={
                            store.plotsStaleGuard.isStale.value
                                ? 'STALE'
                                : committedPlots !== null
                                  ? 'COMMITTED'
                                  : 'PLOT'
                        }
                        badgeTone={
                            store.plotsStaleGuard.isStale.value
                                ? 'warn'
                                : committedPlots !== null
                                  ? 'pass'
                                  : 'info'
                        }
                        open={showCallenPlot}
                        onToggle={() => setShowCallenPlot(!showCallenPlot)}
                    >
                        <div class="flex justify-end">
                            <button
                                type="button"
                                disabled={!store.coreStatics.value?.valid}
                                onClick={onCommitTier2Plots}
                                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs disabled:opacity-50`}
                            >
                                <Bi
                                    en="Commit & Render Callen-Callen SVG"
                                    zh="提交并绘制 Callen-Callen 曲线"
                                />
                            </button>
                        </div>

                        <StaleResultBanner
                            guard={store.plotsStaleGuard}
                            targetName={biCopy(
                                'Callen-Callen Thermal Scaling Plot',
                                'Callen-Callen 热幂律标度曲线',
                            )}
                            ctaLabel={biCopy('Update Plot', '更新图表')}
                            onRecommit={onCommitTier2Plots}
                        />

                        {committedPlots ? (
                            <SvgPlotPanel
                                plot={committedPlots.callenCallen}
                                heading={biCopy(
                                    'Callen-Callen Thermal Scaling X(m) & Chiral Crossover',
                                    'Callen-Callen 热幂律标度曲线与手性阈值交叉',
                                )}
                                filenameBase="callen_callen_scaling"
                            />
                        ) : (
                            <div class="border border-dotted border-border rounded p-4 text-center text-xs text-text-muted">
                                <Bi
                                    en="Click 'Commit & Render Callen-Callen SVG' above to plot thermal power-law scaling."
                                    zh="点击上方按钮生成热幂律标度与手性交叉矢量图。"
                                />
                            </div>
                        )}
                    </CollapsibleSection>
                </div>
            ) : null}
        </div>
    );
}
