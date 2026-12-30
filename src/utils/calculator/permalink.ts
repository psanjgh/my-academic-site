/**
 * Compact Versioned URL Query Permalink Codec (`src/utils/calculator/permalink.ts`).
 *
 * Features:
 * - Versioned `v=1` query schema with compact ASCII parameter aliases.
 * - Explicit `~` sentinel encoding for `null` (`Unmeasured`) fields so sharing a
 *   partial literature preset via URL never coerces unmeasured `D` or `alpha` to `0`.
 * - Preserves non-calculator query keys (e.g. `utm_source`) and URL hashes.
 * - `writePermalinkToHistory` strictly passes `history.state` as the first argument
 *   (`history.replaceState(history.state, '', nextUrl)`) so Astro `<ClientRouter />`
 *   View Transition scroll positions and navigation indices are never corrupted.
 */

import { isFiniteNumber, normalizeZero, type DemagMode, type GammaMode } from '../micromag/types.ts';
import type { CorePolarity, HelicityMode } from '../micromag/skyrmionVariational.ts';
import type {
    CalculatorFieldKey,
    DmiSignConventionMode,
    UnitSystemMode,
} from './types.ts';
import { CALCULATOR_FIELD_SPECS, formatDisplayNumber } from './units.ts';

export const PERMALINK_SCHEMA_VERSION = '1';

/** Explicit URL query token representing an intentionally unset / `Unmeasured` (`null`) parameter (unencoded in `URLSearchParams`). */
export const PERMALINK_NULL_SENTINEL = '_';

const FIELD_TO_QUERY_KEY: Readonly<Record<CalculatorFieldKey, string>> = Object.freeze({
    M_s: 'ms',
    A_ex: 'a',
    K_u1: 'ku',
    D_ind: 'di',
    D_bulk: 'db',
    K_s: 'ks',
    D_s: 'ds',
    alpha: 'al',
    g_factor: 'g',
    t: 't',
    Lx: 'lx',
    Ly: 'ly',
    Lz: 'lz',
    theta_B_deg: 'tb',
    phi_B_deg: 'pb',
    Nx: 'nx',
    Ny: 'ny',
    Nz: 'nz',
    dx: 'dx',
    dy: 'dy',
    dz: 'dz',
    PBC_x: 'px',
    PBC_y: 'py',
    PBC_z: 'pz',
    B_z: 'bz',
    B_ext: 'b',
    Delta_B0: 'db0',
    B_rf: 'brf',
    f_max: 'fm',
    dt_sample: 'dts',
    T_total: 'tt',
    t_0: 't0',
    theta_SH: 'tsh',
    eta_FL: 'efl',
    J: 'j',
    t_FM: 'tfm',
    Pol: 'pol',
    xi: 'xi',
    T: 'temp',
    dt: 'dt',
    callen_m: 'cm',
    m: 'vm',
    helicity_deg: 'hd',
    R_tex: 'rt',
    topo_Nx: 'tnx',
    topo_Ny: 'tny',
    topo_Lx: 'tlx',
    topo_Ly: 'tly',
});

const QUERY_KEY_TO_FIELD = new Map<string, CalculatorFieldKey>();
for (const [fieldKey, shortKey] of Object.entries(FIELD_TO_QUERY_KEY) as Array<
    [CalculatorFieldKey, string]
>) {
    QUERY_KEY_TO_FIELD.set(shortKey, fieldKey);
}

const RESERVED_META_KEYS = new Set<string>([
    'v',
    'p',
    'u',
    'dmi',
    'dm',
    'gm',
    'sp',
    'sh',
    'w',
    'zd',
    'za',
    'fg',
    'msgn',
]);

function isCalculatorQueryKey(key: string): boolean {
    return RESERVED_META_KEYS.has(key) || QUERY_KEY_TO_FIELD.has(key);
}

/**
 * Compact URL state for `'magnitude-only'` `|D|` presets:
 * - `1` / `-1`: user explicitly confirmed `+|D|` or `-|D|` stacking chirality sign.
 * - `'unconfirmed'`: `'magnitude-only'` `|D|` is active and still awaits sign confirmation.
 */
export type PermalinkMagnitudeSignState = 1 | -1 | 'unconfirmed';

