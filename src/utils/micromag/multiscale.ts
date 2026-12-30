/**
 * Multiscale bridging converters:
 * 1. Crystallographic unit-cell magnetization: M_s = (Z_fu * mu_fu * mu_B) / V_uc [A/m].
 * 2. Atomistic spin-lattice Hamiltonian -> continuum micromagnetic parameters
 *    (M_s, A_ex, K_u1, D) across 2D ('honeycomb', 'triangular', 'square') and
 *    3D ('cubic', 'bcc', 'fcc', 'hexagonal') crystal lattices.
 *
 * First-principles Taylor-expansion derivation for normalized unit spins |s_i| = 1:
 *   For an isotropic lattice with nearest-neighbor coordination z, bond distance r_nn,
 *   site volume V_site, and undirected-bond energy multiplicity c_conv:
 *     - 2D lattices (V_site = A_site * t_z, sum_{j=1}^z u_{j,alpha} u_{j,beta} = (z/2) delta_{alpha,beta}):
 *         A_ex = c_conv * (z * J * r_nn^2) / (8 * V_site)
 *         D    = c_conv * (z * d * r_nn)   / (4 * V_site)
 *       giving:
 *         * square     (z = 4, A_site = a_0^2):                  A_ex = c_conv * J / (2 * t_z),             D = c_conv * d / (a_0 * t_z)
 *         * triangular (z = 6, A_site = (sqrt(3)/2) * a_0^2):    A_ex = c_conv * (sqrt(3)/2) * J / t_z,     D = c_conv * sqrt(3) * d / (a_0 * t_z)
 *         * honeycomb  (z = 3, A_site = (3*sqrt(3)/4)*r_nn^2):   A_ex = c_conv * J / (2 * sqrt(3) * t_z),  D = c_conv * d / (sqrt(3) * r_nn * t_z) = c_conv * d / (a_0 * t_z)
 *     - 3D cubic & close-packed lattices (sum_{j=1}^z (Delta r_j)_alpha (Delta r_j)_beta = (z/3) r_nn^2 delta_{alpha,beta}):
 *         A_ex = c_conv * (z * J * r_nn^2) / (12 * V_site)
 *         D    = c_conv * (z * d * r_nn)   / (6 * V_site)
 *       giving (in terms of conventional Bravais lattice constant a_0):
 *         * cubic      (z = 6,  r_nn = a_0,               V_site = a_0^3):       A_ex = c_conv * J / (2 * a_0),             D = c_conv * d / a_0^2
 *         * bcc        (z = 8,  r_nn = (sqrt(3)/2) * a_0, V_site = a_0^3 / 2):   A_ex = c_conv * J / a_0,                   D = c_conv * (4 / sqrt(3)) * d / a_0^2
 *         * fcc        (z = 12, r_nn = a_0 / sqrt(2),     V_site = a_0^3 / 4):   A_ex = c_conv * 2 * J / a_0,               D = c_conv * 4 * sqrt(2) * d / a_0^2
 *         * hexagonal  (z = 12, HCP t_z = c/2, V_site = (sqrt(3)/2)*a_0^2*t_z):  A_ex = c_conv * (2 / sqrt(3)) * J / t_z,   D = c_conv * (4 / sqrt(3)) * d / (a_0 * t_z)
 *                      (at ideal close-packed c/a = sqrt(8/3), t_z = sqrt(2/3)*a_0 => V_site = a_0^3 / sqrt(2), A_ex = c_conv * sqrt(2) * J / a_0, matching FCC at equal d_nn)
 *   Note that across every lattice and convention, Q_sp = |D| / (2 * A_ex) = |d| / (J * r_nn).
 */

import { MU_BOHR } from './constants.ts';
import {
    invalidResult,
    isFiniteNumber,
    isNonNegativeFinite,
    isPositiveFinite,
    okResult,
    type AtomisticConvention,
    type AtomisticInput,
    type AtomisticOutput,
    type LatticeLengthMode,
    type QuantityResult,
    type UnitCellMagnetizationInput,
} from './types.ts';

const DBL_MIN_NORMAL = 2.2250738585072014e-308;

