/**
 * SQUID / VSM Experimental Magnetization Converter (`src/utils/micromag/experiment.ts`).
 *
 * Bridges laboratory magnetometry measurements (specific magnetization in emu/g,
 * molar magnetization in emu/mol, formula-unit / atomic magnetic moments in mu_B,
 * and thin-film / 2D vdW flake total dipole moments in emu) bidirectionally with
 * continuum SI micromagnetic parameters (`M_s` [A/m], `B_s = mu_0 * M_s` [T],
 * `M_s` [emu/cm^3], and Gaussian `4 * pi * M_s` [G]).
 *
 * Includes:
 * 1. Full 118-element (`H` through `Og`, Z = 1..118) IUPAC standard atomic weight table [g/mol].
 * 2. Stack-based chemical formula parser supporting decimals, implicit 1, repeated elements,
 *    nested `(...)` and `[...]` groups, elemental mass percentages, and manual `W_m` overrides.
 * 3. Magnetic atom multiplicity `n_mag` distinguishing `mu_fu` [mu_B/f.u.] from `mu_atom` [mu_B/atom].
 * 4. All three experimental volume-conversion paths:
 *    - Path 1 (`mass-density`): Mass density `rho` [g/cm^3].
 *    - Path 2 (`unit-cell`): Crystallographic unit cell `(Z_fu, V_uc)` + XRD density `rho_XRD`
 *      and `> 2%` experimental-vs-XRD density discrepancy warning.
 *    - Path 3 (`thin-film`): Thin film / 2D flake `m_total` [emu] + lateral `area_m2` [m^2] +
 *      `thickness_m` [m] or `(layerCount, monolayerThickness_m)` -> `M_s` [A/m] and areal moment
 *      density in SI [A] and CGS [emu/cm^2].
 */

import { MU_0, MU_BOHR } from './constants.ts';
import {
    invalidResult,
    isNonNegativeFinite,
    isPositiveFinite,
    naResult,
    normalizeZero,
    okResult,
    type QuantityResult,
} from './types.ts';

const DBL_MIN_NORMAL = 2.2250738585072014e-308;

/** Exact 2019 SI Avogadro constant N_A [1/mol]. */
export const AVOGADRO_NA = 6.02214076e23;

/** Conversion factor: 1 emu (1 erg/G) = 1e-3 J/T = 1e-3 A*m^2. */
export const EMU_TO_A_M2 = 1e-3;

/** Conversion factor: 1 emu/cm^3 = 1000 A/m. */
export const EMU_CM3_TO_A_M = 1e3;

/** Conversion factor: 1 Angstrom^3 = 1e-30 m^3. */
export const ANGSTROM3_TO_M3 = 1e-30;

/** Molar Bohr magneton N_A * mu_B * 1000 [emu / (mol * mu_B)] (~5584.93976 emu/mol). */
export const MOLAR_BOHR_MAGNETON_EMU_MOL = AVOGADRO_NA * MU_BOHR * 1000;

/** Relative discrepancy threshold |rho - rho_XRD| / rho_XRD above which a warning is raised (2%). */
export const XRD_DENSITY_DISCREPANCY_THRESHOLD = 0.02;

/**
 * Standard IUPAC conventional atomic weights [g/mol] for all 118 chemical elements
 * ordered strictly by atomic number Z = 1 (H) through Z = 118 (Og).
 * For elements lacking stable terrestrial isotopic abundances, conventional mass numbers
 * of their longest-lived isotopes are listed per standard periodic-table tables.
 */
export const IUPAC_ATOMIC_WEIGHTS = {
    // Period 1 (Z = 1..2)
    H: 1.008,
    He: 4.002602,
    // Period 2 (Z = 3..10)
    Li: 6.94,
    Be: 9.0121831,
    B: 10.81,
    C: 12.011,
    N: 14.007,
    O: 15.999,
    F: 18.998403163,
    Ne: 20.1797,
    // Period 3 (Z = 11..18)
    Na: 22.98976928,
    Mg: 24.305,
    Al: 26.9815384,
    Si: 28.085,
    P: 30.973761998,
    S: 32.06,
    Cl: 35.45,
    Ar: 39.948,
    // Period 4 (Z = 19..36)
    K: 39.0983,
    Ca: 40.078,
    Sc: 44.955908,
    Ti: 47.867,
    V: 50.9415,
    Cr: 51.9961,
    Mn: 54.938044,
    Fe: 55.845,
    Co: 58.933194,
    Ni: 58.6934,
    Cu: 63.546,
    Zn: 65.38,
    Ga: 69.723,
    Ge: 72.630,
    As: 74.921595,
    Se: 78.971,
    Br: 79.904,
    Kr: 83.798,
    // Period 5 (Z = 37..54)
    Rb: 85.4678,
    Sr: 87.62,
    Y: 88.90584,
    Zr: 91.224,
    Nb: 92.90637,
    Mo: 95.95,
    Tc: 98,
    Ru: 101.07,
    Rh: 102.9055,
    Pd: 106.42,
    Ag: 107.8682,
    Cd: 112.414,
    In: 114.818,
    Sn: 118.71,
    Sb: 121.76,
    Te: 127.60,
    I: 126.90447,
    Xe: 131.293,
    // Period 6 (Z = 55..86, including Lanthanides Z = 57..71)
    Cs: 132.90545196,
    Ba: 137.327,
    La: 138.90547,
    Ce: 140.116,
    Pr: 140.90766,
    Nd: 144.242,
    Pm: 145,
    Sm: 150.36,
    Eu: 151.964,
    Gd: 157.25,
    Tb: 158.92535,
    Dy: 162.5,
    Ho: 164.93033,
    Er: 167.259,
    Tm: 168.93422,
    Yb: 173.045,
    Lu: 174.9668,
    Hf: 178.486,
    Ta: 180.94788,
    W: 183.84,
    Re: 186.207,
    Os: 190.23,
    Ir: 192.217,
    Pt: 195.084,
    Au: 196.966569,
    Hg: 200.592,
    Tl: 204.38,
    Pb: 207.2,
    Bi: 208.9804,
    Po: 209,
    At: 210,
    Rn: 222,
    // Period 7 (Z = 87..118, including Actinides Z = 89..103)
    Fr: 223,
    Ra: 226,
    Ac: 227,
    Th: 232.0377,
    Pa: 231.03588,
    U: 238.02891,
    Np: 237,
    Pu: 244,
    Am: 243,
    Cm: 247,
    Bk: 247,
    Cf: 251,
    Es: 252,
    Fm: 257,
    Md: 258,
    No: 259,
    Lr: 266,
    Rf: 267,
    Db: 268,
    Sg: 269,
    Bh: 270,
    Hs: 277,
    Mt: 278,
    Ds: 281,
    Rg: 282,
    Cn: 285,
    Nh: 286,
    Fl: 289,
    Mc: 290,
    Lv: 293,
    Ts: 294,
    Og: 294,
} as const satisfies Readonly<Record<string, number>>;

export type IupacElementSymbol = keyof typeof IUPAC_ATOMIC_WEIGHTS;

/** Ordered list of all 118 IUPAC element symbols (index i corresponds to atomic number Z = i + 1). */
export const IUPAC_ELEMENT_SYMBOLS: readonly IupacElementSymbol[] = Object.freeze(
    Object.keys(IUPAC_ATOMIC_WEIGHTS) as IupacElementSymbol[],
);

const IUPAC_WEIGHT_LOOKUP: Readonly<Record<string, number>> = IUPAC_ATOMIC_WEIGHTS;

const ELEMENT_ATOMIC_NUMBERS: Readonly<Record<string, number>> = (() => {
    const map: Record<string, number> = {};
    for (let i = 0; i < IUPAC_ELEMENT_SYMBOLS.length; i++) {
        map[IUPAC_ELEMENT_SYMBOLS[i]!] = i + 1;
    }
    return Object.freeze(map);
})();

