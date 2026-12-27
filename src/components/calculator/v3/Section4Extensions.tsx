import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
    Bi,
    DESIGN_CONTRACT,
    checkSpintronicsConflictAsync,
    localeSignal,
    runAtomisticToContinuumAsync,
    runCallenCallenAsync,
    runDynamicsAsync,
    runFftWindowDiagnosticsAsync,
    runLocalDefectModulationAsync,
    runSotAsync,
    runSurfaceAnisotropyAsync,
    runThermalFluctuationsAsync,
    runUnitCellMagnetizationAsync,
    runZhangLiAsync,
    type CalculatorFieldKey,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import type {
    AtomisticConvention,
    AtomisticOutput,
    CallenCallenOutput,
    DynamicsOutput,
    FftWindowOutput,
    FmrGeometry,
    HoneycombLengthMode,
    LatticeType,
    LocalDefectOutput,
    QuantityResult,
    SotOutput,
    SpintronicsConflictCheck,
    SurfaceAnisotropyOutput,
    ThermalOutput,
    ZhangLiOutput,
} from '../../../utils/micromag/types.ts';
import {
    DerivedQuantityRow,
    NotebookCell,
    NotebookFieldInput,
    StatusBadge,
    formatScalarValue,
    type NotebookDisclosureMode,
} from './NotebookPrimitives.tsx';

const MEV_TO_JOULE = 1.602176634e-22;
const ANGSTROM_TO_M = 1e-10;
const ANGSTROM3_TO_M3 = 1e-30;

const CELL_41_FIELDS: readonly CalculatorFieldKey[] = Object.freeze([
    'B_ext',
    'Delta_B0',
    'B_rf',
    'f_max',
    'dt_sample',
    'T_total',
    't_0',
]);

const CELL_42_FIELDS: readonly CalculatorFieldKey[] = Object.freeze([
    'J',
    'theta_SH',
    'eta_FL',
    't_FM',
    'Pol',
    'xi',
]);

const CELL_43_FIELDS: readonly CalculatorFieldKey[] = Object.freeze(['T', 'dt', 'callen_m']);

