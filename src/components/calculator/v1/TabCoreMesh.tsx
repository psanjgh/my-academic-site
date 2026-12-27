/**
 * Module Tab 01: Core Statics, Demagnetization Geometry & Transparent Mesh Health
 * (`src/components/calculator/v1/TabCoreMesh.tsx`).
 *
 * Stage 3B-R2 Above-the-Fold & Deduplicated Scientific Workbench:
 * - Basic mode (default): Unclipped Wise-style core material & discretization mesh inputs
 *   on the left (`lg:col-span-7`) paired cleanly with the single canonical Tier-1 Characteristic
 *   Scales & Magnetic Regime readout + Mesh Health Summary on the right (`lg:col-span-5`),
 *   sitting comfortably above `y = 900px` on `1440x900` with all Level-1 disclosures
 *   default-collapsed (`aria-expanded="false"`).
 * - Advanced mode: Scales into Regex101-style multi-zone panels exposing 3D prism dimensions,
 *   Gilbert damping, external field tilt, interfacial surface terms, custom Lande `g`, PBC
 *   repeats, full mesh diagnostics breakdown, and category-filtered 24-quantity static tables.
 * - Mandatory Safety Exception: Any invalid draft error on a Level-1 field surfaces immediately
 *   inline even in Basic mode.
 */

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    UnitLabel,
    biCopy,
    runGuidedMeshAdvisorAsync,
    type CalculatorStore,
    type NumericFieldController,
} from '../../../utils/calculator/index.ts';
import type { GuidedMeshAdvisorResult } from '../../../utils/micromag/diagnostics.ts';
import type { DemagMode, GammaMode, QuantityResult } from '../../../utils/micromag/types.ts';
import {
    BTN_MICRO,
    BTN_PRIMARY,
    BTN_SECONDARY,
    KpiCard,
    NumericFieldCard,
    StatusBadge,
} from './SharedPrimitives.tsx';
import {
    describeMagneticRegime,
    formatQuantityForDisplay,
    formatScalarReadout,
    gradeToStatusTier,
    type V1DisclosureMode,
} from './v1Types.ts';

export interface TabCoreMeshProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: V1DisclosureMode;
    readonly onSetDisclosureMode: (mode: V1DisclosureMode) => void;
    readonly onJumpToSkyrmionSolver: () => void;
}

interface DerivedTableRow {
    readonly symbol: string;
    readonly labelEn: string;
    readonly labelZh: string;
    readonly quantity: QuantityResult | undefined;
    readonly siUnit: string;
    readonly engUnit?: string;
}

type DerivedCategoryFilter = 'all' | 'energies' | 'lengths' | 'fields';

