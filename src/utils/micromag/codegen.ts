/**
 * MuMax3 (.mx3) script code generator outputting clean, syntactically valid SI scripts:
 * - Core grid, PBC, material, and optional stochastic thermal header block
 * - Optional interfacial SOT dual-mode block (native Lambda = 1 Slonczewski vs. decoupled AddFieldTerm)
 * - Optional bulk Zhang-Li STT block
 * - Optional broadband FMR sinc-pulse B_ext excitation & sampling block
 */

import { MU_0, resolveGammaLL } from './constants.ts';
import { computeAharoniPrism } from './demag.ts';
import { computeFftWindowDiagnostics } from './dynamics.ts';
import {
    checkSpintronicsRegisterConflict,
    computeMtjSlonczewski,
    computeOrbitalTorque,
    computeSot,
} from './spintronics.ts';
import {
    isFiniteNumber,
    isNonNegativeFinite,
    isNonNegativeInteger,
    isPositiveFinite,
    isPositiveInteger,
    normalizeZero,
    type Mx3CodegenInput,
    type Mx3CodegenOutput,
    type Vector3Tuple,
} from './types.ts';

function countSigDigits12(x: number): number {
    const abs = Math.abs(normalizeZero(x));
    if (abs === 0 || !Number.isFinite(abs)) {
        return 1;
    }
    const expStr = Number(abs.toPrecision(12)).toExponential();
    const mantissa = (expStr.split('e')[0] ?? '').replace('.', '');
    return mantissa.replace(/0+$/, '').length || 1;
}

function fmtCellStep(stepM: number, axisCells: number): string {
    const clean = normalizeZero(stepM);
    if (clean === 0) {
        return '0';
    }
    if (countSigDigits12(clean) <= 6) {
        return Number(clean.toPrecision(6)).toString();
    }
    if (Number.isSafeInteger(axisCells) && axisCells > 1) {
        const boxLen = normalizeZero(clean * axisCells);
        if (isPositiveFinite(boxLen) && countSigDigits12(boxLen) <= 6) {
            const boxNm = Number((boxLen * 1e9).toPrecision(6));
            if (boxNm >= 0.01 && boxNm < 1e6 && countSigDigits12(boxNm) <= 6) {
                return `${boxNm.toString()}e-9 / ${axisCells}`;
            }
            return `${Number(boxLen.toPrecision(6)).toString()} / ${axisCells}`;
        }
    }
    return Number(clean.toPrecision(6)).toString();
}

function fmt(x: number): string {
    const clean = normalizeZero(x);
    if (clean === 0) {
        return '0';
    }
    if (Number.isInteger(clean) && Math.abs(clean) < 1e6) {
        return clean.toString();
    }
    return Number(clean.toPrecision(12)).toString();
}

function normalizeVec3(v: Vector3Tuple): Vector3Tuple | null {
    if (!isFiniteNumber(v[0]) || !isFiniteNumber(v[1]) || !isFiniteNumber(v[2])) {
        return null;
    }
    const norm = Math.hypot(v[0], v[1], v[2]);
    if (!isPositiveFinite(norm)) {
        return null;
    }
    return [
        normalizeZero(v[0] / norm),
        normalizeZero(v[1] / norm),
        normalizeZero(v[2] / norm),
    ];
}

function buildSotSlonczewskiLines(params: {
    pol: number;
    epsPrime: number;
    t_FM: number;
    pHat: Vector3Tuple;
    J: number;
    pos: 'TOP' | 'BOTTOM';
    emitDisableZhangLi: boolean;
    negatedForBottomEquivalence?: boolean;
}): string[] {
    const lines: string[] = [
        '// --- Interfacial SOT (MuMax3 Native Slonczewski Mode, Lambda = 1) ---',
    ];
    if (params.pos === 'BOTTOM') {
        lines.push(
            params.negatedForBottomEquivalence
                ? '// Polarity note: cuda/slonczewski2.cu negates J_z for FIXEDLAYER_BOTTOM; J_z = -J below preserves dm/dt_DL ~ +B_DL * [m x (p x m)]'
                : '// Polarity note: cuda/slonczewski2.cu negates J_z for FIXEDLAYER_BOTTOM, giving dm/dt_DL ~ -B_DL * [m x (p x m)] (opposite to FIXEDLAYER_TOP / AddFieldTerm)',
        );
    } else {
        lines.push(
            '// Polarity: FIXEDLAYER_TOP uses +J_z in cuda/slonczewski2.cu, giving dm/dt_DL ~ +B_DL * [m x (p x m)]',
        );
    }
    if (params.emitDisableZhangLi) {
        lines.push('DisableZhangLiTorque = true');
    }
    lines.push('Lambda = 1 // Symmetric Slonczewski torque prefactor');
    lines.push(`Pol = ${fmt(params.pol)} // Mapped from spin Hall angle theta_SH`);
    lines.push(`EpsilonPrime = ${fmt(params.epsPrime)} // Field-like SOT term 0.5 * theta_SH * eta_FL`);
    lines.push(`FreeLayerThickness = ${fmt(params.t_FM)} // Unit: m`);
    lines.push(
        `FixedLayerPosition = ${params.pos === 'BOTTOM' ? 'FIXEDLAYER_BOTTOM' : 'FIXEDLAYER_TOP'}`,
    );
    lines.push(
        `FixedLayer = vector(${fmt(params.pHat[0])}, ${fmt(params.pHat[1])}, ${fmt(params.pHat[2])}) // Unit spin-polarization direction`,
    );
    if (params.pol === 0 && params.J !== 0) {
        lines.push(
            `J = vector(0, 0, 0) // Guarded from ${fmt(params.J)} A/m^2: MuMax3 engine/torque.go asserts Pol != 0 when J != 0`,
        );
    } else {
        lines.push(`J = vector(0, 0, ${fmt(params.J)}) // Unit: A/m^2`);
    }
    return lines;
}

