/**
 * Reusable flat monochromatic scientific UI primitives for Prototype V1:
 * - `<StatusBadge />`: border-weight/style + prefix badge (zero traffic-light hues, zero shadows)
 * - `<NumericFieldCard />`: unclipped full-width scientific numeric control with header-row
 *   unit selector & `+/-` sign flip, unit-aware `ArrowUp`/`ArrowDown` stepping (never clamping
 *   typed drafts), optional SI preview, and inline `[ERR]` safety gate
 * - `<KpiCard />`: 3-tier `tabular-nums` metric readout (muted label, prominent value, subtle unit)
 * - `<PromotionGateBanner />`: explicit zero-assumption confirmation gate (always surfaces when blocking)
 * - `<StaleResultBanner />`: Two-Tier stale output banner listing `changedKeys`
 */

import type { ComponentChildren, JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    SiPreviewText,
    UnitLabel,
    localeSignal,
    pickBilingual,
    type BilingualCopy,
    type CalculatorStore,
    type NumericFieldController,
    type QuantityDeltaResult,
    type SolverPromotionReadiness,
    type StaleResultGuard,
    type UnitSystemMode,
} from '../../../utils/calculator/index.ts';
import type { QuantityResult } from '../../../utils/micromag/types.ts';
import {
    FIELD_KEY_TO_EXPLORER_KEY,
    copyToClipboardSafe,
    formatDeltaBadgeText,
    formatQuantityForDisplay,
    resolveStatusBadgeClass,
    type MonochromaticStatusTier,
} from './v1Types.ts';

export const BTN_PRIMARY =
    'inline-flex items-center justify-center gap-1.5 bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

export const BTN_SECONDARY =
    'inline-flex items-center justify-center gap-1.5 bg-background text-foreground border border-border rounded px-2.5 py-1 text-xs font-medium transition-colors hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

export const BTN_MICRO =
    'inline-flex items-center justify-center gap-1 bg-background text-foreground border border-border rounded px-2 py-0.5 font-mono tabular-nums text-[11px] font-medium transition-colors hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';

export interface StatusBadgeProps {
    readonly tier: MonochromaticStatusTier;
    readonly prefix?: string;
    readonly label?: BilingualCopy | string;
    readonly children?: ComponentChildren;
}

export function StatusBadge(props: StatusBadgeProps): JSX.Element {
    return (
        <span class={resolveStatusBadgeClass(props.tier)}>
            {props.prefix ? <span>[{props.prefix}]</span> : null}
            {typeof props.label === 'string' ? (
                <span>{props.label}</span>
            ) : props.label ? (
                <Bi text={props.label} />
            ) : null}
            {props.children}
        </span>
    );
}

// ---------------------------------------------------------------------------
// Unclipped Full-Width Scientific Numeric Field Control (3-Tier Typography)
// ---------------------------------------------------------------------------

