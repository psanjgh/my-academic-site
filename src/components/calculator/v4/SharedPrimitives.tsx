/**
 * Reusable Stage 3A Form, 3-Tier Tabular Readout, Disclosure, Stale-Guard &
 * Readiness-Gate Primitives for Prototype V4
 * (`src/components/calculator/v4/SharedPrimitives.tsx`).
 *
 * Strict compliance:
 * - Every button element sets explicit type="button".
 * - Monochromatic flat borders (1px border-border, 0.25rem rounded, flat elevation).
 * - Unified numeric + inline unit composite input control with `font-mono tabular-nums`,
 *   sign-flip pill in the top header row (preserving >= 110px+ inner `<input>` width),
 *   and non-clamping `ArrowUp`/`ArrowDown` keyboard stepping.
 * - 3-tier numerical typography on all KPI readouts:
 *   (1) small muted label (`text-xs text-text-muted`),
 *   (2) prominent high-contrast value (`text-base font-bold text-foreground font-mono tabular-nums`),
 *   (3) subtle right-adjacent unit suffix (`text-xs text-text-muted`).
 */

import type { ComponentChildren, JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    DESIGN_CONTRACT,
    SiPreviewText,
    UnitLabel,
    localeSignal,
    pickBilingual,
    type BilingualCopy,
    type CalculatorFieldKey,
    type CalculatorStore,
    type NumericFieldController,
    type SolverPromotionReadiness,
    type StaleResultGuard,
} from '../../../utils/calculator/index.ts';
import type { QuantityResult } from '../../../utils/micromag/types.ts';
import {
    FIELD_TO_EXPLORER_PROVENANCE_KEY,
    copyTextToClipboardSafe,
    formatQuantityForMode,
    getMonochromeBadgeClass,
    type MonochromeBadgeTone,
    type StudioDisclosureMode,
} from './types.ts';

const INTEGER_STEP_FIELDS: ReadonlySet<CalculatorFieldKey> = new Set<CalculatorFieldKey>([
    'Nx',
    'Ny',
    'Nz',
    'PBC_x',
    'PBC_y',
    'PBC_z',
    'topo_Nx',
    'topo_Ny',
    'm',
]);

const POSITIVE_INTEGER_FIELDS: ReadonlySet<CalculatorFieldKey> = new Set<CalculatorFieldKey>([
    'Nx',
    'Ny',
    'Nz',
    'topo_Nx',
    'topo_Ny',
]);

const NON_NEGATIVE_INTEGER_FIELDS: ReadonlySet<CalculatorFieldKey> = new Set<CalculatorFieldKey>([
    'PBC_x',
    'PBC_y',
    'PBC_z',
]);

function computeSteppedDraftText(
    rawText: string,
    dir: 1 | -1,
    fieldKey: CalculatorFieldKey,
    supportsSignFlip: boolean,
    shiftKey: boolean,
    altKey: boolean,
): string | null {
    const trimmed = rawText.trim();
    if (trimmed.length === 0) return null;
    const current = Number(trimmed);
    if (!Number.isFinite(current)) return null;

    if (INTEGER_STEP_FIELDS.has(fieldKey)) {
        const step = shiftKey ? 8 : 1;
        let next = Math.round(current) + dir * step;
        if (POSITIVE_INTEGER_FIELDS.has(fieldKey) && next < 1) {
            next = 1;
        } else if (NON_NEGATIVE_INTEGER_FIELDS.has(fieldKey) && next < 0) {
            next = 0;
        }
        return String(next);
    }

    const mult = shiftKey ? 10 : altKey ? 0.1 : 1;
    const absVal = Math.abs(current);
    const baseDelta =
        absVal === 0 ? 0.1 : Math.pow(10, Math.floor(Math.log10(absVal)) - 1);
    let delta = baseDelta * mult;
    let next = current + dir * delta;

    // For strictly positive physical quantities, step down smoothly without crossing <= 0
    if (!supportsSignFlip && next <= 0) {
        if (current <= 0) return null;
        delta = Math.pow(10, Math.floor(Math.log10(absVal)) - 2) * (altKey ? 0.1 : 1);
        next = current - delta;
        if (next <= 0) {
            next = current * 0.5;
        }
    }

    const clean = next === 0 ? 0 : Number(next.toPrecision(10));
    const cleanAbs = Math.abs(clean);
    const usedExponential = trimmed.includes('e') || trimmed.includes('E');
    if (clean === 0) return '0';
    if (usedExponential || cleanAbs >= 1e5 || cleanAbs < 1e-3) {
        return clean.toExponential(3).replace(/\.?0+e/, 'e');
    }
    return String(clean);
}

