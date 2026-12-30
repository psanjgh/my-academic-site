import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MU_0, MU_BOHR } from '../constants.ts';
import {
    ANGSTROM3_TO_M3,
    AVOGADRO_NA,
    EMU_CM3_TO_A_M,
    EMU_TO_A_M2,
    IUPAC_ATOMIC_WEIGHTS,
    IUPAC_ELEMENT_SYMBOLS,
    MOLAR_BOHR_MAGNETON_EMU_MOL,
    XRD_DENSITY_DISCREPANCY_THRESHOLD,
    convertExperimentalMagnetization,
    parseChemicalFormula,
} from '../experiment.ts';
import { computeUnitCellMagnetization } from '../multiscale.ts';
import type { QuantityResult } from '../types.ts';
import { convertMagnetization } from '../units.ts';

/**
 * Deeply walks any output object/array and asserts that no numeric leaf anywhere is
 * NaN, +Infinity, -Infinity, or negative zero (-0).
 */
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

/**
 * Asserts that a valid output object contains zero QuantityResult leaves with status === 'invalid'.
 */
function assertNoInvalidQuantities(value: unknown, path: string = 'root'): void {
    if (value === null || typeof value !== 'object') {
        return;
    }
    if (Array.isArray(value)) {
        value.forEach((item, idx) => assertNoInvalidQuantities(item, `${path}[${idx}]`));
        return;
    }
    const rec = value as Record<string, unknown>;
    if (
        'status' in rec &&
        'value' in rec &&
        (rec.status === 'ok' || rec.status === 'na' || rec.status === 'invalid')
    ) {
        assert.notEqual(
            rec.status,
            'invalid',
            `Unexpected status === 'invalid' at ${path} (${String(rec.reason ?? '')})`,
        );
        return;
    }
    for (const [k, v] of Object.entries(rec)) {
        assertNoInvalidQuantities(v, `${path}.${k}`);
    }
}

function assertApprox(
    actual: number | null,
    expected: number,
    relTol: number = 1e-12,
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
    relTol: number = 1e-12,
    label: string = 'quantity',
): void {
    assert.equal(
        res.status,
        'ok',
        `${label}: expected status 'ok', got '${res.status}' (${res.reason ?? ''})`,
    );
    assertApprox(res.value, expected, relTol, label);
}