// ---------------------------------------------------------------------------
// Public Interfaces & Domain Types
// ---------------------------------------------------------------------------

export interface ElementMassEntry {
    /** IUPAC element symbol (e.g. 'Cr', 'Si', 'Te'). */
    symbol: string;
    /** Atomic number Z (1..118). */
    atomicNumber: number;
    /** Standard IUPAC atomic weight [g/mol]. */
    atomicWeight_g_mol: number;
    /** Total stoichiometric atom count per formula unit (> 0). */
    countPerFormulaUnit: number;
    /** Mass contribution per formula unit = countPerFormulaUnit * atomicWeight_g_mol [g/mol]. */
    massContribution_g_mol: number;
    /** Elemental mass fraction in [0, 1] relative to computed formula molar mass. */
    massFraction: number;
    /** Elemental mass percentage in [0, 100] summing to 100% across the formula. */
    massPercent: number;
}

export interface ParsedFormulaResult {
    valid: boolean;
    /** Trimmed input chemical formula string. */
    formula: string;
    /** Actionable parse/validation error message when valid === false. */
    error?: string;
    /** Molar mass computed directly from IUPAC atomic weights [g/mol]. */
    computedMolarMass_g_mol: QuantityResult;
    /** Active molar mass [g/mol] (equals manual override when provided, else computedMolarMass_g_mol). */
    molarMass_g_mol: QuantityResult;
    /** True when a valid manual molar mass override (> 0) was applied. */
    isManualMolarMassOverride: boolean;
    /** Total stoichiometric atoms per formula unit. */
    totalAtomsPerFormulaUnit: QuantityResult;
    /** Stoichiometric atom count per formula unit keyed by element symbol. */
    atomCounts: Readonly<Record<string, number>>;
    /** Per-element mass breakdown ordered by first appearance in the formula. */
    elements: readonly ElementMassEntry[];
    /** Sum of elemental mass percentages (100% for valid formulas). */
    totalMassPercent: QuantityResult;
}

export type ExperimentalConversionMode =
    | 'mass-density'
    | 'unit-cell'
    | 'thin-film'
    | 'molar-only';

export type ExperimentalMagneticInputSource =
    | 'M_mass_emu_g'
    | 'M_mol_emu_mol'
    | 'mu_fu_bohr'
    | 'mu_atom_bohr'
    | 'M_s_A_m'
    | 'M_s_emu_cm3'
    | 'mu0_Ms_T'
    | 'fourPiMs_G'
    | 'm_total_emu';

export type ExperimentalWarningCode =
    | 'XRD_DENSITY_MISMATCH'
    | 'MANUAL_MOLAR_MASS_OVERRIDE';

export interface ExperimentalWarningItem {
    code: ExperimentalWarningCode;
    message: string;
}

export interface ExperimentalMagnetizationInput {
    /**
     * Optional explicit volume-conversion path selector.
     * When omitted, automatically inferred from the supplied density / unit-cell / thin-film fields.
     */
    mode?: ExperimentalConversionMode;

    // --- Composition & Multiplicity ---
    /** Chemical formula string (e.g. 'CrSiTe3', 'Cr2Si2Te6', 'Fe2.85GeTe2', 'Co(FeB)2'). */
    formula?: string;
    /** Optional manual molar mass override W_m [g/mol] (> 0). */
    W_m_g_mol?: number;
    /** Optional number of magnetic atoms per formula unit n_mag (> 0). */
    n_mag?: number;

    // --- Path 1: Mass Density ---
    /** Experimental or reference mass density rho [g/cm^3] (> 0). */
    rho_g_cm3?: number;

    // --- Path 2: Crystallographic Unit Cell ---
    /** Formula units per crystallographic unit cell Z_fu (> 0). */
    Z_fu?: number;
    /** Crystallographic unit-cell volume V_uc in canonical SI [m^3] (> 0). */
    V_uc_m3?: number;
    /** Convenience crystallographic unit-cell volume V_uc in [Angstrom^3] (1 A^3 = 1e-30 m^3, > 0). */
    V_uc_A3?: number;

    // --- Path 3: Thin-Film / 2D Flake Geometry ---
    /** Lateral film or 2D flake area [m^2] (> 0). */
    area_m2?: number;
    /** Explicit magnetic film thickness t [m] (> 0). */
    thickness_m?: number;
    /** Number of 2D vdW layers (> 0); must be paired with monolayerThickness_m. */
    layerCount?: number;
    /** Single-monolayer thickness [m] (> 0); must be paired with layerCount. */
    monolayerThickness_m?: number;

    // --- Primary Magnetic Moment / Magnetization Input (supply exactly ONE, >= 0) ---
    /** Specific (mass) magnetization M_mass [emu/g === A*m^2/kg]. */
    M_mass_emu_g?: number;
    /** Molar magnetization M_mol [emu/mol]. */
    M_mol_emu_mol?: number;
    /** Magnetic moment per formula unit mu_fu [mu_B / f.u.]. */
    mu_fu_bohr?: number;
    /** Magnetic moment per magnetic atom mu_atom [mu_B / mag. atom] (requires n_mag > 0). */
    mu_atom_bohr?: number;
    /** Continuum saturation magnetization M_s [A/m] (SI canonical / MuMax3 Msat). */
    M_s_A_m?: number;
    /** Volume saturation magnetization M_s [emu/cm^3] (CGS). */
    M_s_emu_cm3?: number;
    /** Saturation magnetic induction / polarization B_s = mu_0 * M_s [T]. */
    mu0_Ms_T?: number;
    /** Gaussian CGS saturation induction 4 * pi * M_s [G]. */
    fourPiMs_G?: number;
    /** Total sample magnetic dipole moment m_total [emu] (1 emu = 1e-3 A*m^2; requires Path 3 geometry). */
    m_total_emu?: number;
}

export interface ExperimentalMagnetizationOutput {
    valid: boolean;
    error?: string;
    resolvedMode: ExperimentalConversionMode | null;
    inputSource: ExperimentalMagneticInputSource | null;
    parsedFormula: ParsedFormulaResult | null;

    // --- Molar Mass & Multiplicity ---
    W_m_g_mol: QuantityResult;
    n_mag: QuantityResult;

    // --- Mass, Molar & Atomic Moments ---
    M_mass_emu_g: QuantityResult;
    M_mass_A_m2_kg: QuantityResult;
    M_mol_emu_mol: QuantityResult;
    M_mol_A_m2_mol: QuantityResult;
    mu_fu_bohr: QuantityResult;
    mu_per_mag_atom_bohr: QuantityResult;

    // --- Continuum Volume Magnetization & Induction ---
    M_s_A_m: QuantityResult;
    M_s_emu_cm3: QuantityResult;
    mu0_Ms_T: QuantityResult;
    fourPiMs_G: QuantityResult;

    // --- Density & Unit-Cell Diagnostics ---
    V_uc_m3: QuantityResult;
    V_uc_A3: QuantityResult;
    rho_exp_g_cm3: QuantityResult;
    rho_xrd_g_cm3: QuantityResult;
    activeDensity_g_cm3: QuantityResult;
    densityDiscrepancyRelative: QuantityResult;
    densityDiscrepancyWarning: boolean;

    // --- Path 3: Thin-Film / 2D Flake Outputs ---
    filmThickness_m: QuantityResult;
    sampleVolume_m3: QuantityResult;
    m_total_emu: QuantityResult;
    m_total_A_m2: QuantityResult;
    arealMoment_A: QuantityResult;
    arealMoment_emu_cm2: QuantityResult;

    warningItems: readonly ExperimentalWarningItem[];
    warnings: readonly string[];
}

// ---------------------------------------------------------------------------
// 1. Chemical Formula Parser
// ---------------------------------------------------------------------------

