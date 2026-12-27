import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    biCopy,
    localeSignal,
    runGuidedMeshAdvisorAsync,
    UnitLabel,
    WALL_ANGLE_TARGET_DEG,
    type BilingualCopy,
    type CalculatorStore,
    type WallAngleSamplingStatus,
} from '../../../utils/calculator/index.ts';
import type { GuidedMeshAdvisorResult } from '../../../utils/micromag/diagnostics.ts';
import type { QuantityResult } from '../../../utils/micromag/types.ts';
import type { DisclosureMode, MonoBadgeTone } from './formatters.ts';
import {
    copyTextSafe,
    formatCompactNumber,
    formatDeltaPillText,
    formatQuantityForInspector,
    getMonoBadgeClass,
    gradePrefix,
    gradeToTone,
} from './formatters.ts';
import { PromotionGateBanner } from './PromotionGateBanner.tsx';
import type { SnapshotExportDockProps } from './SnapshotExportDock.tsx';
import { SvgPlotView } from './SvgPlotView.tsx';

export interface LiveTelemetryInspectorProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: DisclosureMode;
    readonly onFocusSkyrmionSolver: () => void;
    readonly onOpenPlotsWorkspace: () => void;
    readonly onCommitPlots: () => void;
}

interface MetricSpec {
    readonly id: string;
    readonly symbol: string;
    readonly label: BilingualCopy;
    readonly shortLabel: BilingualCopy;
    readonly quantity: QuantityResult | null | undefined;
    readonly siUnit: string;
    readonly engUnit: string;
}

function wallStatusTone(status: WallAngleSamplingStatus): MonoBadgeTone {
    switch (status) {
        case 'pass':
            return 'ok';
        case 'refinement-advisory':
            return 'warn';
        case 'undersampled':
            return 'fail';
        case 'na':
        case 'invalid':
            return 'muted';
    }
}

function wallStatusPrefix(status: WallAngleSamplingStatus): string {
    switch (status) {
        case 'pass':
            return '[PASS <= 20 deg]';
        case 'refinement-advisory':
            return '[ADVISORY > 20 deg]';
        case 'undersampled':
            return '[UNDERSAMPLED]';
        case 'na':
            return '[N/A]';
        case 'invalid':
            return '[INVALID]';
    }
}