const INTEGER_FIELD_KEYS: ReadonlySet<string> = new Set([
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

const NON_NEGATIVE_ZERO_ALLOWED_KEYS: ReadonlySet<string> = new Set([
    'PBC_x',
    'PBC_y',
    'PBC_z',
    'alpha',
    'Delta_B0',
    'theta_B_deg',
    'T',
]);

function resolveZeroQuantumForUnit(unit: string): number {
    switch (unit) {
        case 'J/m':
            return 1e-12;
        case 'J/m^2':
            return 1e-4;
        case 'J/m^3':
            return 1e4;
        case 'A/m':
            return 1e4;
        case 'm':
            return 1e-10;
        case 's':
            return 1e-12;
        case 'Hz':
            return 1e9;
        case 'T':
            return 0.01;
        default:
            return 0.1;
    }
}

export interface NumericFieldCardProps {
    readonly field: NumericFieldController;
    readonly store: CalculatorStore;
    readonly helperNote?: BilingualCopy;
    readonly compact?: boolean;
    /** When true (Advanced mode), displays SI conversion preview, provenance tags, and set-null controls. */
    readonly showExtendedMeta?: boolean;
    /** Optional trailing element in the label row (e.g. inline D_ind / D_bulk mode toggle). */
    readonly labelAccessory?: ComponentChildren;
}

export function NumericFieldCard(props: NumericFieldCardProps): JSX.Element {
    const {
        field,
        store,
        helperNote,
        compact = false,
        showExtendedMeta = false,
        labelAccessory,
    } = props;
    const [copiedSi, setCopiedSi] = useState(false);

    const err = field.validationError.value;
    const preview = field.siPreview.value;
    const displayUnit = field.displayUnit.value;
    const inputAttrs = field.inputAttributes.value;
    const explorerKey = FIELD_KEY_TO_EXPLORER_KEY[field.key];

    const isCarriedOver =
        explorerKey !== undefined && store.carriedOverFields.value.includes(explorerKey);
    const isUnmeasured =
        explorerKey !== undefined &&
        store.unmeasuredFields.value.includes(explorerKey) &&
        field.siValue.value === null;
    const provRecord =
        explorerKey !== undefined ? store.parameterProvenance.value[explorerKey] : undefined;

    const handleCopySi = async (): Promise<void> => {
        if (!preview) return;
        const ok = await copyToClipboardSafe(preview.copyText);
        if (ok) {
            setCopiedSi(true);
            setTimeout(() => setCopiedSi(false), 1400);
        }
    };

    const inputId = `v1-field-${field.key}`;
    const hasSignFlip = field.spec.signed || inputAttrs.supportsSignFlip;
    const hasMultiUnits = field.spec.supportedUnits.length > 1;

    /**
     * Unit-aware `ArrowUp`/`ArrowDown` stepping.
     * Strictly non-intrusive: only runs on explicit Up/Down arrow keypresses when the
     * current draft is a valid finite number. Never touches or clamps typed values.
     */
    const handleKeyDown = (e: KeyboardEvent): void => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') {
            return;
        }
        if (e.altKey || e.ctrlKey || e.metaKey) {
            return;
        }
        if (field.validationError.value !== null) {
            return;
        }
        const raw = field.displayText.value.trim();
        if (!raw) {
            return;
        }
        const cur = Number(raw);
        if (!Number.isFinite(cur)) {
            return;
        }

        e.preventDefault();
        const dir = e.key === 'ArrowUp' ? 1 : -1;

        if (INTEGER_FIELD_KEYS.has(field.key) || inputAttrs.inputMode === 'numeric') {
            const step = e.shiftKey ? 8 : 1;
            let next = Math.round(cur) + dir * step;
            if (!hasSignFlip) {
                const minInt = NON_NEGATIVE_ZERO_ALLOWED_KEYS.has(field.key) ? 0 : 1;
                if (next < minInt) {
                    next = minInt;
                }
            }
            field.onInput(String(next));
            return;
        }

        const abs = Math.abs(cur);
        const q =
            cur === 0
                ? resolveZeroQuantumForUnit(displayUnit)
                : Math.pow(10, Math.floor(Math.log10(abs)) - 1);
        const mult = e.shiftKey ? 5 : 1;
        let next = Number((cur + dir * q * mult).toPrecision(10));

        if (!hasSignFlip) {
            if (NON_NEGATIVE_ZERO_ALLOWED_KEYS.has(field.key)) {
                if (next < 0) {
                    next = 0;
                }
            } else if (next <= 0) {
                next = Number((abs * 0.5).toPrecision(6));
            }
        }

        const absNext = Math.abs(next);
        const nextText =
            next === 0
                ? '0'
                : absNext >= 1e5 || absNext < 1e-3
                  ? next.toExponential().replace('e+', 'e')
                  : String(next);
        field.onInput(nextText);
    };

    return (
        <div class="flex flex-col gap-1 min-w-0">
            {/* Row 1: Monospace Symbol + Sign/Unit Controls (keeps 100% horizontal room for the <input> below) */}
            <div class="flex items-center justify-between gap-1.5 min-w-0">
                <div class="flex items-center gap-1.5 min-w-0 flex-wrap">
                    <label
                        for={inputId}
                        class="font-mono text-xs font-bold text-foreground leading-none cursor-pointer"
                    >
                        {field.spec.symbolAscii}
                    </label>
                    {isCarriedOver ? (
                        <StatusBadge
                            tier="warn"
                            prefix="CARRIED"
                            label={{ en: 'Prior', zh: '沿用' }}
                        />
                    ) : null}
                    {isUnmeasured ? (
                        <StatusBadge
                            tier="na"
                            prefix="NULL"
                            label={{ en: 'Unset', zh: '未测' }}
                        />
                    ) : null}
                    {showExtendedMeta &&
                    !isCarriedOver &&
                    !isUnmeasured &&
                    provRecord &&
                    provRecord.source !== 'unmeasured' ? (
                        <span class="font-mono text-[10px] text-text-muted border border-border rounded px-1 leading-tight">
                            {provRecord.source}
                        </span>
                    ) : null}
                </div>

                <div class="flex items-center gap-1 shrink-0">
                    {hasSignFlip ? (
                        <button
                            type="button"
                            onClick={() => field.flipSign()}
                            class="bg-background text-foreground border border-border rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer transition-colors"
                            title={pickBilingual(
                                {
                                    en: `Flip +/- sign on ${field.spec.symbolAscii}`,
                                    zh: `切换 ${field.spec.symbolAscii} 正负号`,
                                },
                                localeSignal.value,
                            )}
                            aria-label={`Flip sign for ${field.spec.symbolAscii}`}
                        >
                            +/-
                        </button>
                    ) : null}

                    {hasMultiUnits ? (
                        <select
                            value={displayUnit}
                            aria-label={`Unit selector for ${field.spec.symbolAscii}`}
                            onChange={(e) => {
                                const chosen = e.currentTarget.value;
                                const defaultForMode =
                                    store.unitSystem.value === 'engineering'
                                        ? field.spec.engineeringUnit
                                        : field.spec.siUnit;
                                field.setUnitOverride(chosen === defaultForMode ? null : chosen);
                            }}
                            class="bg-background text-foreground border border-border rounded px-1.5 py-0.5 font-mono text-[11px] leading-tight hover:border-accent focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer max-w-[5.75rem]"
                        >
                            {field.spec.supportedUnits.map((u) => (
                                <option key={u} value={u}>
                                    {u || '1'}
                                </option>
                            ))}
                        </select>
                    ) : displayUnit ? (
                        <span class="inline-flex items-center bg-background text-text-muted border border-border rounded px-1.5 py-0.5 font-mono text-[11px] leading-tight select-none">
                            <UnitLabel unit={displayUnit} />
                        </span>
                    ) : null}
                </div>
            </div>

            {/* Row 2: Full Un-Truncated Bilingual Description + Optional Accessory */}
            <div class="flex items-center justify-between gap-1.5 flex-wrap min-w-0">
                <label
                    for={inputId}
                    class="text-[11px] text-text-muted leading-tight cursor-pointer min-w-0"
                >
                    <Bi text={field.spec.label} />
                </label>
                {labelAccessory}
            </div>

            {/* Row 3: Full-Width Unclipped Monospace Numeric Input */}
            <input
                id={inputId}
                type="text"
                value={field.displayText.value}
                inputMode={inputAttrs.inputMode}
                autoComplete={inputAttrs.autoComplete}
                spellcheck={inputAttrs.spellCheck}
                placeholder={
                    isUnmeasured
                        ? pickBilingual(
                              { en: 'Unmeasured', zh: '未测 (空)' },
                              localeSignal.value,
                          )
                        : '0'
                }
                onFocus={() => field.onFocus()}
                onKeyDown={handleKeyDown}
                onInput={(e) => {
                    field.onInput(e.currentTarget.value);
                }}
                onBlur={() => field.onBlur()}
                class={`w-full min-w-0 rounded bg-background text-foreground font-mono tabular-nums text-sm font-semibold transition-colors focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${
                    err !== null
                        ? 'border-2 border-foreground'
                        : showExtendedMeta && isCarriedOver
                          ? 'border border-dashed border-foreground'
                          : 'border border-border'
                } ${compact ? 'px-2 py-1' : 'px-2.5 py-1.5'}`}
            />

            {/* Mandatory Safety Exception: Always surface inline validation errors immediately */}
            {err !== null ? (
                <div class="text-xs font-medium text-foreground border-l-2 border-foreground pl-2 leading-snug">
                    <span class="font-mono font-bold mr-1">[ERR]</span>
                    <Bi text={err.message} />
                </div>
            ) : null}

            {/* Level-1 Extended SI Preview & Null Controls (Advanced mode only) */}
            {showExtendedMeta ? (
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    {preview !== null ? (
                        <button
                            type="button"
                            onClick={() => {
                                void handleCopySi();
                            }}
                            class="inline-flex items-center gap-1.5 text-left font-mono tabular-nums text-[11px] text-text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent rounded cursor-pointer"
                            title={pickBilingual(
                                {
                                    en: `Click to copy SI value: ${preview.copyText}`,
                                    zh: `点击复制 SI 数值: ${preview.copyText}`,
                                },
                                localeSignal.value,
                            )}
                        >
                            <SiPreviewText preview={preview} />
                            <span class="text-[10px] underline">
                                {copiedSi ? '[COPIED]' : '[SI]'}
                            </span>
                        </button>
                    ) : (
                        <span class="font-mono text-[11px] text-text-muted">
                            <Bi en="SI: unset (null)" zh="SI: 未设置 (null)" />
                        </span>
                    )}

                    {field.siValue.value !== null &&
                    (field.key === 'K_s' ||
                        field.key === 'D_s' ||
                        field.key === 'D_ind' ||
                        field.key === 'D_bulk' ||
                        field.key === 'alpha' ||
                        field.key === 'g_factor') ? (
                        <button
                            type="button"
                            onClick={() => field.setSiValue(null)}
                            class="font-mono text-[10px] text-text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent rounded underline cursor-pointer"
                        >
                            <Bi en="set null" zh="置空" />
                        </button>
                    ) : null}
                </div>
            ) : null}

            {err === null && helperNote && showExtendedMeta ? (
                <div class="text-xs text-text-muted leading-snug">
                    <Bi text={helperNote} />
                </div>
            ) : null}
        </div>
    );
}

