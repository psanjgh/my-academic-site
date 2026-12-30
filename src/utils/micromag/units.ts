/**
 * Bidirectional SI <-> UI/CGS unit converters for micromagnetic and spintronic quantities.
 * Every converter strictly rejects non-finite inputs and unknown unit tokens.
 */

import {
    invalidResult,
    isFiniteNumber,
    okResult,
    type AnisotropyUnit,
    type CurrentDensityUnit,
    type ExchangeUnit,
    type FieldUnit,
    type MagnetizationUnit,
    type QuantityResult,
    type SurfaceEnergyUnit,
} from './types.ts';

/** Multiplier mapping 1 unit -> SI base value [A/m]. (1 emu/cm^3 = 1e3 A/m). */
export const MAGNETIZATION_TO_SI: Readonly<Record<MagnetizationUnit, number>> = {
    'A/m': 1,
    'kA/m': 1e3,
    'MA/m': 1e6,
    'emu/cm^3': 1e3,
};

/** Multiplier mapping 1 unit -> SI base value [J/m]. (1 erg/cm = 1e-5 J/m). */
export const EXCHANGE_TO_SI: Readonly<Record<ExchangeUnit, number>> = {
    'J/m': 1,
    'pJ/m': 1e-12,
    'erg/cm': 1e-5,
};

/** Multiplier mapping 1 unit -> SI base value [J/m^3]. (1 erg/cm^3 = 0.1 J/m^3). */
export const ANISOTROPY_TO_SI: Readonly<Record<AnisotropyUnit, number>> = {
    'J/m^3': 1,
    'kJ/m^3': 1e3,
    'MJ/m^3': 1e6,
    'erg/cm^3': 1e-1,
};

/** Multiplier mapping 1 unit -> SI base value [J/m^2]. (1 mJ/m^2 = 1 erg/cm^2 = 1e-3 J/m^2). */
export const SURFACE_ENERGY_TO_SI: Readonly<Record<SurfaceEnergyUnit, number>> = {
    'J/m^2': 1,
    'mJ/m^2': 1e-3,
    'erg/cm^2': 1e-3,
};

/** Multiplier mapping 1 unit -> SI magnetic flux density [T]. (Free-space mu_0*H: 1 Oe <-> 1e-4 T). */
export const FIELD_TO_SI: Readonly<Record<FieldUnit, number>> = {
    T: 1,
    mT: 1e-3,
    Oe: 1e-4,
};

/** Multiplier mapping 1 unit -> SI current density [A/m^2]. (1 MA/cm^2 = 1e10 A/m^2). */
export const CURRENT_DENSITY_TO_SI: Readonly<Record<CurrentDensityUnit, number>> = {
    'A/cm^2': 1e4,
    'kA/cm^2': 1e7,
    'GA/m^2': 1e9,
    'MA/cm^2': 1e10,
    'TA/m^2': 1e12,
    'A/m^2': 1,
};

function convertWithTable<U extends string>(
    value: number,
    from: U,
    to: U,
    table: Readonly<Record<U, number>>,
    categoryName: string,
): QuantityResult {
    if (!isFiniteNumber(value)) {
        return invalidResult(`${categoryName} value must be a finite number`);
    }
    if (!Object.prototype.hasOwnProperty.call(table, from)) {
        return invalidResult(`Unsupported ${categoryName} source unit: ${String(from)}`);
    }
    if (!Object.prototype.hasOwnProperty.call(table, to)) {
        return invalidResult(`Unsupported ${categoryName} target unit: ${String(to)}`);
    }
    if (from === to) {
        return okResult(value);
    }
    const fromFactor = table[from];
    const toFactor = table[to];
    const siIntermediate = value * fromFactor;
    if (
        Number.isFinite(siIntermediate) &&
        (Math.abs(siIntermediate) >= 2.2250738585072014e-308 || value === 0)
    ) {
        return okResult(siIntermediate / toFactor);
    }
    return okResult(value * (fromFactor / toFactor));
}

export function convertMagnetization(
    value: number,
    from: MagnetizationUnit,
    to: MagnetizationUnit,
): QuantityResult {
    return convertWithTable(value, from, to, MAGNETIZATION_TO_SI, 'Magnetization');
}

export function convertExchange(
    value: number,
    from: ExchangeUnit,
    to: ExchangeUnit,
): QuantityResult {
    return convertWithTable(value, from, to, EXCHANGE_TO_SI, 'Exchange stiffness');
}