export interface PermalinkPayload {
    readonly presetId?: string | null;
    readonly unitSystem?: UnitSystemMode;
    readonly dmiConvention?: DmiSignConventionMode;
    readonly demagMode?: DemagMode;
    readonly gammaMode?: GammaMode;
    readonly skyrmionPolarity?: CorePolarity;
    readonly skyrmionHelicityMode?: HelicityMode;
    readonly wideView?: boolean;
    readonly confirmedZeroDmi?: boolean;
    readonly confirmedZeroAlpha?: boolean;
    readonly confirmedFallbackGamma?: 'mumax3' | 'codata' | null;
    readonly magnitudeSign?: PermalinkMagnitudeSignState | null;
    readonly fields: Partial<Record<CalculatorFieldKey, number | null>>;
}

export type DecodedPermalinkResult =
    | {
          readonly ok: true;
          readonly hasCalculatorParams: boolean;
          readonly payload: PermalinkPayload;
          readonly skippedInvalidKeys: readonly string[];
      }
    | {
          readonly ok: false;
          readonly reason: 'unsupported-version';
          readonly rawVersion: string;
      };

/**
 * Encodes a calculator state payload into a deterministic `v=1&...` query string
 * (without leading `?`), optionally merging non-calculator parameters from `existingSearch`.
 */
export function encodePermalinkQuery(
    payload: PermalinkPayload,
    options?: {
        readonly existingSearch?: string;
        readonly defaultPayload?: PermalinkPayload;
    },
): string {
    const out = new URLSearchParams();

    // Preserve any non-calculator query params (e.g. utm_source) from existing URL search
    if (options?.existingSearch) {
        const prev = new URLSearchParams(
            options.existingSearch.startsWith('?')
                ? options.existingSearch.slice(1)
                : options.existingSearch,
        );
        for (const [k, v] of prev.entries()) {
            if (!isCalculatorQueryKey(k)) {
                out.append(k, v);
            }
        }
    }

    const base = options?.defaultPayload;
    out.set('v', PERMALINK_SCHEMA_VERSION);

    if (payload.presetId !== undefined && payload.presetId !== (base?.presetId ?? undefined)) {
        out.set('p', payload.presetId === null ? PERMALINK_NULL_SENTINEL : payload.presetId);
    }
    if (payload.unitSystem !== undefined && payload.unitSystem !== base?.unitSystem) {
        out.set('u', payload.unitSystem === 'si' ? 'si' : 'eng');
    }
    if (payload.dmiConvention !== undefined && payload.dmiConvention !== base?.dmiConvention) {
        out.set('dmi', payload.dmiConvention === 'bls-cycloid' ? 'bls' : 'mx3');
    }
    if (payload.demagMode !== undefined && payload.demagMode !== base?.demagMode) {
        out.set('dm', payload.demagMode === 'aharoni-prism' ? 'prism' : 'film');
    }
    if (payload.gammaMode !== undefined && payload.gammaMode !== base?.gammaMode) {
        out.set('gm', payload.gammaMode);
    }
    if (
        payload.skyrmionPolarity !== undefined &&
        payload.skyrmionPolarity !== base?.skyrmionPolarity
    ) {
        out.set('sp', payload.skyrmionPolarity === 1 ? '1' : '-1');
    }
    if (
        payload.skyrmionHelicityMode !== undefined &&
        payload.skyrmionHelicityMode !== base?.skyrmionHelicityMode
    ) {
        out.set('sh', payload.skyrmionHelicityMode);
    }
    if (payload.wideView !== undefined && payload.wideView !== base?.wideView) {
        out.set('w', payload.wideView ? '1' : '0');
    }
    if (
        payload.confirmedZeroDmi !== undefined &&
        payload.confirmedZeroDmi !== (base?.confirmedZeroDmi ?? false)
    ) {
        out.set('zd', payload.confirmedZeroDmi ? '1' : '0');
    }
    if (
        payload.confirmedZeroAlpha !== undefined &&
        payload.confirmedZeroAlpha !== (base?.confirmedZeroAlpha ?? false)
    ) {
        out.set('za', payload.confirmedZeroAlpha ? '1' : '0');
    }
    if (
        payload.confirmedFallbackGamma !== undefined &&
        payload.confirmedFallbackGamma !== (base?.confirmedFallbackGamma ?? null)
    ) {
        out.set(
            'fg',
            payload.confirmedFallbackGamma === null
                ? PERMALINK_NULL_SENTINEL
                : payload.confirmedFallbackGamma,
        );
    }
    if (
        payload.magnitudeSign !== undefined &&
        payload.magnitudeSign !== (base?.magnitudeSign ?? null)
    ) {
        out.set(
            'msgn',
            payload.magnitudeSign === null
                ? PERMALINK_NULL_SENTINEL
                : payload.magnitudeSign === 'unconfirmed'
                  ? '0'
                  : payload.magnitudeSign === 1
                    ? '1'
                    : '-1',
        );
    }

    const sortedFieldKeys = (Object.keys(payload.fields) as CalculatorFieldKey[]).sort((a, b) =>
        FIELD_TO_QUERY_KEY[a].localeCompare(FIELD_TO_QUERY_KEY[b]),
    );

    for (const fieldKey of sortedFieldKeys) {
        if (!Object.prototype.hasOwnProperty.call(CALCULATOR_FIELD_SPECS, fieldKey)) {
            continue;
        }
        const val = payload.fields[fieldKey];
        if (val === undefined) {
            continue;
        }
        if (base && Object.prototype.hasOwnProperty.call(base.fields, fieldKey)) {
            const baseVal = base.fields[fieldKey];
            if (val === null && baseVal === null) {
                continue;
            }
            if (
                val !== null &&
                baseVal !== null &&
                baseVal !== undefined &&
                normalizeZero(val) === normalizeZero(baseVal)
            ) {
                continue;
            }
        }
        const shortKey = FIELD_TO_QUERY_KEY[fieldKey];
        if (val === null) {
            out.set(shortKey, PERMALINK_NULL_SENTINEL);
        } else if (isFiniteNumber(val)) {
            out.set(shortKey, formatDisplayNumber(normalizeZero(val)));
        }
    }

    return out.toString();
}