// ---------------------------------------------------------------------------
// 3-Tier Numerical Typography KPI Readout Card
// ---------------------------------------------------------------------------

export interface KpiCardProps {
    readonly symbol: string;
    readonly label: BilingualCopy;
    readonly quantity: QuantityResult | null | undefined;
    readonly siUnit: string;
    readonly engUnit?: string;
    readonly unitSystem: UnitSystemMode;
    readonly delta?: QuantityDeltaResult;
    readonly subNote?: BilingualCopy | string;
    readonly showSiCopy?: boolean;
}

export function KpiCard(props: KpiCardProps): JSX.Element {
    const [copied, setCopied] = useState(false);
    const fmt = formatQuantityForDisplay(props.quantity, {
        siUnit: props.siUnit,
        ...(props.engUnit !== undefined ? { engUnit: props.engUnit } : {}),
        unitSystem: props.unitSystem,
    });
    const deltaText = formatDeltaBadgeText(props.delta);

    const handleCopy = async (): Promise<void> => {
        if (!fmt.siCopyText) return;
        const ok = await copyToClipboardSafe(fmt.siCopyText);
        if (ok) {
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
        }
    };

    return (
        <div class="border border-border rounded bg-background px-2.5 py-2 flex flex-col justify-between gap-1 min-w-0">
            {/* (1) Small muted label */}
            <div class="flex items-start justify-between gap-1 min-w-0">
                <div class="text-[11px] text-text-muted leading-tight min-w-0">
                    <span class="font-mono font-semibold text-foreground mr-1">
                        {props.symbol}
                    </span>
                    <Bi text={props.label} />
                </div>

                {deltaText !== null && props.delta && props.delta.direction !== 'unchanged' ? (
                    <span class="shrink-0 font-mono tabular-nums text-[10px] px-1 py-0.5 rounded border border-accent text-accent font-semibold">
                        {deltaText}
                    </span>
                ) : props.showSiCopy && fmt.siCopyText ? (
                    <button
                        type="button"
                        onClick={() => {
                            void handleCopy();
                        }}
                        class="shrink-0 font-mono text-[10px] text-text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent rounded cursor-pointer"
                        title={pickBilingual(
                            {
                                en: `Copy SI value (${fmt.siCopyText})`,
                                zh: `复制 SI 值 (${fmt.siCopyText})`,
                            },
                            localeSignal.value,
                        )}
                    >
                        {copied ? 'OK' : 'SI'}
                    </button>
                ) : null}
            </div>

            {/* (2) Prominent high-contrast value + (3) Subtle right-adjacent unit suffix */}
            <div
                class="flex items-baseline gap-1 min-w-0 flex-wrap"
                title={fmt.reasonText ?? fmt.valueText}
            >
                <span class="text-base font-bold text-foreground font-mono tabular-nums leading-tight">
                    {fmt.valueText}
                </span>
                {fmt.status === 'ok' && fmt.displayUnit ? (
                    <span class="text-xs font-normal text-text-muted font-mono shrink-0">
                        <UnitLabel unit={fmt.displayUnit} />
                    </span>
                ) : null}
            </div>

            {fmt.status !== 'ok' && fmt.reasonText ? (
                <div class="text-[11px] font-mono text-text-muted truncate" title={fmt.reasonText}>
                    {fmt.reasonText}
                </div>
            ) : props.subNote ? (
                <div class="text-[11px] text-text-muted leading-tight">
                    {typeof props.subNote === 'string' ? props.subNote : <Bi text={props.subNote} />}
                </div>
            ) : null}
        </div>
    );
}

