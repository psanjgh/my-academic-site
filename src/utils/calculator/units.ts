/**
 * Unit system definitions, multi-format scientific/engineering input parser,
 * zero-drift `toPrecision(12)` display formatter, mobile decimal-keypad helpers,
 * live structured SI preview builder, and cursor-safe focus-draft `@preact/signals-core`
 * field controller for Stage 3A (`src/utils/calculator/units.ts`).
 *
 * Split B compliant: imports strictly from Stage 1 `../micromag/types.ts` and
 * `../micromag/units.ts` (zero barrel imports).
 */

import { batch, computed, signal, type ReadonlySignal, type Signal } from '@preact/signals-core';
import {
    isFiniteNumber,
    isNonNegativeFinite,
    isNonNegativeInteger,
    isPositiveFinite,
    isPositiveInteger,
    normalizeZero,
} from '../micromag/types.ts';
import {
    ANISOTROPY_TO_SI,
    CURRENT_DENSITY_TO_SI,
    EXCHANGE_TO_SI,
    FIELD_TO_SI,
    MAGNETIZATION_TO_SI,
    SURFACE_ENERGY_TO_SI,
} from '../micromag/units.ts';
import { biCopy, tokenizeUnitDisplay } from './bi.ts';
import type {
    BilingualCopy,
    CalculatorFieldKey,
    FieldInputAttributes,
    FieldInputMode,
    FieldValidationError,
    ParsedFieldResult,
    PrimarySignedCalculatorFieldKey,
    StructuredSiPreview,
    UnitSystemMode,
} from './types.ts';

export type UnitDimensionCategory =
    | 'magnetization'
    | 'exchange'
    | 'anisotropy'
    | 'surface-energy'
    | 'field'
    | 'current-density'
    | 'length'
    | 'time'
    | 'frequency'
    | 'temperature'
    | 'angle-deg'
    | 'dimensionless'
    | 'integer';

export type FieldDomainRule =
    | 'finite'
    | 'positive'
    | 'non-negative'
    | 'integer'
    | 'positive-integer'
    | 'non-negative-integer'
    | 'unit-interval-open-zero';

export interface UnitScaleEntry {
    readonly canonical: string;
    readonly category: UnitDimensionCategory;
    /** Multiplier mapping 1 unit -> canonical SI base value. */
    readonly toSiFactor: number;
    /** Exact base-10 exponent k when `toSiFactor === 10^k` (`null` for non-power-of-10 such as `rad -> deg`). */
    readonly powerOf10: number | null;
}

const EXACT_POW10: Readonly<Record<number, number>> = Object.freeze({
    0: 1,
    1: 1e1,
    2: 1e2,
    3: 1e3,
    4: 1e4,
    5: 1e5,
    6: 1e6,
    7: 1e7,
    8: 1e8,
    9: 1e9,
    10: 1e10,
    11: 1e11,
    12: 1e12,
    15: 1e15,
});

const DBL_MIN_NORMAL = 2.2250738585072014e-308;

/**
 * Scales `value` by `10^exp` (or arbitrary `factor` when `exp === null`) using exact
 * IEEE-754 integer powers of 10 (`<= 10^15`) for division/multiplication so values
 * such as `15 pJ/m <-> 1.5e-11 J/m` and `3.3 mJ/m^2 <-> 0.0033 J/m^2` avoid 1-ULP
 * reciprocal factor drift.
 */
function scaleByUnitEntry(value: number, entry: UnitScaleEntry, direction: 'to-si' | 'from-si'): number {
    if (value === 0) {
        return 0;
    }
    const exp = entry.powerOf10;
    if (exp !== null) {
        const effectiveExp = direction === 'to-si' ? exp : -exp;
        if (effectiveExp === 0) {
            return normalizeZero(value);
        }
        const absExp = Math.abs(effectiveExp);
        const exactPow = EXACT_POW10[absExp];
        if (exactPow !== undefined) {
            if (effectiveExp > 0) {
                const prod = value * exactPow;
                if (Number.isFinite(prod)) {
                    return normalizeZero(prod);
                }
            } else {
                const quot = value / exactPow;
                if (Number.isFinite(quot) && Math.abs(quot) >= DBL_MIN_NORMAL) {
                    return normalizeZero(quot);
                }
            }
        }
    }
    const raw = direction === 'to-si' ? value * entry.toSiFactor : value / entry.toSiFactor;
    return normalizeZero(raw);
}

const UNIT_REGISTRY: readonly UnitScaleEntry[] = Object.freeze([
    // Magnetization (SI: A/m)
    { canonical: 'A/m', category: 'magnetization', toSiFactor: MAGNETIZATION_TO_SI['A/m'], powerOf10: 0 },
    { canonical: 'kA/m', category: 'magnetization', toSiFactor: MAGNETIZATION_TO_SI['kA/m'], powerOf10: 3 },
    { canonical: 'MA/m', category: 'magnetization', toSiFactor: MAGNETIZATION_TO_SI['MA/m'], powerOf10: 6 },
    { canonical: 'emu/cm^3', category: 'magnetization', toSiFactor: MAGNETIZATION_TO_SI['emu/cm^3'], powerOf10: 3 },

    // Exchange stiffness / surface DMI D_s (SI: J/m)
    { canonical: 'J/m', category: 'exchange', toSiFactor: EXCHANGE_TO_SI['J/m'], powerOf10: 0 },
    { canonical: 'nJ/m', category: 'exchange', toSiFactor: 1e-9, powerOf10: -9 },
    { canonical: 'pJ/m', category: 'exchange', toSiFactor: EXCHANGE_TO_SI['pJ/m'], powerOf10: -12 },
    { canonical: 'erg/cm', category: 'exchange', toSiFactor: EXCHANGE_TO_SI['erg/cm'], powerOf10: -5 },

    // Uniaxial anisotropy (SI: J/m^3)
    { canonical: 'J/m^3', category: 'anisotropy', toSiFactor: ANISOTROPY_TO_SI['J/m^3'], powerOf10: 0 },
    { canonical: 'kJ/m^3', category: 'anisotropy', toSiFactor: ANISOTROPY_TO_SI['kJ/m^3'], powerOf10: 3 },
    { canonical: 'MJ/m^3', category: 'anisotropy', toSiFactor: ANISOTROPY_TO_SI['MJ/m^3'], powerOf10: 6 },
    { canonical: 'erg/cm^3', category: 'anisotropy', toSiFactor: ANISOTROPY_TO_SI['erg/cm^3'], powerOf10: -1 },

    // Surface energy / DMI (SI: J/m^2)
    { canonical: 'J/m^2', category: 'surface-energy', toSiFactor: SURFACE_ENERGY_TO_SI['J/m^2'], powerOf10: 0 },
    { canonical: 'mJ/m^2', category: 'surface-energy', toSiFactor: SURFACE_ENERGY_TO_SI['mJ/m^2'], powerOf10: -3 },
    { canonical: 'uJ/m^2', category: 'surface-energy', toSiFactor: 1e-6, powerOf10: -6 },
    { canonical: 'erg/cm^2', category: 'surface-energy', toSiFactor: SURFACE_ENERGY_TO_SI['erg/cm^2'], powerOf10: -3 },

    // Magnetic flux density (SI: T)
    { canonical: 'T', category: 'field', toSiFactor: FIELD_TO_SI.T, powerOf10: 0 },
    { canonical: 'mT', category: 'field', toSiFactor: FIELD_TO_SI.mT, powerOf10: -3 },
    { canonical: 'uT', category: 'field', toSiFactor: 1e-6, powerOf10: -6 },
    { canonical: 'Oe', category: 'field', toSiFactor: FIELD_TO_SI.Oe, powerOf10: -4 },
    { canonical: 'kOe', category: 'field', toSiFactor: 1e-1, powerOf10: -1 },

    // Current density (SI: A/m^2)
    { canonical: 'A/m^2', category: 'current-density', toSiFactor: CURRENT_DENSITY_TO_SI['A/m^2'], powerOf10: 0 },
    { canonical: 'A/cm^2', category: 'current-density', toSiFactor: CURRENT_DENSITY_TO_SI['A/cm^2'], powerOf10: 4 },
    { canonical: 'kA/cm^2', category: 'current-density', toSiFactor: CURRENT_DENSITY_TO_SI['kA/cm^2'], powerOf10: 7 },
    { canonical: 'GA/m^2', category: 'current-density', toSiFactor: CURRENT_DENSITY_TO_SI['GA/m^2'], powerOf10: 9 },
    { canonical: 'MA/cm^2', category: 'current-density', toSiFactor: CURRENT_DENSITY_TO_SI['MA/cm^2'], powerOf10: 10 },
    { canonical: 'TA/m^2', category: 'current-density', toSiFactor: CURRENT_DENSITY_TO_SI['TA/m^2'], powerOf10: 12 },

    // Length (SI: m)
    { canonical: 'm', category: 'length', toSiFactor: 1, powerOf10: 0 },
    { canonical: 'mm', category: 'length', toSiFactor: 1e-3, powerOf10: -3 },
    { canonical: 'um', category: 'length', toSiFactor: 1e-6, powerOf10: -6 },
    { canonical: 'nm', category: 'length', toSiFactor: 1e-9, powerOf10: -9 },
    { canonical: 'pm', category: 'length', toSiFactor: 1e-12, powerOf10: -12 },
    { canonical: 'angstrom', category: 'length', toSiFactor: 1e-10, powerOf10: -10 },

    // Time (SI: s)
    { canonical: 's', category: 'time', toSiFactor: 1, powerOf10: 0 },
    { canonical: 'ms', category: 'time', toSiFactor: 1e-3, powerOf10: -3 },
    { canonical: 'us', category: 'time', toSiFactor: 1e-6, powerOf10: -6 },
    { canonical: 'ns', category: 'time', toSiFactor: 1e-9, powerOf10: -9 },
    { canonical: 'ps', category: 'time', toSiFactor: 1e-12, powerOf10: -12 },
    { canonical: 'fs', category: 'time', toSiFactor: 1e-15, powerOf10: -15 },

    // Frequency (SI: Hz)
    { canonical: 'Hz', category: 'frequency', toSiFactor: 1, powerOf10: 0 },
    { canonical: 'kHz', category: 'frequency', toSiFactor: 1e3, powerOf10: 3 },
    { canonical: 'MHz', category: 'frequency', toSiFactor: 1e6, powerOf10: 6 },
    { canonical: 'GHz', category: 'frequency', toSiFactor: 1e9, powerOf10: 9 },
    { canonical: 'THz', category: 'frequency', toSiFactor: 1e12, powerOf10: 12 },

    // Temperature (SI: K)
    { canonical: 'K', category: 'temperature', toSiFactor: 1, powerOf10: 0 },

    // Angle (canonical field representation: deg)
    { canonical: 'deg', category: 'angle-deg', toSiFactor: 1, powerOf10: 0 },
    { canonical: 'rad', category: 'angle-deg', toSiFactor: 180 / Math.PI, powerOf10: null },

    // Dimensionless & Integer
    { canonical: '', category: 'dimensionless', toSiFactor: 1, powerOf10: 0 },
    { canonical: '1', category: 'dimensionless', toSiFactor: 1, powerOf10: 0 },
]);