export function Section4ExtensionsBody(props: {
    readonly store: CalculatorStore;
    readonly disclosureMode: NotebookDisclosureMode;
}): JSX.Element {
    const { store, disclosureMode } = props;
    const locale = localeSignal.value;
    const preferEng = store.unitSystem.value === 'engineering';
    const isAdvMode = disclosureMode === 'advanced';
    const isWide = store.wideView.value;

    // Individual worksheet disclosure inside §04 (4.1 open by default; all 4 open in Advanced mode)
    const [open41, setOpen41] = useState<boolean>(true);
    const [open42, setOpen42] = useState<boolean>(isAdvMode);
    const [open43, setOpen43] = useState<boolean>(isAdvMode);
    const [open44, setOpen44] = useState<boolean>(isAdvMode);

    useEffect(() => {
        if (isAdvMode) {
            setOpen41(true);
            setOpen42(true);
            setOpen43(true);
            setOpen44(true);
        } else {
            setOpen41(true);
            setOpen42(false);
            setOpen43(false);
            setOpen44(false);
        }
    }, [isAdvMode]);

    // 4.1 Dynamics & Sinc-FFT state
    const [fmrGeometry, setFmrGeometry] = useState<FmrGeometry>('OOP');
    const [dynOut, setDynOut] = useState<DynamicsOutput | null>(null);
    const [fftOut, setFftWindowOut] = useState<FftWindowOutput | null>(null);
    const [dynBusy, setDynBusy] = useState(false);

    // 4.2 Spintronics state
    const [sotOut, setSotOut] = useState<SotOutput | null>(null);
    const [zlOut, setZlOut] = useState<ZhangLiOutput | null>(null);
    const [conflictOut, setConflictOut] = useState<SpintronicsConflictCheck | null>(null);
    const [spinBusy, setSpinBusy] = useState(false);

    // 4.3 Thermal, Callen-Callen, Surface & Defect state
    const [pAText, setPAText] = useState('2');
    const [pKText, setPKText] = useState('3');
    const [pDText, setPDText] = useState('2');
    const [nSurf, setNSurf] = useState<1 | 2>(1);
    const [betaKText, setBetaKText] = useState('0.5');
    const [betaDText, setBetaDText] = useState('1.0');
    const [scaleAText, setScaleAText] = useState('1.0');

    const [thermalOut, setThermalOut] = useState<ThermalOutput | null>(null);
    const [callenOut, setCallenOut] = useState<CallenCallenOutput | null>(null);
    const [surfOut, setSurfOut] = useState<SurfaceAnisotropyOutput | null>(null);
    const [defectOut, setDefectOut] = useState<LocalDefectOutput | null>(null);
    const [thermBusy, setThermBusy] = useState(false);

    // 4.4 Multiscale state
    const [ucZText, setUcZText] = useState('2');
    const [ucMuFuText, setUcMuFuText] = useState('4.86');
    const [ucVolA3Text, setUcVolA3Text] = useState('238.5');
    const [ucMsResult, setUcMsResult] = useState<QuantityResult | null>(null);

    const [lattice, setLattice] = useState<LatticeType>('honeycomb');
    const [convention, setConvention] = useState<AtomisticConvention>('half-sum');
    const [honeycombMode, setHoneycombMode] = useState<HoneycombLengthMode>('bond');
    const [jMevText, setJMevText] = useState('15.0');
    const [dMevText, setDMevText] = useState('1.2');
    const [kuMevText, setKuMevText] = useState('0.35');
    const [muSBohrText, setMuSBohrText] = useState('2.0');
    const [aAngText, setAAngText] = useState('2.46');
    const [tzAngText, setTzAngText] = useState('8.10');
    const [atomOut, setAtomOut] = useState<AtomisticOutput | null>(null);
    const [multiBusy, setMultiBusy] = useState(false);

    const sotWarning = store.sotThicknessWarning.value;
    const zlGWarning = store.zhangLiGFactorWarning.value;

    const badDrafts = store.invalidDraftFields.value;
    const effectiveOpen41 = open41 || badDrafts.some((k) => CELL_41_FIELDS.includes(k));
    const effectiveOpen42 =
        open42 ||
        store.enableSot.value ||
        store.enableZhangLi.value ||
        sotWarning.triggered ||
        zlGWarning.severity !== 'none' ||
        badDrafts.some((k) => CELL_42_FIELDS.includes(k));
    const effectiveOpen43 = open43 || badDrafts.some((k) => CELL_43_FIELDS.includes(k));

    const resolveGammaCfg = () => {
        const gVal = store.fields.g_factor.siValue.value;
        if (store.gammaMode.value === 'g-factor') {
            if (gVal !== null && gVal > 0) {
                return { mode: 'g-factor' as const, g: gVal };
            }
            if (store.confirmedFallbackGamma.value !== null) {
                return { mode: store.confirmedFallbackGamma.value };
            }
            return { mode: 'mumax3' as const };
        }
        return { mode: store.gammaMode.value };
    };

    const handleRunDynamics = async (): Promise<void> => {
        setOpen41(true);
        const ms = store.fields.M_s.siValue.value;
        const aex = store.fields.A_ex.siValue.value;
        const ku1 = store.fields.K_u1.siValue.value;
        const alpha = store.fields.alpha.siValue.value ?? 0;
        const bExt = store.fields.B_ext.siValue.value ?? 0;
        const dB0 = store.fields.Delta_B0.siValue.value ?? 0;

        setDynBusy(true);
        try {
            if (ms !== null && aex !== null && ku1 !== null) {
                const dRes = await runDynamicsAsync({
                    M_s: ms,
                    A_ex: aex,
                    K_u1: ku1,
                    B_ext: bExt,
                    alpha,
                    gamma: resolveGammaCfg(),
                    demagMode: store.demagMode.value,
                    ...(store.demagMode.value === 'aharoni-prism' &&
                    store.fields.Lx.siValue.value !== null &&
                    store.fields.Ly.siValue.value !== null &&
                    store.fields.Lz.siValue.value !== null
                        ? {
                              dimensions: {
                                  Lx: store.fields.Lx.siValue.value,
                                  Ly: store.fields.Ly.siValue.value,
                                  Lz: store.fields.Lz.siValue.value,
                              },
                          }
                        : {}),
                    geometry: fmrGeometry,
                    Delta_B0: dB0,
                });
                setDynOut(dRes);
            }

            const dtSample = store.fields.dt_sample.siValue.value;
            const tTotal = store.fields.T_total.siValue.value;
            const fMax = store.fields.f_max.siValue.value;
            if (dtSample !== null && tTotal !== null && fMax !== null) {
                const bKeff = store.coreStatics.value?.B_Keff.value ?? undefined;
                const fRes = await runFftWindowDiagnosticsAsync({
                    dt_sample: dtSample,
                    T_total: tTotal,
                    f_max: fMax,
                    ...(store.fields.B_rf.siValue.value !== null
                        ? { B_rf: store.fields.B_rf.siValue.value }
                        : {}),
                    ...(bKeff !== undefined && bKeff !== null ? { B_Keff: bKeff } : {}),
                    B_static: bExt,
                    ...(store.fields.t_0.siValue.value !== null
                        ? { t_0: store.fields.t_0.siValue.value }
                        : {}),
                });
                setFftWindowOut(fRes);
            }
        } finally {
            setDynBusy(false);
        }
    };

    const handleRunSpintronics = async (): Promise<void> => {
        setOpen42(true);
        const ms = store.fields.M_s.siValue.value;
        const jVal = store.fields.J.siValue.value;
        const alpha = store.fields.alpha.siValue.value ?? undefined;
        setSpinBusy(true);
        try {
            const conf = await checkSpintronicsConflictAsync({
                enableSlonczewski: store.enableSot.value,
                enableZhangLi: store.enableZhangLi.value,
            });
            setConflictOut(conf);

            if (ms !== null && jVal !== null) {
                const nz = store.fields.Nz.siValue.value ?? 1;
                const dz = store.fields.dz.siValue.value ?? 1e-9;
                const tFm = store.fields.t_FM.siValue.value ?? nz * dz;
                const thetaSh = store.fields.theta_SH.siValue.value ?? 0;
                const etaFl = store.fields.eta_FL.siValue.value ?? 0;
                const sRes = await runSotAsync({
                    M_s: ms,
                    t_FM: tFm,
                    J: jVal,
                    theta_SH: thetaSh,
                    eta_FL: etaFl,
                    ...(alpha !== undefined ? { alpha } : {}),
                    enableZhangLi: store.enableZhangLi.value,
                });
                setSotOut(sRes);

                const pol = store.fields.Pol.siValue.value ?? 0;
                const xi = store.fields.xi.siValue.value ?? 0;
                const zRes = await runZhangLiAsync({
                    M_s: ms,
                    J: jVal,
                    Pol: pol,
                    xi,
                    ...(alpha !== undefined ? { alpha } : {}),
                    gamma: resolveGammaCfg(),
                    enableSlonczewski: store.enableSot.value,
                });
                setZlOut(zRes);
            }
        } finally {
            setSpinBusy(false);
        }
    };

    const handleRunThermal = async (): Promise<void> => {
        setOpen43(true);
        const ms = store.fields.M_s.siValue.value;
        const aex = store.fields.A_ex.siValue.value;
        const ku1 = store.fields.K_u1.siValue.value;
        const tempK = store.fields.T.siValue.value ?? 300;
        const dt = store.fields.dt.siValue.value ?? undefined;
        const alpha = store.fields.alpha.siValue.value ?? undefined;
        const vCell = store.meshHealth.value?.raw.V_cell.value ?? undefined;
        const kEff = store.coreStatics.value?.K_eff.value ?? undefined;

        setThermBusy(true);
        try {
            const thRes = await runThermalFluctuationsAsync({
                T: tempK,
                ...(vCell !== undefined && vCell !== null ? { V_cell: vCell } : {}),
                ...(kEff !== undefined && kEff !== null ? { K_eff: kEff } : {}),
                ...(ms !== null ? { M_s: ms } : {}),
                ...(alpha !== undefined ? { alpha } : {}),
                ...(dt !== undefined ? { dt } : {}),
                gamma: resolveGammaCfg(),
            });
            setThermalOut(thRes);

            if (ms !== null && aex !== null && ku1 !== null) {
                const baseRef = {
                    M_s: ms,
                    A_ex: aex,
                    K_u1: ku1,
                    D_ind: store.chiralityPreview.value.effectiveMuMax3Dind,
                    D_bulk: store.fields.D_bulk.siValue.value ?? 0,
                    alpha: alpha ?? 0,
                    demagMode: store.demagMode.value,
                };

                const callenM = store.fields.callen_m.siValue.value ?? 0.85;
                const pA = Number(pAText);
                const pK = Number(pKText);
                const pD = Number(pDText);
                const ccRes = await runCallenCallenAsync({
                    reference: baseRef,
                    m: callenM,
                    ...(Number.isFinite(pA) ? { pA } : {}),
                    ...(Number.isFinite(pK) ? { pK } : {}),
                    ...(Number.isFinite(pD) ? { pD } : {}),
                });
                setCallenOut(ccRes);

                const ks = store.fields.K_s.siValue.value ?? 1.0e-3;
                const tFilm = store.fields.t.siValue.value ?? 1.0e-9;
                const surfRes = await runSurfaceAnisotropyAsync({
                    K_v: ku1,
                    K_s: ks,
                    t: tFilm,
                    n_surf: nSurf,
                    M_s: ms,
                });
                setSurfOut(surfRes);

                const bK = Number(betaKText);
                const bD = Number(betaDText);
                const sA = Number(scaleAText);
                const defRes = await runLocalDefectModulationAsync({
                    baseline: baseRef,
                    ...(Number.isFinite(bK) ? { beta_K: bK } : {}),
                    ...(Number.isFinite(bD) ? { beta_D: bD } : {}),
                    ...(Number.isFinite(sA) ? { scale_A: sA } : {}),
                });
                setDefectOut(defRes);
            }
        } finally {
            setThermBusy(false);
        }
    };

    const handleRunMultiscale = async (): Promise<void> => {
        setOpen44(true);
        setMultiBusy(true);
        try {
            const zFu = Number(ucZText);
            const muFu = Number(ucMuFuText);
            const vUcA3 = Number(ucVolA3Text);
            if (Number.isFinite(zFu) && Number.isFinite(muFu) && Number.isFinite(vUcA3)) {
                const ucRes = await runUnitCellMagnetizationAsync({
                    Z_fu: zFu,
                    mu_fu: muFu,
                    V_uc: vUcA3 * ANGSTROM3_TO_M3,
                });
                setUcMsResult(ucRes);
            }

            const jMev = Number(jMevText);
            const dMev = Number(dMevText);
            const kuMev = Number(kuMevText);
            const muS = Number(muSBohrText);
            const aAng = Number(aAngText);
            const tzAng = Number(tzAngText);

            if (Number.isFinite(jMev) && Number.isFinite(muS) && Number.isFinite(aAng)) {
                const atRes = await runAtomisticToContinuumAsync({
                    lattice,
                    convention,
                    J_J: jMev * MEV_TO_JOULE,
                    d_J: Number.isFinite(dMev) ? dMev * MEV_TO_JOULE : 0,
                    k_u_J: Number.isFinite(kuMev) ? kuMev * MEV_TO_JOULE : 0,
                    mu_s_bohr: muS,
                    a: aAng * ANGSTROM_TO_M,
                    ...(Number.isFinite(tzAng) && tzAng > 0 ? { t_z: tzAng * ANGSTROM_TO_M } : {}),
                    honeycombLengthMode: honeycombMode,
                });
                setAtomOut(atRes);
            }
        } finally {
            setMultiBusy(false);
        }
    };

    const bExtVal = store.fields.B_ext.siValue.value ?? 0;
    const tempVal = store.fields.T.siValue.value ?? 300;
    const fieldGridClass = isWide
        ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5'
        : 'grid grid-cols-1 sm:grid-cols-2 gap-2';

    return (
        <>
            {/* Compact Worksheet Quick-Expand Strip */}
            <div class="flex flex-wrap items-center justify-between gap-2 pb-0.5">
                <span class="text-xs text-text-muted">
                    <Bi
                        en="Open individual specialized worksheets below (Split B physics chunks load only on Evaluate)."
                        zh="按需展开下方专项物理工作单（Split B 算法包仅在点击计算时异步加载）。"
                    />
                </span>
                <div class="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => {
                            setOpen41(true);
                            setOpen42(true);
                            setOpen43(true);
                            setOpen44(true);
                        }}
                        class="font-mono text-xs px-2 py-0.5 border border-border rounded bg-background text-text-muted hover:border-accent hover:text-accent cursor-pointer"
                    >
                        <Bi en="Open All 4" zh="展开全部 4 组" />
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setOpen41(false);
                            setOpen42(false);
                            setOpen43(false);
                            setOpen44(false);
                        }}
                        class="font-mono text-xs px-2 py-0.5 border border-border rounded bg-background text-text-muted hover:border-accent hover:text-accent cursor-pointer"
                    >
                        <Bi en="Collapse 4" zh="收起 4 组" />
                    </button>
                </div>
            </div>

            {/* Cell 4.1: FMR Dynamics & Sinc-FFT Window Diagnostics */}
            <NotebookCell
                cellTag="In/Out 4.1"
                titleEn="Kittel FMR Dispersion, Linewidth & Sinc-Pulse FFT Spectral Diagnostics"
                titleZh="Kittel 铁磁共振、吉尔伯特线宽与 Sinc 脉冲 FFT 采样窗口诊断"
                equationAscii="f_OOP = (gamma / 2pi)*(B_ext + B_Keff) | f_Nyq = 1 / (2*dt_sample)"
                collapsible={true}
                isOpen={effectiveOpen41}
                onToggle={() => setOpen41((v) => !v)}
                collapsedSummary={
                    dynOut?.f_FMR_OOP.value !== null && dynOut?.f_FMR_OOP.value !== undefined
                        ? `f_OOP = ${formatScalarValue(dynOut.f_FMR_OOP.value * 1e-9, 4)} GHz`
                        : `B_ext = ${formatScalarValue(bExtVal * 1e3, 3)} mT | f_max = ${formatScalarValue((store.fields.f_max.siValue.value ?? 0) * 1e-9, 3)} GHz`
                }
                headerExtra={
                    <div class="flex items-center gap-1.5 flex-wrap">
                        {(['OOP', 'IP'] as const).map((geom) => (
                            <button
                                key={geom}
                                type="button"
                                onClick={() => setFmrGeometry(geom)}
                                class={`text-xs font-mono px-2 py-0.5 rounded border cursor-pointer ${
                                    fmrGeometry === geom
                                        ? 'bg-accent text-background border-accent font-semibold'
                                        : 'bg-background text-foreground border-border'
                                }`}
                            >
                                {geom}
                            </button>
                        ))}
                        <button
                            type="button"
                            disabled={dynBusy}
                            onClick={() => void handleRunDynamics()}
                            class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer`}
                        >
                            {dynBusy ? (
                                <Bi en="Evaluating..." zh="计算中..." />
                            ) : (
                                <Bi en="Evaluate Dynamics" zh="计算动力学与 FFT" />
                            )}
                        </button>
                    </div>
                }
            >
                <div class={fieldGridClass}>
                    <NotebookFieldInput field={store.fields.B_ext} store={store} />
                    <NotebookFieldInput field={store.fields.Delta_B0} store={store} />
                    <NotebookFieldInput field={store.fields.B_rf} store={store} />
                    <NotebookFieldInput field={store.fields.f_max} store={store} />
                    <NotebookFieldInput field={store.fields.dt_sample} store={store} />
                    <NotebookFieldInput field={store.fields.T_total} store={store} />
                    <NotebookFieldInput field={store.fields.t_0} store={store} />
                </div>

                {(dynOut || fftOut) && (
                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-2.5 pt-2 border-t border-border">
                        {dynOut && (
                            <div class="border border-border rounded p-2.5 min-w-0">
                                <DerivedQuantityRow
                                    symbol="f_OOP"
                                    labelEn="OOP Saturated Kittel Frequency"
                                    labelZh="垂直饱和 Kittel 共振频率"
                                    formula="(gamma_LL / 2pi) * (B_ext + B_Keff)"
                                    quantity={dynOut.f_FMR_OOP}
                                    siUnit="Hz"
                                    engUnit="GHz"
                                    preferEngineering={preferEng}
                                />
                                <DerivedQuantityRow
                                    symbol="f_IP"
                                    labelEn="In-Plane Kittel Frequency"
                                    labelZh="面内饱和 Kittel 共振频率"
                                    formula="(gamma_LL / 2pi) * sqrt(B_ext * (B_ext - B_Keff))"
                                    quantity={dynOut.f_FMR_IP}
                                    siUnit="Hz"
                                    engUnit="GHz"
                                    preferEngineering={preferEng}
                                />
                                <DerivedQuantityRow
                                    symbol="dB_FWHM"
                                    labelEn="Lorentzian FMR Linewidth (FWHM)"
                                    labelZh="洛伦兹铁磁共振半高全宽"
                                    formula="Delta_B0 + (4*pi*alpha*f) / gamma_LL"
                                    quantity={dynOut.Delta_B_FWHM}
                                    siUnit="T"
                                    engUnit="mT"
                                    preferEngineering={preferEng}
                                />
                                <DerivedQuantityRow
                                    symbol="tau_rel"
                                    labelEn="Gilbert Relaxation Time"
                                    labelZh="Gilbert 进动弛豫时间"
                                    formula="1 / (alpha * gamma_LL * B_ref)"
                                    quantity={dynOut.tau_rel}
                                    siUnit="s"
                                    engUnit="ps"
                                    preferEngineering={preferEng}
                                />
                                <DerivedQuantityRow
                                    symbol="D_sw"
                                    labelEn="Spin-Wave Exchange Stiffness"
                                    labelZh="自旋波色散刚度系数"
                                    formula="hbar * 2 * gamma_LL * A_ex / M_s"
                                    quantity={dynOut.D_sw_meV_A2}
                                    siUnit="meV*A^2"
                                />
                                <DerivedQuantityRow
                                    symbol="mu_DW"
                                    labelEn="Steady-State 1D Walker Wall Mobility"
                                    labelZh="稳态一维畴壁迁移率"
                                    formula="gamma_LL * Delta_eff / alpha"
                                    quantity={dynOut.mu_DW}
                                    siUnit="m/(s*T)"
                                />
                            </div>
                        )}

                        {fftOut && (
                            <div class="border border-border rounded p-2.5 space-y-2 min-w-0">
                                <DerivedQuantityRow
                                    symbol="f_Nyq"
                                    labelEn="Nyquist Folding Frequency"
                                    labelZh="奈奎斯特折叠截止频率"
                                    formula="1 / (2 * dt_sample)"
                                    quantity={fftOut.f_Nyquist}
                                    siUnit="Hz"
                                    engUnit="GHz"
                                    preferEngineering={preferEng}
                                />
                                <DerivedQuantityRow
                                    symbol="df_res"
                                    labelEn="Discrete FFT Frequency Resolution"
                                    labelZh="FFT 频率谱分辨率步长"
                                    formula="1 / T_total"
                                    quantity={fftOut.df_res}
                                    siUnit="Hz"
                                    engUnit="GHz"
                                    preferEngineering={preferEng}
                                />
                                <DerivedQuantityRow
                                    symbol="N_samp"
                                    labelEn="Ring-Down Time-Series Samples"
                                    labelZh="时域采样帧总数"
                                    formula="floor(T_total / dt_sample)"
                                    quantity={fftOut.N_samples}
                                />
                                <div class="flex flex-wrap gap-1.5 pt-1">
                                    <StatusBadge
                                        tone={fftOut.aliasingWarning ? 'fail' : 'pass'}
                                        prefix="NYQUIST"
                                        en={fftOut.aliasingWarning ? 'Aliasing Risk' : 'No Aliasing'}
                                        zh={fftOut.aliasingWarning ? '混叠风险' : '无混叠'}
                                    />
                                    <StatusBadge
                                        tone={fftOut.linearRegimeWarning ? 'warn' : 'pass'}
                                        prefix="LINEAR"
                                        en={
                                            fftOut.linearRegimeWarning
                                                ? 'Nonlinear B_rf'
                                                : 'Linear Regime'
                                        }
                                        zh={
                                            fftOut.linearRegimeWarning
                                                ? '非线性强激励'
                                                : '线性微扰区'
                                        }
                                    />
                                    <StatusBadge
                                        tone={fftOut.sincTruncationWarning ? 'warn' : 'pass'}
                                        prefix="LOBE"
                                        en={
                                            fftOut.sincTruncationWarning
                                                ? 't_0 Truncated'
                                                : 'Smooth Sinc t_0'
                                        }
                                        zh={
                                            fftOut.sincTruncationWarning
                                                ? 't_0 主瓣截断'
                                                : 'Sinc 延迟充足'
                                        }
                                    />
                                </div>
                                {fftOut.warnings.length > 0 && (
                                    <ul class="text-xs font-mono text-text-muted m-0 pl-4 space-y-1">
                                        {fftOut.warnings.map((w, idx) => (
                                            <li key={idx} class="m-0 break-words">
                                                {w}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        )}
                    </div>
                )}
            </NotebookCell>

            {/* Cell 4.2: Spintronics (Interfacial SOT & Bulk Zhang-Li STT) */}
            <NotebookCell
                cellTag="In/Out 4.2"
                titleEn="Spintronics: Interfacial Spin-Orbit Torque (SOT) & Bulk Zhang-Li STT"
                titleZh="自旋电子学：界面自旋轨道力矩 (SOT) 与体相 Zhang-Li 自旋转移力矩"
                equationAscii="B_DL = (hbar * theta_SH * J) / (2 * e * M_s * t_FM)"
                collapsible={true}
                isOpen={effectiveOpen42}
                onToggle={() => setOpen42((v) => !v)}
                collapsedSummary={`SOT:${store.enableSot.value ? 'ON' : 'off'} | Zhang-Li:${store.enableZhangLi.value ? 'ON' : 'off'} | J = ${formatScalarValue(store.fields.J.siValue.value, 3)} A/m^2`}
                headerExtra={
                    <div class="flex items-center gap-2 flex-wrap">
                        <label class="text-xs inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                            <input
                                type="checkbox"
                                checked={store.enableSot.value}
                                onChange={(e) => {
                                    store.enableSot.value = (
                                        e.currentTarget as HTMLInputElement
                                    ).checked;
                                }}
                            />
                            <Bi en="SOT in .mx3" zh=".mx3 启用 SOT" />
                        </label>
                        <label class="text-xs inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                            <input
                                type="checkbox"
                                checked={store.enableZhangLi.value}
                                onChange={(e) => {
                                    store.enableZhangLi.value = (
                                        e.currentTarget as HTMLInputElement
                                    ).checked;
                                }}
                            />
                            <Bi en="Zhang-Li in .mx3" zh=".mx3 启用 Zhang-Li" />
                        </label>
                        <button
                            type="button"
                            disabled={spinBusy}
                            onClick={() => void handleRunSpintronics()}
                            class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer`}
                        >
                            {spinBusy ? (
                                <Bi en="Evaluating..." zh="计算中..." />
                            ) : (
                                <Bi en="Evaluate Torques" zh="计算力矩" />
                            )}
                        </button>
                    </div>
                }
            >
                {sotWarning.triggered && sotWarning.message && (
                    <div class="border-2 border-foreground rounded p-2.5 text-xs bg-background break-words">
                        <span class="font-mono font-bold mr-1.5">[SOT THICKNESS MISMATCH]</span>
                        <Bi text={sotWarning.message} />
                    </div>
                )}

                {zlGWarning.severity !== 'none' && zlGWarning.message && (
                    <div
                        class={`${
                            zlGWarning.triggered
                                ? 'border-2 border-foreground'
                                : 'border border-dashed border-foreground'
                        } rounded p-2.5 text-xs bg-background break-words`}
                    >
                        <span class="font-mono font-bold mr-1.5">[MUMAX3 g=2 ZHANG-LI GUARD]</span>
                        <Bi text={zlGWarning.message} />
                    </div>
                )}

                <div class={fieldGridClass}>
                    <NotebookFieldInput field={store.fields.J} store={store} />
                    <NotebookFieldInput field={store.fields.theta_SH} store={store} />
                    <NotebookFieldInput field={store.fields.eta_FL} store={store} />
                    <NotebookFieldInput field={store.fields.t_FM} store={store} />
                    <NotebookFieldInput field={store.fields.Pol} store={store} />
                    <NotebookFieldInput field={store.fields.xi} store={store} />
                </div>

                {(sotOut || zlOut || conflictOut) && (
                    <div class="space-y-2.5 pt-2 border-t border-border">
                        {conflictOut?.hasConflict && conflictOut.warning && (
                            <div class="border border-dashed border-foreground rounded p-2.5 text-xs font-mono break-words">
                                [REGISTER CONFLICT NOTE] {conflictOut.warning}{' '}
                                <Bi
                                    en="(Note: .mx3 exporter automatically decouples SOT via AddFieldTerm custom-field when both SOT and Zhang-Li are checked.)"
                                    zh="（注：同时勾选 SOT 与 Zhang-Li 时，.mx3 导出器将自动通过 AddFieldTerm 自定义场解耦，避免寄存器冲突。）"
                                />
                            </div>
                        )}
                        <div class="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                            {sotOut && (
                                <div class="border border-border rounded p-2.5 min-w-0">
                                    <DerivedQuantityRow
                                        symbol="B_DL"
                                        labelEn="Damping-Like Effective Field"
                                        labelZh="类阻尼有效自旋轨道场"
                                        formula="(hbar * theta_SH * J) / (2 * e * M_s * t_FM)"
                                        quantity={sotOut.B_DL}
                                        siUnit="T"
                                        engUnit="mT"
                                        preferEngineering={preferEng}
                                    />
                                    <DerivedQuantityRow
                                        symbol="B_FL"
                                        labelEn="Field-Like Effective Field"
                                        labelZh="类场有效自旋轨道场"
                                        formula="eta_FL * B_DL"
                                        quantity={sotOut.B_FL}
                                        siUnit="T"
                                        engUnit="mT"
                                        preferEngineering={preferEng}
                                    />
                                    <DerivedQuantityRow
                                        symbol="Eps'"
                                        labelEn="MuMax3 Slonczewski EpsilonPrime"
                                        labelZh="MuMax3 Slonczewski EpsilonPrime 映射"
                                        formula="0.5 * theta_SH * eta_FL"
                                        quantity={sotOut.slonczewskiMapping.EpsilonPrime}
                                    />
                                </div>
                            )}
                            {zlOut && (
                                <div class="border border-border rounded p-2.5 min-w-0">
                                    <DerivedQuantityRow
                                        symbol="u_LLG"
                                        labelEn="Physical Spin-Drift Velocity (Active g)"
                                        labelZh="物理自旋漂移速度（按当前 g 计算）"
                                        formula="(g * mu_B * Pol * J) / (2 * e * M_s)"
                                        quantity={zlOut.u_LLG}
                                        siUnit="m/s"
                                    />
                                    <DerivedQuantityRow
                                        symbol="u_mx3"
                                        labelEn="MuMax3 Kernel Drift Velocity (g = 2)"
                                        labelZh="MuMax3 内核漂移速度（硬编码 g = 2）"
                                        formula="(mu_B * Pol * J) / (e * M_s * (1 + xi^2))"
                                        quantity={zlOut.u_mx3}
                                        siUnit="m/s"
                                    />
                                    <DerivedQuantityRow
                                        symbol="xi/alpha"
                                        labelEn="Non-Adiabaticity to Damping Ratio"
                                        labelZh="非绝热因子与阻尼比值"
                                        formula="xi / alpha (= 1: intrinsic Galilean limit)"
                                        quantity={zlOut.xi_over_alpha}
                                    />
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </NotebookCell>

            {/* Cell 4.3: Thermal Fluctuations, Callen-Callen, Surface Anisotropy & Local Defects */}
            <NotebookCell
                cellTag="In/Out 4.3"
                titleEn="Thermal Brown Noise, Callen-Callen Scaling, Surface K_s & Pinning Defects"
                titleZh="热涨落随机场、Callen-Callen 温度幂律、表面各向异性与局域缺陷钉扎"
                equationAscii="B_th,rms = sqrt(2*alpha*k_B*T / (gamma*M_s*V_cell*dt)) | K(m) = K_0 * m^p_K"
                collapsible={true}
                isOpen={effectiveOpen43}
                onToggle={() => setOpen43((v) => !v)}
                collapsedSummary={`T = ${formatScalarValue(tempVal, 4)} K | m(T) = ${formatScalarValue(store.fields.callen_m.siValue.value, 3)}`}
                headerExtra={
                    <button
                        type="button"
                        disabled={thermBusy}
                        onClick={() => void handleRunThermal()}
                        class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer`}
                    >
                        {thermBusy ? (
                            <Bi en="Evaluating..." zh="计算中..." />
                        ) : (
                            <Bi en="Evaluate Thermal & Defects" zh="计算热涨落与缺陷" />
                        )}
                    </button>
                }
            >
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <NotebookFieldInput field={store.fields.T} store={store} />
                    <NotebookFieldInput field={store.fields.dt} store={store} />
                    <NotebookFieldInput field={store.fields.callen_m} store={store} />
                </div>

                {/* Spacious 4-Col in Standard (~148px inner width), 7-Col only in Wide */}
                <div
                    class={`${
                        isWide
                            ? 'grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7'
                            : 'grid grid-cols-2 sm:grid-cols-4'
                    } gap-2 pt-1`}
                >
                    <label class="text-xs space-y-1 min-w-0">
                        <span class="font-mono block text-text-muted">p_A (A ~ m^pA)</span>
                        <input
                            type="text"
                            inputMode="decimal"
                            value={pAText}
                            onInput={(e) => setPAText((e.currentTarget as HTMLInputElement).value)}
                            class="w-full font-mono tabular-nums text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                        />
                    </label>
                    <label class="text-xs space-y-1 min-w-0">
                        <span class="font-mono block text-text-muted">p_K (K ~ m^pK)</span>
                        <input
                            type="text"
                            inputMode="decimal"
                            value={pKText}
                            onInput={(e) => setPKText((e.currentTarget as HTMLInputElement).value)}
                            class="w-full font-mono tabular-nums text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                        />
                    </label>
                    <label class="text-xs space-y-1 min-w-0">
                        <span class="font-mono block text-text-muted">p_D (D ~ m^pD)</span>
                        <input
                            type="text"
                            inputMode="decimal"
                            value={pDText}
                            onInput={(e) => setPDText((e.currentTarget as HTMLInputElement).value)}
                            class="w-full font-mono tabular-nums text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                        />
                    </label>
                    <label class="text-xs space-y-1 min-w-0">
                        <span class="font-mono block text-text-muted">
                            <Bi en="n_surf (1 or 2)" zh="界面数 n_surf" />
                        </span>
                        <select
                            value={String(nSurf)}
                            onChange={(e) =>
                                setNSurf(
                                    Number((e.currentTarget as HTMLSelectElement).value) === 2
                                        ? 2
                                        : 1,
                                )
                            }
                            class="w-full max-w-full min-w-0 font-mono text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                        >
                            <option value="1">
                                {locale === 'zh-CN' ? '1 个界面' : '1 interface'}
                            </option>
                            <option value="2">
                                {locale === 'zh-CN' ? '2 个界面' : '2 interfaces'}
                            </option>
                        </select>
                    </label>
                    <label class="text-xs space-y-1 min-w-0">
                        <span class="font-mono block text-text-muted">beta_K (K_loc/K)</span>
                        <input
                            type="text"
                            inputMode="decimal"
                            value={betaKText}
                            onInput={(e) =>
                                setBetaKText((e.currentTarget as HTMLInputElement).value)
                            }
                            class="w-full font-mono tabular-nums text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                        />
                    </label>
                    <label class="text-xs space-y-1 min-w-0">
                        <span class="font-mono block text-text-muted">beta_D (D_loc/D)</span>
                        <input
                            type="text"
                            inputMode="decimal"
                            value={betaDText}
                            onInput={(e) =>
                                setBetaDText((e.currentTarget as HTMLInputElement).value)
                            }
                            class="w-full font-mono tabular-nums text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                        />
                    </label>
                    <label class="text-xs space-y-1 min-w-0">
                        <span class="font-mono block text-text-muted">scale_A (A_loc/A)</span>
                        <input
                            type="text"
                            inputMode="decimal"
                            value={scaleAText}
                            onInput={(e) =>
                                setScaleAText((e.currentTarget as HTMLInputElement).value)
                            }
                            class="w-full font-mono tabular-nums text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                        />
                    </label>
                </div>

                {(thermalOut || callenOut || surfOut || defectOut) && (
                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-2.5 pt-2 border-t border-border">
                        {thermalOut && (
                            <div class="border border-border rounded p-2.5 space-y-1 min-w-0">
                                <DerivedQuantityRow
                                    symbol="E_th"
                                    labelEn="Thermal Energy Quantum k_B * T"
                                    labelZh="热涨落特征能量 k_B * T"
                                    formula="k_B * T"
                                    quantity={thermalOut.E_th_meV}
                                    siUnit="meV"
                                />
                                <DerivedQuantityRow
                                    symbol="B_th,rms"
                                    labelEn="Brown Stochastic RMS Thermal Field"
                                    labelZh="Brown 随机热涨落均方根场"
                                    formula="sqrt(2*alpha*k_B*T / (gamma*M_s*V_cell*dt))"
                                    quantity={thermalOut.B_th_rms}
                                    siUnit="T"
                                    engUnit="mT"
                                    preferEngineering={preferEng}
                                />
                                <DerivedQuantityRow
                                    symbol="Delta_th"
                                    labelEn="Cell Thermal Stability Factor"
                                    labelZh="单格点热稳定因子"
                                    formula="K_eff * V_cell / (k_B * T)"
                                    quantity={thermalOut.Delta_th}
                                />
                                <div class="text-[11px] font-mono text-text-muted pt-1 break-words">
                                    {thermalOut.solverNote}
                                </div>
                            </div>
                        )}

                        <div class="border border-border rounded p-2.5 space-y-1 min-w-0">
                            {callenOut?.valid && (
                                <>
                                    <DerivedQuantityRow
                                        symbol="K_eff(m)"
                                        labelEn="Callen-Callen Scaled K_eff(T)"
                                        labelZh="Callen-Callen 温度标度后 K_eff(T)"
                                        formula="K_u1(0)*m^pK - dN*K_d(0)*m^2"
                                        quantity={callenOut.statics.K_eff}
                                        siUnit="J/m^3"
                                        engUnit="kJ/m^3"
                                        preferEngineering={preferEng}
                                    />
                                    <DerivedQuantityRow
                                        symbol="kappa(m)"
                                        labelEn="Scaled Chiral Stability kappa(T)"
                                        labelZh="温度标度后手性稳定度 kappa(T)"
                                        formula="|D(m)| / D_c(m)"
                                        quantity={callenOut.statics.kappa}
                                    />
                                </>
                            )}
                            {surfOut?.valid && (
                                <DerivedQuantityRow
                                    symbol="t_SRT"
                                    labelEn="Critical Spin-Reorientation Thickness"
                                    labelZh="自旋重取向临界膜厚 t_SRT"
                                    formula="n_surf * K_s / (K_d - K_v)"
                                    quantity={surfOut.t_SRT}
                                    siUnit="m"
                                    engUnit="nm"
                                    preferEngineering={preferEng}
                                />
                            )}
                            {defectOut?.valid && (
                                <>
                                    <DerivedQuantityRow
                                        symbol="d_sigma"
                                        labelEn="Defect Domain-Wall Pinning Step"
                                        labelZh="局域缺陷畴壁钉扎能阶"
                                        formula="sigma_DW,loc - sigma_DW,base"
                                        quantity={defectOut.Delta_sigma_DW}
                                        siUnit="J/m^2"
                                        engUnit="mJ/m^2"
                                        preferEngineering={preferEng}
                                    />
                                    <DerivedQuantityRow
                                        symbol="d_crit"
                                        labelEn="2-Wall Nucleation Critical Defect Width"
                                        labelZh="双畴壁成核临界缺陷尺寸"
                                        formula="2 * pi * sqrt(A_loc / K_eff,loc)"
                                        quantity={defectOut.d_crit_2dw}
                                        siUnit="m"
                                        engUnit="nm"
                                        preferEngineering={preferEng}
                                    />
                                </>
                            )}
                        </div>
                    </div>
                )}
            </NotebookCell>

            {/* Cell 4.4: Multiscale Atomistic-to-Continuum & Unit-Cell Bridge */}
            <NotebookCell
                cellTag="In/Out 4.4"
                titleEn="Multiscale Bridge: DFT / Heisenberg Spin Hamiltonian to Continuum Fields"
                titleZh="跨尺度桥接：DFT / 海森堡原子自旋哈密顿量至连续介质微磁参数"
                equationAscii="H = -c_conv * sum J s_i.s_j | half-sum (VAMPIRE/Spirit) vs double-sum (2x)"
                collapsible={true}
                isOpen={open44}
                onToggle={() => setOpen44((v) => !v)}
                collapsedSummary={`${lattice} (${convention}) | J = ${jMevText} meV, d = ${dMevText} meV`}
                headerExtra={
                    <button
                        type="button"
                        disabled={multiBusy}
                        onClick={() => void handleRunMultiscale()}
                        class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer`}
                    >
                        {multiBusy ? (
                            <Bi en="Mapping..." zh="转换中..." />
                        ) : (
                            <Bi en="Convert Atomistic" zh="执行跨尺度转换" />
                        )}
                    </button>
                }
            >
                <div
                    class={`${
                        isWide ? 'grid grid-cols-1 lg:grid-cols-2 gap-4' : 'space-y-3'
                    } min-w-0`}
                >
                    <div class="space-y-2.5 min-w-0">
                        <div class="border border-border rounded p-2.5 space-y-2">
                            <div class="text-xs font-bold">
                                <Bi
                                    en="1. Crystallographic Unit-Cell Magnetization"
                                    zh="1. 晶体单胞磁化强度 (Z_fu, mu_fu, V_uc)"
                                />
                            </div>
                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <label class="text-xs space-y-1 min-w-0">
                                    <span class="font-mono block text-text-muted">Z_fu</span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={ucZText}
                                        onInput={(e) =>
                                            setUcZText((e.currentTarget as HTMLInputElement).value)
                                        }
                                        class="w-full font-mono tabular-nums text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                                    />
                                </label>
                                <label class="text-xs space-y-1 min-w-0">
                                    <span class="font-mono block text-text-muted">
                                        mu_fu [mu_B]
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={ucMuFuText}
                                        onInput={(e) =>
                                            setUcMuFuText(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        class="w-full font-mono tabular-nums text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                                    />
                                </label>
                                <label class="text-xs space-y-1 min-w-0">
                                    <span class="font-mono block text-text-muted">V_uc [A^3]</span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={ucVolA3Text}
                                        onInput={(e) =>
                                            setUcVolA3Text(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        class="w-full font-mono tabular-nums text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                                    />
                                </label>
                            </div>
                        </div>

                        <div class="border border-border rounded p-2.5 space-y-2">
                            <div class="text-xs font-bold">
                                <Bi
                                    en="2. Nearest-Neighbor Heisenberg & DMI Lattice Mapping"
                                    zh="2. 最近邻海森堡交换与 DMI 晶格连续化映射"
                                />
                            </div>
                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <label class="text-xs space-y-1 min-w-0">
                                    <span class="font-mono block text-text-muted">
                                        <Bi en="Lattice" zh="晶格类型" />
                                    </span>
                                    <select
                                        value={lattice}
                                        onChange={(e) =>
                                            setLattice(
                                                (e.currentTarget as HTMLSelectElement)
                                                    .value as LatticeType,
                                            )
                                        }
                                        class="w-full max-w-full min-w-0 font-mono text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                                    >
                                        <option value="honeycomb">
                                            {locale === 'zh-CN' ? '二维蜂窝 (Honeycomb)' : '2D Honeycomb'}
                                        </option>
                                        <option value="triangular">
                                            {locale === 'zh-CN' ? '二维三角 (Triangular)' : '2D Triangular'}
                                        </option>
                                        <option value="square">
                                            {locale === 'zh-CN' ? '二维正方 (Square)' : '2D Square'}
                                        </option>
                                        <option value="cubic">
                                            {locale === 'zh-CN' ? '三维简立方 (Cubic)' : '3D Simple Cubic'}
                                        </option>
                                    </select>
                                </label>
                                <label class="text-xs space-y-1 min-w-0">
                                    <span class="font-mono block text-text-muted">
                                        <Bi en="Summation" zh="求和约定" />
                                    </span>
                                    <select
                                        value={convention}
                                        onChange={(e) =>
                                            setConvention(
                                                (e.currentTarget as HTMLSelectElement)
                                                    .value as AtomisticConvention,
                                            )
                                        }
                                        class="w-full max-w-full min-w-0 font-mono text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                                    >
                                        <option value="half-sum">1/2 sum_(i!=j) (VAMPIRE)</option>
                                        <option value="unique-bond">
                                            sum_(&lt;ij&gt;) (Unique bond)
                                        </option>
                                        <option value="double-sum">sum_(i!=j) (2x LKAG)</option>
                                    </select>
                                </label>
                                {lattice === 'honeycomb' && (
                                    <label class="text-xs space-y-1 min-w-0">
                                        <span class="font-mono block text-text-muted">
                                            <Bi en="Length a" zh="长度定义 a" />
                                        </span>
                                        <select
                                            value={honeycombMode}
                                            onChange={(e) =>
                                                setHoneycombMode(
                                                    (e.currentTarget as HTMLSelectElement)
                                                        .value as HoneycombLengthMode,
                                                )
                                            }
                                            class="w-full max-w-full min-w-0 font-mono text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                                        >
                                            <option value="bond">NN bond r_nn</option>
                                            <option value="lattice">Bravais a_lat</option>
                                        </select>
                                    </label>
                                )}
                            </div>
                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <label class="text-xs space-y-1 min-w-0">
                                    <span class="font-mono block text-text-muted">J [meV]</span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={jMevText}
                                        onInput={(e) =>
                                            setJMevText((e.currentTarget as HTMLInputElement).value)
                                        }
                                        class="w-full font-mono tabular-nums text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                                    />
                                </label>
                                <label class="text-xs space-y-1 min-w-0">
                                    <span class="font-mono block text-text-muted">d_DMI [meV]</span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={dMevText}
                                        onInput={(e) =>
                                            setDMevText((e.currentTarget as HTMLInputElement).value)
                                        }
                                        class="w-full font-mono tabular-nums text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                                    />
                                </label>
                                <label class="text-xs space-y-1 min-w-0">
                                    <span class="font-mono block text-text-muted">
                                        k_u/site [meV]
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={kuMevText}
                                        onInput={(e) =>
                                            setKuMevText(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        class="w-full font-mono tabular-nums text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                                    />
                                </label>
                                <label class="text-xs space-y-1 min-w-0">
                                    <span class="font-mono block text-text-muted">
                                        mu_s [mu_B]
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={muSBohrText}
                                        onInput={(e) =>
                                            setMuSBohrText(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        class="w-full font-mono tabular-nums text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                                    />
                                </label>
                                <label class="text-xs space-y-1 min-w-0">
                                    <span class="font-mono block text-text-muted">a [A]</span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={aAngText}
                                        onInput={(e) =>
                                            setAAngText((e.currentTarget as HTMLInputElement).value)
                                        }
                                        class="w-full font-mono tabular-nums text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                                    />
                                </label>
                                {lattice !== 'cubic' && (
                                    <label class="text-xs space-y-1 min-w-0">
                                        <span class="font-mono block text-text-muted">
                                            t_z [A]
                                        </span>
                                        <input
                                            type="text"
                                            inputMode="decimal"
                                            value={tzAngText}
                                            onInput={(e) =>
                                                setTzAngText(
                                                    (e.currentTarget as HTMLInputElement).value,
                                                )
                                            }
                                            class="w-full font-mono tabular-nums text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                                        />
                                    </label>
                                )}
                            </div>
                        </div>
                    </div>

                    <div class="border border-border rounded p-2.5 bg-background space-y-2 min-w-0">
                        {ucMsResult === null && atomOut === null ? (
                            <div class="text-xs text-text-muted">
                                <Bi
                                    en="Click Convert Atomistic to map crystallographic moments and DFT pair-exchange constants into continuum M_s, A_ex, K_u1, and D."
                                    zh="点击“执行跨尺度转换”，将晶体学单胞磁矩与 DFT 原子对交换常数精确映射为连续介质 M_s、A_ex、K_u1 与 D。"
                                />
                            </div>
                        ) : (
                            <div class="space-y-2 min-w-0">
                                {ucMsResult && (
                                    <div class="border-b border-border pb-2">
                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                            <span class="text-xs font-bold">
                                                <Bi
                                                    en="Unit-Cell Continuum M_s"
                                                    zh="晶体单胞推导 M_s"
                                                />
                                            </span>
                                            {ucMsResult.status === 'ok' &&
                                                ucMsResult.value !== null &&
                                                ucMsResult.value > 0 && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            store.fields.M_s.setSiValue(
                                                                ucMsResult.value,
                                                            )
                                                        }
                                                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                                                    >
                                                        <Bi en="Apply M_s" zh="填入 M_s" />
                                                    </button>
                                                )}
                                        </div>
                                        <DerivedQuantityRow
                                            symbol="M_s,uc"
                                            labelEn="Unit-Cell Magnetization"
                                            labelZh="单胞体积磁化强度"
                                            formula="(Z_fu * mu_fu * mu_B) / V_uc"
                                            quantity={ucMsResult}
                                            siUnit="A/m"
                                            engUnit="kA/m"
                                            preferEngineering={preferEng}
                                        />
                                    </div>
                                )}

                                {atomOut?.valid && (
                                    <div class="space-y-1">
                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                            <code class="text-[11px] text-text-muted break-words">
                                                {atomOut.hamiltonianEquation} (z ={' '}
                                                {atomOut.coordinationNumber}, mult ={' '}
                                                {atomOut.bondMultiplicity}x)
                                            </code>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (
                                                        atomOut.M_s.status === 'ok' &&
                                                        atomOut.M_s.value &&
                                                        atomOut.M_s.value > 0
                                                    ) {
                                                        store.fields.M_s.setSiValue(
                                                            atomOut.M_s.value,
                                                        );
                                                    }
                                                    if (
                                                        atomOut.A_ex.status === 'ok' &&
                                                        atomOut.A_ex.value &&
                                                        atomOut.A_ex.value > 0
                                                    ) {
                                                        store.fields.A_ex.setSiValue(
                                                            atomOut.A_ex.value,
                                                        );
                                                    }
                                                    if (
                                                        atomOut.K_u1.status === 'ok' &&
                                                        atomOut.K_u1.value !== null
                                                    ) {
                                                        store.fields.K_u1.setSiValue(
                                                            atomOut.K_u1.value,
                                                        );
                                                    }
                                                    if (
                                                        atomOut.D.status === 'ok' &&
                                                        atomOut.D.value !== null
                                                    ) {
                                                        store.fields.D_ind.setSiValue(
                                                            atomOut.D.value,
                                                        );
                                                    }
                                                }}
                                                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer`}
                                            >
                                                <Bi
                                                    en="Apply Continuum Tuple"
                                                    zh="填入连续介质四元组"
                                                />
                                            </button>
                                        </div>
                                        <DerivedQuantityRow
                                            symbol="M_s"
                                            labelEn="Lattice Magnetization"
                                            labelZh="晶格连续化饱和磁化强度"
                                            formula="mu_s * mu_B / V_site"
                                            quantity={atomOut.M_s}
                                            siUnit="A/m"
                                            engUnit="kA/m"
                                            preferEngineering={preferEng}
                                        />
                                        <DerivedQuantityRow
                                            symbol="A_ex"
                                            labelEn="Continuum Exchange Stiffness"
                                            labelZh="连续介质交换刚度"
                                            formula={`r_nn = ${formatScalarValue((atomOut.r_nn.value ?? 0) * 1e10, 4)} A`}
                                            quantity={atomOut.A_ex}
                                            siUnit="J/m"
                                            engUnit="pJ/m"
                                            preferEngineering={preferEng}
                                        />
                                        <DerivedQuantityRow
                                            symbol="K_u1"
                                            labelEn="Continuum Uniaxial Anisotropy"
                                            labelZh="连续介质单轴各向异性能"
                                            formula="k_u / V_site"
                                            quantity={atomOut.K_u1}
                                            siUnit="J/m^3"
                                            engUnit="kJ/m^3"
                                            preferEngineering={preferEng}
                                        />
                                        <DerivedQuantityRow
                                            symbol="D"
                                            labelEn="Continuum DMI Constant"
                                            labelZh="连续介质 DMI 常数"
                                            formula="Lattice Lifshitz gradient limit"
                                            quantity={atomOut.D}
                                            siUnit="J/m^2"
                                            engUnit="mJ/m^2"
                                            preferEngineering={preferEng}
                                        />
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </NotebookCell>
        </>
    );
}
