import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
    E_CHARGE,
    GAMMA_LL_CODATA,
    GAMMA_LL_MUMAX3,
    G_ELECTRON_CODATA,
    HBAR,
    H_PLANCK,
    IN_PLANE_PMA_NA_REASON,
    K_BOLTZMANN,
    MATERIAL_PRESETS,
    MATERIAL_PRESET_LIST,
    MU_0,
    MU_BOHR,
    PHYSICAL_CONSTANTS,
    analyzeMx3Script,
    analyzeTopologicalTexture,
    checkSevenSmooth,
    checkSpintronicsRegisterConflict,
    computeAharoniPrism,
    computeCallenCallenScaling,
    computeCoreStatics,
    computeDemagFactors,
    computeDynamics,
    computeExchangeCflAdvisory,
    computeFftWindowDiagnostics,
    computeLocalDefectModulation,
    computeMeshDiagnostics,
    computeMtjSlonczewski,
    computeOrbitalTorque,
    computeSingleDomainThermalStability,
    computeSkyrmionThieleDynamics,
    computeSot,
    computeStonerWohlfarthField,
    computeSurfaceAnisotropy,
    computeThermalFluctuations,
    computeUnitCellMagnetization,
    computeZhangLi,
    convertAnisotropy,
    convertAtomisticToContinuum,
    convertCurrentDensity,
    convertExchange,
    convertField,
    convertMagnetization,
    convertSurfaceEnergy,
    formatMx3CellStep,
    fromSIBase,
    generateMx3Script,
    getMaterialPreset,
    isSevenSmooth,
    parseMx3Script,
    resolveEffectiveGFactor,
    resolveGammaLL,
    toSIBase,
    type AnySupportedUnit,
    type LatticeType,
    type QuantityResult,
} from '../index.ts';
import { solveSkyrmionVariational } from '../skyrmionVariational.ts';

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
    assert.equal(res.status, 'ok', `${label}: expected status 'ok', got '${res.status}' (${res.reason ?? ''})`);
    assertApprox(res.value, expected, relTol, label);
}

/**
 * Walks an output object and asserts that no QuantityResult leaf has status === 'invalid',
 * except paths explicitly whitelisted (such as root.l_c and root.t_over_l_c when kappa >= 1).
 */
function assertNoInvalidQuantities(
    value: unknown,
    allowedInvalidPaths: ReadonlySet<string> = new Set(),
    path: string = 'root',
): void {
    if (value === null || typeof value !== 'object') {
        return;
    }
    if (Array.isArray(value)) {
        value.forEach((item, idx) =>
            assertNoInvalidQuantities(item, allowedInvalidPaths, `${path}[${idx}]`),
        );
        return;
    }
    const rec = value as Record<string, unknown>;
    if (
        'status' in rec &&
        'value' in rec &&
        (rec.status === 'ok' || rec.status === 'na' || rec.status === 'invalid')
    ) {
        if (!allowedInvalidPaths.has(path)) {
            assert.notEqual(
                rec.status,
                'invalid',
                `Unexpected status === 'invalid' at ${path} (${String(rec.reason ?? '')})`,
            );
        }
        return;
    }
    for (const [k, v] of Object.entries(rec)) {
        assertNoInvalidQuantities(v, allowedInvalidPaths, `${path}.${k}`);
    }
}

describe('1. Physical Constants & Gyromagnetic Ratio Resolution', () => {
    it('exposes exact 2019 SI & CODATA constants without gamma_0 ambiguity', () => {
        assertApprox(MU_0, 4 * Math.PI * 1e-7, 1e-15, 'mu_0');
        assertApprox(HBAR, H_PLANCK / (2 * Math.PI), 1e-15, 'hbar');
        assert.equal(E_CHARGE, 1.602176634e-19);
        assert.equal(K_BOLTZMANN, 1.380649e-23);
        assert.equal('gamma_0' in PHYSICAL_CONSTANTS, false);
        assertNoNonFiniteAnywhere(PHYSICAL_CONSTANTS);
    });

    it('resolves MuMax3 default, CODATA free-electron, and custom Lande g-factor modes', () => {
        const mx3 = resolveGammaLL({ mode: 'mumax3' });
        assertOkApprox(mx3, GAMMA_LL_MUMAX3, 1e-15, 'mumax3 gammaLL');

        const codata = resolveGammaLL({ mode: 'codata' });
        assertOkApprox(codata, GAMMA_LL_CODATA, 1e-15, 'codata gammaLL');

        const gFree = resolveGammaLL({ mode: 'g-factor', g: G_ELECTRON_CODATA });
        assertOkApprox(gFree, GAMMA_LL_CODATA, 1e-8, 'g_e * mu_B / hbar vs CODATA');

        const gTwo = resolveGammaLL({ mode: 'g-factor', g: 2.0 });
        assertOkApprox(gTwo, (2.0 * MU_BOHR) / HBAR, 1e-15, 'g = 2 gammaLL');

        for (const badG of [0, -2, Number.NaN, Number.POSITIVE_INFINITY, undefined]) {
            const bad = resolveGammaLL({ mode: 'g-factor', g: badG });
            assert.equal(bad.status, 'invalid');
            assert.equal(bad.value, null);
            assertNoNonFiniteAnywhere(bad);
        }
    });
});

describe('2. Aharoni Demagnetizing Tensor & Shape Factor Invariants', () => {
    it('enforces thin-film limit (0, 0, 1) and dN = 1 in thin-film mode', () => {
        const tf = computeDemagFactors('thin-film');
        assertOkApprox(tf.Nx, 0, 1e-15);
        assertOkApprox(tf.Ny, 0, 1e-15);
        assertOkApprox(tf.Nz, 1, 1e-15);
        assertOkApprox(tf.trace, 1, 1e-15);
        assertOkApprox(tf.dN, 1, 1e-15);
        assertNoNonFiniteAnywhere(tf);
    });

    it('satisfies cube symmetry (1/3, 1/3, 1/3), dN = 0, and scale invariance', () => {
        for (const L of [1e-10, 50e-9, 1, 1e6]) {
            const cube = computeAharoniPrism(L, L, L);
            assertOkApprox(cube.Nx, 1 / 3, 1e-14, `cube Nx at L=${L}`);
            assertOkApprox(cube.Ny, 1 / 3, 1e-14, `cube Ny at L=${L}`);
            assertOkApprox(cube.Nz, 1 / 3, 1e-14, `cube Nz at L=${L}`);
            assertOkApprox(cube.trace, 1, 1e-14, `cube trace at L=${L}`);
            assert.equal(Math.abs(cube.dN.value!) < 1e-14, true);
            assertNoNonFiniteAnywhere(cube);
        }
    });

    it('preserves Nx + Ny + Nz = 1 within 1e-10 across scalene and extreme aspect ratios', () => {
        const geometries: Array<[number, number, number]> = [
            [1, 2, 3],
            [37e-9, 113e-9, 7e-9],
            [10e-6, 10e-6, 1e-9], // 1e4 thin film
            [1, 1, 1e-8], // 1e8 ultrathin limit
            [1e-9, 1e-9, 1e-2], // 1e7 long vertical rod
            [1e-2, 1e-9, 1e-9], // 1e7 long X-axis rod
            [1e-9, 1e-2, 1e-9], // 1e7 long Y-axis rod
            [1e-9, 1e-5, 1e-2], // hierarchical 1 : 1e4 : 1e7 scalene
        ];
        for (const [Lx, Ly, Lz] of geometries) {
            const res = computeAharoniPrism(Lx, Ly, Lz);
            assert.equal(res.trace.status, 'ok');
            assert.equal(
                Math.abs(res.trace.value! - 1) < 1e-10,
                true,
                `Trace violation for (${Lx}, ${Ly}, ${Lz}): sum = ${res.trace.value}`,
            );
            assertNoNonFiniteAnywhere(res);
        }
    });

    it('converges to thin-film (0, 0, 1) and long-rod (0.5, 0.5, 0) permuted limits', () => {
        const film = computeAharoniPrism(1, 1, 1e-8);
        assert.equal(film.Nx.value! < 1e-6, true);
        assert.equal(film.Ny.value! < 1e-6, true);
        assert.equal(Math.abs(film.Nz.value! - 1) < 1e-6, true);
        assert.equal(Math.abs(film.dN.value! - 1) < 1e-6, true);

        const rodZ = computeAharoniPrism(1e-8, 1e-8, 1);
        assert.equal(Math.abs(rodZ.Nx.value! - 0.5) < 1e-6, true);
        assert.equal(Math.abs(rodZ.Ny.value! - 0.5) < 1e-6, true);
        assert.equal(rodZ.Nz.value! < 1e-6, true);
        assert.equal(Math.abs(rodZ.dN.value! - -0.5) < 1e-6, true);

        const rodX = computeAharoniPrism(1, 1e-8, 1e-8);
        assert.equal(rodX.Nx.value! < 1e-6, true);
        assert.equal(Math.abs(rodX.Ny.value! - 0.5) < 1e-6, true);
        assert.equal(Math.abs(rodX.Nz.value! - 0.5) < 1e-6, true);

        const rodY = computeAharoniPrism(1e-8, 1, 1e-8);
        assert.equal(Math.abs(rodY.Nx.value! - 0.5) < 1e-6, true);
        assert.equal(rodY.Ny.value! < 1e-6, true);
        assert.equal(Math.abs(rodY.Nz.value! - 0.5) < 1e-6, true);
    });

    it('matches independent 2D Coulomb magnetostatic quadrature & Aharoni (1998) Table I and uses min(Nx, Ny) in dN', () => {
        // Independent first-principles verification: integrate Coulomb surface-charge self-energy
        // Nz(a,b,c) = (2 / (pi*a*b*c)) * int_0^a (a-u) du int_0^b (b-v) dv [1/sqrt(u^2+v^2) - 1/sqrt(u^2+v^2+c^2)]
        // Change to polar/midpoint or 8-point Gauss-Legendre composite quadrature on [0,a]x[0,b]
        // Note: 1/sqrt(u^2+v^2) - 1/sqrt(u^2+v^2+c^2) = c^2 / (sqrt(u^2+v^2)*sqrt(u^2+v^2+c^2)*(sqrt(u^2+v^2)+sqrt(u^2+v^2+c^2))),
        // which has only an integrable 1/r singularity; in polar coordinates on [0,a]x[0,b], r cancels dr*r identically!
        function coulombIntegralNz(a: number, b: number, c: number): number {
            // Split [0,a]x[0,b] rectangle into two polar triangles:
            // Triangle 1: theta in [0, atan(b/a)], r_max(theta) = a / cos(theta)
            // Triangle 2: theta in [atan(b/a), pi/2], r_max(theta) = b / sin(theta)
            const glNodes = [
                -0.9602898564975363, -0.7966664774136267, -0.525532409916329, -0.1834346424956498,
                0.1834346424956498, 0.525532409916329, 0.7966664774136267, 0.9602898564975363,
            ];
            const glWeights = [
                0.1012285362903763, 0.2223810344533745, 0.3137066458778873, 0.362683783378362,
                0.362683783378362, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763,
            ];

            function integrateTriangle(th0: number, th1: number, rMaxFn: (th: number) => number): number {
                const nSub = 16;
                let total = 0;
                const dTh = (th1 - th0) / nSub;
                for (let s = 0; s < nSub; s++) {
                    const ta = th0 + s * dTh;
                    const tb = ta + dTh;
                    for (let i = 0; i < 8; i++) {
                        const th = 0.5 * (ta + tb) + 0.5 * (tb - ta) * glNodes[i]!;
                        const wTh = 0.5 * (tb - ta) * glWeights[i]!;
                        const rMax = rMaxFn(th);
                        const cosT = Math.cos(th);
                        const sinT = Math.sin(th);
                        let rSum = 0;
                        const dr = rMax / nSub;
                        for (let sr = 0; sr < nSub; sr++) {
                            const ra = sr * dr;
                            const rb = ra + dr;
                            for (let j = 0; j < 8; j++) {
                                const r = 0.5 * (ra + rb) + 0.5 * (rb - ra) * glNodes[j]!;
                                const wr = 0.5 * (rb - ra) * glWeights[j]!;
                                const u = r * cosT;
                                const v = r * sinT;
                                // Jacobian r * (1/r - 1/sqrt(r^2 + c^2)) = 1 - r / sqrt(r^2 + c^2) (smooth everywhere!)
                                const kernelTimesR = 1 - r / Math.hypot(r, c);
                                rSum += wr * (a - u) * (b - v) * kernelTimesR;
                            }
                        }
                        total += wTh * rSum;
                    }
                }
                return total;
            }

            const thSplit = Math.atan2(b, a);
            const tri1 = integrateTriangle(0, thSplit, (th) => a / Math.cos(th));
            const tri2 = integrateTriangle(thSplit, 0.5 * Math.PI, (th) => b / Math.sin(th));
            return (2 / (Math.PI * a * b * c)) * (tri1 + tri2);
        }

        // Verify all 3 diagonal components (Nx, Ny, Nz) against independent Coulomb quadrature
        // across prolate, oblate, and fully asymmetric scalene prisms to 1e-12 relative error:
        const prismCases: Array<[number, number, number]> = [
            [1, 1, 1.5],
            [1, 1, 2.0],
            [1, 1, 0.25],
            [1.2, 2.7, 0.8],
            [3.5, 0.7, 1.9],
        ];
        for (const [ax, by, cz] of prismCases) {
            const prism = computeAharoniPrism(ax, by, cz);
            assertOkApprox(prism.Nx, coulombIntegralNz(by, cz, ax), 1e-12, `Coulomb Nx (${ax},${by},${cz})`);
            assertOkApprox(prism.Ny, coulombIntegralNz(cz, ax, by), 1e-12, `Coulomb Ny (${ax},${by},${cz})`);
            assertOkApprox(prism.Nz, coulombIntegralNz(ax, by, cz), 1e-12, `Coulomb Nz (${ax},${by},${cz})`);
        }

        // Asymmetric in-plane strip Ly > Lx > Lz => Ny < Nx < Nz => dN = Nz - Ny (NOT Nz - Nx)
        const strip = computeAharoniPrism(50e-9, 250e-9, 10e-9);
        assert.equal(strip.Ny.value! < strip.Nx.value!, true);
        assert.equal(strip.Nx.value! < strip.Nz.value!, true);
        assertOkApprox(strip.dN, strip.Nz.value! - strip.Ny.value!, 1e-15, 'dN uses min(Nx, Ny)');
    });

    it('rejects zero, negative, or non-finite prism dimensions cleanly', () => {
        for (const dims of [
            [0, 1, 1],
            [1, -5, 1],
            [1, 1, Number.NaN],
            [Number.POSITIVE_INFINITY, 1, 1],
        ] as const) {
            const bad = computeAharoniPrism(dims[0], dims[1], dims[2]);
            assert.equal(bad.Nz.status, 'invalid');
            assert.equal(bad.Nz.value, null);
            assertNoNonFiniteAnywhere(bad);
        }
    });
});

