import type { ComponentChildren, JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    DESIGN_CONTRACT,
    SiPreviewText,
    UnitLabel,
    convertFromSi,
    formatDisplayNumber,
    localeSignal,
    type BilingualCopy,
    type CalculatorFieldKey,
    type CalculatorStore,
    type NumericFieldController,
    type StaleResultGuard,
} from '../../../utils/calculator/index.ts';
import type {
    ParameterProvenance,
    PartialPresetFieldKey,
} from '../../../utils/micromag/materialsExplorer.ts';
import type { QuantityResult, ResolutionGrade } from '../../../utils/micromag/types.ts';

export type NotebookSectionId = 'sec1' | 'sec2' | 'sec3' | 'sec4' | 'sec5' | 'sec6';

export type NotebookDisclosureMode = 'basic' | 'advanced';

export type MonochromeBadgeTone = 'neutral' | 'active' | 'pass' | 'warn' | 'fail';

const FIELD_TO_EXPLORER_MAP: Readonly<Partial<Record<CalculatorFieldKey, PartialPresetFieldKey>>> =
    Object.freeze({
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

export function gradeToBadgeTone(grade: ResolutionGrade): MonochromeBadgeTone {
    switch (grade) {
        case 'pass':
            return 'pass';
        case 'warn':
            return 'warn';
        case 'fail':
        case 'invalid':
            return 'fail';
    }
}

export function formatScalarValue(val: number | null | undefined, digits: number = 6): string {
    if (val === null || val === undefined || !Number.isFinite(val)) {
        return 'N/A';
    }
    const clean = val === 0 ? 0 : val;
    if (clean === 0) {
        return '0';
    }
    const abs = Math.abs(clean);
    if (abs >= 1e5 || abs < 1e-3) {
        return Number(clean.toPrecision(digits)).toExponential();
    }
    return Number(clean.toPrecision(digits)).toString();
}

export function formatQuantityDisplay(
    q: QuantityResult | null | undefined,
    options?: {
        readonly siUnit?: string;
        readonly engUnit?: string;
        readonly preferEngineering?: boolean;
        readonly digits?: number;
    },
): {
    readonly primaryText: string;
    readonly primaryUnit: string;
    readonly secondarySiText: string | null;
    readonly copyValue: string | null;
    readonly isOk: boolean;
    readonly statusText: string;
} {
    if (!q || q.status !== 'ok' || q.value === null || !Number.isFinite(q.value)) {
        const statusLabel = q?.status === 'invalid' ? 'INVALID' : 'N/A';
        const reasonSuffix = q?.reason ? ` (${q.reason})` : '';
        return {
            primaryText: `${statusLabel}${reasonSuffix}`,
            primaryUnit: '',
            secondarySiText: null,
            copyValue: null,
            isOk: false,
            statusText: statusLabel,
        };
    }

    const digits = options?.digits ?? 6;
    const siUnit = options?.siUnit ?? '';
    const engUnit = options?.engUnit ?? siUnit;
    const useEng = options?.preferEngineering !== false && engUnit !== siUnit && engUnit.length > 0;

    if (useEng) {
        const converted = convertFromSi(q.value, engUnit);
        if (converted !== null && Number.isFinite(converted)) {
            const engStr = formatScalarValue(converted, digits);
            const siStr = formatScalarValue(q.value, digits);
            return {
                primaryText: engStr,
                primaryUnit: engUnit,
                secondarySiText: siUnit ? `= ${siStr} ${siUnit}` : `= ${siStr}`,
                copyValue: formatDisplayNumber(q.value),
                isOk: true,
                statusText: 'OK',
            };
        }
    }

    const siStr = formatScalarValue(q.value, digits);
    return {
        primaryText: siStr,
        primaryUnit: siUnit,
        secondarySiText: null,
        copyValue: formatDisplayNumber(q.value),
        isOk: true,
        statusText: 'OK',
    };
}

export async function copyTextSafe(text: string): Promise<boolean> {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            return false;
        }
    }
    return false;
}

/**
 * Smart decade-aware ArrowUp / ArrowDown calculation-sheet stepping.
 * Never clamps out-of-range user-typed drafts and never overwrites invalid or empty inputs.
 */
