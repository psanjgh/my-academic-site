import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { generateMx3Script } from '../codegen.ts';
import { isSevenSmooth } from '../core.ts';
import { computeAharoniPrism } from '../demag.ts';
import {
    analyzeMx3Diagnostics,
    analyzeMx3Script,
    computeGuidedMeshAdvisor,
    type Mx3DiagnosticCode,
} from '../diagnostics.ts';
import {
    evaluateMx3Arithmetic,
    parseMx3Script,
} from '../mx3Parser.ts';
import { solveSkyrmionVariational } from '../skyrmionVariational.ts';
import { computeOrbitalTorque } from '../spintronics.ts';
import { buildTopologyMx3Hint } from '../topology.ts';

/**
 * Deeply walks any output value and asserts that no numeric leaf anywhere is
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

function assertApprox(
    actual: number | null | undefined,
    expected: number,
    relTol: number = 1e-12,
    label: string = 'quantity',
): void {
    assert.notEqual(actual, null, `${label} unexpectedly null`);
    assert.notEqual(actual, undefined, `${label} unexpectedly undefined`);
    const scale = Math.max(Math.abs(expected), 1e-30);
    const relErr = Math.abs(actual! - expected) / scale;
    assert.equal(
        relErr <= relTol,
        true,
        `${label}: actual=${actual} vs expected=${expected} (relErr=${relErr} > ${relTol})`,
    );
}

describe('evaluateMx3Arithmetic: Recursive-Descent Scalar Evaluator', () => {
    it('evaluates nested precedence, unary minus/plus, scientific notation, .5, pi, and variables', () => {
        const vars = { nx: 256, dx: 1.5e-9, factor: 0.5 };

        const r1 = evaluateMx3Arithmetic('nx * dx', vars);
        assertNoNonFiniteAnywhere(r1);
        assert.equal(r1.ok, true);
        assertApprox(r1.value, 256 * 1.5e-9, 1e-14, 'nx * dx');

        const r2 = evaluateMx3Arithmetic('-(2 + 3 * 4) / .5 + +1.5e-2 * (PI / pi)', vars);
        assertNoNonFiniteAnywhere(r2);
        assert.equal(r2.ok, true);
        assertApprox(r2.value, -14 / 0.5 + 1.5e-2, 1e-14, 'nested arithmetic');

        const r3 = evaluateMx3Arithmetic('--4 * -2.5E+3 / (100. * factor)', vars);
        assertNoNonFiniteAnywhere(r3);
        assert.equal(r3.ok, true);
        assertApprox(r3.value, (4 * -2500) / 50, 1e-14, 'chained unary and trailing-dot float');

        const rZero = evaluateMx3Arithmetic('-0 * 1e9');
        assertNoNonFiniteAnywhere(rZero);
        assert.equal(rZero.ok, true);
        assert.equal(rZero.value, 0);
        assert.equal(Object.is(rZero.value, -0), false);
    });

    it('guards division by zero, float64 overflow, unresolved identifiers, and unsupported calls without NaN/Infinity', () => {
        const divZero = evaluateMx3Arithmetic('10 / (4 - 2 * 2)');
        assertNoNonFiniteAnywhere(divZero);
        assert.equal(divZero.ok, false);
        assert.equal(divZero.value, null);
        assert.equal(divZero.reason, 'division-by-zero');

        const overflow = evaluateMx3Arithmetic('1e300 * 1e300');
        assertNoNonFiniteAnywhere(overflow);
        assert.equal(overflow.ok, false);
        assert.equal(overflow.value, null);
        assert.equal(overflow.reason, 'arithmetic-overflow');

        const unresolved = evaluateMx3Arithmetic('2 * missingVar + 1', { nx: 64 });
        assertNoNonFiniteAnywhere(unresolved);
        assert.equal(unresolved.ok, false);
        assert.equal(unresolved.value, null);
        assert.equal(unresolved.reason, 'unresolved-identifier');

        const stdlibSin = evaluateMx3Arithmetic('2 * sin(pi / 4)');
        assertNoNonFiniteAnywhere(stdlibSin);
        assert.equal(stdlibSin.ok, true);
        assertApprox(stdlibSin.value, Math.SQRT2, 1e-14, '2 * sin(pi / 4)');

        const unsupportedFn = evaluateMx3Arithmetic('2 * customNonStdlibFn(pi / 4)');
        assertNoNonFiniteAnywhere(unsupportedFn);
        assert.equal(unsupportedFn.ok, false);
        assert.equal(unsupportedFn.value, null);
        assert.equal(unsupportedFn.reason, 'unsupported-call');
    });
});

describe('parseMx3Script: Static Variable Extraction, Comments & Control-Flow Guards', () => {
    it('extracts variables (:= and =), comments (// and /* */), semicolons, vectors, booleans, and exact 1-based lines', () => {
        const script = [
            '// Line 1: header comment',
            '/* Line 2: multi-line block comment',
            '   Line 3: still in comment',
            '   Line 4: closing comment */',
            'nx := 256; ny := 128 // Line 5: semicolon-separated declarations',
            'dx := 2e-9',
            'Lx := nx * dx',
            'nx_half := nx / 2',
            'nx_half = nx_half * 2 // Line 9: reassignment with =',
            'SetGridSize(nx_half, ny, 1)',
            'SetCellSize(Lx / nx, .2e-8, 1e-9)',
            'SetPBC(4, 4, 0)',
            'Msat = 0.8e6',
            'Aex = 1.3e-11',
            'Ku1 = 500e3',
            'anisU = vector(0, 0, -(-1))',
            'Dind = 1.5e-3',
            'alpha = 0.02',
            'B0 := vector(0, -0 * 1, 50e-3)',
            'B_ext = -B0',
            'DisableZhangLiTorque = true',
            'EdgeSmooth = 8',
        ].join('\r\n');

        const res = parseMx3Script(script);
        assertNoNonFiniteAnywhere(res);
        assert.equal(res.skipped.length, 0);

        assert.equal(res.scalars['nx'], 256);
        assert.equal(res.scalars['ny'], 128);
        assertApprox(res.scalars['Lx'], 512e-9, 1e-14, 'Lx');
        assert.equal(res.scalars['nx_half'], 256);

        assert.deepEqual(res.extracted.grid, { Nx: 256, Ny: 128, Nz: 1, line: 10 });
        assert.equal(res.extracted.cellSize?.line, 11);
        assertApprox(res.extracted.cellSize?.dx, 2e-9, 1e-14, 'dx');
        assertApprox(res.extracted.cellSize?.dy, 2e-9, 1e-14, 'dy');
        assertApprox(res.extracted.cellSize?.dz, 1e-9, 1e-14, 'dz');
        assert.deepEqual(res.extracted.pbc, { rx: 4, ry: 4, rz: 0, line: 12 });

        assert.equal(res.extracted.Msat?.value, 800e3);
        assert.equal(res.extracted.Msat?.line, 13);
        assert.equal(res.extracted.Aex?.value, 1.3e-11);
        assert.equal(res.extracted.Ku1?.value, 500e3);
        assert.deepEqual(res.extracted.anisU?.value, [0, 0, 1]);
        assert.equal(res.extracted.Dind?.value, 1.5e-3);
        assert.equal(res.extracted.alpha?.value, 0.02);
        assert.deepEqual(res.extracted.B_ext?.value, [0, 0, -0.05]);
        assert.equal(res.extracted.B_ext?.line, 20);
        assert.equal(res.extracted.DisableZhangLiTorque?.value, true);
        assert.equal(res.extracted.EdgeSmooth?.value, 8);
    });

    it('skips for-loops, if/else blocks, unknown calls, division by zero, and unresolved vars WITHOUT overwriting top-level globals', () => {
        const script = [
            'Msat = 800e3',                     // line 1
            'Aex = 13e-12',                     // line 2
            'B_ext = vector(0, 0, 0.02)',       // line 3
            'for i := 0; i < 10; i++ {',        // line 4
            '    Msat = 1.5e6',                 // line 5 (must NOT overwrite Msat!)
            '    B_ext = vector(0, 0, i * 10)', // line 6 (must NOT overwrite B_ext!)
            '    run(1e-9)',                    // line 7
            '}',                                // line 8
            'if Msat > 500e3 {',                // line 9
            '    Aex = 99e-12',                 // line 10 (must NOT overwrite Aex!)
            '} else {',                         // line 11
            '    Aex = 1e-12',                  // line 12 (must NOT overwrite Aex!)
            '}',                                // line 13
            'm = uniform(0, 0, 1)',             // line 14 (runtime command)
            'tableAdd(E_total)',                // line 15 (runtime command)
            'relax()',                          // line 16 (runtime command)
            'customUnknownHelper(42)',          // line 17 (unknown function call)
            'badDiv := 1 / (2 - 2)',            // line 18 (division by zero)
            'Ku1 = unknownAnis * 1e5',          // line 19 (unresolved identifier)
            'Dind = 2e-3 * unknownNonStdFn(0.5)', // line 20 (unsupported function call in scalar expr)
        ].join('\n');

        const res = parseMx3Script(script);
        assertNoNonFiniteAnywhere(res);

        // Verify top-level globals were NEVER overwritten by inner `for` or `if`/`else` assignments
        assert.equal(res.extracted.Msat?.value, 800e3);
        assert.equal(res.extracted.Msat?.line, 1);
        assert.equal(res.extracted.Aex?.value, 13e-12);
        assert.equal(res.extracted.Aex?.line, 2);
        assert.deepEqual(res.extracted.B_ext?.value, [0, 0, 0.02]);
        assert.equal(res.extracted.B_ext?.line, 3);
        assert.equal(res.extracted.Ku1, undefined);
        assert.equal(res.extracted.Dind, undefined);

        // Verify exact line numbers and skip reasons
        const byLine = new Map(res.skipped.map((s) => [s.line, s]));

        assert.equal(byLine.get(4)?.kind, 'control-flow');
        assert.equal(byLine.get(4)?.reason, 'control-flow-for');

        assert.equal(byLine.get(9)?.kind, 'control-flow');
        assert.equal(byLine.get(9)?.reason, 'control-flow-if');

        assert.equal(byLine.get(14)?.kind, 'runtime-command');
        assert.equal(byLine.get(14)?.reason, 'runtime-command');
        assert.equal(byLine.get(15)?.reason, 'runtime-command');
        assert.equal(byLine.get(16)?.reason, 'runtime-command');

        assert.equal(byLine.get(17)?.kind, 'unsupported-expression');
        assert.equal(byLine.get(17)?.reason, 'unsupported-call');

        assert.equal(byLine.get(18)?.kind, 'evaluation-error');
        assert.equal(byLine.get(18)?.reason, 'division-by-zero');

        assert.equal(byLine.get(19)?.kind, 'evaluation-error');
        assert.equal(byLine.get(19)?.reason, 'unresolved-identifier');

        assert.equal(byLine.get(20)?.kind, 'unsupported-expression');
        assert.equal(byLine.get(20)?.reason, 'unsupported-call');
    });

    it('round-trips scripts produced by Stage 1 generateMx3Script cleanly', () => {
        const gen = generateMx3Script({
            grid: { Nx: 256, Ny: 256, Nz: 1, dx: 1.5e-9, dy: 1.5e-9, dz: 1e-9, PBC_x: 2, PBC_y: 2, edgeSmooth: 8 },
            material: {
                M_s: 800e3,
                A_ex: 13e-12,
                K_u1: 800e3,
                anisU: [0, 0, 1],
                D_ind: 1.2e-3,
                alpha: 0.02,
            },
            thermal: {
                Temp: 300,
                thermSeed: 12345,
                fixDt: 1e-14,
            },
            sot: {
                mode: 'slonczewski',
                J: 1e11,
                theta_SH: 0.15,
                eta_FL: 0.05,
                t_FM: 1e-9,
                p_vec: [0, -1, 0],
                fixedLayerPosition: 'TOP',
            },
        });
        assert.equal(gen.valid, true);

        const report = analyzeMx3Script(gen.script);
        assertNoNonFiniteAnywhere(report);
        assert.equal(report.counts.error, 0);
        assert.equal(report.spintronicsConflict.hasConflict, false);
        assert.equal(report.parseResult.extracted.Temp?.value, 300);
        assert.equal(report.parseResult.extracted.SetSolver?.value, 2);
        assert.equal(report.parseResult.extracted.FixDt?.value, 1e-14);
        assert.equal(report.parseResult.extracted.FixedLayerPosition?.value, 'FIXEDLAYER_TOP');
        assert.equal(report.guidedMeshAdvisor?.triggered, false);
    });
});