describe('1. 118-Element IUPAC Atomic Weight Table & Chemical Formula Parser', () => {
    it('contains all 118 elements H..Og (Z = 1..118) with verified IUPAC conventional weights', () => {
        assert.equal(IUPAC_ELEMENT_SYMBOLS.length, 118);
        assert.equal(Object.keys(IUPAC_ATOMIC_WEIGHTS).length, 118);
        assert.equal(IUPAC_ELEMENT_SYMBOLS[0], 'H');
        assert.equal(IUPAC_ELEMENT_SYMBOLS[117], 'Og');
        assert.equal(AVOGADRO_NA, 6.02214076e23);
        assertApprox(
            MOLAR_BOHR_MAGNETON_EMU_MOL,
            6.02214076e23 * MU_BOHR * 1000,
            1e-15,
            'N_A * mu_B * 1000',
        );

        // Verify reference standard atomic weights [g/mol]
        assert.equal(IUPAC_ATOMIC_WEIGHTS.Cr, 51.9961);
        assert.equal(IUPAC_ATOMIC_WEIGHTS.Si, 28.085);
        assert.equal(IUPAC_ATOMIC_WEIGHTS.Te, 127.60);
        assert.equal(IUPAC_ATOMIC_WEIGHTS.Fe, 55.845);
        assert.equal(IUPAC_ATOMIC_WEIGHTS.Ge, 72.630);
        assert.equal(IUPAC_ATOMIC_WEIGHTS.Co, 58.933194);
        assert.equal(IUPAC_ATOMIC_WEIGHTS.B, 10.81);
        assert.equal(IUPAC_ATOMIC_WEIGHTS.Ni, 58.6934);
        assert.equal(IUPAC_ATOMIC_WEIGHTS.Pt, 195.084);
        assert.equal(IUPAC_ATOMIC_WEIGHTS.Mn, 54.938044);
        assert.equal(IUPAC_ATOMIC_WEIGHTS.Gd, 157.25);
        assert.equal(IUPAC_ATOMIC_WEIGHTS.O, 15.999);

        for (const sym of IUPAC_ELEMENT_SYMBOLS) {
            const w = IUPAC_ATOMIC_WEIGHTS[sym];
            assert.equal(typeof w === 'number' && Number.isFinite(w) && w > 0, true, `weight for ${sym}`);
            assert.equal(/^[A-Z][a-z]?$/.test(sym), true, `IUPAC symbol format for ${sym}`);
        }
        assertNoNonFiniteAnywhere(IUPAC_ATOMIC_WEIGHTS);
    });

    it('parses decimals, repeated symbols, nested parentheses/brackets, and manual W_m override', () => {
        // 1) Fe2.85GeTe2 (decimal off-stoichiometry)
        const fgt = parseChemicalFormula('Fe2.85GeTe2');
        assert.equal(fgt.valid, true);
        assertOkApprox(
            fgt.molarMass_g_mol,
            2.85 * 55.845 + 72.630 + 2 * 127.60,
            1e-14,
            'Fe2.85GeTe2 W_m',
        );
        assertOkApprox(fgt.totalAtomsPerFormulaUnit, 5.85, 1e-14, 'Fe2.85GeTe2 total atoms');
        assertOkApprox(fgt.totalMassPercent, 100, 1e-13, 'Fe2.85GeTe2 mass% sum');
        assertNoNonFiniteAnywhere(fgt);

        // 2) Co(FeB)2 (group multiplication)
        const cofeb = parseChemicalFormula('Co(FeB)2');
        assert.equal(cofeb.valid, true);
        assert.equal(cofeb.atomCounts['Co'], 1);
        assert.equal(cofeb.atomCounts['Fe'], 2);
        assert.equal(cofeb.atomCounts['B'], 2);
        assertOkApprox(
            cofeb.molarMass_g_mol,
            58.933194 + 2 * (55.845 + 10.81),
            1e-14,
            'Co(FeB)2 W_m',
        );
        assertOkApprox(cofeb.totalMassPercent, 100, 1e-13, 'Co(FeB)2 mass% sum');
        assertNoNonFiniteAnywhere(cofeb);

        // 3) Nested parentheses Ca3(Co(CN)6)2 and square brackets + repeated elements K4[Fe(CN)6] & CH3(CH2)4CH3
        const nested = parseChemicalFormula('Ca3(Co(CN)6)2');
        assert.equal(nested.valid, true);
        assert.deepEqual(nested.atomCounts, { Ca: 3, Co: 2, C: 12, N: 12 });
        assertOkApprox(
            nested.molarMass_g_mol,
            3 * 40.078 + 2 * (58.933194 + 6 * (12.011 + 14.007)),
            1e-14,
            'Ca3(Co(CN)6)2 W_m',
        );
        assertOkApprox(nested.totalMassPercent, 100, 1e-13, 'nested mass% sum');
        assertNoNonFiniteAnywhere(nested);

        const repeated = parseChemicalFormula('CH3[CH2]4CH3');
        assert.equal(repeated.valid, true);
        assert.deepEqual(repeated.atomCounts, { C: 6, H: 14 });
        assertOkApprox(repeated.molarMass_g_mol, 6 * 12.011 + 14 * 1.008, 1e-14);
        assertNoNonFiniteAnywhere(repeated);

        const perovskite = parseChemicalFormula('La0.7Sr0.3MnO3');
        assert.equal(perovskite.valid, true);
        assertOkApprox(
            perovskite.molarMass_g_mol,
            0.7 * 138.90547 + 0.3 * 87.62 + 54.938044 + 3 * 15.999,
            1e-14,
            'La0.7Sr0.3MnO3 W_m',
        );
        assertOkApprox(perovskite.totalMassPercent, 100, 1e-13);

        // 4) Manual W_m override preserves IUPAC elemental breakdown while overriding active molarMass_g_mol
        const overridden = parseChemicalFormula('CrSiTe3', 465.0);
        assert.equal(overridden.valid, true);
        assert.equal(overridden.isManualMolarMassOverride, true);
        assertOkApprox(overridden.computedMolarMass_g_mol, 462.8811, 1e-14);
        assertOkApprox(overridden.molarMass_g_mol, 465.0, 1e-15);
        assertOkApprox(overridden.totalMassPercent, 100, 1e-13);
        assertNoNonFiniteAnywhere(overridden);
    });

    it('rejects malformed formulas and invalid manual overrides cleanly without throwing or leaking NaN', () => {
        const malformedFormulas = [
            '',
            '   ',
            '()',
            'Co()2',
            'Co(FeB',
            'CoFeB)2',
            'Co(FeB]2',
            'Co[FeB)2',
            'Xx2O3',
            'Feabc',
            'fe2O3',
            'Fe0GeTe2',
            'Co(FeB)0',
            'Fe-2O3',
            'Fe+2O3',
            'Fe.5O3',
            'Fe2.O3',
            'Fe1.2.3O3',
            'CrSiTe3 ???',
            '3Fe2O3',
        ];
        for (const badFormula of malformedFormulas) {
            const res = parseChemicalFormula(badFormula);
            assert.equal(res.valid, false, `Expected '${badFormula}' to fail parsing`);
            assert.equal(res.molarMass_g_mol.status, 'invalid');
            assert.equal(res.molarMass_g_mol.value, null);
            assert.equal(typeof res.error === 'string' && res.error.length > 0, true);
            assertNoNonFiniteAnywhere(res);
        }

        for (const badOverride of [0, -100, Number.NaN, Number.POSITIVE_INFINITY]) {
            const res = parseChemicalFormula('CrSiTe3', badOverride);
            assert.equal(res.valid, false);
            assert.equal(res.molarMass_g_mol.status, 'invalid');
            assertNoNonFiniteAnywhere(res);
        }
    });
});

