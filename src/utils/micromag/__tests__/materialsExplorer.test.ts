import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
    FEATURED_MATERIALS_EXPLORER_PRESETS,
    FEATURED_MATERIALS_EXPLORER_PRESET_IDS,
    FEATURED_MATERIALS_EXPLORER_PRESET_LIST,
    GAMMA_LL_CODATA,
    GAMMA_LL_MUMAX3,
    HBAR,
    H_PLANCK,
    IN_PLANE_PMA_NA_REASON,
    MATERIAL_PRESETS,
    MATERIAL_PRESET_LIST,
    MATERIALS_EXPLORER_PRESETS,
    MATERIALS_EXPLORER_PRESET_LIST,
    MATERIALS_EXPLORER_REGIMES,
    MATERIALS_EXPLORER_REGIME_IDS,
    MATERIALS_EXPLORER_REGIME_LIST,
    MU_0,
    MU_BOHR,
    TOTAL_MATERIALS_EXPLORER_PRESET_COUNT,
    analyzeMx3Diagnostics,
    buildFeaturedPresetPatch,
    buildPartialPresetPatch,
    computeCoreStatics,
    computeDynamics,
    computeGuidedMeshAdvisor,
    computeMeshDiagnostics,
    convertExperimentalMagnetization,
    evaluateMaterialsExplorerParameters,
    evaluateMaterialsExplorerPreset,
    generateMx3Script,
    getFeaturedMaterialsExplorerPreset,
    getMaterialsExplorerPreset,
    getMaterialsExplorerPresetsByRegime,
    getMaterialsExplorerRegime,
    isFeaturedMaterialsExplorerPresetId,
    resolvePresetCoreStaticInput,
    resolvePresetMx3MaterialInput,
    solveSkyrmionVariational,
    type BilingualText,
    type CoreStaticOutput,
    type DemagMode,
    type FeaturedMaterialsExplorerPresetId,
    type GammaConfig,
    type MaterialsExplorerDmiSignConvention,
    type MaterialsExplorerDmiType,
    type MaterialsExplorerEvaluationOutput,
    type MaterialsExplorerMeshProvenance,
    type MaterialsExplorerParameterKey,
    type MaterialsExplorerParameters,
    type MaterialsExplorerPreset,
    type MaterialsExplorerPresetId,
    type MaterialsExplorerRegimeId,
    type PartialPresetCalculatorPatch,
    type PartialPresetPatchOptions,
    type QuantityResult,
} from '../index.ts';

function assertNoNonFiniteAnywhere(value: unknown, path: string = 'root'): void {
    if (typeof value === 'number') {
        assert.equal(
            Number.isFinite(value),
            true,
            `Expected finite number at ${path}, got ${String(value)}`,
        );
        assert.equal(
            Object.is(value, -0),
            false,
            `Expected canonical +0 rather than -0 at ${path}`,
        );
        return;
    }
    if (Array.isArray(value)) {
        value.forEach((item, idx) => assertNoNonFiniteAnywhere(item, `${path}[${idx}]`));
        return;
    }
    if (value !== null && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) {
            assertNoNonFiniteAnywhere(v, `${path}.${k}`);
        }
    }
}

function assertNoEmDashInCopy(value: unknown, path: string = 'root'): void {
    if (typeof value === 'string') {
        assert.equal(
            value.includes('\u2014'),
            false,
            `Found forbidden Unicode em-dash (U+2014) in public copy at ${path}`,
        );
        return;
    }
    if (Array.isArray(value)) {
        value.forEach((item, idx) => assertNoEmDashInCopy(item, `${path}[${idx}]`));
        return;
    }
    if (value !== null && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) {
            assertNoEmDashInCopy(v, `${path}.${k}`);
        }
    }
}

function assertNoInternalAuditTagsInCopy(value: unknown, path: string = 'root'): void {
    if (typeof value === 'string') {
        const lower = value.toLowerCase();
        assert.equal(
            lower.includes('[hypothesis]'),
            false,
            `Found internal audit tag [Hypothesis] in public copy at ${path}`,
        );
        assert.equal(
            lower.includes('workbench'),
            false,
            `Found internal Workbench audit prose leak in public copy at ${path}`,
        );
        return;
    }
    if (Array.isArray(value)) {
        value.forEach((item, idx) => assertNoInternalAuditTagsInCopy(item, `${path}[${idx}]`));
        return;
    }
    if (value !== null && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) {
            assertNoInternalAuditTagsInCopy(v, `${path}.${k}`);
        }
    }
}

function assertDeepFrozen(
    val: unknown,
    path: string = 'root',
    seen: WeakSet<object> = new WeakSet(),
): void {
    if (val === null || typeof val !== 'object') {
        return;
    }
    if (seen.has(val)) {
        return;
    }
    seen.add(val);
    assert.equal(Object.isFrozen(val), true, `Expected ${path} to be Object.freeze-protected`);
    for (const key of Reflect.ownKeys(val)) {
        const prop = (val as Record<PropertyKey, unknown>)[key];
        assertDeepFrozen(prop, `${path}.${String(key)}`, seen);
    }
}

function assertBilingualText(
    val: unknown,
    path: string,
    options?: { allowIdenticalUnitString?: boolean },
): asserts val is BilingualText {
    assert.equal(
        val !== null && typeof val === 'object' && !Array.isArray(val),
        true,
        `Expected BilingualText object at ${path}`,
    );
    const keys = Object.keys(val as Record<string, unknown>).sort();
    assert.deepEqual(keys, ['en', 'zh'], `Expected exact { en, zh } keys at ${path}`);
    const biVal = val as BilingualText;
    assert.equal(
        typeof biVal.en === 'string' && biVal.en.trim().length > 0,
        true,
        `Expected non-empty English copy at ${path}.en`,
    );
    assert.equal(
        typeof biVal.zh === 'string' && biVal.zh.trim().length > 0,
        true,
        `Expected non-empty Chinese copy at ${path}.zh`,
    );
    assertNoEmDashInCopy(biVal, path);
    assertNoInternalAuditTagsInCopy(biVal, path);
    if (!options?.allowIdenticalUnitString) {
        assert.equal(
            /[\u4e00-\u9fff]/.test(biVal.zh),
            true,
            `Expected Chinese characters in ${path}.zh, got '${biVal.zh}'`,
        );
    }
}

function assertApprox(
    actual: number | null,
    expected: number,
    relTol: number = 1e-11,
    label: string = 'quantity',
): void {
    assert.notEqual(actual, null, `${label} unexpectedly null`);
    const scale = Math.max(Math.abs(expected), 1e-30);
    const relErr = Math.abs(actual! - expected) / scale;
    assert.equal(
        relErr <= relTol,
        true,
        `${label}: actual=${actual} vs expected=${expected} (relErr=${relErr} > ${relTol})`,
    );
}

function assertOkApprox(
    res: QuantityResult,
    expected: number,
    relTol: number = 1e-11,
    label: string = 'quantity',
): void {
    assert.equal(
        res.status,
        'ok',
        `${label}: expected status 'ok', got '${res.status}' (${res.reason ?? ''})`,
    );
    assertApprox(res.value, expected, relTol, label);
}

function assertNa(res: QuantityResult, label: string = 'quantity'): void {
    assert.equal(
        res.status,
        'na',
        `${label}: expected status 'na', got '${res.status}' (value=${String(res.value)})`,
    );
    assert.equal(res.value, null, `${label}: expected null value for 'na' status`);
    assert.equal(
        typeof res.reason === 'string' && res.reason.length > 0,
        true,
        `${label}: expected non-empty 'na' reason`,
    );
}

type SharedCoreQuantityKey = Exclude<
    keyof CoreStaticOutput & keyof MaterialsExplorerEvaluationOutput,
    'valid' | 'demag' | 'easyAxisRegime' | 'chiralRegime'
>;

const SHARED_CORE_QUANTITY_KEYS: readonly SharedCoreQuantityKey[] = [
    'D_abs',
    'K_d',
    'K_eff',
    'Q',
    'l_ex',
    'l_ex_alt',
    'Delta_0',
    'delta_w_bare',
    'sigma_0_bare',
    't_c',
    'l_c_bare',
    'R_sd',
    'Delta_eff',
    'delta_DW',
    'sigma_0',
    'sigma_DW',
    'D_c',
    'kappa',
    'l_c_0',
    'l_c',
    't_over_l_c_0',
    't_over_l_c',
    'xi_DMI',
    'L_D',
    'Q_sp',
    'B_s',
    'B_K',
    'B_Keff',
    'B_DMI',
    'B_D',
    'B_W_0',
    'B_W_DMI',
    'B_sw',
];