export function TabCoreMesh(props: TabCoreMeshProps): JSX.Element {
    const { store, disclosureMode, onSetDisclosureMode, onJumpToSkyrmionSolver } = props;
    const isAdvanced = disclosureMode === 'advanced';

    const f = store.fields;
    const unitMode = store.unitSystem.value;
    const isWide = store.wideView.value;
    const demag = store.demagMode.value;
    const gamma = store.gammaMode.value;
    const statics = store.coreStatics.value;
    const mh = store.meshHealth.value;
    const thickCaveat = store.thickFlake1DCaveat.value;
    const snapDiff = store.activeSnapshotComparison.value;

    const initialDmiKind: 'interfacial' | 'bulk' =
        (f.D_bulk.siValue.value ?? 0) !== 0 && (f.D_ind.siValue.value ?? 0) === 0
            ? 'bulk'
            : 'interfacial';

    const [basicDmiKind, setBasicDmiKind] = useState<'interfacial' | 'bulk'>(initialDmiKind);
    const [basicMeshExpanded, setBasicMeshExpanded] = useState(false);
    const [basicDerivedExpanded, setBasicDerivedExpanded] = useState(false);
    const [derivedCategory, setDerivedCategory] = useState<DerivedCategoryFilter>('all');
    const [advisorRes, setAdvisorRes] = useState<GuidedMeshAdvisorResult | null>(null);
    const [advisorBusy, setAdvisorBusy] = useState(false);

    const regimeSummary = describeMagneticRegime(statics);

    const handleRunMeshAdvisor = async (): Promise<void> => {
        const nx = f.Nx.siValue.value;
        const ny = f.Ny.siValue.value;
        const nz = f.Nz.siValue.value;
        const dx = f.dx.siValue.value;
        const dy = f.dy.siValue.value;
        const dz = f.dz.siValue.value;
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
        try {
            const res = await runGuidedMeshAdvisorAsync({
                Nx: nx,
                Ny: ny,
                Nz: nz,
                dx,
                dy,
                dz,
                PBC_x: f.PBC_x.siValue.value ?? 0,
                PBC_y: f.PBC_y.siValue.value ?? 0,
                PBC_z: f.PBC_z.siValue.value ?? 0,
                statics,
            });
            setAdvisorRes(res);
        } finally {
            setAdvisorBusy(false);
        }
    };

    const energyRows: readonly DerivedTableRow[] = [
        {
            symbol: 'K_d',
            labelEn: 'Magnetostatic energy scale 0.5 * mu_0 * M_s^2',
            labelZh: '静磁退磁能密度尺度 0.5 * mu_0 * M_s^2',
            quantity: statics?.K_d,
            siUnit: 'J/m^3',
            engUnit: 'kJ/m^3',
        },
        {
            symbol: 'K_eff',
            labelEn: 'Effective PMA anisotropy K_u1 - dN * K_d',
            labelZh: '有效垂直各向异性 K_u1 - dN * K_d',
            quantity: statics?.K_eff,
            siUnit: 'J/m^3',
            engUnit: 'kJ/m^3',
        },
        {
            symbol: 'Q',
            labelEn: 'Quality factor 2 * K_u1 / (mu_0 * M_s^2)',
            labelZh: '磁晶品质因数 Q',
            quantity: statics?.Q,
            siUnit: '',
        },
        {
            symbol: 'sigma_0',
            labelEn: 'Bare wall energy 4 * sqrt(A_ex * K_eff)',
            labelZh: '零 DMI 畴壁面能 4 * sqrt(A_ex * K_eff)',
            quantity: statics?.sigma_0,
            siUnit: 'J/m^2',
            engUnit: 'mJ/m^2',
        },
        {
            symbol: 'sigma_DW',
            labelEn: 'Chiral domain-wall energy sigma_0 - pi * |D|',
            labelZh: '手性畴壁净面能 sigma_0 - pi * |D|',
            quantity: statics?.sigma_DW,
            siUnit: 'J/m^2',
            engUnit: 'mJ/m^2',
        },
        {
            symbol: 'D_c',
            labelEn: 'Critical DMI (4 / pi) * sqrt(A_ex * K_eff)',
            labelZh: '临界 DMI 阈值 (4 / pi) * sqrt(A_ex * K_eff)',
            quantity: statics?.D_c,
            siUnit: 'J/m^2',
            engUnit: 'mJ/m^2',
        },
        {
            symbol: 'kappa',
            labelEn: 'Chiral stability parameter |D| / D_c',
            labelZh: '手性稳定度比值 |D| / D_c',
            quantity: statics?.kappa,
            siUnit: '',
        },
    ];

    const lengthRows: readonly DerivedTableRow[] = [
        {
            symbol: 'l_ex',
            labelEn: 'Magnetostatic exchange length sqrt(2 * A_ex / (mu_0 * M_s^2))',
            labelZh: 'MuMax3 静磁交换长度',
            quantity: statics?.l_ex,
            siUnit: 'm',
            engUnit: 'nm',
        },
        {
            symbol: 'Delta_eff',
            labelEn: 'Effective wall parameter sqrt(A_ex / K_eff)',
            labelZh: '有效畴壁宽度参数 sqrt(A_ex / K_eff)',
            quantity: statics?.Delta_eff,
            siUnit: 'm',
            engUnit: 'nm',
        },
        {
            symbol: 'delta_DW',
            labelEn: 'Lilley domain-wall width pi * Delta_eff',
            labelZh: 'Lilley 畴壁全宽 pi * Delta_eff',
            quantity: statics?.delta_DW,
            siUnit: 'm',
            engUnit: 'nm',
        },
        {
            symbol: 'Delta_0',
            labelEn: 'Bare crystalline wall parameter sqrt(A_ex / K_u1)',
            labelZh: '裸磁晶畴壁参数 sqrt(A_ex / K_u1)',
            quantity: statics?.Delta_0,
            siUnit: 'm',
            engUnit: 'nm',
        },
        {
            symbol: 'xi_DMI',
            labelEn: 'DMI exchange length 2 * A_ex / |D|',
            labelZh: 'DMI 特征长度 2 * A_ex / |D|',
            quantity: statics?.xi_DMI,
            siUnit: 'm',
            engUnit: 'nm',
        },
        {
            symbol: 'L_D',
            labelEn: 'Zero-field helical pitch 4 * pi * A_ex / |D|',
            labelZh: '零场螺旋周期 4 * pi * A_ex / |D|',
            quantity: statics?.L_D,
            siUnit: 'm',
            engUnit: 'nm',
        },
        {
            symbol: 'l_c',
            labelEn: 'Characteristic dipolar length sigma_DW / (mu_0 * M_s^2)',
            labelZh: '特征偶极畴宽长度 sigma_DW / (mu_0 * M_s^2)',
            quantity: statics?.l_c,
            siUnit: 'm',
            engUnit: 'nm',
        },
        {
            symbol: 't_c',
            labelEn: 'Weak-stripe critical thickness 2 * pi * Delta_0',
            labelZh: '弱条纹畴临界厚度 2 * pi * Delta_0',
            quantity: statics?.t_c,
            siUnit: 'm',
            engUnit: 'nm',
        },
        {
            symbol: 'R_sd',
            labelEn: 'Sphere single-domain critical radius',
            labelZh: '球形颗粒单畴临界半径 R_sd',
            quantity: statics?.R_sd,
            siUnit: 'm',
            engUnit: 'nm',
        },
    ];

    const fieldRows: readonly DerivedTableRow[] = [
        {
            symbol: 'B_s',
            labelEn: 'Saturation induction mu_0 * M_s',
            labelZh: '饱和磁感应强度 mu_0 * M_s',
            quantity: statics?.B_s,
            siUnit: 'T',
            engUnit: 'mT',
        },
        {
            symbol: 'B_K',
            labelEn: 'Bare uniaxial anisotropy field 2 * K_u1 / M_s',
            labelZh: '裸单轴各向异性场 2 * K_u1 / M_s',
            quantity: statics?.B_K,
            siUnit: 'T',
            engUnit: 'mT',
        },
        {
            symbol: 'B_Keff',
            labelEn: 'Effective PMA field 2 * K_eff / M_s',
            labelZh: '有效垂直各向异性场 2 * K_eff / M_s',
            quantity: statics?.B_Keff,
            siUnit: 'T',
            engUnit: 'mT',
        },
        {
            symbol: 'B_DMI',
            labelEn: 'Effective DMI field |D| / (M_s * Delta_eff)',
            labelZh: '有效 DMI 等效场 |D| / (M_s * Delta_eff)',
            quantity: statics?.B_DMI,
            siUnit: 'T',
            engUnit: 'mT',
        },
        {
            symbol: 'B_D',
            labelEn: 'Bulk conical saturation field D^2 / (2 * A_ex * M_s)',
            labelZh: '体手性锥形饱和场 B_D',
            quantity: statics?.B_D,
            siUnit: 'T',
            engUnit: 'mT',
        },
        {
            symbol: 'B_sw',
            labelEn: 'Stoner-Wohlfarth switching field B_sw(theta_B)',
            labelZh: 'Stoner-Wohlfarth 相干翻转场 B_sw(theta_B)',
            quantity: statics?.B_sw,
            siUnit: 'T',
            engUnit: 'mT',
        },
        {
            symbol: 'B_W_0',
            labelEn: 'Schryer-Walker breakdown field (D = 0)',
            labelZh: '零 DMI Walker 击穿场 B_W_0',
            quantity: statics?.B_W_0,
            siUnit: 'T',
            engUnit: 'mT',
        },
        {
            symbol: 'B_W_DMI',
            labelEn: 'Strong-DMI Neel-wall Walker field',
            labelZh: '强 DMI Neel 壁 Walker 击穿场 B_W_DMI',
            quantity: statics?.B_W_DMI,
            siUnit: 'T',
            engUnit: 'mT',
        },
    ];

    const renderPrimaryKpiGrid = (): JSX.Element => (
        <div class="grid grid-cols-2 gap-2">
            <KpiCard
                symbol="l_ex"
                label={biCopy('Exchange', '交换长度')}
                quantity={statics?.l_ex}
                siUnit="m"
                engUnit="nm"
                unitSystem={unitMode}
                showSiCopy={isAdvanced}
                {...(snapDiff?.outputDeltas.l_ex !== undefined
                    ? { delta: snapDiff.outputDeltas.l_ex }
                    : {})}
            />
            <KpiCard
                symbol="Delta_eff"
                label={biCopy('Wall Width', '畴壁参数')}
                quantity={statics?.Delta_eff}
                siUnit="m"
                engUnit="nm"
                unitSystem={unitMode}
                showSiCopy={isAdvanced}
                {...(snapDiff?.outputDeltas.Delta_eff !== undefined
                    ? { delta: snapDiff.outputDeltas.Delta_eff }
                    : {})}
            />
            <KpiCard
                symbol="K_eff"
                label={biCopy('Eff. PMA', '有效 PMA')}
                quantity={statics?.K_eff}
                siUnit="J/m^3"
                engUnit="kJ/m^3"
                unitSystem={unitMode}
                showSiCopy={isAdvanced}
                {...(snapDiff?.outputDeltas.K_eff !== undefined
                    ? { delta: snapDiff.outputDeltas.K_eff }
                    : {})}
            />
            <KpiCard
                symbol="Q"
                label={biCopy('Quality', '品质因数')}
                quantity={statics?.Q}
                siUnit=""
                unitSystem={unitMode}
                showSiCopy={isAdvanced}
                {...(snapDiff?.outputDeltas.Q !== undefined
                    ? { delta: snapDiff.outputDeltas.Q }
                    : {})}
            />
            <KpiCard
                symbol="kappa"
                label={biCopy('Chiral Ratio', '手性稳定比')}
                quantity={statics?.kappa}
                siUnit=""
                unitSystem={unitMode}
                showSiCopy={isAdvanced}
                {...(snapDiff?.outputDeltas.kappa !== undefined
                    ? { delta: snapDiff.outputDeltas.kappa }
                    : {})}
            />
            <KpiCard
                symbol="B_Keff"
                label={biCopy('Anis. Field', '各向异性场')}
                quantity={statics?.B_Keff}
                siUnit="T"
                engUnit="mT"
                unitSystem={unitMode}
                showSiCopy={isAdvanced}
                {...(snapDiff?.outputDeltas.B_Keff !== undefined
                    ? { delta: snapDiff.outputDeltas.B_Keff }
                    : {})}
            />
        </div>
    );

    const renderQuantityTable = (
        titleEn: string,
        titleZh: string,
        rows: readonly DerivedTableRow[],
    ): JSX.Element => (
        <div class="border border-border rounded bg-background overflow-hidden">
            <div class="px-3 py-2 bg-surface border-b border-border text-xs font-semibold text-foreground">
                <Bi en={titleEn} zh={titleZh} />
            </div>
            <div class="divide-y divide-border">
                {rows.map((r) => {
                    const fmt = formatQuantityForDisplay(r.quantity, {
                        siUnit: r.siUnit,
                        ...(r.engUnit !== undefined ? { engUnit: r.engUnit } : {}),
                        unitSystem: unitMode,
                    });
                    return (
                        <div
                            key={r.symbol}
                            class="px-3 py-2 flex items-baseline justify-between gap-3"
                        >
                            <div class="text-xs text-text-muted min-w-0">
                                <span class="font-mono font-semibold text-foreground mr-1.5">
                                    {r.symbol}
                                </span>
                                <Bi en={r.labelEn} zh={r.labelZh} />
                            </div>
                            <div
                                class="shrink-0 text-right font-mono tabular-nums"
                                title={fmt.reasonText ?? ''}
                            >
                                <span class="text-sm font-bold text-foreground">
                                    {fmt.valueText}
                                </span>
                                {fmt.status === 'ok' && fmt.displayUnit ? (
                                    <span class="ml-1 text-xs font-normal text-text-muted">
                                        <UnitLabel unit={fmt.displayUnit} />
                                    </span>
                                ) : null}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );

    const renderAdvisorOutcomeBox = (): JSX.Element | null => {
        if (advisorRes === null) return null;
        return (
            <div class="border border-dashed border-foreground rounded bg-background p-3 space-y-2 text-xs">
                {advisorRes.triggered && advisorRes.suggestion ? (
                    <>
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <StatusBadge
                                tier="warn"
                                prefix="GUIDED MESH SUGGESTION"
                                label={{
                                    en: 'Box-preserving 7-smooth refinement available',
                                    zh: '已生成保持仿真盒尺寸的 7-smooth 加密方案',
                                }}
                            />
                            <button
                                type="button"
                                onClick={() => {
                                    if (advisorRes.suggestion) {
                                        store.applyGuidedMeshValues(advisorRes.suggestion.after);
                                        setAdvisorRes(null);
                                    }
                                }}
                                class={BTN_PRIMARY}
                            >
                                <Bi en="Apply Suggested Mesh" zh="一键应用推荐网格" />
                            </button>
                        </div>
                        <pre class="m-0 p-2 border border-border rounded bg-surface text-foreground font-mono tabular-nums text-[11px] overflow-x-auto max-w-full">
                            {advisorRes.suggestion.mx3Snippet}
                        </pre>
                    </>
                ) : (
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <StatusBadge
                            tier="pass"
                            prefix="ADVISOR"
                            label={{
                                en: 'Active mesh satisfies 7-smooth cuFFT and < 0.50 * l_min criteria.',
                                zh: '当前网格已满足 7-smooth cuFFT 与 < 0.50 * l_min 稳定性判据。',
                            }}
                        />
                        <button
                            type="button"
                            onClick={() => setAdvisorRes(null)}
                            class={BTN_MICRO}
                        >
                            <Bi en="Dismiss" zh="关闭" />
                        </button>
                    </div>
                )}
            </div>
        );
    };

    const renderDetailedMeshBreakdown = (): JSX.Element | null => {
        if (!mh || !mh.valid) return null;
        return (
            <div class="space-y-2.5 pt-2.5 border-t border-border text-xs">
                {/* Lateral vs Active Vertical Discretization */}
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div class="border border-border rounded bg-background p-2.5 space-y-1 min-w-0">
                        <div class="flex items-center justify-between gap-1 flex-wrap">
                            <span class="text-xs text-text-muted">
                                <Bi en="Lateral max(dx,dy)/l_min" zh="横向比 max(dx,dy)/l_min" />
                            </span>
                            <StatusBadge
                                tier={gradeToStatusTier(mh.lateralGrade)}
                                label={mh.lateralGrade.toUpperCase()}
                            />
                        </div>
                        <div class="text-base font-bold text-foreground font-mono tabular-nums">
                            {formatScalarReadout(mh.lateralResolutionRatio.value, 4)}
                        </div>
                        <div class="font-mono tabular-nums text-xs text-text-muted">
                            l_min ({mh.raw.controllingScale ?? 'scale'}) ={' '}
                            {
                                formatQuantityForDisplay(mh.raw.l_min, {
                                    siUnit: 'm',
                                    engUnit: 'nm',
                                    unitSystem: unitMode,
                                }).valueText
                            }{' '}
                            {unitMode === 'engineering' ? 'nm' : 'm'}
                        </div>
                    </div>

                    <div class="border border-border rounded bg-background p-2.5 space-y-1 min-w-0">
                        <div class="flex items-center justify-between gap-1 flex-wrap">
                            <span class="text-xs text-text-muted">
                                <Bi en="Active Vertical (z-axis)" zh="有效纵向离散 (z 轴)" />
                            </span>
                            <StatusBadge
                                tier={gradeToStatusTier(mh.verticalGrade)}
                                label={
                                    mh.isSingle2DLayer
                                        ? '2D (Nz=1)'
                                        : mh.verticalGrade.toUpperCase()
                                }
                            />
                        </div>
                        <div class="text-base font-bold text-foreground font-mono tabular-nums">
                            {mh.isSingle2DLayer ? (
                                <Bi en="0 z-derivatives" zh="无 z 向差分导数" />
                            ) : (
                                `${formatScalarReadout(mh.activeVerticalResolutionRatio.value, 4)}`
                            )}
                        </div>
                        {mh.nz1VerticalPenaltyBypassed ? (
                            <div class="font-mono text-[11px] text-accent font-semibold">
                                <Bi
                                    en="[Nz=1 slab-dz penalty bypassed]"
                                    zh="[已豁免 Nz=1 膜厚 dz 伪惩罚]"
                                />
                            </div>
                        ) : (
                            <div class="font-mono text-xs text-text-muted">
                                {mh.isSingle2DLayer ? (
                                    <Bi en="Single 2D layer" zh="单层二维薄膜" />
                                ) : (
                                    <Bi en="3D multi-layer z-coupling" zh="三维多层 z 向耦合" />
                                )}
                            </div>
                        )}
                    </div>
                </div>

                {/* Wall Angle & cuFFT 7-Smoothness */}
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div class="border border-border rounded bg-background p-2.5 space-y-1 min-w-0">
                        <div class="flex items-center justify-between gap-1 flex-wrap">
                            <span class="text-xs text-text-muted">
                                <Bi en="Neighbor Wall Angle" zh="相邻格点畴壁转角" />
                            </span>
                            <StatusBadge
                                tier={
                                    mh.wallAngleStatus === 'pass'
                                        ? 'pass'
                                        : mh.wallAngleStatus === 'na'
                                          ? 'na'
                                          : mh.wallAngleStatus === 'undersampled'
                                            ? 'fail'
                                            : 'warn'
                                }
                                label={mh.wallAngleStatus}
                            />
                        </div>
                        <div class="flex items-baseline gap-1.5 flex-wrap">
                            <span class="text-base font-bold text-foreground font-mono tabular-nums">
                                {mh.raw.dtheta_max_deg.status === 'ok' &&
                                mh.raw.dtheta_max_deg.value !== null
                                    ? mh.raw.dtheta_max_deg.value.toFixed(2)
                                    : 'N/A'}
                            </span>
                            <span class="text-xs text-text-muted font-mono">
                                <Bi en="deg (< 20 target)" zh="度 (目标 < 20)" />
                            </span>
                        </div>
                    </div>

                    <div class="border border-border rounded bg-background p-2.5 space-y-1 min-w-0">
                        <div class="flex items-center justify-between gap-1 flex-wrap">
                            <span class="text-xs text-text-muted">
                                <Bi en="cuFFT & GPU VRAM" zh="cuFFT 与显存估算" />
                            </span>
                            <StatusBadge
                                tier={mh.raw.cufft.allSmooth ? 'pass' : 'warn'}
                                label={mh.raw.cufft.allSmooth ? '7-SMOOTH' : 'NON-SMOOTH'}
                            />
                        </div>
                        <div class="flex items-baseline gap-1.5 flex-wrap">
                            <span class="text-base font-bold text-foreground font-mono tabular-nums">
                                ~{formatScalarReadout(mh.raw.vramEstimateMB.value, 3)}
                            </span>
                            <span class="text-xs text-text-muted font-mono">MB VRAM</span>
                        </div>
                    </div>
                </div>

                {!mh.raw.cufft.allSmooth ? (
                    <div class="border border-dashed border-foreground rounded bg-background p-2.5 font-mono tabular-nums text-[11px] break-words">
                        <Bi
                            en="Non-7-smooth axis nearest neighbors: "
                            zh="非 7-smooth 网格轴邻近推荐值: "
                        />
                        {(['Nx', 'Ny', 'Nz'] as const)
                            .filter((ax) => mh.raw.cufft[ax] && !mh.raw.cufft[ax]!.isSmooth)
                            .map((ax) => {
                                const c = mh.raw.cufft[ax]!;
                                return `${ax}=${c.n} -> [${c.lower}, ${c.upper}]`;
                            })
                            .join(' | ')}
                    </div>
                ) : null}

                {mh.transparencyNote ? (
                    <div class="border border-border rounded bg-background p-2.5 text-xs text-foreground leading-snug">
                        <span class="font-mono font-bold text-accent mr-1.5">[NOTE]</span>
                        <Bi text={mh.transparencyNote} />
                    </div>
                ) : null}

                {mh.raw.spiralWinding.length > 0 ? (
                    <div class="border border-border rounded bg-background p-2.5 space-y-1 font-mono tabular-nums text-[11px]">
                        <div class="font-bold text-accent">
                            <Bi
                                en="PBC Spiral Pitch Quantization"
                                zh="周期边界螺旋周期量子化"
                            />
                        </div>
                        {mh.raw.spiralWinding.map((sw) => (
                            <div key={sw.axis}>
                                Axis {sw.axis.toUpperCase()} (PBC={sw.pbcRepeats}): N_wind=
                                {formatScalarReadout(sw.N_wind.value, 3)}, mismatch=
                                {sw.relativePitchMismatch.value !== null
                                    ? `${(sw.relativePitchMismatch.value * 100).toFixed(1)}%`
                                    : 'N/A'}
                            </div>
                        ))}
                    </div>
                ) : null}

                {/* Level-1 Thick-Flake 1D Magnetostatic Caveat Prose (when t > l_ex on PMA) */}
                {thickCaveat.triggered && thickCaveat.headline && thickCaveat.body ? (
                    <div class="border border-dashed border-foreground rounded bg-background p-3 space-y-2">
                        <div class="flex items-center gap-2 flex-wrap">
                            <StatusBadge tier="warn" prefix="THICK-SLAB 1D CAVEAT" />
                            <strong class="text-xs text-foreground">
                                <Bi text={thickCaveat.headline} />
                            </strong>
                        </div>
                        <div class="text-xs text-text-muted leading-snug">
                            <Bi text={thickCaveat.body} />
                        </div>
                        <button
                            type="button"
                            onClick={onJumpToSkyrmionSolver}
                            class={BTN_PRIMARY}
                        >
                            <Bi
                                en="Open Skyrmion Variational Solver"
                                zh="打开斯格明子有限厚度变分求解器"
                            />
                        </button>
                    </div>
                ) : null}

                {/* Guided 7-Smooth Mesh Advisor Action */}
                <div class="flex items-center justify-between gap-2 flex-wrap pt-1">
                    <span class="text-xs text-text-muted">
                        <Bi
                            en="Box-preserving 7-smooth refinement check:"
                            zh="保持仿真盒尺寸的 7-smooth 网格优化检测:"
                        />
                    </span>
                    <button
                        type="button"
                        disabled={!statics?.valid || advisorBusy}
                        onClick={() => {
                            void handleRunMeshAdvisor();
                        }}
                        class={BTN_SECONDARY}
                    >
                        <Bi
                            en={advisorBusy ? 'Checking...' : 'Run Guided Mesh Advisor'}
                            zh={advisorBusy ? '正在评估...' : '运行 7-Smooth 网格顾问'}
                        />
                    </button>
                </div>

                {renderAdvisorOutcomeBox()}
            </div>
        );
    };

    const renderCategorizedDerivedTables = (): JSX.Element => (
        <div class="space-y-3">
            <div class="flex items-center gap-1.5 flex-wrap">
                {(
                    [
                        { id: 'all' as const, en: 'All (24)', zh: '全部 (24)' },
                        { id: 'energies' as const, en: 'Energies (7)', zh: '能量与无量纲 (7)' },
                        { id: 'lengths' as const, en: 'Lengths (9)', zh: '特征长度 (9)' },
                        { id: 'fields' as const, en: 'Fields (8)', zh: '特征磁场 (8)' },
                    ] as const
                ).map((cat) => (
                    <button
                        key={cat.id}
                        type="button"
                        onClick={() => setDerivedCategory(cat.id)}
                        class={derivedCategory === cat.id ? BTN_PRIMARY : BTN_MICRO}
                    >
                        <Bi en={cat.en} zh={cat.zh} />
                    </button>
                ))}
            </div>

            {derivedCategory === 'all' || derivedCategory === 'energies'
                ? renderQuantityTable(
                      'Energies & Chiral Ratios',
                      '能量密度与手性无量纲判据',
                      energyRows,
                  )
                : null}
            {derivedCategory === 'all' || derivedCategory === 'lengths'
                ? renderQuantityTable(
                      'Characteristic Micromagnetic Lengths',
                      '微磁学特征长度尺度',
                      lengthRows,
                  )
                : null}
            {derivedCategory === 'all' || derivedCategory === 'fields'
                ? renderQuantityTable(
                      'Characteristic & Critical Fields',
                      '特征磁场与临界翻转/击穿场',
                      fieldRows,
                  )
                : null}
        </div>
    );

    const boxLxNm = mh?.valid ? formatScalarReadout((mh.raw.boxSize.Lx.value ?? 0) * 1e9, 4) : null;
    const boxLyNm = mh?.valid ? formatScalarReadout((mh.raw.boxSize.Ly.value ?? 0) * 1e9, 4) : null;
    const boxLzNm = mh?.valid ? formatScalarReadout((mh.raw.boxSize.Lz.value ?? 0) * 1e9, 4) : null;

    // Mandatory Safety Exception: Check if any hidden Level-1 fields have active validation errors in Basic mode
    const hiddenBasicMaterialErrors: NumericFieldController[] = !isAdvanced
        ? [f.alpha, f.B_z, f.theta_B_deg, f.g_factor, f.K_s, f.D_s].filter(
              (ctrl) => ctrl.validationError.value !== null,
          )
        : [];
    const hiddenBasicPbcErrors: NumericFieldController[] = !isAdvanced
        ? [f.PBC_x, f.PBC_y, f.PBC_z].filter((ctrl) => ctrl.validationError.value !== null)
        : [];
    const hiddenPrismErrors =
        !isAdvanced &&
        demag !== 'aharoni-prism' &&
        (f.Lx.validationError.value !== null ||
            f.Ly.validationError.value !== null ||
            f.Lz.validationError.value !== null);

    const bothDmiActiveOrErrored =
        ((f.D_ind.siValue.value ?? 0) !== 0 && (f.D_bulk.siValue.value ?? 0) !== 0) ||
        f.D_ind.validationError.value !== null ||
        f.D_bulk.validationError.value !== null;

    // =========================================================================
    // BASIC MODE (CALM, DEDUPLICATED, ABOVE-THE-FOLD BASELINE: WISE + CRONTAB.GURU)
    // =========================================================================
    if (!isAdvanced) {
        const activeDmiField = basicDmiKind === 'bulk' ? f.D_bulk : f.D_ind;

        return (
            <div
                id="v1-panel-core-mesh"
                role="tabpanel"
                aria-labelledby="v1-tab-core-mesh"
                class="space-y-3 min-w-0"
            >
                <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    {/* Left Column: Core Material & Core Mesh Inputs */}
                    <div class="lg:col-span-7 space-y-3 min-w-0">
                        {/* Card 1: Core Material Constants & Geometry Mode */}
                        <section class="border border-border rounded bg-background overflow-hidden">
                            <div class="px-3.5 py-2 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                                <h2 class="text-sm font-bold m-0 text-foreground">
                                    <Bi
                                        en="Core Material & Geometry"
                                        zh="核心微磁材料与几何"
                                    />
                                </h2>

                                {/* Compact Geometry Mode Pill Switch */}
                                <div
                                    role="group"
                                    aria-label="Demagnetization geometry mode"
                                    class="inline-flex items-center border border-border rounded p-0.5 bg-background"
                                >
                                    <button
                                        type="button"
                                        aria-pressed={demag === 'thin-film'}
                                        onClick={() => {
                                            store.demagMode.value = 'thin-film';
                                        }}
                                        class={`px-2 py-0.5 text-[11px] rounded cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${
                                            demag === 'thin-film'
                                                ? 'bg-accent text-background font-semibold'
                                                : 'text-foreground hover:text-accent'
                                        }`}
                                    >
                                        <Bi en="Thin Film (2D)" zh="超薄膜 (2D)" />
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={demag === 'aharoni-prism'}
                                        onClick={() => {
                                            store.demagMode.value = 'aharoni-prism';
                                        }}
                                        class={`px-2 py-0.5 text-[11px] rounded cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${
                                            demag === 'aharoni-prism'
                                                ? 'bg-accent text-background font-semibold'
                                                : 'text-foreground hover:text-accent'
                                        }`}
                                    >
                                        <Bi en="3D Prism" zh="三维棱柱" />
                                    </button>
                                </div>
                            </div>

                            <div class="p-3.5 space-y-3">
                                <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-3.5 gap-y-2.5">
                                    <NumericFieldCard field={f.M_s} store={store} />
                                    <NumericFieldCard field={f.A_ex} store={store} />
                                    <NumericFieldCard field={f.K_u1} store={store} />
                                    <NumericFieldCard field={f.t} store={store} />

                                    {bothDmiActiveOrErrored ? (
                                        <>
                                            <NumericFieldCard field={f.D_ind} store={store} />
                                            <NumericFieldCard field={f.D_bulk} store={store} />
                                        </>
                                    ) : (
                                        <div class="sm:col-span-2">
                                            <NumericFieldCard
                                                field={activeDmiField}
                                                store={store}
                                                labelAccessory={
                                                    <div class="inline-flex items-center border border-border rounded p-0.5 bg-background">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setBasicDmiKind('interfacial')
                                                            }
                                                            class={`px-1.5 py-0.5 font-mono text-[10px] rounded cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${
                                                                basicDmiKind === 'interfacial'
                                                                    ? 'bg-accent text-background font-semibold'
                                                                    : 'text-text-muted hover:text-foreground'
                                                            }`}
                                                        >
                                                            <Bi
                                                                en="Interfacial D_ind"
                                                                zh="界面 D_ind"
                                                            />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setBasicDmiKind('bulk')}
                                                            class={`px-1.5 py-0.5 font-mono text-[10px] rounded cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${
                                                                basicDmiKind === 'bulk'
                                                                    ? 'bg-accent text-background font-semibold'
                                                                    : 'text-text-muted hover:text-foreground'
                                                            }`}
                                                        >
                                                            <Bi en="Bulk D_bulk" zh="体相 D_bulk" />
                                                        </button>
                                                    </div>
                                                }
                                            />
                                        </div>
                                    )}
                                </div>

                                {demag === 'aharoni-prism' || hiddenPrismErrors ? (
                                    <div
                                        class={`grid grid-cols-1 sm:grid-cols-2 ${
                                            isWide ? 'xl:grid-cols-3' : ''
                                        } gap-3 pt-2.5 border-t border-border`}
                                    >
                                        <NumericFieldCard field={f.Lx} store={store} compact />
                                        <NumericFieldCard field={f.Ly} store={store} compact />
                                        <NumericFieldCard field={f.Lz} store={store} compact />
                                    </div>
                                ) : null}

                                {/* Safety Exception: Surface any invalid draft on hidden Level-1 fields */}
                                {hiddenBasicMaterialErrors.length > 0 ? (
                                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2.5 border-t border-dashed border-foreground">
                                        {hiddenBasicMaterialErrors.map((ctrl) => (
                                            <NumericFieldCard
                                                key={ctrl.key}
                                                field={ctrl}
                                                store={store}
                                                compact
                                            />
                                        ))}
                                    </div>
                                ) : null}
                            </div>
                        </section>

                        {/* Card 2: Core Discretization Mesh (Cell Size & Grid) */}
                        <section class="border border-border rounded bg-background overflow-hidden">
                            <div class="px-3.5 py-2 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                                <h2 class="text-sm font-bold m-0 text-foreground">
                                    <Bi
                                        en="Discretization Mesh"
                                        zh="有限差分网格"
                                    />
                                </h2>
                                {boxLxNm && boxLyNm && boxLzNm ? (
                                    <span class="font-mono tabular-nums text-xs text-foreground">
                                        <Bi en="Box:" zh="仿真盒:" /> {boxLxNm} x {boxLyNm} x{' '}
                                        {boxLzNm} nm
                                    </span>
                                ) : null}
                            </div>

                            <div class="p-3.5 space-y-2.5">
                                <div
                                    class={`grid grid-cols-1 sm:grid-cols-2 ${
                                        isWide ? 'xl:grid-cols-3' : ''
                                    } gap-x-3.5 gap-y-2`}
                                >
                                    <NumericFieldCard field={f.dx} store={store} compact />
                                    <NumericFieldCard field={f.Nx} store={store} compact />
                                    <NumericFieldCard field={f.dy} store={store} compact />
                                    <NumericFieldCard field={f.Ny} store={store} compact />
                                    <NumericFieldCard field={f.dz} store={store} compact />
                                    <NumericFieldCard field={f.Nz} store={store} compact />
                                </div>

                                {hiddenBasicPbcErrors.length > 0 ? (
                                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t border-dashed border-foreground">
                                        {hiddenBasicPbcErrors.map((ctrl) => (
                                            <NumericFieldCard
                                                key={ctrl.key}
                                                field={ctrl}
                                                store={store}
                                                compact
                                            />
                                        ))}
                                    </div>
                                ) : null}
                            </div>
                        </section>
                    </div>

                    {/* Right Column: Canonical Tier-1 Outputs & Concise Mesh Status Summary */}
                    <div class="lg:col-span-5 space-y-3 min-w-0">
                        {/* Single Canonical Tier-1 Characteristic Scales & Regime Readout */}
                        <section
                            aria-label="Primary Tier-1 Outputs"
                            class="border border-border rounded bg-background overflow-hidden"
                        >
                            <div class="px-3.5 py-2 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                                <h2 class="text-sm font-bold m-0 text-foreground">
                                    <Bi
                                        en="Tier-1 Scales & Regime"
                                        zh="第一层特征尺度与区间"
                                    />
                                </h2>
                                <StatusBadge
                                    tier={regimeSummary.tier}
                                    prefix="REGIME"
                                    label={regimeSummary.pillLabel}
                                />
                            </div>

                            <div class="p-3.5 space-y-2.5">
                                {/* Human-Readable Plain-Language Physical Summary */}
                                <div class="border border-border rounded bg-background px-2.5 py-2 space-y-0.5">
                                    <div class="text-xs font-bold text-foreground leading-snug">
                                        <Bi text={regimeSummary.headline} />
                                    </div>
                                    <div class="text-[11px] text-text-muted leading-snug">
                                        <Bi text={regimeSummary.detail} />
                                    </div>
                                </div>

                                {/* 6 Canonical Primary Tier-1 KPIs (Zero Duplication) */}
                                {renderPrimaryKpiGrid()}

                                {/* Default-Collapsed Level-1 All 24 Derived Quantities Trigger */}
                                <button
                                    type="button"
                                    aria-expanded={basicDerivedExpanded}
                                    onClick={() => setBasicDerivedExpanded(!basicDerivedExpanded)}
                                    class="w-full flex items-center justify-between gap-2 border border-border rounded bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition-colors cursor-pointer"
                                >
                                    <Bi
                                        en={
                                            basicDerivedExpanded
                                                ? 'Hide Full 24-Quantity Static Tables'
                                                : 'All 24 Derived Energies, Lengths & Fields'
                                        }
                                        zh={
                                            basicDerivedExpanded
                                                ? '收起全部 24 项导出物理量表'
                                                : '展开全部 24 项导出能量、尺度与临界场'
                                        }
                                    />
                                    <span class="font-mono text-xs font-bold shrink-0">
                                        {basicDerivedExpanded ? '[-]' : '[+]'}
                                    </span>
                                </button>

                                {basicDerivedExpanded ? renderCategorizedDerivedTables() : null}
                            </div>
                        </section>

                        {/* Concise Mesh Status Summary Card with Default-Collapsed Expand Trigger */}
                        <section class="border border-border rounded bg-background overflow-hidden">
                            <div class="px-3.5 py-2 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                                <h2 class="text-sm font-bold m-0 text-foreground">
                                    <Bi en="Mesh Health Summary" zh="网格离散健康摘要" />
                                </h2>
                                {mh?.valid ? (
                                    <StatusBadge
                                        tier={gradeToStatusTier(mh.activeGrade)}
                                        prefix="MESH"
                                        label={mh.activeGrade.toUpperCase()}
                                    />
                                ) : (
                                    <StatusBadge tier="na" prefix="MESH" label="N/A" />
                                )}
                            </div>

                            <div class="p-3.5 space-y-2.5">
                                {!mh || !mh.valid ? (
                                    <div class="text-xs text-text-muted">
                                        <Bi
                                            en="Provide valid core material constants and positive grid/cell sizes to evaluate mesh health."
                                            zh="请输入有效材料常数与正网格尺寸以评估离散健康度。"
                                        />
                                    </div>
                                ) : (
                                    <>
                                        <div class="grid grid-cols-2 gap-2">
                                            <div class="border border-border rounded bg-background px-2.5 py-2 space-y-0.5 min-w-0">
                                                <div class="text-[11px] text-text-muted leading-tight">
                                                    <Bi
                                                        en="Cell / l_min Ratio"
                                                        zh="控制步长比"
                                                    />
                                                </div>
                                                <div class="flex items-baseline gap-1">
                                                    <span class="text-base font-bold text-foreground font-mono tabular-nums">
                                                        {formatScalarReadout(
                                                            mh.activeResolutionRatio.value,
                                                            3,
                                                        )}
                                                    </span>
                                                    <span class="text-xs text-text-muted font-mono">
                                                        x
                                                    </span>
                                                </div>
                                                <div class="text-[11px] font-mono tabular-nums text-text-muted">
                                                    <Bi en="< 0.50 target" zh="目标 < 0.50" />
                                                </div>
                                            </div>

                                            <div class="border border-border rounded bg-background px-2.5 py-2 space-y-0.5 min-w-0">
                                                <div class="text-[11px] text-text-muted leading-tight">
                                                    <Bi
                                                        en="Cells / Domain Wall"
                                                        zh="每畴壁格点"
                                                    />
                                                </div>
                                                <div class="flex items-baseline gap-1">
                                                    <span class="text-base font-bold text-foreground font-mono tabular-nums">
                                                        {formatScalarReadout(
                                                            mh.raw.cells_per_DW.value,
                                                            3,
                                                        )}
                                                    </span>
                                                    <span class="text-xs text-text-muted font-mono">
                                                        cells
                                                    </span>
                                                </div>
                                                <div class="text-[11px] font-mono tabular-nums text-text-muted">
                                                    ~{formatScalarReadout(mh.raw.vramEstimateMB.value, 3)}{' '}
                                                    MB VRAM
                                                </div>
                                            </div>
                                        </div>

                                        {!mh.raw.cufft.allSmooth || thickCaveat.triggered ? (
                                            <div class="flex items-center gap-1.5 flex-wrap">
                                                {!mh.raw.cufft.allSmooth ? (
                                                    <StatusBadge
                                                        tier="warn"
                                                        prefix="cuFFT"
                                                        label={{
                                                            en: 'Non-7-smooth grid',
                                                            zh: '非 7-smooth 网格',
                                                        }}
                                                    />
                                                ) : null}
                                                {thickCaveat.triggered ? (
                                                    <StatusBadge
                                                        tier="warn"
                                                        prefix="1D CAVEAT"
                                                        label={{
                                                            en: 't > l_ex (expand details)',
                                                            zh: 't > l_ex (展开查看详情)',
                                                        }}
                                                    />
                                                ) : null}
                                            </div>
                                        ) : null}

                                        <button
                                            type="button"
                                            aria-expanded={basicMeshExpanded}
                                            onClick={() => setBasicMeshExpanded(!basicMeshExpanded)}
                                            class="w-full flex items-center justify-between gap-2 border border-border rounded bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition-colors cursor-pointer"
                                        >
                                            <Bi
                                                en={
                                                    basicMeshExpanded
                                                        ? 'Hide Mesh Diagnostics & Advisor'
                                                        : 'Diagnostics & 7-Smooth Mesh Advisor'
                                                }
                                                zh={
                                                    basicMeshExpanded
                                                        ? '收起详细网格诊断与顾问'
                                                        : '展开详细网格诊断与 7-Smooth 顾问'
                                                }
                                            />
                                            <span class="font-mono text-xs font-bold shrink-0">
                                                {basicMeshExpanded ? '[-]' : '[+]'}
                                            </span>
                                        </button>

                                        {basicMeshExpanded ? renderDetailedMeshBreakdown() : null}
                                    </>
                                )}
                            </div>
                        </section>
                    </div>
                </div>

                {/* Subtle Progressive Disclosure Footer Hint */}
                <div class="border border-border rounded bg-background px-3.5 py-2 flex items-center justify-between gap-2 flex-wrap text-xs text-text-muted">
                    <span>
                        <Bi
                            en="Need external field tilt, Gilbert damping, custom Lande g, DMI sign conventions, PBC repeats, or quick A/B snapshots?"
                            zh="需要设置外场倾角、Gilbert 阻尼、自定义 Lande g 因子、DMI 符号约定、周期边界或 A/B 快照对比？"
                        />
                    </span>
                    <button
                        type="button"
                        onClick={() => onSetDisclosureMode('advanced')}
                        class={BTN_MICRO}
                    >
                        <Bi en="Switch to Advanced" zh="切换至高级模式" />
                    </button>
                </div>
            </div>
        );
    }

    // =========================================================================
    // ADVANCED MODE (REGEX101-STYLE STRUCTURED MULTI-ZONE WORKBENCH)
    // =========================================================================
    return (
        <div
            id="v1-panel-core-mesh"
            role="tabpanel"
            aria-labelledby="v1-tab-core-mesh"
            class="space-y-4 min-w-0"
        >
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Left Column: Multi-Zone Input Panels */}
                <div class="lg:col-span-7 space-y-4 min-w-0">
                    {/* Zone 01: Core Continuum Material Constants */}
                    <section class="border border-border rounded bg-background overflow-hidden">
                        <div class="px-4 py-2.5 bg-background border-b border-border flex items-center justify-between gap-2 flex-wrap">
                            <h2 class="text-sm font-bold m-0 text-foreground">
                                <span class="font-mono text-xs text-accent mr-1.5">[01]</span>
                                <Bi
                                    en="Core Continuum Material Constants"
                                    zh="连续微磁核心材料常数"
                                />
                            </h2>
                        </div>
                        <div class="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <NumericFieldCard field={f.M_s} store={store} showExtendedMeta />
                            <NumericFieldCard field={f.A_ex} store={store} showExtendedMeta />
                            <NumericFieldCard field={f.K_u1} store={store} showExtendedMeta />
                            <NumericFieldCard field={f.t} store={store} showExtendedMeta />
                            <NumericFieldCard field={f.D_ind} store={store} showExtendedMeta />
                            <NumericFieldCard field={f.D_bulk} store={store} showExtendedMeta />
                        </div>
                    </section>

                    {/* Zone 02: Damping, External Field Tilt & Interfacial Surface Terms */}
                    <section class="border border-border rounded bg-background overflow-hidden">
                        <div class="px-4 py-2.5 bg-background border-b border-border">
                            <h2 class="text-sm font-bold m-0 text-foreground">
                                <span class="font-mono text-xs text-accent mr-1.5">[02]</span>
                                <Bi
                                    en="Damping, External Field & Interfacial Overlays"
                                    zh="Gilbert 阻尼、外加磁场倾角与界面修正项"
                                />
                            </h2>
                        </div>
                        <div class="p-4 space-y-3.5">
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <NumericFieldCard
                                    field={f.alpha}
                                    store={store}
                                    compact
                                    showExtendedMeta
                                />
                                <NumericFieldCard
                                    field={f.B_z}
                                    store={store}
                                    compact
                                    showExtendedMeta
                                />
                                <NumericFieldCard
                                    field={f.theta_B_deg}
                                    store={store}
                                    compact
                                    showExtendedMeta
                                />
                            </div>
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-border">
                                <NumericFieldCard
                                    field={f.K_s}
                                    store={store}
                                    compact
                                    showExtendedMeta
                                    helperNote={biCopy(
                                        'Interfacial surface anisotropy K_s [J/m^2]',
                                        '界面表面各向异性能密度 K_s [J/m^2]',
                                    )}
                                />
                                <NumericFieldCard
                                    field={f.D_s}
                                    store={store}
                                    compact
                                    showExtendedMeta
                                    helperNote={biCopy(
                                        'Thickness-normalized surface DMI D_s = D * t [J/m]',
                                        '厚度归一化表面 DMI 常数 D_s = D * t [J/m]',
                                    )}
                                />
                            </div>
                        </div>
                    </section>

                    {/* Zone 03: Demagnetization Tensor & Gyromagnetic Standard */}
                    <section class="border border-border rounded bg-background overflow-hidden">
                        <div class="px-4 py-2.5 bg-background border-b border-border">
                            <h2 class="text-sm font-bold m-0 text-foreground">
                                <span class="font-mono text-xs text-accent mr-1.5">[03]</span>
                                <Bi
                                    en="Demagnetization Tensor & Gyromagnetic Ratio"
                                    zh="三维退磁张量模型与旋磁比标准"
                                />
                            </h2>
                        </div>
                        <div class="p-4 space-y-3.5">
                            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div class="border border-border rounded bg-background p-3 space-y-2">
                                    <div class="text-xs font-semibold text-foreground">
                                        <Bi en="Demagnetization Geometry" zh="退磁几何近似模型" />
                                    </div>
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        {(
                                            [
                                                {
                                                    mode: 'thin-film' as DemagMode,
                                                    en: 'Thin Film (dN = 1)',
                                                    zh: '无限超薄膜 (dN = 1)',
                                                },
                                                {
                                                    mode: 'aharoni-prism' as DemagMode,
                                                    en: 'Aharoni 3D Prism',
                                                    zh: 'Aharoni 三维棱柱',
                                                },
                                            ] as const
                                        ).map((opt) => (
                                            <button
                                                key={opt.mode}
                                                type="button"
                                                onClick={() => {
                                                    store.demagMode.value = opt.mode;
                                                }}
                                                class={
                                                    demag === opt.mode ? BTN_PRIMARY : BTN_SECONDARY
                                                }
                                            >
                                                <Bi en={opt.en} zh={opt.zh} />
                                            </button>
                                        ))}
                                    </div>
                                    {statics?.valid ? (
                                        <div class="font-mono tabular-nums text-[11px] text-text-muted">
                                            Nx={formatScalarReadout(statics.demag.Nx.value, 4)}, Ny=
                                            {formatScalarReadout(statics.demag.Ny.value, 4)}, Nz=
                                            {formatScalarReadout(statics.demag.Nz.value, 4)} | dN=
                                            <span class="text-foreground font-semibold">
                                                {formatScalarReadout(statics.demag.dN.value, 4)}
                                            </span>
                                        </div>
                                    ) : null}
                                </div>

                                <div class="border border-border rounded bg-background p-3 space-y-2">
                                    <div class="text-xs font-semibold text-foreground">
                                        <Bi
                                            en="Gyromagnetic Ratio (gamma_LL)"
                                            zh="旋磁比 gamma_LL 标准"
                                        />
                                    </div>
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        {(
                                            [
                                                {
                                                    mode: 'mumax3' as GammaMode,
                                                    en: 'MuMax3 (1.7595e11)',
                                                    zh: 'MuMax3 内置',
                                                },
                                                {
                                                    mode: 'codata' as GammaMode,
                                                    en: 'CODATA (g_e)',
                                                    zh: 'CODATA 自由电子',
                                                },
                                                {
                                                    mode: 'g-factor' as GammaMode,
                                                    en: 'Custom Lande g',
                                                    zh: '自定义 g 因子',
                                                },
                                            ] as const
                                        ).map((opt) => (
                                            <button
                                                key={opt.mode}
                                                type="button"
                                                onClick={() => {
                                                    store.gammaMode.value = opt.mode;
                                                }}
                                                class={
                                                    gamma === opt.mode ? BTN_PRIMARY : BTN_SECONDARY
                                                }
                                            >
                                                <Bi en={opt.en} zh={opt.zh} />
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {demag === 'aharoni-prism' ? (
                                <div
                                    class={`grid grid-cols-1 sm:grid-cols-2 ${
                                        isWide ? 'xl:grid-cols-3' : ''
                                    } gap-3 pt-3 border-t border-border`}
                                >
                                    <NumericFieldCard
                                        field={f.Lx}
                                        store={store}
                                        compact
                                        showExtendedMeta
                                    />
                                    <NumericFieldCard
                                        field={f.Ly}
                                        store={store}
                                        compact
                                        showExtendedMeta
                                    />
                                    <NumericFieldCard
                                        field={f.Lz}
                                        store={store}
                                        compact
                                        showExtendedMeta
                                    />
                                </div>
                            ) : null}

                            {gamma === 'g-factor' ? (
                                <div class="pt-3 border-t border-border max-w-xs">
                                    <NumericFieldCard
                                        field={f.g_factor}
                                        store={store}
                                        compact
                                        showExtendedMeta
                                        helperNote={biCopy(
                                            'Spectroscopic Lande g-factor (e.g. 2.17 Pt/Co, 2.10 Py)',
                                            '谱学 Lande g 因子（如 Pt/Co 约 2.17）',
                                        )}
                                    />
                                </div>
                            ) : null}
                        </div>
                    </section>

                    {/* Zone 04: Finite-Difference Grid, Cell Size & Periodic Boundaries */}
                    <section class="border border-border rounded bg-background overflow-hidden">
                        <div class="px-4 py-2.5 bg-background border-b border-border flex items-center justify-between gap-2 flex-wrap">
                            <h2 class="text-sm font-bold m-0 text-foreground">
                                <span class="font-mono text-xs text-accent mr-1.5">[04]</span>
                                <Bi
                                    en="Discretization Grid & Periodic Boundaries"
                                    zh="有限差分网格与周期边界条件"
                                />
                            </h2>
                            <button
                                type="button"
                                disabled={!statics?.valid || advisorBusy}
                                onClick={() => {
                                    void handleRunMeshAdvisor();
                                }}
                                class={BTN_SECONDARY}
                            >
                                <Bi
                                    en={
                                        advisorBusy
                                            ? 'Checking Mesh...'
                                            : 'Run Guided Mesh Advisor'
                                    }
                                    zh={advisorBusy ? '正在评估...' : '运行 7-Smooth 网格顾问'}
                                />
                            </button>
                        </div>
                        <div class="p-4 space-y-3">
                            <div
                                class={`grid grid-cols-1 sm:grid-cols-2 ${
                                    isWide ? 'xl:grid-cols-3' : ''
                                } gap-3`}
                            >
                                <NumericFieldCard
                                    field={f.dx}
                                    store={store}
                                    compact
                                    showExtendedMeta
                                />
                                <NumericFieldCard
                                    field={f.Nx}
                                    store={store}
                                    compact
                                    showExtendedMeta
                                />
                                <NumericFieldCard
                                    field={f.dy}
                                    store={store}
                                    compact
                                    showExtendedMeta
                                />
                                <NumericFieldCard
                                    field={f.Ny}
                                    store={store}
                                    compact
                                    showExtendedMeta
                                />
                                <NumericFieldCard
                                    field={f.dz}
                                    store={store}
                                    compact
                                    showExtendedMeta
                                />
                                <NumericFieldCard
                                    field={f.Nz}
                                    store={store}
                                    compact
                                    showExtendedMeta
                                />
                                <NumericFieldCard
                                    field={f.PBC_x}
                                    store={store}
                                    compact
                                    showExtendedMeta
                                />
                                <NumericFieldCard
                                    field={f.PBC_y}
                                    store={store}
                                    compact
                                    showExtendedMeta
                                />
                                <NumericFieldCard
                                    field={f.PBC_z}
                                    store={store}
                                    compact
                                    showExtendedMeta
                                />
                            </div>
                            {renderAdvisorOutcomeBox()}
                        </div>
                    </section>
                </div>

                {/* Right Column: Full Mesh Diagnostics & Complete 24-Quantity Derived Inspector */}
                <div class="lg:col-span-5 space-y-4 min-w-0">
                    {/* Zone A: Live Regime, Primary KPIs & Complete Transparent Mesh Health */}
                    <section class="border border-border rounded bg-background overflow-hidden">
                        <div class="px-4 py-2.5 bg-background border-b border-border flex items-center justify-between gap-2 flex-wrap">
                            <h2 class="text-sm font-bold m-0 text-foreground">
                                <Bi
                                    en="Regime & Transparent Mesh Health"
                                    zh="物理区间与透明化网格健康诊断"
                                />
                            </h2>
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <StatusBadge
                                    tier={regimeSummary.tier}
                                    prefix="REGIME"
                                    label={regimeSummary.pillLabel}
                                />
                                {mh?.valid ? (
                                    <StatusBadge
                                        tier={gradeToStatusTier(mh.activeGrade)}
                                        prefix="MESH"
                                        label={mh.activeGrade.toUpperCase()}
                                    />
                                ) : (
                                    <StatusBadge tier="na" prefix="MESH" label="N/A" />
                                )}
                            </div>
                        </div>
                        <div class="p-4 space-y-3">
                            <div class="border border-border rounded bg-background p-3 space-y-1">
                                <div class="text-sm font-bold text-foreground leading-snug">
                                    <Bi text={regimeSummary.headline} />
                                </div>
                                <div class="text-xs text-text-muted leading-relaxed">
                                    <Bi text={regimeSummary.detail} />
                                </div>
                            </div>

                            {renderPrimaryKpiGrid()}

                            {!mh || !mh.valid ? (
                                <div class="text-xs text-text-muted">
                                    <Bi
                                        en="Provide valid core material constants and positive grid/cell sizes to evaluate mesh health."
                                        zh="请输入有效材料常数与正网格尺寸以评估离散健康度。"
                                    />
                                </div>
                            ) : (
                                renderDetailedMeshBreakdown()
                            )}
                        </div>
                    </section>

                    {/* Zone B: Structured 24-Quantity Derived Core Statics Inspector */}
                    <section class="border border-border rounded bg-background overflow-hidden">
                        <div class="px-4 py-2.5 bg-background border-b border-border">
                            <h2 class="text-sm font-bold m-0 text-foreground">
                                <Bi
                                    en="Derived Static Quantities (24)"
                                    zh="完整导出静磁物理量 (24 项)"
                                />
                            </h2>
                        </div>
                        <div class="p-4">{renderCategorizedDerivedTables()}</div>
                    </section>
                </div>
            </div>
        </div>
    );
}