describe('2. Golden Benchmark: CrSiTe3, Cr2Si2Te6 (n_mag = 2) & Bidirectional Round-Trips', () => {
    it('matches CrSiTe3 golden values (W_m = 462.8811 g/mol, mu_fu ~ 2.983688 mu_B/f.u., M_s = 202783.32 A/m) and round-trips', () => {
        const forward = convertExperimentalMagnetization({
            formula: 'CrSiTe3',
            M_mass_emu_g: 36,
            rho_g_cm3: 5.63287,
        });
        assert.equal(forward.valid, true);
        assert.equal(forward.resolvedMode, 'mass-density');
        assert.equal(forward.inputSource, 'M_mass_emu_g');
        assertNoInvalidQuantities(forward);
        assertNoNonFiniteAnywhere(forward);

        const expectedWm = 51.9961 + 28.085 + 3 * 127.60; // 462.8811 g/mol
        const expectedMmol = 36 * expectedWm; // 16663.7196 emu/mol
        const expectedMuFu = expectedMmol / (AVOGADRO_NA * MU_BOHR * 1000); // ~2.9836883324041775
        const expectedMs = 36 * 5.63287 * 1000; // 202783.32 A/m

        assertOkApprox(forward.W_m_g_mol, 462.8811, 1e-14, 'CrSiTe3 W_m');
        assertOkApprox(forward.M_mass_emu_g, 36, 1e-15, 'CrSiTe3 M_mass');
        assertOkApprox(forward.M_mass_A_m2_kg, 36, 1e-15, 'CrSiTe3 M_mass SI');
        assertOkApprox(forward.M_mol_emu_mol, expectedMmol, 1e-14, 'CrSiTe3 M_mol');
        assertOkApprox(forward.M_mol_A_m2_mol, expectedMmol * 1e-3, 1e-14, 'CrSiTe3 M_mol SI');
        assertOkApprox(forward.mu_fu_bohr, expectedMuFu, 1e-14, 'CrSiTe3 mu_fu');
        assert.equal(Math.abs(forward.mu_fu_bohr.value! - 2.9836885196) < 1e-9, true);
        assert.equal(Math.abs(forward.mu_fu_bohr.value! - 2.9837) < 5e-4, true);
        assert.equal(forward.mu_per_mag_atom_bohr.status, 'na');
        assertOkApprox(forward.M_s_A_m, 202783.32, 1e-14, 'CrSiTe3 M_s [A/m]');
        assertOkApprox(forward.M_s_emu_cm3, 202.78332, 1e-14, 'CrSiTe3 M_s [emu/cm^3]');
        assertOkApprox(forward.mu0_Ms_T, MU_0 * expectedMs, 1e-14, 'CrSiTe3 B_s [T]');
        assertOkApprox(forward.fourPiMs_G, 4 * Math.PI * 202.78332, 1e-14, 'CrSiTe3 4*pi*M_s [G]');

        // Full round-trip chain: M_s -> M_mass -> mu_fu -> M_mol -> mu0_Ms_T -> fourPiMs_G
        const fromMs = convertExperimentalMagnetization({
            formula: 'CrSiTe3',
            rho_g_cm3: 5.63287,
            M_s_A_m: forward.M_s_A_m.value!,
        });
        assert.equal(fromMs.valid, true);
        assertOkApprox(fromMs.M_mass_emu_g, 36, 1e-14, 'round-trip M_s -> M_mass');
        assertOkApprox(fromMs.mu_fu_bohr, expectedMuFu, 1e-14, 'round-trip M_s -> mu_fu');
        assertOkApprox(fromMs.M_mol_emu_mol, expectedMmol, 1e-14, 'round-trip M_s -> M_mol');
        assertNoNonFiniteAnywhere(fromMs);

        const fromMuFu = convertExperimentalMagnetization({
            formula: 'CrSiTe3',
            rho_g_cm3: 5.63287,
            mu_fu_bohr: fromMs.mu_fu_bohr.value!,
        });
        assert.equal(fromMuFu.valid, true);
        assertOkApprox(fromMuFu.M_mol_emu_mol, expectedMmol, 1e-14, 'round-trip mu_fu -> M_mol');
        assertOkApprox(fromMuFu.M_mass_emu_g, 36, 1e-14, 'round-trip mu_fu -> M_mass');
        assertOkApprox(fromMuFu.M_s_A_m, expectedMs, 1e-14, 'round-trip mu_fu -> M_s');
        assertNoNonFiniteAnywhere(fromMuFu);

        const fromMmol = convertExperimentalMagnetization({
            formula: 'CrSiTe3',
            rho_g_cm3: 5.63287,
            M_mol_emu_mol: fromMuFu.M_mol_emu_mol.value!,
        });
        assert.equal(fromMmol.valid, true);
        assertOkApprox(fromMmol.M_mass_emu_g, 36, 1e-14, 'round-trip M_mol -> M_mass');
        assertOkApprox(fromMmol.M_s_A_m, expectedMs, 1e-14, 'round-trip M_mol -> M_s');
        assertNoNonFiniteAnywhere(fromMmol);

        const fromBs = convertExperimentalMagnetization({
            formula: 'CrSiTe3',
            rho_g_cm3: 5.63287,
            mu0_Ms_T: forward.mu0_Ms_T.value!,
        });
        assertOkApprox(fromBs.M_s_A_m, expectedMs, 1e-14, 'round-trip B_s -> M_s');

        const fromFourPi = convertExperimentalMagnetization({
            formula: 'CrSiTe3',
            rho_g_cm3: 5.63287,
            fourPiMs_G: forward.fourPiMs_G.value!,
        });
        assertOkApprox(fromFourPi.M_s_A_m, expectedMs, 1e-14, 'round-trip 4piMs -> M_s');

        const fromMsCgs = convertExperimentalMagnetization({
            formula: 'CrSiTe3',
            rho_g_cm3: 5.63287,
            M_s_emu_cm3: forward.M_s_emu_cm3.value!,
        });
        assertOkApprox(fromMsCgs.M_s_A_m, expectedMs, 1e-14, 'round-trip M_s_emu_cm3 -> M_s');

        // Manual W_m override inside convertExperimentalMagnetization (with and without formula)
        const manualOnly = convertExperimentalMagnetization({
            W_m_g_mol: 462.8811,
            M_mass_emu_g: 36,
            rho_g_cm3: 5.63287,
        });
        assert.equal(manualOnly.valid, true);
        assertOkApprox(manualOnly.mu_fu_bohr, expectedMuFu, 1e-14, 'manual W_m only mu_fu');
        assertNoNonFiniteAnywhere(manualOnly);

        const manualOverrideWithFormula = convertExperimentalMagnetization({
            formula: 'CrSiTe3',
            W_m_g_mol: 465.0,
            M_mass_emu_g: 36,
            rho_g_cm3: 5.63287,
        });
        assert.equal(manualOverrideWithFormula.valid, true);
        assertOkApprox(manualOverrideWithFormula.W_m_g_mol, 465.0, 1e-15);
        assert.equal(
            manualOverrideWithFormula.warningItems.some(
                (w) => w.code === 'MANUAL_MOLAR_MASS_OVERRIDE',
            ),
            true,
        );
        assertNoNonFiniteAnywhere(manualOverrideWithFormula);
    });

    it('verifies Cr2Si2Te6 with n_mag = 2 yields double W_m and mu_fu, and identical mu_atom and M_s', () => {
        const singleFu = convertExperimentalMagnetization({
            formula: 'CrSiTe3',
            n_mag: 1,
            M_mass_emu_g: 36,
            rho_g_cm3: 5.63287,
        });
        const dimerFu = convertExperimentalMagnetization({
            formula: 'Cr2Si2Te6',
            n_mag: 2,
            M_mass_emu_g: 36,
            rho_g_cm3: 5.63287,
        });

        assert.equal(singleFu.valid, true);
        assert.equal(dimerFu.valid, true);
        assertNoInvalidQuantities(singleFu);
        assertNoInvalidQuantities(dimerFu);
        assertNoNonFiniteAnywhere(dimerFu);

        // Double W_m, M_mol, and mu_fu
        assertOkApprox(dimerFu.W_m_g_mol, 2 * singleFu.W_m_g_mol.value!, 1e-14, 'double W_m');
        assertOkApprox(dimerFu.M_mol_emu_mol, 2 * singleFu.M_mol_emu_mol.value!, 1e-14, 'double M_mol');
        assertOkApprox(dimerFu.mu_fu_bohr, 2 * singleFu.mu_fu_bohr.value!, 1e-14, 'double mu_fu');

        // Identical mu_per_mag_atom_bohr and continuum M_s!
        assertOkApprox(
            dimerFu.mu_per_mag_atom_bohr,
            singleFu.mu_per_mag_atom_bohr.value!,
            1e-14,
            'identical mu_atom',
        );
        assertOkApprox(dimerFu.M_s_A_m, singleFu.M_s_A_m.value!, 1e-15, 'identical M_s');

        // Reverse starting from mu_atom_bohr with n_mag = 2
        const fromMuAtom = convertExperimentalMagnetization({
            formula: 'Cr2Si2Te6',
            n_mag: 2,
            rho_g_cm3: 5.63287,
            mu_atom_bohr: dimerFu.mu_per_mag_atom_bohr.value!,
        });
        assert.equal(fromMuAtom.valid, true);
        assertOkApprox(fromMuAtom.M_s_A_m, singleFu.M_s_A_m.value!, 1e-14, 'mu_atom -> M_s');
        assertOkApprox(fromMuAtom.M_mass_emu_g, 36, 1e-14, 'mu_atom -> M_mass');
        assertNoNonFiniteAnywhere(fromMuAtom);
    });
});