describe('Materials Explorer Catalog, Provenance & Zero-Fallback Partial Engine', () => {
    describe('1. Six-Regime Coverage, Provenance Integrity & Copy Hygiene', () => {
        it('covers all 6 target regimes and all 33 single-source presets (26 primary + 6 Fe3GaTe2 + 1 Fe3GeTe2) with bilingual copy, mesh provenance, and explicit D = 0 on SP#4', () => {
            const expectedRegimes: readonly MaterialsExplorerRegimeId[] = [
                'permalloy-300k',
                'pt-co-300k',
                'yig-300k',
                'fe3gate2-300k',
                'fe3gate2-2k',
                'fe3gete2-low-t',
            ];
            assert.deepEqual(MATERIALS_EXPLORER_REGIME_IDS, expectedRegimes);
            assert.equal(MATERIALS_EXPLORER_REGIME_LIST.length, 6);
            assert.equal(MATERIALS_EXPLORER_PRESET_LIST.length, 33);

            const primaryAuditCount = MATERIALS_EXPLORER_PRESET_LIST.filter(
                (p) => p.sourceDataset === 'primary-literature-audit',
            ).length;
            const fgatProjectAuditCount = MATERIALS_EXPLORER_PRESET_LIST.filter(
                (p) => p.sourceDataset === 'fe3gate2-project-audit',
            ).length;
            const fgtProjectAuditCount = MATERIALS_EXPLORER_PRESET_LIST.filter(
                (p) => p.sourceDataset === 'fe3gete2-project-audit',
            ).length;
            assert.equal(primaryAuditCount, 26);
            assert.equal(fgatProjectAuditCount, 6);
            assert.equal(fgtProjectAuditCount, 1);

            assertNoNonFiniteAnywhere(MATERIALS_EXPLORER_PRESETS);
            assertNoNonFiniteAnywhere(MATERIALS_EXPLORER_REGIMES);
            assertNoEmDashInCopy(MATERIALS_EXPLORER_PRESETS);
            assertNoEmDashInCopy(MATERIALS_EXPLORER_REGIMES);
            assertNoInternalAuditTagsInCopy(MATERIALS_EXPLORER_PRESETS);
            assertNoInternalAuditTagsInCopy(MATERIALS_EXPLORER_REGIMES);

            // Verify deep immutability across all nested preset, provenance, caveat, mesh, regime, and legacy fixture objects
            assertDeepFrozen(MATERIALS_EXPLORER_PRESETS, 'MATERIALS_EXPLORER_PRESETS');
            assertDeepFrozen(MATERIALS_EXPLORER_REGIMES, 'MATERIALS_EXPLORER_REGIMES');
            assertDeepFrozen(MATERIALS_EXPLORER_PRESET_LIST, 'MATERIALS_EXPLORER_PRESET_LIST');
            assertDeepFrozen(MATERIALS_EXPLORER_REGIME_LIST, 'MATERIALS_EXPLORER_REGIME_LIST');
            assertDeepFrozen(MATERIAL_PRESETS, 'MATERIAL_PRESETS');
            assertDeepFrozen(MATERIAL_PRESET_LIST, 'MATERIAL_PRESET_LIST');
            assert.equal(
                Object.isFrozen(getMaterialsExplorerPresetsByRegime('permalloy-300k')),
                true,
            );

            // Verify NIST muMAG SP#4 (2000) carries explicit D = 0, D_type = 'none', D_sign_convention = 'none'
            // and no anachronistic 2014 upstreamCitation
            const sp4Preset = MATERIALS_EXPLORER_PRESETS['permalloy-300k-mumag-sp4'];
            assert.equal(sp4Preset.params.D, 0);
            assert.equal(sp4Preset.params.D_type, 'none');
            assert.equal(sp4Preset.params.D_sign_convention, 'none');
            assert.equal(sp4Preset.provenance.D.source, 'literature-benchmark');
            assert.equal(sp4Preset.provenance.g_factor.upstreamCitation, undefined);

            // Verify centrosymmetric / experimental presets where DMI was not measured retain D === null
            const unmeasuredDIds: readonly MaterialsExplorerPresetId[] = [
                'permalloy-300k-yin-2015-fmr',
                'permalloy-300k-vansteenkiste-2014-sp4',
                'pt-co-300k-metaxas-2007-0p5nm',
                'pt-co-300k-metaxas-2007-0p6nm',
                'pt-co-300k-metaxas-2007-0p7nm',
                'pt-co-300k-metaxas-2007-0p8nm',
                'pt-co-300k-vansteenkiste-2014-thiaville',
                'yig-300k-chang-2014-sputtered',
                'yig-300k-chang-2014-sputtered-ip',
                'yig-300k-klingler-2015-lpe-e1',
                'yig-300k-klingler-2015-lpe-e2',
                'yig-300k-klingler-2015-lpe-e3',
                'fe3gate2-300k-lee-2025-bulk-exp',
                'fe3gate2-300k-zhang-2022-bulk',
                'fe3gate2-300k-zhang-2022-nanosheet-9p5nm',
                'fe3gate2-2k-lee-2025-bulk-exp',
                'fe3gate2-2k-mei-2026-bulk-exp',
                'fe3gate2-2k-zhang-2022-bulk-3k',
                'fe3gete2-low-t-leon-brito-2016-bulk-5k',
            ];
            for (const uid of unmeasuredDIds) {
                const up = MATERIALS_EXPLORER_PRESETS[uid];
                assert.equal(up.params.D, null, `${uid} unmeasured D must remain null`);
                assert.equal(up.params.D_type, null);
                assert.equal(up.params.D_sign_convention, null);
                assert.equal(up.provenance.D.source, 'unmeasured');
                assertBilingualText(up.provenance.D.caveat, `${uid}.provenance.D.caveat`);
            }

            // Verify Mei et al. (2026) swept simulation (<= 256 nm) and Garland et al. (2025) stepped simulation leave thickness_m null
            assert.equal(
                MATERIALS_EXPLORER_PRESETS['fe3gate2-2k-mei-2026-sim'].params.thickness_m,
                null,
            );
            assert.equal(
                MATERIALS_EXPLORER_PRESETS['fe3gete2-low-t-garland-2025-stepped-sim'].params.thickness_m,
                null,
            );
            // Verify Lee et al. (2025) 300 K simulation records author-thesis-setup 75 nm slab provenance
            assert.equal(
                MATERIALS_EXPLORER_PRESETS['fe3gate2-300k-lee-2025-neel-sim'].params.thickness_m,
                75e-9,
            );
            assert.equal(
                MATERIALS_EXPLORER_PRESETS['fe3gate2-300k-lee-2025-neel-sim'].thicknessProvenance,
                'author-thesis-setup',
            );

            // Verify Fe3GaTe2 300 K attribution hygiene: 2.63x (0.79 / 0.30) is within Lee 2025 K_u1,
            // while 10.7x (7.5 / 0.70) compares simulation A_ex against C. Zhang et al. (2024)
            const leeSimCaveatEn =
                MATERIALS_EXPLORER_PRESETS['fe3gate2-300k-lee-2025-neel-sim'].caveats[0]!.summary.en;
            assert.equal(leeSimCaveatEn.includes('2.63x'), true);
            assert.equal(leeSimCaveatEn.includes('C. Zhang et al. (2024)'), true);
            assert.equal(leeSimCaveatEn.includes('10.7x'), true);

            // Verify explicit mesh provenance assignments on key simulation presets
            assert.equal(
                MATERIALS_EXPLORER_PRESETS['fe3gate2-300k-huang-2026-synapse-sim'].recommendedMesh
                    ?.provenance,
                'paper-reported',
            );
            assert.equal(
                MATERIALS_EXPLORER_PRESETS['fe3gate2-2k-mei-2026-sim'].recommendedMesh?.provenance,
                'calculator-recommended',
            );
            assert.equal(
                MATERIALS_EXPLORER_PRESETS['fe3gate2-2k-mei-2026-sim'].recommendedMesh?.rationale.en.includes(
                    '1.5 nm',
                ),
                true,
            );
            assert.equal(
                MATERIALS_EXPLORER_PRESETS['fe3gete2-low-t-garland-2025-stepped-sim'].recommendedMesh
                    ?.provenance,
                'calculator-recommended',
            );
            assert.equal(
                MATERIALS_EXPLORER_PRESETS[
                    'fe3gete2-low-t-garland-2025-stepped-sim'
                ].recommendedMesh?.rationale.en.includes('5 nm'),
                true,
            );

            const validMeshProvenances: ReadonlySet<MaterialsExplorerMeshProvenance> = new Set([
                'paper-reported',
                'author-thesis-setup',
                'calculator-recommended',
            ]);
            const seenPresetIds = new Set<MaterialsExplorerPresetId>();
            const paramKeys: readonly MaterialsExplorerParameterKey[] = [
                'M_s',
                'A_ex',
                'K_u1',
                'K_s',
                'D',
                'D_s',
                'alpha',
                'g_factor',
            ];

            for (const regime of MATERIALS_EXPLORER_REGIME_LIST) {
                assert.equal(getMaterialsExplorerRegime(regime.regimeId), regime);
                assertBilingualText(regime.label, `${regime.regimeId}.label`);
                assertBilingualText(
                    regime.targetTemperatureLabel,
                    `${regime.regimeId}.targetTemperatureLabel`,
                    { allowIdenticalUnitString: true },
                );
                assertBilingualText(regime.coverageSummary, `${regime.regimeId}.coverageSummary`);
                assert.equal(regime.presetIds.length >= 3, true, `${regime.regimeId} has >= 3 presets`);
                assert.equal(
                    regime.featuredPresetIds.length >= 0 && regime.featuredPresetIds.length <= 2,
                    true,
                    `${regime.regimeId} has 0 to 2 curated featured presets (got ${regime.featuredPresetIds.length})`,
                );
                assert.equal(
                    regime.presetIds.includes(regime.defaultPresetId),
                    true,
                    `${regime.regimeId} defaultPresetId belongs to presetIds`,
                );
                if (regime.featuredPresetIds.length > 0) {
                    assert.equal(
                        regime.featuredPresetIds.includes(regime.defaultPresetId),
                        true,
                        `${regime.regimeId} defaultPresetId belongs to featuredPresetIds when regime has featured entries`,
                    );
                }

                const byRegime = getMaterialsExplorerPresetsByRegime(regime.regimeId);
                assert.equal(byRegime.length, regime.presetIds.length);

                const expectedFeatured = byRegime
                    .filter((p) => p.tier === 'featured')
                    .map((p) => p.id);
                assert.deepEqual(
                    regime.featuredPresetIds,
                    expectedFeatured,
                    `${regime.regimeId} featuredPresetIds must match tier === 'featured' presets`,
                );

                for (const preset of byRegime) {
                    assert.equal(preset.regimeId, regime.regimeId);
                    assert.equal(getMaterialsExplorerPreset(preset.id), preset);
                    assert.equal(
                        seenPresetIds.has(preset.id),
                        false,
                        `Duplicate preset ID ${preset.id}`,
                    );
                    seenPresetIds.add(preset.id);

                    assertBilingualText(preset.name, `${preset.id}.name`);
                    assertBilingualText(preset.sampleForm, `${preset.id}.sampleForm`);
                    assertBilingualText(preset.description, `${preset.id}.description`);
                    for (let cIdx = 0; cIdx < preset.caveats.length; cIdx++) {
                        assertBilingualText(
                            preset.caveats[cIdx]!.summary,
                            `${preset.id}.caveats[${cIdx}].summary`,
                        );
                    }

                    // K_s is explicitly null across all audited literature entries
                    assert.equal(preset.params.K_s, null);
                    assert.equal(preset.provenance.K_s.source, 'unmeasured');

                    // Provenance consistency: null parameter <-> source === 'unmeasured'
                    for (const key of paramKeys) {
                        const val = preset.params[key];
                        const prov = preset.provenance[key];
                        if (val === null) {
                            assert.equal(
                                prov.source,
                                'unmeasured',
                                `${preset.id}.${key} is null so provenance.source must be 'unmeasured'`,
                            );
                            assertBilingualText(
                                prov.caveat,
                                `${preset.id}.provenance.${key}.caveat`,
                            );
                        } else {
                            assert.notEqual(
                                prov.source,
                                'unmeasured',
                                `${preset.id}.${key} is non-null (${val}) so provenance.source cannot be 'unmeasured'`,
                            );
                            assertBilingualText(
                                prov.method,
                                `${preset.id}.provenance.${key}.method`,
                            );
                            if (prov.caveat !== undefined) {
                                assertBilingualText(
                                    prov.caveat,
                                    `${preset.id}.provenance.${key}.caveat`,
                                );
                            }
                        }
                    }

                    // DMI metadata consistency (including D_type === 'none' <-> D === 0)
                    if (preset.params.D === null) {
                        assert.equal(preset.params.D_type, null);
                        assert.equal(preset.params.D_sign_convention, null);
                    } else if (preset.params.D === 0) {
                        assert.equal(preset.params.D_type, 'none');
                        assert.equal(preset.params.D_sign_convention, 'none');
                    } else {
                        assert.equal(
                            preset.params.D_type === 'interfacial' || preset.params.D_type === 'bulk',
                            true,
                        );
                        assert.equal(
                            preset.params.D_sign_convention === 'signed-chirality' ||
                                preset.params.D_sign_convention === 'magnitude-only',
                            true,
                        );
                    }

                    // Complete-core list membership matches presence of M_s, A_ex, K_u1
                    const hasCore =
                        preset.params.M_s !== null &&
                        preset.params.A_ex !== null &&
                        preset.params.K_u1 !== null;
                    assert.equal(
                        regime.completeCorePresetIds.includes(preset.id),
                        hasCore,
                        `${preset.id} completeCorePresetIds membership mismatch`,
                    );
                    assert.equal(
                        preset.recommendedMesh !== null,
                        hasCore,
                        `${preset.id} recommendedMesh should exist iff core {M_s, A_ex, K_u1} is complete`,
                    );
                    if (preset.recommendedMesh !== null) {
                        assert.equal(
                            validMeshProvenances.has(preset.recommendedMesh.provenance),
                            true,
                            `${preset.id} invalid recommendedMesh.provenance`,
                        );
                        assertBilingualText(
                            preset.recommendedMesh.rationale,
                            `${preset.id}.recommendedMesh.rationale`,
                        );
                    }
                }
            }

            assert.equal(seenPresetIds.size, MATERIALS_EXPLORER_PRESET_LIST.length);
            // YIG 300 K explicitly has zero complete single-paper presets (no fabricated composite)
            assert.deepEqual(MATERIALS_EXPLORER_REGIMES['yig-300k'].completeCorePresetIds, []);
        });
    });

    describe('2. Verification Against Full 26-Row Audit Report Table 3 & Fe3GaTe2 Project Audit', () => {
        interface AuditTableRow {
            id: MaterialsExplorerPresetId;
            Kd_kJ_m3: number | null;
            Keff_kJ_m3: number | null;
            Q: number | null;
            lex_nm: number | null;
            Delta0_nm: number | null;
            Delta_eff_nm: number | null;
            Dc_mJ_m2: number | null;
            kappa: number | null;
        }

        // Exact 1-to-1 transcription of all 26 rows (208 cells) of Section 3 Table 3
        // in materials_explorer_audit_report.md (matching materials_explorer_params.csv).
        const AUDIT_TABLE_3_ALL_26_ROWS: readonly AuditTableRow[] = [
            {
                id: 'permalloy-300k-mumag-sp4',
                Kd_kJ_m3: 402.12,
                Keff_kJ_m3: -402.12,
                Q: 0.0,
                lex_nm: 5.686,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'permalloy-300k-vansteenkiste-2014-sp4',
                Kd_kJ_m3: 402.12,
                Keff_kJ_m3: null,
                Q: null,
                lex_nm: 5.686,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'permalloy-300k-yin-2015-fmr',
                Kd_kJ_m3: 325.88,
                Keff_kJ_m3: null,
                Q: null,
                lex_nm: 5.889,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'pt-co-300k-metaxas-2007-0p5nm',
                Kd_kJ_m3: 520.31,
                Keff_kJ_m3: 320.0,
                Q: 1.615,
                lex_nm: 5.187,
                Delta0_nm: 4.082,
                Delta_eff_nm: 6.614,
                Dc_mJ_m2: 2.695,
                kappa: null,
            },
            {
                id: 'pt-co-300k-metaxas-2007-0p6nm',
                Kd_kJ_m3: 802.3,
                Keff_kJ_m3: 450.0,
                Q: 1.561,
                lex_nm: 4.466,
                Delta0_nm: 3.574,
                Delta_eff_nm: 5.963,
                Dc_mJ_m2: 3.416,
                kappa: null,
            },
            {
                id: 'pt-co-300k-metaxas-2007-0p7nm',
                Kd_kJ_m3: 904.78,
                Keff_kJ_m3: 320.0,
                Q: 1.354,
                lex_nm: 4.46,
                Delta0_nm: 3.834,
                Delta_eff_nm: 7.5,
                Dc_mJ_m2: 3.056,
                kappa: null,
            },
            {
                id: 'pt-co-300k-metaxas-2007-0p8nm',
                Kd_kJ_m3: 1078.26,
                Keff_kJ_m3: 200.0,
                Q: 1.185,
                lex_nm: 4.517,
                Delta0_nm: 4.149,
                Delta_eff_nm: 10.488,
                Dc_mJ_m2: 2.671,
                kappa: null,
            },
            {
                id: 'pt-co-300k-sampaio-2013',
                Kd_kJ_m3: 211.37,
                Keff_kJ_m3: 588.63,
                Q: 3.785,
                lex_nm: 8.424,
                Delta0_nm: 4.33,
                Delta_eff_nm: 5.048,
                Dc_mJ_m2: 3.783,
                kappa: 1.057,
            },
            {
                id: 'pt-co-300k-vansteenkiste-2014-thiaville',
                Kd_kJ_m3: 760.27,
                Keff_kJ_m3: 509.73,
                Q: 1.67,
                lex_nm: 4.588,
                Delta0_nm: 3.549,
                Delta_eff_nm: 5.603,
                Dc_mJ_m2: 3.636,
                kappa: null,
            },
            {
                id: 'pt-co-300k-belmeguenai-2015-0p6nm',
                Kd_kJ_m3: 757.74,
                Keff_kJ_m3: 565.56,
                Q: 1.746,
                lex_nm: null,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'pt-co-300k-belmeguenai-2015-0p8nm',
                Kd_kJ_m3: 871.53,
                Keff_kJ_m3: 512.32,
                Q: 1.588,
                lex_nm: null,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'pt-co-300k-belmeguenai-2015-0p9nm',
                Kd_kJ_m3: 907.22,
                Keff_kJ_m3: 408.55,
                Q: 1.45,
                lex_nm: null,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'pt-co-300k-belmeguenai-2015-0p95nm',
                Kd_kJ_m3: 1123.0,
                Keff_kJ_m3: 240.64,
                Q: 1.214,
                lex_nm: null,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'pt-co-300k-belmeguenai-2015-1p2nm',
                Kd_kJ_m3: 1163.46,
                Keff_kJ_m3: 74.84,
                Q: 1.064,
                lex_nm: null,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'yig-300k-klingler-2015-lpe-e1',
                Kd_kJ_m3: 12.49,
                Keff_kJ_m3: null,
                Q: null,
                lex_nm: 17.098,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'yig-300k-klingler-2015-lpe-e2',
                Kd_kJ_m3: 11.62,
                Keff_kJ_m3: null,
                Q: null,
                lex_nm: 17.676,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'yig-300k-klingler-2015-lpe-e3',
                Kd_kJ_m3: 11.79,
                Keff_kJ_m3: null,
                Q: null,
                lex_nm: 17.562,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'yig-300k-chang-2014-sputtered',
                Kd_kJ_m3: 12.41,
                Keff_kJ_m3: null,
                Q: null,
                lex_nm: null,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'yig-300k-chang-2014-sputtered-ip',
                Kd_kJ_m3: 12.54,
                Keff_kJ_m3: null,
                Q: null,
                lex_nm: null,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'fe3gate2-300k-zhang-2022-bulk',
                Kd_kJ_m3: 54.22,
                Keff_kJ_m3: 424.78,
                Q: 8.834,
                lex_nm: null,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'fe3gate2-300k-zhang-2022-nanosheet-9p5nm',
                Kd_kJ_m3: null,
                Keff_kJ_m3: null,
                Q: null,
                lex_nm: null,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'fe3gate2-2k-zhang-2022-bulk-3k',
                Kd_kJ_m3: 110.2,
                Keff_kJ_m3: null,
                Q: null,
                lex_nm: null,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'fe3gate2-300k-zhang-2024-ltem',
                Kd_kJ_m3: null,
                Keff_kJ_m3: null,
                Q: null,
                lex_nm: null,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'fe3gate2-2k-zhang-2024-dft-0k',
                Kd_kJ_m3: null,
                Keff_kJ_m3: null,
                Q: null,
                lex_nm: null,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
            {
                id: 'fe3gete2-low-t-leon-brito-2016-bulk-5k',
                Kd_kJ_m3: 88.83,
                Keff_kJ_m3: 1371.17,
                Q: 16.436,
                lex_nm: 3.27,
                Delta0_nm: 0.807,
                Delta_eff_nm: 0.832,
                Dc_mJ_m2: 1.453,
                kappa: null,
            },
            {
                id: 'fe3gete2-low-t-wu-2020-wte2-94k',
                Kd_kJ_m3: null,
                Keff_kJ_m3: null,
                Q: null,
                lex_nm: null,
                Delta0_nm: null,
                Delta_eff_nm: null,
                Dc_mJ_m2: null,
                kappa: null,
            },
        ];

        it('reproduces all 26 rows (208 numerical and na cells) of Audit Report Table 3', () => {
            assert.equal(AUDIT_TABLE_3_ALL_26_ROWS.length, 26);
            const primaryPresets = MATERIALS_EXPLORER_PRESET_LIST.filter(
                (p) => p.sourceDataset === 'primary-literature-audit',
            );
            assert.equal(primaryPresets.length, AUDIT_TABLE_3_ALL_26_ROWS.length);
            assert.equal(
                new Set(AUDIT_TABLE_3_ALL_26_ROWS.map((r) => r.id)).size,
                26,
            );

            const checkScaled = (
                res: QuantityResult,
                expectedScaled: number | null,
                scaleFromSI: number,
                absRoundTol: number,
                label: string,
            ): void => {
                if (expectedScaled === null) {
                    assertNa(res, label);
                } else {
                    assert.equal(res.status, 'ok', `${label}: expected 'ok', got '${res.status}'`);
                    const actualScaled = res.value! * scaleFromSI;
                    assert.equal(
                        Math.abs(actualScaled - expectedScaled) <= absRoundTol,
                        true,
                        `${label}: actualScaled=${actualScaled} vs table=${expectedScaled} (tol=${absRoundTol})`,
                    );
                }
            };

            for (const row of AUDIT_TABLE_3_ALL_26_ROWS) {
                const out = evaluateMaterialsExplorerPreset(row.id);
                assert.equal(out.valid, true, `${row.id} valid`);
                assertNoNonFiniteAnywhere(out, row.id);

                checkScaled(out.K_d, row.Kd_kJ_m3, 1e-3, 0.01, `${row.id}.K_d`);
                checkScaled(out.K_eff, row.Keff_kJ_m3, 1e-3, 0.01, `${row.id}.K_eff`);
                checkScaled(out.Q, row.Q, 1, 0.001, `${row.id}.Q`);
                checkScaled(out.l_ex, row.lex_nm, 1e9, 0.001, `${row.id}.l_ex`);
                checkScaled(out.Delta_0, row.Delta0_nm, 1e9, 0.001, `${row.id}.Delta_0`);
                checkScaled(out.Delta_eff, row.Delta_eff_nm, 1e9, 0.001, `${row.id}.Delta_eff`);
                checkScaled(out.D_c, row.Dc_mJ_m2, 1e3, 0.001, `${row.id}.D_c`);
                checkScaled(out.kappa, row.kappa, 1, 0.001, `${row.id}.kappa`);
            }

            // Verify Leon-Brito definition-nuance companions directly:
            // l_ex_alt = sqrt(A/(mu_0*Ms^2)) = 2.3119 nm (printed 2.3 nm)
            // delta_w_bare = pi * Delta_0 = 2.5342 nm (printed 2.5 nm)
            const lb = evaluateMaterialsExplorerPreset('fe3gete2-low-t-leon-brito-2016-bulk-5k');
            assertOkApprox(
                lb.l_ex_alt,
                Math.sqrt(9.5e-13 / (MU_0 * 376000 * 376000)),
                1e-14,
                'Leon-Brito l_ex_alt',
            );
            assertOkApprox(
                lb.delta_w_bare,
                Math.PI * Math.sqrt(9.5e-13 / 1460000),
                1e-14,
                'Leon-Brito Lilley pi*Delta_0',
            );

            // Verify Klingler E1, E2, E3 field-form spin-wave exchange stiffness D_ex = 2*A_ex/M_s
            assertOkApprox(
                evaluateMaterialsExplorerPreset('yig-300k-klingler-2015-lpe-e1').D_ex_T_m2,
                5.18e-17,
                1e-14,
                'Klingler E1 D_ex [T*m^2]',
            );
            assertOkApprox(
                evaluateMaterialsExplorerPreset('yig-300k-klingler-2015-lpe-e2').D_ex_T_m2,
                5.34e-17,
                1e-14,
                'Klingler E2 D_ex [T*m^2]',
            );
            assertOkApprox(
                evaluateMaterialsExplorerPreset('yig-300k-klingler-2015-lpe-e3').D_ex_T_m2,
                5.31e-17,
                1e-14,
                'Klingler E3 D_ex [T*m^2]',
            );
        });

        it('verifies all 6 Fe3GaTe2 project-audit presets and Garland et al. (2025) 100 K Fe3GeTe2 preset', () => {
            // 0. Huang et al. (2026) 300 K Pt/Fe3GaTe2 60 nm skyrmionic-synapse MuMax3 preset
            const huang300Sim = evaluateMaterialsExplorerPreset('fe3gate2-300k-huang-2026-synapse-sim');
            assert.equal(huang300Sim.valid, true);
            assert.equal(huang300Sim.completeness, 'complete-full');
            const kdHuang = 0.5 * MU_0 * 376000 * 376000;
            const keffHuang = 200000 - kdHuang;
            assertOkApprox(huang300Sim.K_d, kdHuang, 1e-14);
            assertOkApprox(huang300Sim.K_eff, keffHuang, 1e-14);
            assertOkApprox(huang300Sim.Delta_eff, Math.sqrt(7.5e-12 / keffHuang), 1e-14);
            assert.equal(huang300Sim.chiralRegime, 'metastable-chiral-pma');
            assert.equal(huang300Sim.t_over_l_c.status, 'ok');

            // 1. Lee et al. (2025) 300 K bulk experiment vs 300 K Neel-skyrmion simulation (75 nm author-thesis-setup slab)
            const lee300Exp = evaluateMaterialsExplorerPreset('fe3gate2-300k-lee-2025-bulk-exp');
            const lee300Sim = evaluateMaterialsExplorerPreset('fe3gate2-300k-lee-2025-neel-sim');
            assert.equal(lee300Exp.valid, true);
            assert.equal(lee300Exp.completeness, 'partial');
            assert.equal(lee300Sim.valid, true);
            assert.equal(lee300Sim.completeness, 'complete-full');

            const kdLee300 = 0.5 * MU_0 * 295000 * 295000;
            assertOkApprox(lee300Exp.K_d, kdLee300, 1e-14);
            assertOkApprox(lee300Exp.K_eff, 790000 - kdLee300, 1e-14);
            assertNa(lee300Exp.l_ex);
            assertOkApprox(lee300Sim.K_d, kdLee300, 1e-14);
            assertOkApprox(lee300Sim.K_eff, 300000 - kdLee300, 1e-14);
            // Prove the 2.63x experimental-vs-simulation Ku1 ratio explicitly
            assertApprox(lee300Exp.Q.value! / lee300Sim.Q.value!, 790000 / 300000, 1e-14);
            assert.equal(lee300Sim.chiralRegime, 'metastable-chiral-pma');
            assertOkApprox(
                lee300Sim.t_over_l_c,
                75e-9 / lee300Sim.l_c.value!,
                1e-14,
                'Lee 300 K sim 75 nm author-thesis-setup slab t_over_l_c',
            );

            // 2. Lee et al. (2025) 2 K bulk experiment
            const lee2kExp = evaluateMaterialsExplorerPreset('fe3gate2-2k-lee-2025-bulk-exp');
            assert.equal(lee2kExp.valid, true);
            assert.equal(lee2kExp.completeness, 'partial');
            const kdLee2k = 0.5 * MU_0 * 470700 * 470700;
            assertOkApprox(lee2kExp.K_d, kdLee2k, 1e-14);
            assertOkApprox(lee2kExp.K_eff, 1700000 - kdLee2k, 1e-14);
            assertNa(lee2kExp.l_ex);
            assertNa(lee2kExp.Delta_eff);

            // 3. Mei et al. (2026) 2 K bulk experiment vs 2 K continuum simulation
            const mei2kExp = evaluateMaterialsExplorerPreset('fe3gate2-2k-mei-2026-bulk-exp');
            const mei2kSim = evaluateMaterialsExplorerPreset('fe3gate2-2k-mei-2026-sim');
            assert.equal(mei2kExp.valid, true);
            assert.equal(mei2kExp.completeness, 'partial');
            assert.equal(mei2kSim.valid, true);
            assert.equal(mei2kSim.completeness, 'complete-full');

            const kdMei = 0.5 * MU_0 * 446600 * 446600;
            assertOkApprox(mei2kExp.K_eff, 1804000 - kdMei, 1e-14);
            assertNa(mei2kExp.Delta_eff);

            const keffMeiSim = 1732000 - kdMei;
            assertOkApprox(mei2kSim.Q, 1732000 / kdMei, 1e-14);
            assertOkApprox(mei2kSim.Delta_0, Math.sqrt(1.0e-11 / 1732000), 1e-14);
            assertOkApprox(mei2kSim.Delta_eff, Math.sqrt(1.0e-11 / keffMeiSim), 1e-14);
            assert.equal(mei2kSim.kappa.value! < 0.25, true);
            assert.equal(mei2kSim.chiralRegime, 'metastable-chiral-pma');
            // Because Mei 2026 simulation swept thickness <= 256 nm (thickness_m === null), t/l_c must be 'na'
            assertNa(mei2kSim.t_over_l_c_0, 'Mei 2026 swept thickness_m === null');
            assertNa(mei2kSim.t_over_l_c, 'Mei 2026 swept thickness_m === null');

            // 4. Garland et al. (2025) 100 K stepped-flake Fe3GeTe2 MuMax3 preset
            const garland100Sim = evaluateMaterialsExplorerPreset(
                'fe3gete2-low-t-garland-2025-stepped-sim',
            );
            assert.equal(garland100Sim.valid, true);
            assert.equal(garland100Sim.completeness, 'complete-full');
            const kdGarland = 0.5 * MU_0 * 370000 * 370000;
            const keffGarland = 400000 - kdGarland;
            assertOkApprox(garland100Sim.K_d, kdGarland, 1e-14);
            assertOkApprox(garland100Sim.K_eff, keffGarland, 1e-14);
            assertOkApprox(garland100Sim.Delta_0, Math.sqrt(1.4e-11 / 400000), 1e-14);
            assertOkApprox(garland100Sim.Delta_eff, Math.sqrt(1.4e-11 / keffGarland), 1e-14);
            assert.equal(garland100Sim.chiralRegime, 'metastable-chiral-pma');
            assertNa(garland100Sim.t_over_l_c, 'Garland 2025 stepped 45 nm / 75 nm thickness_m === null');

            for (const out of [
                huang300Sim,
                lee300Exp,
                lee300Sim,
                lee2kExp,
                mei2kExp,
                mei2kSim,
                garland100Sim,
            ]) {
                assertNoNonFiniteAnywhere(out);
            }
        });
    });

    describe('3. Exact Bit-Level Parity With computeCoreStatics on Complete Parameter Sets', () => {
        it('matches computeCoreStatics identically across all 5 easy-axis and chiral regimes plus 3D prisms', () => {
            const completeCases = [
                { M_s: 8.0e5, A_ex: 1.3e-11, K_u1: 0, D: 0, alpha: 0.02, thickness_m: 3.0e-9 },
                { M_s: 1.0e6, A_ex: 1.2e-11, K_u1: 2.5e5, D: 1.8e-3, alpha: 0.05, thickness_m: 2.0e-9 },
                {
                    M_s: 5.0e5,
                    A_ex: 1.0e-11,
                    K_u1: 0.5 * MU_0 * 5.0e5 * 5.0e5,
                    D: 0,
                    alpha: 0.01,
                    thickness_m: 4.0e-9,
                },
                { M_s: 3.76e5, A_ex: 9.5e-13, K_u1: 1.46e6, D: 0, alpha: 0.02 },
                {
                    M_s: 5.8e5,
                    A_ex: 1.5e-11,
                    K_u1: 8.0e5,
                    D: -3.0e-3,
                    alpha: 0.3,
                    thickness_m: 0.4e-9,
                    theta_B_deg: 37,
                },
                {
                    M_s: 5.8e5,
                    A_ex: 1.5e-11,
                    K_u1: 8.0e5,
                    D: 4.0e-3,
                    alpha: 0.3,
                    thickness_m: 0.4e-9,
                },
                {
                    M_s: 7.5e5,
                    A_ex: 1.1e-11,
                    K_u1: 4.0e5,
                    D: 1.2e-3,
                    alpha: 0.015,
                    demagMode: 'aharoni-prism' as const,
                    dimensions: { Lx: 120e-9, Ly: 80e-9, Lz: 25e-9 },
                    theta_B_deg: 45,
                },
            ];

            for (const tc of completeCases) {
                const explorerOut = evaluateMaterialsExplorerParameters(tc);
                const coreOut = computeCoreStatics({
                    M_s: tc.M_s,
                    A_ex: tc.A_ex,
                    K_u1: tc.K_u1,
                    D: tc.D,
                    alpha: tc.alpha,
                    t: tc.thickness_m,
                    demagMode: tc.demagMode,
                    dimensions: tc.dimensions,
                    theta_B_deg: tc.theta_B_deg,
                });

                assert.equal(explorerOut.valid, true);
                assert.equal(coreOut.valid, true);
                assert.equal(explorerOut.completeness, 'complete-full');
                assert.equal(explorerOut.easyAxisRegime, coreOut.easyAxisRegime);
                assert.equal(explorerOut.chiralRegime, coreOut.chiralRegime);

                for (const key of SHARED_CORE_QUANTITY_KEYS) {
                    const eField = explorerOut[key];
                    const cField = coreOut[key];
                    assert.equal(
                        eField.status,
                        cField.status,
                        `Status mismatch at ${key}: explorer=${eField.status} vs core=${cField.status}`,
                    );
                    assert.equal(
                        eField.value,
                        cField.value,
                        `Value mismatch at ${key}: explorer=${eField.value} vs core=${cField.value}`,
                    );
                }
            }
        });
    });

    describe('4. Explicit K_eff <= 0 Handling & Regime Crossover Edge Cases', () => {
        it('handles K_u1 = 0, 0 < K_u1 < K_d, exact K_eff === 0, negative K_u1 < 0, and missing-A_ex K_eff <= 0 cleanly', () => {
            const weakPositiveKu = evaluateMaterialsExplorerParameters({
                M_s: 1.0e6,
                A_ex: 1.0e-11,
                K_u1: 2.5e5,
                D: 2.0e-3,
                alpha: 0.05,
                thickness_m: 10e-9,
            });
            assert.equal(weakPositiveKu.valid, true);
            assert.equal(weakPositiveKu.K_eff.value! < 0, true);
            assert.equal(weakPositiveKu.Q.value! > 0 && weakPositiveKu.Q.value! < 1, true);
            assert.equal(weakPositiveKu.easyAxisRegime, 'in-plane');
            assert.equal(weakPositiveKu.chiralRegime, 'in-plane');
            assertOkApprox(weakPositiveKu.Delta_0, Math.sqrt(1.0e-11 / 2.5e5), 1e-14);
            assert.equal(weakPositiveKu.R_sd.status, 'ok');
            assert.equal(weakPositiveKu.xi_DMI.status, 'ok');
            for (const pmaField of [
                weakPositiveKu.Delta_eff,
                weakPositiveKu.delta_DW,
                weakPositiveKu.sigma_0,
                weakPositiveKu.sigma_DW,
                weakPositiveKu.D_c,
                weakPositiveKu.kappa,
                weakPositiveKu.l_c_0,
                weakPositiveKu.l_c,
                weakPositiveKu.t_over_l_c_0,
                weakPositiveKu.t_over_l_c,
                weakPositiveKu.B_DMI,
                weakPositiveKu.B_W_DMI,
            ]) {
                assertNa(pmaField);
                assert.equal(pmaField.reason, IN_PLANE_PMA_NA_REASON);
            }
            assertNoNonFiniteAnywhere(weakPositiveKu);

            const msComp = 6.0e5;
            const kdComp = 0.5 * MU_0 * msComp * msComp;
            const compensated = evaluateMaterialsExplorerParameters({
                M_s: msComp,
                A_ex: 1.0e-11,
                K_u1: kdComp,
                D: 1.0e-3,
                alpha: 0.02,
            });
            assert.equal(compensated.valid, true);
            assert.equal(compensated.K_eff.status, 'ok');
            assert.equal(compensated.K_eff.value, 0);
            assert.equal(Object.is(compensated.K_eff.value, -0), false);
            assertOkApprox(compensated.Q, 1, 1e-15);
            assert.equal(compensated.easyAxisRegime, 'compensated');
            assert.equal(compensated.chiralRegime, 'in-plane');
            assertNa(compensated.Delta_eff);
            assert.equal(compensated.Delta_eff.reason, IN_PLANE_PMA_NA_REASON);
            assertOkApprox(compensated.B_sw, 0, 1e-15);
            assertNoNonFiniteAnywhere(compensated);

            const easyPlaneCryst = evaluateMaterialsExplorerParameters({
                M_s: 4.0e5,
                A_ex: 8.0e-12,
                K_u1: -3.0e5,
            });
            assert.equal(easyPlaneCryst.valid, true);
            assert.equal(easyPlaneCryst.Q.value! < 0, true);
            assert.equal(easyPlaneCryst.K_eff.value! < 0, true);
            assertNa(easyPlaneCryst.Delta_0);
            assertNa(easyPlaneCryst.R_sd);
            assertNa(easyPlaneCryst.Delta_eff);
            assertNoNonFiniteAnywhere(easyPlaneCryst);

            const partialInPlane = evaluateMaterialsExplorerParameters({
                M_s: 8.0e5,
                A_ex: null,
                K_u1: 1.0e5,
            });
            assert.equal(partialInPlane.valid, true);
            assert.equal(partialInPlane.completeness, 'partial');
            assert.equal(partialInPlane.K_eff.value! < 0, true);
            assert.equal(partialInPlane.easyAxisRegime, 'in-plane');
            assert.equal(partialInPlane.chiralRegime, 'in-plane');
            assertNa(partialInPlane.l_ex);
            assertNa(partialInPlane.Delta_0);
            assertNa(partialInPlane.Delta_eff);
            assert.equal(partialInPlane.Delta_eff.reason, IN_PLANE_PMA_NA_REASON);
            assertNoNonFiniteAnywhere(partialInPlane);

            const prismFlipped = evaluateMaterialsExplorerParameters({
                M_s: 1.0e6,
                A_ex: 1.0e-11,
                K_u1: 2.5e5,
                demagMode: 'aharoni-prism',
                dimensions: { Lx: 50e-9, Ly: 50e-9, Lz: 50e-9 },
            });
            assert.equal(prismFlipped.easyAxisRegime, 'perpendicular');
            assertOkApprox(prismFlipped.K_eff, 2.5e5, 1e-13);
            assertOkApprox(prismFlipped.Delta_eff, Math.sqrt(1.0e-11 / 2.5e5), 1e-13);
        });
    });

    describe('5. Missing-Fields Matrix & Zero-Silent-Fallback Proofs', () => {
        it('returns na (never 0 or default GammaLL) for every unmeasured combination', () => {
            // 1. Completely empty object {}
            const empty = evaluateMaterialsExplorerParameters({});
            assert.equal(empty.valid, true);
            assert.equal(empty.completeness, 'empty');
            assert.equal(empty.presentParameters.length, 0);
            assert.equal(empty.missingParameters.length, 8);
            assert.equal(empty.easyAxisRegime, 'unknown');
            assert.equal(empty.chiralRegime, 'unknown');
            for (const key of SHARED_CORE_QUANTITY_KEYS) {
                assertNa(empty[key], `empty.${key}`);
            }
            assertNa(empty.gammaLL, 'empty.gammaLL');
            assertNa(empty.D_ex_T_m2, 'empty.D_ex_T_m2');
            assertNoNonFiniteAnywhere(empty);

            // 2. Contrast explicit Ku1 = 0, D = 0 (muMAG SP#4) vs omitted Ku1 = null, D = null (Vansteenkiste 2014 SP#4)
            const sp4Explicit = evaluateMaterialsExplorerPreset('permalloy-300k-mumag-sp4');
            const sp4Omitted = evaluateMaterialsExplorerPreset('permalloy-300k-vansteenkiste-2014-sp4');
            assert.equal(sp4Explicit.completeness, 'complete-full');
            assert.equal(sp4Explicit.K_eff.status, 'ok');
            assert.equal(sp4Explicit.Q.value, 0);
            assertOkApprox(sp4Explicit.D_abs, 0, 1e-15);
            assertOkApprox(sp4Explicit.B_D, 0, 1e-15);
            assertNa(sp4Omitted.K_eff, 'sp4Omitted.K_eff');
            assertNa(sp4Omitted.Q, 'sp4Omitted.Q');
            assertNa(sp4Omitted.D_abs, 'sp4Omitted.D_abs');
            assert.equal(sp4Omitted.easyAxisRegime, 'unknown');

            // 3. Ku1-only partial preset (Zhang 2022 9.5 nm nanosheet: Ms = null, Aex = null)
            const nanosheet = evaluateMaterialsExplorerPreset('fe3gate2-300k-zhang-2022-nanosheet-9p5nm');
            assert.equal(nanosheet.valid, true);
            assert.equal(nanosheet.completeness, 'partial');
            assert.deepEqual(nanosheet.presentParameters, ['K_u1']);
            for (const key of SHARED_CORE_QUANTITY_KEYS) {
                assertNa(nanosheet[key], `nanosheet.${key}`);
            }

            // 4. K_u1 + A_ex present without M_s: bare Delta_0, delta_w_bare, sigma_0_bare, t_c are 'ok'
            const noMs = evaluateMaterialsExplorerParameters({
                M_s: null,
                A_ex: 4.0e-12,
                K_u1: 1.0e6,
            });
            assertOkApprox(noMs.Delta_0, 2.0e-9, 1e-15);
            assertOkApprox(noMs.sigma_0_bare, 4 * Math.sqrt(4.0e-12 * 1.0e6), 1e-15);
            assertNa(noMs.l_c_bare);
            assertNa(noMs.R_sd);
            assertNa(noMs.K_d);
            assertNa(noMs.K_eff);
            assertNa(noMs.Delta_eff);

            // 5. A_ex + D present without M_s and K_u1 (Zhang 2024 300 K L-TEM)
            const zhang2024 = evaluateMaterialsExplorerPreset('fe3gate2-300k-zhang-2024-ltem');
            assertOkApprox(zhang2024.D_abs, 0.00051, 1e-15);
            assertOkApprox(zhang2024.xi_DMI, (2 * 7.0e-13) / 0.00051, 1e-14);
            assertOkApprox(zhang2024.L_D, (4 * Math.PI * 7.0e-13) / 0.00051, 1e-14);
            assertOkApprox(zhang2024.Q_sp, 0.00051 / (2 * 7.0e-13), 1e-14);
            assertNa(zhang2024.B_D);
            assertNa(zhang2024.D_c);
            assertNa(zhang2024.kappa);

            // 6. Contrast D === null (unmeasured) vs explicit D === 0 on identical PMA core
            const corePma = { M_s: 3.76e5, A_ex: 9.5e-13, K_u1: 1.46e6 };
            const dUnmeasured = evaluateMaterialsExplorerParameters({ ...corePma, D: null });
            const dExplicitZero = evaluateMaterialsExplorerParameters({ ...corePma, D: 0 });
            assert.equal(dUnmeasured.completeness, 'complete-core');
            assert.equal(dUnmeasured.chiralRegime, 'unknown');
            assertNa(dUnmeasured.D_abs);
            assertNa(dUnmeasured.kappa);
            assertNa(dUnmeasured.sigma_DW);
            assertNa(dUnmeasured.l_c);
            assertNa(dUnmeasured.B_DMI);
            assertNa(dUnmeasured.B_D);

            assert.equal(dExplicitZero.chiralRegime, 'achiral-pma');
            assertOkApprox(dExplicitZero.D_abs, 0, 1e-15);
            assertOkApprox(dExplicitZero.kappa, 0, 1e-15);
            assertOkApprox(dExplicitZero.sigma_DW, dExplicitZero.sigma_0.value!, 1e-15);
            assertOkApprox(dExplicitZero.l_c, dExplicitZero.l_c_0.value!, 1e-15);
            assertOkApprox(dExplicitZero.B_DMI, 0, 1e-15);
            assertOkApprox(dExplicitZero.B_D, 0, 1e-15);

            // 7. Contrast alpha === null vs explicit alpha === 0 and g_factor === null vs g_factor > 0
            const alphaUnmeasured = evaluateMaterialsExplorerParameters({
                ...corePma,
                D: 5.0e-4,
                alpha: null,
                g_factor: null,
            });
            assertNa(alphaUnmeasured.B_W_0);
            assertNa(alphaUnmeasured.B_W_DMI);
            assertNa(alphaUnmeasured.gammaLL);

            const alphaZeroWithG = evaluateMaterialsExplorerParameters({
                ...corePma,
                D: 5.0e-4,
                alpha: 0,
                g_factor: 2.021971,
            });
            assertOkApprox(alphaZeroWithG.B_W_0, 0, 1e-15);
            assertOkApprox(alphaZeroWithG.B_W_DMI, 0, 1e-15);
            assertOkApprox(alphaZeroWithG.gammaLL, (2.021971 * MU_BOHR) / HBAR, 1e-14);
        });
    });

    describe('6. Fail-Fast Boundary Validation, Malformed Runtime Inputs & IEEE-754 Guards', () => {
        it('rejects out-of-domain, invalid enum, null/malformed objects, and overflowing inputs cleanly', () => {
            const invalidInputs: Array<Parameters<typeof evaluateMaterialsExplorerParameters>[0]> = [
                null as unknown as Parameters<typeof evaluateMaterialsExplorerParameters>[0],
                undefined as unknown as Parameters<typeof evaluateMaterialsExplorerParameters>[0],
                [] as unknown as Parameters<typeof evaluateMaterialsExplorerParameters>[0],
                { M_s: 0 },
                { M_s: -5e5 },
                { M_s: Number.NaN },
                { M_s: Number.POSITIVE_INFINITY },
                { A_ex: 0 },
                { A_ex: -1e-12 },
                { A_ex: Number.NaN },
                { K_u1: Number.NaN },
                { K_u1: Number.NEGATIVE_INFINITY },
                { K_s: Number.NaN },
                { D: Number.POSITIVE_INFINITY },
                { D_type: 'invalid-dmi' as unknown as MaterialsExplorerDmiType },
                { D_sign_convention: 'bad-sign' as unknown as MaterialsExplorerDmiSignConvention },
                { D_s: Number.NaN },
                { alpha: -1e-4 },
                { alpha: Number.NaN },
                { g_factor: 0 },
                { g_factor: -2 },
                { g_factor: Number.NaN },
                { thickness_m: 0 },
                { thickness_m: -1e-9 },
                { temperature_K: -1 },
                { temperature_K: Number.NaN },
                { theta_B_deg: Number.NaN },
                { demagMode: 'aharoni-prism', dimensions: { Lx: 0, Ly: 10e-9, Lz: 5e-9 } },
                { M_s: 1e200, A_ex: 1e-11, K_u1: 0 },
            ];

            for (const bad of invalidInputs) {
                const res = evaluateMaterialsExplorerParameters(bad);
                assert.equal(res.valid, false);
                assert.equal(res.easyAxisRegime, 'invalid');
                assert.equal(res.chiralRegime, 'invalid');
                assert.equal(res.K_d.status, 'invalid');
                assertNoNonFiniteAnywhere(res);
            }

            // Malformed preset objects and unknown IDs must fail fast without throwing or returning empty valid: true
            assert.equal(
                evaluateMaterialsExplorerPreset('unknown-id' as unknown as MaterialsExplorerPresetId).valid,
                false,
            );
            assert.equal(
                evaluateMaterialsExplorerPreset({} as unknown as MaterialsExplorerPreset).valid,
                false,
            );
            assert.equal(
                evaluateMaterialsExplorerPreset({ id: 'x', regimeId: 'y', params: null } as unknown as MaterialsExplorerPreset).valid,
                false,
            );

            assert.throws(
                () => getMaterialsExplorerPreset('unknown-id' as unknown as MaterialsExplorerPresetId),
                RangeError,
            );
            assert.throws(
                () => getMaterialsExplorerRegime('unknown-regime' as unknown as MaterialsExplorerRegimeId),
                RangeError,
            );
            assert.throws(
                () => getMaterialsExplorerPresetsByRegime('unknown-regime' as unknown as MaterialsExplorerRegimeId),
                RangeError,
            );

            // Null / undefined / malformed promoter boundaries never throw TypeError
            assert.equal(
                resolvePresetCoreStaticInput(null as unknown as MaterialsExplorerPreset).ok,
                false,
            );
            assert.equal(
                resolvePresetCoreStaticInput(undefined as unknown as MaterialsExplorerPreset).ok,
                false,
            );
            assert.equal(
                resolvePresetCoreStaticInput({ id: 'x', regimeId: 'y', params: null } as unknown as MaterialsExplorerPreset).ok,
                false,
            );
            assert.equal(
                resolvePresetMx3MaterialInput(null as unknown as MaterialsExplorerPreset).ok,
                false,
            );
            assert.equal(
                resolvePresetMx3MaterialInput(undefined as unknown as MaterialsExplorerPreset).ok,
                false,
            );

            // Negative-zero (-0) input normalization across evaluator and both promoters
            const negZeroOut = evaluateMaterialsExplorerParameters({
                M_s: 5.0e5,
                A_ex: 1.0e-11,
                K_u1: -0,
                D: -0,
                alpha: -0,
                temperature_K: -0,
            });
            assert.equal(negZeroOut.valid, true);
            assertNoNonFiniteAnywhere(negZeroOut);

            const negZeroCore = resolvePresetCoreStaticInput({
                M_s: 5.0e5,
                A_ex: 1.0e-11,
                K_u1: -0,
                D: -0,
                alpha: -0,
                theta_B_deg: -0,
            });
            assert.equal(negZeroCore.ok, true);
            if (negZeroCore.ok) {
                assertNoNonFiniteAnywhere(negZeroCore.input);
            }

            const negZeroMx3 = resolvePresetMx3MaterialInput({
                M_s: 5.0e5,
                A_ex: 1.0e-11,
                K_u1: -0,
                D: -0,
                alpha: 0.01,
                g_factor: 2.0,
            });
            assert.equal(negZeroMx3.ok, true);
            if (negZeroMx3.ok) {
                assertNoNonFiniteAnywhere(negZeroMx3.material);
            }

            // Subnormal corner where 2*A_ex/M_s underflows to 0 while A_ex/(mu_0*M_s^2) > 0
            const subnormalCorner = {
                M_s: 100,
                A_ex: Number.MIN_VALUE,
                K_u1: 0,
                D: 0,
                alpha: 0,
            };
            const coreSub = computeCoreStatics(subnormalCorner);
            const expSub = evaluateMaterialsExplorerParameters(subnormalCorner);
            assert.equal(expSub.valid, coreSub.valid);
            assert.equal(expSub.l_ex.value, coreSub.l_ex.value);
            assertNa(expSub.D_ex_T_m2, 'subnormal D_ex_T_m2 underflow guard');
            assertNoNonFiniteAnywhere(expSub);
        });
    });

    describe('7. Strict CoreStaticInput & Mx3 Material Promotion, Diagnostics & Dynamics Integration', () => {
        it('blocks partial presets, unmeasured optional fields, invalid D_type, alpha <= 0, and missing D_type in .mx3 promotion', () => {
            // 0. muMAG SP#4 promotes cleanly with zero assumeZero* or fallbackGammaMode flags because D = 0, K_u1 = 0, alpha, and g_factor are all explicit
            const sp4CoreReady = resolvePresetCoreStaticInput('permalloy-300k-mumag-sp4');
            assert.equal(sp4CoreReady.ok, true);
            if (sp4CoreReady.ok) {
                assert.deepEqual(sp4CoreReady.assumedZeroFields, []);
                assert.equal(sp4CoreReady.input.D_ind, 0);
                assert.equal(sp4CoreReady.input.D_bulk, 0);
            }
            const sp4Mx3Ready = resolvePresetMx3MaterialInput('permalloy-300k-mumag-sp4');
            assert.equal(sp4Mx3Ready.ok, true);
            if (sp4Mx3Ready.ok) {
                assert.deepEqual(sp4Mx3Ready.assumedDefaults, []);
                assert.equal(sp4Mx3Ready.material.D_ind, 0);
                assert.equal(sp4Mx3Ready.material.D_bulk, 0);
            }

            // 1. Partial YIG presets fail fast without overrides
            const changBlocked = resolvePresetCoreStaticInput('yig-300k-chang-2014-sputtered');
            assert.equal(changBlocked.ok, false);
            if (!changBlocked.ok) {
                assert.deepEqual(changBlocked.missingRequiredFields, ['A_ex', 'K_u1']);
                assert.deepEqual(changBlocked.unmeasuredOptionalFields, ['D']);
            }

            const changUnlocked = resolvePresetCoreStaticInput('yig-300k-chang-2014-sputtered', {
                overrides: { A_ex: 3.65e-12, K_u1: 0, D: 0 },
            });
            assert.equal(changUnlocked.ok, true);
            if (changUnlocked.ok) {
                assert.deepEqual(changUnlocked.assumedZeroFields, []);
                assert.equal(computeCoreStatics(changUnlocked.input).valid, true);
            }

            // 2. Invalid D_type fails fast in both promoters
            assert.equal(
                resolvePresetCoreStaticInput('pt-co-300k-sampaio-2013', {
                    overrides: { D_type: 'bad-type' as unknown as MaterialsExplorerDmiType },
                }).ok,
                false,
            );
            assert.equal(
                resolvePresetMx3MaterialInput('pt-co-300k-sampaio-2013', {
                    overrides: { D_type: 'bad-type' as unknown as MaterialsExplorerDmiType },
                    fallbackGammaMode: 'mumax3',
                }).ok,
                false,
            );

            // 3. Non-zero D without D_type is blocked in resolvePresetMx3MaterialInput (never silently dropped!)
            const missingDType = resolvePresetMx3MaterialInput('pt-co-300k-metaxas-2007-0p6nm', {
                overrides: { D: 0.002 },
            });
            assert.equal(missingDType.ok, false);
            if (!missingDType.ok) {
                assert.deepEqual(missingDType.missingFields, ['D_type']);
            }

            // 4. Unmeasured alpha (Leon-Brito 2016) or alpha = 0 is strictly blocked in .mx3 promotion
            const lbBlockedAlpha = resolvePresetMx3MaterialInput(
                'fe3gete2-low-t-leon-brito-2016-bulk-5k',
                {
                    assumeZeroForUnmeasuredDmi: true,
                    fallbackGammaMode: 'mumax3',
                },
            );
            assert.equal(lbBlockedAlpha.ok, false);
            if (!lbBlockedAlpha.ok) {
                assert.deepEqual(lbBlockedAlpha.missingFields, ['alpha']);
            }
            assert.equal(
                resolvePresetMx3MaterialInput('fe3gete2-low-t-leon-brito-2016-bulk-5k', {
                    assumeZeroForUnmeasuredDmi: true,
                    fallbackGammaMode: 'mumax3',
                    overrides: { alpha: 0 },
                }).ok,
                false,
            );

            // 5. Unmeasured g_factor (Sampaio 2013) is blocked unless fallbackGammaMode or overrides.gamma is explicit
            const sampaioBlockedG = resolvePresetMx3MaterialInput('pt-co-300k-sampaio-2013');
            assert.equal(sampaioBlockedG.ok, false);
            if (!sampaioBlockedG.ok) {
                assert.deepEqual(sampaioBlockedG.missingFields, ['g_factor']);
            }
            const sampaioWithFallbackG = resolvePresetMx3MaterialInput('pt-co-300k-sampaio-2013', {
                fallbackGammaMode: 'mumax3',
            });
            assert.equal(sampaioWithFallbackG.ok, true);
            if (sampaioWithFallbackG.ok) {
                assert.deepEqual(sampaioWithFallbackG.assumedDefaults, ['gamma=mumax3']);
                assert.equal(sampaioWithFallbackG.material.D_ind, 0.004);
                assert.equal(sampaioWithFallbackG.material.D_bulk, 0);
            }

            // 6. Magnitude-only DMI (Zhang 2024 300 K L-TEM) surfaces an explicit chirality-sign warning
            const zhangMagOnly = resolvePresetMx3MaterialInput('fe3gate2-300k-zhang-2024-ltem', {
                overrides: { M_s: 1.89e5, K_u1: 3.225e5, alpha: 0.1 },
                fallbackGammaMode: 'mumax3',
            });
            assert.equal(zhangMagOnly.ok, true);
            if (zhangMagOnly.ok) {
                assert.equal(zhangMagOnly.warnings.length, 1);
                assert.equal(zhangMagOnly.warnings[0]!.includes('magnitude-only'), true);
            }

            // 7. Signed negative interfacial DMI (Belmeguenai 2015) preserves negative D_ind without warnings
            const belReady = resolvePresetMx3MaterialInput('pt-co-300k-belmeguenai-2015-0p6nm', {
                overrides: { A_ex: 1.6e-11, alpha: 0.3 },
            });
            assert.equal(belReady.ok, true);
            if (belReady.ok) {
                assert.equal(belReady.material.D_ind, -0.00271);
                assert.equal(belReady.material.D_bulk, 0);
                assert.deepEqual(belReady.assumedDefaults, []);
                assert.deepEqual(belReady.warnings, []);
            }

            // 8. Non-plain-object options.overrides, non-boolean flags, and malformed overrides.gamma fail fast without TypeError
            for (const badOverrides of [null, [], 'invalid', 123, true]) {
                assert.equal(
                    resolvePresetCoreStaticInput('pt-co-300k-sampaio-2013', {
                        overrides: badOverrides as unknown as NonNullable<
                            Parameters<typeof resolvePresetCoreStaticInput>[1]
                        >['overrides'],
                    }).ok,
                    false,
                );
                assert.equal(
                    resolvePresetMx3MaterialInput('pt-co-300k-sampaio-2013', {
                        overrides: badOverrides as unknown as NonNullable<
                            Parameters<typeof resolvePresetMx3MaterialInput>[1]
                        >['overrides'],
                        fallbackGammaMode: 'mumax3',
                    }).ok,
                    false,
                );
            }
            assert.equal(
                resolvePresetCoreStaticInput('pt-co-300k-sampaio-2013', {
                    assumeZeroForUnmeasuredOptional: 'true' as unknown as boolean,
                }).ok,
                false,
            );
            assert.equal(
                resolvePresetMx3MaterialInput('pt-co-300k-sampaio-2013', {
                    assumeZeroForUnmeasuredDmi: 1 as unknown as boolean,
                    fallbackGammaMode: 'mumax3',
                }).ok,
                false,
            );
            assert.equal(
                resolvePresetMx3MaterialInput('pt-co-300k-sampaio-2013', {
                    overrides: {
                        gamma: null as unknown as NonNullable<
                            NonNullable<
                                Parameters<typeof resolvePresetMx3MaterialInput>[1]
                            >['overrides']
                        >['gamma'],
                    },
                }).ok,
                false,
            );
        });

        it('verifies all 12 complete-core recommendedMeshes pass mesh diagnostics, Guided Mesh Advisor, .mx3 codegen, and analyzeMx3Diagnostics according to mesh provenance', () => {
            const completeCorePresets = MATERIALS_EXPLORER_PRESET_LIST.filter(
                (p) => p.recommendedMesh !== null,
            );
            assert.equal(completeCorePresets.length, 12);

            const calcRecommendedCount = completeCorePresets.filter(
                (p) => p.recommendedMesh!.provenance === 'calculator-recommended',
            ).length;
            const paperReportedCount = completeCorePresets.filter(
                (p) => p.recommendedMesh!.provenance === 'paper-reported',
            ).length;
            assert.equal(calcRecommendedCount, 11);
            assert.equal(paperReportedCount, 1);

            for (const preset of completeCorePresets) {
                const meshSpec = preset.recommendedMesh!;
                const corePromoted = resolvePresetCoreStaticInput(preset, {
                    assumeZeroForUnmeasuredOptional: true,
                });
                assert.equal(corePromoted.ok, true, `${preset.id} CoreStaticInput promotion`);
                if (!corePromoted.ok) continue;

                const meshDiag = computeMeshDiagnostics({
                    Nx: meshSpec.Nx,
                    Ny: meshSpec.Ny,
                    Nz: meshSpec.Nz,
                    dx: meshSpec.dx,
                    dy: meshSpec.dy,
                    dz: meshSpec.dz,
                    statics: corePromoted.input,
                });

                assert.equal(meshDiag.valid, true, `${preset.id} mesh valid`);
                assert.equal(
                    meshDiag.resolutionGrade,
                    'pass',
                    `${preset.id} expected resolutionGrade 'pass', got '${meshDiag.resolutionGrade}'`,
                );
                assert.equal(meshDiag.cufft.allSmooth, true, `${preset.id} 7-smooth`);

                const advisor = computeGuidedMeshAdvisor({
                    Nx: meshSpec.Nx,
                    Ny: meshSpec.Ny,
                    Nz: meshSpec.Nz,
                    dx: meshSpec.dx,
                    dy: meshSpec.dy,
                    dz: meshSpec.dz,
                    statics: corePromoted.input,
                    baselineMesh: meshDiag,
                });
                assert.equal(advisor.valid, true, `${preset.id} advisor valid`);

                const mx3Promoted = resolvePresetMx3MaterialInput(preset, {
                    assumeZeroForUnmeasuredDmi: true,
                    fallbackGammaMode: 'mumax3',
                    overrides:
                        preset.params.alpha === null ? { alpha: 0.02 } : undefined,
                });
                assert.equal(mx3Promoted.ok, true, `${preset.id} Mx3 material promotion`);
                if (!mx3Promoted.ok) continue;

                const mx3 = generateMx3Script({
                    grid: {
                        Nx: meshSpec.Nx,
                        Ny: meshSpec.Ny,
                        Nz: meshSpec.Nz,
                        dx: meshSpec.dx,
                        dy: meshSpec.dy,
                        dz: meshSpec.dz,
                    },
                    material: mx3Promoted.material,
                });
                assert.equal(mx3.valid, true, `${preset.id} .mx3 codegen valid`);
                assert.equal(mx3.warnings.length, 0, `${preset.id} codegen warnings`);

                const report = analyzeMx3Diagnostics(mx3.script);
                assert.equal(
                    report.counts.error,
                    0,
                    `${preset.id} .mx3 diagnostic errors: ${report.diagnostics.map((d) => d.message).join('; ')}`,
                );

                if (meshSpec.provenance === 'calculator-recommended') {
                    assert.equal(
                        meshDiag.warnings.length,
                        0,
                        `${preset.id} unexpected mesh warnings: ${meshDiag.warnings.join('; ')}`,
                    );
                    assert.equal(
                        advisor.triggered,
                        false,
                        `${preset.id} advisor unexpectedly triggered: ${advisor.triggerReasons.join('; ')}`,
                    );
                    assert.equal(
                        report.counts.warning,
                        0,
                        `${preset.id} .mx3 diagnostic warnings: ${report.diagnostics.map((d) => d.message).join('; ')}`,
                    );
                } else {
                    // Verbatim paper-reported mesh (Huang et al. 2026: 300 x 300 x 15 at 4 nm cubic cells):
                    // passes max(dx,dy,dz)/Delta_eff = 0.487 < 0.50 ('pass') with 0 errors, while surfacing
                    // the 27.9 deg > 20 deg neighbor-angle advisory on unscaled printed constants.
                    assert.equal(preset.id, 'fe3gate2-300k-huang-2026-synapse-sim');
                    assert.equal(meshDiag.cellResolutionRatio.value! < 0.5, true);
                    assert.equal(meshDiag.dtheta_max_deg.value! > 20, true);
                    assert.equal(advisor.triggered, true);
                    assert.equal(report.counts.warning, 1);
                    assert.equal(report.diagnostics[0]?.code, 'MX3_UNDERSAMPLED_DOMAIN_WALL');
                }
            }
        });

        it('integrates cleanly with computeDynamics across measured-g FMR presets and explicit fallbackGammaMode presets', () => {
            // 1. Chang et al. (2014) OOP vs IP FMR on 22.3 nm YIG (with explicit A_ex & K_u1 = 0 assumptions)
            const changOopMat = resolvePresetMx3MaterialInput('yig-300k-chang-2014-sputtered', {
                assumeZeroForUnmeasuredDmi: true,
                overrides: { A_ex: 3.6519e-12, K_u1: 0 },
            });
            const changIpMat = resolvePresetMx3MaterialInput('yig-300k-chang-2014-sputtered-ip', {
                assumeZeroForUnmeasuredDmi: true,
                overrides: { A_ex: 3.6519e-12, K_u1: 0 },
            });
            assert.equal(changOopMat.ok && changIpMat.ok, true);
            if (changOopMat.ok && changIpMat.ok) {
                assert.deepEqual(changOopMat.assumedDefaults, ['D=0']);
                const dynOop = computeDynamics({
                    ...changOopMat.material,
                    B_ext: 0.5,
                    geometry: 'OOP',
                });
                const dynIp = computeDynamics({
                    ...changIpMat.material,
                    B_ext: 0.3,
                    geometry: 'IP',
                });
                assert.equal(dynOop.valid, true);
                assert.equal(dynIp.valid, true);
                assertOkApprox(
                    dynOop.gammaLL,
                    (2.021971 * MU_BOHR) / HBAR,
                    1e-14,
                    'Chang OOP gammaLL from g_factor',
                );
                assertOkApprox(
                    dynIp.gammaLL,
                    (2.012683 * MU_BOHR) / HBAR,
                    1e-14,
                    'Chang IP gammaLL from g_factor',
                );
            }

            // 2. Sampaio et al. (2013) with explicit fallbackGammaMode ('mumax3' vs 'codata')
            const sampaioMumax = resolvePresetMx3MaterialInput('pt-co-300k-sampaio-2013', {
                fallbackGammaMode: 'mumax3',
            });
            const sampaioCodata = resolvePresetMx3MaterialInput('pt-co-300k-sampaio-2013', {
                fallbackGammaMode: 'codata',
            });
            assert.equal(sampaioMumax.ok && sampaioCodata.ok, true);
            if (sampaioMumax.ok && sampaioCodata.ok) {
                const dynM = computeDynamics({ ...sampaioMumax.material, B_ext: 0.2 });
                const dynC = computeDynamics({ ...sampaioCodata.material, B_ext: 0.2 });
                assertOkApprox(dynM.gammaLL, GAMMA_LL_MUMAX3, 1e-15);
                assertOkApprox(dynC.gammaLL, GAMMA_LL_CODATA, 1e-15);
            }
        });
    });

    describe('8. Cross-Module Crystallographic Magnetometry Consistency (Fe3GaTe2)', () => {
        it('reproduces G. Zhang et al. (2022) 300 K and 3 K Ms and Lee et al. (2025) 2 K Ms via experiment.ts', () => {
            const vUcZhang2022_A3 = (Math.sqrt(3) / 2) * 3.986 * 3.986 * 16.229;

            const zhang300k = convertExperimentalMagnetization({
                formula: 'Fe3GaTe2',
                n_mag: 3,
                Z_fu: 2,
                V_uc_A3: vUcZhang2022_A3,
                M_mass_emu_g: 40.11,
            });
            assert.equal(zhang300k.valid, true);
            assertApprox(zhang300k.rho_xrd_g_cm3.value, 7.32405, 1e-5, 'Fe3GaTe2 XRD density');
            assertApprox(
                zhang300k.M_s_A_m.value,
                MATERIALS_EXPLORER_PRESETS['fe3gate2-300k-zhang-2022-bulk'].params.M_s!,
                1e-6,
                'Zhang 2022 300 K Ms',
            );
            assertApprox(zhang300k.mu_per_mag_atom_bohr.value, 1.1789, 1e-3, 'Zhang 2022 300 K mu/Fe');

            const zhang3k = convertExperimentalMagnetization({
                formula: 'Fe3GaTe2',
                n_mag: 3,
                Z_fu: 2,
                V_uc_A3: vUcZhang2022_A3,
                M_mass_emu_g: 57.18,
            });
            assert.equal(zhang3k.valid, true);
            assertApprox(
                zhang3k.M_s_A_m.value,
                MATERIALS_EXPLORER_PRESETS['fe3gate2-2k-zhang-2022-bulk-3k'].params.M_s!,
                1e-6,
                'Zhang 2022 3 K Ms',
            );
            assertApprox(zhang3k.mu_per_mag_atom_bohr.value, 1.6806, 1e-3, 'Zhang 2022 3 K mu/Fe');

            const lee2k = convertExperimentalMagnetization({
                formula: 'Fe2.99GaTe2',
                n_mag: 2.99,
                Z_fu: 2,
                V_uc_A3: 232.12,
                mu_atom_bohr: 1.97,
            });
            assert.equal(lee2k.valid, true);
            assertApprox(
                lee2k.M_s_A_m.value,
                MATERIALS_EXPLORER_PRESETS['fe3gate2-2k-lee-2025-bulk-exp'].params.M_s!,
                1e-4,
                'Lee 2025 2 K Ms',
            );
        });
    });

    describe('9. Round 4 Adversarial Boundary & Promoter Parity Regressions', () => {
        it('rejects malformed overrides.gamma (including { mode: mumax3, g: NaN }) and defensively clones/normalizes gammaConfig', () => {
            const badGammaConfigs: GammaConfig[] = [
                { mode: 'mumax3', g: Number.NaN },
                { mode: 'codata', g: Number.NaN },
                { mode: 'mumax3', g: Number.POSITIVE_INFINITY },
                { mode: 'codata', g: Number.NEGATIVE_INFINITY },
                { mode: 'mumax3', g: 0 },
                { mode: 'mumax3', g: -0 },
                { mode: 'codata', g: -2 },
                { mode: 'mumax3', g: 1e308 },
                { mode: 'g-factor' },
                { mode: 'g-factor', g: Number.NaN },
                { mode: 'g-factor', g: 0 },
                { mode: 'g-factor', g: -0 },
                { mode: 'g-factor', g: -2.1 },
                { mode: 'g-factor', g: 1e308 },
                { mode: 'invalid-mode' as unknown as GammaConfig['mode'] },
                {} as unknown as GammaConfig,
            ];

            for (const badGamma of badGammaConfigs) {
                const res = resolvePresetMx3MaterialInput('pt-co-300k-sampaio-2013', {
                    overrides: { gamma: badGamma },
                });
                assert.equal(
                    res.ok,
                    false,
                    `Expected overrides.gamma=${JSON.stringify(badGamma)} to fail fast`,
                );
            }

            // Valid g alongside mode: 'mumax3' or 'codata' normalizes cleanly without leaking g or extra properties
            const callerMumaxWithStaleG = {
                mode: 'mumax3' as const,
                g: 2.1,
                staleUiField: Number.NaN,
            } as unknown as GammaConfig;
            const cleanMumax = resolvePresetMx3MaterialInput('pt-co-300k-sampaio-2013', {
                overrides: { gamma: callerMumaxWithStaleG },
            });
            assert.equal(cleanMumax.ok, true);
            if (cleanMumax.ok) {
                assert.notEqual(cleanMumax.material.gamma, callerMumaxWithStaleG);
                assert.deepEqual(cleanMumax.material.gamma, { mode: 'mumax3' });
                assert.equal('g' in cleanMumax.material.gamma!, false);
                assert.equal('staleUiField' in cleanMumax.material.gamma!, false);
                assertNoNonFiniteAnywhere(cleanMumax.material);
            }

            // Defensive cloning & post-call mutation isolation for mode: 'g-factor'
            const callerGFactor = {
                mode: 'g-factor' as const,
                g: 2.15,
                extraPoison: Number.NaN,
            } as unknown as GammaConfig & { extraPoison: number };
            const cleanGFactor = resolvePresetMx3MaterialInput('pt-co-300k-sampaio-2013', {
                overrides: { gamma: callerGFactor },
            });
            assert.equal(cleanGFactor.ok, true);
            if (cleanGFactor.ok) {
                assert.notEqual(cleanGFactor.material.gamma, callerGFactor);
                assert.deepEqual(cleanGFactor.material.gamma, { mode: 'g-factor', g: 2.15 });
                assert.equal('extraPoison' in cleanGFactor.material.gamma!, false);
                // Mutate caller's object after promotion and verify promoted material is isolated
                callerGFactor.g = Number.NaN;
                (callerGFactor as { mode: string }).mode = 'corrupted';
                assert.deepEqual(cleanGFactor.material.gamma, { mode: 'g-factor', g: 2.15 });
                assertNoNonFiniteAnywhere(cleanGFactor.material);
            }
        });

        it('rejects contradictory D < 0 with D_sign_convention === magnitude-only while preserving explicit negative overrides.D', () => {
            const contradictoryPartial: MaterialsExplorerParameters = {
                D: -0.001,
                D_type: 'interfacial',
                D_sign_convention: 'magnitude-only',
            };
            const contradictoryComplete: MaterialsExplorerParameters = {
                M_s: 5.0e5,
                A_ex: 1.0e-11,
                K_u1: 8.0e5,
                D: -0.001,
                D_type: 'interfacial',
                D_sign_convention: 'magnitude-only',
                alpha: 0.1,
                g_factor: 2.0,
            };

            const evalPartial = evaluateMaterialsExplorerParameters(contradictoryPartial);
            const evalComplete = evaluateMaterialsExplorerParameters(contradictoryComplete);
            assert.equal(evalPartial.valid, false);
            assert.equal(evalComplete.valid, false);
            assert.equal(evalPartial.D_abs.reason?.includes('magnitude-only'), true);
            assertNoNonFiniteAnywhere(evalPartial);
            assertNoNonFiniteAnywhere(evalComplete);

            const coreRejected = resolvePresetCoreStaticInput(contradictoryComplete);
            const mx3Rejected = resolvePresetMx3MaterialInput(contradictoryComplete);
            assert.equal(coreRejected.ok, false);
            assert.equal(mx3Rejected.ok, false);
            if (!coreRejected.ok) {
                assert.equal(coreRejected.error.includes('magnitude-only'), true);
            }
            if (!mx3Rejected.ok) {
                assert.equal(mx3Rejected.error.includes('magnitude-only'), true);
            }

            // Boundary D === 0 and D === -0 with 'magnitude-only' remain valid
            for (const zeroD of [0, -0]) {
                const evalZero = evaluateMaterialsExplorerParameters({
                    ...contradictoryComplete,
                    D: zeroD,
                });
                assert.equal(evalZero.valid, true);
                assertNoNonFiniteAnywhere(evalZero);
            }

            // Explicit negative overrides.D on magnitude-only preset ('fe3gate2-300k-zhang-2024-ltem')
            // succeeds cleanly with 0 warnings in both promoters
            const zhangSignedCore = resolvePresetCoreStaticInput('fe3gate2-300k-zhang-2024-ltem', {
                overrides: {
                    M_s: 1.89e5,
                    K_u1: 3.225e5,
                    alpha: 0.1,
                    D: -0.00051,
                },
            });
            assert.equal(zhangSignedCore.ok, true);
            if (zhangSignedCore.ok) {
                assert.equal(zhangSignedCore.input.D_ind, -0.00051);
                assert.equal(zhangSignedCore.input.D_bulk, 0);
                assert.deepEqual(zhangSignedCore.warnings, []);
                assertNoNonFiniteAnywhere(zhangSignedCore.input);
            }

            const zhangSignedMx3 = resolvePresetMx3MaterialInput('fe3gate2-300k-zhang-2024-ltem', {
                overrides: {
                    M_s: 1.89e5,
                    K_u1: 3.225e5,
                    alpha: 0.1,
                    D: -0.00051,
                },
                fallbackGammaMode: 'mumax3',
            });
            assert.equal(zhangSignedMx3.ok, true);
            if (zhangSignedMx3.ok) {
                assert.equal(zhangSignedMx3.material.D_ind, -0.00051);
                assert.equal(zhangSignedMx3.material.D_bulk, 0);
                assert.deepEqual(zhangSignedMx3.warnings, []);
                assertNoNonFiniteAnywhere(zhangSignedMx3.material);
            }
        });

        it('rejects corrupted auxiliary MaterialsExplorerParameters fields consistently across evaluator and both promoters', () => {
            const validBase: MaterialsExplorerParameters = {
                M_s: 8.0e5,
                A_ex: 1.3e-11,
                K_u1: 0,
                D: 0,
                alpha: 0.02,
                g_factor: 2.0,
                thickness_m: 3.0e-9,
                temperature_K: 300,
            };

            const corruptedCases: ReadonlyArray<{
                label: string;
                patch: Partial<MaterialsExplorerParameters>;
            }> = [
                { label: 'K_s: NaN', patch: { K_s: Number.NaN } },
                { label: 'K_s: -Infinity', patch: { K_s: Number.NEGATIVE_INFINITY } },
                { label: 'D_s: Infinity', patch: { D_s: Number.POSITIVE_INFINITY } },
                { label: 'D_s: NaN', patch: { D_s: Number.NaN } },
                { label: 'temperature_K: -5', patch: { temperature_K: -5 } },
                { label: 'temperature_K: NaN', patch: { temperature_K: Number.NaN } },
                { label: 'thickness_m: -1', patch: { thickness_m: -1 } },
                { label: 'thickness_m: 0', patch: { thickness_m: 0 } },
                { label: 'thickness_m: NaN', patch: { thickness_m: Number.NaN } },
                { label: 'g_factor: -2', patch: { g_factor: -2 } },
                { label: 'g_factor: 0', patch: { g_factor: 0 } },
                { label: 'g_factor: NaN', patch: { g_factor: Number.NaN } },
                { label: 'g_factor: 1e308 (gammaLL overflow)', patch: { g_factor: 1e308 } },
                { label: 'theta_B_deg: NaN', patch: { theta_B_deg: Number.NaN } },
                { label: 'theta_B_deg: null', patch: { theta_B_deg: null as unknown as number } },
                { label: 'demagMode: invalid', patch: { demagMode: 'bad-mode' as unknown as DemagMode } },
                { label: 'demagMode: null', patch: { demagMode: null as unknown as DemagMode } },
                { label: 'aharoni-prism without dimensions', patch: { demagMode: 'aharoni-prism' } },
                {
                    label: 'dimensions with Lx <= 0',
                    patch: {
                        demagMode: 'aharoni-prism',
                        dimensions: { Lx: -10e-9, Ly: 10e-9, Lz: 5e-9 },
                    },
                },
            ];

            for (const { label, patch } of corruptedCases) {
                const candidate: MaterialsExplorerParameters = { ...validBase, ...patch };
                const evalRes = evaluateMaterialsExplorerParameters(candidate);
                const coreRes = resolvePresetCoreStaticInput(candidate);
                const mx3Res = resolvePresetMx3MaterialInput(candidate, {
                    fallbackGammaMode: 'mumax3',
                });
                assert.equal(evalRes.valid, false, `Evaluator must reject ${label}`);
                assert.equal(coreRes.ok, false, `resolvePresetCoreStaticInput must reject ${label}`);
                assert.equal(mx3Res.ok, false, `resolvePresetMx3MaterialInput must reject ${label}`);
            }

            // Explicit overrides.gamma replaces rawParams.g_factor in resolvePresetMx3MaterialInput
            const overriddenGamma = resolvePresetMx3MaterialInput(
                { ...validBase, g_factor: -2 },
                { overrides: { gamma: { mode: 'mumax3' } } },
            );
            assert.equal(overriddenGamma.ok, true);
        });

        it('rejects extreme IEEE-754 overflow/underflow tuples (M_s = 1e200, M_s = 1e-200, etc.) in both promoters', () => {
            const extremeTuples: ReadonlyArray<{
                label: string;
                params: MaterialsExplorerParameters;
            }> = [
                {
                    label: 'M_s = 1e200 (mu_0 * M_s^2 overflow)',
                    params: {
                        M_s: 1e200,
                        A_ex: 1.3e-11,
                        K_u1: 0,
                        D: 0,
                        alpha: 0.02,
                        g_factor: 2.0,
                    },
                },
                {
                    label: 'M_s = 1e-200 (mu_0 * M_s^2 underflow)',
                    params: {
                        M_s: 1e-200,
                        A_ex: 1.3e-11,
                        K_u1: 0,
                        D: 0,
                        alpha: 0.02,
                        g_factor: 2.0,
                    },
                },
                {
                    label: 'D = 1e200 (B_D overflow)',
                    params: {
                        M_s: 5.0e5,
                        A_ex: 1.0e-11,
                        K_u1: 8.0e5,
                        D: 1e200,
                        D_type: 'interfacial',
                        alpha: 0.05,
                        g_factor: 2.0,
                    },
                },
                {
                    label: 'thickness_m = 1e305 on PMA (t / l_c_0 overflow)',
                    params: {
                        M_s: 5.0e5,
                        A_ex: 1.0e-11,
                        K_u1: 8.0e5,
                        D: 0,
                        alpha: 0.05,
                        g_factor: 2.0,
                        thickness_m: 1e305,
                    },
                },
            ];

            for (const { label, params } of extremeTuples) {
                assert.equal(
                    evaluateMaterialsExplorerParameters(params).valid,
                    false,
                    `Evaluator must reject ${label}`,
                );
                assert.equal(
                    resolvePresetCoreStaticInput(params).ok,
                    false,
                    `resolvePresetCoreStaticInput must reject ${label}`,
                );
                assert.equal(
                    resolvePresetMx3MaterialInput(params).ok,
                    false,
                    `resolvePresetMx3MaterialInput must reject ${label}`,
                );
            }

            // Standalone thin-film K_eff overflow hidden under cube aharoni-prism (dN = 0)
            // plus B_ext-independent intrinsic dynamic overflows (D_sw_meV_A2 and mu_DW)
            // must be rejected by resolvePresetMx3MaterialInput because material strips geometry
            // and claims to be dynamics-ready.
            const mx3OnlyOverflowTuples: ReadonlyArray<{
                label: string;
                params: MaterialsExplorerParameters;
            }> = [
                {
                    label: 'cube prism hiding thin-film K_eff = K_u1 - K_d overflow',
                    params: {
                        M_s: 9e156,
                        A_ex: 1e300,
                        K_u1: -1.5e308,
                        D: 0,
                        alpha: 0.1,
                        g_factor: 2.0,
                        demagMode: 'aharoni-prism',
                        dimensions: { Lx: 50e-9, Ly: 50e-9, Lz: 50e-9 },
                    },
                },
                {
                    label: 'A_ex = 1e295, M_s = 1 (statics valid, intrinsic D_sw_meV_A2 overflow)',
                    params: {
                        M_s: 1,
                        A_ex: 1e295,
                        K_u1: 0,
                        D: 0,
                        alpha: 0.02,
                        g_factor: 2.0,
                    },
                },
                {
                    label: 'A_ex = 1e300, M_s = 10 (statics valid, intrinsic D_sw rad*m^2/s overflow)',
                    params: {
                        M_s: 10,
                        A_ex: 1e300,
                        K_u1: 0,
                        D: 0,
                        alpha: 0.02,
                        g_factor: 2.0,
                    },
                },
                {
                    label: 'Delta_eff / alpha = 1e310 (intrinsic 1D domain-wall mobility mu_DW overflow)',
                    params: {
                        M_s: 1,
                        A_ex: 1e100,
                        K_u1: 1,
                        D: 0,
                        alpha: 1e-260,
                        g_factor: 2.0,
                    },
                },
            ];

            for (const { label, params } of mx3OnlyOverflowTuples) {
                assert.equal(
                    resolvePresetMx3MaterialInput(params).ok,
                    false,
                    `resolvePresetMx3MaterialInput must reject ${label}`,
                );
            }
        });

        it('rejects runtime null overrides, multi-override corrupted auxiliary fields, null-prototype objects, and geometryOptions material leaks', () => {
            // 1. Runtime null overrides on non-nullable override fields must never silently wipe
            //    measured preset parameters (even when assumeZero* flags are true) or misreport missing preset fields.
            const coreNullD = resolvePresetCoreStaticInput('pt-co-300k-sampaio-2013', {
                overrides: { D: null as unknown as number },
                assumeZeroForUnmeasuredOptional: true,
            });
            assert.equal(coreNullD.ok, false);
            if (!coreNullD.ok) {
                assert.deepEqual(coreNullD.missingRequiredFields, []);
                assert.deepEqual(coreNullD.unmeasuredOptionalFields, []);
            }

            const coreNullAlpha = resolvePresetCoreStaticInput('pt-co-300k-sampaio-2013', {
                overrides: { alpha: null as unknown as number },
                assumeZeroForUnmeasuredOptional: true,
            });
            assert.equal(coreNullAlpha.ok, false);

            const coreNullMs = resolvePresetCoreStaticInput('pt-co-300k-sampaio-2013', {
                overrides: { M_s: null as unknown as number },
            });
            assert.equal(coreNullMs.ok, false);
            if (!coreNullMs.ok) {
                assert.deepEqual(coreNullMs.missingRequiredFields, []);
            }

            const mx3NullD = resolvePresetMx3MaterialInput('pt-co-300k-sampaio-2013', {
                overrides: { D: null as unknown as number },
                assumeZeroForUnmeasuredDmi: true,
                fallbackGammaMode: 'mumax3',
            });
            assert.equal(mx3NullD.ok, false);
            if (!mx3NullD.ok) {
                assert.deepEqual(mx3NullD.missingFields, []);
            }

            const mx3NullDType = resolvePresetMx3MaterialInput('permalloy-300k-mumag-sp4', {
                overrides: { D_type: null as unknown as MaterialsExplorerDmiType },
                assumeZeroForUnmeasuredDmi: true,
            });
            assert.equal(mx3NullDType.ok, false);

            const mx3NanD = resolvePresetMx3MaterialInput({
                M_s: 8.0e5,
                A_ex: 1.3e-11,
                K_u1: 0,
                D: Number.NaN,
                D_type: null,
                alpha: 0.02,
                g_factor: 2.0,
            });
            assert.equal(mx3NanD.ok, false);
            if (!mx3NanD.ok) {
                assert.deepEqual(mx3NanD.missingFields, []);
            }

            // 2. Multi-override interactions: overriding one corrupted field while leaving a second
            //    corrupted auxiliary field untouched must still fail fast in both promoters.
            assert.equal(
                resolvePresetCoreStaticInput(
                    {
                        M_s: -1,
                        A_ex: 1.3e-11,
                        K_u1: 0,
                        D: 0,
                        alpha: 0.02,
                        K_s: Number.NaN,
                    },
                    { overrides: { M_s: 8.0e5 } },
                ).ok,
                false,
            );
            assert.equal(
                resolvePresetMx3MaterialInput(
                    {
                        M_s: -1,
                        A_ex: 1.3e-11,
                        K_u1: 0,
                        D: 0.002,
                        D_type: 'bad-dmi' as unknown as MaterialsExplorerDmiType,
                        alpha: 0.02,
                        g_factor: -2,
                        D_s: Number.POSITIVE_INFINITY,
                    },
                    {
                        overrides: {
                            M_s: 8.0e5,
                            D_type: 'interfacial',
                            gamma: { mode: 'mumax3' },
                        },
                    },
                ).ok,
                false,
            );

            // 3. Null-prototype objects (Object.create(null)) never throw uncaught TypeError
            const nullProtoPreset = Object.assign(Object.create(null), {
                params: null,
            }) as unknown as MaterialsExplorerPreset;
            const nullProtoDemag = Object.create(null) as unknown as DemagMode;

            assert.equal(evaluateMaterialsExplorerPreset(nullProtoPreset).valid, false);
            assert.equal(resolvePresetCoreStaticInput(nullProtoPreset).ok, false);
            assert.equal(resolvePresetMx3MaterialInput(nullProtoPreset).ok, false);
            assert.equal(
                evaluateMaterialsExplorerParameters({ demagMode: nullProtoDemag }).valid,
                false,
            );
            assert.equal(
                resolvePresetCoreStaticInput('permalloy-300k-mumag-sp4', {
                    overrides: { demagMode: nullProtoDemag },
                    assumeZeroForUnmeasuredOptional: true,
                }).ok,
                false,
            );
            assert.equal(
                resolvePresetMx3MaterialInput({
                    M_s: 8.0e5,
                    A_ex: 1.3e-11,
                    K_u1: 0,
                    D: 0,
                    alpha: 0.02,
                    g_factor: 2.0,
                    demagMode: nullProtoDemag,
                }).ok,
                false,
            );
            assert.throws(
                () =>
                    getMaterialsExplorerPreset(
                        Object.create(null) as unknown as MaterialsExplorerPresetId,
                    ),
                RangeError,
            );
            assert.throws(
                () =>
                    getMaterialsExplorerRegime(
                        Object.create(null) as unknown as MaterialsExplorerRegimeId,
                    ),
                RangeError,
            );

            // 4. Structurally wider geometryOptions must never overwrite preset material parameters
            const widerGeometryOpts: MaterialsExplorerParameters = {
                M_s: 9.0e5,
                K_u1: 5.0e5,
                theta_B_deg: 30,
            };
            const zhangPresetEval = evaluateMaterialsExplorerPreset(
                'fe3gate2-300k-zhang-2024-ltem',
                widerGeometryOpts,
            );
            assert.equal(zhangPresetEval.valid, true);
            assertNa(zhangPresetEval.K_d, 'preset M_s=null must not be overwritten by geometryOptions');
            assertNa(zhangPresetEval.K_eff, 'preset K_u1=null must not be overwritten by geometryOptions');
        });
    });

    describe('10. Independent Non-Circular CGS/SI Literature Conversions', () => {
        it('re-derives muMAG SP#4, Yin 2015, Metaxas 2007 (4 thicknesses), Belmeguenai 2015 (5 thicknesses), and Chang 2014 (OOP & IP) from raw published constants', () => {
            // 1. NIST muMAG Standard Problem #4:
            // Raw spec: Ms = 800 emu/cm^3, A = 1.3e-6 erg/cm, gamma_0 = 2.211e5 m/(A*s)
            const sp4 = MATERIALS_EXPLORER_PRESETS['permalloy-300k-mumag-sp4'].params;
            const gamma0Sp4 = 2.211e5; // [m/(A*s)] = mu_0 * gamma_LL
            const gDerivedSp4 = ((gamma0Sp4 / MU_0) * HBAR) / MU_BOHR;
            assert.equal(sp4.M_s, 800 * 1e3);
            assertApprox(sp4.A_ex, 1.3e-6 * 1e-5, 1e-15, 'SP#4 A_ex erg/cm -> J/m');
            assertApprox(sp4.g_factor, gDerivedSp4, 5e-7, 'SP#4 g_factor from gamma_0');

            // 2. Yin et al. (2015) PRB 92, 024427:
            // Raw FMR: mu_0 * M_eff = 0.905 T (under K_perp = 0) and gamma/(2*pi) = 31.4 GHz/T
            const yin = MATERIALS_EXPLORER_PRESETS['permalloy-300k-yin-2015-fmr'].params;
            const msDerivedYin = 0.905 / MU_0;
            const gDerivedYin = (31.4e9 * H_PLANCK) / MU_BOHR;
            assertApprox(yin.M_s, msDerivedYin, 5e-8, 'Yin 2015 Ms from mu_0*M_eff = 0.905 T');
            assertApprox(yin.g_factor, gDerivedYin, 5e-7, 'Yin 2015 g_factor from 31.4 GHz/T');

            // 3. Metaxas et al. (2007) PRL 99, 217208 Table I across all 4 thicknesses:
            // Raw published (t_Co, Ms, K_eff) -> K_u1 = K_eff + 0.5 * mu_0 * Ms^2,
            // and assumed gamma_CGS = 1.76e7 Oe^-1 s^-1 (= 1.76e11 rad/(s*T)) -> g_factor
            const gDerivedMetaxas = (1.76e7 * 1e4 * HBAR) / MU_BOHR;
            const metaxasRawTable: ReadonlyArray<{
                id: MaterialsExplorerPresetId;
                t_m: number;
                M_s: number;
                K_eff: number;
            }> = [
                { id: 'pt-co-300k-metaxas-2007-0p5nm', t_m: 0.5e-9, M_s: 0.91e6, K_eff: 0.32e6 },
                { id: 'pt-co-300k-metaxas-2007-0p6nm', t_m: 0.6e-9, M_s: 1.13e6, K_eff: 0.45e6 },
                { id: 'pt-co-300k-metaxas-2007-0p7nm', t_m: 0.7e-9, M_s: 1.20e6, K_eff: 0.32e6 },
                { id: 'pt-co-300k-metaxas-2007-0p8nm', t_m: 0.8e-9, M_s: 1.31e6, K_eff: 0.20e6 },
            ];
            for (const row of metaxasRawTable) {
                const p = MATERIALS_EXPLORER_PRESETS[row.id].params;
                assert.equal(p.thickness_m, row.t_m, `${row.id} thickness_m`);
                assert.equal(p.M_s, row.M_s, `${row.id} M_s`);
                const ku1Derived = row.K_eff + 0.5 * MU_0 * row.M_s * row.M_s;
                assertApprox(p.K_u1, ku1Derived, 1e-7, `${row.id} K_u1 reconstruction`);
                assertApprox(p.g_factor, gDerivedMetaxas, 5e-7, `${row.id} g_factor from 1.76e7 Oe^-1 s^-1`);
            }

            // 4. Belmeguenai et al. (2015) PRB 91, 180405(R) Table I across all 5 thicknesses:
            // Raw published (t_Co, mu_0*Ms [T], mu_0*H_Keff [T], D [J/m^2], D_s [J/m])
            const belmeguenaiRawTable: ReadonlyArray<{
                id: MaterialsExplorerPresetId;
                t_m: number;
                mu0Ms_T: number;
                mu0HKeff_T: number;
            }> = [
                { id: 'pt-co-300k-belmeguenai-2015-0p6nm', t_m: 0.6e-9, mu0Ms_T: 1.38, mu0HKeff_T: 1.03 },
                { id: 'pt-co-300k-belmeguenai-2015-0p8nm', t_m: 0.8e-9, mu0Ms_T: 1.48, mu0HKeff_T: 0.87 },
                { id: 'pt-co-300k-belmeguenai-2015-0p9nm', t_m: 0.9e-9, mu0Ms_T: 1.51, mu0HKeff_T: 0.68 },
                { id: 'pt-co-300k-belmeguenai-2015-0p95nm', t_m: 0.95e-9, mu0Ms_T: 1.68, mu0HKeff_T: 0.36 },
                { id: 'pt-co-300k-belmeguenai-2015-1p2nm', t_m: 1.2e-9, mu0Ms_T: 1.71, mu0HKeff_T: 0.11 },
            ];
            for (const row of belmeguenaiRawTable) {
                const p = MATERIALS_EXPLORER_PRESETS[row.id].params;
                assert.equal(p.thickness_m, row.t_m, `${row.id} thickness_m`);
                const msDerived = row.mu0Ms_T / MU_0;
                const ku1Derived = 0.5 * msDerived * (row.mu0HKeff_T + row.mu0Ms_T);
                assertApprox(p.M_s, msDerived, 1e-7, `${row.id} M_s from mu_0*Ms`);
                assertApprox(p.K_u1, ku1Derived, 1e-7, `${row.id} K_u1 from mu_0*H_Keff`);
                assert.notEqual(p.D, null);
                assert.notEqual(p.D_s, null);
                const dsResidual = Math.abs(p.D! * p.thickness_m! - p.D_s!);
                assert.equal(
                    dsResidual <= 0.015e-12,
                    true,
                    `${row.id}: |D * t - D_s| = ${dsResidual} J/m exceeds 0.015 pJ/m Table I rounding bound`,
                );
            }

            // 5. Chang et al. (2014) IEEE Magn. Lett. 5, 1-4 OOP & IP FMR on 22.3 nm sputtered YIG:
            // Raw Gaussian 4*pi*Ms = 1766 G (OOP), 1775 G (IP) via convertExperimentalMagnetization,
            // and |gamma|/(2*pi) = 2.83 MHz/Oe (OOP), 2.817 MHz/Oe (IP) (1 MHz/Oe = 1e10 Hz/T)
            const changCases: ReadonlyArray<{
                id: MaterialsExplorerPresetId;
                fourPiMs_G: number;
                gammaOver2Pi_MHz_Oe: number;
            }> = [
                {
                    id: 'yig-300k-chang-2014-sputtered',
                    fourPiMs_G: 1766,
                    gammaOver2Pi_MHz_Oe: 2.83,
                },
                {
                    id: 'yig-300k-chang-2014-sputtered-ip',
                    fourPiMs_G: 1775,
                    gammaOver2Pi_MHz_Oe: 2.817,
                },
            ];
            for (const row of changCases) {
                const p = MATERIALS_EXPLORER_PRESETS[row.id].params;
                const converted = convertExperimentalMagnetization({
                    fourPiMs_G: row.fourPiMs_G,
                });
                assert.equal(converted.valid, true, `${row.id} 4*pi*Ms conversion valid`);
                assertApprox(
                    p.M_s,
                    converted.M_s_A_m.value!,
                    1e-7,
                    `${row.id} M_s from 4*pi*Ms = ${row.fourPiMs_G} G`,
                );
                const gDerived = (row.gammaOver2Pi_MHz_Oe * 1e10 * H_PLANCK) / MU_BOHR;
                assertApprox(
                    p.g_factor,
                    gDerived,
                    5e-7,
                    `${row.id} g_factor from ${row.gammaOver2Pi_MHz_Oe} MHz/Oe`,
                );
            }
        });
    });

    describe('11. Cross-Module Stage 2 Skyrmion Variational Solver Integration', () => {
        it('converges single outward Neel skyrmion equilibria for Sampaio 2013 Pt/Co and Lee 2025 300 K Fe3GaTe2 presets', () => {
            // 1. Sampaio et al. (2013) Pt/Co(0.4 nm)/AlOx at extended-film D_ind = 3.0 mJ/m^2, B_z = 50 mT
            const sampaioPreset = getMaterialsExplorerPreset('pt-co-300k-sampaio-2013');
            const sampaioPromoted = resolvePresetMx3MaterialInput(sampaioPreset, {
                overrides: { D: 3.0e-3 },
                fallbackGammaMode: 'mumax3',
            });
            assert.equal(sampaioPromoted.ok, true);
            if (sampaioPromoted.ok) {
                const sampaioSk = solveSkyrmionVariational({
                    A: sampaioPromoted.material.A_ex,
                    K_u: sampaioPromoted.material.K_u1,
                    M_s: sampaioPromoted.material.M_s,
                    t: sampaioPreset.params.thickness_m!,
                    D_ind: sampaioPromoted.material.D_ind ?? 0,
                    D_bulk: sampaioPromoted.material.D_bulk ?? 0,
                    B_z: 0.05,
                    polarity: -1,
                    helicityMode: 'neel',
                });
                assert.equal(sampaioSk.status, 'single');
                assert.equal(sampaioSk.minima.length, 1);
                assert.notEqual(sampaioSk.primary, null);
                assert.equal(sampaioSk.primary!.gamma_h, 0);
                assert.equal(sampaioSk.primary!.isDegenerateHelicity, false);
                assert.equal(sampaioSk.primary!.energy.dmi < 0, true);
                assert.equal(
                    sampaioSk.primary!.R_Sk > 1e-9 && sampaioSk.primary!.R_Sk < 30e-9,
                    true,
                    `Unexpected Sampaio R_Sk = ${sampaioSk.primary!.R_Sk} m`,
                );
                assert.equal(sampaioSk.primary!.parsevalErrorF0 < 1e-10, true);
                assertNoNonFiniteAnywhere(sampaioSk);
            }

            // 2. Lee et al. (2025) 300 K Fe3GaTe2 Neel-skyrmion model at t = 50 nm, B_z = 80 mT, helicityMode = 'free'
            const leePromoted = resolvePresetMx3MaterialInput('fe3gate2-300k-lee-2025-neel-sim', {
                fallbackGammaMode: 'mumax3',
            });
            assert.equal(leePromoted.ok, true);
            if (leePromoted.ok) {
                const leeSk = solveSkyrmionVariational({
                    A: leePromoted.material.A_ex,
                    K_u: leePromoted.material.K_u1,
                    M_s: leePromoted.material.M_s,
                    t: 50e-9,
                    D_ind: leePromoted.material.D_ind ?? 0,
                    D_bulk: leePromoted.material.D_bulk ?? 0,
                    B_z: 0.08,
                    polarity: -1,
                    helicityMode: 'free',
                });
                assert.equal(leeSk.status, 'single');
                assert.equal(leeSk.minima.length, 1);
                assert.notEqual(leeSk.primary, null);
                // High-Q vdW Fe3GaTe2 interfacial DMI overcomes 50 nm volume-charge penalty -> pure outward Neel (gamma_h = 0)
                assert.equal(leeSk.primary!.gamma_h, 0);
                assert.equal(leeSk.primary!.isDegenerateHelicity, false);
                assert.equal(leeSk.primary!.energy.dmi < 0, true);
                assert.equal(
                    leeSk.primary!.R_Sk > 1e-9 && leeSk.primary!.R_Sk < 50e-9,
                    true,
                    `Unexpected Lee 2025 R_Sk = ${leeSk.primary!.R_Sk} m`,
                );
                assert.equal(leeSk.primary!.parsevalErrorF0 < 1e-10, true);
                assert.equal(leeSk.primary!.parsevalErrorF1 < 1e-10, true);
                // Cross-module diagnostic parity between evaluateMaterialsExplorerPreset and solveSkyrmionVariational
                const leeExplorer = evaluateMaterialsExplorerPreset('fe3gate2-300k-lee-2025-neel-sim');
                assert.notEqual(leeSk.diagnostics, null);
                assertApprox(leeSk.diagnostics!.Q, leeExplorer.Q.value!, 1e-14, 'Lee 2025 Q parity');
                assertApprox(
                    leeSk.diagnostics!.Delta_eff,
                    leeExplorer.Delta_eff.value!,
                    1e-14,
                    'Lee 2025 Delta_eff parity',
                );
                assertApprox(
                    leeSk.diagnostics!.D_c_1d,
                    leeExplorer.D_c.value!,
                    1e-14,
                    'Lee 2025 D_c parity',
                );
                assertApprox(
                    leeSk.diagnostics!.kappa_rohart,
                    leeExplorer.kappa.value!,
                    1e-14,
                    'Lee 2025 kappa parity',
                );
                assertNoNonFiniteAnywhere(leeSk);
            }

            // 3. Garland et al. (2025) 100 K Fe3GeTe2 stepped-flake model on 75 nm terrace:
            //    - At B_z = 50 mT: exhibits Buttner DMI-small + dipolar-large bistability ('bistable'),
            //      matching the coexisting compact Neel skyrmions and extended dipolar patch domains in cryo-LTEM.
            //    - At B_z = 120 mT: high Zeeman pressure collapses the dipolar branch, leaving a 'single' outward Neel skyrmion.
            const garlandPromoted = resolvePresetMx3MaterialInput(
                'fe3gete2-low-t-garland-2025-stepped-sim',
                { fallbackGammaMode: 'mumax3' },
            );
            assert.equal(garlandPromoted.ok, true);
            if (garlandPromoted.ok) {
                const garlandSk50mT = solveSkyrmionVariational({
                    A: garlandPromoted.material.A_ex,
                    K_u: garlandPromoted.material.K_u1,
                    M_s: garlandPromoted.material.M_s,
                    t: 75e-9,
                    D_ind: garlandPromoted.material.D_ind ?? 0,
                    D_bulk: garlandPromoted.material.D_bulk ?? 0,
                    B_z: 0.05,
                    polarity: -1,
                    helicityMode: 'free',
                });
                assert.equal(garlandSk50mT.status, 'bistable');
                assert.equal(garlandSk50mT.minima.length, 2);
                assert.equal(garlandSk50mT.minima[0]?.branchKind, 'dmi-small');
                assert.equal(garlandSk50mT.minima[1]?.branchKind, 'dipolar-large');
                assert.equal(garlandSk50mT.minima[0]?.gamma_h, 0);
                assert.equal(garlandSk50mT.minima[0]!.energy.dmi < 0, true);
                assertNoNonFiniteAnywhere(garlandSk50mT);

                const garlandSk120mT = solveSkyrmionVariational({
                    A: garlandPromoted.material.A_ex,
                    K_u: garlandPromoted.material.K_u1,
                    M_s: garlandPromoted.material.M_s,
                    t: 75e-9,
                    D_ind: garlandPromoted.material.D_ind ?? 0,
                    D_bulk: garlandPromoted.material.D_bulk ?? 0,
                    B_z: 0.12,
                    polarity: -1,
                    helicityMode: 'free',
                });
                assert.equal(garlandSk120mT.status, 'single');
                assert.notEqual(garlandSk120mT.primary, null);
                assert.equal(garlandSk120mT.primary!.gamma_h, 0);
                assert.equal(garlandSk120mT.primary!.isDegenerateHelicity, false);
                assert.equal(garlandSk120mT.primary!.energy.dmi < 0, true);
                const garlandExplorer = evaluateMaterialsExplorerPreset(
                    'fe3gete2-low-t-garland-2025-stepped-sim',
                );
                assertApprox(
                    garlandSk120mT.diagnostics!.Q,
                    garlandExplorer.Q.value!,
                    1e-14,
                    'Garland 2025 Q parity',
                );
                assertApprox(
                    garlandSk120mT.diagnostics!.Delta_eff,
                    garlandExplorer.Delta_eff.value!,
                    1e-14,
                    'Garland 2025 Delta_eff parity',
                );
                assertNoNonFiniteAnywhere(garlandSk120mT);
            }
        });
    });

    describe('12. Safe Partial-Fill Helper (buildPartialPresetPatch) & Mixed-State Protections', () => {
        it('preserves explicit 0 fields (K_u1 = 0, D = 0, temperature_K = 0), omits unmeasured null fields, maps D_type without opposite-symmetry collisions, and returns deep-frozen bilingual warnings', () => {
            // 1. Exhaustively validate across all 33 catalog presets
            for (const preset of MATERIALS_EXPLORER_PRESET_LIST) {
                const byId = buildPartialPresetPatch(preset.id);
                const byObj = buildPartialPresetPatch(preset);
                assert.deepEqual(byId, byObj);
                assert.equal(byId.ok, true, `${preset.id} partial patch ok`);
                if (!byId.ok) continue;

                assertDeepFrozen(byId, `patchResult(${preset.id})`);
                assertNoNonFiniteAnywhere(byId, `patchResult(${preset.id})`);
                assert.equal(byId.presetId, preset.id);
                assert.equal(byId.appliedFields.length + byId.unmeasuredFields.length, 10);
                // Because K_s is null on all 33 single-source presets, every preset produces isPartial === true
                assert.equal(byId.isPartial, true);
                assert.equal(byId.mixedStateWarning.clearSingleSourceBadge, true);
                assert.deepEqual(
                    byId.mixedStateWarning.highlightCarriedOverFields,
                    byId.unmeasuredFields,
                );
                assert.deepEqual(
                    byId.mixedStateWarning.highlightCarriedOverSolverFields,
                    byId.unmeasuredSolverFields,
                );
                assertBilingualText(byId.mixedStateWarning.headline, `${preset.id}.headline`);
                assertBilingualText(byId.mixedStateWarning.body, `${preset.id}.body`);
                if (byId.mixedStateWarning.chiralitySignNote !== null) {
                    assertBilingualText(
                        byId.mixedStateWarning.chiralitySignNote,
                        `${preset.id}.chiralitySignNote`,
                    );
                }

                // Every unmeasured field must be absent from patch keys
                for (const uKey of byId.unmeasuredFields) {
                    assert.equal(
                        Object.prototype.hasOwnProperty.call(byId.patch, uKey),
                        false,
                        `${preset.id}: unmeasured field '${uKey}' must NOT appear in patch`,
                    );
                }
            }

            // 2. Explicit 0 vs null on NIST muMAG SP#4: K_u1 = 0 and D = 0 MUST be in patch,
            //    whereas K_s = null, D_s = null, temperature_K = null MUST be omitted
            const sp4Patch = buildPartialPresetPatch('permalloy-300k-mumag-sp4');
            assert.equal(sp4Patch.ok, true);
            if (sp4Patch.ok) {
                assert.equal(sp4Patch.patch.K_u1, 0);
                assert.equal(sp4Patch.patch.D, 0);
                assert.equal(sp4Patch.patch.D_ind, 0);
                assert.equal(sp4Patch.patch.D_bulk, 0);
                assert.equal(sp4Patch.patch.D_type, 'none');
                assert.equal(sp4Patch.patch.D_sign_convention, 'none');
                assert.equal('K_s' in sp4Patch.patch, false);
                assert.equal('D_s' in sp4Patch.patch, false);
                assert.equal('temperature_K' in sp4Patch.patch, false);
                assert.deepEqual(sp4Patch.unmeasuredFields, ['K_s', 'D_s', 'temperature_K']);
                assert.deepEqual(sp4Patch.unmeasuredSolverFields, ['temperature_K']);
            }

            // 3. Explicit temperature_K = 0 on Sampaio 2013 & C. Zhang 2024 0 K DFT must be preserved as 0
            const sampaioPatch = buildPartialPresetPatch('pt-co-300k-sampaio-2013');
            const zhang0kPatch = buildPartialPresetPatch('fe3gate2-2k-zhang-2024-dft-0k');
            assert.equal(sampaioPatch.ok && zhang0kPatch.ok, true);
            if (sampaioPatch.ok && zhang0kPatch.ok) {
                assert.equal(sampaioPatch.patch.temperature_K, 0);
                assert.equal(sampaioPatch.appliedFields.includes('temperature_K'), true);
                assert.equal(zhang0kPatch.patch.temperature_K, 0);
                assert.equal(zhang0kPatch.patch.D_ind, -0.0005);
                assert.equal(zhang0kPatch.patch.D_bulk, 0);
            }

            // 4. Unmeasured D = null omits D, D_ind, D_bulk, D_type, D_sign_convention from patch
            const metaxasPatch = buildPartialPresetPatch('pt-co-300k-metaxas-2007-0p6nm');
            assert.equal(metaxasPatch.ok, true);
            if (metaxasPatch.ok) {
                for (const omittedKey of ['D', 'D_ind', 'D_bulk', 'D_type', 'D_sign_convention']) {
                    assert.equal(omittedKey in metaxasPatch.patch, false);
                }
                assert.equal(metaxasPatch.unmeasuredFields.includes('D'), true);
                assert.equal(metaxasPatch.unmeasuredSolverFields.includes('D'), true);
            }

            // 5. Symmetry-preserving D_ind vs D_bulk mapping prevents simultaneous D_ind + D_bulk collision
            //    when patching an interfacial preset over a prior bulk-DMI state (and vice versa)
            const bulkPatch = buildPartialPresetPatch({
                M_s: 3.84e5,
                A_ex: 8.78e-12,
                K_u1: 0,
                D: 1.58e-3,
                D_type: 'bulk',
                D_sign_convention: 'signed-chirality',
            });
            assert.equal(bulkPatch.ok, true);
            const huangPatch = buildPartialPresetPatch('fe3gate2-300k-huang-2026-synapse-sim');
            assert.equal(huangPatch.ok, true);
            if (bulkPatch.ok && huangPatch.ok) {
                assert.equal(bulkPatch.patch.D_ind, 0);
                assert.equal(bulkPatch.patch.D_bulk, 1.58e-3);
                assert.equal(bulkPatch.patch.D_type, 'bulk');

                const mergedOverBulk = { ...bulkPatch.patch, ...huangPatch.patch };
                assert.equal(mergedOverBulk.D_ind, 0.00107);
                assert.equal(mergedOverBulk.D_bulk, 0);
                assert.equal(mergedOverBulk.D_type, 'interfacial');
            }

            // 6. Magnitude-only DMI populates bilingual chiralitySignNote
            const zhangLtemPatch = buildPartialPresetPatch('fe3gate2-300k-zhang-2024-ltem');
            assert.equal(zhangLtemPatch.ok, true);
            if (zhangLtemPatch.ok) {
                assert.notEqual(zhangLtemPatch.mixedStateWarning.chiralitySignNote, null);
                assertBilingualText(
                    zhangLtemPatch.mixedStateWarning.chiralitySignNote,
                    'zhang2024.chiralitySignNote',
                );
            }

            // 7. Complete 10-field input sets isPartial = false and clearSingleSourceBadge = false,
            //    normalizes -0 to +0, and isolates output from post-call caller mutation
            const mutableCallerInput: MaterialsExplorerParameters = {
                M_s: 8.0e5,
                A_ex: 1.3e-11,
                K_u1: -0,
                K_s: -0,
                D: -0,
                D_type: 'none',
                D_sign_convention: 'none',
                D_s: -0,
                alpha: -0,
                g_factor: 2.0,
                thickness_m: 3.0e-9,
                temperature_K: -0,
            };
            const fullPatch = buildPartialPresetPatch(mutableCallerInput);
            mutableCallerInput.M_s = 123;
            mutableCallerInput.K_u1 = 999;
            assert.equal(fullPatch.ok, true);
            if (fullPatch.ok) {
                assert.equal(fullPatch.presetId, null);
                assert.equal(fullPatch.isPartial, false);
                assert.deepEqual(fullPatch.unmeasuredFields, []);
                assert.deepEqual(fullPatch.unmeasuredSolverFields, []);
                assert.equal(fullPatch.mixedStateWarning.clearSingleSourceBadge, false);
                assert.deepEqual(fullPatch.mixedStateWarning.highlightCarriedOverFields, []);
                assert.equal(fullPatch.patch.M_s, 8.0e5);
                assert.equal(fullPatch.patch.K_u1, 0);
                assertNoNonFiniteAnywhere(fullPatch);
                assertDeepFrozen(fullPatch);
                assert.throws(() => {
                    (fullPatch.patch as { M_s?: number }).M_s = 1;
                }, TypeError);
                assert.throws(() => {
                    (fullPatch.patch.gamma as { g?: number }).g = 9;
                }, TypeError);
                assert.throws(() => {
                    (fullPatch.mixedStateWarning.headline as { en: string }).en = 'mutated';
                }, TypeError);
            }

            // 8. Invalid and contradictory inputs fail fast with deep-frozen bilingual error payloads
            const invalidPatchInputs: Array<Parameters<typeof buildPartialPresetPatch>[0]> = [
                'unknown-preset-id' as unknown as MaterialsExplorerPresetId,
                null as unknown as MaterialsExplorerParameters,
                undefined as unknown as MaterialsExplorerParameters,
                [] as unknown as MaterialsExplorerParameters,
                { M_s: -1 },
                { M_s: 1e200 },
                { M_s: 1e-200 },
                { A_ex: 0 },
                { K_u1: Number.NaN },
                { D: 0.002 }, // missing D_type
                { D: 0.002, D_type: null },
                { D: 0.002, D_type: 'none' },
                { D: 0.002, D_type: 'interfacial', D_sign_convention: 'none' },
                { D: -0.002, D_type: 'interfacial', D_sign_convention: 'magnitude-only' },
                { alpha: -0.01 },
                { g_factor: 1e308 },
                { thickness_m: 0 },
                { temperature_K: -1 },
                { demagMode: 'aharoni-prism' },
            ];
            for (const bad of invalidPatchInputs) {
                const failed = buildPartialPresetPatch(bad);
                assert.equal(failed.ok, false);
                assertDeepFrozen(failed);
                if (!failed.ok) {
                    assertBilingualText(failed.errorBilingual, 'failed.errorBilingual');
                }
            }
        });
    });

    describe('13. Autonomous Deep Audit Part A Regressions (Plain-Object Guards, D_type: none & Deep Freeze)', () => {
        it('rejects non-plain built-in/class instances (Date, Map, Set, RegExp, custom class) across all 5 entry points', () => {
            class CustomInstance {
                M_s = 8.0e5;
            }
            const nonPlainObjects: readonly unknown[] = [
                new Date(),
                new Map(),
                new Set(),
                /dmi-regex/,
                new CustomInstance(),
            ];

            for (const inst of nonPlainObjects) {
                assert.equal(
                    evaluateMaterialsExplorerParameters(
                        inst as unknown as MaterialsExplorerParameters,
                    ).valid,
                    false,
                );
                assert.equal(
                    evaluateMaterialsExplorerPreset(inst as unknown as MaterialsExplorerPreset)
                        .valid,
                    false,
                );
                assert.equal(
                    evaluateMaterialsExplorerPreset(
                        'permalloy-300k-mumag-sp4',
                        inst as unknown as Parameters<typeof evaluateMaterialsExplorerPreset>[1],
                    ).valid,
                    false,
                );
                assert.equal(
                    buildPartialPresetPatch(inst as unknown as MaterialsExplorerParameters).ok,
                    false,
                );
                assert.equal(
                    resolvePresetCoreStaticInput(inst as unknown as MaterialsExplorerParameters).ok,
                    false,
                );
                assert.equal(
                    resolvePresetCoreStaticInput(
                        'permalloy-300k-mumag-sp4',
                        inst as unknown as Parameters<typeof resolvePresetCoreStaticInput>[1],
                    ).ok,
                    false,
                );
                assert.equal(
                    resolvePresetCoreStaticInput('permalloy-300k-mumag-sp4', {
                        overrides: inst as unknown as NonNullable<
                            Parameters<typeof resolvePresetCoreStaticInput>[1]
                        >['overrides'],
                    }).ok,
                    false,
                );
                assert.equal(
                    resolvePresetMx3MaterialInput(inst as unknown as MaterialsExplorerParameters)
                        .ok,
                    false,
                );
                assert.equal(
                    resolvePresetMx3MaterialInput(
                        'permalloy-300k-mumag-sp4',
                        inst as unknown as Parameters<typeof resolvePresetMx3MaterialInput>[1],
                    ).ok,
                    false,
                );
                assert.equal(
                    resolvePresetMx3MaterialInput('permalloy-300k-mumag-sp4', {
                        overrides: inst as unknown as NonNullable<
                            Parameters<typeof resolvePresetMx3MaterialInput>[1]
                        >['overrides'],
                    }).ok,
                    false,
                );
                assert.equal(
                    resolvePresetMx3MaterialInput('permalloy-300k-mumag-sp4', {
                        overrides: { gamma: inst as unknown as GammaConfig },
                    }).ok,
                    false,
                );
            }
        });

        it('prevents D_type: none misrouting into D_bulk, blocks non-zero D overrides on SP#4 without D_type, and deep-freezes promoter outputs', () => {
            // 1. Contradictory { D != 0, D_type: 'none' } or { D != 0, D_sign_convention: 'none' } is rejected everywhere
            for (const badNoneTuple of [
                {
                    M_s: 8.0e5,
                    A_ex: 1.3e-11,
                    K_u1: 0,
                    D: 0.002,
                    D_type: 'none' as const,
                    alpha: 0.02,
                    g_factor: 2.0,
                },
                {
                    M_s: 8.0e5,
                    A_ex: 1.3e-11,
                    K_u1: 0,
                    D: 0.002,
                    D_type: 'interfacial' as const,
                    D_sign_convention: 'none' as const,
                    alpha: 0.02,
                    g_factor: 2.0,
                },
            ]) {
                assert.equal(evaluateMaterialsExplorerParameters(badNoneTuple).valid, false);
                assert.equal(buildPartialPresetPatch(badNoneTuple).ok, false);
                assert.equal(resolvePresetCoreStaticInput(badNoneTuple).ok, false);
                assert.equal(resolvePresetMx3MaterialInput(badNoneTuple).ok, false);
            }

            // 2. Supplying non-zero overrides.D on SP#4 (whose preset D_type is 'none') MUST block
            //    .mx3 promotion with missingFields: ['D_type'] rather than silently emitting D_bulk!
            const sp4OverriddenDBlocked = resolvePresetMx3MaterialInput(
                'permalloy-300k-mumag-sp4',
                { overrides: { D: 0.002 } },
            );
            assert.equal(sp4OverriddenDBlocked.ok, false);
            assertDeepFrozen(sp4OverriddenDBlocked);
            if (!sp4OverriddenDBlocked.ok) {
                assert.deepEqual(sp4OverriddenDBlocked.missingFields, ['D_type']);
            }

            const sp4OverriddenDUnlocked = resolvePresetMx3MaterialInput(
                'permalloy-300k-mumag-sp4',
                {
                    overrides: {
                        D: 0.002,
                        D_type: 'interfacial',
                        anisU: [0, 0, 1],
                    },
                },
            );
            assert.equal(sp4OverriddenDUnlocked.ok, true);
            assertDeepFrozen(sp4OverriddenDUnlocked);
            if (sp4OverriddenDUnlocked.ok) {
                assert.equal(sp4OverriddenDUnlocked.material.D_ind, 0.002);
                assert.equal(sp4OverriddenDUnlocked.material.D_bulk, 0);
            }

            // 3. Clearing DMI via { D: 0, D_type: 'none' } on a chiral preset succeeds and deep-freezes nested fields
            const sampaioZeroedCore = resolvePresetCoreStaticInput('pt-co-300k-sampaio-2013', {
                overrides: {
                    D: 0,
                    D_type: 'none',
                    demagMode: 'aharoni-prism',
                    dimensions: { Lx: 80e-9, Ly: 80e-9, Lz: 0.4e-9 },
                },
            });
            assert.equal(sampaioZeroedCore.ok, true);
            assertDeepFrozen(sampaioZeroedCore);
            if (sampaioZeroedCore.ok) {
                assert.equal(sampaioZeroedCore.input.D_ind, 0);
                assert.equal(sampaioZeroedCore.input.D_bulk, 0);
            }

            const sampaioZeroedMx3 = resolvePresetMx3MaterialInput('pt-co-300k-sampaio-2013', {
                overrides: { D: 0, D_type: 'none' },
                fallbackGammaMode: 'mumax3',
            });
            assert.equal(sampaioZeroedMx3.ok, true);
            assertDeepFrozen(sampaioZeroedMx3);
            if (sampaioZeroedMx3.ok) {
                assert.equal(sampaioZeroedMx3.material.D_ind, 0);
                assert.equal(sampaioZeroedMx3.material.D_bulk, 0);
            }
        });

        it('clears stale D_sign_convention across sequential merges, blocks preset-ID spoofing & { id } wrappers, deep-freezes evaluator outputs, and tracks multi-hop currentState', () => {
            // 1. Stale D_sign_convention ('none' from SP#4 or 'magnitude-only' from Zhang 2024)
            //    must be reset to null when merging a non-zero D patch that omits D_sign_convention
            const sp4Init = buildPartialPresetPatch('permalloy-300k-mumag-sp4');
            const zhangInit = buildPartialPresetPatch('fe3gate2-300k-zhang-2024-ltem');
            const signedWithoutConvention = buildPartialPresetPatch({
                M_s: 5.8e5,
                A_ex: 1.5e-11,
                K_u1: 8.0e5,
                D: -0.002,
                D_type: 'interfacial',
                alpha: 0.1,
                g_factor: 2.0,
            });
            assert.equal(sp4Init.ok && zhangInit.ok && signedWithoutConvention.ok, true);
            if (sp4Init.ok && zhangInit.ok && signedWithoutConvention.ok) {
                assert.equal(
                    Object.prototype.hasOwnProperty.call(
                        signedWithoutConvention.patch,
                        'D_sign_convention',
                    ),
                    true,
                );
                assert.equal(signedWithoutConvention.patch.D_sign_convention, null);

                for (const basePatch of [sp4Init.patch, zhangInit.patch]) {
                    const merged = {
                        ...basePatch,
                        ...signedWithoutConvention.patch,
                    } as MaterialsExplorerParameters;
                    assert.equal(merged.D_sign_convention, null);
                    assert.equal(evaluateMaterialsExplorerParameters(merged).valid, true);
                    assert.equal(buildPartialPresetPatch(merged).ok, true);
                    assert.equal(resolvePresetCoreStaticInput(merged).ok, true);
                    assert.equal(resolvePresetMx3MaterialInput(merged).ok, true);
                }
            }

            // 2. Single-source preset-ID spoofing guard: mutating any cloned preset param clears presetId to null,
            //    whereas an exact structural clone retains its verified catalog presetId
            const sp4Canonical = MATERIALS_EXPLORER_PRESETS['permalloy-300k-mumag-sp4'];
            const exactClone: MaterialsExplorerPreset = {
                ...sp4Canonical,
                params: { ...sp4Canonical.params },
            };
            const exactClonePatch = buildPartialPresetPatch(exactClone);
            assert.equal(exactClonePatch.ok, true);
            if (exactClonePatch.ok) {
                assert.equal(exactClonePatch.presetId, 'permalloy-300k-mumag-sp4');
            }

            const forgedPreset: MaterialsExplorerPreset = {
                ...sp4Canonical,
                params: {
                    ...sp4Canonical.params,
                    M_s: 123456,
                    K_s: 0,
                    D_s: 0,
                    temperature_K: 300,
                },
            };
            const forgedPatch = buildPartialPresetPatch(forgedPreset, { currentState: {} });
            assert.equal(forgedPatch.ok, true);
            if (forgedPatch.ok) {
                assert.equal(forgedPatch.presetId, null);
                assert.equal(forgedPatch.mixedStateWarning.clearSingleSourceBadge, true);
            }

            // 3. Malformed preset / UI option wrappers ({ id }, { citation }, { provenance }) must fail fast,
            //    never silently succeeding as an empty MaterialsExplorerParameters {}
            for (const malformedWrapper of [
                { id: 'permalloy-300k-mumag-sp4' },
                { id: 'permalloy-300k-mumag-sp4', label: 'Dropdown Option' },
                { citation: sp4Canonical.citation },
                { provenance: sp4Canonical.provenance },
                { materialSystem: 'Permalloy' },
            ]) {
                assert.equal(
                    buildPartialPresetPatch(
                        malformedWrapper as unknown as MaterialsExplorerParameters,
                    ).ok,
                    false,
                );
                assert.equal(
                    resolvePresetCoreStaticInput(
                        malformedWrapper as unknown as MaterialsExplorerParameters,
                    ).ok,
                    false,
                );
                assert.equal(
                    resolvePresetMx3MaterialInput(
                        malformedWrapper as unknown as MaterialsExplorerParameters,
                    ).ok,
                    false,
                );
            }

            // 4. Deep-freeze integrity across evaluateMaterialsExplorerParameters and evaluateMaterialsExplorerPreset
            //    (prevents shared-QuantityResult aliasing mutation across valid, partial, empty, and invalid outputs)
            for (const evalSample of [
                evaluateMaterialsExplorerParameters({}),
                evaluateMaterialsExplorerParameters({ M_s: -1 }),
                evaluateMaterialsExplorerPreset('permalloy-300k-mumag-sp4'),
                evaluateMaterialsExplorerPreset('fe3gate2-300k-zhang-2022-nanosheet-9p5nm'),
                evaluateMaterialsExplorerPreset(
                    'unknown-id' as unknown as MaterialsExplorerPresetId,
                ),
            ]) {
                assertDeepFrozen(evalSample, 'evaluateMaterialsExplorerParameters output');
            }
            const partialOut = evaluateMaterialsExplorerPreset(
                'fe3gate2-300k-zhang-2022-nanosheet-9p5nm',
            );
            assert.throws(() => {
                (partialOut.K_d as { note?: string }).note = 'alias-mutation';
            }, TypeError);

            // 5. Multi-hop sequential partial-fill with currentState tracking:
            //    Empty {} -> Sampaio 2013 -> Belmeguenai 2015 0.6 nm -> Klingler 2015 LPE E1
            let state: PartialPresetCalculatorPatch = {};
            const hop0 = buildPartialPresetPatch('pt-co-300k-sampaio-2013', {
                currentState: state,
            });
            assert.equal(hop0.ok, true);
            if (hop0.ok) {
                // Loading a verified single-source catalog preset onto an empty form carries over 0 fields
                assert.equal(hop0.isPartial, true);
                assert.deepEqual(hop0.unmeasuredFields, ['K_s', 'D_s', 'g_factor']);
                assert.equal(hop0.mixedStateWarning.clearSingleSourceBadge, false);
                assert.deepEqual(hop0.mixedStateWarning.highlightCarriedOverFields, []);
                assert.deepEqual(hop0.mixedStateWarning.highlightCarriedOverSolverFields, []);
                assertBilingualText(hop0.mixedStateWarning.headline, 'hop0.headline');
                assertBilingualText(hop0.mixedStateWarning.body, 'hop0.body');
                state = { ...state, ...hop0.patch };
            }

            const hop1 = buildPartialPresetPatch('pt-co-300k-belmeguenai-2015-0p6nm', {
                currentState: state,
            });
            assert.equal(hop1.ok, true);
            if (hop1.ok) {
                // Belmeguenai 2015 leaves A_ex and alpha carried over from Sampaio 2013 (while K_s remains unset)
                assert.equal(hop1.mixedStateWarning.clearSingleSourceBadge, true);
                assert.deepEqual(hop1.mixedStateWarning.highlightCarriedOverFields, [
                    'A_ex',
                    'alpha',
                ]);
                assert.deepEqual(hop1.mixedStateWarning.highlightCarriedOverSolverFields, [
                    'A_ex',
                    'alpha',
                ]);
                state = { ...state, ...hop1.patch };
            }

            const hop2 = buildPartialPresetPatch('yig-300k-klingler-2015-lpe-e1', {
                currentState: state,
            });
            assert.equal(hop2.ok, true);
            if (hop2.ok) {
                // Klingler 2015 overwrites A_ex, M_s, thickness_m, temperature_K, while highlighting
                // K_u1, D, D_s, g_factor (from Belmeguenai) and alpha (from Sampaio), excluding unset K_s
                assert.equal(hop2.mixedStateWarning.clearSingleSourceBadge, true);
                assert.deepEqual(hop2.mixedStateWarning.highlightCarriedOverFields, [
                    'K_u1',
                    'D',
                    'D_s',
                    'alpha',
                    'g_factor',
                ]);
                assert.deepEqual(hop2.mixedStateWarning.highlightCarriedOverSolverFields, [
                    'K_u1',
                    'D',
                    'alpha',
                    'g_factor',
                ]);
            }

            // Alias detection in currentState (D_ind, t, gamma without D, thickness_m, g_factor)
            const aliasHop = buildPartialPresetPatch('fe3gate2-300k-zhang-2022-bulk', {
                currentState: { D_ind: 0.001, t: 10e-9, gamma: { mode: 'codata' } },
            });
            assert.equal(aliasHop.ok, true);
            if (aliasHop.ok) {
                assert.deepEqual(aliasHop.mixedStateWarning.highlightCarriedOverFields, [
                    'D',
                    'g_factor',
                    'thickness_m',
                ]);
            }

            // Malformed PartialPresetPatchOptions / single-field A_ex & D overflows / clean Chinese error copy
            for (const badOpt of [null, [], 'bad', new Date()]) {
                assert.equal(
                    buildPartialPresetPatch(
                        'permalloy-300k-mumag-sp4',
                        badOpt as unknown as PartialPresetPatchOptions,
                    ).ok,
                    false,
                );
                assert.equal(
                    buildPartialPresetPatch('permalloy-300k-mumag-sp4', {
                        currentState:
                            badOpt as unknown as PartialPresetPatchOptions['currentState'],
                    }).ok,
                    false,
                );
            }
            assert.equal(buildPartialPresetPatch({ A_ex: 1e308 }).ok, false);
            assert.equal(buildPartialPresetPatch({ D: 1e200, D_type: 'interfacial' }).ok, false);
            const overflowErr = buildPartialPresetPatch({ M_s: 1e200 });
            assert.equal(overflowErr.ok, false);
            if (!overflowErr.ok) {
                assert.equal(overflowErr.errorBilingual.zh.includes('overflowed'), false);
            }

            // 6. Referential stability of getMaterialsExplorerPresetsByRegime and rounded-prose numerical parity
            for (const rId of MATERIALS_EXPLORER_REGIME_IDS) {
                assert.equal(
                    getMaterialsExplorerPresetsByRegime(rId),
                    getMaterialsExplorerPresetsByRegime(rId),
                );
            }
            const meiEval = evaluateMaterialsExplorerPreset('fe3gate2-2k-mei-2026-sim');
            const meiLexStr = (meiEval.l_ex.value! * 1e9).toFixed(3);
            assert.equal(
                MATERIALS_EXPLORER_PRESETS['fe3gate2-2k-mei-2026-sim'].caveats[2]!.summary.en.includes(
                    `l_ex = ${meiLexStr} nm`,
                ),
                true,
            );
            const lbEval = evaluateMaterialsExplorerPreset('fe3gete2-low-t-leon-brito-2016-bulk-5k');
            const lbRatioStr = (0.28e-9 / lbEval.Delta_eff.value!).toFixed(3);
            assert.equal(
                MATERIALS_EXPLORER_PRESETS[
                    'fe3gete2-low-t-leon-brito-2016-bulk-5k'
                ].recommendedMesh!.rationale.en.includes(`${lbRatioStr} * Delta_eff`),
                true,
            );
            assert.equal(
                MATERIALS_EXPLORER_PRESETS[
                    'fe3gete2-low-t-garland-2025-stepped-sim'
                ].caveats.some((c) => c.summary.en.includes('4 K stochastic')),
                true,
            );
        });

        it('maintains exact curated featured-subset (6 complete datasets) vs full-catalog (33) parity and buildFeaturedPresetPatch equivalence', () => {
            assert.equal(TOTAL_MATERIALS_EXPLORER_PRESET_COUNT, 33);
            assert.equal(MATERIALS_EXPLORER_PRESET_LIST.length, TOTAL_MATERIALS_EXPLORER_PRESET_COUNT);
            assert.equal(FEATURED_MATERIALS_EXPLORER_PRESET_IDS.length, 6);
            assert.equal(FEATURED_MATERIALS_EXPLORER_PRESET_LIST.length, 6);

            // Every regime's featuredPresetIds matches FEATURED_MATERIALS_EXPLORER_PRESETS in order
            const regimeFeaturedFlat = MATERIALS_EXPLORER_REGIME_LIST.flatMap(
                (r) => r.featuredPresetIds,
            );
            assert.deepEqual(regimeFeaturedFlat, FEATURED_MATERIALS_EXPLORER_PRESET_IDS);

            const sampleCurrentState: NonNullable<PartialPresetPatchOptions['currentState']> = {
                M_s: 5.8e5,
                A_ex: 1.5e-11,
                K_u1: 8.0e5,
                D: 4.0e-3,
                D_ind: 4.0e-3,
                D_bulk: 0,
                alpha: 0.3,
                g_factor: 2.0,
                thickness_m: 0.4e-9,
                temperature_K: 300,
            };

            for (const fId of FEATURED_MATERIALS_EXPLORER_PRESET_IDS) {
                assert.equal(isFeaturedMaterialsExplorerPresetId(fId), true);
                const featObj = getFeaturedMaterialsExplorerPreset(fId);
                const fullObj = getMaterialsExplorerPreset(fId);
                assert.ok(featObj !== null);
                assert.strictEqual(featObj, fullObj);
                assert.strictEqual(FEATURED_MATERIALS_EXPLORER_PRESETS[fId], fullObj);
                assert.equal(featObj.tier, 'featured');

                // Curated Featured invariant: every Featured entry must be a complete, ready-to-use dataset
                assert.notEqual(featObj.params.M_s, null, `${fId} Featured M_s must be non-null`);
                assert.notEqual(featObj.params.A_ex, null, `${fId} Featured A_ex must be non-null`);
                assert.notEqual(featObj.params.K_u1, null, `${fId} Featured K_u1 must be non-null`);
                assert.notEqual(featObj.params.D, null, `${fId} Featured D must be non-null`);
                assert.notEqual(featObj.params.alpha, null, `${fId} Featured alpha must be non-null`);
                assert.notEqual(featObj.recommendedMesh, null, `${fId} Featured recommendedMesh must be non-null`);

                // Exact deep equivalence on both clean and multi-hop carried-over patch builds
                assert.deepEqual(
                    buildFeaturedPresetPatch(fId),
                    buildPartialPresetPatch(fId),
                    `Clean patch parity failed for ${fId}`,
                );
                assert.deepEqual(
                    buildFeaturedPresetPatch(featObj, { currentState: sampleCurrentState }),
                    buildPartialPresetPatch(fullObj, { currentState: sampleCurrentState }),
                    `Carried-over patch parity failed for ${fId}`,
                );
            }

            // Sparse partial experimental presets stay in the 33-preset Full Catalog (tier: 'extended-series'), not Featured
            for (const partialExpId of [
                'pt-co-300k-metaxas-2007-0p6nm',
                'pt-co-300k-belmeguenai-2015-0p6nm',
                'permalloy-300k-yin-2015-fmr',
                'fe3gate2-300k-zhang-2024-ltem',
                'fe3gate2-2k-mei-2026-bulk-exp',
                'fe3gete2-low-t-leon-brito-2016-bulk-5k',
                'yig-300k-chang-2014-sputtered',
                'yig-300k-klingler-2015-lpe-e1',
            ] as const) {
                assert.notEqual(getMaterialsExplorerPreset(partialExpId), null);
                assert.equal(getMaterialsExplorerPreset(partialExpId)?.tier, 'extended-series');
                assert.equal(isFeaturedMaterialsExplorerPresetId(partialExpId), false);
                assert.equal(getFeaturedMaterialsExplorerPreset(partialExpId), null);
            }
            assert.equal(
                buildFeaturedPresetPatch(
                    'pt-co-300k-metaxas-2007-0p6nm' as unknown as FeaturedMaterialsExplorerPresetId,
                ).ok,
                false,
            );
        });
    });
});
