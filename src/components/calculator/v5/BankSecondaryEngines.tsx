import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    biCopy,
    checkSpintronicsConflictAsync,
    formatDisplayNumber,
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
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import type {
    AtomisticConvention,
    AtomisticOutput,
    CallenCallenOutput,
    CoreStaticInput,
    DynamicsOutput,
    FftWindowOutput,
    FmrGeometry,
    GammaConfig,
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
    ConsoleBadge,
    ReadoutRow,
    ReadoutTableHead,
    RegisterInputRow,
    RegisterTableHead,
    type ConsoleDisclosureMode,
} from './consoleShared.tsx';

const MEV_TO_J = 1.602176634e-22;
const ANGSTROM_TO_M = 1e-10;
const ANGSTROM3_TO_M3 = 1e-30;

export interface BankSecondaryEnginesProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: ConsoleDisclosureMode;
}

function resolveActiveGammaConfig(store: CalculatorStore): GammaConfig | undefined {
    const mode = store.gammaMode.value;
    if (mode === 'g-factor') {
        const gVal = store.fields.g_factor.siValue.value;
        if (gVal !== null && gVal > 0) {
            return { mode: 'g-factor', g: gVal };
        }
        if (store.confirmedFallbackGamma.value !== null) {
            return { mode: store.confirmedFallbackGamma.value };
        }
        return undefined;
    }
    return { mode };
}

function resolveBaselineStaticInput(store: CalculatorStore): CoreStaticInput | null {
    const ms = store.fields.M_s.siValue.value;
    const aex = store.fields.A_ex.siValue.value;
    const ku1 = store.fields.K_u1.siValue.value;
    if (ms === null || ms <= 0 || aex === null || aex <= 0 || ku1 === null) {
        return null;
    }
    const dInd = store.chiralityPreview.value.effectiveMuMax3Dind;
    const dBulk = store.fields.D_bulk.siValue.value ?? 0;
    const alpha = store.fields.alpha.siValue.value ?? 0;
    const tVal = store.fields.t.siValue.value;
    const dMode = store.demagMode.value;

    const inp: CoreStaticInput = {
        M_s: ms,
        A_ex: aex,
        K_u1: ku1,
        D_ind: dInd,
        D_bulk: dBulk,
        alpha,
        demagMode: dMode,
        theta_B_deg: store.fields.theta_B_deg.siValue.value ?? 0,
        ...(tVal !== null && tVal > 0 ? { t: tVal } : {}),
    };

    if (dMode === 'aharoni-prism') {
        const lx = store.fields.Lx.siValue.value;
        const ly = store.fields.Ly.siValue.value;
        const lz = store.fields.Lz.siValue.value;
        if (lx !== null && ly !== null && lz !== null && lx > 0 && ly > 0 && lz > 0) {
            inp.dimensions = { Lx: lx, Ly: ly, Lz: lz };
        }
    }
    return inp;
}

