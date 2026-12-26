/**
 * Demagnetizing tensor diagonal components (Nx, Ny, Nz) and shape anisotropy factor
 * dN = Nz - min(Nx, Ny) for extended thin films and finite rectangular prisms.
 *
 * Reference: A. Aharoni, "Demagnetizing factors for rectangular ferromagnetic prisms",
 * J. Appl. Phys. 83, 3432-3434 (1998).
 *
 * Numerical formulation: All logarithmic and radical differences in Aharoni Eq. (1)
 * are algebraically rationalized into cancellation-free positive-term log1p and
 * radical-sum expressions so extreme aspect ratios (e.g. 1e-10 to 1e10) preserve
 * Nx + Ny + Nz = 1 and remain free of 0/0 or Infinity - Infinity loss of significance.
 */

import {
    invalidResult,
    isPositiveFinite,
    okResult,
    type DemagFactorsResult,
    type DemagMode,
    type PrismDimensions,
} from './types.ts';

function evalFirstLogTerm(a: number, b: number, c: number, r_ab: number, r_bc: number, R: number): number {
    // Evaluates (b / c) * ln( (r_bc * (r_ab + a)) / (b * (R + a)) ) without 0 * Infinity
    // even when one or two edge lengths are subnormal (Number.MIN_VALUE).
    const cOverRbcB = c / (r_bc + b);
    const aOverRA = a / (R + a);
    const innerRatio = (a * (R * R + b * b)) / ((R + r_ab) * (r_ab * R + b * r_bc));
    const bracketScaled = (R + r_ab + a) / (R + r_ab) + (Number.isFinite(innerRatio) ? innerRatio : 0);
    // linearLimit === (b / c) * arg1
    const linearLimit = aOverRA * cOverRbcB * bracketScaled;
    if (linearLimit === 0) {
        return 0;
    }
    const cOverB = c / b;
    const arg1 = cOverB * linearLimit;

    if (arg1 >= 0 && arg1 < 1e-8) {
        return linearLimit * (1 - 0.5 * arg1);
    }
    const bOverC = b / c;
    if (bOverC === 0 || !Number.isFinite(bOverC)) {
        return 0;
    }
    if (Number.isFinite(arg1)) {
        return bOverC * Math.log1p(arg1);
    }
    // Direct ratio when b ~ c are both subnormal (so bOverC is O(1) while 1/b overflows):
    const directRatio = (r_bc / b) * ((r_ab + a) / (R + a));
    if (Number.isFinite(directRatio) && directRatio > 0) {
        return bOverC * Math.log(directRatio);
    }
    return bOverC * (Math.log((r_bc * (r_ab + a)) / (R + a)) - Math.log(b));
}

function evalSecondLogTerm(a: number, b: number, c: number, r_ac: number, r_bc: number, R: number): number {
    // Evaluates -(c / a) * ln( (r_ac * (r_bc + b)) / (c * (R + b)) ) without 0 * Infinity.
    const aOverRacC = a / (r_ac + c);
    // Group a / (r_ac * r_bc + c * R) = (a / r_ac) / (r_bc + (c / r_ac) * R) so subnormal a, c never 0/0!
    const aOverRac = r_ac > 0 ? a / r_ac : 0;
    const cOverRac = r_ac > 0 ? c / r_ac : 0;
    const secondPart = (aOverRac * b) / (r_bc + cOverRac * R);
    const bOverRB = b / (R + b);
    // linearLimit === -(c / a) * arg2
    const linearLimit = -bOverRB * (aOverRacC + secondPart);
    if (linearLimit === 0) {
        return 0;
    }
    const aOverC = a / c;
    const arg2 = -aOverC * linearLimit;

    if (arg2 >= 0 && arg2 < 1e-8) {
        return linearLimit * (1 - 0.5 * arg2);
    }
    const cOverA = c / a;
    if (cOverA === 0 || !Number.isFinite(cOverA)) {
        return 0;
    }
    if (Number.isFinite(arg2)) {
        return -cOverA * Math.log1p(arg2);
    }
    const directRatio = (r_ac / c) * ((r_bc + b) / (R + b));
    if (Number.isFinite(directRatio) && directRatio > 0) {
        return -cOverA * Math.log(directRatio);
    }
    return -cOverA * (Math.log((r_ac * (r_bc + b)) / (R + b)) - Math.log(c));
}