const UNIT_BY_CANONICAL = new Map<string, UnitScaleEntry>();
for (const entry of UNIT_REGISTRY) {
    if (!UNIT_BY_CANONICAL.has(entry.canonical)) {
        UNIT_BY_CANONICAL.set(entry.canonical, entry);
    }
}

/** Case-sensitive and normalized unit alias table (preserves 'mT' vs 'MT', 'mJ' vs 'MJ', 'pJ' vs 'PJ'). */
const UNIT_ALIAS_MAP: Readonly<Record<string, string>> = Object.freeze({
    'A/m': 'A/m',
    'A*m^-1': 'A/m',
    'A*m-1': 'A/m',
    'kA/m': 'kA/m',
    'kA*m^-1': 'kA/m',
    'kA*m-1': 'kA/m',
    'MA/m': 'MA/m',
    'MA*m^-1': 'MA/m',
    'MA*m-1': 'MA/m',
    'emu/cm^3': 'emu/cm^3',
    'emu/cm3': 'emu/cm^3',
    'emu*cm^-3': 'emu/cm^3',
    'emu*cm-3': 'emu/cm^3',
    'emu/cc': 'emu/cm^3',
    'J/m': 'J/m',
    'J*m^-1': 'J/m',
    'J*m-1': 'J/m',
    'nJ/m': 'nJ/m',
    'nJ*m^-1': 'nJ/m',
    'nJ*m-1': 'nJ/m',
    'pJ/m': 'pJ/m',
    'pJ*m^-1': 'pJ/m',
    'pJ*m-1': 'pJ/m',
    'erg/cm': 'erg/cm',
    'erg*cm^-1': 'erg/cm',
    'erg*cm-1': 'erg/cm',
    'J/m^3': 'J/m^3',
    'J/m3': 'J/m^3',
    'J*m^-3': 'J/m^3',
    'J*m-3': 'J/m^3',
    'kJ/m^3': 'kJ/m^3',
    'kJ/m3': 'kJ/m^3',
    'kJ*m^-3': 'kJ/m^3',
    'kJ*m-3': 'kJ/m^3',
    'MJ/m^3': 'MJ/m^3',
    'MJ/m3': 'MJ/m^3',
    'MJ*m^-3': 'MJ/m^3',
    'MJ*m-3': 'MJ/m^3',
    'erg/cm^3': 'erg/cm^3',
    'erg/cm3': 'erg/cm^3',
    'erg*cm^-3': 'erg/cm^3',
    'erg*cm-3': 'erg/cm^3',
    'erg/cc': 'erg/cm^3',
    'J/m^2': 'J/m^2',
    'J/m2': 'J/m^2',
    'J*m^-2': 'J/m^2',
    'J*m-2': 'J/m^2',
    'mJ/m^2': 'mJ/m^2',
    'mJ/m2': 'mJ/m^2',
    'mJ*m^-2': 'mJ/m^2',
    'mJ*m-2': 'mJ/m^2',
    'uJ/m^2': 'uJ/m^2',
    'uJ/m2': 'uJ/m^2',
    'uJ*m^-2': 'uJ/m^2',
    'uJ*m-2': 'uJ/m^2',
    'erg/cm^2': 'erg/cm^2',
    'erg/cm2': 'erg/cm^2',
    'erg*cm^-2': 'erg/cm^2',
    'erg*cm-2': 'erg/cm^2',
    T: 'T',
    mT: 'mT',
    uT: 'uT',
    Oe: 'Oe',
    kOe: 'kOe',
    'A/m^2': 'A/m^2',
    'A/m2': 'A/m^2',
    'A*m^-2': 'A/m^2',
    'A*m-2': 'A/m^2',
    'GA/m^2': 'GA/m^2',
    'GA/m2': 'GA/m^2',
    'GA*m^-2': 'GA/m^2',
    'GA*m-2': 'GA/m^2',
    'TA/m^2': 'TA/m^2',
    'TA/m2': 'TA/m^2',
    'TA*m^-2': 'TA/m^2',
    'TA*m-2': 'TA/m^2',
    'A/cm^2': 'A/cm^2',
    'A/cm2': 'A/cm^2',
    'A*cm^-2': 'A/cm^2',
    'A*cm-2': 'A/cm^2',
    'kA/cm^2': 'kA/cm^2',
    'kA/cm2': 'kA/cm^2',
    'kA*cm^-2': 'kA/cm^2',
    'kA*cm-2': 'kA/cm^2',
    'MA/cm^2': 'MA/cm^2',
    'MA/cm2': 'MA/cm^2',
    'MA*cm^-2': 'MA/cm^2',
    'MA*cm-2': 'MA/cm^2',
    m: 'm',
    mm: 'mm',
    um: 'um',
    nm: 'nm',
    pm: 'pm',
    angstrom: 'angstrom',
    angstroms: 'angstrom',
    '\u00c5': 'angstrom',
    '\u212b': 'angstrom',
    s: 's',
    sec: 's',
    ms: 'ms',
    us: 'us',
    ns: 'ns',
    ps: 'ps',
    fs: 'fs',
    Hz: 'Hz',
    hz: 'Hz',
    kHz: 'kHz',
    khz: 'kHz',
    MHz: 'MHz',
    mhz: 'MHz',
    GHz: 'GHz',
    ghz: 'GHz',
    THz: 'THz',
    thz: 'THz',
    K: 'K',
    deg: 'deg',
    '\u00b0': 'deg',
    rad: 'rad',
    '1': '1',
    '': '',
});

export interface CalculatorFieldSpec {
    readonly key: CalculatorFieldKey;
    readonly label: BilingualCopy;
    readonly symbolAscii: string;
    readonly category: UnitDimensionCategory;
    readonly engineeringUnit: string;
    readonly siUnit: string;
    readonly supportedUnits: readonly string[];
    readonly domain: FieldDomainRule;
    readonly signed: boolean;
}

/**
 * Explicit list of primary signed fields highlighted in the Stage 3A mobile decimal
 * keypad contract (`K_u1`, `D_ind`, `D_bulk`, `B_z`, `theta_SH`, `J`, `m`).
 */
export const PRIMARY_SIGNED_CALCULATOR_FIELDS: readonly PrimarySignedCalculatorFieldKey[] =
    Object.freeze(['K_u1', 'D_ind', 'D_bulk', 'B_z', 'theta_SH', 'J', 'm']);

