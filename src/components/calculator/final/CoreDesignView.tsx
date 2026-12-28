/**
 * Core Simulation Design View (`src/components/calculator/final/CoreDesignView.tsx`).
 *
 * Implements Section 3.2 & 3.3:
 * - Basic Mode (Default Initial Load):
 *   - Crisp 2-column balance (`lg:col-span-7` inputs & compact mesh / `lg:col-span-5`
 *     single-column Tier-1 characteristic readouts + concise regime + 1-line Mesh Health
 *     with frictionless 1-click 7-Smooth Mesh Auto-Fit whenever adaptation is needed).
 *   - Both columns sit cleanly above `y = 900px` on `1440x900`.
 *   - Zero terminal gimmicks, zero fake `1` units, zero `0.00%` stale A/B snapshot deltas.
 * - Advanced Mode:
 *   - Lazy-mounts `CoreAdvancedDrawers` (`adv-physics`, `adv-ab-compare`,
 *     `adv-full-quantities`, `adv-mesh-advisor`) on demand so Basic Mode pays zero JS cost.
 */

import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Bi, biCopy } from '../../../utils/calculator/bi.ts';
import { runGuidedMeshAdvisorAsync } from '../../../utils/calculator/lazyEngines.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type {
    BilingualCopy,
    CalculatorFieldKey,
} from '../../../utils/calculator/types.ts';
import { formatSiScientificNumber } from '../../../utils/calculator/units.ts';
import { ChemUnit, MathSym, RichBiProse } from './MathTokens.tsx';
import { finalAsyncViews, useFinalAsyncViewsVersion } from './asyncViewLoader.ts';
import {
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    BulkDmiChiralityStateHint,
    DmiChiralityStateHint,
    FinalInputRow,
    FinalMeshPairCell,
    FinalPill,
    FinalReadoutRow,
    Ku1PhysicalStateHint,
    ProvenanceNoticeBanner,
    StandaloneInfoPopover,
    ZeroAssumptionGateBanner,
} from './FinalPrimitives.tsx';
import {
    describeConciseRegime,
    formatScalarReadout,
    gradeToBadgeTone,
    localizeResolutionGrade,
    type AnyLabSubTabId,
    type FinalDisclosureMode,
    type FinalTabId,
    type ParamConverterFocusTarget,
} from './finalTypes.ts';

const ADVANCED_PHYSICS_DRAWER_FIELDS: ReadonlySet<CalculatorFieldKey> = new Set<CalculatorFieldKey>([
    'alpha',
    'g_factor',
    'K_s',
    'D_s',
    'theta_B_deg',
    'B_z',
    'PBC_x',
    'PBC_y',
    'PBC_z',
]);

export interface CoreFocusFieldRequest {
    readonly fieldKey: CalculatorFieldKey;
    readonly seq: number;
}

export interface CoreDesignViewProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly onSelectTab: (tab: FinalTabId, subTab?: AnyLabSubTabId) => void;
    readonly onOpenConverter?: (target: ParamConverterFocusTarget) => void;
    readonly onJumpToField?: (fieldKey: CalculatorFieldKey) => void;
    readonly focusFieldRequest?: CoreFocusFieldRequest | null;
}

function CoreConvertShortcutButton(props: {
    readonly shortcutId: 'M_s' | 'A_ex' | 'K_u1' | 'D';
    readonly target: ParamConverterFocusTarget;
    readonly titleEn: string;
    readonly titleZh: string;
    readonly onTrigger: (target: ParamConverterFocusTarget) => void;
}): JSX.Element {
    return (
        <button
            type="button"
            data-convert-shortcut={props.shortcutId}
            data-action={props.shortcutId === 'M_s' ? 'open-squid-converter' : undefined}
            aria-label={props.titleEn}
            onPointerEnter={() => finalAsyncViews.warm('param-converters')}
            onFocus={() => finalAsyncViews.warm('param-converters')}
            onClick={() => props.onTrigger(props.target)}
            class="cf-convert-link inline-flex items-center focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
        >
            <Bi en="Convert →" zh="换算 →" />
        </button>
    );
}