describe('analyzeMx3Diagnostics: MuMax3 Physics Pitfall Detection Rules', () => {
    function codesOf(script: string): Set<Mx3DiagnosticCode> {
        const rep = analyzeMx3Script(script);
        assertNoNonFiniteAnywhere(rep);
        return new Set(rep.diagnostics.map((d) => d.code));
    }

    it('detects coarse mesh pinning (> 0.75 l_min), undersampled DW, high aspect ratio (> 4), and prime Nx = 137', () => {
        // Co/Pt PMA film: M_s = 1.0e6 A/m, A_ex = 10e-12 J/m, K_u1 = 1.2e6 J/m^3, D_ind = 2.0e-3 J/m^2
        // K_d ~ 6.283e5 J/m^3, K_eff ~ 5.717e5 J/m^3 -> Delta_eff ~ 4.18 nm, l_ex ~ 3.99 nm, delta_DW ~ 13.1 nm.
        // With dx = dy = 8 nm, dz = 1 nm, Nx = 137 (prime):
        // - maxCell / l_min = 8 / 3.99 ~ 2.0 > 0.75 (FAIL)
        // - cells_per_DW = 13.1 / 8 ~ 1.64 < 4 & dtheta_max ~ 109.6 deg > 20 deg (UNDERSAMPLED_DOMAIN_WALL)
        // - cellAspectRatio = 8 / 1 = 8 > 4 (HIGH_CELL_ASPECT_RATIO)
        // - Nx = 137 prime > 7 (NON_SEVEN_SMOOTH_GRID)
        const script = [
            'SetGridsize(137, 128, 1)',
            'SetCellsize(8e-9, 8e-9, 1e-9)',
            'Msat = 1.0e6',
            'Aex = 10e-12',
            'Ku1 = 1.2e6',
            'Dind = 2.0e-3',
            'alpha = 0.05',
        ].join('\n');

        const rep = analyzeMx3Script(script);
        assertNoNonFiniteAnywhere(rep);
        const codes = new Set(rep.diagnostics.map((d) => d.code));

        assert.equal(codes.has('MX3_CELL_RESOLUTION_FAIL'), true);
        assert.equal(codes.has('MX3_UNDERSAMPLED_DOMAIN_WALL'), true);
        assert.equal(codes.has('MX3_HIGH_CELL_ASPECT_RATIO'), true);
        assert.equal(codes.has('MX3_NON_SEVEN_SMOOTH_GRID'), true);

        const failDiag = rep.diagnostics.find((d) => d.code === 'MX3_CELL_RESOLUTION_FAIL');
        assert.equal(failDiag?.severity, 'error');
        assert.equal(failDiag?.line, 2);

        const cufftDiag = rep.diagnostics.find((d) => d.code === 'MX3_NON_SEVEN_SMOOTH_GRID');
        assert.equal(cufftDiag?.severity, 'warning');
        assert.equal(cufftDiag?.line, 1);
    });

    it('detects Temp > 0 without FixDt and without SetSolver(2) (and adaptive SetSolver(5))', () => {
        const badThermal = [
            'SetGridsize(64, 64, 1)',
            'SetCellsize(2e-9, 2e-9, 1e-9)',
            'Msat = 800e3',
            'Aex = 13e-12',
            'alpha = 0.02',
            'Temp = 300',
        ].join('\n');

        const rep1 = analyzeMx3Script(badThermal);
        assertNoNonFiniteAnywhere(rep1);
        const c1 = new Set(rep1.diagnostics.map((d) => d.code));
        assert.equal(c1.has('MX3_THERMAL_MISSING_FIXDT'), true);
        assert.equal(c1.has('MX3_THERMAL_INCOMPATIBLE_SOLVER'), true);

        // Adaptive RK45 SetSolver(5) with FixDt <= 0 also triggers both errors
        const rk45Thermal = `${badThermal}\nFixDt = 0\nSetSolver(5)`;
        const c2 = codesOf(rk45Thermal);
        assert.equal(c2.has('MX3_THERMAL_MISSING_FIXDT'), true);
        assert.equal(c2.has('MX3_THERMAL_INCOMPATIBLE_SOLVER'), true);

        // Proper Heun stochastic config clears both
        const goodThermal = `${badThermal}\nFixDt = 1e-14\nSetSolver(2)`;
        const c3 = codesOf(goodThermal);
        assert.equal(c3.has('MX3_THERMAL_MISSING_FIXDT'), false);
        assert.equal(c3.has('MX3_THERMAL_INCOMPATIBLE_SOLVER'), false);
    });

    it('detects suspicious |B_ext| = 100 T > 50 T unit mix-up', () => {
        const script = [
            'Msat = 800e3',
            'Aex = 13e-12',
            'B_ext = vector(0, 0, 100)',
        ].join('\n');

        const rep = analyzeMx3Diagnostics(parseMx3Script(script));
        assertNoNonFiniteAnywhere(rep);
        const bDiag = rep.diagnostics.find((d) => d.code === 'MX3_SUSPICIOUS_B_EXT_UNITS');
        assert.notEqual(bDiag, undefined);
        assert.equal(bDiag?.severity, 'warning');
        assert.equal(bDiag?.line, 3);
    });

    it('detects simultaneous non-zero Dind and Dbulk', () => {
        const script = [
            'Msat = 800e3',
            'Aex = 13e-12',
            'Dind = 1.5e-3',
            'Dbulk = -0.8e-3',
        ].join('\n');

        const rep = analyzeMx3Script(script);
        assertNoNonFiniteAnywhere(rep);
        const dmiDiag = rep.diagnostics.find((d) => d.code === 'MX3_SIMULTANEOUS_DIND_DBULK');
        assert.notEqual(dmiDiag, undefined);
        assert.equal(dmiDiag?.severity, 'error');
        assert.equal(dmiDiag?.line, 4);
    });

    it('detects shared J and Pol spintronics register conflict unless one torque is disabled', () => {
        const conflictingScript = [
            'Msat = 800e3',
            'Aex = 13e-12',
            'Pol = 0.35',
            'FixedLayer = vector(0, -1, 0)',
            'J = vector(1e11, 0, 1e11)',
        ].join('\n');

        const repConflict = analyzeMx3Script(conflictingScript);
        assertNoNonFiniteAnywhere(repConflict);
        assert.equal(repConflict.spintronicsConflict.hasConflict, true);
        const spDiag = repConflict.diagnostics.find(
            (d) => d.code === 'MX3_SPINTRONICS_REGISTER_CONFLICT',
        );
        assert.notEqual(spDiag, undefined);
        assert.equal(spDiag?.severity, 'error');

        const resolvedScript = `${conflictingScript}\nDisableZhangLiTorque = true`;
        const repResolved = analyzeMx3Script(resolvedScript);
        assertNoNonFiniteAnywhere(repResolved);
        assert.equal(repResolved.spintronicsConflict.hasConflict, false);
        assert.equal(
            repResolved.diagnostics.some((d) => d.code === 'MX3_SPINTRONICS_REGISTER_CONFLICT'),
            false,
        );
    });

    it('detects unphysical Gilbert damping alpha <= 0 and alpha > 1', () => {
        const repZero = analyzeMx3Script('Msat = 800e3\nAex = 13e-12\nalpha = 0');
        assertNoNonFiniteAnywhere(repZero);
        const dZero = repZero.diagnostics.find((d) => d.code === 'MX3_UNPHYSICAL_ALPHA');
        assert.equal(dZero?.severity, 'error');
        assert.equal(dZero?.line, 3);

        const repNeg = analyzeMx3Script('Msat = 800e3\nAex = 13e-12\nalpha = -0.01');
        assertNoNonFiniteAnywhere(repNeg);
        const dNeg = repNeg.diagnostics.find((d) => d.code === 'MX3_UNPHYSICAL_ALPHA');
        assert.equal(dNeg?.severity, 'error');

        const repHigh = analyzeMx3Script('Msat = 800e3\nAex = 13e-12\nalpha = 2.5');
        assertNoNonFiniteAnywhere(repHigh);
        const dHigh = repHigh.diagnostics.find((d) => d.code === 'MX3_UNPHYSICAL_ALPHA');
        assert.equal(dHigh?.severity, 'warning');
    });

    it('detects DefRegion and .SetRegion uint8 overflow (< 0 or >= 256)', () => {
        const script = [
            'Msat = 800e3',
            'Aex = 13e-12',
            'DefRegion(0, xrange(-50e-9, 0))',
            'DefRegion(255, xrange(0, 50e-9))',
            'DefRegion(256, circle(40e-9))',
            'Msat.SetRegion(-1, 600e3)',
            'Msat.SetRegion(255, 750e3)',
        ].join('\n');

        const rep = analyzeMx3Script(script);
        assertNoNonFiniteAnywhere(rep);
        const overflows = rep.diagnostics.filter((d) => d.code === 'MX3_REGION_INDEX_OVERFLOW');
        assert.equal(overflows.length, 2);
        assert.equal(overflows[0]?.line, 5);
        assert.equal(overflows[0]?.severity, 'error');
        assert.equal(overflows[1]?.line, 6);
        assert.equal(overflows[1]?.severity, 'error');

        const infoOverride = rep.diagnostics.find((d) => d.code === 'MX3_REGION_OVERRIDES_PRESENT');
        assert.notEqual(infoOverride, undefined);
    });

    it('detects marginal cell resolution warning (0.50 <= maxCell/l_min <= 0.75) and tracks assumed defaults', () => {
        // Permalloy (Ku1 omitted -> default 0): l_ex ~ 5.6858 nm. With dx = 3.5 nm, ratio ~ 0.6155 in [0.50, 0.75].
        const script = [
            'SetGridsize(128, 128, 1)',
            'SetCellsize(3.5e-9, 3.5e-9, 1e-9)',
            'Msat = 800e3',
            'Aex = 13e-12',
        ].join('\n');

        const rep = analyzeMx3Script(script);
        assertNoNonFiniteAnywhere(rep);
        assert.equal(rep.mesh?.resolutionGrade, 'warn');
        const warnDiag = rep.diagnostics.find((d) => d.code === 'MX3_CELL_RESOLUTION_WARN');
        assert.notEqual(warnDiag, undefined);
        assert.equal(warnDiag?.severity, 'warning');
        assert.equal(warnDiag?.line, 2);
        assert.equal(rep.assumedDefaults.some((s) => s.startsWith('Ku1 = 0')), true);
        assert.equal(rep.assumedDefaults.some((s) => s.startsWith('Dind = 0')), true);
        assert.equal(rep.assumedDefaults.some((s) => s.startsWith('Dbulk = 0')), true);
        assert.equal(rep.assumedDefaults.some((s) => s.startsWith('SetPBC(0, 0, 0)')), true);
        assert.equal(rep.guidedMeshAdvisor?.triggered, true);
        assert.equal(rep.guidedMeshAdvisor?.suggestion?.after.resolutionGrade, 'pass');
    });
});

