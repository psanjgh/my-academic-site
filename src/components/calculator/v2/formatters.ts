import {
    batch,
    buildStructuredSiPreview,
    CALCULATOR_FIELD_SPECS,
    convertFromSi,
    formatDisplayNumber,
    type CalculatorExportBundleInput,
    type CalculatorFieldKey,
    type CalculatorStore,
    type QuantityDeltaResult,
    type UnitSystemMode,
} from '../../../utils/calculator/index.ts';
import type {
    ParameterProvenance,
    ParameterSourceKind,
    PartialPresetFieldKey,
} from '../../../utils/micromag/materialsExplorer.ts';
import type {
    QuantityResult,
    ResolutionGrade,
} from '../../../utils/micromag/types.ts';

export type DisclosureMode = 'basic' | 'advanced';

export type MonoBadgeTone = 'ok' | 'warn' | 'fail' | 'muted' | 'accent';

/**
 * Monochromatic badge styles compliant with DESIGN-GUIDE.md:
 * differentiated strictly by border weight, line style (solid/dashed/dotted),
 * and explicit text prefixes rather than multi-hue traffic-light colors.
 */
export function getMonoBadgeClass(tone: MonoBadgeTone): string {
    switch (tone) {
        case 'ok':
            return 'inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-mono tabular-nums leading-tight border border-border rounded bg-background text-foreground';
        case 'warn':
            return 'inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-mono tabular-nums leading-tight border border-dashed border-accent rounded bg-background text-foreground font-medium';
        case 'fail':
            return 'inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-mono tabular-nums leading-tight border-2 border-foreground rounded bg-background text-foreground font-bold';
        case 'accent':
            return 'inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-mono tabular-nums leading-tight border border-accent rounded bg-background text-accent font-semibold';
        case 'muted':
            return 'inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-mono tabular-nums leading-tight border border-dotted border-border rounded bg-background text-text-muted';
    }
}

export function gradeToTone(grade: ResolutionGrade): MonoBadgeTone {
    switch (grade) {
        case 'pass':
            return 'ok';
        case 'warn':
            return 'warn';
        case 'fail':
            return 'fail';
        case 'invalid':
            return 'muted';
    }
}

export function gradePrefix(grade: ResolutionGrade): string {
    switch (grade) {
        case 'pass':
            return '[PASS]';
        case 'warn':
            return '[WARN]';
        case 'fail':
            return '[FAIL]';
        case 'invalid':
            return '[N/A]';
    }
}

export const FIELD_TO_EXPLORER_KEY: Readonly<
    Partial<Record<CalculatorFieldKey, PartialPresetFieldKey>>
> = Object.freeze({
    M_s: 'M_s',
    A_ex: 'A_ex',
    K_u1: 'K_u1',
    K_s: 'K_s',
    D_ind: 'D',
    D_bulk: 'D',
    D_s: 'D_s',
    alpha: 'alpha',
    g_factor: 'g_factor',
    t: 'thickness_m',
    T: 'temperature_K',
});

export function shortProvenanceTag(source: ParameterSourceKind): string {
    switch (source) {
        case 'experiment':
            return 'EXP';
        case 'literature-benchmark':
            return 'BENCH';
        case 'secondary-citation':
            return 'CITED';
        case 'micromagnetic-fit':
            return 'FIT';
        case 'dft':
            return 'DFT';
        case 'derived-conversion':
            return 'DERIVED';
        case 'assumed':
            return 'ASSUMED';
        case 'author-thesis-setup':
            return 'SETUP';
        case 'unmeasured':
            return 'UNSET';
    }
}

export function describeProvenance(prov: ParameterProvenance | undefined): string | null {
    if (!prov) {
        return null;
    }
    return shortProvenanceTag(prov.source);
}

/**
 * Resets any per-field inline unit overrides before switching global Engineering / SI mode
 * so global unit switches consistently update every input field.
 */
export function switchGlobalUnitSystemClean(
    store: CalculatorStore,
    nextMode: UnitSystemMode,
): void {
    batch(() => {
        for (const key of Object.keys(CALCULATOR_FIELD_SPECS) as CalculatorFieldKey[]) {
            store.fields[key].setUnitOverride(null);
        }
        store.setUnitSystem(nextMode);
    });
}

export function formatCompactUnitOption(unit: string): string {
    if (unit === 'angstrom') {
        return '\u00c5';
    }
    return unit;
}

/**
 * Computes a compact max-width utility class for inline `<select>` unit switchers
 * sized to the currently active unit label so long unselected options (e.g. `erg/cm^3`)
 * never steal horizontal space from the numeric `<input>`.
 */