export const CALCULATOR_FIELD_SPECS: Readonly<Record<CalculatorFieldKey, CalculatorFieldSpec>> =
    Object.freeze({
        M_s: {
            key: 'M_s',
            label: biCopy('Saturation Magnetization', '饱和磁化强度'),
            symbolAscii: 'M_s',
            category: 'magnetization',
            engineeringUnit: 'kA/m',
            siUnit: 'A/m',
            supportedUnits: ['kA/m', 'MA/m', 'emu/cm^3', 'A/m'],
            domain: 'positive',
            signed: false,
        },
        A_ex: {
            key: 'A_ex',
            label: biCopy('Exchange Stiffness', '交换刚度系数'),
            symbolAscii: 'A_ex',
            category: 'exchange',
            engineeringUnit: 'pJ/m',
            siUnit: 'J/m',
            supportedUnits: ['pJ/m', 'nJ/m', 'erg/cm', 'J/m'],
            domain: 'positive',
            signed: false,
        },
        K_u1: {
            key: 'K_u1',
            label: biCopy('Uniaxial Anisotropy', '单轴磁晶各向异性'),
            symbolAscii: 'K_u1',
            category: 'anisotropy',
            engineeringUnit: 'kJ/m^3',
            siUnit: 'J/m^3',
            supportedUnits: ['kJ/m^3', 'MJ/m^3', 'erg/cm^3', 'J/m^3'],
            domain: 'finite',
            signed: true,
        },
        D_ind: {
            key: 'D_ind',
            label: biCopy('Interfacial DMI (N\u00e9el)', '界面 DMI 常数 (N\u00e9el)'),
            symbolAscii: 'D_ind',
            category: 'surface-energy',
            engineeringUnit: 'mJ/m^2',
            siUnit: 'J/m^2',
            supportedUnits: ['mJ/m^2', 'uJ/m^2', 'erg/cm^2', 'J/m^2'],
            domain: 'finite',
            signed: true,
        },
        D_bulk: {
            key: 'D_bulk',
            label: biCopy('Bulk DMI (Bloch)', '体相 DMI 常数 (Bloch)'),
            symbolAscii: 'D_bulk',
            category: 'surface-energy',
            engineeringUnit: 'mJ/m^2',
            siUnit: 'J/m^2',
            supportedUnits: ['mJ/m^2', 'uJ/m^2', 'erg/cm^2', 'J/m^2'],
            domain: 'finite',
            signed: true,
        },
        K_s: {
            key: 'K_s',
            label: biCopy('Surface Anisotropy', '表面各向异性常数'),
            symbolAscii: 'K_s',
            category: 'surface-energy',
            engineeringUnit: 'mJ/m^2',
            siUnit: 'J/m^2',
            supportedUnits: ['mJ/m^2', 'erg/cm^2', 'J/m^2'],
            domain: 'finite',
            signed: true,
        },
        D_s: {
            key: 'D_s',
            label: biCopy('Surface-Normalized DMI', '厚度归一化表面 DMI'),
            symbolAscii: 'D_s',
            category: 'exchange',
            engineeringUnit: 'pJ/m',
            siUnit: 'J/m',
            supportedUnits: ['pJ/m', 'erg/cm', 'J/m'],
            domain: 'finite',
            signed: true,
        },
        alpha: {
            key: 'alpha',
            label: biCopy('Gilbert Damping', 'Gilbert 阻尼系数'),
            symbolAscii: 'alpha',
            category: 'dimensionless',
            engineeringUnit: '',
            siUnit: '',
            supportedUnits: [''],
            domain: 'non-negative',
            signed: false,
        },
        g_factor: {
            key: 'g_factor',
            label: biCopy('Lande g-Factor', 'Lande g 因子'),
            symbolAscii: 'g',
            category: 'dimensionless',
            engineeringUnit: '',
            siUnit: '',
            supportedUnits: [''],
            domain: 'positive',
            signed: false,
        },
        t: {
            key: 't',
            label: biCopy('Film Thickness', '薄膜厚度'),
            symbolAscii: 't',
            category: 'length',
            engineeringUnit: 'nm',
            siUnit: 'm',
            supportedUnits: ['nm', 'angstrom', 'um', 'm'],
            domain: 'positive',
            signed: false,
        },
        Lx: {
            key: 'Lx',
            label: biCopy('Prism Length Lx', '棱柱尺寸 Lx'),
            symbolAscii: 'Lx',
            category: 'length',
            engineeringUnit: 'nm',
            siUnit: 'm',
            supportedUnits: ['nm', 'um', 'm'],
            domain: 'positive',
            signed: false,
        },
        Ly: {
            key: 'Ly',
            label: biCopy('Prism Width Ly', '棱柱尺寸 Ly'),
            symbolAscii: 'Ly',
            category: 'length',
            engineeringUnit: 'nm',
            siUnit: 'm',
            supportedUnits: ['nm', 'um', 'm'],
            domain: 'positive',
            signed: false,
        },
        Lz: {
            key: 'Lz',
            label: biCopy('Prism Thickness Lz', '棱柱尺寸 Lz'),
            symbolAscii: 'Lz',
            category: 'length',
            engineeringUnit: 'nm',
            siUnit: 'm',
            supportedUnits: ['nm', 'um', 'm'],
            domain: 'positive',
            signed: false,
        },
        theta_B_deg: {
            key: 'theta_B_deg',
            label: biCopy('External Field Polar Angle', '外加磁场极角'),
            symbolAscii: 'theta_B',
            category: 'angle-deg',
            engineeringUnit: 'deg',
            siUnit: 'deg',
            supportedUnits: ['deg', 'rad'],
            domain: 'finite',
            signed: true,
        },
        phi_B_deg: {
            key: 'phi_B_deg',
            label: biCopy('External Field Azimuth Angle', '外加磁场方位角'),
            symbolAscii: 'phi_B',
            category: 'angle-deg',
            engineeringUnit: 'deg',
            siUnit: 'deg',
            supportedUnits: ['deg', 'rad'],
            domain: 'finite',
            signed: true,
        },
        Nx: {
            key: 'Nx',
            label: biCopy('Grid Cells Nx', '网格数 Nx'),
            symbolAscii: 'Nx',
            category: 'integer',
            engineeringUnit: '',
            siUnit: '',
            supportedUnits: [''],
            domain: 'positive-integer',
            signed: false,
        },
        Ny: {
            key: 'Ny',
            label: biCopy('Grid Cells Ny', '网格数 Ny'),
            symbolAscii: 'Ny',
            category: 'integer',
            engineeringUnit: '',
            siUnit: '',
            supportedUnits: [''],
            domain: 'positive-integer',
            signed: false,
        },
        Nz: {
            key: 'Nz',
            label: biCopy('Grid Cells Nz', '网格数 Nz'),
            symbolAscii: 'Nz',
            category: 'integer',
            engineeringUnit: '',
            siUnit: '',
            supportedUnits: [''],
            domain: 'positive-integer',
            signed: false,
        },
        dx: {
            key: 'dx',
            label: biCopy('Cell Size dx', '网格步长 dx'),
            symbolAscii: 'dx',
            category: 'length',
            engineeringUnit: 'nm',
            siUnit: 'm',
            supportedUnits: ['nm', 'angstrom', 'm'],
            domain: 'positive',
            signed: false,
        },
        dy: {
            key: 'dy',
            label: biCopy('Cell Size dy', '网格步长 dy'),
            symbolAscii: 'dy',
            category: 'length',
            engineeringUnit: 'nm',
            siUnit: 'm',
            supportedUnits: ['nm', 'angstrom', 'm'],
            domain: 'positive',
            signed: false,
        },
        dz: {
            key: 'dz',
            label: biCopy('Cell Size dz', '网格步长 dz'),
            symbolAscii: 'dz',
            category: 'length',
            engineeringUnit: 'nm',
            siUnit: 'm',
            supportedUnits: ['nm', 'angstrom', 'm'],
            domain: 'positive',
            signed: false,
        },
        PBC_x: {
            key: 'PBC_x',
            label: biCopy('PBC Repeats X', 'X 周期边界重复数'),
            symbolAscii: 'PBC_x',
            category: 'integer',
            engineeringUnit: '',
            siUnit: '',
            supportedUnits: [''],
            domain: 'non-negative-integer',
            signed: false,
        },
        PBC_y: {
            key: 'PBC_y',
            label: biCopy('PBC Repeats Y', 'Y 周期边界重复数'),
            symbolAscii: 'PBC_y',
            category: 'integer',
            engineeringUnit: '',
            siUnit: '',
            supportedUnits: [''],
            domain: 'non-negative-integer',
            signed: false,
        },
        PBC_z: {
            key: 'PBC_z',
            label: biCopy('PBC Repeats Z', 'Z 周期边界重复数'),
            symbolAscii: 'PBC_z',
            category: 'integer',
            engineeringUnit: '',
            siUnit: '',
            supportedUnits: [''],
            domain: 'non-negative-integer',
            signed: false,
        },
        B_z: {
            key: 'B_z',
            label: biCopy('Out-of-Plane Field B_z', '面外磁感应强度 B_z'),
            symbolAscii: 'B_z',
            category: 'field',
            engineeringUnit: 'mT',
            siUnit: 'T',
            supportedUnits: ['mT', 'Oe', 'kOe', 'T'],
            domain: 'finite',
            signed: true,
        },
        B_ext: {
            key: 'B_ext',
            label: biCopy('Static Bias Field B_ext', '静态偏置磁场 B_ext'),
            symbolAscii: 'B_ext',
            category: 'field',
            engineeringUnit: 'mT',
            siUnit: 'T',
            supportedUnits: ['mT', 'Oe', 'kOe', 'T'],
            domain: 'finite',
            signed: true,
        },
        Delta_B0: {
            key: 'Delta_B0',
            label: biCopy('Inhomogeneous Broadening', '非均匀线宽展宽'),
            symbolAscii: 'Delta_B0',
            category: 'field',
            engineeringUnit: 'mT',
            siUnit: 'T',
            supportedUnits: ['mT', 'Oe', 'T'],
            domain: 'non-negative',
            signed: false,
        },
        B_rf: {
            key: 'B_rf',
            label: biCopy('RF Excitation Amplitude', '射频激励幅值'),
            symbolAscii: 'B_rf',
            category: 'field',
            engineeringUnit: 'mT',
            siUnit: 'T',
            supportedUnits: ['mT', 'Oe', 'T'],
            domain: 'non-negative',
            signed: false,
        },
        f_max: {
            key: 'f_max',
            label: biCopy('Sinc Cutoff Frequency', 'Sinc 截止频率'),
            symbolAscii: 'f_max',
            category: 'frequency',
            engineeringUnit: 'GHz',
            siUnit: 'Hz',
            supportedUnits: ['GHz', 'MHz', 'THz', 'Hz'],
            domain: 'positive',
            signed: false,
        },
        dt_sample: {
            key: 'dt_sample',
            label: biCopy('Sampling Interval', '采样时间步长'),
            symbolAscii: 'dt_sample',
            category: 'time',
            engineeringUnit: 'ps',
            siUnit: 's',
            supportedUnits: ['ps', 'ns', 'fs', 's'],
            domain: 'positive',
            signed: false,
        },
        T_total: {
            key: 'T_total',
            label: biCopy('Total Ring-Down Duration', '总弛豫采样时长'),
            symbolAscii: 'T_total',
            category: 'time',
            engineeringUnit: 'ns',
            siUnit: 's',
            supportedUnits: ['ns', 'ps', 'us', 's'],
            domain: 'positive',
            signed: false,
        },
        t_0: {
            key: 't_0',
            label: biCopy('Sinc Center Delay', 'Sinc 脉冲中心延迟'),
            symbolAscii: 't_0',
            category: 'time',
            engineeringUnit: 'ps',
            siUnit: 's',
            supportedUnits: ['ps', 'ns', 's'],
            domain: 'non-negative',
            signed: false,
        },
        theta_SH: {
            key: 'theta_SH',
            label: biCopy('Spin Hall Angle', '自旋霍尔角'),
            symbolAscii: 'theta_SH',
            category: 'dimensionless',
            engineeringUnit: '',
            siUnit: '',
            supportedUnits: [''],
            domain: 'finite',
            signed: true,
        },
        eta_FL: {
            key: 'eta_FL',
            label: biCopy('Field-Like to Damping-Like Ratio', '类场与类阻尼力矩比'),
            symbolAscii: 'eta_FL',
            category: 'dimensionless',
            engineeringUnit: '',
            siUnit: '',
            supportedUnits: [''],
            domain: 'finite',
            signed: true,
        },
        J: {
            key: 'J',
            label: biCopy('Charge Current Density', '电荷电流密度'),
            symbolAscii: 'J',
            category: 'current-density',
            engineeringUnit: 'A/m^2',
            siUnit: 'A/m^2',
            supportedUnits: ['A/cm^2', 'MA/cm^2', 'A/m^2'],
            domain: 'finite',
            signed: true,
        },
        t_FM: {
            key: 't_FM',
            label: biCopy('SOT Active FM Thickness', 'SOT 铁磁作用层厚度'),
            symbolAscii: 't_FM',
            category: 'length',
            engineeringUnit: 'nm',
            siUnit: 'm',
            supportedUnits: ['nm', 'angstrom', 'm'],
            domain: 'positive',
            signed: false,
        },
        Pol: {
            key: 'Pol',
            label: biCopy('Spin Polarization', '载流子自旋极化率'),
            symbolAscii: 'Pol',
            category: 'dimensionless',
            engineeringUnit: '',
            siUnit: '',
            supportedUnits: [''],
            domain: 'finite',
            signed: true,
        },
        xi: {
            key: 'xi',
            label: biCopy('Non-Adiabaticity Parameter', '非绝热自旋转移参数'),
            symbolAscii: 'xi',
            category: 'dimensionless',
            engineeringUnit: '',
            siUnit: '',
            supportedUnits: [''],
            domain: 'finite',
            signed: true,
        },
        T: {
            key: 'T',
            label: biCopy('Bath Temperature', '热浴温度'),
            symbolAscii: 'T',
            category: 'temperature',
            engineeringUnit: 'K',
            siUnit: 'K',
            supportedUnits: ['K'],
            domain: 'non-negative',
            signed: false,
        },
        dt: {
            key: 'dt',
            label: biCopy('Fixed Integration Step FixDt', '固定积分步长 FixDt'),
            symbolAscii: 'dt',
            category: 'time',
            engineeringUnit: 'fs',
            siUnit: 's',
            supportedUnits: ['fs', 'ps', 's'],
            domain: 'positive',
            signed: false,
        },
        callen_m: {
            key: 'callen_m',
            label: biCopy('Reduced Magnetization m(T)', '约化磁化强度 m(T)'),
            symbolAscii: 'm(T)',
            category: 'dimensionless',
            engineeringUnit: '',
            siUnit: '',
            supportedUnits: [''],
            domain: 'unit-interval-open-zero',
            signed: false,
        },
        m: {
            key: 'm',
            label: biCopy('Topological Vorticity m', '拓扑涡度整数 m'),
            symbolAscii: 'm',
            category: 'integer',
            engineeringUnit: '',
            siUnit: '',
            supportedUnits: [''],
            domain: 'integer',
            signed: true,
        },
        helicity_deg: {
            key: 'helicity_deg',
            label: biCopy('Helicity Offset gamma_h', '螺旋度角 gamma_h'),
            symbolAscii: 'gamma_h',
            category: 'angle-deg',
            engineeringUnit: 'deg',
            siUnit: 'deg',
            supportedUnits: ['deg', 'rad'],
            domain: 'finite',
            signed: true,
        },
        R_tex: {
            key: 'R_tex',
            label: biCopy('Texture Radius R_tex', '自旋织构特征半径 R_tex'),
            symbolAscii: 'R_tex',
            category: 'length',
            engineeringUnit: 'nm',
            siUnit: 'm',
            supportedUnits: ['nm', 'um', 'm'],
            domain: 'positive',
            signed: false,
        },
        topo_Nx: {
            key: 'topo_Nx',
            label: biCopy('Texture Grid Nx', '织构采样网格 Nx'),
            symbolAscii: 'Nx_tex',
            category: 'integer',
            engineeringUnit: '',
            siUnit: '',
            supportedUnits: [''],
            domain: 'positive-integer',
            signed: false,
        },
        topo_Ny: {
            key: 'topo_Ny',
            label: biCopy('Texture Grid Ny', '织构采样网格 Ny'),
            symbolAscii: 'Ny_tex',
            category: 'integer',
            engineeringUnit: '',
            siUnit: '',
            supportedUnits: [''],
            domain: 'positive-integer',
            signed: false,
        },
        topo_Lx: {
            key: 'topo_Lx',
            label: biCopy('Texture Box Lx', '织构采样窗口 Lx'),
            symbolAscii: 'Lx_tex',
            category: 'length',
            engineeringUnit: 'nm',
            siUnit: 'm',
            supportedUnits: ['nm', 'um', 'm'],
            domain: 'positive',
            signed: false,
        },
        topo_Ly: {
            key: 'topo_Ly',
            label: biCopy('Texture Box Ly', '织构采样窗口 Ly'),
            symbolAscii: 'Ly_tex',
            category: 'length',
            engineeringUnit: 'nm',
            siUnit: 'm',
            supportedUnits: ['nm', 'um', 'm'],
            domain: 'positive',
            signed: false,
        },
    });