describe('3. Path 2 Crystallographic Unit Cell (Z_fu, V_uc) & >2% XRD Density Consistency Check', () => {
    it('computes rho_XRD and M_s identically from V_uc_m3 or V_uc_A3 and enforces 2% discrepancy threshold', () => {
        // Hexagonal R-3 CrSiTe3 crystallographic cell (Z_fu = 6, V_uc = 820.1 A^3)
        const Z_fu = 6;
        const V_uc_A3 = 820.1;
        const V_uc_m3 = V_uc_A3 * ANGSTROM3_TO_M3;
        const W_m = 462.8811;
        const expectedRhoXrd = (Z_fu * W_m) / (AVOGADRO_NA * (V_uc_m3 * 1e6)); // ~3.374129 g/cm^3
        const mu_fu = 3.0;
        const expectedMs = (Z_fu * mu_fu * MU_BOHR) / V_uc_m3;

        const viaA3 = convertExperimentalMagnetization({
            formula: 'CrSiTe3',
            Z_fu,
            V_uc_A3,
            mu_fu_bohr: mu_fu,
        });
        const viaM3 = convertExperimentalMagnetization({
            formula: 'CrSiTe3',
            Z_fu,
            V_uc_m3,
            mu_fu_bohr: mu_fu,
        });

        assert.equal(viaA3.valid, true);
        assert.equal(viaM3.valid, true);
        assert.equal(viaA3.resolvedMode, 'unit-cell');
        assertOkApprox(viaA3.rho_xrd_g_cm3, expectedRhoXrd, 1e-14, 'rho_XRD');
        assertOkApprox(viaA3.M_s_A_m, expectedMs, 1e-14, 'Path 2 M_s');
        assertOkApprox(viaM3.M_s_A_m, expectedMs, 1e-14, 'V_uc_m3 === V_uc_A3');
        // Verify algebraic identity M_s === M_mass * rho_XRD * 1000
        assertOkApprox(
            viaA3.M_s_A_m,
            viaA3.M_mass_emu_g.value! * viaA3.rho_xrd_g_cm3.value! * EMU_CM3_TO_A_M,
            1e-14,
            'Path 1(rho_XRD) === Path 2',
        );
        assert.equal(viaA3.densityDiscrepancyWarning, false);
        assert.equal(viaA3.densityDiscrepancyRelative.status, 'na');
        assertNoInvalidQuantities(viaA3);
        assertNoNonFiniteAnywhere(viaA3);

        // <= 2% discrepancy (1.5% and 1.99%): NO warning triggered
        const within2Pct = convertExperimentalMagnetization({
            formula: 'CrSiTe3',
            Z_fu,
            V_uc_A3,
            rho_g_cm3: expectedRhoXrd * (1 + 0.015),
            mu_fu_bohr: mu_fu,
        });
        assert.equal(within2Pct.valid, true);
        assertOkApprox(within2Pct.densityDiscrepancyRelative, 0.015, 1e-13, '1.5% discrepancy');
        assert.equal(
            within2Pct.densityDiscrepancyRelative.value! <= XRD_DENSITY_DISCREPANCY_THRESHOLD,
            true,
        );
        assert.equal(within2Pct.densityDiscrepancyWarning, false);
        assert.equal(
            within2Pct.warningItems.some((w) => w.code === 'XRD_DENSITY_MISMATCH'),
            false,
        );
        assertNoNonFiniteAnywhere(within2Pct);

        // > 2% discrepancy (e.g. 3.5% porous pellet or wrong Z_fu): MUST trigger warning
        const over2Pct = convertExperimentalMagnetization({
            formula: 'CrSiTe3',
            Z_fu,
            V_uc_A3,
            rho_g_cm3: expectedRhoXrd * (1 - 0.035),
            mu_fu_bohr: mu_fu,
        });
        assert.equal(over2Pct.valid, true);
        assertOkApprox(over2Pct.densityDiscrepancyRelative, 0.035, 1e-13, '3.5% discrepancy');
        assert.equal(over2Pct.densityDiscrepancyWarning, true);
        assert.equal(
            over2Pct.warningItems.some((w) => w.code === 'XRD_DENSITY_MISMATCH'),
            true,
        );
        assert.equal(over2Pct.warnings.length >= 1, true);
        assertNoInvalidQuantities(over2Pct);
        assertNoNonFiniteAnywhere(over2Pct);

        // Reverse Path 2: M_s_A_m + (Z_fu, V_uc_m3) -> mu_fu, M_mol, M_mass
        const revPath2 = convertExperimentalMagnetization({
            formula: 'CrSiTe3',
            Z_fu,
            V_uc_m3,
            M_s_A_m: expectedMs,
        });
        assert.equal(revPath2.valid, true);
        assertOkApprox(revPath2.mu_fu_bohr, mu_fu, 1e-14, 'reverse Path 2 mu_fu');
        assertOkApprox(
            revPath2.M_mass_emu_g,
            viaA3.M_mass_emu_g.value!,
            1e-14,
            'reverse Path 2 M_mass',
        );
        assertNoNonFiniteAnywhere(revPath2);
    });
});