function makeInvalidFormulaResult(formulaRaw: string, reason: string): ParsedFormulaResult {
    const err = invalidResult(reason);
    return {
        valid: false,
        formula: formulaRaw,
        error: reason,
        computedMolarMass_g_mol: err,
        molarMass_g_mol: err,
        isManualMolarMassOverride: false,
        totalAtomsPerFormulaUnit: err,
        atomCounts: Object.freeze({}),
        elements: Object.freeze([]),
        totalMassPercent: err,
    };
}

function isAsciiUpper(code: number): boolean {
    return code >= 65 && code <= 90; // 'A'..'Z'
}

function isAsciiLower(code: number): boolean {
    return code >= 97 && code <= 122; // 'a'..'z'
}

function isAsciiDigit(code: number): boolean {
    return code >= 48 && code <= 57; // '0'..'9'
}

interface FormulaGroupFrame {
    openBracket: '(' | '[';
    counts: Map<string, number>;
}

/**
 * Parses a chemical formula into per-element stoichiometric atom counts per formula unit,
 * molar mass `W_m` [g/mol], and elemental mass percentages summing to 100%.
 *
 * Supports integer and decimal stoichiometries (`Fe2.85GeTe2`, `La0.7Sr0.3MnO3`),
 * implicit `1`, repeated elements across groups, arbitrarily nested `(...)` or `[...]`
 * groups (`Co(FeB)2`, `Ca3(Co(CN)6)2`), and an optional manual `W_m` [g/mol] override (> 0).
 */
export function parseChemicalFormula(
    formula: string,
    manualMolarMass_g_mol?: number,
): ParsedFormulaResult {
    if (typeof formula !== 'string') {
        return makeInvalidFormulaResult('', 'Chemical formula must be a string');
    }
    const trimmed = formula.trim();
    if (trimmed.length === 0) {
        return makeInvalidFormulaResult('', 'Chemical formula cannot be empty');
    }
    if (manualMolarMass_g_mol !== undefined && !isPositiveFinite(manualMolarMass_g_mol)) {
        return makeInvalidFormulaResult(
            trimmed,
            'Manual molar mass override W_m [g/mol] must be a finite positive number (> 0)',
        );
    }

    const stack: FormulaGroupFrame[] = [
        {
            openBracket: '(',
            counts: new Map<string, number>(),
        },
    ];

    const len = trimmed.length;
    let pos = 0;

    const readOptionalStoichiometry = (contextLabel: string): number | string => {
        if (pos >= len) {
            return 1;
        }
        const ch = trimmed[pos]!;
        const code = trimmed.charCodeAt(pos);
        if (ch === '-' || ch === '+') {
            return `Invalid signed or negative stoichiometry after ${contextLabel} at position ${pos + 1}`;
        }
        if (ch === '.') {
            return `Malformed decimal stoichiometry (missing leading digit) after ${contextLabel} at position ${pos + 1}`;
        }
        if (!isAsciiDigit(code)) {
            return 1;
        }
        const start = pos;
        while (pos < len && isAsciiDigit(trimmed.charCodeAt(pos))) {
            pos++;
        }
        if (pos < len && trimmed[pos] === '.') {
            pos++;
            const fracStart = pos;
            while (pos < len && isAsciiDigit(trimmed.charCodeAt(pos))) {
                pos++;
            }
            if (pos === fracStart) {
                return `Malformed decimal stoichiometry (missing digits after '.') after ${contextLabel} at position ${pos}`;
            }
            if (pos < len && trimmed[pos] === '.') {
                return `Malformed decimal stoichiometry (multiple '.') after ${contextLabel} at position ${pos + 1}`;
            }
        }
        const rawNum = trimmed.slice(start, pos);
        const val = Number(rawNum);
        if (!Number.isFinite(val) || val <= 0) {
            return `Stoichiometry '${rawNum}' after ${contextLabel} must be finite and strictly positive (> 0)`;
        }
        return val;
    };

    while (pos < len) {
        const ch = trimmed[pos]!;
        const code = trimmed.charCodeAt(pos);

        if (ch === '(' || ch === '[') {
            if (stack.length > 128) {
                return makeInvalidFormulaResult(
                    trimmed,
                    'Chemical formula group nesting exceeds maximum depth (128)',
                );
            }
            stack.push({
                openBracket: ch,
                counts: new Map<string, number>(),
            });
            pos++;
            continue;
        }

        if (ch === ')' || ch === ']') {
            if (stack.length <= 1) {
                return makeInvalidFormulaResult(
                    trimmed,
                    `Unmatched closing '${ch}' at position ${pos + 1}`,
                );
            }
            const top = stack.pop()!;
            const expectedClose = top.openBracket === '(' ? ')' : ']';
            if (ch !== expectedClose) {
                return makeInvalidFormulaResult(
                    trimmed,
                    `Mismatched closing '${ch}' for '${top.openBracket}' at position ${pos + 1}`,
                );
            }
            if (top.counts.size === 0) {
                return makeInvalidFormulaResult(
                    trimmed,
                    `Empty parenthesized group '${top.openBracket}${ch}' at position ${pos + 1}`,
                );
            }
            pos++;
            const multOrErr = readOptionalStoichiometry(`group '${top.openBracket}...${ch}'`);
            if (typeof multOrErr === 'string') {
                return makeInvalidFormulaResult(trimmed, multOrErr);
            }
            const parentCounts = stack[stack.length - 1]!.counts;
            for (const [sym, subCount] of top.counts.entries()) {
                const added = subCount * multOrErr;
                const updated = (parentCounts.get(sym) ?? 0) + added;
                if (!isPositiveFinite(added) || !isPositiveFinite(updated)) {
                    return makeInvalidFormulaResult(
                        trimmed,
                        `Stoichiometric count for '${sym}' overflowed IEEE-754 double precision`,
                    );
                }
                parentCounts.set(sym, updated);
            }
            continue;
        }

        if (isAsciiUpper(code)) {
            const symStart = pos;
            pos++;
            while (pos < len && isAsciiLower(trimmed.charCodeAt(pos))) {
                pos++;
            }
            const symbol = trimmed.slice(symStart, pos);
            if (!Object.prototype.hasOwnProperty.call(IUPAC_ATOMIC_WEIGHTS, symbol)) {
                return makeInvalidFormulaResult(
                    trimmed,
                    `Unknown IUPAC element symbol '${symbol}' at position ${symStart + 1}`,
                );
            }
            const multOrErr = readOptionalStoichiometry(`element '${symbol}'`);
            if (typeof multOrErr === 'string') {
                return makeInvalidFormulaResult(trimmed, multOrErr);
            }
            const currentCounts = stack[stack.length - 1]!.counts;
            const updated = (currentCounts.get(symbol) ?? 0) + multOrErr;
            if (!isPositiveFinite(updated)) {
                return makeInvalidFormulaResult(
                    trimmed,
                    `Stoichiometric count for '${symbol}' overflowed IEEE-754 double precision`,
                );
            }
            currentCounts.set(symbol, updated);
            continue;
        }

        return makeInvalidFormulaResult(
            trimmed,
            `Unexpected character '${ch}' in chemical formula at position ${pos + 1}`,
        );
    }

    if (stack.length !== 1) {
        const unclosed = stack[stack.length - 1]!.openBracket;
        return makeInvalidFormulaResult(
            trimmed,
            `Unclosed group '${unclosed}' in chemical formula`,
        );
    }

    const rootCounts = stack[0]!.counts;
    if (rootCounts.size === 0) {
        return makeInvalidFormulaResult(trimmed, 'Chemical formula contains no valid elements');
    }

    let computedWm = 0;
    let totalAtoms = 0;
    const rawContribs: Array<{
        symbol: string;
        atomicNumber: number;
        atomicWeight: number;
        count: number;
        massContrib: number;
    }> = [];

    for (const [symbol, count] of rootCounts.entries()) {
        const atomicWeight = IUPAC_WEIGHT_LOOKUP[symbol]!;
        const atomicNumber = ELEMENT_ATOMIC_NUMBERS[symbol]!;
        const massContrib = count * atomicWeight;
        computedWm += massContrib;
        totalAtoms += count;
        if (
            !isPositiveFinite(massContrib) ||
            !isPositiveFinite(computedWm) ||
            !isPositiveFinite(totalAtoms)
        ) {
            return makeInvalidFormulaResult(
                trimmed,
                'Formula molar mass overflowed IEEE-754 double precision',
            );
        }
        rawContribs.push({
            symbol,
            atomicNumber,
            atomicWeight,
            count: normalizeZero(count),
            massContrib: normalizeZero(massContrib),
        });
    }

    const atomCountsRecord: Record<string, number> = {};
    const elements: ElementMassEntry[] = [];
    let totalMassPercent = 0;

    for (const item of rawContribs) {
        const massFraction = normalizeZero(item.massContrib / computedWm);
        const massPercent = normalizeZero((item.massContrib / computedWm) * 100);
        if (!Number.isFinite(massFraction) || !Number.isFinite(massPercent)) {
            return makeInvalidFormulaResult(
                trimmed,
                'Elemental mass percentage computation produced non-finite value',
            );
        }
        totalMassPercent += massPercent;
        atomCountsRecord[item.symbol] = item.count;
        elements.push({
            symbol: item.symbol,
            atomicNumber: item.atomicNumber,
            atomicWeight_g_mol: normalizeZero(item.atomicWeight),
            countPerFormulaUnit: item.count,
            massContribution_g_mol: item.massContrib,
            massFraction,
            massPercent,
        });
    }

    const hasOverride = manualMolarMass_g_mol !== undefined;
    const activeWm = hasOverride ? manualMolarMass_g_mol! : computedWm;

    return {
        valid: true,
        formula: trimmed,
        computedMolarMass_g_mol: okResult(computedWm),
        molarMass_g_mol: okResult(activeWm),
        isManualMolarMassOverride: hasOverride,
        totalAtomsPerFormulaUnit: okResult(totalAtoms),
        atomCounts: Object.freeze(atomCountsRecord),
        elements: Object.freeze(elements),
        totalMassPercent: okResult(totalMassPercent),
    };
}

