/**
 * Specialized Lab 2: On-Demand Kittel FMR Dynamics & Spin-Torque Spintronics
 * (`src/components/calculator/final/LabDynamicsSpintronics.tsx`).
 *
 * Splits `fmr-dynamics` and `spintronics` into independent selectable sub-modules so
 * dynamics/FFT and SOT/Zhang-Li kernels execute strictly on demand, with clear
 * `Basic | Advanced` differentiation and unified 3-section `(i)` info popovers.
 * Zero `U+2014` em-dashes.
 */

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Bi, biCopy } from '../../../utils/calculator/bi.ts';
import {
    checkSpintronicsConflictAsync,
    runDynamicsAsync,
    runFftWindowDiagnosticsAsync,
    runSotAsync,
    runZhangLiAsync,
} from '../../../utils/calculator/lazyEngines.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type { BilingualCopy } from '../../../utils/calculator/types.ts';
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
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalInputRow,
    FinalKpiBox,
    FinalPill,
    LabSubTabStrip,
    StandaloneInfoPopover,
    type LabSubTabItem,
} from './FinalPrimitives.tsx';
import { MathSym, RichBiProse } from './MathTokens.tsx';
import type { DynamicsSubTabId, FinalDisclosureMode } from './finalTypes.ts';

export interface LabDynamicsSpintronicsProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly activeSubTab?: DynamicsSubTabId;
    readonly onSelectSubTab?: (subTab: DynamicsSubTabId) => void;
}

const DYNAMICS_SUBTABS: ReadonlyArray<LabSubTabItem<DynamicsSubTabId>> = Object.freeze([
    {
        id: 'fmr-dynamics',
        indexLabel: '01',
        label: biCopy('Kittel FMR & Spin Waves', 'Kittel 铁磁共振与自旋波'),
        subtitle: biCopy(
            'OOP/IP resonance frequency, Gilbert linewidth & sinc-FFT sampling',
            '面外/面内饱和铁磁共振、洛伦兹线宽与 FFT 频谱采样诊断',
        ),
    },
    {
        id: 'spintronics',
        indexLabel: '02',
        label: biCopy('Spin-Orbit & Zhang-Li Torque', 'SOT 与 Zhang-Li 自旋力矩'),
        subtitle: biCopy(
            'Slonczewski SOT effective fields, spin-drift velocity & register check',
            '类阻尼/类场有效场、自旋漂移速度与全局寄存器冲突解耦',
        ),
    },
]);

const FMR_GEOM_LABEL: Readonly<Record<FmrGeometry, BilingualCopy>> = Object.freeze({
    OOP: biCopy('OOP (Normal)', '面外 (OOP)'),
    IP: biCopy('IP (In-Plane)', '面内 (IP)'),
    ellipsoid: biCopy('3D Ellipsoid', '三轴椭球'),
});