function buildSotCustomFieldLines(params: {
    bDL: number;
    bFL: number;
    pHat: Vector3Tuple;
    emitRemoveCustomFields?: boolean;
}): string[] {
    const lines: string[] = [
        '// --- Interfacial SOT (Decoupled Custom AddFieldTerm Mode) ---',
        '// Polarity: B_SOT = B_DL*(m x p_SOT) + B_FL*p_SOT => dm/dt_DL ~ +gammaLL/(1+alpha^2)*(B_DL + alpha*B_FL)*[m x (p_SOT x m)] (matches FIXEDLAYER_TOP)',
    ];
    if (params.emitRemoveCustomFields) {
        lines.push('RemoveCustomFields()');
    }
    lines.push(
        `p_SOT := ConstVector(${fmt(params.pHat[0])}, ${fmt(params.pHat[1])}, ${fmt(params.pHat[2])}) // Unit spin-polarization vector`,
        `B_SOT_DL := Mul(Const(${fmt(params.bDL)}), Cross(m, p_SOT)) // Unit: T`,
        `B_SOT_FL := Mul(Const(${fmt(params.bFL)}), p_SOT) // Unit: T`,
        'AddFieldTerm(Add(B_SOT_DL, B_SOT_FL))',
    );
    return lines;
}

function buildTangentFrame(m: Vector3Tuple): { e1: Vector3Tuple; e2: Vector3Tuple } | null {
    const absX = Math.abs(m[0]);
    const absY = Math.abs(m[1]);
    const absZ = Math.abs(m[2]);
    const refAxis: Vector3Tuple =
        absX <= absY && absX <= absZ ? [1, 0, 0] : absY <= absZ ? [0, 1, 0] : [0, 0, 1];
    const dotRef = refAxis[0] * m[0] + refAxis[1] * m[1] + refAxis[2] * m[2];
    const e1 = normalizeVec3([
        refAxis[0] - dotRef * m[0],
        refAxis[1] - dotRef * m[1],
        refAxis[2] - dotRef * m[2],
    ]);
    if (e1 === null) {
        return null;
    }
    const e2: Vector3Tuple = [
        m[1] * e1[2] - m[2] * e1[1],
        m[2] * e1[0] - m[0] * e1[2],
        m[0] * e1[1] - m[1] * e1[0],
    ];
    return { e1, e2 };
}

/**
 * Evaluates the minimum transverse static restoring stiffness field [T] at macrospin
 * global equilibrium for general 3D uniaxial anisotropy axis anisHat and diagonal demag
 * factors (Nx, Ny, Nz) under 3D bias field B_static.
 *
 * Uses max-norm homogeneous scaling (preventing intermediate overflow) and multi-start
 * 2x2 Riemannian Newton optimization with negative-curvature saddle-point escape on S^2,
 * ensuring quadratic convergence even for extreme out-of-plane vs in-plane stiffness ratios.
 */