export function LiveTelemetryInspector({
    store,
    disclosureMode,
    onFocusSkyrmionSolver,
    onOpenPlotsWorkspace,
    onCommitPlots,
}: LiveTelemetryInspectorProps): JSX.Element {
    const [isAllScalesOpen, setIsAllScalesOpen] = useState(false);
    const [isMeshDetailsOpen, setIsMeshDetailsOpen] = useState(false);
    const [isPlotPeekOpen, setIsPlotPeekOpen] = useState(false);
    const [isExportDockOpen, setIsExportDockOpen] = useState(false);
    const [ExportDockComp, setExportDockComp] = useState<
        ((props: SnapshotExportDockProps) => JSX.Element) | null
    >(null);

    const prefetchExportDock = (): void => {
        if (ExportDockComp !== null) {
            return;
        }
        void import('./SnapshotExportDock.tsx').then((mod) => {
            setExportDockComp(() => mod.SnapshotExportDock);
        });
    };

    const [copiedMetricId, setCopiedMetricId] = useState<string | null>(null);
    const [advisorResult, setAdvisorResult] = useState<GuidedMeshAdvisorResult | null>(null);
    const [advisorBusy, setAdvisorBusy] = useState(false);

    const statics = store.coreStatics.value;
    const meshHealth = store.meshHealth.value;
    const thickFlake = store.thickFlake1DCaveat.value;
    const unitMode = store.unitSystem.value;
    const isWide = store.wideView.value;
    const kpiGridClass = isWide
        ? 'grid grid-cols-2 sm:grid-cols-3 gap-2'
        : 'grid grid-cols-2 gap-2';
    const extMetricGridClass = isWide
        ? 'grid grid-cols-2 sm:grid-cols-3 gap-2'
        : 'grid grid-cols-2 gap-2';
    const comparison = store.activeSnapshotComparison.value;
    const committedPlots = store.committedPlots.value;
    const skyrmionEnergyPlot = store.skyrmionEnergyPlot.value;
    const mx3Gate = store.promotionReadiness.mx3Codegen.value;
    const locale = localeSignal.value;

    const handleCopyMetric = (id: string, copyText: string | null): void => {
        if (!copyText) return;
        void copyTextSafe(copyText).then((ok) => {
            if (ok) {
                setCopiedMetricId(id);
                setTimeout(() => {
                    setCopiedMetricId((cur) => (cur === id ? null : cur));
                }, 1100);
            }
        });
    };

    const handleRunInlineMeshAdvisor = (): void => {
        const nx = store.fields.Nx.siValue.value;
        const ny = store.fields.Ny.siValue.value;
        const nz = store.fields.Nz.siValue.value;
        const dx = store.fields.dx.siValue.value;
        const dy = store.fields.dy.siValue.value;
        const dz = store.fields.dz.siValue.value;
        if (
            !statics ||
            !statics.valid ||
            nx === null ||
            ny === null ||
            nz === null ||
            dx === null ||
            dy === null ||
            dz === null
        ) {
            return;
        }
        setAdvisorBusy(true);
        void runGuidedMeshAdvisorAsync({
            Nx: nx,
            Ny: ny,
            Nz: nz,
            dx: dx,
            dy: dy,
            dz: dz,
            PBC_x: store.fields.PBC_x.siValue.value ?? 0,
            PBC_y: store.fields.PBC_y.siValue.value ?? 0,
            PBC_z: store.fields.PBC_z.siValue.value ?? 0,
            statics,
            ...(meshHealth ? { baselineMesh: meshHealth.raw } : {}),
        })
            .then((res) => {
                setAdvisorResult(res);
                setAdvisorBusy(false);
            })
            .catch(() => {
                setAdvisorBusy(false);
            });
    };

    // Primary 6 High-Signal Level-0 KPIs
    const primaryKpis: readonly MetricSpec[] = statics
        ? [
              {
                  id: 'l_ex',
                  symbol: 'l_ex',
                  shortLabel: biCopy('Exchange', '交换长度'),
                  label: biCopy('Magnetostatic Exchange Length', '静磁交换长度'),
                  quantity: statics.l_ex,
                  siUnit: 'm',
                  engUnit: 'nm',
              },
              {
                  id: 'Delta_eff',
                  symbol: 'Delta',
                  shortLabel: biCopy('Wall Width', '畴壁宽度'),
                  label: biCopy('Effective Wall Width (Delta_eff)', '有效畴壁特征宽度'),
                  quantity: statics.Delta_eff,
                  siUnit: 'm',
                  engUnit: 'nm',
              },
              {
                  id: 'L_D',
                  symbol: 'L_D',
                  shortLabel: biCopy('Helical Pitch', '螺旋周期'),
                  label: biCopy('Zero-Field Helical Pitch', '零场螺旋周期'),
                  quantity: statics.L_D,
                  siUnit: 'm',
                  engUnit: 'nm',
              },
              {
                  id: 'Q',
                  symbol: 'Q',
                  shortLabel: biCopy('Quality', '品质因数'),
                  label: biCopy('Quality Factor 2*K_u1/(mu_0*M_s^2)', '品质因数 Q'),
                  quantity: statics.Q,
                  siUnit: '',
                  engUnit: '',
              },
              {
                  id: 'kappa',
                  symbol: 'kappa',
                  shortLabel: biCopy('Chiral Ratio', '手性参量'),
                  label: biCopy('Chiral Ratio |D|/D_c', '手性稳定度参量 kappa'),
                  quantity: statics.kappa,
                  siUnit: '',
                  engUnit: '',
              },
              {
                  id: 'B_Keff',
                  symbol: 'B_Keff',
                  shortLabel: biCopy('Anis. Field', '各向异性场'),
                  label: biCopy('Effective Anisotropy Field', '有效各向异性场'),
                  quantity: statics.B_Keff,
                  siUnit: 'T',
                  engUnit: 'mT',
              },
          ]
        : [];

    const lengthMetrics: readonly MetricSpec[] = statics
        ? [
              {
                  id: 'l_ex',
                  symbol: 'l_ex',
                  shortLabel: biCopy('Exchange Length', '静磁交换长度'),
                  label: biCopy('Exchange Length', '静磁交换长度'),
                  quantity: statics.l_ex,
                  siUnit: 'm',
                  engUnit: 'nm',
              },
              {
                  id: 'l_ex_alt',
                  symbol: 'l_ex/sqrt(2)',
                  shortLabel: biCopy('Alt. Exchange', '替代交换长度'),
                  label: biCopy('Alt. Exchange Length', '替代定义交换长度'),
                  quantity: statics.l_ex_alt,
                  siUnit: 'm',
                  engUnit: 'nm',
              },
              {
                  id: 'Delta_eff',
                  symbol: 'Delta_eff',
                  shortLabel: biCopy('Eff. Wall Width', '有效畴壁宽度'),
                  label: biCopy('Effective Wall Width', '有效畴壁特征宽度'),
                  quantity: statics.Delta_eff,
                  siUnit: 'm',
                  engUnit: 'nm',
              },
              {
                  id: 'delta_DW',
                  symbol: 'delta_DW',
                  shortLabel: biCopy('Lilley pi*Delta', 'Lilley 畴壁全宽'),
                  label: biCopy('Lilley Wall Width pi*Delta', 'Lilley 畴壁全宽'),
                  quantity: statics.delta_DW,
                  siUnit: 'm',
                  engUnit: 'nm',
              },
              {
                  id: 'Delta_0',
                  symbol: 'Delta_0',
                  shortLabel: biCopy('Bare Bloch Width', '裸晶格畴壁宽'),
                  label: biCopy('Bare Bloch Width', '裸晶格畴壁宽度'),
                  quantity: statics.Delta_0,
                  siUnit: 'm',
                  engUnit: 'nm',
              },
              {
                  id: 'xi_DMI',
                  symbol: 'xi_DMI',
                  shortLabel: biCopy('DMI Length', 'DMI 交换长度'),
                  label: biCopy('DMI Exchange Length', 'DMI 交换长度'),
                  quantity: statics.xi_DMI,
                  siUnit: 'm',
                  engUnit: 'nm',
              },
              {
                  id: 'L_D',
                  symbol: 'L_D',
                  shortLabel: biCopy('Helical Pitch', '零场螺旋周期'),
                  label: biCopy('Zero-Field Helical Pitch', '零场螺旋周期'),
                  quantity: statics.L_D,
                  siUnit: 'm',
                  engUnit: 'nm',
              },
              {
                  id: 'l_c',
                  symbol: 'l_c',
                  shortLabel: biCopy('Char. Length', '特征畴尺度'),
                  label: biCopy('Characteristic Length', '特征畴特征尺度'),
                  quantity: statics.l_c,
                  siUnit: 'm',
                  engUnit: 'nm',
              },
              {
                  id: 't_c',
                  symbol: 't_c',
                  shortLabel: biCopy('Weak-Stripe t_c', '弱条纹临界厚'),
                  label: biCopy('Weak-Stripe Crit. Thickness', '弱条纹畴临界厚度'),
                  quantity: statics.t_c,
                  siUnit: 'm',
                  engUnit: 'nm',
              },
              {
                  id: 'R_sd',
                  symbol: 'R_sd',
                  shortLabel: biCopy('Single-Domain R', '球单畴半径'),
                  label: biCopy('Sphere Single-Domain Radius', '球体单畴临界半径'),
                  quantity: statics.R_sd,
                  siUnit: 'm',
                  engUnit: 'nm',
              },
          ]
        : [];

    const energyAndRatioMetrics: readonly MetricSpec[] = statics
        ? [
              {
                  id: 'Q',
                  symbol: 'Q',
                  shortLabel: biCopy('Quality Factor', '品质因数 Q'),
                  label: biCopy('Quality Factor 2*K_u1/(mu_0*M_s^2)', '品质因数 Q'),
                  quantity: statics.Q,
                  siUnit: '',
                  engUnit: '',
              },
              {
                  id: 'kappa',
                  symbol: 'kappa',
                  shortLabel: biCopy('Chiral Ratio', '手性参量'),
                  label: biCopy('Chiral Ratio |D|/D_c', '手性稳定度参量 kappa'),
                  quantity: statics.kappa,
                  siUnit: '',
                  engUnit: '',
              },
              {
                  id: 't_over_l_c',
                  symbol: 't / l_c',
                  shortLabel: biCopy('Thickness Ratio', '膜厚特征比'),
                  label: biCopy('Thickness over Char. Length', '膜厚与特征长度比'),
                  quantity: statics.t_over_l_c,
                  siUnit: '',
                  engUnit: '',
              },
              {
                  id: 'K_d',
                  symbol: 'K_d',
                  shortLabel: biCopy('Dipole Energy', '退磁能量密度'),
                  label: biCopy('Dipole Energy 0.5*mu_0*M_s^2', '静磁退磁能量密度'),
                  quantity: statics.K_d,
                  siUnit: 'J/m^3',
                  engUnit: 'kJ/m^3',
              },
              {
                  id: 'K_eff',
                  symbol: 'K_eff',
                  shortLabel: biCopy('Effective PMA', '有效垂直各向异性'),
                  label: biCopy('Effective PMA K_u1 - dN*K_d', '有效垂直各向异性'),
                  quantity: statics.K_eff,
                  siUnit: 'J/m^3',
                  engUnit: 'kJ/m^3',
              },
              {
                  id: 'D_abs',
                  symbol: '|D|',
                  shortLabel: biCopy('Effective |D|', '合成 DMI 幅值'),
                  label: biCopy('Effective DMI Magnitude', '合成 DMI 幅值'),
                  quantity: statics.D_abs,
                  siUnit: 'J/m^2',
                  engUnit: 'mJ/m^2',
              },
              {
                  id: 'D_c',
                  symbol: 'D_c',
                  shortLabel: biCopy('Critical D_c', '临界 DMI D_c'),
                  label: biCopy('Rohart Critical DMI', '条纹失稳临界 DMI D_c'),
                  quantity: statics.D_c,
                  siUnit: 'J/m^2',
                  engUnit: 'mJ/m^2',
              },
              {
                  id: 'sigma_0',
                  symbol: 'sigma_0',
                  shortLabel: biCopy('Bloch Wall E', '无 DMI 畴壁能'),
                  label: biCopy('Achiral Bloch Wall Energy', '无 DMI 畴壁能密度'),
                  quantity: statics.sigma_0,
                  siUnit: 'J/m^2',
                  engUnit: 'mJ/m^2',
              },
              {
                  id: 'sigma_DW',
                  symbol: 'sigma_DW',
                  shortLabel: biCopy('Chiral Wall E', '含 DMI 畴壁能'),
                  label: biCopy('Chiral Wall Energy Density', '含 DMI 畴壁能密度'),
                  quantity: statics.sigma_DW,
                  siUnit: 'J/m^2',
                  engUnit: 'mJ/m^2',
              },
          ]
        : [];

    const fieldMetrics: readonly MetricSpec[] = statics
        ? [
              {
                  id: 'B_s',
                  symbol: 'B_s',
                  shortLabel: biCopy('Sat. Induction', '饱和磁感应强度'),
                  label: biCopy('Saturation Induction mu_0*M_s', '饱和磁感应强度'),
                  quantity: statics.B_s,
                  siUnit: 'T',
                  engUnit: 'mT',
              },
              {
                  id: 'B_K',
                  symbol: 'B_K',
                  shortLabel: biCopy('Bare Anis. Field', '裸各向异性场'),
                  label: biCopy('Bare Anisotropy Field', '裸单轴各向异性场'),
                  quantity: statics.B_K,
                  siUnit: 'T',
                  engUnit: 'mT',
              },
              {
                  id: 'B_Keff',
                  symbol: 'B_Keff',
                  shortLabel: biCopy('Eff. Anis. Field', '有效各向异性场'),
                  label: biCopy('Effective Anisotropy Field', '有效各向异性场'),
                  quantity: statics.B_Keff,
                  siUnit: 'T',
                  engUnit: 'mT',
              },
              {
                  id: 'B_DMI',
                  symbol: 'B_DMI',
                  shortLabel: biCopy('Eff. DMI Field', '有效 DMI 场'),
                  label: biCopy('Effective DMI Field', '有效 DMI 等效场'),
                  quantity: statics.B_DMI,
                  siUnit: 'T',
                  engUnit: 'mT',
              },
              {
                  id: 'B_D',
                  symbol: 'B_D',
                  shortLabel: biCopy('Conical Sat. B_D', '体圆锥饱和场'),
                  label: biCopy('Bulk Conical Sat. Field', '体相圆锥态饱和场'),
                  quantity: statics.B_D,
                  siUnit: 'T',
                  engUnit: 'mT',
              },
              {
                  id: 'B_sw',
                  symbol: 'B_sw',
                  shortLabel: biCopy('SW Switching', '相干翻转场'),
                  label: biCopy('Stoner-Wohlfarth B_sw(theta_B)', '相干翻转场 B_sw'),
                  quantity: statics.B_sw,
                  siUnit: 'T',
                  engUnit: 'mT',
              },
              {
                  id: 'B_W_0',
                  symbol: 'B_W_0',
                  shortLabel: biCopy('Walker B_W0', '零 DMI Walker 场'),
                  label: biCopy('Schryer-Walker Breakdown', '零 DMI Walker 击穿场'),
                  quantity: statics.B_W_0,
                  siUnit: 'T',
                  engUnit: 'mT',
              },
              {
                  id: 'B_W_DMI',
                  symbol: 'B_W_DMI',
                  shortLabel: biCopy('DMI Walker B_W', '界面 DMI Walker 场'),
                  label: biCopy('DMI Neel Walker Field', '强界面 DMI Walker 场'),
                  quantity: statics.B_W_DMI,
                  siUnit: 'T',
                  engUnit: 'mT',
              },
          ]
        : [];

    /**
     * Enforces strict 3-tier numerical typography:
     * (1) small muted label (`text-xs text-text-muted`)
     * (2) prominent high-contrast value (`text-base` / `text-lg` `font-bold text-foreground font-mono tabular-nums`)
     * (3) subtle right-adjacent unit suffix (`text-xs text-text-muted`)
     */
    const renderKpiCard = (m: MetricSpec, prominent: boolean): JSX.Element => {
        const formatted = formatQuantityForInspector(
            m.quantity,
            m.siUnit,
            m.engUnit,
            unitMode,
        );
        const deltaText = comparison
            ? formatDeltaPillText(comparison.outputDeltas[m.id])
            : null;
        const isCopied = copiedMetricId === m.id;

        return (
            <button
                key={`${prominent ? 'kpi' : 'ext'}-${m.id}`}
                type="button"
                disabled={!formatted.valid}
                onClick={() => handleCopyMetric(m.id, formatted.siCopyText)}
                title={
                    formatted.valid
                        ? locale === 'zh-CN'
                            ? `${m.label.zh}: 点击复制 SI 值 (${formatted.siCopyText} ${m.siUnit})`
                            : `${m.label.en}: Click to copy SI value (${formatted.siCopyText} ${m.siUnit})`
                        : (formatted.reason ?? '')
                }
                class={
                    formatted.valid
                        ? 'border border-border rounded bg-background p-2 text-left hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent min-w-0 space-y-1 transition-colors'
                        : 'border border-dotted border-border rounded bg-background p-2 text-left cursor-default min-w-0 space-y-1'
                }
            >
                {/* Tier 1: Small muted label + symbol/delta */}
                <div class="flex items-center justify-between gap-1.5 min-w-0">
                    <span class="text-xs text-text-muted leading-snug">
                        <Bi text={m.shortLabel} />
                    </span>
                    {isCopied ? (
                        <span class="font-mono text-[11px] font-semibold text-accent shrink-0">
                            <Bi en="copied" zh="已复制" />
                        </span>
                    ) : deltaText !== null ? (
                        <span class="font-mono tabular-nums text-[11px] font-semibold text-accent shrink-0">
                            {deltaText}
                        </span>
                    ) : (
                        <code class="font-mono text-[11px] text-text-muted shrink-0">
                            {m.symbol}
                        </code>
                    )}
                </div>

                {/* Tier 2 (Prominent tabular-nums value, wraps safely on long SI scientific strings) + Tier 3 (Subtle right-adjacent unit) */}
                <div class="flex flex-wrap items-baseline gap-x-1 gap-y-0.5 min-w-0">
                    <span
                        class={
                            prominent && isWide
                                ? 'text-base sm:text-lg font-bold text-foreground font-mono tabular-nums break-all'
                                : 'text-sm sm:text-base font-bold text-foreground font-mono tabular-nums break-all'
                        }
                    >
                        {formatted.valueText}
                    </span>
                    {formatted.unit.length > 0 && (
                        <span class="text-xs text-text-muted font-mono shrink-0">
                            <UnitLabel unit={formatted.unit} />
                        </span>
                    )}
                </div>
            </button>
        );
    };

    const changedComparisonCount = comparison
        ? Object.values(comparison.outputDeltas).filter(
              (d) => d.comparable && d.direction !== 'unchanged',
          ).length
        : 0;

    return (
        <section
            aria-label="Live Telemetry and Transparent Mesh Diagnostics Inspector"
            class="xl:sticky xl:top-16 space-y-3 min-w-0"
        >
            {/* Mandatory Safety Exception: Zero-Assumption Promotion Gate */}
            <PromotionGateBanner store={store} />

            {/* 1. Level-0 Primary Live Characteristic Scales & Magnetic Regime Card */}
            <div class="border border-border rounded bg-background p-3 space-y-2.5 min-w-0">
                <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                    <div class="flex items-center gap-2">
                        <span
                            class="inline-block w-2 h-2 rounded-full bg-accent shrink-0"
                            aria-hidden="true"
                        />
                        <h2 class="text-xs font-bold uppercase tracking-wider text-foreground m-0">
                            <Bi en="Live Characteristic Scales" zh="实时特征物理尺度" />
                        </h2>
                    </div>

                    {statics !== null && statics.valid && (
                        <div class="flex flex-wrap items-center gap-1.5">
                            <span class={getMonoBadgeClass('accent')}>
                                {statics.easyAxisRegime}
                            </span>
                            <span
                                class={getMonoBadgeClass(
                                    statics.chiralRegime === 'spontaneous-chiral-stripe'
                                        ? 'warn'
                                        : 'ok',
                                )}
                            >
                                {statics.chiralRegime}
                            </span>
                        </div>
                    )}
                </div>

                {statics === null || !statics.valid ? (
                    <div class="text-xs text-text-muted py-2">
                        <Bi
                            en="Core statics awaiting required inputs or explicit Zero-Assumption confirmation above."
                            zh="核心静磁特征量正等待必填参数或上方零假设网关确认。"
                        />
                    </div>
                ) : (
                    <>
                        {/* High-Signal 6-KPI Level-0 Grid */}
                        <div class={kpiGridClass}>
                            {primaryKpis.map((m) => renderKpiCard(m, true))}
                        </div>

                        {/* Level-1 Disclosure Footer for All 27 Derived Quantities */}
                        <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
                            <span class="text-xs text-text-muted">
                                <Bi
                                    en="Click any readout to copy exact SI"
                                    zh="点击任意卡片可复制精确 SI 值"
                                />
                            </span>
                            <button
                                type="button"
                                aria-expanded={isAllScalesOpen ? 'true' : 'false'}
                                onClick={() => setIsAllScalesOpen((v) => !v)}
                                class="border border-border rounded bg-background px-2.5 py-1 text-xs font-mono text-foreground hover:border-accent hover:text-accent"
                            >
                                {isAllScalesOpen ? (
                                    <Bi en="Hide Full Table [-]" zh="收起完整参量表 [-]" />
                                ) : (
                                    <Bi en="All 27 Quantities [+]" zh="全部 27 项派生量 [+]" />
                                )}
                            </button>
                        </div>

                        {/* Expanded 27-Quantity Reference Breakdown (Collapsed by Default) */}
                        {isAllScalesOpen && (
                            <div class="border-t border-border pt-3 space-y-3">
                                <div class="text-[11px] font-mono tabular-nums text-text-muted">
                                    Demag ({statics.demag.mode}): Nx=
                                    {formatCompactNumber(statics.demag.Nx.value ?? 0, 3)}, Ny=
                                    {formatCompactNumber(statics.demag.Ny.value ?? 0, 3)}, Nz=
                                    {formatCompactNumber(statics.demag.Nz.value ?? 0, 3)}, dN=
                                    {formatCompactNumber(statics.demag.dN.value ?? 1, 3)}
                                </div>

                                <div class="space-y-1.5">
                                    <h3 class="text-xs font-mono font-semibold text-text-muted m-0">
                                        <Bi
                                            en="Dimensionless Ratios & Energy Densities"
                                            zh="无量纲判据与能量密度"
                                        />
                                    </h3>
                                    <div class={extMetricGridClass}>
                                        {energyAndRatioMetrics.map((m) => renderKpiCard(m, false))}
                                    </div>
                                </div>

                                <div class="space-y-1.5">
                                    <h3 class="text-xs font-mono font-semibold text-text-muted m-0">
                                        <Bi
                                            en="All Characteristic Length Scales"
                                            zh="全部特征空间尺度"
                                        />
                                    </h3>
                                    <div class={extMetricGridClass}>
                                        {lengthMetrics.map((m) => renderKpiCard(m, false))}
                                    </div>
                                </div>

                                <div class="space-y-1.5">
                                    <h3 class="text-xs font-mono font-semibold text-text-muted m-0">
                                        <Bi
                                            en="Characteristic & Critical Magnetic Fields"
                                            zh="特征与临界磁感应强度"
                                        />
                                    </h3>
                                    <div class={extMetricGridClass}>
                                        {fieldMetrics.map((m) => renderKpiCard(m, false))}
                                    </div>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* 2. Level-0 Concise Mesh Health Status Card (+ Level-1 Inspect Details Disclosure) */}
            <div class="border border-border rounded bg-background p-3 space-y-2.5 min-w-0">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-2">
                        <h3 class="text-xs font-bold uppercase tracking-wider text-foreground m-0">
                            <Bi en="Mesh Health" zh="网格离散健康度" />
                        </h3>
                        {meshHealth && meshHealth.valid && (
                            <>
                                <span
                                    class={getMonoBadgeClass(gradeToTone(meshHealth.activeGrade))}
                                >
                                    {gradePrefix(meshHealth.activeGrade)}
                                </span>
                                <span class={getMonoBadgeClass('muted')}>
                                    {meshHealth.isSingle2DLayer ? 'Nz=1 (2D)' : 'Nz>1 (3D)'}
                                </span>
                            </>
                        )}
                    </div>

                    {meshHealth && meshHealth.valid && (
                        <button
                            type="button"
                            aria-expanded={isMeshDetailsOpen ? 'true' : 'false'}
                            onClick={() => setIsMeshDetailsOpen((v) => !v)}
                            class="border border-border rounded bg-background px-2.5 py-1 text-xs font-mono text-foreground hover:border-accent hover:text-accent"
                        >
                            {isMeshDetailsOpen ? (
                                <Bi en="Hide Details [-]" zh="收起详情 [-]" />
                            ) : (
                                <Bi en="Inspect Details [+]" zh="查看诊断详情 [+]" />
                            )}
                        </button>
                    )}
                </div>

                {meshHealth === null || !meshHealth.valid ? (
                    <div class="text-xs text-text-muted">
                        <Bi
                            en="Awaiting valid core statics and positive grid/cell dimensions (Nx, Ny, Nz, dx, dy, dz)."
                            zh="等待有效核心静磁参数与正的网格步长 (Nx, Ny, Nz, dx, dy, dz)。"
                        />
                    </div>
                ) : (
                    <>
                        {/* Concise 3-Tier Summary Readout Row (Compact Above-the-Fold, Zero Truncation) */}
                        <div class="space-y-2 min-w-0">
                            <div class="grid grid-cols-2 gap-2">
                                <div class="border border-border rounded p-2 space-y-0.5 min-w-0">
                                    <div class="text-xs text-text-muted">
                                        <Bi en="Lateral Cell / l_min" zh="横向步长比" />
                                    </div>
                                    <div class="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 min-w-0">
                                        <span class="text-sm sm:text-base font-bold text-foreground font-mono tabular-nums">
                                            {formatCompactNumber(
                                                meshHealth.lateralResolutionRatio.value ?? 0,
                                                3,
                                            )}
                                        </span>
                                        <span class="text-xs text-text-muted font-mono">
                                            &lt; 0.50
                                        </span>
                                    </div>
                                </div>

                                <div class="border border-border rounded p-2 space-y-0.5 min-w-0">
                                    <div class="text-xs text-text-muted">
                                        <Bi en="Active Vertical FD" zh="有效纵向差分" />
                                    </div>
                                    <div class="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 min-w-0">
                                        <span class="text-sm sm:text-base font-bold text-foreground font-mono tabular-nums">
                                            {meshHealth.isSingle2DLayer
                                                ? 'Nz = 1'
                                                : formatCompactNumber(
                                                      meshHealth.activeVerticalResolutionRatio
                                                          .value ?? 0,
                                                      3,
                                                  )}
                                        </span>
                                        <span class="text-xs text-text-muted font-mono">
                                            {meshHealth.isSingle2DLayer ? (
                                                <Bi en="2D slab" zh="单层" />
                                            ) : (
                                                'dz/l_min'
                                            )}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            <div class="border border-border rounded px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs min-w-0">
                                <span class="text-text-muted">
                                    <Bi en="cuFFT & Est. VRAM" zh="cuFFT 与显存估算" />
                                </span>
                                <span class="font-mono tabular-nums font-semibold text-foreground">
                                    {meshHealth.raw.vramEstimateMB.status === 'ok' &&
                                    meshHealth.raw.vramEstimateMB.value !== null
                                        ? formatCompactNumber(
                                              meshHealth.raw.vramEstimateMB.value,
                                              3,
                                          )
                                        : 'N/A'}{' '}
                                    MB{' '}
                                    <span class="font-normal text-text-muted">
                                        {meshHealth.raw.cufft.allSmooth ? (
                                            <Bi en="(7-smooth)" zh="(7-smooth 最优)" />
                                        ) : (
                                            <Bi en="(non-smooth)" zh="(非 7-smooth)" />
                                        )}
                                    </span>
                                </span>
                            </div>
                        </div>

                        {/* Concise Thick-Flake 1D Caveat Trigger (when t > l_ex on PMA) */}
                        {thickFlake.triggered && thickFlake.headline && (
                            <div
                                role="alert"
                                class="border border-dashed border-accent rounded bg-background p-2.5 flex flex-wrap items-center justify-between gap-2"
                            >
                                <span class="text-xs font-semibold text-foreground">
                                    <span class="font-mono mr-1">[t &gt; l_ex]</span>
                                    <Bi text={thickFlake.headline} />
                                </span>
                                <button
                                    type="button"
                                    onClick={onFocusSkyrmionSolver}
                                    class="bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold shrink-0"
                                >
                                    <Bi
                                        en="Jump to Skyrmion Solver"
                                        zh="跳转斯格明子求解器"
                                    />
                                </button>
                            </div>
                        )}

                        {/* Level-1 Detailed Mesh Diagnostics Breakdown (Collapsed by Default) */}
                        {isMeshDetailsOpen && (
                            <div class="border-t border-border pt-3 space-y-2.5">
                                <div class="flex flex-wrap items-center justify-between gap-2">
                                    <span class="text-xs font-semibold text-text-muted">
                                        <Bi
                                            en="Detailed Wall-Angle, cuFFT & Vertical Stencil Audit"
                                            zh="畴壁转角采样、7-Smooth cuFFT 与纵向差分明细"
                                        />
                                    </span>
                                    <button
                                        type="button"
                                        disabled={advisorBusy}
                                        onClick={handleRunInlineMeshAdvisor}
                                        class="border border-border rounded bg-background px-2.5 py-1 text-xs font-mono text-foreground hover:border-accent hover:text-accent disabled:text-text-muted disabled:border-dotted disabled:cursor-not-allowed"
                                    >
                                        <Bi
                                            en="Run 7-Smooth Mesh Advisor"
                                            zh="运行 7-Smooth 网格修复顾问"
                                        />
                                    </button>
                                </div>

                                <div
                                    class={
                                        isWide
                                            ? 'grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs'
                                            : 'grid grid-cols-1 gap-2 text-xs'
                                    }
                                >
                                    <div class="border border-border rounded p-2.5 space-y-1">
                                        <div class="flex items-center justify-between gap-1">
                                            <span class="text-text-muted">
                                                <Bi en="Lateral max(dx, dy)" zh="横向最大步长" />
                                            </span>
                                            <span
                                                class={getMonoBadgeClass(
                                                    gradeToTone(meshHealth.lateralGrade),
                                                )}
                                            >
                                                {gradePrefix(meshHealth.lateralGrade)}
                                            </span>
                                        </div>
                                        <div class="font-mono tabular-nums font-semibold text-foreground">
                                            max ={' '}
                                            {formatCompactNumber(
                                                (meshHealth.lateralMaxCell.value ?? 0) * 1e9,
                                                3,
                                            )}{' '}
                                            nm | l_min ({meshHealth.raw.controllingScale ?? 'l_ex'})
                                            ={' '}
                                            {formatCompactNumber(
                                                (meshHealth.raw.l_min.value ?? 0) * 1e9,
                                                3,
                                            )}{' '}
                                            nm
                                        </div>
                                    </div>

                                    <div class="border border-border rounded p-2.5 space-y-1">
                                        <div class="flex items-center justify-between gap-1">
                                            <span class="text-text-muted">
                                                <Bi en="Vertical FD Rule" zh="纵向差分规则" />
                                            </span>
                                            <span
                                                class={getMonoBadgeClass(
                                                    gradeToTone(meshHealth.verticalGrade),
                                                )}
                                            >
                                                {meshHealth.isSingle2DLayer
                                                    ? '[PASS: Nz=1 2D]'
                                                    : gradePrefix(meshHealth.verticalGrade)}
                                            </span>
                                        </div>
                                        <div class="font-mono tabular-nums text-[11px] text-foreground">
                                            {meshHealth.isSingle2DLayer ? (
                                                meshHealth.nz1VerticalPenaltyBypassed ? (
                                                    <Bi
                                                        en="False dz >= 0.5*l_min penalty bypassed (zero z-derivative)"
                                                        zh="已豁免单层膜厚 dz 伪惩罚（零 z 向差分导数）"
                                                    />
                                                ) : (
                                                    <Bi
                                                        en="2D thin-film slab: no vertical FD stencil"
                                                        zh="二维单层网格：无纵向有限差分模板"
                                                    />
                                                )
                                            ) : (
                                                `Nz > 1 active z-stencil (dz = ${formatCompactNumber((meshHealth.activeVerticalCell.value ?? 0) * 1e9, 3)} nm)`
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <div
                                    class={
                                        isWide
                                            ? 'grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs'
                                            : 'grid grid-cols-1 gap-2 text-xs'
                                    }
                                >
                                    <div class="border border-border rounded p-2.5 space-y-1">
                                        <div class="flex items-center justify-between gap-1">
                                            <span class="text-text-muted">
                                                <Bi en="Wall Angle" zh="畴壁相邻转角" />
                                            </span>
                                            <span
                                                class={getMonoBadgeClass(
                                                    wallStatusTone(meshHealth.wallAngleStatus),
                                                )}
                                            >
                                                {wallStatusPrefix(meshHealth.wallAngleStatus)}
                                            </span>
                                        </div>
                                        <div class="font-mono tabular-nums font-bold text-foreground">
                                            {meshHealth.raw.dtheta_max_deg.status === 'ok' &&
                                            meshHealth.raw.dtheta_max_deg.value !== null
                                                ? `${meshHealth.raw.dtheta_max_deg.value.toFixed(2)} deg`
                                                : 'N/A'}
                                        </div>
                                        <div class="text-[11px] font-mono tabular-nums text-text-muted">
                                            &lt; {WALL_ANGLE_TARGET_DEG} deg | cells/DW:{' '}
                                            {meshHealth.raw.cells_per_DW.status === 'ok' &&
                                            meshHealth.raw.cells_per_DW.value !== null
                                                ? meshHealth.raw.cells_per_DW.value.toFixed(1)
                                                : 'N/A'}
                                        </div>
                                    </div>

                                    <div class="border border-border rounded p-2.5 space-y-1">
                                        <div class="flex items-center justify-between gap-1">
                                            <span class="text-text-muted">7-Smooth cuFFT</span>
                                            <span
                                                class={getMonoBadgeClass(
                                                    meshHealth.raw.cufft.allSmooth ? 'ok' : 'warn',
                                                )}
                                            >
                                                {meshHealth.raw.cufft.allSmooth
                                                    ? '[SMOOTH]'
                                                    : '[ADVISORY]'}
                                            </span>
                                        </div>
                                        <div class="font-mono tabular-nums text-[11px] text-foreground">
                                            {(
                                                [
                                                    ['Nx', meshHealth.raw.cufft.Nx],
                                                    ['Ny', meshHealth.raw.cufft.Ny],
                                                    ['Nz', meshHealth.raw.cufft.Nz],
                                                ] as const
                                            ).map(([axis, chk]) =>
                                                chk ? (
                                                    <div key={axis}>
                                                        {axis}={chk.n}{' '}
                                                        {chk.isSmooth
                                                            ? '(ok)'
                                                            : `(-> ${chk.lower}/${chk.upper})`}
                                                    </div>
                                                ) : null,
                                            )}
                                        </div>
                                    </div>

                                    <div class="border border-border rounded p-2.5 space-y-1">
                                        <div class="text-text-muted">
                                            <Bi en="Simulation Box" zh="仿真盒尺寸" />
                                        </div>
                                        <div class="font-mono tabular-nums text-[11px] font-semibold text-foreground">
                                            {formatCompactNumber(
                                                (meshHealth.raw.boxSize.Lx.value ?? 0) * 1e9,
                                                3,
                                            )}{' '}
                                            x{' '}
                                            {formatCompactNumber(
                                                (meshHealth.raw.boxSize.Ly.value ?? 0) * 1e9,
                                                3,
                                            )}{' '}
                                            x{' '}
                                            {formatCompactNumber(
                                                (meshHealth.raw.boxSize.Lz.value ?? 0) * 1e9,
                                                3,
                                            )}{' '}
                                            nm
                                        </div>
                                        <div class="text-[11px] font-mono tabular-nums text-text-muted">
                                            N ={' '}
                                            {formatCompactNumber(
                                                meshHealth.raw.N_total.value ?? 0,
                                                4,
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {thickFlake.triggered && thickFlake.body && (
                                    <div class="border border-border rounded p-2.5 text-xs text-text-muted">
                                        <span class="font-mono font-semibold text-foreground mr-1">
                                            [THICK-FLAKE 1D CAVEAT]
                                        </span>
                                        <Bi text={thickFlake.body} />
                                    </div>
                                )}

                                {meshHealth.transparencyNote !== null && (
                                    <div class="border border-dashed border-accent rounded p-2 text-xs text-foreground">
                                        <span class="font-mono font-bold mr-1">[TRANSPARENCY]</span>
                                        <Bi text={meshHealth.transparencyNote} />
                                    </div>
                                )}

                                {meshHealth.raw.spiralWinding.length > 0 && (
                                    <div class="border border-border rounded p-2 text-[11px] font-mono tabular-nums space-y-0.5">
                                        <div class="font-bold text-foreground">
                                            <Bi
                                                en="Periodic Spiral Winding Quantization:"
                                                zh="周期性边界螺旋畴缠绕数失配检验:"
                                            />
                                        </div>
                                        {meshHealth.raw.spiralWinding.map((sw) => (
                                            <div key={sw.axis} class="text-text-muted">
                                                Axis {sw.axis} (PBC={sw.pbcRepeats}): N_wind ={' '}
                                                {formatCompactNumber(sw.N_wind.value ?? 0, 3)},
                                                pitch mismatch ={' '}
                                                {sw.relativePitchMismatch.value !== null
                                                    ? `${(sw.relativePitchMismatch.value * 100).toFixed(1)}%`
                                                    : 'N/A'}
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {advisorResult !== null && (
                                    <div class="border border-accent rounded p-2.5 space-y-1.5 text-xs">
                                        {advisorResult.triggered && advisorResult.suggestion ? (
                                            <>
                                                <div class="flex flex-wrap items-center justify-between gap-2">
                                                    <strong class="font-mono tabular-nums text-foreground">
                                                        [ADVISOR]{' '}
                                                        {advisorResult.suggestion.after.Nx} x{' '}
                                                        {advisorResult.suggestion.after.Ny} x{' '}
                                                        {advisorResult.suggestion.after.Nz} (7-smooth,{' '}
                                                        {
                                                            advisorResult.suggestion.after
                                                                .resolutionGrade
                                                        }
                                                        )
                                                    </strong>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const aft =
                                                                advisorResult.suggestion!.after;
                                                            store.applyGuidedMeshValues({
                                                                Nx: aft.Nx,
                                                                Ny: aft.Ny,
                                                                Nz: aft.Nz,
                                                                dx: aft.dx,
                                                                dy: aft.dy,
                                                                dz: aft.dz,
                                                            });
                                                            setAdvisorResult(null);
                                                        }}
                                                        class="bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold"
                                                    >
                                                        <Bi
                                                            en="Apply Suggested Mesh"
                                                            zh="一键应用推荐网格"
                                                        />
                                                    </button>
                                                </div>
                                                <div class="font-mono tabular-nums text-[11px] text-text-muted break-words">
                                                    {advisorResult.suggestion.mx3Lines.setGridsize};{' '}
                                                    {advisorResult.suggestion.mx3Lines.setCellsize}
                                                </div>
                                            </>
                                        ) : (
                                            <div class="font-mono text-[11px] text-foreground">
                                                [OK]{' '}
                                                <Bi
                                                    en="Active mesh already satisfies 7-smooth cuFFT and < 0.50 * l_min discretization."
                                                    zh="当前网格已同时满足 7-smooth cuFFT 与 < 0.50 * l_min 离散精度要求。"
                                                />
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* 3. Level-1 Default-Collapsed Plot Peek & Export / A/B Diff Drawers */}
            <div class="space-y-2 min-w-0">
                {/* Collapsible Plot Peek Bar */}
                <div class="border border-border rounded bg-background min-w-0">
                    <div class="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                        <div class="flex items-center gap-2 min-w-0">
                            <span class="text-xs font-semibold text-foreground">
                                <Bi en="Quick 1D Plot Peek" zh="一维图表吸顶速览" />
                            </span>
                            {committedPlots !== null && store.plotsStaleGuard.isStale.value && (
                                <span class={getMonoBadgeClass('warn')}>[STALE]</span>
                            )}
                        </div>
                        <div class="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={onOpenPlotsWorkspace}
                                class="border border-border rounded bg-background px-2 py-0.5 text-xs text-text-muted hover:border-accent hover:text-accent"
                            >
                                <Bi en="Open Plots" zh="打开画布" />
                            </button>
                            <button
                                type="button"
                                aria-expanded={isPlotPeekOpen ? 'true' : 'false'}
                                onClick={() => setIsPlotPeekOpen((v) => !v)}
                                class="border border-border rounded bg-background px-2 py-0.5 text-xs font-mono text-foreground hover:border-accent hover:text-accent"
                            >
                                {isPlotPeekOpen ? '[-]' : '[+]'}
                            </button>
                        </div>
                    </div>

                    {isPlotPeekOpen && (
                        <div class="border-t border-border p-3 space-y-2.5">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <span class="text-xs text-text-muted">
                                    <Bi
                                        en="Pin compact Walker DW & Kittel FMR curves beside inputs"
                                        zh="在右侧并排固定畴壁采样与铁磁共振曲线"
                                    />
                                </span>
                                <button
                                    type="button"
                                    disabled={!store.promotionReadiness.coreStatics.value.ready}
                                    onClick={onCommitPlots}
                                    class="bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold disabled:bg-background disabled:text-text-muted disabled:border-border disabled:border-dotted disabled:cursor-not-allowed"
                                >
                                    <Bi en="Commit 1D Plots" zh="计算/刷新一维图" />
                                </button>
                            </div>
                            {store.plotsStaleGuard.isStale.value && (
                                <div class="border border-dashed border-accent rounded p-2 text-[11px] font-mono">
                                    [STALE] Changed:{' '}
                                    {store.plotsStaleGuard.changedKeys.value.join(', ')}
                                </div>
                            )}
                            {committedPlots ? (
                                <div class="space-y-2">
                                    <SvgPlotView
                                        doc={committedPlots.domainWall}
                                        filenameBase="domain_wall_profile"
                                        compact
                                    />
                                    <SvgPlotView
                                        doc={committedPlots.kittelFmr}
                                        filenameBase="kittel_fmr_dispersion"
                                        compact
                                    />
                                </div>
                            ) : skyrmionEnergyPlot.valid ? (
                                <SvgPlotView
                                    doc={skyrmionEnergyPlot}
                                    filenameBase="skyrmion_energy_landscape"
                                    compact
                                />
                            ) : (
                                <div class="text-xs text-text-muted py-1">
                                    <Bi
                                        en="Click Commit 1D Plots above to render inline curves."
                                        zh="点击上方按钮即可在此并排渲染一维解析曲线。"
                                    />
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Collapsible Exports, Permalink & A/B Diff Drawer */}
                <div class="border border-border rounded bg-background min-w-0">
                    <button
                        type="button"
                        aria-expanded={isExportDockOpen ? 'true' : 'false'}
                        onMouseEnter={prefetchExportDock}
                        onFocus={prefetchExportDock}
                        onClick={() => {
                            prefetchExportDock();
                            setIsExportDockOpen((v) => !v);
                        }}
                        class="w-full px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-left hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                    >
                        <div class="flex flex-wrap items-center gap-2 min-w-0">
                            <span class="text-xs font-semibold text-foreground">
                                <Bi
                                    en="Exports, Permalink & A/B Diff"
                                    zh="脚本导出、永久链接与 A/B 快照"
                                />
                            </span>
                            <span class={getMonoBadgeClass(mx3Gate.ready ? 'ok' : 'fail')}>
                                .mx3 {mx3Gate.ready ? 'READY' : 'HOLD'}
                            </span>
                            {comparison !== null && (
                                <span class={getMonoBadgeClass('accent')}>
                                    vs {comparison.slot} ({changedComparisonCount})
                                </span>
                            )}
                            {disclosureMode === 'advanced' && !isExportDockOpen && (
                                <span class="text-[11px] font-mono text-text-muted">
                                    .md / .tex / .json
                                </span>
                            )}
                        </div>
                        <span class="font-mono text-xs text-text-muted">
                            {isExportDockOpen ? '[-]' : '[+]'}
                        </span>
                    </button>

                    {isExportDockOpen && (
                        <div class="border-t border-border p-3.5">
                            {ExportDockComp !== null ? (
                                <ExportDockComp store={store} />
                            ) : (
                                <div class="text-xs font-mono text-text-muted py-1">
                                    <Bi
                                        en="Loading export & snapshot dock..."
                                        zh="正在加载导出与快照面板..."
                                    />
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}