export function LabDynamicsSpintronics(props: LabDynamicsSpintronicsProps): JSX.Element {
    const { store, disclosureMode } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const f = store.fields;

    const [internalSubTab, setInternalSubTab] = useState<DynamicsSubTabId>(
        props.activeSubTab ?? 'fmr-dynamics',
    );
    const currentSubTab: DynamicsSubTabId = props.activeSubTab ?? internalSubTab;

    const handleSelectSubTab = (next: DynamicsSubTabId): void => {
        setInternalSubTab(next);
        props.onSelectSubTab?.(next);
    };

    const [fmrGeometry, setFmrGeometry] = useState<FmrGeometry>('OOP');
    const [dynOut, setDynOut] = useState<DynamicsOutput | null>(null);
    const [fftOut, setFftOut] = useState<FftWindowOutput | null>(null);
    const [sotOut, setSotOut] = useState<SotOutput | null>(null);
    const [zlOut, setZlOut] = useState<ZhangLiOutput | null>(null);
    const [conflictOut, setConflictOut] = useState<SpintronicsConflictCheck | null>(null);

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

    const effectiveFmrGeom: FmrGeometry =
        !isAdvanced && fmrGeometry === 'ellipsoid' ? 'OOP' : fmrGeometry;

    // On-demand execution: FMR dynamics & FFT diagnostics run ONLY when `fmr-dynamics` is active
    useEffect(() => {
        if (currentSubTab !== 'fmr-dynamics') return;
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
                geometry: effectiveFmrGeom,
                demagMode,
                ...(demagMode === 'aharoni-prism' && lx !== null && ly !== null && lz !== null
                    ? { dimensions: { Lx: lx, Ly: ly, Lz: lz } }
                    : {}),
                ...(effectiveFmrGeom === 'ellipsoid' &&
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

        if (isAdvanced && dtSample !== null && tTotal !== null && fMax !== null) {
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
        } else if (!isAdvanced) {
            setFftOut(null);
        }

        return () => {
            cancelled = true;
        };
    }, [
        currentSubTab,
        isAdvanced,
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
        effectiveFmrGeom,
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

    // On-demand execution: SOT & Zhang-Li kernels run ONLY when `spintronics` is active
    useEffect(() => {
        if (currentSubTab !== 'spintronics') return;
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
        currentSubTab,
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

    const visibleGeoms: readonly FmrGeometry[] = isAdvanced
        ? ['OOP', 'IP', 'ellipsoid']
        : ['OOP', 'IP'];

    return (
        <div
            id="cf-panel-dynamics-spintronics"
            role="tabpanel"
            aria-labelledby="cf-tab-dynamics-spintronics"
            class="space-y-3.5 min-w-0"
        >
            <LabSubTabStrip
                ariaLabel="Dynamics and Spintronics Sub-Modules"
                items={DYNAMICS_SUBTABS}
                activeId={currentSubTab}
                onSelect={handleSelectSubTab}
            />

            {/* ==============================================================
                SUB-MODULE 1: Kittel FMR Dynamics & Sinc-FFT Window
               ============================================================== */}
            {currentSubTab === 'fmr-dynamics' ? (
                <section
                    id="cf-subpanel-fmr-dynamics"
                    role="tabpanel"
                    aria-labelledby="cf-subtab-fmr-dynamics"
                    class="border border-border rounded bg-background overflow-hidden min-w-0"
                >
                    <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                        <div>
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi
                                    en="Kittel FMR Dispersion, Linewidth & Precession Scales"
                                    zh="Kittel 铁磁共振频率、阻尼线宽与进动特征时间"
                                />
                            </h2>
                            <div class="cf-sublabel text-text-muted">
                                <Bi
                                    en="Evaluates saturated OOP/IP resonance frequencies, Lorentzian linewidths, and Larmor precession period."
                                    zh="计算面外/面内饱和铁磁共振频率、洛伦兹线宽及 Larmor 进动周期（高级模式解锁 FFT 脉冲采样诊断）。"
                                />
                            </div>
                        </div>

                        <div class="flex items-center gap-1.5 flex-wrap">
                            {visibleGeoms.map((geom) => (
                                <button
                                    key={geom}
                                    type="button"
                                    aria-pressed={effectiveFmrGeom === geom ? 'true' : 'false'}
                                    onClick={() => setFmrGeometry(geom)}
                                    class={
                                        effectiveFmrGeom === geom ? BTN_SMALL_PRIMARY : BTN_SMALL
                                    }
                                >
                                    <Bi text={FMR_GEOM_LABEL[geom]} />
                                </button>
                            ))}
                            <StandaloneInfoPopover
                                infoId="in_fmr_geom"
                                symbolForAria="FMR saturation geometry"
                            />
                        </div>
                    </div>

                    <div class="p-3.5 space-y-3.5">
                        <div class="border border-border rounded divide-y divide-border overflow-hidden">
                            <FinalInputRow
                                store={store}
                                fieldKey="B_ext"
                                showSiPreview={isAdvanced}
                            />
                            <FinalInputRow store={store} fieldKey="alpha" />
                            {isAdvanced ? (
                                <FinalInputRow
                                    store={store}
                                    fieldKey="Delta_B0"
                                    showSiPreview
                                />
                            ) : null}
                        </div>

                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            <FinalKpiBox
                                symbol="f_OOP"
                                infoId="f_OOP"
                                label={biCopy('OOP Kittel FMR', '面外饱和 FMR')}
                                quantity={dynOut?.f_FMR_OOP}
                                siUnit="Hz"
                                engUnit="GHz"
                                store={store}
                                showSiCopy={isAdvanced}
                            />
                            <FinalKpiBox
                                symbol="f_IP"
                                infoId="f_IP"
                                label={biCopy('IP Kittel FMR', '面内饱和 FMR')}
                                quantity={dynOut?.f_FMR_IP}
                                siUnit="Hz"
                                engUnit="GHz"
                                store={store}
                                showSiCopy={isAdvanced}
                            />
                            <FinalKpiBox
                                symbol="dB_FWHM"
                                infoId="dB_FWHM"
                                label={biCopy('FWHM Linewidth', '半高全宽线宽')}
                                quantity={dynOut?.Delta_B_FWHM}
                                siUnit="T"
                                engUnit="mT"
                                store={store}
                                showSiCopy={isAdvanced}
                            />
                            <FinalKpiBox
                                symbol="T_Larmor"
                                infoId="T_Larmor"
                                label={biCopy('Larmor Period', '进动周期')}
                                quantity={dynOut?.T_Larmor}
                                siUnit="s"
                                engUnit="ps"
                                store={store}
                                showSiCopy={isAdvanced}
                            />
                            {isAdvanced ? (
                                <>
                                    <FinalKpiBox
                                        symbol="dB_pp"
                                        infoId="dB_pp"
                                        label={biCopy('Peak-to-Peak \u0394B', '微分峰峰线宽')}
                                        quantity={dynOut?.Delta_B_pp}
                                        siUnit="T"
                                        engUnit="mT"
                                        store={store}
                                        showSiCopy
                                    />
                                    <FinalKpiBox
                                        symbol="tau_rel"
                                        infoId="tau_rel"
                                        label={biCopy('Relaxation Time', '阻尼弛豫时间')}
                                        quantity={dynOut?.tau_rel}
                                        siUnit="s"
                                        engUnit="ns"
                                        store={store}
                                        showSiCopy
                                    />
                                    <FinalKpiBox
                                        symbol="D_sw"
                                        infoId="D_sw"
                                        label={biCopy('SW Stiffness', '自旋波刚度')}
                                        quantity={
                                            store.unitSystem.value === 'si'
                                                ? dynOut?.D_sw_E_SI
                                                : dynOut?.D_sw_meV_A2
                                        }
                                        siUnit={
                                            store.unitSystem.value === 'si' ? 'J*m^2' : 'meV*A^2'
                                        }
                                        store={store}
                                    />
                                    <FinalKpiBox
                                        symbol="mu_DW"
                                        infoId="mu_DW"
                                        label={biCopy('Wall Mobility', '畴壁迁移率')}
                                        quantity={dynOut?.mu_DW}
                                        siUnit="m/(s*T)"
                                        store={store}
                                    />
                                </>
                            ) : null}
                        </div>

                        {/* Advanced Only: Sinc-Pulse Ring-Down & FFT Sampling Diagnostics */}
                        {isAdvanced ? (
                            <div class="border border-border rounded bg-background overflow-hidden min-w-0">
                                <div class="px-3 py-2 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                                    <span class="cf-section-title text-xs text-foreground">
                                        <Bi
                                            en="Sinc-Pulse Ring-Down & FFT Sampling Diagnostics"
                                            zh="Sinc 脉冲激发与 FFT 频谱采样窗口诊断"
                                        />
                                    </span>
                                    {fftOut?.valid ? (
                                        <FinalPill tone={fftOut.aliasingWarning ? 'fail' : 'ok'}>
                                            {fftOut.aliasingWarning ? (
                                                <Bi en="Aliasing Risk" zh="频谱混叠警告" />
                                            ) : (
                                                <Bi en="Nyquist OK" zh="满足 Nyquist" />
                                            )}
                                        </FinalPill>
                                    ) : null}
                                </div>
                                <div class="p-3 space-y-3">
                                    <div class="border border-border rounded divide-y divide-border overflow-hidden">
                                        <FinalInputRow store={store} fieldKey="f_max" />
                                        <FinalInputRow store={store} fieldKey="dt_sample" />
                                        <FinalInputRow store={store} fieldKey="T_total" />
                                        <FinalInputRow store={store} fieldKey="t_0" />
                                        <FinalInputRow store={store} fieldKey="B_rf" />
                                    </div>
                                    {fftOut?.valid ? (
                                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                            <FinalKpiBox
                                                symbol="f_Nyq"
                                                infoId="f_Nyq"
                                                label={biCopy('Nyquist Cutoff', 'Nyquist 截止频率')}
                                                quantity={fftOut.f_Nyquist}
                                                siUnit="Hz"
                                                engUnit="GHz"
                                                store={store}
                                            />
                                            <FinalKpiBox
                                                symbol="df_FFT"
                                                infoId="df_FFT"
                                                label={biCopy(
                                                    'Frequency Resolution',
                                                    'FFT 频率分辨率',
                                                )}
                                                quantity={fftOut.df_res}
                                                siUnit="Hz"
                                                engUnit="MHz"
                                                store={store}
                                            />
                                            <FinalKpiBox
                                                symbol="N_samp"
                                                infoId="N_samp"
                                                label={biCopy('Total Time Samples', '总采样帧数')}
                                                quantity={fftOut.N_samples}
                                                siUnit=""
                                                store={store}
                                            />
                                        </div>
                                    ) : null}
                                </div>
                            </div>
                        ) : null}
                    </div>
                </section>
            ) : null}

            {/* ==============================================================
                SUB-MODULE 2: Interfacial SOT & Bulk Zhang-Li STT
               ============================================================== */}
            {currentSubTab === 'spintronics' ? (
                <section
                    id="cf-subpanel-spintronics"
                    role="tabpanel"
                    aria-labelledby="cf-subtab-spintronics"
                    class="border border-border rounded bg-background overflow-hidden min-w-0"
                >
                    <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                        <div>
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi
                                    en="Spin-Orbit Torque (SOT) & Bulk Zhang-Li STT"
                                    zh="界面自旋轨道力矩 (SOT) 与体相 Zhang-Li 自旋转移力矩"
                                />
                            </h2>
                            <div class="cf-sublabel text-text-muted">
                                <Bi
                                    en="Computes effective SOT fields and spin-drift velocity, automatically guarding MuMax3 Pol/J register collisions."
                                    zh="计算 SOT 等效有效场与自旋漂移速度，自动检测并解耦 MuMax3 全局 Pol/J 寄存器冲突。"
                                />
                            </div>
                        </div>

                        <div class="flex items-center gap-2 flex-wrap">
                            <button
                                type="button"
                                data-action="toggle-sot"
                                aria-pressed={enSot ? 'true' : 'false'}
                                onClick={() => {
                                    store.enableSot.value = !enSot;
                                }}
                                class={enSot ? BTN_SMALL_PRIMARY : BTN_SMALL}
                            >
                                <Bi
                                    en={enSot ? 'SOT: On' : 'SOT: Off'}
                                    zh={enSot ? 'SOT: 开' : 'SOT: 关'}
                                />
                            </button>
                            <button
                                type="button"
                                data-action="toggle-zhang-li"
                                aria-pressed={enZl ? 'true' : 'false'}
                                onClick={() => {
                                    store.enableZhangLi.value = !enZl;
                                }}
                                class={enZl ? BTN_SMALL_PRIMARY : BTN_SMALL}
                            >
                                <Bi
                                    en={enZl ? 'Zhang-Li: On' : 'Zhang-Li: Off'}
                                    zh={enZl ? 'Zhang-Li: 开' : 'Zhang-Li: 关'}
                                />
                            </button>
                        </div>
                    </div>

                    <div class="p-3.5 space-y-3">
                        {!enSot && !enZl ? (
                            <div class="border border-dashed border-border rounded p-4 text-xs text-text-muted text-center">
                                <Bi
                                    en="Enable 'SOT: On' or 'Zhang-Li: On' in this module header to configure current-driven spin-torque parameters and include them in exported .mx3 scripts."
                                    zh="开启本模块标题栏中的“SOT: 开”或“Zhang-Li: 开”开关以配置电流驱动自旋力矩参数，并自动写入导出的 .mx3 脚本。"
                                />
                            </div>
                        ) : (
                            <>
                                {conflictOut?.hasConflict ? (
                                    <div class="border border-dashed border-accent rounded p-2.5 text-xs cf-sublabel text-foreground">
                                        <Bi
                                            en="Combined SOT + Zhang-Li active: exported .mx3 scripts automatically decouple SOT via AddFieldTerm custom fields so global Pol and J registers never collide."
                                            zh="已同时启用 SOT 与 Zhang-Li：导出的 .mx3 脚本将自动通过 AddFieldTerm 自定义场解耦 SOT，避免覆盖全局 Pol 与 J 寄存器。"
                                        />
                                    </div>
                                ) : null}

                                {sotWarn.triggered && sotWarn.message ? (
                                    <div class="border border-dashed border-accent rounded p-2.5 text-xs cf-sublabel text-foreground">
                                        <RichBiProse text={sotWarn.message} />
                                    </div>
                                ) : null}

                                {zlWarn.triggered && zlWarn.message ? (
                                    <div class="border border-dashed border-accent rounded p-2.5 text-xs cf-sublabel text-foreground">
                                        <RichBiProse text={zlWarn.message} />
                                    </div>
                                ) : null}

                                <div class="border border-border rounded divide-y divide-border overflow-hidden">
                                    <FinalInputRow
                                        store={store}
                                        fieldKey="J"
                                        showSiPreview={isAdvanced}
                                    />
                                    {enSot ? (
                                        <>
                                            <FinalInputRow store={store} fieldKey="theta_SH" />
                                            {isAdvanced ? (
                                                <>
                                                    <FinalInputRow
                                                        store={store}
                                                        fieldKey="eta_FL"
                                                    />
                                                    <FinalInputRow
                                                        store={store}
                                                        fieldKey="t_FM"
                                                        showSiPreview
                                                    />
                                                </>
                                            ) : null}
                                        </>
                                    ) : null}
                                    {enZl ? (
                                        <>
                                            <FinalInputRow store={store} fieldKey="Pol" />
                                            {isAdvanced ? (
                                                <FinalInputRow store={store} fieldKey="xi" />
                                            ) : null}
                                        </>
                                    ) : null}
                                </div>

                                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                    {enSot && sotOut?.valid ? (
                                        <>
                                            <FinalKpiBox
                                                symbol="B_DL"
                                                infoId="B_DL"
                                                label={biCopy('Damping-Like Field', '类阻尼有效场')}
                                                quantity={sotOut.B_DL}
                                                siUnit="T"
                                                engUnit="mT"
                                                store={store}
                                                showSiCopy={isAdvanced}
                                            />
                                            <FinalKpiBox
                                                symbol="B_FL"
                                                infoId="B_FL"
                                                label={biCopy('Field-Like Field', '类场有效场')}
                                                quantity={sotOut.B_FL}
                                                siUnit="T"
                                                engUnit="mT"
                                                store={store}
                                                showSiCopy={isAdvanced}
                                            />
                                        </>
                                    ) : null}
                                    {enZl && zlOut?.valid ? (
                                        <FinalKpiBox
                                            symbol="u_LLG"
                                            infoId="u_LLG"
                                            label={biCopy('Spin-Drift Velocity', '自旋漂移速度')}
                                            quantity={zlOut.u_LLG}
                                            siUnit="m/s"
                                            store={store}
                                            showSiCopy={isAdvanced}
                                        />
                                    ) : null}
                                </div>

                                {isAdvanced ? (
                                    <div class="border border-border rounded bg-surface px-3 py-2 text-xs text-text-muted leading-snug">
                                        <Bi
                                            en="MuMax3 Register Mapping: Pure SOT maps to Slonczewski registers ("
                                            zh="MuMax3 寄存器映射：单独开启 SOT 时映射至 Slonczewski 寄存器 ("
                                        />
                                        <code class="cf-code">Lambda = 1</code>,{' '}
                                        <code class="cf-code">Pol</code> ={' '}
                                        <MathSym symbol="theta_SH" />,{' '}
                                        <code class="cf-code">EpsilonPrime</code> = 0.5·
                                        <MathSym symbol="eta_FL" />·<MathSym symbol="theta_SH" />,{' '}
                                        <code class="cf-code">J</code> = (0, 0,{' '}
                                        <MathSym symbol="J" />),{' '}
                                        <code class="cf-code">DisableZhangLiTorque = true</code>
                                        <Bi
                                            en="). When combined with Zhang-Li STT, SOT is emitted via "
                                            zh=")；与 Zhang-Li 同时启用时自动通过 "
                                        />
                                        <code class="cf-code">AddFieldTerm</code>
                                        <Bi
                                            en=" so global Pol and in-plane J remain dedicated to Zhang-Li."
                                            zh=" 自定义有效场解耦，保留全局 Pol 与面内 J 给 Zhang-Li。"
                                        />
                                    </div>
                                ) : null}
                            </>
                        )}
                    </div>
                </section>
            ) : null}
        </div>
    );
}
