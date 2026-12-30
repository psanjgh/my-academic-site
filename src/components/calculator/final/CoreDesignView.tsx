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
import { useEffect, useState } from 'preact/hooks';
import { Bi, biCopy } from '../../../utils/calculator/bi.ts';
import { runGuidedMeshAdvisorAsync } from '../../../utils/calculator/lazyEngines.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type {
    BilingualCopy,
    CalculatorFieldKey,
} from '../../../utils/calculator/types.ts';
import {
    estimateSingleFrameOvfSizes,
    formatSiScientificNumber,
} from '../../../utils/calculator/units.ts';
import { ChemUnit, MathSym, RichBiProse } from './MathTokens.tsx';
import { finalAsyncViews, useFinalAsyncViewsVersion } from './asyncViewLoader.ts';
import {
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    BulkDmiChiralityStateHint,
    DmiChiralityStateHint,
    FinalInputRow,
    FinalMeshPairCell,
    FinalPbcCell,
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
    'g_factor',
    'B_ext',
    'theta_B_deg',
    'phi_B_deg',
    'Lx',
    'Ly',
    'Lz',
]);

function formatMeshBoxDimension(
    meters: number | null,
    unitSystem: 'engineering' | 'si',
): string {
    if (meters === null || !Number.isFinite(meters) || meters <= 0) {
        return '--';
    }
    if (unitSystem === 'si') {
        return `${formatSiScientificNumber(meters, 4)} m`;
    }
    const nm = meters * 1e9;
    if (nm >= 10_000) {
        return `${formatScalarReadout(meters * 1e6, 4)} \u03bcm`;
    }
    if (nm < 0.1) {
        return `${formatScalarReadout(meters * 1e10, 4)} \u00c5`;
    }
    return `${formatScalarReadout(nm, 4)} nm`;
}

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

    // Active DMI channel (`D_ind` vs `D_bulk`) backed directly by mutually exclusive store state
    const effectiveDmiChannel = store.activeDmiSymmetry.value;
    const lastLoadedPreset = store.lastLoadedPreset.value;
    useEffect(() => {
        setAutoFitNoteState(null);
    }, [lastLoadedPreset]);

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
        if (fk === 'D_bulk' && effectiveDmiChannel !== 'bulk') {
            store.setActiveDmiSymmetry('bulk');
        } else if (fk === 'D_ind' && effectiveDmiChannel !== 'interfacial') {
            store.setActiveDmiSymmetry('interfacial');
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

    const statics = store.coreStatics.value;
    const mh = store.meshHealth.value;
    const nxVal = store.fields.Nx.siValue.value;
    const nyVal = store.fields.Ny.siValue.value;
    const nzVal = store.fields.Nz.siValue.value;
    const dxVal = store.fields.dx.siValue.value;
    const dyVal = store.fields.dy.siValue.value;
    const dzVal = store.fields.dz.siValue.value;
    const boxLx =
        nxVal !== null && dxVal !== null && nxVal > 0 && dxVal > 0 ? nxVal * dxVal : null;
    const boxLy =
        nyVal !== null && dyVal !== null && nyVal > 0 && dyVal > 0 ? nyVal * dyVal : null;
    const boxLz =
        nzVal !== null && dzVal !== null && nzVal > 0 && dzVal > 0 ? nzVal * dzVal : null;
    const unitSystem = store.unitSystem.value;
    const ovfSizes = estimateSingleFrameOvfSizes(
        nxVal,
        nyVal,
        nzVal,
    );
    const thickCaveat = store.thickFlake1DCaveat.value;
    const regime = describeConciseRegime(statics);
    const demagMode = store.demagMode.value;
    const demagOverride = store.demagOverrideMode.value;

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
                PBC_x: store.fields.PBC_x.siValue.value ?? 0,
                PBC_y: store.fields.PBC_y.siValue.value ?? 0,
                PBC_z: store.fields.PBC_z.siValue.value ?? 0,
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
            class="space-y-2 min-w-0"
        >
            <ProvenanceNoticeBanner store={store} />
            <ZeroAssumptionGateBanner
                store={store}
                target="coreStatics"
                targetLabel={biCopy('Core Characteristic Scales', '核心微磁特征尺度')}
                onJumpToField={onJumpToField}
            />

            {/* Balanced Two-Column Workspace */}
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start min-w-0">
                {/* ==========================================================
                    LEFT COLUMN (7/12): Core Material Inputs & Compact Mesh
                   ========================================================== */}
                <div class="lg:col-span-7 space-y-2 min-w-0">
                    {/* Card 1: Core Material Parameters */}
                    <section class="border border-border rounded bg-background overflow-hidden min-w-0">
                        <div class="px-2.5 py-1.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi en="Material & Geometry" zh="材料参数与几何构型" />
                            </h2>

                            <div class="flex items-center gap-1.5 flex-wrap text-xs">
                                <FinalPill
                                    tone="muted"
                                    className="cf-tabular"
                                >
                                    {demagOverride === 'auto' ? (
                                        <Bi en="Auto · " zh="随 PBC · " />
                                    ) : null}
                                    {demagMode === 'thin-film' ? (
                                        <Bi en="Thin-Film (dN = 1)" zh="无限大薄膜 (dN = 1)" />
                                    ) : (
                                        <Bi en="3D Prism (Aharoni)" zh="三维棱柱 (Aharoni)" />
                                    )}
                                </FinalPill>
                                <StandaloneInfoPopover
                                    infoId="in_demag_mode"
                                    symbolForAria="Analytical demagnetization approximation"
                                />
                            </div>
                        </div>

                        {/* Unobtrusive Supported Numeric Input / Paste Format Helper */}
                        <div
                            data-input-format-hint
                            class="px-2.5 py-0.5 bg-surface border-b border-border flex items-center justify-between gap-1.5 flex-wrap text-[11px] text-text-muted"
                        >
                            <span>
                                <Bi
                                    en="Entry / paste:"
                                    zh="支持输入或带单位粘贴:"
                                />
                            </span>
                            <span class="inline-flex items-center gap-1.5 flex-wrap">
                                <code class="cf-code cf-inline-code">123</code>
                                <code class="cf-code cf-inline-code">1.23e2</code>
                                <code class="cf-code cf-inline-code">15 pJ/m</code>
                                <code class="cf-code cf-inline-code">-3.5e-3</code>
                            </span>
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
                                    onAfterValidUserInput={(nextSi) => {
                                        if (
                                            nextSi !== null &&
                                            nextSi !== 0 &&
                                            store.fields.D_bulk.siValue.value !== null &&
                                            store.fields.D_bulk.siValue.value !== 0
                                        ) {
                                            store.fields.D_bulk.setSiValue(0);
                                        }
                                    }}
                                    inlineHint={
                                        <>
                                            <div class="mt-1 flex items-center justify-between gap-1.5 flex-wrap">
                                                <div class="inline-flex items-center gap-1.5 flex-wrap">
                                                    <span class="cf-sublabel text-[11px] text-text-muted">
                                                        <Bi en="Symmetry:" zh="对称性:" />
                                                    </span>
                                                    <div
                                                        role="group"
                                                        aria-label="Active DMI symmetry"
                                                        class="inline-flex items-stretch h-[22px] border border-border rounded overflow-hidden text-[11px] bg-background"
                                                    >
                                                        <button
                                                            type="button"
                                                            data-dmi-channel="interfacial"
                                                            aria-pressed="true"
                                                            onClick={() =>
                                                                store.setActiveDmiSymmetry(
                                                                    'interfacial',
                                                                )
                                                            }
                                                            class="cf-seg-btn px-1.5 text-[11px] bg-accent text-background font-semibold cursor-pointer"
                                                        >
                                                            <Bi en="Néel" zh="界面 Néel" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            data-dmi-channel="bulk"
                                                            aria-pressed="false"
                                                            onClick={() =>
                                                                store.setActiveDmiSymmetry('bulk')
                                                            }
                                                            class="cf-seg-btn px-1.5 text-[11px] border-l border-border bg-background text-foreground hover:text-accent cursor-pointer"
                                                        >
                                                            <Bi en="Bulk" zh="体相 Bloch" />
                                                        </button>
                                                    </div>
                                                    <StandaloneInfoPopover
                                                        infoId="in_dmi_symmetry"
                                                        symbolForAria="Active DMI symmetry"
                                                    />
                                                </div>
                                            </div>
                                            {isAdvanced ||
                                            store.chiralityPreview.value
                                                .requiresExplicitSignConfirmation ? (
                                                <DmiChiralityStateHint store={store} />
                                            ) : null}
                                        </>
                                    }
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
                                    onAfterValidUserInput={(nextSi) => {
                                        if (
                                            nextSi !== null &&
                                            nextSi !== 0 &&
                                            store.fields.D_ind.siValue.value !== null &&
                                            store.fields.D_ind.siValue.value !== 0
                                        ) {
                                            store.fields.D_ind.setSiValue(0);
                                        }
                                    }}
                                    inlineHint={
                                        <>
                                            <div class="mt-1 flex items-center justify-between gap-1.5 flex-wrap">
                                                <div class="inline-flex items-center gap-1.5 flex-wrap">
                                                    <span class="cf-sublabel text-[11px] text-text-muted">
                                                        <Bi en="Symmetry:" zh="对称性:" />
                                                    </span>
                                                    <div
                                                        role="group"
                                                        aria-label="Active DMI symmetry"
                                                        class="inline-flex items-stretch h-[22px] border border-border rounded overflow-hidden text-[11px] bg-background"
                                                    >
                                                        <button
                                                            type="button"
                                                            data-dmi-channel="interfacial"
                                                            aria-pressed="false"
                                                            onClick={() =>
                                                                store.setActiveDmiSymmetry(
                                                                    'interfacial',
                                                                )
                                                            }
                                                            class="cf-seg-btn px-1.5 text-[11px] bg-background text-foreground hover:text-accent cursor-pointer"
                                                        >
                                                            <Bi en="Néel" zh="界面 Néel" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            data-dmi-channel="bulk"
                                                            aria-pressed="true"
                                                            onClick={() =>
                                                                store.setActiveDmiSymmetry('bulk')
                                                            }
                                                            class="cf-seg-btn px-1.5 text-[11px] border-l border-border bg-accent text-background font-semibold cursor-pointer"
                                                        >
                                                            <Bi en="Bulk" zh="体相 Bloch" />
                                                        </button>
                                                    </div>
                                                    <StandaloneInfoPopover
                                                        infoId="in_dmi_symmetry"
                                                        symbolForAria="Active DMI symmetry"
                                                    />
                                                </div>
                                            </div>
                                            {isAdvanced ||
                                            (store.dmiSignState.value === 'magnitude-only' &&
                                                !store.magnitudeSignConfirmed.value) ? (
                                                <BulkDmiChiralityStateHint store={store} />
                                            ) : null}
                                        </>
                                    }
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
                            <FinalInputRow
                                store={store}
                                fieldKey="alpha"
                                showProvenance={isAdvanced}
                                showDelta={showDelta}
                            />
                            {isAdvanced && demagOverride === 'aharoni-prism' ? (
                                <>
                                    <div class="px-3 py-1.5 bg-surface flex items-center justify-between gap-2 flex-wrap text-xs">
                                        <span class="cf-sublabel text-text-muted">
                                            <Bi
                                                en="Manual analytical 3D prism box ("
                                                zh="手动指定解析三维棱柱尺寸 ("
                                            />
                                            <MathSym symbol="Lx" />, <MathSym symbol="Ly" />,{' '}
                                            <MathSym symbol="Lz" />
                                            <Bi en="):" zh=")：" />
                                        </span>
                                        <button
                                            type="button"
                                            data-action="sync-prism-from-mesh-box"
                                            onClick={() => {
                                                if (boxLx !== null) {
                                                    store.fields.Lx.setSiValue(boxLx, {
                                                        displaySignificantDigits: 5,
                                                    });
                                                }
                                                if (boxLy !== null) {
                                                    store.fields.Ly.setSiValue(boxLy, {
                                                        displaySignificantDigits: 5,
                                                    });
                                                }
                                                if (boxLz !== null) {
                                                    store.fields.Lz.setSiValue(boxLz, {
                                                        displaySignificantDigits: 5,
                                                    });
                                                }
                                            }}
                                            class="cf-convert-link focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                        >
                                            <Bi
                                                en="Sync Mesh Box"
                                                zh="同步当前网格盒"
                                            />
                                        </button>
                                    </div>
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

                    {/* Card 2: Compact Finite-Difference Mesh & Periodic Boundary Conditions (Basic Mode) */}
                    <section class="border border-border rounded bg-background overflow-hidden min-w-0">
                        <div class="px-2.5 py-1 bg-surface border-b border-border flex items-center justify-between gap-1.5 flex-wrap">
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi
                                    en="FD Mesh & PBC"
                                    zh="差分网格与 PBC"
                                />
                            </h2>
                            <div class="flex items-center gap-1.5 flex-wrap text-xs">
                                <span
                                    data-mesh-total-box
                                    class="cf-tabular inline-flex items-center gap-1 rounded border border-border bg-background px-1.5 py-0.5 text-foreground font-semibold"
                                >
                                    <span class="text-text-muted font-normal">
                                        <Bi en="Box:" zh="盒尺寸:" />
                                    </span>
                                    <span>
                                        {formatMeshBoxDimension(boxLx, unitSystem)} {'\u00d7'}{' '}
                                        {formatMeshBoxDimension(boxLy, unitSystem)} {'\u00d7'}{' '}
                                        {formatMeshBoxDimension(boxLz, unitSystem)}
                                    </span>
                                </span>
                                {mh ? (
                                    <FinalPill tone={mh.raw.cufft.allSmooth ? 'ok' : 'warn'}>
                                        {mh.raw.cufft.allSmooth ? (
                                            <Bi en="7-Smooth" zh="7-Smooth" />
                                        ) : (
                                            <Bi en="Non-7-Smooth" zh="含 >7 质因数" />
                                        )}
                                    </FinalPill>
                                ) : null}
                            </div>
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

                        {/* Periodic Boundary Repeats (SetPBC) Promoted to Basic Mode & Auto-Linked to Demag */}
                        <div class="border-t border-border">
                            <div class="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border">
                                <FinalPbcCell
                                    store={store}
                                    pbcKey="PBC_x"
                                    axisLabel={biCopy('X-Axis', 'X 轴')}
                                />
                                <FinalPbcCell
                                    store={store}
                                    pbcKey="PBC_y"
                                    axisLabel={biCopy('Y-Axis', 'Y 轴')}
                                />
                                <FinalPbcCell
                                    store={store}
                                    pbcKey="PBC_z"
                                    axisLabel={biCopy('Z-Axis', 'Z 轴')}
                                />
                            </div>
                        </div>
                    </section>

                    {/* Lazy-Mounted Advanced Left Drawers */}
                    {isAdvanced ? (
                        AdvancedDrawersComp ? (
                            <AdvancedDrawersComp
                                side="left"
                                store={store}
                                effectiveDmiChannel={effectiveDmiChannel}
                                onSelectDmiChannel={(ch) => store.setActiveDmiSymmetry(ch)}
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
                <div class="lg:col-span-5 space-y-2 min-w-0">
                    <section class="border border-border rounded bg-background overflow-hidden min-w-0">
                        <div class="px-2.5 py-1.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi en="Characteristic Scales & Regime" zh="特征物理尺度与磁相判据" />
                            </h2>
                            <FinalPill tone={regime.tone}>
                                <Bi text={regime.chiralBadge} />
                            </FinalPill>
                        </div>

                        {/* Concise 2-Part Regime Strip */}
                        <div class="px-2.5 py-1.5 border-b border-border bg-background space-y-0.5">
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

                        {/* Primary Single-Column Key-Value Readout Table (5 Core Basic Physical Scales) */}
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
                                symbol="sigma_DW"
                                infoId="sigma_DW"
                                label={biCopy('Chiral Wall Energy', '计入 DMI 的手性畴壁能')}
                                quantity={statics?.sigma_DW}
                                siUnit="J/m^2"
                                engUnit="mJ/m^2"
                                store={store}
                                deltaKey="sigma_DW"
                                showDelta={showDelta}
                                showSiCopy={isAdvanced}
                            />
                            <FinalReadoutRow
                                symbol="D_c"
                                infoId="D_c"
                                label={biCopy('Critical DMI Threshold', '临界 DMI 阈值')}
                                quantity={statics?.D_c}
                                siUnit="J/m^2"
                                engUnit="mJ/m^2"
                                store={store}
                                deltaKey="D_c"
                                showDelta={showDelta}
                                showSiCopy={isAdvanced}
                            />
                        </div>

                        {/* Compact Mesh Health Summary Footer + Frictionless 1-Click Mesh Adaptation */}
                        <div
                            data-mesh-summary
                            class="px-2.5 py-1.5 border-t border-border bg-surface space-y-1 text-xs"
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
                            {ovfSizes.valid ? (
                                <div
                                    data-ovf-size-summary
                                    class="pt-1 border-t border-border flex items-center justify-between gap-2 flex-wrap text-[11.5px] text-text-muted"
                                >
                                    <span class="inline-flex items-center gap-1.5 flex-wrap cf-tabular">
                                        <Bi en="1-Frame OVF:" zh="单帧 OVF 体积:" />
                                        <strong class="text-foreground">
                                            {ovfSizes.ovf2BinaryFormatted}
                                        </strong>
                                        <span>(bin)</span>
                                        <span>{'\u00b7'}</span>
                                        <span>{ovfSizes.ovf2TextFormatted} (txt)</span>
                                        <StandaloneInfoPopover
                                            infoId="ovf_size"
                                            symbolForAria="Single-frame OVF file size"
                                        />
                                    </span>
                                    <button
                                        type="button"
                                        data-action="open-ovf-workspace"
                                        onPointerEnter={() => finalAsyncViews.warm('mx3-thermal')}
                                        onFocus={() => finalAsyncViews.warm('mx3-thermal')}
                                        onClick={() => onSelectTab('mx3-thermal', 'ovf-post')}
                                        class="cf-convert-link focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                    >
                                        <Bi en="OVF Tools →" zh="OVF 工具 →" />
                                    </button>
                                </div>
                            ) : null}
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
                                        <Bi en="3D Dipolar Advisory" zh="三维偶极区提示" />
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
                                    class="cf-jump-link focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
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
                            onSelectDmiChannel={(ch) => store.setActiveDmiSymmetry(ch)}
                            showDelta={showDelta}
                            onSelectTab={onSelectTab}
                        />
                    ) : null}
                </div>
            </div>
        </div>
    );
}
