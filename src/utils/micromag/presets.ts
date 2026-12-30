/**
 * Material presets for the micromagnetic calculator (`src/utils/micromag/presets.ts`):
 *
 * 1. `MATERIAL_PRESETS` / `MATERIAL_PRESET_LIST` (`@internal`): four synthetic complete-input
 *    solver regression fixtures spanning the canonical micromagnetic stability quadrants.
 *    These synthetic fixtures are reserved strictly for Stage 1/2 unit tests and must NOT
 *    be consumed by the Stage 3 UI.
 *
 * 2. `MATERIALS_EXPLORER_PRESETS` / `MATERIALS_EXPLORER_REGIMES` (re-exported from
 *    `./materialsExplorer.ts`): citation-backed, single-source bilingual literature presets
 *    with per-parameter provenance, explicit `null` handling for unmeasured constants,
 *    mesh provenance discriminators, safe partial-fill patching (`buildPartialPresetPatch`),
 *    and zero-fallback evaluation across all 6 target regimes.
 */

import type { MaterialPreset, MaterialPresetId } from './types.ts';

function freezeLegacyFixture<T>(value: T, seen: WeakSet<object> = new WeakSet()): T {
    if (value !== null && typeof value === 'object') {
        if (seen.has(value)) {
            return value;
        }
        seen.add(value);
        Object.freeze(value);
        for (const key of Reflect.ownKeys(value)) {
            const prop = (value as Record<PropertyKey, unknown>)[key];
            if (prop !== null && typeof prop === 'object') {
                freezeLegacyFixture(prop, seen);
            }
        }
    }
    return value;
}

/**
 * @internal Synthetic solver regression fixtures only. Do NOT consume in Stage 3 UI;
 * use `MATERIALS_EXPLORER_REGIMES` and `MATERIALS_EXPLORER_PRESETS` instead.
 */
export const MATERIAL_PRESETS: Readonly<Record<MaterialPresetId, MaterialPreset>> =
    freezeLegacyFixture({
        'permalloy-thin-film': {
            id: 'permalloy-thin-film',
            name: 'Permalloy Soft Thin Film',
            formula: 'Ni80Fe20',
            regimeSummary: 'Soft in-plane ferromagnet (Q = 0 < 1, K_eff < 0, D = 0)',
            description:
                'Canonical soft magnetic Permalloy thin film dominated by magnetostatic shape anisotropy (Ms = 800 kA/m, Aex = 13 pJ/m, Ku1 = 0).',
            input: {
                M_s: 8.0e5,
                A_ex: 1.3e-11,
                K_u1: 0,
                D_ind: 0,
                D_bulk: 0,
                alpha: 0.008,
                demagMode: 'thin-film',
                t: 5.0e-9,
            },
            recommendedMesh: {
                Nx: 256,
                Ny: 256,
                Nz: 1,
                dx: 2.0e-9,
                dy: 2.0e-9,
                dz: 5.0e-9,
            },
        },
        'copt-pma-dmi': {
            id: 'copt-pma-dmi',
            name: 'Ultrathin Pt/Co/AlOx PMA Film',
            formula: 'Co/Pt',
            regimeSummary: 'Metastable chiral PMA / isolated skyrmion regime (Q > 1, 0 < kappa < 1)',
            description:
                'Ultrathin perpendicular-anisotropy Co/Pt heterostructure with moderate interfacial DMI supporting positive chiral Neel-wall energy and isolated skyrmions (Sampaio et al. benchmark).',
            input: {
                M_s: 5.8e5,
                A_ex: 1.5e-11,
                K_u1: 8.0e5,
                D_ind: 1.5e-3,
                D_bulk: 0,
                alpha: 0.1,
                demagMode: 'thin-film',
                t: 0.8e-9,
            },
            recommendedMesh: {
                Nx: 256,
                Ny: 256,
                Nz: 1,
                dx: 1.0e-9,
                dy: 1.0e-9,
                dz: 0.8e-9,
            },
        },
        'chiral-stripe-high-dmi': {
            id: 'chiral-stripe-high-dmi',
            name: 'High-DMI Chiral Multilayer',
            formula: 'Ir/Fe/Co/Pt',
            regimeSummary: 'Spontaneous chiral stripe / labyrinthine spiral regime (Q > 1, kappa > 1)',
            description:
                'Strong-interfacial-DMI trilayer near spin reorientation where |D| > D_c drives negative domain-wall energy (sigma_DW < 0) and spontaneous chiral stripe proliferation.',
            input: {
                M_s: 9.0e5,
                A_ex: 1.0e-11,
                K_u1: 6.0e5,
                D_ind: 3.0e-3,
                D_bulk: 0,
                alpha: 0.05,
                demagMode: 'thin-film',
                t: 1.0e-9,
            },
            recommendedMesh: {
                Nx: 256,
                Ny: 256,
                Nz: 1,
                dx: 1.0e-9,
                dy: 1.0e-9,
                dz: 1.0e-9,
            },
        },
        'fe3gete2-vdw-pma': {
            id: 'fe3gete2-vdw-pma',
            name: '2D van der Waals Fe3GeTe2 Bilayer',
            formula: 'Fe3GeTe2',
            regimeSummary: 'Hard high-Q 2D vdW PMA ferromagnet (Q >> 1, Delta_eff < l_ex, D = 0)',
            description:
                'Cryogenic centrosymmetric Fe3GeTe2 van der Waals ferromagnet combining low exchange stiffness (1.0 pJ/m) with strong uniaxial PMA (1.0 MJ/m^3), where narrow wall width Delta_eff (~1.05 nm) governs mesh discretization.',
            input: {
                M_s: 3.76e5,
                A_ex: 1.0e-12,
                K_u1: 1.0e6,
                D_ind: 0,
                D_bulk: 0,
                alpha: 0.02,
                demagMode: 'thin-film',
                t: 1.6e-9,
            },
            recommendedMesh: {
                Nx: 512,
                Ny: 512,
                Nz: 1,
                dx: 0.4e-9,
                dy: 0.4e-9,
                dz: 1.6e-9,
            },
        },
    });