const CANONICAL_SI_OPTION_UNITS: ReadonlySet<string> = new Set<string>([
    'A/m',
    'J/m',
    'J/m^3',
    'J/m^2',
    'T',
    'A/m^2',
    'm',
    's',
    'Hz',
    'K',
    'rad',
]);

function stripOptionalSiLabelSuffix(rawUnit: string): string {
    return rawUnit.replace(/\s*\(SI\)\s*$/i, '').trim();
}

/**
 * Returns `true` when a calculator field specification represents a pure dimensionless
 * scalar or integer count (`alpha`, `g_factor`, `Nx..Nz`, `PBC_x..z`, `theta_SH`, `Pol`, etc.)
 * that must never render a unit selector, SI conversion block, or fake `'1'` suffix.
 */
export function isDimensionlessFieldSpec(
    spec: Pick<CalculatorFieldSpec, 'category' | 'engineeringUnit' | 'siUnit'>,
): boolean {
    return (
        spec.category === 'dimensionless' ||
        spec.category === 'integer' ||
        (spec.engineeringUnit === '' && spec.siUnit === '')
    );
}

/**
 * Formats a canonical unit key for `<select><option>` dropdown labels:
 * - Converts ASCII powers and special prefixes to semantic Unicode (`kJ/m³`, `mJ/m²`, `μm`, `Å`, `°`).
 * - Returns `''` for dimensionless `''` or `'1'` (never `'1'`).
 * - Appends `' (SI)'` to the canonical SI unit option (e.g. `'J/m (SI)'`, `'A/m (SI)'`, `'J/m³ (SI)'`).
 */
export function formatUnitOptionLabel(
    unit: string,
    specOrSiUnit?: Pick<CalculatorFieldSpec, 'siUnit' | 'category'> | string,
): string {
    const clean = stripOptionalSiLabelSuffix(unit);
    if (!clean || clean === '1') {
        return '';
    }
    let display = clean;
    if (display === 'angstrom') {
        display = '\u00c5';
    } else if (display === 'deg') {
        display = '\u00b0';
    } else if (display === 'um') {
        display = '\u03bcm';
    } else if (display === 'uT') {
        display = '\u03bcT';
    } else if (display === 'us') {
        display = '\u03bcs';
    } else if (display.startsWith('uJ/')) {
        display = `\u03bcJ/${display.slice(3)}`;
    }
    display = display
        .replace(/\^2\b/g, '\u00b2')
        .replace(/\^3\b/g, '\u00b3')
        .replace(/\^-1\b/g, '\u207b\u00b9')
        .replace(/\^-2\b/g, '\u207b\u00b2')
        .replace(/\^-3\b/g, '\u207b\u00b3');

    let isSiOption = false;
    if (typeof specOrSiUnit === 'string') {
        isSiOption = specOrSiUnit.length > 0 && clean === stripOptionalSiLabelSuffix(specOrSiUnit);
    } else if (specOrSiUnit !== undefined) {
        isSiOption =
            specOrSiUnit.category === 'angle-deg'
                ? clean === 'rad'
                : specOrSiUnit.siUnit.length > 0 && clean === specOrSiUnit.siUnit;
    } else {
        isSiOption = CANONICAL_SI_OPTION_UNITS.has(clean);
    }

    return isSiOption ? `${display} (SI)` : display;
}

/** Resolves the active display unit for a field under `'engineering'` vs `'si'` unit system mode. */
export function resolveFieldDisplayUnit(
    fieldKey: CalculatorFieldKey,
    unitSystem: UnitSystemMode,
    unitOverride?: string,
): string {
    const spec = CALCULATOR_FIELD_SPECS[fieldKey];
    if (unitOverride !== undefined) {
        const cleanedOverride = stripOptionalSiLabelSuffix(unitOverride);
        if (spec.supportedUnits.includes(cleanedOverride)) {
            return cleanedOverride;
        }
        const normalizedAscii = replaceUnicodeSuperscripts(cleanedOverride).replace(
            /[\u00b5\u03bc]/g,
            'u',
        );
        const aliasResolved =
            UNIT_ALIAS_MAP[cleanedOverride] ??
            UNIT_ALIAS_MAP[normalizedAscii] ??
            normalizedAscii;
        if (spec.supportedUnits.includes(aliasResolved)) {
            return aliasResolved;
        }
    }
    return unitSystem === 'engineering' ? spec.engineeringUnit : spec.siUnit;
}

