import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
    accumulateHankelJ0J1Pos,
    accumulateHankelJ0Pos,
    accumulateHankelSteppedJ0J1Pos,
    accumulateHankelSteppedJ0Pos,
    besselJ0,
    besselJ0J1Into,
    besselJ1,
} from '../bessel.ts';
import { MU_0 } from '../constants.ts';
import { computeCoreStatics } from '../core.ts';
import {
    evaluateSkyrmionEnergy,
    nextCufftSmooth,
    sampleRadialProfile,
    solveSkyrmionVariational,
    type EnergyBreakdown,
    type Mx3Advisor,
    type SkyrmionInputSI,
    type SolverStatus,
    type WarningCode,
} from '../skyrmionVariational.ts';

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

function assertRelOrAbs(
    actual: number,
    expected: number,
    relTol: number = 1e-5,
    absTol: number = 1e-6,
    label: string = 'value',
): void {
    const diff = Math.abs(actual - expected);
    if (Math.abs(expected) <= absTol) {
        assert.equal(
            diff <= absTol,
            true,
            `${label}: actual=${actual} vs expected=${expected} (absErr=${diff} > ${absTol})`,
        );
        return;
    }
    const relErr = diff / Math.abs(expected);
    assert.equal(
        relErr <= relTol,
        true,
        `${label}: actual=${actual} vs expected=${expected} (relErr=${relErr} > ${relTol})`,
    );
}

function radToDeg(rad: number): number {
    return (rad * 180.0) / Math.PI;
}

/**
 * Independent analytical Hankel asymptotic series for J0(x) and J1(x) at large x >= 1000
 * (truncation error < 1e-20 for x >= 1000, sharing zero Chebyshev coefficients with bessel.ts).
 */
function hankelAnalyticalLargeX(x: number): [number, number] {
    const inv8x = 1.0 / (8.0 * x);
    const inv8x2 = inv8x * inv8x;

    // Exact Hankel factorial coefficients for nu = 0 and nu = 1
    // a_k(nu) = prod_{m=1}^k -(4*nu^2 - (2m-1)^2) / (m * 8x)...
    const p0 = 1.0 - 9.0 * 0.5 * inv8x2 + (9.0 * 25.0 * 49.0) / 24.0 * inv8x2 * inv8x2;
    const q0 = -1.0 * inv8x + (9.0 * 25.0) / 6.0 * inv8x * inv8x2;

    const p1 = 1.0 + 15.0 * 0.5 * inv8x2 - (15.0 * 21.0 * 45.0) / 24.0 * inv8x2 * inv8x2;
    const q1 = 3.0 * inv8x - (15.0 * 21.0) / 6.0 * inv8x * inv8x2;

    const cx = Math.cos(x);
    const sx = Math.sin(x);
    const cp = cx + sx;
    const cm = sx - cx;
    const s = 1.0 / Math.sqrt(Math.PI * x);
    return [s * (p0 * cp - q0 * cm), s * (p1 * cm + q1 * cp)];
}

describe('bessel.ts — Pure Double-Precision J0(x) and J1(x) (Benchmark 9A)', () => {
    it('matches scipy.special reference spot checks across [0, 100] to < 1e-13', () => {
        const spots: ReadonlyArray<readonly [number, number, number]> = [
            [0.0, +1.000000000000000e0, +0.000000000000000e0],
            [0.5, +9.384698072408130e-1, +2.422684576748739e-1],
            [2.0, +2.238907791412356e-1, +5.767248077568734e-1],
            [5.0, -1.775967713143383e-1, -3.275791375914653e-1],
            [7.999999, +1.716510417738297e-1, +2.346362045325265e-1],
            [8.0, +1.716508071375539e-1, +2.346363468539146e-1],
            [8.000001, +1.716505725011361e-1, +2.346364891750540e-1],
            [15.0, -1.422447282678079e-2, +2.051040386135228e-1],
            [25.0, +9.626678327595813e-2, -1.253502495802899e-1],
            [100.0, +1.998585030422311e-2, -7.714535201411217e-2],
        ];

        const pair = new Float64Array(2);
        for (const [x, refJ0, refJ1] of spots) {
            const j0 = besselJ0(x);
            const j1 = besselJ1(x);
            besselJ0J1Into(x, pair);
            assert.equal(Math.abs(j0 - refJ0) < 1e-13, true, `J0(${x}) error >= 1e-13`);
            assert.equal(Math.abs(j1 - refJ1) < 1e-13, true, `J1(${x}) error >= 1e-13`);
            assert.equal(pair[0], j0, `besselJ0J1Into J0 bit-parity at x=${x}`);
            assert.equal(pair[1], j1, `besselJ0J1Into J1 bit-parity at x=${x}`);
        }
    });

    it('maintains < 1e-13 accuracy up to x = 1e7, satisfies zeros & integral identities, and enforces guards', () => {
        const pair = new Float64Array(2);
        for (const x of [1e3, 1e4, 1e5, 1e6, 1e7]) {
            const [ref0, ref1] = hankelAnalyticalLargeX(x);
            const j0 = besselJ0(x);
            const j1 = besselJ1(x);
            besselJ0J1Into(x, pair);
            assert.equal(Math.abs(j0 - ref0) < 1e-13, true, `J0(${x}) asymptotic error >= 1e-13`);
            assert.equal(Math.abs(j1 - ref1) < 1e-13, true, `J1(${x}) asymptotic error >= 1e-13`);
            assert.equal(pair[0], j0);
            assert.equal(pair[1], j1);
        }

        // High-precision Bessel zeros j_{0,k} and j_{1,k}
        for (const z0 of [2.4048255576957728, 5.5200781102863106, 8.6537279129110122]) {
            assert.equal(Math.abs(besselJ0(z0)) < 1e-14, true, `J0 root at ${z0}`);
        }
        for (const z1 of [3.8317059702075123, 7.0155866698156187, 10.173468135062722]) {
            assert.equal(Math.abs(besselJ1(z1)) < 1e-14, true, `J1 root at ${z1}`);
        }

        // Independent Bessel integral representation at x = 3.7 and x = 11.3 (midpoint rule, N = 256, spectral convergence)
        for (const x of [3.7, 11.3]) {
            const N = 256;
            let sum0 = 0.0;
            let sum1 = 0.0;
            for (let k = 0; k < N; k++) {
                const theta = (Math.PI * (k + 0.5)) / N;
                const s = x * Math.sin(theta);
                sum0 += Math.cos(s);
                sum1 += Math.cos(theta - s);
            }
            const intJ0 = sum0 / N;
            const intJ1 = sum1 / N;
            assert.equal(Math.abs(besselJ0(x) - intJ0) < 1e-14, true);
            assert.equal(Math.abs(besselJ1(x) - intJ1) < 1e-14, true);
        }

        // Exact edge guards and even/odd symmetry
        assert.equal(besselJ0(0.0), 1.0);
        assert.equal(besselJ1(0.0), 0.0);
        assert.equal(Object.is(besselJ1(-0.0), -0.0), false);
        assert.equal(besselJ0(Infinity), 0.0);
        assert.equal(besselJ0(-Infinity), 0.0);
        assert.equal(besselJ1(Infinity), 0.0);
        assert.equal(besselJ1(-Infinity), 0.0);
        assert.equal(Number.isNaN(besselJ0(NaN)), true);
        assert.equal(Number.isNaN(besselJ1(NaN)), true);

        besselJ0J1Into(0.0, pair);
        assert.equal(pair[0], 1.0);
        assert.equal(pair[1], 0.0);
        besselJ0J1Into(Infinity, pair);
        assert.equal(pair[0], 0.0);
        assert.equal(pair[1], 0.0);
        besselJ0J1Into(-Infinity, pair);
        assert.equal(pair[0], 0.0);
        assert.equal(pair[1], 0.0);
        besselJ0J1Into(NaN, pair);
        assert.equal(Number.isNaN(pair[0]), true);
        assert.equal(Number.isNaN(pair[1]), true);

        for (const x of [0.37, 4.25, 8.0, 12.345, 999.7]) {
            assert.equal(besselJ0(-x), besselJ0(x));
            assert.equal(besselJ1(-x), -besselJ1(x));
            besselJ0J1Into(-x, pair);
            assert.equal(pair[0], besselJ0(x));
            assert.equal(pair[1], -besselJ1(x));
        }

        assert.throws(() => besselJ0J1Into(1.0, new Float64Array(1)), RangeError);
    });
});

