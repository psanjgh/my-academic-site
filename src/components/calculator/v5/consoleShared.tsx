import type { ComponentChildren, JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    SiPreviewText,
    UnitLabel,
    biCopy,
    convertFromSi,
    formatDisplayNumber,
    localeSignal,
    pickBilingual,
    type BilingualCopy,
    type CalculatorFieldKey,
    type CalculatorStore,
    type QuantityDeltaResult,
    type StaleResultGuard,
} from '../../../utils/calculator/index.ts';
import type {
    ParameterSourceKind,
    PartialPresetFieldKey,
} from '../../../utils/micromag/materialsExplorer.ts';
import type { QuantityResult } from '../../../utils/micromag/types.ts';

export type ConsoleBankId = 'statics' | 'secondary' | 'visuals' | 'mx3-squid' | 'materials-exports';

export type ConsoleDisclosureMode = 'basic' | 'advanced';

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

const PROVENANCE_SHORT_TAG: Readonly<Record<ParameterSourceKind, string>> = Object.freeze({
    experiment: 'EXP',
    'literature-benchmark': 'BENCH',
    'secondary-citation': 'CITE',
    'micromagnetic-fit': 'FIT',
    dft: 'DFT',
    'derived-conversion': 'CONV',
    assumed: 'ASSUM',
    'author-thesis-setup': 'THESIS',
    unmeasured: 'NULL',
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

/**
 * Computes a clean instrument register increment/decrement in the active display unit.
 * Never clamps or alters out-of-range user-typed magnitudes; only refuses to cross
 * hard non-physical sign boundaries (e.g. stepping M_s <= 0) when stepping downward.
 */
function computeSmartRegisterStep(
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
        if (direction < 0 && !supportsSignFlip) {
            return null;
        }
        const zeroStep = coarseShift ? 1 : 0.1;
        return direction * zeroStep;
    }

    const absVal = Math.abs(currentNum);
    const decadeExp = Math.floor(Math.log10(absVal) + 1e-12);
    let step = Math.pow(10, coarseShift ? decadeExp : decadeExp - 1);

    let nextRaw = currentNum + direction * step;
    if (!supportsSignFlip) {
        if (!allowZero && nextRaw <= 0) {
            // Step down smoothly into the lower decade (e.g. 1.0 -> 0.9) without hitting <= 0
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

export type BadgeTone = 'ok' | 'warn' | 'fail' | 'accent' | 'muted';

export interface ConsoleBadgeProps {
    readonly prefix: string;
    readonly label?: ComponentChildren;
    readonly tone?: BadgeTone;
    readonly className?: string;
}

export function ConsoleBadge(props: ConsoleBadgeProps): JSX.Element {
    const tone = props.tone ?? 'muted';
    const toneClass =
        tone === 'ok'
            ? 'border border-foreground text-foreground bg-background'
            : tone === 'warn'
              ? 'border border-dashed border-accent text-accent bg-background'
              : tone === 'fail'
                ? 'border-2 border-foreground text-foreground font-bold bg-background'
                : tone === 'accent'
                  ? 'border border-accent text-accent bg-background'
                  : 'border border-border text-text-muted bg-background';

    return (
        <span
            class={`inline-flex items-center gap-1 flex-wrap max-w-full rounded px-1.5 py-0.5 font-mono text-[11px] leading-tight tabular-nums ${toneClass}${props.className ? ` ${props.className}` : ''}`}
        >
            <span class="shrink-0">[{props.prefix}]</span>
            {props.label !== undefined && props.label !== null ? (
                <span class="min-w-0 break-words">{props.label}</span>
            ) : null}
        </span>
    );
}

export interface CopyTextButtonProps {
    readonly copyText: string;
    readonly label?: ComponentChildren;
    readonly ariaLabel?: string;
    readonly className?: string;
}

export function CopyTextButton(props: CopyTextButtonProps): JSX.Element {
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
                'border border-border rounded bg-background px-1.5 py-0.5 font-mono text-[11px] text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer'
            }
        >
            {copied ? (
                <Bi en="[COPIED]" zh="[已复制]" />
            ) : (
                (props.label ?? <Bi en="[COPY]" zh="[复制]" />)
            )}
        </button>
    );
}

export interface DeltaCellProps {
    readonly delta: QuantityDeltaResult | undefined;
    readonly displayUnit?: string;
}

export function DeltaCell(props: DeltaCellProps): JSX.Element {
    const d = props.delta;
    if (!d || !d.comparable || d.absDelta === null) {
        return <span class="font-mono text-[11px] tabular-nums text-text-muted">--</span>;
    }
    if (d.direction === 'unchanged' || d.absDelta === 0) {
        return <span class="font-mono text-[11px] tabular-nums text-text-muted">= 0 (0.00%)</span>;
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
    const dirGlyph = d.direction === 'up' ? '^' : 'v';

    return (
        <span class="font-mono text-[11px] font-semibold tabular-nums text-accent">
            {dirGlyph} {absStr} ({pctStr})
        </span>
    );
}

function formatRoundedDisplay(val: number): string {
    if (!Number.isFinite(val) || val === 0) return '0';
    return formatDisplayNumber(Number(val.toPrecision(5)));
}

export function RegisterTableHead(props: {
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
            class="hidden sm:grid sm:grid-cols-[minmax(7.75rem,36%)_minmax(0,1fr)] sm:divide-x sm:divide-border border-b border-border bg-surface font-mono text-[10px] uppercase tracking-wider text-foreground"
        >
            <div class="px-2 py-1 font-semibold">
                <Bi en="Register" zh="寄存器" />
                {showProv ? (
                    <span class="ml-1">
                        (<Bi en="Prov" zh="溯源" />)
                    </span>
                ) : null}
            </div>
            <div class="px-2 py-1 font-semibold">
                <Bi en="Value & Unit (Up/Down Step)" zh="数值与单位 (方向键步进)" />
                {showSi ? (
                    <span class="ml-1">
                        / <Bi en="SI" zh="SI 值" />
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

export interface RegisterInputRowProps {
    readonly store: CalculatorStore;
    readonly fieldKey: CalculatorFieldKey;
    readonly showProvenance?: boolean;
    readonly showSiPreview?: boolean;
    readonly showDelta?: boolean;
    readonly compactLabel?: BilingualCopy;
    readonly customHint?: BilingualCopy;
}

export function RegisterInputRow(props: RegisterInputRowProps): JSX.Element {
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
        // Never overwrite invalid or empty drafts
        if (field.validationError.value !== null) return;
        const raw = field.displayText.value.trim();
        if (raw.length === 0) return;
        const parsed = Number(raw);
        if (!Number.isFinite(parsed)) return;

        const dir: 1 | -1 = e.key === 'ArrowUp' ? 1 : -1;
        const stepped = computeSmartRegisterStep(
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
    const selectableUnits = spec.supportedUnits.filter((u) => u.length > 0);

    const provTag =
        showProv && !isCarriedOver && !isUnmeasured ? (
            prov !== undefined ? (
                <ConsoleBadge
                    prefix={PROVENANCE_SHORT_TAG[prov.source]}
                    tone={prov.source === 'unmeasured' ? 'fail' : 'muted'}
                />
            ) : (
                <ConsoleBadge prefix="REG" tone="muted" />
            )
        ) : null;

    const activeLabel = props.compactLabel ?? spec.label;

    return (
        <div
            class={`grid grid-cols-1 sm:grid-cols-[minmax(7.75rem,36%)_minmax(0,1fr)] sm:divide-x sm:divide-border bg-background ${rowAccentRule}`}
        >
            {/* Tier 1: Register symbol + provenance status + muted bilingual label */}
            <div class="px-2 pt-1.5 pb-0.5 sm:py-1.5 min-w-0 flex flex-col justify-center">
                <div class="flex items-center gap-1 flex-wrap">
                    <span class="font-mono text-xs font-bold text-foreground">
                        {spec.symbolAscii}
                    </span>
                    {isCarriedOver ? <ConsoleBadge prefix="CARRIED" tone="warn" /> : null}
                    {isUnmeasured ? <ConsoleBadge prefix="NULL" tone="fail" /> : null}
                    {provTag}
                </div>
                <div class="text-[11px] leading-tight text-text-muted break-words">
                    <Bi text={activeLabel} />
                </div>
                {props.customHint ? (
                    <div class="text-[10px] font-mono text-text-muted mt-0.5 break-words">
                        <Bi text={props.customHint} />
                    </div>
                ) : null}
            </div>

            {/* Tier 2 + Tier 3: Wide composite [numeric input | +/- | inline unit] control */}
            <div class="px-2 pt-0.5 pb-1.5 sm:py-1.5 min-w-0 flex flex-col justify-center">
                <div
                    class={`flex items-stretch rounded bg-background min-w-0 ${
                        err !== null
                            ? 'border-2 border-foreground'
                            : 'border border-border focus-within:border-accent focus-within:outline-2 focus-within:outline-accent focus-within:-outline-offset-1'
                    }`}
                >
                    <input
                        type="text"
                        value={field.displayText.value}
                        inputMode={attrs.inputMode}
                        autoComplete="off"
                        spellcheck={false}
                        placeholder={
                            isUnmeasured
                                ? pickBilingual(biCopy('NULL', '未测 NULL'), locale)
                                : '--'
                        }
                        aria-label={`${spec.symbolAscii} (${pickBilingual(spec.label, locale)})`}
                        aria-invalid={err !== null ? 'true' : 'false'}
                        onFocus={() => field.onFocus()}
                        onKeyDown={(e) => handleInputKeyDown(e as unknown as KeyboardEvent)}
                        onInput={(e) => {
                            field.onInput((e.currentTarget as HTMLInputElement).value);
                        }}
                        onBlur={() => field.onBlur()}
                        class="flex-1 min-w-[6.75rem] w-full border-0 bg-transparent px-1.5 py-1 font-mono text-[13px] font-semibold tabular-nums text-foreground focus:outline-none"
                    />
                    {attrs.supportsSignFlip ? (
                        <button
                            type="button"
                            onClick={() => field.flipSign()}
                            title={pickBilingual(
                                biCopy(
                                    `Flip +/- sign for ${spec.symbolAscii}`,
                                    `翻转 ${spec.symbolAscii} 正负号`,
                                ),
                                locale,
                            )}
                            aria-label={`Flip sign for ${spec.symbolAscii}`}
                            class="shrink-0 border-l border-border bg-surface px-1.5 py-1 font-mono text-[11px] font-semibold text-foreground hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            +/-
                        </button>
                    ) : null}
                    <div class="shrink-0 border-l border-border bg-surface px-1 py-0.5 flex items-center">
                        {selectableUnits.length > 1 ? (
                            <select
                                aria-label={`Unit override for ${spec.symbolAscii}`}
                                value={unit}
                                onChange={(e) => {
                                    const nextU = (e.currentTarget as HTMLSelectElement).value;
                                    field.setUnitOverride(nextU || null);
                                }}
                                class="border-0 bg-surface px-0.5 py-0.5 font-mono text-[11px] font-medium text-foreground hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                            >
                                {selectableUnits.map((u) => (
                                    <option key={u} value={u}>
                                        {u}
                                    </option>
                                ))}
                            </select>
                        ) : unit ? (
                            <UnitLabel
                                unit={unit}
                                className="px-0.5 font-mono text-[11px] font-medium text-foreground"
                            />
                        ) : (
                            <span class="px-0.5 font-mono text-[11px] font-medium text-foreground">
                                1
                            </span>
                        )}
                    </div>
                </div>

                {err !== null ? (
                    <div
                        role="alert"
                        class="mt-1 flex items-start gap-1.5 border-l-2 border-foreground pl-1.5 font-mono text-[11px] leading-snug text-foreground"
                    >
                        <ConsoleBadge prefix="ERR" tone="fail" />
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
                                    class="inline-flex items-center gap-1 text-left font-mono text-[11px] tabular-nums text-text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-accent min-w-0 break-words cursor-pointer"
                                >
                                    <SiPreviewText preview={preview} />
                                    {siCopied ? (
                                        <span class="text-accent font-semibold">[OK]</span>
                                    ) : null}
                                </button>
                            ) : (
                                <span class="font-mono text-[11px] tabular-nums text-text-muted">
                                    [SI: NULL]
                                </span>
                            )
                        ) : null}
                        {showDelta && comp !== null ? (
                            <DeltaCell delta={inputDelta} displayUnit={unit} />
                        ) : null}
                    </div>
                ) : null}
            </div>
        </div>
    );
}

export interface CompactMeshCellProps {
    readonly store: CalculatorStore;
    readonly fieldKey: CalculatorFieldKey;
    readonly shortLabel: BilingualCopy;
    readonly showSiPreview?: boolean;
    readonly showDelta?: boolean;
}

export function CompactMeshCell(props: CompactMeshCellProps): JSX.Element {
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
    const selectableUnits = spec.supportedUnits.filter((u) => u.length > 0);

    const handleInputKeyDown = (e: KeyboardEvent): void => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        if (field.validationError.value !== null) return;
        const raw = field.displayText.value.trim();
        if (raw.length === 0) return;
        const parsed = Number(raw);
        if (!Number.isFinite(parsed)) return;

        const dir: 1 | -1 = e.key === 'ArrowUp' ? 1 : -1;
        const stepped = computeSmartRegisterStep(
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
        <div class="px-2 py-1.5 bg-background min-w-0 flex flex-col justify-center">
            <div class="flex items-baseline justify-between gap-1.5 mb-0.5 min-w-0">
                <span class="font-mono text-xs font-bold text-foreground shrink-0">
                    {spec.symbolAscii}
                </span>
                <span class="text-[11px] leading-tight text-text-muted break-words text-right">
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
                    value={field.displayText.value}
                    inputMode={attrs.inputMode}
                    autoComplete="off"
                    spellcheck={false}
                    placeholder="--"
                    aria-label={`${spec.symbolAscii} (${pickBilingual(spec.label, locale)})`}
                    aria-invalid={err !== null ? 'true' : 'false'}
                    onFocus={() => field.onFocus()}
                    onKeyDown={(e) => handleInputKeyDown(e as unknown as KeyboardEvent)}
                    onInput={(e) => {
                        field.onInput((e.currentTarget as HTMLInputElement).value);
                    }}
                    onBlur={() => field.onBlur()}
                    class="flex-1 min-w-[6.75rem] w-full border-0 bg-transparent px-1.5 py-1 font-mono text-[13px] font-semibold tabular-nums text-foreground focus:outline-none"
                />
                <div class="shrink-0 border-l border-border bg-surface px-1 py-0.5 flex items-center">
                    {selectableUnits.length > 1 ? (
                        <select
                            aria-label={`Unit override for ${spec.symbolAscii}`}
                            value={unit}
                            onChange={(e) => {
                                const nextU = (e.currentTarget as HTMLSelectElement).value;
                                field.setUnitOverride(nextU || null);
                            }}
                            class="border-0 bg-surface px-0.5 py-0.5 font-mono text-[11px] font-medium text-foreground hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            {selectableUnits.map((u) => (
                                <option key={u} value={u}>
                                    {u}
                                </option>
                            ))}
                        </select>
                    ) : unit ? (
                        <UnitLabel
                            unit={unit}
                            className="px-0.5 font-mono text-[11px] font-medium text-foreground"
                        />
                    ) : (
                        <span class="px-0.5 font-mono text-[11px] font-medium text-foreground">
                            1
                        </span>
                    )}
                </div>
            </div>

            {err !== null ? (
                <div
                    role="alert"
                    class="mt-1 flex items-start gap-1 border-l-2 border-foreground pl-1 font-mono text-[11px] leading-snug text-foreground"
                >
                    <ConsoleBadge prefix="ERR" tone="fail" />
                    <span class="min-w-0 break-words">
                        <Bi text={err.message} />
                    </span>
                </div>
            ) : null}

            {showSi && preview !== null ? (
                <div class="mt-0.5 font-mono text-[10px] tabular-nums text-text-muted break-words">
                    <SiPreviewText preview={preview} />
                </div>
            ) : null}
            {showDelta && comp !== null ? (
                <div class="mt-0.5">
                    <DeltaCell delta={inputDelta} displayUnit={unit} />
                </div>
            ) : null}
        </div>
    );
}

export function ReadoutTableHead(props: {
    readonly showSi?: boolean;
    readonly showDelta?: boolean;
}): JSX.Element {
    const showSi = props.showSi === true;
    const showDelta = props.showDelta === true;
    return (
        <div
            aria-hidden="true"
            class="hidden sm:grid sm:grid-cols-[minmax(0,58%)_minmax(6.75rem,42%)] sm:divide-x sm:divide-border border-b border-border bg-surface font-mono text-[10px] uppercase tracking-wider text-foreground"
        >
            <div class="px-2 py-1 font-semibold">
                <Bi en="Quantity" zh="物理量" />
            </div>
            <div class="px-2 py-1 font-semibold">
                <Bi en="Readout" zh="当前读数" />
                {showSi ? (
                    <span class="ml-1">
                        / <Bi en="SI" zh="SI 值" />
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

export interface ReadoutRowProps {
    readonly store: CalculatorStore;
    readonly symbol: string;
    readonly label: BilingualCopy;
    readonly quantity: QuantityResult | null | undefined;
    readonly siUnit: string;
    readonly engUnit?: string;
    readonly deltaKey?: string;
    readonly showSi?: boolean;
    readonly showDelta?: boolean;
}

export function ReadoutRow(props: ReadoutRowProps): JSX.Element {
    const { store, symbol, label, quantity, siUnit, engUnit, deltaKey } = props;
    const showSi = props.showSi === true;
    const showDelta = props.showDelta === true;
    const isEng = store.unitSystem.value === 'engineering';
    const activeUnit = isEng && engUnit !== undefined ? engUnit : siUnit;
    const comp = showDelta ? store.activeSnapshotComparison.value : null;
    const delta = deltaKey ? comp?.outputDeltas[deltaKey] : undefined;

    const [copied, setCopied] = useState(false);

    if (!quantity || quantity.status !== 'ok' || quantity.value === null) {
        const prefix = quantity?.status === 'invalid' ? 'INV' : 'N/A';
        const tone: BadgeTone = quantity?.status === 'invalid' ? 'fail' : 'muted';
        return (
            <div class="grid grid-cols-1 sm:grid-cols-[minmax(0,58%)_minmax(6.75rem,42%)] sm:divide-x sm:divide-border bg-background">
                <div class="px-2 pt-1.5 pb-0.5 sm:py-1.5 min-w-0">
                    <div class="font-mono text-xs font-bold text-foreground">{symbol}</div>
                    <div class="text-[11px] leading-tight text-text-muted break-words">
                        <Bi text={label} />
                    </div>
                </div>
                <div class="px-2 pb-1.5 sm:py-1.5 min-w-0 flex items-center justify-between gap-1.5 flex-wrap">
                    <div class="flex items-center gap-1 flex-wrap min-w-0">
                        <ConsoleBadge prefix={prefix} tone={tone} />
                        {quantity?.reason ? (
                            <span class="font-mono text-[11px] text-text-muted break-words">
                                {quantity.reason}
                            </span>
                        ) : null}
                    </div>
                    {showDelta && comp !== null ? (
                        <DeltaCell delta={delta} displayUnit={activeUnit} />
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
        <div class="grid grid-cols-1 sm:grid-cols-[minmax(0,58%)_minmax(6.75rem,42%)] sm:divide-x sm:divide-border bg-background">
            <div class="px-2 pt-1.5 pb-0.5 sm:py-1.5 min-w-0 flex flex-col justify-center">
                <div class="font-mono text-xs font-bold text-foreground">{symbol}</div>
                <div class="text-[11px] text-text-muted leading-tight break-words">
                    <Bi text={label} />
                </div>
            </div>

            <div class="px-2 pt-0.5 pb-1.5 sm:py-1.5 min-w-0 flex flex-col justify-center">
                <div class="flex items-baseline gap-1.5 flex-wrap">
                    <span class="font-mono text-[13px] font-bold tabular-nums text-foreground">
                        {dispStr}
                    </span>
                    {activeUnit ? (
                        <UnitLabel
                            unit={activeUnit}
                            className="font-mono text-[11px] text-text-muted"
                        />
                    ) : (
                        <span class="font-mono text-[11px] text-text-muted">1</span>
                    )}
                </div>
                {showSi ? (
                    <div class="mt-0.5">
                        <button
                            type="button"
                            onClick={handleCopy}
                            class="text-left font-mono text-[11px] tabular-nums text-text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-accent min-w-0 break-words cursor-pointer"
                            aria-label={`Copy full-precision SI value for ${symbol} (${fullSiCopyStr})`}
                        >
                            <span>SI: {siDispStr}</span>
                            {siUnit ? (
                                <>
                                    {' '}
                                    <UnitLabel unit={siUnit} />
                                </>
                            ) : null}
                            {copied ? (
                                <span class="ml-1 text-accent font-semibold">[OK]</span>
                            ) : null}
                        </button>
                    </div>
                ) : null}
                {showDelta && comp !== null ? (
                    <div class="mt-0.5">
                        <DeltaCell delta={delta} displayUnit={activeUnit} />
                    </div>
                ) : null}
            </div>
        </div>
    );
}

/**
 * Surfaces CARRIED-over and NULL (unmeasured) partial-preset provenance indicators
 * immediately in both BASIC and ADV modes whenever a partial-fill preset is active.
 * Renders `null` on complete single-source presets (zero vertical space on initial load).
 */
export function ProvenanceOverlayBanner(props: {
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
            class="border border-border rounded bg-background px-2.5 py-2 space-y-1 font-mono text-xs min-w-0"
        >
            <div class="flex items-center justify-between gap-2 flex-wrap">
                <div class="flex items-center gap-2 flex-wrap min-w-0">
                    {carried.length > 0 ? (
                        <span class="inline-flex items-center gap-1 flex-wrap min-w-0">
                            <ConsoleBadge prefix="CARRIED" tone="warn" />
                            <span class="text-[11px] text-foreground break-words">
                                {carried.join(', ')}
                            </span>
                        </span>
                    ) : null}
                    {unmeasured.length > 0 ? (
                        <span class="inline-flex items-center gap-1 flex-wrap min-w-0">
                            <ConsoleBadge prefix="NULL" tone="fail" />
                            <span class="text-[11px] text-foreground break-words">
                                {unmeasured.join(', ')}
                            </span>
                        </span>
                    ) : null}
                </div>

                {onOpenMaterialsModal ? (
                    <button
                        type="button"
                        onClick={onOpenMaterialsModal}
                        class="border border-border rounded bg-background px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer shrink-0"
                    >
                        <Bi en="Inspect Provenance" zh="查看文献溯源" />
                    </button>
                ) : null}
            </div>

            {showMixed && mixedNotice ? (
                <div class="border-l-2 border-l-accent pl-2 text-[11px] space-y-0.5 min-w-0">
                    <div class="font-semibold text-foreground break-words">
                        <Bi text={mixedNotice.headline} />
                    </div>
                    <div class="text-text-muted break-words">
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

export function ZeroAssumptionGateBanner(props: {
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
                    <ConsoleBadge
                        prefix={anyBlocked ? 'PROMOTION GATE: ACTION REQUIRED' : 'GATE: CONFIRMED'}
                        tone={anyBlocked ? 'warn' : 'ok'}
                    />
                    <span class="font-mono text-xs font-semibold text-foreground">
                        <Bi
                            en="Zero-Assumption Parameter Promotion Gate"
                            zh="零静默假设参数晋升门禁"
                        />
                    </span>
                </div>
                <div class="flex items-center gap-1.5 flex-wrap font-mono text-[11px]">
                    <ConsoleBadge
                        prefix={`STATICS:${rCore.ready ? 'OK' : 'WAIT'}`}
                        tone={rCore.ready ? 'ok' : 'warn'}
                    />
                    <ConsoleBadge
                        prefix={`MX3:${rMx3.ready ? 'OK' : 'WAIT'}`}
                        tone={rMx3.ready ? 'ok' : 'warn'}
                    />
                    <ConsoleBadge
                        prefix={`SKYRMION:${rSk.ready ? 'OK' : 'WAIT'}`}
                        tone={rSk.ready ? 'ok' : 'warn'}
                    />
                </div>
            </div>

            {rCore.prompt ? (
                <p class="m-0 font-mono text-[11px] text-foreground break-words">
                    [1D STATICS] <Bi text={rCore.prompt} />
                </p>
            ) : null}
            {rMx3.prompt && (!rCore.prompt || rMx3.prompt.en !== rCore.prompt.en) ? (
                <p class="m-0 font-mono text-[11px] text-foreground break-words">
                    [.MX3 CODEGEN] <Bi text={rMx3.prompt} />
                </p>
            ) : null}
            {rSk.prompt &&
            (!rCore.prompt || rSk.prompt.en !== rCore.prompt.en) &&
            (!rMx3.prompt || rSk.prompt.en !== rMx3.prompt.en) ? (
                <p class="m-0 font-mono text-[11px] text-foreground break-words">
                    [SKYRMION] <Bi text={rSk.prompt} />
                </p>
            ) : null}

            <div class="flex items-center gap-1.5 flex-wrap">
                {needsZeroD ? (
                    <button
                        type="button"
                        onClick={() => store.confirmAssumptions({ assumeZeroDmi: true })}
                        class="bg-accent text-background border border-accent rounded px-2 py-1 font-mono text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                    >
                        <Bi en="Confirm Assume D = 0" zh="显式确认按 D = 0 处理" />
                    </button>
                ) : null}

                {needsZeroAlpha ? (
                    <button
                        type="button"
                        onClick={() => store.confirmAssumptions({ assumeZeroAlpha: true })}
                        class="bg-accent text-background border border-accent rounded px-2 py-1 font-mono text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                    >
                        <Bi
                            en="Confirm Assume alpha = 0 (1D Statics)"
                            zh="显式确认一维静磁按 alpha = 0 处理"
                        />
                    </button>
                ) : null}

                {needsGammaFallback ? (
                    <>
                        <button
                            type="button"
                            onClick={() =>
                                store.confirmAssumptions({ fallbackGammaMode: 'mumax3' })
                            }
                            class="bg-accent text-background border border-accent rounded px-2 py-1 font-mono text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi
                                en="Confirm Fallback GammaLL: MuMax3"
                                zh="确认采用 MuMax3 默认旋磁比"
                            />
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                store.confirmAssumptions({ fallbackGammaMode: 'codata' })
                            }
                            class="border border-border rounded bg-background px-2 py-1 font-mono text-xs font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi
                                en="Confirm Fallback GammaLL: CODATA"
                                zh="确认采用 CODATA 自由电子旋磁比"
                            />
                        </button>
                    </>
                ) : null}

                {needsMagSign ? (
                    <>
                        <button
                            type="button"
                            onClick={() => store.confirmAssumptions({ magnitudeSign: 1 })}
                            class="bg-accent text-background border border-accent rounded px-2 py-1 font-mono text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Confirm Chirality Sign +|D|" zh="显式确认手性符号 +|D|" />
                        </button>
                        <button
                            type="button"
                            onClick={() => store.confirmAssumptions({ magnitudeSign: -1 })}
                            class="border border-border rounded bg-background px-2 py-1 font-mono text-xs font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Confirm Chirality Sign -|D|" zh="显式确认手性符号 -|D|" />
                        </button>
                    </>
                ) : null}

                {store.confirmedZeroDmi.value ? (
                    <button
                        type="button"
                        onClick={() => store.confirmAssumptions({ assumeZeroDmi: false })}
                        class="border border-border rounded bg-background px-2 py-0.5 font-mono text-[11px] text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        [ASSUMED D=0: REVOKE]
                    </button>
                ) : null}

                {store.confirmedZeroAlpha.value ? (
                    <button
                        type="button"
                        onClick={() => store.confirmAssumptions({ assumeZeroAlpha: false })}
                        class="border border-border rounded bg-background px-2 py-0.5 font-mono text-[11px] text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        [ASSUMED alpha=0: REVOKE]
                    </button>
                ) : null}

                {store.confirmedFallbackGamma.value !== null ? (
                    <button
                        type="button"
                        onClick={() => store.confirmAssumptions({ fallbackGammaMode: null })}
                        class="border border-border rounded bg-background px-2 py-0.5 font-mono text-[11px] text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        [FALLBACK GAMMA={store.confirmedFallbackGamma.value}: REVOKE]
                    </button>
                ) : null}
            </div>
        </div>
    );
}

export function StaleResultBanner(props: {
    readonly guard: StaleResultGuard<Record<string, unknown>>;
    readonly onRecommit: () => void;
    readonly ctaLabel: BilingualCopy;
}): JSX.Element | null {
    const isStale = props.guard.isStale.value;
    const changed = props.guard.changedKeys.value;
    if (!isStale || changed.length === 0) {
        return null;
    }

    return (
        <div
            role="status"
            class="border border-dashed border-accent rounded bg-background px-2.5 py-2 flex items-center justify-between gap-2 flex-wrap"
        >
            <div class="flex items-center gap-2 flex-wrap min-w-0">
                <ConsoleBadge prefix="STALE" tone="warn" />
                <span class="font-mono text-xs text-foreground break-words">
                    <Bi
                        en="Inputs modified since last Tier-2 commit:"
                        zh="自上次第二层计算提交以来已变更的寄存器:"
                    />{' '}
                    <code class="text-accent font-semibold">{changed.join(', ')}</code>
                </span>
            </div>
            <button
                type="button"
                onClick={props.onRecommit}
                class="bg-accent text-background border border-accent rounded px-2.5 py-1 font-mono text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer shrink-0"
            >
                <Bi text={props.ctaLabel} />
            </button>
        </div>
    );
}
