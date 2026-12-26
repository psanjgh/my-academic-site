/**
 * Fundamental SI physical constants (2019 SI exact definitions and CODATA values)
 * and gyromagnetic ratio resolution for MuMax3 and micromagnetic calculations.
 *
 * All magnetic field formulations use magnetic flux density B [T] and
 * gyromagnetic ratio gammaLL [rad/(s*T)]. No mu_0-scaled gamma_0 is exposed.
 */

import {
    invalidResult,
    isPositiveFinite,
    okResult,
    type GammaConfig,
    type QuantityResult,
} from './types.ts';

/** Vacuum magnetic permeability mu_0 = 4 * pi * 1e-7 [H/m or T*m/A]. */
export const MU_0 = 4 * Math.PI * 1e-7;

/** Planck constant h [J*s] (exact 2019 SI definition). */
export const H_PLANCK = 6.62607015e-34;

/** Reduced Planck constant hbar = h / (2 * pi) [J*s]. */
export const HBAR = H_PLANCK / (2 * Math.PI);

/** Elementary charge e [C] (exact 2019 SI definition). */
export const E_CHARGE = 1.602176634e-19;

/** Boltzmann constant k_B [J/K] (exact 2019 SI definition). */
export const K_BOLTZMANN = 1.380649e-23;

/** Bohr magneton mu_B [J/T or A*m^2] (CODATA 2018/2022). */
export const MU_BOHR = 9.2740100783e-24;

/** Free-electron Lande g-factor |g_e| (CODATA 2018/2022). */
export const G_ELECTRON_CODATA = 2.00231930436256;

/** MuMax3 built-in default gyromagnetic ratio GammaLL [rad/(s*T)]. */
export const GAMMA_LL_MUMAX3 = 1.7595e11;

/** CODATA free-electron gyromagnetic ratio |gamma_e| [rad/(s*T)]. */
export const GAMMA_LL_CODATA = 1.76085963e11;

/** Magnetic flux quantum Phi_0 = h / e [Wb] (normal-metal / skyrmion emergent flux convention). */
export const PHI_0 = H_PLANCK / E_CHARGE;

export const PHYSICAL_CONSTANTS = {
    mu_0: MU_0,
    hbar: HBAR,
    h: H_PLANCK,
    e: E_CHARGE,
    mu_B: MU_BOHR,
    k_B: K_BOLTZMANN,
    g_e: G_ELECTRON_CODATA,
    gammaLL_mumax3: GAMMA_LL_MUMAX3,
    gammaLL_codata: GAMMA_LL_CODATA,
    Phi_0: PHI_0,
} as const;

export const DEFAULT_GAMMA_CONFIG: GammaConfig = {
    mode: 'mumax3',
};

/**
 * Resolves the electron gyromagnetic ratio gammaLL [rad/(s*T)] under the three
 * supported conventions:
 * - 'mumax3':   1.7595e11 rad/(s*T) (MuMax3 engine default)
 * - 'codata':   1.76085963e11 rad/(s*T) (CODATA free-electron value)
 * - 'g-factor': g * mu_B / hbar [rad/(s*T)] for custom Lande g > 0
 */
export function resolveGammaLL(config: GammaConfig = DEFAULT_GAMMA_CONFIG): QuantityResult {
    switch (config.mode) {
        case 'mumax3':
            return okResult(GAMMA_LL_MUMAX3, 'MuMax3 built-in GammaLL default');
        case 'codata':
            return okResult(GAMMA_LL_CODATA, 'CODATA free-electron gyromagnetic ratio');
        case 'g-factor': {
            if (!isPositiveFinite(config.g)) {
                return invalidResult('Custom Lande g-factor must be a finite positive number (g > 0)');
            }
            const gMuB = config.g * MU_BOHR;
            const gammaVal =
                Number.isFinite(gMuB) && gMuB >= 2.2250738585072014e-308
                    ? gMuB / HBAR
                    : config.g * (MU_BOHR / HBAR);
            if (!isPositiveFinite(gammaVal)) {
                return invalidResult(
                    'Computed gyromagnetic ratio gammaLL overflowed or underflowed IEEE-754 double precision',
                );
            }
            return okResult(gammaVal, `Custom Lande g = ${config.g}`);
        }
        default:
            return invalidResult('Unsupported gammaLL mode');
    }
}

/**
 * Resolves the effective Lande g-factor consistent with a given GammaConfig:
 * g = gammaLL * hbar / mu_B (or the exact supplied g in 'g-factor' mode).
 */
export function resolveEffectiveGFactor(config: GammaConfig = DEFAULT_GAMMA_CONFIG): QuantityResult {
    const gammaRes = resolveGammaLL(config);
    if (gammaRes.status !== 'ok' || gammaRes.value === null) {
        return gammaRes;
    }
    if (config.mode === 'g-factor') {
        return okResult(config.g!);
    }
    if (config.mode === 'codata') {
        return okResult(G_ELECTRON_CODATA);
    }
    return okResult((gammaRes.value * HBAR) / MU_BOHR);
}
