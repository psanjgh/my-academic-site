/**
 * Plot-Agnostic Two-Tier Reactive Headless Calculator Store Core
 * (`src/utils/calculator/storeCore.ts`).
 *
 * Keeps all synchronous Tier-1 physics (`constants.ts`, `types.ts`, `units.ts`,
 * `demag.ts`, `core.ts`), provenance/Zero-Assumption gates, permalink hydration,
 * A/B snapshots, and Skyrmion Web Worker lifecycle completely decoupled from the
 * 2,184-line 1D SVG plot geometry module (`chartsSvg.ts`).
 *
 * - `store.ts` wraps `createCalculatorStoreCore` with `DEFAULT_SVG_PLOT_BUILDERS`
 *   so `createCalculatorStore()` remains 100% synchronous for `v1..v5` and tests.
 * - `/dev-tools/calc-final` calls `createCalculatorStoreCore()` directly and
 *   registers `DEFAULT_SVG_PLOT_BUILDERS` lazily when `LabPlotsSolvers` or
 *   `LabExportsCompare` mounts, shaving ~11 KB gzip off the initial sync closure.
 */

import { batch, computed, signal, type ReadonlySignal, type Signal } from '@preact/signals-core';
import { resolveGammaLL } from '../micromag/constants.ts';
import { computeCoreStatics } from '../micromag/core.ts';
import {
    isFiniteNumber,
    isNonNegativeFinite,
    isPositiveFinite,
    isPositiveInteger,
    normalizeZero,
    type CoreStaticInput,
    type CoreStaticOutput,
    type DemagMode,
    type GammaConfig,
    type GammaMode,
    type Mx3CodegenInput,
    type QuantityResult,
    type Vector3Tuple,
} from '../micromag/types.ts';
import type {
    MaterialsExplorerDmiSignConvention,
    MaterialsExplorerDmiType,
    MaterialsExplorerParameters,
    MaterialsExplorerPreset,
    MaterialsExplorerPresetId,
    ParameterProvenance,
    PartialPresetFieldKey,
    PartialPresetMixedStateNotice,
} from '../micromag/materialsExplorer.ts';
import type {
    CorePolarity,
    HelicityMode,
    SkyrmionInputSI,
} from '../micromag/skyrmionVariational.ts';
import type {
    TopologyAnsatzInput,
    TopologyGeometryMode,
    TopologyWindingMode,
} from '../micromag/topology.ts';
import { biCopy } from './bi.ts';
import type {
    CallenCallenPlotInput,
    DomainWallPlotInput,
    KittelFmrPlotInput,
    SkyrmionEnergyPlotInput,
    SkyrmionEnergyPlotUnit,
    SkyrmionRadialProfilePlotInput,
    StonerWohlfarthPlotInput,
    SvgPlotDocument,
} from './chartsSvg.ts';
import {
    computeNeelChiralityPreview,
    evaluateSotThicknessMismatch,
    evaluateZhangLiGFactorMismatch,
    resolveMuMax3Dind,
    type SotThicknessMismatchWarning,
    type ZhangLiGFactorMismatchWarning,
} from './chirality.ts';
import {
    analyzeInteractiveTopologyAsync,
    buildMaterialsPresetPatchAsync,
    formatMx3ExportAsync,
    loadFeaturedMaterialsExplorerModule,
    loadMaterialsExplorerModule,
    type ExportMx3ScriptResult,
    type InteractiveTopologyResult,
} from './lazyEngines.ts';
import {
    evaluateThickFlake1DCaveat,
    evaluateTransparentMeshHealth,
    type ThickFlake1DCaveat,
    type TransparentMeshHealth,
} from './meshHealth.ts';
import { wideViewSignal } from './runtime.ts';
import {
    decodePermalinkQuery,
    encodePermalinkQuery,
    writePermalinkToHistory,
    type DecodedPermalinkResult,
    type HistoryLike,
    type LocationLike,
    type PermalinkMagnitudeSignState,
    type PermalinkPayload,
} from './permalink.ts';
import {
    computeSnapshotComparison,
    createSnapshotManager,
    type AbColumnParameters,
    type CalculatorPinnedSnapshot,
    type SnapshotComparisonReport,
    type SnapshotManager,
    type SnapshotSlotId,
    type StorageLike,
} from './snapshots.ts';
import {
    createSkyrmionWorkerClient,
    type CreateSkyrmionWorkerClientOptions,
    type SkyrmionSolveOutcome,
    type SkyrmionWorkerClient,
} from './skyrmionWorkerClient.ts';
import type {
    BilingualCopy,
    CalculatorFieldKey,
    ChiralityPreview,
    DmiSignConventionMode,
    StaleResultGuard,
    UnitSystemMode,
} from './types.ts';
import {
    CALCULATOR_FIELD_SPECS,
    createNumericFieldController,
    formatDisplayNumber,
    syncFieldsAfterUnitSwitch,
    type FieldMutationSource,
    type NumericFieldController,
    type SetSiValueOptions,
} from './units.ts';

export interface StoreSvgPlotBuilders {
    readonly buildDomainWallPlot: (input: DomainWallPlotInput) => SvgPlotDocument;
    readonly buildKittelFmrPlot: (input: KittelFmrPlotInput) => SvgPlotDocument;
    readonly buildStonerWohlfarthPlot: (input: StonerWohlfarthPlotInput) => SvgPlotDocument;
    readonly buildCallenCallenPlot: (input: CallenCallenPlotInput) => SvgPlotDocument;
    readonly buildSkyrmionEnergyPlot: (input: SkyrmionEnergyPlotInput) => SvgPlotDocument;
    readonly buildSkyrmionRadialProfilePlot: (
        input: SkyrmionRadialProfilePlotInput,
    ) => SvgPlotDocument;
}

function makePendingSvgPlot(
    kind: SvgPlotDocument['kind'],
    title: string,
    xAxisLabel: string,
    yAxisLabel: string,
): SvgPlotDocument {
    return Object.freeze({
        valid: false,
        kind,
        emptyReason: 'No solver plot data committed yet.',
        title,
        ariaLabel: `${title} (awaiting evaluation)`,
        width: 640,
        height: 360,
        viewBox: '0 0 640 360',
        plotBox: Object.freeze({
            left: 64,
            top: 28,
            right: 616,
            bottom: 312,
            width: 552,
            height: 284,
        }),
        xScale: 'linear',
        xDomain: Object.freeze([0, 1] as const),
        yDomain: Object.freeze([0, 1] as const),
        xAxisLabel,
        yAxisLabel,
        xTicks: Object.freeze([]),
        yTicks: Object.freeze([]),
        gridlines: Object.freeze([]),
        referenceLines: Object.freeze([]),
        series: Object.freeze([]),
        markers: Object.freeze([]),
    });
}

const PENDING_SKYRMION_ENERGY_PLOT = makePendingSvgPlot(
    'skyrmion-energy',
    'Finite-Thickness Skyrmion Variational Energy Landscape E(R)',
    'Skyrmion Radius R [nm]',
    'Relative Energy E(R)',
);

const PENDING_SKYRMION_RADIAL_PLOT = makePendingSvgPlot(
    'skyrmion-radial',
    'Equilibrium Skyrmion Radial Spin Profile m(r)',
    'Radial Distance r [nm]',
    'Magnetization Component',
);

// ---------------------------------------------------------------------------
// 1. Deterministic Canonical Signature & Stale-Result Guard
// ---------------------------------------------------------------------------

function canonicalizeForSignature(value: unknown): unknown {
    if (typeof value === 'number') {
        if (Number.isNaN(value)) return '__NaN__';
        if (!Number.isFinite(value)) return value > 0 ? '__Inf__' : '__-Inf__';
        return normalizeZero(value);
    }
    if (Array.isArray(value)) {
        return value.map(canonicalizeForSignature);
    }
    if (value !== null && typeof value === 'object') {
        const src = value as Record<string, unknown>;
        const sortedKeys = Object.keys(src).sort();
        const out: Record<string, unknown> = {};
        for (const k of sortedKeys) {
            out[k] = canonicalizeForSignature(src[k]);
        }
        return out;
    }
    return value;
}

export function computeDeterministicSignature(value: unknown): string {
    return JSON.stringify(canonicalizeForSignature(value));
}

/**
 * Creates a reactive Two-Tier stale-result tracker comparing the parameter tuple
 * committed at the last Tier-2 calculation against live user inputs without
 * clearing previously rendered charts or solver outputs.
 */
export function createStaleResultGuard<TParams extends Record<string, unknown>>(
    liveParams: ReadonlySignal<TParams>,
): StaleResultGuard<TParams> {
    const committedSig = signal<TParams | null>(null);

    const committedSignature = computed<string | null>(() => {
        const c = committedSig.value;
        return c === null ? null : computeDeterministicSignature(c);
    });

    const liveSignature = computed<string>(() => computeDeterministicSignature(liveParams.value));

    const changedKeys = computed<readonly (keyof TParams & string)[]>(() => {
        const committed = committedSig.value;
        if (committed === null) {
            return Object.freeze([]);
        }
        const live = liveParams.value;
        const allKeys = Array.from(
            new Set<string>([...Object.keys(committed), ...Object.keys(live)]),
        ).sort();
        const diffs: Array<keyof TParams & string> = [];
        for (const k of allKeys) {
            if (
                computeDeterministicSignature(committed[k]) !==
                computeDeterministicSignature(live[k])
            ) {
                diffs.push(k as keyof TParams & string);
            }
        }
        return Object.freeze(diffs);
    });

    const isStale = computed<boolean>(
        () => committedSig.value !== null && changedKeys.value.length > 0,
    );
    const hasCommitted = computed<boolean>(() => committedSig.value !== null);

    return {
        committedParams: committedSig,
        committedSignature,
        liveSignature,
        changedKeys,
        isStale,
        hasCommitted,
        commit(snapshot?: TParams): void {
            const target = snapshot ?? liveParams.value;
            const cloned = JSON.parse(
                JSON.stringify(canonicalizeForSignature(target)),
            ) as TParams;
            committedSig.value = Object.freeze(cloned);
        },
        clearCommitted(): void {
            committedSig.value = null;
        },
    };
}

// ---------------------------------------------------------------------------
// 2. Default Initial Calculator Parameters (SI Base Units)
//    Matches Sampaio et al. (2013) Pt/Co ultrathin chiral PMA film (`15 pJ/m = 1.5e-11 J/m`)
// ---------------------------------------------------------------------------

export const DEFAULT_CALCULATOR_FIELDS_SI: Readonly<Record<CalculatorFieldKey, number | null>> =
    Object.freeze({
        M_s: 5.8e5,
        A_ex: 1.5e-11,
        K_u1: 8.0e5,
        D_ind: 4.0e-3,
        D_bulk: 0,
        K_s: null,
        D_s: null,
        alpha: 0.3,
        g_factor: 2.0,
        t: 0.4e-9,
        Lx: 256e-9,
        Ly: 256e-9,
        Lz: 0.4e-9,
        theta_B_deg: 0,
        phi_B_deg: 0,
        Nx: 256,
        Ny: 256,
        Nz: 1,
        dx: 1.0e-9,
        dy: 1.0e-9,
        dz: 0.4e-9,
        PBC_x: 0,
        PBC_y: 0,
        PBC_z: 0,
        B_z: 0,
        B_ext: 0.1,
        Delta_B0: 0,
        B_rf: 1.0e-3,
        f_max: 40e9,
        dt_sample: 5e-12,
        T_total: 10e-9,
        t_0: 250e-12,
        theta_SH: 0.08,
        eta_FL: 0.02,
        J: 1.0e11,
        t_FM: 0.4e-9,
        Pol: 0.5,
        xi: 0.05,
        T: 300,
        dt: 50e-15,
        callen_m: 0.85,
        m: 1,
        helicity_deg: 0,
        R_tex: 15e-9,
        topo_Nx: 64,
        topo_Ny: 64,
        topo_Lx: 100e-9,
        topo_Ly: 100e-9,
    });

const PATCHABLE_FORM_FIELD_MAP: ReadonlyArray<{
    readonly explorerKey: PartialPresetFieldKey;
    readonly fieldKeys: readonly CalculatorFieldKey[];
}> = Object.freeze([
    { explorerKey: 'M_s', fieldKeys: ['M_s'] },
    { explorerKey: 'A_ex', fieldKeys: ['A_ex'] },
    { explorerKey: 'K_u1', fieldKeys: ['K_u1'] },
    { explorerKey: 'K_s', fieldKeys: ['K_s'] },
    { explorerKey: 'D', fieldKeys: ['D_ind', 'D_bulk'] },
    { explorerKey: 'D_s', fieldKeys: ['D_s'] },
    { explorerKey: 'alpha', fieldKeys: ['alpha'] },
    { explorerKey: 'g_factor', fieldKeys: ['g_factor'] },
    { explorerKey: 'thickness_m', fieldKeys: ['t'] },
    { explorerKey: 'temperature_K', fieldKeys: ['T'] },
]);

const STORE_FIELD_TO_EXPLORER_KEY: Readonly<
    Partial<Record<CalculatorFieldKey, PartialPresetFieldKey>>
> = Object.freeze({
    M_s: 'M_s',
    A_ex: 'A_ex',
    K_u1: 'K_u1',
    K_s: 'K_s',
    D_ind: 'D',
    D_bulk: 'D',
    D_s: 'D_s',
    alpha: 'alpha',
    g_factor: 'g_factor',
    t: 'thickness_m',
    T: 'temperature_K',
});

export interface CommittedTier2Plots {
    readonly domainWall: SvgPlotDocument;
    readonly kittelFmr: SvgPlotDocument;
    readonly stonerWohlfarth: SvgPlotDocument;
    readonly callenCallen: SvgPlotDocument;
}

export type PromotionReadinessTarget = 'core-statics' | 'mx3-codegen' | 'skyrmion-solver';

export interface SolverPromotionReadiness {
    readonly ready: boolean;
    readonly missingRequiredFields: readonly string[];
    readonly invalidDraftFields: readonly CalculatorFieldKey[];
    readonly unconfirmedZeroFields: readonly ('D' | 'alpha')[];
    readonly requiresFallbackGammaConfirmation: boolean;
    readonly requiresMagnitudeSignConfirmation: boolean;
    readonly prompt: BilingualCopy | null;
}

export interface CreateCalculatorStoreOptions {
    readonly initialUnitSystem?: UnitSystemMode;
    readonly initialDmiConvention?: DmiSignConventionMode;
    readonly initialFields?: Partial<Record<CalculatorFieldKey, number | null>>;
    readonly wideViewSignal?: Signal<boolean>;
    readonly storage?: StorageLike | null;
    readonly workerOptions?: CreateSkyrmionWorkerClientOptions;
    readonly plotBuilders?: StoreSvgPlotBuilders | null;
}