describe('Guided Mesh Advisor: Box-Preserving 7-Smooth Mesh Repair', () => {
    it('repairs a coarse non-7-smooth PMA+DMI mesh to pass resolution while preserving exact Lx, Ly, Lz', () => {
        const coarseScript = [
            'SetGridsize(137, 100, 1)',
            'SetCellsize(6e-9, 8e-9, 1e-9)',
            'Msat = 900e3',
            'Aex = 12e-12',
            'Ku1 = 1.1e6',
            'Dind = 1.8e-3',
            'alpha = 0.03',
        ].join('\n');

        const rep = analyzeMx3Script(coarseScript);
        assertNoNonFiniteAnywhere(rep);

        const advisor = rep.guidedMeshAdvisor;
        assert.notEqual(advisor, null);
        assert.equal(advisor?.valid, true);
        assert.equal(advisor?.triggered, true);

        const sug = advisor!.suggestion!;
        assert.notEqual(sug, null);
        assert.equal(sug.before.resolutionGrade, 'fail');
        assert.equal(sug.before.allSevenSmooth, false);

        // Verify 7-smooth grid dimensions on repaired mesh
        assert.equal(isSevenSmooth(sug.after.Nx), true);
        assert.equal(isSevenSmooth(sug.after.Ny), true);
        assert.equal(isSevenSmooth(sug.after.Nz), true);
        assert.equal(sug.after.allSevenSmooth, true);

        // Verify exact physical box preservation within float64 machine precision
        const expectedLx = 137 * 6e-9;
        const expectedLy = 100 * 8e-9;
        const expectedLz = 1 * 1e-9;
        assertApprox(sug.after.Nx * sug.after.dx, expectedLx, 1e-14, 'Lx preserved');
        assertApprox(sug.after.Ny * sug.after.dy, expectedLy, 1e-14, 'Ly preserved');
        assertApprox(sug.after.Nz * sug.after.dz, expectedLz, 1e-14, 'Lz preserved');

        // Verify upgraded resolution grade, domain-wall sampling, and aspect ratio
        assert.equal(sug.after.resolutionGrade, 'pass');
        assert.equal(
            (sug.afterMeshDiagnostics.cells_per_DW.value ?? 0) >= 6,
            true,
            'Expected >= 6 cells across delta_DW',
        );
        assert.equal(
            (sug.afterMeshDiagnostics.dtheta_max_deg.value ?? 999) <= 15.001,
            true,
            'Expected dtheta_max <= 15 deg',
        );
        assert.equal(
            (sug.afterMeshDiagnostics.cellAspectRatio.value ?? 999) <= 4,
            true,
            'Expected cellAspectRatio <= 4',
        );

        // Paste suggested mx3Snippet back into the script and verify advisor no longer triggers!
        const repairedScript = [
            sug.mx3Snippet,
            'Msat = 900e3',
            'Aex = 12e-12',
            'Ku1 = 1.1e6',
            'Dind = 1.8e-3',
            'alpha = 0.03',
        ].join('\n');
        const repAfter = analyzeMx3Script(repairedScript);
        assertNoNonFiniteAnywhere(repAfter);
        assert.equal(repAfter.counts.error, 0);
        assert.equal(repAfter.counts.warning, 0);
        assert.equal(repAfter.guidedMeshAdvisor?.triggered, false);
    });

    it('adjusts only prime Nx = 137 to nearest 7-smooth neighbor when cell resolution already passes', () => {
        const res = computeGuidedMeshAdvisor({
            Nx: 137,
            Ny: 128,
            Nz: 1,
            dx: 2e-9,
            dy: 2e-9,
            dz: 1e-9,
            statics: {
                M_s: 800e3,
                A_ex: 13e-12,
                K_u1: 0,
            },
        });
        assertNoNonFiniteAnywhere(res);
        assert.equal(res.valid, true);
        assert.equal(res.triggered, true);

        const sug = res.suggestion!;
        assert.equal(sug.before.resolutionGrade, 'pass');
        assert.equal(sug.after.Nx, 135); // nearest 7-smooth to 137 (distance 2 vs 140 distance 3), keeping dx ~ 2.03 nm < 0.45 * 5.69 nm
        assert.equal(sug.after.Ny, 128);
        assert.equal(sug.after.Nz, 1);
        assert.equal(isSevenSmooth(sug.after.Nx), true);
        assert.equal(sug.after.resolutionGrade, 'pass');
        assertApprox(sug.after.Nx * sug.after.dx, 137 * 2e-9, 1e-14, 'Lx preserved on prime fix');
    });

    it('enforces the 0.25 nm atomic lattice floor when continuum scales become sub-atomic', () => {
        const res = computeGuidedMeshAdvisor({
            Nx: 32,
            Ny: 32,
            Nz: 1,
            dx: 1e-9,
            dy: 1e-9,
            dz: 0.5e-9,
            statics: {
                M_s: 2.0e6,
                A_ex: 1e-13,
                K_u1: 2.0e7,
            },
        });
        assertNoNonFiniteAnywhere(res);
        assert.equal(res.valid, true);
        assert.equal(res.triggered, true);
        assert.equal(res.suggestion?.atomicFloorReached, true);
        assert.equal(res.suggestion?.targetLateralCellSize, 0.25e-9);
        assert.equal((res.suggestion?.notes.length ?? 0) >= 1, true);
    });

    it('never coarsens prime Nx > 65536 down to 65536 when lower 7-smooth neighbor would exceed targetMaxD', () => {
        // Permalloy: l_ex ~ 5.685796 nm -> 0.45 * l_ex ~ 2.558608 nm, 0.50 * l_ex ~ 2.842898 nm.
        // Choose Nx = 66001 (prime > 65536) with dx = 2.558e-9 (< 0.45 * l_ex, pass).
        // Clamping down to 65536 would bump dx to 2.576e-9; upgrading to 66528? Wait: 65856 gives 2.5636e-9 (> 2.5586e-9),
        // so lowerFits is false and advisor MUST upgrade above 66001 (to 66355? 67200) rather than shrinking to 65536!
        const res = computeGuidedMeshAdvisor({
            Nx: 66001,
            Ny: 64,
            Nz: 1,
            dx: 2.558e-9,
            dy: 2.0e-9,
            dz: 1.0e-9,
            statics: {
                M_s: 800e3,
                A_ex: 13e-12,
                K_u1: 0,
            },
        });
        assertNoNonFiniteAnywhere(res);
        assert.equal(res.valid, true);
        assert.equal(res.triggered, true);
        const sug = res.suggestion!;
        assert.equal(isSevenSmooth(sug.after.Nx), true);
        assert.equal(sug.after.Nx > 66001, true, `Expected Nx > 66001, got ${sug.after.Nx}`);
        assert.equal(sug.after.dx <= 2.558e-9, true);
        assert.equal(sug.after.resolutionGrade, 'pass');
        assertApprox(sug.after.Nx * sug.after.dx, 66001 * 2.558e-9, 1e-14, 'Lx preserved at >65536');
    });
});