function resolveMacrospinMinStiffness3D(
    bK: number,
    anisHat: Vector3Tuple,
    bS: number,
    nx: number,
    ny: number,
    nz: number,
    bStatic: Vector3Tuple,
): number | undefined {
    const scale = Math.max(
        Math.abs(bK),
        bS,
        Math.abs(bStatic[0]),
        Math.abs(bStatic[1]),
        Math.abs(bStatic[2]),
    );
    if (!Number.isFinite(scale)) {
        return undefined;
    }
    if (scale === 0) {
        return 0;
    }

    const bkN = bK / scale;
    const bsN = bS / scale;
    const bxN = bStatic[0] / scale;
    const byN = bStatic[1] / scale;
    const bzN = bStatic[2] / scale;

    // Symmetric quadratic stiffness operator K*v = bsN*diag(nx,ny,nz)*v - bkN*(v.u)*u
    const applyK = (v: Vector3Tuple): Vector3Tuple => {
        const vu = v[0] * anisHat[0] + v[1] * anisHat[1] + v[2] * anisHat[2];
        return [
            bsN * nx * v[0] - bkN * vu * anisHat[0],
            bsN * ny * v[1] - bkN * vu * anisHat[1],
            bsN * nz * v[2] - bkN * vu * anisHat[2],
        ];
    };

    const energy = (m: Vector3Tuple): number => {
        const km = applyK(m);
        const quadE = 0.5 * (m[0] * km[0] + m[1] * km[1] + m[2] * km[2]);
        const zeemanE = -(bxN * m[0] + byN * m[1] + bzN * m[2]);
        return quadE + zeemanE;
    };

    const evalTangentModel = (m: Vector3Tuple) => {
        const frame = buildTangentFrame(m);
        if (frame === null) {
            return null;
        }
        const { e1, e2 } = frame;
        const km = applyK(m);
        const bEffX = -km[0] + bxN;
        const bEffY = -km[1] + byN;
        const bEffZ = -km[2] + bzN;
        const bPar = m[0] * bEffX + m[1] * bEffY + m[2] * bEffZ;
        const g1 = -(e1[0] * bEffX + e1[1] * bEffY + e1[2] * bEffZ);
        const g2 = -(e2[0] * bEffX + e2[1] * bEffY + e2[2] * bEffZ);

        const ke1 = applyK(e1);
        const ke2 = applyK(e2);
        const h11 = bPar + (e1[0] * ke1[0] + e1[1] * ke1[1] + e1[2] * ke1[2]);
        const h22 = bPar + (e2[0] * ke2[0] + e2[1] * ke2[1] + e2[2] * ke2[2]);
        const h12 = e1[0] * ke2[0] + e1[1] * ke2[1] + e1[2] * ke2[2];

        const mean = 0.5 * (h11 + h22);
        const halfDiff = 0.5 * (h11 - h22);
        const radius = Math.hypot(halfDiff, h12);
        const lambda1 = mean - radius;
        const lambda2 = mean + radius;

        let v1x = 1;
        let v1y = 0;
        if (radius > 0) {
            if (halfDiff >= 0) {
                const denom = Math.hypot(h12, halfDiff + radius);
                v1x = -h12 / denom;
                v1y = (halfDiff + radius) / denom;
            } else {
                const denom = Math.hypot(radius - halfDiff, h12);
                v1x = (radius - halfDiff) / denom;
                v1y = -h12 / denom;
            }
        }
        return { e1, e2, g1, g2, lambda1, lambda2, v1x, v1y };
    };

    const invSqrt3 = 1 / Math.sqrt(3);
    const seeds: Vector3Tuple[] = [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
        [invSqrt3, invSqrt3, invSqrt3],
        [invSqrt3, invSqrt3, -invSqrt3],
        [invSqrt3, -invSqrt3, invSqrt3],
        [invSqrt3, -invSqrt3, -invSqrt3],
        [-invSqrt3, invSqrt3, invSqrt3],
        [-invSqrt3, invSqrt3, -invSqrt3],
        [-invSqrt3, -invSqrt3, invSqrt3],
        [-invSqrt3, -invSqrt3, -invSqrt3],
        anisHat,
        [-anisHat[0], -anisHat[1], -anisHat[2]],
    ];
    const bHat = normalizeVec3([bxN, byN, bzN]);
    if (bHat !== null) {
        seeds.push(bHat, [-bHat[0], -bHat[1], -bHat[2]]);
        const bis1 = normalizeVec3([
            anisHat[0] + bHat[0],
            anisHat[1] + bHat[1],
            anisHat[2] + bHat[2],
        ]);
        const bis2 = normalizeVec3([
            -anisHat[0] + bHat[0],
            -anisHat[1] + bHat[1],
            -anisHat[2] + bHat[2],
        ]);
        if (bis1 !== null) seeds.push(bis1);
        if (bis2 !== null) seeds.push(bis2);
    }

    const relaxSeed = (start: Vector3Tuple): { m: Vector3Tuple; e: number; lambdaMin: number } => {
        let m = start;
        let eCur = energy(m);
        let lambdaMin = 0;

        for (let iter = 0; iter < 50; iter++) {
            const model = evalTangentModel(m);
            if (model === null) {
                break;
            }
            const { e1, e2, g1, g2, lambda1, lambda2, v1x, v1y } = model;
            lambdaMin = lambda1;
            const gNorm = Math.hypot(g1, g2);
            if (!Number.isFinite(gNorm)) {
                break;
            }
            if (gNorm <= 1e-14 && lambda1 >= -1e-13) {
                break;
            }

            // Escape exact or near-stationary saddle points / energy maxima along negative-curvature eigenvector
            if (gNorm <= 1e-12 && lambda1 < -1e-13) {
                const signPref = g1 * v1x + g2 * v1y <= 0 ? 1 : -1;
                const ux = v1x * e1[0] + v1y * e2[0];
                const uy = v1x * e1[1] + v1y * e2[1];
                const uz = v1x * e1[2] + v1y * e2[2];
                let step = 0.5;
                let escaped = false;
                for (let bt = 0; bt < 30 && !escaped; bt++) {
                    for (const sgn of [signPref, -signPref] as const) {
                        const cand = normalizeVec3([
                            m[0] + sgn * step * ux,
                            m[1] + sgn * step * uy,
                            m[2] + sgn * step * uz,
                        ]);
                        if (cand !== null) {
                            const eCand = energy(cand);
                            if (eCand < eCur) {
                                m = cand;
                                eCur = eCand;
                                escaped = true;
                                break;
                            }
                        }
                    }
                    step *= 0.5;
                }
                if (!escaped) {
                    break;
                }
                continue;
            }

            // Damped 2x2 Riemannian Newton step (unshifted when H is strictly positive definite)
            const v2x = -v1y;
            const v2y = v1x;
            const gEig1 = g1 * v1x + g2 * v1y;
            const gEig2 = g1 * v2x + g2 * v2y;
            const shift = lambda1 < 1e-12 ? -lambda1 + Math.max(1e-8, 0.5 * gNorm) : 0;
            let dt1 = -gEig1 / (lambda1 + shift);
            let dt2 = -gEig2 / (lambda2 + shift);
            const dtNorm = Math.hypot(dt1, dt2);
            if (dtNorm > 0.8) {
                const cap = 0.8 / dtNorm;
                dt1 *= cap;
                dt2 *= cap;
            }

            const t1 = dt1 * v1x + dt2 * v2x;
            const t2 = dt1 * v1y + dt2 * v2y;
            const dirDeriv = g1 * t1 + g2 * t2;
            const dx = t1 * e1[0] + t2 * e2[0];
            const dy = t1 * e1[1] + t2 * e2[1];
            const dz = t1 * e1[2] + t2 * e2[2];

            let alpha = 1;
            let accepted = false;
            for (let bt = 0; bt < 35; bt++) {
                const cand = normalizeVec3([
                    m[0] + alpha * dx,
                    m[1] + alpha * dy,
                    m[2] + alpha * dz,
                ]);
                if (cand !== null) {
                    const eCand = energy(cand);
                    if (eCand <= eCur + 1e-4 * alpha * dirDeriv && eCand < eCur) {
                        m = cand;
                        eCur = eCand;
                        accepted = true;
                        break;
                    }
                }
                alpha *= 0.5;
            }

            if (!accepted) {
                // Fallback steepest-descent probe near float64 machine-precision floor
                const sdX = -(g1 * e1[0] + g2 * e2[0]);
                const sdY = -(g1 * e1[1] + g2 * e2[1]);
                const sdZ = -(g1 * e1[2] + g2 * e2[2]);
                let sdStep = 0.5 / Math.max(1, gNorm);
                for (let bt = 0; bt < 30; bt++) {
                    const cand = normalizeVec3([
                        m[0] + sdStep * sdX,
                        m[1] + sdStep * sdY,
                        m[2] + sdStep * sdZ,
                    ]);
                    if (cand !== null) {
                        const eCand = energy(cand);
                        if (eCand < eCur) {
                            m = cand;
                            eCur = eCand;
                            accepted = true;
                            break;
                        }
                    }
                    sdStep *= 0.5;
                }
                if (!accepted) {
                    break;
                }
            }
        }

        const finalModel = evalTangentModel(m);
        if (finalModel !== null) {
            lambdaMin = finalModel.lambda1;
        }
        return { m, e: eCur, lambdaMin };
    };

    let best = relaxSeed(seeds[0]!);
    for (let i = 1; i < seeds.length; i++) {
        const cand = relaxSeed(seeds[i]!);
        if (cand.e < best.e - 1e-14) {
            best = cand;
        } else if (Math.abs(cand.e - best.e) <= 1e-14 && cand.lambdaMin < best.lambdaMin) {
            best = cand;
        }
    }

    const stiffness = scale * Math.max(0, best.lambdaMin);
    return Number.isFinite(stiffness) ? stiffness : undefined;
}