/**
 * Computes N_z(a, b, c) for normalized positive edge lengths (a, b, c) with max(a,b,c) = 1.
 */
function aharoniNzNormalized(a: number, b: number, c: number): number {
    const r_ab = Math.hypot(a, b);
    const r_ac = Math.hypot(a, c);
    const r_bc = Math.hypot(b, c);
    const R = Math.hypot(a, b, c);

    // 1. Dipolar solid-angle term: 2 * atan(a * b / (c * R))
    // Group (a / R) * b vs c? Wait: when a = c = MIN_VALUE and b = R = 1, a * b = MIN_VALUE and c * R = MIN_VALUE!
    const termAtan = 2 * Math.atan2((a / R) * b, c);

    // 2. First log pair: (b/c)*ln(r_bc*(r_ab+a)/(b*(R+a))) + (a <-> b)
    const logPair1 =
        evalFirstLogTerm(a, b, c, r_ab, r_bc, R) +
        evalFirstLogTerm(b, a, c, r_ab, r_ac, R);

    // 3. Second log pair: -(c/a)*ln(r_ac*(r_bc+b)/(c*(R+b))) + (a <-> b)
    const logPair2 =
        evalSecondLogTerm(a, b, c, r_ac, r_bc, R) +
        evalSecondLogTerm(b, a, c, r_bc, r_ac, R);

    // 4. Universal rationalized algebraic self-energy term with pre-grouped homogeneous ratios:
    const aOverRac = r_ac > 0 ? a / r_ac : 0;
    const cOverRac = r_ac > 0 ? c / r_ac : 0;
    const posTerm =
        (4 * b * c * aOverRac) /
        ((r_ac + r_bc + R + c) * (r_bc + cOverRac * R));
    const negTermA =
        (b * ((a * c) / (R + r_ab) + c * (a / (r_ac + a)))) /
        ((R + r_ac) * (r_ab + a));
    const negTermB =
        (a * ((b * c) / (R + r_ab) + c * (b / (r_bc + b)))) /
        ((R + r_bc) * (r_ab + b));
    const termAlg = (posTerm - negTermA - negTermB) / 3;

    const piNz = termAtan + logPair1 + logPair2 + termAlg;
    return Math.min(1, Math.max(0, piNz / Math.PI));
}

/**
 * Exact 2D infinite-prism limit N_z(a -> Infinity, b, c) for normalized cross-section
 * edge lengths (b, c) >= 0 with max(b, c) = 1, satisfying N_y + N_z = 1 identically.
 */
function aharoni2DRodNz(b: number, c: number): number {
    if (c === 0) {
        return 1;
    }
    if (b === 0) {
        return 0;
    }
    if (b < c) {
        const u = b / c;
        if (u < 1e-8) {
            return Math.min(1, Math.max(0, (u * (1.5 - Math.log(u))) / Math.PI));
        }
        const piNz =
            2 * Math.atan2(b, c) +
            0.5 * u * Math.log1p(1 / (u * u)) -
            (0.5 / u) * Math.log1p(u * u);
        return Math.min(1, Math.max(0, piNz / Math.PI));
    }
    const u = c / b;
    if (u < 1e-8) {
        return Math.min(1, Math.max(0, 1 - (u * (1.5 - Math.log(u))) / Math.PI));
    }
    const piNz =
        2 * Math.atan2(b, c) +
        (0.5 / u) * Math.log1p(u * u) -
        0.5 * u * Math.log1p(1 / (u * u));
    return Math.min(1, Math.max(0, piNz / Math.PI));
}

/**
 * Computes analytical Aharoni diagonal demagnetizing factors (Nx, Ny, Nz) for a
 * homogeneously magnetized rectangular prism of edge lengths (Lx, Ly, Lz) > 0.
 */