/**
 * Formats a display-unit or SI float64 cleanly via `Number(val.toPrecision(12)).toString()`
 * (or custom `significantDigits` in `[2, 12]` for experimental readouts applied to inputs)
 * with `-0` normalized to `0`, preventing IEEE-754 decimal drift such as `15.000000000000002`.
 */
export function formatDisplayNumber(value: number, significantDigits: number = 12): string {
    if (!Number.isFinite(value)) {
        return '';
    }
    const clean = normalizeZero(value);
    if (clean === 0) {
        return '0';
    }
    const digits = Math.min(12, Math.max(2, Math.trunc(significantDigits)));
    if (digits < 12) {
        const abs = Math.abs(clean);
        if (abs >= 1e5 || abs < 1e-3) {
            return Number(clean.toPrecision(digits))
                .toExponential()
                .replace('e+', 'e');
        }
    }
    const rounded = Number(clean.toPrecision(digits));
    if (Number.isFinite(rounded) && rounded !== 0) {
        return normalizeZero(rounded).toString();
    }
    // Extreme subnormal fallback where `toPrecision` round-trips accurately via `toExponential`
    return clean.toExponential(Math.max(1, digits - 1)).replace(/\.?0+e/, 'e');
}

/**
 * Formats any finite numeric value in clean SI notation:
 * - Returns `'0'` for exact zero (`0` and `-0`).
 * - Omits redundant `'e0'` when base-10 exponent is `0` (`|x| in [1, 10)` -> e.g. `3.7849`, `1.0573`, `2.0298`).
 * - Uses canonical scientific notation (`mantissa` + `e` + `exponent`, e.g. `5.8e5`, `1.5e-11`, `7.2882e-1`)
 *   for all non-zero exponents (`exponent !== 0`).
 */
export function formatSiScientificNumber(
    value: number,
    significantDigits: number = 5,
): string {
    if (!Number.isFinite(value)) {
        return '';
    }
    const clean = normalizeZero(value);
    if (clean === 0) {
        return '0';
    }
    const digits = Math.min(15, Math.max(1, Math.trunc(significantDigits)));
    const rawExpStr = clean.toExponential(Math.max(0, digits - 1));
    const [rawMantissa, rawExp] = rawExpStr.split('e');
    const trimmedMantissa = (rawMantissa ?? '0')
        .replace(/(\.\d*?[1-9])0+$/, '$1')
        .replace(/\.0+$/, '');
    const expNum = Number(rawExp ?? '0');
    if (expNum === 0) {
        return trimmedMantissa;
    }
    return `${trimmedMantissa}e${expNum}`;
}

/**
 * Formats a positive value given by its base-10 logarithm `log10(x)` into clean `e`-notation
 * without overflowing IEEE-754 `float64` (`|log10(x)| > 308`, e.g. Néel-Arrhenius retention
 * lifetimes `tau = tau_0 * exp(Delta)` for `Delta > 709`) and without emitting `'e0'`.
 */
export function formatLog10AsSiScientific(
    log10Value: number,
    significantDigits: number = 4,
): string {
    if (!Number.isFinite(log10Value)) {
        return '';
    }
    const digits = Math.min(12, Math.max(1, Math.trunc(significantDigits)));
    let exp = Math.floor(log10Value);
    const frac = log10Value - exp;
    const rawMant = Math.pow(10, frac);
    let roundedMant = Number(rawMant.toPrecision(digits));
    if (roundedMant >= 10) {
        roundedMant = 1;
        exp += 1;
    }
    const mantStr = roundedMant.toString();
    return exp === 0 ? mantStr : `${mantStr}e${exp}`;
}

/** Converts an SI value into the requested display unit (`null` on invalid unit or non-finite value). */
export function convertFromSi(siValue: number, displayUnit: string): number | null {
    if (!isFiniteNumber(siValue)) {
        return null;
    }
    const stripped = replaceUnicodeSuperscripts(stripOptionalSiLabelSuffix(displayUnit)).replace(
        /[\u00b5\u03bc]/g,
        'u',
    );
    const canonical = UNIT_ALIAS_MAP[stripped] ?? stripped;
    const entry = UNIT_BY_CANONICAL.get(canonical);
    if (!entry) {
        return null;
    }
    const res = scaleByUnitEntry(siValue, entry, 'from-si');
    return Number.isFinite(res) ? res : null;
}

/** Converts a display-unit value into its canonical SI base value (`null` on invalid unit or overflow). */
export function convertToSi(displayValue: number, displayUnit: string): number | null {
    if (!isFiniteNumber(displayValue)) {
        return null;
    }
    const stripped = replaceUnicodeSuperscripts(stripOptionalSiLabelSuffix(displayUnit)).replace(
        /[\u00b5\u03bc]/g,
        'u',
    );
    const canonical = UNIT_ALIAS_MAP[stripped] ?? stripped;
    const entry = UNIT_BY_CANONICAL.get(canonical);
    if (!entry) {
        return null;
    }
    const res = scaleByUnitEntry(displayValue, entry, 'to-si');
    return Number.isFinite(res) ? res : null;
}

const UNICODE_SUPERSCRIPTS: Readonly<Record<string, string>> = Object.freeze({
    '\u2070': '0',
    '\u00b9': '1',
    '\u00b2': '2',
    '\u00b3': '3',
    '\u2074': '4',
    '\u2075': '5',
    '\u2076': '6',
    '\u2077': '7',
    '\u2078': '8',
    '\u2079': '9',
    '\u207a': '+',
    '\u207b': '-',
});

function replaceUnicodeSuperscripts(input: string): string {
    return input.replace(/[\u2070\u00b9\u00b2\u00b3\u2074-\u2079\u207a\u207b]+/g, (seq) => {
        let ascii = '';
        for (const ch of seq) {
            ascii += UNICODE_SUPERSCRIPTS[ch] ?? ch;
        }
        return `^${ascii}`;
    });
}

/**
 * Normalizes pasted scientific/engineering text:
 * - Converts Unicode minus (`U+2212`), en-dash (`U+2013`), figure/non-breaking hyphens,
 *   and fullwidth signs into ASCII `-` / `+`.
 * - Converts NBSP (`U+00A0`), thin spaces (`U+2009`), narrow NBSP (`U+202F`), and ZWSP
 *   into regular ASCII whitespace.
 * - Converts Unicode superscripts (`m²` -> `m^2`, `10⁻¹¹` -> `10^-11`), micro symbols
 *   (`µ`, `μ` -> `u`), and `1.5 x 10^-11` / `1.5 × 10^-11` into `1.5e-11`.
 * - Strips thin-space or underscore thousands separators between digit groups (`376 000` -> `376000`).
 */
export function normalizeNumericInputString(raw: string): string {
    let s = raw
        .replace(/[\u200b\ufeff]/g, '')
        .replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g, ' ')
        .replace(/[\u2212\u2013\u2010\u2011\u2012\ufe63\uff0d]/g, '-')
        .replace(/\uff0b/g, '+')
        .replace(/[\u00b5\u03bc]/g, 'u');

    s = replaceUnicodeSuperscripts(s).trim();

    // Strip optional leading '=' from copied preview strings such as '= 1.5 x 10^-11 J/m' or '= 5.8 × 105 A/m'
    s = s.replace(/^=\s*/, '');

    // Strip underscore or space digit-grouping inside the leading numeric token before `x 10^` collapse
    // (never across '^' exponents, and supporting compact no-space unit suffixes like '376 000A/m')
    s = s.replace(/(^|[+-]|\d)[ _](?=\d{3}(?!\d|\^))/g, '$1');

    // Collapse "1.5 x 10^-11", "1.5 × 10⁻¹¹J/m", "1.5 x 10^{-11}pJ/m", "1.5 \times 10^{-11}J/m",
    // or HTML-copied "1.5 × 10-11J/m" / "5.8 × 105A/m" (with or without space before unit) into "1.5e-11..."
    s = s.replace(
        /^([+-]?(?:\d+\.?\d*|\.\d+))\s*(?:[xX\u00d7*\u00b7\u22c5\u2715]|\\times(?![A-Za-z])|\\cdot(?![A-Za-z]))\s*10(?:\s*\^\s*(?:\{\s*([+-]?\d+)\s*\}|\(\s*([+-]?\d+)\s*\)|([+-]?\d+))|([+-]?\d+))(?!\d|\.\d)/,
        (_m, mant: string, braceExp?: string, parenExp?: string, caretExp?: string, bareExp?: string) =>
            `${mant}e${braceExp ?? parenExp ?? caretExp ?? bareExp ?? '0'}`,
    );

    // Collapse bare power-of-10 scientific notation without leading mantissa ("10^-11 J/m", "10⁻¹¹J/m", "-10^{-3}J/m^2")
    s = s.replace(
        /^([+-]?)10\s*\^\s*(?:\{\s*([+-]?\d+)\s*\}|\(\s*([+-]?\d+)\s*\)|([+-]?\d+))(?!\d|\.\d)/,
        (_m, sign: string, braceExp?: string, parenExp?: string, caretExp?: string) =>
            `${sign}1e${braceExp ?? parenExp ?? caretExp ?? '0'}`,
    );

    // Normalize trailing incomplete scientific caret entry ("1.5 x 10^" / "1.5 x 10^-" / "10^-") to "1.5e-" / "1e-"
    s = s.replace(
        /^([+-]?(?:\d+\.?\d*|\.\d+))\s*(?:[xX\u00d7*\u00b7\u22c5\u2715]|\\times(?![A-Za-z])|\\cdot(?![A-Za-z]))\s*10\s*\^\s*([+-]?)$/,
        (_m, mant: string, sign: string) => `${mant}e${sign}`,
    );
    s = s.replace(
        /^([+-]?)10\s*\^\s*([+-]?)$/,
        (_m, sign: string, expSign: string) => `${sign}1e${expSign}`,
    );

    return s.replace(/\s+/g, ' ').trim();
}