export function StatusBadge(props: {
    readonly tone: MonochromeBadgeTone;
    readonly prefix?: string;
    readonly label: BilingualCopy;
}): JSX.Element {
    return (
        <span class={getMonochromeBadgeClass(props.tone)}>
            {props.prefix ? <span>[{props.prefix}]</span> : null}
            <Bi text={props.label} />
        </span>
    );
}

export interface CollapsibleSectionProps {
    readonly title: BilingualCopy;
    readonly subtitle?: BilingualCopy;
    readonly badgeText?: string;
    readonly badgeTone?: MonochromeBadgeTone;
    readonly open: boolean;
    readonly onToggle: () => void;
    readonly children: ComponentChildren;
    readonly id?: string;
}

export function CollapsibleSection(props: CollapsibleSectionProps): JSX.Element {
    const { title, subtitle, badgeText, badgeTone = 'info', open, onToggle, children, id } = props;
    return (
        <section id={id} class="border border-border rounded bg-background min-w-0">
            <button
                type="button"
                aria-expanded={open}
                onClick={onToggle}
                class="w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 hover:border-accent transition-colors rounded focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent focus-visible:-outline-offset-2"
            >
                <div class="min-w-0 space-y-0.5">
                    <div class="flex items-center gap-2 flex-wrap">
                        <span class="text-sm font-bold text-foreground">
                            <Bi text={title} />
                        </span>
                        {badgeText ? (
                            <span class={getMonochromeBadgeClass(badgeTone)}>{badgeText}</span>
                        ) : null}
                    </div>
                    {subtitle ? (
                        <div class="text-xs text-text-muted leading-snug">
                            <Bi text={subtitle} />
                        </div>
                    ) : null}
                </div>
                <span class="shrink-0 font-mono tabular-nums text-xs font-semibold px-2 py-0.5 rounded border border-border bg-surface text-foreground">
                    {open ? (
                        <Bi en="Hide [-]" zh="收起 [-]" />
                    ) : (
                        <Bi en="Expand [+]" zh="展开 [+]" />
                    )}
                </span>
            </button>
            {open ? (
                <div class="px-3.5 pb-3.5 pt-3 border-t border-border space-y-3.5 min-w-0">
                    {children}
                </div>
            ) : null}
        </section>
    );
}

export interface FieldInputCardProps {
    readonly store: CalculatorStore;
    readonly fieldKey: CalculatorFieldKey;
    readonly hint?: BilingualCopy;
    readonly compact?: boolean;
    readonly disclosureMode?: StudioDisclosureMode;
}