const DEFAULT_BASELINE_CHECK_KEYS: readonly CalculatorFieldKey[] = Object.freeze([
    'M_s',
    'A_ex',
    'K_u1',
    'D_ind',
    'D_bulk',
    'K_s',
    'D_s',
    'alpha',
    'g_factor',
    't',
    'Nx',
    'Ny',
    'Nz',
    'dx',
    'dy',
    'dz',
    'PBC_x',
    'PBC_y',
    'PBC_z',
    'B_ext',
    'theta_B_deg',
    'phi_B_deg',
]);

export type DemagOverrideMode = 'auto' | 'thin-film' | 'aharoni-prism';
export type ActiveDmiSymmetry = 'interfacial' | 'bulk';

export interface CalculatorStore {
    // Global Modes & Conventions
    readonly unitSystem: ReadonlySignal<UnitSystemMode>;
    readonly dmiSignConvention: ReadonlySignal<DmiSignConventionMode>;
    readonly activeDmiSymmetry: ReadonlySignal<ActiveDmiSymmetry>;
    readonly wideView: Signal<boolean>;
    readonly demagMode: Signal<DemagMode>;
    readonly demagOverrideMode: ReadonlySignal<DemagOverrideMode>;
    readonly gammaMode: Signal<GammaMode>;
    readonly enableStaticBext: Signal<boolean>;
    readonly resolvedBextVector: ReadonlySignal<Vector3Tuple>;
    readonly enableSot: Signal<boolean>;
    readonly enableMtj: Signal<boolean>;
    readonly mtjLambda: Signal<number>;
    readonly mtjEpsilonPrime: Signal<number>;
    readonly mtjFixedLayerPos: Signal<'TOP' | 'BOTTOM'>;
    readonly mtjFixedLayerVec: Signal<Vector3Tuple>;
    readonly enableZhangLi: Signal<boolean>;
    readonly enableOt: Signal<boolean>;
    readonly otThetaOh: Signal<number>;
    readonly otTint: Signal<number>;
    readonly otEtaLs: Signal<number>;
    readonly otEtaFl: Signal<number>;
    readonly otPvec: Signal<Vector3Tuple>;
    readonly skyrmionPolarity: Signal<CorePolarity>;
    readonly skyrmionHelicityMode: Signal<HelicityMode>;
    readonly skyrmionEnergyPlotUnit: Signal<SkyrmionEnergyPlotUnit>;
    readonly topologyGeometryMode: Signal<TopologyGeometryMode>;
    readonly topologyPolarity: Signal<1 | -1>;
    readonly topologyWindingMode: Signal<TopologyWindingMode>;
    readonly topologyRadialWindingK: Signal<number>;
    readonly topologyInPlaneBimeron: Signal<boolean>;
    readonly topologyPeriodic: Signal<boolean>;

    // All Typed Field Controllers & Live Validation Summary
    readonly fields: Readonly<Record<CalculatorFieldKey, NumericFieldController>>;
    readonly invalidDraftFields: ReadonlySignal<readonly CalculatorFieldKey[]>;

    // Materials Explorer Multi-Hop Provenance & Promotion Guards
    readonly isDefaultBaseline: ReadonlySignal<boolean>;
    readonly singleSourcePresetId: ReadonlySignal<MaterialsExplorerPresetId | null>;
    readonly lastLoadedPreset: ReadonlySignal<MaterialsExplorerPreset | null>;
    readonly carriedOverFields: ReadonlySignal<readonly PartialPresetFieldKey[]>;
    readonly unmeasuredFields: ReadonlySignal<readonly PartialPresetFieldKey[]>;
    readonly parameterProvenance: ReadonlySignal<
        Readonly<Partial<Record<PartialPresetFieldKey, ParameterProvenance>>>
    >;
    readonly mixedStateNotice: ReadonlySignal<PartialPresetMixedStateNotice | null>;
    readonly dmiSignState: ReadonlySignal<MaterialsExplorerDmiSignConvention | null>;
    readonly confirmedZeroDmi: ReadonlySignal<boolean>;
    readonly confirmedZeroAlpha: ReadonlySignal<boolean>;
    readonly confirmedFallbackGamma: ReadonlySignal<'mumax3' | 'codata' | null>;
    readonly magnitudeSignConfirmed: ReadonlySignal<boolean>;
    readonly magnitudeSignChoice: ReadonlySignal<1 | -1>;

    // Tier-1 Live Synchronous Outputs
    readonly chiralityPreview: ReadonlySignal<ChiralityPreview>;
    readonly coreStatics: ReadonlySignal<CoreStaticOutput | null>;
    readonly meshHealth: ReadonlySignal<TransparentMeshHealth | null>;
    readonly thickFlake1DCaveat: ReadonlySignal<ThickFlake1DCaveat>;
    readonly zhangLiGFactorWarning: ReadonlySignal<ZhangLiGFactorMismatchWarning>;
    readonly sotThicknessWarning: ReadonlySignal<SotThicknessMismatchWarning>;
    readonly promotionReadiness: Readonly<{
        coreStatics: ReadonlySignal<SolverPromotionReadiness>;
        mx3Codegen: ReadonlySignal<SolverPromotionReadiness>;
        skyrmionSolver: ReadonlySignal<SolverPromotionReadiness>;
    }>;

    // Tier-2 Outputs, Stale-Result Guards & Skyrmion Web Worker Client
    readonly committedPlots: ReadonlySignal<CommittedTier2Plots | null>;
    readonly plotsStaleGuard: StaleResultGuard<Record<string, unknown>>;
    readonly committedTopology: ReadonlySignal<InteractiveTopologyResult | null>;
    readonly topologyStaleGuard: StaleResultGuard<Record<string, unknown>>;
    readonly skyrmionWorker: SkyrmionWorkerClient;
    readonly skyrmionStaleGuard: StaleResultGuard<Record<string, unknown>>;
    readonly skyrmionEnergyPlot: ReadonlySignal<SvgPlotDocument>;
    readonly skyrmionRadialPlot: ReadonlySignal<SvgPlotDocument>;

    // A/B Baseline Snapshots
    readonly snapshots: SnapshotManager;
    readonly activeSnapshotComparison: ReadonlySignal<SnapshotComparisonReport | null>;

    // Actions
    registerPlotBuilders(builders: StoreSvgPlotBuilders): void;
    setUnitSystem(mode: UnitSystemMode): void;
    toggleUnitSystem(): void;
    setDmiSignConvention(mode: DmiSignConventionMode): void;
    setActiveDmiSymmetry(channel: ActiveDmiSymmetry): void;
    setDemagOverrideMode(mode: DemagOverrideMode): void;
    resetFormToEmpty(options?: { readonly preserveMesh?: boolean }): void;
    resetToDefaultBaseline(): void;
    applyMaterialsPresetAsync(
        presetId: MaterialsExplorerPresetId,
        options?: { readonly applyRecommendedMesh?: boolean },
    ): Promise<{ readonly ok: boolean; readonly error?: string }>;
    applyMaterialsPresetCleanAsync(
        presetId: MaterialsExplorerPresetId,
        options?: { readonly applyRecommendedMesh?: boolean },
    ): Promise<{ readonly ok: boolean; readonly error?: string }>;
    confirmAssumptions(confirmations: {
        readonly assumeZeroDmi?: boolean;
        readonly assumeZeroAlpha?: boolean;
        readonly fallbackGammaMode?: 'mumax3' | 'codata' | null;
        readonly magnitudeSign?: 1 | -1 | null;
    }): void;
    applyGuidedMeshValues(
        nextMesh: {
            readonly Nx: number;
            readonly Ny: number;
            readonly Nz: number;
            readonly dx: number;
            readonly dy: number;
            readonly dz: number;
        },
        stepDisplayOptions?: SetSiValueOptions,
    ): void;
    buildMx3CodegenInput(): Mx3CodegenInput | null;
    exportMx3ScriptAsync(): Promise<ExportMx3ScriptResult | null>;
    buildSkyrmionSolverInput(): SkyrmionInputSI | null;
    commitTier2Plots(): CommittedTier2Plots | null;
    commitTier2TopologyAsync(): Promise<InteractiveTopologyResult | null>;
    commitTier2SkyrmionAsync(options?: {
        readonly radialSamplePoints?: number;
    }): Promise<SkyrmionSolveOutcome | null>;
    cancelSkyrmionSolve(): void;
    selectSkyrmionBranch(branchIndex: number): void;
    pinCurrentSnapshot(slot: SnapshotSlotId, customLabel?: string): CalculatorPinnedSnapshot;
    loadSnapshotIntoForm(snapshot: CalculatorPinnedSnapshot): void;
    loadAbParametersIntoForm(params: AbColumnParameters): void;
    clearPresetAttributionForCustomImport(): void;
    toPermalinkPayload(): PermalinkPayload;
    encodePermalink(existingSearch?: string): string;
    applyPermalinkSearch(rawSearch: string): DecodedPermalinkResult;
    hydratePermalinkAsync(rawSearch: string): Promise<DecodedPermalinkResult>;
    syncPermalinkToHistory(options?: {
        readonly historyRef?: HistoryLike | null;
        readonly locationRef?: LocationLike | null;
    }): string | null;
    dispose(): void;
}