function isIncompleteNumberToken(s: string): boolean {
    return (
        s === '+' ||
        s === '-' ||
        s === '.' ||
        s === '+.' ||
        s === '-.' ||
        /^[+-]?(?:\d+\.?\d*|\.\d+)[eE][+-]?$/.test(s)
    );
}

function resolveExplicitUnitToken(
    rawUnitToken: string,
    expectedCategory: UnitDimensionCategory,
): { entry: UnitScaleEntry } | { errorCode: 'unknown-unit' | 'incompatible-unit' } {
    const normalizedCompound = stripOptionalSiLabelSuffix(rawUnitToken)
        .replace(/[\u00b7\u22c5\u2219]/g, '*')
        .replace(/([A-Za-z])\s+([A-Za-z]+(?:\^\s*[+-]?\d+|[+-]\d+))/g, '$1*$2');
    const cleaned = normalizedCompound.replace(/\s+/g, '');
    // Special case: 'A' pasted on a length field means Angstrom (1e-10 m), whereas 'A/m' is Ampere/meter
    if (cleaned === 'A' && expectedCategory === 'length') {
        return { entry: UNIT_BY_CANONICAL.get('angstrom')! };
    }
    const mapped = UNIT_ALIAS_MAP[cleaned];
    if (mapped === undefined) {
        return { errorCode: 'unknown-unit' };
    }
    const entry = UNIT_BY_CANONICAL.get(mapped);
    if (!entry) {
        return { errorCode: 'unknown-unit' };
    }
    const categoryMatches =
        entry.category === expectedCategory ||
        (expectedCategory === 'integer' && entry.category === 'dimensionless' && mapped === '');
    if (!categoryMatches) {
        return { errorCode: 'incompatible-unit' };
    }
    return { entry };
}

function validateDomainRule(
    siValue: number,
    rule: FieldDomainRule,
    spec: CalculatorFieldSpec,
): FieldValidationError | null {
    switch (rule) {
        case 'finite':
            return isFiniteNumber(siValue)
                ? null
                : {
                      code: 'non-finite',
                      message: biCopy(
                          `${spec.symbolAscii} must be a finite number.`,
                          `${spec.symbolAscii} 必须为有限实数。`,
                      ),
                  };
        case 'positive':
            return isPositiveFinite(siValue)
                ? null
                : {
                      code: 'domain-positive',
                      message: biCopy(
                          `${spec.symbolAscii} must be strictly positive (> 0).`,
                          `${spec.symbolAscii} 必须严格大于 0（> 0）。`,
                      ),
                  };
        case 'non-negative':
            return isNonNegativeFinite(siValue)
                ? null
                : {
                      code: 'domain-non-negative',
                      message: biCopy(
                          `${spec.symbolAscii} must be non-negative (>= 0).`,
                          `${spec.symbolAscii} 必须大于或等于 0（>= 0）。`,
                      ),
                  };
        case 'integer':
            return Number.isSafeInteger(siValue)
                ? null
                : {
                      code: 'domain-integer',
                      message: biCopy(
                          `${spec.symbolAscii} must be an exact integer.`,
                          `${spec.symbolAscii} 必须为整数。`,
                      ),
                  };
        case 'positive-integer':
            return isPositiveInteger(siValue)
                ? null
                : {
                      code: 'domain-positive-integer',
                      message: biCopy(
                          `${spec.symbolAscii} must be a positive integer (>= 1).`,
                          `${spec.symbolAscii} 必须为正整数（>= 1）。`,
                      ),
                  };
        case 'non-negative-integer':
            return isNonNegativeInteger(siValue)
                ? null
                : {
                      code: 'domain-non-negative',
                      message: biCopy(
                          `${spec.symbolAscii} must be a non-negative integer (>= 0).`,
                          `${spec.symbolAscii} 必须为非负整数（>= 0）。`,
                      ),
                  };
        case 'unit-interval-open-zero':
            return isFiniteNumber(siValue) && siValue > 0 && siValue <= 1
                ? null
                : {
                      code: 'domain-unit-interval',
                      message: biCopy(
                          `${spec.symbolAscii} must lie in (0, 1].`,
                          `${spec.symbolAscii} 必须位于区间 (0, 1] 内。`,
                      ),
                  };
    }
}

/**
 * Multi-format engineering/SI input parser for a typed calculator field.
 * Accepts decimals, scientific notation (`1.5e-11`, `1.5 x 10^-11`), and pasted
 * unit suffixes (`15 pJ/m`, `-1.57 mJ/m²`, `800 emu/cm³`), returning authoritative SI float64.
 */
export function parseFieldInput(
    rawInput: string,
    fieldKey: CalculatorFieldKey,
    activeDisplayUnit: string,
): ParsedFieldResult {
    const spec = CALCULATOR_FIELD_SPECS[fieldKey];
    const normalized = normalizeNumericInputString(rawInput);

    if (normalized.length === 0) {
        return {
            ok: false,
            isEmpty: true,
            error: {
                code: 'empty',
                message: biCopy(
                    `${spec.symbolAscii} is unset.`,
                    `${spec.symbolAscii} 当前未设定。`,
                ),
            },
        };
    }

    if (isIncompleteNumberToken(normalized)) {
        return {
            ok: false,
            isEmpty: false,
            error: {
                code: 'incomplete-number',
                message: biCopy(
                    `Finish typing a numeric value for ${spec.symbolAscii}.`,
                    `请继续输入完整的 ${spec.symbolAscii} 数值。`,
                ),
            },
        };
    }

    const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(?:\s*(.+))?$/.exec(normalized);
    if (!match) {
        return {
            ok: false,
            isEmpty: false,
            error: {
                code: 'invalid-syntax',
                message: biCopy(
                    `Invalid numeric format for ${spec.symbolAscii}.`,
                    `${spec.symbolAscii} 的数值格式无效。`,
                ),
            },
        };
    }

    const numericPart = match[1]!;
    const rawUnitPart = match[2]?.trim() ?? '';
    const parsedNum = Number(numericPart);

    if (!Number.isFinite(parsedNum)) {
        return {
            ok: false,
            isEmpty: false,
            error: {
                code: 'non-finite',
                message: biCopy(
                    `Value for ${spec.symbolAscii} exceeds IEEE-754 double-precision range.`,
                    `${spec.symbolAscii} 超出 IEEE-754 双精度浮点数表示范围。`,
                ),
            },
        };
    }

    let resolvedEntry: UnitScaleEntry;
    let explicitUnit: string | null = null;

    if (rawUnitPart.length > 0) {
        if (isIncompleteNumberToken(`${numericPart}${rawUnitPart}`)) {
            return {
                ok: false,
                isEmpty: false,
                error: {
                    code: 'incomplete-number',
                    message: biCopy(
                        `Finish typing scientific exponent for ${spec.symbolAscii}.`,
                        `请补全 ${spec.symbolAscii} 的科学计数法指数。`,
                    ),
                },
            };
        }
        const unitRes = resolveExplicitUnitToken(rawUnitPart, spec.category);
        if ('errorCode' in unitRes) {
            const expectedStr = spec.supportedUnits.filter((u) => u.length > 0).join(', ') || 'dimensionless';
            return {
                ok: false,
                isEmpty: false,
                error: {
                    code: unitRes.errorCode,
                    message:
                        unitRes.errorCode === 'incompatible-unit'
                            ? biCopy(
                                  `Unit '${rawUnitPart}' is incompatible with ${spec.symbolAscii} (expected ${expectedStr}).`,
                                  `单位 '${rawUnitPart}' 与 ${spec.symbolAscii} 量纲不兼容（期望单位: ${expectedStr}）。`,
                              )
                            : biCopy(
                                  `Unrecognized unit '${rawUnitPart}' for ${spec.symbolAscii} (supported: ${expectedStr}).`,
                                  `无法识别 ${spec.symbolAscii} 的单位 '${rawUnitPart}'（支持单位: ${expectedStr}）。`,
                              ),
                },
            };
        }
        resolvedEntry = unitRes.entry;
        explicitUnit = resolvedEntry.canonical;
    } else {
        const canonicalActive = UNIT_ALIAS_MAP[activeDisplayUnit] ?? activeDisplayUnit;
        const entry = UNIT_BY_CANONICAL.get(canonicalActive);
        if (!entry) {
            return {
                ok: false,
                isEmpty: false,
                error: {
                    code: 'unknown-unit',
                    message: biCopy(
                        `Unsupported display unit '${activeDisplayUnit}'.`,
                        `不支持的显示单位 '${activeDisplayUnit}'。`,
                    ),
                },
            };
        }
        resolvedEntry = entry;
    }

    const displayClean = normalizeZero(parsedNum);
    const siVal = scaleByUnitEntry(displayClean, resolvedEntry, 'to-si');
    if (!Number.isFinite(siVal)) {
        return {
            ok: false,
            isEmpty: false,
            error: {
                code: 'non-finite',
                message: biCopy(
                    `Converted SI value for ${spec.symbolAscii} overflowed IEEE-754 double precision.`,
                    `${spec.symbolAscii} 换算为 SI 单位后发生双精度溢出。`,
                ),
            },
        };
    }

    const domainErr = validateDomainRule(siVal, spec.domain, spec);
    if (domainErr !== null) {
        return {
            ok: false,
            isEmpty: false,
            error: domainErr,
        };
    }

    return {
        ok: true,
        displayValue: displayClean,
        siValue: siVal,
        explicitUnit,
        resolvedUnit: resolvedEntry.canonical,
    };
}

/**
 * Returns mobile keypad and sign-flip ergonomics metadata for a calculator field:
 * - In `'engineering'` mode: `inputMode = 'decimal'` (with `supportsSignFlip = true` on signed fields
 *   including `K_u1`, `D_ind`, `D_bulk`, `B_z`, `theta_SH`, `J`, `m`).
 * - In `'si'` scientific mode: `inputMode = 'text'` so mobile keyboards expose `'e'` and `'-'`.
 */