describe('skyrmionVariational.ts — Parseval Identity Self-Checks Across c/w in [0, 50] (Benchmark 9B)', () => {
    it('achieves < 1e-10 F0 and F1 Parseval relative residuals across aspect ratios c/w in [0, 50]', () => {
        const baseInput: SkyrmionInputSI = {
            A: 15e-12,
            K_u: 1.3e6,
            M_s: 0.58e6,
            t: 0.4e-9,
            D_ind: 4.0e-3,
            D_bulk: 0.0,
            B_z: 0.05,
            polarity: -1,
            helicityMode: 'neel',
        };
        const baseSolve = solveSkyrmionVariational(baseInput);
        assert.notEqual(baseSolve.diagnostics, null);
        const lScale = baseSolve.diagnostics!.l_scale;

        // Includes exact Table 9B cases plus c/w = 2.0 explicitly required
        const cases: ReadonlyArray<readonly [number, number, number | null, number | null]> = [
            [0.0, 0.1, 168, 136],
            [0.1, 1.0, 184, 136],
            [0.5, 0.5, 184, 168],
            [1.0, 5.0, 184, 168],
            [2.0, 2.0, null, null],
            [5.0, 10.0, 216, 400],
            [10.0, 20.0, 288, 736],
            [15.0, 5.0, 288, 1056],
            [20.0, 50.0, 288, 1408],
            [30.0, 10.0, 288, 2064],
            [50.0, 10.0, 288, 3408],
        ];

        for (const [cOverW, deltaVal, expNR, expNQ] of cases) {
            const input: SkyrmionInputSI = {
                ...baseInput,
                t: deltaVal * lScale,
            };
            const w_m = 1.0 * lScale;
            const c_m = cOverW * w_m;
            const ev = evaluateSkyrmionEnergy(input, c_m, w_m, {
                tier: 'exact',
                checkParseval: true,
            });
            assertNoNonFiniteAnywhere(ev, `Parseval(c/w=${cOverW})`);
            assert.equal(
                ev.parsevalErrorF0 < 1e-10,
                true,
                `c/w=${cOverW}: parsevalErrorF0=${ev.parsevalErrorF0} >= 1e-10`,
            );
            assert.equal(
                ev.parsevalErrorF1 < 1e-10,
                true,
                `c/w=${cOverW}: parsevalErrorF1=${ev.parsevalErrorF1} >= 1e-10`,
            );
            if (expNR !== null) {
                assert.equal(ev.nR, expNR, `c/w=${cOverW} nR`);
            }
            if (expNQ !== null) {
                assert.equal(ev.nQ, expNQ, `c/w=${cOverW} nQ`);
            }
        }
    });
});