export function FieldInputCard(props: FieldInputCardProps): JSX.Element {
    const { store, fieldKey, hint, compact, disclosureMode = 'basic' } = props;
    const field: NumericFieldController = store.fields[fieldKey];
    const [copiedSi, setCopiedSi] = useState(false);

    const isAdvanced = disclosureMode === 'advanced';
    const displayText = field.displayText.value;
    const displayUnit = field.displayUnit.value;
    const inputAttrs = field.inputAttributes.value;
    const validationErr = field.validationError.value;
    const siPreview = field.siPreview.value;
    const locale = localeSignal.value;

    const explorerKey = FIELD_TO_EXPLORER_PROVENANCE_KEY[fieldKey];
    const isCarriedOver =
        explorerKey !== undefined && store.carriedOverFields.value.includes(explorerKey);
    const isUnmeasured = field.siValue.value === null && validationErr === null;
    const prov =
        explorerKey !== undefined ? store.parameterProvenance.value[explorerKey] : undefined;

    const snapDiff = store.activeSnapshotComparison.value?.inputDeltas[fieldKey];
    const hasInputDelta =
        snapDiff !== undefined &&
        snapDiff.comparable &&
        snapDiff.direction !== 'unchanged' &&
        snapDiff.direction !== 'na';

    const cardBorderClass =
        validationErr !== null
            ? 'border-2 border-solid border-accent'
            : isCarriedOver
              ? 'border-2 border-dashed border-accent'
              : 'border border-border';

    const compositeBorderClass =
        validationErr !== null
            ? 'border-accent'
            : 'border-border focus-within:border-accent';

    const handleCopySi = async (): Promise<void> => {
        if (!siPreview) return;
        const ok = await copyTextToClipboardSafe(siPreview.copyText);
        if (ok) {
            setCopiedSi(true);
            setTimeout(() => setCopiedSi(false), 1400);
        }
    };

    const handleInputKeyDown = (e: KeyboardEvent): void => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        if (validationErr !== null) return;
        const dir: 1 | -1 = e.key === 'ArrowUp' ? 1 : -1;
        const stepped = computeSteppedDraftText(
            displayText,
            dir,
            fieldKey,
            inputAttrs.supportsSignFlip,
            e.shiftKey,
            e.altKey,
        );
        if (stepped !== null) {
            e.preventDefault();
            field.onInput(stepped);
        }
    };

    const inputId = `v4-field-${fieldKey}`;
    const supportedUnits = field.spec.supportedUnits.filter((u) => u.length > 0);
    const canClear =
        field.siValue.value !== null &&
        (fieldKey === 'K_s' ||
            fieldKey === 'D_s' ||
            fieldKey === 'D_ind' ||
            fieldKey === 'D_bulk' ||
            fieldKey === 'alpha' ||
            fieldKey === 'g_factor');

    return (
        <div
            class={`rounded bg-background min-w-0 ${cardBorderClass} ${
                compact ? 'px-2 py-1.5 space-y-1' : 'p-2.5 space-y-1.5'
            }`}
        >
            {/* Tier 1: Small Muted Label + Compact Symbol + Provenance Badges + Sign Toggle */}
            <div class="flex items-center justify-between gap-1.5 flex-wrap min-w-0">
                <label htmlFor={inputId} class="text-xs leading-tight min-w-0">
                    <span class="font-mono font-bold text-foreground mr-1.5">
                        {field.spec.symbolAscii}
                    </span>
                    <span class="text-text-muted">
                        <Bi text={field.spec.label} />
                    </span>
                </label>

                <div class="flex items-center gap-1 flex-wrap shrink-0">
                    {isCarriedOver ? (
                        <span
                            class="font-mono tabular-nums text-[11px] leading-4 font-semibold px-1.5 py-0 rounded border border-dashed border-accent text-accent"
                            title={
                                locale === 'zh-CN'
                                    ? '该值保留自上一状态（当前局部预设未测量此项）'
                                    : 'Retained from prior form state (unmeasured in overlaid partial preset)'
                            }
                        >
                            <Bi en="[CARRIED]" zh="[沿用]" />
                        </span>
                    ) : null}

                    {isUnmeasured ? (
                        <span
                            class="font-mono text-[11px] leading-4 font-medium px-1.5 py-0 rounded border border-dotted border-border text-text-muted"
                            title={
                                locale === 'zh-CN'
                                    ? '当前文献预设未测定该参数（保持严格 null）'
                                    : 'Unmeasured parameter (strictly null)'
                            }
                        >
                            <Bi en="[NULL]" zh="[未测]" />
                        </span>
                    ) : null}

                    {isAdvanced && prov && !isCarriedOver && prov.source !== 'unmeasured' ? (
                        <span class="font-mono text-[10px] leading-4 px-1.5 py-0 rounded border border-border text-text-muted">
                            {prov.source}
                        </span>
                    ) : null}

                    {hasInputDelta && snapDiff ? (
                        <span class="font-mono tabular-nums text-[10px] leading-4 px-1.5 py-0 rounded border border-foreground text-foreground">
                            {snapDiff.direction === 'up' ? '+' : ''}
                            {snapDiff.percentDelta !== null
                                ? `${snapDiff.percentDelta.toFixed(1)}%`
                                : snapDiff.absDelta !== null
                                  ? `d=${snapDiff.absDelta.toExponential(2)}`
                                  : 'delta'}
                        </span>
                    ) : null}

                    {inputAttrs.supportsSignFlip ? (
                        <button
                            type="button"
                            onClick={() => field.flipSign()}
                            class="font-mono tabular-nums text-[11px] leading-4 font-bold px-1.5 py-0 rounded border border-border bg-surface text-foreground hover:bg-background hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                            aria-label={
                                locale === 'zh-CN'
                                    ? `翻转 ${field.spec.symbolAscii} 正负号`
                                    : `Flip +/- sign for ${field.spec.symbolAscii}`
                            }
                            title={
                                locale === 'zh-CN'
                                    ? '点击翻转正负号 (+/-)'
                                    : 'Toggle +/- sign'
                            }
                        >
                            +/-
                        </button>
                    ) : null}
                </div>
            </div>

            {/* Unified Numeric + Inline Unit Composite Control (>= 110px+ inner <input> width everywhere) */}
            <div
                class={`flex items-stretch min-w-0 rounded border ${compositeBorderClass} bg-background overflow-hidden`}
            >
                <input
                    id={inputId}
                    type="text"
                    value={displayText}
                    inputMode={inputAttrs.inputMode}
                    autoComplete={inputAttrs.autoComplete}
                    spellcheck={inputAttrs.spellCheck}
                    placeholder={
                        locale === 'zh-CN' ? '未测定 (null)' : 'Unmeasured (null)'
                    }
                    aria-invalid={validationErr !== null}
                    onFocus={() => field.onFocus()}
                    onKeyDown={handleInputKeyDown}
                    onInput={(e) => field.onInput((e.currentTarget as HTMLInputElement).value)}
                    onBlur={() => field.onBlur()}
                    class="min-w-[6.75rem] w-full flex-1 font-mono tabular-nums text-sm font-semibold px-2 py-1 bg-background text-foreground border-0 focus:outline-none focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent focus-visible:-outline-offset-2"
                />

                {supportedUnits.length > 1 ? (
                    <select
                        value={displayUnit}
                        aria-label={`${field.spec.symbolAscii} unit`}
                        onChange={(e) => {
                            const nextU = (e.currentTarget as HTMLSelectElement).value;
                            const defaultU =
                                store.unitSystem.value === 'engineering'
                                    ? field.spec.engineeringUnit
                                    : field.spec.siUnit;
                            field.setUnitOverride(nextU === defaultU ? null : nextU);
                        }}
                        class="shrink-0 max-w-[5.75rem] font-mono text-xs px-1.5 py-1 border-l border-border bg-surface text-foreground hover:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent focus-visible:-outline-offset-2"
                    >
                        {supportedUnits.map((u) => (
                            <option key={u} value={u}>
                                {u}
                            </option>
                        ))}
                    </select>
                ) : displayUnit ? (
                    <span class="shrink-0 inline-flex items-center font-mono text-xs px-1.5 py-1 border-l border-border bg-surface text-foreground">
                        <UnitLabel unit={displayUnit} />
                    </span>
                ) : null}
            </div>

            {/* Mandatory Safety Exception: Invalid numeric draft surfaces immediately with [ERR] in Basic & Advanced */}
            {validationErr !== null ? (
                <div
                    role="alert"
                    class="text-xs font-medium text-accent border-l-2 border-accent pl-2 leading-snug"
                >
                    <span class="font-mono font-bold mr-1">[ERR]</span>
                    <Bi text={validationErr.message} />
                </div>
            ) : null}

            {/* Level-1 / Advanced SI Preview, Copy SI, Clear & Hint */}
            {isAdvanced ? (
                <div class="space-y-1 pt-0.5">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        {siPreview !== null ? (
                            <div class="flex items-center gap-1.5 text-xs font-mono tabular-nums text-text-muted min-w-0">
                                <SiPreviewText preview={siPreview} />
                                <button
                                    type="button"
                                    onClick={() => void handleCopySi()}
                                    class="px-1.5 py-0.5 text-[10px] font-sans font-medium rounded border border-border text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                    title={
                                        locale === 'zh-CN'
                                            ? `复制纯 SI 数值 (${siPreview.copyText})`
                                            : `Copy SI scalar (${siPreview.copyText})`
                                    }
                                >
                                    {copiedSi ? (
                                        <Bi en="Copied" zh="已复制" />
                                    ) : (
                                        <Bi en="Copy SI" zh="复制 SI" />
                                    )}
                                </button>
                            </div>
                        ) : (
                            <span class="text-[11px] font-mono text-text-muted">
                                <Bi en="SI: null (unset)" zh="SI: null（未设定）" />
                            </span>
                        )}

                        {canClear ? (
                            <button
                                type="button"
                                onClick={() => field.setSiValue(null)}
                                class="text-[11px] font-mono text-text-muted underline hover:text-accent focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                            >
                                <Bi en="Clear" zh="置空" />
                            </button>
                        ) : null}
                    </div>

                    {hint ? (
                        <div class="text-[11px] text-text-muted leading-snug">
                            <Bi text={hint} />
                        </div>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}

export interface QuantityReadoutCardProps {
    readonly store: CalculatorStore;
    readonly symbol: string;
    readonly label: BilingualCopy;
    readonly quantity: QuantityResult | null | undefined;
    readonly engineeringUnit: string;
    readonly siUnit: string;
    readonly snapshotKey?: string;
    readonly formulaNote?: string;
    readonly disclosureMode?: StudioDisclosureMode;
}

export function QuantityReadoutCard(props: QuantityReadoutCardProps): JSX.Element {
    const isAdvanced = props.disclosureMode === 'advanced';
    const unitMode = props.store.unitSystem.value;
    const fmt = formatQuantityForMode(
        props.quantity,
        unitMode,
        props.engineeringUnit,
        props.siUnit,
    );

    const delta =
        props.snapshotKey !== undefined
            ? props.store.activeSnapshotComparison.value?.outputDeltas[props.snapshotKey]
            : undefined;
    const activeSlot = props.store.snapshots.activeComparisonSlot.value;

    return (
        <div
            class="border border-border rounded bg-background px-2.5 py-1.5 min-w-0 flex flex-col justify-between gap-0.5"
            title={props.formulaNote ? `${props.symbol} = ${props.formulaNote}` : props.symbol}
        >
            {/* Tier 1: Small Muted Label + Symbol */}
            <div class="flex items-baseline justify-between gap-1.5 min-w-0">
                <span class="text-xs text-text-muted leading-tight">
                    <Bi text={props.label} />
                </span>
                <span class="shrink-0 font-mono text-xs font-semibold text-text-muted">
                    {props.symbol}
                </span>
            </div>

            {/* Tier 2 & Tier 3: Prominent Tabular Value + Subtle Right-Adjacent Unit Suffix */}
            <div class="flex items-baseline gap-1.5 flex-wrap">
                <span
                    class={`font-mono tabular-nums text-base font-bold leading-tight ${
                        fmt.isOk ? 'text-foreground' : 'text-text-muted'
                    }`}
                >
                    {fmt.primaryValue}
                </span>
                {fmt.primaryUnit ? (
                    <span class="font-mono text-xs text-text-muted">
                        <UnitLabel unit={fmt.primaryUnit} />
                    </span>
                ) : null}
            </div>

            {isAdvanced && props.formulaNote ? (
                <div class="font-mono text-[11px] text-text-muted break-words">
                    {props.formulaNote}
                </div>
            ) : null}

            {isAdvanced && fmt.secondarySiText ? (
                <div class="font-mono tabular-nums text-[11px] text-text-muted">
                    {fmt.secondarySiText}
                </div>
            ) : null}

            {!fmt.isOk && fmt.fallbackReason ? (
                <div class="text-xs text-text-muted leading-tight">{fmt.fallbackReason}</div>
            ) : null}

            {activeSlot !== null && delta !== undefined && delta.comparable ? (
                <div class="pt-1 border-t border-dotted border-border font-mono tabular-nums text-xs text-foreground flex items-center justify-between gap-1">
                    <span class="text-text-muted">
                        <Bi en={`vs ${activeSlot}:`} zh={`对比 ${activeSlot}:`} />
                    </span>
                    <span class="font-semibold">
                        {delta.direction === 'unchanged'
                            ? '0.00%'
                            : delta.percentDelta !== null
                              ? `${delta.direction === 'up' ? '+' : ''}${delta.percentDelta.toFixed(2)}%`
                              : delta.absDelta !== null
                                ? `${delta.direction === 'up' ? '+' : ''}${delta.absDelta.toExponential(2)}`
                                : 'N/A'}
                    </span>
                </div>
            ) : null}
        </div>
    );
}

export function StaleResultBanner(props: {
    readonly guard: StaleResultGuard<Record<string, unknown>>;
    readonly targetName: BilingualCopy;
    readonly ctaLabel: BilingualCopy;
    readonly onRecommit: () => void;
    readonly disabled?: boolean;
}): JSX.Element | null {
    const isStale = props.guard.isStale.value;
    const changed = props.guard.changedKeys.value;
    if (!isStale || changed.length === 0) {
        return null;
    }

    return (
        <div
            role="status"
            class="border-2 border-dashed border-accent rounded bg-background p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
            <div class="space-y-1 min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                    <span class="font-mono text-xs font-bold text-accent">
                        <Bi en="[STALE OUTPUT]" zh="[结果待更新]" />
                    </span>
                    <strong class="text-xs font-bold text-foreground">
                        <Bi text={props.targetName} />
                    </strong>
                </div>
                <div class="text-xs text-foreground leading-relaxed">
                    <Bi
                        en={`Inputs changed since last Tier-2 calculation (${changed.join(', ')}). Previous results remain pinned below until you re-run.`}
                        zh={`自上次第二层计算后以下参数已变更（${changed.join(', ')}）。下方保留旧图表以供对比，点击按钮更新计算。`}
                    />
                </div>
            </div>
            <div class="shrink-0">
                <button
                    type="button"
                    disabled={props.disabled}
                    onClick={props.onRecommit}
                    class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs disabled:opacity-50`}
                >
                    <Bi text={props.ctaLabel} />
                </button>
            </div>
        </div>
    );
}

export function ReadinessGateCard(props: {
    readonly store: CalculatorStore;
    readonly title: BilingualCopy;
    readonly readiness: SolverPromotionReadiness;
    readonly compact?: boolean;
}): JSX.Element {
    const { store, title, readiness, compact } = props;
    const locale = localeSignal.value;

    return (
        <div
            role={readiness.ready ? undefined : 'alert'}
            class={`rounded bg-background ${
                readiness.ready
                    ? 'border border-border'
                    : 'border-2 border-dashed border-accent'
            } ${compact ? 'p-2.5' : 'p-3.5'} space-y-2`}
        >
            <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="flex items-center gap-2 flex-wrap">
                    <span class={getMonochromeBadgeClass(readiness.ready ? 'pass' : 'warn')}>
                        {readiness.ready ? (
                            <Bi en="[READY]" zh="[就绪]" />
                        ) : (
                            <Bi en="[ACTION REQUIRED]" zh="[需确认假设]" />
                        )}
                    </span>
                    <h3 class="text-sm font-bold m-0 text-foreground">
                        <Bi text={title} />
                    </h3>
                </div>
                {store.confirmedZeroDmi.value ||
                store.confirmedZeroAlpha.value ||
                store.confirmedFallbackGamma.value !== null ? (
                    <span class="font-mono text-xs text-text-muted">
                        <Bi en="Explicit assumptions active" zh="已启用显式确认假设" />
                    </span>
                ) : null}
            </div>

            {!readiness.ready && readiness.prompt ? (
                <div class="text-xs text-foreground leading-relaxed">
                    {pickBilingual(readiness.prompt, locale)}
                </div>
            ) : (
                <div class="text-xs text-text-muted">
                    <Bi
                        en="All required parameters and zero-assumption provenance checks are satisfied."
                        zh="全部必填物理参数与零隐式假设溯源门控均已通过。"
                    />
                </div>
            )}

            {!readiness.ready ? (
                <div class="flex items-center gap-2 flex-wrap pt-0.5">
                    {readiness.unconfirmedZeroFields.includes('D') ? (
                        <button
                            type="button"
                            onClick={() => store.confirmAssumptions({ assumeZeroDmi: true })}
                            class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs`}
                        >
                            <Bi
                                en="Confirm Assume D = 0 (Achiral)"
                                zh="显式确认按无手性 D = 0 处理"
                            />
                        </button>
                    ) : null}

                    {readiness.unconfirmedZeroFields.includes('alpha') ? (
                        <button
                            type="button"
                            onClick={() => store.confirmAssumptions({ assumeZeroAlpha: true })}
                            class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs`}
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
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                            >
                                <Bi
                                    en="Fallback: MuMax3 GammaLL (1.7595e11)"
                                    zh="旋磁比回退：MuMax3 默认值 (1.7595e11)"
                                />
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    store.confirmAssumptions({ fallbackGammaMode: 'codata' })
                                }
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                            >
                                <Bi
                                    en="Fallback: CODATA Free-Electron GammaLL"
                                    zh="旋磁比回退：CODATA 自由电子值"
                                />
                            </button>
                        </>
                    ) : null}

                    {readiness.requiresMagnitudeSignConfirmation ? (
                        <>
                            <button
                                type="button"
                                onClick={() => store.confirmAssumptions({ magnitudeSign: 1 })}
                                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs`}
                            >
                                <Bi
                                    en="Confirm +|D| Stacking Sign"
                                    zh="显式确认 +|D| 手性符号"
                                />
                            </button>
                            <button
                                type="button"
                                onClick={() => store.confirmAssumptions({ magnitudeSign: -1 })}
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                            >
                                <Bi
                                    en="Confirm -|D| Stacking Sign"
                                    zh="显式确认 -|D| 手性符号"
                                />
                            </button>
                        </>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}