export function getFieldInputAttributes(
    fieldKey: CalculatorFieldKey,
    unitSystem: UnitSystemMode,
): FieldInputAttributes {
    const spec = CALCULATOR_FIELD_SPECS[fieldKey];
    const inputMode: FieldInputMode = unitSystem === 'si' ? 'text' : 'decimal';
    return Object.freeze({
        inputMode,
        supportsSignFlip: spec.signed,
        autoComplete: 'off',
        spellCheck: false,
    });
}

/**
 * Builds structured mantissa / exponent / semantic unit preview data for live SI display
 * and one-click clipboard copy (e.g. `15` in `pJ/m` -> `1.5 x 10^-11 J/m`, `copyText: '1.5e-11'`).
 */
export function buildStructuredSiPreview(
    siValue: number | null,
    siUnit: string,
): StructuredSiPreview | null {
    if (siValue === null || !Number.isFinite(siValue)) {
        return null;
    }
    const clean = normalizeZero(siValue);
    const siUnitParts = tokenizeUnitDisplay(siUnit);
    const unitSuffix = siUnit && siUnit !== '1' ? ` ${siUnit}` : '';

    if (clean === 0) {
        return Object.freeze({
            siValue: 0,
            siUnit,
            siUnitParts,
            mantissa: '0',
            exponent: 0,
            useScientific: false,
            scientificText: '0',
            copyText: '0',
            plainText: `= 0${unitSuffix}`,
        });
    }

    // Thermal bath temperature (Kelvin) always formats as plain decimal (e.g. '300 K', '4.2 K')
    if (siUnit === 'K') {
        const plainKelvin = formatDisplayNumber(clean);
        return Object.freeze({
            siValue: clean,
            siUnit,
            siUnitParts,
            mantissa: plainKelvin,
            exponent: 0,
            useScientific: false,
            scientificText: plainKelvin,
            copyText: plainKelvin,
            plainText: `= ${plainKelvin}${unitSuffix}`,
        });
    }

    const rounded = Number(clean.toPrecision(12));
    const expSource =
        Number.isFinite(rounded) && rounded !== 0
            ? rounded.toExponential()
            : clean.toExponential(11);
    const [rawMantissa, rawExp] = expSource.split('e');
    const exponent = Number(rawExp ?? '0');
    // Trim trailing zeros on mantissa if fallback `toExponential(11)` was used
    const mantissa = (rawMantissa ?? '0').replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
    const useScientific = exponent !== 0;
    const scientificText = useScientific ? `${mantissa}e${exponent}` : mantissa;
    const copyText = scientificText;
    const plainText = useScientific
        ? `= ${mantissa} x 10^${exponent}${unitSuffix}`
        : `= ${mantissa}${unitSuffix}`;

    return Object.freeze({
        siValue: clean,
        siUnit,
        siUnitParts,
        mantissa,
        exponent,
        useScientific,
        scientificText,
        copyText,
        plainText,
    });
}

const DRAFT_MINUS_CHAR_RE = /^[\-\u2212\u2013\u2010\u2011\u2012\ufe63\uff0d]/;
const DRAFT_PLUS_CHAR_RE = /^[+\uff0b]/;
const DRAFT_SIGN_PREFIX_RE = /^[+\uff0b\-\u2212\u2013\u2010\u2011\u2012\ufe63\uff0d]\s*/;

/** Flips the leading sign of a raw draft string cleanly for mobile `+/-` buttons (`0` stays `'0'`). */
export function flipDraftStringSign(draft: string): string {
    const trimmed = draft.trim();
    if (trimmed.length === 0) {
        return '-';
    }
    if (
        (DRAFT_MINUS_CHAR_RE.test(trimmed) || DRAFT_PLUS_CHAR_RE.test(trimmed)) &&
        trimmed.replace(DRAFT_SIGN_PREFIX_RE, '').length === 0
    ) {
        return '';
    }
    const unsignedBody = trimmed.replace(DRAFT_SIGN_PREFIX_RE, '');
    if (
        /^(?:0+(?:\.0*)?|\.0+)(?:[eE][+\-\u2212\u2013]?\d+)?(?:\s|$|[a-zA-Z\u00b5\u03bc\u00c5\u212b\u00b0])/.test(
            unsignedBody,
        )
    ) {
        const asciiTrimmed = trimmed
            .replace(/[\u2212\u2013\u2010\u2011\u2012\ufe63\uff0d]/g, '-')
            .replace(/\uff0b/g, '+');
        const numOnly = Number(asciiTrimmed);
        return Number.isFinite(numOnly) && numOnly === 0 ? '0' : unsignedBody;
    }
    if (DRAFT_MINUS_CHAR_RE.test(trimmed)) {
        return unsignedBody;
    }
    if (DRAFT_PLUS_CHAR_RE.test(trimmed)) {
        return `-${unsignedBody}`;
    }
    return `-${trimmed}`;
}

export interface SetSiValueOptions {
    /**
     * Optional significant-digit count (`[2, 12]`) used strictly for formatted `<input>` display
     * while preserving exact IEEE-754 float64 precision in `siValue.value` (e.g., when applying
     * SQUID/VSM or atomistic conversions). Cleared automatically on manual user edit.
     */
    readonly displaySignificantDigits?: number | null;
}

export interface NumericFieldController {
    readonly key: CalculatorFieldKey;
    readonly spec: CalculatorFieldSpec;
    /** Authoritative SI float64 value (`null` when explicitly unset / unmeasured). */
    readonly siValue: ReadonlySignal<number | null>;
    /** Active raw text while focused or holding an invalid draft (`null` when blurred & valid). */
    readonly focusedDraft: ReadonlySignal<string | null>;
    readonly isFocused: ReadonlySignal<boolean>;
    /** Active display unit string (tracks global `unitSystem` or per-field `unitOverride`). */
    readonly displayUnit: ReadonlySignal<string>;
    /** Formatted string bound directly to `<input value={field.displayText.value}>`. */
    readonly displayText: ReadonlySignal<string>;
    /** Validation error for invalid/incomplete drafts (`null` when valid or intentionally unset `null`). */
    readonly validationError: ReadonlySignal<FieldValidationError | null>;
    /** Live structured SI preview (`null` when `siValue === null`). */
    readonly siPreview: ReadonlySignal<StructuredSiPreview | null>;
    /** Reactive mobile keypad & sign-flip attributes (`inputmode="decimal"` vs `"text"`). */
    readonly inputAttributes: ReadonlySignal<FieldInputAttributes>;
    onFocus(): void;
    onInput(rawText: string): ParsedFieldResult;
    onBlur(): void;
    /** Toggles `+/-` sign on signed fields without losing focus or cursor context. */
    flipSign(): void;
    /** Programmatically sets authoritative SI value (`null` marks field explicitly unset/unmeasured). */
    setSiValue(nextSi: number | null, options?: SetSiValueOptions): void;
    /** Sets an optional per-field display unit override (`null` restores global `unitSystem`). */
    setUnitOverride(unit: string | null): void;
}

export type FieldMutationSource = 'input' | 'programmatic';

export interface CreateNumericFieldOptions {
    readonly fieldKey: CalculatorFieldKey;
    readonly initialSiValue: number | null;
    readonly unitSystem: ReadonlySignal<UnitSystemMode>;
    /** Optional callback invoked whenever the user manually edits or sign-flips this field. */
    readonly onUserMutation?: (
        fieldKey: CalculatorFieldKey,
        nextSiValue: number | null,
        source: FieldMutationSource,
    ) => void;
}

/**
 * Creates a cursor-safe reactive field controller backed by `@preact/signals-core`.
 * Separates `focusedDraft` from authoritative SI `float64` values and formats cleanly
 * on blur or unit switch via `Number(val.toPrecision(12)).toString()`.
 */
