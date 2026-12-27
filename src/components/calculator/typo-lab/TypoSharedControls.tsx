import type { ComponentChildren, JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    biCopy,
    convertFromSi,
    formatDisplayNumber,
    localeSignal,
    pickBilingual,
    type BilingualCopy,
    type CalculatorFieldKey,
    type CalculatorStore,
    type QuantityDeltaResult,
} from '../../../utils/calculator/index.ts';
import type {
    ParameterSourceKind,
    PartialPresetFieldKey,
} from '../../../utils/micromag/materialsExplorer.ts';
import type { QuantityResult } from '../../../utils/micromag/types.ts';
import {
    MathSym,
    TypoSiPreview,
    TypoUnit,
    formatOptionUnitText,
} from './MathFormatting.tsx';

export type TypoDisclosureMode = 'basic' | 'advanced';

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

const PROVENANCE_SHORT_TAG: Readonly<Record<ParameterSourceKind, BilingualCopy>> = Object.freeze({
    experiment: biCopy('Exp', '实验'),
    'literature-benchmark': biCopy('Benchmark', '基准'),
    'secondary-citation': biCopy('Cited', '转引'),
    'micromagnetic-fit': biCopy('Fit', '拟合'),
    dft: biCopy('DFT', '第一性原理'),
    'derived-conversion': biCopy('Derived', '换算'),
    assumed: biCopy('Assumed', '假设'),
    'author-thesis-setup': biCopy('Setup', '设定'),
    unmeasured: biCopy('Unmeasured', '未测'),
});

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

const NON_NEGATIVE_FLOAT_FIELDS: ReadonlySet<CalculatorFieldKey> = new Set<CalculatorFieldKey>([
    'alpha',
    'Delta_B0',
    'T',
    't_0',
]);

function computeSmartStep(
    fieldKey: CalculatorFieldKey,
    currentNum: number,
    direction: 1 | -1,
    coarseShift: boolean,
    supportsSignFlip: boolean,
): number | null {
    if (!Number.isFinite(currentNum)) return null;

    if (INTEGER_STEP_FIELDS.has(fieldKey)) {
        const intStep = coarseShift ? 8 : 1;
        const baseInt = Math.round(currentNum);
        const candidate = baseInt + direction * intStep;
        if (POSITIVE_INTEGER_FIELDS.has(fieldKey) && candidate < 1) {
            return baseInt > 1 ? 1 : null;
        }
        if (NON_NEGATIVE_INTEGER_FIELDS.has(fieldKey) && candidate < 0) {
            return baseInt > 0 ? 0 : null;
        }
        return candidate;
    }

    const allowZero = supportsSignFlip || NON_NEGATIVE_FLOAT_FIELDS.has(fieldKey);

    if (currentNum === 0) {
        if (direction < 0 && !supportsSignFlip) return null;
        const zeroStep = coarseShift ? 1 : 0.1;
        return direction * zeroStep;
    }

    const absVal = Math.abs(currentNum);
    const decadeExp = Math.floor(Math.log10(absVal) + 1e-12);
    let step = Math.pow(10, coarseShift ? decadeExp : decadeExp - 1);

    let nextRaw = currentNum + direction * step;
    if (!supportsSignFlip) {
        if (!allowZero && nextRaw <= 0) {
            step = Math.pow(10, decadeExp - 1);
            nextRaw = currentNum - step;
            if (nextRaw <= 0) {
                step = Math.pow(10, decadeExp - 2);
                nextRaw = currentNum - step;
            }
            if (nextRaw <= 0) return null;
        } else if (allowZero && nextRaw < 0) {
            return 0;
        }
    }

    if (Math.abs(nextRaw) < step * 1e-9) {
        return allowZero ? 0 : null;
    }
    return Number(nextRaw.toPrecision(12));
}

export type PillTone = 'ok' | 'warn' | 'fail' | 'accent' | 'muted';

export function TypoPill(props: {
    readonly children: ComponentChildren;
    readonly tone?: PillTone;
    readonly className?: string;
}): JSX.Element {
    const tone = props.tone ?? 'muted';
    const toneClass =
        tone === 'ok'
            ? 'border border-foreground text-foreground bg-background'
            : tone === 'warn'
              ? 'border border-dashed border-accent text-accent bg-background'
              : tone === 'fail'
                ? 'border-2 border-foreground text-foreground bg-background'
                : tone === 'accent'
                  ? 'border border-accent text-accent bg-background'
                  : 'border border-border text-text-muted bg-background';

    return (
        <span
            class={`typo-pill inline-flex items-center gap-1 flex-wrap max-w-full rounded px-1.5 py-0.5 text-[11px] leading-tight ${toneClass}${props.className ? ` ${props.className}` : ''}`}
        >
            {props.children}
        </span>
    );
}

