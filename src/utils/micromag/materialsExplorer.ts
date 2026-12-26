/**
 * Citation-backed Materials Explorer preset dataset, 6-regime two-tier catalog,
 * bilingual `{ en, zh }` academic copy, per-parameter and mesh provenance records,
 * safe partial-fill patch builder, and zero-fallback partial-parameter micromagnetic
 * evaluator (`src/utils/micromag/materialsExplorer.ts`).
 *
 * Design invariants:
 * 1. Zero silent fallbacks: unmeasured or omitted literature parameters are stored
 *    explicitly as `null` (never coerced to 0), while benchmark-defined zero constants
 *    (such as `K_u1 = 0` and `D = 0, D_type = 'none'` in NIST muMAG SP#4) are stored
 *    as explicit numerical `0`. Every derived quantity whose required upstream inputs
 *    are `null` returns `status: 'na'` with an explicit reason.
 * 2. Single-source integrity: no preset silently merges parameters from distinct
 *    samples, thicknesses, compositions, or papers. Where a published simulation
 *    paper adopts constants from an earlier study or where mesh/slab details come
 *    from the author's original simulation setup, provenance records the source
 *    transparently in both English and Chinese.
 * 3. Exact parity with `computeCoreStatics`: whenever `{ M_s, A_ex, K_u1, D, alpha }`
 *    are all non-null finite values in domain, every shared static output matches
 *    `computeCoreStatics` in both status and IEEE-754 numerical value.
 */

import { E_CHARGE, HBAR, MU_0, resolveGammaLL } from './constants.ts';
import { computeCoreStatics, computeStonerWohlfarthField, IN_PLANE_PMA_NA_REASON } from './core.ts';
import { computeDemagFactors } from './demag.ts';
import {
    invalidResult,
    isFiniteNumber,
    isNonNegativeFinite,
    isPositiveFinite,
    naResult,
    normalizeZero,
    okResult,
    type ChiralRegime,
    type CoreStaticInput,
    type CoreStaticOutput,
    type DemagFactorsResult,
    type DemagMode,
    type EasyAxisRegime,
    type GammaConfig,
    type Mx3CodegenInput,
    type PrismDimensions,
    type QuantityResult,
    type Vector3Tuple,
} from './types.ts';

const DBL_MIN_NORMAL = 2.2250738585072014e-308;

function safeSqrtRatio(a: number, b: number): number {
    const ratio = a / b;
    if (Number.isFinite(ratio) && (ratio >= DBL_MIN_NORMAL || a === 0)) {
        return Math.sqrt(ratio);
    }
    return Math.sqrt(a) / Math.sqrt(b);
}

/**
 * Cycle-safe deep freeze that traverses all own enumerable and symbol properties,
 * including children nested inside pre-frozen outer containers.
 */
function deepFreeze<T>(value: T, seen: WeakSet<object> = new WeakSet()): T {
    if (value !== null && typeof value === 'object') {
        if (seen.has(value)) {
            return value;
        }
        seen.add(value);
        Object.freeze(value);
        for (const key of Reflect.ownKeys(value)) {
            const prop = (value as Record<PropertyKey, unknown>)[key];
            if (prop !== null && typeof prop === 'object') {
                deepFreeze(prop, seen);
            }
        }
    }
    return value;
}

function isPlainObject(x: unknown): boolean {
    if (x === null || typeof x !== 'object' || Array.isArray(x)) {
        return false;
    }
    const proto = Object.getPrototypeOf(x);
    return proto === Object.prototype || proto === null;
}

function bi(en: string, zh: string): BilingualText {
    return { en, zh };
}

// ---------------------------------------------------------------------------
// 1. Schema, Bilingual Copy, Provenance & Regime Types
// ---------------------------------------------------------------------------

/** Structured bilingual user-facing copy (standard English physics symbols/units preserved; no U+2014 em-dashes). */
export interface BilingualText {
    readonly en: string;
    readonly zh: string;
}

/** Canonical identifiers for the 6 target Materials Explorer regimes. */
export type MaterialsExplorerRegimeId =
    | 'permalloy-300k'
    | 'pt-co-300k'
    | 'yig-300k'
    | 'fe3gate2-300k'
    | 'fe3gate2-2k'
    | 'fe3gete2-low-t';

/** Canonical identifiers for every single-source preset in the Materials Explorer catalog. */
export type MaterialsExplorerPresetId =
    // Regime 1: Permalloy 300 K (3 primary-audit presets)
    | 'permalloy-300k-mumag-sp4'
    | 'permalloy-300k-vansteenkiste-2014-sp4'
    | 'permalloy-300k-yin-2015-fmr'
    // Regime 2: Pt/Co 300 K (11 primary-audit presets)
    | 'pt-co-300k-sampaio-2013'
    | 'pt-co-300k-metaxas-2007-0p5nm'
    | 'pt-co-300k-metaxas-2007-0p6nm'
    | 'pt-co-300k-metaxas-2007-0p7nm'
    | 'pt-co-300k-metaxas-2007-0p8nm'
    | 'pt-co-300k-vansteenkiste-2014-thiaville'
    | 'pt-co-300k-belmeguenai-2015-0p6nm'
    | 'pt-co-300k-belmeguenai-2015-0p8nm'
    | 'pt-co-300k-belmeguenai-2015-0p9nm'
    | 'pt-co-300k-belmeguenai-2015-0p95nm'
    | 'pt-co-300k-belmeguenai-2015-1p2nm'
    // Regime 3: YIG 300 K (5 primary-audit presets)
    | 'yig-300k-chang-2014-sputtered'
    | 'yig-300k-chang-2014-sputtered-ip'
    | 'yig-300k-klingler-2015-lpe-e1'
    | 'yig-300k-klingler-2015-lpe-e2'
    | 'yig-300k-klingler-2015-lpe-e3'
    // Regime 4: Fe3GaTe2 300 K (3 primary-audit + 3 Fe3GaTe2 project-audit presets)
    | 'fe3gate2-300k-huang-2026-synapse-sim'
    | 'fe3gate2-300k-lee-2025-bulk-exp'
    | 'fe3gate2-300k-zhang-2022-bulk'
    | 'fe3gate2-300k-zhang-2022-nanosheet-9p5nm'
    | 'fe3gate2-300k-zhang-2024-ltem'
    | 'fe3gate2-300k-lee-2025-neel-sim'
    // Regime 5: Fe3GaTe2 2 K (2 primary-audit + 3 Fe3GaTe2 project-audit presets)
    | 'fe3gate2-2k-mei-2026-sim'
    | 'fe3gate2-2k-lee-2025-bulk-exp'
    | 'fe3gate2-2k-mei-2026-bulk-exp'
    | 'fe3gate2-2k-zhang-2022-bulk-3k'
    | 'fe3gate2-2k-zhang-2024-dft-0k'
    // Regime 6: Fe3GeTe2 low-T (1 Fe3GeTe2 project-audit + 2 primary-audit presets)
    | 'fe3gete2-low-t-garland-2025-stepped-sim'
    | 'fe3gete2-low-t-leon-brito-2016-bulk-5k'
    | 'fe3gete2-low-t-wu-2020-wte2-94k';

export type MaterialsExplorerMaterialSystem =
    | 'Permalloy'
    | 'Pt/Co'
    | 'YIG'
    | 'Fe3GaTe2'
    | 'Fe3GeTe2';

export type MaterialsExplorerPresetTier = 'featured' | 'extended-series';

/**
 * DMI symmetry class:
 * - `'interfacial'`: Neel-type symmetry (`Dind` in MuMax3, e.g. C_nv heavy-metal interface or out-of-plane polar offset).
 * - `'bulk'`: Bloch-type chiral crystal symmetry (`Dbulk` in MuMax3, e.g. T or O point groups).
 * - `'none'`: Benchmark-defined zero DMI (`D === 0`, e.g. NIST muMAG Standard Problem #4).
 */
export type MaterialsExplorerDmiType = 'interfacial' | 'bulk' | 'none';

export type MaterialsExplorerDmiSignConvention =
    | 'signed-chirality'
    | 'magnitude-only'
    | 'none';

export type ParameterSourceKind =
    | 'experiment'
    | 'literature-benchmark'
    | 'secondary-citation'
    | 'micromagnetic-fit'
    | 'dft'
    | 'derived-conversion'
    | 'assumed'
    | 'author-thesis-setup'
    | 'unmeasured';

export interface ParameterProvenance {
    readonly source: ParameterSourceKind;
    readonly method?: BilingualText;
    readonly upstreamCitation?: string;
    readonly caveat?: BilingualText;
}

export interface MaterialsExplorerParameterProvenanceMap {
    readonly M_s: ParameterProvenance;
    readonly A_ex: ParameterProvenance;
    readonly K_u1: ParameterProvenance;
    readonly K_s: ParameterProvenance;
    readonly D: ParameterProvenance;
    readonly D_s: ParameterProvenance;
    readonly alpha: ParameterProvenance;
    readonly g_factor: ParameterProvenance;
}

export type MaterialsExplorerCaveatKind =
    | 'missing-parameters'
    | 'unit-or-definition-nuance'
    | 'secondary-citation-chain'
    | 'cross-stack-or-temperature-mixing'
    | 'regime-temperature-gap'
    | 'supplement-deferred-derivation'
    | 'multi-sublattice-approximation'
    | 'off-stoichiometry-or-symmetry'
    | 'continuum-discretization-limit'
    | 'published-erratum-or-typo-verified'
    | 'author-simulation-setup-supplement';

export interface MaterialsExplorerCaveat {
    readonly kind: MaterialsExplorerCaveatKind;
    readonly summary: BilingualText;
}

export interface MaterialsExplorerCitation {
    readonly shortCitation: string;
    readonly journalReference: string;
    readonly doi: string | null;
    readonly canonicalUrl: string | null;
    readonly sourceLocator: string;
}

export type MaterialsExplorerSourceDataset =
    | 'primary-literature-audit'
    | 'fe3gate2-project-audit'
    | 'fe3gete2-project-audit';

export type MaterialsExplorerCompleteness =
    | 'complete-full'
    | 'complete-core'
    | 'partial'
    | 'empty';

export type MaterialsExplorerParameterKey =
    | 'M_s'
    | 'A_ex'
    | 'K_u1'
    | 'K_s'
    | 'D'
    | 'D_s'
    | 'alpha'
    | 'g_factor';

export type MaterialsExplorerEasyAxisRegime = EasyAxisRegime | 'unknown';
export type MaterialsExplorerChiralRegime = ChiralRegime | 'unknown';

export interface MaterialsExplorerParameters {
    /** Saturation magnetization M_s [A/m] (> 0 when provided, null when unmeasured). */
    M_s?: number | null;
    /** Heisenberg exchange stiffness A_ex [J/m] (> 0 when provided, null when unmeasured). */
    A_ex?: number | null;
    /** First-order uniaxial perpendicular anisotropy K_u1 [J/m^3] (finite when provided, null when unmeasured). */
    K_u1?: number | null;
    /** Surface anisotropy energy density K_s [J/m^2] (finite when provided, null when unmeasured). */
    K_s?: number | null;
    /** Effective DMI constant D [J/m^2] (signed, magnitude, or explicit 0; finite when provided, null when unmeasured). */
    D?: number | null;
    /** DMI symmetry class when D is provided ('interfacial' | 'bulk' | 'none' | null). */
    D_type?: MaterialsExplorerDmiType | null;
    /** Whether D encodes chirality sign, stripe-width magnitude only, or benchmark zero ('none'). */
    D_sign_convention?: MaterialsExplorerDmiSignConvention | null;
    /** Thickness-normalized surface DMI constant D_s = D * t [J/m] (finite when provided, null when unmeasured). */
    D_s?: number | null;
    /** Dimensionless Gilbert damping alpha [1] (>= 0 when provided, null when unmeasured). */
    alpha?: number | null;
    /** Spectroscopic Lande g-factor [1] (> 0 when provided, null when unmeasured). */
    g_factor?: number | null;
    /** Magnetic film or flake thickness t [m] (> 0 when provided, null for bulk crystals or stepped/swept thickness). */
    thickness_m?: number | null;
    /** Measurement or simulation bath temperature T [K] (>= 0 when provided, null when unspecified athermal). */
    temperature_K?: number | null;
    /** Demagnetization geometry model (default 'thin-film'). */
    demagMode?: DemagMode;
    /** Sample prism dimensions [m] when demagMode === 'aharoni-prism'. */
    dimensions?: PrismDimensions;
    /** Polar angle theta_B [deg] for Stoner-Wohlfarth switching field (default 0). */
    theta_B_deg?: number;
}

/**
 * Explicit provenance discriminator for `recommendedMesh`:
 * - `'paper-reported'`: grid and cell dimensions match the published article verbatim.
 * - `'author-thesis-setup'`: grid and cell dimensions match the author's original MuMax3 setup verbatim (when omitted from paper text).
 * - `'calculator-recommended'`: synthesized or refined by the calculator to satisfy 7-smooth cuFFT and `< 0.50 * l_min` criteria.
 */
export type MaterialsExplorerMeshProvenance =
    | 'paper-reported'
    | 'author-thesis-setup'
    | 'calculator-recommended';

export interface MaterialsExplorerMeshRecommendation {
    readonly Nx: number;
    readonly Ny: number;
    readonly Nz: number;
    readonly dx: number;
    readonly dy: number;
    readonly dz: number;
    readonly provenance: MaterialsExplorerMeshProvenance;
    readonly rationale: BilingualText;
}

export interface MaterialsExplorerPreset {
    readonly id: MaterialsExplorerPresetId;
    readonly regimeId: MaterialsExplorerRegimeId;
    readonly materialSystem: MaterialsExplorerMaterialSystem;
    readonly tier: MaterialsExplorerPresetTier;
    readonly name: BilingualText;
    readonly formula: string;
    readonly sampleForm: BilingualText;
    readonly isBulkCrystal: boolean;
    readonly sourceDataset: MaterialsExplorerSourceDataset;
    readonly citation: Readonly<MaterialsExplorerCitation>;
    readonly description: BilingualText;
    readonly params: Readonly<
        Required<
            Pick<
                MaterialsExplorerParameters,
                | 'M_s'
                | 'A_ex'
                | 'K_u1'
                | 'K_s'
                | 'D'
                | 'D_type'
                | 'D_sign_convention'
                | 'D_s'
                | 'alpha'
                | 'g_factor'
                | 'thickness_m'
                | 'temperature_K'
            >
        >
    >;
    /** Optional explicit provenance tag when `thickness_m` comes from `'author-thesis-setup'` rather than printed paper text. */
    readonly thicknessProvenance?: ParameterSourceKind;
    readonly provenance: Readonly<MaterialsExplorerParameterProvenanceMap>;
    readonly caveats: readonly MaterialsExplorerCaveat[];
    /**
     * Verified 7-smooth MuMax3 mesh recommendation for presets with a complete
     * `{ M_s, A_ex, K_u1 }` core tuple; `null` for partial presets lacking a
     * verified controlling continuum length scale.
     */
    readonly recommendedMesh: Readonly<MaterialsExplorerMeshRecommendation> | null;
}

export interface MaterialsExplorerRegimeGroup {
    readonly regimeId: MaterialsExplorerRegimeId;
    readonly materialSystem: MaterialsExplorerMaterialSystem;
    readonly label: BilingualText;
    readonly formula: string;
    readonly targetTemperatureLabel: BilingualText;
    readonly defaultPresetId: MaterialsExplorerPresetId;
    readonly featuredPresetIds: readonly MaterialsExplorerPresetId[];
    readonly presetIds: readonly MaterialsExplorerPresetId[];
    readonly completeCorePresetIds: readonly MaterialsExplorerPresetId[];
    readonly coverageSummary: BilingualText;
}

export interface MaterialsExplorerEvaluationOutput {
    valid: boolean;
    completeness: MaterialsExplorerCompleteness;
    presentParameters: readonly MaterialsExplorerParameterKey[];
    missingParameters: readonly MaterialsExplorerParameterKey[];
    demag: DemagFactorsResult;
    easyAxisRegime: MaterialsExplorerEasyAxisRegime;
    chiralRegime: MaterialsExplorerChiralRegime;

    /** Gyromagnetic ratio gammaLL [rad/(s*T)] resolved strictly from g_factor when present. */
    gammaLL: QuantityResult;
    /** DMI magnitude |D| [J/m^2] when D is present. */
    D_abs: QuantityResult;
    /** Magnetostatic shape energy scale K_d = 0.5 * mu_0 * M_s^2 [J/m^3]. */
    K_d: QuantityResult;
    /** Effective perpendicular anisotropy K_eff = K_u1 - dN * K_d [J/m^3]. */
    K_eff: QuantityResult;
    /** Magnetostatic quality factor Q = 2 * K_u1 / (mu_0 * M_s^2). */
    Q: QuantityResult;

    // Exchange lengths & spin-wave stiffness
    l_ex: QuantityResult;
    l_ex_alt: QuantityResult;
    /** Field-form spin-wave exchange stiffness D_ex = 2 * A_ex / M_s [T*m^2]. */
    D_ex_T_m2: QuantityResult;

    // Bare crystalline scales (gated strictly on K_u1 > 0 and A_ex > 0)
    Delta_0: QuantityResult;
    delta_w_bare: QuantityResult;
    sigma_0_bare: QuantityResult;
    t_c: QuantityResult;
    l_c_bare: QuantityResult;
    R_sd: QuantityResult;

    // Effective PMA scales (gated strictly on K_eff > 0 and A_ex > 0)
    Delta_eff: QuantityResult;
    delta_DW: QuantityResult;
    sigma_0: QuantityResult;
    sigma_DW: QuantityResult;
    D_c: QuantityResult;
    kappa: QuantityResult;
    l_c_0: QuantityResult;
    l_c: QuantityResult;
    t_over_l_c_0: QuantityResult;
    t_over_l_c: QuantityResult;

    // Pure DMI scales (gated strictly on D != null, |D| > 0, and A_ex > 0)
    xi_DMI: QuantityResult;
    L_D: QuantityResult;
    Q_sp: QuantityResult;

    // Characteristic & critical magnetic fields [T]
    B_s: QuantityResult;
    B_K: QuantityResult;
    B_Keff: QuantityResult;
    B_DMI: QuantityResult;
    B_D: QuantityResult;
    B_W_0: QuantityResult;
    B_W_DMI: QuantityResult;
    B_sw: QuantityResult;
}

export interface CoreStaticResolutionOptions {
    /** Explicit caller overrides for missing or unmeasured parameters (SI base units). */
    overrides?: {
        M_s?: number;
        A_ex?: number;
        K_u1?: number;
        D?: number;
        D_type?: MaterialsExplorerDmiType | null;
        alpha?: number;
        t?: number;
        demagMode?: DemagMode;
        dimensions?: PrismDimensions;
        theta_B_deg?: number;
    };
    /**
     * When true, explicitly substitutes 0 for unmeasured (`null`) optional DMI `D`
     * and/or Gilbert damping `alpha` in 1D `CoreStaticInput` evaluations, recording
     * each substitution in `assumedZeroFields`.
     * Defaults to `false` so unmeasured `D` or `alpha` is never silently treated as 0.
     * Note: for `.mx3` LLG script generation or FMR dynamics (where `alpha = 0` disables
     * dissipation and `D != 0` requires `D_type` symmetry), use `resolvePresetMx3MaterialInput`.
     */
    assumeZeroForUnmeasuredOptional?: boolean;
}

export type CoreStaticResolutionResult =
    | {
          readonly ok: true;
          readonly input: Readonly<CoreStaticInput>;
          readonly assumedZeroFields: readonly ('D' | 'alpha')[];
          readonly warnings: readonly string[];
      }
    | {
          readonly ok: false;
          readonly error: string;
          readonly missingRequiredFields: readonly ('M_s' | 'A_ex' | 'K_u1')[];
          readonly unmeasuredOptionalFields: readonly ('D' | 'alpha')[];
      };

export type Mx3AssumedDefaultTag = 'D=0' | 'gamma=mumax3' | 'gamma=codata';

export type Mx3MissingFieldTag =
    | 'M_s'
    | 'A_ex'
    | 'K_u1'
    | 'D'
    | 'D_type'
    | 'alpha'
    | 'g_factor';

export interface Mx3MaterialResolutionOptions {
    /** Explicit caller overrides for MuMax3 material and gyromagnetic inputs (SI base units). */
    overrides?: {
        M_s?: number;
        A_ex?: number;
        K_u1?: number;
        anisU?: Vector3Tuple;
        D?: number;
        D_type?: MaterialsExplorerDmiType;
        alpha?: number;
        gamma?: GammaConfig;
    };
    /**
     * When true, explicitly sets `D_ind = 0` and `D_bulk = 0` if DMI `D` is unmeasured (`null`),
     * recording `'D=0'` in `assumedDefaults`. Defaults to `false`.
     * Note: Gilbert damping `alpha` is never defaulted to 0 for `.mx3` scripts because
     * `alpha <= 0` disables LLG energy dissipation (`MX3_UNPHYSICAL_ALPHA`).
     */
    assumeZeroForUnmeasuredDmi?: boolean;
    /**
     * Explicit gyromagnetic ratio fallback convention when `g_factor` is unmeasured (`null`)
     * and `overrides.gamma` is not provided. When omitted, unmeasured `g_factor` blocks
     * promotion rather than silently adopting MuMax3's built-in `GammaLL`.
     */
    fallbackGammaMode?: 'mumax3' | 'codata';
}

export type Mx3MaterialResolutionResult =
    | {
          readonly ok: true;
          readonly material: Readonly<Mx3CodegenInput['material']>;
          readonly assumedDefaults: readonly Mx3AssumedDefaultTag[];
          readonly warnings: readonly string[];
      }
    | {
          readonly ok: false;
          readonly error: string;
          readonly missingFields: readonly Mx3MissingFieldTag[];
      };

/** All 10 patchable material, surface, geometry, and bath fields tracked by `buildPartialPresetPatch`. */
export type PartialPresetFieldKey =
    | MaterialsExplorerParameterKey
    | 'thickness_m'
    | 'temperature_K';

/** Primary 1D/3D solver and dynamics form fields (excluding auxiliary surface constants `K_s` and `D_s`). */
export type PartialPresetSolverFieldKey =
    | 'M_s'
    | 'A_ex'
    | 'K_u1'
    | 'D'
    | 'alpha'
    | 'g_factor'
    | 'thickness_m'
    | 'temperature_K';

/**
 * Immutable calculator state patch returned by `buildPartialPresetPatch`.
 * Every key present in `patch` holds a verified finite non-null SI value (including
 * explicit `0` such as `K_u1 = 0` or `D = 0`). Unmeasured (`null`) preset fields are
 * strictly omitted from `patch` so carried-over Stage 3 form values are never overwritten
 * with silent zeros.
 */
export interface PartialPresetCalculatorPatch {
    readonly M_s?: number;
    readonly A_ex?: number;
    readonly K_u1?: number;
    readonly K_s?: number;
    readonly D?: number;
    readonly D_ind?: number;
    readonly D_bulk?: number;
    readonly D_type?: MaterialsExplorerDmiType;
    readonly D_sign_convention?: MaterialsExplorerDmiSignConvention | null;
    readonly D_s?: number;
    readonly alpha?: number;
    readonly g_factor?: number;
    readonly gamma?: Readonly<GammaConfig>;
    readonly thickness_m?: number;
    readonly t?: number;
    readonly temperature_K?: number;
}

/** Bilingual mixed-state UI instruction payload accompanying a partial preset patch. */
export interface PartialPresetMixedStateNotice {
    /** Instructs Stage 3 UI to clear any single-source literature preset badge when mixing with prior inputs. */
    readonly clearSingleSourceBadge: boolean;
    /** Exact fields omitted from `patch` that retain carried-over UI values and must be highlighted. */
    readonly highlightCarriedOverFields: readonly PartialPresetFieldKey[];
    /** Subset of `highlightCarriedOverFields` belonging to primary 1D/3D solver inputs. */
    readonly highlightCarriedOverSolverFields: readonly PartialPresetSolverFieldKey[];
    /** Concise bilingual banner headline. */
    readonly headline: BilingualText;
    /** Detailed bilingual warning listing untouched carried-over fields. */
    readonly body: BilingualText;
    /** Optional bilingual chirality-sign advisory when non-zero `D` comes from a `'magnitude-only'` fit. */
    readonly chiralitySignNote: BilingualText | null;
}

/** Optional context for `buildPartialPresetPatch` when merging onto an existing Stage 3 calculator form state. */
export interface PartialPresetPatchOptions {
    /**
     * Prior calculator state before applying `patch` (accepts `MaterialsExplorerParameters`
     * or `PartialPresetCalculatorPatch` fields, including `D_ind`/`D_bulk`, `t`, and `gamma` aliases).
     * When provided, `highlightCarriedOverFields` narrows strictly to `unmeasuredFields` that actually
     * hold non-null values in `currentState`, and `clearSingleSourceBadge` stays `false` when a
     * verified single-source catalog preset (`presetId !== null`) leaves zero prior fields carried over.
     * When omitted, `buildPartialPresetPatch` conservatively flags all `unmeasuredFields`.
     */
    readonly currentState?: Readonly<
        MaterialsExplorerParameters &
            Partial<{
                D_ind: number | null;
                D_bulk: number | null;
                gamma: Readonly<GammaConfig> | null;
                t: number | null;
            }>
    >;
}

export type PartialPresetPatchResult =
    | {
          readonly ok: true;
          readonly presetId: MaterialsExplorerPresetId | null;
          readonly isPartial: boolean;
          readonly patch: Readonly<PartialPresetCalculatorPatch>;
          readonly appliedFields: readonly PartialPresetFieldKey[];
          readonly unmeasuredFields: readonly PartialPresetFieldKey[];
          readonly unmeasuredSolverFields: readonly PartialPresetSolverFieldKey[];
          readonly mixedStateWarning: Readonly<PartialPresetMixedStateNotice>;
      }
    | {
          readonly ok: false;
          readonly error: string;
          readonly errorBilingual: BilingualText;
      };

// ---------------------------------------------------------------------------
// 2. Citation-Backed Preset Catalog (33 Single-Source Presets across 6 Regimes)
//    - 26/26 rows from materials_explorer_params.csv ('primary-literature-audit')
//    - 6 paired exp/sim Fe3GaTe2 rows from fe3gate2_published_params.csv ('fe3gate2-project-audit')
//    - 1 published Fe3GeTe2 simulation row from Garland et al. 2025 ('fe3gete2-project-audit')
// ---------------------------------------------------------------------------

const UNMEASURED_KS: ParameterProvenance = deepFreeze({
    source: 'unmeasured',
    caveat: bi(
        'No explicit numerical surface anisotropy constant K_s [J/m^2] is reported in the primary source.',
        '原始文献未给出显式的表面各向异性常数 K_s [J/m^2] 数值。',
    ),
});

const UNMEASURED_DS: ParameterProvenance = deepFreeze({
    source: 'unmeasured',
    caveat: bi(
        'Thickness-normalized interfacial DMI constant D_s [J/m] is not separately reported.',
        '文献未单独列出厚度归一化的界面 DMI 常数 D_s [J/m]。',
    ),
});

export const MATERIALS_EXPLORER_REGIME_IDS: readonly MaterialsExplorerRegimeId[] = Object.freeze([
    'permalloy-300k',
    'pt-co-300k',
    'yig-300k',
    'fe3gate2-300k',
    'fe3gate2-2k',
    'fe3gete2-low-t',
]);

function buildMetaxas2007Preset(spec: {
    id: MaterialsExplorerPresetId;
    tier: MaterialsExplorerPresetTier;
    t_nm_str: string;
    thickness_m: number;
    M_s: number;
    A_ex: number;
    K_u1: number;
    Keff_MJ_str: string;
    TC_K: number;
    alpha: number;
    steadyAlphaBound: string;
    printedBlochDelta_nm: string;
    thinFilmDeltaEff_nm: string;
    lex_nm: string;
}): MaterialsExplorerPreset {
    return {
        id: spec.id,
        regimeId: 'pt-co-300k',
        materialSystem: 'Pt/Co',
        tier: spec.tier,
        name: bi(
            `Pt/Co/Pt 300 K t = ${spec.t_nm_str} nm (Metaxas et al. 2007 Domain-Wall Mobility)`,
            `Pt/Co/Pt 300 K t = ${spec.t_nm_str} nm（Metaxas 等 2007 畴壁迁移率实验）`,
        ),
        formula: 'Pt/Co/Pt',
        sampleForm: bi(
            `Sputtered symmetric Pt(4.5 nm)/Co(${spec.t_nm_str} nm)/Pt(3.5 nm) continuous film`,
            `溅射对称 Pt(4.5 nm)/Co(${spec.t_nm_str} nm)/Pt(3.5 nm) 连续薄膜`,
        ),
        isBulkCrystal: false,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'Metaxas et al. (2007)',
            journalReference: 'Phys. Rev. Lett. 99, 217208 (2007)',
            doi: '10.1103/PhysRevLett.99.217208',
            canonicalUrl: 'https://doi.org/10.1103/PhysRevLett.99.217208',
            sourceLocator: `Table I (pp. 1-3, t_Co = ${spec.t_nm_str} nm row)`,
        },
        description: bi(
            `Room-temperature characterization of perpendicular anisotropy and precessional domain-wall mobility in symmetric sputtered Pt/Co(${spec.t_nm_str} nm)/Pt ultrathin films.`,
            `对称溅射超薄膜 Pt/Co(${spec.t_nm_str} nm)/Pt 在室温下的垂直磁各向异性与进动流区畴壁迁移率实验参数集。`,
        ),
        params: {
            M_s: spec.M_s,
            A_ex: spec.A_ex,
            K_u1: spec.K_u1,
            K_s: null,
            D: null,
            D_type: null,
            D_sign_convention: null,
            D_s: null,
            alpha: spec.alpha,
            g_factor: 2.001342,
            thickness_m: spec.thickness_m,
            temperature_K: 300,
        },
        provenance: {
            M_s: {
                source: 'experiment',
                method: bi(
                    `Room-temperature magnetometry on Pt(4.5)/Co(${spec.t_nm_str})/Pt(3.5) (${(spec.M_s / 1e6).toFixed(2)}e6 A/m).`,
                    `Pt(4.5)/Co(${spec.t_nm_str})/Pt(3.5) 室温磁测量（${(spec.M_s / 1e6).toFixed(2)}e6 A/m）。`,
                ),
            },
            A_ex: {
                source: 'micromagnetic-fit',
                method: bi(
                    `Estimated from measured Curie temperature (T_C = ${spec.TC_K} K) via Bruno (1992) 2D thin-film theory rather than direct spin-wave spectroscopy.`,
                    `由实测居里温度（T_C = ${spec.TC_K} K）结合 Bruno (1992) 二维薄膜理论估算，非自旋波色散直接测量。`,
                ),
            },
            K_u1: {
                source: 'derived-conversion',
                method: bi(
                    `Reconstructed via K_u1 = K_eff + 0.5 * mu_0 * M_s^2 from reported effective anisotropy K_eff = ${spec.Keff_MJ_str} MJ/m^3.`,
                    `由文献给出的有效各向异性 K_eff = ${spec.Keff_MJ_str} MJ/m^3 按 K_u1 = K_eff + 0.5 * mu_0 * M_s^2 还原。`,
                ),
                caveat: bi(
                    'Reported K_eff integrates first- and second-order perpendicular anisotropy contributions.',
                    '文献报道的 K_eff 合并了一阶与二阶垂直磁各向异性贡献。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'unmeasured',
                caveat: bi(
                    'Net interfacial DMI was not measured on this nominally symmetric Pt/Co/Pt trilayer and is kept null.',
                    '该名义对称 Pt/Co/Pt 三层膜未测量净界面 DMI（例如上下 Pt/Co 界面外延生长不对称残余项），故保留为 null。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'experiment',
                method: bi(
                    `Extracted from high-field precessional domain-wall flow mobility (alpha = ${spec.alpha.toFixed(2)}, preferred over steady-regime upper bound ${spec.steadyAlphaBound}).`,
                    `由高场进动流区畴壁迁移率拟合提取（alpha = ${spec.alpha.toFixed(2)}，优于稳态区上限值 ${spec.steadyAlphaBound}）。`,
                ),
            },
            g_factor: {
                source: 'assumed',
                method: bi(
                    'Converted from the assumed gyromagnetic ratio gamma = 1.76e7 Oe^-1 s^-1.',
                    '由文献假定的旋磁比 gamma = 1.76e7 Oe^-1 s^-1 换算得到。',
                ),
            },
        },
        caveats: [
            {
                kind: 'missing-parameters',
                summary: bi(
                    'Interfacial DMI D was not measured on this symmetric Pt/Co/Pt stack, so chiral stability ratio kappa remains undetermined without an explicit D input.',
                    '该对称 Pt/Co/Pt 叠层未测量界面 DMI 常数 D，若不显式给定 D，手性稳定度比值 kappa 保持待定 (na)。',
                ),
            },
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    `Table I in Metaxas et al. prints Bloch-wall width Delta = ${spec.printedBlochDelta_nm} nm including finite-thickness wall demagnetization N_y, whereas the thin-film expression sqrt(A_ex / K_eff) evaluates to ${spec.thinFilmDeltaEff_nm} nm.`,
                    `Metaxas 等人表 I 给出的 Bloch 畴壁宽度 Delta = ${spec.printedBlochDelta_nm} nm 计入了有限厚度畴壁退磁因子 N_y，而薄层公式 sqrt(A_ex / K_eff) 计算值为 ${spec.thinFilmDeltaEff_nm} nm。`,
                ),
            },
        ],
        recommendedMesh: {
            Nx: 256,
            Ny: 256,
            Nz: 1,
            dx: 1.5e-9,
            dy: 1.5e-9,
            dz: spec.thickness_m,
            provenance: 'calculator-recommended',
            rationale: bi(
                `Calculator-recommended 7-smooth ultrathin-film grid (no simulation mesh in this experimental paper) using 1.5 nm lateral cells (< 0.35 * l_ex where l_ex = ${spec.lex_nm} nm < Delta_eff = ${spec.thinFilmDeltaEff_nm} nm, cell aspect ratio <= 3.0).`,
                `计算器推荐的 7-smooth 超薄膜网格（该实验论文不含微磁模拟网格）：横向网格尺寸 1.5 nm（< 0.35 * l_ex，其中 l_ex = ${spec.lex_nm} nm < Delta_eff = ${spec.thinFilmDeltaEff_nm} nm，单元长宽比 <= 3.0）。`,
            ),
        },
    };
}