describe('4. Path 3 Thin Film & 2D Flake Magnetometry (m_total [emu] <-> M_s [A/m] & emu/cm^2)', () => {
    it('converts thin-film total moment + explicit thickness_m forward and in reverse', () => {
        // 2 mm x 2 mm x 50 nm Permalloy film with M_s = 8.0e5 A/m -> V = 2e-13 m^3, m_total = 1.6e-4 emu
        const area_m2 = 4.0e-6;
        const thickness_m = 50e-9;
        const m_total_emu = 1.6e-4;

        const film = convertExperimentalMagnetization({
            m_total_emu,
            area_m2,
            thickness_m,
        });
        assert.equal(film.valid, true);
        assert.equal(film.resolvedMode, 'thin-film');
        assertNoInvalidQuantities(film);
        assertNoNonFiniteAnywhere(film);

        assertOkApprox(film.filmThickness_m, 50e-9, 1e-15);
        assertOkApprox(film.sampleVolume_m3, 2.0e-13, 1e-15);
        assertOkApprox(film.m_total_emu, 1.6e-4, 1e-15);
        assertOkApprox(film.m_total_A_m2, 1.6e-4 * EMU_TO_A_M2, 1e-15);
        assertOkApprox(film.M_s_A_m, 8.0e5, 1e-14, 'Permalloy thin-film M_s [A/m]');
        assertOkApprox(film.M_s_emu_cm3, 800, 1e-14, 'Permalloy thin-film M_s [emu/cm^3]');
        assertOkApprox(film.arealMoment_A, 8.0e5 * 50e-9, 1e-14, 'areal moment [A]');
        assertOkApprox(
            film.arealMoment_emu_cm2,
            1.6e-4 / (4.0e-6 * 1e4),
            1e-14,
            'areal moment [emu/cm^2]',
        );

        // Reverse calculation: M_s_A_m + geometry -> expected m_total_emu & areal moment density
        const rev = convertExperimentalMagnetization({
            M_s_A_m: 8.0e5,
            area_m2,
            thickness_m,
        });
        assert.equal(rev.valid, true);
        assertOkApprox(rev.m_total_emu, 1.6e-4, 1e-14, 'reverse m_total_emu');
        assertOkApprox(rev.arealMoment_A, 0.04, 1e-14, 'reverse arealMoment_A');
        assertOkApprox(rev.arealMoment_emu_cm2, 4.0e-3, 1e-14, 'reverse arealMoment_emu_cm2');
        assertNoNonFiniteAnywhere(rev);
    });

    it('converts 2D vdW flake (layerCount * monolayerThickness_m) and bridges to M_mass, M_mol, mu_fu, and mu_atom', () => {
        // 5-layer Fe3GeTe2 flake: 5 * 0.8 nm = 4.0 nm, lateral area 100 um^2 = 1e-10 m^2, M_s = 3.76e5 A/m
        const layerCount = 5;
        const monolayerThickness_m = 0.8e-9;
        const area_m2 = 1.0e-10;
        const expectedV = area_m2 * (layerCount * monolayerThickness_m); // 4e-19 m^3
        const targetMs = 3.76e5;
        const m_total_emu = (targetMs * expectedV) / EMU_TO_A_M2; // 1.504e-10 emu

        const flake = convertExperimentalMagnetization({
            formula: 'Fe3GeTe2',
            n_mag: 3,
            rho_g_cm3: 7.2,
            m_total_emu,
            area_m2,
            layerCount,
            monolayerThickness_m,
        });
        assert.equal(flake.valid, true);
        assert.equal(flake.resolvedMode, 'thin-film');
        assertNoInvalidQuantities(flake);
        assertNoNonFiniteAnywhere(flake);

        assertOkApprox(flake.filmThickness_m, 4.0e-9, 1e-15, '5L thickness');
        assertOkApprox(flake.sampleVolume_m3, 4.0e-19, 1e-15, '5L volume');
        assertOkApprox(flake.M_s_A_m, 3.76e5, 1e-14, '5L M_s [A/m]');
        assertOkApprox(flake.arealMoment_A, 3.76e5 * 4.0e-9, 1e-14, '5L areal [A]');
        assertOkApprox(flake.arealMoment_emu_cm2, 1.504e-4, 1e-14, '5L areal [emu/cm^2]');

        // Verify full bridge to M_mass, M_mol, mu_fu, and mu_per_mag_atom_bohr
        const expectedMmass = 3.76e5 / (7.2 * 1000);
        const expectedWm = 3 * 55.845 + 72.630 + 2 * 127.60; // 495.365 g/mol
        const expectedMmol = expectedMmass * expectedWm;
        const expectedMuFu = expectedMmol / MOLAR_BOHR_MAGNETON_EMU_MOL;

        assertOkApprox(flake.M_mass_emu_g, expectedMmass, 1e-14, 'flake M_mass');
        assertOkApprox(flake.M_mol_emu_mol, expectedMmol, 1e-14, 'flake M_mol');
        assertOkApprox(flake.mu_fu_bohr, expectedMuFu, 1e-14, 'flake mu_fu');
        assertOkApprox(flake.mu_per_mag_atom_bohr, expectedMuFu / 3, 1e-14, 'flake mu_atom');
    });
});