export function convertAnisotropy(
    value: number,
    from: AnisotropyUnit,
    to: AnisotropyUnit,
): QuantityResult {
    return convertWithTable(value, from, to, ANISOTROPY_TO_SI, 'Anisotropy');
}

export function convertSurfaceEnergy(
    value: number,
    from: SurfaceEnergyUnit,
    to: SurfaceEnergyUnit,
): QuantityResult {
    return convertWithTable(value, from, to, SURFACE_ENERGY_TO_SI, 'Surface energy / DMI');
}

export function convertField(
    value: number,
    from: FieldUnit,
    to: FieldUnit,
): QuantityResult {
    return convertWithTable(value, from, to, FIELD_TO_SI, 'Magnetic field');
}

export function convertCurrentDensity(
    value: number,
    from: CurrentDensityUnit,
    to: CurrentDensityUnit,
): QuantityResult {
    return convertWithTable(value, from, to, CURRENT_DENSITY_TO_SI, 'Current density');
}

export type AnySupportedUnit =
    | MagnetizationUnit
    | ExchangeUnit
    | AnisotropyUnit
    | SurfaceEnergyUnit
    | FieldUnit
    | CurrentDensityUnit;

/** Converts any supported UI/CGS unit directly into its corresponding SI base unit. */
export function toSIBase(value: number, unit: AnySupportedUnit): QuantityResult {
    if (!isFiniteNumber(value)) {
        return invalidResult('Input value must be a finite number');
    }
    if (Object.prototype.hasOwnProperty.call(MAGNETIZATION_TO_SI, unit)) {
        return okResult(value * MAGNETIZATION_TO_SI[unit as MagnetizationUnit]);
    }
    if (Object.prototype.hasOwnProperty.call(EXCHANGE_TO_SI, unit)) {
        return okResult(value * EXCHANGE_TO_SI[unit as ExchangeUnit]);
    }
    if (Object.prototype.hasOwnProperty.call(ANISOTROPY_TO_SI, unit)) {
        return okResult(value * ANISOTROPY_TO_SI[unit as AnisotropyUnit]);
    }
    if (Object.prototype.hasOwnProperty.call(SURFACE_ENERGY_TO_SI, unit)) {
        return okResult(value * SURFACE_ENERGY_TO_SI[unit as SurfaceEnergyUnit]);
    }
    if (Object.prototype.hasOwnProperty.call(FIELD_TO_SI, unit)) {
        return okResult(value * FIELD_TO_SI[unit as FieldUnit]);
    }
    if (Object.prototype.hasOwnProperty.call(CURRENT_DENSITY_TO_SI, unit)) {
        return okResult(value * CURRENT_DENSITY_TO_SI[unit as CurrentDensityUnit]);
    }
    return invalidResult(`Unsupported unit: ${String(unit)}`);
}

/** Converts an SI base quantity into the requested UI/CGS display unit. */
export function fromSIBase(siValue: number, targetUnit: AnySupportedUnit): QuantityResult {
    if (!isFiniteNumber(siValue)) {
        return invalidResult('SI value must be a finite number');
    }
    if (Object.prototype.hasOwnProperty.call(MAGNETIZATION_TO_SI, targetUnit)) {
        return okResult(siValue / MAGNETIZATION_TO_SI[targetUnit as MagnetizationUnit]);
    }
    if (Object.prototype.hasOwnProperty.call(EXCHANGE_TO_SI, targetUnit)) {
        return okResult(siValue / EXCHANGE_TO_SI[targetUnit as ExchangeUnit]);
    }
    if (Object.prototype.hasOwnProperty.call(ANISOTROPY_TO_SI, targetUnit)) {
        return okResult(siValue / ANISOTROPY_TO_SI[targetUnit as AnisotropyUnit]);
    }
    if (Object.prototype.hasOwnProperty.call(SURFACE_ENERGY_TO_SI, targetUnit)) {
        return okResult(siValue / SURFACE_ENERGY_TO_SI[targetUnit as SurfaceEnergyUnit]);
    }
    if (Object.prototype.hasOwnProperty.call(FIELD_TO_SI, targetUnit)) {
        return okResult(siValue / FIELD_TO_SI[targetUnit as FieldUnit]);
    }
    if (Object.prototype.hasOwnProperty.call(CURRENT_DENSITY_TO_SI, targetUnit)) {
        return okResult(siValue / CURRENT_DENSITY_TO_SI[targetUnit as CurrentDensityUnit]);
    }
    return invalidResult(`Unsupported unit: ${String(targetUnit)}`);
}