export function getUnitSelectWidthClass(displayUnit: string): string {
    const len = formatCompactUnitOption(displayUnit).length;
    if (len <= 2) {
        return 'max-w-[3.125rem]';
    }
    if (len <= 4) {
        return 'max-w-[3.875rem]';
    }
    if (len <= 6) {
        return 'max-w-[4.375rem]';
    }
    return 'max-w-[5rem]';
}

const INTEGER_STEP_FIELDS: ReadonlySet<CalculatorFieldKey> = new Set<CalculatorFieldKey>([
    'Nx',
    'Ny',
    'Nz',
    'PBC_x',
    'PBC_y',
    'PBC_z',
    'm',
    'topo_Nx',
    'topo_Ny',
]);

const POSITIVE_ONLY_STEP_FIELDS: ReadonlySet<CalculatorFieldKey> = new Set<CalculatorFieldKey>([
    'M_s',
    'A_ex',
    't',
    'Lx',
    'Ly',
    'Lz',
    'Nx',
    'Ny',
    'Nz',
    'dx',
    'dy',
    'dz',
    'f_max',
    'dt_sample',
    'T_total',
    't_FM',
    'dt',
    'g_factor',
    'R_tex',
    'topo_Nx',
    'topo_Ny',
    'topo_Lx',
    'topo_Ly',
]);

const NON_NEGATIVE_STEP_FIELDS: ReadonlySet<CalculatorFieldKey> = new Set<CalculatorFieldKey>([
    'alpha',
    'PBC_x',
    'PBC_y',
    'PBC_z',
    'Delta_B0',
    'B_rf',
    'T',
    'callen_m',
]);

/**
 * Non-destructive smart `ArrowUp` / `ArrowDown` stepper for live parameter exploration.
 * - Never modifies or clamps typed values unless the user explicitly presses ArrowUp/ArrowDown.
 * - Preserves empty (`null`) and invalid text drafts untouched (returns `null`).
 * - Scales step size to the current order of magnitude in the active display unit.
 */
export function stepNumericDraftByArrow(
    fieldKey: CalculatorFieldKey,
    rawText: string,
    direction: 1 | -1,
    multiplier: number,
): string | null {
    const trimmed = rawText.trim();
    if (trimmed.length === 0) {
        return null;
    }
    const cur = Number(trimmed);
    if (!Number.isFinite(cur)) {
        return null;
    }

    const isInt = INTEGER_STEP_FIELDS.has(fieldKey);
    const isPositive = POSITIVE_ONLY_STEP_FIELDS.has(fieldKey);
    const isNonNeg = NON_NEGATIVE_STEP_FIELDS.has(fieldKey);

    if (isInt) {
        const intStep = Math.max(1, Math.round(multiplier >= 10 ? 10 : 1));
        let nextInt = Math.round(cur) + direction * intStep;
        if (isPositive && nextInt < 1) {
            nextInt = 1;
        } else if (isNonNeg && nextInt < 0) {
            nextInt = 0;
        }
        return String(nextInt);
    }

    const abs = Math.abs(cur);
    const baseStep =
        abs === 0 ? 0.1 : Math.pow(10, Math.floor(Math.log10(abs)) - 1);
    let step = baseStep * multiplier;
    let next = cur + direction * step;

    if (isPositive && next <= 0) {
        const fineStep = baseStep * 0.1;
        next = cur + direction * fineStep;
        if (next <= 0) {
            return null;
        }
    } else if (isNonNeg && next < 0) {
        next = 0;
    }

    const cleaned = Number(next.toPrecision(10));
    const useSci =
        /[eE]/.test(trimmed) ||
        Math.abs(cleaned) >= 1e6 ||
        (cleaned !== 0 && Math.abs(cleaned) < 1e-3);
    if (useSci) {
        return Number(cleaned.toPrecision(6)).toExponential();
    }
    return String(cleaned);
}

export interface FormattedQuantityView {
    readonly valid: boolean;
    readonly valueText: string;
    readonly unit: string;
    readonly siCopyText: string | null;
    readonly siPlainText: string | null;
    readonly status: 'ok' | 'na' | 'invalid';
    readonly reason: string | null;
}

export function formatCompactNumber(val: number, sigDigits: number = 4): string {
    if (!Number.isFinite(val)) {
        return 'N/A';
    }
    if (val === 0) {
        return '0';
    }
    const abs = Math.abs(val);
    if (abs >= 1e5 || abs < 1e-3) {
        return Number(val.toPrecision(sigDigits)).toExponential();
    }
    return Number(val.toPrecision(sigDigits)).toString();
}