function isFieldDomainValid(fieldKey: CalculatorFieldKey, val: number): boolean {
    if (!isFiniteNumber(val)) {
        return false;
    }
    const rule = CALCULATOR_FIELD_SPECS[fieldKey].domain;
    switch (rule) {
        case 'finite':
            return true;
        case 'positive':
            return val > 0;
        case 'non-negative':
            return val >= 0;
        case 'integer':
            return Number.isSafeInteger(val);
        case 'positive-integer':
            return Number.isSafeInteger(val) && val >= 1;
        case 'non-negative-integer':
            return Number.isSafeInteger(val) && val >= 0;
        case 'unit-interval-open-zero':
            return val > 0 && val <= 1;
    }
}

/**
 * Decodes a URL query string (`?v=1&...` or `v=1&...`) into a validated `PermalinkPayload`,
 * rejecting unsupported future schema versions and skipping malformed numeric parameters safely.
 */
export function decodePermalinkQuery(rawSearch: string): DecodedPermalinkResult {
    const cleaned = rawSearch.startsWith('?') ? rawSearch.slice(1) : rawSearch;
    const params = new URLSearchParams(cleaned);

    const rawVersion = params.get('v');
    if (rawVersion !== null && rawVersion !== PERMALINK_SCHEMA_VERSION) {
        return {
            ok: false,
            reason: 'unsupported-version',
            rawVersion,
        };
    }

    let hasCalc = rawVersion === PERMALINK_SCHEMA_VERSION;
    const skippedInvalidKeys: string[] = [];
    const fields: Partial<Record<CalculatorFieldKey, number | null>> = {};

    let presetId: string | null | undefined;
    let unitSystem: UnitSystemMode | undefined;
    let dmiConvention: DmiSignConventionMode | undefined;
    let demagMode: DemagMode | undefined;
    let gammaMode: GammaMode | undefined;
    let skyrmionPolarity: CorePolarity | undefined;
    let skyrmionHelicityMode: HelicityMode | undefined;
    let wideView: boolean | undefined;
    let confirmedZeroDmi: boolean | undefined;
    let confirmedZeroAlpha: boolean | undefined;
    let confirmedFallbackGamma: 'mumax3' | 'codata' | null | undefined;
    let magnitudeSign: PermalinkMagnitudeSignState | null | undefined;

    if (params.has('p')) {
        hasCalc = true;
        const pVal = params.get('p')!.trim();
        if (pVal === PERMALINK_NULL_SENTINEL || pVal === '~' || pVal === '') {
            presetId = null;
        } else if (/^[a-z0-9-]{1,80}$/.test(pVal)) {
            presetId = pVal;
        } else {
            skippedInvalidKeys.push('p');
        }
    }

    if (params.has('u')) {
        hasCalc = true;
        const uVal = params.get('u');
        if (uVal === 'si') {
            unitSystem = 'si';
        } else if (uVal === 'eng' || uVal === 'engineering') {
            unitSystem = 'engineering';
        } else {
            skippedInvalidKeys.push('u');
        }
    }

    if (params.has('dmi')) {
        hasCalc = true;
        const dmiVal = params.get('dmi');
        if (dmiVal === 'bls' || dmiVal === 'bls-cycloid') {
            dmiConvention = 'bls-cycloid';
        } else if (dmiVal === 'mx3' || dmiVal === 'mumax3-lifshitz') {
            dmiConvention = 'mumax3-lifshitz';
        } else {
            skippedInvalidKeys.push('dmi');
        }
    }

    if (params.has('dm')) {
        hasCalc = true;
        const dmVal = params.get('dm');
        if (dmVal === 'prism' || dmVal === 'aharoni-prism') {
            demagMode = 'aharoni-prism';
        } else if (dmVal === 'film' || dmVal === 'thin-film') {
            demagMode = 'thin-film';
        } else if (dmVal === 'auto') {
            demagMode = undefined;
        } else {
            skippedInvalidKeys.push('dm');
        }
    }

    if (params.has('gm')) {
        hasCalc = true;
        const gmVal = params.get('gm');
        if (gmVal === 'mumax3' || gmVal === 'codata' || gmVal === 'g-factor') {
            gammaMode = gmVal;
        } else {
            skippedInvalidKeys.push('gm');
        }
    }

    if (params.has('sp')) {
        hasCalc = true;
        const spVal = params.get('sp');
        if (spVal === '1' || spVal === '+1') {
            skyrmionPolarity = 1;
        } else if (spVal === '-1') {
            skyrmionPolarity = -1;
        } else {
            skippedInvalidKeys.push('sp');
        }
    }

    if (params.has('sh')) {
        hasCalc = true;
        const shVal = params.get('sh');
        if (shVal === 'neel' || shVal === 'bloch' || shVal === 'free') {
            skyrmionHelicityMode = shVal;
        } else {
            skippedInvalidKeys.push('sh');
        }
    }

    if (params.has('w')) {
        hasCalc = true;
        const wVal = params.get('w');
        if (wVal === '1' || wVal === 'true') {
            wideView = true;
        } else if (wVal === '0' || wVal === 'false') {
            wideView = false;
        } else {
            skippedInvalidKeys.push('w');
        }
    }

    if (params.has('zd')) {
        hasCalc = true;
        const zdVal = params.get('zd');
        if (zdVal === '1' || zdVal === 'true') {
            confirmedZeroDmi = true;
        } else if (zdVal === '0' || zdVal === 'false') {
            confirmedZeroDmi = false;
        } else {
            skippedInvalidKeys.push('zd');
        }
    }

    if (params.has('za')) {
        hasCalc = true;
        const zaVal = params.get('za');
        if (zaVal === '1' || zaVal === 'true') {
            confirmedZeroAlpha = true;
        } else if (zaVal === '0' || zaVal === 'false') {
            confirmedZeroAlpha = false;
        } else {
            skippedInvalidKeys.push('za');
        }
    }

    if (params.has('fg')) {
        hasCalc = true;
        const fgVal = params.get('fg')!.trim();
        if (fgVal === 'mumax3' || fgVal === 'codata') {
            confirmedFallbackGamma = fgVal;
        } else if (fgVal === PERMALINK_NULL_SENTINEL || fgVal === '~' || fgVal === '') {
            confirmedFallbackGamma = null;
        } else {
            skippedInvalidKeys.push('fg');
        }
    }

    if (params.has('msgn')) {
        hasCalc = true;
        const msgnVal = params.get('msgn')!.trim();
        if (msgnVal === '1' || msgnVal === '+1') {
            magnitudeSign = 1;
        } else if (msgnVal === '-1') {
            magnitudeSign = -1;
        } else if (msgnVal === '0' || msgnVal === 'unconfirmed') {
            magnitudeSign = 'unconfirmed';
        } else if (msgnVal === PERMALINK_NULL_SENTINEL || msgnVal === '~' || msgnVal === '') {
            magnitudeSign = null;
        } else {
            skippedInvalidKeys.push('msgn');
        }
    }

    for (const [key, rawVal] of params.entries()) {
        const fieldKey = QUERY_KEY_TO_FIELD.get(key);
        if (!fieldKey) {
            continue;
        }
        hasCalc = true;
        const trimmed = rawVal.trim();
        if (trimmed === PERMALINK_NULL_SENTINEL || trimmed === '~' || trimmed === 'null') {
            fields[fieldKey] = null;
            continue;
        }
        if (trimmed === '') {
            skippedInvalidKeys.push(key);
            continue;
        }
        const parsed = Number(trimmed);
        if (!isFieldDomainValid(fieldKey, parsed)) {
            skippedInvalidKeys.push(key);
            continue;
        }
        fields[fieldKey] = normalizeZero(parsed);
    }

    return {
        ok: true,
        hasCalculatorParams: hasCalc,
        payload: {
            ...(presetId !== undefined ? { presetId } : {}),
            ...(unitSystem !== undefined ? { unitSystem } : {}),
            ...(dmiConvention !== undefined ? { dmiConvention } : {}),
            ...(demagMode !== undefined ? { demagMode } : {}),
            ...(gammaMode !== undefined ? { gammaMode } : {}),
            ...(skyrmionPolarity !== undefined ? { skyrmionPolarity } : {}),
            ...(skyrmionHelicityMode !== undefined ? { skyrmionHelicityMode } : {}),
            ...(wideView !== undefined ? { wideView } : {}),
            ...(confirmedZeroDmi !== undefined ? { confirmedZeroDmi } : {}),
            ...(confirmedZeroAlpha !== undefined ? { confirmedZeroAlpha } : {}),
            ...(confirmedFallbackGamma !== undefined ? { confirmedFallbackGamma } : {}),
            ...(magnitudeSign !== undefined ? { magnitudeSign } : {}),
            fields,
        },
        skippedInvalidKeys: Object.freeze(skippedInvalidKeys),
    };
}