function computeSmartNumericStep(
    rawText: string,
    direction: 1 | -1,
    options: {
        readonly isIntegerField: boolean;
        readonly allowNegative: boolean;
        readonly allowZero: boolean;
        readonly shiftKey: boolean;
        readonly altKey: boolean;
    },
): string | null {
    const trimmed = rawText.trim();
    if (trimmed.length === 0) {
        return null;
    }
    const current = Number(trimmed);
    if (!Number.isFinite(current)) {
        return null;
    }

    if (options.isIntegerField) {
        const step = options.shiftKey ? 10 : 1;
        const nextInt = Math.round(current) + direction * step;
        if (!options.allowNegative) {
            const minAllowed = options.allowZero ? 0 : 1;
            if (nextInt < minAllowed) {
                return current >= minAllowed ? String(minAllowed) : null;
            }
        }
        return String(nextInt);
    }

    const modifierScale = options.shiftKey ? 10 : options.altKey ? 0.1 : 1;
    let delta: number;
    if (current === 0) {
        delta = 0.1 * modifierScale;
    } else {
        const exp = Math.floor(Math.log10(Math.abs(current)));
        delta = 10 ** (exp - 1) * modifierScale;
    }

    let next = current + direction * delta;
    if (!options.allowNegative && current > 0 && next <= 0) {
        if (options.allowZero && next === 0) {
            return '0';
        }
        // Step down into the next finer decade rather than crossing <= 0 on positive-only quantities
        const finerExp = Math.floor(Math.log10(Math.abs(current))) - 2;
        const finerNext = current - 10 ** finerExp;
        if (finerNext <= 0) {
            return null;
        }
        next = finerNext;
    } else if (!options.allowNegative && current === 0 && direction < 0) {
        return null;
    }

    const cleanNext = Number(next.toPrecision(10));
    if (!Number.isFinite(cleanNext)) {
        return null;
    }
    return formatDisplayNumber(cleanNext);
}

/**
 * Monochrome flat status badge differentiated strictly by border thickness/style
 * and text prefix (zero drop shadows, zero opacity reductions, WCAG AA >= 4.5:1).
 */
export function StatusBadge(props: {
    readonly tone?: MonochromeBadgeTone;
    readonly prefix?: string;
    readonly en?: string;
    readonly zh?: string;
    readonly text?: BilingualCopy;
    readonly monoText?: string;
}): JSX.Element {
    const tone = props.tone ?? 'neutral';
    let toneClass = 'border border-border text-text-muted bg-background';
    if (tone === 'active') {
        toneClass = 'border border-accent text-accent font-semibold bg-background';
    } else if (tone === 'pass') {
        toneClass = 'border border-foreground text-foreground font-semibold bg-background';
    } else if (tone === 'warn') {
        toneClass = 'border border-dashed border-foreground text-foreground font-medium bg-background';
    } else if (tone === 'fail') {
        toneClass = 'border-2 border-foreground text-foreground font-bold bg-background';
    }

    return (
        <span
            class={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono tabular-nums text-xs leading-tight min-w-0 max-w-full overflow-hidden ${toneClass}`}
        >
            {props.prefix && <span class="shrink-0">[{props.prefix}]</span>}
            {props.monoText && <span class="min-w-0 break-words">{props.monoText}</span>}
            {props.text ? (
                <span class="min-w-0 break-words">
                    <Bi text={props.text} />
                </span>
            ) : props.en !== undefined || props.zh !== undefined ? (
                <span class="min-w-0 break-words">
                    <Bi en={props.en ?? ''} zh={props.zh ?? ''} />
                </span>
            ) : null}
        </span>
    );
}

/**
 * Numbered, collapsible vertical notebook sheet section container.
 * Stacks title above status badge + collapse button on narrow mobile screens so
 * 390px viewports never overflow horizontally or truncate section titles.
 */
export function NotebookSectionCard(props: {
    readonly id: string;
    readonly sectionNumber: string;
    readonly titleEn: string;
    readonly titleZh: string;
    readonly subtitleEn?: string;
    readonly subtitleZh?: string;
    readonly collapsedSummary?: ComponentChildren;
    readonly isOpen: boolean;
    readonly onToggle: () => void;
    readonly statusBadge?: ComponentChildren;
    readonly children: ComponentChildren;
}): JSX.Element {
    return (
        <section
            id={props.id}
            aria-labelledby={`${props.id}-heading`}
            class="border border-border rounded bg-background scroll-mt-20 min-w-0 max-w-full"
        >
            <div
                class={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 px-2.5 py-1.5 min-w-0 ${
                    props.isOpen ? 'border-b border-border' : ''
                }`}
            >
                <button
                    type="button"
                    aria-expanded={props.isOpen}
                    aria-controls={`${props.id}-body`}
                    onClick={props.onToggle}
                    class="w-full sm:w-auto sm:flex-1 min-w-0 text-left flex items-start gap-2 group cursor-pointer bg-transparent border-0 p-0 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent rounded"
                >
                    <span class="font-mono tabular-nums text-xs font-bold px-1.5 py-0.5 border border-border rounded shrink-0 mt-0.5 group-hover:border-accent group-hover:text-accent">
                        §{props.sectionNumber}
                    </span>
                    <span class="min-w-0 flex-1">
                        <span
                            id={`${props.id}-heading`}
                            class="block text-sm font-bold leading-snug group-hover:text-accent break-words"
                        >
                            <Bi en={props.titleEn} zh={props.titleZh} />
                        </span>
                        {!props.isOpen && props.collapsedSummary !== undefined ? (
                            <span class="block font-mono tabular-nums text-xs text-text-muted mt-0.5 break-words">
                                {props.collapsedSummary}
                            </span>
                        ) : props.subtitleEn || props.subtitleZh ? (
                            <span class="block text-xs text-text-muted mt-0.5 break-words">
                                <Bi en={props.subtitleEn ?? ''} zh={props.subtitleZh ?? ''} />
                            </span>
                        ) : null}
                    </span>
                </button>
                <div class="flex items-center justify-between sm:justify-end gap-1.5 flex-wrap min-w-0 max-w-full sm:max-w-[46%]">
                    <div class="min-w-0 max-w-full flex items-center">{props.statusBadge}</div>
                    <button
                        type="button"
                        aria-expanded={props.isOpen}
                        aria-controls={`${props.id}-body`}
                        onClick={props.onToggle}
                        class="font-mono text-xs border border-border rounded px-2 py-0.5 text-foreground hover:border-accent hover:text-accent cursor-pointer bg-background shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                        {props.isOpen ? (
                            <Bi en="Collapse [-]" zh="折叠 [-]" />
                        ) : (
                            <Bi en="Expand [+]" zh="展开 [+]" />
                        )}
                    </button>
                </div>
            </div>
            {props.isOpen && (
                <div id={`${props.id}-body`} class="p-2 space-y-2 min-w-0">
                    {props.children}
                </div>
            )}
        </section>
    );
}