export function CopyButton(props: {
    readonly copyText: string;
    readonly label?: ComponentChildren;
    readonly ariaLabel?: string;
    readonly className?: string;
}): JSX.Element {
    const [copied, setCopied] = useState(false);

    const handleCopy = (): void => {
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
            void navigator.clipboard.writeText(props.copyText).then(
                () => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1200);
                },
                () => {
                    setCopied(false);
                },
            );
        }
    };

    return (
        <button
            type="button"
            onClick={handleCopy}
            aria-label={props.ariaLabel ?? `Copy ${props.copyText}`}
            class={
                props.className ??
                'typo-btn border border-border rounded bg-background px-2 py-0.5 text-[11px] text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer'
            }
        >
            {copied ? (
                <Bi en="Copied" zh="已复制" />
            ) : (
                (props.label ?? <Bi en="Copy" zh="复制" />)
            )}
        </button>
    );
}

export function TypoDeltaCell(props: {
    readonly delta: QuantityDeltaResult | undefined;
    readonly displayUnit?: string;
}): JSX.Element {
    const d = props.delta;
    if (!d || !d.comparable || d.absDelta === null) {
        return <span class="typo-delta text-[11px] text-text-muted">--</span>;
    }
    if (d.direction === 'unchanged' || d.absDelta === 0) {
        return <span class="typo-delta text-[11px] text-text-muted">0 (0.00%)</span>;
    }

    const scaledAbs =
        props.displayUnit && props.displayUnit.length > 0
            ? (convertFromSi(d.absDelta, props.displayUnit) ?? d.absDelta)
            : d.absDelta;
    const signPrefix = scaledAbs > 0 ? '+' : '';
    const absStr = `${signPrefix}${formatDisplayNumber(Number(scaledAbs.toPrecision(4)))}`;
    const pctStr =
        d.percentDelta !== null
            ? `${d.percentDelta > 0 ? '+' : ''}${d.percentDelta.toFixed(2)}%`
            : d.zeroBaselineNonZeroDelta
              ? 'from 0'
              : 'n/a';
    const dirGlyph = d.direction === 'up' ? '\u2191' : '\u2193';

    return (
        <span class="typo-delta text-[11px] text-accent">
            {dirGlyph} {absStr} ({pctStr})
        </span>
    );
}

function formatRoundedDisplay(val: number): string {
    if (!Number.isFinite(val) || val === 0) return '0';
    return formatDisplayNumber(Number(val.toPrecision(5)));
}

export function TypoInputTableHead(props: {
    readonly showProvenance?: boolean;
    readonly showSiPreview?: boolean;
    readonly showDelta?: boolean;
}): JSX.Element {
    const showProv = props.showProvenance === true;
    const showSi = props.showSiPreview === true;
    const showDelta = props.showDelta === true;
    return (
        <div
            aria-hidden="true"
            class="typo-col-head hidden sm:grid sm:grid-cols-[minmax(8.5rem,38%)_minmax(0,1fr)] sm:divide-x sm:divide-border border-b border-border bg-surface text-[11px] text-text-muted"
        >
            <div class="px-2.5 py-1">
                <Bi en="Parameter" zh="物理参数" />
                {showProv ? (
                    <span class="ml-1">
                        (<Bi en="Source" zh="来源" />)
                    </span>
                ) : null}
            </div>
            <div class="px-2.5 py-1">
                <Bi en="Value & Unit" zh="数值与单位" />
                {showSi ? (
                    <span class="ml-1">
                        / <Bi en="SI" zh="国际单位" />
                    </span>
                ) : null}
                {showDelta ? (
                    <span class="ml-1">
                        / <Bi en="Diff" zh="差分" />
                    </span>
                ) : null}
            </div>
        </div>
    );
}

export interface TypoInputRowProps {
    readonly store: CalculatorStore;
    readonly fieldKey: CalculatorFieldKey;
    readonly showProvenance?: boolean;
    readonly showSiPreview?: boolean;
    readonly showDelta?: boolean;
    readonly compactLabel?: BilingualCopy;
}