// ---------------------------------------------------------------------------
// 2. SQUID / VSM Bidirectional Experimental Magnetization Converter
// ---------------------------------------------------------------------------

function makeInvalidConversionOutput(
    reason: string,
    parsedFormula: ParsedFormulaResult | null = null,
): ExperimentalMagnetizationOutput {
    const err = invalidResult(reason);
    return {
        valid: false,
        error: reason,
        resolvedMode: null,
        inputSource: null,
        parsedFormula,
        W_m_g_mol: err,
        n_mag: err,
        M_mass_emu_g: err,
        M_mass_A_m2_kg: err,
        M_mol_emu_mol: err,
        M_mol_A_m2_mol: err,
        mu_fu_bohr: err,
        mu_per_mag_atom_bohr: err,
        M_s_A_m: err,
        M_s_emu_cm3: err,
        mu0_Ms_T: err,
        fourPiMs_G: err,
        V_uc_m3: err,
        V_uc_A3: err,
        rho_exp_g_cm3: err,
        rho_xrd_g_cm3: err,
        activeDensity_g_cm3: err,
        densityDiscrepancyRelative: err,
        densityDiscrepancyWarning: false,
        filmThickness_m: err,
        sampleVolume_m3: err,
        m_total_emu: err,
        m_total_A_m2: err,
        arealMoment_A: err,
        arealMoment_emu_cm2: err,
        warningItems: Object.freeze([]),
        warnings: Object.freeze([]),
    };
}

function computeUnitCellMsSafe(Z_fu: number, mu_fu: number, V_uc_m3: number): number {
    if (mu_fu === 0) {
        return 0;
    }
    const rawNum = Z_fu * mu_fu * MU_BOHR;
    if (Number.isFinite(rawNum) && rawNum >= DBL_MIN_NORMAL) {
        return rawNum / V_uc_m3;
    }
    const zOverV = Z_fu / V_uc_m3;
    return Number.isFinite(zOverV)
        ? zOverV * mu_fu * MU_BOHR
        : Z_fu * (mu_fu / V_uc_m3) * MU_BOHR;
}

function computeMuFuFromUnitCellMsSafe(M_s_A_m: number, Z_fu: number, V_uc_m3: number): number {
    if (M_s_A_m === 0) {
        return 0;
    }
    const rawNum = M_s_A_m * V_uc_m3;
    const rawDen = Z_fu * MU_BOHR;
    if (
        Number.isFinite(rawNum) &&
        rawNum >= DBL_MIN_NORMAL &&
        Number.isFinite(rawDen) &&
        rawDen >= DBL_MIN_NORMAL
    ) {
        return rawNum / rawDen;
    }
    return (M_s_A_m / Z_fu) * (V_uc_m3 / MU_BOHR);
}

function computeXrdDensitySafe(Z_fu: number, W_m_g_mol: number, V_uc_m3: number): number {
    const V_uc_cm3 = V_uc_m3 * 1e6;
    const num = Z_fu * W_m_g_mol;
    if (Number.isFinite(V_uc_cm3) && V_uc_cm3 >= DBL_MIN_NORMAL) {
        const den = AVOGADRO_NA * V_uc_cm3;
        if (Number.isFinite(den) && den >= DBL_MIN_NORMAL) {
            return num / den;
        }
    }
    return num / ((AVOGADRO_NA * 1e6) * V_uc_m3);
}

function computeMassDensityMsSafe(M_mass_emu_g: number, rho_g_cm3: number): number {
    if (M_mass_emu_g === 0) {
        return 0;
    }
    const prod = M_mass_emu_g * rho_g_cm3;
    if (Number.isFinite(prod) && prod >= DBL_MIN_NORMAL) {
        return prod * EMU_CM3_TO_A_M;
    }
    const scaledMass = M_mass_emu_g * EMU_CM3_TO_A_M;
    return Number.isFinite(scaledMass)
        ? scaledMass * rho_g_cm3
        : M_mass_emu_g * (rho_g_cm3 * EMU_CM3_TO_A_M);
}

function computeMmassFromMsSafe(M_s_A_m: number, rho_g_cm3: number): number {
    if (M_s_A_m === 0) {
        return 0;
    }
    const rhoScaled = rho_g_cm3 * EMU_CM3_TO_A_M;
    if (Number.isFinite(rhoScaled) && rhoScaled >= DBL_MIN_NORMAL) {
        return M_s_A_m / rhoScaled;
    }
    return (M_s_A_m / rho_g_cm3) / EMU_CM3_TO_A_M;
}

const VALID_MODES: ReadonlySet<ExperimentalConversionMode> = new Set([
    'mass-density',
    'unit-cell',
    'thin-film',
    'molar-only',
]);

/**
 * Bidirectionally converts experimental SQUID / VSM magnetic moment and magnetization
 * measurements across mass (`emu/g`), molar (`emu/mol`), formula-unit / atomic (`mu_B`),
 * crystallographic unit-cell (`Z_fu, V_uc`), and thin-film / 2D flake (`m_total` + geometry)
 * representations into continuum SI micromagnetic `M_s` [A/m].
 */
