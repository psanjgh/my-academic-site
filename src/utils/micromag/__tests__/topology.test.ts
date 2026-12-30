import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
    MAX_LTEM_TILT_DEG,
    analyzeTopologicalTexture,
    buildTopologyMx3Hint,
    classifyLtemFresnelVisibility,
    classifySpinTextureKind,
    classifyTiltedLtemFresnelVisibility,
    computeAnalyticalTopologicalCharge,
    computeBergLuscherSolidAngle,
    computeBergLuscherTopologicalCharge,
    computeTiltedFresnelPhaseGradientGrid,
    evaluateTopologicalSpinTexture,
    sampleSpinTextureGrid,
    type SpinTextureSampledGrid,
    type SpinVector3D,
    type TiltedFresnelLtemOptions,
    type TopologyAnsatzInput,
} from '../topology.ts';

/**
 * Recursively inspects any value (including Float64Array) and asserts that zero
 * numeric entries are NaN, +Infinity, -Infinity, or negative zero (-0).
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
    if (value instanceof Float64Array) {
        for (let i = 0; i < value.length; i++) {
            assertNoNonFiniteAnywhere(value[i], `${path}[${i}]`);
        }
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

describe('Topological Spin Texture Math Kernel (topology.ts)', () => {
    describe('1. Exact Analytical Topological Charge Q & Unified Polar Ansatz', () => {
        it('evaluates exact Q = p * m across standard Skyrmions, Antiskyrmions, and Higher-Order Skyrmions', () => {
            const cases: Array<{
                p: 1 | -1;
                m: number;
                gamma: number;
                expectedQ: number;
                expectedKind: string;
            }> = [
                { p: 1, m: 1, gamma: 0, expectedQ: 1, expectedKind: 'skyrmion' },
                { p: -1, m: 1, gamma: Math.PI, expectedQ: -1, expectedKind: 'skyrmion' },
                { p: 1, m: 1, gamma: 0.5 * Math.PI, expectedQ: 1, expectedKind: 'skyrmion' },
                { p: -1, m: 1, gamma: -0.5 * Math.PI, expectedQ: -1, expectedKind: 'skyrmion' },
                { p: 1, m: -1, gamma: 0.37, expectedQ: -1, expectedKind: 'antiskyrmion' },
                { p: -1, m: -1, gamma: -1.1, expectedQ: 1, expectedKind: 'antiskyrmion' },
                { p: 1, m: 2, gamma: 0, expectedQ: 2, expectedKind: 'higher-order-skyrmion' },
                { p: -1, m: 2, gamma: 0, expectedQ: -2, expectedKind: 'higher-order-skyrmion' },
                { p: 1, m: -2, gamma: 0.4, expectedQ: -2, expectedKind: 'higher-order-skyrmion' },
                { p: 1, m: 3, gamma: 0, expectedQ: 3, expectedKind: 'higher-order-skyrmion' },
                { p: -1, m: -3, gamma: 0, expectedQ: 3, expectedKind: 'higher-order-skyrmion' },
                { p: 1, m: 0, gamma: 0, expectedQ: 0, expectedKind: 'trivial-radial-texture' },
            ];

            for (const tc of cases) {
                const ansatz: TopologyAnsatzInput = {
                    polarity: tc.p,
                    vorticity: tc.m,
                    helicityRad: tc.gamma,
                    characteristicRadius: 20e-9,
                };
                const res = computeAnalyticalTopologicalCharge(ansatz);
                assertNoNonFiniteAnywhere(res);
                assert.equal(res.valid, true);
                assert.equal(res.textureKind, tc.expectedKind);
                assert.equal(res.Q.status, 'ok');
                assert.equal(res.Q.value, tc.expectedQ);
                assert.equal(classifySpinTextureKind(ansatz), tc.expectedKind);
            }
        });

        it('evaluates exact Q = 0 for 2*pi Skyrmionium (k = 2) and Q = p * m for 3*pi Target Skyrmion (k = 3)', () => {
            for (const p of [1, -1] as const) {
                const skyrmionium = computeAnalyticalTopologicalCharge({
                    polarity: p,
                    vorticity: 1,
                    helicityRad: 0.5 * Math.PI,
                    characteristicRadius: 25e-9,
                    windingMode: 'multi-pi',
                    radialWindingK: 2,
                });
                assertNoNonFiniteAnywhere(skyrmionium);
                assert.equal(skyrmionium.valid, true);
                assert.equal(skyrmionium.textureKind, 'skyrmionium');
                assert.equal(skyrmionium.Q.value, 0);
                assert.equal(skyrmionium.cosTheta0.value, p);
                assert.equal(skyrmionium.cosThetaOuter.value, p);

                const target3Pi = computeAnalyticalTopologicalCharge({
                    polarity: p,
                    vorticity: 1,
                    helicityRad: 0,
                    characteristicRadius: 25e-9,
                    windingMode: 'multi-pi',
                    radialWindingK: 3,
                });
                assertNoNonFiniteAnywhere(target3Pi);
                assert.equal(target3Pi.valid, true);
                assert.equal(target3Pi.textureKind, 'target-skyrmion');
                assert.equal(target3Pi.Q.value, p);
                assert.equal(target3Pi.cosTheta0.value, p);
                assert.equal(target3Pi.cosThetaOuter.value, -p);
            }
        });

        it('evaluates exact half-integer Q = 0.5 * p * m (|Q| = 0.5) for Merons and Antimerons', () => {
            const meronConfigs: Array<{ p: 1 | -1; m: 1 | -1; expectedQ: number; kind: string }> = [
                { p: 1, m: 1, expectedQ: 0.5, kind: 'meron' },
                { p: -1, m: 1, expectedQ: -0.5, kind: 'meron' },
                { p: 1, m: -1, expectedQ: -0.5, kind: 'antimeron' },
                { p: -1, m: -1, expectedQ: 0.5, kind: 'antimeron' },
            ];

            for (const cfg of meronConfigs) {
                const ansatz: TopologyAnsatzInput = {
                    polarity: cfg.p,
                    vorticity: cfg.m,
                    helicityRad: 0.5 * Math.PI,
                    characteristicRadius: 20e-9,
                    windingMode: 'meron',
                };
                const res = computeAnalyticalTopologicalCharge(ansatz);
                assertNoNonFiniteAnywhere(res);
                assert.equal(res.valid, true);
                assert.equal(res.textureKind, cfg.kind);
                assert.equal(res.Q.value, cfg.expectedQ);
                assert.equal(Math.abs(res.Q.value!), 0.5);

                // Verify m_z(0) = p at core and exact equatorial vortex/antivortex m_z = 0 at rho >= R_outer:
                const corePt = evaluateTopologicalSpinTexture(ansatz, 0, 0)!;
                const edgePt = evaluateTopologicalSpinTexture(ansatz, 45e-9, 0)!;
                assertNoNonFiniteAnywhere(corePt);
                assertNoNonFiniteAnywhere(edgePt);
                assert.equal(corePt.spin[2], cfg.p);
                assert.equal(edgePt.spin[2], 0);
                assert.ok(Math.abs(Math.hypot(edgePt.spin[0], edgePt.spin[1], edgePt.spin[2]) - 1) < 1e-15);
            }
        });

        it('preserves |m| = 1 and exact SO(3) topological charge Q (|Q| = 1) for in-plane Bimerons', () => {
            for (const p of [1, -1] as const) {
                for (const m of [1, -1] as const) {
                    for (const psiIp of [0, Math.PI / 3, -0.5 * Math.PI]) {
                        const ansatz: TopologyAnsatzInput = {
                            polarity: p,
                            vorticity: m,
                            helicityRad: 0,
                            characteristicRadius: 20e-9,
                            inPlaneRotation: true,
                            inPlaneAzimuthRad: psiIp,
                        };
                        const res = computeAnalyticalTopologicalCharge(ansatz);
                        assertNoNonFiniteAnywhere(res);
                        assert.equal(res.valid, true);
                        assert.equal(res.textureKind, 'bimeron');
                        assert.equal(res.Q.value, p * m);

                        // Outer background is strictly in-plane (m_z === 0) along -p * (cos(psiIp), sin(psiIp)):
                        const bgPt = evaluateTopologicalSpinTexture(ansatz, 50e-9, 0)!;
                        assertNoNonFiniteAnywhere(bgPt);
                        assert.equal(bgPt.spin[2], 0);
                        assert.ok(Math.abs(Math.hypot(bgPt.spin[0], bgPt.spin[1], bgPt.spin[2]) - 1) < 1e-15);
                        assert.ok(Math.abs(bgPt.spin[0] - -p * Math.cos(psiIp)) < 1e-14);
                        assert.ok(Math.abs(bgPt.spin[1] - -p * Math.sin(psiIp)) < 1e-14);

                        // Paired opposite OOP meron/antimeron poles at rho = R_tex along x = +-R_tex (where Theta = pi/2):
                        const plusCore = evaluateTopologicalSpinTexture(ansatz, 20e-9, 0)!;
                        const minusCore = evaluateTopologicalSpinTexture(ansatz, -20e-9, 0)!;
                        assertNoNonFiniteAnywhere(plusCore);
                        assertNoNonFiniteAnywhere(minusCore);
                        assert.equal(plusCore.spin[2], -1);
                        assert.equal(minusCore.spin[2], 1);
                    }
                }
            }
        });
    });

    describe('2. Discrete Berg-Luscher Q_BL Monotone Convergence & Coarse-Grid Degradation', () => {
        it('converges monotonically Q_BL -> Q across Nx = Ny = 16 -> 32 -> 64 -> 128 (< 1e-3 on fine grids)', () => {
            const L = 100e-9;
            // Inscribed-disk configuration (R_outer = L/2 = 50 nm, R_tex = 25 nm) exercises smooth
            // cell-center boundary convergence across 16 -> 32 -> 64 -> 128 for every texture class:
            const benchmarkTextures: Array<{ label: string; ansatz: TopologyAnsatzInput; expectedQ: number }> = [
                {
                    label: 'Neel Skyrmion (Q = +1)',
                    ansatz: {
                        polarity: 1,
                        vorticity: 1,
                        helicityRad: 0,
                        characteristicRadius: 25e-9,
                        outerRadius: 50e-9,
                    },
                    expectedQ: 1,
                },
                {
                    label: 'Antiskyrmion (Q = +1)',
                    ansatz: {
                        polarity: -1,
                        vorticity: -1,
                        helicityRad: 0.25 * Math.PI,
                        characteristicRadius: 25e-9,
                        outerRadius: 50e-9,
                    },
                    expectedQ: 1,
                },
                {
                    label: 'Meron (Q = +0.5)',
                    ansatz: {
                        polarity: 1,
                        vorticity: 1,
                        helicityRad: 0.5 * Math.PI,
                        characteristicRadius: 25e-9,
                        outerRadius: 50e-9,
                        windingMode: 'meron',
                    },
                    expectedQ: 0.5,
                },
                {
                    label: 'Antimeron (Q = -0.5)',
                    ansatz: {
                        polarity: 1,
                        vorticity: -1,
                        helicityRad: 0,
                        characteristicRadius: 25e-9,
                        outerRadius: 50e-9,
                        windingMode: 'meron',
                    },
                    expectedQ: -0.5,
                },
                {
                    label: 'In-Plane Bimeron (Q = -1)',
                    ansatz: {
                        polarity: -1,
                        vorticity: 1,
                        helicityRad: 0.5 * Math.PI,
                        characteristicRadius: 25e-9,
                        outerRadius: 50e-9,
                        inPlaneRotation: true,
                        inPlaneAzimuthRad: 0.2,
                    },
                    expectedQ: -1,
                },
                {
                    label: 'Higher-Order Skyrmion m=2 (Q = +2)',
                    ansatz: {
                        polarity: 1,
                        vorticity: 2,
                        helicityRad: 0,
                        characteristicRadius: 25e-9,
                        outerRadius: 50e-9,
                    },
                    expectedQ: 2,
                },
                {
                    label: 'Target Skyrmion k=3 (Q = +1)',
                    ansatz: {
                        polarity: 1,
                        vorticity: 1,
                        helicityRad: 0,
                        characteristicRadius: 25e-9,
                        outerRadius: 50e-9,
                        windingMode: 'multi-pi',
                        radialWindingK: 3,
                    },
                    expectedQ: 1,
                },
            ];

            const gridSizes = [16, 32, 64, 128];

            for (const item of benchmarkTextures) {
                const errors: number[] = [];
                for (const N of gridSizes) {
                    const out = analyzeTopologicalTexture({
                        ansatz: item.ansatz,
                        grid: { Nx: N, Ny: N, Lx: L, Ly: L },
                    });
                    assertNoNonFiniteAnywhere(out);
                    assert.equal(out.valid, true, `${item.label} failed at N=${N}`);
                    assert.equal(out.analytical.Q.value, item.expectedQ);
                    const disc = out.discretization!;
                    assert.equal(disc.valid, true);
                    errors.push(disc.absError.value!);
                }

                // Monotone decreasing error across 16 -> 32 -> 64 -> 128:
                for (let k = 1; k < errors.length; k++) {
                    assert.ok(
                        errors[k] <= errors[k - 1] + 1e-14,
                        `${item.label}: expected monotone error decrease from N=${gridSizes[k - 1]} (${errors[k - 1]}) to N=${gridSizes[k]} (${errors[k]})`,
                    );
                }
                assert.ok(
                    errors[0] > errors[errors.length - 1],
                    `${item.label}: expected strict convergence from N=16 (${errors[0]}) to N=128 (${errors[errors.length - 1]})`,
                );
                assert.ok(
                    errors[errors.length - 1] < 1e-5,
                    `${item.label}: expected |Q_BL - Q| < 1e-5 at 128x128, got ${errors[errors.length - 1]}`,
                );
            }
        });

        it('preserves discrete Berg-Luscher Q_BL identically under SO(3) Bimeron spin rotation', () => {
            const baseSkyrmion: TopologyAnsatzInput = {
                polarity: 1,
                vorticity: 1,
                helicityRad: 0.3,
                characteristicRadius: 22e-9,
                outerRadius: 48e-9,
                inPlaneRotation: false,
            };
            const rotatedBimeron: TopologyAnsatzInput = {
                ...baseSkyrmion,
                inPlaneRotation: true,
                inPlaneAzimuthRad: 1.15,
            };

            for (const N of [16, 32, 64]) {
                const skOut = analyzeTopologicalTexture({
                    ansatz: baseSkyrmion,
                    grid: { Nx: N, Ny: N, Lx: 100e-9, Ly: 100e-9 },
                });
                const biOut = analyzeTopologicalTexture({
                    ansatz: rotatedBimeron,
                    grid: { Nx: N, Ny: N, Lx: 100e-9, Ly: 100e-9 },
                });
                assertNoNonFiniteAnywhere(skOut);
                assertNoNonFiniteAnywhere(biOut);
                assert.ok(
                    Math.abs(skOut.discretization!.Q_BL.value! - biOut.discretization!.Q_BL.value!) < 1e-13,
                    `Expected exact SO(3) discrete solid-angle invariance at N=${N}`,
                );
            }
        });

        it('exhibits measurable coarse-grid degradation on 8x8 / 10x10 and recovers on 64x64 / 128x128', () => {
            const L = 100e-9;

            // 1. Higher-order m = +2 skyrmion (Q = +2) with compact core R_tex = 8 nm (R_outer = 16 nm):
            // On 8x8 (dx = 12.5 nm), only the 4 inner cell centers (+-6.25, +-6.25) nm lie inside R_outer,
            // where 2*phi = {+pi/2, -pi/2, +pi/2, -pi/2} undergoes azimuthal Nyquist collapse to Q_BL = 0!
            const higherOrderAnsatz: TopologyAnsatzInput = {
                polarity: 1,
                vorticity: 2,
                helicityRad: 0,
                characteristicRadius: 8e-9,
                outerRadius: 16e-9,
            };
            const hoCoarse8 = analyzeTopologicalTexture({
                ansatz: higherOrderAnsatz,
                grid: { Nx: 8, Ny: 8, Lx: L, Ly: L },
            }).discretization!;
            const hoFine128 = analyzeTopologicalTexture({
                ansatz: higherOrderAnsatz,
                grid: { Nx: 128, Ny: 128, Lx: L, Ly: L },
            }).discretization!;

            assertNoNonFiniteAnywhere(hoCoarse8);
            assertNoNonFiniteAnywhere(hoFine128);
            assert.equal(hoCoarse8.health, 'degraded');
            assert.ok(
                hoCoarse8.absError.value! > 0.5,
                `Expected severe topological charge loss on 8x8 for m=2 skyrmion, got |Q_BL - 2| = ${hoCoarse8.absError.value}`,
            );
            assert.equal(hoFine128.health, 'healthy');
            assert.ok(hoFine128.absError.value! < 1e-12);

            // 2. Target Skyrmion k = 3 (Q = +1) with R_tex = 20 nm, R_outer = 40 nm:
            // 3*pi radial excursion over 40 nm aliases on 8x8 (dx = 12.5 nm -> ~3.2 cells across 3*pi)
            // and converges monotonically across 16 -> 32 -> 64 -> 128!
            const targetAnsatz: TopologyAnsatzInput = {
                polarity: 1,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: 20e-9,
                outerRadius: 48e-9,
                windingMode: 'multi-pi',
                radialWindingK: 3,
            };
            const targetCoarse8 = analyzeTopologicalTexture({
                ansatz: targetAnsatz,
                grid: { Nx: 8, Ny: 8, Lx: L, Ly: L },
            }).discretization!;
            const targetFine128 = analyzeTopologicalTexture({
                ansatz: targetAnsatz,
                grid: { Nx: 128, Ny: 128, Lx: L, Ly: L },
            }).discretization!;

            assertNoNonFiniteAnywhere(targetCoarse8);
            assertNoNonFiniteAnywhere(targetFine128);
            assert.equal(targetCoarse8.health, 'degraded');
            assert.ok(
                targetCoarse8.absError.value! > 0.5,
                `Expected severe coarse-grid aliasing on 8x8 for k=3 Target Skyrmion, got |Q_BL - 1| = ${targetCoarse8.absError.value}`,
            );
            assert.ok(targetCoarse8.maxNeighborAngleDeg.value! > 90);
            assert.equal(targetFine128.health, 'healthy');
            assert.ok(targetFine128.absError.value! < 1e-5);

            // 3. Skyrmionium k = 2 (Q = 0): coarse 10x10 flags 'degraded' with >90 deg neighbor jumps
            // while 128x128 settles to 'healthy' with Q_BL -> 0 and relativeError status === 'na':
            const skyrmioniumAnsatz: TopologyAnsatzInput = {
                polarity: 1,
                vorticity: 1,
                helicityRad: 0.5 * Math.PI,
                characteristicRadius: 20e-9,
                outerRadius: 48e-9,
                windingMode: 'multi-pi',
                radialWindingK: 2,
            };
            const skmCoarse10 = analyzeTopologicalTexture({
                ansatz: skyrmioniumAnsatz,
                grid: { Nx: 10, Ny: 10, Lx: L, Ly: L },
            }).discretization!;
            const skmFine128 = analyzeTopologicalTexture({
                ansatz: skyrmioniumAnsatz,
                grid: { Nx: 128, Ny: 128, Lx: L, Ly: L },
            }).discretization!;

            assertNoNonFiniteAnywhere(skmCoarse10);
            assertNoNonFiniteAnywhere(skmFine128);
            assert.equal(skmCoarse10.health, 'degraded');
            assert.ok(skmCoarse10.maxNeighborAngleDeg.value! > 90);
            assert.equal(skmFine128.health, 'healthy');
            assert.equal(skmFine128.relativeError.status, 'na');
            assert.ok(skmFine128.absError.value! < 1e-6);
        });

        it('evaluates Q_BL directly on caller-supplied 2D nested, 1D flat, and Float64Array spin fields', () => {
            const ansatz: TopologyAnsatzInput = {
                polarity: 1,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: 18e-9,
                outerRadius: 36e-9,
            };
            const sampled = sampleSpinTextureGrid(ansatz, {
                Nx: 32,
                Ny: 32,
                Lx: 100e-9,
                Ly: 100e-9,
            });
            assertNoNonFiniteAnywhere(sampled);
            assert.equal(sampled.valid, true);

            // 2D nested array (scaled by 2.5 to verify automatic unit-vector normalization):
            const scaled2D: SpinVector3D[][] = sampled.spins.map((col) =>
                col.map((s): SpinVector3D => [2.5 * s[0], 2.5 * s[1], 2.5 * s[2]]),
            );
            const res2D = computeBergLuscherTopologicalCharge({
                Nx: 32,
                Ny: 32,
                spins: scaled2D,
            });

            // 1D flat tuple array:
            const flat1D: SpinVector3D[] = [];
            for (let ix = 0; ix < 32; ix++) {
                for (let iy = 0; iy < 32; iy++) {
                    flat1D.push(sampled.spins[ix][iy]);
                }
            }
            const res1D = computeBergLuscherTopologicalCharge({
                Nx: 32,
                Ny: 32,
                spins: flat1D,
                analyticalCharge: 1,
            });

            // Float64Array with periodic wrap enabled (uniform boundary makes periodic === non-periodic):
            const resPeriodic = computeBergLuscherTopologicalCharge({
                Nx: 32,
                Ny: 32,
                spins: sampled.flatSpins,
                periodic: true,
                analyticalCharge: 1,
            });

            assertNoNonFiniteAnywhere(res2D);
            assertNoNonFiniteAnywhere(res1D);
            assertNoNonFiniteAnywhere(resPeriodic);

            assert.equal(res2D.Q_analytical.status, 'na');
            assert.ok(Math.abs(res2D.Q_BL.value! - 1) < 1e-12);
            assert.ok(Math.abs(res1D.Q_BL.value! - 1) < 1e-12);
            assert.ok(Math.abs(resPeriodic.Q_BL.value! - 1) < 1e-12);
            assert.equal(resPeriodic.plaquetteCount, 32 * 32);
            assert.equal(res1D.plaquetteCount, 31 * 31);

            // Single spherical octant triangle (+x, +y, +z) -> solid angle = pi / 2:
            const octant = computeBergLuscherSolidAngle([1, 0, 0], [0, 1, 0], [0, 0, 1]);
            assertNoNonFiniteAnywhere(octant);
            assert.equal(octant.status, 'ok');
            assert.ok(Math.abs(octant.value! - 0.5 * Math.PI) < 1e-15);
        });
    });

    describe('3. Zero-Tilt Fresnel LTEM Contrast Classification & MuMax3 Initialization Hints', () => {
        it('distinguishes invisible pure Neel vs visible pure Bloch vs partial mixed-helicity OOP textures', () => {
            const neelOut = classifyLtemFresnelVisibility({
                polarity: 1,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: 20e-9,
            })!;
            const neelIn = classifyLtemFresnelVisibility({
                polarity: -1,
                vorticity: 1,
                helicityRad: Math.PI,
                characteristicRadius: 20e-9,
            })!;
            assertNoNonFiniteAnywhere(neelOut);
            assertNoNonFiniteAnywhere(neelIn);
            assert.equal(neelOut.visibility, 'invisible');
            assert.equal(neelOut.pattern, 'none-curl-free');
            assert.equal(neelOut.requiresSampleTilt, true);
            assert.equal(neelOut.blochContrastAmplitudeFactor, 0);
            assert.equal(neelIn.visibility, 'invisible');
            assert.equal(neelIn.requiresSampleTilt, true);

            const blochCCW = classifyLtemFresnelVisibility({
                polarity: -1,
                vorticity: 1,
                helicityRad: 0.5 * Math.PI,
                characteristicRadius: 20e-9,
            })!;
            assertNoNonFiniteAnywhere(blochCCW);
            assert.equal(blochCCW.visibility, 'visible');
            assert.equal(blochCCW.pattern, 'axisymmetric-spot');
            assert.equal(blochCCW.requiresSampleTilt, false);
            assert.equal(blochCCW.blochContrastAmplitudeFactor, 1);
            assert.equal(blochCCW.radialRingCount, 1);

            const mixedHelicity = classifyLtemFresnelVisibility({
                polarity: 1,
                vorticity: 1,
                helicityRad: Math.PI / 6,
                characteristicRadius: 20e-9,
            })!;
            assertNoNonFiniteAnywhere(mixedHelicity);
            assert.equal(mixedHelicity.visibility, 'partially-visible');
            assert.ok(Math.abs(mixedHelicity.blochContrastAmplitudeFactor - 0.5) < 1e-12);

            const blochSkyrmionium = classifyLtemFresnelVisibility({
                polarity: 1,
                vorticity: 1,
                helicityRad: -0.5 * Math.PI,
                characteristicRadius: 30e-9,
                radialWindingK: 2,
            })!;
            assertNoNonFiniteAnywhere(blochSkyrmionium);
            assert.equal(blochSkyrmionium.visibility, 'visible');
            assert.equal(blochSkyrmionium.pattern, 'axisymmetric-concentric-rings');
            assert.equal(blochSkyrmionium.radialRingCount, 2);
        });

        it('classifies Antiskyrmion 4-lobe cloverleaf, Higher-Order multipolar lobes, and Bimeron dipolar contrast', () => {
            const antiskyrmion = classifyLtemFresnelVisibility({
                polarity: 1,
                vorticity: -1,
                helicityRad: 0,
                characteristicRadius: 20e-9,
            })!;
            assertNoNonFiniteAnywhere(antiskyrmion);
            assert.equal(antiskyrmion.visibility, 'visible');
            assert.equal(antiskyrmion.pattern, 'cloverleaf-quadrupolar');
            assert.equal(antiskyrmion.azimuthalLobeCount, 4);
            assert.equal(antiskyrmion.requiresSampleTilt, false);

            const hoMinus2 = classifyLtemFresnelVisibility({
                polarity: 1,
                vorticity: -2,
                helicityRad: 0,
                characteristicRadius: 20e-9,
            })!;
            assertNoNonFiniteAnywhere(hoMinus2);
            assert.equal(hoMinus2.visibility, 'visible');
            assert.equal(hoMinus2.pattern, 'multipolar-alternating-lobes');
            assert.equal(hoMinus2.azimuthalLobeCount, 6);

            const bimeron = classifyLtemFresnelVisibility({
                polarity: 1,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: 20e-9,
                inPlaneRotation: true,
            })!;
            assertNoNonFiniteAnywhere(bimeron);
            assert.equal(bimeron.visibility, 'visible');
            assert.equal(bimeron.pattern, 'bimeron-dipolar');
            assert.equal(bimeron.requiresSampleTilt, false);
        });

        it('emits accurate MuMax3 native snippets for m = +1, k = 1 OOP skyrmions and coordinate recipes otherwise', () => {
            const neelHint = buildTopologyMx3Hint({
                polarity: -1,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: 20e-9,
            })!;
            assertNoNonFiniteAnywhere(neelHint);
            assert.equal(neelHint.supportsNativeMx3Config, true);
            assert.equal(neelHint.isExactNativeHelicity, true);
            assert.equal(neelHint.nativeSnippet, 'm = neelskyrmion(1, -1)');

            const inwardNeelTranslated = buildTopologyMx3Hint({
                polarity: 1,
                vorticity: 1,
                helicityRad: Math.PI,
                characteristicRadius: 20e-9,
                centerX: 10e-9,
                centerY: -5e-9,
            })!;
            assertNoNonFiniteAnywhere(inwardNeelTranslated);
            assert.equal(
                inwardNeelTranslated.nativeSnippet,
                'm = neelskyrmion(-1, 1).Transl(1e-8, -5e-9, 0)',
            );

            const cwBlochHint = buildTopologyMx3Hint({
                polarity: -1,
                vorticity: 1,
                helicityRad: -0.5 * Math.PI,
                characteristicRadius: 20e-9,
            })!;
            assertNoNonFiniteAnywhere(cwBlochHint);
            assert.equal(cwBlochHint.nativeSnippet, 'm = blochskyrmion(-1, -1)');

            for (const nonNative of [
                { polarity: 1 as const, vorticity: -1, helicityRad: 0, characteristicRadius: 20e-9 },
                { polarity: 1 as const, vorticity: 2, helicityRad: 0, characteristicRadius: 20e-9 },
                {
                    polarity: 1 as const,
                    vorticity: 1,
                    helicityRad: 0,
                    characteristicRadius: 20e-9,
                    radialWindingK: 2,
                },
                {
                    polarity: 1 as const,
                    vorticity: 1,
                    helicityRad: 0,
                    characteristicRadius: 20e-9,
                    windingMode: 'meron' as const,
                },
                {
                    polarity: 1 as const,
                    vorticity: 1,
                    helicityRad: 0,
                    characteristicRadius: 20e-9,
                    inPlaneRotation: true,
                },
            ]) {
                const hint = buildTopologyMx3Hint(nonNative)!;
                assertNoNonFiniteAnywhere(hint);
                assert.equal(hint.supportsNativeMx3Config, false);
                assert.equal(hint.nativeSnippet, null);
                assert.ok(hint.coordinateRecipeSnippet.includes('m.SetCell'));
            }
        });
    });

    describe('4. Boundary Guards & Zero NaN / Infinity / -0 Guarantee', () => {
        it('rejects malformed ansatz, grid, and spin-field inputs cleanly without throwing or leaking NaN/-0', () => {
            const invalidAnsatze: TopologyAnsatzInput[] = [
                { polarity: 0 as 1, vorticity: 1, helicityRad: 0, characteristicRadius: 20e-9 },
                { polarity: 1, vorticity: 1.5, helicityRad: 0, characteristicRadius: 20e-9 },
                { polarity: 1, vorticity: Number.NaN, helicityRad: 0, characteristicRadius: 20e-9 },
                { polarity: 1, vorticity: 1, helicityRad: Number.POSITIVE_INFINITY, characteristicRadius: 20e-9 },
                { polarity: 1, vorticity: 1, helicityRad: 0, characteristicRadius: -5e-9 },
                { polarity: 1, vorticity: 1, helicityRad: 0, characteristicRadius: 0 },
                { polarity: 1, vorticity: 1, helicityRad: 0, characteristicRadius: 20e-9, radialWindingK: 0 },
                {
                    polarity: 1,
                    vorticity: 1,
                    helicityRad: 0,
                    characteristicRadius: 20e-9,
                    windingMode: 'meron',
                    radialWindingK: 2,
                },
                {
                    polarity: 1,
                    vorticity: 1,
                    helicityRad: 0,
                    characteristicRadius: 20e-9,
                    outerRadius: 10e-9,
                },
                {
                    polarity: 1,
                    vorticity: 1,
                    helicityRad: 0,
                    characteristicRadius: 20e-9,
                    wallWidth: -1e-9,
                },
            ];

            for (const bad of invalidAnsatze) {
                assert.equal(classifySpinTextureKind(bad), null);
                assert.equal(evaluateTopologicalSpinTexture(bad, 0, 0), null);
                assert.equal(classifyLtemFresnelVisibility(bad), null);
                assert.equal(buildTopologyMx3Hint(bad), null);

                const qRes = computeAnalyticalTopologicalCharge(bad);
                assertNoNonFiniteAnywhere(qRes);
                assert.equal(qRes.valid, false);
                assert.equal(qRes.Q.status, 'invalid');

                const fullRes = analyzeTopologicalTexture({
                    ansatz: bad,
                    grid: { Nx: 16, Ny: 16, Lx: 100e-9, Ly: 100e-9 },
                });
                assertNoNonFiniteAnywhere(fullRes);
                assert.equal(fullRes.valid, false);
            }

            // Invalid coordinates in single-point evaluation:
            const validAnsatz: TopologyAnsatzInput = {
                polarity: 1,
                vorticity: 1,
                helicityRad: -0,
                characteristicRadius: 20e-9,
                wallWidth: 8e-9,
            };
            assert.equal(evaluateTopologicalSpinTexture(validAnsatz, Number.NaN, 0), null);
            const ptNegZero = evaluateTopologicalSpinTexture(validAnsatz, -0, -0)!;
            assertNoNonFiniteAnywhere(ptNegZero);

            // Invalid grid parameters:
            const badGridOut = analyzeTopologicalTexture({
                ansatz: validAnsatz,
                grid: { Nx: 1, Ny: 16, Lx: 100e-9, Ly: 100e-9 },
            });
            assertNoNonFiniteAnywhere(badGridOut);
            assert.equal(badGridOut.valid, false);

            // Invalid caller-supplied vector fields:
            const badFieldZeroVec = computeBergLuscherTopologicalCharge({
                Nx: 2,
                Ny: 2,
                spins: [
                    [0, 0, 1],
                    [0, 0, 0],
                    [0, 0, 1],
                    [0, 0, 1],
                ],
            });
            assertNoNonFiniteAnywhere(badFieldZeroVec);
            assert.equal(badFieldZeroVec.valid, false);
            assert.equal(badFieldZeroVec.health, 'invalid');

            const badFieldNaN = computeBergLuscherTopologicalCharge({
                Nx: 2,
                Ny: 2,
                spins: new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, Number.NaN, 0, 0, 1]),
            });
            assertNoNonFiniteAnywhere(badFieldNaN);
            assert.equal(badFieldNaN.valid, false);

            const badTri = computeBergLuscherSolidAngle([0, 0, 0], [1, 0, 0], [0, 1, 0]);
            assertNoNonFiniteAnywhere(badTri);
            assert.equal(badTri.status, 'invalid');
        });

        it('rejects oversized grids before allocating gigabyte Float64Arrays and verifies LTEM visibility against numerical 2D curl(m_perp)_z', () => {
            const validAnsatz: TopologyAnsatzInput = {
                polarity: 1,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: 20e-9,
            };

            // Pre-validation size & dimension mismatch guards (must NOT throw RangeError or OOM)
            for (const oversized of [
                { Nx: 100_000_000, Ny: 100_000_000 },
                { Nx: 4096, Ny: 4096 },
            ]) {
                const gridFail = sampleSpinTextureGrid(validAnsatz, {
                    Nx: oversized.Nx,
                    Ny: oversized.Ny,
                    Lx: 100e-9,
                    Ly: 100e-9,
                });
                assertNoNonFiniteAnywhere(gridFail);
                assert.equal(gridFail.valid, false);

                const blFail = computeBergLuscherTopologicalCharge({
                    Nx: oversized.Nx,
                    Ny: oversized.Ny,
                    spins: new Float64Array(12),
                });
                assertNoNonFiniteAnywhere(blFail);
                assert.equal(blFail.valid, false);
                assert.equal(blFail.health, 'invalid');
            }

            // Trivial radial ring (vorticity m = 0): Q_BL === 0 on 2D grid and 2 dipolar LTEM lobes
            const trivialRing = analyzeTopologicalTexture({
                ansatz: {
                    polarity: 1,
                    vorticity: 0,
                    helicityRad: 0.3,
                    characteristicRadius: 20e-9,
                    outerRadius: 40e-9,
                },
                grid: { Nx: 32, Ny: 32, Lx: 100e-9, Ly: 100e-9 },
            });
            assertNoNonFiniteAnywhere(trivialRing);
            assert.equal(trivialRing.valid, true);
            assert.equal(trivialRing.textureKind, 'trivial-radial-texture');
            assert.ok(Math.abs(trivialRing.discretization!.Q_BL.value!) < 1e-14);
            assert.equal(trivialRing.ltem!.azimuthalLobeCount, 2);

            // First-principles central finite-difference verification of (curl m_perp)_z = dm_y/dx - dm_x/dy
            const numericalCurlZ = (ansatz: TopologyAnsatzInput, x: number, y: number): number => {
                const h = 1e-13;
                const px = evaluateTopologicalSpinTexture(ansatz, x + h, y)!.spin;
                const mx = evaluateTopologicalSpinTexture(ansatz, x - h, y)!.spin;
                const py = evaluateTopologicalSpinTexture(ansatz, x, y + h)!.spin;
                const my = evaluateTopologicalSpinTexture(ansatz, x, y - h)!.spin;
                const dmyDx = (px[1] - mx[1]) / (2 * h);
                const dmxDy = (py[0] - my[0]) / (2 * h);
                return dmyDx - dmxDy;
            };

            const rProbe = 20e-9;
            // 1) Pure Neel m = +1: curl-free everywhere -> zero-tilt invisible
            const neelAnsatz: TopologyAnsatzInput = {
                polarity: -1,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: rProbe,
            };
            for (const phi of [0, 0.7, 1.9, -2.4]) {
                const cz = numericalCurlZ(neelAnsatz, rProbe * Math.cos(phi), rProbe * Math.sin(phi));
                assert.ok(Math.abs(cz) * rProbe < 1e-6, `Expected curl_z ~ 0 for pure Neel, got ${cz * rProbe}`);
            }

            // 2) Pure Bloch m = +1: non-zero axisymmetric curl independent of phi -> zero-tilt visible spot
            const blochAnsatz: TopologyAnsatzInput = {
                polarity: -1,
                vorticity: 1,
                helicityRad: 0.5 * Math.PI,
                characteristicRadius: rProbe,
            };
            const cBloch0 = numericalCurlZ(blochAnsatz, rProbe, 0);
            assert.ok(Math.abs(cBloch0) * rProbe > 0.5);
            for (const phi of [0.6, 1.8, -1.2]) {
                const cz = numericalCurlZ(blochAnsatz, rProbe * Math.cos(phi), rProbe * Math.sin(phi));
                assert.ok(Math.abs(cz - cBloch0) / Math.abs(cBloch0) < 1e-5);
            }

            // 3) Antiskyrmion m = -1: quadrupolar cloverleaf sin(-2*phi) -> opposite curl signs every pi/2!
            const antiSkAnsatz: TopologyAnsatzInput = {
                polarity: 1,
                vorticity: -1,
                helicityRad: 0,
                characteristicRadius: rProbe,
            };
            const cPlus45 = numericalCurlZ(
                antiSkAnsatz,
                rProbe * Math.cos(0.25 * Math.PI),
                rProbe * Math.sin(0.25 * Math.PI),
            );
            const cPlus135 = numericalCurlZ(
                antiSkAnsatz,
                rProbe * Math.cos(0.75 * Math.PI),
                rProbe * Math.sin(0.75 * Math.PI),
            );
            assert.ok(Math.abs(cPlus45) * rProbe > 0.5);
            assert.ok(cPlus45 * cPlus135 < 0 && Math.abs(cPlus45 + cPlus135) / Math.abs(cPlus45) < 1e-5);

            // 4) In-plane Bimeron (SO(3) rotated Neel m = +1): non-zero opposite dipolar curl lobes at (0, +-R)
            const bimeronAnsatz: TopologyAnsatzInput = {
                polarity: 1,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: rProbe,
                inPlaneRotation: true,
            };
            const cTop = numericalCurlZ(bimeronAnsatz, 0, rProbe);
            const cBot = numericalCurlZ(bimeronAnsatz, 0, -rProbe);
            assert.ok(Math.abs(cTop) * rProbe > 0.5);
            assert.ok(cTop * cBot < 0 && Math.abs(cTop + cBot) / Math.abs(cTop) < 1e-5);

            // Coordinate hypot / box-offset overflow & non-numeric triangle element guards
            assert.equal(evaluateTopologicalSpinTexture(validAnsatz, 1.5e308, 1.5e308), null);
            assert.equal(
                evaluateTopologicalSpinTexture(
                    { ...validAnsatz, centerX: -1.0e308 },
                    1.0e308,
                    0,
                ),
                null,
            );

            const overflowGrid = sampleSpinTextureGrid(validAnsatz, {
                Nx: 4,
                Ny: 4,
                Lx: 1.0e308,
                Ly: 1.0e-8,
                boxCenterX: 1.5e308,
            });
            assertNoNonFiniteAnywhere(overflowGrid);
            assert.equal(overflowGrid.valid, false);

            for (const badVec of [
                [1, null, 0],
                [1, undefined, 0],
                [1, '0', 0],
                [1, false, 0],
            ]) {
                const triRes = computeBergLuscherSolidAngle(
                    badVec as unknown as SpinVector3D,
                    [0, 1, 0],
                    [0, 0, 1],
                );
                assertNoNonFiniteAnywhere(triRes);
                assert.equal(triRes.status, 'invalid');
            }

            // Subnormal (Number.MIN_VALUE) and extreme (1.5e308) spin-vector normalization scale invariance
            for (const scale of [Number.MIN_VALUE, 1e-310, 1.5e308]) {
                const halfOctant = computeBergLuscherSolidAngle(
                    [scale, scale, 0],
                    [0, scale, 0],
                    [0, 0, scale],
                );
                assertNoNonFiniteAnywhere(halfOctant);
                assert.equal(halfOctant.status, 'ok');
                assert.ok(
                    Math.abs(halfOctant.value! - 0.25 * Math.PI) < 1e-15,
                    `Expected pi/4 solid angle at scale=${scale}, got ${halfOctant.value}`,
                );
            }

            const baseSampled = sampleSpinTextureGrid(validAnsatz, {
                Nx: 16,
                Ny: 16,
                Lx: 100e-9,
                Ly: 100e-9,
            });
            const subnormalFlat = new Float64Array(baseSampled.flatSpins.length);
            for (let k = 0; k < baseSampled.flatSpins.length; k++) {
                subnormalFlat[k] = baseSampled.flatSpins[k]! * 1e-315;
            }
            const qBase = computeBergLuscherTopologicalCharge({
                Nx: 16,
                Ny: 16,
                spins: baseSampled.flatSpins,
            });
            const qSub = computeBergLuscherTopologicalCharge({
                Nx: 16,
                Ny: 16,
                spins: subnormalFlat,
            });
            assertNoNonFiniteAnywhere(qSub);
            assert.equal(qSub.valid, true);
            assert.ok(Math.abs(qSub.Q_BL.value! - qBase.Q_BL.value!) < 1e-13);

            // Non-boolean periodic flag rejected in sampleSpinTextureGrid
            const badPeriodicGrid = sampleSpinTextureGrid(validAnsatz, {
                Nx: 8,
                Ny: 8,
                Lx: 100e-9,
                Ly: 100e-9,
                periodic: 'yes' as unknown as boolean,
            });
            assertNoNonFiniteAnywhere(badPeriodicGrid);
            assert.equal(badPeriodicGrid.valid, false);
        });
    });

    describe('5. Thin-Sample Tilted Fresnel LTEM Specimen Tilt Physics (Stage 4)', () => {
        it('preserves exact beta = 0 deg regression parity, reveals bipolar Neel crescents at +-15 deg, and inverts sign identically', () => {
            const rTex = 16e-9;
            const neelAnsatz: TopologyAnsatzInput = {
                polarity: -1,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: rTex,
            };
            const blochAnsatz: TopologyAnsatzInput = {
                polarity: -1,
                vorticity: 1,
                helicityRad: 0.5 * Math.PI,
                characteristicRadius: rTex,
            };
            const antiAnsatz: TopologyAnsatzInput = {
                polarity: 1,
                vorticity: -1,
                helicityRad: 0,
                characteristicRadius: rTex,
            };

            // 1. Exact beta = 0 deg classification parity
            for (const ansatz of [neelAnsatz, blochAnsatz, antiAnsatz]) {
                assert.deepEqual(
                    classifyTiltedLtemFresnelVisibility(ansatz, 0),
                    classifyLtemFresnelVisibility(ansatz),
                );
                assert.deepEqual(
                    classifyTiltedLtemFresnelVisibility(ansatz, -0),
                    classifyLtemFresnelVisibility(ansatz),
                );
            }

            const visNeelPlus15 = classifyTiltedLtemFresnelVisibility(neelAnsatz, 15)!;
            const visNeelMinus15 = classifyTiltedLtemFresnelVisibility(neelAnsatz, -15)!;
            assertNoNonFiniteAnywhere(visNeelPlus15);
            assertNoNonFiniteAnywhere(visNeelMinus15);
            assert.equal(visNeelPlus15.visibility, 'visible');
            assert.equal(visNeelPlus15.pattern, 'tilted-bipolar-crescent');
            assert.equal(visNeelPlus15.requiresSampleTilt, false);
            assert.equal(visNeelPlus15.azimuthalLobeCount, 2);
            assert.equal(visNeelMinus15.visibility, 'visible');
            assert.equal(visNeelMinus15.pattern, 'tilted-bipolar-crescent');

            // 2. Grid evaluation on 64 x 64 pure Neel skyrmion: invisible at 0 deg, strong bipolar crescent at +-15 deg
            const neelGrid = sampleSpinTextureGrid(neelAnsatz, {
                Nx: 64,
                Ny: 64,
                Lx: 100e-9,
                Ly: 100e-9,
            });
            assert.equal(neelGrid.valid, true);

            const zeroField = computeTiltedFresnelPhaseGradientGrid(neelGrid, { tiltDeg: 0 });
            const defaultField = computeTiltedFresnelPhaseGradientGrid(neelGrid);
            assertNoNonFiniteAnywhere(zeroField);
            assert.equal(zeroField.valid, true);
            assert.equal(zeroField.foreshorteningCosBeta, 1);
            assert.equal(zeroField.tanBeta, 0);
            assert.deepEqual(zeroField.effectiveCurlField, defaultField.effectiveCurlField);
            assert.ok(
                zeroField.maxAbsEffectiveCurlZ * rTex < 5e-3,
                `Expected curl-free pure Neel at 0 deg on 64x64 grid, got dimensionless curl ${zeroField.maxAbsEffectiveCurlZ * rTex}`,
            );

            // Verify 4th-order O(dx^4) convergence toward 0 on finer 128x128 grid
            const neelFine128 = sampleSpinTextureGrid(neelAnsatz, {
                Nx: 128,
                Ny: 128,
                Lx: 100e-9,
                Ly: 100e-9,
            });
            const zeroField128 = computeTiltedFresnelPhaseGradientGrid(neelFine128, { tiltDeg: 0 });
            assert.ok(
                zeroField128.maxAbsEffectiveCurlZ < 0.25 * zeroField.maxAbsEffectiveCurlZ,
                'Expected discrete 0-tilt Neel curl residual to shrink steeply under 2x grid refinement',
            );

            const plus15 = computeTiltedFresnelPhaseGradientGrid(neelGrid, { tiltDeg: 15 });
            const minus15 = computeTiltedFresnelPhaseGradientGrid(neelGrid, { tiltDeg: -15 });
            assertNoNonFiniteAnywhere(plus15);
            assertNoNonFiniteAnywhere(minus15);
            assert.equal(plus15.valid, true);
            assert.equal(minus15.valid, true);
            assert.ok(
                Math.abs(plus15.foreshorteningCosBeta - Math.cos((15 * Math.PI) / 180)) < 1e-15,
            );
            assert.equal(plus15.foreshorteningCosBeta, minus15.foreshorteningCosBeta);
            assert.equal(plus15.tanBeta, -minus15.tanBeta);
            assert.ok(
                plus15.maxAbsEffectiveCurlZ * rTex > 0.25,
                `Expected strong tilted Neel contrast at +15 deg, got ${plus15.maxAbsEffectiveCurlZ * rTex}`,
            );

            // Verify bipolar left/right opposite signs across x = 0 along midline iy = 32
            const midIy = 32;
            const leftIx = 22; // x < 0 across Neel wall
            const rightIx = 41; // symmetric x > 0 across Neel wall
            const cLeftPlus = plus15.effectiveCurlField[leftIx * 64 + midIy]!;
            const cRightPlus = plus15.effectiveCurlField[rightIx * 64 + midIy]!;
            assert.ok(Math.abs(cLeftPlus) * rTex > 0.15);
            assert.ok(cLeftPlus * cRightPlus < 0, 'Expected opposite bipolar crescent signs across x = 0');
            assert.ok(Math.abs(cLeftPlus + cRightPlus) / Math.abs(cLeftPlus) < 1e-10);

            // Independent analytical check against [(dm_y/dx - (1/cos^2(15 deg))*dm_x/dy) - (dm_z/dx)*tan(15 deg)] at y = Y / cos(15 deg)
            const beta15Rad = (15 * Math.PI) / 180;
            const cos15 = Math.cos(beta15Rad);
            const invCos2_15 = 1 / (cos15 * cos15);
            const tan15 = Math.tan(beta15Rad);
            const xProbe = neelGrid.xCoords[rightIx]!;
            const yDetProbe = neelGrid.yCoords[midIy]!;
            const ySampleProbe = yDetProbe / cos15;
            const h = 1e-13;
            const sPx = evaluateTopologicalSpinTexture(neelAnsatz, xProbe + h, ySampleProbe)!.spin;
            const sMx = evaluateTopologicalSpinTexture(neelAnsatz, xProbe - h, ySampleProbe)!.spin;
            const sPy = evaluateTopologicalSpinTexture(neelAnsatz, xProbe, ySampleProbe + h)!.spin;
            const sMy = evaluateTopologicalSpinTexture(neelAnsatz, xProbe, ySampleProbe - h)!.spin;
            const dmyDxCont = (sPx[1] - sMx[1]) / (2 * h);
            const dmxDyCont = (sPy[0] - sMy[0]) / (2 * h);
            const dmzDxCont = (sPx[2] - sMx[2]) / (2 * h);
            const analyticalTiltedCurl =
                (dmyDxCont - invCos2_15 * dmxDyCont) - dmzDxCont * tan15;
            assert.ok(
                Math.abs(cRightPlus - analyticalTiltedCurl) / Math.abs(analyticalTiltedCurl) < 5e-3,
                `Expected grid tilted curl ${cRightPlus} to match continuum exact formula ${analyticalTiltedCurl}`,
            );

            // 3. Exact even + odd tilt decomposition & sign inversion between +15 deg and -15 deg:
            //    (a) Dominant crescent lobes across x = 0 invert sign cleanly between +15 deg and -15 deg.
            const cLeftMinus = minus15.effectiveCurlField[leftIx * 64 + midIy]!;
            const cRightMinus = minus15.effectiveCurlField[rightIx * 64 + midIy]!;
            assert.ok(cLeftPlus * cLeftMinus < 0);
            assert.ok(cRightPlus * cRightMinus < 0);

            //    (b) On an odd-Ny (65 x 65) Neel skyrmion grid, the exact midline iy = 32 has Y = y = 0,
            //        where dm_y/dx = dm_x/dy = 0 identically, so C_eff(X, 0; -15) === -C_eff(X, 0; +15)!
            const neelOdd65 = sampleSpinTextureGrid(neelAnsatz, {
                Nx: 65,
                Ny: 65,
                Lx: 100e-9,
                Ly: 100e-9,
            });
            const odd65Plus15 = computeTiltedFresnelPhaseGradientGrid(neelOdd65, { tiltDeg: 15 });
            const odd65Minus15 = computeTiltedFresnelPhaseGradientGrid(neelOdd65, { tiltDeg: -15 });
            for (let ix = 0; ix < 65; ix++) {
                const vP = odd65Plus15.effectiveCurlField[ix * 65 + 32]!;
                const vM = odd65Minus15.effectiveCurlField[ix * 65 + 32]!;
                assert.ok(
                    Math.abs(vP + vM) <= 1e-14 * odd65Plus15.maxAbsEffectiveCurlZ,
                    `Expected exact midline Y=0 odd inversion at ix=${ix}: +15=${vP}, -15=${vM}`,
                );
            }

            //    (c) Off-midline in diagonal quadrants (X != 0, Y != 0) of a pure Neel skyrmion,
            //        the 1/cos^2(beta) path-length * foreshortened-derivative factor yields a non-zero
            //        even quadrupolar contribution:
            //          0.5 * [C_eff(X, Y; +15) + C_eff(X, Y; -15)] = [dm_y/dx - (1/cos^2(15))*dm_x/dy]_{(X, Y/cos(15))}
            //                                                      ~ -tan^2(15) * (dm_x/dy)_{(X, Y/cos(15))}.
            const diagIx = 22;
            const diagIy = 22;
            const diagX = neelGrid.xCoords[diagIx]!;
            const diagY = neelGrid.yCoords[diagIy]! / cos15;
            const dPx = evaluateTopologicalSpinTexture(neelAnsatz, diagX + h, diagY)!.spin;
            const dMx = evaluateTopologicalSpinTexture(neelAnsatz, diagX - h, diagY)!.spin;
            const dPy = evaluateTopologicalSpinTexture(neelAnsatz, diagX, diagY + h)!.spin;
            const dMy = evaluateTopologicalSpinTexture(neelAnsatz, diagX, diagY - h)!.spin;
            const expectedEvenDiag =
                (dPx[1] - dMx[1]) / (2 * h) - invCos2_15 * ((dPy[0] - dMy[0]) / (2 * h));
            const expectedOddDiag = -((dPx[2] - dMx[2]) / (2 * h)) * tan15;
            const actualPlusDiag = plus15.effectiveCurlField[diagIx * 64 + diagIy]!;
            const actualMinusDiag = minus15.effectiveCurlField[diagIx * 64 + diagIy]!;
            const actualEvenDiag = 0.5 * (actualPlusDiag + actualMinusDiag);
            const actualOddDiag = 0.5 * (actualPlusDiag - actualMinusDiag);
            assert.ok(
                Math.abs(expectedEvenDiag) * rTex > 0.01,
                'Expected non-zero -tan^2(15)*dm_x/dy even foreshortening term in diagonal quadrant',
            );
            assert.ok(
                Math.abs(actualEvenDiag - expectedEvenDiag) / Math.abs(expectedEvenDiag) < 1e-2,
                `Expected even tilt sum ${actualEvenDiag} to match (dm_y/dx - (1/cos^2 15)*dm_x/dy) = ${expectedEvenDiag}`,
            );
            assert.ok(
                Math.abs(actualOddDiag - expectedOddDiag) / Math.abs(expectedOddDiag) < 1e-2,
                `Expected odd tilt difference ${actualOddDiag} to match -(dm_z/dx)*tan(15) = ${expectedOddDiag}`,
            );

            //    (d) On an exact curl-free OOP profile (m_x = m_y = 0, m_z = m_z(rho)), C_eff(-15) === -C_eff(+15) to 1e-15!
            const pureOopFlat = new Float64Array(neelGrid.flatSpins.length);
            for (let i = 0; i < 64 * 64; i++) {
                pureOopFlat[3 * i + 2] = neelGrid.flatSpins[3 * i + 2]!;
            }
            const pureOopGrid: SpinTextureSampledGrid = { ...neelGrid, flatSpins: pureOopFlat };
            const oopPlus15 = computeTiltedFresnelPhaseGradientGrid(pureOopGrid, { tiltDeg: 15 });
            const oopMinus15 = computeTiltedFresnelPhaseGradientGrid(pureOopGrid, { tiltDeg: -15 });
            assert.equal(oopPlus15.maxAbsZeroTiltCurlZ, 0);
            for (let k = 0; k < oopPlus15.effectiveCurlField.length; k++) {
                assert.ok(
                    Math.abs(oopPlus15.effectiveCurlField[k]! + oopMinus15.effectiveCurlField[k]!) <=
                        1e-15 * oopPlus15.maxAbsEffectiveCurlZ,
                    `Exact curl-free OOP inversion failed at cell ${k}`,
                );
            }

            // 4. Direct quantitative verification of the 1 / cos^2(beta) factor across beta in {0, 15, 30, 45, 60} deg:
            //    Construct an x-invariant shear field m(x, y) = (sin(q*y), 0, cos(q*y)) on an odd 65 x 65 grid
            //    so dm_y/dx === 0 and dm_z/dx === 0 everywhere, isolating C_eff(0, 0; beta) = -(1 / cos^2(beta)) * q!
            const shearN = 65;
            const shearL = 100e-9;
            const shearD = shearL / shearN;
            const shearCoords: number[] = [];
            for (let i = 0; i < shearN; i++) {
                shearCoords.push((i - 0.5 * (shearN - 1)) * shearD);
            }
            const qWave = Math.PI / (2 * shearL);
            const shearFlat = new Float64Array(3 * shearN * shearN);
            const shearSpins: SpinVector3D[][] = [];
            for (let ix = 0; ix < shearN; ix++) {
                const col: SpinVector3D[] = [];
                for (let iy = 0; iy < shearN; iy++) {
                    const y = shearCoords[iy]!;
                    const mx = Math.sin(qWave * y);
                    const mz = Math.cos(qWave * y);
                    const vec: SpinVector3D = [mx, 0, mz];
                    col.push(vec);
                    const off = 3 * (ix * shearN + iy);
                    shearFlat[off] = mx;
                    shearFlat[off + 1] = 0;
                    shearFlat[off + 2] = mz;
                }
                shearSpins.push(col);
            }
            const shearGrid: SpinTextureSampledGrid = {
                valid: true,
                Nx: shearN,
                Ny: shearN,
                Lx: shearL,
                Ly: shearL,
                dx: shearD,
                dy: shearD,
                xCoords: shearCoords,
                yCoords: shearCoords,
                spins: shearSpins,
                flatSpins: shearFlat,
            };
            const centerCell = 32 * shearN + 32; // (X = 0, Y = 0) -> y = 0 / cos(beta) = 0
            const c0Shear = computeTiltedFresnelPhaseGradientGrid(shearGrid, {
                tiltDeg: 0,
            }).effectiveCurlField[centerCell]!;
            assert.ok(Math.abs(c0Shear - -qWave) / qWave < 1e-6);

            for (const tiltCheckDeg of [15, -15, 30, -30, 45, 60]) {
                const tiltedShear = computeTiltedFresnelPhaseGradientGrid(shearGrid, {
                    tiltDeg: tiltCheckDeg,
                });
                assertNoNonFiniteAnywhere(tiltedShear);
                assert.equal(tiltedShear.valid, true);
                const cosB = Math.cos((tiltCheckDeg * Math.PI) / 180);
                const expectedRatio = 1 / (cosB * cosB);
                const actualCenter = tiltedShear.effectiveCurlField[centerCell]!;
                const actualRatio = actualCenter / c0Shear;
                assert.ok(
                    Math.abs(actualRatio - expectedRatio) < 1e-12,
                    `Expected exact 1/cos^2(${tiltCheckDeg} deg) = ${expectedRatio}, got ${actualRatio}`,
                );
            }

            // 5. Perpendicular y-axis geometric foreshortening check at +60 deg (cos(60 deg) = 0.5)
            const plus60 = computeTiltedFresnelPhaseGradientGrid(neelGrid, { tiltDeg: 60 });
            assertNoNonFiniteAnywhere(plus60);
            assert.equal(plus60.valid, true);
            assert.ok(Math.abs(plus60.foreshorteningCosBeta - 0.5) < 1e-15);
            // Outer detector row iy = 60 has |Y| = 44.5 nm -> |y_sample| = 89 nm > R_outer (32 nm), so curl must vanish!
            assert.equal(plus60.effectiveCurlField[rightIx * 64 + 60], 0);
        });

        it('enforces boundary guards for NaN, Infinity, and extreme |tiltDeg| > MAX_LTEM_TILT_DEG', () => {
            const ansatz: TopologyAnsatzInput = {
                polarity: -1,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: 16e-9,
            };
            const grid = sampleSpinTextureGrid(ansatz, {
                Nx: 16,
                Ny: 16,
                Lx: 80e-9,
                Ly: 80e-9,
            });

            // Boundary +-MAX_LTEM_TILT_DEG (75 deg) succeeds
            for (const edgeTilt of [-MAX_LTEM_TILT_DEG, MAX_LTEM_TILT_DEG]) {
                const okVis = classifyTiltedLtemFresnelVisibility(ansatz, edgeTilt);
                assert.ok(okVis !== null);
                const okField = computeTiltedFresnelPhaseGradientGrid(grid, {
                    tiltDeg: edgeTilt,
                    periodic: true,
                });
                assertNoNonFiniteAnywhere(okField);
                assert.equal(okField.valid, true);
            }

            // Out-of-domain or non-finite tilt angles fail closed
            for (const badTilt of [
                Number.NaN,
                Number.POSITIVE_INFINITY,
                Number.NEGATIVE_INFINITY,
                MAX_LTEM_TILT_DEG + 0.01,
                -(MAX_LTEM_TILT_DEG + 0.01),
                89,
                -89,
                90,
                -90,
                180,
            ]) {
                assert.equal(classifyTiltedLtemFresnelVisibility(ansatz, badTilt), null);
                const badField = computeTiltedFresnelPhaseGradientGrid(grid, { tiltDeg: badTilt });
                assertNoNonFiniteAnywhere(badField);
                assert.equal(badField.valid, false);
                assert.equal(badField.effectiveCurlField.length, 0);
            }

            // Malformed grid and options guards
            const badGridRes = computeTiltedFresnelPhaseGradientGrid(
                { ...grid, valid: false } as SpinTextureSampledGrid,
                { tiltDeg: 15 },
            );
            assertNoNonFiniteAnywhere(badGridRes);
            assert.equal(badGridRes.valid, false);

            const badOptRes = computeTiltedFresnelPhaseGradientGrid(
                grid,
                null as unknown as TiltedFresnelLtemOptions,
            );
            assertNoNonFiniteAnywhere(badOptRes);
            assert.equal(badOptRes.valid, false);
        });
    });
});