describe('3. Golden Analytical Benchmarks for All 4 Material Presets', () => {
    it('exports all 4 presets cleanly', () => {
        assert.equal(MATERIAL_PRESET_LIST.length, 4);
        assert.equal(getMaterialPreset('permalloy-thin-film').formula, 'Ni80Fe20');
    });

    it('Preset (a) Permalloy (Q < 1, Ku1 = 0, D = 0): matches analytical golden values and na guards', () => {
        const py = computeCoreStatics(MATERIAL_PRESETS['permalloy-thin-film'].input);
        assert.equal(py.valid, true);
        assertNoNonFiniteAnywhere(py);

        // Hand analytical calculations:
        // K_d = 0.5 * (4*pi*1e-7) * (8e5)^2 = 128000 * pi = 402123.85965949354 J/m^3
        const expectedKd = 128000 * Math.PI;
        assertOkApprox(py.K_d, expectedKd, 1e-14, 'Py K_d');
        assertOkApprox(py.K_eff, -expectedKd, 1e-14, 'Py K_eff');
        assertOkApprox(py.Q, 0, 1e-15, 'Py Q');
        assert.equal(py.easyAxisRegime, 'in-plane');
        assert.equal(py.chiralRegime, 'in-plane');

        // l_ex = sqrt(2 * 1.3e-11 / (256000 * pi)) = 5.685814510922773e-9 m
        const expectedLex = Math.sqrt(2.6e-11 / (256000 * Math.PI));
        assertOkApprox(py.l_ex, expectedLex, 1e-14, 'Py l_ex');
        assertOkApprox(py.l_ex_alt, expectedLex / Math.SQRT2, 1e-14, 'Py l_ex_alt');

        // B_s = 0.32 * pi T, B_K = 0, B_Keff = -0.32 * pi T, B_W_0 = 0.5 * 0.008 * 0.32 * pi T
        assertOkApprox(py.B_s, 0.32 * Math.PI, 1e-14, 'Py B_s');
        assertOkApprox(py.B_K, 0, 1e-15, 'Py B_K');
        assertOkApprox(py.B_Keff, -0.32 * Math.PI, 1e-14, 'Py B_Keff');
        assertOkApprox(py.B_W_0, 0.00128 * Math.PI, 1e-14, 'Py B_W_0');
        assertOkApprox(py.B_D, 0, 1e-15, 'Py B_D');

        // Strict 'na' domain guards for K_u1 <= 0, K_eff <= 0, and D === 0
        for (const bareField of [
            py.Delta_0,
            py.delta_w_bare,
            py.sigma_0_bare,
            py.t_c,
            py.l_c_bare,
            py.R_sd,
        ]) {
            assert.equal(bareField.status, 'na');
            assert.equal(bareField.value, null);
        }
        for (const pmaField of [
            py.Delta_eff,
            py.delta_DW,
            py.sigma_0,
            py.sigma_DW,
            py.D_c,
            py.kappa,
            py.l_c_0,
            py.l_c,
            py.t_over_l_c_0,
            py.t_over_l_c,
            py.B_DMI,
            py.B_W_DMI,
        ]) {
            assert.equal(pmaField.status, 'na');
            assert.equal(pmaField.value, null);
            assert.equal(pmaField.reason, IN_PLANE_PMA_NA_REASON);
        }
        for (const dmiField of [py.xi_DMI, py.L_D, py.Q_sp]) {
            assert.equal(dmiField.status, 'na');
            assert.equal(dmiField.value, null);
        }
    });

    it('Preset (b) Co/Pt PMA + DMI (Q > 1, kappa < 1): matches analytical golden values', () => {
        const copt = computeCoreStatics(MATERIAL_PRESETS['copt-pma-dmi'].input);
        assert.equal(copt.valid, true);
        assertNoNonFiniteAnywhere(copt);

        // Hand analytical calculations:
        // Ms = 5.8e5, Aex = 1.5e-11, Ku1 = 8.0e5, D = 1.5e-3, alpha = 0.1, t = 0.8e-9
        // K_d = 2*pi*1e-7 * 3.364e11 = 67280 * pi = 211366.3536619986 J/m^3
        const kd = 67280 * Math.PI;
        const keff = 8.0e5 - kd; // 588633.6463380014 J/m^3
        assertOkApprox(copt.K_d, kd, 1e-14);
        assertOkApprox(copt.K_eff, keff, 1e-14);
        assertOkApprox(copt.Q, 8.0e5 / kd, 1e-14);
        assert.equal(copt.easyAxisRegime, 'perpendicular');
        assert.equal(copt.chiralRegime, 'metastable-chiral-pma');

        const deltaEff = Math.sqrt(1.5e-11 / keff); // ~5.04804056267e-9 m
        const sigma0 = 4 * Math.sqrt(1.5e-11 * keff); // ~1.18858458875e-2 J/m^2
        const sigmaDW = sigma0 - Math.PI * 1.5e-3; // ~7.17345690710e-3 J/m^2
        const dc = sigma0 / Math.PI;
        const kappa = 1.5e-3 / dc; // ~0.39647059 < 1

        assertOkApprox(copt.Delta_eff, deltaEff, 1e-14);
        assertOkApprox(copt.delta_DW, Math.PI * deltaEff, 1e-14);
        assertOkApprox(copt.sigma_0, sigma0, 1e-14);
        assertOkApprox(copt.sigma_DW, sigmaDW, 1e-14);
        assertOkApprox(copt.D_c, dc, 1e-14);
        assertOkApprox(copt.kappa, kappa, 1e-14);
        assert.equal(copt.kappa.value! < 1, true);

        const mu0Ms2 = 2 * kd;
        assertOkApprox(copt.l_c_0, sigma0 / mu0Ms2, 1e-14);
        assertOkApprox(copt.l_c, sigmaDW / mu0Ms2, 1e-14);
        assertOkApprox(copt.t_over_l_c, 0.8e-9 / (sigmaDW / mu0Ms2), 1e-14);
        assertOkApprox(copt.xi_DMI, 2.0e-8, 1e-14);
        assertOkApprox(copt.L_D, 4 * Math.PI * 1e-8, 1e-14);
        assertOkApprox(copt.Q_sp, 5.0e7, 1e-14);

        const bDmi = 1.5e-3 / (5.8e5 * deltaEff);
        assertOkApprox(copt.B_DMI, bDmi, 1e-14);
        assertOkApprox(copt.B_W_DMI, (Math.PI / 2) * 0.1 * bDmi, 1e-14);
    });

    it('Preset (c) High-DMI Chiral Multilayer (Q > 1, kappa > 1): flags negative wall energy & invalidates isolated-bubble l_c while preserving l_c_0', () => {
        const stripe = computeCoreStatics(MATERIAL_PRESETS['chiral-stripe-high-dmi'].input);
        assert.equal(stripe.valid, true);
        assertNoNonFiniteAnywhere(stripe);

        // Ms = 9.0e5, Aex = 1.0e-11, Ku1 = 6.0e5, D = 3.0e-3 => K_d = 162000*pi = 508938.0098815465
        const kd = 162000 * Math.PI;
        const keff = 6.0e5 - kd; // 91061.99011845352 > 0
        const sigma0 = 4 * Math.sqrt(1.0e-11 * keff);
        const dc = sigma0 / Math.PI;
        const kappa = 3.0e-3 / dc; // ~2.469122 > 1
        const sigmaDW = sigma0 - Math.PI * 3.0e-3; // ~ -5.60772e-3 < 0

        assertOkApprox(stripe.Q, 6.0e5 / kd, 1e-14);
        assertOkApprox(stripe.kappa, kappa, 1e-14);
        assert.equal(stripe.kappa.value! > 1, true);
        assertOkApprox(stripe.sigma_DW, sigmaDW, 1e-14);
        assert.equal(stripe.sigma_DW.value! < 0, true);
        assert.equal(stripe.chiralRegime, 'spontaneous-chiral-stripe');

        // Isolated-bubble l_c and t/l_c must be 'invalid' (value: null), while l_c_0 remains 'ok'
        assert.equal(stripe.l_c.status, 'invalid');
        assert.equal(stripe.l_c.value, null);
        assert.equal(stripe.t_over_l_c.status, 'invalid');
        assert.equal(stripe.t_over_l_c.value, null);
        assertOkApprox(stripe.l_c_0, sigma0 / (2 * kd), 1e-14);
        assertOkApprox(stripe.t_over_l_c_0, 1.0e-9 / (sigma0 / (2 * kd)), 1e-14);
    });

    it('Preset (d) 2D vdW Fe3GeTe2 (Q >> 1, D = 0): captures Delta_eff < l_ex and D === 0 guards', () => {
        const preset = MATERIAL_PRESETS['fe3gete2-vdw-pma'];
        const fgt = computeCoreStatics(preset.input);
        assert.equal(fgt.valid, true);
        assertNoNonFiniteAnywhere(fgt);

        // Ms = 3.76e5, Aex = 1.0e-12, Ku1 = 1.0e6, D = 0
        const kd = 2e-7 * Math.PI * 3.76e5 * 3.76e5; // 88829.16058415226
        const keff = 1.0e6 - kd; // 911170.8394158477
        assertOkApprox(fgt.K_d, kd, 1e-14);
        assertOkApprox(fgt.K_eff, keff, 1e-14);
        assertOkApprox(fgt.Delta_eff, Math.sqrt(1.0e-12 / keff), 1e-14);
        assertOkApprox(fgt.Q, 1.0e6 / kd, 1e-14);
        assert.equal(fgt.Q.value! > 11, true);
        assert.equal(fgt.chiralRegime, 'achiral-pma');
        assertOkApprox(fgt.kappa, 0, 1e-15);

        // Delta_eff (~1.048 nm) < l_ex (~3.355 nm)
        assert.equal(fgt.Delta_eff.value! < fgt.l_ex.value!, true);
        assert.equal(fgt.xi_DMI.status, 'na');
        assert.equal(fgt.L_D.status, 'na');
        assert.equal(fgt.Q_sp.status, 'na');
        assert.equal(fgt.B_W_DMI.status, 'na');

        const mesh = computeMeshDiagnostics({
            ...preset.recommendedMesh,
            statics: fgt,
        });
        assert.equal(mesh.controllingScale, 'Delta_eff');
        assertOkApprox(mesh.l_min, fgt.Delta_eff.value!, 1e-15);
    });

    it('never takes |K_u1| for negative K_u1 and guards exact kappa === 1 (sigma_DW === 0) against 1/0', () => {
        const negK = computeCoreStatics({
            M_s: 5e5,
            A_ex: 1e-11,
            K_u1: -4e5,
        });
        assert.equal(negK.Delta_0.status, 'na');
        assert.equal(negK.Delta_0.value, null);
        assert.equal(negK.R_sd.status, 'na');
        assertNoNonFiniteAnywhere(negK);

        // Construct exact kappa === 1 where D === D_c => sigma_DW === 0
        const base = computeCoreStatics({ M_s: 5e5, A_ex: 1e-11, K_u1: 8e5, t: 1e-9 });
        const exactDc = base.D_c.value!;
        const atCritical = computeCoreStatics({
            M_s: 5e5,
            A_ex: 1e-11,
            K_u1: 8e5,
            D: exactDc,
            t: 1e-9,
        });
        assert.equal(atCritical.chiralRegime, 'spontaneous-chiral-stripe');
        assert.equal(atCritical.l_c.status, 'invalid');
        assert.equal(atCritical.t_over_l_c.status, 'invalid');
        assert.equal(atCritical.t_over_l_c.value, null);
        assertNoNonFiniteAnywhere(atCritical);

        // Stoner-Wohlfarth astroid check at 0, 45, 90 deg
        assertOkApprox(computeStonerWohlfarthField(1.2, 0), 1.2, 1e-15);
        assertOkApprox(computeStonerWohlfarthField(1.2, 45), 0.6, 1e-15);
        assertOkApprox(computeStonerWohlfarthField(-1.2, 135), 0.6, 1e-15);
        assertOkApprox(computeStonerWohlfarthField(1.2, 90), 1.2, 1e-15);
    });
});

describe('4. Atomistic-to-Continuum & Crystallographic Multiscale Bridging', () => {
    it('computes BCC Fe saturation magnetization from crystallographic unit cell', () => {
        const feMs = computeUnitCellMagnetization({
            Z_fu: 2,
            mu_fu: 2.22,
            V_uc: Math.pow(2.8665e-10, 3),
        });
        // ~1.748e6 A/m
        assertOkApprox(feMs, (2 * 2.22 * MU_BOHR) / Math.pow(2.8665e-10, 3), 1e-14);
        assert.equal(feMs.value! > 1.74e6 && feMs.value! < 1.76e6, true);
    });

    it('verifies first-principles geometric prefactors, summation convention ratios, and spiral Q_sp invariant across all 4 lattices', () => {
        const J_J = 10 * 1e-3 * E_CHARGE; // 10 meV
        const d_J = 1.5 * 1e-3 * E_CHARGE; // 1.5 meV
        const k_u_J = 0.2 * 1e-3 * E_CHARGE; // 0.2 meV
        const a = 0.3e-9;
        const t_z = 0.6e-9;
        const mu_s = 3.0;
        const SQRT3 = Math.sqrt(3);

        const lattices: LatticeType[] = ['square', 'cubic', 'triangular', 'honeycomb'];

        for (const lattice of lattices) {
            const halfSum = convertAtomisticToContinuum({
                lattice,
                convention: 'half-sum',
                J_J,
                d_J,
                k_u_J,
                mu_s_bohr: mu_s,
                a,
                t_z,
            });
            const uniqueBond = convertAtomisticToContinuum({
                lattice,
                convention: 'unique-bond',
                J_J,
                d_J,
                k_u_J,
                mu_s_bohr: mu_s,
                a,
                t_z,
            });
            const doubleSum = convertAtomisticToContinuum({
                lattice,
                convention: 'double-sum',
                J_J,
                d_J,
                k_u_J,
                mu_s_bohr: mu_s,
                a,
                t_z,
            });

            assert.equal(halfSum.valid, true);
            assert.equal(uniqueBond.valid, true);
            assert.equal(doubleSum.valid, true);
            assertNoNonFiniteAnywhere(halfSum);
            assertNoNonFiniteAnywhere(uniqueBond);
            assertNoNonFiniteAnywhere(doubleSum);

            // -(1/2) sum_{i != j} J s_i.s_j === -sum_{<i < j>} J s_i.s_j (each undirected bond gets -J)
            assertApprox(uniqueBond.A_ex.value, halfSum.A_ex.value!, 1e-15, `${lattice} half-sum === unique-bond A_ex`);
            assertApprox(uniqueBond.D.value, halfSum.D.value!, 1e-15, `${lattice} half-sum === unique-bond D`);

            // -sum_{i != j} J s_i.s_j ('double-sum') is exactly 2x 'half-sum' and 'unique-bond' for pair terms,
            // while single-site M_s and K_u1 are strictly convention-invariant.
            assertApprox(doubleSum.A_ex.value, 2 * halfSum.A_ex.value!, 1e-15, `${lattice} double-sum = 2x A_ex`);
            assertApprox(doubleSum.D.value, 2 * halfSum.D.value!, 1e-15, `${lattice} double-sum = 2x D`);
            assertApprox(doubleSum.M_s.value, halfSum.M_s.value!, 1e-15, `${lattice} M_s invariant`);
            assertApprox(doubleSum.K_u1.value, halfSum.K_u1.value!, 1e-15, `${lattice} K_u1 invariant`);

            // Universal microscopic spiral wavevector invariant: Q_sp = |D| / (2 * A_ex) === |d_J| / (J_J * r_nn)
            for (const convOut of [halfSum, uniqueBond, doubleSum]) {
                const statics = computeCoreStatics({
                    M_s: convOut.M_s.value!,
                    A_ex: convOut.A_ex.value!,
                    K_u1: convOut.K_u1.value!,
                    D: convOut.D.value!,
                });
                assertOkApprox(
                    statics.Q_sp,
                    Math.abs(d_J) / (J_J * convOut.r_nn.value!),
                    1e-14,
                    `${lattice} (${convOut.convention}) Q_sp === |d| / (J * r_nn)`,
                );
            }
        }

        // Direct closed-form geometric prefactor check per lattice ('half-sum', c_conv = 1)
        const sq = convertAtomisticToContinuum({
            lattice: 'square',
            convention: 'half-sum',
            J_J,
            d_J,
            k_u_J,
            mu_s_bohr: mu_s,
            a,
            t_z,
        });
        assertOkApprox(sq.A_ex, J_J / (2 * t_z), 1e-15, 'square A_ex');
        assertOkApprox(sq.D, d_J / (a * t_z), 1e-15, 'square D');

        const cub = convertAtomisticToContinuum({
            lattice: 'cubic',
            convention: 'half-sum',
            J_J,
            d_J,
            k_u_J,
            mu_s_bohr: mu_s,
            a,
        });
        assertOkApprox(cub.A_ex, J_J / (2 * a), 1e-15, 'cubic A_ex');
        assertOkApprox(cub.D, d_J / (a * a), 1e-15, 'cubic D');

        const tri = convertAtomisticToContinuum({
            lattice: 'triangular',
            convention: 'half-sum',
            J_J,
            d_J,
            k_u_J,
            mu_s_bohr: mu_s,
            a,
            t_z,
        });
        assertOkApprox(tri.A_ex, (SQRT3 * J_J) / (2 * t_z), 1e-15, 'triangular A_ex');
        assertOkApprox(tri.D, (SQRT3 * d_J) / (a * t_z), 1e-15, 'triangular D');

        const hcBond = convertAtomisticToContinuum({
            lattice: 'honeycomb',
            convention: 'half-sum',
            J_J,
            d_J,
            k_u_J,
            mu_s_bohr: mu_s,
            a,
            t_z,
            honeycombLengthMode: 'bond',
        });
        const hcLat = convertAtomisticToContinuum({
            lattice: 'honeycomb',
            convention: 'half-sum',
            J_J,
            d_J,
            k_u_J,
            mu_s_bohr: mu_s,
            a: SQRT3 * a,
            t_z,
            honeycombLengthMode: 'lattice',
        });
        assertOkApprox(hcBond.A_ex, J_J / (2 * SQRT3 * t_z), 1e-15, 'honeycomb A_ex');
        assertApprox(hcTriRatio(tri.A_ex.value!, hcBond.A_ex.value!), 3, 1e-15, 'triangular / honeycomb A_ex === 3');
        assertApprox(hcLat.M_s.value, hcBond.M_s.value!, 1e-14, 'honeycomb lattice vs bond equivalence');
        assertApprox(hcLat.D.value, hcBond.D.value!, 1e-14, 'honeycomb lattice vs bond D equivalence');
    });
});

function hcTriRatio(aTri: number, aHc: number): number {
    return aTri / aHc;
}

describe('5. Dynamics, Kittel FMR Boundaries, Linewidth & FFT Diagnostics', () => {
    it('enforces OOP, IP, and ellipsoid Kittel saturation boundaries and exact FWHM / pp = sqrt(3)', () => {
        // Easy-plane Permalloy: B_Keff = -0.32 * pi ≈ -1.0053 T
        const pyUnsatOop = computeDynamics({
            M_s: 8.0e5,
            A_ex: 1.3e-11,
            K_u1: 0,
            B_ext: 0.5, // < 1.0053 T => unsaturated OOP, saturated IP!
            alpha: 0.008,
            geometry: 'IP',
        });
        assert.equal(pyUnsatOop.f_FMR_OOP.status, 'na');
        assert.equal(pyUnsatOop.f_FMR_IP.status, 'ok');
        assertOkApprox(
            pyUnsatOop.f_FMR_IP,
            (GAMMA_LL_MUMAX3 / (2 * Math.PI)) * Math.sqrt(0.5 * (0.5 + 0.32 * Math.PI)),
            1e-14,
            'Permalloy IP Kittel',
        );
        assertApprox(
            pyUnsatOop.Delta_B_FWHM.value! / pyUnsatOop.Delta_B_pp.value!,
            Math.sqrt(3),
            1e-15,
            'Delta_B_FWHM / Delta_B_pp === sqrt(3)',
        );
        // Permalloy spin-wave stiffness ~376 meV*A^2
        assert.equal(
            pyUnsatOop.D_sw_meV_A2.value! > 370 && pyUnsatOop.D_sw_meV_A2.value! < 380,
            true,
        );
        assertNoNonFiniteAnywhere(pyUnsatOop);

        // PMA Co/Pt: B_Keff > 0 => OOP valid at B_ext = 0, IP 'na' until B_ext > B_Keff
        const coptZeroField = computeDynamics({
            M_s: 5.8e5,
            A_ex: 1.5e-11,
            K_u1: 8.0e5,
            B_ext: 0,
            alpha: 0.1,
            geometry: 'OOP',
        });
        assert.equal(coptZeroField.f_FMR_OOP.status, 'ok');
        assert.equal(coptZeroField.f_FMR_IP.status, 'na');
        assert.equal(coptZeroField.mu_DW.status, 'ok');

        // Generalized ellipsoid Kittel: isotropic sphere (1/3, 1/3, 1/3) with Ku1 = 0 => f = gamma/(2*pi) * B_ext
        const sphereFmr = computeDynamics({
            M_s: 8.0e5,
            A_ex: 1.3e-11,
            K_u1: 0,
            B_ext: 0.25,
            alpha: 0.01,
            ellipsoidDemag: { Nx: 1 / 3, Ny: 1 / 3, Nz: 1 / 3 },
            geometry: 'ellipsoid',
        });
        assertOkApprox(
            sphereFmr.f_FMR_ellipsoid,
            (GAMMA_LL_MUMAX3 / (2 * Math.PI)) * 0.25,
            1e-14,
            'isotropic sphere FMR',
        );

        // Unstable +z maximum trap: thin-film factors (0, 0, 1) with Ku1 = 0 and B_ext = 0.2 < B_s
        // Both stiffnesses (0.2 - B_s) are negative, so their product is positive, yet +z is unstable!
        const unstableMax = computeDynamics({
            M_s: 8.0e5,
            A_ex: 1.3e-11,
            K_u1: 0,
            B_ext: 0.2,
            alpha: 0.01,
            ellipsoidDemag: { Nx: 0, Ny: 0, Nz: 1 },
            geometry: 'ellipsoid',
        });
        assert.equal(unstableMax.f_FMR_ellipsoid.status, 'na');
        assertNoNonFiniteAnywhere(unstableMax);
    });

    it('flags broadband sinc-FFT aliasing, nonlinear amplitude, and short t_0 truncation', () => {
        const goodFft = computeFftWindowDiagnostics({
            dt_sample: 5e-12, // f_Nyquist = 100 GHz
            T_total: 10e-9, // df = 0.1 GHz, N = 2000
            f_max: 40e9,
            B_rf: 1e-3,
            B_Keff: 0.5,
            t_0: 200e-12, // 8 lobes
        });
        assert.equal(goodFft.valid, true);
        assertOkApprox(goodFft.f_Nyquist, 100e9, 1e-14);
        assertOkApprox(goodFft.df_res, 1e8, 1e-14);
        assertOkApprox(goodFft.N_samples, 2000, 1e-15);
        assert.equal(goodFft.aliasingWarning, false);
        assert.equal(goodFft.linearRegimeWarning, false);
        assert.equal(goodFft.sincTruncationWarning, false);

        const badFft = computeFftWindowDiagnostics({
            dt_sample: 20e-12, // f_Nyquist = 25 GHz <= 40 GHz!
            T_total: 2e-9,
            f_max: 40e9,
            B_rf: 0.1, // 20% of B_Keff!
            B_Keff: 0.5,
            t_0: 25e-12, // 1 lobe < 3!
        });
        assert.equal(badFft.aliasingWarning, true);
        assert.equal(badFft.linearRegimeWarning, true);
        assert.equal(badFft.sincTruncationWarning, true);
        assertNoNonFiniteAnywhere(badFft);
    });
});

describe('6. Spintronics: SOT & Zhang-Li Parameter Decoupling', () => {
    it('computes SOT effective fields, MuMax3 Lambda = 1 mapping, p_vec check, and conflict warnings', () => {
        const sot = computeSot({
            M_s: 5.8e5,
            t_FM: 0.8e-9,
            J: 1.0e11,
            theta_SH: 0.08,
            eta_FL: -0.5,
            alpha: 0.1,
            p_vec: [0, -2, 0], // unnormalized!
            useCustomField: true,
        });
        assert.equal(sot.valid, true);
        assertNoNonFiniteAnywhere(sot);

        const expectedBdl = (HBAR * 0.08 * 1.0e11) / (2 * E_CHARGE * 5.8e5 * 0.8e-9);
        assertOkApprox(sot.B_DL, expectedBdl, 1e-14);
        assertOkApprox(sot.B_FL, -0.5 * expectedBdl, 1e-14);
        assertOkApprox(sot.eta_FL_over_alpha, -5, 1e-14);
        assertOkApprox(sot.slonczewskiMapping.Pol, 0.08, 1e-15);
        assertOkApprox(sot.slonczewskiMapping.EpsilonPrime, -0.02, 1e-15);
        assert.deepEqual(sot.p_hat, [0, -1, 0]);
        assert.equal(sot.pNormWarning, true);

        // Zero polarization vector rejected cleanly
        const zeroP = computeSot({
            M_s: 5.8e5,
            t_FM: 1e-9,
            J: 1e11,
            theta_SH: 0.1,
            p_vec: [0, 0, 0],
        });
        assert.equal(zeroP.valid, false);
        assertNoNonFiniteAnywhere(zeroP);

        // Shared J / Pol register conflict check
        assert.equal(
            checkSpintronicsRegisterConflict({
                enableSlonczewski: true,
                enableZhangLi: true,
            }).hasConflict,
            true,
        );
        assert.equal(
            checkSpintronicsRegisterConflict({
                enableSlonczewski: true,
                enableZhangLi: true,
                disableZhangLiTorque: true,
            }).hasConflict,
            false,
        );
    });

    it('keeps bulk Zhang-Li Pol decoupled from SOT theta_SH and distinguishes u_LLG vs u_mx3', () => {
        const zlG2Xi0 = computeZhangLi({
            M_s: 8.0e5,
            J: 1.0e12,
            Pol: 0.7,
            xi: 0,
            alpha: 0.01,
            g: 2.0,
        });
        // At g = 2 and xi = 0, u_LLG === u_mx3 identically
        assertApprox(zlG2Xi0.u_LLG.value, zlG2Xi0.u_mx3.value!, 1e-15, 'u_LLG === u_mx3 at g=2, xi=0');

        const zlXi = computeZhangLi({
            M_s: 8.0e5,
            J: 1.0e12,
            Pol: 0.7,
            xi: 0.5,
            alpha: 0.02,
            g: 2.1,
        });
        // u_LLG scales with g/2 = 1.05 and is independent of xi, whereas u_mx3 uses g=2 and 1/(1 + 0.25) = 0.8
        assertApprox(
            zlXi.u_LLG.value! / zlXi.u_mx3.value!,
            (2.1 / 2.0) * (1 + 0.5 * 0.5),
            1e-14,
        );
        assertOkApprox(zlXi.xi_over_alpha, 25, 1e-15);
        assertNoNonFiniteAnywhere(zlXi);
    });
});

