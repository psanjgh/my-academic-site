import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
    Bi,
    DESIGN_CONTRACT,
    WALL_ANGLE_TARGET_DEG,
    type CalculatorFieldKey,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import type { DemagMode, GammaMode } from '../../../utils/micromag/types.ts';
import {
    AssumptionGatePanel,
    DerivedQuantityRow,
    NotebookCell,
    NotebookFieldInput,
    NotebookKpiTile,
    NotebookSectionCard,
    StatusBadge,
    formatQuantityDisplay,
    formatScalarValue,
    gradeToBadgeTone,
    type NotebookDisclosureMode,
} from './NotebookPrimitives.tsx';

const LEVEL1_SEC2_FIELDS: readonly CalculatorFieldKey[] = Object.freeze([
    'alpha',
    'Lx',
    'Ly',
    'Lz',
    'g_factor',
    'B_z',
    'theta_B_deg',
    'K_s',
    'D_s',
    'D_bulk',
]);

export function Section2CoreScales(props: {
    readonly store: CalculatorStore;
    readonly isOpen: boolean;
    readonly onToggle: () => void;
    readonly disclosureMode: NotebookDisclosureMode;
    readonly onJumpToMeshAudit: () => void;
    readonly onJumpToSkyrmionSolver: () => void;
}): JSX.Element {
    const { store, disclosureMode } = props;
    const statics = store.coreStatics.value;
    const mh = store.meshHealth.value;
    const caveat = store.thickFlake1DCaveat.value;
    const chirality = store.chiralityPreview.value;
    const preferEng = store.unitSystem.value === 'engineering';
    const isAdvMode = disclosureMode === 'advanced';
    const isWide = store.wideView.value;

    // Level-0 DMI symmetry mode selector (allows 1-card DMI input in Basic mode for either interfacial or bulk)
    const dBulkSi = store.fields.D_bulk.siValue.value;
    const dIndSi = store.fields.D_ind.siValue.value;
    const [dmiSymmetryTab, setDmiSymmetryTab] = useState<'interfacial' | 'bulk'>('interfacial');

    useEffect(() => {
        if (dBulkSi !== null && dBulkSi !== 0 && (dIndSi === null || dIndSi === 0)) {
            setDmiSymmetryTab('bulk');
        } else if (dIndSi !== null && dIndSi !== 0 && (dBulkSi === null || dBulkSi === 0)) {
            setDmiSymmetryTab('interfacial');
        }
    }, [dBulkSi, dIndSi]);

    // Level-1 subsections (collapsed in Basic mode; auto-expanded in Advanced mode)
    const [advOptionsOpen, setAdvOptionsOpen] = useState<boolean>(isAdvMode);
    const [fullDerivationsOpen, setFullDerivationsOpen] = useState<boolean>(isAdvMode);

    useEffect(() => {
        setAdvOptionsOpen(isAdvMode);
        setFullDerivationsOpen(isAdvMode);
    }, [isAdvMode]);

    // Safety Exception: never hide a Level-1 field that currently holds an invalid draft
    const hasInvalidLevel1Draft = store.invalidDraftFields.value.some((k) =>
        LEVEL1_SEC2_FIELDS.includes(k),
    );
    const effectiveAdvOptionsOpen = advOptionsOpen || hasInvalidLevel1Draft;

    const sectionBadge = statics?.valid ? (
        <StatusBadge tone="pass" prefix="REGIME" monoText={statics.easyAxisRegime} />
    ) : (
        <StatusBadge tone="warn" prefix="HOLD" en="Awaiting Inputs / Gate" zh="待完善输入或确认" />
    );

    const lexFmt = statics?.valid
        ? formatQuantityDisplay(statics.l_ex, {
              siUnit: 'm',
              engUnit: 'nm',
              preferEngineering: preferEng,
              digits: 3,
          })
        : null;
    const deltaFmt = statics?.valid
        ? formatQuantityDisplay(statics.Delta_eff, {
              siUnit: 'm',
              engUnit: 'nm',
              preferEngineering: preferEng,
              digits: 3,
          })
        : null;
    const kappaText =
        statics?.valid && statics.kappa.status === 'ok'
            ? formatScalarValue(statics.kappa.value, 3)
            : 'N/A';

    const collapsedSummaryNode = statics?.valid ? (
        <span>
            l_ex = {lexFmt?.primaryText ?? 'N/A'} {lexFmt?.primaryUnit ?? ''} | Delta_eff ={' '}
            {deltaFmt?.primaryText ?? 'N/A'} {deltaFmt?.primaryUnit ?? ''} | kappa = {kappaText}
        </span>
    ) : (
        <Bi
            en="Awaiting valid core inputs or assumption confirmation"
            zh="待补充合法核心参数或完成零假设确认"
        />
    );

    const nxVal = store.fields.Nx.siValue.value ?? 256;
    const nyVal = store.fields.Ny.siValue.value ?? 256;
    const nzVal = store.fields.Nz.siValue.value ?? 1;

    const coreInputGridClass = isWide
        ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2'
        : 'grid grid-cols-1 sm:grid-cols-2 gap-1.5';

    return (
        <NotebookSectionCard
            id="v3-sec-2"
            sectionNumber="02"
            titleEn="Core Micromagnetic Inputs & Primary Scales"
            titleZh="核心微磁参数与第一层特征尺度"
            collapsedSummary={collapsedSummaryNode}
            isOpen={props.isOpen}
            onToggle={props.onToggle}
            statusBadge={sectionBadge}
        >
            {/* Level-0 Cell In 2.1: Core Micromagnetic Inputs & Mesh Cell Size */}
            <NotebookCell
                cellTag="In 2.1"
                titleEn="Core Material Tuple, Film Thickness & Mesh Step"
                titleZh="核心材料常数、薄膜厚度与有限差分步长"
                headerExtra={
                    <div class="inline-flex items-center border border-border rounded overflow-hidden font-mono text-[11px]">
                        <button
                            type="button"
                            aria-pressed={dmiSymmetryTab === 'interfacial'}
                            onClick={() => setDmiSymmetryTab('interfacial')}
                            class={`px-2 py-0.5 cursor-pointer ${
                                dmiSymmetryTab === 'interfacial'
                                    ? 'bg-accent text-background font-semibold'
                                    : 'bg-background text-foreground hover:text-accent'
                            }`}
                        >
                            <Bi en="D_ind (Neel)" zh="界面 D_ind" />
                        </button>
                        <button
                            type="button"
                            aria-pressed={dmiSymmetryTab === 'bulk'}
                            onClick={() => setDmiSymmetryTab('bulk')}
                            class={`px-2 py-0.5 border-l border-border cursor-pointer ${
                                dmiSymmetryTab === 'bulk'
                                    ? 'bg-accent text-background font-semibold'
                                    : 'bg-background text-foreground hover:text-accent'
                            }`}
                        >
                            <Bi en="D_bulk (Bloch)" zh="体相 D_bulk" />
                        </button>
                    </div>
                }
            >
                {/* 5 Core Micromagnetic Inputs + 1 Geometry Mode Selector (Spacious 2-Col in Standard, 3-Col in Wide) */}
                <div class={coreInputGridClass}>
                    <NotebookFieldInput
                        field={store.fields.M_s}
                        store={store}
                        showProvenanceTag={isAdvMode}
                        showSiDetails={isAdvMode}
                    />
                    <NotebookFieldInput
                        field={store.fields.A_ex}
                        store={store}
                        showProvenanceTag={isAdvMode}
                        showSiDetails={isAdvMode}
                    />
                    <NotebookFieldInput
                        field={store.fields.K_u1}
                        store={store}
                        showProvenanceTag={isAdvMode}
                        showSiDetails={isAdvMode}
                        {...(isAdvMode
                            ? {
                                  helperEn: '>0 OOP, <0 easy-plane',
                                  helperZh: '>0 垂直易轴, <0 易面',
                              }
                            : {})}
                    />
                    {dmiSymmetryTab === 'interfacial' ? (
                        <NotebookFieldInput
                            field={store.fields.D_ind}
                            store={store}
                            showProvenanceTag={isAdvMode}
                            showSiDetails={isAdvMode}
                        />
                    ) : (
                        <NotebookFieldInput
                            field={store.fields.D_bulk}
                            store={store}
                            showProvenanceTag={isAdvMode}
                            showSiDetails={isAdvMode}
                        />
                    )}
                    <NotebookFieldInput
                        field={store.fields.t}
                        store={store}
                        showProvenanceTag={isAdvMode}
                        showSiDetails={isAdvMode}
                    />
                    <div class="rounded px-2 py-1 bg-background border border-border flex flex-col justify-between gap-0.5 min-w-0">
                        <span class="text-xs text-text-muted flex items-center justify-between gap-1">
                            <span>
                                <Bi en="Geometry / Demag Model" zh="样品退磁几何模型" />
                            </span>
                            <code class="text-xs font-bold text-accent">dN</code>
                        </span>
                        <div class="grid grid-cols-2 border border-border rounded overflow-hidden font-mono text-xs">
                            <button
                                type="button"
                                aria-pressed={store.demagMode.value === 'thin-film'}
                                onClick={() => {
                                    store.demagMode.value = 'thin-film';
                                }}
                                class={`px-2 py-0.5 cursor-pointer transition-colors ${
                                    store.demagMode.value === 'thin-film'
                                        ? 'bg-accent text-background font-semibold'
                                        : 'bg-background text-foreground hover:text-accent'
                                }`}
                            >
                                <Bi en="Thin Film" zh="无限薄膜" />
                            </button>
                            <button
                                type="button"
                                aria-pressed={store.demagMode.value === 'aharoni-prism'}
                                onClick={() => {
                                    store.demagMode.value = 'aharoni-prism';
                                    setAdvOptionsOpen(true);
                                }}
                                class={`px-2 py-0.5 border-l border-border cursor-pointer transition-colors ${
                                    store.demagMode.value === 'aharoni-prism'
                                        ? 'bg-accent text-background font-semibold'
                                        : 'bg-background text-foreground hover:text-accent'
                                }`}
                            >
                                <Bi en="3D Prism" zh="三维棱柱" />
                            </button>
                        </div>
                    </div>
                </div>

                {/* Safety Exception: Immediate inline |D| stacking sign confirmation even in Basic mode */}
                {chirality.requiresExplicitSignConfirmation && (
                    <div class="border-2 border-foreground rounded p-2 bg-background flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div class="flex items-center gap-2 flex-wrap">
                            <StatusBadge
                                tone="warn"
                                prefix="SIGN GATE"
                                en="Magnitude-only |D| requires stacking chirality sign"
                                zh="当前预设仅提供 |D| 幅值，需显式确认叠层手性正负号"
                            />
                        </div>
                        <div class="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => store.confirmAssumptions({ magnitudeSign: 1 })}
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                            >
                                <Bi en="Confirm +|D|" zh="确认 +|D|" />
                            </button>
                            <button
                                type="button"
                                onClick={() => store.confirmAssumptions({ magnitudeSign: -1 })}
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                            >
                                <Bi en="Confirm -|D|" zh="确认 -|D|" />
                            </button>
                        </div>
                    </div>
                )}

                {/* Core Mesh Cell Size Strip (dx, dy, dz) */}
                <div class="pt-1.5 border-t border-border space-y-1">
                    <div class="flex flex-wrap items-center justify-between gap-1.5">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="text-xs font-semibold text-foreground">
                                <Bi
                                    en="Core Mesh Step (dx, dy, dz)"
                                    zh="核心网格离散步长 (dx, dy, dz)"
                                />
                            </span>
                            <span class="font-mono tabular-nums text-xs text-text-muted border border-border rounded px-1.5 py-0.5">
                                <Bi en="Grid:" zh="网格:" /> {nxVal} x {nyVal} x {nzVal}
                            </span>
                        </div>
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <button
                                type="button"
                                onClick={() => {
                                    const tVal = store.fields.t.siValue.value;
                                    const nz = store.fields.Nz.siValue.value ?? 1;
                                    if (tVal !== null && tVal > 0 && nz >= 1) {
                                        store.fields.dz.setSiValue(tVal / nz);
                                    }
                                }}
                                class="font-mono text-xs px-2 py-0.5 border border-border rounded bg-background text-text-muted hover:border-accent hover:text-accent cursor-pointer"
                            >
                                <Bi en="Sync dz = t / Nz" zh="同步 dz = t / Nz" />
                            </button>
                            <button
                                type="button"
                                onClick={props.onJumpToMeshAudit}
                                class="font-mono text-xs px-2 py-0.5 border border-border rounded bg-background text-foreground hover:border-accent hover:text-accent cursor-pointer"
                            >
                                <Bi en="Grid & PBC (§03) ->" zh="编辑网格与周期边界 (§03) ->" />
                            </button>
                        </div>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                        <NotebookFieldInput
                            field={store.fields.dx}
                            store={store}
                            showSiDetails={isAdvMode}
                        />
                        <NotebookFieldInput
                            field={store.fields.dy}
                            store={store}
                            showSiDetails={isAdvMode}
                        />
                        <NotebookFieldInput
                            field={store.fields.dz}
                            store={store}
                            showSiDetails={isAdvMode}
                        />
                    </div>
                </div>
            </NotebookCell>

            {/* Level-0 Cell Out 2.2: Primary Tier-1 Scales, Regime Classification & 1-Line Mesh Health (Directly paired with In 2.1 above y=900px) */}
            <NotebookCell
                cellTag="Out 2.2"
                titleEn="Primary Tier-1 Scales"
                titleZh="第一层核心特征尺度"
                {...(isAdvMode
                    ? {
                          equationAscii:
                              'l_ex = sqrt(2*A_ex/(mu_0*M_s^2)) | Delta_eff = sqrt(A_ex/K_eff) | kappa = |D|/D_c',
                      }
                    : {})}
                headerExtra={
                    statics?.valid ? (
                        <div class="flex items-center gap-1.5 flex-wrap font-mono tabular-nums text-xs">
                            <StatusBadge tone="pass" prefix="AXIS" monoText={statics.easyAxisRegime} />
                            <StatusBadge tone="neutral" prefix="CHIRAL" monoText={statics.chiralRegime} />
                            <span class="border border-border rounded px-1.5 py-0.5 text-foreground bg-background">
                                Q = <strong>{formatScalarValue(statics.Q.value, 3)}</strong> | dN ={' '}
                                {formatScalarValue(statics.demag.dN.value, 3)}
                            </span>
                        </div>
                    ) : undefined
                }
            >
                <AssumptionGatePanel store={store} target="core-statics" />

                {/* Thick-Flake 1D Caveat Banner with one-click jump to Section 5 Skyrmion Solver */}
                {caveat.triggered && caveat.headline && caveat.body && (
                    <div
                        role="note"
                        class="border-2 border-foreground rounded p-2.5 bg-background flex flex-col md:flex-row md:items-center justify-between gap-2.5"
                    >
                        <div class="space-y-1 min-w-0">
                            <StatusBadge
                                tone="warn"
                                prefix="THICK-SLAB CAVEAT"
                                text={caveat.headline}
                            />
                            <p class="text-xs m-0 break-words">
                                <Bi text={caveat.body} />
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={props.onJumpToSkyrmionSolver}
                            class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer shrink-0`}
                        >
                            <Bi
                                en="Jump to Skyrmion Solver (§05.3)"
                                zh="跳转有限厚度变分求解器 (§05.3)"
                            />
                        </button>
                    </div>
                )}

                {statics === null || !statics.valid ? (
                    <div class="text-xs text-text-muted">
                        <Bi
                            en="Supply valid M_s > 0, A_ex > 0, finite K_u1, and confirm any unmeasured D / alpha assumptions above to evaluate Tier-1 characteristic scales."
                            zh="请填写合法的 M_s > 0、A_ex > 0、有限 K_u1 并完成未测参数确认，以实时计算第一层特征物理量。"
                        />
                    </div>
                ) : (
                    <div class="space-y-1.5">
                        {/* 6 High-Clarity Numerical KPI Tiles */}
                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                            <NotebookKpiTile
                                symbol="l_ex"
                                labelEn="Exchange Length"
                                labelZh="静磁交换长度"
                                quantity={statics.l_ex}
                                siUnit="m"
                                engUnit="nm"
                                preferEngineering={preferEng}
                                showFootnote={isAdvMode}
                                footnote="sqrt(2 * A_ex / (mu_0 * M_s^2))"
                            />
                            <NotebookKpiTile
                                symbol="Delta_eff"
                                labelEn="Wall Width Param"
                                labelZh="有效畴壁宽度参数"
                                quantity={statics.Delta_eff}
                                siUnit="m"
                                engUnit="nm"
                                preferEngineering={preferEng}
                                showFootnote={isAdvMode}
                                footnote={
                                    statics.delta_DW.status === 'ok' && statics.delta_DW.value !== null
                                        ? `pi * Delta_eff = ${formatScalarValue(statics.delta_DW.value * 1e9, 4)} nm`
                                        : 'sqrt(A_ex / K_eff) (K_eff > 0)'
                                }
                            />
                            <NotebookKpiTile
                                symbol="K_eff"
                                labelEn="Effective Anisotropy"
                                labelZh="有效垂直各向异性"
                                quantity={statics.K_eff}
                                siUnit="J/m^3"
                                engUnit="kJ/m^3"
                                preferEngineering={preferEng}
                                showFootnote={isAdvMode}
                                footnote={`K_d = ${formatScalarValue((statics.K_d.value ?? 0) * 1e-3, 4)} kJ/m^3`}
                            />
                            <NotebookKpiTile
                                symbol="kappa"
                                labelEn="Chiral Stability Ratio"
                                labelZh="手性稳定度 kappa"
                                quantity={statics.kappa}
                                showFootnote={isAdvMode}
                                footnote={
                                    statics.D_c.status === 'ok' && statics.D_c.value !== null
                                        ? `|D| / D_c (D_c = ${formatScalarValue(statics.D_c.value * 1e3, 4)} mJ/m^2)`
                                        : '|D| / D_c (>= 1: stripe)'
                                }
                            />
                            <NotebookKpiTile
                                symbol="L_D"
                                labelEn="Helical Pitch"
                                labelZh="零场螺旋周期 L_D"
                                quantity={statics.L_D}
                                siUnit="m"
                                engUnit="nm"
                                preferEngineering={preferEng}
                                showFootnote={isAdvMode}
                                footnote="4 * pi * A_ex / |D|"
                            />
                            <NotebookKpiTile
                                symbol="B_Keff"
                                labelEn="Anisotropy Field"
                                labelZh="有效各向异性场"
                                quantity={statics.B_Keff}
                                siUnit="T"
                                engUnit="mT"
                                preferEngineering={preferEng}
                                showFootnote={isAdvMode}
                                footnote={`B_s = ${formatScalarValue((statics.B_s.value ?? 0) * 1e3, 4)} mT`}
                            />
                        </div>

                        {/* Concise 1-Line Live Mesh Health Status Bar with Quick Jump to §03 */}
                        <div class="border border-border rounded px-2.5 py-1 bg-background flex flex-wrap items-center justify-between gap-2">
                            {mh?.valid ? (
                                <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                                    <StatusBadge
                                        tone={gradeToBadgeTone(mh.activeGrade)}
                                        prefix={`MESH:${mh.activeGrade.toUpperCase()}`}
                                    />
                                    <span class="font-mono tabular-nums text-xs text-foreground">
                                        max(dx,dy)/l_min ={' '}
                                        <strong>
                                            {formatScalarValue(mh.lateralResolutionRatio.value, 3)}
                                        </strong>
                                    </span>
                                    <span class="font-mono tabular-nums text-xs text-text-muted">
                                        | dtheta ={' '}
                                        {mh.raw.dtheta_max_deg.status === 'ok' &&
                                        mh.raw.dtheta_max_deg.value !== null
                                            ? `${formatScalarValue(mh.raw.dtheta_max_deg.value, 3)} deg (<=${WALL_ANGLE_TARGET_DEG})`
                                            : 'IP'}{' '}
                                        | cuFFT:{' '}
                                        {mh.raw.cufft.allSmooth ? '7-smooth' : 'non-smooth'} |{' '}
                                        {formatScalarValue(mh.raw.vramEstimateMB.value, 3)} MB
                                    </span>
                                </div>
                            ) : (
                                <span class="font-mono text-xs text-text-muted">
                                    <Bi
                                        en="Mesh health pending positive grid & cell dimensions."
                                        zh="填写正整数网格尺寸与步长后实时评估网格离散健康度。"
                                    />
                                </span>
                            )}
                            <button
                                type="button"
                                onClick={props.onJumpToMeshAudit}
                                class="font-mono text-xs px-2 py-0.5 border border-border rounded bg-background text-foreground hover:border-accent hover:text-accent cursor-pointer shrink-0"
                            >
                                <Bi en="Mesh & .mx3 Audit (§03) ->" zh="网格与脚本审计 (§03) ->" />
                            </button>
                        </div>
                    </div>
                )}
            </NotebookCell>

            {/* Level-1 Collapsible Cell 2.1b: Advanced Geometry, Field Tilt, Custom g & DMI Sign Convention */}
            <NotebookCell
                cellTag="2.1b"
                titleEn="Advanced Physics: 3D Prism Demag, Gyromagnetic g, Field Tilt & DMI Convention"
                titleZh="高级物理选项：三维棱柱退磁、旋磁比 g 因子、外场倾角与 DMI 文献符号约定"
                collapsible={true}
                isOpen={effectiveAdvOptionsOpen}
                onToggle={() => setAdvOptionsOpen((v) => !v)}
                collapsedSummary={
                    <Bi
                        en={`Demag: ${store.demagMode.value} | gamma: ${store.gammaMode.value} | DMI: ${store.dmiSignConvention.value === 'mumax3-lifshitz' ? 'MuMax3' : 'BLS'}`}
                        zh={`退磁: ${store.demagMode.value} | 旋磁比: ${store.gammaMode.value} | DMI 约定: ${store.dmiSignConvention.value === 'mumax3-lifshitz' ? 'MuMax3' : 'BLS'}`}
                    />
                }
            >
                <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    <div class="border border-border rounded p-2.5 space-y-1.5">
                        <span class="text-xs text-text-muted block">
                            <Bi
                                en="Demagnetization Geometry Model (dN = N_z - min(N_x, N_y))"
                                zh="退磁几何模型 (dN = N_z - min(N_x, N_y))"
                            />
                        </span>
                        <div class="flex flex-wrap gap-1.5">
                            {(
                                ['thin-film', 'aharoni-prism'] as const satisfies readonly DemagMode[]
                            ).map((m) => (
                                <button
                                    key={m}
                                    type="button"
                                    onClick={() => {
                                        store.demagMode.value = m;
                                    }}
                                    class={`text-xs font-mono px-2.5 py-1 rounded border cursor-pointer ${
                                        store.demagMode.value === m
                                            ? 'bg-accent text-background border-accent font-semibold'
                                            : 'bg-background text-foreground border-border hover:border-accent'
                                    }`}
                                >
                                    {m === 'thin-film' ? (
                                        <Bi
                                            en="Infinite Thin Film (dN = 1)"
                                            zh="无限大薄膜极限 (dN = 1)"
                                        />
                                    ) : (
                                        <Bi
                                            en="3D Aharoni Prism (Lx, Ly, Lz)"
                                            zh="三维 Aharoni 矩形棱柱"
                                        />
                                    )}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div class="border border-border rounded p-2.5 space-y-1.5">
                        <span class="text-xs text-text-muted block">
                            <Bi
                                en="Gyromagnetic Ratio Standard (gamma_LL)"
                                zh="旋磁比取值标准 (gamma_LL)"
                            />
                        </span>
                        <div class="flex flex-wrap gap-1.5">
                            {(
                                ['mumax3', 'codata', 'g-factor'] as const satisfies readonly GammaMode[]
                            ).map((gm) => (
                                <button
                                    key={gm}
                                    type="button"
                                    onClick={() => {
                                        store.gammaMode.value = gm;
                                    }}
                                    class={`text-xs font-mono px-2.5 py-1 rounded border cursor-pointer ${
                                        store.gammaMode.value === gm
                                            ? 'bg-accent text-background border-accent font-semibold'
                                            : 'bg-background text-foreground border-border hover:border-accent'
                                    }`}
                                >
                                    {gm === 'mumax3' ? (
                                        'MuMax3 (1.7595e11)'
                                    ) : gm === 'codata' ? (
                                        'CODATA (1.76086e11)'
                                    ) : (
                                        <Bi en="Custom Lande g" zh="自定义 g 因子" />
                                    )}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                {store.demagMode.value === 'aharoni-prism' && (
                    <div class="border border-border rounded p-2.5 space-y-2">
                        <div class="text-xs font-semibold flex items-center justify-between gap-2 flex-wrap">
                            <span>
                                <Bi
                                    en="3D Aharoni Rectangular Prism Dimensions (Lx, Ly, Lz)"
                                    zh="三维 Aharoni 矩形棱柱尺寸 (Lx, Ly, Lz)"
                                />
                            </span>
                            {statics?.valid && (
                                <span class="font-mono tabular-nums text-text-muted">
                                    N_x={formatScalarValue(statics.demag.Nx.value, 4)}, N_y=
                                    {formatScalarValue(statics.demag.Ny.value, 4)}, N_z=
                                    {formatScalarValue(statics.demag.Nz.value, 4)}, dN=
                                    {formatScalarValue(statics.demag.dN.value, 4)}
                                </span>
                            )}
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <NotebookFieldInput field={store.fields.Lx} store={store} />
                            <NotebookFieldInput field={store.fields.Ly} store={store} />
                            <NotebookFieldInput field={store.fields.Lz} store={store} />
                        </div>
                    </div>
                )}

                <div class={coreInputGridClass}>
                    <NotebookFieldInput
                        field={store.fields.alpha}
                        store={store}
                        showProvenanceTag={true}
                        showSiDetails={true}
                    />
                    <NotebookFieldInput
                        field={store.fields.g_factor}
                        store={store}
                        showProvenanceTag={true}
                        showSiDetails={true}
                    />
                    <NotebookFieldInput
                        field={store.fields.B_z}
                        store={store}
                        showSiDetails={true}
                    />
                    <NotebookFieldInput
                        field={store.fields.theta_B_deg}
                        store={store}
                        showSiDetails={true}
                    />
                    <NotebookFieldInput
                        field={store.fields.K_s}
                        store={store}
                        showProvenanceTag={true}
                        showSiDetails={true}
                        helperEn="Optional surface K_s"
                        helperZh="可选界面各向异性"
                    />
                    <NotebookFieldInput
                        field={store.fields.D_s}
                        store={store}
                        showProvenanceTag={true}
                        showSiDetails={true}
                        helperEn="Optional D_s = D * t"
                        helperZh="可选厚度归一化 D_s"
                    />
                    {dmiSymmetryTab === 'interfacial' ? (
                        <NotebookFieldInput
                            field={store.fields.D_bulk}
                            store={store}
                            idPrefix="v3-adv"
                            showProvenanceTag={true}
                            showSiDetails={true}
                            helperEn="T / O bulk Bloch"
                            helperZh="体相型 Bloch DMI"
                        />
                    ) : (
                        <NotebookFieldInput
                            field={store.fields.D_ind}
                            store={store}
                            idPrefix="v3-adv"
                            showProvenanceTag={true}
                            showSiDetails={true}
                            helperEn="C_nv interfacial Neel"
                            helperZh="界面型 Neel DMI"
                        />
                    )}
                </div>

                {/* BLS vs MuMax3 Lifshitz DMI Sign Convention & Chirality Preview */}
                <div class="border border-border rounded p-2.5 bg-background space-y-2">
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div class="space-y-1">
                            <span class="text-xs text-text-muted block">
                                <Bi
                                    en="DMI Sign Convention (Maps to MuMax3 cuda/dmi.cu Dind)"
                                    zh="DMI 符号约定（自动映射至 MuMax3 cuda/dmi.cu Dind）"
                                />
                            </span>
                            <div class="flex flex-wrap gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => store.setDmiSignConvention('mumax3-lifshitz')}
                                    class={`text-xs font-mono px-2.5 py-1 rounded border cursor-pointer ${
                                        store.dmiSignConvention.value === 'mumax3-lifshitz'
                                            ? 'bg-accent text-background border-accent font-semibold'
                                            : 'bg-background text-foreground border-border hover:border-accent'
                                    }`}
                                >
                                    <Bi
                                        en="MuMax3 Lifshitz (Dind > 0: L-cycloid)"
                                        zh="MuMax3 Lifshitz (Dind > 0: 左旋)"
                                    />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => store.setDmiSignConvention('bls-cycloid')}
                                    class={`text-xs font-mono px-2.5 py-1 rounded border cursor-pointer ${
                                        store.dmiSignConvention.value === 'bls-cycloid'
                                            ? 'bg-accent text-background border-accent font-semibold'
                                            : 'bg-background text-foreground border-border hover:border-accent'
                                    }`}
                                >
                                    <Bi
                                        en="Damon-Eshbach BLS (D_BLS < 0 -> Dind > 0)"
                                        zh="BLS 自旋波文献约定 (D_BLS < 0 -> Dind > 0)"
                                    />
                                </button>
                            </div>
                        </div>

                        <div class="space-y-1">
                            <span class="text-xs text-text-muted block">
                                <Bi en="Reference Core Polarity p" zh="参考斯格明子核极性 p" />
                            </span>
                            <div class="flex items-center gap-1.5 font-mono text-xs">
                                <button
                                    type="button"
                                    onClick={() => {
                                        store.skyrmionPolarity.value = -1;
                                    }}
                                    class={`px-2 py-1 rounded border cursor-pointer ${
                                        store.skyrmionPolarity.value === -1
                                            ? 'bg-accent text-background border-accent font-semibold'
                                            : 'bg-background text-foreground border-border'
                                    }`}
                                >
                                    p = -1 (-z)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        store.skyrmionPolarity.value = 1;
                                    }}
                                    class={`px-2 py-1 rounded border cursor-pointer ${
                                        store.skyrmionPolarity.value === 1
                                            ? 'bg-accent text-background border-accent font-semibold'
                                            : 'bg-background text-foreground border-border'
                                    }`}
                                >
                                    p = +1 (+z)
                                </button>
                            </div>
                        </div>
                    </div>

                    <div class="border-t border-border pt-2 space-y-1">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <StatusBadge
                                tone={
                                    chirality.requiresExplicitSignConfirmation
                                        ? 'warn'
                                        : chirality.neelDirection === 'achiral'
                                          ? 'neutral'
                                          : 'active'
                                }
                                prefix="CHIRALITY"
                                text={chirality.badgeLabel}
                            />
                            <span class="font-mono tabular-nums text-xs text-text-muted">
                                Raw D_ind = {formatScalarValue(chirality.rawD_ind * 1e3, 4)} mJ/m
                                <sup>2</sup> {'->'} MuMax3 Dind ={' '}
                                <strong class="text-foreground">
                                    {formatScalarValue(chirality.effectiveMuMax3Dind * 1e3, 4)} mJ/m
                                    <sup>2</sup>
                                </strong>
                            </span>
                        </div>
                        <div class="text-xs text-text-muted break-words">
                            <Bi text={chirality.detailNote} />
                        </div>
                    </div>
                </div>
            </NotebookCell>

            {/* Level-1 Collapsible Cell 2.2b: Full 18-Quantity Analytical Equations & Derivation Sheet */}
            <NotebookCell
                cellTag="2.2b"
                titleEn="Complete 18-Quantity Analytical Equations & Derivation Sheet"
                titleZh="完整 18 项微磁解析公式与特征物理量推导全表"
                collapsible={true}
                isOpen={fullDerivationsOpen}
                onToggle={() => setFullDerivationsOpen((v) => !v)}
                collapsedSummary={
                    <Bi
                        en="All 18 paired equations & SI/engineering quantities with clipboard copy"
                        zh="K_d, K_eff, Q, l_ex, Delta_eff, delta_DW, Delta_0, sigma_0, sigma_DW, D_c, kappa, xi_DMI, L_D, l_c, B_s, B_Keff, B_DMI, B_sw"
                    />
                }
            >
                {statics === null || !statics.valid ? (
                    <div class="text-xs text-text-muted">
                        <Bi
                            en="Complete Section 02 core inputs above to populate all 18 analytical derivations."
                            zh="请先完善上方核心输入参数以生成全部 18 项解析推导表。"
                        />
                    </div>
                ) : (
                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        {/* Column A: Anisotropy, Exchange & Wall Lengths */}
                        <div class="border border-border rounded p-2.5 space-y-1 min-w-0">
                            <h4 class="text-xs font-bold uppercase tracking-wider text-text-muted m-0 pb-1.5 border-b border-border">
                                <Bi
                                    en="A. Anisotropy, Exchange & Domain-Wall Scales"
                                    zh="A. 各向异性、交换长度与畴壁尺度"
                                />
                            </h4>
                            <DerivedQuantityRow
                                symbol="K_d"
                                labelEn="Magnetostatic Shape Energy"
                                labelZh="静磁形状各向异性能密度"
                                formula="K_d = 0.5 * mu_0 * M_s^2"
                                quantity={statics.K_d}
                                siUnit="J/m^3"
                                engUnit="kJ/m^3"
                                preferEngineering={preferEng}
                            />
                            <DerivedQuantityRow
                                symbol="K_eff"
                                labelEn="Effective Perpendicular Anisotropy"
                                labelZh="有效垂直磁各向异性"
                                formula="K_eff = K_u1 - dN * K_d"
                                quantity={statics.K_eff}
                                siUnit="J/m^3"
                                engUnit="kJ/m^3"
                                preferEngineering={preferEng}
                            />
                            <DerivedQuantityRow
                                symbol="Q"
                                labelEn="Magnetostatic Quality Factor"
                                labelZh="静磁品质因数"
                                formula="Q = 2 * K_u1 / (mu_0 * M_s^2) = K_u1 / K_d"
                                quantity={statics.Q}
                            />
                            <DerivedQuantityRow
                                symbol="l_ex"
                                labelEn="Magnetostatic Exchange Length (MuMax3)"
                                labelZh="静磁交换长度 (MuMax3 定义)"
                                formula="l_ex = sqrt(2 * A_ex / (mu_0 * M_s^2))"
                                quantity={statics.l_ex}
                                siUnit="m"
                                engUnit="nm"
                                preferEngineering={preferEng}
                            />
                            <DerivedQuantityRow
                                symbol="Delta_eff"
                                labelEn="Effective Bloch/Neel Wall Width Parameter"
                                labelZh="有效畴壁宽度参数"
                                formula="Delta_eff = sqrt(A_ex / K_eff) (K_eff > 0)"
                                quantity={statics.Delta_eff}
                                siUnit="m"
                                engUnit="nm"
                                preferEngineering={preferEng}
                            />
                            <DerivedQuantityRow
                                symbol="delta_DW"
                                labelEn="Lilley Full Domain-Wall Width"
                                labelZh="Lilley 全畴壁宽度"
                                formula="delta_DW = pi * Delta_eff"
                                quantity={statics.delta_DW}
                                siUnit="m"
                                engUnit="nm"
                                preferEngineering={preferEng}
                            />
                            <DerivedQuantityRow
                                symbol="Delta_0"
                                labelEn="Bare Crystalline Wall Parameter"
                                labelZh="裸晶格畴壁参数"
                                formula="Delta_0 = sqrt(A_ex / K_u1) (K_u1 > 0)"
                                quantity={statics.Delta_0}
                                siUnit="m"
                                engUnit="nm"
                                preferEngineering={preferEng}
                            />
                            <DerivedQuantityRow
                                symbol="sigma_0"
                                labelEn="Achiral Wall Energy Density"
                                labelZh="无手性畴壁比表面能"
                                formula="sigma_0 = 4 * sqrt(A_ex * K_eff)"
                                quantity={statics.sigma_0}
                                siUnit="J/m^2"
                                engUnit="mJ/m^2"
                                preferEngineering={preferEng}
                            />
                            <DerivedQuantityRow
                                symbol="sigma_DW"
                                labelEn="Chiral-Reduced Wall Energy Density"
                                labelZh="计入 DMI 后的净畴壁能"
                                formula="sigma_DW = 4 * sqrt(A_ex * K_eff) - pi * |D|"
                                quantity={statics.sigma_DW}
                                siUnit="J/m^2"
                                engUnit="mJ/m^2"
                                preferEngineering={preferEng}
                            />
                        </div>

                        {/* Column B: Chiral Scales & Characteristic Fields */}
                        <div class="border border-border rounded p-2.5 space-y-1 min-w-0">
                            <h4 class="text-xs font-bold uppercase tracking-wider text-text-muted m-0 pb-1.5 border-b border-border">
                                <Bi
                                    en="B. Chiral Thresholds & Characteristic Magnetic Fields"
                                    zh="B. 手性临界判据与特征磁场"
                                />
                            </h4>
                            <DerivedQuantityRow
                                symbol="D_c"
                                labelEn="Rohart-Thiaville Critical DMI"
                                labelZh="Rohart-Thiaville 临界 DMI"
                                formula="D_c = (4 / pi) * sqrt(A_ex * K_eff)"
                                quantity={statics.D_c}
                                siUnit="J/m^2"
                                engUnit="mJ/m^2"
                                preferEngineering={preferEng}
                            />
                            <DerivedQuantityRow
                                symbol="kappa"
                                labelEn="Chiral Stability Ratio"
                                labelZh="手性稳定度无量纲参数"
                                formula="kappa = |D| / D_c (>= 1: spontaneous stripe)"
                                quantity={statics.kappa}
                            />
                            <DerivedQuantityRow
                                symbol="xi_DMI"
                                labelEn="DMI Exchange Length"
                                labelZh="DMI 特征交换长度"
                                formula="xi_DMI = 2 * A_ex / |D|"
                                quantity={statics.xi_DMI}
                                siUnit="m"
                                engUnit="nm"
                                preferEngineering={preferEng}
                            />
                            <DerivedQuantityRow
                                symbol="L_D"
                                labelEn="Zero-Field Helical / Cycloidal Pitch"
                                labelZh="零场螺旋 / 摆线周期"
                                formula="L_D = 4 * pi * A_ex / |D|"
                                quantity={statics.L_D}
                                siUnit="m"
                                engUnit="nm"
                                preferEngineering={preferEng}
                            />
                            <DerivedQuantityRow
                                symbol="l_c"
                                labelEn="Thiele Characteristic Length"
                                labelZh="Thiele 磁泡特征长度"
                                formula="l_c = sigma_DW / (mu_0 * M_s^2)"
                                quantity={statics.l_c}
                                siUnit="m"
                                engUnit="nm"
                                preferEngineering={preferEng}
                            />
                            <DerivedQuantityRow
                                symbol="B_s"
                                labelEn="Saturation Demagnetizing Field"
                                labelZh="饱和退磁磁感应强度"
                                formula="B_s = mu_0 * M_s"
                                quantity={statics.B_s}
                                siUnit="T"
                                engUnit="mT"
                                preferEngineering={preferEng}
                            />
                            <DerivedQuantityRow
                                symbol="B_Keff"
                                labelEn="Effective Anisotropy Field"
                                labelZh="有效各向异性场"
                                formula="B_Keff = 2 * K_eff / M_s"
                                quantity={statics.B_Keff}
                                siUnit="T"
                                engUnit="mT"
                                preferEngineering={preferEng}
                            />
                            <DerivedQuantityRow
                                symbol="B_DMI"
                                labelEn="Effective Interfacial DMI Field"
                                labelZh="畴壁中心等效 DMI 场"
                                formula="B_DMI = |D| / (M_s * Delta_eff)"
                                quantity={statics.B_DMI}
                                siUnit="T"
                                engUnit="mT"
                                preferEngineering={preferEng}
                            />
                            <DerivedQuantityRow
                                symbol="B_sw"
                                labelEn="Stoner-Wohlfarth Field (at theta_B)"
                                labelZh="Stoner-Wohlfarth 相干翻转场 (当前 theta_B)"
                                formula="B_sw(theta_B) = |B_Keff| / (cos^(2/3) + sin^(2/3))^(3/2)"
                                quantity={statics.B_sw}
                                siUnit="T"
                                engUnit="mT"
                                preferEngineering={preferEng}
                            />
                        </div>
                    </div>
                )}
            </NotebookCell>
        </NotebookSectionCard>
    );
}