function buildBelmeguenai2015Preset(spec: {
    id: MaterialsExplorerPresetId;
    tier: MaterialsExplorerPresetTier;
    t_nm_str: string;
    thickness_m: number;
    M_s: number;
    mu0Ms_T_str: string;
    K_u1: number;
    mu0HKeff_bls_T_str: string;
    mu0Hsat_moke_T_str: string;
    D: number;
    D_s: number;
    extraCaveats?: readonly MaterialsExplorerCaveat[];
}): MaterialsExplorerPreset {
    return {
        id: spec.id,
        regimeId: 'pt-co-300k',
        materialSystem: 'Pt/Co',
        tier: spec.tier,
        name: bi(
            `Pt/Co/AlOx 300 K t = ${spec.t_nm_str} nm (Belmeguenai et al. 2015 BLS DMI)`,
            `Pt/Co/AlOx 300 K t = ${spec.t_nm_str} nm（Belmeguenai 等 2015 BLS 界面 DMI）`,
        ),
        formula: 'Pt/Co/AlOx',
        sampleForm: bi(
            `Sputtered Ta(3 nm)/Pt(3 nm)/Co(${spec.t_nm_str} nm)/AlOx(2 nm)/Pt(3 nm) film`,
            `溅射 Ta(3 nm)/Pt(3 nm)/Co(${spec.t_nm_str} nm)/AlOx(2 nm)/Pt(3 nm) 薄膜`,
        ),
        isBulkCrystal: false,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'Belmeguenai et al. (2015)',
            journalReference: 'Phys. Rev. B 91, 180405(R) (2015); Erratum Phys. Rev. B 91, 219902 (2015)',
            doi: '10.1103/PhysRevB.91.180405',
            canonicalUrl: 'https://doi.org/10.1103/PhysRevB.91.180405',
            sourceLocator: `Table I (pp. 1-4, t_Co = ${spec.t_nm_str} nm row); Erratum p. 1`,
        },
        description: bi(
            `Direct Damon-Eshbach Brillouin light scattering and SQUID/AGFM measurement of interfacial DMI (D_s = ${(spec.D_s * 1e12).toFixed(2)} pJ/m, left-handed cycloidal chirality) in Pt/Co(${spec.t_nm_str} nm)/AlOx at 300 K.`,
            `300 K 下通过 Damon-Eshbach 布里渊光散射 (BLS) 与 SQUID/AGFM 直接测定的 Pt/Co(${spec.t_nm_str} nm)/AlOx 界面 DMI 数据集（D_s = ${(spec.D_s * 1e12).toFixed(2)} pJ/m，左手摆线手性）。`,
        ),
        params: {
            M_s: spec.M_s,
            A_ex: null,
            K_u1: spec.K_u1,
            K_s: null,
            D: spec.D,
            D_type: 'interfacial',
            D_sign_convention: 'signed-chirality',
            D_s: spec.D_s,
            alpha: null,
            g_factor: 2.17,
            thickness_m: spec.thickness_m,
            temperature_K: 300,
        },
        provenance: {
            M_s: {
                source: 'experiment',
                method: bi(
                    `Converted from SQUID/AGFM saturation induction mu_0 * M_s = ${spec.mu0Ms_T_str} T.`,
                    `由 SQUID/AGFM 测得的饱和磁感应强度 mu_0 * M_s = ${spec.mu0Ms_T_str} T 换算得到。`,
                ),
            },
            A_ex: {
                source: 'unmeasured',
                caveat: bi(
                    'Exchange stiffness A_ex is not determined because the Stokes/anti-Stokes BLS frequency asymmetry is independent of A_ex.',
                    'Stokes/anti-Stokes 布里渊频移不对称性与 A_ex 无关，故该实验未测定交换刚度 A_ex。',
                ),
            },
            K_u1: {
                source: 'derived-conversion',
                method: bi(
                    `Converted from BLS effective anisotropy field mu_0 * H_Keff = ${spec.mu0HKeff_bls_T_str} T and mu_0 * M_s = ${spec.mu0Ms_T_str} T (companion p-MOKE H_sat = ${spec.mu0Hsat_moke_T_str} T).`,
                    `由 BLS 有效各向异性场 mu_0 * H_Keff = ${spec.mu0HKeff_bls_T_str} T 与 mu_0 * M_s = ${spec.mu0Ms_T_str} T 换算（对照静态 p-MOKE H_sat = ${spec.mu0Hsat_moke_T_str} T）。`,
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'experiment',
                method: bi(
                    `Damon-Eshbach BLS Stokes/anti-Stokes frequency shift (Table I magnitude ${Math.abs(spec.D * 1e3).toFixed(2)} mJ/m^2, reported with negative BLS sign convention for left-handed cycloids).`,
                    `Damon-Eshbach BLS 正反斯托克斯频移测定（表 I 幅值 ${Math.abs(spec.D * 1e3).toFixed(2)} mJ/m^2，按 BLS 符号约定记为负值以表征左手摆线手性）。`,
                ),
            },
            D_s: {
                source: 'experiment',
                method: bi(
                    `Thickness-normalized interfacial DMI constant D_s = D * t = ${(spec.D_s * 1e12).toFixed(2)} pJ/m (series mean -1.7 +/- 0.11 pJ/m across 0.6 to 1.2 nm).`,
                    `厚度归一化界面 DMI 常数 D_s = D * t = ${(spec.D_s * 1e12).toFixed(2)} pJ/m（0.6 至 1.2 nm 系列平均值 -1.7 +/- 0.11 pJ/m）。`,
                ),
            },
            alpha: {
                source: 'unmeasured',
                caveat: bi(
                    'Gilbert damping alpha was not fitted in this study; article prose quotes a typical 0.1 to 0.3 literature range.',
                    '本研究未拟合 Gilbert 阻尼因子 alpha（正文仅引用文献典型范围 0.1 至 0.3）。',
                ),
            },
            g_factor: {
                source: 'assumed',
                method: bi(
                    'Bulk Co value (g = 2.17) assumed in the BLS spin-wave dispersion model.',
                    'BLS 自旋波色散分析采用体相 Co 典型值 (g = 2.17)。',
                ),
            },
        },
        caveats: [
            {
                kind: 'missing-parameters',
                summary: bi(
                    'Both A_ex and alpha are unmeasured in this BLS study; exchange length l_ex, wall width Delta_eff, and critical DMI D_c require supplying A_ex explicitly.',
                    '本 BLS 研究未测定 A_ex 与 alpha；计算交换长度 l_ex、畴壁宽度 Delta_eff 及临界 DMI D_c 需显式补充 A_ex。',
                ),
            },
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'Sign-convention note: Belmeguenai et al. assign D < 0 to left-handed cycloids in Pt(bottom)/Co/AlOx, whereas MuMax3 Dind > 0 favors the same left-handed (outward Neel for -z core) chirality.',
                    '符号约定提示：Belmeguenai 等人对 Pt(底)/Co/AlOx 的左手摆线螺旋定义为 D < 0，而在 MuMax3 的 Lifshitz 泛函约定下，同一左手摆线（-z 核外向 Neel 手性）对应 Dind > 0。',
                ),
            },
            {
                kind: 'published-erratum-or-typo-verified',
                summary: bi(
                    'Verified against Erratum Phys. Rev. B 91, 219902 (2015), which corrected an inline DMI-field formula on p. 1 without altering any Table I numerical entries.',
                    '已核对勘误 Phys. Rev. B 91, 219902 (2015)：该勘误仅修正第 1 页行内 DMI 等效场公式，表 I 所有实验数值均未改动。',
                ),
            },
            ...(spec.extraCaveats ?? []),
        ],
        recommendedMesh: null,
    };
}

function buildKlingler2015Preset(spec: {
    id: MaterialsExplorerPresetId;
    tier: MaterialsExplorerPresetTier;
    sampleCode: 'E1' | 'E2' | 'E3';
    t_nm: number;
    t_um_str: string;
    M_s: number;
    A_ex: number;
    Dex_str: string;
}): MaterialsExplorerPreset {
    return {
        id: spec.id,
        regimeId: 'yig-300k',
        materialSystem: 'YIG',
        tier: spec.tier,
        name: bi(
            `YIG 300 K ${spec.t_um_str} um LPE Film ${spec.sampleCode} (Klingler et al. 2015 PSSW Exchange)`,
            `YIG 300 K ${spec.t_um_str} um 液相外延膜 ${spec.sampleCode}（Klingler 等 2015 PSSW 交换刚度）`,
        ),
        formula: 'Y3Fe5O12',
        sampleForm: bi(
            `Liquid-phase-epitaxy Pb-substituted YIG film (sample ${spec.sampleCode}, ${spec.t_nm} nm) on (111) GGG`,
            `生长于 (111) GGG 衬底上的掺 Pb 液相外延 YIG 薄膜（样品 ${spec.sampleCode}，厚度 ${spec.t_nm} nm）`,
        ),
        isBulkCrystal: false,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'Klingler et al. (2015)',
            journalReference: 'J. Phys. D: Appl. Phys. 48, 015001 (2015)',
            doi: '10.1088/0022-3727/48/1/015001',
            canonicalUrl: 'https://doi.org/10.1088/0022-3727/48/1/015001',
            sourceLocator: `Tables 1-2, Sec. 5 (pp. 2-4, sample ${spec.sampleCode} modified OOP fit)`,
        },
        description: bi(
            `Broadband PSSW FMR and VSM measurement of room-temperature exchange stiffness (A_ex = ${(spec.A_ex * 1e12).toFixed(3)} pJ/m on sample ${spec.sampleCode}; 3.7 +/- 0.4 pJ/m ensemble mean across E1 to E3) in LPE-grown YIG on (111) GGG.`,
            `(111) GGG 衬底上液相外延 YIG 薄膜的室温宽频驻波铁磁共振 (PSSW FMR) 与 VSM 交换刚度测定（样品 ${spec.sampleCode} 的 A_ex = ${(spec.A_ex * 1e12).toFixed(3)} pJ/m；E1 至 E3 平均值为 3.7 +/- 0.4 pJ/m）。`,
        ),
        params: {
            M_s: spec.M_s,
            A_ex: spec.A_ex,
            K_u1: null,
            K_s: null,
            D: null,
            D_type: null,
            D_sign_convention: null,
            D_s: null,
            alpha: null,
            g_factor: null,
            thickness_m: spec.t_nm * 1e-9,
            temperature_K: 300,
        },
        provenance: {
            M_s: {
                source: 'experiment',
                method: bi(
                    `Room-temperature VSM magnetometry on ${spec.t_um_str} um LPE sample ${spec.sampleCode} (${Math.round(spec.M_s / 1e3)} kA/m +/- 10%).`,
                    `${spec.t_um_str} um LPE 样品 ${spec.sampleCode} 的室温 VSM 磁测量（${Math.round(spec.M_s / 1e3)} kA/m +/- 10%）。`,
                ),
            },
            A_ex: {
                source: 'experiment',
                method: bi(
                    `Converted via A_ex = D_ex * M_s / 2 from modified out-of-plane PSSW spin-wave stiffness D_ex = ${spec.Dex_str} T*m^2 (ensemble mean across E1 to E3 is 3.7 +/- 0.4 pJ/m).`,
                    `由修正面外 PSSW 自旋波刚度 D_ex = ${spec.Dex_str} T*m^2 按 A_ex = D_ex * M_s / 2 换算（E1 至 E3 总体平均值 3.7 +/- 0.4 pJ/m）。`,
                ),
            },
            K_u1: {
                source: 'unmeasured',
                caveat: bi(
                    'Uniaxial and cubic anisotropy energy densities cancel in the modified PSSW mode-difference fit and are not tabulated.',
                    '修正 PSSW 模频差分拟合消去了各向异性项，文献未单独列出 K_u1 [J/m^3]。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'unmeasured',
                caveat: bi(
                    'DMI was not measured in this centrosymmetric garnet study (note the paper uses symbol D for spin-wave stiffness D_ex [T*m^2], not DMI) and is kept null.',
                    '该中心对称石榴石研究未测量界面或衬底诱导 DMI（注意原文符号 D 指代自旋波刚度 D_ex [T*m^2] 而非 DMI），故保留为 null。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'unmeasured',
                caveat: bi(
                    'Gilbert damping alpha is not reported in this exchange-stiffness study.',
                    '该交换刚度专题研究未测定 Gilbert 阻尼因子 alpha。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Spectroscopic g-factor is not separately tabulated.',
                    '文献未单独列出朗德 g 因子。',
                ),
            },
        },
        caveats: [
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    `Klingler et al. denote spin-wave exchange stiffness by D = 2 * A_ex / M_s = ${spec.Dex_str} T*m^2, which is distinct from Dzyaloshinskii-Moriya constant D [J/m^2].`,
                    `Klingler 等人用符号 D = 2 * A_ex / M_s = ${spec.Dex_str} T*m^2 表示自旋波交换刚度，切勿与 Dzyaloshinskii-Moriya 常数 D [J/m^2] 混淆。`,
                ),
            },
            {
                kind: 'cross-stack-or-temperature-mixing',
                summary: bi(
                    'Samples E1 to E3 are micron-thick LPE films with trace Pb incorporation ((Y_{1-x}Pb_x)_3Fe_5O_{12}, 0.005 <= x <= 0.015); note composition and thickness differences if compared with nanometer sputtered YIG films.',
                    '样品 E1 至 E3 为含微量 Pb 掺杂 ((Y_{1-x}Pb_x)_3Fe_5O_{12}, 0.005 <= x <= 0.015) 的微米级 LPE 厚膜；若与纳米级溅射纯 YIG 薄膜阻尼数据对比，需注意组分与厚度差异。',
                ),
            },
            {
                kind: 'multi-sublattice-approximation',
                summary: bi(
                    'Single-sublattice exchange stiffness A_ex represents an effective low-energy acoustic-branch continuum parameter for ferrimagnetic YIG.',
                    'YIG 为双亚晶格亚铁磁体，单一 A_ex 仅代表低能声学支磁振子的等效单亚晶格连续介质参数。',
                ),
            },
        ],
        recommendedMesh: null,
    };
}

export const MATERIALS_EXPLORER_PRESETS: Readonly<
    Record<MaterialsExplorerPresetId, MaterialsExplorerPreset>
