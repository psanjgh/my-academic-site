/**
 * Module Tab 03: FMR Dynamics, Sinc-FFT Ring-Down Diagnostics & Spintronics
 * (`src/components/calculator/v1/TabDynamicsSpintronics.tsx`).
 *
 * Lazy-loads `dynamics.ts` and `spintronics.ts` via `lazyEngines.ts` strictly
 * when this tab is mounted/active.
 */

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
    Bi,
    biCopy,
    checkSpintronicsConflictAsync,
    runDynamicsAsync,
    runFftWindowDiagnosticsAsync,
    runSotAsync,
    runZhangLiAsync,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import type {
    DynamicsOutput,
    FftWindowOutput,
    FmrGeometry,
    GammaConfig,
    SotOutput,
    SpintronicsConflictCheck,
    ZhangLiOutput,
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

export interface TabDynamicsSpintronicsProps {
    readonly store: CalculatorStore;
    readonly disclosureMode?: V1DisclosureMode;
}

export function TabDynamicsSpintronics(props: TabDynamicsSpintronicsProps): JSX.Element {
    const { store, disclosureMode = 'basic' } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const f = store.fields;
    const unitMode = store.unitSystem.value;
    const isWide = store.wideView.value;

    const [fmrGeometry, setFmrGeometry] = useState<FmrGeometry>('OOP');
    const [showFftControls, setShowFftControls] = useState(false);
    const [dynOut, setDynOut] = useState<DynamicsOutput | null>(null);
    const [fftOut, setFftOut] = useState<FftWindowOutput | null>(null);
    const [sotOut, setSotOut] = useState<SotOutput | null>(null);
    const [zlOut, setZlOut] = useState<ZhangLiOutput | null>(null);
    const [conflictOut, setConflictOut] = useState<SpintronicsConflictCheck | null>(null);

    // Read reactive signals during render so Preact schedules `useEffect` updates cleanly
    const ms = f.M_s.siValue.value;
    const aex = f.A_ex.siValue.value;
    const ku1 = f.K_u1.siValue.value;
    const alpha = f.alpha.siValue.value;
    const gFac = f.g_factor.siValue.value;
    const gammaMode = store.gammaMode.value;
    const fallbackGamma = store.confirmedFallbackGamma.value;
    const demagMode = store.demagMode.value;
    const lx = f.Lx.siValue.value;
    const ly = f.Ly.siValue.value;
    const lz = f.Lz.siValue.value;

    const bExt = f.B_ext.siValue.value;
    const deltaB0 = f.Delta_B0.siValue.value;
    const bRf = f.B_rf.siValue.value;
    const fMax = f.f_max.siValue.value;
    const dtSample = f.dt_sample.siValue.value;
    const tTotal = f.T_total.siValue.value;
    const t0 = f.t_0.siValue.value;

    const enSot = store.enableSot.value;
    const enZl = store.enableZhangLi.value;
    const thetaSh = f.theta_SH.siValue.value;
    const etaFl = f.eta_FL.siValue.value;
    const jCurr = f.J.siValue.value;
    const tFm = f.t_FM.siValue.value;
    const nz = f.Nz.siValue.value;
    const dz = f.dz.siValue.value;
    const pol = f.Pol.siValue.value;
    const xi = f.xi.siValue.value;

    const sotWarn = store.sotThicknessWarning.value;
    const zlWarn = store.zhangLiGFactorWarning.value;
    const staticsLive = store.coreStatics.value;
    const bKeffLive = staticsLive?.B_Keff.value ?? null;
    const demagNx = staticsLive?.demag.Nx.value ?? null;
    const demagNy = staticsLive?.demag.Ny.value ?? null;
    const demagNz = staticsLive?.demag.Nz.value ?? null;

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

        if (ms !== null && aex !== null && ku1 !== null && bExt !== null && alpha !== null) {
            void runDynamicsAsync({
                M_s: ms,
                A_ex: aex,
                K_u1: ku1,
                B_ext: bExt,
                alpha,
                geometry: fmrGeometry,
                demagMode,
                ...(demagMode === 'aharoni-prism' && lx !== null && ly !== null && lz !== null
                    ? { dimensions: { Lx: lx, Ly: ly, Lz: lz } }
                    : {}),
                ...(fmrGeometry === 'ellipsoid' &&
                demagNx !== null &&
                demagNy !== null &&
                demagNz !== null
                    ? { ellipsoidDemag: { Nx: demagNx, Ny: demagNy, Nz: demagNz } }
                    : {}),
                ...(resolvedGamma !== undefined ? { gamma: resolvedGamma } : {}),
                ...(deltaB0 !== null ? { Delta_B0: deltaB0 } : {}),
            }).then((res) => {
                if (!cancelled) setDynOut(res);
            });
        } else {
            setDynOut(null);
        }

        if (dtSample !== null && tTotal !== null && fMax !== null) {
            void runFftWindowDiagnosticsAsync({
                dt_sample: dtSample,
                T_total: tTotal,
                f_max: fMax,
                ...(bRf !== null ? { B_rf: bRf } : {}),
                ...(bKeffLive !== null ? { B_Keff: bKeffLive } : {}),
                ...(bExt !== null ? { B_static: bExt } : {}),
                ...(t0 !== null ? { t_0: t0 } : {}),
            }).then((res) => {
                if (!cancelled) setFftOut(res);
            });
        } else {
            setFftOut(null);
        }

        return () => {
            cancelled = true;
        };
    }, [
        ms,
        aex,
        ku1,
        alpha,
        gFac,
        gammaMode,
        fallbackGamma,
        demagMode,
        lx,
        ly,
        lz,
        bExt,
        deltaB0,
        fmrGeometry,
        dtSample,
        tTotal,
        fMax,
        bRf,
        t0,
        bKeffLive,
        demagNx,
        demagNy,
        demagNz,
    ]);

    useEffect(() => {
        let cancelled = false;

        void checkSpintronicsConflictAsync({
            enableSlonczewski: enSot,
            enableZhangLi: enZl,
        }).then((res) => {
            if (!cancelled) setConflictOut(res);
        });

        const effTfm = tFm ?? (nz !== null && dz !== null ? nz * dz : null);
        if (enSot && ms !== null && effTfm !== null && jCurr !== null && thetaSh !== null) {
            void runSotAsync({
                M_s: ms,
                t_FM: effTfm,
                J: jCurr,
                theta_SH: thetaSh,
                ...(etaFl !== null ? { eta_FL: etaFl } : {}),
                ...(alpha !== null ? { alpha } : {}),
                enableZhangLi: enZl,
            }).then((res) => {
                if (!cancelled) setSotOut(res);
            });
        } else {
            setSotOut(null);
        }

        const resolvedGamma: GammaConfig | undefined =
            gammaMode === 'g-factor'
                ? gFac !== null && gFac > 0
                    ? { mode: 'g-factor', g: gFac }
                    : fallbackGamma !== null
                      ? { mode: fallbackGamma }
                      : undefined
                : { mode: gammaMode };

        if (enZl && ms !== null && jCurr !== null && pol !== null) {
            void runZhangLiAsync({
                M_s: ms,
                J: jCurr,
                Pol: pol,
                ...(xi !== null ? { xi } : {}),
                ...(alpha !== null ? { alpha } : {}),
                ...(resolvedGamma !== undefined ? { gamma: resolvedGamma } : {}),
                enableSlonczewski: enSot,
            }).then((res) => {
                if (!cancelled) setZlOut(res);
            });
        } else {
            setZlOut(null);
        }

        return () => {
            cancelled = true;
        };
    }, [
        enSot,
        enZl,
        ms,
        alpha,
        thetaSh,
        etaFl,
        jCurr,
        tFm,
        nz,
        dz,
        pol,
        xi,
        gammaMode,
        gFac,
        fallbackGamma,
    ]);

    const hasFftDraftErr =
        f.B_rf.validationError.value !== null ||
        f.f_max.validationError.value !== null ||
        f.dt_sample.validationError.value !== null ||
        f.T_total.validationError.value !== null ||
        f.t_0.validationError.value !== null;

    const hasSotDraftErr =
        f.J.validationError.value !== null ||
        f.theta_SH.validationError.value !== null ||
        f.eta_FL.validationError.value !== null ||
        f.t_FM.validationError.value !== null;

    const hasZlDraftErr =
        f.Pol.validationError.value !== null || f.xi.validationError.value !== null;

    return (
        <div
            id="v1-panel-dynamics-spintronics"
            role="tabpanel"
            aria-labelledby="v1-tab-dynamics-spintronics"
            class="space-y-5 min-w-0"
        >
            {/* Zone 1: Kittel FMR Dynamics & Sinc-FFT Ring-Down Window */}
            <section class="border border-border rounded bg-background overflow-hidden">
                <div class="px-4 py-2.5 bg-background border-b border-border flex items-center justify-between gap-2 flex-wrap">
                    <div>
                        <h2 class="text-sm font-bold m-0">
                            <Bi
                                en="1. Kittel FMR Dispersion, Spin-Wave Stiffness & Sinc-FFT Window"
                                zh="1. Kittel 铁磁共振、自旋波刚度与 Sinc-FFT 采样窗口诊断"
                            />
                        </h2>
                        <div class="text-xs text-text-muted">
                            <Bi
                                en="Evaluates saturated OOP/IP resonance frequencies, Lorentzian linewidths, domain-wall mobility, and Nyquist/sinc ring-down limits."
                                zh="计算面外/面内饱和铁磁共振频率、Lorentz 线宽、畴壁迁移率及 Nyquist/sinc 脉冲采样判据。"
                            />
                        </div>
                    </div>

                    <div class="flex items-center gap-1">
                        {(['OOP', 'IP', 'ellipsoid'] as const).map((geom) => (
                            <button
                                key={geom}
                                type="button"
                                onClick={() => setFmrGeometry(geom)}
                                class={fmrGeometry === geom ? BTN_PRIMARY : BTN_SECONDARY}
                            >
                                {geom}
                            </button>
                        ))}
                    </div>
                </div>

                <div class="p-4 space-y-4">
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <NumericFieldCard
                            field={f.B_ext}
                            store={store}
                            compact
                            showExtendedMeta={isAdvanced}
                        />
                        <NumericFieldCard
                            field={f.alpha}
                            store={store}
                            compact
                            showExtendedMeta={isAdvanced}
                        />
                        <NumericFieldCard
                            field={f.Delta_B0}
                            store={store}
                            compact
                            showExtendedMeta={isAdvanced}
                        />
                    </div>

                    {/* Dynamics KPI Outputs */}
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-border">
                        <KpiCard
                            symbol="f_OOP"
                            label={biCopy('OOP Kittel FMR', '面外饱和 FMR')}
                            quantity={dynOut?.f_FMR_OOP}
                            siUnit="Hz"
                            engUnit="GHz"
                            unitSystem={unitMode}
                            showSiCopy={isAdvanced}
                        />
                        <KpiCard
                            symbol="f_IP"
                            label={biCopy('IP Kittel FMR', '面内饱和 FMR')}
                            quantity={dynOut?.f_FMR_IP}
                            siUnit="Hz"
                            engUnit="GHz"
                            unitSystem={unitMode}
                            showSiCopy={isAdvanced}
                        />
                        <KpiCard
                            symbol="dB_FWHM"
                            label={biCopy('FWHM Linewidth', '半高全宽线宽')}
                            quantity={dynOut?.Delta_B_FWHM}
                            siUnit="T"
                            engUnit="mT"
                            unitSystem={unitMode}
                            showSiCopy={isAdvanced}
                        />
                        <KpiCard
                            symbol="dB_pp"
                            label={biCopy('Peak-to-Peak dB', '微分峰峰线宽')}
                            quantity={dynOut?.Delta_B_pp}
                            siUnit="T"
                            engUnit="mT"
                            unitSystem={unitMode}
                            showSiCopy={isAdvanced}
                        />
                        <KpiCard
                            symbol="T_Larmor"
                            label={biCopy('Larmor Period', '进动周期')}
                            quantity={dynOut?.T_Larmor}
                            siUnit="s"
                            engUnit="ps"
                            unitSystem={unitMode}
                            showSiCopy={isAdvanced}
                        />
                        <KpiCard
                            symbol="tau_rel"
                            label={biCopy('Relaxation Time', '弛豫时间')}
                            quantity={dynOut?.tau_rel}
                            siUnit="s"
                            engUnit="ns"
                            unitSystem={unitMode}
                            showSiCopy={isAdvanced}
                        />
                        <KpiCard
                            symbol="D_sw"
                            label={biCopy('SW Stiffness (meV*A^2)', '自旋波刚度')}
                            quantity={dynOut?.D_sw_meV_A2}
                            siUnit=""
                            unitSystem={unitMode}
                            showSiCopy={isAdvanced}
                        />
                        <KpiCard
                            symbol="mu_DW"
                            label={biCopy('Wall Mobility [m/(s*T)]', '畴壁迁移率')}
                            quantity={dynOut?.mu_DW}
                            siUnit=""
                            unitSystem={unitMode}
                            showSiCopy={isAdvanced}
                        />
                    </div>

                    {/* Structured Sinc-Pulse FFT Ring-Down Sub-Zone */}
                    <div class="border border-border rounded bg-background p-3 space-y-3">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <div class="flex items-center gap-2 flex-wrap">
                                <span class="text-xs font-bold text-foreground">
                                    <Bi
                                        en="Sinc-Pulse FFT Ring-Down Window"
                                        zh="Sinc 脉冲激发与 FFT 采样窗口"
                                    />
                                </span>
                                {fftOut?.valid ? (
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <StatusBadge
                                            tier={fftOut.aliasingWarning ? 'fail' : 'pass'}
                                            prefix="NYQUIST"
                                            label={fftOut.aliasingWarning ? 'ALIASING' : 'OK'}
                                        />
                                        <StatusBadge
                                            tier={fftOut.linearRegimeWarning ? 'warn' : 'pass'}
                                            prefix="LINEARITY"
                                            label={
                                                fftOut.linearRegimeWarning ? 'NONLINEAR RF' : 'OK'
                                            }
                                        />
                                        <StatusBadge
                                            tier={fftOut.sincTruncationWarning ? 'warn' : 'pass'}
                                            prefix="SINC"
                                            label={
                                                fftOut.sincTruncationWarning ? 'TRUNCATED' : 'OK'
                                            }
                                        />
                                    </div>
                                ) : null}
                            </div>

                            {!isAdvanced ? (
                                <button
                                    type="button"
                                    aria-expanded={showFftControls}
                                    onClick={() => setShowFftControls(!showFftControls)}
                                    class={BTN_MICRO}
                                >
                                    {showFftControls ? (
                                        <Bi en="Hide Sampling Inputs" zh="收起采样参数" />
                                    ) : (
                                        <Bi en="Edit Sampling Inputs" zh="编辑采样窗口参数" />
                                    )}
                                </button>
                            ) : null}
                        </div>

                        {isAdvanced || showFftControls || hasFftDraftErr ? (
                            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                <NumericFieldCard
                                    field={f.B_rf}
                                    store={store}
                                    compact
                                    showExtendedMeta={isAdvanced}
                                />
                                <NumericFieldCard
                                    field={f.f_max}
                                    store={store}
                                    compact
                                    showExtendedMeta={isAdvanced}
                                />
                                <NumericFieldCard
                                    field={f.dt_sample}
                                    store={store}
                                    compact
                                    showExtendedMeta={isAdvanced}
                                />
                                <NumericFieldCard
                                    field={f.T_total}
                                    store={store}
                                    compact
                                    showExtendedMeta={isAdvanced}
                                />
                                <NumericFieldCard
                                    field={f.t_0}
                                    store={store}
                                    compact
                                    showExtendedMeta={isAdvanced}
                                />
                            </div>
                        ) : null}

                        {fftOut?.valid ? (
                            <>
                                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                    <KpiCard
                                        symbol="f_Nyquist"
                                        label={biCopy('Nyquist Cutoff 1/(2*dt)', 'Nyquist 截止频率')}
                                        quantity={fftOut.f_Nyquist}
                                        siUnit="Hz"
                                        engUnit="GHz"
                                        unitSystem={unitMode}
                                        showSiCopy={isAdvanced}
                                    />
                                    <KpiCard
                                        symbol="df_res"
                                        label={biCopy('FFT Bin Resolution 1/T', '频谱分辨率 1/T')}
                                        quantity={fftOut.df_res}
                                        siUnit="Hz"
                                        engUnit="GHz"
                                        unitSystem={unitMode}
                                        showSiCopy={isAdvanced}
                                    />
                                    <KpiCard
                                        symbol="N_samples"
                                        label={biCopy('Table Sample Count', '总采样步数')}
                                        quantity={fftOut.N_samples}
                                        siUnit=""
                                        unitSystem={unitMode}
                                        showSiCopy={isAdvanced}
                                    />
                                </div>
                                {fftOut.warnings.length > 0 ? (
                                    <ul class="m-0 pl-4 text-xs text-foreground space-y-1">
                                        {fftOut.warnings.map((w, i) => (
                                            <li key={i} class="m-0">
                                                {w}
                                            </li>
                                        ))}
                                    </ul>
                                ) : null}
                            </>
                        ) : null}
                    </div>
                </div>
            </section>

            {/* Zone 2: Spintronics (Interfacial SOT & Bulk Zhang-Li STT) */}
            <section class="border border-border rounded bg-background overflow-hidden">
                <div class="px-4 py-2.5 bg-background border-b border-border flex items-center justify-between gap-2 flex-wrap">
                    <div>
                        <h2 class="text-sm font-bold m-0">
                            <Bi
                                en="2. Spintronics: Interfacial SOT & Bulk Zhang-Li STT"
                                zh="2. 自旋电子力矩：界面自旋轨道力矩 (SOT) 与体相 Zhang-Li STT"
                            />
                        </h2>
                        <div class="text-xs text-text-muted">
                            <Bi
                                en="Enable SOT and/or Zhang-Li to compute effective torque fields, drift velocities, and include torque blocks in .mx3 exports."
                                zh="启用界面 SOT 或体相 Zhang-Li 以计算等效阻尼/类场力矩、自旋漂移速度，并自动写入 .mx3 导出脚本。"
                            />
                        </div>
                    </div>

                    <div class="flex items-center gap-2 flex-wrap">
                        <button
                            type="button"
                            onClick={() => {
                                store.enableSot.value = !store.enableSot.value;
                            }}
                            class={enSot ? BTN_PRIMARY : BTN_SECONDARY}
                        >
                            <Bi
                                en={enSot ? 'SOT: Enabled' : 'Enable SOT'}
                                zh={enSot ? 'SOT: 已启用' : '启用界面 SOT'}
                            />
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                store.enableZhangLi.value = !store.enableZhangLi.value;
                            }}
                            class={enZl ? BTN_PRIMARY : BTN_SECONDARY}
                        >
                            <Bi
                                en={enZl ? 'Zhang-Li: Enabled' : 'Enable Zhang-Li'}
                                zh={enZl ? 'Zhang-Li: 已启用' : '启用体相 Zhang-Li'}
                            />
                        </button>
                    </div>
                </div>

                <div class="p-4 space-y-4">
                    {/* Register Conflict Guard */}
                    {conflictOut?.hasConflict ? (
                        <div class="border border-dashed border-foreground rounded p-2.5 text-xs space-y-1">
                            <div class="flex items-center gap-2 flex-wrap">
                                <StatusBadge tier="warn" prefix="MUMAX3 REGISTER CONFLICT GUARD" />
                                <strong class="text-foreground">
                                    <Bi
                                        en="Simultaneous SOT + Zhang-Li detected: .mx3 exporter automatically switches SOT to AddFieldTerm (custom-field) to avoid global J / Pol collision."
                                        zh="检测到同时启用 SOT 与 Zhang-Li：.mx3 导出器已自动将 SOT 切换为 AddFieldTerm 自定义场形式，防止全局 J 与 Pol 寄存器相互覆盖。"
                                    />
                                </strong>
                            </div>
                            {conflictOut.warning ? (
                                <div class="text-text-muted font-mono text-[11px]">
                                    {conflictOut.warning}
                                </div>
                            ) : null}
                        </div>
                    ) : null}

                    {/* SOT Thickness Mismatch Caveat */}
                    {sotWarn.triggered && sotWarn.message ? (
                        <div class="border border-dashed border-foreground rounded p-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                            <div class="space-y-0.5">
                                <StatusBadge tier="warn" prefix="SOT THICKNESS MISMATCH" />
                                <div class="text-foreground mt-1">
                                    <Bi text={sotWarn.message} />
                                </div>
                            </div>
                            {sotWarn.meshThickness_m !== null ? (
                                <button
                                    type="button"
                                    onClick={() => f.t_FM.setSiValue(sotWarn.meshThickness_m)}
                                    class={`${BTN_MICRO} shrink-0`}
                                >
                                    <Bi en="Sync t_FM = Nz*dz" zh="同步 t_FM = Nz*dz" />
                                </button>
                            ) : null}
                        </div>
                    ) : null}

                    {/* Zhang-Li g != 2 Drift-Velocity Caveat */}
                    {zlWarn.message !== null && enZl ? (
                        <div
                            class={`rounded p-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs ${
                                zlWarn.triggered
                                    ? 'border-2 border-foreground'
                                    : 'border border-dashed border-border'
                            }`}
                        >
                            <div class="space-y-0.5">
                                <StatusBadge
                                    tier={zlWarn.triggered ? 'warn' : 'na'}
                                    prefix="ZHANG-LI g != 2 DRIFT OFFSET"
                                />
                                <div class="text-foreground mt-1">
                                    <Bi text={zlWarn.message} />
                                </div>
                            </div>
                            {zlWarn.compensatedMuMax3Pol !== null ? (
                                <button
                                    type="button"
                                    onClick={() => f.Pol.setSiValue(zlWarn.compensatedMuMax3Pol)}
                                    class={`${BTN_MICRO} shrink-0`}
                                >
                                    <Bi
                                        en={`Scale Pol -> ${Number(zlWarn.compensatedMuMax3Pol.toPrecision(4))}`}
                                        zh={`缩放 Pol -> ${Number(zlWarn.compensatedMuMax3Pol.toPrecision(4))}`}
                                    />
                                </button>
                            ) : null}
                        </div>
                    ) : null}

                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {/* SOT Sub-Panel */}
                        <div class="border border-border rounded bg-background p-3.5 space-y-3">
                            <div class="flex items-center justify-between">
                                <h3 class="text-xs font-bold m-0">
                                    <Bi
                                        en="Interfacial Spin-Orbit Torque (SOT)"
                                        zh="界面自旋轨道力矩 (SOT)"
                                    />
                                </h3>
                                <StatusBadge
                                    tier={enSot ? 'pass' : 'na'}
                                    label={enSot ? 'ACTIVE' : 'OFF'}
                                />
                            </div>
                            {enSot || isAdvanced || hasSotDraftErr ? (
                                <>
                                    <div
                                        class={`grid grid-cols-1 ${
                                            isWide ? 'sm:grid-cols-2' : ''
                                        } gap-2.5`}
                                    >
                                        <NumericFieldCard
                                            field={f.J}
                                            store={store}
                                            compact
                                            showExtendedMeta={isAdvanced}
                                        />
                                        <NumericFieldCard
                                            field={f.theta_SH}
                                            store={store}
                                            compact
                                            showExtendedMeta={isAdvanced}
                                        />
                                        <NumericFieldCard
                                            field={f.eta_FL}
                                            store={store}
                                            compact
                                            showExtendedMeta={isAdvanced}
                                        />
                                        <NumericFieldCard
                                            field={f.t_FM}
                                            store={store}
                                            compact
                                            showExtendedMeta={isAdvanced}
                                        />
                                    </div>
                                    {sotOut?.valid ? (
                                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-border">
                                            <KpiCard
                                                symbol="B_DL"
                                                label={biCopy('Damping-Like', '类阻尼场')}
                                                quantity={sotOut.B_DL}
                                                siUnit="T"
                                                engUnit="mT"
                                                unitSystem={unitMode}
                                                showSiCopy={isAdvanced}
                                            />
                                            <KpiCard
                                                symbol="B_FL"
                                                label={biCopy('Field-Like', '类场有效场')}
                                                quantity={sotOut.B_FL}
                                                siUnit="T"
                                                engUnit="mT"
                                                unitSystem={unitMode}
                                                showSiCopy={isAdvanced}
                                            />
                                            <KpiCard
                                                symbol="eta/alpha"
                                                label={biCopy('eta_FL / alpha', '比值 eta/alpha')}
                                                quantity={sotOut.eta_FL_over_alpha}
                                                siUnit=""
                                                unitSystem={unitMode}
                                                showSiCopy={isAdvanced}
                                            />
                                        </div>
                                    ) : null}
                                </>
                            ) : (
                                <div class="text-xs text-text-muted">
                                    <Bi
                                        en="Click 'Enable SOT' above to configure current density J, spin Hall angle theta_SH, and effective SOT fields."
                                        zh="点击上方“启用界面 SOT”以配置电流密度 J、自旋霍尔角 theta_SH 及类阻尼/类场有效场。"
                                    />
                                </div>
                            )}
                        </div>

                        {/* Zhang-Li Sub-Panel */}
                        <div class="border border-border rounded bg-background p-3.5 space-y-3">
                            <div class="flex items-center justify-between">
                                <h3 class="text-xs font-bold m-0">
                                    <Bi
                                        en="Bulk Adiabatic / Non-Adiabatic Zhang-Li STT"
                                        zh="体相绝热/非绝热 Zhang-Li 自旋转移力矩"
                                    />
                                </h3>
                                <StatusBadge
                                    tier={enZl ? 'pass' : 'na'}
                                    label={enZl ? 'ACTIVE' : 'OFF'}
                                />
                            </div>
                            {enZl || isAdvanced || hasZlDraftErr ? (
                                <>
                                    <div
                                        class={`grid grid-cols-1 ${
                                            isWide ? 'sm:grid-cols-2' : ''
                                        } gap-2.5`}
                                    >
                                        {!enSot ? (
                                            <NumericFieldCard
                                                field={f.J}
                                                store={store}
                                                compact
                                                showExtendedMeta={isAdvanced}
                                            />
                                        ) : null}
                                        <NumericFieldCard
                                            field={f.Pol}
                                            store={store}
                                            compact
                                            showExtendedMeta={isAdvanced}
                                        />
                                        <NumericFieldCard
                                            field={f.xi}
                                            store={store}
                                            compact
                                            showExtendedMeta={isAdvanced}
                                        />
                                    </div>
                                    {zlOut?.valid ? (
                                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-border">
                                            <KpiCard
                                                symbol="u_LLG"
                                                label={biCopy('Drift u_LLG [m/s]', '物理漂移速度')}
                                                quantity={zlOut.u_LLG}
                                                siUnit=""
                                                unitSystem={unitMode}
                                                showSiCopy={isAdvanced}
                                            />
                                            <KpiCard
                                                symbol="u_mx3"
                                                label={biCopy('MuMax3 (g=2) [m/s]', 'MuMax3 内核速度')}
                                                quantity={zlOut.u_mx3}
                                                siUnit=""
                                                unitSystem={unitMode}
                                                showSiCopy={isAdvanced}
                                            />
                                            <KpiCard
                                                symbol="xi/alpha"
                                                label={biCopy('Ratio xi / alpha', '非绝热比')}
                                                quantity={zlOut.xi_over_alpha}
                                                siUnit=""
                                                unitSystem={unitMode}
                                                showSiCopy={isAdvanced}
                                            />
                                        </div>
                                    ) : null}
                                </>
                            ) : (
                                <div class="text-xs text-text-muted">
                                    <Bi
                                        en="Click 'Enable Zhang-Li' above to configure spin polarization Pol, non-adiabaticity xi, and drift velocity u."
                                        zh="点击上方“启用体相 Zhang-Li”以配置自旋极化率 Pol、非绝热参数 xi 与自旋漂移速度 u。"
                                    />
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </section>
        </div>
    );
}