describe('7. Thermal Fluctuations, Callen-Callen Rescaling & Local Modulation', () => {
    it('evaluates thermal fluctuations at 300 K and guards T = 0 K without NaN or Infinity', () => {
        const th300 = computeThermalFluctuations({
            T: 300,
            V_cell: 2e-9 * 2e-9 * 1e-9,
            K_eff: 5.0e5,
            V: 20e-9 * 20e-9 * 1e-9,
            M_s: 6.0e5,
            alpha: 0.05,
            dt: 1e-13,
        });
        assert.equal(th300.valid, true);
        assertOkApprox(th300.E_th_meV, (K_BOLTZMANN * 300) / (E_CHARGE * 1e-3), 1e-14);
        assert.equal(th300.Delta_th.value! > 40, true);
        assert.equal(th300.B_th_rms.status, 'ok');
        assertNoNonFiniteAnywhere(th300);

        const th0 = computeThermalFluctuations({
            T: 0,
            V_cell: 8e-27,
            K_eff: 5.0e5,
            M_s: 6.0e5,
            alpha: 0.05,
            dt: 1e-13,
        });
        assert.equal(th0.valid, true);
        assertOkApprox(th0.E_th_J, 0, 1e-15);
        assert.equal(th0.Delta_th.status, 'na');
        assert.equal(th0.B_th_rms.status, 'na');
        assertNoNonFiniteAnywhere(th0);
    });

    it('pipes Callen-Callen rescaling through core statics and captures thermally driven SRT', () => {
        // Choose Q(0) = 1.5 > 1 (OOP at T=0); at m = 0.5 with pK = 3, K_u1 ~ m^3 = 0.125 while K_d ~ m^2 = 0.25
        // so Q(T) = 1.5 * 0.5 = 0.75 < 1 (thermally driven spin-reorientation transition to in-plane!)
        const ms0 = 8.0e5;
        const kd0 = 0.5 * MU_0 * ms0 * ms0;
        const refInput = {
            M_s: ms0,
            A_ex: 1.2e-11,
            K_u1: 1.5 * kd0,
            D_ind: 1.0e-3,
        };

        const atZero = computeCallenCallenScaling({ reference: refInput, m: 1.0 });
        assert.equal(atZero.statics.easyAxisRegime, 'perpendicular');
        assertOkApprox(atZero.statics.Q, 1.5, 1e-14);

        const atHighT = computeCallenCallenScaling({ reference: refInput, m: 0.5 });
        assertOkApprox(atHighT.M_s_T, 0.5 * ms0, 1e-15);
        assertOkApprox(atHighT.A_ex_T, 0.25 * 1.2e-11, 1e-15);
        assertOkApprox(atHighT.K_u1_T, 0.125 * 1.5 * kd0, 1e-15);
        assertOkApprox(atHighT.D_T, 0.25 * 1.0e-3, 1e-15);
        assertOkApprox(atHighT.statics.Q, 0.75, 1e-14);
        assert.equal(atHighT.statics.easyAxisRegime, 'in-plane');
        assert.equal(atHighT.statics.Delta_eff.status, 'na');
        assertNoNonFiniteAnywhere(atHighT);

        // Out-of-domain m <= 0 or m > 1 rejected cleanly
        assert.equal(computeCallenCallenScaling({ reference: refInput, m: 0 }).valid, false);
        assert.equal(computeCallenCallenScaling({ reference: refInput, m: 1.1 }).valid, false);
    });

    it('computes surface anisotropy and enforces Delta_sigma_DW === 0 at identity defect modulation', () => {
        const surf = computeSurfaceAnisotropy({
            K_v: -1.0e5,
            K_s: 1.2e-3,
            t: 1.0e-9,
            n_surf: 2,
            M_s: 8.0e5,
        });
        assertOkApprox(surf.K_eff_surf, -1.0e5 + 2.4e6, 1e-14);
        assert.equal(surf.t_SRT.status, 'ok');
        assertNoNonFiniteAnywhere(surf);

        const coptInput = MATERIAL_PRESETS['copt-pma-dmi'].input;
        const identityDefect = computeLocalDefectModulation({
            baseline: coptInput,
            beta_K: 1,
            beta_D: 1,
            scale_A: 1,
        });
        assertOkApprox(identityDefect.Delta_sigma_DW, 0, 1e-15, 'identity modulation pinning step === 0');

        const softPinSite = computeLocalDefectModulation({
            baseline: coptInput,
            beta_K: 0.6,
            beta_D: 1.0,
            scale_A: 0.9,
        });
        assert.equal(softPinSite.Delta_sigma_DW.value! < 0, true, 'reduced K defect forms attractive well (< 0)');
        assert.equal(softPinSite.d_crit_2dw.status, 'ok');
        assertNoNonFiniteAnywhere(softPinSite);
    });
});

describe('8. Bidirectional Unit Converters, 7-Smooth cuFFT, Mesh Diagnostics & .mx3 Codegen', () => {
    it('round-trips all 13 required UI/CGS units accurately and rejects NaN / Infinity', () => {
        const cases: Array<[number, AnySupportedUnit, number]> = [
            [800, 'kA/m', 8.0e5],
            [0.8, 'MA/m', 8.0e5],
            [800, 'emu/cm^3', 8.0e5],
            [13, 'pJ/m', 1.3e-11],
            [1.3e-6, 'erg/cm', 1.3e-11],
            [800, 'kJ/m^3', 8.0e5],
            [0.8, 'MJ/m^3', 8.0e5],
            [8.0e6, 'erg/cm^3', 8.0e5],
            [1.5, 'mJ/m^2', 1.5e-3],
            [1.5, 'erg/cm^2', 1.5e-3],
            [250, 'mT', 0.25],
            [2500, 'Oe', 0.25],
            [1.0e7, 'A/cm^2', 1.0e11],
            [10, 'MA/cm^2', 1.0e11],
        ];

        for (const [uiVal, unit, expectedSI] of cases) {
            const si = toSIBase(uiVal, unit);
            assertOkApprox(si, expectedSI, 1e-14, `${uiVal} ${unit} -> SI`);
            const roundTrip = fromSIBase(si.value!, unit);
            assertOkApprox(roundTrip, uiVal, 1e-14, `${unit} round-trip`);
        }

        assertOkApprox(convertMagnetization(800, 'emu/cm^3', 'MA/m'), 0.8, 1e-14);
        assertOkApprox(convertExchange(13, 'pJ/m', 'erg/cm'), 1.3e-6, 1e-14);
        assertOkApprox(convertAnisotropy(1, 'MJ/m^3', 'erg/cm^3'), 1e7, 1e-14);
        assertOkApprox(convertSurfaceEnergy(2.5, 'mJ/m^2', 'J/m^2'), 2.5e-3, 1e-14);
        assertOkApprox(convertField(1000, 'Oe', 'mT'), 100, 1e-14);
        assertOkApprox(convertCurrentDensity(5, 'MA/cm^2', 'A/cm^2'), 5e6, 1e-14);

        assert.equal(toSIBase(Number.NaN, 'kA/m').status, 'invalid');
        assert.equal(fromSIBase(Number.POSITIVE_INFINITY, 'mT').status, 'invalid');
    });

    it('handles 7-smooth cuFFT factorization edge cases and mesh resolution / PBC winding diagnostics', () => {
        assert.equal(isSevenSmooth(1), true);
        assert.deepEqual(checkSevenSmooth(1), { n: 1, isSmooth: true, lower: 1, upper: 1 });
        assert.deepEqual(checkSevenSmooth(128), { n: 128, isSmooth: true, lower: 128, upper: 128 });
        assert.deepEqual(checkSevenSmooth(11), { n: 11, isSmooth: false, lower: 10, upper: 12 });
        assert.deepEqual(checkSevenSmooth(13), { n: 13, isSmooth: false, lower: 12, upper: 14 });
        assert.deepEqual(checkSevenSmooth(257), { n: 257, isSmooth: false, lower: 256, upper: 270 });
        assert.deepEqual(checkSevenSmooth(511), { n: 511, isSmooth: false, lower: 504, upper: 512 });
        assert.equal(checkSevenSmooth(0), null);
        assert.equal(checkSevenSmooth(-8), null);
        assert.equal(checkSevenSmooth(3.5), null);

        // Mesh diagnostics: PBC reduces 2x zero-padding VRAM, and small PBC box (L_box < L_D/2) guards N_wind === 0
        const coptStatics = computeCoreStatics(MATERIAL_PRESETS['copt-pma-dmi'].input);
        const openMesh = computeMeshDiagnostics({
            Nx: 32,
            Ny: 32,
            Nz: 2,
            dx: 1.0e-9,
            dy: 1.0e-9,
            dz: 0.4e-9,
            PBC_x: 0,
            PBC_y: 0,
            PBC_z: 0,
            statics: coptStatics,
        });
        const pbcSmallBoxMesh = computeMeshDiagnostics({
            Nx: 32,
            Ny: 32,
            Nz: 2,
            dx: 1.0e-9, // Lx = 32 nm < L_D/2 (~62.8 nm) => N_wind === 0!
            dy: 1.0e-9,
            dz: 0.4e-9,
            PBC_x: 4,
            PBC_y: 4,
            PBC_z: 0,
            statics: coptStatics,
        });

        assert.equal(openMesh.resolutionGrade, 'pass');
        assert.equal(openMesh.ovfBinary4Bytes.value, 12 * 32 * 32 * 2);
        assert.equal(pbcSmallBoxMesh.vramEstimateBytes.value! < openMesh.vramEstimateBytes.value!, true);
        assert.equal(pbcSmallBoxMesh.spiralWinding.length, 2);
        assert.equal(pbcSmallBoxMesh.spiralWinding[0]!.N_wind.value, 0);
        assert.equal(pbcSmallBoxMesh.spiralWinding[0]!.quantizedPitch.status, 'na');
        assertNoNonFiniteAnywhere(openMesh);
        assertNoNonFiniteAnywhere(pbcSmallBoxMesh);
    });

    it('generates clean SI MuMax3 (.mx3) scripts across core, dual-mode SOT, and FMR sinc blocks', () => {
        const preset = MATERIAL_PRESETS['copt-pma-dmi'];
        const out = generateMx3Script({
            grid: {
                ...preset.recommendedMesh,
                PBC_x: 2,
                PBC_y: 2,
            },
            material: {
                M_s: preset.input.M_s,
                A_ex: preset.input.A_ex,
                K_u1: preset.input.K_u1,
                D_ind: preset.input.D_ind,
                alpha: preset.input.alpha!,
                gamma: { mode: 'codata' },
            },
            sot: {
                mode: 'both',
                J: 5e10,
                theta_SH: 0.08,
                eta_FL: 0.25,
                t_FM: 0.8e-9,
                p_vec: [0, -1, 0],
            },
            fmr: {
                B_static: [0, 0, 0.2],
                rfDirection: [1, 0, 0],
                B_rf: 1e-3,
                f_max: 30e9,
                t_0: 250e-12,
                dt_sample: 10e-12,
                T_total: 5e-9,
            },
        });

        assert.equal(out.valid, true);
        assert.equal(out.script.includes('SetGridsize(256, 256, 1)'), true);
        assert.equal(out.script.includes('SetPBC(2, 2, 0)'), true);
        assert.equal(out.script.includes('GammaLL = 176085963000'), true);
        assert.equal(out.script.includes('AddFieldTerm(Add(B_SOT_DL, B_SOT_FL))'), true);
        assert.equal(out.script.includes('sinc(2*pi*f_max*(t-t_0))'), true);
        assert.equal(out.script.includes('NaN'), false);
        assert.equal(out.script.includes('Infinity'), false);
    });
});