> = {
    // -----------------------------------------------------------------------
    // Regime 1: Permalloy (300 K)
    // -----------------------------------------------------------------------
    'permalloy-300k-mumag-sp4': {
        id: 'permalloy-300k-mumag-sp4',
        regimeId: 'permalloy-300k',
        materialSystem: 'Permalloy',
        tier: 'featured',
        name: bi(
            'Permalloy 300 K (NIST muMAG Standard Problem #4 Benchmark)',
            '坡莫合金 300 K（NIST muMAG 标准问题 #4 基准）',
        ),
        formula: 'Ni80Fe20',
        sampleForm: bi(
            '500 x 125 x 3 nm thin-film rectangle',
            '500 x 125 x 3 nm 矩形薄膜单元',
        ),
        isBulkCrystal: false,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'Eicke & McMichael (2000), NIST muMAG SP#4',
            journalReference: 'NIST CTCMS muMAG Standard Problem #4 specification (2000)',
            doi: null,
            canonicalUrl: 'https://www.ctcms.nist.gov/~rdm/std4/spec4.html',
            sourceLocator: 'muMAG Standard Problem #4 specification pp. 1-2',
        },
        description: bi(
            'Community solver-validation benchmark modeling a soft in-plane Permalloy thin film with nominal room-temperature constants (M_s = 800 kA/m, A_ex = 13 pJ/m, K_u1 = 0, D = 0, alpha = 0.02) in an athermal deterministic LLG switching test.',
            '微磁学求解器通用验证基准：采用名义室温软磁坡莫合金常数（M_s = 800 kA/m, A_ex = 13 pJ/m, K_u1 = 0, D = 0, alpha = 0.02）的无热涨落确定性 LLG 翻转标准问题。',
        ),
        params: {
            M_s: 800000,
            A_ex: 1.3e-11,
            K_u1: 0,
            K_s: null,
            D: 0,
            D_type: 'none',
            D_sign_convention: 'none',
            D_s: null,
            alpha: 0.02,
            g_factor: 2.000725,
            thickness_m: 3.0e-9,
            temperature_K: null,
        },
        provenance: {
            M_s: {
                source: 'literature-benchmark',
                method: bi(
                    'Rounded Permalloy benchmark specification (800 emu/cm^3 = 8.0e5 A/m).',
                    'muMAG 标准问题约定的整数化坡莫合金饱和磁化强度（800 emu/cm^3 = 8.0e5 A/m）。',
                ),
            },
            A_ex: {
                source: 'literature-benchmark',
                method: bi(
                    'Rounded Permalloy benchmark specification (1.3e-6 erg/cm = 1.3e-11 J/m).',
                    'muMAG 标准问题约定的坡莫合金交换刚度（1.3e-6 erg/cm = 1.3e-11 J/m）。',
                ),
            },
            K_u1: {
                source: 'literature-benchmark',
                method: bi(
                    'Benchmark-defined zero magnetocrystalline anisotropy (K_u1 = 0 J/m^3).',
                    '标准问题规范显式设定磁晶各向异性为零（K_u1 = 0 J/m^3）。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'literature-benchmark',
                method: bi(
                    "Benchmark-defined zero DMI (D = 0 J/m^2, D_type = 'none') in the achiral SP#4 Hamiltonian.",
                    "无手性 SP#4 哈密顿量规范显式定义零 DMI（D = 0 J/m^2, D_type = 'none'）。",
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'literature-benchmark',
                method: bi(
                    'Deterministic relaxation benchmark damping value (alpha = 0.02).',
                    '确定性弛豫与翻转基准设定的阻尼系数（alpha = 0.02）。',
                ),
            },
            g_factor: {
                source: 'derived-conversion',
                method: bi(
                    'Converted directly from the SP#4 specification Gilbert gyromagnetic ratio gamma_0 = 2.211e5 m/(A*s) using mu_0 and mu_B/hbar.',
                    '由 SP#4 规范给定的 Gilbert 旋磁比 gamma_0 = 2.211e5 m/(A*s) 结合 mu_0 与 mu_B/hbar 直接换算。',
                ),
            },
        },
        caveats: [
            {
                kind: 'regime-temperature-gap',
                summary: bi(
                    'SP#4 is an athermal deterministic LLG benchmark without stochastic thermal noise; constants represent rounded nominal 300 K Permalloy values rather than a single measured specimen.',
                    'SP#4 为不含随机热场的无热确定性 LLG 基准，其参数代表整数化的名义 300 K 坡莫合金常数，而非单一样品实测值。',
                ),
            },
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'Measured 300 K sputtered Ni80Fe20 films typically exhibit lower damping (alpha ~ 0.007 to 0.008), higher spectroscopic g (~2.1), and ~10% lower M_s and A_ex than SP#4.',
                    '室温实测溅射 Ni80Fe20 薄膜通常具有更低的阻尼（alpha ~ 0.007 至 0.008）、更高的光谱 g 因子（~2.1），以及比 SP#4 低约 10% 的 M_s 与 A_ex。',
                ),
            },
        ],
        recommendedMesh: {
            Nx: 256,
            Ny: 64,
            Nz: 2,
            dx: 1.953125e-9,
            dy: 1.953125e-9,
            dz: 1.5e-9,
            provenance: 'calculator-recommended',
            rationale: bi(
                'Calculator-recommended 7-smooth grid preserving the exact 500 x 125 x 3 nm SP#4 prism with 1.95 nm lateral cells (< 0.35 * l_ex where l_ex = 5.686 nm; refines the 128 x 32 x 1 3.91 nm grid used in MuMax3 Sec. V.D).',
                '计算器推荐的 7-smooth 网格：严格保持 500 x 125 x 3 nm SP#4 几何尺寸，横向单元 1.95 nm（< 0.35 * l_ex，l_ex = 5.686 nm；较 MuMax3 文献第 V.D 节的 128 x 32 x 1、3.91 nm 网格进一步加密）。',
            ),
        },
    },

    'permalloy-300k-vansteenkiste-2014-sp4': {
        id: 'permalloy-300k-vansteenkiste-2014-sp4',
        regimeId: 'permalloy-300k',
        materialSystem: 'Permalloy',
        tier: 'extended-series',
        name: bi(
            'Permalloy 300 K (Vansteenkiste et al. 2014 MuMax3 SP#4 Citation)',
            '坡莫合金 300 K（Vansteenkiste 等 2014 MuMax3 SP#4 引用记录）',
        ),
        formula: 'Ni80Fe20',
        sampleForm: bi(
            '500 x 125 x 3 nm thin-film rectangle (MuMax3 Sec. V.D)',
            '500 x 125 x 3 nm 矩形薄膜（MuMax3 第 V.D 节）',
        ),
        isBulkCrystal: false,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'Vansteenkiste et al. (2014)',
            journalReference: 'AIP Advances 4, 107133 (2014)',
            doi: '10.1063/1.4899186',
            canonicalUrl: 'https://doi.org/10.1063/1.4899186',
            sourceLocator: 'Sec. V.D (p. 107133-16); Sec. III.H (pp. 107133-11 to 107133-12)',
        },
        description: bi(
            'Secondary solver-verification record quoting muMAG SP#4 M_s = 800 kA/m and A_ex = 13 pJ/m in Sec. V.D while omitting explicit printing of K_u1 and alpha in that section text.',
            'MuMax3 求解器验证文献第 V.D 节对 muMAG SP#4 的二次引用记录：正文仅列出 M_s = 800 kA/m 与 A_ex = 13 pJ/m，未在该节显式印出 K_u1 与 alpha。',
        ),
        params: {
            M_s: 800000,
            A_ex: 1.3e-11,
            K_u1: null,
            K_s: null,
            D: null,
            D_type: null,
            D_sign_convention: null,
            D_s: null,
            alpha: null,
            g_factor: null,
            thickness_m: 3.0e-9,
            temperature_K: null,
        },
        provenance: {
            M_s: {
                source: 'secondary-citation',
                method: bi(
                    'Quoted from the NIST muMAG Standard Problem #4 specification (8.0e5 A/m).',
                    '转引自 NIST muMAG 标准问题 #4 规范（8.0e5 A/m）。',
                ),
                upstreamCitation: 'Eicke & McMichael (2000), NIST CTCMS muMAG Standard Problem #4',
            },
            A_ex: {
                source: 'secondary-citation',
                method: bi(
                    'Quoted from the NIST muMAG Standard Problem #4 specification (1.3e-11 J/m).',
                    '转引自 NIST muMAG 标准问题 #4 规范（1.3e-11 J/m）。',
                ),
                upstreamCitation: 'Eicke & McMichael (2000), NIST CTCMS muMAG Standard Problem #4',
            },
            K_u1: {
                source: 'unmeasured',
                caveat: bi(
                    'Not explicitly printed in Sec. V.D prose (defined as 0 in upstream muMAG SP#4).',
                    '第 V.D 节正文未显式印出（上游 muMAG SP#4 规范定义为 0）。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'unmeasured',
                caveat: bi(
                    'Not printed in Sec. V.D prose and kept null on this secondary-citation record.',
                    '第 V.D 节正文未提及 DMI 项，本二次引用记录保留为 null。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'unmeasured',
                caveat: bi(
                    'Not printed in Sec. V.D prose (other Permalloy examples in the same paper vary alpha across 0.01, 0.05, and 0.1).',
                    '第 V.D 节正文未印出（同文其他坡莫合金算例分别使用了 alpha = 0.01、0.05 与 0.1）。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Uses MuMax3 built-in default GammaLL = 1.7595e11 rad/(s*T) without printing an explicit g-factor.',
                    '采用 MuMax3 内置默认旋磁比 GammaLL = 1.7595e11 rad/(s*T)，未单独列出 g 因子。',
                ),
            },
        },
        caveats: [
            {
                kind: 'secondary-citation-chain',
                summary: bi(
                    'Secondary citation to muMAG SP#4 that omits K_u1 and alpha in Sec. V.D text; use the primary NIST muMAG SP#4 preset for a complete zero-anisotropy, zero-DMI benchmark.',
                    '对 muMAG SP#4 的二次引用，第 V.D 节正文省略了 K_u1 与 alpha；若需完整的零各向异性、零 DMI 求解器基准，请选用 NIST muMAG SP#4 主预设。',
                ),
            },
            {
                kind: 'published-erratum-or-typo-verified',
                summary: bi(
                    'Pages 107133-11 to 107133-12 contain minor formatting typos in separate examples (A_ex unit printed as J/m^2 instead of J/m, current density j_z missing m^-2, and Fig. 8 Delta t missing its numerical mantissa).',
                    '原文第 107133-11 至 107133-12 页的其他算例存在排印笔误（A_ex 单位误印为 J/m^2、电流密度 j_z 漏印 m^-2、图 8 中 Delta t 漏印尾数）。',
                ),
            },
        ],
        recommendedMesh: null,
    },

    'permalloy-300k-yin-2015-fmr': {
        id: 'permalloy-300k-yin-2015-fmr',
        regimeId: 'permalloy-300k',
        materialSystem: 'Permalloy',
        tier: 'featured',
        name: bi(
            'Permalloy 300 K 100 nm Sputtered Film (Yin et al. 2015 FMR & PSSW)',
            '坡莫合金 300 K 100 nm 溅射薄膜（Yin 等 2015 FMR 与 PSSW 实验）',
        ),
        formula: 'Ni80Fe20',
        sampleForm: bi(
            'Co-sputtered Ni80Fe20 film (100 nm) capped with 10 nm SiO2',
            '10 nm SiO2 覆盖的共溅射 Ni80Fe20 薄膜（厚度 100 nm）',
        ),
        isBulkCrystal: false,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'Yin et al. (2015)',
            journalReference: 'Phys. Rev. B 92, 024427 (2015)',
            doi: '10.1103/PhysRevB.92.024427',
            canonicalUrl: 'https://doi.org/10.1103/PhysRevB.92.024427',
            sourceLocator: 'Secs. II-III, Table I (pp. 2-4)',
        },
        description: bi(
            'Room-temperature broadband FMR and first-order perpendicular standing spin-wave characterization of a 100 nm co-sputtered Ni80Fe20 reference film.',
            '100 nm 共溅射 Ni80Fe20 参比薄膜在 300 K 下的宽频铁磁共振 (FMR) 与一阶垂直驻波自旋波 (PSSW) 实验表征参数集。',
        ),
        params: {
            M_s: 720176.12,
            A_ex: 1.13e-11,
            K_u1: null,
            K_s: null,
            D: null,
            D_type: null,
            D_sign_convention: null,
            D_s: null,
            alpha: 0.0078,
            g_factor: 2.243459,
            thickness_m: 100e-9,
            temperature_K: 300,
        },
        provenance: {
            M_s: {
                source: 'experiment',
                method: bi(
                    "Converted from broadband FMR mu_0 * M_eff = 0.905 T under the authors' zero-perpendicular-anisotropy Kittel fit.",
                    '在作者 K_perp = 0 的 Kittel 拟合前提下，由宽频 FMR 测得的 mu_0 * M_eff = 0.905 T 换算得到。',
                ),
                caveat: bi(
                    'Couples saturation magnetization to any residual perpendicular strain or interface anisotropy.',
                    '该提取方式将饱和磁化强度与可能存在的残余垂直应变或界面各向异性耦合在一起。',
                ),
            },
            A_ex: {
                source: 'experiment',
                method: bi(
                    'Extracted from first-order PSSW resonance splitting assuming unpinned surface spins (11.30 +/- 0.15 pJ/m).',
                    '在表面自旋自由边界条件下由一阶 PSSW 共振分裂提取（11.30 +/- 0.15 pJ/m）。',
                ),
            },
            K_u1: {
                source: 'unmeasured',
                caveat: bi(
                    'Perpendicular uniaxial anisotropy was set to zero in the Kittel regression rather than measured independently.',
                    'Kittel 拟合中假定垂直各向异性为零，未独立分离测量 K_u1。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'unmeasured',
                caveat: bi(
                    'DMI was not measured in this polycrystalline centrosymmetric alloy FMR study and is kept null.',
                    '该多晶中心对称合金 FMR 研究未测量界面或缺陷 DMI，故保留为 null。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'experiment',
                method: bi(
                    'Broadband 3 to 16 GHz FMR linewidth slope ((7.8 +/- 0.2)e-3; companion 300 K DFT-CPA calculations report 0.0036 with phonons and 0.0040 with phonons plus magnons).',
                    '3 至 16 GHz 宽频 FMR 线宽斜率拟合（(7.8 +/- 0.2)e-3；同文 300 K DFT-CPA 理论值为纯声子散射 0.0036、声子加磁振子散射 0.0040）。',
                ),
            },
            g_factor: {
                source: 'experiment',
                method: bi(
                    'Converted from fitted gamma / (2*pi) = 31.4 +/- 0.2 GHz/T using mu_B / h.',
                    '由拟合旋磁比 gamma / (2*pi) = 31.4 +/- 0.2 GHz/T 结合 mu_B / h 换算。',
                ),
                caveat: bi(
                    'The fitted g = 2.2435 exceeds typical Permalloy values (g ~ 2.1), reflecting covariance between gamma and M_eff across a 3 to 16 GHz Kittel frequency window.',
                    '拟合得到的 g = 2.2435 高于坡莫合金典型值（g ~ 2.1），源于 3 至 16 GHz 有限频段内 Kittel 拟合中 gamma 与 M_eff 的参数协方差。',
                ),
            },
        },
        caveats: [
            {
                kind: 'missing-parameters',
                summary: bi(
                    'K_u1 and D were not measured independently; K_eff and Q remain undetermined unless an explicit K_u1 assumption (such as K_u1 = 0) is supplied.',
                    'K_u1 与 D 未独立测量；除非显式给定 K_u1 假设（如 K_u1 = 0），否则 K_eff 与品质因子 Q 保持待定 (na)。',
                ),
            },
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'Measured M_s (720.2 kA/m), A_ex (11.3 pJ/m), and alpha (0.0078) are 10%, 13%, and 61% lower than the nominal muMAG SP#4 benchmark.',
                    '实测 M_s (720.2 kA/m)、A_ex (11.3 pJ/m) 与 alpha (0.0078) 分别比名义 muMAG SP#4 基准低 10%、13% 与 61%。',
                ),
            },
        ],
        recommendedMesh: null,
    },

    // -----------------------------------------------------------------------
    // Regime 2: Pt/Co (300 K)
    // -----------------------------------------------------------------------
    'pt-co-300k-sampaio-2013': {
        id: 'pt-co-300k-sampaio-2013',
        regimeId: 'pt-co-300k',
        materialSystem: 'Pt/Co',
        tier: 'featured',
        name: bi(
            'Pt/Co/AlOx Skyrmion Benchmark (Sampaio et al. 2013 Simulation Constants)',
            'Pt/Co/AlOx 斯格明子模拟基准（Sampaio 等 2013 模拟参数集）',
        ),
        formula: 'Pt/Co/AlOx',
        sampleForm: bi(
            'Asymmetric Pt/Co(0.4 nm)/AlOx nanodisk (80 nm diameter)',
            '非对称 Pt/Co(0.4 nm)/AlOx 纳米圆盘（直径 80 nm）',
        ),
        isBulkCrystal: false,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'Sampaio et al. (2013)',
            journalReference: 'Nature Nanotechnology 8, 839-844 (2013)',
            doi: '10.1038/nnano.2013.210',
            canonicalUrl: 'https://doi.org/10.1038/nnano.2013.210',
            sourceLocator: 'Main pp. 839-840; Methods p. 843',
        },
        description: bi(
            'Standard ultrathin chiral-PMA simulation benchmark for isolated skyrmion nucleation and current-driven motion in asymmetric Pt/Co(0.4 nm)/AlOx nanostructures, pairing 300 K film constants with 0 K deterministic dynamics.',
            '非对称超薄膜 Pt/Co(0.4 nm)/AlOx 纳米结构中孤立斯格明子形核与电流驱动运动的经典手性 PMA 模拟基准（采用 300 K 薄膜常数开展 0 K 确定性动力学模拟）。',
        ),
        params: {
            M_s: 580000,
            A_ex: 1.5e-11,
            K_u1: 800000,
            K_s: null,
            D: 0.004,
            D_type: 'interfacial',
            D_sign_convention: 'signed-chirality',
            D_s: null,
            alpha: 0.3,
            g_factor: null,
            thickness_m: 0.4e-9,
            temperature_K: 0,
        },
        provenance: {
            M_s: {
                source: 'experiment',
                method: bi(
                    'SQUID magnetometry on sputtered Pt/Co(0.4 nm)/AlOx film (580 kA/m).',
                    '溅射 Pt/Co(0.4 nm)/AlOx 薄膜的 SQUID 磁测量值（580 kA/m）。',
                ),
            },
            A_ex: {
                source: 'secondary-citation',
                method: bi(
                    'Rounded value adopted from symmetric Pt/Co(0.5 to 0.8 nm)/Pt Curie-temperature estimates.',
                    '引自对称 Pt/Co(0.5 至 0.8 nm)/Pt 薄膜基于居里温度估算的交换刚度代表值。',
                ),
                upstreamCitation:
                    'Metaxas et al., Phys. Rev. Lett. 99, 217208 (2007) [DOI: 10.1103/PhysRevLett.99.217208]',
            },
            K_u1: {
                source: 'secondary-citation',
                method: bi(
                    'Total uniaxial perpendicular anisotropy K_u1 = 0.8 MJ/m^3 giving K_eff = 0.5886 MJ/m^3 (rounded to 0.6 MJ/m^3 in Methods).',
                    '总单轴垂直各向异性 K_u1 = 0.8 MJ/m^3，对应 K_eff = 0.5886 MJ/m^3（原文 Methods 四舍五入记为 0.6 MJ/m^3）。',
                ),
                upstreamCitation:
                    'Metaxas et al., Phys. Rev. Lett. 99, 217208 (2007) [DOI: 10.1103/PhysRevLett.99.217208]',
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'literature-benchmark',
                method: bi(
                    'Central interfacial DMI benchmark value (4 mJ/m^2, favoring outward Neel skyrmions for -z core in MuMax3 convention) within a 0 to 9 mJ/m^2 sweep; track motion runs use 3 mJ/m^2.',
                    '0 至 9 mJ/m^2 相图扫描中的界面 DMI 中心基准值（4 mJ/m^2，对应 MuMax3 约定下 -z 核外向 Neel 斯格明子）；跑道电流驱动模拟使用 3 mJ/m^2。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'secondary-citation',
                method: bi(
                    'Adopted from 300 K precessional domain-wall mobility fits on symmetric Pt/Co/Pt.',
                    '转引自对称 Pt/Co/Pt 薄膜在 300 K 下的进动畴壁迁移率拟合结果。',
                ),
                upstreamCitation:
                    'Metaxas et al., Phys. Rev. Lett. 99, 217208 (2007) [DOI: 10.1103/PhysRevLett.99.217208]',
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Lande g-factor is not specified separately from solver default gyromagnetic ratio.',
                    '未单独指定朗德 g 因子（使用微磁求解器默认旋磁比）。',
                ),
            },
        },
        caveats: [
            {
                kind: 'secondary-citation-chain',
                summary: bi(
                    'A_ex (15 pJ/m), K_u1 (0.8 MJ/m^3), and alpha (0.3) trace to Metaxas et al. (2007), where A_ex was estimated from T_C via a 2D thin-film model rather than spin-wave dispersion.',
                    'A_ex (15 pJ/m)、K_u1 (0.8 MJ/m^3) 与 alpha (0.3) 转引自 Metaxas 等 (2007)，其中 A_ex 系由居里温度 T_C 结合二维薄膜模型估算而非自旋波色散测量。',
                ),
            },
            {
                kind: 'cross-stack-or-temperature-mixing',
                summary: bi(
                    'Pairs SQUID M_s from 0.4 nm asymmetric Pt/Co/AlOx with 300 K constants from 0.5 to 0.8 nm symmetric Pt/Co/Pt inside 0 K OOMMF simulations; interfacial K_u1 and D scale ~1/t and require rescaling at other Co thicknesses.',
                    '将 0.4 nm 非对称 Pt/Co/AlOx 的 SQUID M_s 与 0.5 至 0.8 nm 对称 Pt/Co/Pt 的 300 K 参数结合用于 0 K 确定性 OOMMF 模拟；界面主导的 K_u1 与 D 随厚度近似按 1/t 标度，迁移至其他 Co 厚度时须重新标度。',
                ),
            },
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'At D = 4 mJ/m^2, kappa = |D| / D_c = 1.057 exceeds the infinite-film spiral threshold (D_c = 3.783 mJ/m^2), relying on 80 nm nanodisk edge confinement to stabilize an isolated skyrmion; use D = 3 mJ/m^2 (kappa = 0.793) for extended-film metastable skyrmions.',
                    '在 D = 4 mJ/m^2 时，kappa = |D| / D_c = 1.057 略高于无限大薄膜螺旋阈值（D_c = 3.783 mJ/m^2），孤立斯格明子依赖 80 nm 圆盘边界限制稳定；无限延展薄膜中的亚稳孤立斯格明子对应文中的 D = 3 mJ/m^2（kappa = 0.793）。',
                ),
            },
        ],
        recommendedMesh: {
            Nx: 64,
            Ny: 64,
            Nz: 1,
            dx: 1.25e-9,
            dy: 1.25e-9,
            dz: 0.4e-9,
            provenance: 'calculator-recommended',
            rationale: bi(
                'Calculator-recommended 7-smooth 80 x 80 x 0.4 nm nanodisk bounding grid with 1.25 nm lateral cells (< 0.25 * Delta_eff where Delta_eff = 5.048 nm, cell aspect ratio 3.125 <= 4).',
                '计算器推荐的 7-smooth 80 x 80 x 0.4 nm 纳米圆盘外接网格：横向单元尺寸 1.25 nm（< 0.25 * Delta_eff，其中 Delta_eff = 5.048 nm，单元长宽比 3.125 <= 4）。',
            ),
        },
    },

    'pt-co-300k-metaxas-2007-0p5nm': buildMetaxas2007Preset({
        id: 'pt-co-300k-metaxas-2007-0p5nm',
        tier: 'extended-series',
        t_nm_str: '0.5',
        thickness_m: 0.5e-9,
        M_s: 910000,
        A_ex: 1.4e-11,
        K_u1: 840310.6,
        Keff_MJ_str: '0.32',
        TC_K: 415,
        alpha: 0.27,
        steadyAlphaBound: '4.0',
        printedBlochDelta_nm: '6.2',
        thinFilmDeltaEff_nm: '6.614',
        lex_nm: '5.187',
    }),

    'pt-co-300k-metaxas-2007-0p6nm': buildMetaxas2007Preset({
        id: 'pt-co-300k-metaxas-2007-0p6nm',
        tier: 'extended-series',
        t_nm_str: '0.6',
        thickness_m: 0.6e-9,
        M_s: 1130000,
        A_ex: 1.6e-11,
        K_u1: 1252299.9,
        Keff_MJ_str: '0.45',
        TC_K: 470,
        alpha: 0.3,
        steadyAlphaBound: '3.7',
        printedBlochDelta_nm: '5.5',
        thinFilmDeltaEff_nm: '5.963',
        lex_nm: '4.466',
    }),

    'pt-co-300k-metaxas-2007-0p7nm': buildMetaxas2007Preset({
        id: 'pt-co-300k-metaxas-2007-0p7nm',
        tier: 'extended-series',
        t_nm_str: '0.7',
        thickness_m: 0.7e-9,
        M_s: 1200000,
        A_ex: 1.8e-11,
        K_u1: 1224778.7,
        Keff_MJ_str: '0.32',
        TC_K: 520,
        alpha: 0.32,
        steadyAlphaBound: '3.5',
        printedBlochDelta_nm: '6.7',
        thinFilmDeltaEff_nm: '7.500',
        lex_nm: '4.460',
    }),

    'pt-co-300k-metaxas-2007-0p8nm': buildMetaxas2007Preset({
        id: 'pt-co-300k-metaxas-2007-0p8nm',
        tier: 'extended-series',
        t_nm_str: '0.8',
        thickness_m: 0.8e-9,
        M_s: 1310000,
        A_ex: 2.2e-11,
        K_u1: 1278257.4,
        Keff_MJ_str: '0.20',
        TC_K: 570,
        alpha: 0.31,
        steadyAlphaBound: '3.5',
        printedBlochDelta_nm: '8.6',
        thinFilmDeltaEff_nm: '10.488',
        lex_nm: '4.517',
    }),

    'pt-co-300k-vansteenkiste-2014-thiaville': {
        id: 'pt-co-300k-vansteenkiste-2014-thiaville',
        regimeId: 'pt-co-300k',
        materialSystem: 'Pt/Co',
        tier: 'extended-series',
        name: bi(
            'Co/Pt 300 K t = 0.6 nm (Vansteenkiste et al. 2014 Fig. 6 Thiaville Strip)',
            'Co/Pt 300 K t = 0.6 nm（Vansteenkiste 等 2014 图 6 Thiaville 条带基准）',
        ),
        formula: 'Pt/Co',
        sampleForm: bi(
            '250 nm wide x 0.6 nm thick Co/Pt thin-film strip',
            '250 nm 宽 x 0.6 nm 厚的 Co/Pt 薄膜条带',
        ),
        isBulkCrystal: false,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'Vansteenkiste et al. (2014)',
            journalReference: 'AIP Advances 4, 107133 (2014)',
            doi: '10.1063/1.4899186',
            canonicalUrl: 'https://doi.org/10.1063/1.4899186',
            sourceLocator: 'Sec. III.D, Fig. 6 (p. 107133-8)',
        },
        description: bi(
            'Athermal MuMax3 chiral domain-wall verification benchmark adopting 0.6 nm Co/Pt PMA parameters from Thiaville et al. (2012) while sweeping interfacial DMI D across Fig. 6.',
            'MuMax3 无热手性畴壁验证基准：采用 Thiaville 等 (2012) 的 0.6 nm Co/Pt 垂直各向异性常数，并在图 6 中将界面 DMI 常数 D 作为连续扫描变量。',
        ),
        params: {
            M_s: 1100000,
            A_ex: 1.6e-11,
            K_u1: 1270000,
            K_s: null,
            D: null,
            D_type: null,
            D_sign_convention: null,
            D_s: null,
            alpha: null,
            g_factor: null,
            thickness_m: 0.6e-9,
            temperature_K: null,
        },
        provenance: {
            M_s: {
                source: 'secondary-citation',
                method: bi(
                    'Quoted Co/Pt benchmark saturation magnetization (1.1e6 A/m).',
                    '转引自 Co/Pt 基准的饱和磁化强度（1.1e6 A/m）。',
                ),
                upstreamCitation: 'Thiaville et al., Europhys. Lett. 100, 57002 (2012)',
            },
            A_ex: {
                source: 'secondary-citation',
                method: bi(
                    'Quoted Co/Pt benchmark exchange stiffness (1.6e-11 J/m).',
                    '转引自 Co/Pt 基准的交换刚度（1.6e-11 J/m）。',
                ),
                upstreamCitation: 'Thiaville et al., Europhys. Lett. 100, 57002 (2012)',
            },
            K_u1: {
                source: 'secondary-citation',
                method: bi(
                    'Quoted uniaxial perpendicular anisotropy K_u1 = 1.27 MJ/m^3.',
                    '转引自 Co/Pt 基准的单轴垂直各向异性 K_u1 = 1.27 MJ/m^3。',
                ),
                upstreamCitation: 'Thiaville et al., Europhys. Lett. 100, 57002 (2012)',
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'unmeasured',
                caveat: bi(
                    'Interfacial DMI D is swept as an independent variable in Fig. 6 rather than fixed to one material constant.',
                    '图 6 中界面 DMI 常数 D 作为自变量连续扫描，未固定为单一材料常数，故保留为 null。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'unmeasured',
                caveat: bi(
                    'Static energy-minimization benchmark; Gilbert damping alpha is not specified.',
                    '静态能量极小化畴壁构型基准，未指定阻尼因子 alpha。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Static wall-profile benchmark; Lande g-factor is not specified.',
                    '静态畴壁剖面基准，未指定朗德 g 因子。',
                ),
            },
        },
        caveats: [
            {
                kind: 'secondary-citation-chain',
                summary: bi(
                    'Secondary solver verification benchmark adopting M_s, A_ex, and K_u1 from Thiaville et al. (2012) without a single fixed DMI value or finite bath temperature.',
                    '转引 Thiaville 等 (2012) 中 M_s、A_ex 与 K_u1 的求解器验证算例，未设定单一固定 DMI 值或有限热浴温度。',
                ),
            },
        ],
        recommendedMesh: {
            Nx: 160,
            Ny: 160,
            Nz: 1,
            dx: 1.5625e-9,
            dy: 1.5625e-9,
            dz: 0.6e-9,
            provenance: 'calculator-recommended',
            rationale: bi(
                'Calculator-recommended 7-smooth grid preserving the 250 nm Fig. 6 strip width (160 x 1.5625 nm) with lateral cells < 0.35 * l_ex (l_ex = 4.588 nm < Delta_eff = 5.603 nm, aspect ratio 2.60 <= 4).',
                '计算器推荐的 7-smooth 网格：严格保持图 6 的 250 nm 条带宽度（160 x 1.5625 nm），横向单元 < 0.35 * l_ex（l_ex = 4.588 nm < Delta_eff = 5.603 nm，长宽比 2.60 <= 4）。',
            ),
        },
    },

    'pt-co-300k-belmeguenai-2015-0p6nm': buildBelmeguenai2015Preset({
        id: 'pt-co-300k-belmeguenai-2015-0p6nm',
        tier: 'featured',
        t_nm_str: '0.6',
        thickness_m: 0.6e-9,
        M_s: 1098169.1,
        mu0Ms_T_str: '1.38',
        K_u1: 1323293.8,
        mu0HKeff_bls_T_str: '1.03',
        mu0Hsat_moke_T_str: '0.95',
        D: -0.00271,
        D_s: -1.63e-12,
    }),

    'pt-co-300k-belmeguenai-2015-0p8nm': buildBelmeguenai2015Preset({
        id: 'pt-co-300k-belmeguenai-2015-0p8nm',
        tier: 'extended-series',
        t_nm_str: '0.8',
        thickness_m: 0.8e-9,
        M_s: 1177746.6,
        mu0Ms_T_str: '1.48',
        K_u1: 1383852.2,
        mu0HKeff_bls_T_str: '0.87',
        mu0Hsat_moke_T_str: '0.82',
        D: -0.00218,
        D_s: -1.75e-12,
    }),

    'pt-co-300k-belmeguenai-2015-0p9nm': buildBelmeguenai2015Preset({
        id: 'pt-co-300k-belmeguenai-2015-0p9nm',
        tier: 'extended-series',
        t_nm_str: '0.9',
        thickness_m: 0.9e-9,
        M_s: 1201619.8,
        mu0Ms_T_str: '1.51',
        K_u1: 1315773.7,
        mu0HKeff_bls_T_str: '0.68',
        mu0Hsat_moke_T_str: '0.75',
        D: -0.00188,
        D_s: -1.69e-12,
    }),

    'pt-co-300k-belmeguenai-2015-0p95nm': buildBelmeguenai2015Preset({
        id: 'pt-co-300k-belmeguenai-2015-0p95nm',
        tier: 'extended-series',
        t_nm_str: '0.95',
        thickness_m: 0.95e-9,
        M_s: 1336901.5,
        mu0Ms_T_str: '1.68',
        K_u1: 1363639.6,
        mu0HKeff_bls_T_str: '0.36',
        mu0Hsat_moke_T_str: '0.51',
        D: -0.00176,
        D_s: -1.67e-12,
        extraCaveats: [
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'At t_Co = 0.95 nm, BLS dynamic effective anisotropy field (mu_0 * H_Keff = 0.36 T -> K_u1 = 1.364 MJ/m^3) and static p-MOKE hard-axis saturation (mu_0 * H_sat = 0.51 T -> K_u1 = 1.464 MJ/m^3) differ by 0.15 T.',
                    '在 t_Co = 0.95 nm 处，BLS 动态有效各向异性场（mu_0 * H_Keff = 0.36 T -> K_u1 = 1.364 MJ/m^3）与静态 p-MOKE 难轴饱和场（mu_0 * H_sat = 0.51 T -> K_u1 = 1.464 MJ/m^3）相差 0.15 T。',
                ),
            },
        ],
    }),

    'pt-co-300k-belmeguenai-2015-1p2nm': buildBelmeguenai2015Preset({
        id: 'pt-co-300k-belmeguenai-2015-1p2nm',
        tier: 'extended-series',
        t_nm_str: '1.2',
        thickness_m: 1.2e-9,
        M_s: 1360774.8,
        mu0Ms_T_str: '1.71',
        K_u1: 1238305.0,
        mu0HKeff_bls_T_str: '0.11',
        mu0Hsat_moke_T_str: '0.10',
        D: -0.00157,
        D_s: -1.88e-12,
        extraCaveats: [
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'Approaches the perpendicular-to-in-plane spin-reorientation thickness: Q = 1.064 and K_eff = 74.84 kJ/m^3.',
                    '接近垂直向面内自旋重取向临界厚度：品质因子 Q = 1.064，有效各向异性 K_eff = 74.84 kJ/m^3。',
                ),
            },
        ],
    }),

    // -----------------------------------------------------------------------
    // Regime 3: YIG (300 K)
    // -----------------------------------------------------------------------
    'yig-300k-chang-2014-sputtered': {
        id: 'yig-300k-chang-2014-sputtered',
        regimeId: 'yig-300k',
        materialSystem: 'YIG',
        tier: 'featured',
        name: bi(
            'YIG 300 K 22.3 nm Sputtered Film OOP FMR (Chang et al. 2014 Ultra-Low Damping)',
            'YIG 300 K 22.3 nm 溅射薄膜面外 FMR（Chang 等 2014 超低阻尼）',
        ),
        formula: 'Y3Fe5O12',
        sampleForm: bi(
            'Room-temperature sputtered, O2-annealed YIG film (22.3 nm) on (111) GGG',
            '(111) GGG 衬底上室温溅射并氧气退火的 YIG 薄膜（厚度 22.3 nm）',
        ),
        isBulkCrystal: false,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'Chang et al. (2014)',
            journalReference: 'IEEE Magnetics Letters 5, 1-4 (2014)',
            doi: '10.1109/LMAG.2014.2350958',
            canonicalUrl: 'https://doi.org/10.1109/LMAG.2014.2350958',
            sourceLocator: 'Fig. 2, Table 2 (pp. 1-3, out-of-plane FMR)',
        },
        description: bi(
            'Out-of-plane broadband FMR characterization of nanometer-thick epitaxial sputtered Y3Fe5O12 on (111) GGG at 300 K demonstrating ultra-low intrinsic Gilbert damping (alpha = 8.58e-5) with two-magnon scattering symmetry-forbidden.',
            '300 K 下 (111) GGG 衬底上纳米级溅射外延 Y3Fe5O12 薄膜的面外宽频 FMR 表征：在双磁振子散射受对称性禁戒条件下测得超低本征阻尼（alpha = 8.58e-5）。',
        ),
        params: {
            M_s: 140533.81,
            A_ex: null,
            K_u1: null,
            K_s: null,
            D: null,
            D_type: null,
            D_sign_convention: null,
            D_s: null,
            alpha: 8.58e-5,
            g_factor: 2.021971,
            thickness_m: 22.3e-9,
            temperature_K: 300,
        },
        provenance: {
            M_s: {
                source: 'experiment',
                method: bi(
                    'Converted from out-of-plane FMR 4*pi*M_s = 1766 +/- 16 G (companion SQUID magnetometry gives 1795 +/- 18 G = 142.8 kA/m; in-plane FMR gives 1775 G).',
                    '由面外 FMR 测得的 4*pi*M_s = 1766 +/- 16 G 换算（同批 SQUID 测量值为 1795 +/- 18 G = 142.8 kA/m；面内 FMR 为 1775 G）。',
                ),
            },
            A_ex: {
                source: 'unmeasured',
                caveat: bi(
                    'Exchange stiffness A_ex is not determined by uniform-mode FMR on 22.3 nm films.',
                    '22.3 nm 薄膜的均匀进动模 FMR 未测定交换刚度 A_ex。',
                ),
            },
            K_u1: {
                source: 'unmeasured',
                caveat: bi(
                    'Magnetocrystalline and epitaxial strain anisotropy are not separated from 4*pi*M_eff.',
                    '未从有效退磁场 4*pi*M_eff 中独立分离磁晶与外延应变各向异性 K_u1。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'unmeasured',
                caveat: bi(
                    'Interfacial or substrate-induced DMI was not measured on this centrosymmetric garnet film and is kept null.',
                    '该中心对称石榴石薄膜研究未测量 GGG/YIG 界面诱导 DMI，故保留为 null。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'experiment',
                method: bi(
                    'Out-of-plane FMR linewidth slope ((8.58 +/- 0.21)e-5, preferred over in-plane 8.74e-5 where weak two-magnon scattering is permitted).',
                    '面外 FMR 线宽斜率拟合（(8.58 +/- 0.21)e-5，优于存在弱双磁振子散射的面内测量值 8.74e-5）。',
                ),
            },
            g_factor: {
                source: 'experiment',
                method: bi(
                    'Converted from out-of-plane FMR |gamma| = 2.83 +/- 0.01 MHz/Oe.',
                    '由面外 FMR 测得的 |gamma| = 2.83 +/- 0.01 MHz/Oe 换算得到。',
                ),
            },
        },
        caveats: [
            {
                kind: 'missing-parameters',
                summary: bi(
                    'A_ex, K_u1, and D are not measured in Chang et al. (2014); exchange length l_ex cannot be evaluated without supplying A_ex separately.',
                    'Chang 等 (2014) 未测量 A_ex、K_u1 与 D；在未单独给定 A_ex 时无法计算交换长度 l_ex。',
                ),
            },
            {
                kind: 'cross-stack-or-temperature-mixing',
                summary: bi(
                    'Do not silently merge this 22.3 nm sputtered pure YIG record with A_ex from Klingler et al. (2015), which characterizes 0.9 to 2.6 um Pb-substituted LPE films.',
                    '切勿将该 22.3 nm 溅射纯 YIG 数据与 Klingler 等 (2015) 的 0.9 至 2.6 um 掺 Pb 液相外延厚膜 A_ex 静默混用。',
                ),
            },
            {
                kind: 'multi-sublattice-approximation',
                summary: bi(
                    'YIG is a two-sublattice ferrimagnet (antiparallel tetrahedral and octahedral Fe3+ sites); single-sublattice continuum micromagnetics applies only to low-energy acoustic magnons well below the THz optical branch.',
                    'YIG 为四面体与八面体 Fe3+ 反平行耦合的双亚晶格亚铁磁体；单亚晶格连续微磁近似仅适用于远低于 THz 光学支的低能声学磁振子。',
                ),
            },
        ],
        recommendedMesh: null,
    },

    'yig-300k-chang-2014-sputtered-ip': {
        id: 'yig-300k-chang-2014-sputtered-ip',
        regimeId: 'yig-300k',
        materialSystem: 'YIG',
        tier: 'extended-series',
        name: bi(
            'YIG 300 K 22.3 nm Sputtered Film IP FMR (Chang et al. 2014 In-Plane Geometry)',
            'YIG 300 K 22.3 nm 溅射薄膜面内 FMR（Chang 等 2014 面内构型对照）',
        ),
        formula: 'Y3Fe5O12',
        sampleForm: bi(
            'Room-temperature sputtered, O2-annealed YIG film (22.3 nm) on (111) GGG',
            '(111) GGG 衬底上室温溅射并氧气退火的 YIG 薄膜（厚度 22.3 nm）',
        ),
        isBulkCrystal: false,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'Chang et al. (2014)',
            journalReference: 'IEEE Magnetics Letters 5, 1-4 (2014)',
            doi: '10.1109/LMAG.2014.2350958',
            canonicalUrl: 'https://doi.org/10.1109/LMAG.2014.2350958',
            sourceLocator: 'Fig. 2 (pp. 1-3, in-plane FMR)',
        },
        description: bi(
            'Companion in-plane broadband FMR dataset on the same 22.3 nm sputtered Y3Fe5O12 film at 300 K, capturing the +1.9% effective damping increase (alpha = 8.74e-5) when weak two-magnon scattering is allowed.',
            '同一 22.3 nm 溅射 Y3Fe5O12 薄膜在 300 K 下的面内宽频 FMR 对照数据集，展示允许弱双磁振子散射时有效阻尼小幅上升 +1.9%（alpha = 8.74e-5）。',
        ),
        params: {
            M_s: 141250.01,
            A_ex: null,
            K_u1: null,
            K_s: null,
            D: null,
            D_type: null,
            D_sign_convention: null,
            D_s: null,
            alpha: 8.74e-5,
            g_factor: 2.012683,
            thickness_m: 22.3e-9,
            temperature_K: 300,
        },
        provenance: {
            M_s: {
                source: 'experiment',
                method: bi(
                    'Converted from in-plane FMR 4*pi*M_s = 1775 +/- 8 G.',
                    '由面内 FMR 测得的 4*pi*M_s = 1775 +/- 8 G 换算得到。',
                ),
            },
            A_ex: {
                source: 'unmeasured',
                caveat: bi(
                    'Exchange stiffness A_ex is not determined in uniform-mode FMR.',
                    '均匀模 FMR 未测定交换刚度 A_ex。',
                ),
            },
            K_u1: {
                source: 'unmeasured',
                caveat: bi(
                    'Anisotropy energy density K_u1 is not separated from 4*pi*M_eff.',
                    '未从 4*pi*M_eff 中独立分离各向异性能密度 K_u1。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'unmeasured',
                caveat: bi(
                    'Interfacial DMI was not measured and is kept null.',
                    '未测量界面 DMI，保留为 null。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'experiment',
                method: bi(
                    'In-plane FMR linewidth slope ((8.74 +/- 0.33)e-5, 1.9% above OOP FMR due to weak two-magnon scattering; Delta H_0 = 6.35 +/- 0.02 Oe).',
                    '面内 FMR 线宽斜率拟合（(8.74 +/- 0.33)e-5，因弱双磁振子散射比面外 FMR 高 1.9%；非均匀展宽 Delta H_0 = 6.35 +/- 0.02 Oe）。',
                ),
            },
            g_factor: {
                source: 'experiment',
                method: bi(
                    'Converted from in-plane FMR |gamma| = 2.817 +/- 0.001 MHz/Oe.',
                    '由面内 FMR 测得的 |gamma| = 2.817 +/- 0.001 MHz/Oe 换算得到。',
                ),
            },
        },
        caveats: [
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'In-plane FMR allows weak two-magnon scattering, raising fitted alpha by 1.9% relative to the symmetry-protected out-of-plane FMR measurement on the same film.',
                    '面内 FMR 允许弱双磁振子散射，使得拟合 alpha 较同一薄膜受对称性保护的面外 FMR 高出 1.9%。',
                ),
            },
            {
                kind: 'missing-parameters',
                summary: bi(
                    'A_ex, K_u1, and D are not measured.',
                    '未测量 A_ex、K_u1 与 D。',
                ),
            },
            {
                kind: 'multi-sublattice-approximation',
                summary: bi(
                    'Effective single-sublattice acoustic-mode parametrization of two-sublattice ferrimagnetic YIG.',
                    '双亚晶格亚铁磁体 YIG 的低能声学支单亚晶格连续近似参数。',
                ),
            },
        ],
        recommendedMesh: null,
    },

    'yig-300k-klingler-2015-lpe-e1': buildKlingler2015Preset({
        id: 'yig-300k-klingler-2015-lpe-e1',
        tier: 'featured',
        sampleCode: 'E1',
        t_nm: 2590,
        t_um_str: '2.59',
        M_s: 141000,
        A_ex: 3.6519e-12,
        Dex_str: '5.18e-17',
    }),

    'yig-300k-klingler-2015-lpe-e2': buildKlingler2015Preset({
        id: 'yig-300k-klingler-2015-lpe-e2',
        tier: 'extended-series',
        sampleCode: 'E2',
        t_nm: 1590,
        t_um_str: '1.59',
        M_s: 136000,
        A_ex: 3.6312e-12,
        Dex_str: '5.34e-17',
    }),

    'yig-300k-klingler-2015-lpe-e3': buildKlingler2015Preset({
        id: 'yig-300k-klingler-2015-lpe-e3',
        tier: 'extended-series',
        sampleCode: 'E3',
        t_nm: 903,
        t_um_str: '0.903',
        M_s: 137000,
        A_ex: 3.63735e-12,
        Dex_str: '5.31e-17',
    }),

    // -----------------------------------------------------------------------
    // Regime 4: Fe3GaTe2 (300 K)
    // -----------------------------------------------------------------------
    'fe3gate2-300k-huang-2026-synapse-sim': {
        id: 'fe3gate2-300k-huang-2026-synapse-sim',
        regimeId: 'fe3gate2-300k',
        materialSystem: 'Fe3GaTe2',
        tier: 'featured',
        name: bi(
            'Pt/Fe3GaTe2 300 K Skyrmionic Synapse (Huang et al. 2026 MuMax3 Model)',
            'Pt/Fe3GaTe2 300 K 斯格明子人工突触（Huang 等 2026 MuMax3 模拟）',
        ),
        formula: 'Pt/Fe3GaTe2',
        sampleForm: bi(
            '60 nm Pt/Fe3GaTe2 continuum slab modeling 42 to 82 nm exfoliated Hall-bar devices',
            '模拟 42 至 82 nm 机械剥离霍尔器件的 60 nm Pt/Fe3GaTe2 连续介质平板',
        ),
        isBulkCrystal: false,
        sourceDataset: 'fe3gate2-project-audit',
        citation: {
            shortCitation: 'Huang et al. (2026)',
            journalReference: 'Advanced Materials 38(49), e20288 (2026)',
            doi: '10.1002/adma.202520288',
            canonicalUrl: 'https://doi.org/10.1002/adma.202520288',
            sourceLocator: 'Main pp. 4-5, 8-9 (Methods: Micromagnetic Simulation)',
        },
        description: bi(
            'Complete published MuMax3 parameter and mesh specification (1200 x 1200 x 60 nm^3 slab, 4 nm cubic cells, alpha = 0.02) modeling collective current-driven skyrmion-to-stripe transformation in room-temperature Pt/Fe3GaTe2 artificial synapses.',
            '室温 Pt/Fe3GaTe2 斯格明子人工突触的完整已发表 MuMax3 参数与网格规范（1200 x 1200 x 60 nm^3 平板，4 nm 立方网格，alpha = 0.02），重现电流脉冲驱动的斯格明子晶格向迷宫条纹畴集体相变。',
        ),
        params: {
            M_s: 376000,
            A_ex: 7.5e-12,
            K_u1: 200000,
            K_s: null,
            D: 0.00107,
            D_type: 'interfacial',
            D_sign_convention: 'signed-chirality',
            D_s: null,
            alpha: 0.02,
            g_factor: null,
            thickness_m: 60e-9,
            temperature_K: 300,
        },
        provenance: {
            M_s: {
                source: 'secondary-citation',
                method: bi(
                    'Reference saturation magnetization (3.76e5 A/m) printed in published simulation Methods (initialized at 4 K field cooling and Callen-Callen scaled during 300 K current-pulse dynamics).',
                    '已发表论文模拟方法给出的基准饱和磁化强度（3.76e5 A/m；用于 4 K 场冷初始化，并在 300 K 电流脉冲动力学中按 Callen-Callen 幂律热软化标度）。',
                ),
            },
            A_ex: {
                source: 'secondary-citation',
                method: bi(
                    'Continuum exchange stiffness (7.5 pJ/m) printed in published simulation Methods.',
                    '已发表论文模拟方法给出的连续介质交换刚度（7.5 pJ/m）。',
                ),
                caveat: bi(
                    'Exceeds C. Zhang et al. (2024) indirect domain-width estimate (0.70 pJ/m) by 10.7x.',
                    '较 C. Zhang 等 (2024) 基于条纹畴宽的间接估算值（0.70 pJ/m）高 10.7 倍。',
                ),
            },
            K_u1: {
                source: 'micromagnetic-fit',
                method: bi(
                    'Effective uniaxial anisotropy (0.20 MJ/m^3) printed in published simulation Methods to stabilize field-cooled skyrmion lattices near the stripe crossover (kappa = 0.92).',
                    '已发表论文模拟方法采用的有效单轴各向异性（0.20 MJ/m^3），用于在条纹畴相变边界附近（kappa = 0.92）稳定场冷斯格明子晶格。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'secondary-citation',
                method: bi(
                    'Interfacial-symmetry DMI (1.07 mJ/m^2, positive MuMax3 Dind favoring outward Neel walls) adopted in Pt/Fe3GaTe2 continuum modeling.',
                    'Pt/Fe3GaTe2 连续介质模拟采用的界面对称性 DMI（1.07 mJ/m^2，MuMax3 正号 Dind 对应 -z 核外向 Neel 畴壁）。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'assumed',
                method: bi(
                    'Gilbert damping alpha = 0.02 specified in published Methods for 300 K spin-torque switching dynamics.',
                    '已发表论文方法指定的 300 K 自旋矩动力学 Gilbert 阻尼因子（alpha = 0.02）。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Lande g-factor is not specified separately from MuMax3 built-in GammaLL.',
                    '未单独指定朗德 g 因子（采用 MuMax3 默认旋磁比 GammaLL）。',
                ),
            },
        },
        caveats: [
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'Published Methods print the reference constants (M_s = 376 kA/m, A_ex = 7.5 pJ/m, K_u1 = 0.20 MJ/m^3, D = 1.07 mJ/m^2) and state that 4 K field-cooling initialization scales A_ex ~ M_s^2 and K_u1 ~ M_s^3 to 300 K without printing the reduced ratio m in the article; the printed baseline constants are preserved here.',
                    '已发表论文 Methods 印出基准常数（M_s = 376 kA/m, A_ex = 7.5 pJ/m, K_u1 = 0.20 MJ/m^3, D = 1.07 mJ/m^2）并说明由 4 K 场冷初始化按 A_ex ~ M_s^2、K_u1 ~ M_s^3 标度至 300 K，但正文未印出约化磁化比 m；此处严格保留已发表基准值。',
                ),
            },
            {
                kind: 'secondary-citation-chain',
                summary: bi(
                    'Simulation K_u1 (0.20 MJ/m^3) is 3.95x below Lee et al. (2025) 300 K bulk magnetometry (0.79 MJ/m^3), while simulation A_ex (7.5 pJ/m) is 10.7x higher than C. Zhang et al. (2024) indirect domain-width estimate (0.70 pJ/m).',
                    '模拟 K_u1 (0.20 MJ/m^3) 比 Lee 等 (2025) 的 300 K 体相实测值 (0.79 MJ/m^3) 低 3.95 倍，而模拟 A_ex (7.5 pJ/m) 比 C. Zhang 等 (2024) 的畴宽间接估算值 (0.70 pJ/m) 高 10.7 倍。',
                ),
            },
            {
                kind: 'multi-sublattice-approximation',
                summary: bi(
                    'Couples interfacial SOT (theta_SH = 0.22, eta_FL = 0.08) and bulk Zhang-Li STT (Pol = 0.415) in a single-sublattice ferromagnetic continuum model.',
                    '在单亚晶格铁磁连续介质近似下耦合界面自旋轨道矩（theta_SH = 0.22, eta_FL = 0.08）与体相 Zhang-Li 自旋转移矩（Pol = 0.415）。',
                ),
            },
        ],
        recommendedMesh: {
            Nx: 300,
            Ny: 300,
            Nz: 15,
            dx: 4.0e-9,
            dy: 4.0e-9,
            dz: 4.0e-9,
            provenance: 'paper-reported',
            rationale: bi(
                'Verbatim paper-reported 7-smooth 1200 x 1200 x 60 nm^3 grid (300 x 300 x 15 cells, 4 x 4 x 4 nm^3) with max(dx,dy,dz)/Delta_eff = 0.487 < 0.50 (Delta_eff = 8.214 nm, l_ex = 9.189 nm); refine lateral cells to <= 2.5 nm if < 20 deg neighbor spin angle is desired on unscaled constants.',
                '原论文一字不差报道的 7-smooth 1200 x 1200 x 60 nm^3 网格（300 x 300 x 15 单元，4 x 4 x 4 nm^3），满足 max(dx,dy,dz)/Delta_eff = 0.487 < 0.50（Delta_eff = 8.214 nm, l_ex = 9.189 nm）；若在未热软化常数下要求相邻自旋夹角 < 20 deg，可将横向网格加密至 <= 2.5 nm。',
            ),
        },
    },

    'fe3gate2-300k-lee-2025-bulk-exp': {
        id: 'fe3gate2-300k-lee-2025-bulk-exp',
        regimeId: 'fe3gate2-300k',
        materialSystem: 'Fe3GaTe2',
        tier: 'featured',
        name: bi(
            'Fe2.99GaTe2 300 K Bulk Crystal (Lee et al. 2025 SQUID & Anisotropy)',
            'Fe2.99GaTe2 300 K 体单晶（Lee 等 2025 SQUID 与各向异性实验）',
        ),
        formula: 'Fe2.99GaTe2',
        sampleForm: bi(
            'CVT hexagonal P63/mmc bulk single crystal with local Fe2 vertical offsets',
            '具有局域 Fe2 垂直位移的 CVT 六方 P63/mmc 体单晶',
        ),
        isBulkCrystal: true,
        sourceDataset: 'fe3gate2-project-audit',
        citation: {
            shortCitation: 'Lee et al. (2025)',
            journalReference: 'ACS Nano 19, 28702-28718 (2025)',
            doi: '10.1021/acsnano.5c08312',
            canonicalUrl: 'https://doi.org/10.1021/acsnano.5c08312',
            sourceLocator: 'Main pp. 4, 9, 13; Supporting Information pp. 13-14',
        },
        description: bi(
            'Direct 300 K SQUID and tilted-field anomalous-Hall characterization of near-stoichiometric CVT Fe2.99GaTe2 (T_C ~ 360 K), reporting M_s = 295 kA/m and high room-temperature bulk anisotropy K_u1 = 0.79 MJ/m^3.',
            '近化学计量比 CVT Fe2.99GaTe2 单晶（T_C ~ 360 K）在 300 K 下的 SQUID 与倾角反常霍尔表征，直接测得 M_s = 295 kA/m 与高室温体相各向异性 K_u1 = 0.79 MJ/m^3。',
        ),
        params: {
            M_s: 295000,
            A_ex: null,
            K_u1: 790000,
            K_s: null,
            D: null,
            D_type: null,
            D_sign_convention: null,
            D_s: null,
            alpha: null,
            g_factor: null,
            thickness_m: null,
            temperature_K: 300,
        },
        provenance: {
            M_s: {
                source: 'experiment',
                method: bi(
                    '300 K SQUID magnetometry on CVT Fe2.99GaTe2 single crystal (2.95e5 A/m).',
                    'CVT Fe2.99GaTe2 单晶的 300 K SQUID 磁测量值（2.95e5 A/m）。',
                ),
            },
            A_ex: {
                source: 'unmeasured',
                caveat: bi(
                    'Lee et al. (2025) did not measure exchange stiffness A_ex experimentally at 300 K.',
                    'Lee 等 (2025) 未在实验中测定 300 K 交换刚度 A_ex。',
                ),
            },
            K_u1: {
                source: 'experiment',
                method: bi(
                    '300 K magnetocrystalline anisotropy (0.19 meV/Fe in Main p. 4, ~0.20 meV/Fe in SI p. 14 -> reported 7.9e5 J/m^3).',
                    '300 K 磁晶各向异性测量（正文第 4 页 0.19 meV/Fe，补充材料第 14 页 ~0.20 meV/Fe，对应报道值 7.9e5 J/m^3）。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'unmeasured',
                caveat: bi(
                    'Macroscopic bulk crystal has average P63/mmc centrosymmetry; local Fe2-offset DMI was modeled in MuMax3 rather than extracted as an independent bulk experimental number, so D is kept null.',
                    '宏观体单晶平均空间群为中心对称 P63/mmc；局域 Fe2 位移诱导的 DMI 系在配套 MuMax3 模拟中建模而非独立实验提取值，故此处保留为 null。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'unmeasured',
                caveat: bi(
                    'Gilbert damping alpha was not measured.',
                    '未测量 Gilbert 阻尼因子 alpha。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Spectroscopic g-factor was not measured.',
                    '未测量光谱 g 因子。',
                ),
            },
        },
        caveats: [
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    "Measured 300 K bulk anisotropy (0.79 MJ/m^3, Q = 14.45) is 2.63x higher than the reduced K_u1 = 0.30 MJ/m^3 used in the same article's room-temperature Neel-skyrmion MuMax3 simulation.",
                    '同篇论文中，300 K 体单晶实测各向异性（0.79 MJ/m^3，Q = 14.45）比其室温 Neel 斯格明子 MuMax3 模拟所采用的折减值 K_u1 = 0.30 MJ/m^3 高 2.63 倍（0.79 / 0.30 = 2.63x）。',
                ),
            },
            {
                kind: 'missing-parameters',
                summary: bi(
                    'A_ex, D, and alpha were not measured experimentally at 300 K in Lee et al. (2025), so continuum domain-wall widths require supplying A_ex explicitly.',
                    'Lee 等 (2025) 未在 300 K 下实验测量 A_ex、D 与 alpha，计算连续介质畴壁宽度需显式给定 A_ex。',
                ),
            },
        ],
        recommendedMesh: null,
    },

    'fe3gate2-300k-zhang-2022-bulk': {
        id: 'fe3gate2-300k-zhang-2022-bulk',
        regimeId: 'fe3gate2-300k',
        materialSystem: 'Fe3GaTe2',
        tier: 'extended-series',
        name: bi(
            'Fe3GaTe2 300 K Bulk Crystal (G. Zhang et al. 2022 Discovery Magnetometry)',
            'Fe3GaTe2 300 K 体单晶（G. Zhang 等 2022 发现论文磁测量）',
        ),
        formula: 'Fe3GaTe2',
        sampleForm: bi(
            'Self-flux hexagonal P63/mmc bulk single crystal',
            '自助熔剂法生长的六方 P63/mmc 体单晶',
        ),
        isBulkCrystal: true,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'G. Zhang et al. (2022)',
            journalReference: 'Nature Communications 13, 5067 (2022)',
            doi: '10.1038/s41467-022-32605-5',
            canonicalUrl: 'https://doi.org/10.1038/s41467-022-32605-5',
            sourceLocator: 'Fig. 2c-d (pp. 2-3, 6)',
        },
        description: bi(
            'Room-temperature bulk VSM characterization of intrinsic above-room-temperature 2D van der Waals ferromagnet Fe3GaTe2 (T_C ~ 350 to 380 K), establishing strong perpendicular magnetic anisotropy at 300 K.',
            '本征高于室温的二维范德瓦尔斯铁磁体 Fe3GaTe2（T_C ~ 350 至 380 K）发现论文中的 300 K 体单晶 VSM 表征，确立了强室温垂直磁各向异性。',
        ),
        params: {
            M_s: 293767.65,
            A_ex: null,
            K_u1: 479000,
            K_s: null,
            D: null,
            D_type: null,
            D_sign_convention: null,
            D_s: null,
            alpha: null,
            g_factor: null,
            thickness_m: null,
            temperature_K: 300,
        },
        provenance: {
            M_s: {
                source: 'derived-conversion',
                method: bi(
                    'Converted from 300 K bulk VSM 40.11 emu/g using stoichiometric P63/mmc XRD density rho = 7.32405 g/cm^3 (a = 3.9860 A, c = 16.2290 A, Z = 2, matching printed 1.18 mu_B/Fe; EDS Fe2.94Ga1.03Te1.91 density is 7.13453 g/cm^3).',
                    '由 300 K 体单晶 VSM 比磁化强度 40.11 emu/g 结合化学计量比 P63/mmc XRD 密度 rho = 7.32405 g/cm^3（a = 3.9860 A, c = 16.2290 A, Z = 2，精确重现原文 1.18 mu_B/Fe；EDS 组分密度为 7.13453 g/cm^3）换算。',
                ),
            },
            A_ex: {
                source: 'unmeasured',
                caveat: bi(
                    'Exchange stiffness A_ex was not measured in G. Zhang et al. (2022).',
                    'G. Zhang 等 (2022) 未测量交换刚度 A_ex。',
                ),
            },
            K_u1: {
                source: 'experiment',
                method: bi(
                    'Room-temperature bulk VSM perpendicular anisotropy energy density (~4.79e5 J/m^3).',
                    '室温体单晶 VSM 垂直磁各向异性能密度（~4.79e5 J/m^3）。',
                ),
                caveat: bi(
                    'Exact conversion formula (demagnetization-corrected K_u1 vs effective K_eff) is deferred to Supplementary Note 2.',
                    'K_u 提取的具体解析公式（退磁修正后 K_u1 或有效 K_eff）置于原文补充说明 2。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'unmeasured',
                caveat: bi(
                    'DMI was not measured in this centrosymmetric P63/mmc bulk discovery study and is kept null.',
                    '该中心对称 P63/mmc 体单晶发现研究未测量 DMI，保留为 null。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'unmeasured',
                caveat: bi(
                    'Gilbert damping alpha was not measured.',
                    '未测量 Gilbert 阻尼因子 alpha。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Spectroscopic g-factor was not measured.',
                    '未测量光谱 g 因子。',
                ),
            },
        },
        caveats: [
            {
                kind: 'missing-parameters',
                summary: bi(
                    'A_ex, D, alpha, and g_factor are unmeasured in G. Zhang et al. (2022); domain-wall width Delta_eff and exchange length l_ex require supplying A_ex separately.',
                    'G. Zhang 等 (2022) 未测量 A_ex、D、alpha 与 g_factor；计算畴壁宽度 Delta_eff 与交换长度 l_ex 需另行提供 A_ex。',
                ),
            },
            {
                kind: 'supplement-deferred-derivation',
                summary: bi(
                    'The main article defers the exact K_u extraction equation (whether shape-demagnetization-corrected K_u1 or effective K_eff) to Supplementary Note 2.',
                    '正文将 K_u 的具体提取公式（是否已扣除退磁能修正为 K_u1）留置于补充说明 2。',
                ),
            },
            {
                kind: 'multi-sublattice-approximation',
                summary: bi(
                    'Fe3GaTe2 contains two crystallographically inequivalent Fe sites (Fe_I and Fe_II) per formula unit, making single-sublattice micromagnetics an effective continuum approximation.',
                    'Fe3GaTe2 每个化学式单元含两个晶体学不等价磁性铁位（Fe_I 与 Fe_II），单亚晶格微磁模型属于等效连续介质近似。',
                ),
            },
        ],
        recommendedMesh: null,
    },

    'fe3gate2-300k-zhang-2022-nanosheet-9p5nm': {
        id: 'fe3gate2-300k-zhang-2022-nanosheet-9p5nm',
        regimeId: 'fe3gate2-300k',
        materialSystem: 'Fe3GaTe2',
        tier: 'extended-series',
        name: bi(
            'Fe3GaTe2 300 K 9.5 nm Exfoliated Nanosheet (G. Zhang et al. 2022 AHE Fit)',
            'Fe3GaTe2 300 K 9.5 nm 机械剥离纳米片（G. Zhang 等 2022 反常霍尔各向异性）',
        ),
        formula: 'Fe3GaTe2',
        sampleForm: bi(
            'Exfoliated 2D Fe3GaTe2 nanosheet (9.5 nm) on SiO2',
            'SiO2 衬底上的机械剥离二维 Fe3GaTe2 纳米片（厚度 9.5 nm）',
        ),
        isBulkCrystal: false,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'G. Zhang et al. (2022)',
            journalReference: 'Nature Communications 13, 5067 (2022)',
            doi: '10.1038/s41467-022-32605-5',
            canonicalUrl: 'https://doi.org/10.1038/s41467-022-32605-5',
            sourceLocator: 'Fig. 2g (pp. 2, 4, 6)',
        },
        description: bi(
            'Room-temperature angle-dependent anomalous Hall effect determination of perpendicular anisotropy (K_u ~ 3.88e5 J/m^3) in a 9.5 nm exfoliated Fe3GaTe2 nanosheet, where direct flake volume magnetization M_s is unmeasured.',
            '9.5 nm 机械剥离 Fe3GaTe2 纳米片在室温下通过变角度反常霍尔效应测定的垂直各向异性记录（K_u ~ 3.88e5 J/m^3；薄片体积磁化强度 M_s 未直接测量）。',
        ),
        params: {
            M_s: null,
            A_ex: null,
            K_u1: 388000,
            K_s: null,
            D: null,
            D_type: null,
            D_sign_convention: null,
            D_s: null,
            alpha: null,
            g_factor: null,
            thickness_m: 9.5e-9,
            temperature_K: 300,
        },
        provenance: {
            M_s: {
                source: 'unmeasured',
                caveat: bi(
                    'Sub-10 nm flake magnetic moment is not measured by VSM; do not silently substitute bulk 300 K M_s without accounting for dimensional T_C reduction.',
                    '亚 10 nm 薄片无法通过 VSM 直接测量体积磁矩；鉴于薄层 T_C 降低效应，切勿静默代入 300 K 体单晶 M_s。',
                ),
            },
            A_ex: {
                source: 'unmeasured',
                caveat: bi(
                    'Exchange stiffness A_ex was not measured.',
                    '未测量交换刚度 A_ex。',
                ),
            },
            K_u1: {
                source: 'experiment',
                method: bi(
                    'Angle-dependent anomalous Hall effect hard-axis fit on the 9.5 nm flake (~3.88e5 J/m^3; analytical details in Supplementary Note 2).',
                    '9.5 nm 薄片变角度反常霍尔难轴拟合（~3.88e5 J/m^3；具体解析细节见原文补充说明 2）。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'unmeasured',
                caveat: bi(
                    'DMI was not measured on this nanosheet and is kept null.',
                    '该纳米片未测量 DMI，保留为 null。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'unmeasured',
                caveat: bi(
                    'Gilbert damping alpha was not measured.',
                    '未测量 Gilbert 阻尼因子 alpha。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Spectroscopic g-factor was not measured.',
                    '未测量光谱 g 因子。',
                ),
            },
        },
        caveats: [
            {
                kind: 'cross-stack-or-temperature-mixing',
                summary: bi(
                    'Saturation magnetization M_s was not measured directly on the 9.5 nm nanosheet; combining thin-flake K_u1 with bulk crystal M_s mixes distinct thickness regimes near T_C.',
                    '9.5 nm 纳米片未直接测量饱和磁化强度 M_s；在接近 T_C 的室温区将薄片 K_u1 与体单晶 M_s 混用会跨越不同维度磁有序温区。',
                ),
            },
            {
                kind: 'supplement-deferred-derivation',
                summary: bi(
                    'Analytical fitting equations connecting angle-dependent AHE curves to K_u = 3.88e5 J/m^3 reside in Supplementary Note 2.',
                    '由变角度反常霍尔曲线提取 K_u = 3.88e5 J/m^3 的解析拟合公式见原文补充说明 2。',
                ),
            },
        ],
        recommendedMesh: null,
    },

    'fe3gate2-300k-zhang-2024-ltem': {
        id: 'fe3gate2-300k-zhang-2024-ltem',
        regimeId: 'fe3gate2-300k',
        materialSystem: 'Fe3GaTe2',
        tier: 'extended-series',
        name: bi(
            'Fe2.85GaTe2 300 K 179 nm Flake (C. Zhang et al. 2024 Polar L-TEM Fit)',
            'Fe2.85GaTe2 300 K 179 nm 薄片（C. Zhang 等 2024 极性手性 L-TEM 拟合）',
        ),
        formula: 'Fe2.85GaTe2',
        sampleForm: bi(
            'Exfoliated Fe-deficient CVT Fe2.85GaTe2 flake (179 nm, polar P3m1)',
            '缺铁 CVT 极性 P3m1 相机械剥离 Fe2.85GaTe2 薄片（厚度 179 nm）',
        ),
        isBulkCrystal: false,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'C. Zhang et al. (2024)',
            journalReference: 'Nature Communications 15, 4472 (2024)',
            doi: '10.1038/s41467-024-48799-9',
            canonicalUrl: 'https://doi.org/10.1038/s41467-024-48799-9',
            sourceLocator: 'Figs. 1b, 1d, 2 (pp. 2, 4-5, 7)',
        },
        description: bi(
            'Room-temperature Lorentz-TEM stripe-domain analysis of an Fe-deficient polar P3m1 Fe2.85GaTe2 flake (179 nm) yielding C_3v interfacial-symmetry DMI magnitude |D| = 0.51 mJ/m^2 alongside an indirect A_ex = 0.70 pJ/m estimate.',
            '缺铁极性 P3m1 相 Fe2.85GaTe2 薄片（179 nm）的室温洛伦兹透射电镜条纹畴分析，给出 C_3v 界面对称性 DMI 幅值 |D| = 0.51 mJ/m^2 及间接估算交换刚度 A_ex = 0.70 pJ/m。',
        ),
        params: {
            M_s: null,
            A_ex: 7.0e-13,
            K_u1: null,
            K_s: null,
            D: 0.00051,
            D_type: 'interfacial',
            D_sign_convention: 'magnitude-only',
            D_s: null,
            alpha: null,
            g_factor: null,
            thickness_m: 179e-9,
            temperature_K: 300,
        },
        provenance: {
            M_s: {
                source: 'unmeasured',
                caveat: bi(
                    'Numerical 300 K M_s is omitted from the main text (deferred to Supplementary Note 2; domain-branching relation with w = 0.24 um, delta_w = 0.22 mJ/m^2, and beta = 0.31 corresponds to ~189 kA/m, consistent with ~26 emu/g in Fig. 1b).',
                    '正文未印出 300 K M_s 具体数值（见补充说明 2；由条纹畴宽 w = 0.24 um、畴壁能 delta_w = 0.22 mJ/m^2 与 beta = 0.31 反推约 189 kA/m，与图 1b ~26 emu/g 量级一致）。',
                ),
            },
            A_ex: {
                source: 'micromagnetic-fit',
                method: bi(
                    'Indirect room-temperature estimate (0.70 pJ/m) referenced to Supplementary Note 2 rather than direct spin-wave measurement.',
                    '引自补充说明 2 的室温间接估算值（0.70 pJ/m），非自旋波直接测量。',
                ),
            },
            K_u1: {
                source: 'unmeasured',
                caveat: bi(
                    'Main text quotes K_eff = 0.30 MJ/m^3 (Supplementary Note 2), but total K_u1 cannot be reconstructed without an explicit printed M_s.',
                    '正文给出 K_eff = 0.30 MJ/m^3（见补充说明 2），因缺少显式印出的 M_s 而无法还原总单轴各向异性 K_u1。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'micromagnetic-fit',
                method: bi(
                    'Unsigned DMI magnitude |D| = (4 * sqrt(A_ex * K_eff) - delta_w) / pi = 0.51 mJ/m^2 extracted from stripe width w = 0.24 um using phenomenological beta = 0.31.',
                    '利用唯象因子 beta = 0.31 从条纹畴宽 w = 0.24 um 提取的无符号 DMI 幅值 |D| = (4 * sqrt(A_ex * K_eff) - delta_w) / pi = 0.51 mJ/m^2。',
                ),
                upstreamCitation:
                    'Leon-Brito et al., J. Appl. Phys. 120, 083903 (2016) [DOI: 10.1063/1.4961592]',
            },
            D_s: {
                source: 'unmeasured',
                caveat: bi(
                    'Polar C_3v DMI acts across the non-centrosymmetric bulk unit cell rather than a single heavy-metal interface.',
                    '极性 C_3v 相的 DMI 分布于非中心对称晶胞体相内部，而非单一重金属界面 D_s。',
                ),
            },
            alpha: {
                source: 'unmeasured',
                caveat: bi(
                    'Gilbert damping alpha was not determined.',
                    '未测定 Gilbert 阻尼因子 alpha。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Spectroscopic g-factor was not determined.',
                    '未测定光谱 g 因子。',
                ),
            },
        },
        caveats: [
            {
                kind: 'supplement-deferred-derivation',
                summary: bi(
                    'Numerical 300 K M_s and the derivations of A_ex = 0.70 pJ/m and K_eff = 0.30 MJ/m^3 reside in Supplementary Note 2, so M_s and total K_u1 remain null.',
                    '300 K M_s 数值以及 A_ex = 0.70 pJ/m、K_eff = 0.30 MJ/m^3 的推导过程置于补充说明 2，故 M_s 与总 K_u1 保持为 null。',
                ),
            },
            {
                kind: 'off-stoichiometry-or-symmetry',
                summary: bi(
                    'Modified-CVT Fe2.85GaTe2 crystals exhibit ~5% Fe deficiency (T_C = 350 K) and polar P3m1 (C_3v) symmetry from unequal Fe_II vertical displacements, lowering M_s relative to stoichiometric crystals (~294 to 295 kA/m).',
                    '改进 CVT 生长的 Fe2.85GaTe2 晶体存在约 5% 铁空位（T_C = 350 K），不等量 Fe_II 垂直偏心诱导极性 P3m1 (C_3v) 对称性，其 M_s 明显低于近化学计量比晶体（~294 至 295 kA/m）。',
                ),
            },
            {
                kind: 'secondary-citation-chain',
                summary: bi(
                    'Domain-wall energy extraction relies on phenomenological domain-branching constant beta = 0.31 adopted from Leon-Brito et al. (2016).',
                    '畴壁能提取依赖转引自 Leon-Brito 等 (2016) 的唯象磁畴分枝系数 beta = 0.31。',
                ),
            },
        ],
        recommendedMesh: null,
    },

    'fe3gate2-300k-lee-2025-neel-sim': {
        id: 'fe3gate2-300k-lee-2025-neel-sim',
        regimeId: 'fe3gate2-300k',
        materialSystem: 'Fe3GaTe2',
        tier: 'extended-series',
        name: bi(
            'Fe3GaTe2 300 K Neel-Skyrmion Model (Lee et al. 2025 MuMax3 Parametrization)',
            'Fe3GaTe2 300 K Neel 斯格明子模型（Lee 等 2025 MuMax3 参数化）',
        ),
        formula: 'Fe3GaTe2',
        sampleForm: bi(
            '75 nm continuum ferromagnetic slab (author simulation setup modeling 45 to 60 nm L-TEM flakes)',
            '75 nm 连续铁磁平板（模拟 45 至 60 nm L-TEM 实验薄片的作者原始模拟构型）',
        ),
        isBulkCrystal: false,
        sourceDataset: 'fe3gate2-project-audit',
        citation: {
            shortCitation: 'Lee et al. (2025)',
            journalReference: 'ACS Nano 19, 28702-28718 (2025)',
            doi: '10.1021/acsnano.5c08312',
            canonicalUrl: 'https://doi.org/10.1021/acsnano.5c08312',
            sourceLocator: 'Main pp. 4, 9, 13; Supporting Information pp. 13-14, 22',
        },
        description: bi(
            'Room-temperature MuMax3 parameter set reproducing tilt-dependent Lorentz-TEM Neel-skyrmion contrast in locally inversion-broken Fe3GaTe2 using measured 300 K bulk M_s paired with reduced effective K_u1, with 75 nm slab geometry supplemented from the author simulation setup.',
            '采用实测 300 K 体相 M_s 与折减有效 K_u1 重现局域反演破缺 Fe3GaTe2 变倾角洛伦兹电镜 Neel 斯格明子衬度的室温 MuMax3 参数集（75 nm 平板几何补充自作者原始模拟配置）。',
        ),
        params: {
            M_s: 295000,
            A_ex: 7.5e-12,
            K_u1: 300000,
            K_s: null,
            D: 0.00107,
            D_type: 'interfacial',
            D_sign_convention: 'signed-chirality',
            D_s: null,
            alpha: 0.2,
            g_factor: null,
            thickness_m: 75e-9,
            temperature_K: 300,
        },
        thicknessProvenance: 'author-thesis-setup',
        provenance: {
            M_s: {
                source: 'experiment',
                method: bi(
                    '300 K SQUID magnetometry on CVT Fe2.99GaTe2 single crystal (2.95e5 A/m; companion Bloch-hybrid control simulation raises M_s to 4.8e5 A/m).',
                    'CVT Fe2.99GaTe2 单晶 300 K SQUID 实测值（2.95e5 A/m；同文 Bloch 混合型对照模拟将 M_s 提高至 4.8e5 A/m）。',
                ),
            },
            A_ex: {
                source: 'secondary-citation',
                method: bi(
                    'Literature continuum exchange stiffness (7.5 pJ/m) adopted for 300 K MuMax3 modeling because Lee et al. (2025) did not measure A_ex.',
                    'Lee 等 (2025) 未实验测量 A_ex，300 K MuMax3 建模采用文献连续交换刚度（7.5 pJ/m）。',
                ),
                caveat: bi(
                    'This simulation value (7.5 pJ/m) is 10.7x higher than C. Zhang et al. (2024) indirect domain-width estimate (0.70 pJ/m).',
                    '该模拟采用的 A_ex (7.5 pJ/m) 比 C. Zhang 等 (2024) 的条纹畴宽间接估算值 (0.70 pJ/m) 高 10.7 倍。',
                ),
            },
            K_u1: {
                source: 'micromagnetic-fit',
                method: bi(
                    'Reduced effective anisotropy (0.30 MJ/m^3 printed in published article; 2.63x below the 0.79 MJ/m^3 300 K bulk crystal measurement in the same paper).',
                    '已发表论文印出的折减有效各向异性（0.30 MJ/m^3；比同篇论文 300 K 体单晶实测值 0.79 MJ/m^3 低 2.63 倍）。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'micromagnetic-fit',
                method: bi(
                    'Interfacial-symmetry DMI (1.07 mJ/m^2, positive MuMax3 Dind) representing local Fe2 vertical displacements (0.16 to 0.17 A) inside globally centrosymmetric P63/mmc crystals.',
                    '表征宏观 P63/mmc 晶体内部局域 Fe2 垂直偏心位移（0.16 至 0.17 A）的界面对称性 DMI（1.07 mJ/m^2，MuMax3 正号 Dind）。',
                ),
            },
            D_s: {
                source: 'unmeasured',
                caveat: bi(
                    'DMI arises from local intralayer sublattice inversion breaking rather than a single heavy-metal interface.',
                    '该 DMI 源于层内亚晶格局域反演破缺，而非单一重金属界面 D_s。',
                ),
            },
            alpha: {
                source: 'assumed',
                method: bi(
                    'Phenomenological relaxation damping (alpha = 0.2) under 80 mT out-of-plane bias field.',
                    '80 mT 面外偏置场下用于平衡态弛豫的唯象阻尼因子（alpha = 0.2）。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Lande g-factor is not specified separately from MuMax3 built-in GammaLL.',
                    '未单独指定朗德 g 因子（采用 MuMax3 默认 GammaLL）。',
                ),
            },
        },
        caveats: [
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    "Within Lee et al. (2025), measured 300 K bulk K_u1 (0.79 MJ/m^3) is 2.63x larger than simulation K_u1 (0.30 MJ/m^3); separately, the adopted simulation A_ex (7.5 pJ/m, not measured in Lee 2025) is 10.7x larger than C. Zhang et al. (2024)'s indirect estimate (0.70 pJ/m).",
                    '在 Lee 等 (2025) 内部，300 K 体单晶实测 K_u1 (0.79 MJ/m^3) 为模拟值 (0.30 MJ/m^3) 的 2.63 倍；此外，Lee 等未测量 A_ex，其模拟采用的 A_ex (7.5 pJ/m) 为 C. Zhang 等 (2024) 间接估算值 (0.70 pJ/m) 的 10.7 倍。',
                ),
            },
            {
                kind: 'author-simulation-setup-supplement',
                summary: bi(
                    'The published ACS Nano article omitted grid dimensions, cell size, and simulated slab thickness (experimental L-TEM flakes span 45 to 60 nm); thickness_m = 75 nm comes from the author original MuMax3 setup (1500 x 1500 x 75 nm^3 on a 300 x 300 x 15 grid with 5 nm cubic cells and in-plane PBC).',
                    '已发表 ACS Nano 正文及补充材料未印出网格尺寸、单元大小与模拟平板厚度（实验 L-TEM 薄片厚度为 45 至 60 nm）；此处 thickness_m = 75 nm 补充自作者原始 MuMax3 模拟配置（1500 x 1500 x 75 nm^3，300 x 300 x 15 网格，5 nm 立方单元，面内周期边界）。',
                ),
            },
            {
                kind: 'multi-sublattice-approximation',
                summary: bi(
                    'Models room-temperature skyrmions with a single-sublattice ferromagnetic continuum near the ~290 K ferromagnetic-to-ferrimagnetic crossover identified in the same study.',
                    '在同文揭示的 ~290 K 铁磁至亚铁磁相变温区附近，采用单亚晶格铁磁连续介质近似描述室温斯格明子。',
                ),
            },
        ],
        recommendedMesh: {
            Nx: 256,
            Ny: 256,
            Nz: 50,
            dx: 1.5e-9,
            dy: 1.5e-9,
            dz: 1.5e-9,
            provenance: 'calculator-recommended',
            rationale: bi(
                'Calculator-recommended 7-smooth 384 x 384 x 75 nm^3 sub-window preserving the 75 nm author-setup slab thickness while refining the original 5 nm cubic cell (5.0 / Delta_eff = 0.904) to 1.5 nm (< 0.28 * Delta_eff where Delta_eff = 5.529 nm).',
                '计算器推荐的 7-smooth 384 x 384 x 75 nm^3 子窗口网格：保持作者原始配置中的 75 nm 平板厚度，并将原始 5 nm 立方单元（5.0 / Delta_eff = 0.904）加密至 1.5 nm（< 0.28 * Delta_eff，其中 Delta_eff = 5.529 nm）。',
            ),
        },
    },

    // -----------------------------------------------------------------------
    // Regime 5: Fe3GaTe2 (2 K Cryogenic Regime)
    // -----------------------------------------------------------------------
    'fe3gate2-2k-mei-2026-sim': {
        id: 'fe3gate2-2k-mei-2026-sim',
        regimeId: 'fe3gate2-2k',
        materialSystem: 'Fe3GaTe2',
        tier: 'featured',
        name: bi(
            'Fe3GaTe2 2 K Exfoliated Flake Coercivity (Mei et al. 2026 MuMax3 Model)',
            'Fe3GaTe2 2 K 机械剥离薄片巨矫顽力（Mei 等 2026 MuMax3 模拟）',
        ),
        formula: 'Fe3GaTe2',
        sampleForm: bi(
            'hBN-encapsulated exfoliated Fe3GaTe2 flake model (swept <= 256 nm)',
            'hBN 封装机械剥离 Fe3GaTe2 薄片连续模型（厚度扫描 <= 256 nm）',
        ),
        isBulkCrystal: false,
        sourceDataset: 'fe3gate2-project-audit',
        citation: {
            shortCitation: 'Mei et al. (2026)',
            journalReference: 'Advanced Electronic Materials 12(15), e70493 (2026)',
            doi: '10.1002/aelm.70493',
            canonicalUrl: 'https://doi.org/10.1002/aelm.70493',
            sourceLocator: 'Main pp. 6-10; Supporting Information p. 5',
        },
        description: bi(
            'Complete 2 K ferromagnetic continuum MuMax3 parameter set reproducing ~7.5 T hard-axis saturation, Stoner-Wohlfarth coherent reversal, and defect-nucleated Brown-paradox coercivity across <= 256 nm Fe3GaTe2 flakes (Q = 13.82, kappa = 0.21).',
            '2 K 下完整的铁磁连续介质 MuMax3 参数集，重现 <= 256 nm Fe3GaTe2 剥离薄片的 ~7.5 T 难轴饱和场、Stoner-Wohlfarth 相干转动蝴蝶回线及软缺陷形核导致的 Brown 佯谬矫顽力演化（Q = 13.82, kappa = 0.21）。',
        ),
        params: {
            M_s: 446600,
            A_ex: 1.0e-11,
            K_u1: 1732000,
            K_s: null,
            D: 0.00107,
            D_type: 'interfacial',
            D_sign_convention: 'signed-chirality',
            D_s: null,
            alpha: 0.1,
            g_factor: null,
            thickness_m: null,
            temperature_K: 2,
        },
        provenance: {
            M_s: {
                source: 'secondary-citation',
                method: bi(
                    '2 K bulk saturation magnetization (4.466e5 A/m) adopted for exfoliated flakes whose sub-100 nm volume precludes direct SQUID moment normalization.',
                    '采用 2 K 体单晶饱和磁化强度（4.466e5 A/m），因亚 100 nm 剥离薄片体积过小无法直接进行 SQUID 体积归一化。',
                ),
            },
            A_ex: {
                source: 'assumed',
                method: bi(
                    'Cryogenic continuum exchange stiffness (10 pJ/m) used in 2 K MuMax3 hysteresis modeling.',
                    '2 K MuMax3 磁滞模拟采用的低温连续介质交换刚度（10 pJ/m）。',
                ),
            },
            K_u1: {
                source: 'micromagnetic-fit',
                method: bi(
                    '2 K hard-axis saturation parametrization (1.732 MJ/m^3; bare 0.5 * mu_0 * H_K * M_s at 7.35 T gives 1.641 MJ/m^3 and thin-film demag-corrected gives 1.767 MJ/m^3).',
                    '2 K 难轴饱和磁化曲线标定值（1.732 MJ/m^3；按 7.35 T 直接计算 0.5 * mu_0 * H_K * M_s 为 1.641 MJ/m^3，计入薄膜退磁修正为 1.767 MJ/m^3）。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'secondary-citation',
                method: bi(
                    'Literature interfacial DMI value (1.07 mJ/m^2); at K_u1 = 1.732 MJ/m^3 this yields kappa = 0.21 << 1, energetically ruling out skyrmion formation.',
                    '采用文献界面 DMI 值（1.07 mJ/m^2）；在 K_u1 = 1.732 MJ/m^3 高各向异性下对应 kappa = 0.21 << 1，从能量上排除斯格明子形核机制。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'assumed',
                method: bi(
                    'Quasi-static hysteresis relaxation damping (alpha = 0.1).',
                    '准静态磁滞弛豫阻尼因子（alpha = 0.1）。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Lande g-factor is not specified separately from MuMax3 built-in GammaLL.',
                    '未单独指定朗德 g 因子（采用 MuMax3 默认 GammaLL）。',
                ),
            },
        },
        caveats: [
            {
                kind: 'author-simulation-setup-supplement',
                summary: bi(
                    'Simulation thickness is swept across 8 to 256 nm rather than fixed to a single value (leaving thickness_m null): in the author original MuMax3 setup, open-boundary hard-axis runs used 192 x 192 x 21 nm^3 (128 x 128 x 14) and 192 x 192 x 96 nm^3 (128 x 128 x 64) prisms with 1.5 nm cells, while periodic butterfly-loop and 50 nm soft-defect sweeps used 256 x 256 x 16 nm^3, 256 x 256 x 8 nm^3, and 128 x 128 x 256 nm^3 domains with 1.0 nm cells.',
                    '模拟在 8 至 256 nm 范围内扫描多个厚度（故 thickness_m 保留为 null）：在作者原始 MuMax3 配置中，开放边界难轴磁化基准采用 1.5 nm 单元的 192 x 192 x 21 nm^3 (128 x 128 x 14) 与 192 x 192 x 96 nm^3 (128 x 128 x 64) 棱柱，而周期边界倾角蝴蝶回线与 50 nm 软缺陷扫描采用 1.0 nm 单元的 256 x 256 x 16 nm^3、256 x 256 x 8 nm^3 与 128 x 128 x 256 nm^3 计算域。',
                ),
            },
            {
                kind: 'multi-sublattice-approximation',
                summary: bi(
                    'Models the 2 K state as a single-sublattice ferromagnet, suitable for high-field coherent Stoner-Wohlfarth rotation and defect-nucleated reversal while omitting low-field intralayer ferrimagnetism.',
                    '将 2 K 态简化为单亚晶格铁磁体，适用于高场 Stoner-Wohlfarth 相干转动与缺陷形核翻转分析，未包含低场层内亚铁磁序。',
                ),
            },
            {
                kind: 'continuum-discretization-limit',
                summary: bi(
                    'Strong 2 K PMA contracts Delta_eff to 2.495 nm (< l_ex = 8.933 nm); the paper-reported 1.5 nm cell equals 0.601 * Delta_eff (marginal resolution), so <= 0.8 nm cells are recommended for quantitative wall energetics.',
                    '2 K 强垂直各向异性将 Delta_eff 压缩至 2.495 nm（< l_ex = 8.933 nm）；论文报道的 1.5 nm 网格尺寸为 0.601 * Delta_eff（处于临界分辨率区），定量计算畴壁能建议加密至 <= 0.8 nm。',
                ),
            },
        ],
        recommendedMesh: {
            Nx: 320,
            Ny: 320,
            Nz: 20,
            dx: 0.8e-9,
            dy: 0.8e-9,
            dz: 0.8e-9,
            provenance: 'calculator-recommended',
            rationale: bi(
                'Calculator-recommended 7-smooth 256 x 256 x 16 nm^3 flake grid (matching the 256 x 256 x 16 nm^3 author defect-sweep box) refined to 0.8 nm isotropic cells (0.321 * Delta_eff < 0.50 where Delta_eff = 2.495 nm, tightening the 1.5 nm paper cell where c / Delta_eff = 0.601).',
                '计算器推荐的 7-smooth 256 x 256 x 16 nm^3 薄片网格（与作者原始缺陷扫描盒子尺寸一致）：将论文报道的 1.5 nm 单元（c / Delta_eff = 0.601）加密为 0.8 nm 各向同性单元（0.321 * Delta_eff < 0.50，Delta_eff = 2.495 nm）。',
            ),
        },
    },

    'fe3gate2-2k-lee-2025-bulk-exp': {
        id: 'fe3gate2-2k-lee-2025-bulk-exp',
        regimeId: 'fe3gate2-2k',
        materialSystem: 'Fe3GaTe2',
        tier: 'featured',
        name: bi(
            'Fe2.99GaTe2 2 K Bulk Crystal (Lee et al. 2025 SQUID & Ferrimagnetic Ground State)',
            'Fe2.99GaTe2 2 K 体单晶（Lee 等 2025 SQUID 与亚铁磁基态表征）',
        ),
        formula: 'Fe2.99GaTe2',
        sampleForm: bi(
            'CVT hexagonal P63/mmc bulk single crystal with local Fe2 vertical offsets',
            '具有局域 Fe2 垂直位移的 CVT 六方 P63/mmc 体单晶',
        ),
        isBulkCrystal: true,
        sourceDataset: 'fe3gate2-project-audit',
        citation: {
            shortCitation: 'Lee et al. (2025)',
            journalReference: 'ACS Nano 19, 28702-28718 (2025)',
            doi: '10.1021/acsnano.5c08312',
            canonicalUrl: 'https://doi.org/10.1021/acsnano.5c08312',
            sourceLocator: 'Main pp. 4-9; Supporting Information pp. 13-14, 28, 30',
        },
        description: bi(
            'Direct 2 K bulk SQUID and anomalous-Hall magnetocrystalline anisotropy characterization of near-stoichiometric CVT Fe2.99GaTe2, paired with neutron-diffraction evidence of an intralayer ferrimagnetic ground state below ~290 K.',
            '近化学计量比 CVT Fe2.99GaTe2 单晶在 2 K 下的体相 SQUID 与反常霍尔磁晶各向异性测量，结合中子衍射证实了 ~290 K 以下的层内亚铁磁基态。',
        ),
        params: {
            M_s: 470700,
            A_ex: null,
            K_u1: 1700000,
            K_s: null,
            D: null,
            D_type: null,
            D_sign_convention: null,
            D_s: null,
            alpha: null,
            g_factor: null,
            thickness_m: null,
            temperature_K: 2,
        },
        provenance: {
            M_s: {
                source: 'derived-conversion',
                method: bi(
                    'Converted from 2 K, 7 T saturation moment 1.97 mu_B/Fe using SCXRD Fe2.99GaTe2 unit-cell volume V_uc = 232.12 A^3 (5.98 Fe/cell; stoichiometric 6 Fe/cell gives 4.723e5 A/m).',
                    '由 2 K、7 T 饱和磁矩 1.97 mu_B/Fe 结合单晶衍射 Fe2.99GaTe2 晶胞体积 V_uc = 232.12 A^3（5.98 Fe/晶胞；按整比 6 Fe/晶胞计为 4.723e5 A/m）换算。',
                ),
            },
            A_ex: {
                source: 'unmeasured',
                caveat: bi(
                    'Cryogenic 2 K exchange stiffness A_ex was not measured.',
                    '未实验测量 2 K 低温交换刚度 A_ex。',
                ),
            },
            K_u1: {
                source: 'experiment',
                method: bi(
                    '2 K magnetocrystalline anisotropy (0.40 meV/Fe, reported as 1.7 MJ/m^3; exact 6 * E_Fe / V_uc = 1.66 MJ/m^3).',
                    '2 K 磁晶各向异性（0.40 meV/Fe，原文报道为 1.7 MJ/m^3；按 6 * E_Fe / V_uc 精确换算为 1.66 MJ/m^3）。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'unmeasured',
                caveat: bi(
                    'Cryogenic 2 K DMI magnitude was not separately measured and is kept null.',
                    '未单独实验测定 2 K 下的 DMI 数值，保留为 null。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'unmeasured',
                caveat: bi(
                    'Cryogenic Gilbert damping alpha was not measured.',
                    '未测量低温 Gilbert 阻尼因子 alpha。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Spectroscopic g-factor was not measured.',
                    '未测量光谱 g 因子。',
                ),
            },
        },
        caveats: [
            {
                kind: 'multi-sublattice-approximation',
                summary: bi(
                    'SQUID metamagnetic steps (~0.3 T at 2 K) and elastic neutron diffraction establish an intralayer ferrimagnetic ground state (antiparallel Fe1/Fe2 coupling) below ~290 K; M_s = 470.7 kA/m corresponds to the field-polarized 7 T state.',
                    '2 K SQUID 变磁台阶（~0.3 T）与弹性中子衍射证实 ~290 K 以下基态为层内亚铁磁序（Fe1/Fe2 反平行耦合）；M_s = 470.7 kA/m 对应 7 T 强场极化铁磁态。',
                ),
            },
            {
                kind: 'missing-parameters',
                summary: bi(
                    'A_ex, D, and alpha are unmeasured at 2 K in Lee et al. (2025), allowing K_d = 139.21 kJ/m^3, K_eff = 1.561 MJ/m^3, and Q = 12.21 to be evaluated while length scales remain na.',
                    'Lee 等 (2025) 未在 2 K 下测量 A_ex、D 与 alpha，故可精确计算 K_d = 139.21 kJ/m^3、K_eff = 1.561 MJ/m^3 与 Q = 12.21，而特征长度保持为 na。',
                ),
            },
        ],
        recommendedMesh: null,
    },

    'fe3gate2-2k-mei-2026-bulk-exp': {
        id: 'fe3gate2-2k-mei-2026-bulk-exp',
        regimeId: 'fe3gate2-2k',
        materialSystem: 'Fe3GaTe2',
        tier: 'extended-series',
        name: bi(
            'Fe3GaTe2 2 K Bulk Crystal (Mei et al. 2026 SQUID & Stoner-Wohlfarth Fit)',
            'Fe3GaTe2 2 K 体单晶（Mei 等 2026 SQUID 与 Stoner-Wohlfarth 拟合）',
        ),
        formula: 'Fe3GaTe2',
        sampleForm: bi(
            'CVT bulk single crystal (2 K SQUID & AHE torque fit)',
            'CVT 体单晶（2 K SQUID 磁测量与反常霍尔转矩拟合）',
        ),
        isBulkCrystal: true,
        sourceDataset: 'fe3gate2-project-audit',
        citation: {
            shortCitation: 'Mei et al. (2026)',
            journalReference: 'Advanced Electronic Materials 12(15), e70493 (2026)',
            doi: '10.1002/aelm.70493',
            canonicalUrl: 'https://doi.org/10.1002/aelm.70493',
            sourceLocator: 'Main pp. 2-3, 9-10; Supporting Information pp. 4-5',
        },
        description: bi(
            'Experimental 2 K bulk Fe3GaTe2 dataset establishing high intrinsic magnetocrystalline anisotropy (K_u1 = 1.804 MJ/m^3; companion exfoliated flakes yield 1.833 MJ/m^3 at 40 nm and 1.816 MJ/m^3 at 80 nm) despite soft multi-domain bulk coercivity (~74.5 mT).',
            '2 K 体单晶 Fe3GaTe2 实验参数集：尽管宏观多畴矫顽力仅 ~74.5 mT，其本征磁晶各向异性高达 K_u1 = 1.804 MJ/m^3（同批 40 nm 与 80 nm 剥离薄片拟合值分别为 1.833 与 1.816 MJ/m^3）。',
        ),
        params: {
            M_s: 446600,
            A_ex: null,
            K_u1: 1804000,
            K_s: null,
            D: null,
            D_type: null,
            D_sign_convention: null,
            D_s: null,
            alpha: null,
            g_factor: null,
            thickness_m: null,
            temperature_K: 2,
        },
        provenance: {
            M_s: {
                source: 'secondary-citation',
                method: bi(
                    '2 K bulk saturation magnetization (4.466e5 A/m) cited from Liu et al. (2024) alongside ~2 mu_B/Fe SQUID confirmation.',
                    '转引自 Liu 等 (2024) 的 2 K 体相饱和磁化强度（4.466e5 A/m），并经本工作 SQUID 实测 ~2 mu_B/Fe 验证。',
                ),
            },
            A_ex: {
                source: 'unmeasured',
                caveat: bi(
                    'Cryogenic exchange stiffness A_ex was not measured experimentally.',
                    '未实验测量低温交换刚度 A_ex。',
                ),
            },
            K_u1: {
                source: 'experiment',
                method: bi(
                    '2 K angle-dependent AHE Stoner-Wohlfarth fit on bulk crystal (1.804 MJ/m^3, corresponding to 0.4355 meV/Fe).',
                    '2 K 体单晶变角度反常霍尔 Stoner-Wohlfarth 拟合值（1.804 MJ/m^3，对应 0.4355 meV/Fe）。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'unmeasured',
                caveat: bi(
                    'DMI was not measured experimentally on this centrosymmetric bulk crystal and is kept null.',
                    '该中心对称体单晶实验未测定 DMI，保留为 null。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'unmeasured',
                caveat: bi(
                    'Gilbert damping alpha was not measured.',
                    '未测量 Gilbert 阻尼因子 alpha。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Spectroscopic g-factor was not measured.',
                    '未测量光谱 g 因子。',
                ),
            },
        },
        caveats: [
            {
                kind: 'published-erratum-or-typo-verified',
                summary: bi(
                    'Supporting Information p. 5 prints a unit-prefix typo (0.4355 keV/Fe instead of meV/Fe, which converts to the reported 1.804 MJ/m^3), and SI p. 9 prints 2.1 mu_B/f.u. instead of per Fe.',
                    '补充材料第 5 页存在单位词头笔误（0.4355 meV/Fe 误印为 keV/Fe，按 meV/Fe 换算恰对应文中的 1.804 MJ/m^3），第 9 页将每 Fe 原子 2.1 mu_B 误写为每化学式单元。',
                ),
            },
            {
                kind: 'missing-parameters',
                summary: bi(
                    'A_ex, D, and alpha were not measured experimentally; companion 40 nm and 80 nm exfoliated flakes measure K_u1 = 1.833 and 1.816 MJ/m^3 without direct flake-volume M_s.',
                    '实验未测定 A_ex、D 与 alpha；同文 40 nm 与 80 nm 剥离薄片测得 K_u1 = 1.833 与 1.816 MJ/m^3，但无薄片直接体积 M_s。',
                ),
            },
        ],
        recommendedMesh: null,
    },

    'fe3gate2-2k-zhang-2022-bulk-3k': {
        id: 'fe3gate2-2k-zhang-2022-bulk-3k',
        regimeId: 'fe3gate2-2k',
        materialSystem: 'Fe3GaTe2',
        tier: 'extended-series',
        name: bi(
            'Fe3GaTe2 3 K Bulk Crystal (G. Zhang et al. 2022 Cryogenic VSM)',
            'Fe3GaTe2 3 K 体单晶（G. Zhang 等 2022 低温 VSM 磁化记录）',
        ),
        formula: 'Fe3GaTe2',
        sampleForm: bi(
            'Self-flux hexagonal P63/mmc bulk single crystal (measured at 3 K)',
            '自助熔剂法六方 P63/mmc 体单晶（测量温度 3 K）',
        ),
        isBulkCrystal: true,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'G. Zhang et al. (2022)',
            journalReference: 'Nature Communications 13, 5067 (2022)',
            doi: '10.1038/s41467-022-32605-5',
            canonicalUrl: 'https://doi.org/10.1038/s41467-022-32605-5',
            sourceLocator: 'Fig. 2c-d (pp. 2-3, 6)',
        },
        description: bi(
            'Lowest-temperature bulk saturation magnetization reported in the 2022 Fe3GaTe2 discovery paper (measured at 3 K rather than 2 K, with low-temperature K_u deferred to Supplementary Table 2).',
            '2022 年 Fe3GaTe2 发现论文报道的最低温体单晶饱和磁化强度记录（实测于 3 K 而非 2 K，低温各向异性置于补充表 2）。',
        ),
        params: {
            M_s: 418789.19,
            A_ex: null,
            K_u1: null,
            K_s: null,
            D: null,
            D_type: null,
            D_sign_convention: null,
            D_s: null,
            alpha: null,
            g_factor: null,
            thickness_m: null,
            temperature_K: 3,
        },
        provenance: {
            M_s: {
                source: 'derived-conversion',
                method: bi(
                    'Converted from 3 K bulk VSM 57.18 emu/g using stoichiometric P63/mmc XRD density rho = 7.32405 g/cm^3 (matching printed 1.68 mu_B/Fe).',
                    '由 3 K 体单晶 VSM 比磁化强度 57.18 emu/g 结合化学计量比 P63/mmc XRD 密度 rho = 7.32405 g/cm^3 换算（精确吻合原文 1.68 mu_B/Fe）。',
                ),
            },
            A_ex: {
                source: 'unmeasured',
                caveat: bi(
                    'Cryogenic exchange stiffness A_ex is not reported.',
                    '未报道低温交换刚度 A_ex。',
                ),
            },
            K_u1: {
                source: 'unmeasured',
                caveat: bi(
                    'Cryogenic bulk K_u1 is not printed in the main article text (deferred to Supplementary Table 2).',
                    '正文未印出低温体单晶 K_u1 数值（置于原文补充表 2）。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'unmeasured',
                caveat: bi(
                    'DMI was not measured and is kept null.',
                    '未测量 DMI，保留为 null。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'unmeasured',
                caveat: bi(
                    'Gilbert damping alpha was not measured.',
                    '未测量 Gilbert 阻尼因子 alpha。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Spectroscopic g-factor was not measured.',
                    '未测量光谱 g 因子。',
                ),
            },
        },
        caveats: [
            {
                kind: 'regime-temperature-gap',
                summary: bi(
                    'Measured at 3 K rather than 2 K; see Lee et al. (2025) and Mei et al. (2026) in this regime for direct 2 K bulk measurements.',
                    '该数据实测于 3 K 而非 2 K；直接的 2 K 体单晶实验与模拟参数请参见同温区下的 Lee 等 (2025) 与 Mei 等 (2026) 预设。',
                ),
            },
            {
                kind: 'supplement-deferred-derivation',
                summary: bi(
                    'Low-temperature anisotropy values reside in Supplementary Table 2 rather than the main text, leaving only magnetostatic K_d = 110.20 kJ/m^3 directly evaluable from this record.',
                    '低温各向异性数值见补充表 2 而未载入正文，本条记录仅可直接评估静磁能标度 K_d = 110.20 kJ/m^3。',
                ),
            },
        ],
        recommendedMesh: null,
    },

    'fe3gate2-2k-zhang-2024-dft-0k': {
        id: 'fe3gate2-2k-zhang-2024-dft-0k',
        regimeId: 'fe3gate2-2k',
        materialSystem: 'Fe3GaTe2',
        tier: 'extended-series',
        name: bi(
            'Fe3GaTe2 0 K Polar P3m1 DFT (C. Zhang et al. 2024 Spin-Spiral DMI)',
            'Fe3GaTe2 0 K 极性 P3m1 第一性原理（C. Zhang 等 2024 自旋螺旋 DMI）',
        ),
        formula: 'Fe3GaTe2',
        sampleForm: bi(
            'SCXRD-refined polar P3m1 Fe3GaTe2 crystal structure (0 K VASP DFT)',
            '单晶衍射精修极性 P3m1 相 Fe3GaTe2 晶体结构（0 K VASP 第一性原理计算）',
        ),
        isBulkCrystal: true,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'C. Zhang et al. (2024)',
            journalReference: 'Nature Communications 15, 4472 (2024)',
            doi: '10.1038/s41467-024-48799-9',
            canonicalUrl: 'https://doi.org/10.1038/s41467-024-48799-9',
            sourceLocator: 'Fig. 5b-c (pp. 5-7)',
        },
        description: bi(
            'Zero-temperature relativistic VASP spin-spiral calculation on the SCXRD-refined non-centrosymmetric P3m1 crystal structure giving clockwise Neel-type DMI (D = -0.50 mJ/m^2) induced by Fe_II vertical off-centering.',
            '基于单晶衍射精修非中心对称 P3m1 晶体结构的零温相对论 VASP 自旋螺旋计算，给出由 Fe_II 垂直偏心诱导的顺时针手性 Neel 型 DMI（D = -0.50 mJ/m^2）。',
        ),
        params: {
            M_s: null,
            A_ex: null,
            K_u1: null,
            K_s: null,
            D: -0.0005,
            D_type: 'interfacial',
            D_sign_convention: 'signed-chirality',
            D_s: null,
            alpha: null,
            g_factor: null,
            thickness_m: null,
            temperature_K: 0,
        },
        provenance: {
            M_s: {
                source: 'unmeasured',
                caveat: bi(
                    'Fig. 1b plots a 4 K M-H curve without printing an explicit cryogenic M_s value.',
                    '原文图 1b 绘制了 4 K M-H 曲线，但未印出低温 M_s 具体数值。',
                ),
            },
            A_ex: {
                source: 'unmeasured',
                caveat: bi(
                    'Zero-temperature continuum A_ex is not tabulated alongside the spin-spiral DMI slope.',
                    '自旋螺旋能量色散分析未一并列出零温连续介质交换刚度 A_ex。',
                ),
            },
            K_u1: {
                source: 'unmeasured',
                caveat: bi(
                    'Zero-temperature continuum K_u1 [J/m^3] is not tabulated in the main text.',
                    '正文未列出零温连续介质各向异性能密度 K_u1 [J/m^3]。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'dft',
                method: bi(
                    '0 K VASP relativistic spin-spiral dispersion slope on SCXRD-refined P3m1 crystal with 0.075 to 0.076 A Fe_II vertical displacements (negative sign denotes clockwise chirality in the paper convention).',
                    '含 0.075 至 0.076 A Fe_II 垂直位移的精修 P3m1 晶胞 0 K VASP 相对论自旋螺旋斜率（原文符号约定中负号表示顺时针手性）。',
                ),
            },
            D_s: {
                source: 'unmeasured',
                caveat: bi(
                    'Polar C_3v DMI is distributed throughout the bulk unit cell rather than confined to a single interface.',
                    '极性 C_3v 相的 DMI 遍布晶胞体相，而非局限于单一界面 D_s。',
                ),
            },
            alpha: {
                source: 'unmeasured',
                caveat: bi(
                    'Gilbert damping was not computed.',
                    '未计算 Gilbert 阻尼因子。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Spectroscopic g-factor was not computed.',
                    '未计算光谱 g 因子。',
                ),
            },
        },
        caveats: [
            {
                kind: 'regime-temperature-gap',
                summary: bi(
                    'Represents a 0 K ground-state DFT calculation of D alone rather than a 2 K experimental dataset; M_s, A_ex, and K_u1 are unmeasured here.',
                    '本记录为单独针对 D 的 0 K 基态 DFT 计算结果而非 2 K 实验数据集，不包含 M_s、A_ex 与 K_u1。',
                ),
            },
        ],
        recommendedMesh: null,
    },

    // -----------------------------------------------------------------------
    // Regime 6: Fe3GeTe2 (Low Temperature, 2 K to 100 K)
    // -----------------------------------------------------------------------
    'fe3gete2-low-t-garland-2025-stepped-sim': {
        id: 'fe3gete2-low-t-garland-2025-stepped-sim',
        regimeId: 'fe3gete2-low-t',
        materialSystem: 'Fe3GeTe2',
        tier: 'featured',
        name: bi(
            'Fe3GeTe2 100 K Stepped-Flake Skyrmion Model (Garland et al. 2025 MuMax3)',
            'Fe3GeTe2 100 K 台阶薄片斯格明子模型（Garland 等 2025 MuMax3 模拟）',
        ),
        formula: 'Fe3GeTe2',
        sampleForm: bi(
            'Stepped exfoliated Fe3GeTe2 flake model (contiguous 45 nm and 75 nm thickness regions)',
            '机械剥离台阶状 Fe3GeTe2 薄片三维模型（相连的 45 nm 与 75 nm 厚度区）',
        ),
        isBulkCrystal: false,
        sourceDataset: 'fe3gete2-project-audit',
        citation: {
            shortCitation: 'Garland et al. (2025)',
            journalReference: 'Advanced Functional Materials 36, e18239 (2025)',
            doi: '10.1002/adfm.202518239',
            canonicalUrl: 'https://doi.org/10.1002/adfm.202518239',
            sourceLocator: 'Main & Supporting Information (3D Stepped-Flake MuMax3 Simulation at 100 K)',
        },
        description: bi(
            'Complete published 100 K MuMax3 parameter set reproducing field-cooled outward Neel skyrmions (Q = -1), step-edge stray-field domain pinning, and 360-degree domain-wall polygonal patch networks across stepped 45 nm / 75 nm Fe3GeTe2 flakes.',
            '已发表的完整 100 K MuMax3 模拟参数集，成功重现 45 nm / 75 nm 台阶状 Fe3GeTe2 薄片中场冷外向 Neel 斯格明子（Q = -1）、台阶边缘杂散场钉扎势垒以及由 360 度畴壁围成的多边形畴网络演化。',
        ),
        params: {
            M_s: 370000,
            A_ex: 1.4e-11,
            K_u1: 400000,
            K_s: null,
            D: 0.00165,
            D_type: 'interfacial',
            D_sign_convention: 'signed-chirality',
            D_s: null,
            alpha: 0.01,
            g_factor: null,
            thickness_m: null,
            temperature_K: 100,
        },
        provenance: {
            M_s: {
                source: 'micromagnetic-fit',
                method: bi(
                    '100 K Fe_{3-x}GeTe2 (x = 0.1 +/- 0.1) saturation magnetization calibration (3.7e5 A/m) used in 3D stepped-flake MuMax3 simulations.',
                    '用于三维台阶薄片 MuMax3 模拟的 100 K Fe_{3-x}GeTe2 (x = 0.1 +/- 0.1) 饱和磁化强度标定值（3.7e5 A/m）。',
                ),
            },
            A_ex: {
                source: 'micromagnetic-fit',
                method: bi(
                    'Phenomenological mesoscopic continuum exchange stiffness (14 pJ/m) calibrated to 100 K cryo-LTEM skyrmion and patch-network evolution.',
                    '面向 100 K 低温洛伦兹电镜斯格明子与多边形畴网络演化的介观连续交换刚度标定值（14 pJ/m）。',
                ),
            },
            K_u1: {
                source: 'micromagnetic-fit',
                method: bi(
                    '100 K uniaxial perpendicular anisotropy (0.40 MJ/m^3, Q = 4.65) capturing compact skyrmion walls and direct high-field saturation without core polarity inversion.',
                    '100 K 单轴垂直磁各向异性（0.40 MJ/m^3，Q = 4.65），准确刻画紧凑斯格明子边界及高反向场下无极性反转的直接饱和行为。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'micromagnetic-fit',
                method: bi(
                    'Interfacial-symmetry DMI (1.65 mJ/m^2, positive MuMax3 Dind verifying outward Neel helicity gamma_h = 0 deg) activated by native Fe vacancies, surface oxidation, or thickness steps.',
                    '由本征铁空位、表面氧化界面或厚度台阶激活的界面对称性 DMI（1.65 mJ/m^2，MuMax3 正号 Dind，证实 gamma_h = 0 deg 外向 Neel 手性）。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'assumed',
                method: bi(
                    'Gilbert damping alpha = 0.01 used in 40 ns per-step LLG field-cooling and reversal relaxations.',
                    '每场步 40 ns LLG 场冷与磁化翻转弛豫所采用的 Gilbert 阻尼因子（alpha = 0.01）。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Lande g-factor is not specified separately from MuMax3 built-in GammaLL.',
                    '未单独指定朗德 g 因子（采用 MuMax3 默认 GammaLL）。',
                ),
            },
        },
        caveats: [
            {
                kind: 'missing-parameters',
                summary: bi(
                    'Models a stepped 2000 x 4000 nm^2 lateral domain combining contiguous 45 nm and 75 nm thickness regions aligned along a shared bottom surface (experimental flake spans 23, 33, 43, 75, and 97 nm terraces), so single-value thickness_m is left null.',
                    '模拟计算域在 2000 x 4000 nm^2 横向范围内同时包含共底面对齐的 45 nm 与 75 nm 两个相连厚度区（实验剥离薄片跨越 23、33、43、75 与 97 nm 五个台阶区），故单一厚度字段 thickness_m 保留为 null。',
                ),
            },
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'Mesoscopic 100 K simulation A_ex (14 pJ/m) and K_u1 (0.40 MJ/m^3) yield Delta_0 = 5.916 nm and thin-film Delta_eff = 6.677 nm (kappa = 0.618), distinct from Leon-Brito et al. (2016) 4 to 5 K bulk domain-branching constants (A_ex = 0.95 pJ/m, K_u1 = 1.46 MJ/m^3, Delta_eff = 0.832 nm).',
                    '100 K 介观模拟标定的 A_ex (14 pJ/m) 与 K_u1 (0.40 MJ/m^3) 给出 Delta_0 = 5.916 nm、薄层 Delta_eff = 6.677 nm（kappa = 0.618），与 Leon-Brito 等 (2016) 在 4 至 5 K 体单晶磁畴分枝模型下的常数（A_ex = 0.95 pJ/m, K_u1 = 1.46 MJ/m^3, Delta_eff = 0.832 nm）分属不同温区与建模尺度。',
                ),
            },
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'Here temperature_K = 100 denotes the 100 K cryo-LTEM physical state to which M_s, A_ex, K_u1, and D were calibrated; the 3D MuMax3 relaxations applied only a weak 4 K stochastic symmetry-breaking bath so thermal softening is not double-counted.',
                    '此处 temperature_K = 100 表示 M_s、A_ex、K_u1 与 D 所标定的 100 K 低温洛伦兹电镜物理温区；三维 MuMax3 弛豫仅施加了微弱的 4 K 随机对称破缺热浴，以免在已热软化参数上重复叠加 100 K 热涨落。',
                ),
            },
        ],
        recommendedMesh: {
            Nx: 256,
            Ny: 256,
            Nz: 40,
            dx: 2.0e-9,
            dy: 2.0e-9,
            dz: 1.875e-9,
            provenance: 'calculator-recommended',
            rationale: bi(
                'Calculator-recommended 7-smooth 512 x 512 x 75 nm^3 terrace window refined to 2.0 x 2.0 x 1.875 nm^3 cells (max cell / Delta_eff = 0.300 < 0.50 where Delta_eff = 6.677 nm), tightening the 5 nm cubic cell used across the full 2000 x 4000 nm^2 stepped domain in the paper (5.0 / Delta_eff = 0.749).',
                '计算器推荐的 7-smooth 512 x 512 x 75 nm^3 台阶子窗口网格：将论文中覆盖 2000 x 4000 nm^2 大尺度台阶域的 5 nm 立方网格（5.0 / Delta_eff = 0.749）加密为 2.0 x 2.0 x 1.875 nm^3（最大单元 / Delta_eff = 0.300 < 0.50，Delta_eff = 6.677 nm）。',
            ),
        },
    },

    'fe3gete2-low-t-leon-brito-2016-bulk-5k': {
        id: 'fe3gete2-low-t-leon-brito-2016-bulk-5k',
        regimeId: 'fe3gete2-low-t',
        materialSystem: 'Fe3GeTe2',
        tier: 'featured',
        name: bi(
            'Fe2.87GeTe2 4-5 K Bulk Crystal (Leon-Brito et al. 2016 SQUID & MFM)',
            'Fe2.87GeTe2 4-5 K 体单晶（Leon-Brito 等 2016 SQUID 与 MFM 表征）',
        ),
        formula: 'Fe2.87GeTe2',
        sampleForm: bi(
            'CVT hexagonal P63/mmc bulk single crystal (Fe2.87GeTe2, T_C ~ 223 K)',
            'CVT 六方 P63/mmc 体单晶（Fe2.87GeTe2，T_C ~ 223 K）',
        ),
        isBulkCrystal: true,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'Leon-Brito et al. (2016)',
            journalReference: 'J. Appl. Phys. 120, 083903 (2016)',
            doi: '10.1063/1.4961592',
            canonicalUrl: 'https://doi.org/10.1063/1.4961592',
            sourceLocator: 'Tables I-II (pp. 083903-2 to 083903-4)',
        },
        description: bi(
            'Cryogenic bulk reference for 2D van der Waals ferromagnet Fe3GeTe2 combining 5 K SQUID magnetometry (M_s = 376 kA/m, K_u1 = 1.46 MJ/m^3, Q = 16.4) with 4 K MFM domain-branching inference of A_ex = 0.95 pJ/m.',
            '二维范德瓦尔斯铁磁体 Fe3GeTe2 的经典低温体单晶参比数据：结合 5 K SQUID 磁测量（M_s = 376 kA/m, K_u1 = 1.46 MJ/m^3, Q = 16.4）与 4 K MFM 磁畴分枝模型反演的交换刚度 A_ex = 0.95 pJ/m。',
        ),
        params: {
            M_s: 376000,
            A_ex: 9.5e-13,
            K_u1: 1460000,
            K_s: null,
            D: null,
            D_type: null,
            D_sign_convention: null,
            D_s: null,
            alpha: null,
            g_factor: null,
            thickness_m: null,
            temperature_K: 5,
        },
        provenance: {
            M_s: {
                source: 'experiment',
                method: bi(
                    '5 K SQUID magnetometry on CVT Fe2.87GeTe2 single crystal (376 emu/cm^3 = 3.76e5 A/m, 1.58 mu_B/Fe).',
                    'CVT Fe2.87GeTe2 单晶的 5 K SQUID 磁测量（376 emu/cm^3 = 3.76e5 A/m，对应 1.58 mu_B/Fe）。',
                ),
            },
            A_ex: {
                source: 'micromagnetic-fit',
                method: bi(
                    'Inferred (0.95e-7 erg/cm = 0.95 pJ/m) by applying two-phase high-Q domain-branching theory (beta_2 = 0.31 +/- 0.02) to 4 K MFM surface domain width D_s = 1.3 um.',
                    '将双相高 Q 磁畴分枝理论（beta_2 = 0.31 +/- 0.02）应用于 4 K MFM 表面磁畴宽度 D_s = 1.3 um 反演得到（0.95e-7 erg/cm = 0.95 pJ/m）。',
                ),
            },
            K_u1: {
                source: 'experiment',
                method: bi(
                    '5 K hard-axis SQUID saturation fit assuming K_2 = 0 (1.46e7 erg/cm^3 = 1.46 MJ/m^3; Sucksmith-Thompson analysis gives K_1 = 1.29 MJ/m^3 and K_2 = 0.0655 MJ/m^3).',
                    'K_2 = 0 假定下的 5 K 难轴 SQUID 饱和拟合（1.46e7 erg/cm^3 = 1.46 MJ/m^3；Sucksmith-Thompson 拟合给出 K_1 = 1.29 MJ/m^3 与 K_2 = 0.0655 MJ/m^3）。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'unmeasured',
                caveat: bi(
                    'DMI was not measured in this centrosymmetric P63/mmc bulk study (nonzero D requires an inversion-breaking interface, oxidation layer, or defect gradient) and is kept null.',
                    '该中心对称 P63/mmc 体单晶研究未测量 DMI（非零 D 需依赖反演破缺异质界面、表面氧化层或缺陷梯度），故保留为 null。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'unmeasured',
                caveat: bi(
                    'Gilbert damping alpha was not measured.',
                    '未测量 Gilbert 阻尼因子 alpha。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Spectroscopic g-factor was not measured.',
                    '未测量光谱 g 因子。',
                ),
            },
        },
        caveats: [
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'Tables I and II define wall width as Lilley pi * Delta_0 = 2.53 nm (vs Delta_0 = sqrt(A_ex / K_u1) = 0.807 nm), define l_ex = sqrt(A_ex / (mu_0 * M_s^2)) = 2.31 nm omitting sqrt(2) (vs standard 3.27 nm), and print mu_0 inside a CGS anisotropy-field equation.',
                    '原文表 I 与表 II 采用 Lilley 定义 pi * Delta_0 = 2.53 nm（而壁宽参数 Delta_0 = sqrt(A_ex / K_u1) = 0.807 nm），交换长度采用省略 sqrt(2) 的 sqrt(A_ex / (mu_0 * M_s^2)) = 2.31 nm（标准定义为 3.27 nm），且在 CGS 各向异性场公式中混印了 mu_0。',
                ),
            },
            {
                kind: 'continuum-discretization-limit',
                summary: bi(
                    'Because Delta_eff = 0.832 nm (Delta_0 = 0.807 nm) approaches the c/2 ~ 0.8 nm van der Waals monolayer spacing, finite-difference cells must be < 0.4 nm and continuum micromagnetics nears its atomic lattice limit.',
                    '由于 Delta_eff = 0.832 nm（Delta_0 = 0.807 nm）已接近 c/2 ~ 0.8 nm 的范德瓦尔斯单层间距，有限差分网格须小于 0.4 nm，连续微磁近似已逼近原子晶格极限。',
                ),
            },
            {
                kind: 'off-stoichiometry-or-symmetry',
                summary: bi(
                    'Characterizes CVT Fe2.87GeTe2 (T_C ~ 223 K) with two inequivalent Fe sites; self-flux crystals with higher Fe(2) vacancy concentrations (x up to ~0.3) exhibit lower T_C (~150 K), M_s, and K_u1.',
                    '表征含两个不等价 Fe 位的 CVT Fe2.87GeTe2 单晶（T_C ~ 223 K）；具有更高 Fe(2) 空位浓度（x 可达 ~0.3）的自助熔剂晶体通常表现出显著更低的 T_C (~150 K)、M_s 与 K_u1。',
                ),
            },
            {
                kind: 'cross-stack-or-temperature-mixing',
                summary: bi(
                    'Do not mix these 4 to 5 K bulk constants directly with 94 to 100 K flake datasets without accounting for thermal softening toward T_C.',
                    '切勿在未计入趋近 T_C 热软化效应的情况下，将该 4 至 5 K 体单晶常数与 94 至 100 K 薄片数据直接混用。',
                ),
            },
        ],
        recommendedMesh: {
            Nx: 512,
            Ny: 512,
            Nz: 16,
            dx: 0.28e-9,
            dy: 0.28e-9,
            dz: 0.28e-9,
            provenance: 'calculator-recommended',
            rationale: bi(
                'Calculator-recommended 7-smooth sub-nanometer grid (no simulation mesh in this experimental paper) with 0.28 nm isotropic cells (0.336 * Delta_eff where Delta_eff = 0.832 nm); consider atomistic spin dynamics for monolayer-scale vertical gradients.',
                '计算器推荐的 7-smooth 亚纳米网格（该实验论文无模拟网格）：采用 0.28 nm 各向同性单元（0.336 * Delta_eff，Delta_eff = 0.832 nm）；若研究单层尺度的纵向自旋梯度，建议改用原子级自旋动力学。',
            ),
        },
    },

    'fe3gete2-low-t-wu-2020-wte2-94k': {
        id: 'fe3gete2-low-t-wu-2020-wte2-94k',
        regimeId: 'fe3gete2-low-t',
        materialSystem: 'Fe3GeTe2',
        tier: 'extended-series',
        name: bi(
            'WTe2/Fe3GeTe2 94 K Heterostructure (Wu et al. 2020 Interfacial DMI L-TEM)',
            'WTe2/Fe3GeTe2 94 K 异质结（Wu 等 2020 界面 DMI 洛伦兹电镜）',
        ),
        formula: 'WTe2/Fe3GeTe2',
        sampleForm: bi(
            'Exfoliated 2L WTe2 / 30L Fe3GeTe2 heterostructure (~24 nm FGT)',
            '机械剥离 2 层 WTe2 / 30 层 Fe3GeTe2 范德瓦尔斯异质结（FGT 约 24 nm）',
        ),
        isBulkCrystal: false,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'Wu et al. (2020)',
            journalReference: 'Nature Communications 11, 3860 (2020)',
            doi: '10.1038/s41467-020-17566-x',
            canonicalUrl: 'https://doi.org/10.1038/s41467-020-17566-x',
            sourceLocator: 'Figs. 2-4, Eqs. 1-2 (pp. 3-5, 94 K L-TEM)',
        },
        description: bi(
            'Cryogenic Lorentz-TEM characterization of Neel-type skyrmions and aligned stripe domains (w = 290 nm at 94 K) in an inversion-broken 2L WTe2 / 30L Fe3GeTe2 heterostructure yielding interfacial |D| = 1.0 mJ/m^2.',
            '反演对称破缺 2L WTe2 / 30L Fe3GeTe2 范德瓦尔斯异质结在 94 K 下的洛伦兹透射电镜表征，由定向条纹畴周期（w = 290 nm）提取出界面 DMI 幅值 |D| = 1.0 mJ/m^2 并观测到 Neel 型斯格明子。',
        ),
        params: {
            M_s: null,
            A_ex: null,
            K_u1: null,
            K_s: null,
            D: 0.001,
            D_type: 'interfacial',
            D_sign_convention: 'magnitude-only',
            D_s: null,
            alpha: null,
            g_factor: null,
            thickness_m: 24e-9,
            temperature_K: 94,
        },
        provenance: {
            M_s: {
                source: 'unmeasured',
                caveat: bi(
                    '94 to 100 K M_s is omitted from the main text and deferred to Supplementary Note 8 (back-calculation from w = 290 nm, delta_w = 0.77 mJ/m^2, and beta = 0.31 corresponds to ~321.6 kA/m, scaled from Leon-Brito 2016).',
                    '正文未印出 94 至 100 K M_s 数值（置于补充说明 8；由 w = 290 nm、delta_w = 0.77 mJ/m^2 与 beta = 0.31 反推约 321.6 kA/m，系由 Leon-Brito 2016 低温值按温度标度）。',
                ),
            },
            A_ex: {
                source: 'unmeasured',
                caveat: bi(
                    '94 to 100 K A_ex is omitted from the main text and deferred to Supplementary Note 8.',
                    '正文未印出 94 至 100 K A_ex 数值（见原文补充说明 8）。',
                ),
            },
            K_u1: {
                source: 'unmeasured',
                caveat: bi(
                    '94 to 100 K K_u1 and K_eff are omitted from the main text and deferred to Supplementary Note 8.',
                    '正文未印出 94 至 100 K K_u1 与 K_eff 数值（见原文补充说明 8）。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'micromagnetic-fit',
                method: bi(
                    'Interfacial DMI magnitude |D| = 1.0 mJ/m^2 extracted from 94 K L-TEM stripe width w = 290 nm and delta_w = 0.77 mJ/m^2 using beta = 0.31.',
                    '利用 beta = 0.31 从 94 K L-TEM 条纹畴宽 w = 290 nm 与畴壁能 delta_w = 0.77 mJ/m^2 提取的界面 DMI 幅值 |D| = 1.0 mJ/m^2。',
                ),
                upstreamCitation:
                    'Leon-Brito et al., J. Appl. Phys. 120, 083903 (2016) [DOI: 10.1063/1.4961592]',
            },
            D_s: {
                source: 'unmeasured',
                caveat: bi(
                    'Interface-normalized D_s is not tabulated separately from volume-averaged |D| across the 30L (~24 nm) flake.',
                    '未在 30 层（~24 nm）薄片有效体积平均 |D| 之外单独列出界面归一化常数 D_s。',
                ),
            },
            alpha: {
                source: 'unmeasured',
                caveat: bi(
                    'Gilbert damping alpha was not measured.',
                    '未测量 Gilbert 阻尼因子 alpha。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Spectroscopic g-factor was not measured.',
                    '未测量光谱 g 因子。',
                ),
            },
        },
        caveats: [
            {
                kind: 'supplement-deferred-derivation',
                summary: bi(
                    'Numerical 94 to 100 K values of M_s, A_ex, and K_eff are omitted from the main article (deferred to Supplementary Note 8) and reflect temperature scaling from Leon-Brito et al. (2016) rather than direct magnetometry on the 24 nm flake.',
                    '94 至 100 K 下的 M_s、A_ex 与 K_eff 具体数值未载入正文（置于补充说明 8），且系由 Leon-Brito 等 (2016) 低温体相参数按温度标度，而非对 24 nm 薄片的直接磁测量。',
                ),
            },
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'Equation (2) in Wu et al. evaluates a Bloch-to-Neel wall-chirality threshold (~0.1 mJ/m^2 using thin-film K_d rather than wall demagnetization N_x * K_d), which differs from the spontaneous chiral-spiral threshold D_c = (4/pi) * sqrt(A_ex * K_eff).',
                    'Wu 等人公式 (2) 计算的是 Bloch 至 Neel 畴壁手性转变阈值（~0.1 mJ/m^2，且误用薄膜 K_d 代替壁内退磁项 N_x * K_d），不同于自发手性螺旋阈值 D_c = (4/pi) * sqrt(A_ex * K_eff)。',
                ),
            },
            {
                kind: 'cross-stack-or-temperature-mixing',
                summary: bi(
                    'Transport topological Hall loops extend down to 2 K on 1L WTe2 / 4L Fe3GeTe2, whereas L-TEM domain imaging and |D| = 1.0 mJ/m^2 correspond to 30L (~24 nm) at 94 to 100 K.',
                    '输运拓扑霍尔回线测量针对低至 2 K 的 1L WTe2 / 4L Fe3GeTe2 超薄结，而 L-TEM 实空间磁畴成像及 |D| = 1.0 mJ/m^2 对应 94 至 100 K 下的 30L（~24 nm）样品。',
                ),
            },
        ],
        recommendedMesh: null,
    },
};

const ORDERED_PRESET_IDS: readonly MaterialsExplorerPresetId[] = Object.freeze([
    // 1. Permalloy 300 K
    'permalloy-300k-mumag-sp4',
    'permalloy-300k-yin-2015-fmr',
    'permalloy-300k-vansteenkiste-2014-sp4',
    // 2. Pt/Co 300 K
    'pt-co-300k-sampaio-2013',
    'pt-co-300k-belmeguenai-2015-0p6nm',
    'pt-co-300k-metaxas-2007-0p5nm',
    'pt-co-300k-metaxas-2007-0p6nm',
    'pt-co-300k-metaxas-2007-0p7nm',
    'pt-co-300k-metaxas-2007-0p8nm',
    'pt-co-300k-vansteenkiste-2014-thiaville',
    'pt-co-300k-belmeguenai-2015-0p8nm',
    'pt-co-300k-belmeguenai-2015-0p9nm',
    'pt-co-300k-belmeguenai-2015-0p95nm',
    'pt-co-300k-belmeguenai-2015-1p2nm',
    // 3. YIG 300 K
    'yig-300k-chang-2014-sputtered',
    'yig-300k-klingler-2015-lpe-e1',
    'yig-300k-chang-2014-sputtered-ip',
    'yig-300k-klingler-2015-lpe-e2',
    'yig-300k-klingler-2015-lpe-e3',
    // 4. Fe3GaTe2 300 K
    'fe3gate2-300k-huang-2026-synapse-sim',
    'fe3gate2-300k-lee-2025-bulk-exp',
    'fe3gate2-300k-zhang-2022-bulk',
    'fe3gate2-300k-zhang-2022-nanosheet-9p5nm',
    'fe3gate2-300k-zhang-2024-ltem',
    'fe3gate2-300k-lee-2025-neel-sim',
    // 5. Fe3GaTe2 2 K
    'fe3gate2-2k-mei-2026-sim',
    'fe3gate2-2k-lee-2025-bulk-exp',
    'fe3gate2-2k-mei-2026-bulk-exp',
    'fe3gate2-2k-zhang-2022-bulk-3k',
    'fe3gate2-2k-zhang-2024-dft-0k',
    // 6. Fe3GeTe2 low-T
    'fe3gete2-low-t-garland-2025-stepped-sim',
    'fe3gete2-low-t-leon-brito-2016-bulk-5k',
    'fe3gete2-low-t-wu-2020-wte2-94k',
]);

deepFreeze(MATERIALS_EXPLORER_PRESETS);

export const MATERIALS_EXPLORER_PRESET_LIST: readonly MaterialsExplorerPreset[] = Object.freeze(
    ORDERED_PRESET_IDS.map((id) => MATERIALS_EXPLORER_PRESETS[id]),
);

export const MATERIALS_EXPLORER_REGIMES: Readonly<
    Record<MaterialsExplorerRegimeId, MaterialsExplorerRegimeGroup>
> = {
    'permalloy-300k': {
        regimeId: 'permalloy-300k',
        materialSystem: 'Permalloy',
        label: bi('Permalloy (Ni80Fe20, 300 K)', '坡莫合金 (Ni80Fe20, 300 K)'),
        formula: 'Ni80Fe20',
        targetTemperatureLabel: bi('300 K', '300 K'),
        defaultPresetId: 'permalloy-300k-mumag-sp4',
        featuredPresetIds: [
            'permalloy-300k-mumag-sp4',
            'permalloy-300k-yin-2015-fmr',
        ],
        presetIds: [
            'permalloy-300k-mumag-sp4',
            'permalloy-300k-yin-2015-fmr',
            'permalloy-300k-vansteenkiste-2014-sp4',
        ],
        completeCorePresetIds: ['permalloy-300k-mumag-sp4'],
        coverageSummary: bi(
            'Soft in-plane metallic ferromagnet (K_eff < 0). Contrasts the complete athermal NIST muMAG SP#4 solver benchmark (M_s = 800 kA/m, A_ex = 13 pJ/m, K_u1 = 0, D = 0, alpha = 0.02) against measured 300 K sputtered-film FMR/PSSW constants (Yin et al. 2015, where K_u1 is not separated from M_eff) and the partial MuMax3 Sec. V.D secondary citation.',
            '面内易轴软磁金属铁磁体（K_eff < 0）：对比完整的无热 NIST muMAG SP#4 求解器标准基准（M_s = 800 kA/m, A_ex = 13 pJ/m, K_u1 = 0, D = 0, alpha = 0.02）、300 K 溅射薄膜宽频 FMR/PSSW 实测参数（Yin 等 2015，K_u1 未从 M_eff 分离）以及 MuMax3 第 V.D 节的不完整二次引用。',
        ),
    },
    'pt-co-300k': {
        regimeId: 'pt-co-300k',
        materialSystem: 'Pt/Co',
        label: bi('Ultrathin Pt/Co Heterostructures (300 K)', '超薄 Pt/Co 异质结体系 (300 K)'),
        formula: 'Pt/Co',
        targetTemperatureLabel: bi('300 K', '300 K'),
        defaultPresetId: 'pt-co-300k-sampaio-2013',
        featuredPresetIds: [
            'pt-co-300k-sampaio-2013',
            'pt-co-300k-belmeguenai-2015-0p6nm',
        ],
        presetIds: [
            'pt-co-300k-sampaio-2013',
            'pt-co-300k-belmeguenai-2015-0p6nm',
            'pt-co-300k-metaxas-2007-0p5nm',
            'pt-co-300k-metaxas-2007-0p6nm',
            'pt-co-300k-metaxas-2007-0p7nm',
            'pt-co-300k-metaxas-2007-0p8nm',
            'pt-co-300k-vansteenkiste-2014-thiaville',
            'pt-co-300k-belmeguenai-2015-0p8nm',
            'pt-co-300k-belmeguenai-2015-0p9nm',
            'pt-co-300k-belmeguenai-2015-0p95nm',
            'pt-co-300k-belmeguenai-2015-1p2nm',
        ],
        completeCorePresetIds: [
            'pt-co-300k-sampaio-2013',
            'pt-co-300k-metaxas-2007-0p5nm',
            'pt-co-300k-metaxas-2007-0p6nm',
            'pt-co-300k-metaxas-2007-0p7nm',
            'pt-co-300k-metaxas-2007-0p8nm',
            'pt-co-300k-vansteenkiste-2014-thiaville',
        ],
        coverageSummary: bi(
            'Interfacial-PMA and interfacial-DMI heavy-metal/ferromagnet trilayers where K_u1 and D scale ~1/t. Pairs the Sampaio et al. (2013) skyrmion simulation benchmark (0.4 nm Pt/Co/AlOx) and direct 300 K BLS DMI measurements (Belmeguenai et al. 2015, 0.6 to 1.2 nm, A_ex and alpha unmeasured) with the full 0.5 to 0.8 nm symmetric Pt/Co/Pt domain-wall mobility series (Metaxas et al. 2007, D unmeasured) and the Thiaville Co/Pt strip benchmark.',
            'K_u1 与 D 近似按 1/t 标度的重金属/铁磁超薄多层膜：主推 Sampaio 等 (2013) 斯格明子模拟基准（0.4 nm Pt/Co/AlOx）与 Belmeguenai 等 (2015) 300 K 布里渊光散射直接界面 DMI 测量（0.6 至 1.2 nm，A_ex 与 alpha 未测），并在扩展目录完整收录 Metaxas 等 (2007) 对称 Pt/Co/Pt 厚度系列（0.5 至 0.8 nm，D 未测）及 Thiaville Co/Pt 条带基准。',
        ),
    },
    'yig-300k': {
        regimeId: 'yig-300k',
        materialSystem: 'YIG',
        label: bi('Yttrium Iron Garnet (Y3Fe5O12, 300 K)', '钇铁石榴石 (Y3Fe5O12, 300 K)'),
        formula: 'Y3Fe5O12',
        targetTemperatureLabel: bi('300 K', '300 K'),
        defaultPresetId: 'yig-300k-chang-2014-sputtered',
        featuredPresetIds: [
            'yig-300k-chang-2014-sputtered',
            'yig-300k-klingler-2015-lpe-e1',
        ],
        presetIds: [
            'yig-300k-chang-2014-sputtered',
            'yig-300k-klingler-2015-lpe-e1',
            'yig-300k-chang-2014-sputtered-ip',
            'yig-300k-klingler-2015-lpe-e2',
            'yig-300k-klingler-2015-lpe-e3',
        ],
        completeCorePresetIds: [],
        coverageSummary: bi(
            'Ultra-low-damping insulating ferrimagnet in the low-energy acoustic single-sublattice limit. No single audited YIG paper measures a complete {M_s, A_ex, K_u1, alpha} tuple, and no composite preset is fabricated: Chang et al. (2014) measure M_s, alpha, and g on 22.3 nm sputtered YIG (OOP and IP FMR), whereas Klingler et al. (2015) measure M_s and A_ex on 0.90 to 2.59 um Pb-substituted LPE films (E1 to E3).',
            '低能声学支单亚晶格近似下的超低阻尼绝缘亚铁磁体。没有任何单一已审计文献同时测齐 {M_s, A_ex, K_u1, alpha}，本目录严格不拼凑合成预设：Chang 等 (2014) 测定了 22.3 nm 溅射纯 YIG 的 M_s、alpha 与 g（面外与面内 FMR），Klingler 等 (2015) 测定了 0.90 至 2.59 um 掺 Pb 液相外延厚膜（E1 至 E3）的 M_s 与 A_ex。',
        ),
    },
    'fe3gate2-300k': {
        regimeId: 'fe3gate2-300k',
        materialSystem: 'Fe3GaTe2',
        label: bi('2D van der Waals Fe3GaTe2 (300 K)', '二维范德瓦尔斯磁体 Fe3GaTe2 (300 K)'),
        formula: 'Fe3GaTe2',
        targetTemperatureLabel: bi('300 K', '300 K'),
        defaultPresetId: 'fe3gate2-300k-huang-2026-synapse-sim',
        featuredPresetIds: [
            'fe3gate2-300k-huang-2026-synapse-sim',
            'fe3gate2-300k-lee-2025-bulk-exp',
        ],
        presetIds: [
            'fe3gate2-300k-huang-2026-synapse-sim',
            'fe3gate2-300k-lee-2025-bulk-exp',
            'fe3gate2-300k-zhang-2022-bulk',
            'fe3gate2-300k-zhang-2022-nanosheet-9p5nm',
            'fe3gate2-300k-zhang-2024-ltem',
            'fe3gate2-300k-lee-2025-neel-sim',
        ],
        completeCorePresetIds: [
            'fe3gate2-300k-huang-2026-synapse-sim',
            'fe3gate2-300k-lee-2025-neel-sim',
        ],
        coverageSummary: bi(
            'Above-room-temperature 2D van der Waals magnet with two inequivalent Fe sites and pronounced defect/stoichiometry sensitivity. Features the complete 60 nm Pt/Fe3GaTe2 skyrmionic-synapse MuMax3 preset (Huang et al. 2026, 4 nm cell, alpha = 0.02) alongside direct 300 K CVT bulk magnetometry (Lee et al. 2025, M_s = 295 kA/m, K_u1 = 0.79 MJ/m^3), while retaining G. Zhang et al. (2022), C. Zhang et al. (2024), and Lee et al. (2025) Neel-skyrmion simulation records in the extended catalog.',
            '具有两个不等价磁性铁位且对化学计量比与局域缺陷高度敏感的室温以上二维范德瓦尔斯铁磁体：主推完整的 60 nm Pt/Fe3GaTe2 斯格明子突触 MuMax3 模拟预设（Huang 等 2026，4 nm 网格，alpha = 0.02）与 300 K 近整比体单晶磁测量（Lee 等 2025，M_s = 295 kA/m, K_u1 = 0.79 MJ/m^3），并在扩展目录保留 G. Zhang 等 (2022)、C. Zhang 等 (2024) 及 Lee 等 (2025) Neel 斯格明子模拟记录。',
        ),
    },
    'fe3gate2-2k': {
        regimeId: 'fe3gate2-2k',
        materialSystem: 'Fe3GaTe2',
        label: bi('2D van der Waals Fe3GaTe2 (2 K Cryogenic Regime)', '二维范德瓦尔斯磁体 Fe3GaTe2 (2 K 低温区)'),
        formula: 'Fe3GaTe2',
        targetTemperatureLabel: bi('2 K', '2 K'),
        defaultPresetId: 'fe3gate2-2k-mei-2026-sim',
        featuredPresetIds: [
            'fe3gate2-2k-mei-2026-sim',
            'fe3gate2-2k-lee-2025-bulk-exp',
        ],
        presetIds: [
            'fe3gate2-2k-mei-2026-sim',
            'fe3gate2-2k-lee-2025-bulk-exp',
            'fe3gate2-2k-mei-2026-bulk-exp',
            'fe3gate2-2k-zhang-2022-bulk-3k',
            'fe3gate2-2k-zhang-2024-dft-0k',
        ],
        completeCorePresetIds: ['fe3gate2-2k-mei-2026-sim'],
        coverageSummary: bi(
            'Cryogenic high-anisotropy regime of Fe3GaTe2. Pairs the complete 2 K single-domain and Brown-paradox coercivity MuMax3 preset (Mei et al. 2026, Q = 13.82) with direct 2 K bulk magnetometry (Lee et al. 2025, establishing an intralayer ferrimagnetic ground state below ~290 K), while preserving Mei et al. (2026) bulk torque fits, G. Zhang et al. (2022) 3 K VSM, and C. Zhang et al. (2024) 0 K DFT DMI records.',
            'Fe3GaTe2 极低温强各向异性温区：主推完整的 2 K 单畴翻转与 Brown 佯谬巨矫顽力 MuMax3 模拟预设（Mei 等 2026，Q = 13.82）以及证实 ~290 K 以下层内亚铁磁基态的 2 K 体单晶实测数据（Lee 等 2025），并在扩展目录保留 Mei 等 (2026) 体单晶拟合、G. Zhang 等 (2022) 3 K VSM 及 C. Zhang 等 (2024) 0 K DFT DMI 记录。',
        ),
    },
    'fe3gete2-low-t': {
        regimeId: 'fe3gete2-low-t',
        materialSystem: 'Fe3GeTe2',
        label: bi('2D van der Waals Fe3GeTe2 (Low-T, 2 K to 100 K)', '二维范德瓦尔斯磁体 Fe3GeTe2 (2 K 至 100 K 低温区)'),
        formula: 'Fe3GeTe2',
        targetTemperatureLabel: bi('2 K to 100 K', '2 K 至 100 K'),
        defaultPresetId: 'fe3gete2-low-t-garland-2025-stepped-sim',
        featuredPresetIds: [
            'fe3gete2-low-t-garland-2025-stepped-sim',
            'fe3gete2-low-t-leon-brito-2016-bulk-5k',
        ],
        presetIds: [
            'fe3gete2-low-t-garland-2025-stepped-sim',
            'fe3gete2-low-t-leon-brito-2016-bulk-5k',
            'fe3gete2-low-t-wu-2020-wte2-94k',
        ],
        completeCorePresetIds: [
            'fe3gete2-low-t-garland-2025-stepped-sim',
            'fe3gete2-low-t-leon-brito-2016-bulk-5k',
        ],
        coverageSummary: bi(
            'High-Q cryogenic 2D van der Waals PMA ferromagnet (T_C ~ 200 to 230 K). Features the complete 100 K stepped-flake Neel-skyrmion and 360-degree domain-wall MuMax3 simulation preset (Garland et al. 2025) alongside canonical 4 to 5 K bulk SQUID/MFM constants (Leon-Brito et al. 2016, where Delta_eff ~ 0.83 nm approaches atomic layer spacing and D is unmeasured) and 94 K WTe2/Fe3GeTe2 interfacial-DMI L-TEM data (Wu et al. 2020).',
            '高 Q 低温二维范德瓦尔斯垂直各向异性铁磁体（T_C ~ 200 至 230 K）：主推完整的 100 K 台阶薄片 Neel 斯格明子与 360 度畴壁网络 MuMax3 模拟预设（Garland 等 2025）以及经典的 4 至 5 K 体单晶 SQUID/MFM 参数（Leon-Brito 等 2016，Delta_eff ~ 0.83 nm 接近单层晶格厚度，D 未测），并在扩展目录收录 94 K WTe2/Fe3GeTe2 界面 DMI 洛伦兹电镜数据（Wu 等 2020）。',
        ),
    },
};

deepFreeze(MATERIALS_EXPLORER_REGIMES);

export const MATERIALS_EXPLORER_REGIME_LIST: readonly MaterialsExplorerRegimeGroup[] =
    Object.freeze(MATERIALS_EXPLORER_REGIME_IDS.map((id) => MATERIALS_EXPLORER_REGIMES[id]));

export function getMaterialsExplorerPreset(
    id: MaterialsExplorerPresetId,
): MaterialsExplorerPreset {
    const preset =
        typeof id === 'string' &&
        Object.prototype.hasOwnProperty.call(MATERIALS_EXPLORER_PRESETS, id)
            ? MATERIALS_EXPLORER_PRESETS[id]
            : undefined;
    if (!preset) {
        throw new RangeError(`Unknown Materials Explorer preset ID: '${formatUnknownLabel(id)}'`);
    }
    return preset;
}

export function getMaterialsExplorerRegime(
    regimeId: MaterialsExplorerRegimeId,
): MaterialsExplorerRegimeGroup {
    const regime =
        typeof regimeId === 'string' &&
        Object.prototype.hasOwnProperty.call(MATERIALS_EXPLORER_REGIMES, regimeId)
            ? MATERIALS_EXPLORER_REGIMES[regimeId]
            : undefined;
    if (!regime) {
        throw new RangeError(
            `Unknown Materials Explorer regime ID: '${formatUnknownLabel(regimeId)}'`,
        );
    }
    return regime;
}

const PRESETS_BY_REGIME: Readonly<
    Record<MaterialsExplorerRegimeId, readonly MaterialsExplorerPreset[]>
> = deepFreeze({
    'permalloy-300k': MATERIALS_EXPLORER_REGIMES['permalloy-300k'].presetIds.map(
        (id) => MATERIALS_EXPLORER_PRESETS[id],
    ),
    'pt-co-300k': MATERIALS_EXPLORER_REGIMES['pt-co-300k'].presetIds.map(
        (id) => MATERIALS_EXPLORER_PRESETS[id],
    ),
    'yig-300k': MATERIALS_EXPLORER_REGIMES['yig-300k'].presetIds.map(
        (id) => MATERIALS_EXPLORER_PRESETS[id],
    ),
    'fe3gate2-300k': MATERIALS_EXPLORER_REGIMES['fe3gate2-300k'].presetIds.map(
        (id) => MATERIALS_EXPLORER_PRESETS[id],
    ),
    'fe3gate2-2k': MATERIALS_EXPLORER_REGIMES['fe3gate2-2k'].presetIds.map(
        (id) => MATERIALS_EXPLORER_PRESETS[id],
    ),
    'fe3gete2-low-t': MATERIALS_EXPLORER_REGIMES['fe3gete2-low-t'].presetIds.map(
        (id) => MATERIALS_EXPLORER_PRESETS[id],
    ),
});

export function getMaterialsExplorerPresetsByRegime(
    regimeId: MaterialsExplorerRegimeId,
): readonly MaterialsExplorerPreset[] {
    const regime = getMaterialsExplorerRegime(regimeId);
    return PRESETS_BY_REGIME[regime.regimeId];
}

// ---------------------------------------------------------------------------
// 3. Zero-Fallback Partial-Parameter Evaluator, Safe Partial-Fill & Bridges
// ---------------------------------------------------------------------------

const PARAMETER_KEYS: readonly MaterialsExplorerParameterKey[] = Object.freeze([
    'M_s',
    'A_ex',
    'K_u1',
    'K_s',
    'D',
    'D_s',
    'alpha',
    'g_factor',
]);

const SOLVER_PATCH_FIELD_SET: ReadonlySet<PartialPresetFieldKey> = new Set<PartialPresetFieldKey>([
    'M_s',
    'A_ex',
    'K_u1',
    'D',
    'alpha',
    'g_factor',
    'thickness_m',
    'temperature_K',
]);

function isSolverPatchFieldKey(k: PartialPresetFieldKey): k is PartialPresetSolverFieldKey {
    return SOLVER_PATCH_FIELD_SET.has(k);
}

function formatUnknownLabel(x: unknown): string {
    if (typeof x === 'string') {
        return x;
    }
    if (
        x === null ||
        x === undefined ||
        typeof x === 'number' ||
        typeof x === 'boolean' ||
        typeof x === 'bigint' ||
        typeof x === 'symbol'
    ) {
        return String(x);
    }
    return '[object]';
}

function isValidDemagMode(x: unknown): x is DemagMode {
    return x === 'thin-film' || x === 'aharoni-prism';
}

function isValidPrismDimensions(x: unknown): x is PrismDimensions {
    if (!isPlainObject(x)) {
        return false;
    }
    const d = x as Partial<PrismDimensions>;
    return isPositiveFinite(d.Lx) && isPositiveFinite(d.Ly) && isPositiveFinite(d.Lz);
}

function isValidDmiType(x: unknown): x is MaterialsExplorerDmiType | null | undefined {
    return x === undefined || x === null || x === 'interfacial' || x === 'bulk' || x === 'none';
}

function isValidDmiSignConvention(
    x: unknown,
): x is MaterialsExplorerDmiSignConvention | null | undefined {
    return (
        x === undefined ||
        x === null ||
        x === 'signed-chirality' ||
        x === 'magnitude-only' ||
        x === 'none'
    );
}

function isValidPresetObject(x: unknown): x is MaterialsExplorerPreset {
    if (!isPlainObject(x)) {
        return false;
    }
    const cand = x as Partial<MaterialsExplorerPreset>;
    return (
        typeof cand.id === 'string' &&
        typeof cand.regimeId === 'string' &&
        isPlainObject(cand.params)
    );
}

const CANONICAL_PRESET_PARAM_KEYS: ReadonlyArray<keyof MaterialsExplorerPreset['params']> =
    Object.freeze([
        'M_s',
        'A_ex',
        'K_u1',
        'K_s',
        'D',
        'D_type',
        'D_sign_convention',
        'D_s',
        'alpha',
        'g_factor',
        'thickness_m',
        'temperature_K',
    ]);

function isPresetLikeWrapper(x: object): boolean {
    return (
        'params' in x ||
        'regimeId' in x ||
        'id' in x ||
        'citation' in x ||
        'provenance' in x ||
        'materialSystem' in x
    );
}

function matchesCanonicalCatalogPreset(
    cand: MaterialsExplorerPreset,
    canonical: MaterialsExplorerPreset,
): boolean {
    if (cand === canonical) {
        return true;
    }
    if (cand.regimeId !== canonical.regimeId) {
        return false;
    }
    const candParams = cand.params as MaterialsExplorerParameters;
    if (
        candParams.demagMode !== undefined ||
        candParams.dimensions !== undefined ||
        candParams.theta_B_deg !== undefined
    ) {
        return false;
    }
    for (const key of CANONICAL_PRESET_PARAM_KEYS) {
        if (!Object.is(cand.params[key], canonical.params[key])) {
            return false;
        }
    }
    return true;
}

function resolveRawExplorerParams(
    presetOrParams:
        | MaterialsExplorerPreset
        | MaterialsExplorerPresetId
        | MaterialsExplorerParameters,
): { presetId: MaterialsExplorerPresetId | null; params: MaterialsExplorerParameters } | null {
    if (typeof presetOrParams === 'string') {
        return Object.prototype.hasOwnProperty.call(MATERIALS_EXPLORER_PRESETS, presetOrParams)
            ? {
                  presetId: presetOrParams,
                  params: MATERIALS_EXPLORER_PRESETS[presetOrParams].params,
              }
            : null;
    }
    if (!isPlainObject(presetOrParams)) {
        return null;
    }
    if (isPresetLikeWrapper(presetOrParams)) {
        if (!isValidPresetObject(presetOrParams)) {
            return null;
        }
        const canonical = Object.prototype.hasOwnProperty.call(
            MATERIALS_EXPLORER_PRESETS,
            presetOrParams.id,
        )
            ? MATERIALS_EXPLORER_PRESETS[presetOrParams.id]
            : undefined;
        const verifiedId =
            canonical !== undefined && matchesCanonicalCatalogPreset(presetOrParams, canonical)
                ? canonical.id
                : null;
        return { presetId: verifiedId, params: presetOrParams.params };
    }
    return { presetId: null, params: presetOrParams as MaterialsExplorerParameters };
}

function buildInvalidExplorerOutput(
    reason: string,
    demag?: DemagFactorsResult,
): MaterialsExplorerEvaluationOutput {
    const err = invalidResult(reason);
    const fallbackDemag: DemagFactorsResult = demag ?? {
        mode: 'thin-film',
        Nx: err,
        Ny: err,
        Nz: err,
        trace: err,
        dN: err,
    };
    return deepFreeze({
        valid: false,
        completeness: 'partial',
        presentParameters: Object.freeze([]),
        missingParameters: PARAMETER_KEYS,
        demag: fallbackDemag,
        easyAxisRegime: 'invalid',
        chiralRegime: 'invalid',
        gammaLL: err,
        D_abs: err,
        K_d: err,
        K_eff: err,
        Q: err,
        l_ex: err,
        l_ex_alt: err,
        D_ex_T_m2: err,
        Delta_0: err,
        delta_w_bare: err,
        sigma_0_bare: err,
        t_c: err,
        l_c_bare: err,
        R_sd: err,
        Delta_eff: err,
        delta_DW: err,
        sigma_0: err,
        sigma_DW: err,
        D_c: err,
        kappa: err,
        l_c_0: err,
        l_c: err,
        t_over_l_c_0: err,
        t_over_l_c: err,
        xi_DMI: err,
        L_D: err,
        Q_sp: err,
        B_s: err,
        B_K: err,
        B_Keff: err,
        B_DMI: err,
        B_D: err,
        B_W_0: err,
        B_W_DMI: err,
        B_sw: err,
    });
}

function formatMissingReason(missing: readonly string[]): string {
    if (missing.length === 1) {
        return `Required parameter ${missing[0]} not provided`;
    }
    return `Required parameters (${missing.join(', ')}) not provided`;
}

/**
 * Evaluates all derivable static and gyromagnetic micromagnetic quantities from
 * complete or partial Materials Explorer parameter sets with zero silent fallbacks.
 *
 * - Every `null` or `undefined` parameter is treated strictly as unknown (`status: 'na'`).
 * - Explicit `K_u1 = 0` or `0 < K_u1 <= dN * K_d` (`K_eff <= 0`) evaluates `K_eff` and `Q`
 *   cleanly while gating effective PMA scales (`Delta_eff`, `D_c`, `kappa`, etc.) to `'na'`
 *   with `IN_PLANE_PMA_NA_REASON`.
 * - Any supplied non-null parameter outside its physical domain (`M_s <= 0`, `A_ex <= 0`,
 *   `alpha < 0`, `g_factor <= 0`, `thickness_m <= 0`, `temperature_K < 0`, invalid or
 *   contradictory `D_type` / `D_sign_convention`, non-plain object, or non-finite) fails
 *   fast with `valid: false` and `status: 'invalid'`.
 */
export function evaluateMaterialsExplorerParameters(
    params: MaterialsExplorerParameters,
): MaterialsExplorerEvaluationOutput {
    if (!isPlainObject(params)) {
        return buildInvalidExplorerOutput('MaterialsExplorerParameters plain object is required');
    }

    if (!isValidDmiType(params.D_type)) {
        return buildInvalidExplorerOutput(
            "DMI symmetry type D_type must be 'interfacial', 'bulk', 'none', or null",
        );
    }
    if (!isValidDmiSignConvention(params.D_sign_convention)) {
        return buildInvalidExplorerOutput(
            "DMI sign convention D_sign_convention must be 'signed-chirality', 'magnitude-only', 'none', or null",
        );
    }

    const hasMs = params.M_s !== undefined && params.M_s !== null;
    const hasAex = params.A_ex !== undefined && params.A_ex !== null;
    const hasKu1 = params.K_u1 !== undefined && params.K_u1 !== null;
    const hasKs = params.K_s !== undefined && params.K_s !== null;
    const hasD = params.D !== undefined && params.D !== null;
    const hasDs = params.D_s !== undefined && params.D_s !== null;
    const hasAlpha = params.alpha !== undefined && params.alpha !== null;
    const hasG = params.g_factor !== undefined && params.g_factor !== null;
    const hasThickness = params.thickness_m !== undefined && params.thickness_m !== null;
    const hasTemp = params.temperature_K !== undefined && params.temperature_K !== null;

    if (hasMs && !isPositiveFinite(params.M_s)) {
        return buildInvalidExplorerOutput('Saturation magnetization M_s must be finite and > 0');
    }
    if (hasAex && !isPositiveFinite(params.A_ex)) {
        return buildInvalidExplorerOutput('Exchange stiffness A_ex must be finite and > 0');
    }
    if (hasKu1 && !isFiniteNumber(params.K_u1)) {
        return buildInvalidExplorerOutput('Uniaxial anisotropy K_u1 must be a finite number');
    }
    if (hasKs && !isFiniteNumber(params.K_s)) {
        return buildInvalidExplorerOutput('Surface anisotropy K_s must be a finite number');
    }
    if (hasD && !isFiniteNumber(params.D)) {
        return buildInvalidExplorerOutput('DMI constant D must be a finite number');
    }
    if (hasD && params.D! !== 0 && params.D_type === 'none') {
        return buildInvalidExplorerOutput(
            "DMI constant D must be 0 when D_type is 'none'",
        );
    }
    if (hasD && params.D! !== 0 && params.D_sign_convention === 'none') {
        return buildInvalidExplorerOutput(
            "DMI constant D must be 0 when D_sign_convention is 'none'",
        );
    }
    if (hasD && params.D_sign_convention === 'magnitude-only' && params.D! < 0) {
        return buildInvalidExplorerOutput(
            "DMI constant D must be non-negative (>= 0) when D_sign_convention is 'magnitude-only'",
        );
    }
    if (hasDs && !isFiniteNumber(params.D_s)) {
        return buildInvalidExplorerOutput('Surface DMI constant D_s must be a finite number');
    }
    if (hasAlpha && !isNonNegativeFinite(params.alpha)) {
        return buildInvalidExplorerOutput('Gilbert damping alpha must be finite and >= 0');
    }
    if (hasG && !isPositiveFinite(params.g_factor)) {
        return buildInvalidExplorerOutput('Lande g-factor must be finite and > 0');
    }
    if (hasThickness && !isPositiveFinite(params.thickness_m)) {
        return buildInvalidExplorerOutput('Film thickness thickness_m must be finite and > 0');
    }
    if (hasTemp && !isNonNegativeFinite(params.temperature_K)) {
        return buildInvalidExplorerOutput('Temperature temperature_K must be finite and >= 0 K');
    }

    const thetaDeg = params.theta_B_deg !== undefined ? params.theta_B_deg : 0;
    if (!isFiniteNumber(thetaDeg)) {
        return buildInvalidExplorerOutput('Field polar angle theta_B_deg must be a finite number');
    }

    if (params.dimensions !== undefined && !isValidPrismDimensions(params.dimensions)) {
        return buildInvalidExplorerOutput(
            'Prism dimensions Lx, Ly, Lz must all be finite positive numbers (> 0)',
        );
    }

    const demagMode = params.demagMode !== undefined ? params.demagMode : 'thin-film';
    if (!isValidDemagMode(demagMode)) {
        return buildInvalidExplorerOutput(
            "Demagnetization mode demagMode must be 'thin-film' or 'aharoni-prism'",
        );
    }
    const demag = computeDemagFactors(demagMode, params.dimensions);
    if (demag.dN.status !== 'ok' || demag.dN.value === null) {
        return buildInvalidExplorerOutput(
            demag.dN.reason ?? 'Invalid demagnetization geometry',
            demag,
        );
    }
    const dN = demag.dN.value;

    const presentParameters: MaterialsExplorerParameterKey[] = [];
    const missingParameters: MaterialsExplorerParameterKey[] = [];
    const presencePairs: ReadonlyArray<readonly [MaterialsExplorerParameterKey, boolean]> = [
        ['M_s', hasMs],
        ['A_ex', hasAex],
        ['K_u1', hasKu1],
        ['K_s', hasKs],
        ['D', hasD],
        ['D_s', hasDs],
        ['alpha', hasAlpha],
        ['g_factor', hasG],
    ];
    for (const [key, isPresent] of presencePairs) {
        if (isPresent) {
            presentParameters.push(key);
        } else {
            missingParameters.push(key);
        }
    }

    let completeness: MaterialsExplorerCompleteness;
    if (presentParameters.length === 0) {
        completeness = 'empty';
    } else if (hasMs && hasAex && hasKu1 && hasD && hasAlpha) {
        completeness = 'complete-full';
    } else if (hasMs && hasAex && hasKu1) {
        completeness = 'complete-core';
    } else {
        completeness = 'partial';
    }

    // 1. Gyromagnetic ratio (strictly from g_factor; no silent fallback to MuMax3 default)
    let gammaLL: QuantityResult;
    if (hasG) {
        gammaLL = resolveGammaLL({ mode: 'g-factor', g: params.g_factor! });
        if (gammaLL.status === 'invalid') {
            return buildInvalidExplorerOutput(
                gammaLL.reason ?? 'Failed to resolve gyromagnetic ratio from g_factor',
                demag,
            );
        }
    } else {
        gammaLL = naResult('Required parameter g_factor not provided');
    }

    // 2. DMI magnitude |D| (strictly from D; no silent fallback to 0)
    const D_abs_val = hasD ? Math.abs(params.D!) : null;
    const D_abs: QuantityResult =
        D_abs_val !== null ? okResult(D_abs_val) : naResult('Required parameter D not provided');

    // 3. Magnetostatic energy K_d and saturation induction B_s
    let mu0Ms2: number | null = null;
    let K_d_val: number | null = null;
    let B_s_val: number | null = null;
    let K_d: QuantityResult;
    let B_s: QuantityResult;

    if (hasMs) {
        const ms = params.M_s!;
        mu0Ms2 = MU_0 * ms * ms;
        B_s_val = MU_0 * ms;
        if (!isPositiveFinite(mu0Ms2) || !isPositiveFinite(B_s_val)) {
            return buildInvalidExplorerOutput(
                'mu_0 * M_s^2 or mu_0 * M_s overflowed or underflowed IEEE-754 double precision',
                demag,
            );
        }
        K_d_val = 0.5 * mu0Ms2;
        K_d = okResult(K_d_val);
        B_s = okResult(B_s_val);
    } else {
        const msNa = naResult('Required parameter M_s not provided');
        K_d = msNa;
        B_s = msNa;
    }

    // 4. Effective perpendicular anisotropy K_eff, quality factor Q, and anisotropy fields
    let K_eff_val: number | null = null;
    let K_eff: QuantityResult;
    let Q: QuantityResult;
    let easyAxisRegime: MaterialsExplorerEasyAxisRegime;
    let B_K: QuantityResult;
    let B_Keff: QuantityResult;
    let B_sw: QuantityResult;

    if (hasMs && hasKu1 && mu0Ms2 !== null && K_d_val !== null) {
        const ms = params.M_s!;
        const ku1 = params.K_u1!;
        K_eff_val = ku1 - dN * K_d_val;
        const qVal = Number.isFinite(2 * ku1) ? (2 * ku1) / mu0Ms2 : 2 * (ku1 / mu0Ms2);
        const bKVal = Number.isFinite(2 * ku1) ? (2 * ku1) / ms : 2 * (ku1 / ms);
        const bKeffVal = Number.isFinite(2 * K_eff_val)
            ? (2 * K_eff_val) / ms
            : 2 * (K_eff_val / ms);

        if (
            !Number.isFinite(K_eff_val) ||
            !Number.isFinite(qVal) ||
            !Number.isFinite(bKVal) ||
            !Number.isFinite(bKeffVal)
        ) {
            return buildInvalidExplorerOutput(
                'Derived anisotropy energy or field quantities overflowed IEEE-754 double precision',
                demag,
            );
        }

        const swRes = computeStonerWohlfarthField(bKeffVal, thetaDeg);
        if (swRes.status !== 'ok') {
            return buildInvalidExplorerOutput(
                swRes.reason ?? 'Stoner-Wohlfarth switching field overflowed IEEE-754 double precision',
                demag,
            );
        }

        K_eff = okResult(K_eff_val);
        Q = okResult(qVal);
        easyAxisRegime =
            K_eff_val > 0 ? 'perpendicular' : K_eff_val < 0 ? 'in-plane' : 'compensated';
        B_K = okResult(bKVal);
        B_Keff = okResult(bKeffVal);
        B_sw = swRes;
    } else {
        const missingAnis: string[] = [];
        if (!hasMs) missingAnis.push('M_s');
        if (!hasKu1) missingAnis.push('K_u1');
        const reason = formatMissingReason(missingAnis);
        K_eff = naResult(reason);
        Q = naResult(reason);
        easyAxisRegime = 'unknown';
        B_K = naResult(reason);
        B_Keff = naResult(reason);
        B_sw = naResult(reason);
    }

    // 5. Magnetostatic exchange lengths l_ex, l_ex_alt & field-form spin-wave stiffness D_ex
    let l_ex: QuantityResult;
    let l_ex_alt: QuantityResult;
    let D_ex_T_m2: QuantityResult;

    if (hasMs && hasAex && mu0Ms2 !== null) {
        const ms = params.M_s!;
        const aex = params.A_ex!;
        const lexRadicand = Number.isFinite(2 * aex) ? (2 * aex) / mu0Ms2 : 2 * (aex / mu0Ms2);
        const lexVal = Math.sqrt(lexRadicand);
        const dexVal = Number.isFinite(2 * aex) ? (2 * aex) / ms : 2 * (aex / ms);
        if (!isPositiveFinite(lexVal) || !Number.isFinite(dexVal)) {
            return buildInvalidExplorerOutput(
                'Exchange length l_ex or spin-wave stiffness D_ex overflowed or underflowed IEEE-754 double precision',
                demag,
            );
        }
        l_ex = okResult(lexVal);
        l_ex_alt = okResult(
            lexVal / Math.SQRT2,
            'Alternative sqrt(A_ex / (mu_0 * M_s^2)) convention',
        );
        D_ex_T_m2 =
            dexVal > 0
                ? okResult(dexVal, 'Field-form spin-wave exchange stiffness 2 * A_ex / M_s [T*m^2]')
                : naResult('Spin-wave stiffness 2 * A_ex / M_s underflowed IEEE-754 subnormal precision');
    } else {
        const missingEx: string[] = [];
        if (!hasMs) missingEx.push('M_s');
        if (!hasAex) missingEx.push('A_ex');
        const reason = formatMissingReason(missingEx);
        l_ex = naResult(reason);
        l_ex_alt = naResult(reason);
        D_ex_T_m2 = naResult(reason);
    }

    // 6. Bare crystalline scales (gated strictly on K_u1 > 0)
    let Delta_0: QuantityResult;
    let delta_w_bare: QuantityResult;
    let sigma_0_bare: QuantityResult;
    let t_c: QuantityResult;
    let l_c_bare: QuantityResult;
    let R_sd: QuantityResult;

    if (hasKu1 && params.K_u1! <= 0) {
        const bareNaReason = 'K_u1 <= 0 (no perpendicular uniaxial magnetocrystalline easy axis)';
        Delta_0 = naResult(bareNaReason);
        delta_w_bare = naResult(bareNaReason);
        sigma_0_bare = naResult(bareNaReason);
        t_c = naResult(bareNaReason);
        l_c_bare = naResult(bareNaReason);
        R_sd = naResult(bareNaReason);
    } else if (!hasAex || !hasKu1) {
        const missingBare: string[] = [];
        if (!hasAex) missingBare.push('A_ex');
        if (!hasKu1) missingBare.push('K_u1');
        const bareReason = formatMissingReason(missingBare);
        Delta_0 = naResult(bareReason);
        delta_w_bare = naResult(bareReason);
        sigma_0_bare = naResult(bareReason);
        t_c = naResult(bareReason);

        const missingDipBare: string[] = [];
        if (!hasMs) missingDipBare.push('M_s');
        if (!hasAex) missingDipBare.push('A_ex');
        if (!hasKu1) missingDipBare.push('K_u1');
        const dipBareReason = formatMissingReason(missingDipBare);
        l_c_bare = naResult(dipBareReason);
        R_sd = naResult(dipBareReason);
    } else {
        const aex = params.A_ex!;
        const ku1 = params.K_u1!;
        const delta0Val = safeSqrtRatio(aex, ku1);
        const sqrtAK = Math.sqrt(aex) * Math.sqrt(ku1);
        const sigma0BareVal = 4 * sqrtAK;
        const tcVal = 2 * Math.PI * delta0Val;
        const dwBareVal = Math.PI * delta0Val;

        if (
            !Number.isFinite(delta0Val) ||
            !Number.isFinite(dwBareVal) ||
            !Number.isFinite(sigma0BareVal) ||
            !Number.isFinite(tcVal)
        ) {
            return buildInvalidExplorerOutput(
                'Derived bare crystalline length or wall-energy quantities overflowed IEEE-754 double precision',
                demag,
            );
        }

        Delta_0 = okResult(delta0Val);
        delta_w_bare = okResult(dwBareVal);
        sigma_0_bare = okResult(sigma0BareVal);
        t_c = okResult(tcVal);

        if (hasMs && mu0Ms2 !== null) {
            const lcBareVal = sigma0BareVal / mu0Ms2;
            const rSdVal = Number.isFinite(36 * sqrtAK)
                ? (36 * sqrtAK) / mu0Ms2
                : 36 * (sqrtAK / mu0Ms2);
            if (!Number.isFinite(lcBareVal) || !Number.isFinite(rSdVal)) {
                return buildInvalidExplorerOutput(
                    'Derived bare dipolar length or single-domain radius overflowed IEEE-754 double precision',
                    demag,
                );
            }
            l_c_bare = okResult(lcBareVal);
            R_sd = okResult(rSdVal);
        } else {
            const msReason = formatMissingReason(['M_s']);
            l_c_bare = naResult(msReason);
            R_sd = naResult(msReason);
        }
    }

    // 7. Effective PMA scales (gated strictly on K_eff > 0 and A_ex > 0, and D for chiral scales)
    const resolvedThickness = hasThickness ? params.thickness_m! : params.dimensions?.Lz;

    let chiralRegime: MaterialsExplorerChiralRegime;
    let Delta_eff: QuantityResult;
    let delta_DW: QuantityResult;
    let sigma_0: QuantityResult;
    let sigma_DW: QuantityResult;
    let D_c: QuantityResult;
    let kappa: QuantityResult;
    let l_c_0: QuantityResult;
    let l_c: QuantityResult;
    let t_over_l_c_0: QuantityResult;
    let t_over_l_c: QuantityResult;
    let B_DMI: QuantityResult;
    let B_W_DMI: QuantityResult;

    if (K_eff_val !== null && K_eff_val <= 0) {
        chiralRegime = 'in-plane';
        Delta_eff = naResult(IN_PLANE_PMA_NA_REASON);
        delta_DW = naResult(IN_PLANE_PMA_NA_REASON);
        sigma_0 = naResult(IN_PLANE_PMA_NA_REASON);
        sigma_DW = naResult(IN_PLANE_PMA_NA_REASON);
        D_c = naResult(IN_PLANE_PMA_NA_REASON);
        kappa = naResult(IN_PLANE_PMA_NA_REASON);
        l_c_0 = naResult(IN_PLANE_PMA_NA_REASON);
        l_c = naResult(IN_PLANE_PMA_NA_REASON);
        t_over_l_c_0 = naResult(IN_PLANE_PMA_NA_REASON);
        t_over_l_c = naResult(IN_PLANE_PMA_NA_REASON);
        B_DMI = naResult(IN_PLANE_PMA_NA_REASON);
        B_W_DMI = naResult(IN_PLANE_PMA_NA_REASON);
    } else if (K_eff_val === null || !hasAex || mu0Ms2 === null) {
        chiralRegime = 'unknown';
        const missingPma: string[] = [];
        if (!hasMs) missingPma.push('M_s');
        if (!hasAex) missingPma.push('A_ex');
        if (!hasKu1) missingPma.push('K_u1');
        const pmaReason = formatMissingReason(missingPma);

        Delta_eff = naResult(pmaReason);
        delta_DW = naResult(pmaReason);
        sigma_0 = naResult(pmaReason);
        D_c = naResult(pmaReason);
        l_c_0 = naResult(pmaReason);
        t_over_l_c_0 = naResult(pmaReason);

        const missingChiral = [...missingPma];
        if (!hasD) missingChiral.push('D');
        const chiralReason = formatMissingReason(missingChiral);
        sigma_DW = naResult(chiralReason);
        kappa = naResult(chiralReason);
        l_c = naResult(chiralReason);
        t_over_l_c = naResult(chiralReason);
        B_DMI = naResult(chiralReason);

        const missingBwDmi = [...missingChiral];
        if (!hasAlpha) missingBwDmi.push('alpha');
        B_W_DMI = naResult(formatMissingReason(missingBwDmi));
    } else {
        // Here M_s, A_ex, K_u1 are all known and K_eff_val > 0
        const ms = params.M_s!;
        const aex = params.A_ex!;
        const deltaEffVal = safeSqrtRatio(aex, K_eff_val);
        const sqrtAKeff = Math.sqrt(aex) * Math.sqrt(K_eff_val);
        const sigma0Val = 4 * sqrtAKeff;
        const dcVal = (4 / Math.PI) * sqrtAKeff;
        const lc0Val = sigma0Val / mu0Ms2;
        const dwEffVal = Math.PI * deltaEffVal;

        if (
            !Number.isFinite(deltaEffVal) ||
            !Number.isFinite(dwEffVal) ||
            !Number.isFinite(sigma0Val) ||
            !Number.isFinite(dcVal) ||
            !Number.isFinite(lc0Val)
        ) {
            return buildInvalidExplorerOutput(
                'Derived effective PMA length or critical-DMI quantities overflowed IEEE-754 double precision',
                demag,
            );
        }

        Delta_eff = okResult(deltaEffVal);
        delta_DW = okResult(dwEffVal);
        sigma_0 = okResult(sigma0Val);
        D_c = okResult(dcVal);
        l_c_0 = okResult(lc0Val);

        if (resolvedThickness !== undefined) {
            const tOverLc0Val = resolvedThickness / lc0Val;
            if (!Number.isFinite(tOverLc0Val)) {
                return buildInvalidExplorerOutput(
                    'Derived thickness ratio t / l_c_0 overflowed IEEE-754 double precision',
                    demag,
                );
            }
            t_over_l_c_0 = okResult(tOverLc0Val);
        } else {
            t_over_l_c_0 = naResult('Film thickness t not provided');
        }

        if (D_abs_val === null) {
            chiralRegime = 'unknown';
            const dMissing = naResult('Required parameter D not provided');
            sigma_DW = dMissing;
            kappa = dMissing;
            l_c = dMissing;
            t_over_l_c = dMissing;
            B_DMI = dMissing;
            B_W_DMI = hasAlpha ? dMissing : naResult(formatMissingReason(['D', 'alpha']));
        } else {
            const sigmaDwVal = sigma0Val - Math.PI * D_abs_val;
            const kappaVal = D_abs_val / dcVal;
            if (!Number.isFinite(sigmaDwVal) || !Number.isFinite(kappaVal)) {
                return buildInvalidExplorerOutput(
                    'Derived chiral wall energy or kappa overflowed IEEE-754 double precision',
                    demag,
                );
            }
            kappa = okResult(kappaVal);

            if (kappaVal >= 1 || sigmaDwVal <= 0) {
                chiralRegime = 'spontaneous-chiral-stripe';
                sigma_DW = okResult(
                    sigmaDwVal,
                    'Spontaneous chiral stripe / spiral proliferation regime (kappa >= 1, sigma_DW <= 0)',
                );
                l_c = invalidResult(
                    'kappa >= 1 (sigma_DW <= 0): spontaneous chiral stripe/spiral regime; isolated-bubble l_c interpretation is invalid',
                );
                t_over_l_c = invalidResult(
                    'kappa >= 1 (sigma_DW <= 0): isolated-bubble t / l_c is undefined in negative-wall-energy regime',
                );
            } else {
                chiralRegime = D_abs_val > 0 ? 'metastable-chiral-pma' : 'achiral-pma';
                sigma_DW = okResult(sigmaDwVal);
                const lcVal = sigmaDwVal / mu0Ms2;
                if (!Number.isFinite(lcVal)) {
                    return buildInvalidExplorerOutput(
                        'Derived characteristic dipolar length l_c overflowed IEEE-754 double precision',
                        demag,
                    );
                }
                l_c = okResult(lcVal);
                if (resolvedThickness !== undefined) {
                    const tOverLcVal = resolvedThickness / lcVal;
                    if (!Number.isFinite(tOverLcVal)) {
                        return buildInvalidExplorerOutput(
                            'Derived thickness ratio t / l_c overflowed IEEE-754 double precision',
                            demag,
                        );
                    }
                    t_over_l_c = okResult(tOverLcVal);
                } else {
                    t_over_l_c = naResult('Film thickness t not provided');
                }
            }

            const msDelta = ms * deltaEffVal;
            const bDmiVal =
                Number.isFinite(msDelta) && msDelta >= DBL_MIN_NORMAL
                    ? D_abs_val / msDelta
                    : D_abs_val / ms / deltaEffVal;
            if (!Number.isFinite(bDmiVal)) {
                return buildInvalidExplorerOutput(
                    'Derived effective DMI field B_DMI overflowed IEEE-754 double precision',
                    demag,
                );
            }
            B_DMI = okResult(bDmiVal);

            if (D_abs_val === 0) {
                B_W_DMI = naResult('D === 0 (strong-DMI Neel-wall Walker field requires D != 0)');
            } else if (!hasAlpha) {
                B_W_DMI = naResult('Required parameter alpha not provided');
            } else {
                const bwDmiVal = (Math.PI / 2) * params.alpha! * bDmiVal;
                if (!Number.isFinite(bwDmiVal)) {
                    return buildInvalidExplorerOutput(
                        'Derived strong-DMI Walker field B_W_DMI overflowed IEEE-754 double precision',
                        demag,
                    );
                }
                B_W_DMI = okResult(bwDmiVal);
            }
        }
    }

    // 8. Pure DMI length & wavevector scales (depend strictly on A_ex and D)
    let xi_DMI: QuantityResult;
    let L_D: QuantityResult;
    let Q_sp: QuantityResult;

    if (D_abs_val === null || !hasAex) {
        if (D_abs_val === 0) {
            const dZeroNa = naResult('D === 0 (no DMI present)');
            xi_DMI = dZeroNa;
            L_D = dZeroNa;
            Q_sp = dZeroNa;
        } else {
            const missingDmi: string[] = [];
            if (!hasAex) missingDmi.push('A_ex');
            if (!hasD) missingDmi.push('D');
            const dmiReason = formatMissingReason(missingDmi);
            xi_DMI = naResult(dmiReason);
            L_D = naResult(dmiReason);
            Q_sp = naResult(dmiReason);
        }
    } else if (D_abs_val === 0) {
        const dZeroNa = naResult('D === 0 (no DMI present)');
        xi_DMI = dZeroNa;
        L_D = dZeroNa;
        Q_sp = dZeroNa;
    } else {
        const aex = params.A_ex!;
        const aOverD = aex / D_abs_val;
        const xiVal = Number.isFinite(2 * aex) ? (2 * aex) / D_abs_val : 2 * aOverD;
        const ldVal = Number.isFinite(4 * Math.PI * aex)
            ? (4 * Math.PI * aex) / D_abs_val
            : 4 * Math.PI * aOverD;
        const qspVal = Number.isFinite(2 * aex)
            ? D_abs_val / (2 * aex)
            : 0.5 * (D_abs_val / aex);
        if (!Number.isFinite(xiVal) || !Number.isFinite(ldVal) || !Number.isFinite(qspVal)) {
            return buildInvalidExplorerOutput(
                'Derived DMI helical length or wavevector overflowed IEEE-754 double precision',
                demag,
            );
        }
        xi_DMI = okResult(xiVal);
        L_D = okResult(ldVal);
        Q_sp = okResult(qspVal);
    }

    // 9. Bulk conical saturation field B_D = D^2 / (2 * A_ex * M_s)
    let B_D: QuantityResult;
    if (hasMs && hasAex && D_abs_val !== null) {
        const ms = params.M_s!;
        const aex = params.A_ex!;
        let bDVal: number;
        if (D_abs_val === 0) {
            bDVal = 0;
        } else {
            const numBD = D_abs_val * D_abs_val;
            const denBD = 2 * aex * ms;
            if (
                Number.isFinite(numBD) &&
                numBD >= DBL_MIN_NORMAL &&
                Number.isFinite(denBD) &&
                denBD >= DBL_MIN_NORMAL
            ) {
                bDVal = numBD / denBD;
            } else {
                const maxDen = Math.max(aex, ms);
                const minDen = Math.min(aex, ms);
                const r1 = D_abs_val / maxDen;
                const r2 = D_abs_val / minDen;
                bDVal = Number.isFinite(r2) ? 0.5 * r1 * r2 : 0.5 * ((r1 * D_abs_val) / minDen);
            }
        }
        if (!Number.isFinite(bDVal)) {
            return buildInvalidExplorerOutput(
                'Derived conical saturation field B_D overflowed IEEE-754 double precision',
                demag,
            );
        }
        B_D = okResult(bDVal);
    } else {
        const missingBD: string[] = [];
        if (!hasMs) missingBD.push('M_s');
        if (!hasAex) missingBD.push('A_ex');
        if (!hasD) missingBD.push('D');
        B_D = naResult(formatMissingReason(missingBD));
    }

    // 10. Zero-DMI Schryer-Walker breakdown field B_W_0 = 0.5 * alpha * mu_0 * M_s
    let B_W_0: QuantityResult;
    if (hasMs && hasAlpha && B_s_val !== null) {
        const bw0Val = 0.5 * params.alpha! * B_s_val;
        if (!Number.isFinite(bw0Val)) {
            return buildInvalidExplorerOutput(
                'Derived Schryer-Walker breakdown field B_W_0 overflowed IEEE-754 double precision',
                demag,
            );
        }
        B_W_0 = okResult(bw0Val);
    } else {
        const missingBw0: string[] = [];
        if (!hasMs) missingBw0.push('M_s');
        if (!hasAlpha) missingBw0.push('alpha');
        B_W_0 = naResult(formatMissingReason(missingBw0));
    }

    return deepFreeze({
        valid: true,
        completeness,
        presentParameters: Object.freeze(presentParameters),
        missingParameters: Object.freeze(missingParameters),
        demag,
        easyAxisRegime,
        chiralRegime,
        gammaLL,
        D_abs,
        K_d,
        K_eff,
        Q,
        l_ex,
        l_ex_alt,
        D_ex_T_m2,
        Delta_0,
        delta_w_bare,
        sigma_0_bare,
        t_c,
        l_c_bare,
        R_sd,
        Delta_eff,
        delta_DW,
        sigma_0,
        sigma_DW,
        D_c,
        kappa,
        l_c_0,
        l_c,
        t_over_l_c_0,
        t_over_l_c,
        xi_DMI,
        L_D,
        Q_sp,
        B_s,
        B_K,
        B_Keff,
        B_DMI,
        B_D,
        B_W_0,
        B_W_DMI,
        B_sw,
    });
}

/**
 * Evaluates a catalog `MaterialsExplorerPreset` (by ID or preset object) with optional
 * geometry/angle overrides and zero silent parameter fallbacks.
 */
export function evaluateMaterialsExplorerPreset(
    presetOrId: MaterialsExplorerPreset | MaterialsExplorerPresetId,
    geometryOptions?: Pick<MaterialsExplorerParameters, 'demagMode' | 'dimensions' | 'theta_B_deg'>,
): MaterialsExplorerEvaluationOutput {
    let preset: MaterialsExplorerPreset | undefined;
    if (typeof presetOrId === 'string') {
        preset = Object.prototype.hasOwnProperty.call(MATERIALS_EXPLORER_PRESETS, presetOrId)
            ? MATERIALS_EXPLORER_PRESETS[presetOrId]
            : undefined;
    } else if (isValidPresetObject(presetOrId)) {
        preset = presetOrId;
    }
    if (!preset) {
        return buildInvalidExplorerOutput(
            `Unknown or malformed Materials Explorer preset: ${formatUnknownLabel(presetOrId)}`,
        );
    }
    if (geometryOptions !== undefined && !isPlainObject(geometryOptions)) {
        return buildInvalidExplorerOutput('Optional geometryOptions must be a plain object');
    }
    const evalParams: MaterialsExplorerParameters = { ...preset.params };
    if (geometryOptions !== undefined) {
        if (geometryOptions.demagMode !== undefined) {
            evalParams.demagMode = geometryOptions.demagMode;
        }
        if (geometryOptions.dimensions !== undefined) {
            evalParams.dimensions = geometryOptions.dimensions;
        }
        if (geometryOptions.theta_B_deg !== undefined) {
            evalParams.theta_B_deg = geometryOptions.theta_B_deg;
        }
    }
    return evaluateMaterialsExplorerParameters(evalParams);
}

function hasCarriedOverFieldInState(
    state: NonNullable<PartialPresetPatchOptions['currentState']>,
    field: PartialPresetFieldKey,
): boolean {
    if (field === 'D') {
        return (
            (state.D !== undefined && state.D !== null) ||
            (state.D_ind !== undefined && state.D_ind !== null) ||
            (state.D_bulk !== undefined && state.D_bulk !== null)
        );
    }
    if (field === 'thickness_m') {
        return (
            (state.thickness_m !== undefined && state.thickness_m !== null) ||
            (state.t !== undefined && state.t !== null)
        );
    }
    if (field === 'g_factor') {
        return (
            (state.g_factor !== undefined && state.g_factor !== null) ||
            (state.gamma !== undefined && state.gamma !== null)
        );
    }
    return state[field] !== undefined && state[field] !== null;
}

/**
 * Pure, defensively cloned, `deepFreeze`-protected partial-fill patch builder for Stage 3 UI.
 *
 * Key guarantees:
 * 1. Explicit zeros (`K_u1 = 0`, `D = 0` in muMAG SP#4, `alpha = 0`, `temperature_K = 0`)
 *    are preserved in `patch` (normalized to canonical `+0`) and listed in `appliedFields`.
 * 2. Unmeasured `null` (or `undefined`) fields are strictly omitted from `patch` and
 *    enumerated in `unmeasuredFields` (plus `unmeasuredSolverFields`), ensuring carried-over
 *    Stage 3 form inputs are never silently overwritten with 0.
 * 3. Non-null `D` is mapped using `D_type` (`'interfacial'` -> `{ D_ind: D, D_bulk: 0 }`,
 *    `'bulk'` -> `{ D_ind: 0, D_bulk: D }`, `'none'` with `D === 0` -> `{ D_ind: 0, D_bulk: 0 }`)
 *    and explicitly writes `D_sign_convention` (including `null` when unspecified) so symmetry
 *    context is never dropped and stale opposite-symmetry or sign-convention registers cannot
 *    poison sequential `{ ...prevState, ...patch }` merges.
 * 4. Returns a bilingual `mixedStateWarning` payload instructing Stage 3 UI to clear any
 *    single-source preset attribution badge and highlight untouched carried-over fields (narrowed
 *    to actual non-null survivors when `options.currentState` is supplied).
 */
export function buildPartialPresetPatch(
    presetOrParams:
        | MaterialsExplorerPreset
        | MaterialsExplorerPresetId
        | MaterialsExplorerParameters,
    options?: PartialPresetPatchOptions,
): PartialPresetPatchResult {
    const fail = (en: string, zh: string): PartialPresetPatchResult =>
        deepFreeze({
            ok: false,
            error: en,
            errorBilingual: bi(en, zh),
        });

    if (options !== undefined && !isPlainObject(options)) {
        return fail(
            'PartialPresetPatchOptions must be a plain object when supplied.',
            '可选配置参数 PartialPresetPatchOptions 在提供时必须为纯对象。',
        );
    }
    if (options?.currentState !== undefined && !isPlainObject(options.currentState)) {
        return fail(
            'PartialPresetPatchOptions.currentState must be a plain object when supplied.',
            '当前计算器状态 PartialPresetPatchOptions.currentState 在提供时必须为纯对象。',
        );
    }

    const resolved = resolveRawExplorerParams(presetOrParams);
    if (!resolved) {
        const label = formatUnknownLabel(presetOrParams);
        return fail(
            `Unknown or malformed Materials Explorer preset '${label}'.`,
            `未知或格式无效的 Materials Explorer 预设 '${label}'。`,
        );
    }

    const raw = resolved.params;

    if (!isValidDmiType(raw.D_type)) {
        return fail(
            "Invalid DMI symmetry type D_type (must be 'interfacial', 'bulk', 'none', or null).",
            "无效的 DMI 对称类型 D_type（须为 'interfacial'、'bulk'、'none' 或 null）。",
        );
    }
    if (!isValidDmiSignConvention(raw.D_sign_convention)) {
        return fail(
            "Invalid DMI sign convention D_sign_convention (must be 'signed-chirality', 'magnitude-only', 'none', or null).",
            "无效的 DMI 符号约定 D_sign_convention（须为 'signed-chirality'、'magnitude-only'、'none' 或 null）。",
        );
    }

    const hasMs = raw.M_s !== undefined && raw.M_s !== null;
    const hasAex = raw.A_ex !== undefined && raw.A_ex !== null;
    const hasKu1 = raw.K_u1 !== undefined && raw.K_u1 !== null;
    const hasKs = raw.K_s !== undefined && raw.K_s !== null;
    const hasD = raw.D !== undefined && raw.D !== null;
    const hasDs = raw.D_s !== undefined && raw.D_s !== null;
    const hasAlpha = raw.alpha !== undefined && raw.alpha !== null;
    const hasG = raw.g_factor !== undefined && raw.g_factor !== null;
    const hasThickness = raw.thickness_m !== undefined && raw.thickness_m !== null;
    const hasTemp = raw.temperature_K !== undefined && raw.temperature_K !== null;

    if (hasMs && !isPositiveFinite(raw.M_s)) {
        return fail(
            'Saturation magnetization M_s must be finite and > 0.',
            '饱和磁化强度 M_s 必须为有限正数 (> 0)。',
        );
    }
    if (hasAex && (!isPositiveFinite(raw.A_ex) || !Number.isFinite(4 * Math.PI * raw.A_ex))) {
        return fail(
            'Exchange stiffness A_ex must be finite, > 0, and within IEEE-754 continuum spiral bounds.',
            '交换刚度 A_ex 必须为处于 IEEE-754 连续螺旋计算精度范围内的有限正数 (> 0)。',
        );
    }
    if (hasKu1 && !isFiniteNumber(raw.K_u1)) {
        return fail(
            'Uniaxial anisotropy K_u1 must be a finite number.',
            '单轴各向异性常数 K_u1 必须为有限实数。',
        );
    }
    if (hasKs && !isFiniteNumber(raw.K_s)) {
        return fail(
            'Surface anisotropy K_s must be a finite number.',
            '表面各向异性常数 K_s 必须为有限实数。',
        );
    }
    if (hasD && (!isFiniteNumber(raw.D) || !Number.isFinite(raw.D * raw.D))) {
        return fail(
            'DMI constant D must be a finite number within IEEE-754 conical-field bounds.',
            'DMI 常数 D 必须为处于 IEEE-754 锥形饱和场精度范围内的有限实数。',
        );
    }
    if (hasDs && !isFiniteNumber(raw.D_s)) {
        return fail(
            'Surface DMI constant D_s must be a finite number.',
            '表面 DMI 常数 D_s 必须为有限实数。',
        );
    }
    if (hasAlpha && !isNonNegativeFinite(raw.alpha)) {
        return fail(
            'Gilbert damping alpha must be finite and >= 0.',
            'Gilbert 阻尼因子 alpha 必须为非负有限实数 (>= 0)。',
        );
    }
    if (
        hasG &&
        (!isPositiveFinite(raw.g_factor) ||
            resolveGammaLL({ mode: 'g-factor', g: normalizeZero(raw.g_factor) }).status !== 'ok')
    ) {
        return fail(
            'Lande g_factor must be a finite positive number (> 0) within IEEE-754 gyromagnetic bounds.',
            '朗德 g 因子必须为处于 IEEE-754 旋磁比精度范围内的有限正数 (> 0)。',
        );
    }
    if (hasThickness && !isPositiveFinite(raw.thickness_m)) {
        return fail(
            'Film thickness thickness_m must be finite and > 0.',
            '薄膜或薄片厚度 thickness_m 必须为有限正数 (> 0)。',
        );
    }
    if (hasTemp && !isNonNegativeFinite(raw.temperature_K)) {
        return fail(
            'Temperature temperature_K must be finite and >= 0 K.',
            '温度 temperature_K 必须为非负有限实数 (>= 0 K)。',
        );
    }
    if (raw.theta_B_deg !== undefined && !isFiniteNumber(raw.theta_B_deg)) {
        return fail(
            'Field polar angle theta_B_deg must be a finite number.',
            '外场极角 theta_B_deg 必须为有限实数。',
        );
    }
    if (raw.dimensions !== undefined && !isValidPrismDimensions(raw.dimensions)) {
        return fail(
            'Prism dimensions Lx, Ly, Lz must all be finite positive numbers (> 0).',
            '棱柱几何尺寸 Lx, Ly, Lz 必须均为有限正数 (> 0)。',
        );
    }
    if (raw.demagMode !== undefined && !isValidDemagMode(raw.demagMode)) {
        return fail(
            "Demagnetization mode demagMode must be 'thin-film' or 'aharoni-prism'.",
            "退磁模式 demagMode 须为 'thin-film' 或 'aharoni-prism'。",
        );
    }
    if (raw.demagMode === 'aharoni-prism' && raw.dimensions === undefined) {
        return fail(
            "Prism dimensions are required when demagMode is 'aharoni-prism'.",
            "当 demagMode 为 'aharoni-prism' 时必须提供棱柱尺寸 dimensions。",
        );
    }

    const evalParityCheck = evaluateMaterialsExplorerParameters(raw);
    if (!evalParityCheck.valid) {
        const reason =
            evalParityCheck.K_d.reason ??
            'One or more parameters overflow or underflow IEEE-754 double precision.';
        return fail(
            reason,
            '一项或多项导出物理量超出物理定义域，或发生 IEEE-754 双精度浮点上溢与下溢。',
        );
    }

    const mutablePatch: {
        -readonly [K in keyof PartialPresetCalculatorPatch]: PartialPresetCalculatorPatch[K];
    } = {};
    const appliedFields: PartialPresetFieldKey[] = [];
    const unmeasuredFields: PartialPresetFieldKey[] = [];

    if (hasMs) {
        mutablePatch.M_s = normalizeZero(raw.M_s!);
        appliedFields.push('M_s');
    } else {
        unmeasuredFields.push('M_s');
    }

    if (hasAex) {
        mutablePatch.A_ex = normalizeZero(raw.A_ex!);
        appliedFields.push('A_ex');
    } else {
        unmeasuredFields.push('A_ex');
    }

    if (hasKu1) {
        mutablePatch.K_u1 = normalizeZero(raw.K_u1!);
        appliedFields.push('K_u1');
    } else {
        unmeasuredFields.push('K_u1');
    }

    if (hasKs) {
        mutablePatch.K_s = normalizeZero(raw.K_s!);
        appliedFields.push('K_s');
    } else {
        unmeasuredFields.push('K_s');
    }

    let chiralitySignNote: BilingualText | null = null;
    if (hasD) {
        const cleanD = normalizeZero(raw.D!);
        const dType = raw.D_type ?? null;
        const dSign = raw.D_sign_convention ?? null;

        if (cleanD !== 0 && dType === 'none') {
            return fail(
                "DMI constant D must be 0 when D_type is 'none'.",
                "当 D_type 为 'none' 时，DMI 常数 D 必须为 0。",
            );
        }
        if (cleanD !== 0 && dSign === 'none') {
            return fail(
                "DMI constant D must be 0 when D_sign_convention is 'none'.",
                "当 D_sign_convention 为 'none' 时，DMI 常数 D 必须为 0。",
            );
        }
        if (dSign === 'magnitude-only' && cleanD < 0) {
            return fail(
                "DMI constant D must be non-negative (>= 0) when D_sign_convention is 'magnitude-only'.",
                "当 D_sign_convention 为 'magnitude-only' 时，DMI 常数 D 必须非负 (>= 0)。",
            );
        }
        if (cleanD !== 0 && dType !== 'interfacial' && dType !== 'bulk') {
            return fail(
                "Non-zero DMI constant D requires an explicit D_type ('interfacial' or 'bulk') to map into D_ind or D_bulk without dropping symmetry context.",
                "非零 DMI 常数 D 必须指定明确的对称类型 D_type（'interfacial' 或 'bulk'），以便无损映射至 D_ind 或 D_bulk。",
            );
        }

        mutablePatch.D = cleanD;
        if (cleanD === 0) {
            mutablePatch.D_ind = 0;
            mutablePatch.D_bulk = 0;
            mutablePatch.D_type = dType ?? 'none';
            mutablePatch.D_sign_convention = dSign ?? 'none';
        } else if (dType === 'interfacial') {
            mutablePatch.D_ind = cleanD;
            mutablePatch.D_bulk = 0;
            mutablePatch.D_type = 'interfacial';
            mutablePatch.D_sign_convention = dSign;
        } else {
            mutablePatch.D_ind = 0;
            mutablePatch.D_bulk = cleanD;
            mutablePatch.D_type = 'bulk';
            mutablePatch.D_sign_convention = dSign;
        }

        if (cleanD !== 0 && dSign === 'magnitude-only') {
            chiralitySignNote = bi(
                `DMI magnitude |D| = ${cleanD} J/m^2 comes from a domain-width fit without chirality sign; verify whether +|D| or -|D| matches your sample stacking in 2D/3D simulations.`,
                `DMI 幅值 |D| = ${cleanD} J/m^2 提取自条纹畴宽拟合（不含手性正负号）；开展二维或三维模拟前请核实样品叠层对应 +|D| 或 -|D|。`,
            );
        }

        appliedFields.push('D');
    } else {
        unmeasuredFields.push('D');
    }

    if (hasDs) {
        mutablePatch.D_s = normalizeZero(raw.D_s!);
        appliedFields.push('D_s');
    } else {
        unmeasuredFields.push('D_s');
    }

    if (hasAlpha) {
        mutablePatch.alpha = normalizeZero(raw.alpha!);
        appliedFields.push('alpha');
    } else {
        unmeasuredFields.push('alpha');
    }

    if (hasG) {
        const cleanG = normalizeZero(raw.g_factor!);
        mutablePatch.g_factor = cleanG;
        mutablePatch.gamma = { mode: 'g-factor', g: cleanG };
        appliedFields.push('g_factor');
    } else {
        unmeasuredFields.push('g_factor');
    }

    if (hasThickness) {
        const cleanT = normalizeZero(raw.thickness_m!);
        mutablePatch.thickness_m = cleanT;
        mutablePatch.t = cleanT;
        appliedFields.push('thickness_m');
    } else {
        unmeasuredFields.push('thickness_m');
    }

    if (hasTemp) {
        mutablePatch.temperature_K = normalizeZero(raw.temperature_K!);
        appliedFields.push('temperature_K');
    } else {
        unmeasuredFields.push('temperature_K');
    }

    const unmeasuredSolverFields = unmeasuredFields.filter(isSolverPatchFieldKey);
    const isPartial = unmeasuredFields.length > 0;
    const priorState = options?.currentState;
    const carriedOverFields =
        priorState !== undefined
            ? unmeasuredFields.filter((k) => hasCarriedOverFieldInState(priorState, k))
            : unmeasuredFields;
    const carriedOverSolverFields = carriedOverFields.filter(isSolverPatchFieldKey);
    const hasCarriedOver = carriedOverFields.length > 0;
    const clearSingleSourceBadge =
        priorState !== undefined
            ? hasCarriedOver || resolved.presetId === null
            : isPartial;

    let mixedStateWarning: PartialPresetMixedStateNotice;
    if (hasCarriedOver) {
        const carriedListStr = carriedOverFields.join(', ');
        mixedStateWarning = {
            clearSingleSourceBadge: true,
            highlightCarriedOverFields: carriedOverFields,
            highlightCarriedOverSolverFields: carriedOverSolverFields,
            headline: bi(
                'Mixed parameter state: single-source preset badge cleared',
                '混合参数状态：已清除单一文献来源标识',
            ),
            body: bi(
                `Applied ${appliedFields.length} measured/defined field(s) and left ${carriedOverFields.length} carried-over field(s) untouched (${carriedListStr}). Highlight carried-over inputs in the calculator UI and do not cite the resulting combined state as a single-source dataset.`,
                `已填入 ${appliedFields.length} 项已测或规范定义参数，保留 ${carriedOverFields.length} 项既有输入字段未覆盖（${carriedListStr}）。请在计算器界面高亮沿用的原有输入值，切勿将混合后的参数状态归因为单一文献数据集。`,
            ),
            chiralitySignNote,
        };
    } else if (isPartial) {
        const unmeasuredListStr = unmeasuredFields.join(', ');
        mixedStateWarning = {
            clearSingleSourceBadge,
            highlightCarriedOverFields: [],
            highlightCarriedOverSolverFields: [],
            headline: clearSingleSourceBadge
                ? bi(
                      'Custom partial parameter set applied: single-source preset badge cleared',
                      '已应用自定义部分参数集：已清除单一文献来源标识',
                  )
                : bi(
                      'Single-source partial preset applied without carried-over fields',
                      '已应用单一文献来源部分预设（无跨预设沿用字段）',
                  ),
            body: bi(
                `Applied ${appliedFields.length} measured/defined field(s); ${unmeasuredFields.length} unmeasured field(s) (${unmeasuredListStr}) remain unset with zero carried-over values from prior calculator state.`,
                `已填入 ${appliedFields.length} 项已测或规范定义参数；其余 ${unmeasuredFields.length} 项未测字段（${unmeasuredListStr}）保持未设定状态，未沿用任何既有计算器输入值。`,
            ),
            chiralitySignNote,
        };
    } else {
        mixedStateWarning = {
            clearSingleSourceBadge,
            highlightCarriedOverFields: [],
            highlightCarriedOverSolverFields: [],
            headline: clearSingleSourceBadge
                ? bi(
                      'Custom complete parameter set applied: single-source preset badge cleared',
                      '已应用自定义完整参数集：已清除单一文献来源标识',
                  )
                : bi(
                      'Complete parameter set applied',
                      '已应用完整参数集',
                  ),
            body: bi(
                'All 10 material, surface, thickness, and temperature fields were provided explicitly; zero fields were carried over from previous calculator state.',
                '全部 10 项材料、表面、厚度与温度字段均已显式给定，未沿用任何既有输入状态。',
            ),
            chiralitySignNote,
        };
    }

    return deepFreeze({
        ok: true,
        presetId: resolved.presetId,
        isPartial,
        patch: mutablePatch,
        appliedFields,
        unmeasuredFields,
        unmeasuredSolverFields,
        mixedStateWarning,
    });
}

/**
 * Strictly promotes a `MaterialsExplorerPreset` (or `MaterialsExplorerParameters`) into a
 * complete 1D `CoreStaticInput` for `computeCoreStatics` or `computeMeshDiagnostics`
 * without silent fallbacks.
 *
 * - Rejects incomplete required fields (`M_s`, `A_ex`, `K_u1`) unless explicitly provided
 *   in `options.overrides`.
 * - Rejects unmeasured (`null`) optional `D` or `alpha` by default unless supplied in
 *   `options.overrides` or explicitly authorized via `options.assumeZeroForUnmeasuredOptional = true`
 *   (in which case every assumed-zero field is recorded in `assumedZeroFields`).
 * - Note: For `.mx3` script generation (`generateMx3Script`) or FMR dynamics (`computeDynamics`),
 *   prefer `resolvePresetMx3MaterialInput`, which enforces `alpha > 0`, explicit `D_type`
 *   whenever `D != 0`, and explicit `gammaLL` provenance.
 */
export function resolvePresetCoreStaticInput(
    presetOrParams:
        | MaterialsExplorerPreset
        | MaterialsExplorerPresetId
        | MaterialsExplorerParameters,
    options?: CoreStaticResolutionOptions,
): CoreStaticResolutionResult {
    const resolved = resolveRawExplorerParams(presetOrParams);
    if (!resolved) {
        return deepFreeze({
            ok: false,
            error: `Unknown or malformed Materials Explorer preset '${formatUnknownLabel(presetOrParams)}'`,
            missingRequiredFields: ['M_s', 'A_ex', 'K_u1'],
            unmeasuredOptionalFields: ['D', 'alpha'],
        });
    }
    const rawParams = resolved.params;

    if (options !== undefined && !isPlainObject(options)) {
        return deepFreeze({
            ok: false,
            error: 'CoreStaticResolutionOptions must be a plain object when supplied.',
            missingRequiredFields: [],
            unmeasuredOptionalFields: [],
        });
    }

    if (options?.overrides !== undefined && !isPlainObject(options.overrides)) {
        return deepFreeze({
            ok: false,
            error: 'CoreStaticResolutionOptions.overrides must be a plain object when supplied.',
            missingRequiredFields: [],
            unmeasuredOptionalFields: [],
        });
    }

    if (
        options?.assumeZeroForUnmeasuredOptional !== undefined &&
        typeof options.assumeZeroForUnmeasuredOptional !== 'boolean'
    ) {
        return deepFreeze({
            ok: false,
            error: 'CoreStaticResolutionOptions.assumeZeroForUnmeasuredOptional must be a boolean when supplied.',
            missingRequiredFields: [],
            unmeasuredOptionalFields: [],
        });
    }

    const ov = options?.overrides;
    if (
        ov !== undefined &&
        ((ov.M_s !== undefined && !isPositiveFinite(ov.M_s)) ||
            (ov.A_ex !== undefined && !isPositiveFinite(ov.A_ex)) ||
            (ov.K_u1 !== undefined && !isFiniteNumber(ov.K_u1)) ||
            (ov.D !== undefined && !isFiniteNumber(ov.D)) ||
            (ov.D_type !== undefined &&
                ov.D_type !== null &&
                ov.D_type !== 'interfacial' &&
                ov.D_type !== 'bulk' &&
                ov.D_type !== 'none') ||
            (ov.alpha !== undefined && !isNonNegativeFinite(ov.alpha)) ||
            (ov.t !== undefined && !isPositiveFinite(ov.t)) ||
            (ov.demagMode !== undefined && !isValidDemagMode(ov.demagMode)) ||
            (ov.dimensions !== undefined && !isValidPrismDimensions(ov.dimensions)) ||
            (ov.theta_B_deg !== undefined && !isFiniteNumber(ov.theta_B_deg)))
    ) {
        return deepFreeze({
            ok: false,
            error: 'One or more CoreStaticResolutionOptions.overrides values violate physical domain constraints.',
            missingRequiredFields: [],
            unmeasuredOptionalFields: [],
        });
    }

    if (!isValidDmiType(rawParams.D_type) || !isValidDmiSignConvention(rawParams.D_sign_convention)) {
        return deepFreeze({
            ok: false,
            error: "Invalid DMI symmetry type D_type (must be 'interfacial', 'bulk', 'none', or null) or D_sign_convention.",
            missingRequiredFields: [],
            unmeasuredOptionalFields: [],
        });
    }

    if (
        rawParams.D !== undefined &&
        rawParams.D !== null &&
        isFiniteNumber(rawParams.D) &&
        rawParams.D !== 0 &&
        (rawParams.D_type === 'none' || rawParams.D_sign_convention === 'none')
    ) {
        return deepFreeze({
            ok: false,
            error: "DMI constant D on source parameters must be 0 when D_type or D_sign_convention is 'none'.",
            missingRequiredFields: [],
            unmeasuredOptionalFields: [],
        });
    }

    const assumeZero = options?.assumeZeroForUnmeasuredOptional === true;

    const ms = ov?.M_s !== undefined ? ov.M_s : rawParams.M_s ?? null;
    const aex = ov?.A_ex !== undefined ? ov.A_ex : rawParams.A_ex ?? null;
    const ku1 = ov?.K_u1 !== undefined ? ov.K_u1 : rawParams.K_u1 ?? null;
    const dVal = ov?.D !== undefined ? ov.D : rawParams.D ?? null;
    // If overrides.D sets a non-zero value on a preset whose D_type was 'none' (e.g. SP#4) without
    // providing overrides.D_type, treat symmetry as unspecified (null) rather than rejecting or misrouting.
    const rawInheritedDType =
        ov?.D !== undefined && ov.D !== 0 && ov?.D_type === undefined && rawParams.D_type === 'none'
            ? null
            : rawParams.D_type ?? null;
    const dType = ov?.D_type !== undefined ? ov.D_type : rawInheritedDType;
    const alphaVal = ov?.alpha !== undefined ? ov.alpha : rawParams.alpha ?? null;
    const tVal = ov?.t !== undefined ? ov.t : rawParams.thickness_m ?? undefined;

    if (isFiniteNumber(dVal) && dVal !== 0 && dType === 'none') {
        return deepFreeze({
            ok: false,
            error: "DMI symmetry type D_type cannot be 'none' when D != 0.",
            missingRequiredFields: [],
            unmeasuredOptionalFields: [],
        });
    }

    if (
        ov?.D === undefined &&
        rawParams.D_sign_convention === 'magnitude-only' &&
        isFiniteNumber(dVal) &&
        dVal < 0
    ) {
        return deepFreeze({
            ok: false,
            error: "DMI constant D must be non-negative (>= 0) when D_sign_convention is 'magnitude-only'.",
            missingRequiredFields: [],
            unmeasuredOptionalFields: [],
        });
    }

    const missingRequired: Array<'M_s' | 'A_ex' | 'K_u1'> = [];
    if (ms === null) missingRequired.push('M_s');
    if (aex === null) missingRequired.push('A_ex');
    if (ku1 === null) missingRequired.push('K_u1');

    const unmeasuredOptional: Array<'D' | 'alpha'> = [];
    if (dVal === null) unmeasuredOptional.push('D');
    if (alphaVal === null) unmeasuredOptional.push('alpha');

    if (missingRequired.length > 0 || (!assumeZero && unmeasuredOptional.length > 0)) {
        const parts: string[] = [];
        if (missingRequired.length > 0) {
            parts.push(`missing required core parameter(s): ${missingRequired.join(', ')}`);
        }
        if (!assumeZero && unmeasuredOptional.length > 0) {
            parts.push(
                `unmeasured optional parameter(s): ${unmeasuredOptional.join(', ')} (supply explicit overrides or set assumeZeroForUnmeasuredOptional: true)`,
            );
        }
        return deepFreeze({
            ok: false,
            error: `Cannot construct CoreStaticInput without silent fallbacks (${parts.join('; ')}).`,
            missingRequiredFields: missingRequired,
            unmeasuredOptionalFields: unmeasuredOptional,
        });
    }

    const hasRawKs = rawParams.K_s !== undefined && rawParams.K_s !== null;
    const hasRawDs = rawParams.D_s !== undefined && rawParams.D_s !== null;
    const hasRawTemp = rawParams.temperature_K !== undefined && rawParams.temperature_K !== null;
    const hasRawG = rawParams.g_factor !== undefined && rawParams.g_factor !== null;

    const demagMode =
        ov?.demagMode !== undefined
            ? ov.demagMode
            : rawParams.demagMode !== undefined
              ? rawParams.demagMode
              : 'thin-film';
    const dims = ov?.dimensions !== undefined ? ov.dimensions : rawParams.dimensions;
    const theta = ov?.theta_B_deg !== undefined ? ov.theta_B_deg : rawParams.theta_B_deg;
    const validDemagGeometry =
        isValidDemagMode(demagMode) && (dims === undefined || isValidPrismDimensions(dims));
    const demagCheck = validDemagGeometry ? computeDemagFactors(demagMode, dims) : null;

    if (
        !isPositiveFinite(ms) ||
        !isPositiveFinite(aex) ||
        !isFiniteNumber(ku1) ||
        (hasRawKs && !isFiniteNumber(rawParams.K_s)) ||
        (dVal !== null && !isFiniteNumber(dVal)) ||
        (hasRawDs && !isFiniteNumber(rawParams.D_s)) ||
        (alphaVal !== null && !isNonNegativeFinite(alphaVal)) ||
        (hasRawG &&
            (!isPositiveFinite(rawParams.g_factor) ||
                resolveGammaLL({ mode: 'g-factor', g: normalizeZero(rawParams.g_factor) }).status !==
                    'ok')) ||
        (tVal !== undefined && tVal !== null && !isPositiveFinite(tVal)) ||
        (hasRawTemp && !isNonNegativeFinite(rawParams.temperature_K)) ||
        (theta !== undefined && !isFiniteNumber(theta)) ||
        demagCheck === null ||
        demagCheck.dN.status !== 'ok'
    ) {
        return deepFreeze({
            ok: false,
            error: 'One or more supplied parameters or overrides violate physical domain constraints.',
            missingRequiredFields: [],
            unmeasuredOptionalFields: [],
        });
    }

    const assumedZeroFields: Array<'D' | 'alpha'> = [];
    const warnings: string[] = [];
    const resolvedD = normalizeZero(dVal !== null ? dVal : (assumedZeroFields.push('D'), 0));
    const resolvedAlpha = normalizeZero(
        alphaVal !== null ? alphaVal : (assumedZeroFields.push('alpha'), 0),
    );

    if (resolvedD !== 0 && ov?.D === undefined && rawParams.D_sign_convention === 'magnitude-only') {
        warnings.push(
            `DMI value |D| = ${resolvedD} J/m^2 has 'magnitude-only' provenance (stripe-width fit without chirality sign); 1D energetics depend only on |D|, whereas 2D/3D vector chirality requires an explicitly signed D.`,
        );
    }
    if (resolvedD !== 0 && dType === null) {
        warnings.push(
            `Non-zero scalar D = ${resolvedD} J/m^2 promoted without D_type ('interfacial' | 'bulk'); supply D_type before generating 2D/3D MuMax3 (.mx3) scripts.`,
        );
    }

    const coreInput: CoreStaticInput = {
        M_s: normalizeZero(ms),
        A_ex: normalizeZero(aex),
        K_u1: normalizeZero(ku1),
        alpha: resolvedAlpha,
        demagMode,
    };

    if (resolvedD === 0) {
        coreInput.D_ind = 0;
        coreInput.D_bulk = 0;
    } else if (dType === 'interfacial') {
        coreInput.D_ind = resolvedD;
        coreInput.D_bulk = 0;
    } else if (dType === 'bulk') {
        coreInput.D_ind = 0;
        coreInput.D_bulk = resolvedD;
    } else {
        coreInput.D = resolvedD;
    }

    if (tVal !== undefined && tVal !== null) {
        coreInput.t = normalizeZero(tVal);
    }
    if (dims !== undefined) {
        coreInput.dimensions = {
            Lx: normalizeZero(dims.Lx),
            Ly: normalizeZero(dims.Ly),
            Lz: normalizeZero(dims.Lz),
        };
    }
    if (theta !== undefined) {
        coreInput.theta_B_deg = normalizeZero(theta);
    }

    const coreCheck = computeCoreStatics(coreInput);
    if (!coreCheck.valid) {
        return deepFreeze({
            ok: false,
            error:
                coreCheck.K_d.reason ??
                'Supplied parameters overflow or underflow IEEE-754 double precision in core static evaluation.',
            missingRequiredFields: [],
            unmeasuredOptionalFields: [],
        });
    }

    return deepFreeze({
        ok: true,
        input: coreInput,
        assumedZeroFields,
        warnings,
    });
}

/**
 * Strictly promotes a `MaterialsExplorerPreset` (or `MaterialsExplorerParameters`) into a
 * MuMax3- and dynamics-ready `Mx3CodegenInput['material']` object with zero silent fallbacks.
 *
 * Enforces all physical requirements of 3D LLG / `.mx3` solvers and `analyzeMx3Diagnostics`:
 * 1. Requires finite `M_s > 0`, `A_ex > 0`, and `K_u1`.
 * 2. Requires strictly positive dissipative Gilbert damping `alpha > 0` (never defaults
 *    unmeasured `alpha` to `0`, preventing `MX3_UNPHYSICAL_ALPHA` errors).
 * 3. Requires explicit `D` (or `assumeZeroForUnmeasuredDmi: true`, recorded in `assumedDefaults`),
 *    and requires `D_type` (`'interfacial'` -> `D_ind` or `'bulk'` -> `D_bulk`) whenever `D != 0`
 *    so non-zero DMI can never be silently dropped or misrouted during `.mx3` code generation.
 * 4. Resolves `gamma` directly from `g_factor` when present, blocking unmeasured `g_factor === null`
 *    unless `overrides.gamma` or `fallbackGammaMode: 'mumax3' | 'codata'` is explicitly supplied.
 */
export function resolvePresetMx3MaterialInput(
    presetOrParams:
        | MaterialsExplorerPreset
        | MaterialsExplorerPresetId
        | MaterialsExplorerParameters,
    options?: Mx3MaterialResolutionOptions,
): Mx3MaterialResolutionResult {
    const resolved = resolveRawExplorerParams(presetOrParams);
    if (!resolved) {
        return deepFreeze({
            ok: false,
            error: `Unknown or malformed Materials Explorer preset '${formatUnknownLabel(presetOrParams)}'`,
            missingFields: ['M_s', 'A_ex', 'K_u1', 'D', 'alpha', 'g_factor'],
        });
    }
    const rawParams = resolved.params;

    if (options !== undefined && !isPlainObject(options)) {
        return deepFreeze({
            ok: false,
            error: 'Mx3MaterialResolutionOptions must be a plain object when supplied.',
            missingFields: [],
        });
    }

    if (options?.overrides !== undefined && !isPlainObject(options.overrides)) {
        return deepFreeze({
            ok: false,
            error: 'Mx3MaterialResolutionOptions.overrides must be a plain object when supplied.',
            missingFields: [],
        });
    }

    if (
        options?.assumeZeroForUnmeasuredDmi !== undefined &&
        typeof options.assumeZeroForUnmeasuredDmi !== 'boolean'
    ) {
        return deepFreeze({
            ok: false,
            error: 'Mx3MaterialResolutionOptions.assumeZeroForUnmeasuredDmi must be a boolean when supplied.',
            missingFields: [],
        });
    }

    const ov = options?.overrides;
    if (ov?.gamma !== undefined && !isPlainObject(ov.gamma)) {
        return deepFreeze({
            ok: false,
            error: 'Mx3MaterialResolutionOptions.overrides.gamma must be a GammaConfig object when supplied.',
            missingFields: [],
        });
    }

    if (
        ov !== undefined &&
        ((ov.M_s !== undefined && !isPositiveFinite(ov.M_s)) ||
            (ov.A_ex !== undefined && !isPositiveFinite(ov.A_ex)) ||
            (ov.K_u1 !== undefined && !isFiniteNumber(ov.K_u1)) ||
            (ov.D !== undefined && !isFiniteNumber(ov.D)) ||
            (ov.D_type !== undefined &&
                ov.D_type !== 'interfacial' &&
                ov.D_type !== 'bulk' &&
                ov.D_type !== 'none') ||
            (ov.alpha !== undefined && !isPositiveFinite(ov.alpha)))
    ) {
        return deepFreeze({
            ok: false,
            error: 'One or more Mx3MaterialResolutionOptions.overrides values violate physical domain constraints.',
            missingFields: [],
        });
    }

    const assumeZeroDmi = options?.assumeZeroForUnmeasuredDmi === true;
    const fallbackGamma = options?.fallbackGammaMode;

    if (fallbackGamma !== undefined && fallbackGamma !== 'mumax3' && fallbackGamma !== 'codata') {
        return deepFreeze({
            ok: false,
            error: "fallbackGammaMode must be 'mumax3' or 'codata' when provided.",
            missingFields: [],
        });
    }

    if (!isValidDmiType(rawParams.D_type) || !isValidDmiSignConvention(rawParams.D_sign_convention)) {
        return deepFreeze({
            ok: false,
            error: "Invalid DMI symmetry type D_type (must be 'interfacial', 'bulk', 'none', or null) or D_sign_convention.",
            missingFields: [],
        });
    }

    if (
        rawParams.D !== undefined &&
        rawParams.D !== null &&
        isFiniteNumber(rawParams.D) &&
        rawParams.D !== 0 &&
        (rawParams.D_type === 'none' || rawParams.D_sign_convention === 'none')
    ) {
        return deepFreeze({
            ok: false,
            error: "DMI constant D on source parameters must be 0 when D_type or D_sign_convention is 'none'.",
            missingFields: [],
        });
    }

    const ms = ov?.M_s !== undefined ? ov.M_s : rawParams.M_s ?? null;
    const aex = ov?.A_ex !== undefined ? ov.A_ex : rawParams.A_ex ?? null;
    const ku1 = ov?.K_u1 !== undefined ? ov.K_u1 : rawParams.K_u1 ?? null;
    const dVal = ov?.D !== undefined ? ov.D : rawParams.D ?? null;
    const rawInheritedDType =
        ov?.D !== undefined && ov.D !== 0 && ov?.D_type === undefined && rawParams.D_type === 'none'
            ? null
            : rawParams.D_type ?? null;
    const dType = ov?.D_type !== undefined ? ov.D_type : rawInheritedDType;
    const alphaVal = ov?.alpha !== undefined ? ov.alpha : rawParams.alpha ?? null;
    const gFactor = rawParams.g_factor ?? null;

    if (isFiniteNumber(dVal) && dVal !== 0 && dType === 'none') {
        return deepFreeze({
            ok: false,
            error: "DMI symmetry type D_type cannot be 'none' when D != 0.",
            missingFields: [],
        });
    }

    if (
        ov?.D === undefined &&
        rawParams.D_sign_convention === 'magnitude-only' &&
        isFiniteNumber(dVal) &&
        dVal < 0
    ) {
        return deepFreeze({
            ok: false,
            error: "DMI constant D must be non-negative (>= 0) when D_sign_convention is 'magnitude-only'.",
            missingFields: [],
        });
    }

    const missingFields: Mx3MissingFieldTag[] = [];
    if (ms === null) missingFields.push('M_s');
    if (aex === null) missingFields.push('A_ex');
    if (ku1 === null) missingFields.push('K_u1');
    if (dVal === null && !assumeZeroDmi) missingFields.push('D');
    if (isFiniteNumber(dVal) && dVal !== 0 && dType === null) missingFields.push('D_type');
    if (alphaVal === null) missingFields.push('alpha');
    if (ov?.gamma === undefined && gFactor === null && fallbackGamma === undefined) {
        missingFields.push('g_factor');
    }

    if (missingFields.length > 0) {
        return deepFreeze({
            ok: false,
            error: `Cannot construct MuMax3 material input without silent fallbacks (missing: ${missingFields.join(', ')}).`,
            missingFields,
        });
    }

    const hasRawKs = rawParams.K_s !== undefined && rawParams.K_s !== null;
    const hasRawDs = rawParams.D_s !== undefined && rawParams.D_s !== null;
    const hasRawThickness = rawParams.thickness_m !== undefined && rawParams.thickness_m !== null;
    const hasRawTemp = rawParams.temperature_K !== undefined && rawParams.temperature_K !== null;

    if (
        !isPositiveFinite(ms) ||
        !isPositiveFinite(aex) ||
        !isFiniteNumber(ku1) ||
        (dVal !== null && !isFiniteNumber(dVal)) ||
        !isPositiveFinite(alphaVal)
    ) {
        return deepFreeze({
            ok: false,
            error: 'MuMax3 material promotion requires M_s > 0, A_ex > 0, finite K_u1 and D, and strictly positive Gilbert damping alpha > 0.',
            missingFields: [],
        });
    }

    if (
        (hasRawKs && !isFiniteNumber(rawParams.K_s)) ||
        (hasRawDs && !isFiniteNumber(rawParams.D_s)) ||
        (hasRawThickness && !isPositiveFinite(rawParams.thickness_m)) ||
        (hasRawTemp && !isNonNegativeFinite(rawParams.temperature_K)) ||
        (rawParams.theta_B_deg !== undefined && !isFiniteNumber(rawParams.theta_B_deg)) ||
        (rawParams.dimensions !== undefined && !isValidPrismDimensions(rawParams.dimensions))
    ) {
        return deepFreeze({
            ok: false,
            error: 'One or more auxiliary parameters on MaterialsExplorerParameters violate physical domain constraints.',
            missingFields: [],
        });
    }

    if (rawParams.demagMode !== undefined || rawParams.dimensions !== undefined) {
        const mx3DemagMode =
            rawParams.demagMode !== undefined ? rawParams.demagMode : 'thin-film';
        if (!isValidDemagMode(mx3DemagMode)) {
            return deepFreeze({
                ok: false,
                error: "Demagnetization mode demagMode on MaterialsExplorerParameters must be 'thin-film' or 'aharoni-prism'.",
                missingFields: [],
            });
        }
        const mx3DemagCheck = computeDemagFactors(mx3DemagMode, rawParams.dimensions);
        if (mx3DemagCheck.dN.status !== 'ok') {
            return deepFreeze({
                ok: false,
                error:
                    mx3DemagCheck.dN.reason ??
                    'Invalid demagnetization geometry on MaterialsExplorerParameters.',
                missingFields: [],
            });
        }
    }

    if (ov?.anisU !== undefined) {
        if (
            !Array.isArray(ov.anisU) ||
            ov.anisU.length !== 3 ||
            !isFiniteNumber(ov.anisU[0]) ||
            !isFiniteNumber(ov.anisU[1]) ||
            !isFiniteNumber(ov.anisU[2]) ||
            !isPositiveFinite(Math.hypot(ov.anisU[0], ov.anisU[1], ov.anisU[2]))
        ) {
            return deepFreeze({
                ok: false,
                error: 'Uniaxial anisotropy axis anisU must be a finite non-zero 3D vector.',
                missingFields: [],
            });
        }
    }

    const assumedDefaults: Mx3AssumedDefaultTag[] = [];
    const warnings: string[] = [];

    let gammaConfig: GammaConfig;
    if (ov?.gamma !== undefined) {
        const gMode = ov.gamma.mode;
        const gOverride = ov.gamma.g;
        if (gMode !== 'mumax3' && gMode !== 'codata' && gMode !== 'g-factor') {
            return deepFreeze({
                ok: false,
                error: "Mx3MaterialResolutionOptions.overrides.gamma.mode must be 'mumax3', 'codata', or 'g-factor'.",
                missingFields: [],
            });
        }
        if (gOverride !== undefined) {
            if (
                !isPositiveFinite(gOverride) ||
                resolveGammaLL({ mode: 'g-factor', g: normalizeZero(gOverride) }).status !== 'ok'
            ) {
                return deepFreeze({
                    ok: false,
                    error: 'Mx3MaterialResolutionOptions.overrides.gamma.g must be a finite positive number (> 0) within IEEE-754 gyromagnetic bounds when supplied.',
                    missingFields: [],
                });
            }
        }
        if (gMode === 'g-factor') {
            if (!isPositiveFinite(gOverride)) {
                return deepFreeze({
                    ok: false,
                    error: "Custom Lande g-factor overrides.gamma.g must be a finite positive number (> 0) when mode is 'g-factor'.",
                    missingFields: [],
                });
            }
            gammaConfig = { mode: 'g-factor', g: normalizeZero(gOverride) };
        } else if (gMode === 'codata') {
            gammaConfig = { mode: 'codata' };
        } else {
            gammaConfig = { mode: 'mumax3' };
        }
    } else if (gFactor !== null) {
        if (!isPositiveFinite(gFactor)) {
            return deepFreeze({
                ok: false,
                error: 'Lande g_factor must be finite and > 0.',
                missingFields: [],
            });
        }
        gammaConfig = { mode: 'g-factor', g: normalizeZero(gFactor) };
    } else if (fallbackGamma === 'codata') {
        assumedDefaults.push('gamma=codata');
        gammaConfig = { mode: 'codata' };
    } else {
        assumedDefaults.push('gamma=mumax3');
        gammaConfig = { mode: 'mumax3' };
    }

    const gammaCheck = resolveGammaLL(gammaConfig);
    if (gammaCheck.status !== 'ok' || gammaCheck.value === null) {
        return deepFreeze({
            ok: false,
            error: gammaCheck.reason ?? 'Invalid gyromagnetic ratio configuration.',
            missingFields: [],
        });
    }

    const resolvedD = normalizeZero(dVal !== null ? dVal : (assumedDefaults.push('D=0'), 0));
    let dInd = 0;
    let dBulk = 0;
    if (resolvedD !== 0) {
        if (dType === 'interfacial') {
            dInd = resolvedD;
        } else if (dType === 'bulk') {
            dBulk = resolvedD;
        } else {
            return deepFreeze({
                ok: false,
                error: "Non-zero DMI constant D requires D_type to be 'interfacial' or 'bulk'.",
                missingFields: ['D_type'],
            });
        }
        if (ov?.D === undefined && rawParams.D_sign_convention === 'magnitude-only') {
            warnings.push(
                `Preset DMI |D| = ${resolvedD} J/m^2 has 'magnitude-only' provenance (stripe-width fit without chirality sign); defaulting to +|D| unless an explicitly signed overrides.D is provided.`,
            );
        }
    }

    const material: Mx3CodegenInput['material'] = {
        M_s: normalizeZero(ms),
        A_ex: normalizeZero(aex),
        K_u1: normalizeZero(ku1),
        D_ind: dInd,
        D_bulk: dBulk,
        alpha: normalizeZero(alphaVal),
        gamma: gammaConfig,
    };
    if (ov?.anisU !== undefined) {
        material.anisU = [
            normalizeZero(ov.anisU[0]),
            normalizeZero(ov.anisU[1]),
            normalizeZero(ov.anisU[2]),
        ];
    }

    // Verify standalone thin-film material tuple first because Mx3CodegenInput['material']
    // carries no geometry fields and defaults to thin-film (dN = 1) in downstream solvers.
    const standaloneCoreCheck = computeCoreStatics({
        M_s: material.M_s,
        A_ex: material.A_ex,
        K_u1: material.K_u1,
        D_ind: material.D_ind,
        D_bulk: material.D_bulk,
        alpha: material.alpha,
    });
    if (!standaloneCoreCheck.valid) {
        return deepFreeze({
            ok: false,
            error:
                standaloneCoreCheck.K_d.reason ??
                'Supplied material parameters overflow or underflow IEEE-754 double precision in core static evaluation.',
            missingFields: [],
        });
    }

    let mx3AuxCoreCheck: CoreStaticOutput | null = null;
    if (
        hasRawThickness ||
        rawParams.demagMode !== undefined ||
        rawParams.dimensions !== undefined ||
        rawParams.theta_B_deg !== undefined
    ) {
        const mx3CoreCheckInput: CoreStaticInput = {
            M_s: material.M_s,
            A_ex: material.A_ex,
            K_u1: material.K_u1,
            D_ind: material.D_ind,
            D_bulk: material.D_bulk,
            alpha: material.alpha,
        };
        if (hasRawThickness) {
            mx3CoreCheckInput.t = normalizeZero(rawParams.thickness_m!);
        }
        if (rawParams.demagMode !== undefined) {
            mx3CoreCheckInput.demagMode = rawParams.demagMode;
        }
        if (rawParams.dimensions !== undefined) {
            mx3CoreCheckInput.dimensions = {
                Lx: normalizeZero(rawParams.dimensions.Lx),
                Ly: normalizeZero(rawParams.dimensions.Ly),
                Lz: normalizeZero(rawParams.dimensions.Lz),
            };
        }
        if (rawParams.theta_B_deg !== undefined) {
            mx3CoreCheckInput.theta_B_deg = normalizeZero(rawParams.theta_B_deg);
        }
        mx3AuxCoreCheck = computeCoreStatics(mx3CoreCheckInput);
        if (!mx3AuxCoreCheck.valid) {
            return deepFreeze({
                ok: false,
                error:
                    mx3AuxCoreCheck.K_d.reason ??
                    'Supplied material and auxiliary geometry parameters overflow or underflow IEEE-754 double precision in core static evaluation.',
                missingFields: [],
            });
        }
    }

    // Verify B_ext-independent intrinsic dynamic quantities (D_sw, D_sw_E_SI, D_sw_meV_A2, mu_DW)
    // so promoted materials cannot overflow unconditionally inside computeDynamics.
    const gammaLLVal = gammaCheck.value;
    const dSwNumer = 2 * gammaLLVal * material.A_ex;
    const dSwVal =
        Number.isFinite(dSwNumer) && dSwNumer >= DBL_MIN_NORMAL
            ? dSwNumer / material.M_s
            : 2 * gammaLLVal * (material.A_ex / material.M_s);
    const dSwEnergySI = HBAR * dSwVal;
    const dSwMeVA2 = dSwVal * ((HBAR / E_CHARGE) * 1e23);
    const checkMuDwFinite = (deltaEffRes: QuantityResult): boolean => {
        if (deltaEffRes.status !== 'ok' || deltaEffRes.value === null) {
            return true;
        }
        const rawMuNumer = gammaLLVal * deltaEffRes.value;
        const muVal =
            Number.isFinite(rawMuNumer) && rawMuNumer >= DBL_MIN_NORMAL
                ? rawMuNumer / material.alpha
                : gammaLLVal * (deltaEffRes.value / material.alpha);
        return Number.isFinite(muVal);
    };
    if (
        !Number.isFinite(dSwVal) ||
        !Number.isFinite(dSwEnergySI) ||
        !Number.isFinite(dSwMeVA2) ||
        !checkMuDwFinite(standaloneCoreCheck.Delta_eff) ||
        (mx3AuxCoreCheck !== null && !checkMuDwFinite(mx3AuxCoreCheck.Delta_eff))
    ) {
        return deepFreeze({
            ok: false,
            error: 'Supplied material parameters overflow IEEE-754 double precision in intrinsic spin-wave stiffness or domain-wall mobility evaluation.',
            missingFields: [],
        });
    }

    return deepFreeze({
        ok: true,
        material,
        assumedDefaults,
        warnings,
    });
}