/**
 * Clean bordered notebook cell with `In [x.y]` / `Out [x.y]` margin marker.
 * Supports optional collapsibility for Level-1 and Level-2 on-demand subsections.
 */
export function NotebookCell(props: {
    readonly id?: string;
    readonly cellTag: string;
    readonly titleEn: string;
    readonly titleZh: string;
    readonly equationAscii?: string;
    readonly headerExtra?: ComponentChildren;
    readonly collapsible?: boolean;
    readonly isOpen?: boolean;
    readonly onToggle?: () => void;
    readonly collapsedSummary?: ComponentChildren;
    readonly children: ComponentChildren;
}): JSX.Element {
    const isCollapsible = props.collapsible === true && props.onToggle !== undefined;
    const expanded = isCollapsible ? props.isOpen === true : true;

    return (
        <div
            id={props.id}
            class="border border-border rounded bg-background overflow-hidden scroll-mt-20 min-w-0 max-w-full"
        >
            <div
                class={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 px-2.5 py-1 min-w-0 ${
                    expanded ? 'border-b border-border' : ''
                }`}
            >
                {isCollapsible ? (
                    <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={props.onToggle}
                        class="w-full sm:w-auto sm:flex-1 min-w-0 text-left flex flex-wrap items-center gap-1.5 group cursor-pointer bg-transparent border-0 p-0 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent rounded"
                    >
                        <span class="font-mono tabular-nums text-xs font-semibold text-accent shrink-0">
                            [{props.cellTag}]
                        </span>
                        <span class="text-xs sm:text-sm font-bold group-hover:text-accent break-words">
                            <Bi en={props.titleEn} zh={props.titleZh} />
                        </span>
                        {!expanded && props.collapsedSummary !== undefined && (
                            <span class="font-mono tabular-nums text-xs text-text-muted break-words">
                                {props.collapsedSummary}
                            </span>
                        )}
                        {expanded && props.equationAscii && (
                            <code class="text-[11px] text-text-muted border border-border rounded px-1.5 py-0.5 break-words max-w-full">
                                {props.equationAscii}
                            </code>
                        )}
                    </button>
                ) : (
                    <div class="flex items-center gap-1.5 flex-wrap min-w-0 sm:flex-1">
                        <span class="font-mono tabular-nums text-xs font-semibold text-accent shrink-0">
                            [{props.cellTag}]
                        </span>
                        <h3 class="text-xs sm:text-sm font-bold m-0 break-words">
                            <Bi en={props.titleEn} zh={props.titleZh} />
                        </h3>
                        {props.equationAscii && (
                            <code class="text-[11px] text-text-muted border border-border rounded px-1.5 py-0.5 break-words max-w-full">
                                {props.equationAscii}
                            </code>
                        )}
                    </div>
                )}

                {(props.headerExtra !== undefined || isCollapsible) && (
                    <div class="flex items-center gap-1.5 flex-wrap min-w-0 max-w-full">
                        {props.headerExtra}
                        {isCollapsible && (
                            <button
                                type="button"
                                aria-expanded={expanded}
                                onClick={props.onToggle}
                                class="font-mono text-xs border border-border rounded px-2 py-0.5 text-foreground hover:border-accent hover:text-accent cursor-pointer bg-background shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                            >
                                {expanded ? (
                                    <Bi en="Hide [-]" zh="收起 [-]" />
                                ) : (
                                    <Bi en="Open [+]" zh="展开 [+]" />
                                )}
                            </button>
                        )}
                    </div>
                )}
            </div>
            {expanded && <div class="p-2 space-y-2 min-w-0">{props.children}</div>}
        </div>
    );
}

/**
 * 3-Tier Numerical KPI Tile enforcing:
 * (1) small muted label (`text-xs text-text-muted` on `bg-background`),
 * (2) prominent high-contrast `font-mono tabular-nums` value (`text-base sm:text-lg font-bold text-foreground`),
 * (3) subtle right-adjacent unit suffix (`text-xs text-text-muted`).
 */
export function NotebookKpiTile(props: {
    readonly symbol: string;
    readonly labelEn: string;
    readonly labelZh: string;
    readonly quantity: QuantityResult | null | undefined;
    readonly siUnit?: string;
    readonly engUnit?: string;
    readonly preferEngineering?: boolean;
    readonly digits?: number;
    readonly footnote?: ComponentChildren;
    readonly showFootnote?: boolean;
}): JSX.Element {
    const fmt = formatQuantityDisplay(props.quantity, {
        ...(props.siUnit !== undefined ? { siUnit: props.siUnit } : {}),
        ...(props.engUnit !== undefined ? { engUnit: props.engUnit } : {}),
        ...(props.preferEngineering !== undefined
            ? { preferEngineering: props.preferEngineering }
            : {}),
        digits: props.digits ?? 4,
    });

    const renderFootnote =
        props.showFootnote !== false &&
        (props.footnote !== undefined || fmt.secondarySiText !== null);

    return (
        <div class="border border-border rounded px-2.5 py-1.5 bg-background flex flex-col justify-between gap-0.5 min-w-0">
            <div class="flex items-center justify-between gap-1.5 flex-wrap">
                <span class="text-xs text-text-muted break-words">
                    <Bi en={props.labelEn} zh={props.labelZh} />
                </span>
                <code class="font-mono text-xs font-semibold text-accent shrink-0">
                    {props.symbol}
                </code>
            </div>

            <div class="flex items-baseline gap-1.5 flex-wrap">
                <span
                    class={`font-mono tabular-nums leading-tight ${
                        fmt.isOk
                            ? 'text-base font-bold text-foreground'
                            : 'text-sm font-semibold text-text-muted'
                    }`}
                >
                    {fmt.primaryText}
                </span>
                {fmt.primaryUnit && (
                    <span class="text-xs text-text-muted font-mono">
                        <UnitLabel unit={fmt.primaryUnit} />
                    </span>
                )}
            </div>

            {renderFootnote && (
                <div class="text-[11px] font-mono tabular-nums text-text-muted border-t border-border pt-1 break-words">
                    {props.footnote !== undefined ? props.footnote : fmt.secondarySiText}
                </div>
            )}
        </div>
    );
}

const ZERO_ALLOWED_UNSIGNED_FIELDS: ReadonlySet<CalculatorFieldKey> = new Set([
    'alpha',
    'theta_B_deg',
    'Delta_B0',
    'B_rf',
    'PBC_x',
    'PBC_y',
    'PBC_z',
    'Pol',
]);

/**
 * Unified Numeric + Inline Unit Composite Input bound directly to `NumericFieldController`
 * with `<UnitLabel />`, `<SiPreviewText />`, click-to-copy SI, Row-1 `+/-` `flipSign()`,
 * ArrowUp/ArrowDown decade stepping, provenance / carried-over / unmeasured indicators,
 * and inline bilingual errors.
 *
 * Moving `[+/-]` to the top label row dedicates 100% of Row 2 to `<input>` + unit `<select>`,
 * guaranteeing >= 134px-210px inner `<input>` width (zero horizontal clipping in ENG + SI).
 */
export function NotebookFieldInput(props: {
    readonly field: NumericFieldController;
    readonly store: CalculatorStore;
    readonly idPrefix?: string;
    readonly showProvenanceTag?: boolean;
    readonly showSiDetails?: boolean;
    readonly helperEn?: string;
    readonly helperZh?: string;
}): JSX.Element {
    const [copied, setCopied] = useState(false);
    const { field, store } = props;
    const attrs = field.inputAttributes.value;
    const err = field.validationError.value;
    const preview = field.siPreview.value;
    const dispUnit = field.displayUnit.value;
    const locale = localeSignal.value;

    const explorerKey = FIELD_TO_EXPLORER_MAP[field.key];
    const isCarriedOver =
        explorerKey !== undefined && store.carriedOverFields.value.includes(explorerKey);
    const isUnmeasured =
        explorerKey !== undefined &&
        store.unmeasuredFields.value.includes(explorerKey) &&
        field.siValue.value === null;
    const prov: ParameterProvenance | undefined =
        props.showProvenanceTag === true &&
        explorerKey !== undefined &&
        (explorerKey === 'M_s' ||
            explorerKey === 'A_ex' ||
            explorerKey === 'K_u1' ||
            explorerKey === 'K_s' ||
            explorerKey === 'D' ||
            explorerKey === 'D_s' ||
            explorerKey === 'alpha' ||
            explorerKey === 'g_factor')
            ? store.parameterProvenance.value[explorerKey]
            : undefined;

    const nonEmptyUnits = field.spec.supportedUnits.filter((u) => u.length > 0 && u !== '1');
    const cardBorderClass =
        err !== null
            ? 'border-2 border-foreground'
            : isCarriedOver
              ? 'border border-dashed border-accent'
              : 'border border-border';

    const handleCopySi = (): void => {
        if (!preview) return;
        void copyTextSafe(preview.copyText).then((ok) => {
            if (ok) {
                setCopied(true);
                setTimeout(() => setCopied(false), 1200);
            }
        });
    };

    const handleInputKeyDown = (ev: KeyboardEvent): void => {
        if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') {
            return;
        }
        const direction: 1 | -1 = ev.key === 'ArrowUp' ? 1 : -1;
        const stepped = computeSmartNumericStep(field.displayText.value, direction, {
            isIntegerField: attrs.inputMode === 'numeric',
            allowNegative: attrs.supportsSignFlip,
            allowZero: attrs.supportsSignFlip || ZERO_ALLOWED_UNSIGNED_FIELDS.has(field.key),
            shiftKey: ev.shiftKey,
            altKey: ev.altKey,
        });
        if (stepped !== null) {
            ev.preventDefault();
            field.onInput(stepped);
        }
    };

    const prefix = props.idPrefix ?? 'v3-field';
    const inputId = `${prefix}-${field.key}`;

    return (
        <div class={`rounded px-2 py-1 bg-background ${cardBorderClass} space-y-0.5 min-w-0`}>
            {/* Tier 1: Muted Label + Symbol + Sign Toggle + Status Badges (zero primary label truncation) */}
            <div class="flex items-center justify-between gap-1.5 flex-wrap">
                <label
                    htmlFor={inputId}
                    class="text-xs text-text-muted flex items-center gap-1.5 min-w-0"
                >
                    <code class="text-xs font-bold text-accent shrink-0">
                        {field.spec.symbolAscii}
                    </code>
                    <span class="break-words">
                        <Bi text={field.spec.label} />
                    </span>
                </label>
                <div class="flex items-center gap-1 flex-wrap">
                    {isCarriedOver && (
                        <StatusBadge tone="warn" prefix="CARRIED" en="Prior" zh="旧值" />
                    )}
                    {isUnmeasured && (
                        <StatusBadge tone="neutral" prefix="NULL" en="Unset" zh="未测" />
                    )}
                    {prov && prov.source !== 'unmeasured' && !isCarriedOver && (
                        <span class="font-mono text-[11px] text-text-muted border border-border rounded px-1 py-0.5 bg-background">
                            {prov.source}
                        </span>
                    )}
                    {attrs.supportsSignFlip && (
                        <button
                            type="button"
                            onClick={() => field.flipSign()}
                            title={
                                locale === 'zh-CN'
                                    ? `切换 ${field.spec.symbolAscii} 正负号`
                                    : `Flip +/- sign for ${field.spec.symbolAscii}`
                            }
                            aria-label={
                                locale === 'zh-CN'
                                    ? `切换 ${field.spec.symbolAscii} 正负号`
                                    : `Flip sign for ${field.spec.symbolAscii}`
                            }
                            class="font-mono text-[11px] font-bold px-1.5 py-0.5 border border-border rounded bg-background text-foreground hover:border-accent hover:text-accent shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
                        >
                            +/-
                        </button>
                    )}
                </div>
            </div>

            {/* Tier 2 + Tier 3: Full-Width Numeric Input + High-Contrast Inline Unit Selector */}
            <div class="flex items-stretch border border-border rounded bg-background focus-within:border-accent focus-within:ring-1 focus-within:ring-accent overflow-hidden min-w-0">
                <input
                    id={inputId}
                    type="text"
                    value={field.displayText.value}
                    inputMode={attrs.inputMode}
                    autoComplete={attrs.autoComplete}
                    spellcheck={attrs.spellCheck}
                    placeholder={locale === 'zh-CN' ? '未设 (null)' : 'Unset (null)'}
                    onFocus={() => field.onFocus()}
                    onInput={(e) => field.onInput((e.currentTarget as HTMLInputElement).value)}
                    onKeyDown={handleInputKeyDown}
                    onBlur={() => field.onBlur()}
                    class="w-0 min-w-[6.5rem] flex-1 font-mono tabular-nums text-[13px] sm:text-sm font-semibold px-2 py-0.5 border-0 bg-transparent text-foreground focus:outline-none"
                />
                {nonEmptyUnits.length > 1 ? (
                    <select
                        aria-label={
                            locale === 'zh-CN'
                                ? `${field.spec.symbolAscii} 显示单位`
                                : `Display unit for ${field.spec.symbolAscii}`
                        }
                        value={dispUnit}
                        onChange={(e) => {
                            const nextU = (e.currentTarget as HTMLSelectElement).value;
                            field.setUnitOverride(nextU);
                        }}
                        class="font-mono text-xs px-1.5 py-0.5 border-l border-border bg-background text-foreground hover:text-accent cursor-pointer shrink-0 max-w-[5.25rem] focus:outline-none"
                    >
                        {nonEmptyUnits.map((u) => (
                            <option key={u} value={u}>
                                {u}
                            </option>
                        ))}
                    </select>
                ) : dispUnit ? (
                    <span class="inline-flex items-center font-mono text-xs text-foreground px-2 py-0.5 border-l border-border bg-background shrink-0">
                        <UnitLabel unit={dispUnit} />
                    </span>
                ) : null}
            </div>

            {/* Quiet SI Preview & Helper Caption (Level-1 detail or explicit unset/helper) */}
            {(props.showSiDetails === true ||
                preview === null ||
                props.helperEn !== undefined ||
                props.helperZh !== undefined) && (
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    {props.showSiDetails === true && preview !== null ? (
                        <div class="flex items-center gap-1.5 flex-wrap text-[11px] font-mono tabular-nums text-text-muted">
                            <span>SI</span>
                            <SiPreviewText preview={preview} className="text-foreground" />
                            <button
                                type="button"
                                onClick={handleCopySi}
                                title={
                                    locale === 'zh-CN'
                                        ? `复制 SI 数值 (${preview.copyText})`
                                        : `Copy SI value (${preview.copyText})`
                                }
                                class="font-mono text-[10px] px-1.5 py-0.5 border border-border rounded text-text-muted hover:border-accent hover:text-accent cursor-pointer bg-background"
                            >
                                {copied ? (
                                    <Bi en="Copied" zh="已复制" />
                                ) : (
                                    <Bi en="Copy" zh="复制" />
                                )}
                            </button>
                        </div>
                    ) : preview === null ? (
                        <span class="text-[11px] font-mono text-text-muted">
                            <Bi en="SI = null (unset)" zh="SI = null（未设）" />
                        </span>
                    ) : (
                        <span />
                    )}
                    {(props.helperEn || props.helperZh) && (
                        <span class="text-[11px] text-text-muted">
                            <Bi en={props.helperEn ?? ''} zh={props.helperZh ?? ''} />
                        </span>
                    )}
                </div>
            )}

            {err !== null && (
                <p
                    role="alert"
                    class="text-xs font-medium border border-foreground rounded px-2 py-1 m-0 bg-background text-foreground"
                >
                    <span class="font-mono font-bold mr-1">[ERR]</span>
                    <Bi text={err.message} />
                </p>
            )}
        </div>
    );
}

/**
 * Paired equation + derived quantity row for the lab notebook output tables
 * enforcing 3-tier numerical typography (`tabular-nums`).
 */
export function DerivedQuantityRow(props: {
    readonly symbol: string;
    readonly labelEn: string;
    readonly labelZh: string;
    readonly formula: string;
    readonly quantity: QuantityResult | null | undefined;
    readonly siUnit?: string;
    readonly engUnit?: string;
    readonly preferEngineering?: boolean;
}): JSX.Element {
    const [copied, setCopied] = useState(false);
    const fmt = formatQuantityDisplay(props.quantity, {
        ...(props.siUnit !== undefined ? { siUnit: props.siUnit } : {}),
        ...(props.engUnit !== undefined ? { engUnit: props.engUnit } : {}),
        ...(props.preferEngineering !== undefined
            ? { preferEngineering: props.preferEngineering }
            : {}),
    });

    const handleCopy = (): void => {
        if (!fmt.copyValue) return;
        void copyTextSafe(fmt.copyValue).then((ok) => {
            if (ok) {
                setCopied(true);
                setTimeout(() => setCopied(false), 1200);
            }
        });
    };

    return (
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 py-2 border-b border-border last:border-b-0 min-w-0">
            <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                    <code class="text-xs font-bold text-accent">{props.symbol}</code>
                    <span class="text-xs text-text-muted">
                        <Bi en={props.labelEn} zh={props.labelZh} />
                    </span>
                </div>
                <div class="text-[11px] font-mono text-text-muted mt-0.5 break-words">
                    {props.formula}
                </div>
            </div>
            <div class="flex items-baseline gap-1.5 flex-wrap sm:justify-end min-w-0 max-w-full">
                <span
                    class={`font-mono tabular-nums ${
                        fmt.isOk
                            ? 'text-base font-semibold text-foreground'
                            : 'text-xs text-text-muted'
                    }`}
                >
                    {fmt.primaryText}
                </span>
                {fmt.primaryUnit && (
                    <span class="text-xs font-mono text-text-muted">
                        <UnitLabel unit={fmt.primaryUnit} />
                    </span>
                )}
                {fmt.secondarySiText && (
                    <span class="font-mono tabular-nums text-[11px] text-text-muted">
                        {fmt.secondarySiText}
                    </span>
                )}
                {fmt.copyValue && (
                    <button
                        type="button"
                        onClick={handleCopy}
                        class="font-mono text-[11px] px-1.5 py-0.5 border border-border rounded text-text-muted hover:border-accent hover:text-accent cursor-pointer bg-background"
                    >
                        {copied ? (
                            <Bi en="OK" zh="已复制" />
                        ) : (
                            <Bi en="Copy" zh="复制" />
                        )}
                    </button>
                )}
            </div>
        </div>
    );
}

/**
 * Visible Two-Tier Stale-Result Banner listing `guard.changedKeys.value`
 * without wiping previously committed plots or solver outputs.
 */
export function StaleResultBanner(props: {
    readonly guard: StaleResultGuard<Record<string, unknown>>;
    readonly onRecommit: () => void;
    readonly actionLabelEn: string;
    readonly actionLabelZh: string;
}): JSX.Element | null {
    if (!props.guard.isStale.value) {
        return null;
    }
    const changed = props.guard.changedKeys.value;
    return (
        <div
            role="status"
            class="border border-dashed border-foreground rounded p-2.5 bg-background flex flex-wrap items-center justify-between gap-2.5"
        >
            <div class="space-y-1 min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                    <StatusBadge
                        tone="warn"
                        prefix="STALE"
                        en="Upstream inputs changed since last Tier-2 run"
                        zh="自上次第二层计算后上游参数已发生变更"
                    />
                </div>
                <div class="text-xs font-mono text-text-muted m-0 break-words">
                    <Bi en="Modified keys: " zh="变更字段: " />
                    <span class="text-foreground font-semibold">{changed.join(', ')}</span>
                </div>
            </div>
            <button
                type="button"
                onClick={props.onRecommit}
                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer shrink-0`}
            >
                <Bi en={props.actionLabelEn} zh={props.actionLabelZh} />
            </button>
        </div>
    );
}