describe('9. Adversarial Subnormal, Overflow & Unsafe-Integer Torture Tests', () => {
    it('handles subnormal Number.MIN_VALUE aspect ratios in Aharoni demag without NaN or Infinity', () => {
        const subFilm = computeAharoniPrism(1, 1, Number.MIN_VALUE);
        assert.equal(subFilm.trace.status, 'ok');
        assertOkApprox(subFilm.Nz, 1, 1e-12);
        assertOkApprox(subFilm.Nx, 0, 1e-12);
        assertOkApprox(subFilm.Ny, 0, 1e-12);
        assertNoNonFiniteAnywhere(subFilm);

        const subRod = computeAharoniPrism(Number.MIN_VALUE, Number.MIN_VALUE, 1);
        assertOkApprox(subRod.Nx, 0.5, 1e-12);
        assertOkApprox(subRod.Ny, 0.5, 1e-12);
        assertOkApprox(subRod.Nz, 0, 1e-12);
        assertNoNonFiniteAnywhere(subRod);

        // Extreme > 1e323 cross-float64 dynamic range where normalized ratios underflow to 0
        const ultraSheet = computeAharoniPrism(1e200, 1e200, 1e-200);
        assertOkApprox(ultraSheet.Nx, 0, 1e-12);
        assertOkApprox(ultraSheet.Ny, 0, 1e-12);
        assertOkApprox(ultraSheet.Nz, 1, 1e-12);
        assertOkApprox(ultraSheet.trace, 1, 1e-15);
        assertNoNonFiniteAnywhere(ultraSheet);

        const maxSpanHierarchy = computeAharoniPrism(1e308, 1, 1e-308);
        assertOkApprox(maxSpanHierarchy.Nx, 0, 1e-12);
        assertOkApprox(maxSpanHierarchy.Ny, 0, 1e-12);
        assertOkApprox(maxSpanHierarchy.Nz, 1, 1e-12);
        assertOkApprox(maxSpanHierarchy.trace, 1, 1e-15);
        assertNoNonFiniteAnywhere(maxSpanHierarchy);

        const ultraSquareRodX = computeAharoniPrism(1e200, 1e-200, 1e-200);
        assertOkApprox(ultraSquareRodX.Nx, 0, 1e-12);
        assertOkApprox(ultraSquareRodX.Ny, 0.5, 1e-12);
        assertOkApprox(ultraSquareRodX.Nz, 0.5, 1e-12);
        assertOkApprox(ultraSquareRodX.trace, 1, 1e-15);

        // 2:1 cross-section infinite rod at 1e400 aspect ratio must match 1e9 finite rod 2D limit
        const ultraRectRodX = computeAharoniPrism(1e200, 2e-200, 1e-200);
        const refRectRodX = computeAharoniPrism(1e9, 2, 1);
        assertOkApprox(ultraRectRodX.Nx, 0, 1e-12);
        assertOkApprox(ultraRectRodX.Ny, refRectRodX.Ny.value!, 1e-7);
        assertOkApprox(ultraRectRodX.Nz, refRectRodX.Nz.value!, 1e-7);
        assertOkApprox(ultraRectRodX.trace, 1, 1e-15);
        assertNoNonFiniteAnywhere(ultraRectRodX);
    });

    it('rejects subnormal l_ex underflow and synthetic zero-scale statics in mesh diagnostics without crashing', () => {
        const subnormalAex = computeCoreStatics({
            M_s: 1e5,
            A_ex: Number.MIN_VALUE,
            K_u1: 0,
        });
        assert.equal(subnormalAex.valid, false);
        assertNoNonFiniteAnywhere(subnormalAex);

        const meshFromSubnormal = computeMeshDiagnostics({
            Nx: 16,
            Ny: 16,
            Nz: 1,
            dx: 1e-9,
            dy: 1e-9,
            dz: 1e-9,
            statics: subnormalAex,
        });
        assert.equal(meshFromSubnormal.valid, false);
        assertNoNonFiniteAnywhere(meshFromSubnormal);

        // Even if a caller passes a synthetic valid:true CoreStaticOutput with 0 scales, never throw
        const baseValid = computeCoreStatics(MATERIAL_PRESETS['permalloy-thin-film'].input);
        const syntheticZeroScale = {
            ...baseValid,
            l_ex: { value: 0, status: 'ok' as const },
        };
        const meshSynthetic = computeMeshDiagnostics({
            Nx: 16,
            Ny: 16,
            Nz: 1,
            dx: 1e-9,
            dy: 1e-9,
            dz: 1e-9,
            statics: syntheticZeroScale,
        });
        assert.equal(meshSynthetic.valid, false);
        assertNoNonFiniteAnywhere(meshSynthetic);
    });

    it('preserves negative pure D_bulk chirality sign in Callen-Callen scaling and local defect modulation', () => {
        const ccBulk = computeCallenCallenScaling({
            reference: { M_s: 3.84e5, A_ex: 8.78e-12, K_u1: 0, D_bulk: -1.58e-3 },
            m: 0.8,
        });
        assert.equal(ccBulk.valid, true);
        assertOkApprox(ccBulk.D_T, -1.58e-3 * 0.64, 1e-14, 'negative D_bulk sign preserved in D_T');
        assertNoNonFiniteAnywhere(ccBulk);

        const defBulk = computeLocalDefectModulation({
            baseline: { M_s: 3.84e5, A_ex: 8.78e-12, K_u1: 5e5, D_bulk: -1.58e-3 },
            beta_D: 0.5,
        });
        assert.equal(defBulk.valid, true);
        assertOkApprox(defBulk.D_loc, -1.58e-3 * 0.5, 1e-14, 'negative D_bulk sign preserved in D_loc');
        assertNoNonFiniteAnywhere(defBulk);
    });

    it('enforces MuMax3 Dind+Dbulk exclusivity, signed J<0 SOT codegen, FMR linear-regime warnings, and clean minus syntax', () => {
        const preset = MATERIAL_PRESETS['copt-pma-dmi'];

        // 1. Simultaneous Dind != 0 and Dbulk != 0 must fail-fast (fatal error in MuMax3 engine/exchange.go)
        const bothDmi = generateMx3Script({
            grid: preset.recommendedMesh,
            material: {
                M_s: 5.8e5,
                A_ex: 1.5e-11,
                K_u1: 8.0e5,
                D_ind: 1.5e-3,
                D_bulk: 0.5e-3,
                alpha: 0.1,
            },
        });
        assert.equal(bothDmi.valid, false);
        assert.equal(bothDmi.warnings.some((w) => w.includes('Dind') && w.includes('Dbulk')), true);

        // 2. Negative J < 0 reverses SOT polarity in both native Slonczewski and custom AddFieldTerm modes
        const posJ = generateMx3Script({
            grid: preset.recommendedMesh,
            material: { M_s: 5.8e5, A_ex: 1.5e-11, K_u1: 8.0e5, alpha: 0.1 },
            sot: { mode: 'both', J: 5e10, theta_SH: 0.08, eta_FL: 0.25, t_FM: 0.8e-9, p_vec: [0, -1, 0] },
        });
        const negJ = generateMx3Script({
            grid: preset.recommendedMesh,
            material: { M_s: 5.8e5, A_ex: 1.5e-11, K_u1: 8.0e5, alpha: 0.1 },
            sot: { mode: 'both', J: -5e10, theta_SH: 0.08, eta_FL: 0.25, t_FM: 0.8e-9, p_vec: [0, -1, 0] },
        });
        assert.equal(posJ.valid && negJ.valid, true);
        assert.equal(posJ.blocks.sot!.includes('J = vector(0, 0, 50000000000)'), true);
        assert.equal(negJ.blocks.sot!.includes('J = vector(0, 0, -50000000000)'), true);
        assert.equal(negJ.blocks.sot!.includes('Const(-0.0028371205041)'), true);
        assert.equal(negJ.blocks.sot!.includes('Const(-0.000709280126025)'), true);

        // 3. Large B_rf triggers linear-regime warning in codegen and negative rfDirection formats without '+ -'
        const hugeRf = generateMx3Script({
            grid: preset.recommendedMesh,
            material: { M_s: 5.8e5, A_ex: 1.5e-11, K_u1: 8.0e5, alpha: 0.1 },
            fmr: {
                B_static: [0.2, 0, 0],
                rfDirection: [-1, 0, 0],
                B_rf: 5.0,
                f_max: 20e9,
                t_0: 500e-12,
                dt_sample: 5e-12,
                T_total: 5e-9,
            },
        });
        assert.equal(hugeRf.valid, true);
        assert.equal(hugeRf.warnings.some((w) => w.includes('Nonlinear FMR excitation risk')), true);
        assert.equal(hugeRf.blocks.fmr!.includes('0.2 - B_rf * sinc(2*pi*f_max*(t-t_0))'), true);
        assert.equal(hugeRf.blocks.fmr!.includes('+ -'), false);
    });

    it('rejects unsafe integers (1e308) and extreme float64 overflows without hanging or leaking Infinity', () => {
        assert.equal(checkSevenSmooth(1e308), null);
        assert.equal(isSevenSmooth(1e308), false);

        const hugeSmooth = checkSevenSmooth(1_000_000_007); // prime ~1e9
        assert.notEqual(hugeSmooth, null);
        assert.equal(hugeSmooth!.isSmooth, false);
        assert.equal(hugeSmooth!.lower < 1_000_000_007 && isSevenSmooth(hugeSmooth!.lower), true);
        assert.equal(hugeSmooth!.upper > 1_000_000_007 && isSevenSmooth(hugeSmooth!.upper), true);

        const overflowStatics = computeCoreStatics({
            M_s: 1e200,
            A_ex: 1e-11,
            K_u1: 1e5,
        });
        assert.equal(overflowStatics.valid, false);
        assertNoNonFiniteAnywhere(overflowStatics);

        const underflowLattice = convertAtomisticToContinuum({
            lattice: 'cubic',
            convention: 'half-sum',
            J_J: 1e-21,
            mu_s_bohr: 2,
            a: 1e-200,
        });
        assert.equal(underflowLattice.valid, false);
        assertNoNonFiniteAnywhere(underflowLattice);

        const overflowFft = computeFftWindowDiagnostics({
            dt_sample: Number.MIN_VALUE,
            T_total: 1e20,
            f_max: 1e9,
        });
        assert.equal(overflowFft.valid, false);
        assertNoNonFiniteAnywhere(overflowFft);

        // Partial-overflow core statics, mesh diagnostics, spintronics, and invalid runtime geometry rejected cleanly
        const overflowQStatics = computeCoreStatics({
            M_s: 1e-150,
            A_ex: 1e-11,
            K_u1: 1e200,
        });
        assert.equal(overflowQStatics.valid, false);
        assertNoNonFiniteAnywhere(overflowQStatics);

        const overflowMesh = computeMeshDiagnostics({
            Nx: 1e12,
            Ny: 1e12,
            Nz: 1e12,
            dx: 1e200,
            dy: 1e200,
            dz: 1e200,
            statics: MATERIAL_PRESETS['permalloy-thin-film'].input,
        });
        assert.equal(overflowMesh.valid, false);
        assertNoNonFiniteAnywhere(overflowMesh);

        const badGeomDyn = computeDynamics({
            M_s: 8e5,
            A_ex: 1.3e-11,
            K_u1: 0,
            B_ext: 0.5,
            alpha: 0.01,
            geometry: 'INVALID_GEOM' as unknown as 'OOP',
        });
        assert.equal(badGeomDyn.valid, false);
        assertNoNonFiniteAnywhere(badGeomDyn);

        const overflowSot = computeSot({
            M_s: 1e-200,
            t_FM: 1e-200,
            J: 1e300,
            theta_SH: 1,
        });
        assert.equal(overflowSot.valid, false);
        assertNoNonFiniteAnywhere(overflowSot);

        const overflowZl = computeZhangLi({
            M_s: 1e-200,
            J: 1e300,
            Pol: 1,
        });
        assert.equal(overflowZl.valid, false);
        assertNoNonFiniteAnywhere(overflowZl);
    });

    it('fails fast on invalid film thickness t and prevents intermediate sqrt(A_ex * K) float64 overflow in computeCoreStatics', () => {
        // 1. Explicit invalid input.t must fail fast with valid: false in both PMA and in-plane regimes
        for (const badT of [0, -5e-9, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
            const badPma = computeCoreStatics({
                ...MATERIAL_PRESETS['copt-pma-dmi'].input,
                t: badT,
            });
            assert.equal(badPma.valid, false, `Expected valid:false for PMA t=${String(badT)}`);
            assert.equal(badPma.easyAxisRegime, 'invalid');
            assert.equal(badPma.chiralRegime, 'invalid');
            assertNoNonFiniteAnywhere(badPma);

            const badIp = computeCoreStatics({
                ...MATERIAL_PRESETS['permalloy-thin-film'].input,
                t: badT,
            });
            assert.equal(badIp.valid, false, `Expected valid:false for IP t=${String(badT)}`);
            assertNoNonFiniteAnywhere(badIp);
        }

        // 2. Factored sqrt(A_ex) * sqrt(K_u1) when A_ex * K_u1 = 1e400 overflows float64
        const hugeBare = computeCoreStatics({
            M_s: 1e150,
            A_ex: 1e200,
            K_u1: 1e200,
        });
        assert.equal(hugeBare.valid, true);
        assertOkApprox(hugeBare.sigma_0_bare, 4e200, 1e-14, 'factored sigma_0_bare');
        assertOkApprox(hugeBare.l_c_bare, 4e200 / (MU_0 * 1e300), 1e-14, 'factored l_c_bare');
        assertOkApprox(hugeBare.R_sd, 36e200 / (MU_0 * 1e300), 1e-14, 'factored R_sd');
        assertNoInvalidQuantities(hugeBare);
        assertNoNonFiniteAnywhere(hugeBare);

        // 3. Factored sqrt(A_ex) * sqrt(K_eff) and D^2 / (2 * A_ex * M_s) in PMA regime
        const hugePma = computeCoreStatics({
            M_s: 1e100,
            A_ex: 1e200,
            K_u1: 1e200,
            D: 1e199,
            t: 1,
        });
        const expectedHugeKeff = 1e200 - 0.5 * MU_0 * 1e200;
        assert.equal(hugePma.valid, true);
        assertOkApprox(
            hugePma.sigma_0,
            4 * Math.sqrt(1e200) * Math.sqrt(expectedHugeKeff),
            1e-14,
            'factored PMA sigma_0',
        );
        assertOkApprox(hugePma.B_D, 5e97, 1e-14, 'factored B_D');
        assertNoInvalidQuantities(hugePma);
        assertNoNonFiniteAnywhere(hugePma);

        // 4. Genuine derived quantity overflow (e.g. 4 * sqrt(A_ex) * sqrt(K_u1) > MAX_VALUE, or xi_DMI > MAX_VALUE)
        // must return valid: false rather than valid: true with 'invalid' child fields
        const trueSigmaOverflow = computeCoreStatics({
            M_s: 1e100,
            A_ex: 1e308,
            K_u1: 1e308,
        });
        assert.equal(trueSigmaOverflow.valid, false);
        assertNoNonFiniteAnywhere(trueSigmaOverflow);

        const trueXiOverflow = computeCoreStatics({
            M_s: 1e5,
            A_ex: 1e300,
            K_u1: 0,
            D: 1e-200,
        });
        assert.equal(trueXiOverflow.valid, false);
        assertNoNonFiniteAnywhere(trueXiOverflow);

        // Verify all 4 built-in presets also satisfy the zero-invalid-field invariant
        for (const preset of MATERIAL_PRESET_LIST) {
            const out = computeCoreStatics(preset.input);
            assert.equal(out.valid, true);
            const allowed =
                out.chiralRegime === 'spontaneous-chiral-stripe'
                    ? new Set(['root.l_c', 'root.t_over_l_c'])
                    : new Set<string>();
            assertNoInvalidQuantities(out, allowed);
        }
    });

    it('validates optional inputs at the boundary and factors Kittel square roots in computeDynamics', () => {
        const baseDyn = {
            M_s: 8.0e5,
            A_ex: 1.3e-11,
            K_u1: 0,
            B_ext: 0.5,
            alpha: 0.01,
        };

        // 1. Invalid ellipsoidDemag rejected with valid: false regardless of active geometry
        for (const badEllip of [
            { Nx: -0.1, Ny: 0.5, Nz: 0.6 },
            { Nx: 0.3, Ny: Number.NaN, Nz: 0.7 },
            { Nx: 0, Ny: 0, Nz: Number.POSITIVE_INFINITY },
        ]) {
            const res = computeDynamics({ ...baseDyn, ellipsoidDemag: badEllip, geometry: 'OOP' });
            assert.equal(res.valid, false);
            assertNoNonFiniteAnywhere(res);
        }

        // 2. Invalid linewidthFreqHz rejected with valid: false
        for (const badFreq of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
            const res = computeDynamics({ ...baseDyn, linewidthFreqHz: badFreq });
            assert.equal(res.valid, false);
            assertNoNonFiniteAnywhere(res);
        }

        // 3. Invalid B_ref (<= 0 or non-finite) rejected with valid: false
        for (const badBref of [0, -0.2, Number.NaN, Number.POSITIVE_INFINITY]) {
            const res = computeDynamics({ ...baseDyn, B_ref: badBref });
            assert.equal(res.valid, false);
            assertNoNonFiniteAnywhere(res);
        }

        // 4. Factored IP and ellipsoid Kittel square roots avoid intermediate B_ext^2 overflow at B_ext = 1e200
        const hugeFieldDyn = computeDynamics({
            M_s: 8.0e5,
            A_ex: 1.3e-11,
            K_u1: 0,
            B_ext: 1e200,
            alpha: 0.01,
            ellipsoidDemag: { Nx: 0.2, Ny: 0.3, Nz: 0.5 },
            geometry: 'IP',
        });
        assert.equal(hugeFieldDyn.valid, true);
        assertOkApprox(
            hugeFieldDyn.f_FMR_IP,
            (GAMMA_LL_MUMAX3 / (2 * Math.PI)) * 1e200,
            1e-13,
            'factored f_FMR_IP at 1e200 T',
        );
        assertOkApprox(
            hugeFieldDyn.f_FMR_ellipsoid,
            (GAMMA_LL_MUMAX3 / (2 * Math.PI)) * 1e200,
            1e-13,
            'factored f_FMR_ellipsoid at 1e200 T',
        );
        assertNoInvalidQuantities(hugeFieldDyn);
        assertNoNonFiniteAnywhere(hugeFieldDyn);

        // 5. Genuine active dynamical output overflow returns valid: false
        const overflowFreqDyn = computeDynamics({
            ...baseDyn,
            B_ext: 1e305,
        });
        assert.equal(overflowFreqDyn.valid, false);
        assertNoNonFiniteAnywhere(overflowFreqDyn);
    });

    it('guards float64 overflows and 0 * Infinity indeterminate products across thermal, Callen-Callen, surface anisotropy & local defects', () => {
        // 1. computeThermalFluctuations: E_b_eV, Delta_th, e_th_grid overflows and invalid V mark valid: false
        const ebEvOverflow = computeThermalFluctuations({
            T: 300,
            K_eff: 1e300,
            V: 1,
        });
        assert.equal(ebEvOverflow.valid, false);
        assert.equal(ebEvOverflow.E_b_eV.status, 'invalid');
        assertNoNonFiniteAnywhere(ebEvOverflow);

        const deltaThOverflow = computeThermalFluctuations({
            T: 1e-200,
            K_eff: 1e200,
            V: 1,
        });
        assert.equal(deltaThOverflow.valid, false);
        assert.equal(deltaThOverflow.Delta_th.status, 'invalid');
        assertNoNonFiniteAnywhere(deltaThOverflow);

        const gridThOverflow = computeThermalFluctuations({
            T: 1e300,
            V_cell: 1e-40,
        });
        assert.equal(gridThOverflow.valid, false);
        assert.equal(gridThOverflow.e_th_grid.status, 'invalid');
        assertNoNonFiniteAnywhere(gridThOverflow);

        const badOptionalV = computeThermalFluctuations({
            T: 300,
            V: -5,
        });
        assert.equal(badOptionalV.valid, false);
        assertNoNonFiniteAnywhere(badOptionalV);

        // 2. computeCallenCallenScaling: prevents 0 * Infinity = NaN when m^p overflows and D = 0 or K_u1 = 0
        const ccNearLimit = computeCallenCallenScaling({
            reference: { M_s: 8e5, A_ex: 1.3e-11, K_u1: 0, D: 0 },
            m: 0.5,
            pD: -1000,
        });
        assert.equal(ccNearLimit.valid, true);
        assertOkApprox(ccNearLimit.D_T, 0, 1e-15);
        assertNoInvalidQuantities(ccNearLimit);
        assertNoNonFiniteAnywhere(ccNearLimit);

        for (const ccBad of [
            {
                reference: { M_s: 8e5, A_ex: 1.3e-11, K_u1: 0, D: 0 },
                m: 0.5,
                pD: -1024,
            },
            {
                reference: { M_s: 8e5, A_ex: 1.3e-11, K_u1: 0, D_ind: 0, D_bulk: 0 },
                m: 0.1,
                pD: -1000,
            },
            {
                reference: { M_s: 8e5, A_ex: 1.3e-11, K_u1: 1e20, D: 0 },
                m: 0.5,
                pK: -1000,
            },
        ]) {
            const res = computeCallenCallenScaling(ccBad);
            assert.equal(res.valid, false);
            assert.equal(res.K_u1_T.status, 'invalid');
            assert.equal(res.D_T.status, 'invalid');
            assertNoNonFiniteAnywhere(res);
        }

        // 3. computeSurfaceAnisotropy: returns valid: false with clean invalidResult fields on overflow
        const surfOverflow = computeSurfaceAnisotropy({
            K_v: 0,
            K_s: 1e200,
            t: 1e-200,
        });
        assert.equal(surfOverflow.valid, false);
        assert.equal(surfOverflow.K_eff_surf.status, 'invalid');
        assert.equal(surfOverflow.K_eff_net_thinFilm.status, 'invalid');
        assert.equal(surfOverflow.t_SRT.status, 'invalid');
        assertNoNonFiniteAnywhere(surfOverflow);

        const tSrtOverflow = computeSurfaceAnisotropy({
            K_v: 0,
            K_s: 1e200,
            t: 1,
            M_s: 1e-100,
        });
        assert.equal(tSrtOverflow.valid, false);
        assert.equal(tSrtOverflow.t_SRT.status, 'invalid');
        assertNoNonFiniteAnywhere(tSrtOverflow);

        // 4. computeLocalDefectModulation: factors sqrt(aLoc) * sqrt(kEffLoc) and rejects overflow with valid: false
        const hugeDefectValid = computeLocalDefectModulation({
            baseline: {
                M_s: 1e100,
                A_ex: 1e200,
                K_u1: 1e200,
                D: 1e199,
            },
            beta_K: 1.44,
            scale_A: 1.21,
            beta_D: 1.0,
        });
        const expectedHugeKeffLoc = 1.44 * 1e200 - 0.5 * MU_0 * 1e200;
        assert.equal(hugeDefectValid.valid, true);
        assertOkApprox(
            hugeDefectValid.sigma_DW_loc,
            4 * Math.sqrt(1.21 * 1e200) * Math.sqrt(expectedHugeKeffLoc) - Math.PI * 1e199,
            1e-14,
        );
        assertNoInvalidQuantities(hugeDefectValid);
        assertNoNonFiniteAnywhere(hugeDefectValid);

        const betaKOverflow = computeLocalDefectModulation({
            baseline: MATERIAL_PRESETS['copt-pma-dmi'].input,
            beta_K: 1e305,
        });
        assert.equal(betaKOverflow.valid, false);
        assert.equal(betaKOverflow.A_loc.status, 'invalid');
        assert.equal(betaKOverflow.K_loc.status, 'invalid');
        assert.equal(betaKOverflow.sigma_DW_loc.status, 'invalid');
        assert.equal(betaKOverflow.Delta_sigma_DW.status, 'invalid');
        assert.equal(betaKOverflow.d_crit_2dw.status, 'invalid');
        assertNoNonFiniteAnywhere(betaKOverflow);

        // 5. Additional extreme-range guards across constants, units, and spintronics ratios
        const tinyG = resolveGammaLL({ mode: 'g-factor', g: 1e-305 });
        assertOkApprox(tinyG, 1e-305 * (MU_BOHR / HBAR), 1e-13, 'subnormal-safe gammaLL');
        assertNoNonFiniteAnywhere(tinyG);

        const hugeCurrConv = convertCurrentDensity(1e300, 'MA/cm^2', 'A/cm^2');
        assertOkApprox(hugeCurrConv, 1e306, 1e-13, 'factored unit conversion without SI intermediate overflow');

        const sotRatioOverflow = computeSot({
            M_s: 5.8e5,
            t_FM: 1e-9,
            J: 0,
            theta_SH: 0.1,
            eta_FL: 1e200,
            alpha: 1e-200,
        });
        assert.equal(sotRatioOverflow.valid, false);
        assertNoNonFiniteAnywhere(sotRatioOverflow);

        const zlRatioOverflow = computeZhangLi({
            M_s: 8e5,
            J: 1e10,
            Pol: 0.5,
            xi: 1e100,
            alpha: 1e-250,
        });
        assert.equal(zlRatioOverflow.valid, false);
        assertNoNonFiniteAnywhere(zlRatioOverflow);
    });

    it('prevents non-finite Callen-Callen exponent leaks, hypot unit-vector collapse, cross-subnormal Aharoni rod distortion, and premature subnormal underflows', () => {
        // 1. Callen-Callen non-finite or -0 exponents never leak NaN, Infinity, -Infinity, or -0
        for (const badP of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
            const badCc = computeCallenCallenScaling({
                reference: { M_s: 8e5, A_ex: 1e-11, K_u1: 0 },
                m: 0.5,
                pA: badP,
                pK: badP,
                pD: badP,
            });
            assert.equal(badCc.valid, false);
            assert.equal(badCc.exponents, null);
            assertNoNonFiniteAnywhere(badCc);
        }
        const negZeroCc = computeCallenCallenScaling({
            reference: { M_s: 8e5, A_ex: 1e-11, K_u1: 0 },
            m: 0.5,
            pA: -0,
            pK: -0,
            pD: -0,
        });
        assert.equal(negZeroCc.valid, true);
        assert.deepEqual(negZeroCc.exponents, { pA: 0, pK: 0, pD: 0 });
        assertNoNonFiniteAnywhere(negZeroCc);

        // 2. Vector norm overflow in computeSot and generateMx3Script fails fast instead of collapsing to [0, 0, 0]
        const sotOverflowVec = computeSot({
            M_s: 5.8e5,
            t_FM: 1e-9,
            J: 1e11,
            theta_SH: 0.1,
            p_vec: [1.5e308, 1.5e308, 0],
        });
        assert.equal(sotOverflowVec.valid, false);
        assert.equal(sotOverflowVec.p_hat, null);
        assertNoNonFiniteAnywhere(sotOverflowVec);

        const mx3OverflowAnis = generateMx3Script({
            grid: { Nx: 16, Ny: 16, Nz: 1, dx: 1e-9, dy: 1e-9, dz: 1e-9 },
            material: { M_s: 5.8e5, A_ex: 1.5e-11, K_u1: 8e5, anisU: [1.5e308, 1.5e308, 0], alpha: 0.1 },
        });
        assert.equal(mx3OverflowAnis.valid, false);

        const mx3OverflowRf = generateMx3Script({
            grid: { Nx: 16, Ny: 16, Nz: 1, dx: 1e-9, dy: 1e-9, dz: 1e-9 },
            material: { M_s: 5.8e5, A_ex: 1.5e-11, K_u1: 8e5, alpha: 0.1 },
            fmr: {
                B_static: [0, 0, 0.2],
                rfDirection: [1.5e308, 1.5e308, 0],
                B_rf: 1e-3,
                f_max: 20e9,
                t_0: 5e-10,
                dt_sample: 5e-12,
                T_total: 1e-9,
            },
        });
        assert.equal(mx3OverflowRf.valid, false);

        // 3. Cross-subnormal Aharoni rectangular rods preserve exact lateral aspect ratios (3:1 and 7:5)
        const rod3to1Z = computeAharoniPrism(3e-160, 1e-160, 1e164);
        const ref3to1Z = computeAharoniPrism(3, 1, 1e12);
        assertOkApprox(rod3to1Z.Nx, ref3to1Z.Nx.value!, 1e-10, '3:1 slender rod Nx');
        assertOkApprox(rod3to1Z.Ny, ref3to1Z.Ny.value!, 1e-10, '3:1 slender rod Ny');
        assertOkApprox(rod3to1Z.Nz, 0, 1e-15, '3:1 slender rod Nz');
        assertOkApprox(rod3to1Z.trace, 1, 1e-15);
        assertNoNonFiniteAnywhere(rod3to1Z);

        const rod7to5Z = computeAharoniPrism(7e-160, 5e-160, 1e164);
        const ref7to5Z = computeAharoniPrism(7, 5, 1e12);
        assertOkApprox(rod7to5Z.Nx, ref7to5Z.Nx.value!, 1e-10, '7:5 slender rod Nx');
        assertOkApprox(rod7to5Z.Ny, ref7to5Z.Ny.value!, 1e-10, '7:5 slender rod Ny');
        assertOkApprox(rod7to5Z.Nz, 0, 1e-15, '7:5 slender rod Nz');
        assertOkApprox(rod7to5Z.trace, 1, 1e-15);
        assertNoNonFiniteAnywhere(rod7to5Z);

        const rod3to1Y = computeAharoniPrism(3e-160, 1e164, 1e-160);
        assertOkApprox(rod3to1Y.Nx, ref3to1Z.Nx.value!, 1e-10, '3:1 Y-rod Nx');
        assertOkApprox(rod3to1Y.Ny, 0, 1e-15, '3:1 Y-rod Ny');
        assertOkApprox(rod3to1Y.Nz, ref3to1Z.Ny.value!, 1e-10, '3:1 Y-rod Nz');

        // 4. Factored ratio evaluation prevents premature subnormal/zero underflow across modules
        const bdUnder = computeCoreStatics({ M_s: 1e-100, A_ex: 1e-200, K_u1: 0, D: 1e-165 });
        assert.equal(bdUnder.valid, true);
        assertOkApprox(bdUnder.B_D, 5e-31, 1e-13, 'factored B_D without D^2 underflow');
        assertNoNonFiniteAnywhere(bdUnder);

        const sotSub = computeSot({ M_s: 1e-150, t_FM: 1e-150, J: 1e-300, theta_SH: 1 });
        assert.equal(sotSub.valid, true);
        assertOkApprox(sotSub.B_DL, HBAR / (2 * E_CHARGE), 1e-13, 'factored SOT B_DL');

        const zlSub = computeZhangLi({ M_s: 1e-302, J: 1e-305, Pol: 1, g: 2, xi: 0 });
        assert.equal(zlSub.valid, true);
        assertOkApprox(zlSub.u_LLG, (MU_BOHR / E_CHARGE) * 1e-3, 1e-13, 'factored Zhang-Li u_LLG');
        assertOkApprox(zlSub.u_mx3, (MU_BOHR / E_CHARGE) * 1e-3, 1e-13, 'factored Zhang-Li u_mx3');

        const zlHugeXi = computeZhangLi({ M_s: 1, J: 1e308, Pol: 1, g: 1e-100, xi: 1e160 });
        assert.equal(zlHugeXi.valid, true);
        assertOkApprox(zlHugeXi.u_mx3, (MU_BOHR / E_CHARGE) * 1e-12, 1e-13, 'factored u_mx3 at xi=1e160');

        const dynSub = computeDynamics({
            M_s: 1e20,
            A_ex: 1e-100,
            K_u1: 0,
            B_ext: 1,
            alpha: 0.01,
            gamma: { mode: 'g-factor', g: 1e-190 },
        });
        assert.equal(dynSub.valid, true);
        assertOkApprox(
            dynSub.D_sw_meV_A2,
            dynSub.D_sw.value! * ((HBAR / E_CHARGE) * 1e23),
            1e-13,
            'factored D_sw_meV_A2 without HBAR underflow',
        );

        const thSub = computeThermalFluctuations({ T: 1e-302, K_eff: 1e-302, V: 1e-23 });
        assert.equal(thSub.valid, true);
        assertOkApprox(thSub.E_b_eV, (1e-302 / E_CHARGE) * 1e-23, 1e-13, 'factored E_b_eV');
        assertOkApprox(thSub.Delta_th, 1e-23 / K_BOLTZMANN, 1e-13, 'factored Delta_th');
        assertNoInvalidQuantities(thSub);
        assertNoNonFiniteAnywhere(thSub);

        const thBrownSub = computeThermalFluctuations({
            T: 1e-290,
            V_cell: 1e-150,
            dt: 1e-150,
            M_s: 1e5,
            alpha: 1e-20,
        });
        assert.equal(thBrownSub.valid, true);
        assertOkApprox(
            thBrownSub.B_th_rms,
            Math.sqrt(((2 * K_BOLTZMANN) / GAMMA_LL_MUMAX3) * (1e-20 / 1e5) * 1e10),
            1e-13,
            'factored Brown stochastic field RMS',
        );

        const sqFactoredVol = convertAtomisticToContinuum({
            lattice: 'square',
            convention: 'half-sum',
            J_J: 1e-300,
            d_J: 0,
            mu_s_bohr: 0,
            a: 1e160,
            t_z: 1e-300,
        });
        assert.equal(sqFactoredVol.valid, true);
        assertOkApprox(sqFactoredVol.V_site, 1e20, 1e-14, 'factored 2D V_site without a^2 overflow');

        // 5. Boundary validation consistency in resolveEffectiveGFactor and Temp=0 thermal codegen
        assert.equal(resolveEffectiveGFactor({ mode: 'g-factor', g: 1e300 }).status, 'invalid');
        const mx3BadTemp0 = generateMx3Script({
            grid: { Nx: 16, Ny: 16, Nz: 1, dx: 1e-9, dy: 1e-9, dz: 1e-9 },
            material: { M_s: 5.8e5, A_ex: 1.5e-11, K_u1: 8e5, alpha: 0.1 },
            thermal: { Temp: 0, thermSeed: Number.NaN, fixDt: -5 },
        });
        assert.equal(mx3BadTemp0.valid, false);
    });
});

describe('10. Physics Audit Regression Suite & Non-Static Golden Benchmarks', () => {
    it('enforces symmetric signed B_DL and B_FL across all 4 (J, theta_SH) sign quadrants in computeSot and codegen', () => {
        const M_s = 1.0e6;
        const t_FM = 1.0e-9;
        const absJ = 2.0e11;
        const absTheta = 0.30; // beta-W magnitude
        const eta_FL = -0.25;
        const magBdl = (HBAR * absTheta * absJ) / (2 * E_CHARGE * M_s * t_FM);

        for (const sJ of [1, -1] as const) {
            for (const sTh of [1, -1] as const) {
                const J = sJ * absJ;
                const theta_SH = sTh * absTheta;
                const expectedBdl = sJ * sTh * magBdl;
                const expectedBfl = eta_FL * expectedBdl;

                const sot = computeSot({
                    M_s,
                    t_FM,
                    J,
                    theta_SH,
                    eta_FL,
                    alpha: 0.02,
                    p_vec: [0, -1, 0],
                });
                assert.equal(sot.valid, true);
                assertOkApprox(sot.B_DL, expectedBdl, 1e-14, `B_DL for sJ=${sJ}, sTh=${sTh}`);
                assertOkApprox(sot.B_FL, expectedBfl, 1e-14, `B_FL for sJ=${sJ}, sTh=${sTh}`);
                assertNoNonFiniteAnywhere(sot);

                // Codegen custom-field constants must match signed computeSot directly without double-negation
                const mx3 = generateMx3Script({
                    grid: { Nx: 32, Ny: 32, Nz: 1, dx: 2e-9, dy: 2e-9, dz: 1e-9 },
                    material: { M_s, A_ex: 1.5e-11, K_u1: 8e5, alpha: 0.02 },
                    sot: {
                        mode: 'custom-field',
                        J,
                        theta_SH,
                        eta_FL,
                        t_FM,
                        p_vec: [0, -1, 0],
                    },
                });
                assert.equal(mx3.valid, true);
                const expectedBdlFmt = Number(expectedBdl.toPrecision(12)).toString();
                const expectedBflFmt = Number(expectedBfl.toPrecision(12)).toString();
                assert.equal(
                    mx3.blocks.sot!.includes(`B_SOT_DL := Mul(Const(${expectedBdlFmt}), Cross(m, p_SOT))`),
                    true,
                );
                assert.equal(
                    mx3.blocks.sot!.includes(`B_SOT_FL := Mul(Const(${expectedBflFmt}), p_SOT)`),
                    true,
                );
            }
        }

        // Zero J or zero theta_SH with negative counterparts must yield canonical +0 (never -0)
        const zeroJNegTheta = computeSot({ M_s, t_FM, J: -0, theta_SH: -0.3, eta_FL: -0.5 });
        assertOkApprox(zeroJNegTheta.B_DL, 0, 1e-15);
        assertOkApprox(zeroJNegTheta.B_FL, 0, 1e-15);
        assertNoNonFiniteAnywhere(zeroJNegTheta);

        // Subnormal factored branch also preserves sign across (-J, -theta_SH) -> +B_DL
        const subBothNeg = computeSot({
            M_s: 1e-150,
            t_FM: 1e-150,
            J: -1e-300,
            theta_SH: -1,
            eta_FL: 0.5,
        });
        assertOkApprox(subBothNeg.B_DL, HBAR / (2 * E_CHARGE), 1e-13);
        assertOkApprox(subBothNeg.B_FL, 0.5 * (HBAR / (2 * E_CHARGE)), 1e-13);
        assertNoNonFiniteAnywhere(subBothNeg);
    });

    it('proves exact 3D LLG vector equivalence between AddFieldTerm and MuMax3 slonczewski2.cu for FIXEDLAYER_TOP and FIXEDLAYER_BOTTOM', () => {
        // Helper vector cross product
        const cross = (
            a: readonly [number, number, number],
            b: readonly [number, number, number],
        ): [number, number, number] => [
            a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0],
        ];

        // Arbitrary normalized magnetization m and polarization p_hat
        const mRaw: [number, number, number] = [0.37, -0.61, 0.7007139216541941];
        const mNorm = Math.hypot(mRaw[0], mRaw[1], mRaw[2]);
        const m: [number, number, number] = [mRaw[0] / mNorm, mRaw[1] / mNorm, mRaw[2] / mNorm];

        const M_s = 5.8e5;
        const t_FM = 0.8e-9;
        const J = -1.2e11;
        const theta_SH = -0.15;
        const eta_FL = 0.4;
        const alpha = 0.12;
        const gamma = GAMMA_LL_MUMAX3;

        const sot = computeSot({
            M_s,
            t_FM,
            J,
            theta_SH,
            eta_FL,
            alpha,
            p_vec: [0.3, -0.8, 0.2],
        });
        assert.equal(sot.valid, true);
        const p = sot.p_hat!;
        const bDL = sot.B_DL.value!;
        const bFL = sot.B_FL.value!;

        // 1. Exact MuMax3 lltorque2.cu dm/dt from B_SOT = bDL * (m x p) + bFL * p
        const mxp = cross(m, p);
        const bSot: [number, number, number] = [
            bDL * mxp[0] + bFL * p[0],
            bDL * mxp[1] + bFL * p[1],
            bDL * mxp[2] + bFL * p[2],
        ];
        const mxB = cross(m, bSot);
        const mxmxB = cross(m, mxB);
        const prefactor = gamma / (1 + alpha * alpha);
        const dmdtCustom: [number, number, number] = [
            prefactor * (-mxB[0] - alpha * mxmxB[0]),
            prefactor * (-mxB[1] - alpha * mxmxB[1]),
            prefactor * (-mxB[2] - alpha * mxmxB[2]),
        ];

        // 2. Exact MuMax3 cuda/slonczewski2.cu (post-PR #121) dm/dt for Lambda = 1
        const evalSlonczewskiDmDt = (
            jzInput: number,
            pos: 'TOP' | 'BOTTOM',
        ): [number, number, number] => {
            const jz = pos === 'BOTTOM' ? -jzInput : jzInput;
            const beta = (jz * HBAR) / (M_s * E_CHARGE * t_FM);
            const eps = sot.slonczewskiMapping.Pol.value! / 2; // Lambda = 1 => Pol / 2
            const epsPrime = sot.slonczewskiMapping.EpsilonPrime.value!;
            const pxm = cross(p, m);
            const mxpxm = cross(m, pxm);
            const cDL = beta * (eps + alpha * epsPrime);
            const cFL = beta * (epsPrime - alpha * eps);
            return [
                prefactor * (cDL * mxpxm[0] + cFL * pxm[0]),
                prefactor * (cDL * mxpxm[1] + cFL * pxm[1]),
                prefactor * (cDL * mxpxm[2] + cFL * pxm[2]),
            ];
        };

        const dmdtTop = evalSlonczewskiDmDt(J, 'TOP');
        const dmdtBottomSameJ = evalSlonczewskiDmDt(J, 'BOTTOM');
        const dmdtBottomNegJ = evalSlonczewskiDmDt(-J, 'BOTTOM');

        for (let axis = 0; axis < 3; axis++) {
            assertApprox(dmdtTop[axis]!, dmdtCustom[axis]!, 1e-15, `TOP axis ${axis}`);
            assertApprox(dmdtBottomSameJ[axis]!, -dmdtCustom[axis]!, 1e-15, `BOTTOM(+J) flips sign axis ${axis}`);
            assertApprox(dmdtBottomNegJ[axis]!, dmdtCustom[axis]!, 1e-15, `BOTTOM(-J) matches CustomField axis ${axis}`);
        }

        // Verify generateMx3Script polarity alignment and warnings for FIXEDLAYER_BOTTOM across all 3 SOT modes
        const grid = { Nx: 64, Ny: 64, Nz: 1, dx: 1e-9, dy: 1e-9, dz: 0.8e-9 };
        const material = { M_s, A_ex: 1.5e-11, K_u1: 8e5, alpha };

        const bothBottom = generateMx3Script({
            grid,
            material,
            sot: {
                mode: 'both',
                J: 5e10,
                theta_SH: 0.08,
                eta_FL: 0.25,
                t_FM,
                p_vec: [0, -1, 0],
                fixedLayerPosition: 'BOTTOM',
            },
        });
        assert.equal(bothBottom.valid, true);
        assert.equal(bothBottom.blocks.sot!.includes('FixedLayerPosition = FIXEDLAYER_BOTTOM'), true);
        // Commented alternative Slonczewski block must negate J_z to -5e10 so both blocks have identical torque polarity
        assert.equal(bothBottom.blocks.sot!.includes('// J = vector(0, 0, -50000000000)'), true);
        assert.equal(
            bothBottom.warnings.some((w) => w.includes('FIXEDLAYER_BOTTOM') && w.includes('J_z = -J')),
            true,
        );

        // Zero J with FIXEDLAYER_BOTTOM in 'both' mode must never emit '-0'
        const bothBottomZeroJ = generateMx3Script({
            grid,
            material,
            sot: {
                mode: 'both',
                J: 0,
                theta_SH: 0.08,
                t_FM,
                fixedLayerPosition: 'BOTTOM',
            },
        });
        assert.equal(bothBottomZeroJ.valid, true);
        assert.equal(bothBottomZeroJ.script.includes('-0'), false);

        const slonBottom = generateMx3Script({
            grid,
            material,
            sot: {
                mode: 'slonczewski',
                J: 5e10,
                theta_SH: 0.08,
                t_FM,
                fixedLayerPosition: 'BOTTOM',
            },
        });
        assert.equal(slonBottom.valid, true);
        assert.equal(slonBottom.blocks.sot!.includes('FixedLayerPosition = FIXEDLAYER_BOTTOM'), true);
        assert.equal(slonBottom.blocks.sot!.includes('J = vector(0, 0, 50000000000)'), true);
        assert.equal(slonBottom.warnings.some((w) => w.includes('FIXEDLAYER_BOTTOM')), true);

        const customBottom = generateMx3Script({
            grid,
            material,
            sot: {
                mode: 'custom-field',
                J: 5e10,
                theta_SH: 0.08,
                t_FM,
                fixedLayerPosition: 'BOTTOM',
            },
        });
        assert.equal(customBottom.valid, true);
        assert.equal(customBottom.warnings.some((w) => w.includes('ignores fixedLayerPosition = BOTTOM')), true);
    });

    it('eliminates false nonlinear FMR warnings near SRT under static bias while catching true soft-mode instabilities and D_sw hbar cancellation', () => {
        const baseWindow = {
            dt_sample: 5e-12,
            T_total: 10e-9,
            f_max: 40e9,
            t_0: 250e-12,
        };

        // 1. Near SRT (B_Keff = 0, +1e-5, -1e-5) with 0.3 T static bias (OOP, IP, oblique, scalar, explicit B_ref)
        for (const nearSrtKeff of [0, 1e-5, -1e-5]) {
            for (const bStatic of [
                [0, 0, 0.3] as const,
                [0.3, 0, 0] as const,
                [0.18, 0, 0.24] as const, // |B_static| = 0.3 T oblique
                0.3,
            ]) {
                const diag = computeFftWindowDiagnostics({
                    ...baseWindow,
                    B_rf: 1e-3,
                    B_Keff: nearSrtKeff,
                    B_static: bStatic,
                });
                assert.equal(diag.valid, true);
                assert.equal(
                    diag.linearRegimeWarning,
                    false,
                    `Unexpected SRT nonlinear warning for B_Keff=${nearSrtKeff}, B_static=${JSON.stringify(bStatic)}`,
                );
                assertNoNonFiniteAnywhere(diag);
            }
        }

        const withExplicitBref = computeFftWindowDiagnostics({
            ...baseWindow,
            B_rf: 1e-3,
            B_Keff: 0,
            B_ref: 0.25,
        });
        assert.equal(withExplicitBref.valid, true);
        assert.equal(withExplicitBref.linearRegimeWarning, false);

        // 2. True zero-stiffness / field-induced softening regimes MUST still trigger linearRegimeWarning
        const zeroBiasAtSrt = computeFftWindowDiagnostics({
            ...baseWindow,
            B_rf: 1e-3,
            B_Keff: 0,
            B_static: [0, 0, 0],
        });
        assert.equal(zeroBiasAtSrt.linearRegimeWarning, true);

        const hardAxisSoftening = computeFftWindowDiagnostics({
            ...baseWindow,
            B_rf: 1e-3,
            B_Keff: 0.5,
            B_static: [0.5, 0, 0], // exact hard-axis critical field -> polar stiffness B_1 = 0!
        });
        assert.equal(hardAxisSoftening.linearRegimeWarning, true);

        const easyPlaneOopSoftening = computeFftWindowDiagnostics({
            ...baseWindow,
            B_rf: 1e-3,
            B_Keff: -1.0,
            B_static: [0, 0, 1.0], // exact OOP saturation field -> stiffness = 0!
        });
        assert.equal(easyPlaneOopSoftening.linearRegimeWarning, true);

        // Invalid optional B_ref / B_static fail fast cleanly
        assert.equal(
            computeFftWindowDiagnostics({ ...baseWindow, B_rf: 1e-3, B_ref: -0.1 }).valid,
            false,
        );
        assert.equal(
            computeFftWindowDiagnostics({
                ...baseWindow,
                B_rf: 1e-3,
                B_static: [1.5e308, 1.5e308, 0],
            }).valid,
            false,
        );

        // 3. generateMx3Script near SRT, isotropic cube, and in-plane uniaxial anisU
        const ms = 8.0e5;
        const kuSrt = 0.5 * MU_0 * ms * ms; // exact thin-film SRT: K_u1 === K_d
        const mx3SrtWithBias = generateMx3Script({
            grid: { Nx: 256, Ny: 256, Nz: 1, dx: 2e-9, dy: 2e-9, dz: 1e-9, PBC_x: 16, PBC_y: 16 },
            material: { M_s: ms, A_ex: 1.3e-11, K_u1: kuSrt, alpha: 0.01 },
            fmr: {
                B_static: [0, 0, 0.3],
                B_rf: 1e-3,
                f_max: 30e9,
                t_0: 250e-12,
                dt_sample: 5e-12,
                T_total: 10e-9,
            },
        });
        assert.equal(mx3SrtWithBias.valid, true);
        assert.equal(
            mx3SrtWithBias.warnings.some((w) => w.includes('Nonlinear FMR excitation risk')),
            false,
        );

        // Isotropic cube (dN = 0, Ku1 = 0) biased at B_z = mu_0 * M_s (which would be a soft mode in a thin film!)
        const mx3Cube = generateMx3Script({
            grid: { Nx: 32, Ny: 32, Nz: 32, dx: 2e-9, dy: 2e-9, dz: 2e-9 },
            material: { M_s: ms, A_ex: 1.3e-11, K_u1: 0, alpha: 0.01 },
            fmr: {
                B_static: [0, 0, MU_0 * ms],
                B_rf: 1e-3,
                f_max: 30e9,
                t_0: 250e-12,
                dt_sample: 5e-12,
                T_total: 10e-9,
            },
        });
        assert.equal(mx3Cube.valid, true);
        assert.equal(
            mx3Cube.warnings.some((w) => w.includes('Nonlinear FMR excitation risk')),
            false,
        );

        // Thin film with in-plane uniaxial easy axis anisU = [1, 0, 0] and K_u1 = K_d (stiffness = B_K ~ 1 T even at B_static = 0!)
        const mx3InPlaneAnis = generateMx3Script({
            grid: { Nx: 256, Ny: 256, Nz: 1, dx: 2e-9, dy: 2e-9, dz: 1e-9, PBC_x: 8, PBC_y: 8 },
            material: { M_s: ms, A_ex: 1.3e-11, K_u1: kuSrt, anisU: [1, 0, 0], alpha: 0.01 },
            fmr: {
                B_static: [0, 0, 0],
                rfDirection: [0, 1, 0],
                B_rf: 1e-3,
                f_max: 30e9,
                t_0: 250e-12,
                dt_sample: 5e-12,
                T_total: 10e-9,
            },
        });
        assert.equal(mx3InPlaneAnis.valid, true);
        assert.equal(
            mx3InPlaneAnis.warnings.some((w) => w.includes('Nonlinear FMR excitation risk')),
            false,
        );

        // 4. Dimensional cancellation: for gammaLL = g * mu_B / hbar [rad/(s*T)],
        // D_sw [rad*m^2/s] * hbar [J*s/rad] === 2 * g * mu_B * A_ex / M_s [J*m^2] identically
        const gCustom = 2.15;
        const dynG = computeDynamics({
            M_s: 8.0e5,
            A_ex: 1.3e-11,
            K_u1: 0,
            B_ext: 0.4,
            alpha: 0.008,
            gamma: { mode: 'g-factor', g: gCustom },
            geometry: 'IP',
        });
        assert.equal(dynG.valid, true);
        const expectedDswE = (2 * gCustom * MU_BOHR * 1.3e-11) / 8.0e5;
        assertOkApprox(dynG.D_sw_E_SI, expectedDswE, 1e-14, 'hbar cancels in D_sw_E_SI');
        assertOkApprox(
            dynG.D_sw_meV_A2,
            expectedDswE * (1e23 / E_CHARGE),
            1e-14,
            'D_sw_meV_A2 exact J*m^2 -> meV*A^2 factor',
        );
    });

    it('enforces K_eff_loc consistency in d_crit_2dw and rejects CGS 4*pi*N ellipsoid demag traces', () => {
        const coptInput = MATERIAL_PRESETS['copt-pma-dmi'].input;
        const baseStatics = computeCoreStatics(coptInput);

        // 1. At identity modulation (beta_K = beta_D = scale_A = 1), d_crit_2dw === 2 * delta_DW
        const idDef = computeLocalDefectModulation({
            baseline: coptInput,
            beta_K: 1,
            beta_D: 1,
            scale_A: 1,
        });
        assertOkApprox(
            idDef.d_crit_2dw,
            2 * baseStatics.delta_DW.value!,
            1e-14,
            'd_crit_2dw === 2 * delta_DW at identity modulation',
        );

        // 2. When 0 < K_loc <= K_d (e.g. Co/Pt beta_K = 0.2 => K_loc = 1.6e5 > 0, K_eff_loc = -5.14e4 < 0),
        // BOTH sigma_DW_loc and d_crit_2dw must consistently report status: 'na'
        const inPlaneDefect = computeLocalDefectModulation({
            baseline: coptInput,
            beta_K: 0.2,
        });
        assert.equal(inPlaneDefect.valid, true);
        assert.equal(inPlaneDefect.K_loc.value! > 0, true);
        assert.equal(inPlaneDefect.K_eff_loc.value! < 0, true);
        assert.equal(inPlaneDefect.sigma_DW_loc.status, 'na');
        assert.equal(inPlaneDefect.d_crit_2dw.status, 'na');
        assertNoNonFiniteAnywhere(inPlaneDefect);

        // 3. Callen-Callen rescaling with negative K_u1 < 0 and negative D_ind < 0
        const ccNeg = computeCallenCallenScaling({
            reference: { M_s: 6.0e5, A_ex: 1.0e-11, K_u1: -3.0e5, D_ind: -1.2e-3 },
            m: 0.5,
        });
        assert.equal(ccNeg.valid, true);
        assertOkApprox(ccNeg.K_u1_T, -3.0e5 * 0.125, 1e-15);
        assertOkApprox(ccNeg.D_T, -1.2e-3 * 0.25, 1e-15);
        assert.equal(ccNeg.statics.Delta_0.status, 'na');
        assertNoNonFiniteAnywhere(ccNeg);

        // 4. Ellipsoid SI trace check rejects CGS 4*pi*N (sum = 4*pi) and zero trace (sum = 0),
        // while allowing 2-decimal rounded handbook factors { 0.33, 0.33, 0.33 }
        const cgsEllip = computeDynamics({
            M_s: 8.0e5,
            A_ex: 1.3e-11,
            K_u1: 0,
            B_ext: 0.5,
            alpha: 0.01,
            ellipsoidDemag: { Nx: (4 * Math.PI) / 3, Ny: (4 * Math.PI) / 3, Nz: (4 * Math.PI) / 3 },
            geometry: 'ellipsoid',
        });
        assert.equal(cgsEllip.valid, false);
        assertNoNonFiniteAnywhere(cgsEllip);

        const zeroEllip = computeDynamics({
            M_s: 8.0e5,
            A_ex: 1.3e-11,
            K_u1: 0,
            B_ext: 0.5,
            alpha: 0.01,
            ellipsoidDemag: { Nx: 0, Ny: 0, Nz: 0 },
            geometry: 'ellipsoid',
        });
        assert.equal(zeroEllip.valid, false);

        const roundedHandbookEllip = computeDynamics({
            M_s: 8.0e5,
            A_ex: 1.3e-11,
            K_u1: 0,
            B_ext: 0.5,
            alpha: 0.01,
            ellipsoidDemag: { Nx: 0.33, Ny: 0.33, Nz: 0.33 },
            geometry: 'ellipsoid',
        });
        assert.equal(roundedHandbookEllip.valid, true);
    });

    it('verifies complete non-static golden closed-form benchmarks across demag, dynamics, spintronics, thermal, and multiscale', () => {
        // (A) Demag: non-trivial scalene prism (120 nm x 80 nm x 20 nm => 6 : 4 : 1)
        const prism = computeAharoniPrism(120e-9, 80e-9, 20e-9);
        assert.equal(prism.trace.status, 'ok');
        assertApprox(prism.trace.value, 1.0, 1e-14, 'scalene prism trace');
        assert.equal(prism.Nx.value! < prism.Ny.value! && prism.Ny.value! < prism.Nz.value!, true);
        assertOkApprox(prism.dN, prism.Nz.value! - prism.Nx.value!, 1e-15, 'dN = Nz - min(Nx, Ny)');

        // (B) Dynamics: Co/Pt OOP + triaxial ellipsoid (0.2, 0.3, 0.5) + Permalloy IP
        const coptDyn = computeDynamics({
            M_s: 5.8e5,
            A_ex: 1.5e-11,
            K_u1: 8.0e5,
            B_ext: 0.3,
            alpha: 0.1,
            Delta_B0: 2e-3,
            geometry: 'OOP',
            ellipsoidDemag: { Nx: 0.2, Ny: 0.3, Nz: 0.5 },
        });
        const bS_copt = MU_0 * 5.8e5;
        const bK_copt = (2 * 8.0e5) / 5.8e5;
        const bKeff_copt = bK_copt - bS_copt;
        const fOopExpected = (GAMMA_LL_MUMAX3 / (2 * Math.PI)) * (0.3 + bKeff_copt);
        const fEllipExpected =
            (GAMMA_LL_MUMAX3 / (2 * Math.PI)) *
            Math.sqrt((0.3 + bK_copt - 0.3 * bS_copt) * (0.3 + bK_copt - 0.2 * bS_copt));
        const fwhmExpected = 2e-3 + (4 * Math.PI * 0.1 * fOopExpected) / GAMMA_LL_MUMAX3;
        const ppExpected = fwhmExpected / Math.sqrt(3);
        const dSwExpected = (2 * GAMMA_LL_MUMAX3 * 1.5e-11) / 5.8e5;
        const dSwMeVA2Expected = (HBAR * dSwExpected * 1e23) / E_CHARGE;
        const deltaEffCopt = Math.sqrt(1.5e-11 / (8.0e5 - 0.5 * MU_0 * 5.8e5 * 5.8e5));
        const muDwExpected = (GAMMA_LL_MUMAX3 * deltaEffCopt) / 0.1;

        assertOkApprox(coptDyn.f_FMR_OOP, fOopExpected, 1e-14);
        assertOkApprox(coptDyn.f_FMR_ellipsoid, fEllipExpected, 1e-14);
        assertOkApprox(coptDyn.Delta_B_FWHM, fwhmExpected, 1e-14);
        assertOkApprox(coptDyn.Delta_B_pp, ppExpected, 1e-14);
        assertOkApprox(coptDyn.D_sw, dSwExpected, 1e-14);
        assertOkApprox(coptDyn.D_sw_meV_A2, dSwMeVA2Expected, 1e-14);
        assertOkApprox(coptDyn.mu_DW, muDwExpected, 1e-14);

        // (C) Spintronics: beta-W / CoFeB signed SOT (theta_SH = -0.30, J = -1.5e11) & Zhang-Li (g = 2.1, xi = 0.25)
        const sotGolden = computeSot({
            M_s: 1.0e6,
            t_FM: 1.2e-9,
            J: -1.5e11,
            theta_SH: -0.30,
            eta_FL: -0.2,
            alpha: 0.01,
        });
        const bDlGolden = (HBAR * -0.30 * -1.5e11) / (2 * E_CHARGE * 1.0e6 * 1.2e-9);
        assertOkApprox(sotGolden.B_DL, bDlGolden, 1e-14);
        assertOkApprox(sotGolden.B_FL, -0.2 * bDlGolden, 1e-14);

        const zlGolden = computeZhangLi({
            M_s: 8.0e5,
            J: -2.0e12,
            Pol: 0.7,
            xi: 0.25,
            alpha: 0.01,
            g: 2.1,
        });
        assertOkApprox(zlGolden.u_LLG, (2.1 * MU_BOHR * 0.7 * -2.0e12) / (2 * E_CHARGE * 8.0e5), 1e-14);
        assertOkApprox(
            zlGolden.u_mx3,
            (MU_BOHR * 0.7 * -2.0e12) / (E_CHARGE * 8.0e5 * (1 + 0.25 * 0.25)),
            1e-14,
        );

        // (D) Thermal: Brown B_th_rms, Delta_th, Callen-Callen (m = 0.8), surface anisotropy t_SRT, and local defect
        const thGolden = computeThermalFluctuations({
            T: 300,
            V_cell: 2e-9 * 2e-9 * 1e-9,
            K_eff: 5.0e5,
            V: 20e-9 * 20e-9 * 1e-9,
            M_s: 6.0e5,
            alpha: 0.05,
            dt: 1e-13,
        });
        assertOkApprox(
            thGolden.B_th_rms,
            Math.sqrt((2 * 0.05 * K_BOLTZMANN * 300) / (GAMMA_LL_MUMAX3 * 6.0e5 * 4e-27 * 1e-13)),
            1e-14,
        );
        assertOkApprox(thGolden.Delta_th, (5.0e5 * 4e-25) / (K_BOLTZMANN * 300), 1e-14);

        const surfGolden = computeSurfaceAnisotropy({
            K_v: -1.0e5,
            K_s: 1.2e-3,
            t: 1.0e-9,
            n_surf: 2,
            M_s: 8.0e5,
        });
        const kdPy = 0.5 * MU_0 * 8.0e5 * 8.0e5;
        assertOkApprox(surfGolden.K_eff_surf, 2.3e6, 1e-14);
        assertOkApprox(surfGolden.K_eff_net_thinFilm, 2.3e6 - kdPy, 1e-14);
        assertOkApprox(surfGolden.t_SRT, (2 * 1.2e-3) / (kdPy + 1.0e5), 1e-14);

        const defectGolden = computeLocalDefectModulation({
            baseline: MATERIAL_PRESETS['copt-pma-dmi'].input,
            beta_K: 0.6,
            beta_D: 0.8,
            scale_A: 0.9,
        });
        const kdCopt = 0.5 * MU_0 * 5.8e5 * 5.8e5;
        const keffBaseCopt = 8.0e5 - kdCopt;
        const keffLocCopt = 0.6 * 8.0e5 - kdCopt;
        const aLocCopt = 0.9 * 1.5e-11;
        const sigmaBaseCopt = 4 * Math.sqrt(1.5e-11 * keffBaseCopt) - Math.PI * 1.5e-3;
        const sigmaLocCopt = 4 * Math.sqrt(aLocCopt * keffLocCopt) - Math.PI * (0.8 * 1.5e-3);
        assertOkApprox(defectGolden.sigma_DW_loc, sigmaLocCopt, 1e-14);
        assertOkApprox(defectGolden.Delta_sigma_DW, sigmaLocCopt - sigmaBaseCopt, 1e-14);
        assertOkApprox(defectGolden.d_crit_2dw, 2 * Math.PI * Math.sqrt(aLocCopt / keffLocCopt), 1e-14);

        const pyIpDyn = computeDynamics({
            M_s: 8.0e5,
            A_ex: 1.3e-11,
            K_u1: 0,
            B_ext: 0.5,
            alpha: 0.008,
            geometry: 'IP',
        });
        assertOkApprox(
            pyIpDyn.f_FMR_IP,
            (GAMMA_LL_MUMAX3 / (2 * Math.PI)) * Math.sqrt(0.5 * (0.5 + MU_0 * 8.0e5)),
            1e-14,
        );

        const ccGolden = computeCallenCallenScaling({
            reference: MATERIAL_PRESETS['copt-pma-dmi'].input,
            m: 0.8,
        });
        assertOkApprox(
            ccGolden.statics.K_eff,
            8.0e5 * Math.pow(0.8, 3) - 0.5 * MU_0 * Math.pow(5.8e5 * 0.8, 2),
            1e-14,
        );

        // (E) Multiscale: BCC Fe unit-cell M_s + square / cubic / triangular / honeycomb continuum mappings
        const feUc = computeUnitCellMagnetization({
            Z_fu: 2,
            mu_fu: 2.22,
            V_uc: Math.pow(2.8665e-10, 3),
        });
        assertOkApprox(feUc, (2 * 2.22 * MU_BOHR) / Math.pow(2.8665e-10, 3), 1e-14);

        const j10meV = 10e-3 * E_CHARGE;
        const d1p5meV = 1.5e-3 * E_CHARGE;
        const a03nm = 0.3e-9;
        const tz06nm = 0.6e-9;
        const sqG = convertAtomisticToContinuum({
            lattice: 'square',
            convention: 'half-sum',
            J_J: j10meV,
            d_J: d1p5meV,
            mu_s_bohr: 3,
            a: a03nm,
            t_z: tz06nm,
        });
        assertOkApprox(sqG.A_ex, j10meV / (2 * tz06nm), 1e-14);
        assertOkApprox(sqG.D, d1p5meV / (a03nm * tz06nm), 1e-14);

        const cubG = convertAtomisticToContinuum({
            lattice: 'cubic',
            convention: 'double-sum',
            J_J: j10meV,
            d_J: d1p5meV,
            mu_s_bohr: 3,
            a: a03nm,
        });
        assertOkApprox(cubG.A_ex, j10meV / a03nm, 1e-14);
        assertOkApprox(cubG.D, (2 * d1p5meV) / (a03nm * a03nm), 1e-14);

        const triG = convertAtomisticToContinuum({
            lattice: 'triangular',
            convention: 'unique-bond',
            J_J: j10meV,
            d_J: d1p5meV,
            mu_s_bohr: 3,
            a: a03nm,
            t_z: tz06nm,
        });
        assertOkApprox(triG.A_ex, (Math.sqrt(3) * j10meV) / (2 * tz06nm), 1e-14);
        assertOkApprox(triG.D, (Math.sqrt(3) * d1p5meV) / (a03nm * tz06nm), 1e-14);

        const hcG = convertAtomisticToContinuum({
            lattice: 'honeycomb',
            convention: 'half-sum',
            J_J: j10meV,
            d_J: d1p5meV,
            mu_s_bohr: 3,
            a: Math.sqrt(3) * a03nm,
            t_z: tz06nm,
            honeycombLengthMode: 'lattice',
        });
        assertOkApprox(hcG.M_s, (3 * MU_BOHR) / (((3 * Math.sqrt(3)) / 4) * a03nm * a03nm * tz06nm), 1e-14);
        assertOkApprox(hcG.A_ex, j10meV / (2 * Math.sqrt(3) * tz06nm), 1e-14);
        assertOkApprox(hcG.D, d1p5meV / (Math.sqrt(3) * a03nm * tz06nm), 1e-14);
    });

    it('resolves ill-conditioned 3D macrospin FMR stiffness, saddle-point escape, SO(3) astroid cusps, and easy-plane zero-bias continuity', () => {
        const baseWin = {
            dt_sample: 5e-12,
            T_total: 10e-9,
            f_max: 40e9,
            t_0: 250e-12,
        };

        // 1. Easy-plane (B_Keff < 0) zero-bias consistency between scalar B_static = 0 and vector [0, 0, 0]
        const epZeroScalar = computeFftWindowDiagnostics({
            ...baseWin,
            B_rf: 1e-3,
            B_Keff: -1.0,
            B_static: 0,
        });
        const epZeroVec = computeFftWindowDiagnostics({
            ...baseWin,
            B_rf: 1e-3,
            B_Keff: -1.0,
            B_static: [0, 0, 0],
        });
        const epTinyScalar = computeFftWindowDiagnostics({
            ...baseWin,
            B_rf: 1e-3,
            B_Keff: -1.0,
            B_static: 1e-6,
        });
        const epOmittedStatic = computeFftWindowDiagnostics({
            ...baseWin,
            B_rf: 1e-3,
            B_Keff: -1.0,
        });
        assert.equal(epZeroScalar.linearRegimeWarning, true);
        assert.equal(epZeroVec.linearRegimeWarning, true);
        assert.equal(epTinyScalar.linearRegimeWarning, true);
        assert.equal(epOmittedStatic.linearRegimeWarning, false); // Backwards-compatible |B_rf| / |B_Keff| when B_static is omitted
        assertNoNonFiniteAnywhere(epZeroScalar);

        // 2. Rectangular Permalloy strip (Nx = 128, Ny = 64, Nz = 1): OOP demag (~1 T) is ~200x stiffer than IP shape (~5.33 mT)
        const stripGrid = { Nx: 128, Ny: 64, Nz: 1, dx: 2e-9, dy: 2e-9, dz: 1e-9 };
        const pyMat = { M_s: 8.0e5, A_ex: 1.3e-11, K_u1: 0, alpha: 0.008 };
        const stripDemag = computeAharoniPrism(256e-9, 128e-9, 1e-9);
        const bS = MU_0 * pyMat.M_s;
        const bShape = (stripDemag.Ny.value! - stripDemag.Nx.value!) * bS;

        // (a) Canted hard-axis in-plane bias B_y = 0.75 * bShape => exact stiffness B_1 = (7 / 16) * bShape
        const b1CantedExact = (7 / 16) * bShape;
        const cantedLinear = generateMx3Script({
            grid: stripGrid,
            material: pyMat,
            fmr: {
                ...baseWin,
                B_static: [0, 0.75 * bShape, 0],
                B_rf: 0.03 * b1CantedExact,
            },
        });
        const cantedNonlinear = generateMx3Script({
            grid: stripGrid,
            material: pyMat,
            fmr: {
                ...baseWin,
                B_static: [0, 0.75 * bShape, 0],
                B_rf: 0.08 * b1CantedExact,
            },
        });
        assert.equal(cantedLinear.valid && cantedNonlinear.valid, true);
        assert.equal(
            cantedLinear.warnings.some((w) => w.includes('Nonlinear FMR excitation risk')),
            false,
        );
        assert.equal(
            cantedNonlinear.warnings.some((w) => w.includes('Nonlinear FMR excitation risk')),
            true,
        );

        // (b) Near-saturation oblique in-plane bias [0.02 * bShape, bShape, 0]
        const bxOb = 0.02 * bShape;
        const byOb = bShape;
        let lo = 0;
        let hi = 0.5 * Math.PI;
        for (let it = 0; it < 80; it++) {
            const mid = 0.5 * (lo + hi);
            const g = (bShape * Math.cos(mid) + bxOb) * Math.sin(mid) - byOb * Math.cos(mid);
            if (g < 0) lo = mid;
            else hi = mid;
        }
        const phi0 = 0.5 * (lo + hi);
        const b1ObliqueExact =
            bShape * Math.cos(2 * phi0) + bxOb * Math.cos(phi0) + byOb * Math.sin(phi0);

        const obliqueLinear = generateMx3Script({
            grid: stripGrid,
            material: pyMat,
            fmr: {
                ...baseWin,
                B_static: [bxOb, byOb, 0],
                B_rf: 0.02 * b1ObliqueExact,
            },
        });
        const obliqueNonlinear = generateMx3Script({
            grid: stripGrid,
            material: pyMat,
            fmr: {
                ...baseWin,
                B_static: [bxOb, byOb, 0],
                B_rf: 0.08 * b1ObliqueExact,
            },
        });
        assert.equal(obliqueLinear.valid && obliqueNonlinear.valid, true);
        assert.equal(
            obliqueLinear.warnings.some((w) => w.includes('Nonlinear FMR excitation risk')),
            false,
        );
        assert.equal(
            obliqueNonlinear.warnings.some((w) => w.includes('Nonlinear FMR excitation risk')),
            true,
        );

        // 3. Tilted easy-plane anisotropy (K_u1 < 0) at zero static field escapes hard-axis/OOP saddles to |bK| = 2 mT
        const tiltedEasyPlaneMat = {
            M_s: 8.0e5,
            A_ex: 1.3e-11,
            K_u1: -800, // bK = -0.002 T
            anisU: [Math.cos(Math.PI / 8), Math.sin(Math.PI / 8), 0] as const,
            alpha: 0.008,
        };
        const sqFilmGrid = { Nx: 64, Ny: 64, Nz: 1, dx: 2e-9, dy: 2e-9, dz: 1e-9 };
        const epTiltLinear = generateMx3Script({
            grid: sqFilmGrid,
            material: tiltedEasyPlaneMat,
            fmr: { ...baseWin, B_static: [0, 0, 0], B_rf: 0.03 * 0.002 },
        });
        const epTiltNonlinear = generateMx3Script({
            grid: sqFilmGrid,
            material: tiltedEasyPlaneMat,
            fmr: { ...baseWin, B_static: [0, 0, 0], B_rf: 0.08 * 0.002 },
        });
        assert.equal(
            epTiltLinear.warnings.some((w) => w.includes('Nonlinear FMR excitation risk')),
            false,
        );
        assert.equal(
            epTiltNonlinear.warnings.some((w) => w.includes('Nonlinear FMR excitation risk')),
            true,
        );

        // 4. SO(3) rotational invariance at exact 45-deg Stoner-Wohlfarth astroid cusp (|B_static| = 0.5 * B_K):
        // Metastable minimum has stiffness 0, while global minimum at theta_0 = 15 deg has exact stiffness (3*sqrt(3)/4) * B_K!
        const rotZ = (v: readonly [number, number, number], a: number): [number, number, number] => [
            Math.cos(a) * v[0] - Math.sin(a) * v[1],
            Math.sin(a) * v[0] + Math.cos(a) * v[1],
            v[2],
        ];
        const rotY = (v: readonly [number, number, number], a: number): [number, number, number] => [
            Math.cos(a) * v[0] + Math.sin(a) * v[2],
            v[1],
            -Math.sin(a) * v[0] + Math.cos(a) * v[2],
        ];
        const applySO3 = (v: readonly [number, number, number]): [number, number, number] =>
            rotZ(rotY(rotZ(v, 0.51), 0.93), 0.64);

        const cubeGrid = { Nx: 32, Ny: 32, Nz: 32, dx: 2e-9, dy: 2e-9, dz: 2e-9 };
        const bKAstroid = 1.0; // K_u1 = 0.5 * M_s * B_K = 4e5 J/m^3
        const uRot = applySO3([0, 0, 1]);
        const bAstroidRot = applySO3([0.5 / Math.SQRT2, 0, 0.5 / Math.SQRT2]);
        const exactGlobalStiffness = ((3 * Math.sqrt(3)) / 4) * bKAstroid;

        const astroidBelowThresh = generateMx3Script({
            grid: cubeGrid,
            material: { M_s: 8.0e5, A_ex: 1.3e-11, K_u1: 4.0e5, anisU: uRot, alpha: 0.01 },
            fmr: {
                ...baseWin,
                B_static: bAstroidRot,
                B_rf: 0.048 * exactGlobalStiffness,
            },
        });
        const astroidAboveThresh = generateMx3Script({
            grid: cubeGrid,
            material: { M_s: 8.0e5, A_ex: 1.3e-11, K_u1: 4.0e5, anisU: uRot, alpha: 0.01 },
            fmr: {
                ...baseWin,
                B_static: bAstroidRot,
                B_rf: 0.052 * exactGlobalStiffness,
            },
        });
        assert.equal(astroidBelowThresh.valid && astroidAboveThresh.valid, true);
        assert.equal(
            astroidBelowThresh.warnings.some((w) => w.includes('Nonlinear FMR excitation risk')),
            false,
        );
        assert.equal(
            astroidAboveThresh.warnings.some((w) => w.includes('Nonlinear FMR excitation risk')),
            true,
        );

        // 5. Overflow fail-fast on non-finite bK and tall Z-rod aspect-ratio normalization without spurious thin-film fallback
        const fmrOverflowBK = generateMx3Script({
            grid: sqFilmGrid,
            material: { M_s: 1e-200, A_ex: 1e-11, K_u1: 1e200, alpha: 0.01 },
            fmr: { ...baseWin, B_static: [0, 0, 0], B_rf: 1e-3 },
        });
        assert.equal(fmrOverflowBK.valid, false);

        const tallZRod = generateMx3Script({
            grid: { Nx: 1, Ny: 1, Nz: 1000, dx: 1, dy: 1, dz: 1e306 },
            material: { M_s: 8.0e5, A_ex: 1.3e-11, K_u1: 0, alpha: 0.01 },
            fmr: { ...baseWin, B_static: [0, 0, 0], B_rf: 1e-3 },
        });
        assert.equal(tallZRod.valid, true);
        assert.equal(
            tallZRod.warnings.some((w) => w.includes('Nonlinear FMR excitation risk')),
            false,
        );
    });
});