describe('Adversarial Security, Prototype-Collision, Deep-Nesting & Stage 1 Multi-Mode Round-Trips', () => {
    it('prevents Object.prototype collisions (constructor, toString, valueOf, hasOwnProperty, __proto__) in variables and parameters', () => {
        const script = [
            'constructor := 128',
            'toString := 64',
            'valueOf := 2e-9',
            'hasOwnProperty := 1',
            '__proto__ := 42',
            'SetGridsize(constructor, toString, hasOwnProperty)',
            'SetCellsize(valueOf, valueOf, 1e-9)',
            'Msat = __proto__ * 1e4',
            'Aex = 13e-12',
        ].join('\n');

        const parsed = parseMx3Script(script);
        assertNoNonFiniteAnywhere(parsed);
        assert.equal(parsed.skipped.length, 0);
        assert.equal(Object.getPrototypeOf(parsed.scalars), Object.prototype);
        assert.equal(Object.prototype.hasOwnProperty.call(parsed.scalars, '__proto__'), true);
        assert.equal(parsed.scalars['__proto__'], 42);
        assert.equal(parsed.scalars['constructor'], 128);
        assert.equal(parsed.scalars['toString'], 64);
        assert.deepEqual(parsed.extracted.grid, { Nx: 128, Ny: 64, Nz: 1, line: 6 });
        assert.equal(parsed.extracted.Msat?.value, 420e3);
    });

    it('survives deep unary chains and deeply nested parentheses without stack-overflow RangeError', () => {
        const deepUnary = `${'-'.repeat(5001)}2.5`;
        const rUnary = evaluateMx3Arithmetic(deepUnary);
        assertNoNonFiniteAnywhere(rUnary);
        assert.equal(rUnary.ok, true);
        assert.equal(rUnary.value, -2.5);

        const deepParens = `${'('.repeat(2000)}1 + 2${')'.repeat(2000)}`;
        const rParens = evaluateMx3Arithmetic(deepParens);
        assertNoNonFiniteAnywhere(rParens);
        assert.equal(rParens.ok, false);
        assert.equal(rParens.reason, 'syntax-error');

        const deepVecScript = `B_ext = ${'-'.repeat(1001)}vector(0, 0, 0.25)`;
        const parsedVec = parseMx3Script(deepVecScript);
        assertNoNonFiniteAnywhere(parsedVec);
        assert.deepEqual(parsedVec.extracted.B_ext?.value, [0, 0, -0.25]);

        assertNoNonFiniteAnywhere(evaluateMx3Arithmetic('x + 1', null as unknown as Record<string, number>));
        assertNoNonFiniteAnywhere(analyzeMx3Diagnostics(null as unknown as string));
        assertNoNonFiniteAnywhere(computeGuidedMeshAdvisor(null as unknown as Parameters<typeof computeGuidedMeshAdvisor>[0]));
    });

    it('handles compound assignments (+=, *=, ++, --), invalidates stale top-level parameter overwrites, and recovers after missing-brace headers', () => {
        const compoundScript = [
            'nx := 64',
            'nx *= 2',
            'nx++',
            'nx--',
            'Msat = 400e3',
            'Msat += 400e3',
            'SetGridsize(nx, 128, 1)',
        ].join('\n');
        const rComp = parseMx3Script(compoundScript);
        assertNoNonFiniteAnywhere(rComp);
        assert.equal(rComp.skipped.length, 0);
        assert.equal(rComp.scalars['nx'], 128);
        assert.equal(rComp.extracted.Msat?.value, 800e3);
        assert.deepEqual(rComp.extracted.grid, { Nx: 128, Ny: 128, Nz: 1, line: 7 });

        // Top-level parameter overwritten by unresolved identifier must NOT keep stale earlier value
        const staleOverwrite = [
            'Msat = 800e3',
            'SetGridsize(64, 64, 1)',
            'Msat = unresolvedLaterMsat',
            'SetGridsize(unresolvedNx, 64, 1)',
        ].join('\n');
        const rStale = parseMx3Script(staleOverwrite);
        assertNoNonFiniteAnywhere(rStale);
        assert.equal(rStale.extracted.Msat, undefined);
        assert.equal(rStale.extracted.grid, undefined);

        // Malformed `for` missing `{` on line 1 must not swallow top-level `Msat = 800e3` on line 2
        const missingBrace = [
            'for i := 0; i < 10; i++',
            'Msat = 800e3',
            'if Msat > 0',
            '{\n    Msat = 1e6\n}',
        ].join('\n');
        const rBrace = parseMx3Script(missingBrace);
        assertNoNonFiniteAnywhere(rBrace);
        assert.equal(rBrace.extracted.Msat?.value, 800e3);
        assert.equal(rBrace.skipped[0]?.kind, 'syntax-error');
        assert.equal(rBrace.skipped[1]?.reason, 'control-flow-if');
    });

    it('detects zero-magnitude AnisU = vector(0, 0, 0) with non-zero Ku1 and round-trips Stage 1 SOT custom-field, Zhang-Li, and FMR scripts', () => {
        const zeroAnis = analyzeMx3Script('Msat = 800e3\nAex = 13e-12\nKu1 = 500e3\nAnisU = vector(0, 0, 0)');
        assertNoNonFiniteAnywhere(zeroAnis);
        assert.equal(
            zeroAnis.diagnostics.some(
                (d) => d.code === 'MX3_INVALID_MATERIAL_PARAMETER' && d.severity === 'error' && d.line === 4,
            ),
            true,
        );

        const genCustomSotZlFmr = generateMx3Script({
            grid: { Nx: 128, Ny: 128, Nz: 1, dx: 2e-9, dy: 2e-9, dz: 1e-9 },
            material: {
                M_s: 800e3,
                A_ex: 13e-12,
                K_u1: 0,
                anisU: [1, 0, 0],
                alpha: 0.01,
            },
            sot: {
                mode: 'both',
                J: 1e11,
                theta_SH: 0.1,
                eta_FL: 0.02,
                t_FM: 1e-9,
            },
            zhangLi: {
                J_vec: [5e11, 0, 0],
                Pol: 0.4,
                xi: 0.02,
            },
            fmr: {
                B_static: [0.1, 0, 0],
                rfDirection: [0, 1, 0],
                B_rf: 1e-3,
                f_max: 25e9,
                t_0: 0.5e-9,
                dt_sample: 10e-12,
                T_total: 4e-9,
            },
        });
        assert.equal(genCustomSotZlFmr.valid, true);
        const rep = analyzeMx3Script(genCustomSotZlFmr.script);
        assertNoNonFiniteAnywhere(rep);
        assert.equal(rep.counts.error, 0);
        assert.equal(rep.spintronicsConflict.hasConflict, false);
        assert.equal(rep.parseResult.extracted.hasCustomFieldTerm, true);
        assert.equal(
            rep.diagnostics.some((d) => d.code === 'MX3_PARSE_ERROR'),
            false,
        );
    });

    it('preserves -vector(...) evaluation errors, rejects spaced "+ +", recovers from unclosed-paren headers, and aligns SetPBC aharoni-prism demag with Stage 1', () => {
        // 1. Unary minus before invalid or dividing-by-zero vector(...) must emit evaluation-error & MX3_PARSE_ERROR
        const negVecDiv0 = analyzeMx3Script('Msat = 800e3\nAex = 13e-12\nB_ext = -vector(0, 0, 1 / 0)');
        assertNoNonFiniteAnywhere(negVecDiv0);
        assert.equal(negVecDiv0.parseResult.skipped[0]?.kind, 'evaluation-error');
        assert.equal(negVecDiv0.parseResult.skipped[0]?.reason, 'division-by-zero');
        assert.equal(
            negVecDiv0.diagnostics.some((d) => d.code === 'MX3_PARSE_ERROR' && d.line === 3),
            true,
        );

        const negVecArity = analyzeMx3Script('Msat = 800e3\nAex = 13e-12\nB_ext = -vector(1, 2)');
        assertNoNonFiniteAnywhere(negVecArity);
        assert.equal(negVecArity.parseResult.skipped[0]?.reason, 'invalid-argument');
        assert.equal(
            negVecArity.diagnostics.some((d) => d.code === 'MX3_PARSE_ERROR' && d.line === 3),
            true,
        );

        // 2. Spaced `nx + +;` is a syntax error (NOT postfix `nx++`), while `b := nx + +\n5` is valid Go line continuation `64 + (+5) = 69`
        const spacedInc = parseMx3Script('nx := 64\nnx + +;\nSetGridsize(nx, 64, 1)\nb := nx + +\n5');
        assertNoNonFiniteAnywhere(spacedInc);
        assert.equal(spacedInc.scalars['nx'], 64);
        assert.equal(spacedInc.scalars['b'], 69);
        assert.deepEqual(spacedInc.extracted.grid, { Nx: 64, Ny: 64, Nz: 1, line: 3 });
        assert.equal(spacedInc.skipped.length, 1);
        assert.equal(spacedInc.skipped[0]?.kind, 'syntax-error');

        // 3. Malformed `if (` with unclosed `(` must not swallow following top-level assignments
        const unclosedHeader = parseMx3Script(
            'if (x > 0\nMsat = 800e3\nAex = 13e-12\nif (y > 0 {\n    Msat = 1e6\n}',
        );
        assertNoNonFiniteAnywhere(unclosedHeader);
        assert.equal(unclosedHeader.extracted.Msat?.value, 800e3);
        assert.equal(unclosedHeader.extracted.Aex?.value, 13e-12);
        assert.equal(unclosedHeader.skipped[0]?.kind, 'syntax-error');
        assert.equal(unclosedHeader.skipped[1]?.kind, 'syntax-error');

        // 4. FIXEDLAYER_TOP / FIXEDLAYER_BOTTOM assignable to variables; non-integer SetSolver / ThermSeed rejected; GammaLL <= 0 caught
        const fixedPosScript = parseMx3Script(
            'pos := FIXEDLAYER_BOTTOM\nFixedLayerPosition = pos\nSetSolver(2.5)\nThermSeed(3.14)',
        );
        assertNoNonFiniteAnywhere(fixedPosScript);
        assert.equal(fixedPosScript.extracted.FixedLayerPosition?.value, 'FIXEDLAYER_BOTTOM');
        assert.equal(fixedPosScript.extracted.SetSolver, undefined);
        assert.equal(fixedPosScript.extracted.ThermSeed, undefined);
        assert.equal(fixedPosScript.skipped.length, 2);

        const badGamma = analyzeMx3Script('Msat = 800e3\nAex = 13e-12\nGammaLL = -1.76e11\nEnableDemag = false');
        assertNoNonFiniteAnywhere(badGamma);
        assert.equal(
            badGamma.diagnostics.some(
                (d) => d.code === 'MX3_INVALID_MATERIAL_PARAMETER' && d.line === 3,
            ),
            true,
        );
        assert.equal(
            badGamma.assumedDefaults.some((s) => s.includes('EnableDemag = false')),
            true,
        );

        // 5. SetPBC(8, 8, 0) + aharoni-prism integrates across (2*8 + 1) = 17 periodic lateral images matching Stage 1 codegen.ts
        const pbcPrismRep = analyzeMx3Script(
            'SetGridsize(32, 32, 16)\nSetCellsize(2e-9, 2e-9, 2e-9)\nSetPBC(8, 8, 0)\nMsat = 800e3\nAex = 13e-12',
            { demagMode: 'aharoni-prism' },
        );
        assertNoNonFiniteAnywhere(pbcPrismRep);
        const expectedPbcDemag = computeAharoniPrism(17 * 64e-9, 17 * 64e-9, 32e-9);
        assertApprox(
            pbcPrismRep.statics?.demag.Nz.value,
            expectedPbcDemag.Nz.value!,
            1e-14,
            'SetPBC aharoni-prism Nz',
        );

        // 6. aharoni-prism without SetGridsize/SetCellsize falls back cleanly to thin-film with assumedDefaults note
        const noBoxPrismRep = analyzeMx3Script('Msat = 800e3\nAex = 13e-12', {
            demagMode: 'aharoni-prism',
        });
        assertNoNonFiniteAnywhere(noBoxPrismRep);
        assert.equal(noBoxPrismRep.statics?.valid, true);
        assert.equal(
            noBoxPrismRep.assumedDefaults.some((s) => s.includes('thin-film fallback')),
            true,
        );
    });

    it('handles multiline leading-operator if conditions, top-level unclosed-( recovery, unterminated unknown blocks, and bounded snippet slicing', () => {
        // 1. Multiline parenthesized & unparenthesized `if` / `else if` starting continuation lines with `&&` / `||`
        const multilineIfScript = [
            'Msat = 800e3',
            'Aex = 13e-12',
            'if (Msat > 500e3',
            '    && Aex > 1e-12) {',
            '    Msat = 1.5e6',
            '} else if (Msat > 100e3',
            '    || Aex > 0)',
            '{',
            '    Aex = 99e-12',
            '}',
            'if Msat > 500e3',
            '    && Aex > 1e-12 {',
            '    Msat = 2.5e6',
            '}',
        ].join('\n');
        const parsedMultiIf = parseMx3Script(multilineIfScript);
        assertNoNonFiniteAnywhere(parsedMultiIf);
        assert.equal(parsedMultiIf.extracted.Msat?.value, 800e3);
        assert.equal(parsedMultiIf.extracted.Aex?.value, 13e-12);
        assert.equal(parsedMultiIf.skipped.length, 2);
        assert.equal(parsedMultiIf.skipped[0]?.kind, 'control-flow');
        assert.equal(parsedMultiIf.skipped[0]?.reason, 'control-flow-if');
        assert.equal(parsedMultiIf.skipped[1]?.kind, 'control-flow');
        assert.equal(parsedMultiIf.skipped[1]?.reason, 'control-flow-if');

        // 2. Top-level unclosed `(` on line 1 recovers immediately on line 2 (with or without trailing comma / semicolon)
        const unclosedCallScript = [
            'SetGridsize(64, 64, 1',
            'Msat = 800e3',
            'Aex = 13e-12',
            'alpha = 0',
        ].join('\n');
        const repUnclosed = analyzeMx3Script(unclosedCallScript);
        assertNoNonFiniteAnywhere(repUnclosed);
        assert.equal(repUnclosed.parseResult.extracted.Msat?.value, 800e3);
        assert.equal(repUnclosed.parseResult.extracted.Aex?.value, 13e-12);
        assert.equal(repUnclosed.parseResult.extracted.alpha?.value, 0);
        assert.equal(repUnclosed.parseResult.skipped[0]?.kind, 'syntax-error');
        assert.equal(repUnclosed.parseResult.skipped[0]?.line, 1);
        assert.equal(
            repUnclosed.diagnostics.some((d) => d.code === 'MX3_UNPHYSICAL_ALPHA' && d.line === 4),
            true,
        );

        const unclosedTrailingComma = parseMx3Script(
            'SetGridsize(64, 64,\nMsat = 750e3\nSetCellsize(2e-9, 2e-9, 1e-9; Aex = 11e-12',
        );
        assertNoNonFiniteAnywhere(unclosedTrailingComma);
        assert.equal(unclosedTrailingComma.extracted.Msat?.value, 750e3);
        assert.equal(unclosedTrailingComma.extracted.Aex?.value, 11e-12);
        assert.equal(unclosedTrailingComma.skipped.length, 2);
        assert.equal(unclosedTrailingComma.skipped[0]?.kind, 'syntax-error');
        assert.equal(unclosedTrailingComma.skipped[1]?.kind, 'syntax-error');

        // Valid multiline calls and leading-operator parenthesized arithmetic must continue working
        const validMultilineExprs = [
            'x := (1',
            '    + 2',
            ')',
            'y := (',
            '    (x + 1)',
            '    * (10 + 6)',
            ')',
            'SetGridsize(',
            '    y,',
            '    64,',
            '    1',
            ')',
            'SetCellsize(',
            '    2e-9,',
            '    2e-9,',
            '    1e-9,',
            ')',
        ].join('\n');
        const parsedMultiline = parseMx3Script(validMultilineExprs);
        assertNoNonFiniteAnywhere(parsedMultiline);
        assert.equal(parsedMultiline.skipped.length, 0);
        assert.equal(parsedMultiline.scalars['x'], 3);
        assert.equal(parsedMultiline.scalars['y'], 64);
        assert.deepEqual(parsedMultiline.extracted.grid, { Nx: 64, Ny: 64, Nz: 1, line: 8 });
        assertApprox(parsedMultiline.extracted.cellSize?.dx, 2e-9, 1e-14, 'multiline dx');

        // 3. Unterminated unknown block (`switch x { ...`) must be classified as 'syntax-error' (not 'control-flow')
        const closedSwitch = parseMx3Script('Msat = 800e3\nswitch x {\n    Msat = 1e6\n}');
        assert.equal(closedSwitch.extracted.Msat?.value, 800e3);
        assert.equal(closedSwitch.skipped[0]?.kind, 'control-flow');

        const unclosedSwitch = analyzeMx3Script('Msat = 800e3\nswitch x {\n    Msat = 1e6');
        assertNoNonFiniteAnywhere(unclosedSwitch);
        assert.equal(unclosedSwitch.parseResult.extracted.Msat?.value, 800e3);
        assert.equal(unclosedSwitch.parseResult.skipped[0]?.kind, 'syntax-error');
        assert.equal(
            unclosedSwitch.diagnostics.some((d) => d.code === 'MX3_PARSE_ERROR' && d.line === 2),
            true,
        );

        const unclosedParenBlock = parseMx3Script('Msat = 800e3\nswitch (x {\n    Msat = 1e6\n}');
        assert.equal(unclosedParenBlock.extracted.Msat?.value, 800e3);
        assert.equal(unclosedParenBlock.skipped[0]?.kind, 'syntax-error');

        // 4. Bounded O(maxLen) snippet extraction on multi-megabyte unterminated block comment
        const hugeUnclosedComment = `Msat = 800e3\n/* start comment ${'x '.repeat(500_000)}`;
        const parsedHugeComment = parseMx3Script(hugeUnclosedComment);
        assertNoNonFiniteAnywhere(parsedHugeComment);
        assert.equal(parsedHugeComment.extracted.Msat?.value, 800e3);
        assert.equal(parsedHugeComment.skipped.length, 1);
        assert.equal(parsedHugeComment.skipped[0]!.statement.length <= 140, true);
        assert.equal(parsedHugeComment.skipped[0]!.statement.endsWith('...'), true);
    });

    it('reports errors on !statics.valid, !mesh.valid, athermal invalid SetSolver, bad EdgeSmooth, and refines >65536 non-7-smooth grids upward', () => {
        // 1. Overflowing core statics (Msat = 1e200 or Ku1 = 1e308 / Msat = 1e-10) MUST emit MX3_INVALID_MATERIAL_PARAMETER error
        for (const badStaticsScript of [
            'Msat = 1e200\nAex = 13e-12',
            'Msat = 1e-10\nAex = 13e-12\nKu1 = 1e308',
        ]) {
            const rep = analyzeMx3Script(badStaticsScript);
            assertNoNonFiniteAnywhere(rep);
            assert.equal(rep.statics?.valid, false);
            assert.equal(rep.counts.error >= 1, true);
            assert.equal(
                rep.diagnostics.some(
                    (d) => d.code === 'MX3_INVALID_MATERIAL_PARAMETER' && d.severity === 'error',
                ),
                true,
            );
        }

        // 2. Overflowing or underflowing mesh dimensions (Lx = Nx * dx overflow or V_cell = dx*dy*dz underflow) MUST emit MX3_CELL_RESOLUTION_FAIL error
        for (const badMeshScript of [
            'SetGridsize(100000, 100000, 1)\nSetCellsize(1e305, 1e305, 1)\nMsat = 800e3\nAex = 13e-12',
            'SetGridsize(64, 64, 1)\nSetCellsize(1e-150, 1e-150, 1e-150)\nMsat = 800e3\nAex = 13e-12',
        ]) {
            const rep = analyzeMx3Script(badMeshScript);
            assertNoNonFiniteAnywhere(rep);
            assert.equal(rep.statics?.valid, true);
            assert.equal(rep.mesh?.valid, false);
            assert.equal(rep.counts.error >= 1, true);
            assert.equal(
                rep.diagnostics.some(
                    (d) => d.code === 'MX3_CELL_RESOLUTION_FAIL' && d.severity === 'error',
                ),
                true,
            );
        }

        // 3. Out-of-range SetSolver IDs (outside 1..6) when Temp is omitted or 0, plus negative or non-integer EdgeSmooth
        for (const badSolverScript of [
            'Msat = 800e3\nAex = 13e-12\nSetSolver(0)',
            'Msat = 800e3\nAex = 13e-12\nTemp = 0\nSetSolver(7)',
            'Msat = 800e3\nAex = 13e-12\nSetSolver(-1)',
        ]) {
            const rep = analyzeMx3Script(badSolverScript);
            assertNoNonFiniteAnywhere(rep);
            assert.equal(
                rep.diagnostics.some(
                    (d) => d.code === 'MX3_INVALID_MATERIAL_PARAMETER' && d.severity === 'error',
                ),
                true,
            );
        }
        const validAthermalSolver = analyzeMx3Script('Msat = 800e3\nAex = 13e-12\nSetSolver(5)\nEdgeSmooth = 8');
        assert.equal(validAthermalSolver.counts.error, 0);

        for (const badEdgeSmoothScript of [
            'Msat = 800e3\nAex = 13e-12\nEdgeSmooth = -4',
            'Msat = 800e3\nAex = 13e-12\nEdgeSmooth = 2.5',
        ]) {
            const rep = analyzeMx3Script(badEdgeSmoothScript);
            assertNoNonFiniteAnywhere(rep);
            assert.equal(
                rep.diagnostics.some(
                    (d) =>
                        d.code === 'MX3_INVALID_MATERIAL_PARAMETER' &&
                        d.severity === 'error' &&
                        d.line === 3,
                ),
                true,
            );
        }

        // 4. Underresolved non-7-smooth Nx = 70001 (> 65536) with dx > targetMaxD MUST refine upward to 70560 (never coarsen to 70000)
        const largeUnderresolved = computeGuidedMeshAdvisor({
            Nx: 70001,
            Ny: 64,
            Nz: 1,
            dx: 3.0e-9,
            dy: 2.0e-9,
            dz: 1.0e-9,
            statics: {
                M_s: 800e3,
                A_ex: 13e-12,
                K_u1: 0,
            },
        });
        assertNoNonFiniteAnywhere(largeUnderresolved);
        assert.equal(largeUnderresolved.valid, true);
        assert.equal(largeUnderresolved.triggered, true);
        assert.equal(largeUnderresolved.suggestion!.after.Nx, 70560);
        assert.equal(isSevenSmooth(largeUnderresolved.suggestion!.after.Nx), true);
        assert.equal(largeUnderresolved.suggestion!.after.dx < 3.0e-9, true);
        assert.equal(
            largeUnderresolved.suggestion!.notes.some((n) => n.includes('capped at 70560')),
            true,
        );

        // 5. Tall Z-column hitting nzRec === 65536 emits the per-axis cap note for Nz as well
        const zCappedAdvisor = computeGuidedMeshAdvisor({
            Nx: 16,
            Ny: 16,
            Nz: 1000,
            dx: 2.0e-9,
            dy: 2.0e-9,
            dz: 200.0e-9,
            statics: {
                M_s: 800e3,
                A_ex: 13e-12,
                K_u1: 0,
            },
        });
        assertNoNonFiniteAnywhere(zCappedAdvisor);
        assert.equal(zCappedAdvisor.suggestion!.after.Nz, 65536);
        assert.equal(
            zCappedAdvisor.suggestion!.notes.some((n) => n.includes('capped at 65536')),
            true,
        );
    });

    it('round-trips Stage 2 topology.ts buildTopologyMx3Hint and skyrmionVariational.ts mx3Advisor snippets through analyzeMx3Script', () => {
        // 1. topology.ts native snippets (including .Transl) and cell-wise coordinateRecipeSnippet across texture classes
        const baseHeader = [
            'Nx := 128',
            'Ny := 128',
            'Nz := 1',
            'dx := 1.0e-9',
            'dy := 1.0e-9',
            'dz := 0.8e-9',
            'SetGridsize(Nx, Ny, Nz)',
            'SetCellsize(dx, dy, dz)',
            'Msat = 580e3',
            'Aex = 15e-12',
            'Ku1 = 1.3e6',
            'AnisU = vector(0, 0, 1)',
            'Dind = 3.0e-3',
            'alpha = 0.1',
        ].join('\n');

        const topologyAnsatze = [
            {
                polarity: -1 as const,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: 15e-9,
                centerX: 10e-9,
                centerY: -5e-9,
            },
            {
                polarity: 1 as const,
                vorticity: 1,
                helicityRad: 0.5 * Math.PI,
                characteristicRadius: 15e-9,
            },
            {
                polarity: 1 as const,
                vorticity: -1,
                helicityRad: 0.25 * Math.PI,
                characteristicRadius: 18e-9,
            },
            {
                polarity: -1 as const,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: 18e-9,
                windingMode: 'meron' as const,
            },
            {
                polarity: 1 as const,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: 18e-9,
                inPlaneRotation: true,
                inPlaneAzimuthRad: 0.35,
            },
        ];

        for (const ansatz of topologyAnsatze) {
            const hint = buildTopologyMx3Hint(ansatz);
            assert.notEqual(hint, null);
            if (hint!.nativeSnippet !== null) {
                const nativeRep = analyzeMx3Script(`${baseHeader}\n${hint!.nativeSnippet}`);
                assertNoNonFiniteAnywhere(nativeRep);
                assert.equal(nativeRep.counts.error, 0);
                assert.equal(nativeRep.counts.warning, 0);
                assert.equal(
                    nativeRep.diagnostics.some((d) => d.code === 'MX3_PARSE_ERROR'),
                    false,
                );
                assert.equal(nativeRep.guidedMeshAdvisor?.triggered, false);
            }

            const recipeRep = analyzeMx3Script(`${baseHeader}\n${hint!.coordinateRecipeSnippet}`);
            assertNoNonFiniteAnywhere(recipeRep);
            assert.equal(recipeRep.counts.error, 0);
            assert.equal(recipeRep.counts.warning, 0);
            assert.equal(
                recipeRep.diagnostics.some((d) => d.code === 'MX3_PARSE_ERROR'),
                false,
            );
            assert.equal(
                recipeRep.diagnostics.some((d) => d.code === 'MX3_SKIPPED_CONTROL_FLOW'),
                true,
            );
            assert.equal(recipeRep.guidedMeshAdvisor?.triggered, false);
        }

        // 2. skyrmionVariational.ts mx3Advisor round-trips for interfacial Neel (Co/Pt) and bulk Bloch (FeGe) equilibria
        const skyrmionCases = [
            {
                A: 15e-12,
                K_u: 1.3e6,
                M_s: 0.58e6,
                t: 0.4e-9,
                D_ind: 4.0e-3,
                D_bulk: 0.0,
                B_z: 0.05,
                polarity: -1 as const,
                helicityMode: 'neel' as const,
            },
            {
                A: 8.78e-12,
                K_u: 0.15e6,
                M_s: 0.384e6,
                t: 20e-9,
                D_ind: 0.0,
                D_bulk: 1.58e-3,
                B_z: 0.15,
                polarity: -1 as const,
                helicityMode: 'free' as const,
            },
            {
                A: 10e-12,
                K_u: 0.3e6,
                M_s: 0.55e6,
                t: 80e-9,
                D_ind: 0.0,
                D_bulk: 0.0,
                B_z: 0.16,
                polarity: -1 as const,
                helicityMode: 'neel' as const,
            },
        ];

        for (const skIn of skyrmionCases) {
            const solved = solveSkyrmionVariational(skIn);
            assertNoNonFiniteAnywhere(solved);
            assert.notEqual(solved.mx3Advisor, null);
            const adv = solved.mx3Advisor!;
            const dmiLine =
                skIn.D_ind !== 0
                    ? `Dind = ${skIn.D_ind}`
                    : skIn.D_bulk !== 0
                      ? `Dbulk = ${skIn.D_bulk}`
                      : '// Achiral dipolar regime (D = 0)';
            const skScript = [
                `SetGridsize(${adv.nx}, ${adv.ny}, ${adv.nz})`,
                `SetCellsize(${adv.dxRecommended}, ${adv.dxRecommended}, ${adv.dz})`,
                `Msat = ${skIn.M_s}`,
                `Aex = ${skIn.A}`,
                `Ku1 = ${skIn.K_u}`,
                'AnisU = vector(0, 0, 1)',
                dmiLine,
                `B_ext = vector(0, 0, ${skIn.B_z})`,
                'alpha = 0.05',
                adv.initSnippet,
                'relax()',
            ].join('\n');

            const rep = analyzeMx3Script(skScript);
            assertNoNonFiniteAnywhere(rep);
            assert.equal(rep.counts.error, 0);
            assert.equal(rep.counts.warning, 0);
            assert.equal(
                rep.diagnostics.some((d) => d.code === 'MX3_PARSE_ERROR'),
                false,
            );
            assert.equal(rep.guidedMeshAdvisor?.triggered, false);
        }
    });

    it('recovers void MuMax3 calls after unclosed-(, guards broken if/for headers & trailing-backslash strings, and validates extreme B_ext/GuidedMeshAdvisor bounds', () => {
        // 1. Unclosed call with trailing comma + comment/blank line recovers void MuMax3 commands & .SetRegion
        const unclosedVoidRecovery = [
            'SetGridsize(64, /* inline comment */',
            '',
            'SetCellsize(2e-9, 2e-9, 1e-9)',
            'DefRegion(256, circle(40e-9))',
            'Msat.SetRegion(256, 700e3)',
            'Msat = 800e3',
            'Aex = 13e-12',
        ].join('\n');
        const repVoid = analyzeMx3Script(unclosedVoidRecovery);
        assertNoNonFiniteAnywhere(repVoid);
        assertApprox(repVoid.parseResult.extracted.cellSize?.dx, 2e-9, 1e-14, 'recovered dx');
        assert.equal(repVoid.parseResult.extracted.defRegions.length, 1);
        assert.equal(repVoid.parseResult.extracted.setRegions.length, 1);
        assert.equal(repVoid.parseResult.extracted.Msat?.value, 800e3);
        assert.equal(
            repVoid.diagnostics.filter((d) => d.code === 'MX3_REGION_INDEX_OVERFLOW').length,
            2,
        );

        // 2. Broken `if` / `for` headers and dangling top-level operators must NOT swallow following assignments
        for (const brokenHeader of [
            'if (\nMsat = 800e3\nAex = 13e-12',
            'if\nMsat = 800e3\nAex = 13e-12',
            'if (x > 0 &&\nMsat = 800e3\nAex = 13e-12',
            'for\nMsat = 800e3\nAex = 13e-12',
            'for i := 0;\nMsat = 800e3\nAex = 13e-12',
            'for i := 0; i < 10;\nMsat = 800e3\nAex = 13e-12',
            'x :=\nMsat = 800e3\ny := 10 +\nAex = 13e-12',
        ]) {
            const parsed = parseMx3Script(brokenHeader);
            assertNoNonFiniteAnywhere(parsed);
            assert.equal(parsed.extracted.Msat?.value, 800e3, `Msat lost in: ${brokenHeader}`);
            assert.equal(parsed.extracted.Aex?.value, 13e-12, `Aex lost in: ${brokenHeader}`);
            assert.equal(parsed.skipped[0]?.reason, 'syntax-error');
        }

        // Valid multiline `for` and Go `if init; cond` headers still skip inner bodies cleanly
        const validMultilineHeaders = parseMx3Script(
            [
                'Msat = 800e3',
                'for i := 0;',
                '    i < 10;',
                '    i++ {',
                '    Msat = 1.5e6',
                '}',
                'if',
                '    k := 1; k > 0 {',
                '    Msat = 2.0e6',
                '}',
            ].join('\n'),
        );
        assertNoNonFiniteAnywhere(validMultilineHeaders);
        assert.equal(validMultilineHeaders.extracted.Msat?.value, 800e3);
        assert.equal(validMultilineHeaders.skipped.length, 2);
        assert.equal(validMultilineHeaders.skipped[0]?.kind, 'control-flow');
        assert.equal(validMultilineHeaders.skipped[1]?.kind, 'control-flow');

        // 3. Backslash before LF / CRLF inside double-quoted string must NOT swallow next line or shift line numbers
        for (const nl of ['\n', '\r\n']) {
            const strEsc = parseMx3Script(`x := "unterminated\\${nl}Msat = 800e3${nl}alpha = 0`);
            assertNoNonFiniteAnywhere(strEsc);
            assert.equal(strEsc.extracted.Msat?.value, 800e3);
            assert.equal(strEsc.extracted.Msat?.line, 2);
            assert.equal(strEsc.extracted.alpha?.value, 0);
            assert.equal(strEsc.extracted.alpha?.line, 3);
        }

        // 4. AddEdensTerm sets hasCustomFieldTerm and FixedLayerPosition can be read back in expressions
        const customAndPos = parseMx3Script(
            'FixedLayerPosition = FIXEDLAYER_BOTTOM\npos := FixedLayerPosition\nAddEdensTerm(Mul(Const(-0.5), Dot(B_custom, M_full)))',
        );
        assertNoNonFiniteAnywhere(customAndPos);
        assert.equal(customAndPos.scalars['pos'], 2);
        assert.equal(customAndPos.extracted.hasCustomFieldTerm, true);

        // 5. Overflowing |B_ext| and scientific-notation |B_ext| never emit "Infinity" or "e+25e-3"
        const overflowBext = analyzeMx3Script(
            'Msat = 800e3\nAex = 13e-12\nB_ext = vector(1.5e308, 1.5e308, 0)',
        );
        assertNoNonFiniteAnywhere(overflowBext);
        assert.equal(overflowBext.counts.error, 1);
        for (const d of overflowBext.diagnostics) {
            assert.equal(d.message.includes('Infinity'), false);
            assert.equal(d.remediation.includes('Infinity'), false);
        }

        const sciBext = analyzeMx3Script('Msat = 800e3\nAex = 13e-12\nB_ext = vector(1e25, 0, 0)');
        const sciDiag = sciBext.diagnostics.find((d) => d.code === 'MX3_SUSPICIOUS_B_EXT_UNITS');
        assert.notEqual(sciDiag, undefined);
        assert.equal(/\de[+-]?\d+e[+-]?\d+/i.test(sciDiag!.remediation), false);

        // 6. Subnormal tilted AnisU note, Kc1 note, and solver/Slonczewski domain errors
        const domainChecks = analyzeMx3Script(
            [
                'Msat = 800e3',
                'Aex = 13e-12',
                'Ku1 = 500e3',
                'Kc1 = 48e3',
                'AnisU = vector(5e-324, 0, 5e-324)',
                'FixDt = -1e-14',
                'MinDt = 1e-12',
                'MaxDt = 1e-13',
                'MaxErr = 0',
                'FreeLayerThickness = -1e-9',
                'Lambda = 0',
            ].join('\n'),
        );
        assertNoNonFiniteAnywhere(domainChecks);
        assert.equal(domainChecks.counts.error, 5);
        assert.equal(
            domainChecks.assumedDefaults.some((s) => s.includes('non-z AnisU')),
            true,
        );
        assert.equal(
            domainChecks.assumedDefaults.some((s) => s.includes('Kc1 != 0')),
            true,
        );

        // 7. GuidedMeshAdvisor at Nx = Number.MAX_SAFE_INTEGER and V_cell float64 underflow boundary
        const maxSafeAdvisor = computeGuidedMeshAdvisor({
            Nx: Number.MAX_SAFE_INTEGER,
            Ny: 64,
            Nz: 1,
            dx: 3.0e-9,
            dy: 2.0e-9,
            dz: 1.0e-9,
            statics: { M_s: 800e3, A_ex: 13e-12, K_u1: 0 },
        });
        assertNoNonFiniteAnywhere(maxSafeAdvisor);
        assert.equal(maxSafeAdvisor.valid, true);
        assert.equal(Number.isSafeInteger(maxSafeAdvisor.suggestion!.after.Nx), true);
        assert.equal(isSevenSmooth(maxSafeAdvisor.suggestion!.after.Nx), true);
        assert.equal(maxSafeAdvisor.suggestion!.afterMeshDiagnostics.valid, true);

        const underflowAdvisor = computeGuidedMeshAdvisor({
            Nx: 1,
            Ny: 1,
            Nz: 1,
            dx: 1.0e-7,
            dy: 1.0e-7,
            dz: 1.0e-307,
            statics: { M_s: 800e3, A_ex: 13e-12, K_u1: 0 },
        });
        assertNoNonFiniteAnywhere(underflowAdvisor);
        assert.equal(underflowAdvisor.valid, false);
        assert.equal(underflowAdvisor.suggestion, null);
    });

    it('supports MuMax3 OVF/solver constants, outputFormat = OVF1_TEXT, dynamic sinc B_ext extraction, and full Chinese diagnostics', () => {
        // 1. Real-world MuMax3 script with outputFormat = OVF1_TEXT, SnapshotFormat, FilenameFormat,
        //    SetSolver(HEUN), FIXEDLAYER_TOP, TableAutoSave, Save, AutoSave, Snapshot, and sinc B_ext
        const fullScript = [
            'SetGridsize(128, 128, 1)',
            'SetCellsize(2e-9, 2e-9, 0.8e-9)',
            'Msat = 580e3',
            'Aex = 15e-12',
            'Ku1 = 800e3',
            'AnisU = vector(0, 0, 1)',
            'Dind = 3.0e-3',
            'alpha = 0.02',
            'Temp = 300',
            'FixDt = 1e-14',
            'SetSolver(HEUN)',
            'FixedLayerPosition = FIXEDLAYER_TOP',
            'FixedLayer = vector(0, -1, 0)',
            'FreeLayerThickness = 0.8e-9',
            'Lambda = 1',
            'Pol = 0.08',
            'EpsilonPrime = 0.0016',
            'DisableZhangLiTorque = true',
            'J = vector(0, 0, 1.5e11)',
            'outputFormat = OVF1_TEXT',
            'OVFFormat = OVF2_BINARY',
            'SnapshotFormat = "png"',
            'FilenameFormat = "%s_%06d"',
            'TableAdd(E_total)',
            'TableAdd(ext_topologicalcharge)',
            'B_rf := 2e-3',
            'f_cut := 35e9',
            't0 := 300e-12',
            'B_ext = vector(0.05, B_rf * sinc(2 * pi * f_cut * (t - t0)), -0.12)',
            'TableAutoSave(5e-12)',
            'AutoSave(m, 100e-12)',
            'Snapshot(m)',
            'Save(m)',
            'Run(6e-9)',
        ].join('\n');

        const rep = analyzeMx3Script(fullScript);
        assertNoNonFiniteAnywhere(rep);
        assert.equal(
            rep.diagnostics.some((d) => d.code === 'MX3_PARSE_ERROR'),
            false,
            `Expected zero MX3_PARSE_ERROR on outputFormat = OVF1_TEXT & sinc B_ext, got: ${rep.diagnostics
                .map((d) => d.message)
                .join(' | ')}`,
        );
        assert.equal(rep.counts.error, 0);
        assert.equal(rep.parseResult.extracted.SetSolver?.value, 2);
        assert.equal(rep.parseResult.extracted.FixedLayerPosition?.value, 'FIXEDLAYER_TOP');
        assert.deepEqual(rep.parseResult.extracted.J?.value, [0, 0, 1.5e11]);
        assert.equal(rep.parseResult.extracted.tableAutoSaveDt?.value, 5e-12);
        assert.equal(rep.parseResult.extracted.runDuration?.value, 6e-9);

        const dyn = rep.parseResult.extracted.dynamicExcitation;
        assert.notEqual(dyn, undefined);
        assert.equal(dyn?.kind, 'sinc');
        assert.deepEqual(dyn?.staticBias, [0.05, 0, -0.12]);
        assertApprox(dyn?.rfAmplitude, 2e-3, 1e-12, 'B_rf');
        assertApprox(dyn?.fMaxHz, 35e9, 1e-9, 'f_max');
        assertApprox(dyn?.t0Sec, 300e-12, 1e-9, 't_0');

        // 2. All OVF, region, physical & solver built-in constants match upstream mumax3-hip
        //    (engine/save.go:135-142, engine/regions.go:17, engine/util.go:27, engine/run.go:60-68)
        for (const [expr, expected] of [
            ['OVF1_TEXT', 1],
            ['OVF1_BINARY', 2],
            ['OVF2_TEXT', 3],
            ['OVF2_BINARY', 4],
            ['DUMP', 5],
            ['NREGION', 256],
            ['FIXEDLAYER_TOP', 1],
            ['FIXEDLAYER_BOTTOM', 2],
            ['BACKWARD_EULER', -1],
            ['EULER', 1],
            ['HEUN', 2],
            ['RK23', 3],
            ['RK4', 4],
            ['RK45', 5],
            ['DORMANDPRINCE', 5],
            ['RK56', 6],
        ] as const) {
            const ev = evaluateMx3Arithmetic(expr);
            assert.equal(ev.ok, true, `Expected built-in '${expr}' to resolve`);
            assert.equal(ev.value, expected);
        }
        const mu0Ev = evaluateMx3Arithmetic('Mu0');
        assert.equal(mu0Ev.ok, true);
        assertApprox(mu0Ev.value, 4 * Math.PI * 1e-7, 1e-15, 'Mu0');

        // Genuine typo on outputFormat or B_ext still emits MX3_PARSE_ERROR
        const badFmtRep = analyzeMx3Script('Msat = 800e3\nAex = 13e-12\noutputFormat = OVF99_BOGUS');
        assert.equal(
            badFmtRep.diagnostics.some((d) => d.code === 'MX3_PARSE_ERROR' && d.line === 3),
            true,
        );
        const badBextRep = analyzeMx3Script(
            'Msat = 800e3\nAex = 13e-12\nB_ext = vector(0, bogusAmp * sinc(2*pi*10e9*t), 0)',
        );
        assert.equal(
            badBextRep.diagnostics.some((d) => d.code === 'MX3_PARSE_ERROR' && d.line === 3),
            true,
        );

        // 3. Verify every diagnostic item carries non-empty Chinese messageZh & remediationZh containing CJK characters
        const pitfallScript = [
            'SetGridsize(137, 128, 1)',
            'SetCellsize(9e-9, 9e-9, 1e-9)',
            'Msat = 900e3',
            'Aex = 11e-12',
            'Ku1 = 1.1e6',
            'Dind = 2e-3',
            'Dbulk = 1e-3',
            'alpha = 0',
            'Temp = 300',
            'B_ext = vector(0, 0, 120)',
            'DefRegion(300, circle(50e-9))',
            'x := unknownIdent',
            'for i := 0; i < 3; i++ { Run(1e-12) }',
        ].join('\n');
        const pitfallRep = analyzeMx3Script(pitfallScript);
        assert.ok(pitfallRep.diagnostics.length >= 8);
        for (const d of pitfallRep.diagnostics) {
            assert.equal(typeof d.messageZh, 'string');
            assert.equal(typeof d.remediationZh, 'string');
            assert.ok(
                /[\u4e00-\u9fff]/.test(d.messageZh),
                `Expected Chinese characters in messageZh for ${d.code}, got: ${d.messageZh}`,
            );
            assert.ok(
                /[\u4e00-\u9fff]/.test(d.remediationZh),
                `Expected Chinese characters in remediationZh for ${d.code}, got: ${d.remediationZh}`,
            );
            assert.equal(d.messageZh.includes('Line '), false);
            assert.equal(d.messageZh.includes('Unresolved identifier'), false);
        }
        assert.equal(pitfallRep.assumedDefaults.length, pitfallRep.assumedDefaultsZh.length);
        for (const zhNote of pitfallRep.assumedDefaultsZh) {
            assert.ok(/[\u4e00-\u9fff]/.test(zhNote));
        }
        // 4. Unified SetMesh(Nx, Ny, Nz, dx, dy, dz, Rx, Ry, Rz), SnapshotAs, and FilenameFormat string concatenation
        const setMeshScript = [
            'SetMesh(128, 64, 1, 2e-9, 2e-9, 0.8e-9, 4, 4, 0)',
            'Msat = 580e3',
            'Aex = 15e-12',
            'MinimizerStop = 1e-6',
            'DemagAccuracy = 6',
            'FilenameFormat = "run_" + Sprint(1) + "_%06d"',
            'SnapshotAs(m, "init.png")',
        ].join('\n');
        const setMeshRep = analyzeMx3Script(setMeshScript);
        assertNoNonFiniteAnywhere(setMeshRep);
        assert.equal(
            setMeshRep.diagnostics.some((d) => d.code === 'MX3_PARSE_ERROR'),
            false,
        );
        assert.deepEqual(setMeshRep.parseResult.extracted.grid, {
            Nx: 128,
            Ny: 64,
            Nz: 1,
            line: 1,
        });
        assert.deepEqual(setMeshRep.parseResult.extracted.cellSize, {
            dx: 2e-9,
            dy: 2e-9,
            dz: 0.8e-9,
            line: 1,
        });
        assert.deepEqual(setMeshRep.parseResult.extracted.pbc, {
            rx: 4,
            ry: 4,
            rz: 0,
            line: 1,
        });

        // Malformed SetMesh arity or unresolved identifier in FilenameFormat concatenation still fails closed with Chinese diagnostics
        const badSetMeshRep = analyzeMx3Script(
            'SetMesh(128, 64, 1)\nFilenameFormat = "run_" + bogusUnresolved\nMsat = 580e3\nAex = 15e-12',
        );
        const setMeshErrs = badSetMeshRep.diagnostics.filter((d) => d.code === 'MX3_PARSE_ERROR');
        assert.equal(setMeshErrs.length, 2);
        for (const errDiag of setMeshErrs) {
            assert.ok(/[\u4e00-\u9fff]/.test(errDiag.messageZh));
            assert.equal(errDiag.messageZh.includes('Line '), false);
        }
    });

    it('supports upstream script/stdlib.go math functions, SetSolver(-1) with FixDt > 0, and anonymized synthetic corpus patterns', () => {
        // 1. Upstream script/stdlib.go & engine/util.go pure scalar math functions + domain guards
        assertApprox(evaluateMx3Arithmetic('trunc(257.9)').value, 257, 1e-15);
        assertApprox(evaluateMx3Arithmetic('trunc(-13.8)').value, -13, 1e-15);
        assertApprox(evaluateMx3Arithmetic('floor(-2.3) + ceil(2.3)').value, 0, 1e-15);
        assertApprox(evaluateMx3Arithmetic('max(120e-9, 180e-9) + min(10e-9, 20e-9)').value, 190e-9, 1e-14);
        assertApprox(evaluateMx3Arithmetic('pow(30e-9 / 2, 2) * pi').value, Math.PI * 225e-18, 1e-14);
        assertApprox(evaluateMx3Arithmetic('hypot(3, 4) + cbrt(27) + abs(-5)').value, 13, 1e-14);
        assertApprox(evaluateMx3Arithmetic('sinc(0) + heaviside(0) + sign(-42) + sign(0)').value, 0.5, 1e-15);
        assertApprox(evaluateMx3Arithmetic('erf(0.8) + erfc(0.8)').value, 1, 1e-14);
        assertApprox(evaluateMx3Arithmetic('erf(4.2) + erfc(4.2)').value, 1, 1e-14);
        assertApprox(evaluateMx3Arithmetic('atan2(1, 1) / (pi / 4)').value, 1, 1e-14);
        assertApprox(evaluateMx3Arithmetic('exp2(5) + pow10(2) + log2(8) + log10(1000)').value, 138, 1e-14);
        assertApprox(evaluateMx3Arithmetic('logb(24) + ilogb(-0.25)').value, 2, 1e-15);

        for (const [badMathExpr, expectedReason] of [
            ['sqrt(-1)', 'invalid-argument'],
            ['acos(2)', 'invalid-argument'],
            ['log(0)', 'invalid-argument'],
            ['logb(0)', 'invalid-argument'],
            ['ilogb(0)', 'invalid-argument'],
            ['log(-5)', 'invalid-argument'],
            ['mod(5, 0)', 'invalid-argument'],
            ['remainder(5, 0)', 'invalid-argument'],
            ['sin()', 'invalid-argument'],
            ['max(1)', 'invalid-argument'],
            ['sin(1, 2)', 'invalid-argument'],
            ['exp(1000)', 'arithmetic-overflow'],
            ['pow(1e200, 3)', 'arithmetic-overflow'],
        ] as const) {
            const badRes = evaluateMx3Arithmetic(badMathExpr);
            assertNoNonFiniteAnywhere(badRes);
            assert.equal(badRes.ok, false, `Expected '${badMathExpr}' to fail closed`);
            assert.equal(badRes.reason, expectedReason, `Reason mismatch on '${badMathExpr}'`);
        }

        // 2. Upstream engine/backwardeuler.go:35: SetSolver(-1) valid ONLY when FixDt > 0
        const validBackwardEuler = analyzeMx3Script(
            'SetGridsize(64, 64, 1)\nSetCellsize(2e-9, 2e-9, 1e-9)\nMsat = 800e3\nAex = 13e-12\nFixDt = 1e-13\nMaxErr = 1e-5\nSetSolver(BACKWARD_EULER)',
        );
        assertNoNonFiniteAnywhere(validBackwardEuler);
        assert.equal(validBackwardEuler.counts.error, 0);
        assert.equal(validBackwardEuler.parseResult.extracted.SetSolver?.value, -1);

        // 3. Anonymized synthetic corpus Pattern A + B: trunc/max/sqrt/pow grid sizing + CSG Shape chains & multi-hop shape aliases
        const syntheticCsgAndMathScript = [
            'c := 2e-9',
            'cz := 1e-9',
            'd1 := 80e-9',
            'd2 := 100e-9',
            'gap := 20e-9',
            'spanX := 2 * (d1 + d2 + gap)',
            'spanY := max(d1, d2) * sqrt(3) + 2 * gap',
            'Nxx := trunc(spanX / c)',
            'Nyy := trunc(spanY / c) + 2',
            'Nzz := trunc(10e-9 / cz)',
            'SetGridSize(Nxx, Nyy, Nzz)',
            'SetCellSize(c, c, cz)',
            'baseA := cylinder(d1, 10e-9)',
            'baseB := cylinder(d2, 10e-9)',
            'aliasA := baseA',
            'shiftedA := aliasA.transl(-50e-9, 0, 0)',
            'shiftedB := baseB.transl(50e-9, 0, 0).rotz(pi / 6)',
            'bridge := cuboid(gap, 20e-9, 10e-9)',
            'composite := universe().sub(universe())',
            'composite = composite.add(shiftedA).add(shiftedB).add(bridge)',
            'SetGeom(composite)',
            'DefRegion(1, shiftedA)',
            'DefRegion(2, shiftedB)',
            'areaA := pow(d1 / 2, 2) * pi',
            'Msat = 800e3',
            'Aex = 13e-12',
            'alpha = 0.01',
            'J.SetRegion(1, vector(0, 0, 1e-4 / areaA))',
            'm.SetRegion(1, vortex(1, 1).transl(-50e-9, 0, 0))',
            'RandSeed(7)',
            'OutputFormat = DUMP',
        ].join('\n');

        const csgRep = analyzeMx3Script(syntheticCsgAndMathScript);
        assertNoNonFiniteAnywhere(csgRep);
        assert.equal(
            csgRep.diagnostics.some((d) => d.code === 'MX3_PARSE_ERROR'),
            false,
            `Expected 0 MX3_PARSE_ERROR on valid stdlib+CSG script, got: ${csgRep.diagnostics
                .map((d) => `${d.code}:${d.message}`)
                .join(' | ')}`,
        );
        // Note: in IEEE-754 float64 (matching Go math.Trunc in upstream MuMax3),
        // 2 * (80e-9 + 100e-9 + 20e-9) / 2e-9 = 199.99999999999997 -> trunc = 199 (prime > 7!),
        // which also exercises automatic MX3_NON_SEVEN_SMOOTH_GRID detection on trunc-sized meshes!
        assert.deepEqual(csgRep.parseResult.extracted.grid, {
            Nx: 199,
            Ny: 108,
            Nz: 10,
            line: 11,
        });
        assert.equal(
            csgRep.diagnostics.some((d) => d.code === 'MX3_NON_SEVEN_SMOOTH_GRID'),
            true,
        );

        // 4. Anonymized synthetic corpus Pattern C + D: Custom-field SOT Quantity chains, tilted static sin/cos B_ext, and harmonic sin(w*t) B_ext
        const syntheticCustomSotAndTiltedField = [
            'SetGridsize(64, 64, 1)',
            'SetCellsize(2e-9, 2e-9, 1e-9)',
            'Msat = 600e3',
            'Aex = 12e-12',
            'Ku1 = 500e3',
            'AnisU = vector(0, 0, 1)',
            'tiltRad := 15 * pi / 180',
            'B0 := 0.08',
            'B_ext = vector(B0 * sin(tiltRad), 0, B0 * cos(tiltRad))',
            'p := Constvector(0, -1, 0)',
            'aj := Const(1e11 * (1.054e-34 / 2 * 0.12 / 1.602e-19 / 1e-9 / 600e3))',
            'bj := Mul(aj, Const(0.05))',
            'dampinglike := Mul(aj, Cross(m, p))',
            'fieldlike := Mul(bj, p)',
            'AddFieldTerm(dampinglike)',
            'AddFieldTerm(fieldlike)',
        ].join('\n');

        const sotTiltRep = analyzeMx3Script(syntheticCustomSotAndTiltedField);
        assertNoNonFiniteAnywhere(sotTiltRep);
        assert.equal(
            sotTiltRep.diagnostics.some((d) => d.code === 'MX3_PARSE_ERROR'),
            false,
        );
        assert.equal(sotTiltRep.parseResult.extracted.hasCustomFieldTerm, true);
        assertApprox(
            sotTiltRep.parseResult.extracted.B_ext?.value[0],
            0.08 * Math.sin((15 * Math.PI) / 180),
            1e-14,
            'tilted Bx',
        );
        assertApprox(
            sotTiltRep.parseResult.extracted.B_ext?.value[2],
            0.08 * Math.cos((15 * Math.PI) / 180),
            1e-14,
            'tilted Bz',
        );

        const harmonicRep = analyzeMx3Script(
            'Msat = 800e3\nAex = 13e-12\nw := 2 * pi * 12e9\nAmp := 3e-3\nB_ext = vector(0.05, 0, Amp * sin(w * t))',
        );
        assertNoNonFiniteAnywhere(harmonicRep);
        assert.equal(
            harmonicRep.diagnostics.some((d) => d.code === 'MX3_PARSE_ERROR'),
            false,
        );
        assert.equal(harmonicRep.parseResult.extracted.dynamicExcitation?.kind, 'harmonic');
        assert.deepEqual(harmonicRep.parseResult.extracted.dynamicExcitation?.staticBias, [0.05, 0, 0]);
        assertApprox(harmonicRep.parseResult.extracted.dynamicExcitation?.rfAmplitude, 3e-3, 1e-12);
        assertApprox(harmonicRep.parseResult.extracted.dynamicExcitation?.fMaxHz, 12e9, 1e-9);

        // 5. Upstream engine/save.go strict OVF names (rejecting non-existent OVF2_BINARY4),
        //    engine/ext_geomedgefinder.go + ext_regionshapes.go callable Shape factories,
        //    engine/temperature.go:100 odd-total-cell cuRAND warning, and layout-agnostic remediationZh
        assert.equal(evaluateMx3Arithmetic('OVF2_BINARY4').ok, false);
        const extShapeScript = [
            'SetGridSize(125, 125, 1)',
            'SetCellSize(2e-9, 2e-9, 1e-9)',
            'Msat = 800e3',
            'Aex = 13e-12',
            'alpha = 0.02',
            'Temp = 300',
            'FixDt = 1e-14',
            'SetSolver(2)',
            'edgeX := ext_GeomEdge("+x").transl(-2e-9, 0, 0)',
            'allRegs := ext_AllRegionShapes()',
            'reg1Shape := allRegs(1)',
            'DefRegion(1, edgeX)',
            'DefRegion(2, reg1Shape)',
        ].join('\n');
        const extShapeRep = analyzeMx3Script(extShapeScript);
        assertNoNonFiniteAnywhere(extShapeRep);
        assert.equal(
            extShapeRep.diagnostics.some((d) => d.code === 'MX3_PARSE_ERROR'),
            false,
        );
        assert.equal(
            extShapeRep.diagnostics.some(
                (d) =>
                    d.code === 'MX3_INVALID_MATERIAL_PARAMETER' &&
                    d.message.includes('CURAND_STATUS_LENGTH_NOT_MULTIPLE'),
            ),
            true,
        );
        for (const d of extShapeRep.diagnostics) {
            assert.equal(/(上方|下方|左侧|右侧)/.test(d.remediationZh), false);
        }
    });

    it('enforces upstream engine/{temperature,heun,rk23,rk4,rk45dp,rk56,euler,backwardeuler}.go thermal solver severities and round-trips rich commented .mx3 & Orbital Torque snippets', () => {
        const baseThermal = 'SetGridsize(64, 64, 1)\nSetCellsize(2e-9, 2e-9, 1e-9)\nMsat = 600e3\nAex = 12e-12\nalpha = 0.05\nTemp = 300\n';

        // 1. SetSolver(1) (Euler) violates Stratonovich thermal drift (error), and SetSolver(-1) (BackwardEuler) without FixDt > 0 aborts fatally (exactly 1 error, no duplicate)
        const eulerThermal = analyzeMx3Script(`${baseThermal}FixDt = 1e-14\nSetSolver(1)`);
        assert.equal(
            eulerThermal.diagnostics.some(
                (d) => d.code === 'MX3_THERMAL_INCOMPATIBLE_SOLVER' && d.severity === 'error',
            ),
            true,
        );

        const backwardEulerNoFixDt = analyzeMx3Script(`${baseThermal}SetSolver(-1)`);
        assert.equal(backwardEulerNoFixDt.counts.error, 1);
        assert.equal(
            backwardEulerNoFixDt.diagnostics.some(
                (d) => d.code === 'MX3_THERMAL_MISSING_FIXDT' && d.severity === 'error',
            ),
            true,
        );

        // Upstream engine/rk4.go:19-77 is adaptive on Dt_si when FixDt == 0 (does NOT abort), emitting warnings rather than a false fatal error
        const rk4NoFixDt = analyzeMx3Script(`${baseThermal}SetSolver(4)`);
        assert.equal(rk4NoFixDt.counts.error, 0);
        assert.equal(
            rk4NoFixDt.diagnostics.some(
                (d) => d.code === 'MX3_THERMAL_INCOMPATIBLE_SOLVER' && d.severity === 'warning',
            ),
            true,
        );

        // 2. SetSolver(6) (RK56, Leliaert 2017 adaptive thermal solver) is supported with or without FixDt (severity: 'info', 0 errors, 0 contradictory FixDt warnings)
        const rk56Adaptive = analyzeMx3Script(`${baseThermal}SetSolver(6)`);
        assert.equal(rk56Adaptive.counts.error, 0);
        assert.equal(rk56Adaptive.counts.warning, 0);
        assert.equal(
            rk56Adaptive.diagnostics.some((d) => d.code === 'MX3_THERMAL_MISSING_FIXDT'),
            false,
        );
        assert.equal(
            rk56Adaptive.diagnostics.some(
                (d) => d.code === 'MX3_THERMAL_INCOMPATIBLE_SOLVER' && d.severity === 'info',
            ),
            true,
        );

        const rk56Thermal = analyzeMx3Script(`${baseThermal}FixDt = 1e-14\nSetSolver(6)`);
        assert.equal(rk56Thermal.counts.error, 0);
        assert.equal(
            rk56Thermal.diagnostics.some(
                (d) => d.code === 'MX3_THERMAL_INCOMPATIBLE_SOLVER' && d.severity === 'info',
            ),
            true,
        );

        // 3. SetSolver(5) (Dormand-Prince RK45) at Temp > 0 is supported upstream with caution (severity: 'warning', 0 errors)
        const rk45Thermal = analyzeMx3Script(`${baseThermal}FixDt = 1e-14\nSetSolver(5)`);
        assert.equal(rk45Thermal.counts.error, 0);
        assert.equal(
            rk45Thermal.diagnostics.some(
                (d) => d.code === 'MX3_THERMAL_INCOMPATIBLE_SOLVER' && d.severity === 'warning',
            ),
            true,
        );

        // 4. Classic fixed-step FixDt > 0 + SetSolver(2) (Heun) produces 0 thermal diagnostics
        const heunFixed = analyzeMx3Script(`${baseThermal}FixDt = 1e-14\nSetSolver(2)`);
        assert.equal(heunFixed.counts.error, 0);
        assert.equal(
            heunFixed.diagnostics.some((d) => d.code.startsWith('MX3_THERMAL_')),
            false,
        );

        // 5. Rich commented .mx3 template + Orbital Torque AddFieldTerm snippet round-trip with 0 errors
        const richScript = generateMx3Script({
            grid: { Nx: 64, Ny: 64, Nz: 1, dx: 2e-9, dy: 2e-9, dz: 1e-9 },
            material: {
                M_s: 600e3,
                A_ex: 12e-12,
                K_u1: 500e3,
                D_ind: 2.5e-3,
                alpha: 0.04,
                B_ext: [0.01, 0, 0.05],
            },
        });
        const ot = computeOrbitalTorque({
            M_s: 600e3,
            t_FM: 1e-9,
            J: 5e10,
            theta_OH: 0.35,
            T_int: 0.5,
            eta_LS: 0.45,
            eta_FL_OT: 0.15,
        });
        const combinedRep = analyzeMx3Script(`${richScript.script}\n${ot.mx3CustomFieldSnippet}`);
        assertNoNonFiniteAnywhere(combinedRep);
        assert.equal(combinedRep.counts.error, 0);
        assert.equal(combinedRep.parseResult.extracted.hasCustomFieldTerm, true);
        assert.deepEqual(combinedRep.parseResult.extracted.B_ext?.value, [0.01, 0, 0.05]);
    });
});