export function TypoInputRow(props: TypoInputRowProps): JSX.Element {
    const { store, fieldKey } = props;
    const showProv = props.showProvenance === true;
    const showSi = props.showSiPreview === true;
    const showDelta = props.showDelta === true;
    const field = store.fields[fieldKey];
    const spec = field.spec;
    const unit = field.displayUnit.value;
    const preview = field.siPreview.value;
    const err = field.validationError.value;
    const attrs = field.inputAttributes.value;
    const locale = localeSignal.value;

    const explorerKey = FIELD_TO_EXPLORER_KEY[fieldKey];
    const isCarriedOver =
        explorerKey !== undefined && store.carriedOverFields.value.includes(explorerKey);
    const isUnmeasured =
        explorerKey !== undefined && store.unmeasuredFields.value.includes(explorerKey);
    const prov =
        explorerKey !== undefined ? store.parameterProvenance.value[explorerKey] : undefined;

    const [siCopied, setSiCopied] = useState(false);
    const handleCopySi = (): void => {
        if (!preview) return;
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
            void navigator.clipboard.writeText(preview.copyText).then(
                () => {
                    setSiCopied(true);
                    setTimeout(() => setSiCopied(false), 1100);
                },
                () => {
                    setSiCopied(false);
                },
            );
        }
    };

    const handleInputKeyDown = (e: KeyboardEvent): void => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        if (field.validationError.value !== null) return;
        const raw = field.displayText.value.trim();
        if (raw.length === 0) return;
        const parsed = Number(raw);
        if (!Number.isFinite(parsed)) return;

        const dir: 1 | -1 = e.key === 'ArrowUp' ? 1 : -1;
        const stepped = computeSmartStep(
            fieldKey,
            parsed,
            dir,
            e.shiftKey,
            attrs.supportsSignFlip,
        );
        if (stepped === null) return;
        e.preventDefault();
        field.onInput(formatDisplayNumber(stepped));
    };

    const rowAccentRule = isCarriedOver
        ? 'border-l-2 border-l-accent'
        : isUnmeasured
          ? 'border-l-2 border-l-foreground'
          : '';

    const comp = showDelta ? store.activeSnapshotComparison.value : null;
    const inputDelta = comp?.inputDeltas[fieldKey];
    const selectableUnits = spec.supportedUnits.filter((u) => u.length > 0 && u !== '1');
    const hasStaticUnit = selectableUnits.length <= 1 && unit.length > 0 && unit !== '1';
    const hasUnitAddon = selectableUnits.length > 1 || hasStaticUnit;

    const provTag =
        showProv && !isCarriedOver && !isUnmeasured && prov !== undefined ? (
            <TypoPill tone={prov.source === 'unmeasured' ? 'fail' : 'muted'}>
                <Bi text={PROVENANCE_SHORT_TAG[prov.source]} />
            </TypoPill>
        ) : null;

    const activeLabel = props.compactLabel ?? spec.label;

    return (
        <div
            data-field-row={fieldKey}
            class={`grid grid-cols-1 sm:grid-cols-[minmax(8.5rem,38%)_minmax(0,1fr)] sm:divide-x sm:divide-border bg-background ${rowAccentRule}`}
        >
            <div class="px-2.5 pt-1.5 pb-0.5 sm:py-1.5 min-w-0 flex flex-col justify-center">
                <div class="flex items-baseline gap-1.5 flex-wrap">
                    <MathSym symbol={fieldKey} className="text-[13px] text-foreground" />
                    {isCarriedOver ? (
                        <TypoPill tone="warn">
                            <Bi en="Carried" zh="承接" />
                        </TypoPill>
                    ) : null}
                    {isUnmeasured ? (
                        <TypoPill tone="fail">
                            <Bi en="Unmeasured" zh="未测" />
                        </TypoPill>
                    ) : null}
                    {provTag}
                </div>
                <div class="typo-label text-xs leading-snug text-text-muted break-words">
                    <Bi text={activeLabel} />
                </div>
            </div>

            <div class="px-2.5 pt-0.5 pb-1.5 sm:py-1.5 min-w-0 flex flex-col justify-center">
                <div
                    class={`flex items-stretch rounded bg-background min-w-0 ${
                        err !== null
                            ? 'border-2 border-foreground'
                            : 'border border-border focus-within:border-accent focus-within:outline-2 focus-within:outline-accent focus-within:-outline-offset-1'
                    }`}
                >
                    <input
                        type="text"
                        data-typo-field={fieldKey}
                        value={field.displayText.value}
                        inputMode={attrs.inputMode}
                        autoComplete="off"
                        spellcheck={false}
                        placeholder={
                            isUnmeasured
                                ? pickBilingual(biCopy('Unset', '未设置'), locale)
                                : '--'
                        }
                        aria-label={`${spec.symbolAscii} (${pickBilingual(activeLabel, locale)})`}
                        aria-invalid={err !== null ? 'true' : 'false'}
                        onFocus={() => field.onFocus()}
                        onKeyDown={(e) => handleInputKeyDown(e as unknown as KeyboardEvent)}
                        onInput={(e) => {
                            field.onInput((e.currentTarget as HTMLInputElement).value);
                        }}
                        onBlur={() => field.onBlur()}
                        class="typo-input flex-1 min-w-[6.5rem] w-full border-0 bg-transparent px-2 py-1 text-[13.5px] text-foreground focus:outline-none"
                    />
                    {attrs.supportsSignFlip ? (
                        <button
                            type="button"
                            onClick={() => field.flipSign()}
                            title={pickBilingual(
                                biCopy(
                                    `Flip sign for ${spec.symbolAscii}`,
                                    `翻转 ${spec.symbolAscii} 正负号`,
                                ),
                                locale,
                            )}
                            aria-label={`Flip sign for ${spec.symbolAscii}`}
                            class="typo-btn shrink-0 border-l border-border bg-surface px-1.5 py-1 text-xs text-foreground hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            {'\u00b1'}
                        </button>
                    ) : null}
                    {hasUnitAddon ? (
                        <div class="shrink-0 border-l border-border bg-surface px-1.5 py-0.5 flex items-center">
                            {selectableUnits.length > 1 ? (
                                <select
                                    aria-label={`Unit override for ${spec.symbolAscii}`}
                                    value={unit}
                                    onChange={(e) => {
                                        const nextU = (e.currentTarget as HTMLSelectElement).value;
                                        field.setUnitOverride(nextU || null);
                                    }}
                                    class="typo-unit border-0 bg-surface px-0.5 py-0.5 text-xs text-foreground hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                >
                                    {selectableUnits.map((u) => (
                                        <option key={u} value={u}>
                                            {formatOptionUnitText(u)}
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                <TypoUnit
                                    unit={unit}
                                    className="px-0.5 text-xs text-text-muted"
                                />
                            )}
                        </div>
                    ) : null}
                </div>

                {err !== null ? (
                    <div
                        role="alert"
                        class="mt-1 flex items-start gap-1.5 border-l-2 border-foreground pl-1.5 text-xs leading-snug text-foreground"
                    >
                        <TypoPill tone="fail">
                            <Bi en="Invalid" zh="输入错误" />
                        </TypoPill>
                        <span class="min-w-0 break-words">
                            <Bi text={err.message} />
                        </span>
                    </div>
                ) : null}

                {showSi || (showDelta && comp !== null) ? (
                    <div class="mt-0.5 flex items-center justify-between gap-2 flex-wrap">
                        {showSi ? (
                            preview !== null ? (
                                <button
                                    type="button"
                                    onClick={handleCopySi}
                                    title={pickBilingual(
                                        biCopy(
                                            `Click to copy SI value (${preview.copyText})`,
                                            `点击复制 SI 数值 (${preview.copyText})`,
                                        ),
                                        locale,
                                    )}
                                    class="inline-flex items-center gap-1 text-left text-[11px] text-text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-accent min-w-0 break-words cursor-pointer"
                                >
                                    <TypoSiPreview preview={preview} />
                                    {siCopied ? (
                                        <span class="text-accent">
                                            <Bi en="Copied" zh="已复制" />
                                        </span>
                                    ) : null}
                                </button>
                            ) : (
                                <span class="typo-code text-[11px] text-text-muted">
                                    <Bi en="SI: Unset" zh="SI: 未设置" />
                                </span>
                            )
                        ) : null}
                        {showDelta && comp !== null ? (
                            <TypoDeltaCell delta={inputDelta} displayUnit={unit} />
                        ) : null}
                    </div>
                ) : null}
            </div>
        </div>
    );
}

export interface TypoMeshPairCellProps {
    readonly store: CalculatorStore;
    readonly fieldKey: CalculatorFieldKey;
    readonly shortLabel: BilingualCopy;
    readonly showSiPreview?: boolean;
    readonly showDelta?: boolean;
}

export function TypoMeshPairCell(props: TypoMeshPairCellProps): JSX.Element {
    const { store, fieldKey, shortLabel } = props;
    const showSi = props.showSiPreview === true;
    const showDelta = props.showDelta === true;
    const field = store.fields[fieldKey];
    const spec = field.spec;
    const unit = field.displayUnit.value;
    const preview = field.siPreview.value;
    const err = field.validationError.value;
    const attrs = field.inputAttributes.value;
    const locale = localeSignal.value;
    const comp = showDelta ? store.activeSnapshotComparison.value : null;
    const inputDelta = comp?.inputDeltas[fieldKey];
    const selectableUnits = spec.supportedUnits.filter((u) => u.length > 0 && u !== '1');
    const hasStaticUnit = selectableUnits.length <= 1 && unit.length > 0 && unit !== '1';
    const hasUnitAddon = selectableUnits.length > 1 || hasStaticUnit;

    const handleInputKeyDown = (e: KeyboardEvent): void => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        if (field.validationError.value !== null) return;
        const raw = field.displayText.value.trim();
        if (raw.length === 0) return;
        const parsed = Number(raw);
        if (!Number.isFinite(parsed)) return;

        const dir: 1 | -1 = e.key === 'ArrowUp' ? 1 : -1;
        const stepped = computeSmartStep(
            fieldKey,
            parsed,
            dir,
            e.shiftKey,
            attrs.supportsSignFlip,
        );
        if (stepped === null) return;
        e.preventDefault();
        field.onInput(formatDisplayNumber(stepped));
    };

    return (
        <div
            data-field-row={fieldKey}
            class="px-2.5 py-1.5 bg-background min-w-0 flex flex-col justify-center"
        >
            <div class="flex items-baseline justify-between gap-1.5 mb-0.5 min-w-0">
                <MathSym symbol={fieldKey} className="text-[13px] text-foreground shrink-0" />
                <span class="typo-label text-xs leading-snug text-text-muted break-words text-right">
                    <Bi text={shortLabel} />
                </span>
            </div>

            <div
                class={`flex items-stretch rounded bg-background min-w-0 ${
                    err !== null
                        ? 'border-2 border-foreground'
                        : 'border border-border focus-within:border-accent focus-within:outline-2 focus-within:outline-accent focus-within:-outline-offset-1'
                }`}
            >
                <input
                    type="text"
                    data-typo-field={fieldKey}
                    value={field.displayText.value}
                    inputMode={attrs.inputMode}
                    autoComplete="off"
                    spellcheck={false}
                    placeholder="--"
                    aria-label={`${spec.symbolAscii} (${pickBilingual(shortLabel, locale)})`}
                    aria-invalid={err !== null ? 'true' : 'false'}
                    onFocus={() => field.onFocus()}
                    onKeyDown={(e) => handleInputKeyDown(e as unknown as KeyboardEvent)}
                    onInput={(e) => {
                        field.onInput((e.currentTarget as HTMLInputElement).value);
                    }}
                    onBlur={() => field.onBlur()}
                    class="typo-input flex-1 min-w-[6.25rem] w-full border-0 bg-transparent px-2 py-1 text-[13.5px] text-foreground focus:outline-none"
                />
                {hasUnitAddon ? (
                    <div class="shrink-0 border-l border-border bg-surface px-1 py-0.5 flex items-center">
                        {selectableUnits.length > 1 ? (
                            <select
                                aria-label={`Unit override for ${spec.symbolAscii}`}
                                value={unit}
                                onChange={(e) => {
                                    const nextU = (e.currentTarget as HTMLSelectElement).value;
                                    field.setUnitOverride(nextU || null);
                                }}
                                class="typo-unit border-0 bg-surface px-0.5 py-0.5 text-xs text-foreground hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                            >
                                {selectableUnits.map((u) => (
                                    <option key={u} value={u}>
                                        {formatOptionUnitText(u)}
                                    </option>
                                ))}
                            </select>
                        ) : (
                            <TypoUnit unit={unit} className="px-0.5 text-xs text-text-muted" />
                        )}
                    </div>
                ) : null}
            </div>

            {err !== null ? (
                <div
                    role="alert"
                    class="mt-1 flex items-start gap-1 border-l-2 border-foreground pl-1 text-xs leading-snug text-foreground"
                >
                    <TypoPill tone="fail">
                        <Bi en="Invalid" zh="错误" />
                    </TypoPill>
                    <span class="min-w-0 break-words">
                        <Bi text={err.message} />
                    </span>
                </div>
            ) : null}

            {showSi && preview !== null ? (
                <div class="mt-0.5 text-[11px] text-text-muted break-words">
                    <TypoSiPreview preview={preview} />
                </div>
            ) : null}
            {showDelta && comp !== null ? (
                <div class="mt-0.5">
                    <TypoDeltaCell delta={inputDelta} displayUnit={unit} />
                </div>
            ) : null}
        </div>
    );
}

export function TypoReadoutTableHead(props: {
    readonly showSi?: boolean;
    readonly showDelta?: boolean;
}): JSX.Element {
    const showSi = props.showSi === true;
    const showDelta = props.showDelta === true;
    return (
        <div
            aria-hidden="true"
            class="typo-col-head hidden sm:grid sm:grid-cols-[minmax(0,58%)_minmax(6.75rem,42%)] sm:divide-x sm:divide-border border-b border-border bg-surface text-[11px] text-text-muted"
        >
            <div class="px-2.5 py-1">
                <Bi en="Quantity" zh="导出物理量" />
            </div>
            <div class="px-2.5 py-1">
                <Bi en="Value" zh="计算读数" />
                {showSi ? (
                    <span class="ml-1">
                        / <Bi en="SI" zh="国际单位" />
                    </span>
                ) : null}
                {showDelta ? (
                    <span class="ml-1">
                        / <Bi en="Diff" zh="差分" />
                    </span>
                ) : null}
            </div>
        </div>
    );
}

export interface TypoReadoutRowProps {
    readonly store: CalculatorStore;
    readonly symbol: string;
    readonly symbolExtra?: string;
    readonly label: BilingualCopy;
    readonly quantity: QuantityResult | null | undefined;
    readonly siUnit: string;
    readonly engUnit?: string;
    readonly deltaKey?: string;
    readonly showSi?: boolean;
    readonly showDelta?: boolean;
}

export function TypoReadoutRow(props: TypoReadoutRowProps): JSX.Element {
    const { store, symbol, symbolExtra, label, quantity, siUnit, engUnit, deltaKey } = props;
    const showSi = props.showSi === true;
    const showDelta = props.showDelta === true;
    const isEng = store.unitSystem.value === 'engineering';
    const activeUnit = isEng && engUnit !== undefined ? engUnit : siUnit;
    const comp = showDelta ? store.activeSnapshotComparison.value : null;
    const delta = deltaKey ? comp?.outputDeltas[deltaKey] : undefined;

    const [copied, setCopied] = useState(false);

    if (!quantity || quantity.status !== 'ok' || quantity.value === null) {
        const isInv = quantity?.status === 'invalid';
        return (
            <div
                data-readout-row={symbol}
                class="grid grid-cols-1 sm:grid-cols-[minmax(0,58%)_minmax(6.75rem,42%)] sm:divide-x sm:divide-border bg-background"
            >
                <div class="px-2.5 pt-1.5 pb-0.5 sm:py-1.5 min-w-0">
                    <div class="flex items-baseline gap-1 flex-wrap">
                        <MathSym symbol={symbol} className="text-[13px] text-foreground" />
                        {symbolExtra ? (
                            <span class="typo-sublabel text-[11px] text-text-muted">
                                ({symbolExtra})
                            </span>
                        ) : null}
                    </div>
                    <div class="typo-label text-xs leading-snug text-text-muted break-words">
                        <Bi text={label} />
                    </div>
                </div>
                <div class="px-2.5 pb-1.5 sm:py-1.5 min-w-0 flex items-center justify-between gap-1.5 flex-wrap">
                    <div class="flex items-center gap-1 flex-wrap min-w-0">
                        <TypoPill tone={isInv ? 'fail' : 'muted'}>
                            {isInv ? (
                                <Bi en="Invalid" zh="无效" />
                            ) : (
                                <Bi en="N/A" zh="不适用" />
                            )}
                        </TypoPill>
                        {quantity?.reason ? (
                            <span class="typo-sublabel text-[11px] text-text-muted break-words">
                                {quantity.reason}
                            </span>
                        ) : null}
                    </div>
                    {showDelta && comp !== null ? (
                        <TypoDeltaCell delta={delta} displayUnit={activeUnit} />
                    ) : null}
                </div>
            </div>
        );
    }

    const siVal = quantity.value;
    const dispVal =
        activeUnit && activeUnit !== siUnit
            ? (convertFromSi(siVal, activeUnit) ?? siVal)
            : siVal;
    const fullSiCopyStr = formatDisplayNumber(siVal);
    const siDispStr = formatRoundedDisplay(siVal);
    const dispStr = formatRoundedDisplay(dispVal);

    const handleCopy = (): void => {
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
            void navigator.clipboard.writeText(fullSiCopyStr).then(
                () => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1100);
                },
                () => {
                    setCopied(false);
                },
            );
        }
    };

    return (
        <div
            data-readout-row={symbol}
            class="grid grid-cols-1 sm:grid-cols-[minmax(0,58%)_minmax(6.75rem,42%)] sm:divide-x sm:divide-border bg-background"
        >
            <div class="px-2.5 pt-1.5 pb-0.5 sm:py-1.5 min-w-0 flex flex-col justify-center">
                <div class="flex items-baseline gap-1 flex-wrap">
                    <MathSym symbol={symbol} className="text-[13px] text-foreground" />
                    {symbolExtra ? (
                        <span class="typo-sublabel text-[11px] text-text-muted">
                            ({symbolExtra})
                        </span>
                    ) : null}
                </div>
                <div class="typo-label text-xs text-text-muted leading-snug break-words">
                    <Bi text={label} />
                </div>
            </div>

            <div class="px-2.5 pt-0.5 pb-1.5 sm:py-1.5 min-w-0 flex flex-col justify-center">
                <div class="flex items-baseline gap-1.5 flex-wrap">
                    <span
                        data-typo-kpi={symbol}
                        class="typo-kpi-value text-[14px] text-foreground"
                    >
                        {dispStr}
                    </span>
                    {activeUnit && activeUnit !== '1' ? (
                        <TypoUnit unit={activeUnit} className="text-xs text-text-muted" />
                    ) : null}
                </div>
                {showSi ? (
                    <div class="mt-0.5">
                        <button
                            type="button"
                            onClick={handleCopy}
                            class="typo-code text-left text-[11px] text-text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-accent min-w-0 break-words cursor-pointer"
                            aria-label={`Copy full-precision SI value for ${symbol} (${fullSiCopyStr})`}
                        >
                            <span>SI: {siDispStr}</span>
                            {siUnit && siUnit !== '1' ? (
                                <>
                                    {' '}
                                    <TypoUnit unit={siUnit} />
                                </>
                            ) : null}
                            {copied ? (
                                <span class="ml-1 text-accent">
                                    <Bi en="Copied" zh="已复制" />
                                </span>
                            ) : null}
                        </button>
                    </div>
                ) : null}
                {showDelta && comp !== null ? (
                    <div class="mt-0.5">
                        <TypoDeltaCell delta={delta} displayUnit={activeUnit} />
                    </div>
                ) : null}
            </div>
        </div>
    );
}