/**
 * Computes continuum saturation magnetization M_s [A/m] from crystallographic unit-cell data:
 * M_s = (Z_fu * mu_fu * mu_B) / V_uc.
 */
export function computeUnitCellMagnetization(
    input: UnitCellMagnetizationInput,
): QuantityResult {
    if (!isPositiveFinite(input.Z_fu)) {
        return invalidResult('Formula units per unit cell Z_fu must be finite and > 0');
    }
    if (!isNonNegativeFinite(input.mu_fu)) {
        return invalidResult('Magnetic moment per formula unit mu_fu must be finite and >= 0');
    }
    if (!isPositiveFinite(input.V_uc)) {
        return invalidResult('Unit-cell volume V_uc [m^3] must be finite and > 0');
    }
    const rawProd = input.Z_fu * input.mu_fu * MU_BOHR;
    if (
        Number.isFinite(rawProd) &&
        (rawProd >= DBL_MIN_NORMAL || input.mu_fu === 0)
    ) {
        return okResult(rawProd / input.V_uc);
    }
    const zOverV = input.Z_fu / input.V_uc;
    return Number.isFinite(zOverV)
        ? okResult(zOverV * input.mu_fu * MU_BOHR)
        : okResult(input.Z_fu * (input.mu_fu / input.V_uc) * MU_BOHR);
}

function resolveConventionMetadata(convention: AtomisticConvention): {
    bondMultiplicity: 1 | 2;
    equation: string;
} | null {
    switch (convention) {
        case 'half-sum':
            return {
                bondMultiplicity: 1,
                equation:
                    'H = -(1/2) sum_{i != j} J s_i.s_j + (1/2) sum_{i != j} d_ij.(s_i x s_j) - k_u sum_i (s_i^z)^2',
            };
        case 'unique-bond':
            return {
                bondMultiplicity: 1,
                equation:
                    'H = -sum_{<i < j>} J s_i.s_j + sum_{<i < j>} d_ij.(s_i x s_j) - k_u sum_i (s_i^z)^2',
            };
        case 'double-sum':
            return {
                bondMultiplicity: 2,
                equation:
                    'H = -sum_{i != j} J s_i.s_j + sum_{i != j} d_ij.(s_i x s_j) - k_u sum_i (s_i^z)^2',
            };
        default:
            return null;
    }
}

/**
 * Converts microscopic Heisenberg spin-lattice parameters (J, d, k_u, mu_s, a, t_z)
 * in SI units into continuum micromagnetic parameters (M_s, A_ex, K_u1, D).
 */
