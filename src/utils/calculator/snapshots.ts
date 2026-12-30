/**
 * SSR-Safe `localStorage` A/B Baseline Snapshot Manager & Delta Engine
 * (`src/utils/calculator/snapshots.ts`).
 *
 * Pins up to two named reference baselines (`'A'` and `'B'`), persists them cleanly
 * in `localStorage` (with defensive schema validation and quota/privacy-mode catch),
 * and evaluates exact absolute & relative quantity deltas with zero `NaN`, `Infinity`,
 * or `-0` leaks.
 */

import { batch, computed, signal, type ReadonlySignal } from '@preact/signals-core';
import { computeCoreStatics } from '../micromag/core.ts';
import {
    isFiniteNumber,
    normalizeZero,
    type CoreStaticOutput,
    type GammaMode,
    type QuantityResult,
} from '../micromag/types.ts';
import type { CalculatorFieldKey } from './types.ts';
import { CALCULATOR_FIELD_SPECS } from './units.ts';

const FORBIDDEN_OBJECT_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);

function isSafeRecordKey(key: string): boolean {
    return key.length > 0 && key.length <= 80 && !FORBIDDEN_OBJECT_KEYS.has(key);
}

function isValidSnapshotFieldValue(fieldKey: CalculatorFieldKey, val: number): boolean {
    if (!isFiniteNumber(val)) {
        return false;
    }
    switch (CALCULATOR_FIELD_SPECS[fieldKey].domain) {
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

function setOwnField<T extends object, K extends PropertyKey>(
    target: T,
    key: K,
    value: unknown,
): void {
    Object.defineProperty(target, key, {
        value,
        enumerable: true,
        configurable: true,
        writable: true,
    });
}

export type SnapshotSlotId = 'A' | 'B';

export const SNAPSHOT_STORAGE_KEY = 'micromag-calc:snapshots:v1';

function isValidGammaMode(raw: unknown): raw is GammaMode {
    return raw === 'mumax3' || raw === 'codata' || raw === 'g-factor';
}

export interface CalculatorPinnedSnapshot {
    readonly schemaVersion: 1;
    readonly slot: SnapshotSlotId;
    readonly label: string;
    readonly pinnedAtISO: string;
    readonly presetId: string | null;
    readonly gammaMode?: GammaMode;
    readonly inputs: Readonly<Partial<Record<CalculatorFieldKey, number | null>>>;
    readonly outputs: Readonly<Record<string, QuantityResult>>;
}

export type QuantityDeltaDirection = 'up' | 'down' | 'unchanged' | 'na';

export interface QuantityDeltaResult {
    readonly comparable: boolean;
    readonly baselineValue: number | null;
    readonly currentValue: number | null;
    /** Exact `current - baseline` when both are `'ok'` finite numbers (`null` otherwise). */
    readonly absDelta: number | null;
    /**
     * `(current - baseline) / |baseline|` when `baseline !== 0`; `0` when both are `0`;
     * `null` when `baseline === 0 && current !== 0` (preventing `Infinity` division by zero).
     */
    readonly relDelta: number | null;
    /** `relDelta * 100` [%] (`null` when `relDelta === null`). */
    readonly percentDelta: number | null;
    readonly zeroBaselineNonZeroDelta: boolean;
    readonly direction: QuantityDeltaDirection;
}

export interface SnapshotComparisonReport {
    readonly slot: SnapshotSlotId;
    readonly baselineLabel: string;
    readonly pinnedAtISO: string;
    readonly inputDeltas: Readonly<Record<string, QuantityDeltaResult>>;
    readonly outputDeltas: Readonly<Record<string, QuantityDeltaResult>>;
}

export interface StorageLike {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

/**
 * Computes an IEEE-754 overflow-safe absolute and relative delta between a pinned
 * baseline `QuantityResult` and a live `QuantityResult`.
 */
export function computeQuantityDelta(
    baseline: QuantityResult | undefined | null,
    current: QuantityResult | undefined | null,
): QuantityDeltaResult {
    if (
        !baseline ||
        !current ||
        baseline.status !== 'ok' ||
        current.status !== 'ok' ||
        !isFiniteNumber(baseline.value) ||
        !isFiniteNumber(current.value)
    ) {
        return Object.freeze({
            comparable: false,
            baselineValue:
                baseline?.status === 'ok' && isFiniteNumber(baseline.value)
                    ? normalizeZero(baseline.value)
                    : null,
            currentValue:
                current?.status === 'ok' && isFiniteNumber(current.value)
                    ? normalizeZero(current.value)
                    : null,
            absDelta: null,
            relDelta: null,
            percentDelta: null,
            zeroBaselineNonZeroDelta: false,
            direction: 'na',
        });
    }

    const b = normalizeZero(baseline.value);
    const c = normalizeZero(current.value);
    const rawDiff = c - b;
    if (!Number.isFinite(rawDiff)) {
        return Object.freeze({
            comparable: false,
            baselineValue: b,
            currentValue: c,
            absDelta: null,
            relDelta: null,
            percentDelta: null,
            zeroBaselineNonZeroDelta: false,
            direction: 'na',
        });
    }

    const absDelta = normalizeZero(rawDiff);
    const direction: QuantityDeltaDirection =
        absDelta > 0 ? 'up' : absDelta < 0 ? 'down' : 'unchanged';

    if (b === 0) {
        const isZeroChange = c === 0;
        return Object.freeze({
            comparable: true,
            baselineValue: 0,
            currentValue: c,
            absDelta,
            relDelta: isZeroChange ? 0 : null,
            percentDelta: isZeroChange ? 0 : null,
            zeroBaselineNonZeroDelta: !isZeroChange,
            direction,
        });
    }

    const rawRel = rawDiff / Math.abs(b);
    const relDelta = Number.isFinite(rawRel) ? normalizeZero(rawRel) : null;
    const rawPct = relDelta !== null ? relDelta * 100 : NaN;
    const percentDelta = Number.isFinite(rawPct) ? normalizeZero(rawPct) : null;

    return Object.freeze({
        comparable: true,
        baselineValue: b,
        currentValue: c,
        absDelta,
        relDelta,
        percentDelta,
        zeroBaselineNonZeroDelta: false,
        direction,
    });
}

function scalarToQuantity(val: number | null | undefined): QuantityResult {
    if (val === null || val === undefined || !isFiniteNumber(val)) {
        return { value: null, status: 'na', reason: 'Unset' };
    }
    return { value: normalizeZero(val), status: 'ok' };
}

/**
 * Compares all inputs and outputs of a pinned `CalculatorPinnedSnapshot` against a
 * live snapshot target.
 */
export function computeSnapshotComparison(
    baseline: CalculatorPinnedSnapshot,
    current: {
        readonly inputs: Readonly<Partial<Record<CalculatorFieldKey, number | null>>>;
        readonly outputs: Readonly<Record<string, QuantityResult>>;
    },
): SnapshotComparisonReport {
    const inputKeys = new Set<string>([
        ...Object.keys(baseline.inputs),
        ...Object.keys(current.inputs),
    ]);
    const inputDeltas: Record<string, QuantityDeltaResult> = {};
    for (const k of inputKeys) {
        const fk = k as CalculatorFieldKey;
        inputDeltas[k] = computeQuantityDelta(
            scalarToQuantity(baseline.inputs[fk]),
            scalarToQuantity(current.inputs[fk]),
        );
    }

    const outputKeys = new Set<string>([
        ...Object.keys(baseline.outputs),
        ...Object.keys(current.outputs),
    ]);
    const outputDeltas: Record<string, QuantityDeltaResult> = {};
    for (const k of outputKeys) {
        outputDeltas[k] = computeQuantityDelta(baseline.outputs[k], current.outputs[k]);
    }

    return Object.freeze({
        slot: baseline.slot,
        baselineLabel: baseline.label,
        pinnedAtISO: baseline.pinnedAtISO,
        inputDeltas: Object.freeze(inputDeltas),
        outputDeltas: Object.freeze(outputDeltas),
    });
}

export interface AbColumnParameters {
    readonly label: string;
    readonly M_s: number | null;
    readonly A_ex: number | null;
    readonly K_u1: number | null;
    readonly D_ind: number | null;
    readonly D_bulk: number | null;
    readonly t: number | null;
    readonly alpha: number | null;
}

export const AB_COMPARISON_INPUT_KEYS = Object.freeze([
    'M_s',
    'A_ex',
    'K_u1',
    'D_ind',
    'D_bulk',
    't',
    'alpha',
] as const);

export type AbComparisonInputKey = (typeof AB_COMPARISON_INPUT_KEYS)[number];

export const AB_COMPARISON_OUTPUT_KEYS = Object.freeze([
    'l_ex',
    'Delta_eff',
    'K_eff',
    'sigma_DW',
    'D_c',
    'Q',
    'kappa',
    'L_D',
    'B_s',
    'B_Keff',
    'l_c',
] as const);

export type AbComparisonOutputKey = (typeof AB_COMPARISON_OUTPUT_KEYS)[number];

export function evaluateAbColumnStatics(
    params: AbColumnParameters | null,
): CoreStaticOutput | null {
    if (
        params === null ||
        params.M_s === null ||
        params.M_s <= 0 ||
        params.A_ex === null ||
        params.A_ex <= 0 ||
        params.K_u1 === null ||
        !isFiniteNumber(params.K_u1) ||
        (params.D_ind === null && params.D_bulk === null)
    ) {
        return null;
    }
    return computeCoreStatics({
        M_s: params.M_s,
        A_ex: params.A_ex,
        K_u1: params.K_u1,
        D_ind: params.D_ind !== null && isFiniteNumber(params.D_ind) ? params.D_ind : 0,
        D_bulk: params.D_bulk !== null && isFiniteNumber(params.D_bulk) ? params.D_bulk : 0,
        ...(params.t !== null && params.t > 0 ? { t: params.t } : {}),
        ...(params.alpha !== null && params.alpha >= 0 ? { alpha: params.alpha } : {}),
        demagMode: 'thin-film',
    });
}

export interface AbPairComparisonResult {
    readonly baselineSlot: SnapshotSlotId;
    readonly targetSlot: SnapshotSlotId;
    readonly inputDeltas: Readonly<Record<AbComparisonInputKey, QuantityDeltaResult>>;
    readonly outputDeltas: Readonly<Record<AbComparisonOutputKey, QuantityDeltaResult>>;
}

/**
 * Evaluates directional deltas between Column A and Column B strictly when a baseline
 * (`'A'` or `'B'`) is explicitly active (`null` returns `null` so default view shows
 * clean side-by-side numbers with zero delta noise).
 */
export function computeAbPairComparison(
    colA: AbColumnParameters | null,
    staticsA: CoreStaticOutput | null,
    colB: AbColumnParameters | null,
    staticsB: CoreStaticOutput | null,
    baselineSlot: SnapshotSlotId | null,
): AbPairComparisonResult | null {
    if (baselineSlot === null || colA === null || colB === null) {
        return null;
    }
    const baseCol = baselineSlot === 'A' ? colA : colB;
    const targetCol = baselineSlot === 'A' ? colB : colA;
    const baseStatics = baselineSlot === 'A' ? staticsA : staticsB;
    const targetStatics = baselineSlot === 'A' ? staticsB : staticsA;
    const targetSlot: SnapshotSlotId = baselineSlot === 'A' ? 'B' : 'A';

    const inputDeltas = {} as Record<AbComparisonInputKey, QuantityDeltaResult>;
    for (const k of AB_COMPARISON_INPUT_KEYS) {
        inputDeltas[k] = computeQuantityDelta(
            scalarToQuantity(baseCol[k]),
            scalarToQuantity(targetCol[k]),
        );
    }

    const outputDeltas = {} as Record<AbComparisonOutputKey, QuantityDeltaResult>;
    for (const k of AB_COMPARISON_OUTPUT_KEYS) {
        const bQty = baseStatics ? (baseStatics[k] as QuantityResult) : null;
        const tQty = targetStatics ? (targetStatics[k] as QuantityResult) : null;
        outputDeltas[k] = computeQuantityDelta(bQty, tQty);
    }

    return Object.freeze({
        baselineSlot,
        targetSlot,
        inputDeltas: Object.freeze(inputDeltas),
        outputDeltas: Object.freeze(outputDeltas),
    });
}

function sanitizeStoredQuantity(raw: unknown): QuantityResult | null {
    if (!raw || typeof raw !== 'object') {
        return null;
    }
    const obj = raw as Record<string, unknown>;
    const status = obj.status;
    if (status !== 'ok' && status !== 'na' && status !== 'invalid') {
        return null;
    }
    if (status === 'ok') {
        if (!isFiniteNumber(obj.value)) {
            return null;
        }
        return {
            value: normalizeZero(obj.value),
            status: 'ok',
            ...(typeof obj.note === 'string' ? { note: obj.note } : {}),
        };
    }
    return {
        value: null,
        status,
        ...(typeof obj.reason === 'string' ? { reason: obj.reason } : {}),
        ...(typeof obj.note === 'string' ? { note: obj.note } : {}),
    };
}

function sanitizeStoredSnapshot(
    raw: unknown,
    expectedSlot: SnapshotSlotId,
): CalculatorPinnedSnapshot | null {
    if (!raw || typeof raw !== 'object') {
        return null;
    }
    const obj = raw as Record<string, unknown>;
    if (obj.schemaVersion !== 1 || obj.slot !== expectedSlot) {
        return null;
    }
    if (typeof obj.label !== 'string' || typeof obj.pinnedAtISO !== 'string') {
        return null;
    }
    const presetId = typeof obj.presetId === 'string' ? obj.presetId : null;
    const gammaMode = isValidGammaMode(obj.gammaMode) ? obj.gammaMode : undefined;

    const cleanInputs: Partial<Record<CalculatorFieldKey, number | null>> = {};
    if (obj.inputs && typeof obj.inputs === 'object' && !Array.isArray(obj.inputs)) {
        for (const [k, v] of Object.entries(obj.inputs as Record<string, unknown>)) {
            if (
                !isSafeRecordKey(k) ||
                !Object.prototype.hasOwnProperty.call(CALCULATOR_FIELD_SPECS, k)
            ) {
                continue;
            }
            const fieldKey = k as CalculatorFieldKey;
            if (v === null) {
                setOwnField(cleanInputs, fieldKey, null);
            } else if (isFiniteNumber(v) && isValidSnapshotFieldValue(fieldKey, v)) {
                setOwnField(cleanInputs, fieldKey, normalizeZero(v));
            }
        }
    }

    const cleanOutputs: Record<string, QuantityResult> = {};
    if (obj.outputs && typeof obj.outputs === 'object' && !Array.isArray(obj.outputs)) {
        for (const [k, v] of Object.entries(obj.outputs as Record<string, unknown>)) {
            if (!isSafeRecordKey(k)) {
                continue;
            }
            const q = sanitizeStoredQuantity(v);
            if (q !== null) {
                setOwnField(cleanOutputs, k, q);
            }
        }
    }

    return Object.freeze({
        schemaVersion: 1,
        slot: expectedSlot,
        label: obj.label.slice(0, 120),
        pinnedAtISO: obj.pinnedAtISO.slice(0, 40),
        presetId,
        ...(gammaMode !== undefined ? { gammaMode } : {}),
        inputs: Object.freeze(cleanInputs),
        outputs: Object.freeze(cleanOutputs),
    });
}

export interface SnapshotManager {
    readonly slotA: ReadonlySignal<CalculatorPinnedSnapshot | null>;
    readonly slotB: ReadonlySignal<CalculatorPinnedSnapshot | null>;
    readonly activeComparisonSlot: ReadonlySignal<SnapshotSlotId | null>;
    readonly activeBaseline: ReadonlySignal<CalculatorPinnedSnapshot | null>;
    /** Reads persisted A/B baselines from `localStorage` on browser mount (safe no-op in SSR). */
    hydrateFromStorage(): void;
    pinSnapshot(
        slot: SnapshotSlotId,
        data: {
            readonly label: string;
            readonly presetId?: string | null;
            readonly gammaMode?: GammaMode;
            readonly inputs: Readonly<Partial<Record<CalculatorFieldKey, number | null>>>;
            readonly outputs: Readonly<Record<string, QuantityResult>>;
            readonly nowISO?: string;
        },
    ): CalculatorPinnedSnapshot;
    selectComparisonSlot(slot: SnapshotSlotId | null): void;
    clearSlot(slot: SnapshotSlotId): void;
    clearAll(): void;
}

export function createSnapshotManager(options?: {
    readonly storage?: StorageLike | null;
    readonly storageKey?: string;
}): SnapshotManager {
    const key = options?.storageKey ?? SNAPSHOT_STORAGE_KEY;
    const slotASig = signal<CalculatorPinnedSnapshot | null>(null);
    const slotBSig = signal<CalculatorPinnedSnapshot | null>(null);
    const activeSlotSig = signal<SnapshotSlotId | null>(null);

    const activeBaselineSig = computed<CalculatorPinnedSnapshot | null>(() => {
        const s = activeSlotSig.value;
        if (s === 'A') return slotASig.value;
        if (s === 'B') return slotBSig.value;
        return null;
    });

    const resolveStorage = (): StorageLike | null => {
        if (options?.storage !== undefined) {
            return options.storage;
        }
        try {
            if (typeof localStorage !== 'undefined') {
                return localStorage;
            }
        } catch {
            // Blocked storage in strict privacy sandbox
        }
        return null;
    };

    const persist = (): void => {
        const store = resolveStorage();
        if (store === null) {
            return;
        }
        try {
            if (slotASig.value === null && slotBSig.value === null) {
                store.removeItem(key);
                return;
            }
            const serialized = JSON.stringify({
                A: slotASig.value,
                B: slotBSig.value,
            });
            store.setItem(key, serialized);
        } catch {
            // QuotaExceededError or private browsing restriction: keep in-memory state working
        }
    };

    return {
        slotA: slotASig,
        slotB: slotBSig,
        activeComparisonSlot: activeSlotSig,
        activeBaseline: activeBaselineSig,

        hydrateFromStorage(): void {
            const store = resolveStorage();
            if (store === null) {
                return;
            }
            try {
                const rawText = store.getItem(key);
                if (!rawText) {
                    return;
                }
                const parsed = JSON.parse(rawText) as Record<string, unknown>;
                const nextA = sanitizeStoredSnapshot(parsed?.A, 'A');
                const nextB = sanitizeStoredSnapshot(parsed?.B, 'B');
                batch(() => {
                    slotASig.value = nextA;
                    slotBSig.value = nextB;
                    if (activeSlotSig.value === null) {
                        if (nextA !== null) activeSlotSig.value = 'A';
                        else if (nextB !== null) activeSlotSig.value = 'B';
                    }
                });
            } catch {
                // Ignore malformed storage data
            }
        },

        pinSnapshot(slot, data): CalculatorPinnedSnapshot {
            const cleanInputs: Partial<Record<CalculatorFieldKey, number | null>> = {};
            for (const [k, v] of Object.entries(data.inputs)) {
                if (
                    !isSafeRecordKey(k) ||
                    !Object.prototype.hasOwnProperty.call(CALCULATOR_FIELD_SPECS, k)
                ) {
                    continue;
                }
                const fk = k as CalculatorFieldKey;
                if (v === null) {
                    setOwnField(cleanInputs, fk, null);
                } else if (isFiniteNumber(v) && isValidSnapshotFieldValue(fk, v)) {
                    setOwnField(cleanInputs, fk, normalizeZero(v));
                }
            }
            const cleanOutputs: Record<string, QuantityResult> = {};
            for (const [k, q] of Object.entries(data.outputs)) {
                if (!isSafeRecordKey(k)) {
                    continue;
                }
                const sanitized = sanitizeStoredQuantity(q);
                if (sanitized !== null) {
                    setOwnField(cleanOutputs, k, sanitized);
                }
            }

            const snap: CalculatorPinnedSnapshot = Object.freeze({
                schemaVersion: 1,
                slot,
                label: (data.label.trim() || `Snapshot ${slot}`).slice(0, 120),
                pinnedAtISO: data.nowISO ?? new Date().toISOString(),
                presetId: data.presetId ?? null,
                ...(isValidGammaMode(data.gammaMode) ? { gammaMode: data.gammaMode } : {}),
                inputs: Object.freeze(cleanInputs),
                outputs: Object.freeze(cleanOutputs),
            });

            batch(() => {
                if (slot === 'A') {
                    slotASig.value = snap;
                } else {
                    slotBSig.value = snap;
                }
                activeSlotSig.value = slot;
            });
            persist();
            return snap;
        },

        selectComparisonSlot(slot: SnapshotSlotId | null): void {
            activeSlotSig.value = slot;
        },

        clearSlot(slot: SnapshotSlotId): void {
            batch(() => {
                if (slot === 'A') {
                    slotASig.value = null;
                    if (activeSlotSig.value === 'A') {
                        activeSlotSig.value = slotBSig.value !== null ? 'B' : null;
                    }
                } else {
                    slotBSig.value = null;
                    if (activeSlotSig.value === 'B') {
                        activeSlotSig.value = slotASig.value !== null ? 'A' : null;
                    }
                }
            });
            persist();
        },

        clearAll(): void {
            batch(() => {
                slotASig.value = null;
                slotBSig.value = null;
                activeSlotSig.value = null;
            });
            persist();
        },
    };
}