export interface HistoryLike {
    readonly state: unknown;
    replaceState(data: unknown, unused: string, url?: string | URL | null): void;
}

export interface LocationLike {
    readonly pathname: string;
    readonly search: string;
    readonly hash: string;
    readonly origin?: string;
}

/**
 * Updates the browser URL query bar with the encoded calculator permalink while
 * strictly preserving `history.state` (`history.replaceState(history.state, '', nextUrl)`)
 * so Astro `<ClientRouter />` navigation state is never overwritten.
 */
export function writePermalinkToHistory(
    payload: PermalinkPayload,
    options?: {
        readonly historyRef?: HistoryLike | null;
        readonly locationRef?: LocationLike | null;
        readonly defaultPayload?: PermalinkPayload;
    },
): string | null {
    const hist: HistoryLike | null =
        options?.historyRef !== undefined
            ? options.historyRef
            : typeof window !== 'undefined' && typeof window.history !== 'undefined'
              ? window.history
              : null;
    const loc: LocationLike | null =
        options?.locationRef !== undefined
            ? options.locationRef
            : typeof window !== 'undefined' && typeof window.location !== 'undefined'
              ? window.location
              : null;

    if (hist === null || loc === null) {
        return null;
    }

    const query = encodePermalinkQuery(payload, {
        existingSearch: loc.search,
        ...(options?.defaultPayload ? { defaultPayload: options.defaultPayload } : {}),
    });
    const searchPart = query.length > 0 ? `?${query}` : '';
    const nextUrl = `${loc.pathname}${searchPart}${loc.hash || ''}`;

    // Privacy guardrail: when updating the real browser `window.history`, prefer the
    // pre-`gtag.js` native `replaceState` captured in `BaseLayout.astro` so GA4 Enhanced
    // Measurement history listeners never intercept `/calculator/?v=1&...` query updates.
    const preGtagNativeReplace =
        options?.historyRef === undefined && typeof window !== 'undefined'
            ? (
                  window as unknown as {
                      __portfolioNativeReplaceState?: History['replaceState'] | null;
                  }
              ).__portfolioNativeReplaceState
            : undefined;

    // CRITICAL: Always pass `hist.state` as first argument for `<ClientRouter />` compatibility
    if (typeof preGtagNativeReplace === 'function') {
        preGtagNativeReplace.call(hist, hist.state, '', nextUrl);
    } else {
        hist.replaceState(hist.state, '', nextUrl);
    }
    return nextUrl;
}