describe('5. Zero-Moment (-0 Normalization) & Fail-Fast Boundary Validation Guards', () => {
    it('normalizes zero and negative-zero magnetic inputs without -0 or 0/0 NaN leaks', () => {
        const zeroOut = convertExperimentalMagnetization({
            formula: 'CrSiTe3',
            n_mag: 1,
            rho_g_cm3: 5.63287,
            area_m2: 1e-6,
            thickness_m: 10e-9,
            M_mass_emu_g: -0,
        });
        assert.equal(zeroOut.valid, true);
        assert.equal(zeroOut.M_mass_emu_g.value, 0);
        assert.equal(zeroOut.M_s_A_m.value, 0);
        assert.equal(zeroOut.mu_fu_bohr.value, 0);
        assert.equal(zeroOut.m_total_emu.value, 0);
        assert.equal(zeroOut.arealMoment_emu_cm2.value, 0);
        assertNoInvalidQuantities(zeroOut);
        assertNoNonFiniteAnywhere(zeroOut);
    });

    it('rejects missing, ambiguous, negative, non-finite, or incomplete path inputs cleanly', () => {
        const invalidInputs = [
            // Missing magnetic input
            { formula: 'CrSiTe3', rho_g_cm3: 5.63 },
            // Multiple magnetic inputs
            { formula: 'CrSiTe3', rho_g_cm3: 5.63, M_mass_emu_g: 36, M_s_A_m: 2e5 },
            // Negative or non-finite magnetic inputs
            { formula: 'CrSiTe3', rho_g_cm3: 5.63, M_mass_emu_g: -1 },
            { formula: 'CrSiTe3', rho_g_cm3: 5.63, M_mass_emu_g: Number.NaN },
            { formula: 'CrSiTe3', rho_g_cm3: 5.63, M_mass_emu_g: Number.POSITIVE_INFINITY },
            // mu_atom_bohr without n_mag or with bad n_mag
            { formula: 'CrSiTe3', rho_g_cm3: 5.63, mu_atom_bohr: 3.0 },
            { formula: 'CrSiTe3', rho_g_cm3: 5.63, mu_atom_bohr: 3.0, n_mag: 0 },
            // Bad density or W_m
            { formula: 'CrSiTe3', rho_g_cm3: 0, M_mass_emu_g: 36 },
            { formula: 'CrSiTe3', rho_g_cm3: -5, M_mass_emu_g: 36 },
            { W_m_g_mol: -10, rho_g_cm3: 5, M_mass_emu_g: 36 },
            // Incomplete or conflicting Path 2 unit cell
            { formula: 'CrSiTe3', Z_fu: 6, mu_fu_bohr: 3.0 },
            { formula: 'CrSiTe3', V_uc_A3: 820, mu_fu_bohr: 3.0 },
            { formula: 'CrSiTe3', Z_fu: 6, V_uc_A3: 820, V_uc_m3: 900e-30, mu_fu_bohr: 3.0 },
            // Incomplete or conflicting Path 3 thin film
            { m_total_emu: 1e-4, area_m2: 1e-6 },
            { m_total_emu: 1e-4, thickness_m: 10e-9 },
            { m_total_emu: 1e-4, area_m2: 1e-6, layerCount: 5 },
            {
                m_total_emu: 1e-4,
                area_m2: 1e-6,
                thickness_m: 10e-9,
                layerCount: 5,
                monolayerThickness_m: 0.8e-9,
            },
            // Overflow guard
            { M_mass_emu_g: 1e308, rho_g_cm3: 5.0 },
        ];

        for (const badInput of invalidInputs) {
            const res = convertExperimentalMagnetization(badInput);
            assert.equal(res.valid, false);
            assert.equal(res.M_s_A_m.status, 'invalid');
            assert.equal(res.M_s_A_m.value, null);
            assert.equal(typeof res.error === 'string' && res.error.length > 0, true);
            assertNoNonFiniteAnywhere(res);
        }
    });

    it('agrees identically with Stage 1 multiscale.ts & units.ts and disambiguates explicit mode overrides', () => {
        // Cross-check against Stage 1 computeUnitCellMagnetization & convertMagnetization
        const Z_fu = 2;
        const mu_fu = 2.216;
        const V_uc = Math.pow(2.8665e-10, 3); // BCC Fe
        const stage1Ms = computeUnitCellMagnetization({ Z_fu, mu_fu, V_uc });
        const stage2 = convertExperimentalMagnetization({
            formula: 'Fe',
            Z_fu,
            V_uc_m3: V_uc,
            mu_fu_bohr: mu_fu,
        });
        assert.equal(stage1Ms.status, 'ok');
        assert.equal(stage2.valid, true);
        assertOkApprox(stage2.M_s_A_m, stage1Ms.value!, 1e-15, 'Stage 1 vs Stage 2 BCC Fe M_s');

        const stage1Cgs = convertMagnetization(stage2.M_s_A_m.value!, 'A/m', 'emu/cm^3');
        assertOkApprox(stage2.M_s_emu_cm3, stage1Cgs.value!, 1e-15, 'Stage 1 vs Stage 2 emu/cm^3');
        // Gaussian 4*pi*M_s [G] === mu_0*M_s [T] * 1e4
        assertOkApprox(stage2.fourPiMs_G, stage2.mu0_Ms_T.value! * 1e4, 1e-14, '4*pi*M_s [G] vs B_s [T]');

        // Explicit mode override when BOTH porous pellet rho_g_cm3 and XRD unit cell are supplied
        const porousMassMode = convertExperimentalMagnetization({
            mode: 'mass-density',
            formula: 'CrSiTe3',
            Z_fu: 6,
            V_uc_A3: 820.1,
            rho_g_cm3: 3.0,
            M_mass_emu_g: 36,
        });
        const crystalUnitMode = convertExperimentalMagnetization({
            mode: 'unit-cell',
            formula: 'CrSiTe3',
            Z_fu: 6,
            V_uc_A3: 820.1,
            rho_g_cm3: 3.0,
            M_mass_emu_g: 36,
        });
        assertNoNonFiniteAnywhere(porousMassMode);
        assertNoNonFiniteAnywhere(crystalUnitMode);
        assert.equal(porousMassMode.valid, true);
        assert.equal(crystalUnitMode.valid, true);
        assert.equal(porousMassMode.densityDiscrepancyWarning, true);
        assert.equal(crystalUnitMode.densityDiscrepancyWarning, true);
        assertOkApprox(porousMassMode.activeDensity_g_cm3, 3.0, 1e-15, 'active rho_exp');
        assertOkApprox(porousMassMode.M_s_A_m, 36 * 3.0 * 1000, 1e-14, 'porous M_s');
        assertOkApprox(
            crystalUnitMode.activeDensity_g_cm3,
            crystalUnitMode.rho_xrd_g_cm3.value!,
            1e-15,
            'active rho_XRD',
        );
        assertOkApprox(
            crystalUnitMode.M_s_A_m,
            36 * crystalUnitMode.rho_xrd_g_cm3.value! * 1000,
            1e-14,
            'crystal M_s',
        );

        // Extreme valid thin-film moment / area where arealMoment_A = 1e307 A is finite (must not prematurely overflow arealMoment_emu_cm2 = 1e306)
        const extremeAreal = convertExperimentalMagnetization({
            m_total_emu: 1.0e200,
            area_m2: 1.0e-110,
            thickness_m: 1.0e100,
        });
        assertNoNonFiniteAnywhere(extremeAreal);
        assert.equal(extremeAreal.valid, true);
        assertOkApprox(extremeAreal.arealMoment_A, 1.0e307, 1e-14, 'extreme arealMoment_A');
        assertOkApprox(
            extremeAreal.arealMoment_emu_cm2,
            1.0e306,
            1e-14,
            'extreme arealMoment_emu_cm2',
        );

        // Subnormal / underflowing M_s * V where true m_total_emu = (M_s * V) / 1e-3 remains representable and non-zero
        const subnormalMoment = convertExperimentalMagnetization({
            M_s_A_m: 1.0e-150,
            area_m2: 1.0e-100,
            thickness_m: 1.0e-60,
        });
        assertNoNonFiniteAnywhere(subnormalMoment);
        assert.equal(subnormalMoment.valid, true);
        assertOkApprox(
            subnormalMoment.m_total_emu,
            1.0e-307,
            1e-14,
            'full-precision m_total_emu when M_s * V is subnormal',
        );

        const deepSubnormalMoment = convertExperimentalMagnetization({
            M_s_A_m: 1.0e-160,
            area_m2: 1.0e-100,
            thickness_m: 1.0e-65,
        });
        assertNoNonFiniteAnywhere(deepSubnormalMoment);
        assert.equal(deepSubnormalMoment.valid, true);
        assert.equal(deepSubnormalMoment.m_total_A_m2.value, 0);
        assert.equal(deepSubnormalMoment.m_total_emu.value! > 0, true);
        assertApprox(deepSubnormalMoment.m_total_emu.value, 1.0e-322, 0.25, 'deep subnormal m_total_emu');

        // Subnormal M_mass * rho * 1000 and excessive formula nesting depth guard
        const subnormalMassRho = convertExperimentalMagnetization({
            M_mass_emu_g: 1.0e-160,
            rho_g_cm3: 5.0e-150,
        });
        assertNoNonFiniteAnywhere(subnormalMassRho);
        assert.equal(subnormalMassRho.valid, true);
        assertOkApprox(subnormalMassRho.M_s_A_m, 5.0e-307, 1e-14, 'subnormal M_mass * rho * 1000');

        const deepNestedFormula = parseChemicalFormula(`${'('.repeat(200)}Fe${')'.repeat(200)}`);
        assertNoNonFiniteAnywhere(deepNestedFormula);
        assert.equal(deepNestedFormula.valid, false);

        // Subnormal M_s_emu_cm3 precision and non-zero preservation in fourPiMs_G = 4 * pi * M_s / 1000
        const subnormalFourPi = convertExperimentalMagnetization({ M_s_A_m: 1.0e-306 });
        assertNoNonFiniteAnywhere(subnormalFourPi);
        assert.equal(subnormalFourPi.valid, true);
        assertOkApprox(
            subnormalFourPi.fourPiMs_G,
            1.0e-306 * ((4 * Math.PI) / 1000),
            1e-15,
            'full-precision fourPiMs_G when M_s_emu_cm3 is subnormal',
        );

        const deepFourPi = convertExperimentalMagnetization({ M_s_A_m: 4.0e-322 });
        assertNoNonFiniteAnywhere(deepFourPi);
        assert.equal(deepFourPi.valid, true);
        assert.equal(deepFourPi.M_s_emu_cm3.value, 0);
        assert.equal(deepFourPi.fourPiMs_G.value! > 0, true);

        // Unit-cell (Z_fu, V_uc) + explicit rho_g_cm3 without formula/W_m round-trips M_mass <-> M_s symmetrically
        const noWmFwd = convertExperimentalMagnetization({
            M_mass_emu_g: 36,
            rho_g_cm3: 5.63287,
            Z_fu: 6,
            V_uc_A3: 820.1,
        });
        assertNoNonFiniteAnywhere(noWmFwd);
        assert.equal(noWmFwd.valid, true);
        assert.equal(noWmFwd.resolvedMode, 'mass-density');
        assertOkApprox(noWmFwd.activeDensity_g_cm3, 5.63287, 1e-15, 'no-W_m active rho_exp');
        assertOkApprox(noWmFwd.M_s_A_m, 202783.32, 1e-14, 'no-W_m forward M_s');

        const noWmRev = convertExperimentalMagnetization({
            M_s_A_m: noWmFwd.M_s_A_m.value!,
            rho_g_cm3: 5.63287,
            Z_fu: 6,
            V_uc_A3: 820.1,
        });
        assertNoNonFiniteAnywhere(noWmRev);
        assert.equal(noWmRev.valid, true);
        assert.equal(noWmRev.resolvedMode, 'unit-cell');
        assertOkApprox(noWmRev.M_mass_emu_g, 36, 1e-14, 'no-W_m reverse M_mass round-trip');
        assert.equal(noWmRev.mu_fu_bohr.status, 'ok');
    });
});