export function convertExperimentalMagnetization(
    input: ExperimentalMagnetizationInput,
): ExperimentalMagnetizationOutput {
    if (input === null || typeof input !== 'object') {
        return makeInvalidConversionOutput('ExperimentalMagnetizationInput object is required');
    }

    if (input.mode !== undefined && !VALID_MODES.has(input.mode)) {
        return makeInvalidConversionOutput(
            `Unsupported conversion mode '${String(input.mode)}'`,
        );
    }

    // 1. Validate composition / molar mass W_m and multiplicity n_mag
    if (input.W_m_g_mol !== undefined && !isPositiveFinite(input.W_m_g_mol)) {
        return makeInvalidConversionOutput(
            'Manual molar mass W_m_g_mol [g/mol] must be finite and > 0',
        );
    }

    let parsedFormula: ParsedFormulaResult | null = null;
    let W_m_val: number | null = null;

    if (input.formula !== undefined) {
        parsedFormula = parseChemicalFormula(input.formula, input.W_m_g_mol);
        if (!parsedFormula.valid || parsedFormula.molarMass_g_mol.value === null) {
            return makeInvalidConversionOutput(
                parsedFormula.error ?? 'Invalid chemical formula',
                parsedFormula,
            );
        }
        W_m_val = parsedFormula.molarMass_g_mol.value;
    } else if (input.W_m_g_mol !== undefined) {
        W_m_val = normalizeZero(input.W_m_g_mol);
    }

    if (input.n_mag !== undefined && !isPositiveFinite(input.n_mag)) {
        return makeInvalidConversionOutput(
            'Magnetic atom multiplicity n_mag must be finite and > 0',
            parsedFormula,
        );
    }
    const n_mag_val: number | null =
        input.n_mag !== undefined ? normalizeZero(input.n_mag) : null;

    // 2. Validate Path 1 mass density rho [g/cm^3]
    if (input.rho_g_cm3 !== undefined && !isPositiveFinite(input.rho_g_cm3)) {
        return makeInvalidConversionOutput(
            'Mass density rho_g_cm3 [g/cm^3] must be finite and > 0',
            parsedFormula,
        );
    }
    const rho_exp_val: number | null =
        input.rho_g_cm3 !== undefined ? normalizeZero(input.rho_g_cm3) : null;

    // 3. Validate Path 2 crystallographic unit cell (Z_fu, V_uc_m3 / V_uc_A3)
    const hasZ = input.Z_fu !== undefined;
    const hasVucM3 = input.V_uc_m3 !== undefined;
    const hasVucA3 = input.V_uc_A3 !== undefined;
    let Z_fu_val: number | null = null;
    let V_uc_m3_val: number | null = null;
    let V_uc_A3_val: number | null = null;

    if (hasZ || hasVucM3 || hasVucA3) {
        if (!hasZ || (!hasVucM3 && !hasVucA3)) {
            return makeInvalidConversionOutput(
                'Both Z_fu (> 0) and V_uc_m3 (or V_uc_A3) (> 0) are required for crystallographic unit-cell conversion',
                parsedFormula,
            );
        }
        if (!isPositiveFinite(input.Z_fu)) {
            return makeInvalidConversionOutput(
                'Formula units per unit cell Z_fu must be finite and > 0',
                parsedFormula,
            );
        }
        if (hasVucM3 && !isPositiveFinite(input.V_uc_m3)) {
            return makeInvalidConversionOutput(
                'Unit-cell volume V_uc_m3 [m^3] must be finite and > 0',
                parsedFormula,
            );
        }
        if (hasVucA3 && !isPositiveFinite(input.V_uc_A3)) {
            return makeInvalidConversionOutput(
                'Unit-cell volume V_uc_A3 [Angstrom^3] must be finite and > 0',
                parsedFormula,
            );
        }
        if (hasVucM3 && hasVucA3) {
            const convertedM3 = input.V_uc_A3! * ANGSTROM3_TO_M3;
            const relDiff = Math.abs(input.V_uc_m3! - convertedM3) / input.V_uc_m3!;
            if (!Number.isFinite(relDiff) || relDiff > 1e-6) {
                return makeInvalidConversionOutput(
                    'Conflicting V_uc_m3 and V_uc_A3 values supplied (1 A^3 === 1e-30 m^3)',
                    parsedFormula,
                );
            }
            V_uc_m3_val = normalizeZero(input.V_uc_m3!);
            V_uc_A3_val = normalizeZero(input.V_uc_A3!);
        } else if (hasVucM3) {
            V_uc_m3_val = normalizeZero(input.V_uc_m3!);
            const a3 = V_uc_m3_val / ANGSTROM3_TO_M3;
            if (!isPositiveFinite(a3)) {
                return makeInvalidConversionOutput(
                    'Unit-cell volume V_uc_m3 overflowed when converting to Angstrom^3',
                    parsedFormula,
                );
            }
            V_uc_A3_val = normalizeZero(a3);
        } else {
            V_uc_A3_val = normalizeZero(input.V_uc_A3!);
            const m3 = V_uc_A3_val * ANGSTROM3_TO_M3;
            if (!isPositiveFinite(m3)) {
                return makeInvalidConversionOutput(
                    'Unit-cell volume V_uc_A3 underflowed when converting to m^3',
                    parsedFormula,
                );
            }
            V_uc_m3_val = normalizeZero(m3);
        }
        Z_fu_val = normalizeZero(input.Z_fu);
    }

    // 4. Validate Path 3 thin-film / 2D flake geometry
    const hasArea = input.area_m2 !== undefined;
    const hasThickness = input.thickness_m !== undefined;
    const hasLayers = input.layerCount !== undefined;
    const hasMonolayer = input.monolayerThickness_m !== undefined;

    let area_m2_val: number | null = null;
    let filmThickness_m_val: number | null = null;
    let sampleVolume_m3_val: number | null = null;

    if (hasArea || hasThickness || hasLayers || hasMonolayer) {
        if (hasLayers !== hasMonolayer) {
            return makeInvalidConversionOutput(
                'Both layerCount (> 0) and monolayerThickness_m (> 0) are required when specifying 2D flake layers',
                parsedFormula,
            );
        }
        if (!hasArea || (!hasThickness && !hasLayers)) {
            return makeInvalidConversionOutput(
                'Thin-film / 2D flake geometry requires both lateral area_m2 (> 0) and thickness_m (or layerCount * monolayerThickness_m) (> 0)',
                parsedFormula,
            );
        }
        if (!isPositiveFinite(input.area_m2)) {
            return makeInvalidConversionOutput(
                'Lateral sample area_m2 [m^2] must be finite and > 0',
                parsedFormula,
            );
        }
        if (hasThickness && !isPositiveFinite(input.thickness_m)) {
            return makeInvalidConversionOutput(
                'Film thickness_m [m] must be finite and > 0',
                parsedFormula,
            );
        }
        if (hasLayers) {
            if (!isPositiveFinite(input.layerCount) || !isPositiveFinite(input.monolayerThickness_m)) {
                return makeInvalidConversionOutput(
                    'Both layerCount and monolayerThickness_m [m] must be finite and > 0',
                    parsedFormula,
                );
            }
        }
        const layeredThickness = hasLayers
            ? input.layerCount! * input.monolayerThickness_m!
            : null;
        if (layeredThickness !== null && !isPositiveFinite(layeredThickness)) {
            return makeInvalidConversionOutput(
                'Computed layered thickness (layerCount * monolayerThickness_m) overflowed or underflowed IEEE-754 precision',
                parsedFormula,
            );
        }
        if (hasThickness && layeredThickness !== null) {
            const relDiff = Math.abs(input.thickness_m! - layeredThickness) / input.thickness_m!;
            if (!Number.isFinite(relDiff) || relDiff > 1e-6) {
                return makeInvalidConversionOutput(
                    'Conflicting thickness_m and layerCount * monolayerThickness_m supplied',
                    parsedFormula,
                );
            }
        }
        area_m2_val = normalizeZero(input.area_m2);
        filmThickness_m_val = normalizeZero(
            hasThickness ? input.thickness_m! : layeredThickness!,
        );
        const vol = area_m2_val * filmThickness_m_val;
        if (!isPositiveFinite(vol)) {
            return makeInvalidConversionOutput(
                'Thin-film volume (area_m2 * thickness_m) overflowed or underflowed IEEE-754 double precision',
                parsedFormula,
            );
        }
        sampleVolume_m3_val = normalizeZero(vol);
    }

    // 5. Identify and validate the unique primary magnetic input (>= 0)
    const magneticSources: Array<{
        key: ExperimentalMagneticInputSource;
        rawValue: unknown;
    }> = [
        { key: 'M_mass_emu_g', rawValue: input.M_mass_emu_g },
        { key: 'M_mol_emu_mol', rawValue: input.M_mol_emu_mol },
        { key: 'mu_fu_bohr', rawValue: input.mu_fu_bohr },
        { key: 'mu_atom_bohr', rawValue: input.mu_atom_bohr },
        { key: 'M_s_A_m', rawValue: input.M_s_A_m },
        { key: 'M_s_emu_cm3', rawValue: input.M_s_emu_cm3 },
        { key: 'mu0_Ms_T', rawValue: input.mu0_Ms_T },
        { key: 'fourPiMs_G', rawValue: input.fourPiMs_G },
        { key: 'm_total_emu', rawValue: input.m_total_emu },
    ];

    const providedSources = magneticSources.filter((s) => s.rawValue !== undefined);
    if (providedSources.length === 0) {
        return makeInvalidConversionOutput(
            'Exactly one primary magnetic moment or magnetization input must be supplied',
            parsedFormula,
        );
    }
    if (providedSources.length > 1) {
        const names = providedSources.map((s) => s.key).join(', ');
        return makeInvalidConversionOutput(
            `Ambiguous input: supply exactly one primary magnetic quantity (received: ${names})`,
            parsedFormula,
        );
    }

    const primary = providedSources[0]!;
    if (!isNonNegativeFinite(primary.rawValue)) {
        return makeInvalidConversionOutput(
            `Primary magnetic input ${primary.key} must be a finite non-negative number (>= 0)`,
            parsedFormula,
        );
    }
    const primaryVal = normalizeZero(primary.rawValue);
    const inputSource = primary.key;

    // 6. Validate explicit mode prerequisites
    const hasUnitCell = Z_fu_val !== null && V_uc_m3_val !== null;
    const hasRhoExp = rho_exp_val !== null;
    const hasThinFilm =
        area_m2_val !== null && filmThickness_m_val !== null && sampleVolume_m3_val !== null;

    if (input.mode === 'mass-density' && !hasRhoExp) {
        return makeInvalidConversionOutput(
            "Mode 'mass-density' requires positive mass density rho_g_cm3 [g/cm^3]",
            parsedFormula,
        );
    }
    if (input.mode === 'unit-cell' && !hasUnitCell) {
        return makeInvalidConversionOutput(
            "Mode 'unit-cell' requires crystallographic Z_fu and V_uc_m3 (or V_uc_A3)",
            parsedFormula,
        );
    }
    if (input.mode === 'thin-film' && !hasThinFilm) {
        return makeInvalidConversionOutput(
            "Mode 'thin-film' requires lateral area_m2 and thickness_m (or layerCount * monolayerThickness_m)",
            parsedFormula,
        );
    }

    // 7. Compute theoretical XRD density if both unit cell (Z_fu, V_uc) and W_m are available
    let rho_xrd_val: number | null = null;
    if (hasUnitCell && W_m_val !== null) {
        const xrd = computeXrdDensitySafe(Z_fu_val!, W_m_val, V_uc_m3_val!);
        if (!isPositiveFinite(xrd)) {
            return makeInvalidConversionOutput(
                'Computed XRD density rho_XRD overflowed or underflowed IEEE-754 double precision',
                parsedFormula,
            );
        }
        rho_xrd_val = normalizeZero(xrd);
    }

    // Decide which density / volume path bridges (M_mass, mu_fu) <-> M_s
    const preferMassDensity =
        input.mode === 'mass-density' || (!hasUnitCell && hasRhoExp);
    const preferUnitCell =
        input.mode === 'unit-cell' || (hasUnitCell && input.mode !== 'mass-density');

    // 8. Propagate magnetic quantities across the bidirectional conversion graph
    let M_mass_val: number | null = null;
    let M_mol_val: number | null = null;
    let mu_fu_val: number | null = null;
    let mu_atom_val: number | null = null;
    let M_s_A_m_val: number | null = null;
    let usedMassDensityFallback = false;

    switch (inputSource) {
        case 'M_mass_emu_g': {
            M_mass_val = primaryVal;
            if (W_m_val !== null) {
                M_mol_val = M_mass_val * W_m_val;
                mu_fu_val = M_mol_val / MOLAR_BOHR_MAGNETON_EMU_MOL;
                if (n_mag_val !== null) {
                    mu_atom_val = mu_fu_val / n_mag_val;
                }
            }
            if (preferUnitCell) {
                if (mu_fu_val !== null) {
                    M_s_A_m_val = computeUnitCellMsSafe(Z_fu_val!, mu_fu_val, V_uc_m3_val!);
                } else if (hasRhoExp && input.mode === undefined) {
                    // Unit cell was supplied without formula/W_m, fall back to explicit rho_g_cm3
                    M_s_A_m_val = computeMassDensityMsSafe(M_mass_val, rho_exp_val!);
                    usedMassDensityFallback = true;
                } else {
                    return makeInvalidConversionOutput(
                        'Chemical formula or manual W_m_g_mol is required to combine M_mass_emu_g with crystallographic unit cell (Z_fu, V_uc)',
                        parsedFormula,
                    );
                }
            } else if (preferMassDensity) {
                M_s_A_m_val = computeMassDensityMsSafe(M_mass_val, rho_exp_val!);
            }
            break;
        }

        case 'M_mol_emu_mol':
        case 'mu_fu_bohr':
        case 'mu_atom_bohr': {
            if (inputSource === 'mu_atom_bohr') {
                if (n_mag_val === null) {
                    return makeInvalidConversionOutput(
                        'Magnetic atom multiplicity n_mag (> 0) is required when mu_atom_bohr is the input',
                        parsedFormula,
                    );
                }
                mu_atom_val = primaryVal;
                mu_fu_val = mu_atom_val * n_mag_val;
                M_mol_val = mu_fu_val * MOLAR_BOHR_MAGNETON_EMU_MOL;
            } else if (inputSource === 'mu_fu_bohr') {
                mu_fu_val = primaryVal;
                M_mol_val = mu_fu_val * MOLAR_BOHR_MAGNETON_EMU_MOL;
                if (n_mag_val !== null) {
                    mu_atom_val = mu_fu_val / n_mag_val;
                }
            } else {
                M_mol_val = primaryVal;
                mu_fu_val = M_mol_val / MOLAR_BOHR_MAGNETON_EMU_MOL;
                if (n_mag_val !== null) {
                    mu_atom_val = mu_fu_val / n_mag_val;
                }
            }

            if (W_m_val !== null) {
                M_mass_val = M_mol_val / W_m_val;
            }

            if (preferUnitCell) {
                M_s_A_m_val = computeUnitCellMsSafe(Z_fu_val!, mu_fu_val, V_uc_m3_val!);
            } else if (preferMassDensity) {
                if (M_mass_val === null) {
                    return makeInvalidConversionOutput(
                        'Chemical formula or manual W_m_g_mol is required to combine molar/formula-unit magnetic moment with mass density rho_g_cm3',
                        parsedFormula,
                    );
                }
                M_s_A_m_val = computeMassDensityMsSafe(M_mass_val, rho_exp_val!);
            }
            break;
        }

        case 'M_s_A_m':
        case 'M_s_emu_cm3':
        case 'mu0_Ms_T':
        case 'fourPiMs_G':
        case 'm_total_emu': {
            if (inputSource === 'm_total_emu') {
                if (!hasThinFilm) {
                    return makeInvalidConversionOutput(
                        'Thin-film lateral area_m2 and thickness_m (or layerCount * monolayerThickness_m) are required when m_total_emu is the input',
                        parsedFormula,
                    );
                }
                const m_A_m2 = primaryVal * EMU_TO_A_M2;
                M_s_A_m_val =
                    primaryVal === 0
                        ? 0
                        : Number.isFinite(m_A_m2) && m_A_m2 >= DBL_MIN_NORMAL
                          ? m_A_m2 / sampleVolume_m3_val!
                          : (primaryVal / sampleVolume_m3_val!) * EMU_TO_A_M2;
            } else if (inputSource === 'M_s_A_m') {
                M_s_A_m_val = primaryVal;
            } else if (inputSource === 'M_s_emu_cm3') {
                M_s_A_m_val = primaryVal * EMU_CM3_TO_A_M;
            } else if (inputSource === 'mu0_Ms_T') {
                M_s_A_m_val = primaryVal / MU_0;
            } else {
                const scaledG = primaryVal * EMU_CM3_TO_A_M;
                M_s_A_m_val = Number.isFinite(scaledG)
                    ? scaledG / (4 * Math.PI)
                    : (primaryVal / (4 * Math.PI)) * EMU_CM3_TO_A_M;
            }

            if (preferUnitCell) {
                mu_fu_val = computeMuFuFromUnitCellMsSafe(
                    M_s_A_m_val,
                    Z_fu_val!,
                    V_uc_m3_val!,
                );
                M_mol_val = mu_fu_val * MOLAR_BOHR_MAGNETON_EMU_MOL;
                if (n_mag_val !== null) {
                    mu_atom_val = mu_fu_val / n_mag_val;
                }
                if (W_m_val !== null) {
                    M_mass_val = M_mol_val / W_m_val;
                } else if (hasRhoExp && input.mode === undefined) {
                    // Unit cell resolves mu_fu & M_mol while explicit rho_g_cm3 bridges M_s -> M_mass without W_m
                    M_mass_val = computeMmassFromMsSafe(M_s_A_m_val, rho_exp_val!);
                }
            } else if (preferMassDensity) {
                M_mass_val = computeMmassFromMsSafe(M_s_A_m_val, rho_exp_val!);
                if (W_m_val !== null) {
                    M_mol_val = M_mass_val * W_m_val;
                    mu_fu_val = M_mol_val / MOLAR_BOHR_MAGNETON_EMU_MOL;
                    if (n_mag_val !== null) {
                        mu_atom_val = mu_fu_val / n_mag_val;
                    }
                }
            }
            break;
        }
    }

    if (input.mode === 'thin-film' && M_s_A_m_val === null) {
        return makeInvalidConversionOutput(
            "Mode 'thin-film' requires density rho_g_cm3 or unit cell (Z_fu, V_uc) to link mass/molar moment to film volume",
            parsedFormula,
        );
    }
    if (
        input.mode === 'molar-only' &&
        M_mass_val === null &&
        M_mol_val === null &&
        mu_fu_val === null
    ) {
        return makeInvalidConversionOutput(
            "Mode 'molar-only' requires a mass/molar moment input or density/unit-cell bridge",
            parsedFormula,
        );
    }

    // 9. Derive remaining volume magnetization & thin-film scales and verify IEEE-754 finiteness
    let M_s_emu_cm3_val: number | null = null;
    let mu0_Ms_T_val: number | null = null;
    let fourPiMs_G_val: number | null = null;

    if (M_s_A_m_val !== null) {
        M_s_emu_cm3_val =
            inputSource === 'M_s_emu_cm3' ? primaryVal : M_s_A_m_val / EMU_CM3_TO_A_M;
        mu0_Ms_T_val = inputSource === 'mu0_Ms_T' ? primaryVal : MU_0 * M_s_A_m_val;
        if (inputSource === 'fourPiMs_G') {
            fourPiMs_G_val = primaryVal;
        } else if (M_s_emu_cm3_val >= DBL_MIN_NORMAL || M_s_A_m_val === 0) {
            fourPiMs_G_val = 4 * Math.PI * M_s_emu_cm3_val;
        } else {
            const fourPiMsSI = 4 * Math.PI * M_s_A_m_val;
            fourPiMs_G_val = Number.isFinite(fourPiMsSI)
                ? fourPiMsSI / EMU_CM3_TO_A_M
                : M_s_A_m_val * ((4 * Math.PI) / EMU_CM3_TO_A_M);
        }
    }

    let m_total_emu_val: number | null = null;
    let m_total_A_m2_val: number | null = null;
    let arealMoment_A_val: number | null = null;
    let arealMoment_emu_cm2_val: number | null = null;

    if (hasThinFilm && M_s_A_m_val !== null) {
        if (inputSource === 'm_total_emu') {
            m_total_emu_val = primaryVal;
            m_total_A_m2_val = primaryVal * EMU_TO_A_M2;
            arealMoment_A_val =
                primaryVal === 0
                    ? 0
                    : Number.isFinite(m_total_A_m2_val) && m_total_A_m2_val >= DBL_MIN_NORMAL
                      ? m_total_A_m2_val / area_m2_val!
                      : (primaryVal / area_m2_val!) * EMU_TO_A_M2;
            arealMoment_emu_cm2_val = arealMoment_A_val * 0.1;
        } else {
            m_total_A_m2_val = M_s_A_m_val * sampleVolume_m3_val!;
            if (M_s_A_m_val === 0) {
                m_total_emu_val = 0;
            } else if (Number.isFinite(m_total_A_m2_val) && m_total_A_m2_val >= DBL_MIN_NORMAL) {
                m_total_emu_val = m_total_A_m2_val / EMU_TO_A_M2;
            } else {
                const msEmuCm3 = M_s_A_m_val / EMU_TO_A_M2;
                m_total_emu_val = Number.isFinite(msEmuCm3)
                    ? msEmuCm3 * sampleVolume_m3_val!
                    : M_s_A_m_val * (sampleVolume_m3_val! / EMU_TO_A_M2);
            }
            arealMoment_A_val = M_s_A_m_val * filmThickness_m_val!;
            arealMoment_emu_cm2_val = arealMoment_A_val * 0.1;
        }
    }

    const numericChecks: Array<[string, number | null]> = [
        ['M_mass_emu_g', M_mass_val],
        ['M_mol_emu_mol', M_mol_val],
        ['mu_fu_bohr', mu_fu_val],
        ['mu_per_mag_atom_bohr', mu_atom_val],
        ['M_s_A_m', M_s_A_m_val],
        ['M_s_emu_cm3', M_s_emu_cm3_val],
        ['mu0_Ms_T', mu0_Ms_T_val],
        ['fourPiMs_G', fourPiMs_G_val],
        ['m_total_emu', m_total_emu_val],
        ['m_total_A_m2', m_total_A_m2_val],
        ['arealMoment_A', arealMoment_A_val],
        ['arealMoment_emu_cm2', arealMoment_emu_cm2_val],
    ];
    for (const [label, val] of numericChecks) {
        if (val !== null && !Number.isFinite(val)) {
            return makeInvalidConversionOutput(
                `Computed ${label} overflowed IEEE-754 double precision`,
                parsedFormula,
            );
        }
    }

    let M_mol_A_m2_mol_val: number | null = null;
    if (M_mol_val !== null) {
        M_mol_A_m2_mol_val = M_mol_val * EMU_TO_A_M2;
        if (!Number.isFinite(M_mol_A_m2_mol_val)) {
            return makeInvalidConversionOutput(
                'Computed M_mol_A_m2_mol overflowed IEEE-754 double precision',
                parsedFormula,
            );
        }
    }

    // 10. Resolve active mode, active density, and XRD density consistency check
    let resolvedMode: ExperimentalConversionMode;
    if (input.mode !== undefined) {
        resolvedMode = input.mode;
    } else if (inputSource === 'm_total_emu') {
        resolvedMode = 'thin-film';
    } else if (usedMassDensityFallback && M_s_A_m_val !== null) {
        resolvedMode = 'mass-density';
    } else if (preferUnitCell && M_s_A_m_val !== null) {
        resolvedMode = 'unit-cell';
    } else if (preferMassDensity && M_s_A_m_val !== null) {
        resolvedMode = 'mass-density';
    } else if (hasThinFilm && M_s_A_m_val !== null) {
        resolvedMode = 'thin-film';
    } else {
        resolvedMode = 'molar-only';
    }

    let activeDensity_val: number | null = null;
    if (preferUnitCell && rho_xrd_val !== null) {
        activeDensity_val = rho_xrd_val;
    } else if (preferMassDensity && rho_exp_val !== null) {
        activeDensity_val = rho_exp_val;
    } else if (rho_exp_val !== null) {
        activeDensity_val = rho_exp_val;
    } else if (rho_xrd_val !== null) {
        activeDensity_val = rho_xrd_val;
    }

    const warningItems: ExperimentalWarningItem[] = [];
    if (parsedFormula !== null && parsedFormula.isManualMolarMassOverride) {
        warningItems.push({
            code: 'MANUAL_MOLAR_MASS_OVERRIDE',
            message: `Manual molar mass override W_m = ${W_m_val} g/mol applied (IUPAC formula value: ${parsedFormula.computedMolarMass_g_mol.value} g/mol).`,
        });
    }

    let densityDiscrepancyRes: QuantityResult = naResult(
        'Both experimental rho_g_cm3 and crystallographic unit-cell rho_XRD are required to evaluate density discrepancy',
    );
    let densityDiscrepancyWarning = false;

    if (rho_exp_val !== null && rho_xrd_val !== null) {
        const relDiscrepancy = Math.abs(rho_exp_val - rho_xrd_val) / rho_xrd_val;
        if (!Number.isFinite(relDiscrepancy)) {
            return makeInvalidConversionOutput(
                'Computed relative density discrepancy overflowed IEEE-754 double precision',
                parsedFormula,
            );
        }
        densityDiscrepancyRes = okResult(relDiscrepancy);
        if (relDiscrepancy > XRD_DENSITY_DISCREPANCY_THRESHOLD) {
            densityDiscrepancyWarning = true;
            const pct = (relDiscrepancy * 100).toFixed(2);
            warningItems.push({
                code: 'XRD_DENSITY_MISMATCH',
                message: `Supplied density rho = ${rho_exp_val} g/cm^3 differs from theoretical XRD density rho_XRD = ${rho_xrd_val.toFixed(6)} g/cm^3 by ${pct}% (> 2.00% threshold). Check Z_fu, unit-cell convention, porosity, or stoichiometry.`,
            });
        }
    }

    const naNeedFormula =
        'Chemical formula or manual molar mass W_m_g_mol is required for molar and Bohr-magneton conversions';
    const naNeedDensity =
        'Mass density rho_g_cm3 or crystallographic unit cell (Z_fu, V_uc) is required to link mass/molar and volume magnetizations';
    const naNeedThinFilm =
        'Thin-film lateral area_m2 and thickness_m (or layerCount * monolayerThickness_m) were not supplied';

    return {
        valid: true,
        resolvedMode,
        inputSource,
        parsedFormula,

        W_m_g_mol:
            W_m_val !== null
                ? okResult(W_m_val)
                : naResult('Neither chemical formula nor manual W_m_g_mol was supplied'),
        n_mag:
            n_mag_val !== null
                ? okResult(n_mag_val)
                : naResult('Magnetic atom multiplicity n_mag was not supplied'),

        M_mass_emu_g:
            M_mass_val !== null
                ? okResult(M_mass_val)
                : naResult(M_mol_val !== null ? naNeedFormula : naNeedDensity),
        M_mass_A_m2_kg:
            M_mass_val !== null
                ? okResult(M_mass_val)
                : naResult(M_mol_val !== null ? naNeedFormula : naNeedDensity),
        M_mol_emu_mol:
            M_mol_val !== null
                ? okResult(M_mol_val)
                : naResult(M_mass_val !== null ? naNeedFormula : naNeedDensity),
        M_mol_A_m2_mol:
            M_mol_A_m2_mol_val !== null
                ? okResult(M_mol_A_m2_mol_val)
                : naResult(M_mass_val !== null ? naNeedFormula : naNeedDensity),
        mu_fu_bohr:
            mu_fu_val !== null
                ? okResult(mu_fu_val)
                : naResult(M_mass_val !== null ? naNeedFormula : naNeedDensity),
        mu_per_mag_atom_bohr:
            mu_atom_val !== null
                ? okResult(mu_atom_val)
                : n_mag_val === null
                  ? naResult('Magnetic atom multiplicity n_mag was not supplied')
                  : naResult(M_mass_val !== null ? naNeedFormula : naNeedDensity),

        M_s_A_m: M_s_A_m_val !== null ? okResult(M_s_A_m_val) : naResult(naNeedDensity),
        M_s_emu_cm3:
            M_s_emu_cm3_val !== null ? okResult(M_s_emu_cm3_val) : naResult(naNeedDensity),
        mu0_Ms_T: mu0_Ms_T_val !== null ? okResult(mu0_Ms_T_val) : naResult(naNeedDensity),
        fourPiMs_G:
            fourPiMs_G_val !== null ? okResult(fourPiMs_G_val) : naResult(naNeedDensity),

        V_uc_m3:
            V_uc_m3_val !== null
                ? okResult(V_uc_m3_val)
                : naResult('Crystallographic unit-cell volume V_uc was not supplied'),
        V_uc_A3:
            V_uc_A3_val !== null
                ? okResult(V_uc_A3_val)
                : naResult('Crystallographic unit-cell volume V_uc was not supplied'),
        rho_exp_g_cm3:
            rho_exp_val !== null
                ? okResult(rho_exp_val)
                : naResult('Experimental mass density rho_g_cm3 was not supplied'),
        rho_xrd_g_cm3:
            rho_xrd_val !== null
                ? okResult(rho_xrd_val)
                : naResult(
                      hasUnitCell
                          ? 'Chemical formula or manual W_m_g_mol is required to compute theoretical XRD density'
                          : 'Crystallographic unit cell (Z_fu, V_uc) was not supplied',
                  ),
        activeDensity_g_cm3:
            activeDensity_val !== null
                ? okResult(activeDensity_val)
                : naResult('No experimental or XRD mass density was resolved'),
        densityDiscrepancyRelative: densityDiscrepancyRes,
        densityDiscrepancyWarning,

        filmThickness_m:
            filmThickness_m_val !== null
                ? okResult(filmThickness_m_val)
                : naResult(naNeedThinFilm),
        sampleVolume_m3:
            sampleVolume_m3_val !== null
                ? okResult(sampleVolume_m3_val)
                : naResult(naNeedThinFilm),
        m_total_emu:
            m_total_emu_val !== null
                ? okResult(m_total_emu_val)
                : naResult(hasThinFilm ? naNeedDensity : naNeedThinFilm),
        m_total_A_m2:
            m_total_A_m2_val !== null
                ? okResult(m_total_A_m2_val)
                : naResult(hasThinFilm ? naNeedDensity : naNeedThinFilm),
        arealMoment_A:
            arealMoment_A_val !== null
                ? okResult(arealMoment_A_val)
                : naResult(hasThinFilm ? naNeedDensity : naNeedThinFilm),
        arealMoment_emu_cm2:
            arealMoment_emu_cm2_val !== null
                ? okResult(arealMoment_emu_cm2_val)
                : naResult(hasThinFilm ? naNeedDensity : naNeedThinFilm),

        warningItems: Object.freeze(warningItems),
        warnings: Object.freeze(warningItems.map((w) => w.message)),
    };
}
