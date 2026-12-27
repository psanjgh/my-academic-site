import type { JSX } from 'preact';
import { useId, useState } from 'preact/hooks';
import {
    Bi,
    localeSignal,
    pickBilingual,
    SiPreviewText,
    UnitLabel,
    type BilingualCopy,
    type CalculatorFieldKey,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import {
    copyTextSafe,
    describeProvenance,
    FIELD_TO_EXPLORER_KEY,
    formatCompactUnitOption,
    formatDeltaPillText,
    getMonoBadgeClass,
    getUnitSelectWidthClass,
    stepNumericDraftByArrow,
} from './formatters.ts';

export interface ParameterFieldRowProps {
    readonly store: CalculatorStore;
    readonly fieldKey: CalculatorFieldKey;
    readonly hint?: BilingualCopy;
    readonly allowUnsetButton?: boolean;
    /** When true (Advanced mode), displays live SI preview, copy-SI action, and provenance tags. */
    readonly showExtendedMeta?: boolean;
    /** Optional short label override for compact rows. */
    readonly compactLabel?: BilingualCopy;
    /** Keeps the inline unit display static rather than a select dropdown in compact pairs. */
    readonly compactUnitStatic?: boolean;
    /**
     * `stacked` (default): label row above full-width composite input.
     * `inline`: stacked on narrow mobile (`< 640px`) for maximum input width, horizontal
     * `[Symbol + Label | Composite Input]` on `>= 640px` for compact above-the-fold height.
     */
    readonly layout?: 'stacked' | 'inline';
}

const SIGN_FLIP_ARIA = {
    en: 'Toggle plus or minus sign',
    zh: '切换正负号',
} as const;

const UNSET_PLACEHOLDER = {
    en: 'NULL',
    zh: '未测 NULL',
} as const;

export function ParameterFieldRow({
    store,
    fieldKey,
    hint,
    allowUnsetButton,
    showExtendedMeta = false,
    compactLabel,
    compactUnitStatic = false,
    layout = 'stacked',
}: ParameterFieldRowProps): JSX.Element {
    const field = store.fields[fieldKey];
    const uid = useId();
    const [copied, setCopied] = useState(false);

    const explorerKey = FIELD_TO_EXPLORER_KEY[fieldKey];
    const isCarriedOver =
        explorerKey !== undefined && store.carriedOverFields.value.includes(explorerKey);
    const isNullValue = field.siValue.value === null;
    const isPresetUnmeasured =
        isNullValue &&
        (explorerKey !== undefined
            ? store.unmeasuredFields.value.includes(explorerKey) ||
              store.lastLoadedPreset.value !== null
            : showExtendedMeta);
    const provRecord =
        explorerKey !== undefined ? store.parameterProvenance.value[explorerKey] : undefined;
    const provTag = !isCarriedOver ? describeProvenance(provRecord) : null;

    const activeComparison = store.activeSnapshotComparison.value;
    const inputDeltaText = activeComparison
        ? formatDeltaPillText(activeComparison.inputDeltas[fieldKey])
        : null;

    const validationError = field.validationError.value;
    const attrs = field.inputAttributes.value;
    const displayUnit = field.displayUnit.value;
    const preview = field.siPreview.value;
    const locale = localeSignal.value;

    const selectableUnits = field.spec.supportedUnits.filter(
        (u) => u.length > 0 && u !== '1',
    );
    const showUnitSelect = !compactUnitStatic && selectableUnits.length > 1;
    const unitSelectWidthClass = getUnitSelectWidthClass(displayUnit);

    const compositeBorderClass =
        validationError !== null
            ? 'border-2 border-foreground'
            : isCarriedOver
              ? 'border border-dashed border-accent'
              : isNullValue
                ? 'border border-dotted border-border'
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
        const multiplier = ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1;
        const stepped = stepNumericDraftByArrow(
            fieldKey,
            field.displayText.value,
            direction,
            multiplier,
        );
        if (stepped !== null) {
            ev.preventDefault();
            field.onInput(stepped);
        }
    };

    const inputId = `v2-field-${fieldKey}-${uid}`;

    const hasBadges =
        isCarriedOver ||
        isPresetUnmeasured ||
        (showExtendedMeta && isNullValue) ||
        (showExtendedMeta && provTag !== null && provTag !== 'UNSET') ||
        (inputDeltaText !== null && activeComparison !== null) ||
        (showExtendedMeta && allowUnsetButton === true && !isNullValue);

    const renderBadges = (): JSX.Element | null => {
        if (!hasBadges) {
            return null;
        }
        return (
            <div class="flex flex-wrap items-center gap-1 shrink-0">
                {isCarriedOver && (
                    <span
                        class={getMonoBadgeClass('warn')}
                        title={
                            locale === 'zh-CN'
                                ? '该值保留自上一次表单状态，当前预设未测量此项'
                                : 'Retained from previous state; unmeasured in partial preset'
                        }
                    >
                        [CARRIED]
                    </span>
                )}
                {(isPresetUnmeasured || (showExtendedMeta && isNullValue)) && (
                    <span
                        class={getMonoBadgeClass('muted')}
                        title={
                            locale === 'zh-CN'
                                ? '当前参数为空 (NULL / 未测)'
                                : 'Parameter is unmeasured (NULL)'
                        }
                    >
                        [NULL]
                    </span>
                )}
                {showExtendedMeta && !isNullValue && provTag && provTag !== 'UNSET' && (
                    <span class={getMonoBadgeClass('ok')}>[{provTag}]</span>
                )}
                {inputDeltaText !== null && activeComparison !== null && (
                    <span class={getMonoBadgeClass('accent')}>
                        {activeComparison.slot}: {inputDeltaText}
                    </span>
                )}
                {showExtendedMeta && allowUnsetButton && !isNullValue && (
                    <button
                        type="button"
                        onClick={() => field.setSiValue(null)}
                        class="border border-border rounded bg-background px-1.5 py-0.5 text-[10px] font-mono text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent shrink-0"
                        title={
                            locale === 'zh-CN'
                                ? '清空为未测状态 (NULL)'
                                : 'Clear to unmeasured (NULL)'
                        }
                    >
                        null
                    </button>
                )}
            </div>
        );
    };

    const compositeControl = (
        <div
            class={`flex items-stretch rounded bg-background min-w-0 overflow-hidden transition-colors focus-within:border-accent focus-within:outline-2 focus-within:-outline-offset-1 focus-within:outline-accent ${compositeBorderClass}`}
        >
            {attrs.supportsSignFlip && (
                <button
                    type="button"
                    onClick={() => field.flipSign()}
                    aria-label={pickBilingual(SIGN_FLIP_ARIA, locale)}
                    title={pickBilingual(SIGN_FLIP_ARIA, locale)}
                    class="border-r border-border bg-surface px-1.5 py-1 text-xs font-mono font-semibold text-foreground hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent shrink-0"
                >
                    {'\u00b1'}
                </button>
            )}

            <input
                id={inputId}
                type="text"
                value={field.displayText.value}
                inputMode={attrs.inputMode}
                autoComplete={attrs.autoComplete}
                spellcheck={attrs.spellCheck}
                placeholder={pickBilingual(UNSET_PLACEHOLDER, locale)}
                aria-invalid={validationError !== null ? 'true' : 'false'}
                title={
                    locale === 'zh-CN'
                        ? '支持直接输入或使用上下方向键微调（Shift 10倍，Alt 0.1倍）'
                        : 'Type any value or press Up/Down arrows to step (Shift 10x, Alt 0.1x)'
                }
                onFocus={() => field.onFocus()}
                onKeyDown={handleInputKeyDown}
                onInput={(e) => {
                    field.onInput((e.currentTarget as HTMLInputElement).value);
                }}
                onBlur={() => field.onBlur()}
                class="w-0 flex-1 min-w-[4.5rem] bg-transparent px-1.5 py-1 text-sm font-semibold font-mono tabular-nums text-foreground placeholder:text-text-muted focus:outline-none"
            />

            {showUnitSelect ? (
                <select
                    aria-label={`${field.spec.symbolAscii} unit`}
                    value={displayUnit}
                    onChange={(e) => {
                        field.setUnitOverride((e.currentTarget as HTMLSelectElement).value);
                    }}
                    class={`border-l border-border bg-surface px-1 py-1 text-[11px] font-mono text-foreground hover:text-accent focus:outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent cursor-pointer shrink-0 ${unitSelectWidthClass}`}
                >
                    {selectableUnits.map((u) => (
                        <option key={u} value={u}>
                            {formatCompactUnitOption(u)}
                        </option>
                    ))}
                </select>
            ) : displayUnit.length > 0 ? (
                <span class="inline-flex items-center border-l border-border bg-surface px-1.5 py-1 text-[11px] font-mono text-foreground shrink-0">
                    <UnitLabel unit={displayUnit} />
                </span>
            ) : null}
        </div>
    );

    return (
        <div class="space-y-1 min-w-0">
            {layout === 'inline' ? (
                <>
                    {hasBadges && (
                        <div class="flex items-center justify-end min-w-0">{renderBadges()}</div>
                    )}
                    <div class="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 min-w-0">
                        <label
                            for={inputId}
                            class="sm:w-[6.375rem] shrink-0 text-xs text-text-muted flex items-baseline gap-1 min-w-0 cursor-pointer leading-tight"
                        >
                            <code class="font-mono text-xs font-semibold text-foreground shrink-0">
                                {field.spec.symbolAscii}
                            </code>
                            <span class="leading-tight">
                                <Bi text={compactLabel ?? field.spec.label} />
                            </span>
                        </label>
                        <div class="flex-1 min-w-0">{compositeControl}</div>
                    </div>
                </>
            ) : (
                <>
                    <div class="flex flex-wrap items-center justify-between gap-1 min-w-0">
                        <label
                            for={inputId}
                            class="text-xs text-text-muted flex items-baseline gap-1.5 min-w-0 cursor-pointer leading-tight"
                        >
                            <code class="font-mono text-xs font-semibold text-foreground shrink-0">
                                {field.spec.symbolAscii}
                            </code>
                            <span class="leading-tight">
                                <Bi text={compactLabel ?? field.spec.label} />
                            </span>
                        </label>

                        {renderBadges()}
                    </div>

                    {compositeControl}
                </>
            )}

            {/* Extended SI Preview & Hint (Level-1 Advanced Only) */}
            {showExtendedMeta && (
                <div class="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                    {preview !== null ? (
                        <button
                            type="button"
                            onClick={handleCopySi}
                            class="inline-flex items-center gap-1.5 font-mono tabular-nums text-text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent text-left min-w-0 max-w-full"
                            title={
                                locale === 'zh-CN'
                                    ? `点击复制 SI 数值 (${preview.copyText})`
                                    : `Click to copy SI value (${preview.copyText})`
                            }
                        >
                            <SiPreviewText preview={preview} className="truncate tabular-nums" />
                            <span class="border border-border rounded px-1 py-0 text-[10px] shrink-0">
                                {copied ? (
                                    <Bi en="copied" zh="已复制" />
                                ) : (
                                    <Bi en="SI" zh="复制" />
                                )}
                            </span>
                        </button>
                    ) : (
                        <span class="font-mono text-text-muted">
                            <Bi en="SI: NULL (unmeasured)" zh="SI: NULL（未测）" />
                        </span>
                    )}

                    {hint && (
                        <span class="text-text-muted">
                            <Bi text={hint} />
                        </span>
                    )}
                </div>
            )}

            {/* Mandatory Safety Exception: Validation Errors Surface Immediately in Basic & Advanced */}
            {validationError !== null && (
                <div
                    role="alert"
                    class="border border-foreground rounded bg-background px-2 py-1 text-[11px] font-medium text-foreground"
                >
                    <span class="font-mono font-bold mr-1">[ERR]</span>
                    <Bi text={validationError.message} />
                </div>
            )}
        </div>
    );
}