describe('10. Stage 5 Physics Upgrades: BCC/FCC/Hexagonal Continuum Mapping, Orbital Torque, Current Units, dmi.cu Polarity & Rich .mx3 Codegen', () => {
    it('verifies BCC, FCC, and Hexagonal (HCP) continuum prefactors, a_0 vs d_nn invariants, and FCC === ideal HCP close-packed equivalence', () => {
        const J = 12 * E_CHARGE * 1e-3; // 12 meV
        const d = 1.5 * E_CHARGE * 1e-3; // 1.5 meV
        const ku = 0.25 * E_CHARGE * 1e-3;
        const muS = 2.2;
        const a0 = 3.6e-10;

        // 1. BCC (z = 8, V/spin = a_0^3 / 2, r_nn = (sqrt(3)/2) * a_0):
        // half-sum (undirected bond counted once, c_conv = 1): A_ex = J / a_0, D = (4 / sqrt(3)) * d / a_0^2
        const bccLat = convertAtomisticToContinuum({
            lattice: 'bcc',
            convention: 'half-sum',
            lengthMode: 'lattice',
            J_J: J,
            d_J: d,
            k_u_J: ku,
            mu_s_bohr: muS,
            a: a0,
        });
        assert.equal(bccLat.valid, true);
        assertOkApprox(bccLat.A_ex, J / a0, 1e-14, 'BCC A_ex');
        assertOkApprox(bccLat.D, (4 / Math.sqrt(3)) * (d / (a0 * a0)), 1e-14, 'BCC D');
        assertOkApprox(bccLat.M_s, (2 * muS * MU_BOHR) / (a0 * a0 * a0), 1e-14, 'BCC M_s');
        assertOkApprox(bccLat.K_u1, (2 * ku) / (a0 * a0 * a0), 1e-14, 'BCC K_u1');
        assertOkApprox(bccLat.r_nn, (0.5 * Math.sqrt(3)) * a0, 1e-14, 'BCC r_nn');

        // Entering d_nn = (sqrt(3)/2) * a_0 under lengthMode: 'bond' reproduces identical continuum constants
        const bccBond = convertAtomisticToContinuum({
            lattice: 'bcc',
            convention: 'half-sum',
            lengthMode: 'bond',
            J_J: J,
            d_J: d,
            k_u_J: ku,
            mu_s_bohr: muS,
            a: (0.5 * Math.sqrt(3)) * a0,
        });
        assertOkApprox(bccBond.A_ex, bccLat.A_ex.value!, 1e-14, 'BCC bond-vs-lattice A_ex');
        assertOkApprox(bccBond.D, bccLat.D.value!, 1e-14, 'BCC bond-vs-lattice D');
        assertOkApprox(bccBond.M_s, bccLat.M_s.value!, 1e-14, 'BCC bond-vs-lattice M_s');

        // 2. FCC (z = 12, V/spin = a_0^3 / 4, r_nn = a_0 / sqrt(2)):
        // half-sum (c_conv = 1): A_ex = 2 * J / a_0, D = 4 * sqrt(2) * d / a_0^2
        const fccLat = convertAtomisticToContinuum({
            lattice: 'fcc',
            convention: 'half-sum',
            lengthMode: 'lattice',
            J_J: J,
            d_J: d,
            k_u_J: ku,
            mu_s_bohr: muS,
            a: a0,
        });
        assert.equal(fccLat.valid, true);
        assertOkApprox(fccLat.A_ex, (2 * J) / a0, 1e-14, 'FCC A_ex');
        assertOkApprox(fccLat.D, (4 * Math.SQRT2 * d) / (a0 * a0), 1e-14, 'FCC D');
        assertOkApprox(fccLat.M_s, (4 * muS * MU_BOHR) / (a0 * a0 * a0), 1e-14, 'FCC M_s');

        // 3. Ideal HCP (z = 12, omitted t_z defaults to c/2 = sqrt(2/3) * d_nn) at equal d_nn MUST equal FCC identically!
        const dnnClosePacked = a0 / Math.SQRT2;
        const hcpIdeal = convertAtomisticToContinuum({
            lattice: 'hexagonal',
            convention: 'half-sum',
            lengthMode: 'bond',
            J_J: J,
            d_J: d,
            k_u_J: ku,
            mu_s_bohr: muS,
            a: dnnClosePacked,
        });
        assert.equal(hcpIdeal.valid, true);
        assertOkApprox(hcpIdeal.A_ex, fccLat.A_ex.value!, 1e-14, 'Ideal HCP === FCC A_ex');
        assertOkApprox(hcpIdeal.D, fccLat.D.value!, 1e-14, 'Ideal HCP === FCC D');
        assertOkApprox(hcpIdeal.M_s, fccLat.M_s.value!, 1e-14, 'Ideal HCP === FCC M_s');
        assertOkApprox(hcpIdeal.K_u1, fccLat.K_u1.value!, 1e-14, 'Ideal HCP === FCC K_u1');

        // Custom c/2 layer spacing on hexagonal scales 1/t_z cleanly
        const hcpStretched = convertAtomisticToContinuum({
            lattice: 'hexagonal',
            convention: 'half-sum',
            J_J: J,
            d_J: d,
            k_u_J: ku,
            mu_s_bohr: muS,
            a: dnnClosePacked,
            t_z: 2 * Math.sqrt(2 / 3) * dnnClosePacked,
        });
        assertOkApprox(hcpStretched.A_ex, 0.5 * hcpIdeal.A_ex.value!, 1e-14);

        // 4. Universal chiral wavevector invariant |D| / (2 * A_ex) === |d| / (J * r_nn) across ALL 7 lattices
        const allLattices: readonly LatticeType[] = [
            'honeycomb',
            'triangular',
            'square',
            'cubic',
            'bcc',
            'fcc',
            'hexagonal',
        ];
        for (const lat of allLattices) {
            const mapped = convertAtomisticToContinuum({
                lattice: lat,
                convention: 'half-sum',
                lengthMode: 'lattice',
                J_J: J,
                d_J: d,
                k_u_J: ku,
                mu_s_bohr: muS,
                a: 4.0e-10,
                t_z: 6.5e-10,
            });
            assert.equal(mapped.valid, true, `Expected valid mapping on ${lat}`);
            const lhs = Math.abs(mapped.D.value!) / (2 * mapped.A_ex.value!);
            const rhs = d / (J * mapped.r_nn.value!);
            assertApprox(lhs, rhs, 1e-14, `${lat} chiral wavevector invariant`);
            assertNoNonFiniteAnywhere(mapped);
        }
    });

    it('verifies extended CurrentDensityUnit conversions, Orbital Torque effective fields, dmi.cu Neel chirality polarity, and rich commented .mx3 codegen', () => {
        // 1. Low-to-high current density units
        assertOkApprox(toSIBase(50, 'A/cm^2'), 5.0e5, 1e-14);
        assertOkApprox(toSIBase(2, 'kA/cm^2'), 2.0e7, 1e-14);
        assertOkApprox(toSIBase(3, 'GA/m^2'), 3.0e9, 1e-14);
        assertOkApprox(toSIBase(1.5, 'MA/cm^2'), 1.5e10, 1e-14);
        assertOkApprox(toSIBase(2.5, 'TA/m^2'), 2.5e12, 1e-14);
        assertOkApprox(convertCurrentDensity(1e6, 'A/m^2', 'A/cm^2'), 100, 1e-14);

        // 2. Orbital Torque (OT): xi_OT = theta_OH * T_int * eta_LS
        const ot = computeOrbitalTorque({
            M_s: 6.0e5,
            t_FM: 1.2e-9,
            J: 5.0e10,
            theta_OH: 0.4,
            T_int: 0.5,
            eta_LS: 0.5,
            eta_FL_OT: 0.2,
            theta_SH: 0.08,
        });
        assert.equal(ot.valid, true);
        assertOkApprox(ot.xi_OT, 0.1, 1e-15);
        assertOkApprox(ot.xi_DL_total, 0.18, 1e-15);
        const expectedBdlOt = (HBAR * 0.1 * 5.0e10) / (2 * E_CHARGE * 6.0e5 * 1.2e-9);
        assertOkApprox(ot.B_DL_OT, expectedBdlOt, 1e-14);
        assertOkApprox(ot.B_FL_OT, 0.2 * expectedBdlOt, 1e-14);
        assert.equal(ot.mx3CustomFieldSnippet.includes('RemoveCustomFields()'), true);
        assert.equal(ot.mx3CustomFieldSnippet.includes('AddFieldTerm(Cross(m, ConstVector('), true);
        assert.equal(ot.mx3CustomFieldSnippet.includes('B_OT_FL := Mul('), false);
        assertNoNonFiniteAnywhere(ot);

        // 3. Upstream cuda/dmi.cu polarity parity:
        //    D_ind > 0: p = -1 -> outward Neel (gamma_h = 0), p = +1 -> inward Neel (|gamma_h| = pi)
        //    D_ind < 0: p = -1 -> inward Neel (|gamma_h| = pi), p = +1 -> outward Neel (gamma_h = 0)
        const skBase = {
            A: 15e-12,
            K_u: 1.3e6,
            M_s: 5.8e5,
            t: 0.6e-9,
            D_bulk: 0,
            B_z: 0.05,
            helicityMode: 'neel' as const,
        };
        const skPosDDown = solveSkyrmionVariational({ ...skBase, D_ind: 3.5e-3, polarity: -1 });
        const skPosDUp = solveSkyrmionVariational({ ...skBase, D_ind: 3.5e-3, polarity: 1, B_z: -0.05 });
        const skNegDDown = solveSkyrmionVariational({ ...skBase, D_ind: -3.5e-3, polarity: -1 });
        const skNegDUp = solveSkyrmionVariational({ ...skBase, D_ind: -3.5e-3, polarity: 1, B_z: -0.05 });
        assert.ok(skPosDDown.minima.length >= 1 && skPosDUp.minima.length >= 1);
        assertApprox(skPosDDown.minima[0]!.gamma_h, 0, 1e-12, 'D_ind > 0, p = -1 -> outward 0');
        assertApprox(Math.abs(skPosDUp.minima[0]!.gamma_h), Math.PI, 1e-12, 'D_ind > 0, p = +1 -> inward pi');
        assertApprox(Math.abs(skNegDDown.minima[0]!.gamma_h), Math.PI, 1e-12, 'D_ind < 0, p = -1 -> inward pi');
        assertApprox(skNegDUp.minima[0]!.gamma_h, 0, 1e-12, 'D_ind < 0, p = +1 -> outward 0');

        // 4. Rich self-documenting .mx3 codegen with inline SI units, static 3D B_ext, and commented workflow block
        const richMx3 = generateMx3Script({
            grid: { Nx: 128, Ny: 128, Nz: 1, dx: 2e-9, dy: 2e-9, dz: 0.8e-9 },
            material: {
                M_s: 580e3,
                A_ex: 15e-12,
                K_u1: 800e3,
                D_ind: 3.5e-3,
                alpha: 0.05,
                B_ext: [0.02, 0.01, 0.1],
            },
        });
        assert.equal(richMx3.valid, true);
        assert.ok(richMx3.script.includes('// Unit: A/m'));
        assert.ok(richMx3.script.includes('// Unit: J/m'));
        assert.ok(richMx3.script.includes('B_ext = vector(0.02, 0.01, 0.1) // Unit: T'));
        assert.ok(richMx3.script.includes('// OutputFormat = OVF2_BINARY'));
        assert.ok(richMx3.script.includes('// relax()'));
        assert.ok(richMx3.script.includes('// minimize()'));
        assert.ok(richMx3.script.includes('// AutoSave(m, 1e-10)'));
        assert.ok(richMx3.script.includes('// TableAutoSave(1e-11)'));
        assert.ok(richMx3.script.includes('// run(10e-9)'));
    });
});