export function createCalculatorStoreCore(
    options?: CreateCalculatorStoreOptions,
): CalculatorStore {
    const unitSystemSig = signal<UnitSystemMode>(options?.initialUnitSystem ?? 'engineering');
    const dmiConvSig = signal<DmiSignConventionMode>(
        options?.initialDmiConvention ?? 'mumax3-lifshitz',
    );
    const wideViewSig = options?.wideViewSignal ?? wideViewSignal;
    const demagMode = signal<DemagMode>('aharoni-prism');
    const demagOverrideModeSig = signal<DemagOverrideMode>('auto');
    let autoEngageDemagOnPbcEdit = false;
    const activeDmiSymmetrySig = signal<ActiveDmiSymmetry>('interfacial');
    const gammaMode = signal<GammaMode>('mumax3');
    const enableStaticBext = signal<boolean>(false);
    const enableSot = signal<boolean>(false);
    const enableMtj = signal<boolean>(false);
    const mtjLambda = signal<number>(1.5);
    const mtjEpsilonPrime = signal<number>(0);
    const mtjFixedLayerPos = signal<'TOP' | 'BOTTOM'>('TOP');
    const mtjFixedLayerVec = signal<Vector3Tuple>([0, 0, 1]);
    const enableZhangLi = signal<boolean>(false);
    const enableOt = signal<boolean>(false);
    const otThetaOh = signal<number>(0.35);
    const otTint = signal<number>(0.5);
    const otEtaLs = signal<number>(0.45);
    const otEtaFl = signal<number>(0.15);
    const otPvec = signal<Vector3Tuple>([0, -1, 0]);
    const skyrmionPolarity = signal<CorePolarity>(-1);
    const skyrmionHelicityMode = signal<HelicityMode>('neel');
    const skyrmionEnergyPlotUnit = signal<SkyrmionEnergyPlotUnit>('kBT300');
    const topologyGeometryMode = signal<TopologyGeometryMode>('polar');
    const topologyPolarity = signal<1 | -1>(-1);
    const topologyWindingMode = signal<TopologyWindingMode>('multi-pi');
    const topologyRadialWindingK = signal<number>(1);
    const topologyInPlaneBimeron = signal<boolean>(false);
    const topologyPeriodic = signal<boolean>(false);
    const plotBuildersSig = signal<StoreSvgPlotBuilders | null>(options?.plotBuilders ?? null);

    // Materials Explorer provenance signals
    const singleSourcePresetIdSig = signal<MaterialsExplorerPresetId | null>(null);
    const lastLoadedPresetSig = signal<MaterialsExplorerPreset | null>(null);
    const carriedOverFieldsSig = signal<readonly PartialPresetFieldKey[]>(Object.freeze([]));
    const unmeasuredFieldsSig = signal<readonly PartialPresetFieldKey[]>(Object.freeze([]));
    const provenanceSig = signal<
        Readonly<Partial<Record<PartialPresetFieldKey, ParameterProvenance>>>
    >(Object.freeze({}));
    const mixedNoticeSig = signal<PartialPresetMixedStateNotice | null>(null);
    const presetDmiTypeSig = signal<MaterialsExplorerDmiType | null>('interfacial');
    const presetDmiSignConvSig = signal<MaterialsExplorerDmiSignConvention | null>(null);

    // Explicit user assumption confirmations
    const confirmedZeroDmiSig = signal<boolean>(false);
    const confirmedZeroAlphaSig = signal<boolean>(false);
    const confirmedFallbackGammaSig = signal<'mumax3' | 'codata' | null>(null);
    const magnitudeSignConfirmedSig = signal<boolean>(false);
    const magnitudeSignChoiceSig = signal<1 | -1>(1);

    let suppressUserMutationTracking = false;

    const syncAutoDemagFromMeshAndPbc = (): void => {
        if (demagOverrideModeSig.value !== 'auto') {
            return;
        }
        const px = fields.PBC_x.siValue.value ?? 0;
        const py = fields.PBC_y.siValue.value ?? 0;
        const pz = fields.PBC_z.siValue.value ?? 0;
        if (px > 0 && py > 0 && pz === 0) {
            demagMode.value = 'thin-film';
            return;
        }
        const nx = fields.Nx.siValue.value;
        const ny = fields.Ny.siValue.value;
        const nz = fields.Nz.siValue.value;
        const dx = fields.dx.siValue.value;
        const dy = fields.dy.siValue.value;
        const dz = fields.dz.siValue.value;
        if (
            nx !== null &&
            ny !== null &&
            nz !== null &&
            dx !== null &&
            dy !== null &&
            dz !== null &&
            isPositiveInteger(nx) &&
            isPositiveInteger(ny) &&
            isPositiveInteger(nz) &&
            isPositiveFinite(dx) &&
            isPositiveFinite(dy) &&
            isPositiveFinite(dz)
        ) {
            const spanX = normalizeZero(nx * dx * (2 * Math.max(0, Math.trunc(px)) + 1));
            const spanY = normalizeZero(ny * dy * (2 * Math.max(0, Math.trunc(py)) + 1));
            const spanZ = normalizeZero(nz * dz * (2 * Math.max(0, Math.trunc(pz)) + 1));
            const prevSuppress = suppressUserMutationTracking;
            suppressUserMutationTracking = true;
            try {
                if (isPositiveFinite(spanX)) {
                    fields.Lx.setSiValue(spanX, { displaySignificantDigits: 5 });
                }
                if (isPositiveFinite(spanY)) {
                    fields.Ly.setSiValue(spanY, { displaySignificantDigits: 5 });
                }
                if (isPositiveFinite(spanZ)) {
                    fields.Lz.setSiValue(spanZ, { displaySignificantDigits: 5 });
                }
            } finally {
                suppressUserMutationTracking = prevSuppress;
            }
            demagMode.value = 'aharoni-prism';
        }
    };

    const syncActiveDmiSymmetryFromValues = (): void => {
        const dIndNow = fields.D_ind.siValue.value;
        const dBulkNow = fields.D_bulk.siValue.value;
        if (dIndNow !== null && dIndNow !== 0 && dBulkNow !== null && dBulkNow !== 0) {
            // Enforce single-channel DMI mutual exclusion on external/snapshot/permalink/A-B loads
            // so the hidden inactive DMI channel never remains non-zero behind the UI selector.
            const keepBulk = presetDmiTypeSig.value === 'bulk' || activeDmiSymmetrySig.value === 'bulk';
            const prevSuppress = suppressUserMutationTracking;
            suppressUserMutationTracking = true;
            try {
                if (keepBulk) {
                    fields.D_ind.setSiValue(0);
                    activeDmiSymmetrySig.value = 'bulk';
                } else {
                    fields.D_bulk.setSiValue(0);
                    activeDmiSymmetrySig.value = 'interfacial';
                }
            } finally {
                suppressUserMutationTracking = prevSuppress;
            }
        } else if (dBulkNow !== null && dBulkNow !== 0 && (dIndNow === null || dIndNow === 0)) {
            activeDmiSymmetrySig.value = 'bulk';
        } else if (dIndNow !== null && dIndNow !== 0 && (dBulkNow === null || dBulkNow === 0)) {
            activeDmiSymmetrySig.value = 'interfacial';
        } else if (presetDmiTypeSig.value === 'bulk') {
            activeDmiSymmetrySig.value = 'bulk';
        } else {
            activeDmiSymmetrySig.value = 'interfacial';
        }
    };

    const handleUserFieldMutation = (
        fieldKey: CalculatorFieldKey,
        nextSi: number | null,
        source: FieldMutationSource,
    ): void => {
        if (suppressUserMutationTracking) {
            return;
        }
        const explorerKey = STORE_FIELD_TO_EXPLORER_KEY[fieldKey];
        batch(() => {
            // Manual edit invalidates any single-source literature preset citation badge
            if (singleSourcePresetIdSig.value !== null) {
                singleSourcePresetIdSig.value = null;
            }
            if (explorerKey !== undefined) {
                if (carriedOverFieldsSig.value.includes(explorerKey)) {
                    carriedOverFieldsSig.value = Object.freeze(
                        carriedOverFieldsSig.value.filter((k) => k !== explorerKey),
                    );
                }
                if (Object.prototype.hasOwnProperty.call(provenanceSig.value, explorerKey)) {
                    const nextProv = { ...provenanceSig.value };
                    delete nextProv[explorerKey];
                    provenanceSig.value = Object.freeze(nextProv);
                }
                if (nextSi !== null && unmeasuredFieldsSig.value.includes(explorerKey)) {
                    unmeasuredFieldsSig.value = Object.freeze(
                        unmeasuredFieldsSig.value.filter((k) => k !== explorerKey),
                    );
                } else if (nextSi === null && !unmeasuredFieldsSig.value.includes(explorerKey)) {
                    const mapping = PATCHABLE_FORM_FIELD_MAP.find(
                        (m) => m.explorerKey === explorerKey,
                    );
                    if (
                        mapping &&
                        mapping.fieldKeys.every((fk) => fields[fk].siValue.value === null)
                    ) {
                        unmeasuredFieldsSig.value = Object.freeze([
                            ...unmeasuredFieldsSig.value,
                            explorerKey,
                        ]);
                    }
                }
                if (fieldKey === 'D_ind' || fieldKey === 'D_bulk') {
                    confirmedZeroDmiSig.value = false;
                    const bothUnset =
                        fields.D_ind.siValue.value === null &&
                        fields.D_bulk.siValue.value === null;
                    presetDmiSignConvSig.value = bothUnset ? null : 'signed-chirality';
                    magnitudeSignConfirmedSig.value = !bothUnset;
                }
                if (fieldKey === 'alpha') {
                    confirmedZeroAlphaSig.value = false;
                }
                if (fieldKey === 'g_factor') {
                    confirmedFallbackGammaSig.value = null;
                }
            }
            if (fieldKey === 'D_ind' && nextSi !== null && nextSi !== 0) {
                activeDmiSymmetrySig.value = 'interfacial';
                if (
                    source === 'input' &&
                    fields.D_bulk.siValue.value !== null &&
                    fields.D_bulk.siValue.value !== 0
                ) {
                    const prevSuppress = suppressUserMutationTracking;
                    suppressUserMutationTracking = true;
                    try {
                        fields.D_bulk.setSiValue(0);
                    } finally {
                        suppressUserMutationTracking = prevSuppress;
                    }
                }
            } else if (fieldKey === 'D_bulk' && nextSi !== null && nextSi !== 0) {
                activeDmiSymmetrySig.value = 'bulk';
                if (
                    source === 'input' &&
                    fields.D_ind.siValue.value !== null &&
                    fields.D_ind.siValue.value !== 0
                ) {
                    const prevSuppress = suppressUserMutationTracking;
                    suppressUserMutationTracking = true;
                    try {
                        fields.D_ind.setSiValue(0);
                    } finally {
                        suppressUserMutationTracking = prevSuppress;
                    }
                }
            }
            if (fieldKey === 'PBC_x' || fieldKey === 'PBC_y' || fieldKey === 'PBC_z') {
                if (autoEngageDemagOnPbcEdit) {
                    autoEngageDemagOnPbcEdit = false;
                    demagOverrideModeSig.value = 'auto';
                }
                syncAutoDemagFromMeshAndPbc();
            } else if (
                source === 'input' &&
                (fieldKey === 'Nx' ||
                    fieldKey === 'Ny' ||
                    fieldKey === 'Nz' ||
                    fieldKey === 'dx' ||
                    fieldKey === 'dy' ||
                    fieldKey === 'dz')
            ) {
                syncAutoDemagFromMeshAndPbc();
            }
        });
    };

    const fieldsRecord = {} as Record<CalculatorFieldKey, NumericFieldController>;
    for (const key of Object.keys(CALCULATOR_FIELD_SPECS) as CalculatorFieldKey[]) {
        let initVal =
            options?.initialFields !== undefined &&
            Object.prototype.hasOwnProperty.call(options.initialFields, key)
                ? (options.initialFields[key] ?? null)
                : DEFAULT_CALCULATOR_FIELDS_SI[key];
        if ((key === 'PBC_x' || key === 'PBC_y' || key === 'PBC_z') && initVal === null) {
            initVal = 0;
        }

        fieldsRecord[key] = createNumericFieldController({
            fieldKey: key,
            initialSiValue: initVal,
            unitSystem: unitSystemSig,
            onUserMutation: handleUserFieldMutation,
        });
    }
    const fields = Object.freeze(fieldsRecord);
    syncAutoDemagFromMeshAndPbc();
    syncActiveDmiSymmetryFromValues();

    const activeGammaConfig = computed<GammaConfig | undefined>(() => {
        const gVal = fields.g_factor.siValue.value;
        if (gammaMode.value === 'g-factor') {
            if (gVal !== null && isPositiveFinite(gVal)) {
                return { mode: 'g-factor', g: gVal };
            }
            if (confirmedFallbackGammaSig.value !== null) {
                return { mode: confirmedFallbackGammaSig.value };
            }
            return undefined;
        }
        return { mode: gammaMode.value };
    });

    const chiralityPreview = computed<ChiralityPreview>(() =>
        computeNeelChiralityPreview({
            rawD_ind: fields.D_ind.siValue.value,
            conventionMode: dmiConvSig.value,
            corePolarity: skyrmionPolarity.value,
            presetSignConvention: presetDmiSignConvSig.value,
            explicitMagnitudeSignConfirmed: magnitudeSignConfirmedSig.value,
            explicitMagnitudeSign: magnitudeSignChoiceSig.value,
        }),
    );

    const resolvedBextVector = computed<Vector3Tuple>(() => {
        const bAmp = fields.B_ext.siValue.value ?? 0;
        const thetaRad = ((fields.theta_B_deg.siValue.value ?? 0) * Math.PI) / 180;
        const phiRad = ((fields.phi_B_deg.siValue.value ?? 0) * Math.PI) / 180;
        if (!isFiniteNumber(bAmp) || bAmp === 0 || !isFiniteNumber(thetaRad) || !isFiniteNumber(phiRad)) {
            return [0, 0, 0];
        }
        const sinTheta = Math.sin(thetaRad);
        const cosTheta = Math.cos(thetaRad);
        const bx = Math.abs(sinTheta) < 1e-15 ? 0 : normalizeZero(bAmp * sinTheta * Math.cos(phiRad));
        const by = Math.abs(sinTheta) < 1e-15 ? 0 : normalizeZero(bAmp * sinTheta * Math.sin(phiRad));
        const bz = Math.abs(cosTheta) < 1e-15 ? 0 : normalizeZero(bAmp * cosTheta);
        return [bx, by, bz];
    });

    const allFieldKeys = Object.freeze(
        Object.keys(CALCULATOR_FIELD_SPECS) as CalculatorFieldKey[],
    );

    const invalidDraftFields = computed<readonly CalculatorFieldKey[]>(() => {
        const bad: CalculatorFieldKey[] = [];
        for (const k of allFieldKeys) {
            if (fields[k].validationError.value !== null) {
                bad.push(k);
            }
        }
        return Object.freeze(bad);
    });

    const isDefaultBaseline = computed<boolean>(() => {
        const expectedDemag: DemagMode =
            demagOverrideModeSig.value === 'auto' ? 'aharoni-prism' : 'thin-film';
        if (
            singleSourcePresetIdSig.value !== null ||
            lastLoadedPresetSig.value !== null ||
            demagMode.value !== expectedDemag ||
            gammaMode.value !== 'mumax3' ||
            dmiConvSig.value !== 'mumax3-lifshitz' ||
            enableStaticBext.value ||
            enableSot.value ||
            enableMtj.value ||
            enableZhangLi.value ||
            enableOt.value ||
            invalidDraftFields.value.length > 0
        ) {
            return false;
        }
        for (const k of DEFAULT_BASELINE_CHECK_KEYS) {
            if (!Object.is(fields[k].siValue.value, DEFAULT_CALCULATOR_FIELDS_SI[k])) {
                return false;
            }
        }
        return true;
    });

    const resolveEffectiveDbulk = (): number => {
        const rawDbulk = fields.D_bulk.siValue.value;
        if (rawDbulk === null || !isFiniteNumber(rawDbulk) || rawDbulk === 0) {
            return 0;
        }
        if (
            presetDmiSignConvSig.value === 'magnitude-only' &&
            magnitudeSignConfirmedSig.value
        ) {
            return normalizeZero(Math.abs(rawDbulk) * magnitudeSignChoiceSig.value);
        }
        return normalizeZero(rawDbulk);
    };

    const collectTargetInvalidDrafts = (
        keys: readonly CalculatorFieldKey[],
    ): readonly CalculatorFieldKey[] => {
        const invalid: CalculatorFieldKey[] = [];
        for (const k of keys) {
            if (fields[k].validationError.value !== null) {
                invalid.push(k);
            }
        }
        return Object.freeze(invalid);
    };

    const fieldSignatureValue = (
        k: CalculatorFieldKey,
        overrideValidValue?: unknown,
    ): unknown => {
        if (fields[k].validationError.value !== null) {
            return `__INVALID__:${fields[k].focusedDraft.value ?? ''}`;
        }
        return overrideValidValue !== undefined ? overrideValidValue : fields[k].siValue.value;
    };

    const checkPromotionFor = (target: PromotionReadinessTarget): SolverPromotionReadiness => {
        const ms = fields.M_s.siValue.value;
        const aex = fields.A_ex.siValue.value;
        const ku1 = fields.K_u1.siValue.value;
        const dInd = fields.D_ind.siValue.value;
        const dBulk = fields.D_bulk.siValue.value;
        const alpha = fields.alpha.siValue.value;
        const gFac = fields.g_factor.siValue.value;
        const tVal = fields.t.siValue.value;

        const targetFields: CalculatorFieldKey[] = ['M_s', 'A_ex', 'K_u1', 'D_ind', 'D_bulk'];
        if (target === 'core-statics') {
            targetFields.push('alpha', 't', 'theta_B_deg', 'phi_B_deg');
            if (demagMode.value === 'aharoni-prism') {
                targetFields.push('Lx', 'Ly', 'Lz');
            }
        } else if (target === 'mx3-codegen') {
            targetFields.push(
                'alpha',
                'Nx',
                'Ny',
                'Nz',
                'dx',
                'dy',
                'dz',
                'PBC_x',
                'PBC_y',
                'PBC_z',
            );
            if (enableStaticBext.value) {
                targetFields.push('B_ext', 'theta_B_deg', 'phi_B_deg');
            }
            if (gammaMode.value === 'g-factor') {
                targetFields.push('g_factor');
            }
            if (enableSot.value) {
                targetFields.push('theta_SH', 'eta_FL', 'J', 't_FM');
            }
            if (enableMtj.value) {
                if (!targetFields.includes('J')) targetFields.push('J');
                if (!targetFields.includes('t_FM')) targetFields.push('t_FM');
                targetFields.push('Pol');
            }
            if (enableZhangLi.value) {
                if (!targetFields.includes('J')) targetFields.push('J');
                if (!targetFields.includes('Pol')) targetFields.push('Pol');
                targetFields.push('xi');
            }
            if (enableOt.value) {
                if (!targetFields.includes('J')) targetFields.push('J');
                if (!targetFields.includes('t_FM')) targetFields.push('t_FM');
            }
        } else {
            targetFields.push('t', 'B_z');
        }
        const badDrafts = collectTargetInvalidDrafts(targetFields);

        const missingReq: string[] = [];
        if (ms === null || !isPositiveFinite(ms)) missingReq.push('M_s');
        if (aex === null || !isPositiveFinite(aex)) missingReq.push('A_ex');
        if (ku1 === null || !isFiniteNumber(ku1)) missingReq.push('K_u1');
        if (target === 'core-statics' && demagMode.value === 'aharoni-prism') {
            const lx = fields.Lx.siValue.value;
            const ly = fields.Ly.siValue.value;
            const lz = fields.Lz.siValue.value;
            if (lx === null || !isPositiveFinite(lx)) missingReq.push('Lx');
            if (ly === null || !isPositiveFinite(ly)) missingReq.push('Ly');
            if (lz === null || !isPositiveFinite(lz)) missingReq.push('Lz');
        }
        if (target === 'mx3-codegen') {
            if (alpha === null || !isPositiveFinite(alpha)) {
                missingReq.push('alpha (> 0)');
            }
            const nx = fields.Nx.siValue.value;
            const ny = fields.Ny.siValue.value;
            const nz = fields.Nz.siValue.value;
            const dx = fields.dx.siValue.value;
            const dy = fields.dy.siValue.value;
            const dz = fields.dz.siValue.value;
            if (nx === null || !isPositiveInteger(nx)) missingReq.push('Nx');
            if (ny === null || !isPositiveInteger(ny)) missingReq.push('Ny');
            if (nz === null || !isPositiveInteger(nz)) missingReq.push('Nz');
            if (dx === null || !isPositiveFinite(dx)) missingReq.push('dx');
            if (dy === null || !isPositiveFinite(dy)) missingReq.push('dy');
            if (dz === null || !isPositiveFinite(dz)) missingReq.push('dz');
            if (dInd !== null && dInd !== 0 && dBulk !== null && dBulk !== 0) {
                missingReq.push('exclusive D_ind or D_bulk (MuMax3 forbids both non-zero)');
            }
            if (enableSot.value) {
                const jVal = fields.J.siValue.value;
                const thetaSh = fields.theta_SH.siValue.value;
                const tFmRaw = fields.t_FM.siValue.value;
                const fallbackMeshT =
                    nz !== null && dz !== null && isPositiveInteger(nz) && isPositiveFinite(dz)
                        ? normalizeZero(nz * dz)
                        : null;
                const effTfm = tFmRaw ?? fallbackMeshT;
                if (jVal === null || !isFiniteNumber(jVal)) missingReq.push('J');
                if (thetaSh === null || !isFiniteNumber(thetaSh)) missingReq.push('theta_SH');
                if (effTfm === null || !isPositiveFinite(effTfm)) missingReq.push('t_FM');
            }
            if (enableZhangLi.value) {
                const jVal = fields.J.siValue.value;
                const polVal = fields.Pol.siValue.value;
                if ((jVal === null || !isFiniteNumber(jVal)) && !missingReq.includes('J')) {
                    missingReq.push('J');
                }
                if (polVal === null || !isFiniteNumber(polVal)) missingReq.push('Pol');
            }
            if (enableMtj.value) {
                const jVal = fields.J.siValue.value;
                const polVal = fields.Pol.siValue.value;
                const tFmRaw = fields.t_FM.siValue.value;
                const fallbackMeshT =
                    nz !== null && dz !== null && isPositiveInteger(nz) && isPositiveFinite(dz)
                        ? normalizeZero(nz * dz)
                        : null;
                const effTfm = tFmRaw ?? fallbackMeshT;
                if ((jVal === null || !isFiniteNumber(jVal)) && !missingReq.includes('J')) {
                    missingReq.push('J');
                }
                if ((polVal === null || !isFiniteNumber(polVal)) && !missingReq.includes('Pol')) {
                    missingReq.push('Pol');
                }
                if (
                    (effTfm === null || !isPositiveFinite(effTfm)) &&
                    !missingReq.includes('t_FM')
                ) {
                    missingReq.push('t_FM');
                }
                if (!isPositiveFinite(mtjLambda.value)) {
                    missingReq.push('Lambda (> 0)');
                }
            }
            if (enableOt.value) {
                const jVal = fields.J.siValue.value;
                const tFmRaw = fields.t_FM.siValue.value;
                const fallbackMeshT =
                    nz !== null && dz !== null && isPositiveInteger(nz) && isPositiveFinite(dz)
                        ? normalizeZero(nz * dz)
                        : null;
                const effTfm = tFmRaw ?? fallbackMeshT;
                if ((jVal === null || !isFiniteNumber(jVal)) && !missingReq.includes('J')) {
                    missingReq.push('J');
                }
                if (
                    (effTfm === null || !isPositiveFinite(effTfm)) &&
                    !missingReq.includes('t_FM')
                ) {
                    missingReq.push('t_FM');
                }
            }
        }
        if (target === 'skyrmion-solver' && (tVal === null || !isPositiveFinite(tVal))) {
            missingReq.push('t (> 0)');
        }

        const dIsUnmeasured = dInd === null && dBulk === null;
        const alphaIsUnmeasured = alpha === null;

        const unconfirmedZero: Array<'D' | 'alpha'> = [];
        if (dIsUnmeasured && !confirmedZeroDmiSig.value) {
            unconfirmedZero.push('D');
        }
        if (
            target === 'core-statics' &&
            alphaIsUnmeasured &&
            !confirmedZeroAlphaSig.value
        ) {
            unconfirmedZero.push('alpha');
        }

        const needsGammaFallback =
            target === 'mx3-codegen' &&
            gammaMode.value === 'g-factor' &&
            (gFac === null || !isPositiveFinite(gFac)) &&
            confirmedFallbackGammaSig.value === null;

        const hasNonZeroD =
            (dInd !== null && dInd !== 0) || (dBulk !== null && dBulk !== 0);
        const needsMagSign =
            (target === 'mx3-codegen' || target === 'skyrmion-solver') &&
            hasNonZeroD &&
            presetDmiSignConvSig.value === 'magnitude-only' &&
            !magnitudeSignConfirmedSig.value;

        const ready =
            badDrafts.length === 0 &&
            missingReq.length === 0 &&
            unconfirmedZero.length === 0 &&
            !needsGammaFallback &&
            !needsMagSign;

        if (ready) {
            return {
                ready: true,
                missingRequiredFields: Object.freeze([]),
                invalidDraftFields: Object.freeze([]),
                unconfirmedZeroFields: Object.freeze([]),
                requiresFallbackGammaConfirmation: false,
                requiresMagnitudeSignConfirmation: false,
                prompt: null,
            };
        }

        const reasonsEn: string[] = [];
        const reasonsZh: string[] = [];
        if (badDrafts.length > 0) {
            reasonsEn.push(`resolve invalid input draft(s): ${badDrafts.join(', ')}`);
            reasonsZh.push(`请先修正无效输入草稿: ${badDrafts.join(', ')}`);
        }
        if (missingReq.length > 0) {
            reasonsEn.push(`missing required parameter(s): ${missingReq.join(', ')}`);
            reasonsZh.push(`缺少必填参数: ${missingReq.join(', ')}`);
        }
        if (unconfirmedZero.length > 0) {
            reasonsEn.push(
                `unmeasured field(s) (${unconfirmedZero.join(', ')}) require explicit user confirmation before assuming 0`,
            );
            reasonsZh.push(
                `未测字段（${unconfirmedZero.join(', ')}）需用户显式确认后方可按 0 处理`,
            );
        }
        if (needsGammaFallback) {
            reasonsEn.push(
                'unmeasured g_factor requires selecting MuMax3 or CODATA gammaLL fallback',
            );
            reasonsZh.push('未测 g_factor 需显式选择 MuMax3 或 CODATA 旋磁比回退标准');
        }
        if (needsMagSign) {
            reasonsEn.push(
                'magnitude-only |D| requires explicit +|D| or -|D| chirality sign confirmation',
            );
            reasonsZh.push('仅含幅值的 |D| 需显式确认 +|D| 或 -|D| 手性正负号');
        }

        return {
            ready: false,
            missingRequiredFields: Object.freeze(missingReq),
            invalidDraftFields: badDrafts,
            unconfirmedZeroFields: Object.freeze(unconfirmedZero),
            requiresFallbackGammaConfirmation: needsGammaFallback,
            requiresMagnitudeSignConfirmation: needsMagSign,
            prompt: biCopy(reasonsEn.join('; ') + '.', reasonsZh.join('；') + '。'),
        };
    };

    const readinessCore = computed(() => checkPromotionFor('core-statics'));
    const readinessMx3 = computed(() => checkPromotionFor('mx3-codegen'));
    const readinessSkyrmion = computed(() => checkPromotionFor('skyrmion-solver'));

    const resolvedCoreStaticInput = computed<CoreStaticInput | null>(() => {
        if (!readinessCore.value.ready) {
            return null;
        }
        const ms = fields.M_s.siValue.value!;
        const aex = fields.A_ex.siValue.value!;
        const ku1 = fields.K_u1.siValue.value!;
        const rawDind = fields.D_ind.siValue.value;
        const magSignOverride =
            presetDmiSignConvSig.value === 'magnitude-only' && magnitudeSignConfirmedSig.value
                ? magnitudeSignChoiceSig.value
                : undefined;
        const dInd =
            rawDind !== null
                ? resolveMuMax3Dind(rawDind, dmiConvSig.value, magSignOverride)
                : 0;
        const dBulk = resolveEffectiveDbulk();
        const alpha = fields.alpha.siValue.value ?? 0;
        const tVal = fields.t.siValue.value;
        const thetaDeg = fields.theta_B_deg.siValue.value ?? 0;
        const dMode = demagMode.value;

        const input: CoreStaticInput = {
            M_s: ms,
            A_ex: aex,
            K_u1: ku1,
            D_ind: dInd,
            D_bulk: dBulk,
            alpha,
            demagMode: dMode,
            theta_B_deg: thetaDeg,
        };
        if (tVal !== null && isPositiveFinite(tVal)) {
            input.t = tVal;
        }
        if (dMode === 'aharoni-prism') {
            const lx = fields.Lx.siValue.value;
            const ly = fields.Ly.siValue.value;
            const lz = fields.Lz.siValue.value;
            if (
                lx !== null &&
                ly !== null &&
                lz !== null &&
                isPositiveFinite(lx) &&
                isPositiveFinite(ly) &&
                isPositiveFinite(lz)
            ) {
                input.dimensions = { Lx: lx, Ly: ly, Lz: lz };
            }
        }
        return input;
    });

    const coreStatics = computed<CoreStaticOutput | null>(() => {
        const inp = resolvedCoreStaticInput.value;
        if (inp === null) {
            return null;
        }
        return computeCoreStatics(inp);
    });

    const meshHealth = computed<TransparentMeshHealth | null>(() => {
        const statics = coreStatics.value;
        const nx = fields.Nx.siValue.value;
        const ny = fields.Ny.siValue.value;
        const nz = fields.Nz.siValue.value;
        const dx = fields.dx.siValue.value;
        const dy = fields.dy.siValue.value;
        const dz = fields.dz.siValue.value;
        if (
            statics === null ||
            !statics.valid ||
            nx === null ||
            ny === null ||
            nz === null ||
            dx === null ||
            dy === null ||
            dz === null
        ) {
            return null;
        }
        return evaluateTransparentMeshHealth({
            Nx: nx,
            Ny: ny,
            Nz: nz,
            dx,
            dy,
            dz,
            PBC_x: fields.PBC_x.siValue.value ?? 0,
            PBC_y: fields.PBC_y.siValue.value ?? 0,
            PBC_z: fields.PBC_z.siValue.value ?? 0,
            statics,
        });
    });

    const thickFlake1DCaveat = computed<ThickFlake1DCaveat>(() =>
        evaluateThickFlake1DCaveat(coreStatics.value, fields.t.siValue.value),
    );

    const zhangLiGFactorWarning = computed<ZhangLiGFactorMismatchWarning>(() =>
        evaluateZhangLiGFactorMismatch({
            enableZhangLi: enableZhangLi.value,
            ...(activeGammaConfig.value !== undefined ? { gamma: activeGammaConfig.value } : {}),
            explicitG: gammaMode.value === 'g-factor' ? fields.g_factor.siValue.value : null,
            Pol: fields.Pol.siValue.value,
        }),
    );

    const sotThicknessWarning = computed<SotThicknessMismatchWarning>(() =>
        evaluateSotThicknessMismatch({
            enableSot: enableSot.value,
            t_FM: fields.t_FM.siValue.value,
            Nz: fields.Nz.siValue.value,
            dz: fields.dz.siValue.value,
        }),
    );

    // -----------------------------------------------------------------------
    // Tier-2 Live Parameter Signatures & Stale-Result Guards
    // -----------------------------------------------------------------------

    const livePlotsParamTuple = computed<Record<string, unknown>>(() => {
        const isPrism = demagMode.value === 'aharoni-prism';
        const isFallbackGamma =
            gammaMode.value === 'g-factor' && fields.g_factor.siValue.value === null;
        return {
            M_s: fieldSignatureValue('M_s'),
            A_ex: fieldSignatureValue('A_ex'),
            K_u1: fieldSignatureValue('K_u1'),
            D_ind: fieldSignatureValue('D_ind', chiralityPreview.value.effectiveMuMax3Dind),
            D_bulk: fieldSignatureValue('D_bulk', resolveEffectiveDbulk()),
            dx: fieldSignatureValue('dx'),
            B_ext: fieldSignatureValue('B_ext'),
            theta_B_deg: fieldSignatureValue('theta_B_deg'),
            callen_m: fieldSignatureValue('callen_m'),
            demagMode: demagMode.value,
            Lx: isPrism ? fieldSignatureValue('Lx') : null,
            Ly: isPrism ? fieldSignatureValue('Ly') : null,
            Lz: isPrism ? fieldSignatureValue('Lz') : null,
            gammaMode: gammaMode.value,
            g_factor: gammaMode.value === 'g-factor' ? fieldSignatureValue('g_factor') : null,
            fallbackGamma: isFallbackGamma ? confirmedFallbackGammaSig.value : null,
        };
    });

    const liveTopologyParamTuple = computed<Record<string, unknown>>(() => ({
        geometryMode: topologyGeometryMode.value,
        polarity: topologyPolarity.value,
        m: fieldSignatureValue('m'),
        helicity_deg: fieldSignatureValue('helicity_deg'),
        R_tex: fieldSignatureValue('R_tex'),
        windingMode: topologyWindingMode.value,
        radialWindingK: topologyRadialWindingK.value,
        inPlaneBimeron: topologyInPlaneBimeron.value,
        topo_Nx: fieldSignatureValue('topo_Nx'),
        topo_Ny: fieldSignatureValue('topo_Ny'),
        topo_Lx: fieldSignatureValue('topo_Lx'),
        topo_Ly: fieldSignatureValue('topo_Ly'),
        periodic: topologyPeriodic.value,
    }));

    const liveSkyrmionParamTuple = computed<Record<string, unknown>>(() => ({
        M_s: fieldSignatureValue('M_s'),
        A_ex: fieldSignatureValue('A_ex'),
        K_u1: fieldSignatureValue('K_u1'),
        t: fieldSignatureValue('t'),
        D_ind: fieldSignatureValue('D_ind', chiralityPreview.value.effectiveMuMax3Dind),
        D_bulk: fieldSignatureValue('D_bulk', resolveEffectiveDbulk()),
        B_z: fieldSignatureValue('B_z'),
        polarity: skyrmionPolarity.value,
        helicityMode: skyrmionHelicityMode.value,
    }));

    const plotsStaleGuard = createStaleResultGuard(livePlotsParamTuple);
    const topologyStaleGuard = createStaleResultGuard(liveTopologyParamTuple);
    const skyrmionStaleGuard = createStaleResultGuard(liveSkyrmionParamTuple);

    const committedPlotsSig = signal<CommittedTier2Plots | null>(null);
    const committedTopologySig = signal<InteractiveTopologyResult | null>(null);
    const skyrmionWorker = createSkyrmionWorkerClient(options?.workerOptions);

    const skyrmionEnergyPlot = computed<SvgPlotDocument>(() => {
        const pb = plotBuildersSig.value;
        if (!pb) {
            return PENDING_SKYRMION_ENERGY_PLOT;
        }
        return pb.buildSkyrmionEnergyPlot({
            solverResult: skyrmionWorker.result.value,
            selectedBranchIndex: skyrmionWorker.selectedBranchIndex.value,
            energyUnit: skyrmionEnergyPlotUnit.value,
        });
    });

    const skyrmionRadialPlot = computed<SvgPlotDocument>(() => {
        const pb = plotBuildersSig.value;
        if (!pb) {
            return PENDING_SKYRMION_RADIAL_PLOT;
        }
        const activeBranch = skyrmionWorker.activeBranch.value;
        return pb.buildSkyrmionRadialProfilePlot({
            profile: skyrmionWorker.activeRadialProfile.value,
            R_Sk_m: activeBranch?.R_Sk ?? null,
            ...(activeBranch ? { branchLabel: activeBranch.branchKind } : {}),
        });
    });

    // -----------------------------------------------------------------------
    // A/B Baseline Snapshots
    // -----------------------------------------------------------------------

    const snapshots = createSnapshotManager({
        ...(options?.storage !== undefined ? { storage: options.storage } : {}),
    });

    const collectRawFormFields = (): Record<CalculatorFieldKey, number | null> => {
        const out = {} as Record<CalculatorFieldKey, number | null>;
        for (const k of Object.keys(fields) as CalculatorFieldKey[]) {
            out[k] = fields[k].siValue.value;
        }
        return out;
    };

    const collectSnapshotFields = (): Record<CalculatorFieldKey, number | null> => {
        const out = collectRawFormFields();
        // Normalize `D_ind` to canonical MuMax3 Lifshitz `Dind` when measured (`!== null`) so snapshots stay invariant across `mumax3-lifshitz` / `bls-cycloid` UI toggles, while preserving unmeasured `null` unless explicitly zero-confirmed.
        if (out.D_ind !== null) {
            out.D_ind = chiralityPreview.value.effectiveMuMax3Dind;
            if (out.D_bulk === null) {
                out.D_bulk = 0;
            }
        } else if (confirmedZeroDmiSig.value && out.D_bulk === null) {
            out.D_ind = 0;
            out.D_bulk = 0;
        }
        return out;
    };

    const collectSnapshotOutputs = (): Record<string, QuantityResult> => {
        const s = coreStatics.value;
        const mh = meshHealth.value;
        const out: Record<string, QuantityResult> = {};
        if (s) {
            out.K_d = s.K_d;
            out.K_eff = s.K_eff;
            out.Q = s.Q;
            out.l_ex = s.l_ex;
            out.Delta_0 = s.Delta_0;
            out.Delta_eff = s.Delta_eff;
            out.delta_DW = s.delta_DW;
            out.sigma_0 = s.sigma_0;
            out.sigma_DW = s.sigma_DW;
            out.D_c = s.D_c;
            out.kappa = s.kappa;
            out.l_c = s.l_c;
            out.xi_DMI = s.xi_DMI;
            out.L_D = s.L_D;
            out.B_s = s.B_s;
            out.B_K = s.B_K;
            out.B_Keff = s.B_Keff;
            out.B_DMI = s.B_DMI;
            out.B_sw = s.B_sw;
        }
        if (mh) {
            out.l_min = mh.raw.l_min;
            out.lateralResolutionRatio = mh.lateralResolutionRatio;
            out.activeResolutionRatio = mh.activeResolutionRatio;
            out.dtheta_max_deg = mh.raw.dtheta_max_deg;
            out.vramEstimateMB = mh.raw.vramEstimateMB;
        }
        return out;
    };

    const activeSnapshotComparison = computed<SnapshotComparisonReport | null>(() => {
        const baseline = snapshots.activeBaseline.value;
        if (baseline === null) {
            return null;
        }
        return computeSnapshotComparison(baseline, {
            inputs: collectSnapshotFields(),
            outputs: collectSnapshotOutputs(),
        });
    });

    // -----------------------------------------------------------------------
    // Materials Explorer Multi-Hop Patch & State Helpers
    // -----------------------------------------------------------------------

    const extractCurrentExplorerState = (): MaterialsExplorerParameters & {
        D_ind: number | null;
        D_bulk: number | null;
        t: number | null;
    } => {
        const dInd = fields.D_ind.siValue.value;
        const dBulk = fields.D_bulk.siValue.value;
        const hasD = dInd !== null || dBulk !== null;
        const resolvedD = !hasD
            ? null
            : presetDmiTypeSig.value === 'bulk'
              ? (dBulk ?? 0)
              : (dInd ?? dBulk ?? 0);

        return {
            M_s: fields.M_s.siValue.value,
            A_ex: fields.A_ex.siValue.value,
            K_u1: fields.K_u1.siValue.value,
            K_s: fields.K_s.siValue.value,
            D: resolvedD,
            D_ind: dInd,
            D_bulk: dBulk,
            D_type: hasD ? presetDmiTypeSig.value : null,
            D_sign_convention: hasD ? presetDmiSignConvSig.value : null,
            D_s: fields.D_s.siValue.value,
            alpha: fields.alpha.siValue.value,
            g_factor: fields.g_factor.siValue.value,
            thickness_m: fields.t.siValue.value,
            t: fields.t.siValue.value,
            temperature_K: fields.T.siValue.value,
        };
    };

    function resetFormToEmpty(resetOpts?: { readonly preserveMesh?: boolean }): void {
        suppressUserMutationTracking = true;
        try {
            batch(() => {
                for (const mapping of PATCHABLE_FORM_FIELD_MAP) {
                    for (const fk of mapping.fieldKeys) {
                        fields[fk].setSiValue(null);
                    }
                }
                fields.t_FM.setSiValue(null);
                if (!resetOpts?.preserveMesh) {
                    fields.Nx.setSiValue(DEFAULT_CALCULATOR_FIELDS_SI.Nx);
                    fields.Ny.setSiValue(DEFAULT_CALCULATOR_FIELDS_SI.Ny);
                    fields.Nz.setSiValue(DEFAULT_CALCULATOR_FIELDS_SI.Nz);
                    fields.dx.setSiValue(DEFAULT_CALCULATOR_FIELDS_SI.dx);
                    fields.dy.setSiValue(DEFAULT_CALCULATOR_FIELDS_SI.dy);
                    fields.dz.setSiValue(DEFAULT_CALCULATOR_FIELDS_SI.dz);
                    fields.Lx.setSiValue(DEFAULT_CALCULATOR_FIELDS_SI.Lx);
                    fields.Ly.setSiValue(DEFAULT_CALCULATOR_FIELDS_SI.Ly);
                    fields.Lz.setSiValue(DEFAULT_CALCULATOR_FIELDS_SI.Lz);
                    fields.PBC_x.setSiValue(0);
                    fields.PBC_y.setSiValue(0);
                    fields.PBC_z.setSiValue(0);
                }
                demagOverrideModeSig.value = 'auto';
                autoEngageDemagOnPbcEdit = false;
                syncAutoDemagFromMeshAndPbc();
                gammaMode.value = 'mumax3';
                enableStaticBext.value = false;
                activeDmiSymmetrySig.value = 'interfacial';
                singleSourcePresetIdSig.value = null;
                lastLoadedPresetSig.value = null;
                carriedOverFieldsSig.value = Object.freeze([]);
                unmeasuredFieldsSig.value = Object.freeze(
                    PATCHABLE_FORM_FIELD_MAP.map((m) => m.explorerKey),
                );
                provenanceSig.value = Object.freeze({});
                mixedNoticeSig.value = null;
                presetDmiTypeSig.value = null;
                presetDmiSignConvSig.value = null;
                confirmedZeroDmiSig.value = false;
                confirmedZeroAlphaSig.value = false;
                confirmedFallbackGammaSig.value = null;
                magnitudeSignConfirmedSig.value = false;
                magnitudeSignChoiceSig.value = 1;
            });
        } finally {
            suppressUserMutationTracking = false;
        }
    }

    function resetToDefaultBaseline(): void {
        suppressUserMutationTracking = true;
        try {
            batch(() => {
                for (const key of Object.keys(DEFAULT_CALCULATOR_FIELDS_SI) as CalculatorFieldKey[]) {
                    fields[key].setSiValue(DEFAULT_CALCULATOR_FIELDS_SI[key]);
                }
                demagOverrideModeSig.value = 'auto';
                autoEngageDemagOnPbcEdit = false;
                syncAutoDemagFromMeshAndPbc();
                gammaMode.value = 'mumax3';
                enableStaticBext.value = false;
                enableSot.value = false;
                enableMtj.value = false;
                enableZhangLi.value = false;
                enableOt.value = false;
                topologyGeometryMode.value = 'polar';
                dmiConvSig.value = 'mumax3-lifshitz';
                activeDmiSymmetrySig.value = 'interfacial';
                singleSourcePresetIdSig.value = null;
                lastLoadedPresetSig.value = null;
                carriedOverFieldsSig.value = Object.freeze([]);
                unmeasuredFieldsSig.value = Object.freeze(['K_s', 'D_s']);
                provenanceSig.value = Object.freeze({});
                mixedNoticeSig.value = null;
                presetDmiTypeSig.value = 'interfacial';
                presetDmiSignConvSig.value = 'signed-chirality';
                confirmedZeroDmiSig.value = false;
                confirmedZeroAlphaSig.value = false;
                confirmedFallbackGammaSig.value = null;
                magnitudeSignConfirmedSig.value = true;
                magnitudeSignChoiceSig.value = 1;
            });
        } finally {
            suppressUserMutationTracking = false;
        }
    }

    async function applyMaterialsPresetAsync(
        presetId: MaterialsExplorerPresetId,
        applyOptions?: { readonly applyRecommendedMesh?: boolean },
    ): Promise<{ readonly ok: boolean; readonly error?: string }> {
        const currentState = extractCurrentExplorerState();
        const featuredMod = await loadFeaturedMaterialsExplorerModule();
        const featuredCandidate = featuredMod.getFeaturedMaterialsExplorerPreset(presetId);

        let preset: MaterialsExplorerPreset | undefined;
        let patchRes: Awaited<ReturnType<typeof buildMaterialsPresetPatchAsync>>;

        if (featuredCandidate !== null) {
            preset = featuredCandidate;
            patchRes = featuredMod.buildFeaturedPresetPatch(featuredCandidate, { currentState });
        } else {
            const mod = await loadMaterialsExplorerModule();
            preset = mod.getMaterialsExplorerPreset(presetId);
            if (!preset) {
                return {
                    ok: false,
                    error: `Unknown Materials Explorer preset: ${String(presetId)}`,
                };
            }
            patchRes = await buildMaterialsPresetPatchAsync(preset, { currentState });
        }

        if (!patchRes.ok) {
            return { ok: false, error: patchRes.error };
        }

        suppressUserMutationTracking = true;
        try {
            batch(() => {
                const p = patchRes.patch;
                if (p.M_s !== undefined) fields.M_s.setSiValue(p.M_s);
                if (p.A_ex !== undefined) fields.A_ex.setSiValue(p.A_ex);
                if (p.K_u1 !== undefined) fields.K_u1.setSiValue(p.K_u1);
                if (p.K_s !== undefined) fields.K_s.setSiValue(p.K_s);
                if (p.D !== undefined) {
                    fields.D_ind.setSiValue(p.D_ind ?? 0);
                    fields.D_bulk.setSiValue(p.D_bulk ?? 0);
                    presetDmiTypeSig.value = p.D_type ?? null;
                    presetDmiSignConvSig.value = p.D_sign_convention ?? null;
                    activeDmiSymmetrySig.value = p.D_type === 'bulk' ? 'bulk' : 'interfacial';
                }
                if (p.D_s !== undefined) fields.D_s.setSiValue(p.D_s);
                if (p.alpha !== undefined) fields.alpha.setSiValue(p.alpha);
                if (p.g_factor !== undefined) {
                    fields.g_factor.setSiValue(p.g_factor);
                    gammaMode.value = 'g-factor';
                }
                if (p.thickness_m !== undefined) {
                    fields.t.setSiValue(p.thickness_m);
                    fields.t_FM.setSiValue(p.thickness_m);
                }
                if (p.temperature_K !== undefined) {
                    fields.T.setSiValue(p.temperature_K);
                }

                // Multi-hop carried-over highlight accumulation:
                // 1) Any field measured in `preset` (`appliedFields`) is freshly overwritten and no longer carried over.
                // 2) Any field newly flagged in `highlightCarriedOverFields` joins the carried-over highlight set.
                const appliedSet = new Set<PartialPresetFieldKey>(patchRes.appliedFields);
                const nextCarried = new Set<PartialPresetFieldKey>();
                for (const prevKey of carriedOverFieldsSig.value) {
                    if (!appliedSet.has(prevKey)) {
                        nextCarried.add(prevKey);
                    }
                }
                for (const newKey of patchRes.mixedStateWarning.highlightCarriedOverFields) {
                    nextCarried.add(newKey);
                }
                const accumulatedCarried = Object.freeze(Array.from(nextCarried));
                carriedOverFieldsSig.value = accumulatedCarried;

                if (applyOptions?.applyRecommendedMesh !== false) {
                    if (preset.recommendedMesh !== null) {
                        const rm = preset.recommendedMesh;
                        fields.Nx.setSiValue(rm.Nx);
                        fields.Ny.setSiValue(rm.Ny);
                        fields.Nz.setSiValue(rm.Nz);
                        fields.dx.setSiValue(rm.dx);
                        fields.dy.setSiValue(rm.dy);
                        fields.dz.setSiValue(rm.dz);
                        fields.PBC_x.setSiValue(rm.PBC_x ?? 0);
                        fields.PBC_y.setSiValue(rm.PBC_y ?? 0);
                        fields.PBC_z.setSiValue(rm.PBC_z ?? 0);
                        const boxLx = normalizeZero(rm.Nx * rm.dx);
                        const boxLy = normalizeZero(rm.Ny * rm.dy);
                        const boxLz = normalizeZero(rm.Nz * rm.dz);
                        if (isPositiveFinite(boxLx)) fields.Lx.setSiValue(boxLx);
                        if (isPositiveFinite(boxLy)) fields.Ly.setSiValue(boxLy);
                        if (isPositiveFinite(boxLz)) fields.Lz.setSiValue(boxLz);
                        if (p.thickness_m === undefined && fields.t_FM.siValue.value === null) {
                            fields.t_FM.setSiValue(boxLz);
                        }
                    } else if (
                        accumulatedCarried.length === 0 &&
                        p.thickness_m !== undefined &&
                        isPositiveFinite(p.thickness_m)
                    ) {
                        // Clean partial preset with measured film/flake thickness: sync single-layer 2D slab dz & Lz
                        // so no stale dz/Nz from a prior preset remains inconsistent with t.
                        fields.Nz.setSiValue(1);
                        fields.dz.setSiValue(p.thickness_m);
                        fields.Lz.setSiValue(p.thickness_m);
                        fields.PBC_x.setSiValue(0);
                        fields.PBC_y.setSiValue(0);
                        fields.PBC_z.setSiValue(0);
                        const curNx = fields.Nx.siValue.value ?? 256;
                        const curNy = fields.Ny.siValue.value ?? 256;
                        const curDx = fields.dx.siValue.value ?? 1.0e-9;
                        const curDy = fields.dy.siValue.value ?? 1.0e-9;
                        const boxLx = normalizeZero(curNx * curDx);
                        const boxLy = normalizeZero(curNy * curDy);
                        if (isPositiveFinite(boxLx)) fields.Lx.setSiValue(boxLx);
                        if (isPositiveFinite(boxLy)) fields.Ly.setSiValue(boxLy);
                    }
                    syncAutoDemagFromMeshAndPbc();
                } else {
                    syncAutoDemagFromMeshAndPbc();
                }

                // Track genuinely unset (`null`) unmeasured fields currently in form
                const nextUnmeasured = patchRes.unmeasuredFields.filter(
                    (uk) => !nextCarried.has(uk),
                );
                unmeasuredFieldsSig.value = Object.freeze(nextUnmeasured);

                // Merge provenance map: freshly applied & unmeasured-null fields take preset provenance
                const nextProv: Partial<Record<PartialPresetFieldKey, ParameterProvenance>> = {
                    ...provenanceSig.value,
                };
                for (const k of [
                    'M_s',
                    'A_ex',
                    'K_u1',
                    'K_s',
                    'D',
                    'D_s',
                    'alpha',
                    'g_factor',
                ] as const) {
                    if (appliedSet.has(k) || !nextCarried.has(k)) {
                        nextProv[k] = preset.provenance[k];
                    }
                }
                provenanceSig.value = Object.freeze(nextProv);

                const shouldClearBadge =
                    patchRes.mixedStateWarning.clearSingleSourceBadge ||
                    accumulatedCarried.length > 0;
                singleSourcePresetIdSig.value = shouldClearBadge ? null : preset.id;
                lastLoadedPresetSig.value = preset;
                mixedNoticeSig.value = patchRes.mixedStateWarning;

                // Reset explicit confirmation gates whenever unmeasured or magnitude-only fields enter
                confirmedZeroDmiSig.value = false;
                confirmedZeroAlphaSig.value = false;
                confirmedFallbackGammaSig.value = null;
                magnitudeSignConfirmedSig.value =
                    presetDmiSignConvSig.value !== 'magnitude-only';
                magnitudeSignChoiceSig.value = 1;
            });
        } finally {
            suppressUserMutationTracking = false;
        }

        return { ok: true };
    }

    async function applyMaterialsPresetCleanAsync(
        presetId: MaterialsExplorerPresetId,
        applyOptions?: { readonly applyRecommendedMesh?: boolean },
    ): Promise<{ readonly ok: boolean; readonly error?: string }> {
        resetFormToEmpty({
            preserveMesh: applyOptions?.applyRecommendedMesh === false,
        });
        return applyMaterialsPresetAsync(presetId, applyOptions);
    }

    function buildMx3CodegenInput(): Mx3CodegenInput | null {
        if (!readinessMx3.value.ready) {
            return null;
        }
        const ms = fields.M_s.siValue.value!;
        const aex = fields.A_ex.siValue.value!;
        const ku1 = fields.K_u1.siValue.value!;
        const alpha = fields.alpha.siValue.value!;
        const nx = fields.Nx.siValue.value!;
        const ny = fields.Ny.siValue.value!;
        const nz = fields.Nz.siValue.value!;
        const dx = fields.dx.siValue.value!;
        const dy = fields.dy.siValue.value!;
        const dz = fields.dz.siValue.value!;
        const pbcX = fields.PBC_x.siValue.value ?? 0;
        const pbcY = fields.PBC_y.siValue.value ?? 0;
        const pbcZ = fields.PBC_z.siValue.value ?? 0;

        const dInd = chiralityPreview.value.effectiveMuMax3Dind;
        const dBulk = resolveEffectiveDbulk();
        const gammaCfg = activeGammaConfig.value;
        const bVec = enableStaticBext.value ? resolvedBextVector.value : null;

        const codegenInput: Mx3CodegenInput = {
            grid: {
                Nx: nx,
                Ny: ny,
                Nz: nz,
                dx,
                dy,
                dz,
                ...(pbcX > 0 ? { PBC_x: pbcX } : {}),
                ...(pbcY > 0 ? { PBC_y: pbcY } : {}),
                ...(pbcZ > 0 ? { PBC_z: pbcZ } : {}),
            },
            material: {
                M_s: ms,
                A_ex: aex,
                K_u1: ku1,
                ...(dInd !== 0 ? { D_ind: dInd } : {}),
                ...(dBulk !== 0 ? { D_bulk: dBulk } : {}),
                alpha,
                ...(gammaCfg !== undefined ? { gamma: gammaCfg } : {}),
                ...(bVec !== null && (bVec[0] !== 0 || bVec[1] !== 0 || bVec[2] !== 0)
                    ? { B_ext: bVec }
                    : {}),
            },
        };

        if (enableSot.value) {
            const jVal = fields.J.siValue.value;
            const thetaSh = fields.theta_SH.siValue.value;
            const tFm = fields.t_FM.siValue.value ?? normalizeZero(nz * dz);
            if (jVal !== null && thetaSh !== null && isPositiveFinite(tFm)) {
                codegenInput.sot = {
                    mode:
                        enableZhangLi.value || enableMtj.value || enableOt.value
                            ? 'custom-field'
                            : 'slonczewski',
                    J: jVal,
                    theta_SH: thetaSh,
                    ...(fields.eta_FL.siValue.value !== null
                        ? { eta_FL: fields.eta_FL.siValue.value }
                        : {}),
                    t_FM: tFm,
                };
            }
        }

        if (enableMtj.value) {
            const jVal = fields.J.siValue.value;
            const polVal = fields.Pol.siValue.value;
            const tFm = fields.t_FM.siValue.value ?? normalizeZero(nz * dz);
            if (
                jVal !== null &&
                polVal !== null &&
                isPositiveFinite(tFm) &&
                isPositiveFinite(mtjLambda.value)
            ) {
                codegenInput.mtj = {
                    J_z: jVal,
                    Pol: polVal,
                    Lambda: mtjLambda.value,
                    EpsilonPrime: mtjEpsilonPrime.value,
                    t_FM: tFm,
                    p_vec: mtjFixedLayerVec.value,
                    fixedLayerPosition: mtjFixedLayerPos.value,
                };
            }
        }

        if (enableOt.value) {
            const jVal = fields.J.siValue.value;
            const tFm = fields.t_FM.siValue.value ?? normalizeZero(nz * dz);
            if (jVal !== null && isPositiveFinite(tFm)) {
                codegenInput.ot = {
                    J: jVal,
                    theta_OH: otThetaOh.value,
                    T_int: otTint.value,
                    eta_LS: otEtaLs.value,
                    eta_FL_OT: otEtaFl.value,
                    t_FM: tFm,
                    p_vec: otPvec.value,
                };
            }
        }

        if (enableZhangLi.value) {
            const jVal = fields.J.siValue.value;
            const polVal = fields.Pol.siValue.value;
            if (jVal !== null && polVal !== null) {
                codegenInput.zhangLi = {
                    J_vec: [jVal, 0, 0],
                    Pol: polVal,
                    ...(fields.xi.siValue.value !== null ? { xi: fields.xi.siValue.value } : {}),
                };
            }
        }

        return codegenInput;
    }

    async function exportMx3ScriptAsync(): Promise<ExportMx3ScriptResult | null> {
        const baseInput = buildMx3CodegenInput();
        if (baseInput === null) {
            return null;
        }
        const rawDind = fields.D_ind.siValue.value;
        const rawDbulk = fields.D_bulk.siValue.value;
        const magSignOverride =
            presetDmiSignConvSig.value === 'magnitude-only' && magnitudeSignConfirmedSig.value
                ? magnitudeSignChoiceSig.value
                : undefined;

        const assumed: string[] = [];
        if (rawDind === null && rawDbulk === null && confirmedZeroDmiSig.value) {
            assumed.push('D=0');
        }
        if (
            gammaMode.value === 'g-factor' &&
            (fields.g_factor.siValue.value === null ||
                !isPositiveFinite(fields.g_factor.siValue.value)) &&
            confirmedFallbackGammaSig.value !== null
        ) {
            assumed.push(`gamma=${confirmedFallbackGammaSig.value}`);
        }
        if (
            magSignOverride !== undefined &&
            ((rawDind !== null && rawDind !== 0) || (rawDbulk !== null && rawDbulk !== 0))
        ) {
            assumed.push(`D_sign=${magSignOverride === 1 ? '+|D|' : '-|D|'}`);
        }

        const rawMaterialInput: Mx3CodegenInput = {
            ...baseInput,
            material: {
                ...baseInput.material,
                ...(rawDind !== null && rawDind !== 0 ? { D_ind: rawDind } : {}),
                ...(rawDbulk !== null && rawDbulk !== 0 ? { D_bulk: rawDbulk } : {}),
            },
        };

        return formatMx3ExportAsync({
            codegenInput: rawMaterialInput,
            dmiConvention: dmiConvSig.value,
            ...(magSignOverride !== undefined
                ? { explicitMagnitudeSignOverride: magSignOverride }
                : {}),
            presetId: singleSourcePresetIdSig.value,
            presetCitation:
                singleSourcePresetIdSig.value !== null
                    ? (lastLoadedPresetSig.value?.citation.shortCitation ?? null)
                    : null,
            ...(assumed.length > 0 ? { assumedDefaults: assumed } : {}),
        });
    }

    function buildSkyrmionSolverInput(): SkyrmionInputSI | null {
        if (!readinessSkyrmion.value.ready) {
            return null;
        }
        const ms = fields.M_s.siValue.value!;
        const aex = fields.A_ex.siValue.value!;
        const ku1 = fields.K_u1.siValue.value!;
        const tVal = fields.t.siValue.value!;
        const dInd = chiralityPreview.value.effectiveMuMax3Dind;
        const dBulk = resolveEffectiveDbulk();
        const bz = fields.B_z.siValue.value ?? 0;

        return {
            A: aex,
            K_u: ku1,
            M_s: ms,
            t: tVal,
            D_ind: dInd,
            D_bulk: dBulk,
            B_z: bz,
            polarity: skyrmionPolarity.value,
            helicityMode: skyrmionHelicityMode.value,
        };
    }

    return {
        unitSystem: unitSystemSig,
        dmiSignConvention: dmiConvSig,
        activeDmiSymmetry: activeDmiSymmetrySig,
        wideView: wideViewSig,
        demagMode,
        demagOverrideMode: demagOverrideModeSig,
        gammaMode,
        enableStaticBext,
        resolvedBextVector,
        enableSot,
        enableMtj,
        mtjLambda,
        mtjEpsilonPrime,
        mtjFixedLayerPos,
        mtjFixedLayerVec,
        enableZhangLi,
        enableOt,
        otThetaOh,
        otTint,
        otEtaLs,
        otEtaFl,
        otPvec,
        skyrmionPolarity,
        skyrmionHelicityMode,
        skyrmionEnergyPlotUnit,
        topologyGeometryMode,
        topologyPolarity,
        topologyWindingMode,
        topologyRadialWindingK,
        topologyInPlaneBimeron,
        topologyPeriodic,
        fields,
        invalidDraftFields,

        isDefaultBaseline,
        singleSourcePresetId: singleSourcePresetIdSig,
        lastLoadedPreset: lastLoadedPresetSig,
        carriedOverFields: carriedOverFieldsSig,
        unmeasuredFields: unmeasuredFieldsSig,
        parameterProvenance: provenanceSig,
        mixedStateNotice: mixedNoticeSig,
        dmiSignState: presetDmiSignConvSig,
        confirmedZeroDmi: confirmedZeroDmiSig,
        confirmedZeroAlpha: confirmedZeroAlphaSig,
        confirmedFallbackGamma: confirmedFallbackGammaSig,
        magnitudeSignConfirmed: magnitudeSignConfirmedSig,
        magnitudeSignChoice: magnitudeSignChoiceSig,

        chiralityPreview,
        coreStatics,
        meshHealth,
        thickFlake1DCaveat,
        zhangLiGFactorWarning,
        sotThicknessWarning,
        promotionReadiness: Object.freeze({
            coreStatics: readinessCore,
            mx3Codegen: readinessMx3,
            skyrmionSolver: readinessSkyrmion,
        }),

        committedPlots: committedPlotsSig,
        plotsStaleGuard,
        committedTopology: committedTopologySig,
        topologyStaleGuard,
        skyrmionWorker,
        skyrmionStaleGuard,
        skyrmionEnergyPlot,
        skyrmionRadialPlot,

        snapshots,
        activeSnapshotComparison,

        registerPlotBuilders(builders: StoreSvgPlotBuilders): void {
            if (plotBuildersSig.value !== builders) {
                plotBuildersSig.value = builders;
            }
        },

        setUnitSystem(mode: UnitSystemMode): void {
            if (unitSystemSig.value === mode) {
                return;
            }
            suppressUserMutationTracking = true;
            try {
                batch(() => {
                    unitSystemSig.value = mode;
                    syncFieldsAfterUnitSwitch(fields);
                });
            } finally {
                suppressUserMutationTracking = false;
            }
        },

        toggleUnitSystem(): void {
            const next: UnitSystemMode =
                unitSystemSig.value === 'engineering' ? 'si' : 'engineering';
            suppressUserMutationTracking = true;
            try {
                batch(() => {
                    unitSystemSig.value = next;
                    syncFieldsAfterUnitSwitch(fields);
                });
            } finally {
                suppressUserMutationTracking = false;
            }
        },

        setDmiSignConvention(mode: DmiSignConventionMode): void {
            dmiConvSig.value = mode;
        },

        setActiveDmiSymmetry(channel: ActiveDmiSymmetry): void {
            batch(() => {
                activeDmiSymmetrySig.value = channel;
                presetDmiTypeSig.value = channel;
                const prevSuppress = suppressUserMutationTracking;
                suppressUserMutationTracking = true;
                try {
                    if (channel === 'bulk') {
                        if (
                            fields.D_ind.siValue.value !== null &&
                            fields.D_ind.siValue.value !== 0
                        ) {
                            fields.D_ind.setSiValue(0);
                        }
                        if (
                            fields.D_bulk.siValue.value === null &&
                            fields.D_ind.siValue.value !== null
                        ) {
                            fields.D_bulk.setSiValue(0);
                        }
                    } else {
                        if (
                            fields.D_bulk.siValue.value !== null &&
                            fields.D_bulk.siValue.value !== 0
                        ) {
                            fields.D_bulk.setSiValue(0);
                        }
                        if (
                            fields.D_ind.siValue.value === null &&
                            fields.D_bulk.siValue.value !== null
                        ) {
                            fields.D_ind.setSiValue(0);
                        }
                    }
                } finally {
                    suppressUserMutationTracking = prevSuppress;
                }
                if (singleSourcePresetIdSig.value !== null) {
                    singleSourcePresetIdSig.value = null;
                }
            });
        },

        setDemagOverrideMode(mode: DemagOverrideMode): void {
            batch(() => {
                demagOverrideModeSig.value = mode;
                autoEngageDemagOnPbcEdit = false;
                if (mode === 'auto') {
                    syncAutoDemagFromMeshAndPbc();
                } else {
                    demagMode.value = mode;
                }
            });
        },

        resetFormToEmpty,
        resetToDefaultBaseline,
        applyMaterialsPresetAsync,
        applyMaterialsPresetCleanAsync,

        confirmAssumptions(confirmations): void {
            batch(() => {
                if (confirmations.assumeZeroDmi !== undefined) {
                    confirmedZeroDmiSig.value = confirmations.assumeZeroDmi;
                }
                if (confirmations.assumeZeroAlpha !== undefined) {
                    confirmedZeroAlphaSig.value = confirmations.assumeZeroAlpha;
                }
                if (confirmations.fallbackGammaMode !== undefined) {
                    confirmedFallbackGammaSig.value = confirmations.fallbackGammaMode;
                    if (
                        confirmations.fallbackGammaMode !== null &&
                        (fields.g_factor.siValue.value === null ||
                            !isPositiveFinite(fields.g_factor.siValue.value))
                    ) {
                        gammaMode.value = confirmations.fallbackGammaMode;
                    }
                }
                if (confirmations.magnitudeSign !== undefined) {
                    if (confirmations.magnitudeSign === null) {
                        magnitudeSignConfirmedSig.value = false;
                    } else {
                        magnitudeSignChoiceSig.value = confirmations.magnitudeSign;
                        magnitudeSignConfirmedSig.value = true;
                    }
                }
            });
        },

        applyGuidedMeshValues(nextMesh, stepDisplayOptions): void {
            suppressUserMutationTracking = true;
            try {
                batch(() => {
                    fields.Nx.setSiValue(nextMesh.Nx);
                    fields.Ny.setSiValue(nextMesh.Ny);
                    fields.Nz.setSiValue(nextMesh.Nz);
                    fields.dx.setSiValue(nextMesh.dx, stepDisplayOptions);
                    fields.dy.setSiValue(nextMesh.dy, stepDisplayOptions);
                    fields.dz.setSiValue(nextMesh.dz, stepDisplayOptions);
                    const boxLx = normalizeZero(nextMesh.Nx * nextMesh.dx);
                    const boxLy = normalizeZero(nextMesh.Ny * nextMesh.dy);
                    const boxLz = normalizeZero(nextMesh.Nz * nextMesh.dz);
                    if (isPositiveFinite(boxLx)) fields.Lx.setSiValue(boxLx, stepDisplayOptions);
                    if (isPositiveFinite(boxLy)) fields.Ly.setSiValue(boxLy, stepDisplayOptions);
                    if (isPositiveFinite(boxLz)) fields.Lz.setSiValue(boxLz, stepDisplayOptions);
                    syncAutoDemagFromMeshAndPbc();
                });
            } finally {
                suppressUserMutationTracking = false;
            }
        },

        buildMx3CodegenInput,
        exportMx3ScriptAsync,
        buildSkyrmionSolverInput,

        commitTier2Plots(): CommittedTier2Plots | null {
            const pb = plotBuildersSig.value;
            if (pb === null) {
                return null;
            }
            const plotAuxKeys: CalculatorFieldKey[] = [
                'dx',
                'B_ext',
                'callen_m',
                ...(gammaMode.value === 'g-factor' ? (['g_factor'] as const) : []),
            ];
            if (collectTargetInvalidDrafts(plotAuxKeys).length > 0) {
                return null;
            }
            const statics = coreStatics.value;
            const inp = resolvedCoreStaticInput.value;
            if (!statics || !statics.valid || !inp) {
                return null;
            }

            const deltaWall =
                statics.Delta_eff.status === 'ok' && statics.Delta_eff.value !== null
                    ? statics.Delta_eff.value
                    : statics.Delta_0.status === 'ok'
                      ? statics.Delta_0.value
                      : null;

            const gammaRes = resolveGammaLL(activeGammaConfig.value);
            const gammaVal =
                gammaRes.status === 'ok' && gammaRes.value !== null ? gammaRes.value : undefined;
            const bKeff =
                statics.B_Keff.status === 'ok' && statics.B_Keff.value !== null
                    ? statics.B_Keff.value
                    : 0;

            const plots: CommittedTier2Plots = Object.freeze({
                domainWall: pb.buildDomainWallPlot({
                    Delta_m: deltaWall,
                    dx_m: fields.dx.siValue.value,
                }),
                kittelFmr: pb.buildKittelFmrPlot({
                    B_Keff_T: bKeff,
                    ...(gammaVal !== undefined ? { gammaLL: gammaVal } : {}),
                    activeB_ext_T: fields.B_ext.siValue.value,
                }),
                stonerWohlfarth: pb.buildStonerWohlfarthPlot({
                    B_Keff_T: bKeff,
                    activeThetaDeg: fields.theta_B_deg.siValue.value,
                }),
                callenCallen: pb.buildCallenCallenPlot({
                    reference: inp,
                    activeM: fields.callen_m.siValue.value,
                }),
            });

            batch(() => {
                committedPlotsSig.value = plots;
                plotsStaleGuard.commit();
            });
            return plots;
        },

        async commitTier2TopologyAsync(): Promise<InteractiveTopologyResult | null> {
            const topoKeys: readonly CalculatorFieldKey[] = [
                'm',
                'helicity_deg',
                'R_tex',
                'topo_Nx',
                'topo_Ny',
                'topo_Lx',
                'topo_Ly',
            ];
            if (collectTargetInvalidDrafts(topoKeys).length > 0) {
                return null;
            }
            const mVal = fields.m.siValue.value;
            const helDeg = fields.helicity_deg.siValue.value ?? 0;
            const rTex = fields.R_tex.siValue.value;
            const tNx = fields.topo_Nx.siValue.value ?? 64;
            const tNy = fields.topo_Ny.siValue.value ?? 64;
            const tLx = fields.topo_Lx.siValue.value;
            const tLy = fields.topo_Ly.siValue.value;

            if (
                mVal === null ||
                rTex === null ||
                tLx === null ||
                tLy === null ||
                !Number.isSafeInteger(mVal) ||
                !isPositiveFinite(rTex) ||
                !isPositiveFinite(tLx) ||
                !isPositiveFinite(tLy)
            ) {
                return null;
            }

            const snapshotTuple = liveTopologyParamTuple.value;
            const ansatz: TopologyAnsatzInput = {
                geometryMode: topologyGeometryMode.value,
                polarity: topologyPolarity.value,
                vorticity: mVal,
                helicityRad: normalizeZero((helDeg * Math.PI) / 180),
                characteristicRadius: rTex,
                windingMode: topologyWindingMode.value,
                ...(topologyWindingMode.value === 'multi-pi'
                    ? { radialWindingK: topologyRadialWindingK.value }
                    : {}),
                inPlaneRotation: topologyInPlaneBimeron.value,
            };

            const res = await analyzeInteractiveTopologyAsync({
                ansatz,
                grid: {
                    Nx: tNx,
                    Ny: tNy,
                    Lx: tLx,
                    Ly: tLy,
                    periodic: topologyPeriodic.value,
                },
            });

            batch(() => {
                committedTopologySig.value = res;
                topologyStaleGuard.commit(snapshotTuple);
            });
            return res;
        },

        async commitTier2SkyrmionAsync(solveOptions): Promise<SkyrmionSolveOutcome | null> {
            const skInput = buildSkyrmionSolverInput();
            if (skInput === null) {
                return null;
            }
            const snapshotTuple = liveSkyrmionParamTuple.value;
            const outcome = await skyrmionWorker.solve(skInput, solveOptions);
            if (outcome.ok) {
                skyrmionStaleGuard.commit(snapshotTuple);
            }
            return outcome;
        },

        cancelSkyrmionSolve(): void {
            skyrmionWorker.cancel();
        },

        selectSkyrmionBranch(branchIndex: number): void {
            skyrmionWorker.selectBranch(branchIndex);
        },

        pinCurrentSnapshot(slot: SnapshotSlotId, customLabel?: string): CalculatorPinnedSnapshot {
            const presetName = lastLoadedPresetSig.value?.citation.shortCitation;
            const defaultLabel =
                singleSourcePresetIdSig.value !== null && presetName
                    ? presetName
                    : `Baseline ${slot}`;
            return snapshots.pinSnapshot(slot, {
                label: customLabel ?? defaultLabel,
                presetId: singleSourcePresetIdSig.value,
                gammaMode: gammaMode.value,
                inputs: collectSnapshotFields(),
                outputs: collectSnapshotOutputs(),
            });
        },

        loadSnapshotIntoForm(snapshot: CalculatorPinnedSnapshot): void {
            suppressUserMutationTracking = true;
            try {
                batch(() => {
                    for (const key of Object.keys(fields) as CalculatorFieldKey[]) {
                        if (Object.prototype.hasOwnProperty.call(snapshot.inputs, key)) {
                            const val = snapshot.inputs[key];
                            if (
                                key === 'D_ind' &&
                                val !== null &&
                                val !== undefined &&
                                dmiConvSig.value === 'bls-cycloid'
                            ) {
                                fields.D_ind.setSiValue(normalizeZero(-val));
                            } else {
                                fields[key].setSiValue(val ?? null);
                            }
                        }
                    }
                    const postUnmeasured: PartialPresetFieldKey[] = [];
                    for (const mapping of PATCHABLE_FORM_FIELD_MAP) {
                        if (mapping.fieldKeys.every((fk) => fields[fk].siValue.value === null)) {
                            postUnmeasured.push(mapping.explorerKey);
                        }
                    }
                    unmeasuredFieldsSig.value = Object.freeze(postUnmeasured);
                    singleSourcePresetIdSig.value = null;
                    lastLoadedPresetSig.value = null;
                    carriedOverFieldsSig.value = Object.freeze([]);
                    provenanceSig.value = Object.freeze({});
                    mixedNoticeSig.value = null;
                    confirmedZeroDmiSig.value = false;
                    confirmedZeroAlphaSig.value = false;
                    confirmedFallbackGammaSig.value = null;
                    if (
                        snapshot.gammaMode === 'mumax3' ||
                        snapshot.gammaMode === 'codata' ||
                        snapshot.gammaMode === 'g-factor'
                    ) {
                        gammaMode.value = snapshot.gammaMode;
                    }
                    if (
                        gammaMode.value === 'g-factor' &&
                        (fields.g_factor.siValue.value === null ||
                            !isPositiveFinite(fields.g_factor.siValue.value))
                    ) {
                        gammaMode.value = 'mumax3';
                    }
                    const dIndNow = fields.D_ind.siValue.value;
                    const dBulkNow = fields.D_bulk.siValue.value;
                    if (dIndNow !== null || dBulkNow !== null) {
                        presetDmiTypeSig.value =
                            dBulkNow !== null && dBulkNow !== 0 && (dIndNow === null || dIndNow === 0)
                                ? 'bulk'
                                : 'interfacial';
                        presetDmiSignConvSig.value = 'signed-chirality';
                        magnitudeSignConfirmedSig.value = true;
                        magnitudeSignChoiceSig.value = 1;
                    } else {
                        presetDmiTypeSig.value = null;
                        presetDmiSignConvSig.value = null;
                        magnitudeSignConfirmedSig.value = false;
                        magnitudeSignChoiceSig.value = 1;
                    }
                    for (const pbcK of ['PBC_x', 'PBC_y', 'PBC_z'] as const) {
                        if (fields[pbcK].siValue.value === null) {
                            fields[pbcK].setSiValue(0);
                        }
                    }
                    syncAutoDemagFromMeshAndPbc();
                    syncActiveDmiSymmetryFromValues();
                    syncFieldsAfterUnitSwitch(fields);
                });
            } finally {
                suppressUserMutationTracking = false;
            }
        },

        loadAbParametersIntoForm(params: AbColumnParameters): void {
            suppressUserMutationTracking = true;
            try {
                batch(() => {
                    const sigOpts: SetSiValueOptions = { displaySignificantDigits: 5 };
                    fields.M_s.setSiValue(
                        params.M_s !== null && isPositiveFinite(params.M_s) ? params.M_s : null,
                        sigOpts,
                    );
                    fields.A_ex.setSiValue(
                        params.A_ex !== null && isPositiveFinite(params.A_ex) ? params.A_ex : null,
                        sigOpts,
                    );
                    fields.K_u1.setSiValue(
                        params.K_u1 !== null && isFiniteNumber(params.K_u1) ? params.K_u1 : null,
                        sigOpts,
                    );
                    fields.K_s.setSiValue(null);
                    fields.D_s.setSiValue(null);

                    if (params.D_ind !== null && isFiniteNumber(params.D_ind)) {
                        const signFactor = dmiConvSig.value === 'bls-cycloid' ? -1 : 1;
                        fields.D_ind.setSiValue(
                            normalizeZero(signFactor * params.D_ind),
                            sigOpts,
                        );
                    } else {
                        fields.D_ind.setSiValue(null);
                    }
                    fields.D_bulk.setSiValue(
                        params.D_bulk !== null && isFiniteNumber(params.D_bulk)
                            ? params.D_bulk
                            : null,
                        sigOpts,
                    );

                    const nextT =
                        params.t !== null && isPositiveFinite(params.t) ? params.t : null;
                    fields.t.setSiValue(nextT, sigOpts);
                    if (nextT !== null) {
                        fields.t_FM.setSiValue(nextT, sigOpts);
                    }
                    fields.alpha.setSiValue(
                        params.alpha !== null && isNonNegativeFinite(params.alpha)
                            ? params.alpha
                            : null,
                        sigOpts,
                    );

                    const postUnmeasured: PartialPresetFieldKey[] = [];
                    for (const mapping of PATCHABLE_FORM_FIELD_MAP) {
                        if (mapping.fieldKeys.every((fk) => fields[fk].siValue.value === null)) {
                            postUnmeasured.push(mapping.explorerKey);
                        }
                    }
                    unmeasuredFieldsSig.value = Object.freeze(postUnmeasured);
                    singleSourcePresetIdSig.value = null;
                    lastLoadedPresetSig.value = null;
                    carriedOverFieldsSig.value = Object.freeze([]);
                    provenanceSig.value = Object.freeze({});
                    mixedNoticeSig.value = null;
                    if (
                        gammaMode.value === 'g-factor' &&
                        (fields.g_factor.siValue.value === null ||
                            !isPositiveFinite(fields.g_factor.siValue.value))
                    ) {
                        gammaMode.value = 'mumax3';
                    }
                    confirmedZeroDmiSig.value = false;
                    confirmedZeroAlphaSig.value = false;
                    confirmedFallbackGammaSig.value = null;

                    const dIndNow = fields.D_ind.siValue.value;
                    const dBulkNow = fields.D_bulk.siValue.value;
                    if (dIndNow !== null || dBulkNow !== null) {
                        presetDmiTypeSig.value =
                            dBulkNow !== null &&
                            dBulkNow !== 0 &&
                            (dIndNow === null || dIndNow === 0)
                                ? 'bulk'
                                : 'interfacial';
                        presetDmiSignConvSig.value = 'signed-chirality';
                        magnitudeSignConfirmedSig.value = true;
                        magnitudeSignChoiceSig.value = 1;
                    } else {
                        presetDmiTypeSig.value = null;
                        presetDmiSignConvSig.value = null;
                        magnitudeSignConfirmedSig.value = false;
                        magnitudeSignChoiceSig.value = 1;
                    }
                    syncActiveDmiSymmetryFromValues();
                });
            } finally {
                suppressUserMutationTracking = false;
            }
        },

        clearPresetAttributionForCustomImport(): void {
            suppressUserMutationTracking = true;
            try {
                batch(() => {
                    fields.K_s.setSiValue(null);
                    fields.D_s.setSiValue(null);
                    const postUnmeasured: PartialPresetFieldKey[] = [];
                    for (const mapping of PATCHABLE_FORM_FIELD_MAP) {
                        if (mapping.fieldKeys.every((fk) => fields[fk].siValue.value === null)) {
                            postUnmeasured.push(mapping.explorerKey);
                        }
                    }
                    unmeasuredFieldsSig.value = Object.freeze(postUnmeasured);
                    singleSourcePresetIdSig.value = null;
                    lastLoadedPresetSig.value = null;
                    carriedOverFieldsSig.value = Object.freeze([]);
                    provenanceSig.value = Object.freeze({});
                    mixedNoticeSig.value = null;
                    if (
                        gammaMode.value === 'g-factor' &&
                        (fields.g_factor.siValue.value === null ||
                            !isPositiveFinite(fields.g_factor.siValue.value))
                    ) {
                        gammaMode.value = 'mumax3';
                    }
                    confirmedZeroDmiSig.value = false;
                    confirmedZeroAlphaSig.value = false;
                    confirmedFallbackGammaSig.value = null;

                    const dIndNow = fields.D_ind.siValue.value;
                    const dBulkNow = fields.D_bulk.siValue.value;
                    if (dIndNow !== null || dBulkNow !== null) {
                        presetDmiTypeSig.value =
                            dBulkNow !== null &&
                            dBulkNow !== 0 &&
                            (dIndNow === null || dIndNow === 0)
                                ? 'bulk'
                                : 'interfacial';
                        presetDmiSignConvSig.value = 'signed-chirality';
                        magnitudeSignConfirmedSig.value = true;
                        magnitudeSignChoiceSig.value = 1;
                    } else {
                        presetDmiTypeSig.value = null;
                        presetDmiSignConvSig.value = null;
                        magnitudeSignConfirmedSig.value = false;
                        magnitudeSignChoiceSig.value = 1;
                    }
                    syncAutoDemagFromMeshAndPbc();
                    syncActiveDmiSymmetryFromValues();
                });
            } finally {
                suppressUserMutationTracking = false;
            }
        },

        toPermalinkPayload(): PermalinkPayload {
            const dIndVal = fields.D_ind.siValue.value;
            const dBulkVal = fields.D_bulk.siValue.value;
            const alphaVal = fields.alpha.siValue.value;
            const gVal = fields.g_factor.siValue.value;
            const hasNonZeroD =
                (dIndVal !== null && dIndVal !== 0) || (dBulkVal !== null && dBulkVal !== 0);

            const emitZeroDmi =
                confirmedZeroDmiSig.value && dIndVal === null && dBulkVal === null;
            const emitZeroAlpha = confirmedZeroAlphaSig.value && alphaVal === null;
            const emitFallbackGamma =
                confirmedFallbackGammaSig.value !== null &&
                (gVal === null || !isPositiveFinite(gVal))
                    ? confirmedFallbackGammaSig.value
                    : undefined;
            const emitMagnitudeSign: PermalinkMagnitudeSignState | undefined =
                presetDmiSignConvSig.value === 'magnitude-only' && hasNonZeroD
                    ? magnitudeSignConfirmedSig.value
                        ? magnitudeSignChoiceSig.value
                        : 'unconfirmed'
                    : undefined;

            return {
                presetId: singleSourcePresetIdSig.value,
                unitSystem: unitSystemSig.value,
                dmiConvention: dmiConvSig.value,
                ...(demagOverrideModeSig.value !== 'auto'
                    ? { demagMode: demagMode.value }
                    : {}),
                gammaMode: gammaMode.value,
                skyrmionPolarity: skyrmionPolarity.value,
                skyrmionHelicityMode: skyrmionHelicityMode.value,
                wideView: wideViewSig.value,
                ...(emitZeroDmi ? { confirmedZeroDmi: true } : {}),
                ...(emitZeroAlpha ? { confirmedZeroAlpha: true } : {}),
                ...(emitFallbackGamma !== undefined
                    ? { confirmedFallbackGamma: emitFallbackGamma }
                    : {}),
                ...(emitMagnitudeSign !== undefined
                    ? { magnitudeSign: emitMagnitudeSign }
                    : {}),
                fields: collectRawFormFields(),
            };
        },

        encodePermalink(existingSearch?: string): string {
            return encodePermalinkQuery(this.toPermalinkPayload(), {
                ...(existingSearch !== undefined ? { existingSearch } : {}),
            });
        },

        applyPermalinkSearch(rawSearch: string): DecodedPermalinkResult {
            const decoded = decodePermalinkQuery(rawSearch);
            if (!decoded.ok || !decoded.hasCalculatorParams) {
                return decoded;
            }

            suppressUserMutationTracking = true;
            try {
                batch(() => {
                    const p = decoded.payload;
                    if (p.unitSystem !== undefined) {
                        unitSystemSig.value = p.unitSystem;
                    }
                    if (p.dmiConvention !== undefined) {
                        dmiConvSig.value = p.dmiConvention;
                    }
                    if (p.demagMode !== undefined) {
                        demagOverrideModeSig.value = p.demagMode;
                        autoEngageDemagOnPbcEdit = false;
                        demagMode.value = p.demagMode;
                    }
                    if (p.gammaMode !== undefined) {
                        gammaMode.value = p.gammaMode;
                    }
                    if (p.skyrmionPolarity !== undefined) {
                        skyrmionPolarity.value = p.skyrmionPolarity;
                    }
                    if (p.skyrmionHelicityMode !== undefined) {
                        skyrmionHelicityMode.value = p.skyrmionHelicityMode;
                    }
                    if (p.wideView !== undefined) {
                        wideViewSig.value = p.wideView;
                    }

                    for (const [k, val] of Object.entries(p.fields) as Array<
                        [CalculatorFieldKey, number | null | undefined]
                    >) {
                        if (val === undefined) continue;
                        if ((k === 'PBC_x' || k === 'PBC_y' || k === 'PBC_z') && val === null) {
                            fields[k].setSiValue(0);
                            continue;
                        }
                        fields[k].setSiValue(val);
                    }

                    const postUnmeasured: PartialPresetFieldKey[] = [];
                    for (const mapping of PATCHABLE_FORM_FIELD_MAP) {
                        const allUnset = mapping.fieldKeys.every(
                            (fk) => fields[fk].siValue.value === null,
                        );
                        if (allUnset) {
                            postUnmeasured.push(mapping.explorerKey);
                        }
                    }
                    unmeasuredFieldsSig.value = Object.freeze(postUnmeasured);

                    singleSourcePresetIdSig.value = null;
                    lastLoadedPresetSig.value = null;
                    carriedOverFieldsSig.value = Object.freeze([]);
                    provenanceSig.value = Object.freeze({});
                    mixedNoticeSig.value = null;

                    const dIndNow = fields.D_ind.siValue.value;
                    const dBulkNow = fields.D_bulk.siValue.value;
                    const alphaNow = fields.alpha.siValue.value;
                    const gNow = fields.g_factor.siValue.value;
                    const hasNonZeroD =
                        (dIndNow !== null && dIndNow !== 0) ||
                        (dBulkNow !== null && dBulkNow !== 0);

                    confirmedZeroDmiSig.value =
                        p.confirmedZeroDmi === true && dIndNow === null && dBulkNow === null;
                    confirmedZeroAlphaSig.value =
                        p.confirmedZeroAlpha === true && alphaNow === null;
                    confirmedFallbackGammaSig.value =
                        (p.confirmedFallbackGamma === 'mumax3' ||
                            p.confirmedFallbackGamma === 'codata') &&
                        (gNow === null || !isPositiveFinite(gNow))
                            ? p.confirmedFallbackGamma
                            : null;
                    if (
                        p.gammaMode === undefined &&
                        confirmedFallbackGammaSig.value !== null
                    ) {
                        gammaMode.value = confirmedFallbackGammaSig.value;
                    }

                    if (dIndNow === null && dBulkNow === null) {
                        presetDmiTypeSig.value = null;
                        presetDmiSignConvSig.value = null;
                        magnitudeSignConfirmedSig.value = false;
                        magnitudeSignChoiceSig.value = 1;
                    } else {
                        presetDmiTypeSig.value =
                            dBulkNow !== null &&
                            dBulkNow !== 0 &&
                            (dIndNow === null || dIndNow === 0)
                                ? 'bulk'
                                : 'interfacial';

                        if (
                            hasNonZeroD &&
                            (p.magnitudeSign === 1 ||
                                p.magnitudeSign === -1 ||
                                p.magnitudeSign === 'unconfirmed')
                        ) {
                            presetDmiSignConvSig.value = 'magnitude-only';
                            if (p.magnitudeSign === 1 || p.magnitudeSign === -1) {
                                magnitudeSignConfirmedSig.value = true;
                                magnitudeSignChoiceSig.value = p.magnitudeSign;
                            } else {
                                magnitudeSignConfirmedSig.value = false;
                                magnitudeSignChoiceSig.value = 1;
                            }
                        } else {
                            presetDmiSignConvSig.value = 'signed-chirality';
                            magnitudeSignConfirmedSig.value = true;
                            magnitudeSignChoiceSig.value = 1;
                        }
                    }
                    if (p.demagMode === undefined) {
                        demagOverrideModeSig.value = 'auto';
                        autoEngageDemagOnPbcEdit = false;
                        syncAutoDemagFromMeshAndPbc();
                    }
                    syncActiveDmiSymmetryFromValues();
                    syncFieldsAfterUnitSwitch(fields);
                });
            } finally {
                suppressUserMutationTracking = false;
            }
            return decoded;
        },

        async hydratePermalinkAsync(rawSearch: string): Promise<DecodedPermalinkResult> {
            const decoded = this.applyPermalinkSearch(rawSearch);
            if (!decoded.ok || !decoded.hasCalculatorParams || !decoded.payload.presetId) {
                return decoded;
            }
            const targetId = decoded.payload.presetId as MaterialsExplorerPresetId;
            const featuredMod = await loadFeaturedMaterialsExplorerModule();
            let candidate: MaterialsExplorerPreset | undefined =
                featuredMod.getFeaturedMaterialsExplorerPreset(targetId) ?? undefined;
            if (!candidate) {
                const mod = await loadMaterialsExplorerModule();
                candidate = mod.getMaterialsExplorerPreset(targetId);
            }
            if (!candidate) {
                return decoded;
            }
            const expectedDind =
                candidate.params.D === null || candidate.params.D === undefined
                    ? null
                    : candidate.params.D_type === 'bulk'
                      ? 0
                      : normalizeZero(candidate.params.D);
            const expectedDbulk =
                candidate.params.D === null || candidate.params.D === undefined
                    ? null
                    : candidate.params.D_type === 'bulk'
                      ? normalizeZero(candidate.params.D)
                      : 0;

            const matchesPermalinkScalar = (
                actual: number | null,
                expected: number | null | undefined,
            ): boolean => {
                if (expected === null || expected === undefined) {
                    return actual === null;
                }
                if (actual === null) {
                    return false;
                }
                const expectedRounded = normalizeZero(Number(formatDisplayNumber(expected)));
                return (
                    normalizeZero(actual) === normalizeZero(expected) ||
                    normalizeZero(actual) === expectedRounded
                );
            };

            const hasSpoofedMagnitudeSign =
                decoded.payload.magnitudeSign !== undefined &&
                decoded.payload.magnitudeSign !== null &&
                candidate.params.D_sign_convention !== 'magnitude-only';

            const hasSpoofedGammaMode =
                candidate.params.g_factor !== null &&
                candidate.params.g_factor !== undefined &&
                gammaMode.value !== 'g-factor';

            const matchesSingleSource =
                !hasSpoofedMagnitudeSign &&
                !hasSpoofedGammaMode &&
                matchesPermalinkScalar(fields.M_s.siValue.value, candidate.params.M_s) &&
                matchesPermalinkScalar(fields.A_ex.siValue.value, candidate.params.A_ex) &&
                matchesPermalinkScalar(fields.K_u1.siValue.value, candidate.params.K_u1) &&
                matchesPermalinkScalar(fields.K_s.siValue.value, candidate.params.K_s) &&
                matchesPermalinkScalar(fields.D_ind.siValue.value, expectedDind) &&
                matchesPermalinkScalar(fields.D_bulk.siValue.value, expectedDbulk) &&
                matchesPermalinkScalar(fields.D_s.siValue.value, candidate.params.D_s) &&
                matchesPermalinkScalar(fields.alpha.siValue.value, candidate.params.alpha) &&
                matchesPermalinkScalar(fields.g_factor.siValue.value, candidate.params.g_factor) &&
                matchesPermalinkScalar(fields.t.siValue.value, candidate.params.thickness_m) &&
                matchesPermalinkScalar(fields.T.siValue.value, candidate.params.temperature_K);

            if (matchesSingleSource) {
                batch(() => {
                    singleSourcePresetIdSig.value = candidate.id;
                    lastLoadedPresetSig.value = candidate;
                    provenanceSig.value = Object.freeze({ ...candidate.provenance });
                    presetDmiTypeSig.value = candidate.params.D_type ?? null;
                    presetDmiSignConvSig.value = candidate.params.D_sign_convention ?? null;
                    if (candidate.params.D_sign_convention === 'magnitude-only') {
                        const msgn = decoded.payload.magnitudeSign;
                        if (msgn === 1 || msgn === -1) {
                            magnitudeSignConfirmedSig.value = true;
                            magnitudeSignChoiceSig.value = msgn;
                        } else {
                            magnitudeSignConfirmedSig.value = false;
                            magnitudeSignChoiceSig.value = 1;
                        }
                    } else {
                        magnitudeSignConfirmedSig.value = true;
                        magnitudeSignChoiceSig.value = 1;
                    }
                });
            }
            return decoded;
        },

        syncPermalinkToHistory(histOpts): string | null {
            return writePermalinkToHistory(this.toPermalinkPayload(), histOpts);
        },

        dispose(): void {
            skyrmionWorker.dispose();
        },
    };
}