// ---------------------------------------------------------------------------
// Explicit Zero-Assumption Promotion Confirmation Gate Banner
// ---------------------------------------------------------------------------

export interface PromotionGateBannerProps {
    readonly readiness: SolverPromotionReadiness;
    readonly targetName: BilingualCopy;
    readonly store: CalculatorStore;
}

export function PromotionGateBanner(props: PromotionGateBannerProps): JSX.Element | null {
    const { readiness, targetName, store } = props;

    const hasActiveConfirmations =
        store.confirmedZeroDmi.value ||
        store.confirmedZeroAlpha.value ||
        store.confirmedFallbackGamma.value !== null ||
        (store.chiralityPreview.value.rawD_ind !== 0 &&
            store.lastLoadedPreset.value?.params.D_sign_convention === 'magnitude-only' &&
            store.magnitudeSignConfirmed.value);

    if (readiness.ready && !hasActiveConfirmations) {
        return null;
    }

    if (readiness.ready && hasActiveConfirmations) {
        return (
            <div class="border border-border rounded bg-background px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs">
                <div class="flex items-center gap-2 flex-wrap min-w-0">
                    <StatusBadge
                        tier="pass"
                        prefix="ASSUMPTIONS CONFIRMED"
                        label={targetName}
                    />
                    {store.confirmedZeroDmi.value ? (
                        <span class="font-mono tabular-nums text-[11px] border border-border bg-background text-foreground rounded px-1.5 py-0.5">
                            D = 0
                        </span>
                    ) : null}
                    {store.confirmedZeroAlpha.value ? (
                        <span class="font-mono tabular-nums text-[11px] border border-border bg-background text-foreground rounded px-1.5 py-0.5">
                            alpha = 0 (1D statics)
                        </span>
                    ) : null}
                    {store.confirmedFallbackGamma.value !== null ? (
                        <span class="font-mono tabular-nums text-[11px] border border-border bg-background text-foreground rounded px-1.5 py-0.5">
                            gamma = {store.confirmedFallbackGamma.value}
                        </span>
                    ) : null}
                    {store.lastLoadedPreset.value?.params.D_sign_convention === 'magnitude-only' &&
                    store.magnitudeSignConfirmed.value ? (
                        <span class="font-mono tabular-nums text-[11px] border border-border bg-background text-foreground rounded px-1.5 py-0.5">
                            D sign = {store.magnitudeSignChoice.value === 1 ? '+|D|' : '-|D|'}
                        </span>
                    ) : null}
                </div>
                <button
                    type="button"
                    onClick={() =>
                        store.confirmAssumptions({
                            assumeZeroDmi: false,
                            assumeZeroAlpha: false,
                            fallbackGammaMode: null,
                            magnitudeSign: null,
                        })
                    }
                    class={BTN_MICRO}
                >
                    <Bi en="Revoke Assumptions" zh="撤销假设确认" />
                </button>
            </div>
        );
    }

    return (
        <div
            role="region"
            aria-label="Zero-assumption promotion confirmation gate"
            class="border-2 border-foreground rounded bg-background p-3 space-y-2.5 min-w-0"
        >
            <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="flex items-center gap-2 flex-wrap min-w-0">
                    <StatusBadge
                        tier="fail"
                        prefix="CONFIRMATION GATE"
                        label={targetName}
                    />
                    <span class="text-xs font-semibold text-foreground">
                        <Bi
                            en="Explicit user confirmation required (zero silent defaults)"
                            zh="需显式确认未测或幅值参数（严禁静默默认补零）"
                        />
                    </span>
                </div>
            </div>

            {readiness.prompt ? (
                <div class="text-xs text-foreground leading-relaxed break-words">
                    <Bi text={readiness.prompt} />
                </div>
            ) : null}

            <div class="flex items-center gap-2 flex-wrap">
                {readiness.unconfirmedZeroFields.includes('D') ? (
                    <button
                        type="button"
                        onClick={() => store.confirmAssumptions({ assumeZeroDmi: true })}
                        class={BTN_PRIMARY}
                    >
                        <Bi en="Confirm Assume D = 0" zh="显式确认按 D = 0 计算" />
                    </button>
                ) : null}

                {readiness.unconfirmedZeroFields.includes('alpha') ? (
                    <button
                        type="button"
                        onClick={() => store.confirmAssumptions({ assumeZeroAlpha: true })}
                        class={BTN_PRIMARY}
                    >
                        <Bi
                            en="Confirm Assume alpha = 0 (1D Statics)"
                            zh="显式确认按 alpha = 0 计算一维静磁"
                        />
                    </button>
                ) : null}

                {readiness.requiresFallbackGammaConfirmation ? (
                    <>
                        <button
                            type="button"
                            onClick={() =>
                                store.confirmAssumptions({ fallbackGammaMode: 'mumax3' })
                            }
                            class={BTN_PRIMARY}
                        >
                            <Bi
                                en="Use MuMax3 GammaLL (1.7595e11)"
                                zh="选用 MuMax3 默认旋磁比 (1.7595e11)"
                            />
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                store.confirmAssumptions({ fallbackGammaMode: 'codata' })
                            }
                            class={BTN_SECONDARY}
                        >
                            <Bi
                                en="Use CODATA Free-Electron GammaLL"
                                zh="选用 CODATA 自由电子旋磁比"
                            />
                        </button>
                    </>
                ) : null}

                {readiness.requiresMagnitudeSignConfirmation ? (
                    <>
                        <button
                            type="button"
                            onClick={() => store.confirmAssumptions({ magnitudeSign: 1 })}
                            class={BTN_PRIMARY}
                        >
                            <Bi en="Confirm +|D| Sign" zh="确认选用 +|D| 正号" />
                        </button>
                        <button
                            type="button"
                            onClick={() => store.confirmAssumptions({ magnitudeSign: -1 })}
                            class={BTN_SECONDARY}
                        >
                            <Bi en="Confirm -|D| Sign" zh="确认选用 -|D| 负号" />
                        </button>
                    </>
                ) : null}
            </div>
        </div>
    );
}