describe('Stage 5-R1 Physics Additions & Regression Gates', () => {
    it('computes asymmetric MTJ Slonczewski STT (Lambda != 1) matching cuda/slonczewski2.cu and emits valid .mx3', () => {
        const mtjTop = computeMtjSlonczewski({
            M_s: 8.0e5,
            t_FM: 1.2e-9,
            J_z: 2.5e10,
            Pol: 0.6,
            Lambda: 2.0,
            EpsilonPrime: 0.05,
            p_vec: [0, 0, 1],
            fixedLayerPosition: 'TOP',
            alpha: 0.01,
            B_eff_z: 0.35,
        });
        assert.equal(mtjTop.valid, true);
        assertNoNonFiniteAnywhere(mtjTop);
        // beta(AP) / beta(P) = Lambda^2 = 4.0 for Lambda = 2.0
        assertApprox(
            mtjTop.epsilon_AP.value! / mtjTop.epsilon_P.value!,
            4.0,
            1e-14,
            'Slonczewski AP/P angular asymmetry ratio Lambda^2',
        );
        assertApprox(
            mtjTop.B_DL_AP.value! / mtjTop.B_DL_P.value!,
            4.0,
            1e-14,
            'B_DL_AP / B_DL_P asymmetry ratio',
        );
        assert.equal(mtjTop.J_c0_P_to_AP.status, 'ok');
        assert.ok(mtjTop.J_c0_P_to_AP.value! > 0);
        assertApprox(
            mtjTop.J_c0_P_to_AP.value! / mtjTop.J_c0_AP_to_P.value!,
            4.0,
            1e-14,
            'J_c0(P->AP) / J_c0(AP->P) = Lambda^2',
        );

        // FIXEDLAYER_BOTTOM negates J_z inside cuda/slonczewski2.cu
        const mtjBottom = computeMtjSlonczewski({
            M_s: 8.0e5,
            t_FM: 1.2e-9,
            J_z: 2.5e10,
            Pol: 0.6,
            Lambda: 2.0,
            EpsilonPrime: 0.05,
            p_vec: [0, 0, 1],
            fixedLayerPosition: 'BOTTOM',
        });
        assert.equal(mtjBottom.valid, true);
        assertApprox(mtjBottom.B_DL_P.value!, -mtjTop.B_DL_P.value!, 1e-14, 'BOTTOM negates B_DL');
        assertApprox(mtjBottom.B_FL.value!, -mtjTop.B_FL.value!, 1e-14, 'BOTTOM negates B_FL');

        // Boundary validation guards
        assert.equal(
            computeMtjSlonczewski({
                M_s: 8e5,
                t_FM: 1e-9,
                J_z: 1e10,
                Pol: 0.5,
                Lambda: 0,
            }).valid,
            false,
        );
        assert.equal(
            computeMtjSlonczewski({
                M_s: 8e5,
                t_FM: 1e-9,
                J_z: 1e10,
                Pol: 1.2,
                Lambda: 1.5,
            }).valid,
            false,
        );

        // Full .mx3 codegen + parser audit parity
        const mtjMx3 = generateMx3Script({
            grid: { Nx: 64, Ny: 64, Nz: 1, dx: 2e-9, dy: 2e-9, dz: 1.2e-9 },
            material: { M_s: 8e5, A_ex: 13e-12, K_u1: 5.5e5, alpha: 0.01 },
            mtj: {
                J_z: 2.5e10,
                Pol: 0.6,
                Lambda: 2.0,
                EpsilonPrime: 0.05,
                t_FM: 1.2e-9,
                p_vec: [0, 0, 1],
                fixedLayerPosition: 'TOP',
            },
        });
        assert.equal(mtjMx3.valid, true);
        assert.ok(mtjMx3.script.includes('DisableZhangLiTorque = true'));
        assert.ok(mtjMx3.script.includes('Lambda = 2'));
        assert.ok(mtjMx3.script.includes('Pol = 0.6'));
        assert.ok(mtjMx3.script.includes('EpsilonPrime = 0.05'));
        assert.ok(mtjMx3.script.includes('FixedLayerPosition = FIXEDLAYER_TOP'));
        assert.ok(mtjMx3.script.includes('J = vector(0, 0, 25000000000)'));
        const audited = analyzeMx3Script(mtjMx3.script);
        assert.equal(audited.counts.error, 0);
    });

    it('prevents Orbital Torque B_OT_FL double-counting in both standalone snippets and full .mx3 codegen', () => {
        const ot = computeOrbitalTorque({
            M_s: 5.8e5,
            t_FM: 1.0e-9,
            J: 8.0e10,
            theta_OH: 0.35,
            T_int: 0.5,
            eta_LS: 0.45,
            eta_FL_OT: 0.2,
            p_vec: [0, -1, 0],
        });
        assert.equal(ot.valid, true);
        assert.equal(ot.mx3CustomFieldSnippet.includes('RemoveCustomFields()'), true);
        assert.equal(ot.mx3CustomFieldSnippet.includes('B_OT_FL := Mul('), false);
        assert.equal(ot.mx3CustomFieldSnippet.includes('AddFieldTerm(Add('), false);

        // Full .mx3 codegen folds B_OT_FL ONCE into B_ext and emits ONLY 1 AddFieldTerm (Cross(m, ConstVector))
        const fullOtMx3 = generateMx3Script({
            grid: { Nx: 64, Ny: 64, Nz: 1, dx: 2e-9, dy: 2e-9, dz: 1e-9 },
            material: {
                M_s: 5.8e5,
                A_ex: 15e-12,
                K_u1: 8e5,
                D_ind: 3e-3,
                alpha: 0.05,
                B_ext: [0.01, 0.02, 0.05],
            },
            ot: {
                J: 8.0e10,
                theta_OH: 0.35,
                T_int: 0.5,
                eta_LS: 0.45,
                eta_FL_OT: 0.2,
                t_FM: 1.0e-9,
                p_vec: [0, -1, 0],
            },
        });
        assert.equal(fullOtMx3.valid, true);
        assert.equal(fullOtMx3.script.includes('RemoveCustomFields()'), true);
        assert.equal(fullOtMx3.script.includes('B_OT_FL := Mul('), false);
        const addFieldMatches = fullOtMx3.script.match(/AddFieldTerm\(/g) ?? [];
        assert.equal(
            addFieldMatches.length,
            1,
            'Full OT codegen must fold B_OT_FL once into B_ext and register only 1 Cross(m, ConstVector) custom field',
        );
        const parsedFull = parseMx3Script(fullOtMx3.script);
        const expectedBy = 0.02 + ot.B_FL_OT.value! * -1;
        assertApprox(parsedFull.extracted.B_ext?.value[0] ?? null, 0.01, 1e-12);
        assertApprox(parsedFull.extracted.B_ext?.value[1] ?? null, expectedBy, 1e-9);
        assertApprox(parsedFull.extracted.B_ext?.value[2] ?? null, 0.05, 1e-12);
    });

    it('computes rigid-skyrmion Thiele dynamics, scale-invariant D_xx >= 4*pi, and exact theta_SkH^STT = 0 at xi = alpha', () => {
        const sk = solveSkyrmionVariational({
            M_s: 376e3,
            A: 7.5e-12,
            K_u: 200e3,
            D_ind: 1.07e-3,
            D_bulk: 0,
            t: 60e-9,
            B_z: 0.05,
            polarity: -1,
            helicityMode: 'neel',
        });
        assert.ok(sk.minima.length >= 1);
        const br = sk.minima[0]!;
        const sot = computeSot({
            M_s: 376e3,
            t_FM: 60e-9,
            J: 1.0e11,
            theta_SH: 0.1,
        });
        const zl = computeZhangLi({
            M_s: 376e3,
            J: 1.0e11,
            Pol: 0.5,
            xi: 0.05,
        });

        // 1. At xi === alpha, Zhang-Li STT skyrmion Hall angle MUST vanish identically (0, not -0)
        const thieleGalilean = computeSkyrmionThieleDynamics({
            c: br.c,
            w: br.w,
            polarity: -1,
            gamma_h: br.gamma_h,
            alpha: 0.05,
            B_DL_sot: sot.B_DL.value!,
            u_LLG_stt: zl.u_LLG.value!,
            xi_stt: 0.05,
        });
        assert.equal(thieleGalilean.valid, true);
        assertNoNonFiniteAnywhere(thieleGalilean);
        assert.ok(
            thieleGalilean.D_xx.value! > 4 * Math.PI,
            'D_xx must satisfy Bogomolnyi topological bound D_xx >= 4*pi*|Q|',
        );
        assertApprox(
            Math.abs(thieleGalilean.G_gyro.value!),
            4 * Math.PI,
            1e-14,
            '|G| = 4*pi*|Q| for |p| = 1',
        );
        assert.equal(Object.is(thieleGalilean.theta_SkH_STT_deg.value, 0), true);
        assertApprox(
            thieleGalilean.v_STT_mag.value!,
            Math.abs(zl.u_LLG.value!),
            1e-14,
            '|v_STT| = |u_LLG| when xi = alpha',
        );
        assert.ok(Math.abs(thieleGalilean.theta_SkH_SOT_deg.value!) > 5);

        // 2. Scale invariance of D_xx under (c, w) -> (3*c, 3*w) and polarity sign reversal
        const thieleScaledFlip = computeSkyrmionThieleDynamics({
            c: 3 * br.c,
            w: 3 * br.w,
            polarity: 1,
            gamma_h: Math.PI,
            alpha: 0.05,
            B_DL_sot: sot.B_DL.value!,
            u_LLG_stt: zl.u_LLG.value!,
            xi_stt: 0.15,
        });
        assert.equal(thieleScaledFlip.valid, true);
        assertApprox(
            thieleScaledFlip.D_xx.value!,
            thieleGalilean.D_xx.value!,
            1e-10,
            '2D conformal scale invariance of D_xx',
        );
        assertApprox(
            thieleScaledFlip.theta_SkH_SOT_deg.value!,
            -thieleGalilean.theta_SkH_SOT_deg.value!,
            1e-10,
            'Opposite core polarity flips SOT Hall angle sign',
        );
        assert.notEqual(thieleScaledFlip.theta_SkH_STT_deg.value!, 0);

        // 3. Physical sign & asymptotic checks:
        // (a) Outward Neel skyrmion (p = -1, Q = -1, gamma_h = 0) under p_SOT = (0, -1, 0) and B_DL > 0:
        //     moves forward along +x (v_x > 0) and deflects toward +y (v_y > 0, theta_SkH^SOT > 0).
        assert.ok(
            thieleGalilean.theta_SkH_SOT_deg.value! > 0,
            `Expected positive SOT Hall angle for Q = -1, got ${thieleGalilean.theta_SkH_SOT_deg.value}`,
        );
        assert.ok(
            thieleGalilean.v_SOT_vec !== null &&
                thieleGalilean.v_SOT_vec[0] > 0 &&
                thieleGalilean.v_SOT_vec[1] > 0,
            `Expected forward +x and transverse +y SOT velocity for p=-1, gamma_h=0, p_SOT=-y, B_DL>0; got ${JSON.stringify(thieleGalilean.v_SOT_vec)}`,
        );
        assertApprox(
            (Math.atan2(thieleGalilean.v_SOT_vec![1], thieleGalilean.v_SOT_vec![0]) * 180) /
                Math.PI,
            thieleGalilean.theta_SkH_SOT_deg.value!,
            1e-10,
            'Vector velocity angle matches reported theta_SkH^SOT',
        );

        // (b) Non-adiabatic Zhang-Li limit (xi >> alpha) converges identically in sign and magnitude to theta_SkH^SOT
        const thieleHighXi = computeSkyrmionThieleDynamics({
            c: br.c,
            w: br.w,
            polarity: -1,
            gamma_h: 0,
            alpha: 0.05,
            B_DL_sot: sot.B_DL.value!,
            u_LLG_stt: zl.u_LLG.value!,
            xi_stt: 1e6,
        });
        assertApprox(
            thieleHighXi.theta_SkH_STT_deg.value!,
            thieleGalilean.theta_SkH_SOT_deg.value!,
            1e-4,
            'theta_SkH^STT(xi >> alpha) must converge to theta_SkH^SOT = atan2(-4*pi*Q, alpha*D_xx)',
        );

        // (c) Large-bubble 1D wall limit (c >> w, alpha*D_xx >> |G|, Walker width Delta = w / 2 in 360-deg ansatz):
        //     |v_SOT| -> (pi / 2) * gamma_LL * Delta * |B_DL| / alpha (Thiaville 2012, Eq. 9)
        const wBubble = 5e-9;
        const deltaWalker = 0.5 * wBubble;
        const bDlTest = 10e-3;
        const alphaBubble = 0.5;
        const gammaMuMax3 = 1.7595e11;
        const thieleBubble = computeSkyrmionThieleDynamics({
            c: 4000e-9,
            w: wBubble,
            polarity: -1,
            gamma_h: 0,
            alpha: alphaBubble,
            B_DL_sot: bDlTest,
            gamma: { mode: 'mumax3' },
        });
        const thiaville1dSpeed =
            (0.5 * Math.PI * gammaMuMax3 * deltaWalker * bDlTest) / alphaBubble;
        assertApprox(
            thieleBubble.v_SOT_mag.value!,
            thiaville1dSpeed,
            5e-5,
            'Large-radius skyrmion bubble speed converges to Thiaville 1D SOT wall limit (pi/2)*gamma*Delta*B_DL/alpha',
        );
    });

    it('computes single-domain thermal stability Delta & Neel-Arrhenius lifetime with overflow and T=0 / K_eff<=0 guards', () => {
        const vol = Math.PI * (20e-9) ** 2 * 1.2e-9;
        const stable = computeSingleDomainThermalStability({
            K_eff: 3.5e5,
            V: vol,
            T: 300,
            tau_0: 1e-9,
        });
        assert.equal(stable.valid, true);
        assertNoNonFiniteAnywhere(stable);
        const expectedDelta = (3.5e5 * vol) / (K_BOLTZMANN * 300);
        assertApprox(stable.Delta.value!, expectedDelta, 1e-13);
        assert.equal(
            stable.regime === 'non-volatile-10yr',
            expectedDelta >= stable.Delta_10yr_criterion.value!,
        );

        // Extreme barrier (Delta > 1500) where Math.exp overflows float64: must produce zero Infinity/NaN leaves
        const huge = computeSingleDomainThermalStability({
            K_eff: 2.0e6,
            V: (200e-9) ** 3,
            T: 4.2,
            tau_0: 1e-9,
        });
        assert.equal(huge.valid, true);
        assertNoNonFiniteAnywhere(huge);
        assert.equal(huge.tau_s.status, 'na');
        assert.ok(huge.log10_tau_years.value! > 500);
        assert.equal(huge.regime, 'non-volatile-10yr');

        // K_eff <= 0 guard
        const easyPlane = computeSingleDomainThermalStability({
            K_eff: -1.5e4,
            V: vol,
            T: 300,
        });
        assert.equal(easyPlane.valid, true);
        assert.equal(easyPlane.regime, 'unstable-keff');

        // T = 0 K guard
        const zeroK = computeSingleDomainThermalStability({
            K_eff: 3.5e5,
            V: vol,
            T: 0,
        });
        assert.equal(zeroK.valid, true);
        assert.equal(zeroK.regime, 'zero-temperature');
        assert.equal(zeroK.Delta.status, 'na');
    });

    it('computes explicit exchange CFL timestep ceiling (dt_CFL ~ dx^2, Nz=1 2D stencil) and Larmor period', () => {
        const cfl2nm = computeExchangeCflAdvisory({
            M_s: 5.8e5,
            A_ex: 15e-12,
            dx: 2e-9,
            dy: 2e-9,
            dz: 0.4e-9,
            Nz: 1,
            alpha: 0.02,
            B_eff: 0.9,
            fixDt: 1e-12,
        });
        const cfl1nm = computeExchangeCflAdvisory({
            M_s: 5.8e5,
            A_ex: 15e-12,
            dx: 1e-9,
            dy: 1e-9,
            dz: 0.4e-9,
            Nz: 1,
            alpha: 0.02,
            B_eff: 0.9,
            fixDt: 1e-15,
        });
        assert.equal(cfl2nm.valid, true);
        assert.equal(cfl1nm.valid, true);
        assertNoNonFiniteAnywhere(cfl2nm);
        assertApprox(
            cfl2nm.dt_CFL.value! / cfl1nm.dt_CFL.value!,
            4.0,
            1e-13,
            'dt_CFL scales quadratically with dx^2 for Nz=1',
        );
        assert.equal(cfl2nm.fixDtExceedsCfl, true);
        assert.equal(cfl1nm.fixDtExceedsCfl, false);
        assert.equal(cfl2nm.T_Larmor.status, 'ok');

        // Nz > 1 activates vertical 1/dz^2 stencil weight and drastically tightens dt_CFL when dz = 0.4 nm
        const cfl3d = computeExchangeCflAdvisory({
            M_s: 5.8e5,
            A_ex: 15e-12,
            dx: 2e-9,
            dy: 2e-9,
            dz: 0.4e-9,
            Nz: 4,
            alpha: 0.02,
        });
        assert.ok(cfl3d.dt_CFL.value! < cfl2nm.dt_CFL.value! / 10);
    });

    it('emits float32-safe SetCellsize expressions without noisy 17-digit IEEE-754 decimals', () => {
        const step = 625e-9 / 480; // 1.3020833333333334e-9
        const formatted = formatMx3CellStep(step, 480);
        assert.equal(formatted, '625e-9 / 480');
        assert.equal(/\d{8,}/.test(formatted), false);

        const mx3 = generateMx3Script({
            grid: { Nx: 480, Ny: 480, Nz: 1, dx: step, dy: step, dz: 60e-9 },
            material: { M_s: 376e3, A_ex: 7.5e-12, K_u1: 200e3, D_ind: 1.07e-3, alpha: 0.05 },
        });
        assert.equal(mx3.valid, true);
        assert.ok(mx3.script.includes('SetCellsize(625e-9 / 480, 625e-9 / 480, 6e-8)'));
        const reparsed = parseMx3Script(mx3.script);
        assertApprox(reparsed.extracted.cellSize?.dx ?? null, step, 1e-12);
    });

    it('evaluates trivial 2D states (Uniform, 1D Bloch/Neel Domain Wall) and Q=0 Type-II Bubble accurately', () => {
        const grid = { Nx: 48, Ny: 48, Lx: 100e-9, Ly: 100e-9, periodic: false };
        const uniformRes = analyzeTopologicalTexture({
            ansatz: {
                geometryMode: 'uniform',
                polarity: 1,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: 15e-9,
                windingMode: 'multi-pi',
            },
            grid,
        });
        assert.equal(uniformRes.valid, true);
        assert.equal(uniformRes.textureKind, 'uniform-domain');
        assert.equal(uniformRes.analytical.Q.value, 0);
        assertApprox(uniformRes.discretization?.Q_BL.value ?? null, 0, 1e-12);

        const blochWall = analyzeTopologicalTexture({
            ansatz: {
                geometryMode: 'domain-wall-1d',
                polarity: -1,
                vorticity: 1,
                helicityRad: Math.PI / 2,
                characteristicRadius: 12e-9,
                windingMode: 'multi-pi',
            },
            grid,
        });
        const neelWall = analyzeTopologicalTexture({
            ansatz: {
                geometryMode: 'domain-wall-1d',
                polarity: -1,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: 12e-9,
                windingMode: 'multi-pi',
            },
            grid,
        });
        assert.equal(blochWall.textureKind, 'domain-wall-1d');
        assert.equal(neelWall.textureKind, 'domain-wall-1d');
        assert.equal(blochWall.ltem?.visibility, 'visible');
        assert.equal(neelWall.ltem?.visibility, 'invisible');
        assert.equal(neelWall.ltem?.requiresSampleTilt, true);

        const bubble = analyzeTopologicalTexture({
            ansatz: {
                geometryMode: 'polar',
                polarity: -1,
                vorticity: 0,
                helicityRad: 0,
                characteristicRadius: 18e-9,
                windingMode: 'multi-pi',
                radialWindingK: 1,
            },
            grid,
        });
        assert.equal(bubble.textureKind, 'trivial-radial-texture');
        assert.equal(bubble.analytical.Q.value, 0);
        assertApprox(bubble.discretization?.Q_BL.value ?? null, 0, 1e-12);
    });

    it('guards MuMax3 engine/torque.go Pol == 0 && J != 0 runtime assertion across MTJ, SOT, and Zhang-Li .mx3 codegen', () => {
        const mtjZeroPol = computeMtjSlonczewski({
            M_s: 8e5,
            t_FM: 1.2e-9,
            J_z: 2.5e10,
            Pol: 0,
            Lambda: 1.8,
            EpsilonPrime: 0,
            p_vec: [0, 0, 1],
        });
        assert.equal(mtjZeroPol.valid, true);
        assert.ok(mtjZeroPol.mx3Snippet.includes('J = vector(0, 0, 0)'));
        assert.ok(
            mtjZeroPol.warnings.some((w) => w.includes('spin polarization should not be 0')),
        );

        const grid = { Nx: 64, Ny: 64, Nz: 1, dx: 2e-9, dy: 2e-9, dz: 1.2e-9 };
        const material = { M_s: 8e5, A_ex: 13e-12, K_u1: 5e5, alpha: 0.01 };

        const mtjCodegen = generateMx3Script({
            grid,
            material,
            mtj: {
                J_z: 2.5e10,
                Pol: 0,
                Lambda: 1.8,
                EpsilonPrime: 0,
                t_FM: 1.2e-9,
                p_vec: [0, 0, 1],
            },
        });
        assert.equal(mtjCodegen.valid, true);
        assert.ok(mtjCodegen.script.includes('J = vector(0, 0, 0)'));
        assert.ok(
            mtjCodegen.warnings.some((w) => w.includes('spin polarization should not be 0')),
        );

        const sotSlonZeroPol = generateMx3Script({
            grid,
            material,
            sot: {
                mode: 'slonczewski',
                J: 5e11,
                theta_SH: 0,
                t_FM: 1.2e-9,
                p_vec: [0, -1, 0],
            },
        });
        assert.equal(sotSlonZeroPol.valid, true);
        assert.ok(sotSlonZeroPol.script.includes('J = vector(0, 0, 0)'));
        assert.ok(
            sotSlonZeroPol.warnings.some((w) => w.includes('spin polarization should not be 0')),
        );

        const zlZeroPol = generateMx3Script({
            grid,
            material,
            zhangLi: {
                J_vec: [1e12, 0, 0],
                Pol: 0,
                xi: 0.02,
            },
        });
        assert.equal(zlZeroPol.valid, true);
        assert.ok(zlZeroPol.script.includes('J = vector(0, 0, 0)'));
        assert.ok(
            zlZeroPol.warnings.some((w) => w.includes('spin polarization should not be 0')),
        );
    });
});