export function computeAharoniPrism(Lx: number, Ly: number, Lz: number): DemagFactorsResult {
    if (!isPositiveFinite(Lx) || !isPositiveFinite(Ly) || !isPositiveFinite(Lz)) {
        const err = invalidResult('Prism dimensions Lx, Ly, Lz must all be finite positive numbers (> 0)');
        return {
            mode: 'aharoni-prism',
            Nx: err,
            Ny: err,
            Nz: err,
            trace: err,
            dN: err,
        };
    }

    const maxDim = Math.max(Lx, Ly, Lz);
    const SLENDER_ROD_THRESHOLD = 1e-18;

    let NxVal: number;
    let NyVal: number;
    let NzVal: number;

    if (Lx === maxDim && Math.max(Ly, Lz) <= SLENDER_ROD_THRESHOLD * Lx) {
        // Ultra-slender rod along X: finite-length 3D corrections are O((L_perp / Lx)^2 ln(...)) < 1e-34,
        // whereas dividing Ly and Lz by Lx can underflow one or both into subnormals/zero and corrupt Ly / Lz.
        const m2 = Math.max(Ly, Lz);
        const b2 = Ly / m2;
        const c2 = Lz / m2;
        NxVal = 0;
        NyVal = aharoni2DRodNz(c2, b2);
        NzVal = aharoni2DRodNz(b2, c2);
    } else if (Ly === maxDim && Math.max(Lx, Lz) <= SLENDER_ROD_THRESHOLD * Ly) {
        const m2 = Math.max(Lx, Lz);
        const a2 = Lx / m2;
        const c2 = Lz / m2;
        NxVal = aharoni2DRodNz(c2, a2);
        NyVal = 0;
        NzVal = aharoni2DRodNz(a2, c2);
    } else if (Lz === maxDim && Math.max(Lx, Ly) <= SLENDER_ROD_THRESHOLD * Lz) {
        const m2 = Math.max(Lx, Ly);
        const a2 = Lx / m2;
        const b2 = Ly / m2;
        NxVal = aharoni2DRodNz(b2, a2);
        NyVal = aharoni2DRodNz(a2, b2);
        NzVal = 0;
    } else {
        const a = Lx / maxDim;
        const b = Ly / maxDim;
        const c = Lz / maxDim;
        NxVal = aharoniNzNormalized(b, c, a);
        NyVal = aharoniNzNormalized(c, a, b);
        NzVal = aharoniNzNormalized(a, b, c);
    }

    const traceVal = NxVal + NyVal + NzVal;
    const dNVal = NzVal - Math.min(NxVal, NyVal);

    return {
        mode: 'aharoni-prism',
        Nx: okResult(NxVal),
        Ny: okResult(NyVal),
        Nz: okResult(NzVal),
        trace: okResult(traceVal),
        dN: okResult(dNVal),
    };
}

/**
 * Computes diagonal demagnetizing factors and shape anisotropy factor dN = Nz - min(Nx, Ny)
 * in either 'thin-film' mode (Nx = 0, Ny = 0, Nz = 1, dN = 1) or 'aharoni-prism' mode.
 */
export function computeDemagFactors(
    mode: DemagMode = 'thin-film',
    dimensions?: PrismDimensions,
): DemagFactorsResult {
    if (mode === 'thin-film') {
        return {
            mode: 'thin-film',
            Nx: okResult(0),
            Ny: okResult(0),
            Nz: okResult(1),
            trace: okResult(1),
            dN: okResult(1),
        };
    }
    if (mode === 'aharoni-prism') {
        if (!dimensions) {
            const err = invalidResult('Prism dimensions (Lx, Ly, Lz) are required in aharoni-prism mode');
            return {
                mode: 'aharoni-prism',
                Nx: err,
                Ny: err,
                Nz: err,
                trace: err,
                dN: err,
            };
        }
        return computeAharoniPrism(dimensions.Lx, dimensions.Ly, dimensions.Lz);
    }
    const err = invalidResult(`Unsupported demagMode: ${String(mode)}`);
    return {
        mode,
        Nx: err,
        Ny: err,
        Nz: err,
        trace: err,
        dN: err,
    };
}