export function convertAtomisticToContinuum(input: AtomisticInput): AtomisticOutput {
    const convMeta = resolveConventionMetadata(input.convention);
    const d_J = input.d_J ?? 0;
    const k_u_J = input.k_u_J ?? 0;
    const resolvedLengthMode: LatticeLengthMode =
        input.lengthMode ??
        input.honeycombLengthMode ??
        (input.lattice === 'honeycomb' ? 'bond' : 'lattice');

    const is2dLayered =
        input.lattice === 'square' ||
        input.lattice === 'triangular' ||
        input.lattice === 'honeycomb';
    const tzValid = is2dLayered
        ? isPositiveFinite(input.t_z)
        : input.lattice === 'hexagonal' && input.t_z !== undefined
          ? isPositiveFinite(input.t_z)
          : true;

    if (
        convMeta === null ||
        !isFiniteNumber(input.J_J) ||
        !isFiniteNumber(d_J) ||
        !isFiniteNumber(k_u_J) ||
        !isNonNegativeFinite(input.mu_s_bohr) ||
        !isPositiveFinite(input.a) ||
        !tzValid ||
        (resolvedLengthMode !== 'bond' && resolvedLengthMode !== 'lattice')
    ) {
        const reason =
            'Valid lattice, convention, finite J_J / d_J / k_u_J, mu_s_bohr >= 0, a > 0, and t_z > 0 (for 2D layered lattices or explicit HCP spacing) are required';
        const err = invalidResult(reason);
        return {
            valid: false,
            lattice: input.lattice,
            convention: input.convention,
            bondMultiplicity: convMeta?.bondMultiplicity ?? 1,
            hamiltonianEquation: convMeta?.equation ?? '',
            coordinationNumber: 0,
            a_0: err,
            r_nn: err,
            V_site: err,
            M_s: err,
            A_ex: err,
            K_u1: err,
            D: err,
        };
    }

    const cConv = convMeta.bondMultiplicity;
    const { J_J, mu_s_bohr, a } = input;
    const SQRT2 = Math.SQRT2;
    const SQRT3 = Math.sqrt(3);

    const eval2dVolume = (areaPrefactor: number, r: number, tz: number): number => {
        const r2 = r * r;
        if (Number.isFinite(r2) && r2 >= DBL_MIN_NORMAL) {
            return areaPrefactor * r2 * tz;
        }
        return areaPrefactor * (r * tz) * r;
    };

    const eval2dDmi = (prefactorD: number, r: number, tz: number): number => {
        if (d_J === 0) {
            return 0;
        }
        const rTz = r * tz;
        if (Number.isFinite(rTz) && rTz >= DBL_MIN_NORMAL) {
            return (prefactorD * d_J) / rTz;
        }
        return (prefactorD * (d_J / r)) / tz;
    };

    const eval3dCubeVolume = (volPrefactor: number, len: number): number => {
        const len2 = len * len;
        if (Number.isFinite(len2) && len2 >= DBL_MIN_NORMAL) {
            return volPrefactor * len2 * len;
        }
        return (volPrefactor * len) * len * len;
    };

    const eval3dDmi = (prefactorD: number, len: number): number => {
        if (d_J === 0) {
            return 0;
        }
        const len2 = len * len;
        if (Number.isFinite(len2) && len2 >= DBL_MIN_NORMAL) {
            return (prefactorD * d_J) / len2;
        }
        return (prefactorD * (d_J / len)) / len;
    };

    let z: number;
    let a_0: number;
    let r_nn: number;
    let V_site: number;
    let A_ex_val: number;
    let D_val: number;

    switch (input.lattice) {
        case 'square': {
            const tz = input.t_z!;
            z = 4;
            a_0 = a;
            r_nn = a;
            V_site = eval2dVolume(1, a_0, tz);
            A_ex_val = (0.5 * cConv) * (J_J / tz);
            D_val = eval2dDmi(cConv, a_0, tz);
            break;
        }
        case 'cubic': {
            z = 6;
            a_0 = a;
            r_nn = a;
            V_site = eval3dCubeVolume(1, a_0);
            A_ex_val = (0.5 * cConv) * (J_J / a_0);
            D_val = eval3dDmi(cConv, a_0);
            break;
        }
        case 'bcc': {
            // 2 magnetic sites per conventional a_0^3 cube, z = 8 body-diagonal bonds of length r_nn = (sqrt(3)/2)*a_0
            z = 8;
            a_0 = resolvedLengthMode === 'lattice' ? a : (2 / SQRT3) * a;
            r_nn = resolvedLengthMode === 'lattice' ? (0.5 * SQRT3) * a : a;
            V_site = eval3dCubeVolume(0.5, a_0);
            A_ex_val = cConv * (J_J / a_0);
            D_val = eval3dDmi((4 / SQRT3) * cConv, a_0);
            break;
        }
        case 'fcc': {
            // 4 magnetic sites per conventional a_0^3 cube, z = 12 face-diagonal bonds of length r_nn = a_0 / sqrt(2)
            z = 12;
            a_0 = resolvedLengthMode === 'lattice' ? a : SQRT2 * a;
            r_nn = resolvedLengthMode === 'lattice' ? a / SQRT2 : a;
            V_site = eval3dCubeVolume(0.25, a_0);
            A_ex_val = (2 * cConv) * (J_J / a_0);
            D_val = eval3dDmi(4 * SQRT2 * cConv, a_0);
            break;
        }
        case 'hexagonal': {
            // 3D HCP (2 sites per hexagonal cell with basal constant a_0 = d_nn_basal and monolayer spacing t_z = c/2;
            // defaults to ideal close-packed t_z = sqrt(2/3) * a_0 when t_z is omitted)
            z = 12;
            a_0 = a;
            r_nn = a;
            const tz = input.t_z !== undefined ? input.t_z : (SQRT2 / SQRT3) * a_0;
            V_site = eval2dVolume(0.5 * SQRT3, a_0, tz);
            A_ex_val = ((2 / SQRT3) * cConv) * (J_J / tz);
            D_val = eval2dDmi((4 / SQRT3) * cConv, a_0, tz);
            break;
        }
        case 'triangular': {
            const tz = input.t_z!;
            z = 6;
            a_0 = a;
            r_nn = a;
            V_site = eval2dVolume(0.5 * SQRT3, a_0, tz);
            A_ex_val = (0.5 * cConv * SQRT3) * (J_J / tz);
            D_val = eval2dDmi(cConv * SQRT3, a_0, tz);
            break;
        }
        case 'honeycomb': {
            const tz = input.t_z!;
            z = 3;
            a_0 = resolvedLengthMode === 'lattice' ? a : SQRT3 * a;
            r_nn = resolvedLengthMode === 'lattice' ? a / SQRT3 : a;
            // Primitive honeycomb unit cell contains 2 magnetic sites of total area (3*sqrt(3)/2)*r_nn^2,
            // so area per magnetic site is A_site = (3*sqrt(3)/4) * r_nn^2.
            V_site = eval2dVolume((3 * SQRT3) / 4, r_nn, tz);
            // Notice r_nn^2 cancels identically in A_ex on honeycomb:
            A_ex_val = (cConv / (2 * SQRT3)) * (J_J / tz);
            D_val = eval2dDmi(cConv / SQRT3, r_nn, tz);
            break;
        }
        default: {
            const err = invalidResult(`Unsupported lattice type: ${String(input.lattice)}`);
            return {
                valid: false,
                lattice: input.lattice,
                convention: input.convention,
                bondMultiplicity: cConv,
                hamiltonianEquation: convMeta.equation,
                coordinationNumber: 0,
                a_0: err,
                r_nn: err,
                V_site: err,
                M_s: err,
                A_ex: err,
                K_u1: err,
                D: err,
            };
        }
    }

    if (!isPositiveFinite(a_0) || !isPositiveFinite(r_nn) || !isPositiveFinite(V_site)) {
        const err = invalidResult('Computed site volume V_site overflowed or underflowed IEEE-754 precision');
        return {
            valid: false,
            lattice: input.lattice,
            convention: input.convention,
            bondMultiplicity: cConv,
            hamiltonianEquation: convMeta.equation,
            coordinationNumber: z,
            a_0: err,
            r_nn: err,
            V_site: err,
            M_s: err,
            A_ex: err,
            K_u1: err,
            D: err,
        };
    }

    const rawMuProd = mu_s_bohr * MU_BOHR;
    const M_s_val =
        mu_s_bohr === 0
            ? 0
            : Number.isFinite(rawMuProd) && rawMuProd >= DBL_MIN_NORMAL
              ? rawMuProd / V_site
              : mu_s_bohr * (MU_BOHR / V_site);
    const K_u1_val = k_u_J / V_site;
    if (
        !Number.isFinite(M_s_val) ||
        !Number.isFinite(A_ex_val) ||
        !Number.isFinite(K_u1_val) ||
        !Number.isFinite(D_val)
    ) {
        const err = invalidResult('Continuum micromagnetic parameters overflowed IEEE-754 double precision');
        return {
            valid: false,
            lattice: input.lattice,
            convention: input.convention,
            bondMultiplicity: cConv,
            hamiltonianEquation: convMeta.equation,
            coordinationNumber: z,
            a_0: err,
            r_nn: err,
            V_site: err,
            M_s: err,
            A_ex: err,
            K_u1: err,
            D: err,
        };
    }

    return {
        valid: true,
        lattice: input.lattice,
        convention: input.convention,
        bondMultiplicity: cConv,
        hamiltonianEquation: convMeta.equation,
        coordinationNumber: z,
        a_0: okResult(a_0),
        r_nn: okResult(r_nn),
        V_site: okResult(V_site),
        M_s: okResult(M_s_val),
        A_ex: okResult(A_ex_val),
        K_u1: okResult(K_u1_val),
        D: okResult(D_val),
    };
}