export function ProvenanceBanner(props: {
    readonly store: CalculatorStore;
    readonly onOpenMaterialsModal?: () => void;
}): JSX.Element | null {
    const { store, onOpenMaterialsModal } = props;
    const carried = store.carriedOverFields.value;
    const unmeasured = store.unmeasuredFields.value;
    const mixedNotice = store.mixedStateNotice.value;

    const showMixed =
        mixedNotice !== null &&
        (mixedNotice.highlightCarriedOverFields.length > 0 ||
            mixedNotice.chiralitySignNote !== null);

    if (carried.length === 0 && unmeasured.length === 0 && !showMixed) {
        return null;
    }

    return (
        <div
            role="status"
            class="border border-border rounded bg-background px-2.5 py-2 space-y-1.5 text-xs min-w-0"
        >
            <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="flex items-center gap-2 flex-wrap min-w-0">
                    {carried.length > 0 ? (
                        <span class="inline-flex items-center gap-1.5 flex-wrap min-w-0">
                            <TypoPill tone="warn">
                                <Bi en="Carried Over" zh="承接基线" />
                            </TypoPill>
                            <span class="inline-flex items-center gap-1.5 flex-wrap text-foreground">
                                {carried.map((ck) => (
                                    <MathSym key={ck} symbol={ck} />
                                ))}
                            </span>
                        </span>
                    ) : null}
                    {unmeasured.length > 0 ? (
                        <span class="inline-flex items-center gap-1.5 flex-wrap min-w-0">
                            <TypoPill tone="fail">
                                <Bi en="Unmeasured" zh="文献未测" />
                            </TypoPill>
                            <span class="inline-flex items-center gap-1.5 flex-wrap text-foreground">
                                {unmeasured.map((uk) => (
                                    <MathSym key={uk} symbol={uk} />
                                ))}
                            </span>
                        </span>
                    ) : null}
                </div>

                {onOpenMaterialsModal ? (
                    <button
                        type="button"
                        onClick={onOpenMaterialsModal}
                        class="typo-btn border border-border rounded bg-background px-2 py-0.5 text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer shrink-0"
                    >
                        <Bi en="Inspect Provenance" zh="查看文献溯源" />
                    </button>
                ) : null}
            </div>

            {showMixed && mixedNotice ? (
                <div class="border-l-2 border-l-accent pl-2 text-xs space-y-0.5 min-w-0">
                    <div class="font-medium text-foreground break-words">
                        <Bi text={mixedNotice.headline} />
                    </div>
                    <div class="typo-sublabel text-text-muted break-words">
                        <Bi text={mixedNotice.body} />
                    </div>
                    {mixedNotice.chiralitySignNote ? (
                        <div class="text-accent break-words">
                            <Bi text={mixedNotice.chiralitySignNote} />
                        </div>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}

export function ZeroAssumptionBanner(props: {
    readonly store: CalculatorStore;
}): JSX.Element | null {
    const { store } = props;
    const rCore = store.promotionReadiness.coreStatics.value;
    const rMx3 = store.promotionReadiness.mx3Codegen.value;
    const rSk = store.promotionReadiness.skyrmionSolver.value;
    const chir = store.chiralityPreview.value;

    const needsZeroD =
        rCore.unconfirmedZeroFields.includes('D') ||
        rMx3.unconfirmedZeroFields.includes('D') ||
        rSk.unconfirmedZeroFields.includes('D');
    const needsZeroAlpha = rCore.unconfirmedZeroFields.includes('alpha');
    const needsGammaFallback = rMx3.requiresFallbackGammaConfirmation;
    const needsMagSign =
        rMx3.requiresMagnitudeSignConfirmation ||
        rSk.requiresMagnitudeSignConfirmation ||
        chir.requiresExplicitSignConfirmation;

    const hasActiveConfirmations =
        store.confirmedZeroDmi.value ||
        store.confirmedZeroAlpha.value ||
        store.confirmedFallbackGamma.value !== null;

    const anyBlocked = !rCore.ready || !rMx3.ready || !rSk.ready || needsMagSign;

    if (!anyBlocked && !hasActiveConfirmations) {
        return null;
    }

    return (
        <div class="border border-dashed border-accent rounded bg-background p-2.5 space-y-2 min-w-0">
            <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="flex items-center gap-2 flex-wrap min-w-0">
                    <TypoPill tone={anyBlocked ? 'warn' : 'ok'}>
                        {anyBlocked ? (
                            <Bi en="Action Required" zh="需显式确认" />
                        ) : (
                            <Bi en="Confirmed" zh="已确认" />
                        )}
                    </TypoPill>
                    <span class="typo-section-title text-xs text-foreground">
                        <Bi
                            en="Zero-Assumption Parameter Gate"
                            zh="零静默假设参数确认门禁"
                        />
                    </span>
                </div>
            </div>

            {rCore.prompt ? (
                <p class="m-0 text-xs text-foreground break-words">
                    <Bi text={rCore.prompt} />
                </p>
            ) : null}

            <div class="flex items-center gap-1.5 flex-wrap">
                {needsZeroD ? (
                    <button
                        type="button"
                        onClick={() => store.confirmAssumptions({ assumeZeroDmi: true })}
                        class="typo-btn bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-medium hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                    >
                        <Bi en="Confirm D = 0" zh="确认按 D = 0 计算" />
                    </button>
                ) : null}

                {needsZeroAlpha ? (
                    <button
                        type="button"
                        onClick={() => store.confirmAssumptions({ assumeZeroAlpha: true })}
                        class="typo-btn bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-medium hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                    >
                        <Bi en="Confirm \u03b1 = 0 (1D Statics)" zh="确认一维静磁按 \u03b1 = 0 计算" />
                    </button>
                ) : null}

                {needsGammaFallback ? (
                    <>
                        <button
                            type="button"
                            onClick={() =>
                                store.confirmAssumptions({ fallbackGammaMode: 'mumax3' })
                            }
                            class="typo-btn bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-medium hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Use MuMax3 \u03b3" zh="采用 MuMax3 默认旋磁比" />
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                store.confirmAssumptions({ fallbackGammaMode: 'codata' })
                            }
                            class="typo-btn border border-border rounded bg-background px-2.5 py-1 text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Use CODATA \u03b3" zh="采用 CODATA 旋磁比" />
                        </button>
                    </>
                ) : null}

                {needsMagSign ? (
                    <>
                        <button
                            type="button"
                            onClick={() => store.confirmAssumptions({ magnitudeSign: 1 })}
                            class="typo-btn bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-medium hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Confirm +|D|" zh="确认手性符号 +|D|" />
                        </button>
                        <button
                            type="button"
                            onClick={() => store.confirmAssumptions({ magnitudeSign: -1 })}
                            class="typo-btn border border-border rounded bg-background px-2.5 py-1 text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Confirm -|D|" zh="确认手性符号 -|D|" />
                        </button>
                    </>
                ) : null}

                {store.confirmedZeroDmi.value ? (
                    <button
                        type="button"
                        onClick={() => store.confirmAssumptions({ assumeZeroDmi: false })}
                        class="typo-btn border border-border rounded bg-background px-2 py-0.5 text-[11px] text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        <Bi en="Revoke D = 0" zh="撤销 D = 0" />
                    </button>
                ) : null}

                {store.confirmedZeroAlpha.value ? (
                    <button
                        type="button"
                        onClick={() => store.confirmAssumptions({ assumeZeroAlpha: false })}
                        class="typo-btn border border-border rounded bg-background px-2 py-0.5 text-[11px] text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        <Bi en="Revoke \u03b1 = 0" zh="撤销 \u03b1 = 0" />
                    </button>
                ) : null}

                {store.confirmedFallbackGamma.value !== null ? (
                    <button
                        type="button"
                        onClick={() => store.confirmAssumptions({ fallbackGammaMode: null })}
                        class="typo-btn border border-border rounded bg-background px-2 py-0.5 text-[11px] text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        <Bi en="Revoke Fallback \u03b3" zh="撤销回退旋磁比" />
                    </button>
                ) : null}
            </div>
        </div>
    );
}