export function BankSecondaryEngines(props: BankSecondaryEnginesProps): JSX.Element {
    const { store, disclosureMode } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const isWide = store.wideView.value;
    const showDelta = isAdvanced && store.activeSnapshotComparison.value !== null;

    // 2A. Dynamics & Sinc-FFT Window state
    const [fmrGeom, setFmrGeom] = useState<FmrGeometry>('OOP');
    const [dynOut, setDynOut] = useState<DynamicsOutput | null>(null);
    const [fftOut, setFftOut] = useState<FftWindowOutput | null>(null);
    const [dynBusy, setDynBusy] = useState(false);

    // 2B. Spintronics (SOT + Zhang-Li + Conflict) state
    const [sotOut, setSotOut] = useState<SotOutput | null>(null);
    const [zlOut, setZlOut] = useState<ZhangLiOutput | null>(null);
    const [conflictOut, setConflictOut] = useState<SpintronicsConflictCheck | null>(null);
    const [spinBusy, setSpinBusy] = useState(false);

    // 2C. Thermal, Callen-Callen, Surface Anisotropy & Local Defects state
    const [pA, setPA] = useState('2');
    const [pK, setPK] = useState('3');
    const [pD, setPD] = useState('2');
    const [nSurf, setNSurf] = useState<1 | 2>(1);
    const [betaK, setBetaK] = useState('0.5');
    const [betaD, setBetaD] = useState('1.0');
    const [scaleA, setScaleA] = useState('1.0');
    const [thermOut, setThermOut] = useState<ThermalOutput | null>(null);
    const [ccOut, setCcOut] = useState<CallenCallenOutput | null>(null);
    const [surfOut, setSurfOut] = useState<SurfaceAnisotropyOutput | null>(null);
    const [defectOut, setDefectOut] = useState<LocalDefectOutput | null>(null);
    const [thermBusy, setThermBusy] = useState(false);

    // 2D. Multiscale (Unit-Cell & Atomistic-to-Continuum) state
    const [ucZ, setUcZ] = useState('2');
    const [ucMuFu, setUcMuFu] = useState('4.5');
    const [ucVolA3, setUcVolA3] = useState('238');
    const [ucMsRes, setUcMsRes] = useState<QuantityResult | null>(null);

    const [atLattice, setAtLattice] = useState<LatticeType>('honeycomb');
    const [atConv, setAtConv] = useState<AtomisticConvention>('half-sum');
    const [atHoneyMode, setAtHoneyMode] = useState<HoneycombLengthMode>('bond');
    const [atJMeV, setAtJMeV] = useState('12');
    const [atDMeV, setAtDMeV] = useState('0.8');
    const [atKuMeV, setAtKuMeV] = useState('0.35');
    const [atMuS, setAtMuS] = useState('2.2');
    const [atAAng, setAtAAng] = useState('2.42');
    const [atTzAng, setAtTzAng] = useState('8.1');
    const [atOut, setAtOut] = useState<AtomisticOutput | null>(null);
    const [multiBusy, setMultiBusy] = useState(false);

    const handleRunDynamics = async (): Promise<void> => {
        setDynBusy(true);
        try {
            const ms = store.fields.M_s.siValue.value;
            const aex = store.fields.A_ex.siValue.value;
            const ku1 = store.fields.K_u1.siValue.value;
            const bExt = store.fields.B_ext.siValue.value ?? 0;
            const alpha = store.fields.alpha.siValue.value ?? 0;
            const dB0 = store.fields.Delta_B0.siValue.value ?? 0;
            const gammaCfg = resolveActiveGammaConfig(store);

            if (ms !== null && aex !== null && ku1 !== null) {
                const lx = store.fields.Lx.siValue.value;
                const ly = store.fields.Ly.siValue.value;
                const lz = store.fields.Lz.siValue.value;
                const dims =
                    store.demagMode.value === 'aharoni-prism' &&
                    lx !== null &&
                    ly !== null &&
                    lz !== null
                        ? { Lx: lx, Ly: ly, Lz: lz }
                        : undefined;

                const dRes = await runDynamicsAsync({
                    M_s: ms,
                    A_ex: aex,
                    K_u1: ku1,
                    B_ext: bExt,
                    alpha,
                    demagMode: store.demagMode.value,
                    geometry: fmrGeom,
                    Delta_B0: dB0,
                    ...(gammaCfg !== undefined ? { gamma: gammaCfg } : {}),
                    ...(dims !== undefined ? { dimensions: dims } : {}),
                });
                setDynOut(dRes);
            }

            const dtSample = store.fields.dt_sample.siValue.value;
            const tTotal = store.fields.T_total.siValue.value;
            const fMax = store.fields.f_max.siValue.value;
            if (dtSample !== null && tTotal !== null && fMax !== null) {
                const bRf = store.fields.B_rf.siValue.value;
                const t0 = store.fields.t_0.siValue.value;
                const bKeff = store.coreStatics.value?.B_Keff.value ?? null;
                const wRes = await runFftWindowDiagnosticsAsync({
                    dt_sample: dtSample,
                    T_total: tTotal,
                    f_max: fMax,
                    ...(bRf !== null ? { B_rf: bRf } : {}),
                    ...(bKeff !== null ? { B_Keff: bKeff } : {}),
                    ...(bExt !== null ? { B_static: bExt } : {}),
                    ...(t0 !== null ? { t_0: t0 } : {}),
                });
                setFftOut(wRes);
            }
        } finally {
            setDynBusy(false);
        }
    };

    const handleRunSpintronics = async (): Promise<void> => {
        setSpinBusy(true);
        try {
            const ms = store.fields.M_s.siValue.value;
            const jVal = store.fields.J.siValue.value;
            const alpha = store.fields.alpha.siValue.value;
            const gammaCfg = resolveActiveGammaConfig(store);

            const cRes = await checkSpintronicsConflictAsync({
                enableSlonczewski: store.enableSot.value,
                enableZhangLi: store.enableZhangLi.value,
            });
            setConflictOut(cRes);

            if (store.enableSot.value && ms !== null && jVal !== null) {
                const nz = store.fields.Nz.siValue.value;
                const dz = store.fields.dz.siValue.value;
                const tFm =
                    store.fields.t_FM.siValue.value ??
                    (nz !== null && dz !== null ? nz * dz : null);
                const thetaSh = store.fields.theta_SH.siValue.value;
                const etaFl = store.fields.eta_FL.siValue.value;
                if (tFm !== null && thetaSh !== null) {
                    const sRes = await runSotAsync({
                        M_s: ms,
                        t_FM: tFm,
                        J: jVal,
                        theta_SH: thetaSh,
                        ...(etaFl !== null ? { eta_FL: etaFl } : {}),
                        ...(alpha !== null ? { alpha } : {}),
                        enableZhangLi: store.enableZhangLi.value,
                        useCustomField: store.enableZhangLi.value,
                    });
                    setSotOut(sRes);
                }
            } else if (!store.enableSot.value) {
                setSotOut(null);
            }

            if (store.enableZhangLi.value && ms !== null && jVal !== null) {
                const pol = store.fields.Pol.siValue.value;
                const xi = store.fields.xi.siValue.value;
                if (pol !== null) {
                    const zRes = await runZhangLiAsync({
                        M_s: ms,
                        J: jVal,
                        Pol: pol,
                        ...(xi !== null ? { xi } : {}),
                        ...(alpha !== null ? { alpha } : {}),
                        ...(gammaCfg !== undefined ? { gamma: gammaCfg } : {}),
                        enableSlonczewski: store.enableSot.value,
                    });
                    setZlOut(zRes);
                }
            } else if (!store.enableZhangLi.value) {
                setZlOut(null);
            }
        } finally {
            setSpinBusy(false);
        }
    };

    const handleRunThermalSuite = async (): Promise<void> => {
        setThermBusy(true);
        try {
            const tempK = store.fields.T.siValue.value ?? 300;
            const dt = store.fields.dt.siValue.value;
            const ms = store.fields.M_s.siValue.value;
            const alpha = store.fields.alpha.siValue.value;
            const kEff = store.coreStatics.value?.K_eff.value ?? null;
            const vCell = store.meshHealth.value?.raw.V_cell.value ?? null;
            const gammaCfg = resolveActiveGammaConfig(store);

            const tRes = await runThermalFluctuationsAsync({
                T: tempK,
                ...(vCell !== null ? { V_cell: vCell } : {}),
                ...(kEff !== null ? { K_eff: kEff } : {}),
                ...(ms !== null ? { M_s: ms } : {}),
                ...(alpha !== null ? { alpha } : {}),
                ...(dt !== null ? { dt } : {}),
                ...(gammaCfg !== undefined ? { gamma: gammaCfg } : {}),
            });
            setThermOut(tRes);

            const baseInp = resolveBaselineStaticInput(store);
            const callenM = store.fields.callen_m.siValue.value;
            if (baseInp !== null && callenM !== null) {
                const nPA = Number(pA);
                const nPK = Number(pK);
                const nPD = Number(pD);
                const ccRes = await runCallenCallenAsync({
                    reference: baseInp,
                    m: callenM,
                    ...(Number.isFinite(nPA) ? { pA: nPA } : {}),
                    ...(Number.isFinite(nPK) ? { pK: nPK } : {}),
                    ...(Number.isFinite(nPD) ? { pD: nPD } : {}),
                });
                setCcOut(ccRes);
            }

            const ku1 = store.fields.K_u1.siValue.value;
            const ks = store.fields.K_s.siValue.value;
            const tVal = store.fields.t.siValue.value;
            if (ku1 !== null && ks !== null && tVal !== null && tVal > 0) {
                const sfRes = await runSurfaceAnisotropyAsync({
                    K_v: ku1,
                    K_s: ks,
                    t: tVal,
                    n_surf: nSurf,
                    ...(ms !== null ? { M_s: ms } : {}),
                });
                setSurfOut(sfRes);
            } else {
                setSurfOut(null);
            }

            if (baseInp !== null) {
                const nBK = Number(betaK);
                const nBD = Number(betaD);
                const nSA = Number(scaleA);
                const dfRes = await runLocalDefectModulationAsync({
                    baseline: baseInp,
                    ...(Number.isFinite(nBK) ? { beta_K: nBK } : {}),
                    ...(Number.isFinite(nBD) ? { beta_D: nBD } : {}),
                    ...(Number.isFinite(nSA) ? { scale_A: nSA } : {}),
                });
                setDefectOut(dfRes);
            }
        } finally {
            setThermBusy(false);
        }
    };

    const handleRunUnitCell = async (): Promise<void> => {
        setMultiBusy(true);
        try {
            const res = await runUnitCellMagnetizationAsync({
                Z_fu: Number(ucZ),
                mu_fu: Number(ucMuFu),
                V_uc: Number(ucVolA3) * ANGSTROM3_TO_M3,
            });
            setUcMsRes(res);
        } finally {
            setMultiBusy(false);
        }
    };

    const handleRunAtomistic = async (): Promise<void> => {
        setMultiBusy(true);
        try {
            const res = await runAtomisticToContinuumAsync({
                lattice: atLattice,
                convention: atConv,
                J_J: Number(atJMeV) * MEV_TO_J,
                d_J: Number(atDMeV) * MEV_TO_J,
                k_u_J: Number(atKuMeV) * MEV_TO_J,
                mu_s_bohr: Number(atMuS),
                a: Number(atAAng) * ANGSTROM_TO_M,
                ...(atLattice !== 'cubic' ? { t_z: Number(atTzAng) * ANGSTROM_TO_M } : {}),
                ...(atLattice === 'honeycomb' ? { honeycombLengthMode: atHoneyMode } : {}),
            });
            setAtOut(res);
        } finally {
            setMultiBusy(false);
        }
    };

    const sotWarn = store.sotThicknessWarning.value;
    const zlWarn = store.zhangLiGFactorWarning.value;

    return (
        <div
            id="v5-panel-secondary"
            role="tabpanel"
            aria-labelledby="v5-tab-secondary"
            class={
                isWide
                    ? 'grid grid-cols-1 xl:grid-cols-2 gap-3 items-start min-w-0'
                    : 'grid grid-cols-1 gap-3 items-start min-w-0'
            }
        >
            {/* MODULE 2A: FMR Dynamics & Sinc-FFT Window Diagnostics */}
            <section class="border border-border rounded bg-background divide-y divide-border min-w-0 overflow-hidden">
                <div class="px-2.5 py-1.5 bg-surface flex items-center justify-between gap-2 flex-wrap">
                    <span class="font-mono text-xs font-bold uppercase text-foreground">
                        <Bi
                            en="MOD_2A // Kittel FMR Dynamics & Sinc-FFT Ring-Down"
                            zh="MOD_2A // Kittel 铁磁共振动力学与 Sinc-FFT 频谱窗诊断"
                        />
                    </span>
                    <div class="flex items-center gap-1.5 flex-wrap">
                        {(['OOP', 'IP', 'ellipsoid'] as readonly FmrGeometry[]).map((g) => (
                            <button
                                key={g}
                                type="button"
                                aria-pressed={fmrGeom === g ? 'true' : 'false'}
                                onClick={() => setFmrGeom(g)}
                                class={`rounded border px-1.5 py-0.5 font-mono text-[11px] focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                    fmrGeom === g
                                        ? 'bg-accent text-background border-accent font-bold'
                                        : 'bg-background border-border text-foreground hover:border-accent'
                                }`}
                            >
                                {g}
                            </button>
                        ))}
                        <button
                            type="button"
                            onClick={() => void handleRunDynamics()}
                            disabled={dynBusy}
                            class="bg-accent text-background border border-accent rounded px-2.5 py-0.5 font-mono text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                        >
                            <Bi
                                en={dynBusy ? 'Running...' : 'Evaluate Dynamics & FFT'}
                                zh={dynBusy ? '计算中...' : '评估动力学与 FFT'}
                            />
                        </button>
                    </div>
                </div>

                <div>
                    <RegisterTableHead
                        showProvenance={false}
                        showSiPreview={isAdvanced}
                        showDelta={showDelta}
                    />
                    <div class="divide-y divide-border">
                        {(
                            [
                                'B_ext',
                                'Delta_B0',
                                'B_rf',
                                'f_max',
                                'dt_sample',
                                'T_total',
                                't_0',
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

                {dynOut !== null ? (
                    <div>
                        <ReadoutTableHead showSi={isAdvanced} showDelta={false} />
                        <div class="divide-y divide-border">
                            <ReadoutRow
                                store={store}
                                symbol="gammaLL"
                                label={biCopy('Gyromagnetic Ratio', '有效旋磁比')}
                                quantity={dynOut.gammaLL}
                                siUnit="rad/(s*T)"
                                showSi={isAdvanced}
                            />
                            <ReadoutRow
                                store={store}
                                symbol="f_FMR_OOP"
                                label={biCopy('OOP Kittel Frequency', '面外饱和共振频率')}
                                quantity={dynOut.f_FMR_OOP}
                                siUnit="Hz"
                                engUnit="GHz"
                                showSi={isAdvanced}
                            />
                            <ReadoutRow
                                store={store}
                                symbol="f_FMR_IP"
                                label={biCopy('IP Kittel Frequency', '面内饱和共振频率')}
                                quantity={dynOut.f_FMR_IP}
                                siUnit="Hz"
                                engUnit="GHz"
                                showSi={isAdvanced}
                            />
                            <ReadoutRow
                                store={store}
                                symbol="Delta_B_FWHM"
                                label={biCopy('Lorentzian FWHM Linewidth', '洛伦兹半高全宽')}
                                quantity={dynOut.Delta_B_FWHM}
                                siUnit="T"
                                engUnit="mT"
                                showSi={isAdvanced}
                            />
                            <ReadoutRow
                                store={store}
                                symbol="Delta_B_pp"
                                label={biCopy('Derivative Peak-to-Peak', '微分峰-峰线宽')}
                                quantity={dynOut.Delta_B_pp}
                                siUnit="T"
                                engUnit="mT"
                                showSi={isAdvanced}
                            />
                            <ReadoutRow
                                store={store}
                                symbol="T_Larmor"
                                label={biCopy('Larmor Period', '拉莫尔进动周期')}
                                quantity={dynOut.T_Larmor}
                                siUnit="s"
                                engUnit="ps"
                                showSi={isAdvanced}
                            />
                            <ReadoutRow
                                store={store}
                                symbol="tau_rel"
                                label={biCopy('Gilbert Relaxation Time', 'Gilbert 阻尼弛豫时间')}
                                quantity={dynOut.tau_rel}
                                siUnit="s"
                                engUnit="ns"
                                showSi={isAdvanced}
                            />
                            <ReadoutRow
                                store={store}
                                symbol="D_sw (meV*A^2)"
                                label={biCopy('Spin-Wave Stiffness', '自旋波交换刚度 (能量型)')}
                                quantity={dynOut.D_sw_meV_A2}
                                siUnit="meV*A^2"
                                showSi={isAdvanced}
                            />
                            <ReadoutRow
                                store={store}
                                symbol="mu_DW"
                                label={biCopy('1D Walker Wall Mobility', '一维畴壁迁移率')}
                                quantity={dynOut.mu_DW}
                                siUnit="m/(s*T)"
                                showSi={isAdvanced}
                            />
                        </div>
                    </div>
                ) : null}

                {fftOut !== null ? (
                    <div class="p-2.5 space-y-1.5 font-mono text-xs tabular-nums bg-background">
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <ConsoleBadge
                                prefix={fftOut.aliasingWarning ? 'NYQUIST ALIASING' : 'NYQUIST OK'}
                                tone={fftOut.aliasingWarning ? 'fail' : 'ok'}
                            />
                            <ConsoleBadge
                                prefix={fftOut.linearRegimeWarning ? 'NONLINEAR RF' : 'LINEAR RF'}
                                tone={fftOut.linearRegimeWarning ? 'warn' : 'ok'}
                            />
                            <ConsoleBadge
                                prefix={
                                    fftOut.sincTruncationWarning ? 'SINC TRUNCATED' : 'SINC LOBE OK'
                                }
                                tone={fftOut.sincTruncationWarning ? 'warn' : 'ok'}
                            />
                        </div>
                        <div class="text-[11px] text-foreground break-words">
                            f_Nyquist ={' '}
                            {fftOut.f_Nyquist.value !== null
                                ? `${formatDisplayNumber(fftOut.f_Nyquist.value * 1e-9)} GHz`
                                : 'N/A'}{' '}
                            | df_res ={' '}
                            {fftOut.df_res.value !== null
                                ? `${formatDisplayNumber(fftOut.df_res.value * 1e-9)} GHz`
                                : 'N/A'}{' '}
                            | N_samples ={' '}
                            {fftOut.N_samples.value !== null
                                ? formatDisplayNumber(fftOut.N_samples.value)
                                : 'N/A'}
                        </div>
                        {fftOut.warnings.map((w, i) => (
                            <div key={i} class="text-[11px] text-accent break-words">
                                [WARN] {w}
                            </div>
                        ))}
                    </div>
                ) : null}
            </section>

            {/* MODULE 2B: Spintronics (SOT & Zhang-Li STT + Register Conflict) */}
            <section class="border border-border rounded bg-background divide-y divide-border min-w-0 overflow-hidden">
                <div class="px-2.5 py-1.5 bg-surface flex items-center justify-between gap-2 flex-wrap">
                    <span class="font-mono text-xs font-bold uppercase text-foreground">
                        <Bi
                            en="MOD_2B // Spintronics: Interfacial SOT & Zhang-Li STT"
                            zh="MOD_2B // 自旋电子学: 界面 SOT 与体相 Zhang-Li 自旋转移矩"
                        />
                    </span>
                    <div class="flex items-center gap-1.5 flex-wrap font-mono text-xs">
                        <button
                            type="button"
                            onClick={() => {
                                store.enableSot.value = !store.enableSot.value;
                            }}
                            aria-pressed={store.enableSot.value ? 'true' : 'false'}
                            class={`rounded border px-2 py-0.5 text-[11px] focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                store.enableSot.value
                                    ? 'bg-accent text-background border-accent font-bold'
                                    : 'bg-background border-border text-foreground hover:border-accent'
                            }`}
                        >
                            <Bi
                                en={`SOT: ${store.enableSot.value ? 'ON' : 'OFF'}`}
                                zh={`SOT: ${store.enableSot.value ? '开' : '关'}`}
                            />
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                store.enableZhangLi.value = !store.enableZhangLi.value;
                            }}
                            aria-pressed={store.enableZhangLi.value ? 'true' : 'false'}
                            class={`rounded border px-2 py-0.5 text-[11px] focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                store.enableZhangLi.value
                                    ? 'bg-accent text-background border-accent font-bold'
                                    : 'bg-background border-border text-foreground hover:border-accent'
                            }`}
                        >
                            <Bi
                                en={`ZHANG-LI: ${store.enableZhangLi.value ? 'ON' : 'OFF'}`}
                                zh={`Zhang-Li: ${store.enableZhangLi.value ? '开' : '关'}`}
                            />
                        </button>
                        <button
                            type="button"
                            onClick={() => void handleRunSpintronics()}
                            disabled={spinBusy}
                            class="bg-accent text-background border border-accent rounded px-2.5 py-0.5 text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                        >
                            <Bi
                                en={spinBusy ? 'Running...' : 'Evaluate Torques'}
                                zh={spinBusy ? '计算中...' : '评估自旋力矩'}
                            />
                        </button>
                    </div>
                </div>

                {sotWarn.triggered && sotWarn.message ? (
                    <div class="p-2 font-mono text-[11px] border-l-2 border-l-foreground bg-background">
                        <ConsoleBadge
                            prefix="SOT THICKNESS MISMATCH"
                            tone="warn"
                            className="mr-1.5"
                        />
                        <Bi text={sotWarn.message} />
                    </div>
                ) : null}

                {zlWarn.severity !== 'none' && zlWarn.message ? (
                    <div class="p-2 font-mono text-[11px] border-l-2 border-l-accent space-y-1 bg-background">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <ConsoleBadge
                                prefix={
                                    zlWarn.triggered
                                        ? 'ZHANG-LI g!=2 WARNING'
                                        : 'ZHANG-LI g!=2 NOTE'
                                }
                                tone={zlWarn.triggered ? 'warn' : 'muted'}
                            />
                            {zlWarn.compensatedMuMax3Pol !== null ? (
                                <button
                                    type="button"
                                    onClick={() =>
                                        store.fields.Pol.setSiValue(zlWarn.compensatedMuMax3Pol)
                                    }
                                    class="border border-border rounded bg-background px-1.5 py-0.5 text-[10px] text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                >
                                    [SET Pol_mx3 = {formatDisplayNumber(zlWarn.compensatedMuMax3Pol)}]
                                </button>
                            ) : null}
                        </div>
                        <div class="text-foreground break-words">
                            <Bi text={zlWarn.message} />
                        </div>
                    </div>
                ) : null}

                <div>
                    <RegisterTableHead
                        showProvenance={false}
                        showSiPreview={isAdvanced}
                        showDelta={showDelta}
                    />
                    <div class="divide-y divide-border">
                        {(['J', 'theta_SH', 'eta_FL', 't_FM', 'Pol', 'xi'] as const).map((fk) => (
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

                {conflictOut?.hasConflict ? (
                    <div class="p-2 font-mono text-[11px] text-accent bg-background break-words">
                        <ConsoleBadge prefix="REGISTER CONFLICT" tone="warn" className="mr-1.5" />
                        {conflictOut.warning}
                    </div>
                ) : null}

                {sotOut !== null || zlOut !== null ? (
                    <div>
                        <ReadoutTableHead showSi={isAdvanced} showDelta={false} />
                        <div class="divide-y divide-border">
                            {sotOut ? (
                                <>
                                    <ReadoutRow
                                        store={store}
                                        symbol="B_DL"
                                        label={biCopy(
                                            'Damping-Like Effective Field',
                                            '类阻尼 SOT 等效场',
                                        )}
                                        quantity={sotOut.B_DL}
                                        siUnit="T"
                                        engUnit="mT"
                                        showSi={isAdvanced}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="B_FL"
                                        label={biCopy(
                                            'Field-Like Effective Field',
                                            '类场 SOT 等效场',
                                        )}
                                        quantity={sotOut.B_FL}
                                        siUnit="T"
                                        engUnit="mT"
                                        showSi={isAdvanced}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="Pol_Slonczewski"
                                        label={biCopy(
                                            'MuMax3 Slonczewski Pol Mapping',
                                            'MuMax3 Slonczewski 映射 Pol',
                                        )}
                                        quantity={sotOut.slonczewskiMapping.Pol}
                                        siUnit=""
                                        showSi={isAdvanced}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="EpsilonPrime"
                                        label={biCopy(
                                            'MuMax3 EpsilonPrime Mapping',
                                            'MuMax3 类场项映射 EpsilonPrime',
                                        )}
                                        quantity={sotOut.slonczewskiMapping.EpsilonPrime}
                                        siUnit=""
                                        showSi={isAdvanced}
                                    />
                                </>
                            ) : null}
                            {zlOut ? (
                                <>
                                    <ReadoutRow
                                        store={store}
                                        symbol="g_resolved"
                                        label={biCopy(
                                            'Resolved Lande g-Factor',
                                            '解析有效 g 因子',
                                        )}
                                        quantity={zlOut.g_resolved}
                                        siUnit=""
                                        showSi={isAdvanced}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="u_LLG"
                                        label={biCopy(
                                            'Physical Spin-Drift Velocity (active g)',
                                            '物理自旋漂移速度 (按实际 g)',
                                        )}
                                        quantity={zlOut.u_LLG}
                                        siUnit="m/s"
                                        showSi={isAdvanced}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="u_mx3 (g=2)"
                                        label={biCopy(
                                            'MuMax3 Kernel Drift Velocity (g = 2)',
                                            'MuMax3 内核漂移速度 (硬编码 g = 2)',
                                        )}
                                        quantity={zlOut.u_mx3}
                                        siUnit="m/s"
                                        showSi={isAdvanced}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="xi / alpha"
                                        label={biCopy(
                                            'Non-Adiabaticity to Damping Ratio',
                                            '非绝热系数与阻尼比 xi/alpha',
                                        )}
                                        quantity={zlOut.xi_over_alpha}
                                        siUnit=""
                                        showSi={isAdvanced}
                                    />
                                </>
                            ) : null}
                        </div>
                    </div>
                ) : null}
            </section>

            {/* MODULE 2C: Thermal Fluctuations, Callen-Callen, Surface Anisotropy & Local Defects */}
            <section class="border border-border rounded bg-background divide-y divide-border min-w-0 overflow-hidden">
                <div class="px-2.5 py-1.5 bg-surface flex items-center justify-between gap-2 flex-wrap">
                    <span class="font-mono text-xs font-bold uppercase text-foreground">
                        <Bi
                            en="MOD_2C // Thermal Brown Noise, Callen-Callen, Surface & Defects"
                            zh="MOD_2C // 热涨落场、Callen-Callen 标度、表面各向异性与局域缺陷"
                        />
                    </span>
                    <button
                        type="button"
                        onClick={() => void handleRunThermalSuite()}
                        disabled={thermBusy}
                        class="bg-accent text-background border border-accent rounded px-2.5 py-0.5 font-mono text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                    >
                        <Bi
                            en={thermBusy ? 'Running...' : 'Evaluate Thermal & Defects'}
                            zh={thermBusy ? '计算中...' : '评估热效应与缺陷'}
                        />
                    </button>
                </div>

                <div>
                    <RegisterTableHead
                        showProvenance={false}
                        showSiPreview={isAdvanced}
                        showDelta={showDelta}
                    />
                    <div class="divide-y divide-border">
                        {(['T', 'dt', 'callen_m', 'K_s'] as const).map((fk) => (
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

                <div class="p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-xs tabular-nums bg-background">
                    <label class="space-y-0.5 min-w-0">
                        <span class="text-[11px] text-text-muted block">
                            <Bi en="Callen pA (A~m^pA)" zh="Callen 指数 pA (A~m^pA)" />
                        </span>
                        <input
                            type="text"
                            value={pA}
                            onInput={(e) => setPA((e.currentTarget as HTMLInputElement).value)}
                            class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                        />
                    </label>
                    <label class="space-y-0.5 min-w-0">
                        <span class="text-[11px] text-text-muted block">
                            <Bi en="Callen pK (K~m^pK)" zh="Callen 指数 pK (K~m^pK)" />
                        </span>
                        <input
                            type="text"
                            value={pK}
                            onInput={(e) => setPK((e.currentTarget as HTMLInputElement).value)}
                            class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                        />
                    </label>
                    <label class="space-y-0.5 min-w-0">
                        <span class="text-[11px] text-text-muted block">
                            <Bi en="Callen pD (D~m^pD)" zh="Callen 指数 pD (D~m^pD)" />
                        </span>
                        <input
                            type="text"
                            value={pD}
                            onInput={(e) => setPD((e.currentTarget as HTMLInputElement).value)}
                            class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                        />
                    </label>
                    <label class="space-y-0.5 min-w-0">
                        <span class="text-[11px] text-text-muted block">
                            <Bi en="Interfaces n_surf" zh="有效界面数 n_surf" />
                        </span>
                        <select
                            value={String(nSurf)}
                            onChange={(e) =>
                                setNSurf(
                                    (e.currentTarget as HTMLSelectElement).value === '2' ? 2 : 1,
                                )
                            }
                            class="w-full rounded border border-border bg-background px-2 py-1 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                        >
                            <option value="1">1 (Single interface)</option>
                            <option value="2">2 (Symmetric dual)</option>
                        </select>
                    </label>
                    <label class="space-y-0.5 min-w-0">
                        <span class="text-[11px] text-text-muted block">
                            <Bi en="Defect beta_K (K_loc/K)" zh="缺陷各向异性调制 beta_K" />
                        </span>
                        <input
                            type="text"
                            value={betaK}
                            onInput={(e) => setBetaK((e.currentTarget as HTMLInputElement).value)}
                            class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                        />
                    </label>
                    <label class="space-y-0.5 min-w-0">
                        <span class="text-[11px] text-text-muted block">
                            <Bi en="Defect beta_D (D_loc/D)" zh="缺陷 DMI 调制 beta_D" />
                        </span>
                        <input
                            type="text"
                            value={betaD}
                            onInput={(e) => setBetaD((e.currentTarget as HTMLInputElement).value)}
                            class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                        />
                    </label>
                    <label class="space-y-0.5 sm:col-span-2 min-w-0">
                        <span class="text-[11px] text-text-muted block">
                            <Bi en="Defect scale_A (A_loc/A)" zh="缺陷交换刚度调制 scale_A" />
                        </span>
                        <input
                            type="text"
                            value={scaleA}
                            onInput={(e) => setScaleA((e.currentTarget as HTMLInputElement).value)}
                            class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                        />
                    </label>
                </div>

                {thermOut || ccOut || surfOut || defectOut ? (
                    <div>
                        <ReadoutTableHead showSi={isAdvanced} showDelta={false} />
                        <div class="divide-y divide-border">
                            {thermOut ? (
                                <>
                                    <ReadoutRow
                                        store={store}
                                        symbol="E_th"
                                        label={biCopy('Thermal Energy k_B*T', '热能 k_B*T')}
                                        quantity={thermOut.E_th_meV}
                                        siUnit="meV"
                                        showSi={isAdvanced}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="Delta_th"
                                        label={biCopy(
                                            'Cell Thermal Stability E_b/(k_B*T)',
                                            '网格热稳定因子 E_b/(k_B*T)',
                                        )}
                                        quantity={thermOut.Delta_th}
                                        siUnit=""
                                        showSi={isAdvanced}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="B_th_rms"
                                        label={biCopy(
                                            'Brown Stochastic RMS Field',
                                            'Brown 随机热场均方根',
                                        )}
                                        quantity={thermOut.B_th_rms}
                                        siUnit="T"
                                        engUnit="mT"
                                        showSi={isAdvanced}
                                    />
                                </>
                            ) : null}
                            {ccOut ? (
                                <>
                                    <ReadoutRow
                                        store={store}
                                        symbol="M_s(T)"
                                        label={biCopy('Scaled Magnetization', '热标度磁化强度')}
                                        quantity={ccOut.M_s_T}
                                        siUnit="A/m"
                                        engUnit="kA/m"
                                        showSi={isAdvanced}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="A_ex(T)"
                                        label={biCopy('Scaled Exchange', '热标度交换刚度')}
                                        quantity={ccOut.A_ex_T}
                                        siUnit="J/m"
                                        engUnit="pJ/m"
                                        showSi={isAdvanced}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="K_eff(T)"
                                        label={biCopy('Scaled Effective PMA', '热标度有效 PMA')}
                                        quantity={ccOut.statics.K_eff}
                                        siUnit="J/m^3"
                                        engUnit="kJ/m^3"
                                        showSi={isAdvanced}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="kappa(T)"
                                        label={biCopy('Scaled Chiral kappa', '热标度手性参量')}
                                        quantity={ccOut.statics.kappa}
                                        siUnit=""
                                        showSi={isAdvanced}
                                    />
                                </>
                            ) : null}
                            {surfOut ? (
                                <>
                                    <ReadoutRow
                                        store={store}
                                        symbol="K_eff_surf"
                                        label={biCopy(
                                            'Total K_v + n_surf*K_s/t',
                                            '含表面项总单轴各向异性',
                                        )}
                                        quantity={surfOut.K_eff_surf}
                                        siUnit="J/m^3"
                                        engUnit="kJ/m^3"
                                        showSi={isAdvanced}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="t_SRT"
                                        label={biCopy(
                                            'Spin-Reorientation Thickness',
                                            '自旋重取向临界厚度 t_SRT',
                                        )}
                                        quantity={surfOut.t_SRT}
                                        siUnit="m"
                                        engUnit="nm"
                                        showSi={isAdvanced}
                                    />
                                </>
                            ) : null}
                            {defectOut ? (
                                <>
                                    <ReadoutRow
                                        store={store}
                                        symbol="Delta_sigma_DW"
                                        label={biCopy(
                                            'Defect Wall Pinning Energy Step',
                                            '局域缺陷畴壁钉扎能阶',
                                        )}
                                        quantity={defectOut.Delta_sigma_DW}
                                        siUnit="J/m^2"
                                        engUnit="mJ/m^2"
                                        showSi={isAdvanced}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="d_crit_2dw"
                                        label={biCopy(
                                            'Double-Wall Nucleation Defect Size',
                                            '双畴壁形核临界缺陷尺寸',
                                        )}
                                        quantity={defectOut.d_crit_2dw}
                                        siUnit="m"
                                        engUnit="nm"
                                        showSi={isAdvanced}
                                    />
                                </>
                            ) : null}
                        </div>
                    </div>
                ) : null}

                {thermOut ? (
                    <div class="px-2.5 py-1.5 font-mono text-[11px] text-text-muted bg-background break-words">
                        [SOLVER] {thermOut.solverNote}
                    </div>
                ) : null}
            </section>

            {/* MODULE 2D: Multiscale Bridging (Unit-Cell & Atomistic-to-Continuum) */}
            <section class="border border-border rounded bg-background divide-y divide-border min-w-0 overflow-hidden">
                <div class="px-2.5 py-1.5 bg-surface flex items-center justify-between gap-2 flex-wrap">
                    <span class="font-mono text-xs font-bold uppercase text-foreground">
                        <Bi
                            en="MOD_2D // Multiscale Bridging: Unit-Cell & Atomistic Hamiltonian"
                            zh="MOD_2D // 多尺度桥接: 晶胞磁化与原子自旋哈密顿量连续化"
                        />
                    </span>
                </div>

                {/* Sub-panel 2D-1: Crystallographic Unit-Cell Magnetization */}
                <div class="p-2.5 space-y-2 font-mono text-xs tabular-nums bg-background">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <span class="font-semibold text-foreground">
                            <Bi
                                en="1) Unit-Cell M_s = Z_fu * mu_fu * mu_B / V_uc"
                                zh="1) 晶胞饱和磁化 M_s = Z_fu * mu_fu * mu_B / V_uc"
                            />
                        </span>
                        <button
                            type="button"
                            onClick={() => void handleRunUnitCell()}
                            disabled={multiBusy}
                            class="border border-border rounded bg-background px-2 py-0.5 text-[11px] font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                        >
                            <Bi en="Compute Unit-Cell M_s" zh="计算晶胞 M_s" />
                        </button>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                        <label class="space-y-0.5 min-w-0">
                            <span class="text-text-muted block">
                                <Bi en="Z_fu [f.u./cell]" zh="晶胞分子数 Z_fu" />
                            </span>
                            <input
                                type="text"
                                value={ucZ}
                                onInput={(e) => setUcZ((e.currentTarget as HTMLInputElement).value)}
                                class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            />
                        </label>
                        <label class="space-y-0.5 min-w-0">
                            <span class="text-text-muted block">
                                <Bi en="mu_fu [mu_B/f.u.]" zh="单分子磁矩 mu_fu [mu_B]" />
                            </span>
                            <input
                                type="text"
                                value={ucMuFu}
                                onInput={(e) =>
                                    setUcMuFu((e.currentTarget as HTMLInputElement).value)
                                }
                                class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            />
                        </label>
                        <label class="space-y-0.5 min-w-0">
                            <span class="text-text-muted block">
                                <Bi en="V_uc [Angstrom^3]" zh="晶胞体积 V_uc [A^3]" />
                            </span>
                            <input
                                type="text"
                                value={ucVolA3}
                                onInput={(e) =>
                                    setUcVolA3((e.currentTarget as HTMLInputElement).value)
                                }
                                class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            />
                        </label>
                    </div>
                    {ucMsRes !== null ? (
                        <div class="flex items-center justify-between gap-2 flex-wrap border border-border rounded px-2 py-1 bg-background">
                            <span class="break-words">
                                M_s ={' '}
                                {ucMsRes.status === 'ok' && ucMsRes.value !== null
                                    ? `${formatDisplayNumber(ucMsRes.value * 1e-3)} kA/m (${formatDisplayNumber(ucMsRes.value)} A/m)`
                                    : (ucMsRes.reason ?? 'Invalid')}
                            </span>
                            {ucMsRes.status === 'ok' && ucMsRes.value !== null ? (
                                <button
                                    type="button"
                                    onClick={() => store.fields.M_s.setSiValue(ucMsRes.value)}
                                    class="bg-accent text-background border border-accent rounded px-2 py-0.5 text-[11px] font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                                >
                                    <Bi en="Apply M_s to Console" zh="写入 M_s 寄存器" />
                                </button>
                            ) : null}
                        </div>
                    ) : null}
                </div>

                {/* Sub-panel 2D-2: Atomistic Spin Hamiltonian -> Continuum */}
                <div class="p-2.5 space-y-2 font-mono text-xs tabular-nums bg-background">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <span class="font-semibold text-foreground">
                            <Bi
                                en="2) Atomistic Spin Hamiltonian -> Continuum (M_s, A_ex, K_u1, D)"
                                zh="2) 原子自旋哈密顿量 -> 连续微磁参数 (M_s, A_ex, K_u1, D)"
                            />
                        </span>
                        <button
                            type="button"
                            onClick={() => void handleRunAtomistic()}
                            disabled={multiBusy}
                            class="bg-accent text-background border border-accent rounded px-2.5 py-0.5 text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                        >
                            <Bi en="Convert Atomistic" zh="执行多尺度换算" />
                        </button>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                        <label class="space-y-0.5 min-w-0">
                            <span class="text-text-muted block">
                                <Bi en="Lattice Type" zh="晶格类型" />
                            </span>
                            <select
                                value={atLattice}
                                onChange={(e) =>
                                    setAtLattice(
                                        (e.currentTarget as HTMLSelectElement).value as LatticeType,
                                    )
                                }
                                class="w-full rounded border border-border bg-background px-2 py-1 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            >
                                <option value="honeycomb">honeycomb (2D)</option>
                                <option value="triangular">triangular (2D)</option>
                                <option value="square">square (2D)</option>
                                <option value="cubic">cubic (3D)</option>
                            </select>
                        </label>
                        <label class="space-y-0.5 min-w-0">
                            <span class="text-text-muted block">
                                <Bi en="Pair Summation Convention" zh="对求和约定" />
                            </span>
                            <select
                                value={atConv}
                                onChange={(e) =>
                                    setAtConv(
                                        (e.currentTarget as HTMLSelectElement)
                                            .value as AtomisticConvention,
                                    )
                                }
                                class="w-full rounded border border-border bg-background px-2 py-1 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            >
                                <option value="half-sum">half-sum (-1/2 sum J)</option>
                                <option value="unique-bond">unique-bond (-sum_&lt;ij&gt; J)</option>
                                <option value="double-sum">double-sum (-sum_ij J, 2x)</option>
                            </select>
                        </label>
                        {atLattice === 'honeycomb' ? (
                            <label class="space-y-0.5 min-w-0">
                                <span class="text-text-muted block">
                                    <Bi en="Honeycomb Length Definition" zh="蜂窝晶格长度定义" />
                                </span>
                                <select
                                    value={atHoneyMode}
                                    onChange={(e) =>
                                        setAtHoneyMode(
                                            (e.currentTarget as HTMLSelectElement)
                                                .value as HoneycombLengthMode,
                                        )
                                    }
                                    class="w-full rounded border border-border bg-background px-2 py-1 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                                >
                                    <option value="bond">NN bond r_nn</option>
                                    <option value="lattice">Bravais a_lat</option>
                                </select>
                            </label>
                        ) : null}
                        <label class="space-y-0.5 min-w-0">
                            <span class="text-text-muted block">
                                <Bi en="Exchange J [meV]" zh="交换积分 J [meV]" />
                            </span>
                            <input
                                type="text"
                                value={atJMeV}
                                onInput={(e) =>
                                    setAtJMeV((e.currentTarget as HTMLInputElement).value)
                                }
                                class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            />
                        </label>
                        <label class="space-y-0.5 min-w-0">
                            <span class="text-text-muted block">
                                <Bi en="Bond DMI d [meV]" zh="键 DMI 参量 d [meV]" />
                            </span>
                            <input
                                type="text"
                                value={atDMeV}
                                onInput={(e) =>
                                    setAtDMeV((e.currentTarget as HTMLInputElement).value)
                                }
                                class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            />
                        </label>
                        <label class="space-y-0.5 min-w-0">
                            <span class="text-text-muted block">
                                <Bi en="Site Anisotropy k_u [meV/site]" zh="单格点各向异性 k_u [meV]" />
                            </span>
                            <input
                                type="text"
                                value={atKuMeV}
                                onInput={(e) =>
                                    setAtKuMeV((e.currentTarget as HTMLInputElement).value)
                                }
                                class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            />
                        </label>
                        <label class="space-y-0.5 min-w-0">
                            <span class="text-text-muted block">
                                <Bi en="Atomic Spin Moment mu_s [mu_B]" zh="原子磁矩 mu_s [mu_B]" />
                            </span>
                            <input
                                type="text"
                                value={atMuS}
                                onInput={(e) =>
                                    setAtMuS((e.currentTarget as HTMLInputElement).value)
                                }
                                class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            />
                        </label>
                        <label class="space-y-0.5 min-w-0">
                            <span class="text-text-muted block">
                                <Bi en="Lattice / Bond Length a [Angstrom]" zh="晶格或键长 a [A]" />
                            </span>
                            <input
                                type="text"
                                value={atAAng}
                                onInput={(e) =>
                                    setAtAAng((e.currentTarget as HTMLInputElement).value)
                                }
                                class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            />
                        </label>
                        {atLattice !== 'cubic' ? (
                            <label class="space-y-0.5 min-w-0">
                                <span class="text-text-muted block">
                                    <Bi en="Layer Spacing t_z [Angstrom]" zh="层间距 t_z [A]" />
                                </span>
                                <input
                                    type="text"
                                    value={atTzAng}
                                    onInput={(e) =>
                                        setAtTzAng((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                                />
                            </label>
                        ) : null}
                    </div>

                    {atOut !== null ? (
                        <div class="space-y-1.5">
                            <div class="flex items-center justify-between gap-2 flex-wrap text-[11px] text-text-muted">
                                <span class="break-words">
                                    {atOut.hamiltonianEquation} (z = {atOut.coordinationNumber},
                                    c_conv = {atOut.bondMultiplicity})
                                </span>
                                {atOut.valid ? (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (atOut.M_s.value !== null)
                                                store.fields.M_s.setSiValue(atOut.M_s.value);
                                            if (atOut.A_ex.value !== null)
                                                store.fields.A_ex.setSiValue(atOut.A_ex.value);
                                            if (atOut.K_u1.value !== null)
                                                store.fields.K_u1.setSiValue(atOut.K_u1.value);
                                            if (atOut.D.value !== null)
                                                store.fields.D_ind.setSiValue(atOut.D.value);
                                        }}
                                        class="bg-accent text-background border border-accent rounded px-2 py-0.5 font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                                    >
                                        <Bi
                                            en="Apply Continuum Tuple to Console"
                                            zh="将连续参数组写入主寄存器"
                                        />
                                    </button>
                                ) : null}
                            </div>
                            <div class="border border-border rounded overflow-hidden">
                                <ReadoutTableHead showSi={isAdvanced} showDelta={false} />
                                <div class="divide-y divide-border">
                                    <ReadoutRow
                                        store={store}
                                        symbol="M_s (cont)"
                                        label={biCopy('Continuum M_s', '连续化饱和磁化')}
                                        quantity={atOut.M_s}
                                        siUnit="A/m"
                                        engUnit="kA/m"
                                        showSi={isAdvanced}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="A_ex (cont)"
                                        label={biCopy('Continuum A_ex', '连续化交换刚度')}
                                        quantity={atOut.A_ex}
                                        siUnit="J/m"
                                        engUnit="pJ/m"
                                        showSi={isAdvanced}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="K_u1 (cont)"
                                        label={biCopy('Continuum K_u1', '连续化单轴各向异性')}
                                        quantity={atOut.K_u1}
                                        siUnit="J/m^3"
                                        engUnit="kJ/m^3"
                                        showSi={isAdvanced}
                                    />
                                    <ReadoutRow
                                        store={store}
                                        symbol="D (cont)"
                                        label={biCopy('Continuum DMI', '连续化 DMI 常数')}
                                        quantity={atOut.D}
                                        siUnit="J/m^2"
                                        engUnit="mJ/m^2"
                                        showSi={isAdvanced}
                                    />
                                </div>
                            </div>
                        </div>
                    ) : null}
                </div>
            </section>
        </div>
    );
}