/**
 * Zero-Assumption Confirmation Gate Banner allowing explicit user opt-in before
 * treating unmeasured `D`, unmeasured `alpha`, unmeasured `g_factor`, or
 * magnitude-only `|D|` as numerical defaults.
 */
export function AssumptionGatePanel(props: {
    readonly store: CalculatorStore;
    readonly target?: 'all' | 'core-statics' | 'mx3-codegen' | 'skyrmion-solver';
}): JSX.Element | null {
    const { store } = props;
    const target = props.target ?? 'all';
    const core = store.promotionReadiness.coreStatics.value;
    const mx3 = store.promotionReadiness.mx3Codegen.value;
    const sky = store.promotionReadiness.skyrmionSolver.value;

    const showCore = (target === 'all' || target === 'core-statics') && !core.ready;
    const showMx3 = (target === 'all' || target === 'mx3-codegen') && !mx3.ready;
    const showSky = (target === 'all' || target === 'skyrmion-solver') && !sky.ready;

    if (!showCore && !showMx3 && !showSky) {
        return null;
    }

    const needsZeroD =
        core.unconfirmedZeroFields.includes('D') ||
        mx3.unconfirmedZeroFields.includes('D') ||
        sky.unconfirmedZeroFields.includes('D');
    const needsZeroAlpha = core.unconfirmedZeroFields.includes('alpha');
    const needsGammaFallback = mx3.requiresFallbackGammaConfirmation;
    const needsMagSign =
        mx3.requiresMagnitudeSignConfirmation || sky.requiresMagnitudeSignConfirmation;

    const activePrompt =
        (target === 'core-statics' && core.prompt) ||
        (target === 'mx3-codegen' && mx3.prompt) ||
        (target === 'skyrmion-solver' && sky.prompt) ||
        core.prompt ||
        mx3.prompt ||
        sky.prompt;

    return (
        <div class="border-2 border-foreground rounded p-2.5 bg-background space-y-2 min-w-0">
            <div class="flex items-center justify-between gap-2 flex-wrap">
                <StatusBadge
                    tone="warn"
                    prefix="GATE"
                    en="Explicit Zero-Assumption Confirmation Required"
                    zh="零静默回退门控：需显式确认未测或无符号参数"
                />
                <span class="font-mono tabular-nums text-xs text-text-muted">
                    <Bi
                        en={`Core:${core.ready ? 'OK' : 'HOLD'} | .mx3:${mx3.ready ? 'OK' : 'HOLD'} | Skyrmion:${sky.ready ? 'OK' : 'HOLD'}`}
                        zh={`核心尺度:${core.ready ? '就绪' : '待确认'} | .mx3:${mx3.ready ? '就绪' : '待确认'} | 变分求解:${sky.ready ? '就绪' : '待确认'}`}
                    />
                </span>
            </div>

            {activePrompt && (
                <p class="text-xs m-0 break-words">
                    <Bi text={activePrompt} />
                </p>
            )}

            <div class="flex flex-wrap items-center gap-1.5">
                {needsZeroD && (
                    <button
                        type="button"
                        onClick={() => store.confirmAssumptions({ assumeZeroDmi: true })}
                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                    >
                        <Bi
                            en="Confirm Unmeasured DMI as D = 0"
                            zh="显式确认未测 DMI 按 D = 0 处理"
                        />
                    </button>
                )}
                {needsZeroAlpha && (
                    <button
                        type="button"
                        onClick={() => store.confirmAssumptions({ assumeZeroAlpha: true })}
                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                    >
                        <Bi
                            en="Confirm Unmeasured alpha = 0 (1D Statics Only)"
                            zh="显式确认未测 alpha = 0（仅一维静磁）"
                        />
                    </button>
                )}
                {needsGammaFallback && (
                    <>
                        <button
                            type="button"
                            onClick={() =>
                                store.confirmAssumptions({ fallbackGammaMode: 'mumax3' })
                            }
                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                        >
                            <Bi
                                en="Use MuMax3 Default GammaLL (1.7595e11)"
                                zh="采用 MuMax3 默认 GammaLL (1.7595e11)"
                            />
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                store.confirmAssumptions({ fallbackGammaMode: 'codata' })
                            }
                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                        >
                            <Bi
                                en="Use CODATA Electron GammaLL (1.76086e11)"
                                zh="采用 CODATA 自由电子 GammaLL (1.76086e11)"
                            />
                        </button>
                    </>
                )}
                {needsMagSign && (
                    <>
                        <button
                            type="button"
                            onClick={() => store.confirmAssumptions({ magnitudeSign: 1 })}
                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                        >
                            <Bi
                                en="Confirm +|D| Stacking Sign"
                                zh="确认叠层手性符号为 +|D|"
                            />
                        </button>
                        <button
                            type="button"
                            onClick={() => store.confirmAssumptions({ magnitudeSign: -1 })}
                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                        >
                            <Bi
                                en="Confirm -|D| Stacking Sign"
                                zh="确认叠层手性符号为 -|D|"
                            />
                        </button>
                    </>
                )}
            </div>
        </div>
    );
}