export function createNumericFieldController(
    options: CreateNumericFieldOptions,
): NumericFieldController {
    const spec = CALCULATOR_FIELD_SPECS[options.fieldKey];
    const siState: Signal<number | null> = signal(
        options.initialSiValue !== null && Number.isFinite(options.initialSiValue)
            ? normalizeZero(options.initialSiValue)
            : null,
    );
    const draftState: Signal<string | null> = signal(null);
    const focusedState: Signal<boolean> = signal(false);
    const errorState: Signal<FieldValidationError | null> = signal(null);
    const unitOverrideState: Signal<string | null> = signal(null);
    const displaySigDigitsState: Signal<number | null> = signal(null);

    const displayUnit = computed(() =>
        resolveFieldDisplayUnit(
            options.fieldKey,
            options.unitSystem.value,
            unitOverrideState.value ?? undefined,
        ),
    );

    const formattedFromSi = computed(() => {
        const currentSi = siState.value;
        if (currentSi === null) {
            return '';
        }
        const activeUnit = displayUnit.value;
        const converted = convertFromSi(currentSi, activeUnit);
        if (converted === null) {
            return '';
        }
        const sigDigits = displaySigDigitsState.value;
        const canonicalSiOption = spec.category === 'angle-deg' ? 'rad' : spec.siUnit;
        const useUniformSiScientific =
            spec.category !== 'integer' &&
            spec.category !== 'temperature' &&
            (options.unitSystem.value === 'si' ||
                (!isDimensionlessFieldSpec(spec) && activeUnit === canonicalSiOption));
        if (useUniformSiScientific) {
            return formatSiScientificNumber(converted, sigDigits ?? 12);
        }
        return sigDigits !== null
            ? formatDisplayNumber(converted, sigDigits)
            : formatDisplayNumber(converted);
    });

    const displayText = computed(() => {
        const draft = draftState.value;
        return draft !== null ? draft : formattedFromSi.value;
    });

    const siPreview = computed(() => buildStructuredSiPreview(siState.value, spec.siUnit));

    const inputAttributes = computed(() =>
        getFieldInputAttributes(options.fieldKey, options.unitSystem.value),
    );

    return {
        key: options.fieldKey,
        spec,
        siValue: siState,
        focusedDraft: draftState,
        isFocused: focusedState,
        displayUnit,
        displayText,
        validationError: errorState,
        siPreview,
        inputAttributes,

        onFocus(): void {
            batch(() => {
                focusedState.value = true;
                if (draftState.value === null) {
                    draftState.value = formattedFromSi.value;
                }
            });
        },

        onInput(rawText: string): ParsedFieldResult {
            const parsed = parseFieldInput(rawText, options.fieldKey, displayUnit.value);
            batch(() => {
                draftState.value = rawText;
                displaySigDigitsState.value = null;
                if (parsed.ok) {
                    siState.value = parsed.siValue;
                    errorState.value = null;
                    options.onUserMutation?.(options.fieldKey, parsed.siValue, 'input');
                } else if (parsed.isEmpty) {
                    siState.value = null;
                    errorState.value = null;
                    options.onUserMutation?.(options.fieldKey, null, 'input');
                } else {
                    errorState.value = parsed.error;
                }
            });
            return parsed;
        },

        onBlur(): void {
            batch(() => {
                focusedState.value = false;
                // Snap valid or empty drafts back to canonical `toPrecision(12)` formatting;
                // preserve invalid drafts so user typos remain visible for correction.
                if (errorState.value === null) {
                    draftState.value = null;
                }
            });
        },

        flipSign(): void {
            if (!spec.signed) {
                return;
            }
            batch(() => {
                const activeDraft = draftState.value;
                const currentSi = siState.value;

                if (activeDraft !== null) {
                    const parsedActive = parseFieldInput(
                        activeDraft,
                        options.fieldKey,
                        displayUnit.value,
                    );
                    if (parsedActive.ok && parsedActive.siValue === 0) {
                        // Pressing +/- on 0 keeps 0 as 0 (never turns 0 into a bare '-')
                        siState.value = 0;
                        errorState.value = null;
                        draftState.value = focusedState.value ? '0' : null;
                        return;
                    }
                    const nextDraft = flipDraftStringSign(activeDraft);
                    draftState.value =
                        nextDraft === '0' && !focusedState.value ? null : nextDraft;
                    const parsed = parseFieldInput(nextDraft, options.fieldKey, displayUnit.value);
                    if (parsed.ok) {
                        siState.value = parsed.siValue;
                        errorState.value = null;
                        options.onUserMutation?.(options.fieldKey, parsed.siValue, 'input');
                    } else if (parsed.isEmpty) {
                        siState.value = null;
                        errorState.value = null;
                        options.onUserMutation?.(options.fieldKey, null, 'input');
                    } else {
                        errorState.value = parsed.error;
                    }
                    return;
                }

                if (currentSi === 0) {
                    // Pressing +/- on 0 keeps 0 as 0 (never stages a bare '-' without a numeric value)
                    siState.value = 0;
                    errorState.value = null;
                    return;
                }

                if (currentSi === null) {
                    // Mobile decimal-keypad pre-sign entry on empty input: stage leading '-' ready for digits
                    // without spoofing `focusedState` when `<input>` is not actually focused.
                    draftState.value = '-';
                    const parsed = parseFieldInput('-', options.fieldKey, displayUnit.value);
                    errorState.value = parsed.ok ? null : parsed.error;
                    return;
                }

                const flipped = normalizeZero(-currentSi);
                siState.value = flipped;
                errorState.value = null;
                options.onUserMutation?.(options.fieldKey, flipped, 'input');
            });
        },

        setSiValue(nextSi: number | null, setOpts?: SetSiValueOptions): void {
            batch(() => {
                const prevSi = siState.value;
                if (nextSi === null) {
                    siState.value = null;
                    draftState.value = null;
                    errorState.value = null;
                    displaySigDigitsState.value = null;
                    if (prevSi !== null) {
                        options.onUserMutation?.(options.fieldKey, null, 'programmatic');
                    }
                    return;
                }
                if (!Number.isFinite(nextSi)) {
                    return;
                }
                const clean = normalizeZero(nextSi);
                const domainErr = validateDomainRule(clean, spec.domain, spec);
                if (setOpts?.displaySignificantDigits !== undefined) {
                    displaySigDigitsState.value =
                        setOpts.displaySignificantDigits === null
                            ? null
                            : Math.min(12, Math.max(2, Math.trunc(setOpts.displaySignificantDigits)));
                } else if (!Object.is(prevSi, clean)) {
                    displaySigDigitsState.value = null;
                }
                siState.value = clean;
                errorState.value = domainErr;
                draftState.value = focusedState.value ? formattedFromSi.value : null;
                if (!Object.is(prevSi, clean)) {
                    options.onUserMutation?.(options.fieldKey, clean, 'programmatic');
                }
            });
        },

        setUnitOverride(unit: string | null): void {
            batch(() => {
                let nextOverride: string | null = null;
                if (unit !== null) {
                    const cleaned = stripOptionalSiLabelSuffix(unit);
                    const normalizedAscii = replaceUnicodeSuperscripts(cleaned).replace(
                        /[\u00b5\u03bc]/g,
                        'u',
                    );
                    const candidate = spec.supportedUnits.includes(cleaned)
                        ? cleaned
                        : (UNIT_ALIAS_MAP[cleaned] ??
                          UNIT_ALIAS_MAP[normalizedAscii] ??
                          normalizedAscii);
                    if (!spec.supportedUnits.includes(candidate)) {
                        return;
                    }
                    nextOverride = candidate;
                }
                unitOverrideState.value = nextOverride;
                if (errorState.value === null) {
                    draftState.value = focusedState.value ? formattedFromSi.value : null;
                }
            });
        },
    };
}

/**
 * Helper invoked after toggling global `unitSystem` (`'engineering' <-> 'si'`) so
 * any focused valid field immediately refreshes its draft text to the new unit
 * via `Number(val.toPrecision(12)).toString()` with zero floating-point drift.
 */
export function syncFieldsAfterUnitSwitch(
    fields: Readonly<Record<string, NumericFieldController>>,
): void {
    batch(() => {
        for (const field of Object.values(fields)) {
            if (field.validationError.value === null && field.siValue.value !== null) {
                field.setSiValue(field.siValue.value);
            }
        }
    });
}

export interface SingleFrameOvfSizeEstimate {
    readonly valid: boolean;
    readonly totalCells: number;
    readonly ovf2BinaryBytes: number;
    readonly ovf1BinaryBytes: number;
    readonly ovf2TextBytes: number;
    readonly ovf2BinaryFormatted: string;
    readonly ovf1BinaryFormatted: string;
    readonly ovf2TextFormatted: string;
}

/** Formats an exact byte count cleanly into `B`, `KB`, `MB`, or `GB` (base-1024). */
export function formatByteCount(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes < 0) {
        return '--';
    }
    if (bytes < 1024) {
        return `${Math.round(bytes)} B`;
    }
    const kb = bytes / 1024;
    if (kb < 1024) {
        return `${kb < 10 ? kb.toFixed(2) : kb < 100 ? kb.toFixed(1) : Math.round(kb)} KB`;
    }
    const mb = kb / 1024;
    if (mb < 1024) {
        return `${mb < 10 ? mb.toFixed(2) : mb < 100 ? mb.toFixed(1) : Math.round(mb)} MB`;
    }
    const gb = mb / 1024;
    return `${gb.toFixed(2)} GB`;
}

/**
 * Estimates single-frame 3-component vector OVF file sizes (`OVF2_BINARY`, `OVF1_BINARY`, `OVF2_TEXT`)
 * for a finite-difference grid `(Nx, Ny, Nz)`:
 * - `OVF2_BINARY` (`Binary 4`, 32-bit little-endian float): `~644 B` header/magic + `12 * N_total B`
 * - `OVF1_BINARY` (`Binary 4`, 32-bit big-endian float): `~684 B` header/magic + `12 * N_total B`
 * - `OVF2_TEXT` (`ASCII Text`, 3 decimal float columns + newline): `~620 B` header + `36 * N_total B`
 */
export function estimateSingleFrameOvfSizes(
    Nx: number | null | undefined,
    Ny: number | null | undefined,
    Nz: number | null | undefined,
    valuedim: 1 | 3 = 3,
): SingleFrameOvfSizeEstimate {
    if (
        !isPositiveInteger(Nx) ||
        !isPositiveInteger(Ny) ||
        !isPositiveInteger(Nz)
    ) {
        return Object.freeze({
            valid: false,
            totalCells: 0,
            ovf2BinaryBytes: 0,
            ovf1BinaryBytes: 0,
            ovf2TextBytes: 0,
            ovf2BinaryFormatted: '--',
            ovf1BinaryFormatted: '--',
            ovf2TextFormatted: '--',
        });
    }
    const totalCells = Nx * Ny * Nz;
    if (!Number.isSafeInteger(totalCells) || totalCells <= 0) {
        return Object.freeze({
            valid: false,
            totalCells: 0,
            ovf2BinaryBytes: 0,
            ovf1BinaryBytes: 0,
            ovf2TextBytes: 0,
            ovf2BinaryFormatted: '--',
            ovf1BinaryFormatted: '--',
            ovf2TextFormatted: '--',
        });
    }
    const binaryPayload = 4 * valuedim * totalCells;
    const textPayload = 12 * valuedim * totalCells;
    const ovf2BinaryBytes = 644 + binaryPayload;
    const ovf1BinaryBytes = 684 + binaryPayload;
    const ovf2TextBytes = 620 + textPayload;
    return Object.freeze({
        valid: true,
        totalCells,
        ovf2BinaryBytes,
        ovf1BinaryBytes,
        ovf2TextBytes,
        ovf2BinaryFormatted: formatByteCount(ovf2BinaryBytes),
        ovf1BinaryFormatted: formatByteCount(ovf1BinaryBytes),
        ovf2TextFormatted: formatByteCount(ovf2TextBytes),
    });
}