export function CoreDesignView(props: CoreDesignViewProps): JSX.Element {
    const {
        store,
        disclosureMode,
        onSelectTab,
        onOpenConverter,
        onJumpToField,
        focusFieldRequest,
    } = props;
    const isAdvanced = disclosureMode === 'advanced';

    const triggerConverter = (target: ParamConverterFocusTarget): void => {
        if (onOpenConverter) {
            onOpenConverter(target);
            return;
        }
        onSelectTab(
            'param-converters',
            target === 'squid-ms' ? 'squid-converter' : 'multiscale',
        );
    };

    useFinalAsyncViewsVersion();
    const [forceOpenPhysicsSeq, setForceOpenPhysicsSeq] = useState(0);
    const [autoFitBusy, setAutoFitBusy] = useState(false);
    const [autoFitNoteState, setAutoFitNoteState] = useState<{
        readonly gridSig: string;
        readonly copy: BilingualCopy;
    } | null>(null);

    // Track active DMI channel (`D_ind` vs `D_bulk`) with deterministic sync on preset / .mx3 / permalink loads
    // while strictly obeying manual user toggle clicks.
    const dBulkVal = store.fields.D_bulk.siValue.value;
    const dIndVal = store.fields.D_ind.siValue.value;
    const lastLoadedPreset = store.lastLoadedPreset.value;
    const [dmiChannel, setDmiChannel] = useState<'interfacial' | 'bulk'>(() =>
        dBulkVal !== null && dBulkVal !== 0 && (dIndVal === null || dIndVal === 0)
            ? 'bulk'
            : 'interfacial',
    );
    const prevDmiTupleRef = useRef({
        dInd: dIndVal,
        dBulk: dBulkVal,
        preset: lastLoadedPreset,
    });
    useEffect(() => {
        const prev = prevDmiTupleRef.current;
        prevDmiTupleRef.current = { dInd: dIndVal, dBulk: dBulkVal, preset: lastLoadedPreset };

        if (lastLoadedPreset !== prev.preset && lastLoadedPreset !== null) {
            setAutoFitNoteState(null);
            if (lastLoadedPreset.params.D_type === 'bulk') {
                setDmiChannel('bulk');
                return;
            }
            if (lastLoadedPreset.params.D_type === 'interfacial') {
                setDmiChannel('interfacial');
                return;
            }
        }
        const prevHasBulkOnly =
            prev.dBulk !== null && prev.dBulk !== 0 && (prev.dInd === null || prev.dInd === 0);
        const nowHasBulkOnly =
            dBulkVal !== null && dBulkVal !== 0 && (dIndVal === null || dIndVal === 0);
        const prevHasIndOnly =
            prev.dInd !== null && prev.dInd !== 0 && (prev.dBulk === null || prev.dBulk === 0);
        const nowHasIndOnly =
            dIndVal !== null && dIndVal !== 0 && (dBulkVal === null || dBulkVal === 0);

        if (!prevHasBulkOnly && nowHasBulkOnly) {
            setDmiChannel('bulk');
        } else if (!prevHasIndOnly && nowHasIndOnly) {
            setDmiChannel('interfacial');
        }
    }, [dIndVal, dBulkVal, lastLoadedPreset]);

    // Load CoreAdvancedDrawers strictly on demand when Advanced Mode is active
    useEffect(() => {
        if (!isAdvanced) return;
        if (!finalAsyncViews.getResolved('core-advanced-drawers')) {
            void finalAsyncViews.load('core-advanced-drawers').catch(() => {});
        }
    }, [isAdvanced]);

    // Coordinate direct jump-to-field focus across Basic & Advanced fields
    useEffect(() => {
        if (!focusFieldRequest || focusFieldRequest.seq <= 0) return;
        const fk = focusFieldRequest.fieldKey;
        if (fk === 'D_bulk' && dmiChannel !== 'bulk') {
            setDmiChannel('bulk');
        } else if (fk === 'D_ind' && dmiChannel !== 'interfacial') {
            setDmiChannel('interfacial');
        }

        let cancelled = false;
        const focusDomInput = (): void => {
            if (cancelled || typeof document === 'undefined') return;
            requestAnimationFrame(() => {
                if (cancelled) return;
                const el = document.querySelector<HTMLInputElement>(`[data-cf-field="${fk}"]`);
                if (el) {
                    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                    el.focus();
                }
            });
        };

        if (ADVANCED_PHYSICS_DRAWER_FIELDS.has(fk)) {
            if (fk === 'g_factor' && store.gammaMode.value !== 'g-factor') {
                store.gammaMode.value = 'g-factor';
            }
            setForceOpenPhysicsSeq((n) => n + 1);
            void finalAsyncViews
                .load('core-advanced-drawers')
                .then(() => {
                    focusDomInput();
                })
                .catch(() => {});
        } else {
            focusDomInput();
        }
        return () => {
            cancelled = true;
        };
    }, [focusFieldRequest?.seq]);

    const effectiveDmiChannel = dmiChannel;
    const statics = store.coreStatics.value;
    const mh = store.meshHealth.value;
    const thickCaveat = store.thickFlake1DCaveat.value;
    const regime = describeConciseRegime(statics);
    const demagMode = store.demagMode.value;

    // Strictly suppress A/B delta percentages in Basic mode; in Advanced mode show ONLY when explicitly active
    const activeSlot = store.snapshots.activeComparisonSlot.value;
    const showDelta = isAdvanced && activeSlot !== null;

    const needsMeshAdaptation =
        Boolean(statics?.valid) &&
        mh !== null &&
        (mh.activeGrade === 'fail' || mh.activeGrade === 'warn' || !mh.raw.cufft.allSmooth);
    const has3DThicknessAdvisory =
        Boolean(statics?.valid) &&
        mh !== null &&
        !needsMeshAdaptation &&
        mh.nz1VerticalPenaltyBypassed;
    const hasWallAngleAdvisory =
        Boolean(statics?.valid) &&
        mh !== null &&
        !needsMeshAdaptation &&
        !has3DThicknessAdvisory &&
        mh.wallAngleStatus === 'refinement-advisory';

    const handleOneClickAutoFitMesh = async (): Promise<void> => {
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
        setAutoFitBusy(true);
        setAutoFitNoteState(null);
        try {
            const res = await runGuidedMeshAdvisorAsync({
                Nx: nx,
                Ny: ny,
                Nz: nz,
                dx,
                dy,
                dz,
                statics,
                ...(mh ? { baselineMesh: mh.raw } : {}),
            });
            if (res.triggered && res.suggestion) {
                const after = res.suggestion.after;
                store.applyGuidedMeshValues(after, { displaySignificantDigits: 5 });
                const nextGridSig = `${after.Nx}x${after.Ny}x${after.Nz}`;
                const dxLabel =
                    store.unitSystem.value === 'si'
                        ? `${formatSiScientificNumber(after.dx, 4)} m`
                        : `${formatScalarReadout(after.dx * 1e9, 3)} nm`;
                if (after.resolutionGrade !== 'pass' || res.suggestion.atomicFloorReached) {
                    setAutoFitNoteState({
                        gridSig: nextGridSig,
                        copy: biCopy(
                            `Adapted to ${after.Nx}×${after.Ny}×${after.Nz} (${dxLabel}; capped at per-axis ceiling or 0.25 nm continuum floor, consider smaller window + SetPBC)`,
                            `已适配至 ${after.Nx}×${after.Ny}×${after.Nz} (${dxLabel}；受单轴格点上限或 0.25 nm 连续近似下限约束，建议缩小窗口并配合 SetPBC)`,
                        ),
                    });
                } else {
                    setAutoFitNoteState({
                        gridSig: nextGridSig,
                        copy: biCopy(
                            `Adapted to ${after.Nx}×${after.Ny}×${after.Nz} (${dxLabel})`,
                            `已适配 ${after.Nx}×${after.Ny}×${after.Nz} (${dxLabel})`,
                        ),
                    });
                }
            } else if (res.valid) {
                setAutoFitNoteState({
                    gridSig: `${nx}x${ny}x${nz}`,
                    copy: biCopy(
                        'Current mesh already satisfies 7-smooth cuFFT and physical resolution targets.',
                        '当前网格已同时满足 cuFFT 7-Smooth 与物理分辨率判据。',
                    ),
                });
            } else {
                setAutoFitNoteState({
                    gridSig: `${nx}x${ny}x${nz}`,
                    copy: biCopy(
                        'Unable to generate a guided mesh for the current box dimensions.',
                        '当前几何盒参数无法生成自动推荐网格。',
                    ),
                });
            }
        } finally {
            setAutoFitBusy(false);
        }
    };

    const currentGridSig = `${store.fields.Nx.siValue.value ?? ''}x${store.fields.Ny.siValue.value ?? ''}x${store.fields.Nz.siValue.value ?? ''}`;
    const autoFitNote =
        autoFitNoteState !== null && autoFitNoteState.gridSig === currentGridSig
            ? autoFitNoteState.copy
            : null;

    const AdvancedDrawersComp = isAdvanced
        ? finalAsyncViews.getResolved('core-advanced-drawers')
        : null;
    const advLoadError = isAdvanced ? finalAsyncViews.getError('core-advanced-drawers') : null;

    return (
        <div
            id="cf-panel-core-design"
            role="tabpanel"
            aria-labelledby="cf-tab-core-design"
            class="space-y-3 min-w-0"
        >
            <ProvenanceNoticeBanner store={store} />
            <ZeroAssumptionGateBanner
                store={store}
                target="coreStatics"
                targetLabel={biCopy('Core Characteristic Scales', '核心微磁特征尺度')}
                onJumpToField={onJumpToField}
            />

            {/* Balanced Two-Column Workspace */}
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start min-w-0">
                {/* ==========================================================
                    LEFT COLUMN (7/12): Core Material Inputs & Compact Mesh
                   ========================================================== */}
                <div class="lg:col-span-7 space-y-3 min-w-0">
                    {/* Card 1: Core Material Parameters */}
                    <section class="border border-border rounded bg-background overflow-hidden min-w-0">
                        <div class="px-3 py-2 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi en="Material & Geometry" zh="材料参数与几何构型" />
                            </h2>

                            <div class="flex items-center gap-1.5 flex-wrap">
                                {/* Geometry Toggle: Thin-Film | 3D Prism */}
                                <div
                                    role="group"
                                    aria-label="Demagnetization geometry"
                                    class="inline-flex items-stretch h-7 border border-border rounded overflow-hidden text-xs bg-background"
                                >
                                    <button
                                        type="button"
                                        aria-pressed={demagMode === 'thin-film' ? 'true' : 'false'}
                                        onClick={() => {
                                            store.demagMode.value = 'thin-film';
                                        }}
                                        class={`cf-seg-btn px-2 text-xs cursor-pointer ${
                                            demagMode === 'thin-film'
                                                ? 'bg-accent text-background'
                                                : 'bg-background text-foreground hover:text-accent'
                                        }`}
                                    >
                                        <Bi en="Thin-Film" zh="超薄膜" />
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={
                                            demagMode === 'aharoni-prism' ? 'true' : 'false'
                                        }
                                        onClick={() => {
                                            store.demagMode.value = 'aharoni-prism';
                                        }}
                                        class={`cf-seg-btn px-2 text-xs border-l border-border cursor-pointer ${
                                            demagMode === 'aharoni-prism'
                                                ? 'bg-accent text-background'
                                                : 'bg-background text-foreground hover:text-accent'
                                        }`}
                                    >
                                        <Bi en="3D Prism" zh="三维棱柱" />
                                    </button>
                                </div>
                                <StandaloneInfoPopover
                                    infoId="in_demag_mode"
                                    symbolForAria="Demagnetization geometry"
                                />
                            </div>
                        </div>

                        <div class="divide-y divide-border">
                            <FinalInputRow
                                store={store}
                                fieldKey="M_s"
                                showProvenance={isAdvanced}
                                showSiPreview={isAdvanced}
                                showDelta={showDelta}
                                labelAction={
                                    <CoreConvertShortcutButton
                                        shortcutId="M_s"
                                        target="squid-ms"
                                        titleEn="Convert saturation magnetization from SQUID/VSM or crystal unit cell"
                                        titleZh="从 SQUID/VSM 实验磁矩或晶胞参数换算饱和磁化强度"
                                        onTrigger={triggerConverter}
                                    />
                                }
                            />
                            <FinalInputRow
                                store={store}
                                fieldKey="A_ex"
                                showProvenance={isAdvanced}
                                showSiPreview={isAdvanced}
                                showDelta={showDelta}
                                labelAction={
                                    <CoreConvertShortcutButton
                                        shortcutId="A_ex"
                                        target="lattice-aex"
                                        titleEn="Convert exchange stiffness from DFT Heisenberg J coupling"
                                        titleZh="从第一性原理 Heisenberg 交换常数换算交换刚度"
                                        onTrigger={triggerConverter}
                                    />
                                }
                            />
                            <FinalInputRow
                                store={store}
                                fieldKey="K_u1"
                                showProvenance={isAdvanced}
                                showSiPreview={isAdvanced}
                                showDelta={showDelta}
                                inlineHint={<Ku1PhysicalStateHint store={store} />}
                                labelAction={
                                    <CoreConvertShortcutButton
                                        shortcutId="K_u1"
                                        target="lattice-ku1"
                                        titleEn="Convert uniaxial anisotropy from DFT single-ion anisotropy"
                                        titleZh="从第一性原理单格点磁晶各向异性能换算"
                                        onTrigger={triggerConverter}
                                    />
                                }
                            />
                            {effectiveDmiChannel === 'interfacial' ? (
                                <FinalInputRow
                                    store={store}
                                    fieldKey="D_ind"
                                    showProvenance={isAdvanced}
                                    showSiPreview={isAdvanced}
                                    showDelta={showDelta}
                                    inlineHint={<DmiChiralityStateHint store={store} />}
                                    labelAction={
                                        <CoreConvertShortcutButton
                                            shortcutId="D"
                                            target="lattice-dind"
                                            titleEn="Convert interfacial DMI from DFT Moriya bond vector"
                                            titleZh="从第一性原理微观 Moriya 键矢量换算界面 DMI"
                                            onTrigger={triggerConverter}
                                        />
                                    }
                                />
                            ) : (
                                <FinalInputRow
                                    store={store}
                                    fieldKey="D_bulk"
                                    showProvenance={isAdvanced}
                                    showSiPreview={isAdvanced}
                                    showDelta={showDelta}
                                    inlineHint={<BulkDmiChiralityStateHint store={store} />}
                                    labelAction={
                                        <CoreConvertShortcutButton
                                            shortcutId="D"
                                            target="lattice-dbulk"
                                            titleEn="Convert bulk DMI from DFT Moriya bond vector"
                                            titleZh="从第一性原理微观 Moriya 键矢量换算体相 DMI"
                                            onTrigger={triggerConverter}
                                        />
                                    }
                                />
                            )}
                            <FinalInputRow
                                store={store}
                                fieldKey="t"
                                showProvenance={isAdvanced}
                                showSiPreview={isAdvanced}
                                showDelta={showDelta}
                            />
                            {demagMode === 'aharoni-prism' ? (
                                <>
                                    <FinalInputRow
                                        store={store}
                                        fieldKey="Lx"
                                        showSiPreview={isAdvanced}
                                        showDelta={showDelta}
                                    />
                                    <FinalInputRow
                                        store={store}
                                        fieldKey="Ly"
                                        showSiPreview={isAdvanced}
                                        showDelta={showDelta}
                                    />
                                    <FinalInputRow
                                        store={store}
                                        fieldKey="Lz"
                                        showSiPreview={isAdvanced}
                                        showDelta={showDelta}
                                    />
                                </>
                            ) : null}
                        </div>
                    </section>

                    {/* Card 2: Compact Finite-Difference Mesh */}
                    <section class="border border-border rounded bg-background overflow-hidden min-w-0">
                        <div class="px-3 py-2 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi en="Finite-Difference Mesh" zh="有限差分网格" />
                            </h2>
                            {mh ? (
                                <div class="flex items-center gap-1.5 flex-wrap text-xs">
                                    <FinalPill tone={mh.raw.cufft.allSmooth ? 'ok' : 'warn'}>
                                        {mh.raw.cufft.allSmooth ? (
                                            <Bi en="cuFFT 7-Smooth" zh="cuFFT 7-Smooth" />
                                        ) : (
                                            <Bi en="Non-7-Smooth" zh="含 >7 质因数" />
                                        )}
                                    </FinalPill>
                                    {mh.isSingle2DLayer ? (
                                        <FinalPill tone="muted">
                                            <Bi en="Nz = 1 (2D Slab)" zh="Nz = 1 (二维单层)" />
                                        </FinalPill>
                                    ) : null}
                                </div>
                            ) : null}
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border">
                            <FinalMeshPairCell
                                store={store}
                                stepKey="dx"
                                countKey="Nx"
                                axisLabel={<Bi en="X-Axis" zh="X 轴" />}
                            />
                            <FinalMeshPairCell
                                store={store}
                                stepKey="dy"
                                countKey="Ny"
                                axisLabel={<Bi en="Y-Axis" zh="Y 轴" />}
                            />
                            <FinalMeshPairCell
                                store={store}
                                stepKey="dz"
                                countKey="Nz"
                                axisLabel={<Bi en="Z-Axis" zh="Z 轴" />}
                            />
                        </div>
                    </section>

                    {/* Lazy-Mounted Advanced Left Drawers */}
                    {isAdvanced ? (
                        AdvancedDrawersComp ? (
                            <AdvancedDrawersComp
                                side="left"
                                store={store}
                                effectiveDmiChannel={effectiveDmiChannel}
                                onSelectDmiChannel={setDmiChannel}
                                showDelta={showDelta}
                                onSelectTab={onSelectTab}
                                onOpenConverter={triggerConverter}
                                forceOpenPhysicsSeq={forceOpenPhysicsSeq}
                            />
                        ) : advLoadError !== null ? (
                            <div class="border border-border rounded bg-surface p-3 flex items-center justify-between gap-2 flex-wrap text-xs">
                                <span class="text-foreground">
                                    <Bi
                                        en="Failed to load Advanced physics drawers."
                                        zh="加载高级物理折叠面板失败。"
                                    />
                                </span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        void finalAsyncViews
                                            .retry('core-advanced-drawers')
                                            .catch(() => {});
                                    }}
                                    class={BTN_SMALL}
                                >
                                    <Bi en="Retry" zh="重试" />
                                </button>
                            </div>
                        ) : (
                            <div class="border border-border rounded bg-surface px-3 py-2.5 text-xs text-text-muted cf-skeleton-pulse">
                                <Bi
                                    en="Loading Advanced physics & A/B compare drawers..."
                                    zh="正在载入高级物理参数与快照对比面板..."
                                />
                            </div>
                        )
                    ) : null}
                </div>

                {/* ==========================================================
                    RIGHT COLUMN (5/12): Concise Regime + Tier-1 Key-Value Readouts + Mesh Health
                   ========================================================== */}
                <div class="lg:col-span-5 space-y-3 min-w-0">
                    <section class="border border-border rounded bg-background overflow-hidden min-w-0">
                        <div class="px-3 py-2 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi en="Characteristic Scales & Regime" zh="特征物理尺度与磁相判据" />
                            </h2>
                            <FinalPill tone={regime.tone}>
                                <Bi text={regime.chiralBadge} />
                            </FinalPill>
                        </div>

                        {/* Concise 2-Part Regime Strip */}
                        <div class="px-3 py-1.5 border-b border-border bg-background space-y-0.5">
                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                <span class="cf-regime-value text-foreground">
                                    <Bi text={regime.axisBadge} />
                                    {regime.axisKind === 'pma' ? (
                                        <>
                                            {' ('}
                                            <MathSym symbol="K_eff" /> &gt; 0)
                                        </>
                                    ) : regime.axisKind === 'in-plane' ? (
                                        <>
                                            {' ('}
                                            <MathSym symbol="K_eff" /> &lt; 0)
                                        </>
                                    ) : regime.axisKind === 'compensated' ? (
                                        <>
                                            {' ('}
                                            <MathSym symbol="K_eff" /> = 0)
                                        </>
                                    ) : null}
                                </span>
                            </div>
                            <p class="m-0 cf-sublabel text-text-muted leading-snug">
                                <Bi text={regime.summaryLine} />
                            </p>
                        </div>

                        {/* Primary Single-Column Key-Value Readout Table (8 Highest-Signal Tier-1 Quantities) */}
                        <div class="divide-y divide-border">
                            <FinalReadoutRow
                                symbol="l_ex"
                                infoId="l_ex"
                                label={biCopy('Exchange Length', '静磁交换长度')}
                                quantity={statics?.l_ex}
                                siUnit="m"
                                engUnit="nm"
                                store={store}
                                deltaKey="l_ex"
                                showDelta={showDelta}
                                showSiCopy={isAdvanced}
                            />
                            <FinalReadoutRow
                                symbol="Delta_eff"
                                infoId="Delta_eff"
                                label={biCopy('Effective Wall Width', '有效畴壁宽度参数')}
                                quantity={statics?.Delta_eff}
                                siUnit="m"
                                engUnit="nm"
                                store={store}
                                deltaKey="Delta_eff"
                                showDelta={showDelta}
                                showSiCopy={isAdvanced}
                            />
                            <FinalReadoutRow
                                symbol="K_eff"
                                infoId="K_eff"
                                label={biCopy('Effective Anisotropy', '有效垂直各向异性')}
                                quantity={statics?.K_eff}
                                siUnit="J/m^3"
                                engUnit="kJ/m^3"
                                store={store}
                                deltaKey="K_eff"
                                showDelta={showDelta}
                                showSiCopy={isAdvanced}
                            />
                            <FinalReadoutRow
                                symbol="K_d"
                                infoId="K_d"
                                label={biCopy('Demag Energy Density', '静磁退磁能量密度')}
                                quantity={statics?.K_d}
                                siUnit="J/m^3"
                                engUnit="kJ/m^3"
                                store={store}
                                deltaKey="K_d"
                                showDelta={showDelta}
                                showSiCopy={isAdvanced}
                            />
                            <FinalReadoutRow
                                symbol="Q"
                                infoId="Q"
                                label={biCopy('Quality Factor', '无量纲品质因数')}
                                quantity={statics?.Q}
                                siUnit=""
                                store={store}
                                deltaKey="Q"
                                showDelta={showDelta}
                            />
                            <FinalReadoutRow
                                symbol="kappa"
                                infoId="kappa"
                                label={biCopy('DMI Stability Ratio', 'DMI 手性稳定参数')}
                                quantity={statics?.kappa}
                                siUnit=""
                                store={store}
                                deltaKey="kappa"
                                showDelta={showDelta}
                            />
                            <FinalReadoutRow
                                symbol="L_D"
                                infoId="L_D"
                                label={biCopy('Zero-Field Helical Pitch', '零场螺旋调制周期')}
                                quantity={statics?.L_D}
                                siUnit="m"
                                engUnit="nm"
                                store={store}
                                deltaKey="L_D"
                                showDelta={showDelta}
                                showSiCopy={isAdvanced}
                            />
                            <FinalReadoutRow
                                symbol="B_Keff"
                                infoId="B_Keff"
                                label={biCopy('Effective Anisotropy Field', '有效各向异性场')}
                                quantity={statics?.B_Keff}
                                siUnit="T"
                                engUnit="mT"
                                store={store}
                                deltaKey="B_Keff"
                                showDelta={showDelta}
                                showSiCopy={isAdvanced}
                            />
                        </div>

                        {/* Compact Mesh Health Summary Footer + Frictionless 1-Click Mesh Adaptation */}
                        <div
                            data-mesh-summary
                            class="px-3 py-2 border-t border-border bg-surface space-y-1.5 text-xs"
                        >
                            {mh ? (
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    <div class="flex items-center gap-2 flex-wrap min-w-0">
                                        <FinalPill tone={gradeToBadgeTone(mh.activeGrade)}>
                                            <Bi en="Mesh" zh="网格" />:{' '}
                                            <Bi text={localizeResolutionGrade(mh.activeGrade)} />
                                        </FinalPill>
                                        <span class="cf-tabular text-foreground">
                                            <MathSym symbol="max(dx,dy)/l_min" /> ={' '}
                                            <strong>
                                                {mh.lateralResolutionRatio.value !== null
                                                    ? formatScalarReadout(
                                                          mh.lateralResolutionRatio.value,
                                                          3,
                                                      )
                                                    : '--'}
                                            </strong>
                                        </span>
                                        <span class="cf-tabular text-text-muted">
                                            (<MathSym symbol="l_min" /> ={' '}
                                            {mh.raw.l_min.value !== null ? (
                                                store.unitSystem.value === 'si' ? (
                                                    <>
                                                        {formatSiScientificNumber(
                                                            mh.raw.l_min.value,
                                                            4,
                                                        )}{' '}
                                                        <ChemUnit unit="m" />
                                                    </>
                                                ) : (
                                                    <>
                                                        {formatScalarReadout(
                                                            mh.raw.l_min.value * 1e9,
                                                            3,
                                                        )}{' '}
                                                        <ChemUnit unit="nm" />
                                                    </>
                                                )
                                            ) : (
                                                '--'
                                            )}
                                            )
                                        </span>
                                    </div>
                                    <div class="flex items-center gap-2 flex-wrap shrink-0">
                                        {mh.raw.vramEstimateMB.value !== null ? (
                                            <span
                                                data-vram-readout
                                                class="cf-tabular text-text-muted whitespace-nowrap"
                                            >
                                                <Bi en="Est. VRAM: " zh="估算显存: " />~
                                                {formatScalarReadout(
                                                    mh.raw.vramEstimateMB.value,
                                                    2,
                                                )}{' '}
                                                MB
                                            </span>
                                        ) : null}
                                        {needsMeshAdaptation ? (
                                            <button
                                                type="button"
                                                data-action="core-autofit-mesh"
                                                disabled={autoFitBusy}
                                                onClick={() => {
                                                    void handleOneClickAutoFitMesh();
                                                }}
                                                class={BTN_SMALL_PRIMARY}
                                            >
                                                <Bi
                                                    en={
                                                        autoFitBusy
                                                            ? 'Adapting...'
                                                            : 'Auto-Fit 7-Smooth Mesh'
                                                    }
                                                    zh={
                                                        autoFitBusy
                                                            ? '正在适配...'
                                                            : '一键适配 7-Smooth 网格'
                                                    }
                                                />
                                            </button>
                                        ) : has3DThicknessAdvisory ? (
                                            <button
                                                type="button"
                                                data-action="core-subdivide-3d-mesh"
                                                disabled={autoFitBusy}
                                                onClick={() => {
                                                    void handleOneClickAutoFitMesh();
                                                }}
                                                class={BTN_SMALL}
                                            >
                                                <Bi
                                                    en={
                                                        autoFitBusy
                                                            ? 'Adapting...'
                                                            : 'Auto-Fit 3D Layers'
                                                    }
                                                    zh={
                                                        autoFitBusy
                                                            ? '正在分层...'
                                                            : '3D 厚度分层适配'
                                                    }
                                                />
                                            </button>
                                        ) : hasWallAngleAdvisory ? (
                                            <button
                                                type="button"
                                                data-action="core-refine-dw-mesh"
                                                disabled={autoFitBusy}
                                                onClick={() => {
                                                    void handleOneClickAutoFitMesh();
                                                }}
                                                class={BTN_SMALL}
                                            >
                                                <Bi
                                                    en={
                                                        autoFitBusy
                                                            ? 'Refining...'
                                                            : 'Refine <15° DW'
                                                    }
                                                    zh={
                                                        autoFitBusy
                                                            ? '正在加密...'
                                                            : '可选 <15° 畴壁加密'
                                                    }
                                                />
                                            </button>
                                        ) : null}
                                    </div>
                                </div>
                            ) : (
                                <span class="text-text-muted">
                                    <Bi
                                        en="Mesh health awaits valid material & grid inputs."
                                        zh="输入有效材料与网格参数后自动评估离散健康度。"
                                    />
                                </span>
                            )}
                            {autoFitNote ? (
                                <div
                                    data-mesh-autofit-note
                                    class="cf-sublabel text-accent font-medium leading-snug"
                                >
                                    <Bi text={autoFitNote} />
                                </div>
                            ) : null}
                        </div>
                    </section>

                    {/* External (i) Helper Caption (placed cleanly outside the Characteristic Scales card) */}
                    <div
                        data-info-helper-caption
                        class="px-1 -mt-1 flex items-center justify-end gap-1 text-[11.5px] cf-sublabel text-text-muted"
                    >
                        <Bi en="Click " zh="点击参数旁 " />
                        <span
                            class="inline-flex items-center justify-center w-4 h-4 rounded-full border border-border text-[10.5px] mx-0.5 shrink-0"
                            style={{
                                fontFamily: 'Georgia, "Times New Roman", serif',
                                fontStyle: 'italic',
                            }}
                        >
                            i
                        </span>
                        <Bi
                            en=" for math definition & conventions"
                            zh=" 查看数学定义、物理意义与物理约定"
                        />
                    </div>

                    {/* Thick-Flake 3D Dipolar Physical Regime Advisory (shown only when triggered) */}
                    {thickCaveat.triggered && thickCaveat.body ? (
                        <div
                            data-regime-advisory="thick-slab"
                            class="border border-dashed border-accent rounded bg-background px-3 py-2 space-y-1.5 text-xs cf-sublabel text-foreground"
                        >
                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                <div class="font-semibold text-foreground flex items-center gap-1.5 flex-wrap">
                                    <FinalPill tone="warn">
                                        <Bi en="Regime Advisory" zh="三维偶极区提示" />
                                    </FinalPill>
                                    <span>
                                        <Bi
                                            en="Thick-Slab Dipolar Regime ("
                                            zh="厚薄片三维偶极磁相 ("
                                        />
                                        <MathSym symbol="t" /> / <MathSym symbol="l_ex" />
                                        {thickCaveat.tOverLex !== null
                                            ? ` = ${formatScalarReadout(thickCaveat.tOverLex, 3)} > 1)`
                                            : ' > 1)'}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    onPointerEnter={() => finalAsyncViews.warm('plots-solvers')}
                                    onFocus={() => finalAsyncViews.warm('plots-solvers')}
                                    onClick={() => onSelectTab('plots-solvers', 'skyrmion-solver')}
                                    class={BTN_SMALL}
                                >
                                    <Bi en="Skyrmion E(R) Solver →" zh="前往斯格明子求解器 →" />
                                </button>
                            </div>
                            <div class="text-text-muted leading-snug">
                                <RichBiProse text={thickCaveat.body} />
                            </div>
                        </div>
                    ) : null}

                    {/* Lazy-Mounted Advanced Right Drawers */}
                    {isAdvanced && AdvancedDrawersComp ? (
                        <AdvancedDrawersComp
                            side="right"
                            store={store}
                            effectiveDmiChannel={effectiveDmiChannel}
                            onSelectDmiChannel={setDmiChannel}
                            showDelta={showDelta}
                            onSelectTab={onSelectTab}
                        />
                    ) : null}
                </div>
            </div>
        </div>
    );
}