export function formatQuantityForInspector(
    q: QuantityResult | null | undefined,
    siUnit: string,
    engUnit: string,
    unitSystem: UnitSystemMode,
    sigDigits: number = 4,
): FormattedQuantityView {
    if (!q || q.status !== 'ok' || q.value === null || !Number.isFinite(q.value)) {
        return {
            valid: false,
            valueText: q?.status === 'invalid' ? 'ERR' : 'N/A',
            unit: '',
            siCopyText: null,
            siPlainText: null,
            status: q?.status ?? 'na',
            reason: q?.reason ?? null,
        };
    }

    const activeUnit = unitSystem === 'engineering' && engUnit.length > 0 ? engUnit : siUnit;
    const converted =
        activeUnit.length > 0 && activeUnit !== siUnit
            ? convertFromSi(q.value, activeUnit)
            : q.value;
    const displayVal = converted !== null ? converted : q.value;
    const displayUnit = converted !== null ? activeUnit : siUnit;
    const preview = buildStructuredSiPreview(q.value, siUnit);

    return {
        valid: true,
        valueText: formatCompactNumber(displayVal, sigDigits),
        unit: displayUnit,
        siCopyText: preview?.copyText ?? formatDisplayNumber(q.value),
        siPlainText: preview?.plainText ?? null,
        status: 'ok',
        reason: q.note ?? null,
    };
}

export function formatDeltaPillText(delta: QuantityDeltaResult | undefined): string | null {
    if (!delta || !delta.comparable || delta.direction === 'unchanged') {
        return null;
    }
    if (delta.percentDelta !== null && Number.isFinite(delta.percentDelta)) {
        const sign = delta.percentDelta > 0 ? '+' : '';
        return `${sign}${delta.percentDelta.toFixed(1)}%`;
    }
    if (delta.absDelta !== null && Number.isFinite(delta.absDelta)) {
        const sign = delta.absDelta > 0 ? '+' : '';
        return `${sign}${formatCompactNumber(delta.absDelta, 3)}`;
    }
    return null;
}

export async function copyTextSafe(text: string): Promise<boolean> {
    if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === 'function'
    ) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            return false;
        }
    }
    return false;
}

export function collectAssumedDefaultTags(store: CalculatorStore): readonly string[] {
    const tags: string[] = [];
    const dUnset =
        store.fields.D_ind.siValue.value === null &&
        store.fields.D_bulk.siValue.value === null;
    if (dUnset && store.confirmedZeroDmi.value) {
        tags.push('D=0');
    }
    if (store.fields.alpha.siValue.value === null && store.confirmedZeroAlpha.value) {
        tags.push('alpha=0');
    }
    if (
        store.gammaMode.value === 'g-factor' &&
        store.fields.g_factor.siValue.value === null &&
        store.confirmedFallbackGamma.value !== null
    ) {
        tags.push(`gamma=${store.confirmedFallbackGamma.value}`);
    }
    const preset = store.lastLoadedPreset.value;
    const hasNonZeroD =
        (store.fields.D_ind.siValue.value !== null && store.fields.D_ind.siValue.value !== 0) ||
        (store.fields.D_bulk.siValue.value !== null && store.fields.D_bulk.siValue.value !== 0);
    if (
        preset?.params.D_sign_convention === 'magnitude-only' &&
        hasNonZeroD &&
        store.magnitudeSignConfirmed.value
    ) {
        tags.push(store.magnitudeSignChoice.value === 1 ? 'D_sign=+|D|' : 'D_sign=-|D|');
    }
    return Object.freeze(tags);
}

export function buildExportBundleFromStore(store: CalculatorStore): CalculatorExportBundleInput {
    const fieldsRecord: Partial<Record<CalculatorFieldKey, number | null>> = {};
    for (const key of Object.keys(CALCULATOR_FIELD_SPECS) as CalculatorFieldKey[]) {
        fieldsRecord[key] = store.fields[key].siValue.value;
    }
    const singlePresetId = store.singleSourcePresetId.value;
    const citation =
        singlePresetId !== null
            ? (store.lastLoadedPreset.value?.citation.shortCitation ?? null)
            : null;

    return {
        title: 'Micromagnetic & MuMax3 Calculation Summary (V2 Split-Pane Live Inspector)',
        generatedAtISO: new Date().toISOString(),
        presetId: singlePresetId,
        presetCitation: citation,
        dmiConvention: store.dmiSignConvention.value,
        assumedDefaults: collectAssumedDefaultTags(store),
        fields: fieldsRecord,
        statics: store.coreStatics.value,
        meshHealth: store.meshHealth.value,
        skyrmionResult: store.skyrmionWorker.result.value,
    };
}