describe('skyrmionVariational.ts — Golden Benchmarks 1 to 8 & .mx3 Advisor Verification', () => {
    it('Case 1: JuSpin Default Co/Pt ultrathin interfacial Neel skyrmion', () => {
        const res = solveSkyrmionVariational({
            A: 15e-12,
            K_u: 1.3e6,
            M_s: 0.58e6,
            t: 0.4e-9,
            D_ind: 4.0e-3,
            D_bulk: 0.0,
            B_z: 0.05,
            polarity: -1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(res, 'Case1');
        assert.equal(res.status, 'single');
        assert.deepEqual(res.warnings, []);
        assert.equal(res.minima.length, 1);
        assert.equal(res.barriers.length, 0);
        assertRelOrAbs(res.diagnostics!.l_scale * 1e9, 2.398680, 1e-5, 1e-6, 'l_scale');
        assertRelOrAbs(res.diagnostics!.Q!, 6.150459, 1e-5, 1e-6, 'Q');
        assertRelOrAbs(res.diagnostics!.l_ex! * 1e9, 8.424181, 1e-5, 1e-6, 'l_ex');

        const m = res.primary!;
        assert.equal(m.branchKind, 'unique');
        assertRelOrAbs(m.R_Sk * 1e9, 4.689058, 1e-4, 1e-6, 'R_Sk');
        assertRelOrAbs(m.w * 1e9, 6.018657, 1e-4, 1e-6, 'w');
        assertRelOrAbs(m.c * 1e9, 4.394672, 1e-4, 1e-6, 'c');
        assert.equal(Math.abs(radToDeg(m.gamma_h) - 0.0) < 1e-3, true);
        assertRelOrAbs(m.energy.totalDimless, 17.891867, 1e-5, 1e-5, 'E_iso');
        assertRelOrAbs(m.energy.totalJ, 1.073512e-19, 1e-5, 1e-25, 'E_J');
        assertRelOrAbs(m.energy.totalKBT300, 25.91805, 1e-5, 1e-5, 'E_kBT300');
        assertRelOrAbs(m.energy.exchange, 30.537053, 1e-5, 1e-5, 'E_ex');
        assertRelOrAbs(m.energy.dmi, -25.289982, 1e-5, 1e-5, 'E_dmi');
        assertRelOrAbs(m.energy.anisotropy, 14.675243, 1e-5, 1e-5, 'E_anis');
        assertRelOrAbs(m.energy.zeeman, 0.355605, 1e-4, 1e-5, 'E_zee');
        assertRelOrAbs(m.energy.magnetostatic, -2.386051, 1e-5, 1e-5, 'E_mag');
        assert.equal(m.parsevalErrorF0 < 1e-10, true);
        assert.equal(m.parsevalErrorF1 < 1e-10, true);

        const adv = res.mx3Advisor!;
        assert.equal(adv.nx, 64);
        assert.equal(adv.ny, 64);
        assert.equal(adv.nz, 1);
        assertRelOrAbs(adv.dxMax * 1e9, 1.172, 1e-3, 1e-3, 'dxMax');
        assertRelOrAbs(adv.dz * 1e9, 0.4, 1e-5, 1e-5, 'dz');
        assertRelOrAbs(adv.L_min * 1e9, 75.0, 1e-3, 1e-2, 'L_min');
        assert.equal(adv.initSnippet, 'm = NeelSkyrmion(1, -1)');
    });

    it('Case 2: CrTe2 isolated skyrmion (D_ind = 2.6 mJ/m^2, p = +1, B_z = 0)', () => {
        const res = solveSkyrmionVariational({
            A: 60e-12,
            K_u: 0.13e6,
            M_s: 0.12e6,
            t: 24e-9,
            D_ind: 2.6e-3,
            D_bulk: 0.0,
            B_z: 0.0,
            polarity: 1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(res, 'Case2');
        assert.equal(res.status, 'single');
        assert.deepEqual(res.warnings, []);
        const m = res.primary!;
        assertRelOrAbs(m.R_Sk * 1e9, 28.797667, 1e-4, 1e-6, 'R_Sk');
        assertRelOrAbs(m.w * 1e9, 36.123416, 1e-4, 1e-6, 'w');
        assertRelOrAbs(m.c * 1e9, 27.166811, 1e-4, 1e-6, 'c');
        assert.equal(Math.abs(radToDeg(m.gamma_h) - 180.0) < 1e-3, true);
        assertRelOrAbs(m.energy.totalDimless, 18.157208, 1e-5, 1e-5, 'E_iso');
        assert.equal(res.mx3Advisor!.nx, 64);
        assert.equal(res.mx3Advisor!.nz, 4);
        assert.equal(res.mx3Advisor!.initSnippet, 'm = NeelSkyrmion(-1, 1)');
    });

    it('Case 3: Fe3GeTe2 45 nm DMI + dipolar bistability and intervening energy barrier', () => {
        const res = solveSkyrmionVariational({
            A: 14e-12,
            K_u: 0.4e6,
            M_s: 0.37e6,
            t: 45e-9,
            D_ind: 1.65e-3,
            D_bulk: 0.0,
            B_z: 0.046984631,
            polarity: -1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(res, 'Case3');
        assert.equal(res.status, 'bistable');
        assert.deepEqual(res.warnings, ['BISTABLE_DMI_DIPOLAR_BRANCHES']);
        assert.equal(res.minima.length, 2);
        assert.equal(res.barriers.length, 1);

        const [m0, m1] = res.minima;
        assert.equal(m0!.branchKind, 'dmi-small');
        assert.equal(m1!.branchKind, 'dipolar-large');
        assert.equal(res.primary, m0);

        assertRelOrAbs(m0!.R_Sk * 1e9, 4.243679, 1e-4, 1e-6, 'm0.R_Sk');
        assertRelOrAbs(m0!.w * 1e9, 8.763839, 1e-4, 1e-6, 'm0.w');
        assertRelOrAbs(m0!.c * 1e9, 2.186506, 1e-4, 1e-6, 'm0.c');
        assertRelOrAbs(m0!.energy.totalDimless, 22.166097, 1e-5, 1e-5, 'm0.E');
        assert.equal(m0!.mx3Advisor.nx, 256);
        assert.equal(m0!.mx3Advisor.nz, 16);
        assert.equal(m0!.mx3Advisor.initSnippet, 'm = NeelSkyrmion(1, -1)');

        assertRelOrAbs(m1!.R_Sk * 1e9, 113.509083, 1e-4, 1e-6, 'm1.R_Sk');
        assertRelOrAbs(m1!.w * 1e9, 11.714243, 1e-4, 1e-6, 'm1.w');
        assertRelOrAbs(m1!.c * 1e9, 113.509083, 1e-4, 1e-6, 'm1.c');
        assertRelOrAbs(m1!.energy.totalDimless, 24.064415, 1e-5, 1e-5, 'm1.E');
        assert.equal(m1!.mx3Advisor.nx, 360);
        assert.equal(m1!.mx3Advisor.nz, 16);

        const b = res.barriers[0]!;
        assertRelOrAbs(b.R_barrier * 1e9, 40.506413, 1e-4, 1e-6, 'R_barrier');
        assertRelOrAbs(b.w_barrier * 1e9, 11.503658, 1e-4, 1e-6, 'w_barrier');
        assertRelOrAbs(b.E_dimless, 30.961877, 1e-5, 1e-5, 'E_barrier');
        assertRelOrAbs(b.deltaESmallToLargeDimless, 8.795780, 1e-5, 1e-5, 'dE_12');
        assertRelOrAbs(b.deltaELargeToSmallDimless, 6.897462, 1e-5, 1e-5, 'dE_21');
        assert.equal(b.parsevalErrorF0 < 1e-10, true);
    });

    it('Case 4 & Case 5: Fe3GaTe2 crowded E < 0 and Cr2Si2Te6 50 nm low-Q thick-film warnings', () => {
        const res4 = solveSkyrmionVariational({
            A: 7.5e-12,
            K_u: 0.2e6,
            M_s: 0.295e6,
            t: 75e-9,
            D_ind: 1.07e-3,
            D_bulk: 0.0,
            B_z: 0.08,
            polarity: -1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(res4, 'Case4');
        assert.equal(res4.status, 'single');
        assert.deepEqual(res4.warnings, [
            'NEGATIVE_ISOLATED_ENERGY_CROWDING',
            'THICK_FILM_3D_BLOCH_TWIST',
        ]);
        assertRelOrAbs(res4.primary!.R_Sk * 1e9, 133.490965, 1e-4, 1e-6, 'Case4.R_Sk');
        assertRelOrAbs(res4.primary!.energy.totalDimless, -71.138660, 1e-5, 1e-5, 'Case4.E');
        assert.equal(res4.mx3Advisor!.nx, 400);
        assert.equal(res4.mx3Advisor!.nz, 25);

        const res5 = solveSkyrmionVariational({
            A: 0.1e-12,
            K_u: 16065.3,
            M_s: 211994.0,
            t: 50e-9,
            D_ind: 7.0e-5,
            D_bulk: 0.0,
            B_z: 0.15,
            polarity: -1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(res5, 'Case5');
        assert.equal(res5.status, 'single');
        assert.deepEqual(res5.warnings, [
            'NEGATIVE_ISOLATED_ENERGY_CROWDING',
            'LOW_Q_3D_DISTORTION',
            'THICK_FILM_3D_BLOCH_TWIST',
        ]);
        assertRelOrAbs(res5.primary!.R_Sk * 1e9, 25.772961, 1e-4, 1e-6, 'Case5.R_Sk');
        assertRelOrAbs(res5.primary!.energy.totalDimless, -232.013607, 1e-5, 1e-5, 'Case5.E');
        assert.equal(res5.mx3Advisor!.nx, 432);
        assert.equal(res5.mx3Advisor!.nz, 70);
    });

    it('Case 6a-6e: Pure dipolar D = 0 bubbles (Bloch convergence, volume-charge vanishing, and Neel collapse)', () => {
        const base6: SkyrmionInputSI = {
            A: 10e-12,
            K_u: 0.3e6,
            M_s: 0.55e6,
            t: 80e-9,
            D_ind: 0.0,
            D_bulk: 0.0,
            B_z: 0.22,
            polarity: -1,
            helicityMode: 'bloch',
        };
        const res6a = solveSkyrmionVariational(base6);
        const res6b = solveSkyrmionVariational({ ...base6, helicityMode: 'free' });
        const res6c = solveSkyrmionVariational({ ...base6, helicityMode: 'neel' });

        assertNoNonFiniteAnywhere(res6a, 'Case6a');
        assertNoNonFiniteAnywhere(res6b, 'Case6b');
        assertNoNonFiniteAnywhere(res6c, 'Case6c');

        assert.equal(res6a.status, 'single');
        assert.equal(res6b.status, 'single');
        assert.equal(res6b.diagnostics!.L_D, null);
        assert.equal(res6b.diagnostics!.xi_DMI, null);
        assertRelOrAbs(res6a.primary!.R_Sk * 1e9, 66.565111, 1e-4, 1e-6, '6a.R_Sk');
        assertRelOrAbs(res6b.primary!.R_Sk, res6a.primary!.R_Sk, 1e-9, 1e-18, '6a vs 6b R_Sk');
        assert.equal(Math.abs(radToDeg(res6b.primary!.gamma_h) - 90.0) < 1e-9, true);
        assert.equal(res6b.primary!.isDegenerateHelicity, true);
        assert.equal(res6b.primary!.energy.magnetostaticVolume, 0.0);
        assertRelOrAbs(res6b.primary!.energy.totalDimless, 12.275304, 1e-5, 1e-5, '6b.E');
        assert.deepEqual(res6b.warnings, ['THICK_FILM_3D_BLOCH_TWIST']);
        assert.equal(res6b.mx3Advisor!.nx, 216);
        assert.equal(res6b.mx3Advisor!.nz, 28);
        assert.equal(res6b.mx3Advisor!.initSnippet, 'm = BlochSkyrmion(1, -1)');

        // Neel forced mode at 0.22 T collapses due to positive volume-charge penalty
        assert.equal(res6c.status, 'collapsed');
        assert.equal(res6c.primary, null);
        assert.deepEqual(res6c.warnings, ['SKYRMION_COLLAPSED']);

        // Lower field 0.16 T stabilizes both Bloch ('free') and forced Neel bubbles
        const res6d = solveSkyrmionVariational({ ...base6, B_z: 0.16, helicityMode: 'free' });
        const res6e = solveSkyrmionVariational({ ...base6, B_z: 0.16, helicityMode: 'neel' });
        assertNoNonFiniteAnywhere(res6d, 'Case6d');
        assertNoNonFiniteAnywhere(res6e, 'Case6e');
        assertRelOrAbs(res6d.primary!.R_Sk * 1e9, 129.631045, 1e-4, 1e-6, '6d.R_Sk');
        assertRelOrAbs(res6d.primary!.energy.totalDimless, -182.323439, 1e-5, 1e-5, '6d.E');
        assertRelOrAbs(res6e.primary!.R_Sk * 1e9, 113.346217, 1e-4, 1e-6, '6e.R_Sk');
        assertRelOrAbs(res6e.primary!.energy.totalDimless, -61.914273, 1e-5, 1e-5, '6e.E');
        assertRelOrAbs(res6e.primary!.energy.magnetostaticVolume, 104.598615, 1e-5, 1e-5, '6e.E_vol');
        assert.equal(res6d.mx3Advisor!.initSnippet, 'm = BlochSkyrmion(1, -1)');
        assert.equal(res6e.mx3Advisor!.initSnippet, 'm = BlochSkyrmion(1, -1)');
    });

    it('Case 7a-7d: Bulk DMI FeGe chirality and helicity sign selection across D_bulk > 0, D_bulk < 0, and p = +-1', () => {
        const base7: SkyrmionInputSI = {
            A: 8.78e-12,
            K_u: 0.15e6,
            M_s: 0.384e6,
            t: 20e-9,
            D_ind: 0.0,
            D_bulk: 1.58e-3,
            B_z: 0.15,
            polarity: -1,
            helicityMode: 'bloch',
        };
        const res7a = solveSkyrmionVariational(base7);
        const res7b = solveSkyrmionVariational({ ...base7, helicityMode: 'free' });
        const res7c = solveSkyrmionVariational({
            ...base7,
            D_bulk: -1.58e-3,
            helicityMode: 'free',
        });
        const res7d = solveSkyrmionVariational({
            ...base7,
            B_z: -0.15,
            polarity: 1,
            helicityMode: 'free',
        });

        for (const [label, r] of [
            ['7a', res7a],
            ['7b', res7b],
            ['7c', res7c],
            ['7d', res7d],
        ] as const) {
            assertNoNonFiniteAnywhere(r, label);
            assert.equal(r.status, 'single');
            assertRelOrAbs(r.primary!.R_Sk * 1e9, 43.432704, 1e-4, 1e-6, `${label}.R_Sk`);
            assertRelOrAbs(r.primary!.w * 1e9, 18.182400, 1e-4, 1e-6, `${label}.w`);
            assertRelOrAbs(r.primary!.c * 1e9, 43.431415, 1e-4, 1e-6, `${label}.c`);
            assertRelOrAbs(r.primary!.energy.totalDimless, -35.424891, 1e-5, 1e-5, `${label}.E`);
            assert.equal(r.primary!.energy.magnetostaticVolume, 0.0);
            assert.deepEqual(r.warnings, ['NEGATIVE_ISOLATED_ENERGY_CROWDING']);
        }

        assert.equal(Math.abs(radToDeg(res7a.primary!.gamma_h) - 90.0) < 1e-6, true);
        assert.equal(Math.abs(radToDeg(res7b.primary!.gamma_h) - 90.0) < 1e-6, true);
        assert.equal(Math.abs(radToDeg(res7c.primary!.gamma_h) + 90.0) < 1e-6, true);
        assert.equal(Math.abs(radToDeg(res7d.primary!.gamma_h) + 90.0) < 1e-6, true);

        assert.equal(res7b.mx3Advisor!.nx, 180);
        assert.equal(res7b.mx3Advisor!.nz, 8);
        assert.equal(res7b.mx3Advisor!.initSnippet, 'm = BlochSkyrmion(1, -1)');
        assert.equal(res7c.mx3Advisor!.initSnippet, 'm = BlochSkyrmion(-1, -1)');
        assert.equal(res7d.mx3Advisor!.initSnippet, 'm = BlochSkyrmion(-1, 1)');
    });

    it('Case 8: CrTe2 high-DMI strip-out instability (D_ind = 3.4 mJ/m^2)', () => {
        const res = solveSkyrmionVariational({
            A: 60e-12,
            K_u: 0.13e6,
            M_s: 0.12e6,
            t: 24e-9,
            D_ind: 3.4e-3,
            D_bulk: 0.0,
            B_z: 0.0,
            polarity: 1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(res, 'Case8');
        assert.equal(res.status, 'strip-out');
        assert.equal(res.primary, null);
        assert.equal(res.mx3Advisor, null);
        assert.equal(res.minima.length, 0);
        assert.equal(res.radialProfile.length, 0);
        assert.deepEqual(res.warnings, ['STRIP_OUT_INSTABILITY']);
        assert.equal(res.energyLandscape.length, 36);
        assertRelOrAbs(res.energyLandscape[0]!.E_dimless, 24.759974, 1e-4, 1e-4, 'E_scan_start');
        assertRelOrAbs(res.energyLandscape[35]!.E_dimless, -92.696006, 1e-4, 1e-4, 'E_scan_end');
    });
});

describe('skyrmionVariational.ts — Adversarial Edge Cases, Combined DMI, Giant Bubble & Helpers', () => {
    it('detects high-field collapse and low-field giant bubble via adaptive right-tail extension', () => {
        const collapsed = solveSkyrmionVariational({
            A: 10e-12,
            K_u: 0.3e6,
            M_s: 0.55e6,
            t: 80e-9,
            D_ind: 0.0,
            D_bulk: 0.0,
            B_z: 0.3,
            polarity: -1,
            helicityMode: 'free',
        });
        assertNoNonFiniteAnywhere(collapsed, 'HighFieldCollapse');
        assert.equal(collapsed.status, 'collapsed');
        assert.deepEqual(collapsed.warnings, ['SKYRMION_COLLAPSED']);

        const giant = solveSkyrmionVariational({
            A: 10e-12,
            K_u: 0.3e6,
            M_s: 0.55e6,
            t: 80e-9,
            D_ind: 0.0,
            D_bulk: 0.0,
            B_z: 0.05,
            polarity: -1,
            helicityMode: 'free',
        });
        assertNoNonFiniteAnywhere(giant, 'GiantBubble');
        assert.equal(giant.energyLandscape.length, 39);
        assert.equal(giant.status, 'bistable');
        assertRelOrAbs(giant.primary!.R_Sk * 1e9, 720.108, 1e-4, 1e-3, 'GiantBubble.R_Sk');
        assertRelOrAbs(giant.primary!.energy.totalDimless, -4593.489, 1e-4, 1e-2, 'GiantBubble.E');
        assert.equal(giant.primary!.parsevalErrorF0 < 1e-14, true);
    });

    it('resolves mixed D_ind + D_bulk free helicity, weak-D_ind dipolar canting, and 99.97% Neel init snippet', () => {
        const mixed = solveSkyrmionVariational({
            A: 8.78e-12,
            K_u: 0.15e6,
            M_s: 0.384e6,
            t: 20e-9,
            D_ind: 1.1e-3,
            D_bulk: 1.1e-3,
            B_z: 0.15,
            polarity: -1,
            helicityMode: 'free',
        });
        assertNoNonFiniteAnywhere(mixed, 'MixedDmi');
        assert.equal(mixed.status, 'single');
        assertRelOrAbs(mixed.primary!.R_Sk * 1e9, 40.030, 1e-3, 1e-3, 'Mixed.R_Sk');
        assert.equal(Math.abs(radToDeg(mixed.primary!.gamma_h) - 52.151) < 0.02, true);
        assert.equal(mixed.warnings.includes('MUMAX3_NO_SIMULTANEOUS_DIND_DBULK'), true);

        const canted = solveSkyrmionVariational({
            A: 10e-12,
            K_u: 0.3e6,
            M_s: 0.55e6,
            t: 80e-9,
            D_ind: 0.15e-3,
            D_bulk: 0.0,
            B_z: 0.16,
            polarity: -1,
            helicityMode: 'free',
        });
        assertNoNonFiniteAnywhere(canted, 'WeakDindCanting');
        assert.equal(canted.status, 'single');
        assertRelOrAbs(canted.primary!.R_Sk * 1e9, 129.974, 1e-3, 1e-3, 'WeakDind.R_Sk');
        assert.equal(Math.abs(radToDeg(canted.primary!.gamma_h) - 81.983) < 0.02, true);
        assert.equal(canted.primary!.isDegenerateHelicity, true);

        const nearPureNeel = solveSkyrmionVariational({
            A: 15e-12,
            K_u: 1.3e6,
            M_s: 0.58e6,
            t: 0.4e-9,
            D_ind: 4.0e-3,
            D_bulk: 1.0e-4,
            B_z: 0.05,
            polarity: -1,
            helicityMode: 'free',
        });
        assertNoNonFiniteAnywhere(nearPureNeel, 'NearPureNeel');
        assert.equal(Math.abs(radToDeg(nearPureNeel.primary!.gamma_h) - 1.447) < 0.02, true);
        assert.equal(nearPureNeel.mx3Advisor!.initSnippet, 'm = NeelSkyrmion(1, -1)');
    });

    it('emits deterministic warnings for subatomic core, near strip-out, antiparallel field, canted background, Ms=0, and Ku=0', () => {
        const subatomic = solveSkyrmionVariational({
            A: 15e-12,
            K_u: 1.3e6,
            M_s: 0.58e6,
            t: 0.4e-9,
            D_ind: 1.0e-3,
            D_bulk: 0.0,
            B_z: 0.5,
            polarity: -1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(subatomic, 'Subatomic');
        assert.equal(subatomic.status, 'single');
        assertRelOrAbs(subatomic.primary!.R_Sk * 1e9, 0.6141, 1e-3, 1e-4, 'Subatomic.R_Sk');
        assert.equal(subatomic.warnings.includes('SUBATOMIC_CORE_COLLAPSE_RISK'), true);

        const nearStrip = solveSkyrmionVariational({
            A: 60e-12,
            K_u: 0.13e6,
            M_s: 0.12e6,
            t: 24e-9,
            D_ind: 3.2e-3,
            D_bulk: 0.0,
            B_z: 0.0,
            polarity: 1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(nearStrip, 'NearStrip');
        assert.equal(nearStrip.status, 'single');
        assertRelOrAbs(nearStrip.primary!.R_Sk * 1e9, 83.357, 1e-3, 1e-3, 'NearStrip.R_Sk');
        assert.equal(nearStrip.warnings.includes('NEAR_STRIP_OUT_THRESHOLD'), true);

        const antiparallel = solveSkyrmionVariational({
            A: 15e-12,
            K_u: 1.3e6,
            M_s: 0.58e6,
            t: 0.4e-9,
            D_ind: 4.0e-3,
            D_bulk: 0.0,
            B_z: -0.001,
            polarity: -1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(antiparallel, 'Antiparallel');
        assert.equal(antiparallel.status, 'single');
        assertRelOrAbs(antiparallel.primary!.R_Sk * 1e9, 5.1114, 1e-3, 1e-4, 'Antiparallel.R_Sk');
        assert.equal(antiparallel.warnings.includes('METASTABLE_VS_STRIP_OUT'), true);

        const cantedBg = solveSkyrmionVariational({
            A: 0.1e-12,
            K_u: 16065.3,
            M_s: 211994.0,
            t: 50e-9,
            D_ind: 7.0e-5,
            D_bulk: 0.0,
            B_z: 0.05,
            polarity: -1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(cantedBg, 'CantedBg');
        assert.equal(cantedBg.warnings.includes('BACKGROUND_CANTING_UNSTABLE'), true);
        assert.equal(cantedBg.warnings.includes('LOW_Q_3D_DISTORTION'), true);

        const msZero = solveSkyrmionVariational({
            A: 15e-12,
            K_u: 1.3e6,
            M_s: 0.0,
            t: 1e-9,
            D_ind: 4.0e-3,
            D_bulk: 0.0,
            B_z: 0.05,
            polarity: -1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(msZero, 'MsZero');
        assert.equal(msZero.status, 'single');
        assertRelOrAbs(msZero.primary!.R_Sk * 1e9, 3.4566, 1e-3, 1e-4, 'MsZero.R_Sk');
        assert.equal(msZero.diagnostics!.Q, null);
        assert.equal(msZero.diagnostics!.l_ex, null);
        assert.equal(msZero.diagnostics!.tOverLex, null);
        assert.equal(msZero.besselCallCount, 0);
        assert.deepEqual(msZero.warnings, []);

        const kuZero = solveSkyrmionVariational({
            A: 8.78e-12,
            K_u: 0.0,
            M_s: 0.384e6,
            t: 20e-9,
            D_ind: 0.0,
            D_bulk: 1.58e-3,
            B_z: 0.6,
            polarity: -1,
            helicityMode: 'free',
        });
        assertNoNonFiniteAnywhere(kuZero, 'KuZero');
        assert.equal(kuZero.status, 'single');
        assertRelOrAbs(kuZero.primary!.R_Sk * 1e9, 15.2777, 1e-3, 1e-4, 'KuZero.R_Sk');
        assert.equal(kuZero.diagnostics!.Delta_0, null);
        assert.equal(kuZero.warnings.includes('LOW_Q_3D_DISTORTION'), true);
    });

    it('enforces invalid input guards, K_scale === 0 guard, RangeError boundaries, radial profile, and 5-smooth CuFFT helper', () => {
        const valid: SkyrmionInputSI = {
            A: 15e-12,
            K_u: 1.3e6,
            M_s: 0.58e6,
            t: 0.4e-9,
            D_ind: 4.0e-3,
            D_bulk: 0.0,
            B_z: 0.05,
            polarity: -1,
            helicityMode: 'neel',
        };

        const badInputs: SkyrmionInputSI[] = [
            { ...valid, A: 0.0 },
            { ...valid, A: -1e-12 },
            { ...valid, t: 0.0 },
            { ...valid, t: -1e-9 },
            { ...valid, M_s: -1.0 },
            { ...valid, K_u: NaN },
            { ...valid, B_z: Infinity },
            { ...valid, D_ind: -Infinity },
        ];
        for (const bad of badInputs) {
            const r = solveSkyrmionVariational(bad);
            assertNoNonFiniteAnywhere(r, 'InvalidInput');
            assert.equal(r.status, 'invalid');
            assert.deepEqual(r.warnings, ['INVALID_INPUT_PARAMETERS']);
            assert.equal(r.diagnostics, null);
            assert.equal(r.primary, null);
        }

        const noScale = solveSkyrmionVariational({
            A: 10e-12,
            K_u: 0.0,
            M_s: 0.0,
            t: 1e-9,
            D_ind: 0.0,
            D_bulk: 0.0,
            B_z: 1.0,
            polarity: -1,
            helicityMode: 'free',
        });
        assertNoNonFiniteAnywhere(noScale, 'NoConfiningScale');
        assert.equal(noScale.status, 'invalid');
        assert.deepEqual(noScale.warnings, ['NO_CONFINING_ENERGY_SCALE']);

        // evaluateSkyrmionEnergy RangeError guards
        assert.throws(() => evaluateSkyrmionEnergy({ ...valid, A: 0 }, 5e-9, 5e-9), RangeError);
        assert.throws(() => evaluateSkyrmionEnergy(valid, -1e-9, 5e-9), RangeError);
        assert.throws(() => evaluateSkyrmionEnergy(valid, 5e-9, 0.0), RangeError);
        assert.throws(() => evaluateSkyrmionEnergy(valid, NaN, 5e-9), RangeError);
        assert.throws(() => evaluateSkyrmionEnergy(valid, 5e-9, Infinity), RangeError);

        // sampleRadialProfile unit norm, boundary conditions, and RangeError guards
        for (const pol of [-1, 1] as const) {
            const prof = sampleRadialProfile(20e-9, 8e-9, 0.5 * Math.PI, pol, 120);
            assertNoNonFiniteAnywhere(prof, `RadialProfile(p=${pol})`);
            assert.equal(prof.length, 120);
            assert.equal(prof[0]!.r, 0.0);
            assert.equal(prof[0]!.mz, pol);
            assert.equal(prof[0]!.mRadial, 0.0);
            assert.equal(prof[0]!.mAzimuthal, 0.0);
            assert.equal(Math.abs(prof[prof.length - 1]!.mz - -pol) < 1e-4, true);
            for (const pt of prof) {
                const norm2 = pt.mz * pt.mz + pt.mRadial * pt.mRadial + pt.mAzimuthal * pt.mAzimuthal;
                assert.equal(Math.abs(norm2 - 1.0) < 1e-14, true);
            }
        }
        assert.throws(() => sampleRadialProfile(-1e-9, 5e-9, 0.0, -1), RangeError);
        assert.throws(() => sampleRadialProfile(1e-9, 0.0, 0.0, -1), RangeError);
        assert.throws(() => sampleRadialProfile(1e-9, 5e-9, NaN, -1), RangeError);

        // 5-smooth nextCufftSmooth helper verification
        assert.equal(nextCufftSmooth(1), 16);
        assert.equal(nextCufftSmooth(64), 64);
        assert.equal(nextCufftSmooth(165), 180);
        assert.equal(nextCufftSmooth(211), 216);
        assert.equal(nextCufftSmooth(335), 360);
        assert.equal(nextCufftSmooth(388), 400);
        assert.equal(nextCufftSmooth(421), 432);
        assert.equal(nextCufftSmooth(8796093022208000), 8796093022208000); // 2^46 * 5^3
        assert.throws(() => nextCufftSmooth(NaN), RangeError);
        assert.throws(() => nextCufftSmooth(1e308), RangeError);
        assert.throws(() => nextCufftSmooth(Number.MAX_SAFE_INTEGER), RangeError);

        // Spec Section 12.2 unprefixed type alias compile-time check & overflow boundary guards
        const statusAliasCheck: SolverStatus = 'invalid';
        const warnAliasCheck: WarningCode = 'INVALID_INPUT_PARAMETERS';
        assert.equal(statusAliasCheck, 'invalid');
        assert.equal(warnAliasCheck, 'INVALID_INPUT_PARAMETERS');

        for (const extremeInput of [
            { ...valid, t: 1e150, B_z: 0.0, M_s: 0.0 },
            { ...valid, A: 1e200, t: 1e200 },
            { ...valid, M_s: 1e200 },
        ]) {
            const extRes = solveSkyrmionVariational(extremeInput);
            assertNoNonFiniteAnywhere(extRes, 'ExtremeOverflowInput');
            assert.equal(extRes.status, 'invalid');
            assert.throws(() => evaluateSkyrmionEnergy(extremeInput, 10e-9, 5e-9), RangeError);
        }

        assert.throws(() => sampleRadialProfile(1.0e308, 1.0e308, 0.0, -1), RangeError);
        assert.throws(() => sampleRadialProfile(1.0, Number.MIN_VALUE, 0.0, -1, 6), RangeError);
        assert.throws(() => sampleRadialProfile(0.0, 2.0 * Number.MIN_VALUE, 0.0, -1, 160), RangeError);
        assert.throws(() => sampleRadialProfile(0.0, 1.0e-320, 0.0, -1, 100_000), RangeError);
        assert.throws(() => sampleRadialProfile(10e-9, 5e-9, 0.0, -1, 1e9), RangeError);
        assert.throws(() => sampleRadialProfile(10e-9, 5e-9, 0.0, -1, 1_000_001), RangeError);
        assert.throws(() => sampleRadialProfile(10e-9, 5e-9, 0.0, -1, 1_000_000.5), RangeError);
        assert.throws(() => sampleRadialProfile(10e-9, 5e-9, 0.0, -1, NaN), RangeError);
        assert.throws(() => sampleRadialProfile(10e-9, 5e-9, 0.0, -1, Infinity), RangeError);
        assert.throws(() => sampleRadialProfile(10e-9, 5e-9, 0.0, -1, -Infinity), RangeError);
        assert.throws(() => sampleRadialProfile(10e-9, 5e-9, 0.0, -1, -10), RangeError);
        assert.throws(() => sampleRadialProfile(10e-9, 5e-9, 0.0, -1, -0.5), RangeError);
        assert.throws(() => sampleRadialProfile(10e-9, 5e-9, 0.0, -1, 0), RangeError);
        assert.throws(() => sampleRadialProfile(10e-9, 5e-9, 0.0, -1, -0.0), RangeError);

        // Spec Section 5.4: N = max(2, floor(numPoints)) for valid finite positive numPoints <= MAX_RADIAL_PROFILE_POINTS
        const profClampFrac = sampleRadialProfile(10e-9, 5e-9, 0.0, -1, 0.5);
        assertNoNonFiniteAnywhere(profClampFrac, 'RadialProfileClamp0p5');
        assert.equal(profClampFrac.length, 2);
        assert.equal(profClampFrac[0]!.r, 0.0);
        assert.equal(profClampFrac[1]!.r > 0.0, true);

        const profClamp1 = sampleRadialProfile(10e-9, 5e-9, 0.0, -1, 1);
        assertNoNonFiniteAnywhere(profClamp1, 'RadialProfileClamp1');
        assert.equal(profClamp1.length, 2);
        assert.equal(profClamp1[0]!.r, 0.0);
        assert.equal(profClamp1[1]!.r > 0.0, true);

        const profFloat2 = sampleRadialProfile(10e-9, 5e-9, 0.0, -1, 2.5);
        assertNoNonFiniteAnywhere(profFloat2, 'RadialProfileFloat2p5');
        assert.equal(profFloat2.length, 2);
        assert.equal(profFloat2[0]!.r, 0.0);
        assert.equal(profFloat2[1]!.r, profClamp1[1]!.r);

        const profFloat5 = sampleRadialProfile(10e-9, 5e-9, 0.0, 1, 5.9);
        assertNoNonFiniteAnywhere(profFloat5, 'RadialProfileFloat5p9');
        assert.equal(profFloat5.length, 5);
        assert.equal(profFloat5[0]!.mz, 1.0);
        assert.equal(profFloat5[4]!.r, profClamp1[1]!.r);
        assert.throws(
            () =>
                evaluateSkyrmionEnergy(
                    { ...valid, M_s: 1.5e157, B_z: 0.0 },
                    10e-9,
                    5e-9,
                ),
            RangeError,
        );
        assert.throws(
            () => besselJ0J1Into(1.0, [0, 0] as unknown as Float64Array),
            RangeError,
        );
    });

    it('satisfies independent first-principles physics theorems: t -> 0 K_eff equivalence, thin-wall asymptotics, BP bound, and Stage 1 scale parity', () => {
        // 1. Ultrathin local-demag theorem: as t / R_Sk -> 0 at B_z = 0, full nonlocal Hankel demag
        // reduces analytically to local shape anisotropy K_eff = K_u - 0.5 * mu_0 * M_s^2 with M_s = 0.
        const A = 15e-12;
        const K_u = 1.3e6;
        const M_s = 0.58e6;
        const K_eff = K_u - 0.5 * MU_0 * M_s * M_s;
        const tUltraThin = 1e-13; // 0.0001 nm -> delta ~ 4e-5 -> N_parallel(q*delta) -> 0

        const nonlocalThin = solveSkyrmionVariational({
            A,
            K_u,
            M_s,
            t: tUltraThin,
            D_ind: 3.5e-3,
            D_bulk: 0.0,
            B_z: 0.0,
            polarity: -1,
            helicityMode: 'free',
        });
        const localKeff = solveSkyrmionVariational({
            A,
            K_u: K_eff,
            M_s: 0.0,
            t: tUltraThin,
            D_ind: 3.5e-3,
            D_bulk: 0.0,
            B_z: 0.0,
            polarity: -1,
            helicityMode: 'free',
        });
        assertNoNonFiniteAnywhere(nonlocalThin, 'UltrathinNonlocal');
        assertNoNonFiniteAnywhere(localKeff, 'UltrathinLocalKeff');
        assert.equal(nonlocalThin.status, 'single');
        assert.equal(localKeff.status, 'single');
        assertRelOrAbs(nonlocalThin.primary!.R_Sk, localKeff.primary!.R_Sk, 2e-4, 1e-15, 't->0 R_Sk');
        assertRelOrAbs(nonlocalThin.primary!.w, localKeff.primary!.w, 2e-4, 1e-15, 't->0 w');
        assertRelOrAbs(
            nonlocalThin.primary!.energy.totalDimless,
            localKeff.primary!.energy.totalDimless,
            2e-4,
            1e-6,
            't->0 E_iso',
        );
        // Belavin-Polyakov topological exchange bound: E_ex / (t * A) > 8 * pi strictly
        assert.equal(nonlocalThin.primary!.energy.exchange > 8.0 * Math.PI, true);
        const ebAlias: EnergyBreakdown = nonlocalThin.primary!.energy;
        const advAlias: Mx3Advisor = nonlocalThin.primary!.mx3Advisor;
        assert.equal(ebAlias.exchange > 8.0 * Math.PI, true);
        assert.equal(advAlias.nz, 1);

        // 2. Closed-form thin-wall (c / w = 40, M_s = 0) analytical integrals:
        // E_ex ~ 8*pi*(c/w), E_dmi ~ -2*pi^2*|d_ind|*c_dim, E_anis ~ 2*pi*kappa*c_dim*w_dim, E_zee ~ 2*pi*h*c_dim^2
        const pureLocalInput: SkyrmionInputSI = {
            A: 10e-12,
            K_u: 0.5e6,
            M_s: 0.0,
            t: 1e-9,
            D_ind: 1.0e-3,
            D_bulk: 0.0,
            B_z: 0.0,
            polarity: -1,
            helicityMode: 'neel',
        };
        const diag = solveSkyrmionVariational(pureLocalInput).diagnostics!;
        const wDim = 1.0;
        const cDim = 40.0;
        const evThinWall = evaluateSkyrmionEnergy(
            pureLocalInput,
            cDim * diag.l_scale,
            wDim * diag.l_scale,
            { tier: 'exact' },
        );
        assertRelOrAbs(evThinWall.energy.exchange, 8.0 * Math.PI * (cDim / wDim), 1e-3, 1e-6, 'thin-wall E_ex');
        assertRelOrAbs(
            evThinWall.energy.dmi,
            -2.0 * Math.PI * Math.PI * Math.abs(diag.d_ind) * cDim,
            1e-3,
            1e-6,
            'thin-wall E_dmi',
        );
        assertRelOrAbs(
            evThinWall.energy.anisotropy,
            2.0 * Math.PI * diag.kappa * cDim * wDim,
            1e-3,
            1e-6,
            'thin-wall E_anis',
        );

        // 3. Cross-module Stage 1 computeCoreStatics agreement on all shared characteristic lengths
        const stage1 = computeCoreStatics({
            M_s,
            A_ex: A,
            K_u1: K_u,
            D_ind: 3.5e-3,
            D_bulk: 0.0,
            demagMode: 'thin-film',
            t: tUltraThin,
        });
        const d2 = nonlocalThin.diagnostics!;
        assertRelOrAbs(d2.l_ex!, stage1.l_ex.value!, 1e-14, 1e-24, 'Stage1 vs Stage2 l_ex');
        assertRelOrAbs(d2.Delta_0!, stage1.Delta_0.value!, 1e-14, 1e-24, 'Stage1 vs Stage2 Delta_0');
        assertRelOrAbs(d2.Delta_eff!, stage1.Delta_eff.value!, 1e-14, 1e-24, 'Stage1 vs Stage2 Delta_eff');
        assertRelOrAbs(d2.L_D!, stage1.L_D.value!, 1e-14, 1e-24, 'Stage1 vs Stage2 L_D');
        assertRelOrAbs(d2.xi_DMI!, stage1.xi_DMI.value!, 1e-14, 1e-24, 'Stage1 vs Stage2 xi_DMI');
        assertRelOrAbs(d2.Q!, stage1.Q.value!, 1e-14, 1e-24, 'Stage1 vs Stage2 Q');
        assertRelOrAbs(d2.D_c_1d!, stage1.D_c.value!, 1e-14, 1e-24, 'Stage1 vs Stage2 D_c');
        assertRelOrAbs(d2.kappa_rohart!, stage1.kappa.value!, 1e-14, 1e-24, 'Stage1 vs Stage2 kappa');
    });

    it('prevents extreme-float64 diagnostic Infinity leaks, 1e30 penalty sentinel leaks in evaluateSkyrmionEnergy, and pi*a overflow in bessel.ts', () => {
        // 1. besselJ0 / besselJ1 / besselJ0J1Into at x = 1e308 (> Number.MAX_VALUE / Math.PI)
        const xHuge = 1.0e308;
        const j0Huge = besselJ0(xHuge);
        const j1Huge = besselJ1(xHuge);
        const pairHuge = new Float64Array(2);
        besselJ0J1Into(xHuge, pairHuge);
        assert.equal(Number.isFinite(j0Huge), true);
        assert.equal(Number.isFinite(j1Huge), true);
        assert.equal(pairHuge[0], j0Huge);
        assert.equal(pairHuge[1], j1Huge);
        // Amplitude envelope sqrt(J0^2 + J1^2) ~ sqrt(2 / (pi * x)) ~ 7.9788e-155 (must NOT collapse to 0)
        const ampHuge = Math.hypot(j0Huge, j1Huge);
        assertRelOrAbs(
            ampHuge,
            Math.sqrt(2.0 / Math.PI) / Math.sqrt(xHuge),
            1e-12,
            0.0,
            'Hankel envelope at 1e308',
        );

        // 2. evaluateSkyrmionEnergy MUST throw RangeError when internal c^2 overflows (never leak 1e30 penalty)
        const case1Input: SkyrmionInputSI = {
            A: 15e-12,
            K_u: 1.3e6,
            M_s: 0.58e6,
            t: 0.4e-9,
            D_ind: 4.0e-3,
            D_bulk: 0.0,
            B_z: 0.05,
            polarity: -1,
            helicityMode: 'neel',
        };
        assert.throws(() => evaluateSkyrmionEnergy(case1Input, 1e160, 1e-8), RangeError);

        // 3. Extreme finite A = 1e308 / M_s = 1e156 must NOT overflow 2*A to l_ex === Infinity
        const highADip = solveSkyrmionVariational({
            A: 1.0e308,
            K_u: 0.0,
            M_s: 1.0e156,
            t: 1.0e-305,
            D_ind: 0.0,
            D_bulk: 0.0,
            B_z: 0.0,
            polarity: -1,
            helicityMode: 'bloch',
        });
        assertNoNonFiniteAnywhere(highADip, 'HighADipolar');
        assert.notEqual(highADip.diagnostics, null);
        assertRelOrAbs(
            highADip.diagnostics!.l_ex!,
            Math.SQRT2 * (1.0e154 / (Math.sqrt(MU_0) * 1.0e156)),
            1e-14,
            0.0,
            'high-A l_ex',
        );

        // 4. Extreme finite A = 2e307, D_ind = 1e307 (+ subnormal K_u) preserves L_D = 8*pi and nullifies unrepresentable Delta_0 without Infinity
        const highADmi = solveSkyrmionVariational({
            A: 2.0e307,
            K_u: Number.MIN_VALUE,
            M_s: 0.0,
            t: 1.0e-307,
            D_ind: 1.0e307,
            D_bulk: 0.0,
            B_z: 0.0,
            polarity: -1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(highADmi, 'HighADmi');
        assert.notEqual(highADmi.diagnostics, null);
        assertRelOrAbs(highADmi.diagnostics!.L_D!, 8.0 * Math.PI, 1e-14, 0.0, 'high-A L_D');
        assertRelOrAbs(highADmi.diagnostics!.xi_DMI!, 4.0, 1e-14, 0.0, 'high-A xi_DMI');
        assert.equal(highADmi.diagnostics!.Delta_0, null);
    });

    it('guards totalKBT300 overflow, extreme l_scale landscape/advisor/profile overflows, and large-rMax radial sampling', () => {
        // 1a. Reproducer with D_ind = 3e115 (strip-out) and D_ind = 1.1e115 (converged minimum where totalKBT300 overflows while totalJ & scaleJ / K_B_T300 are finite)
        const kbtStripFinite = solveSkyrmionVariational({
            A: 1.0e200,
            K_u: 1.0e30,
            M_s: 0.0,
            t: 5.0e86,
            D_ind: 3.0e115,
            D_bulk: 0.0,
            B_z: 0.0,
            polarity: -1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(kbtStripFinite, 'TotalKbtStripOut');

        const kbtMinOverflow = solveSkyrmionVariational({
            A: 1.0e200,
            K_u: 1.0e30,
            M_s: 0.0,
            t: 7.0e86,
            D_ind: 1.1e115,
            D_bulk: 0.0,
            B_z: 0.0,
            polarity: -1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(kbtMinOverflow, 'TotalKbtMinOverflow');
        assert.equal(kbtMinOverflow.status, 'invalid');
        assert.deepEqual(kbtMinOverflow.warnings, ['INVALID_INPUT_PARAMETERS']);

        // 1b. Dimensionally-scaled Golden Case 3 (lambda_L = 1e8, lambda_E = 4.273437e280):
        // Both minima remain finite in k_B*300K (~1.44e308 & ~1.56e308), while barrier peak (~2.01e308) overflows inside computeBarrier!
        const lambdaL = 1.0e8;
        const lambdaE = 4.273437e280;
        const sqrtLambdaE = Math.sqrt(lambdaE);
        const bistableBarrierKbtOverflow = solveSkyrmionVariational({
            A: lambdaE * lambdaL * lambdaL * 14.0e-12,
            K_u: lambdaE * 0.4e6,
            M_s: sqrtLambdaE * 0.37e6,
            t: lambdaL * 45.0e-9,
            D_ind: lambdaE * lambdaL * 1.65e-3,
            D_bulk: 0.0,
            B_z: sqrtLambdaE * 0.046984631,
            polarity: -1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(bistableBarrierKbtOverflow, 'BistableBarrierKbtOverflow');
        assert.equal(bistableBarrierKbtOverflow.status, 'invalid');
        assert.deepEqual(bistableBarrierKbtOverflow.warnings, ['INVALID_INPUT_PARAMETERS']);

        // 2. Extreme l_scale (~4.5e307..8.4e307) with subnormal positive delta = t / l_scale must never leak Infinity or throw RangeError
        for (const aExtreme of [1.0e292, 3.5e292]) {
            const hugeLScale = solveSkyrmionVariational({
                A: aExtreme,
                K_u: Number.MIN_VALUE,
                M_s: 0.0,
                t: 1.0e-6,
                D_ind: 3.0e-16,
                D_bulk: 0.0,
                B_z: 0.0,
                polarity: -1,
                helicityMode: 'neel',
            });
            assertNoNonFiniteAnywhere(hugeLScale, `HugeLScale(A=${aExtreme})`);
            assert.equal(hugeLScale.status, 'invalid');
            assert.deepEqual(hugeLScale.warnings, ['INVALID_INPUT_PARAMETERS']);
        }

        // 3. Tiny scaleJ where E_tot * scaleJ is subnormal (< DBL_MIN_NORMAL) preserves full precision in totalKBT300
        const tinyScaleRes = solveSkyrmionVariational({
            A: 1.5e-154,
            K_u: 1.3e-136,
            M_s: 0.0,
            t: 1.0e-155,
            D_ind: 4.0e-145,
            D_bulk: 0.0,
            B_z: 0.0,
            polarity: -1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(tinyScaleRes, 'TinyScaleSubnormalJ');
        if (tinyScaleRes.primary !== null) {
            assert.equal(tinyScaleRes.primary.energy.totalKBT300 > 0, true);
        }

        // 4. sampleRadialProfile with finite rMax = 6.5e306 where naive (rMax * k) / (N - 1) overflows at k >= 28
        const hugeProf = sampleRadialProfile(1.0e306, 1.0e306, 0.25 * Math.PI, -1, 160);
        assertNoNonFiniteAnywhere(hugeProf, 'HugeFiniteRadialProfile');
        assert.equal(hugeProf.length, 160);
        assert.equal(hugeProf[0]!.r, 0.0);
        assert.equal(hugeProf[159]!.r > 1.0e306, true);
        for (const sample of hugeProf) {
            const n2 =
                sample.mz * sample.mz +
                sample.mRadial * sample.mRadial +
                sample.mAzimuthal * sample.mAzimuthal;
            assert.equal(Math.abs(n2 - 1.0) < 1e-14, true);
        }

        // 5. Reduced DMI intermediate product underflow (D_ind * l_scale < DBL_MIN_NORMAL or === 0)
        // must preserve true d_ind = (D_ind / A) * l_scale, negative DMI energy, and inward Neel chirality (gamma_h = pi)
        const tinyDmiProdInput: SkyrmionInputSI = {
            A: 1.0e-320,
            K_u: 1.0e-300,
            M_s: 0.0,
            t: 50.0,
            D_ind: -1.0e-314,
            D_bulk: 0.0,
            B_z: 0.0,
            polarity: -1,
            helicityMode: 'neel',
        };
        const evTinyDmi = evaluateSkyrmionEnergy(tinyDmiProdInput, 1.0e-10, 1.0e-10);
        assertNoNonFiniteAnywhere(evTinyDmi, 'TinyDmiProdEval');
        assert.equal(evTinyDmi.isDegenerateHelicity, false);
        assertRelOrAbs(evTinyDmi.gamma_h, Math.PI, 1e-14, 0.0, 'inward Neel gamma_h = pi');
        assert.equal(evTinyDmi.energy.dmi < -1.0e-3, true);

        const normalSubnormalDmiRes = solveSkyrmionVariational({
            A: 3.0e-308,
            K_u: 3.0e-288,
            M_s: 0.0,
            t: 50.0,
            D_ind: -3.0e-306,
            D_bulk: 0.0,
            B_z: 0.0,
            polarity: -1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(normalSubnormalDmiRes, 'AllNormalSubnormalDmiProd');
        assertRelOrAbs(
            normalSubnormalDmiRes.diagnostics!.d_ind,
            -1.0e-8,
            1e-14,
            0.0,
            'full 53-bit d_ind precision without D_ind * l_scale subnormal loss',
        );

        // 6. computeConfiningScales must not overflow intermediate (dMag / A) when true K_scale = dMag^2 / A <= MAX_VALUE
        const finiteKscaleHugeQuotient = solveSkyrmionVariational({
            A: 1.0e-310,
            K_u: 0.0,
            M_s: 0.0,
            t: 1.0e10,
            D_ind: 1.0e-1,
            D_bulk: 0.0,
            B_z: 0.0,
            polarity: -1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(finiteKscaleHugeQuotient, 'FiniteKscaleHugeQuotient');
        assert.equal(finiteKscaleHugeQuotient.status, 'invalid');
        assert.deepEqual(finiteKscaleHugeQuotient.warnings, ['INVALID_INPUT_PARAMETERS']);

        // 7. Representable l_ex, tOverLex, and Q when M_s > 0 is small enough that mu_0 * M_s^2 underflows to 0
        const tinyPositiveMs = solveSkyrmionVariational({
            A: 15e-12,
            K_u: 1.0e-300,
            M_s: 1.0e-170,
            t: 1.0e-9,
            D_ind: 4.0e-3,
            D_bulk: 0.0,
            B_z: 0.05,
            polarity: -1,
            helicityMode: 'neel',
        });
        assertNoNonFiniteAnywhere(tinyPositiveMs, 'TinyPositiveMsScales');
        assert.notEqual(tinyPositiveMs.diagnostics, null);
        assertRelOrAbs(
            tinyPositiveMs.diagnostics!.l_ex!,
            Math.sqrt(30e-12 / MU_0) / 1.0e-170,
            1e-14,
            0.0,
            'tiny M_s > 0 finite l_ex',
        );
        assertRelOrAbs(
            tinyPositiveMs.diagnostics!.tOverLex!,
            1.0e-9 / (Math.sqrt(30e-12 / MU_0) / 1.0e-170),
            1e-14,
            0.0,
            'tiny M_s > 0 finite tOverLex',
        );
        assertRelOrAbs(
            tinyPositiveMs.diagnostics!.Q!,
            (2.0 / MU_0) * 1.0e40,
            1e-14,
            0.0,
            'tiny M_s > 0 finite Q',
        );
    });

    it('verifies Stage 5-R3 stepped-Hankel dot-product accuracy (< 1e-13) and Pt/Fe3GaTe2 300 K (Huang 2026) B_z = 50 mT thick-film optimization parity', () => {
        // 1. Direct numerical parity of accumulateHankelJ0J1Pos and accumulateHankelSteppedJ0J1Pos against point-by-point besselJ0J1Into
        const nR = 64;
        const rBuf = new Float64Array(nR);
        const invRBuf = new Float64Array(nR);
        const w0Buf = new Float64Array(nR);
        const w1Buf = new Float64Array(nR);
        const w0Asym = new Float64Array(nR);
        const w1Asym = new Float64Array(nR);
        const cpCur = new Float64Array(nR);
        const cmCur = new Float64Array(nR);
        const cStep = new Float64Array(nR);
        const sStep = new Float64Array(nR);

        for (let j = 0; j < nR; j++) {
            const r = 0.2 + j * 1.35;
            rBuf[j] = r;
            invRBuf[j] = 1.0 / r;
            w0Buf[j] = Math.exp(-0.04 * j) * (j % 2 === 0 ? 1.2 : -0.7);
            w1Buf[j] = Math.exp(-0.03 * j) * 0.9;
            const invSqrtR = Math.sqrt(invRBuf[j]!);
            w0Asym[j] = w0Buf[j]! * invSqrtR;
            w1Asym[j] = w1Buf[j]! * invSqrtR;
        }

        const q0 = 0.35;
        const chunk = 0.42;
        for (let j = 0; j < nR; j++) {
            const x0 = q0 * rBuf[j]!;
            const cx = Math.cos(x0);
            const sx = Math.sin(x0);
            cpCur[j] = cx + sx;
            cmCur[j] = sx - cx;
            const dPhi = chunk * rBuf[j]!;
            cStep[j] = Math.cos(dPhi);
            sStep[j] = Math.sin(dPhi);
        }

        const refPair = new Float64Array(2);
        const fastPair = new Float64Array(2);
        const steppedPair = new Float64Array(2);

        for (let m = 0; m < 16; m++) {
            const qi = q0 + m * chunk;
            let ref0 = 0.0;
            let ref1 = 0.0;
            for (let j = 0; j < nR; j++) {
                besselJ0J1Into(qi * rBuf[j]!, refPair);
                ref0 += refPair[0]! * w0Buf[j]!;
                ref1 += refPair[1]! * w1Buf[j]!;
            }
            accumulateHankelJ0J1Pos(
                qi,
                nR,
                rBuf,
                invRBuf,
                w0Buf,
                w0Asym,
                w1Buf,
                w1Asym,
                fastPair,
            );
            const fast0Only = accumulateHankelJ0Pos(qi, nR, rBuf, invRBuf, w0Buf, w0Asym);
            accumulateHankelSteppedJ0J1Pos(
                qi,
                nR,
                rBuf,
                invRBuf,
                w0Buf,
                w0Asym,
                w1Buf,
                w1Asym,
                cpCur,
                cmCur,
                cStep,
                sStep,
                m < 15,
                steppedPair,
            );
            assert.equal(Math.abs(fastPair[0]! - ref0) < 1e-13, true, `fast J0 sum at m=${m}`);
            assert.equal(Math.abs(fastPair[1]! - ref1) < 1e-13, true, `fast J1 sum at m=${m}`);
            assert.equal(Math.abs(fast0Only - ref0) < 1e-13, true, `fast J0-only at m=${m}`);
            assert.equal(
                Math.abs(steppedPair[0]! - ref0) < 1e-13,
                true,
                `stepped J0 sum at m=${m}`,
            );
            assert.equal(
                Math.abs(steppedPair[1]! - ref1) < 1e-13,
                true,
                `stepped J1 sum at m=${m}`,
            );
        }

        // Also check J0-only stepped accumulator at anchor
        for (let j = 0; j < nR; j++) {
            const x0 = q0 * rBuf[j]!;
            cpCur[j] = Math.cos(x0) + Math.sin(x0);
            cmCur[j] = Math.sin(x0) - Math.cos(x0);
        }
        const stepped0 = accumulateHankelSteppedJ0Pos(
            q0,
            nR,
            rBuf,
            invRBuf,
            w0Buf,
            w0Asym,
            cpCur,
            cmCur,
            cStep,
            sStep,
            false,
        );
        const direct0 = accumulateHankelJ0Pos(q0, nR, rBuf, invRBuf, w0Buf, w0Asym);
        assert.equal(Math.abs(stepped0 - direct0) < 1e-14, true);

        // 2. Pt/Fe3GaTe2 300 K (Huang et al. 2026, t = 60 nm) at B_z = 50 mT thick-film golden parity & Parseval < 1e-10
        const huangInput: SkyrmionInputSI = {
            A: 7.5e-12,
            K_u: 200_000,
            M_s: 376_000,
            t: 60e-9,
            D_ind: 1.07e-3,
            D_bulk: 0.0,
            B_z: 0.05,
            polarity: -1,
            helicityMode: 'neel',
        };
        const resNeel = solveSkyrmionVariational(huangInput);
        const resFree = solveSkyrmionVariational({ ...huangInput, helicityMode: 'free' });
        for (const [tag, res] of [
            ['Huang2026-Neel', resNeel],
            ['Huang2026-Free', resFree],
        ] as const) {
            assertNoNonFiniteAnywhere(res, tag);
            assert.equal(res.status, 'single');
            assert.notEqual(res.primary, null);
            assertRelOrAbs(res.primary!.R_Sk * 1e9, 332.472304, 1e-5, 1e-6, `${tag}.R_Sk`);
            assertRelOrAbs(res.primary!.w * 1e9, 11.771459, 1e-5, 1e-6, `${tag}.w`);
            assertRelOrAbs(
                res.primary!.energy.totalDimless,
                -800.586674,
                1e-6,
                1e-6,
                `${tag}.E_tot`,
            );
            assert.equal(res.primary!.parsevalErrorF0 < 1e-10, true);
            assert.equal(res.primary!.parsevalErrorF1 < 1e-10, true);
        }

        // 3. Adversarial 1-ULP wavevector segment-order threshold sweep across exact & scan tiers:
        //    verifies uniform wavevector chunks never assign mixed Gauss-Legendre orders across segments.
        for (const tier of ['exact', 'scan'] as const) {
            const qMult = tier === 'scan' ? 14 : 22;
            for (const np of [0.7, 1.0, 2.0, 2.5, 3.5]) {
                const rwBase = ((4 * np + 1) * Math.PI) / qMult;
                for (let k = -16; k <= 16; k++) {
                    const rw = rwBase * (1 + k * 2e-16);
                    const w_m = 10e-9;
                    const sh = Math.sinh(2 * rw);
                    if (sh < 1) continue;
                    const c_m = 0.5 * w_m * Math.acosh(sh);
                    const ev = evaluateSkyrmionEnergy(huangInput, c_m, w_m, {
                        tier,
                        checkParseval: true,
                    });
                    assertNoNonFiniteAnywhere(ev, `ULPBoundary-${tier}-np${np}-k${k}`);
                    if (tier === 'exact') {
                        assert.equal(
                            ev.parsevalErrorF0 < 1e-10,
                            true,
                            `Parseval F0 exceeded 1e-10 at np=${np}, k=${k}: ${ev.parsevalErrorF0}`,
                        );
                        assert.equal(
                            ev.parsevalErrorF1 < 1e-10,
                            true,
                            `Parseval F1 exceeded 1e-10 at np=${np}, k=${k}: ${ev.parsevalErrorF1}`,
                        );
                    }
                }
            }
        }
    });
});