/**
 * Generates a ready-to-run MuMax3 (.mx3) simulation script in strict SI units.
 */
export function generateMx3Script(input: Mx3CodegenInput): Mx3CodegenOutput {
    const { grid, material } = input;
    const pbcX = grid.PBC_x ?? 0;
    const pbcY = grid.PBC_y ?? 0;
    const pbcZ = grid.PBC_z ?? 0;
    const edgeSmooth = grid.edgeSmooth ?? 0;
    const anisRaw: Vector3Tuple = material.anisU ?? [0, 0, 1];
    const dInd = material.D_ind ?? 0;
    const dBulk = material.D_bulk ?? 0;

    if (
        !isPositiveInteger(grid.Nx) ||
        !isPositiveInteger(grid.Ny) ||
        !isPositiveInteger(grid.Nz) ||
        !isPositiveFinite(grid.dx) ||
        !isPositiveFinite(grid.dy) ||
        !isPositiveFinite(grid.dz) ||
        !isNonNegativeInteger(pbcX) ||
        !isNonNegativeInteger(pbcY) ||
        !isNonNegativeInteger(pbcZ) ||
        !isNonNegativeInteger(edgeSmooth) ||
        !isPositiveFinite(material.M_s) ||
        !isPositiveFinite(material.A_ex) ||
        !isFiniteNumber(material.K_u1) ||
        !isFiniteNumber(dInd) ||
        !isFiniteNumber(dBulk) ||
        !isNonNegativeFinite(material.alpha)
    ) {
        return {
            valid: false,
            script: '',
            blocks: { header: '' },
            warnings: ['Invalid grid or material input parameters for .mx3 code generation'],
        };
    }

    if (dInd !== 0 && dBulk !== 0) {
        return {
            valid: false,
            script: '',
            blocks: { header: '' },
            warnings: [
                'MuMax3 cannot enable interfacial DMI (Dind) and bulk DMI (Dbulk) simultaneously (engine/exchange.go fatal error); set either D_ind or D_bulk to 0.',
            ],
        };
    }

    const anisHat = normalizeVec3(anisRaw);
    if (anisHat === null) {
        return {
            valid: false,
            script: '',
            blocks: { header: '' },
            warnings: ['Uniaxial anisotropy axis anisU must be a finite non-zero vector'],
        };
    }

    if (
        material.B_ext !== undefined &&
        (!isFiniteNumber(material.B_ext[0]) ||
            !isFiniteNumber(material.B_ext[1]) ||
            !isFiniteNumber(material.B_ext[2]))
    ) {
        return {
            valid: false,
            script: '',
            blocks: { header: '' },
            warnings: ['External bias field B_ext components must be finite numbers in Tesla'],
        };
    }

    const warnings: string[] = [];

    // Pre-validate optional Orbital Torque (OT) so uniform field-like B_OT_FL can be folded once
    // into B_ext without ever emitting a duplicate B_OT_FL := Mul(..., p_OT) custom-field term.
    let otPrecalc: ReturnType<typeof computeOrbitalTorque> | null = null;
    let bOtFlVec: Vector3Tuple = [0, 0, 0];
    if (input.ot !== undefined) {
        otPrecalc = computeOrbitalTorque({
            M_s: material.M_s,
            t_FM: input.ot.t_FM,
            J: input.ot.J,
            theta_OH: input.ot.theta_OH,
            T_int: input.ot.T_int,
            eta_LS: input.ot.eta_LS,
            eta_FL_OT: input.ot.eta_FL_OT,
            theta_SH: input.sot?.theta_SH,
            p_vec: input.ot.p_vec,
        });
        if (
            !otPrecalc.valid ||
            otPrecalc.xi_OT.value === null ||
            otPrecalc.B_DL_OT.value === null ||
            otPrecalc.B_FL_OT.value === null ||
            otPrecalc.p_hat === null
        ) {
            return {
                valid: false,
                script: '',
                blocks: { header: '' },
                warnings: otPrecalc.warnings,
            };
        }
        warnings.push(...otPrecalc.warnings);
        bOtFlVec = [
            normalizeZero(otPrecalc.B_FL_OT.value * otPrecalc.p_hat[0]),
            normalizeZero(otPrecalc.B_FL_OT.value * otPrecalc.p_hat[1]),
            normalizeZero(otPrecalc.B_FL_OT.value * otPrecalc.p_hat[2]),
        ];
    }

    const headerLines: string[] = [
        '// --- MuMax3 Core Geometry & Material Setup (SI Units) ---',
        `SetGridsize(${grid.Nx}, ${grid.Ny}, ${grid.Nz}) // Finite-difference cell counts (Nx, Ny, Nz)`,
        `SetCellsize(${fmtCellStep(grid.dx, grid.Nx)}, ${fmtCellStep(grid.dy, grid.Ny)}, ${fmtCellStep(grid.dz, grid.Nz)}) // Unit: m`,
    ];

    if (pbcX > 0 || pbcY > 0 || pbcZ > 0) {
        headerLines.push(
            `SetPBC(${pbcX}, ${pbcY}, ${pbcZ}) // Periodic demag image repeats per side (0 = open BC)`,
        );
    }
    if (edgeSmooth > 0) {
        headerLines.push(`EdgeSmooth = ${edgeSmooth} // Geometry sub-sampling count per axis`);
    }

    if (material.gamma !== undefined && material.gamma.mode !== 'mumax3') {
        const gammaRes = resolveGammaLL(material.gamma);
        if (gammaRes.status !== 'ok' || gammaRes.value === null) {
            return {
                valid: false,
                script: '',
                blocks: { header: '' },
                warnings: [gammaRes.reason ?? 'Invalid gamma configuration'],
            };
        }
        headerLines.push(`GammaLL = ${fmt(gammaRes.value)} // Unit: rad/(s*T)`);
    }

    headerLines.push(`Msat = ${fmt(material.M_s)} // Unit: A/m`);
    headerLines.push(`Aex = ${fmt(material.A_ex)} // Unit: J/m`);
    headerLines.push(`Ku1 = ${fmt(material.K_u1)} // Unit: J/m^3`);
    headerLines.push(
        `AnisU = vector(${fmt(anisHat[0])}, ${fmt(anisHat[1])}, ${fmt(anisHat[2])}) // Unit vector: uniaxial easy-axis direction`,
    );

    if (dInd !== 0) {
        headerLines.push(
            `Dind = ${fmt(dInd)} // Unit: J/m^2 (interfacial DMI; Dind > 0 favors outward Neel for -z core)`,
        );
    }
    if (dBulk !== 0) {
        headerLines.push(`Dbulk = ${fmt(dBulk)} // Unit: J/m^2 (bulk chiral DMI)`);
    }
    headerLines.push(`alpha = ${fmt(material.alpha)} // Dimensionless Gilbert damping`);

    const baseBext: Vector3Tuple = material.B_ext ?? [0, 0, 0];
    const netStaticBext: Vector3Tuple = [
        normalizeZero(baseBext[0] + bOtFlVec[0]),
        normalizeZero(baseBext[1] + bOtFlVec[1]),
        normalizeZero(baseBext[2] + bOtFlVec[2]),
    ];
    const hasOtFl = bOtFlVec[0] !== 0 || bOtFlVec[1] !== 0 || bOtFlVec[2] !== 0;

    if (
        input.fmr === undefined &&
        (netStaticBext[0] !== 0 || netStaticBext[1] !== 0 || netStaticBext[2] !== 0)
    ) {
        const bExtComment = hasOtFl
            ? '// Unit: T (folds uniform field-like OT B_OT_FL once; zero custom-field double-counting)'
            : '// Unit: T';
        headerLines.push(
            `B_ext = vector(${fmt(netStaticBext[0])}, ${fmt(netStaticBext[1])}, ${fmt(netStaticBext[2])}) ${bExtComment}`,
        );
    }

    if (input.thermal !== undefined) {
        if (!isNonNegativeFinite(input.thermal.Temp)) {
            return {
                valid: false,
                script: '',
                blocks: { header: '' },
                warnings: ['Thermal bath temperature Temp must be finite and >= 0'],
            };
        }
        if (
            input.thermal.thermSeed !== undefined &&
            !Number.isSafeInteger(input.thermal.thermSeed)
        ) {
            return {
                valid: false,
                script: '',
                blocks: { header: '' },
                warnings: ['thermSeed must be a safe integer'],
            };
        }
        if (
            input.thermal.fixDt !== undefined &&
            !isPositiveFinite(input.thermal.fixDt)
        ) {
            return {
                valid: false,
                script: '',
                blocks: { header: '' },
                warnings: ['Thermal FixDt must be finite and > 0'],
            };
        }
        if (input.thermal.Temp > 0) {
            headerLines.push(`Temp = ${fmt(input.thermal.Temp)} // Unit: K`);
            if (input.thermal.thermSeed !== undefined) {
                headerLines.push(`ThermSeed(${input.thermal.thermSeed}) // Integer RNG seed`);
            }
            headerLines.push(
                'SetSolver(2) // Classic Heun stochastic solver (SetSolver(6) RK56 also supported for adaptive thermal runs)',
            );
            if (input.thermal.fixDt !== undefined) {
                headerLines.push(`FixDt = ${fmt(input.thermal.fixDt)} // Unit: s`);
            } else {
                warnings.push(
                    'Temp > 0 specified without FixDt: set an explicit FixDt > 0 in MuMax3 for stochastic Langevin integration.',
                );
            }
        }
    }

    const headerBlock = headerLines.join('\n');
    const blocks: Mx3CodegenOutput['blocks'] = { header: headerBlock };
    const sectionBlocks: string[] = [headerBlock];

    // Optional SOT block
    const usesNativeSlon =
        input.sot !== undefined && (input.sot.mode === 'slonczewski' || input.sot.mode === 'both');
    const hasMtj = input.mtj !== undefined;
    const hasZhangLi = input.zhangLi !== undefined;
    let emittedRemoveCustomFields = false;

    if (input.sot !== undefined) {
        const pos = input.sot.fixedLayerPosition ?? 'TOP';
        if (
            (input.sot.mode !== 'slonczewski' &&
                input.sot.mode !== 'custom-field' &&
                input.sot.mode !== 'both') ||
            (pos !== 'TOP' && pos !== 'BOTTOM')
        ) {
            return {
                valid: false,
                script: '',
                blocks: { header: headerBlock },
                warnings: ['Invalid SOT mode or fixedLayerPosition for .mx3 code generation'],
            };
        }

        const sotCalc = computeSot({
            M_s: material.M_s,
            t_FM: input.sot.t_FM,
            J: input.sot.J,
            theta_SH: input.sot.theta_SH,
            eta_FL: input.sot.eta_FL,
            alpha: material.alpha,
            p_vec: input.sot.p_vec,
            useCustomField: input.sot.mode === 'custom-field' || input.sot.mode === 'both',
            enableZhangLi: hasZhangLi && usesNativeSlon,
            disableZhangLiTorque: !hasZhangLi,
        });

        if (
            !sotCalc.valid ||
            sotCalc.B_DL.value === null ||
            sotCalc.B_FL.value === null ||
            sotCalc.slonczewskiMapping.Pol.value === null ||
            sotCalc.slonczewskiMapping.EpsilonPrime.value === null ||
            sotCalc.p_hat === null
        ) {
            return {
                valid: false,
                script: '',
                blocks: { header: headerBlock },
                warnings: sotCalc.warnings,
            };
        }

        warnings.push(...sotCalc.warnings);
        if (hasMtj && input.sot.mode === 'slonczewski') {
            warnings.push(
                'MuMax3 shared Slonczewski register conflict: interfacial SOT (Lambda = 1) and perpendicular MTJ STT (Lambda != 1) cannot both use native Slonczewski registers simultaneously; switch SOT to custom-field mode.',
            );
        }
        const signedBDL = sotCalc.B_DL.value;
        const signedBFL = sotCalc.B_FL.value;

        if (input.sot.mode === 'slonczewski') {
            if (pos === 'BOTTOM') {
                warnings.push(
                    'MuMax3 FIXEDLAYER_BOTTOM polarity note: cuda/slonczewski2.cu negates J_z relative to FIXEDLAYER_TOP, flipping the damping-like torque to -B_DL * [m x (p x m)] (opposite to custom AddFieldTerm B_SOT_DL = B_DL * (m x p_hat)).',
                );
            }
            if (sotCalc.slonczewskiMapping.Pol.value === 0 && input.sot.J !== 0) {
                warnings.push(
                    'MuMax3 engine/torque.go panics if J != 0 while Pol == 0 ("spin polarization should not be 0"); emitted J = vector(0, 0, 0) because native Slonczewski SOT vanishes at theta_SH = 0.',
                );
            }
            const sotLines = buildSotSlonczewskiLines({
                pol: sotCalc.slonczewskiMapping.Pol.value,
                epsPrime: sotCalc.slonczewskiMapping.EpsilonPrime.value,
                t_FM: input.sot.t_FM,
                pHat: sotCalc.p_hat,
                J: input.sot.J,
                pos,
                emitDisableZhangLi: !hasZhangLi && !hasMtj,
            });
            blocks.sot = sotLines.join('\n');
            sectionBlocks.push(blocks.sot);
        } else if (input.sot.mode === 'custom-field') {
            if (input.sot.fixedLayerPosition === 'BOTTOM') {
                warnings.push(
                    'SOT custom-field mode ignores fixedLayerPosition = BOTTOM (which only affects native Slonczewski via J_z negation in cuda/slonczewski2.cu); AddFieldTerm uses canonical B_SOT_DL = B_DL * (m x p_hat) matching FIXEDLAYER_TOP.',
                );
            }
            const emitRemove = otPrecalc !== null && !emittedRemoveCustomFields;
            if (emitRemove) {
                emittedRemoveCustomFields = true;
            }
            const sotLines = buildSotCustomFieldLines({
                bDL: signedBDL,
                bFL: signedBFL,
                pHat: sotCalc.p_hat,
                emitRemoveCustomFields: emitRemove,
            });
            blocks.sot = sotLines.join('\n');
            sectionBlocks.push(blocks.sot);
        } else if (input.sot.mode === 'both') {
            if (pos === 'BOTTOM') {
                warnings.push(
                    'SOT dual-mode polarity alignment: cuda/slonczewski2.cu negates J_z when FixedLayerPosition == FIXEDLAYER_BOTTOM; the commented alternative Slonczewski block sets J_z = -J to match the active AddFieldTerm torque polarity (+B_DL * [m x (p x m)]).',
                );
            }
            const emitRemove = otPrecalc !== null && !emittedRemoveCustomFields;
            if (emitRemove) {
                emittedRemoveCustomFields = true;
            }
            const activeCustom = buildSotCustomFieldLines({
                bDL: signedBDL,
                bFL: signedBFL,
                pHat: sotCalc.p_hat,
                emitRemoveCustomFields: emitRemove,
            });
            const altJ = pos === 'BOTTOM' ? normalizeZero(-input.sot.J) : input.sot.J;
            const altHeader =
                pos === 'BOTTOM'
                    ? '// [Alternative Native Slonczewski Mapping (J_z = -J for FIXEDLAYER_BOTTOM polarity equivalence)]'
                    : '// [Alternative Native Slonczewski Mapping]';
            const altSlon = buildSotSlonczewskiLines({
                pol: sotCalc.slonczewskiMapping.Pol.value,
                epsPrime: sotCalc.slonczewskiMapping.EpsilonPrime.value,
                t_FM: input.sot.t_FM,
                pHat: sotCalc.p_hat,
                J: altJ,
                pos,
                emitDisableZhangLi: true,
                negatedForBottomEquivalence: pos === 'BOTTOM',
            }).map((line, idx) => (idx === 0 ? altHeader : line.startsWith('// ') ? line : `// ${line}`));
            blocks.sot = [...activeCustom, '', ...altSlon].join('\n');
            sectionBlocks.push(blocks.sot);
        }
    }

    // Optional Perpendicular MTJ Slonczewski STT block (Lambda != 1)
    if (input.mtj !== undefined) {
        const mtjPos = input.mtj.fixedLayerPosition ?? 'TOP';
        const mtjCalc = computeMtjSlonczewski({
            M_s: material.M_s,
            t_FM: input.mtj.t_FM,
            J_z: input.mtj.J_z,
            Pol: input.mtj.Pol,
            Lambda: input.mtj.Lambda,
            EpsilonPrime: input.mtj.EpsilonPrime,
            p_vec: input.mtj.p_vec,
            fixedLayerPosition: mtjPos,
            alpha: material.alpha,
        });
        if (!mtjCalc.valid || mtjCalc.p_hat === null) {
            return {
                valid: false,
                script: '',
                blocks,
                warnings: mtjCalc.warnings,
            };
        }
        warnings.push(...mtjCalc.warnings);
        if (hasZhangLi) {
            const mtjZlConflict = checkSpintronicsRegisterConflict({
                enableSlonczewski: true,
                enableZhangLi: true,
                disableSlonczewskiTorque: false,
                disableZhangLiTorque: false,
            });
            if (
                mtjZlConflict.hasConflict &&
                mtjZlConflict.warning &&
                !warnings.includes(mtjZlConflict.warning)
            ) {
                warnings.push(mtjZlConflict.warning);
            }
        }
        const mtjLines: string[] = [
            '// --- Perpendicular MTJ Slonczewski STT (MuMax3 Native Asymmetric Mode) ---',
        ];
        if (!hasZhangLi) {
            mtjLines.push('DisableZhangLiTorque = true');
        }
        const mtjZeroPolNonZeroJ = input.mtj.Pol === 0 && input.mtj.J_z !== 0;
        mtjLines.push(
            `Lambda = ${fmt(input.mtj.Lambda)} // Slonczewski angular asymmetry parameter`,
            `Pol = ${fmt(input.mtj.Pol)} // Tunnel spin polarization P`,
            `EpsilonPrime = ${fmt(input.mtj.EpsilonPrime ?? 0)} // Secondary field-like Slonczewski parameter`,
            `FreeLayerThickness = ${fmt(input.mtj.t_FM)} // Unit: m`,
            `FixedLayerPosition = ${mtjPos === 'BOTTOM' ? 'FIXEDLAYER_BOTTOM' : 'FIXEDLAYER_TOP'}`,
            `FixedLayer = vector(${fmt(mtjCalc.p_hat[0])}, ${fmt(mtjCalc.p_hat[1])}, ${fmt(mtjCalc.p_hat[2])}) // Unit reference-layer direction`,
            mtjZeroPolNonZeroJ
                ? `J = vector(0, 0, 0) // Guarded from J_z = ${fmt(input.mtj.J_z)} A/m^2: MuMax3 engine/torque.go asserts Pol != 0 when J != 0`
                : `J = vector(0, 0, ${fmt(input.mtj.J_z)}) // Perpendicular tunnel current density, Unit: A/m^2`,
        );
        blocks.mtj = mtjLines.join('\n');
        sectionBlocks.push(blocks.mtj);
    }

    // Optional Orbital Torque (OT) block (strictly free of B_OT_FL := Mul(..., p_OT) double-counting)
    if (otPrecalc !== null && input.ot !== undefined && otPrecalc.p_hat !== null) {
        const bDlOtVal = otPrecalc.B_DL_OT.value!;
        const bDlVec: Vector3Tuple = [
            normalizeZero(bDlOtVal * otPrecalc.p_hat[0]),
            normalizeZero(bDlOtVal * otPrecalc.p_hat[1]),
            normalizeZero(bDlOtVal * otPrecalc.p_hat[2]),
        ];
        const otLines: string[] = [
            '// --- Orbital Torque (OT via Decoupled Custom AddFieldTerm; Experimental) ---',
            `// xi_OT = theta_OH * T_int * eta_LS = ${fmt(otPrecalc.xi_OT.value!)}, J = ${fmt(input.ot.J)} A/m^2, t_FM = ${fmt(input.ot.t_FM)} m`,
            '// Uniform field-like B_OT_FL is folded once into B_ext without adding a duplicate field-like custom term.',
        ];
        if (!emittedRemoveCustomFields) {
            otLines.push('RemoveCustomFields()');
            emittedRemoveCustomFields = true;
        }
        otLines.push(
            `AddFieldTerm(Cross(m, ConstVector(${fmt(bDlVec[0])}, ${fmt(bDlVec[1])}, ${fmt(bDlVec[2])}))) // B_OT_DL = B_DL_OT * (m x p_hat), Unit: T`,
        );
        blocks.ot = otLines.join('\n');
        sectionBlocks.push(blocks.ot);
    }

    // Optional Bulk Zhang-Li block
    if (input.zhangLi !== undefined) {
        const { J_vec, Pol } = input.zhangLi;
        const xi = input.zhangLi.xi ?? 0;
        if (
            !isFiniteNumber(J_vec[0]) ||
            !isFiniteNumber(J_vec[1]) ||
            !isFiniteNumber(J_vec[2]) ||
            !isFiniteNumber(Pol) ||
            !isFiniteNumber(xi)
        ) {
            return {
                valid: false,
                script: '',
                blocks,
                warnings: ['Invalid Zhang-Li J_vec, Pol, or xi parameters'],
            };
        }

        const conflict = checkSpintronicsRegisterConflict({
            enableSlonczewski: input.sot?.mode === 'slonczewski' || hasMtj,
            enableZhangLi: true,
            disableSlonczewskiTorque: input.sot?.mode !== 'slonczewski' && !hasMtj,
            disableZhangLiTorque: false,
        });
        if (conflict.hasConflict && conflict.warning && !warnings.includes(conflict.warning)) {
            warnings.push(conflict.warning);
        }

        const zlLines: string[] = ['// --- Bulk Intralayer Zhang-Li STT ---'];
        if (input.sot?.mode !== 'slonczewski' && !hasMtj) {
            zlLines.push('DisableSlonczewskiTorque = true');
        } else {
            zlLines.push(
                '// WARNING: Overwrites global Pol and J set in Native Slonczewski block above; use SOT custom-field mode to combine SOT + Zhang-Li',
            );
        }
        const zlHasNonZeroJ = J_vec[0] !== 0 || J_vec[1] !== 0 || J_vec[2] !== 0;
        const zlZeroPolNonZeroJ = Pol === 0 && zlHasNonZeroJ;
        if (zlZeroPolNonZeroJ) {
            warnings.push(
                'MuMax3 engine/torque.go panics if J != 0 while Pol == 0 ("spin polarization should not be 0"); emitted J = vector(0, 0, 0) because Zhang-Li STT vanishes at Pol = 0.',
            );
        }
        zlLines.push(`Pol = ${fmt(Pol)} // Dimensionless carrier spin polarization`);
        zlLines.push(`xi = ${fmt(xi)} // Dimensionless non-adiabaticity parameter`);
        zlLines.push(
            zlZeroPolNonZeroJ
                ? `J = vector(0, 0, 0) // Guarded from (${fmt(J_vec[0])}, ${fmt(J_vec[1])}, ${fmt(J_vec[2])}) A/m^2: MuMax3 engine/torque.go asserts Pol != 0 when J != 0`
                : `J = vector(${fmt(J_vec[0])}, ${fmt(J_vec[1])}, ${fmt(J_vec[2])}) // Unit: A/m^2`,
        );
        blocks.zhangLi = zlLines.join('\n');
        sectionBlocks.push(blocks.zhangLi);
    }

    // Optional Broadband FMR Sinc-Pulse block
    if (input.fmr !== undefined) {
        const { B_static, B_rf, f_max, t_0, dt_sample, T_total } = input.fmr;
        const rfDirRaw: Vector3Tuple = input.fmr.rfDirection ?? [1, 0, 0];
        const rfHat = normalizeVec3(rfDirRaw);

        if (
            rfHat === null ||
            !isFiniteNumber(B_static[0]) ||
            !isFiniteNumber(B_static[1]) ||
            !isFiniteNumber(B_static[2]) ||
            !isFiniteNumber(B_rf) ||
            !isPositiveFinite(f_max) ||
            !isNonNegativeFinite(t_0) ||
            !isPositiveFinite(dt_sample) ||
            !isPositiveFinite(T_total)
        ) {
            return {
                valid: false,
                script: '',
                blocks,
                warnings: ['Invalid FMR sinc-pulse parameters for .mx3 code generation'],
            };
        }

        const px = 2 * pbcX + 1;
        const py = 2 * pbcY + 1;
        const pz = 2 * pbcZ + 1;
        const lxEff = px * grid.Nx * grid.dx;
        const lyEff = py * grid.Ny * grid.dy;
        const lzEff = pz * grid.Nz * grid.dz;
        let demag;
        if (isPositiveFinite(lxEff) && isPositiveFinite(lyEff) && isPositiveFinite(lzEff)) {
            demag = computeAharoniPrism(lxEff, lyEff, lzEff);
        } else {
            // Normalize each factor into (0, 1] so extreme prism dimensions (e.g. tall Z-rods)
            // never overflow into a spurious thin-film (0, 0, 1) fallback.
            const maxP = Math.max(px, py, pz);
            const maxN = Math.max(grid.Nx, grid.Ny, grid.Nz);
            const maxD = Math.max(grid.dx, grid.dy, grid.dz);
            const ax = Math.max(Number.MIN_VALUE, (px / maxP) * (grid.Nx / maxN) * (grid.dx / maxD));
            const ay = Math.max(Number.MIN_VALUE, (py / maxP) * (grid.Ny / maxN) * (grid.dy / maxD));
            const az = Math.max(Number.MIN_VALUE, (pz / maxP) * (grid.Nz / maxN) * (grid.dz / maxD));
            demag = computeAharoniPrism(ax, ay, az);
        }
        const nxD = demag.Nx.value ?? 0;
        const nyD = demag.Ny.value ?? 0;
        const nzD = demag.Nz.value ?? 1;
        const dND = demag.dN.value ?? 1;

        const bK = Number.isFinite(2 * material.K_u1)
            ? (2 * material.K_u1) / material.M_s
            : 2 * (material.K_u1 / material.M_s);
        const bS = MU_0 * material.M_s;

        let fmrBKeff: number | undefined;
        let fmrBRef: number | undefined;
        if (Number.isFinite(bK) && Number.isFinite(bS)) {
            if (Math.abs(anisHat[2]) >= 1 - 1e-12 && Math.abs(nxD - nyD) <= 1e-6) {
                const candidateKeff = bK - dND * bS;
                if (Number.isFinite(candidateKeff)) {
                    fmrBKeff = candidateKeff;
                }
            } else {
                fmrBRef = resolveMacrospinMinStiffness3D(bK, anisHat, bS, nxD, nyD, nzD, B_static);
            }
        }
        if (fmrBKeff === undefined && fmrBRef === undefined) {
            return {
                valid: false,
                script: '',
                blocks,
                warnings: ['Effective static restoring field overflowed IEEE-754 double precision'],
            };
        }

        const fftDiag = computeFftWindowDiagnostics({
            dt_sample,
            T_total,
            f_max,
            B_rf,
            B_Keff: fmrBKeff,
            B_static,
            B_ref: fmrBRef,
            t_0,
        });
        if (!fftDiag.valid) {
            return {
                valid: false,
                script: '',
                blocks,
                warnings: fftDiag.warnings,
            };
        }
        warnings.push(...fftDiag.warnings);

        const sincTerm = 'B_rf * sinc(2*pi*f_max*(t-t_0))';
        const compExpr = (b0: number, rComp: number): string => {
            const cleanComp = normalizeZero(rComp);
            if (cleanComp === 0) {
                return fmt(b0);
            }
            if (b0 === 0) {
                if (cleanComp === 1) {
                    return sincTerm;
                }
                if (cleanComp === -1) {
                    return `-${sincTerm}`;
                }
                return `${fmt(cleanComp)} * ${sincTerm}`;
            }
            const absComp = Math.abs(cleanComp);
            const op = cleanComp < 0 ? '-' : '+';
            const magTerm = absComp === 1 ? sincTerm : `${fmt(absComp)} * ${sincTerm}`;
            return `${fmt(b0)} ${op} ${magTerm}`;
        };

        const effBStatic: Vector3Tuple = [
            normalizeZero(B_static[0] + bOtFlVec[0]),
            normalizeZero(B_static[1] + bOtFlVec[1]),
            normalizeZero(B_static[2] + bOtFlVec[2]),
        ];
        const bxExpr = compExpr(effBStatic[0], rfHat[0]);
        const byExpr = compExpr(effBStatic[1], rfHat[1]);
        const bzExpr = compExpr(effBStatic[2], rfHat[2]);

        const fmrLines: string[] = [
            '// --- Broadband FMR Sinc-Pulse Excitation ---',
            `B_rf := ${fmt(B_rf)} // Unit: T`,
            `f_max := ${fmt(f_max)} // Unit: Hz`,
            `t_0 := ${fmt(t_0)} // Unit: s`,
            `B_ext = vector(${bxExpr}, ${byExpr}, ${bzExpr}) // Unit: T`,
            `TableAutoSave(${fmt(dt_sample)}) // Unit: s`,
            `Run(${fmt(T_total)}) // Unit: s`,
        ];
        blocks.fmr = fmrLines.join('\n');
        sectionBlocks.push(blocks.fmr);
    } else {
        const workflowLines: string[] = [
            '// --- Optional Output, Relaxation & Time-Evolution Workflow (Uncomment as Needed) ---',
            '// OutputFormat = OVF2_BINARY // Compact 32-bit binary OVF 2.0 (or OVF1_BINARY / OVF2_TEXT)',
            '// m = Uniform(0, 0, 1) // Or: m = RandomMag() / m = NeelSkyrmion(1, -1)',
            '// Static equilibrium: uncomment ONE solver below (do NOT run both back-to-back unless refining):',
            '// relax() // Pick ONE: torque-driven LLG energy descent (safer from high-energy / random initial states)',
            '// minimize() // Pick ONE: fast conjugate-gradient energy minimizer (best near smooth local equilibria / field sweeps)',
            '// TableAdd(E_total)',
            '// TableAutoSave(1e-11) // Save scalar table every 10 ps (Unit: s)',
            '// AutoSave(m, 1e-10) // Save magnetization OVF snapshot every 100 ps (Unit: s)',
            '// run(10e-9) // Set run time to 10 ns, adjust as needed (Unit: s)',
        ];
        sectionBlocks.push(workflowLines.join('\n'));
    }

    return {
        valid: true,
        script: sectionBlocks.join('\n\n') + '\n',
        blocks,
        warnings,
    };
}