// ---------------------------------------------------------------------------
// Two-Tier Visible Stale-Result Banner
// ---------------------------------------------------------------------------

export interface StaleResultBannerProps {
    readonly guard: StaleResultGuard<Record<string, unknown>>;
    readonly workspaceLabel: BilingualCopy;
    readonly ctaLabel: BilingualCopy;
    readonly onRecompute: () => void;
    readonly disabled?: boolean;
}

export function StaleResultBanner(props: StaleResultBannerProps): JSX.Element | null {
    if (!props.guard.isStale.value) {
        return null;
    }
    const changed = props.guard.changedKeys.value;

    return (
        <div
            role="status"
            class="border border-dashed border-foreground rounded bg-background p-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0"
        >
            <div class="space-y-0.5 min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                    <StatusBadge
                        tier="warn"
                        prefix="STALE OUTPUT"
                        label={props.workspaceLabel}
                    />
                    <span class="text-xs text-foreground">
                        <Bi
                            en="Inputs changed since last Tier-2 run. Previous plot/result remains pinned below until refreshed."
                            zh="自上次第二层计算后输入参数已变更；下方保留旧图供对比，点击右侧按钮刷新。"
                        />
                    </span>
                </div>
                <div class="font-mono text-[11px] text-text-muted break-words">
                    <Bi en="Changed keys: " zh="变更字段: " />
                    <span class="text-foreground font-semibold">{changed.join(', ')}</span>
                </div>
            </div>

            <button
                type="button"
                onClick={props.onRecompute}
                disabled={props.disabled}
                class={`${BTN_PRIMARY} shrink-0`}
            >
                <Bi text={props.ctaLabel} />
            </button>
        </div>
    );
}