/**
 * @internal Synthetic solver regression fixtures only. Do NOT consume in Stage 3 UI;
 * use `MATERIALS_EXPLORER_REGIME_LIST` and `MATERIALS_EXPLORER_PRESET_LIST` instead.
 */
export const MATERIAL_PRESET_LIST: readonly MaterialPreset[] = Object.freeze([
    MATERIAL_PRESETS['permalloy-thin-film'],
    MATERIAL_PRESETS['copt-pma-dmi'],
    MATERIAL_PRESETS['chiral-stripe-high-dmi'],
    MATERIAL_PRESETS['fe3gete2-vdw-pma'],
]);

/**
 * @internal Lookup helper for synthetic solver regression fixtures only.
 * Do NOT consume in Stage 3 UI; use `getMaterialsExplorerPreset` instead.
 */
export function getMaterialPreset(id: MaterialPresetId): MaterialPreset {
    return MATERIAL_PRESETS[id];
}

export {
    FEATURED_MATERIALS_EXPLORER_PRESETS,
    FEATURED_MATERIALS_EXPLORER_PRESET_IDS,
    FEATURED_MATERIALS_EXPLORER_PRESET_LIST,
    MATERIALS_EXPLORER_PRESETS,
    MATERIALS_EXPLORER_PRESET_LIST,
    MATERIALS_EXPLORER_REGIMES,
    MATERIALS_EXPLORER_REGIME_IDS,
    MATERIALS_EXPLORER_REGIME_LIST,
    TOTAL_MATERIALS_EXPLORER_PRESET_COUNT,
    buildFeaturedPresetPatch,
    buildPartialPresetPatch,
    evaluateMaterialsExplorerParameters,
    evaluateMaterialsExplorerPreset,
    getFeaturedMaterialsExplorerPreset,
    getMaterialsExplorerPreset,
    getMaterialsExplorerPresetsByRegime,
    getMaterialsExplorerRegime,
    isFeaturedMaterialsExplorerPresetId,
    resolvePresetCoreStaticInput,
    resolvePresetMx3MaterialInput,
    type FeaturedMaterialsExplorerPresetId,
} from './materialsExplorer.ts';
