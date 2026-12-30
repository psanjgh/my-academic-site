/**
 * Core Interactive Primitives for `/dev-tools/calc-final` (`FinalPrimitives.tsx`).
 *
 * Includes:
 * - Monochrome border-differentiated status pills (`FinalPill`, zero `shadow-*`)
 * - Live 3-state `K_u1` physical indicator (`Ku1PhysicalStateHint`)
 * - Live DMI chirality indicator under MuMax3 Lifshitz vs BLS (`DmiChiralityStateHint`)
 * - Inline-unit `FinalInputRow` with `(i)` 3-section physics info popover, `(SI)` bottom
 *   dropdown option, dimensionless hygiene, and non-clamping `ArrowUp`/`ArrowDown` stepping
 * - Compact mesh pair cell (`FinalMeshPairCell`) with per-axis `(i)` discretization guide
 * - Single-column `FinalReadoutRow` and `FinalKpiBox` with lazy-loaded `(i)` popover
 * - Architectural `LabSubTabStrip` Workspace Module Deck (`data-lab-subtool-nav`)
 * - `CollapsibleDrawer`, `ZeroAssumptionGateBanner`, `ProvenanceNoticeBanner`, `StaleResultBanner`
 */

import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Bi, biCopy, pickBilingual } from '../../../utils/calculator/bi.ts';
import { localeSignal } from '../../../utils/calculator/runtime.ts';
import type { QuantityDeltaResult } from '../../../utils/calculator/snapshots.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type {
    BilingualCopy,
    CalculatorFieldKey,
    StaleResultGuard,
} from '../../../utils/calculator/types.ts';
import {
    convertFromSi,
    formatDisplayNumber,
    formatSiScientificNumber,
    formatUnitOptionLabel,
    isDimensionlessFieldSpec,
} from '../../../utils/calculator/units.ts';
import type { ParameterSourceKind } from '../../../utils/micromag/materialsExplorer.ts';
import type { QuantityResult } from '../../../utils/micromag/types.ts';
import {
    ChemUnit,
    FIELD_KEY_TO_INFO_ID,
    MathSym,
    RichBiProse,
    SiPreview,
    type DerivedInfoId,
} from './MathTokens.tsx';
import { finalAsyncViews, useFinalAsyncViewsVersion } from './asyncViewLoader.ts';
import {
    FIELD_TO_EXPLORER_KEY,
    copyToClipboardSafe,
    formatQuantityForDisplay,
    formatScalarReadout,
    localizeQuantityInvalidity,
    type FinalBadgeTone,
} from './finalTypes.ts';

export const BTN_PRIMARY =
    'cf-btn inline-flex items-center justify-center gap-1.5 h-8 bg-accent text-background border border-accent rounded px-3 font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap';

export const BTN_SECONDARY =
    'cf-btn inline-flex items-center justify-center gap-1.5 h-8 bg-background text-foreground border border-border rounded px-2.5 hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap';

export const BTN_SMALL =
    'cf-btn inline-flex items-center justify-center gap-1 h-7 bg-background text-foreground border border-border rounded px-2 text-xs hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap';

export const BTN_SMALL_PRIMARY =
    'cf-btn inline-flex items-center justify-center gap-1 h-7 bg-accent text-background border border-accent rounded px-2.5 text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap';

export const BTN_JUMP = 'cf-jump-link';

/**
 * Shared module-level coordinator for `(i)` parameter info popovers across inputs and
 * outputs, backed by native Preact `useState` subscriptions and a single global `Escape`
 * listener so at most one popover is open at a time with deterministic keyboard dismissal.
 */
let activePopoverSlotKey: string | null = null;
let activePopoverTriggerEl: HTMLButtonElement | null = null;
const popoverListeners = new Set<() => void>();
let escapeListenerAttached = false;

function onGlobalPopoverKeyDown(ev: KeyboardEvent): void {
    if (ev.key === 'Escape' && activePopoverSlotKey !== null) {
        ev.stopPropagation();
        const triggerToFocus = activePopoverTriggerEl;
        setActivePopoverSlot(null);
        triggerToFocus?.focus({ preventScroll: true });
    }
}

function setActivePopoverSlot(
    nextKey: string | null,
    triggerEl?: HTMLButtonElement | null,
): void {
    if (activePopoverSlotKey === nextKey) return;
    activePopoverSlotKey = nextKey;
    activePopoverTriggerEl = nextKey !== null ? (triggerEl ?? null) : null;
    if (typeof window !== 'undefined') {
        if (activePopoverSlotKey !== null && !escapeListenerAttached) {
            window.addEventListener('keydown', onGlobalPopoverKeyDown);
            escapeListenerAttached = true;
        } else if (activePopoverSlotKey === null && escapeListenerAttached) {
            window.removeEventListener('keydown', onGlobalPopoverKeyDown);
            escapeListenerAttached = false;
        }
    }
    for (const fn of Array.from(popoverListeners)) {
        fn();
    }
}

let nextPopoverInstanceSeq = 0;

function usePopoverSlot(
    slotPrefix: string,
    triggerRef?: { current: HTMLButtonElement | null },
): {
    readonly slotKey: string;
    readonly isOpen: boolean;
    readonly toggle: () => void;
    readonly close: () => void;
} {
    const slotKeyRef = useRef<string | null>(null);
    if (slotKeyRef.current === null) {
        nextPopoverInstanceSeq += 1;
        slotKeyRef.current = `${slotPrefix}-${nextPopoverInstanceSeq}`;
    }
    const slotKey = slotKeyRef.current;
    const [isOpen, setIsOpen] = useState(() => activePopoverSlotKey === slotKey);

    useEffect(() => {
        const sync = (): void => {
            setIsOpen(activePopoverSlotKey === slotKey);
        };
        popoverListeners.add(sync);
        sync();
        return () => {
            popoverListeners.delete(sync);
            if (activePopoverSlotKey === slotKey) {
                setActivePopoverSlot(null);
            }
        };
    }, [slotKey]);

    return {
        slotKey,
        isOpen,
        toggle: () => {
            setActivePopoverSlot(
                activePopoverSlotKey === slotKey ? null : slotKey,
                triggerRef?.current ?? null,
            );
        },
        close: () => {
            if (activePopoverSlotKey === slotKey) {
                setActivePopoverSlot(null);
            }
        },
    };
}

/**
 * Standard `(i)` trigger button that warms the lazy `MathSemantics` dictionary chunk on
 * hover/focus and toggles the unified 3-section parameter reference card on click.
 */
export function InfoTriggerButton(props: {
    readonly infoId: DerivedInfoId;
    readonly isOpen: boolean;
    readonly ariaLabel: string;
    readonly onToggle: () => void;
    readonly buttonRef?: { current: HTMLButtonElement | null };
}): JSX.Element {
    return (
        <button
            ref={props.buttonRef}
            type="button"
            data-info-trigger={props.infoId}
            aria-expanded={props.isOpen ? 'true' : 'false'}
            aria-controls={props.isOpen ? `cf-eq-card-${props.infoId}` : undefined}
            aria-label={props.ariaLabel}
            onPointerEnter={() => finalAsyncViews.warm('info-popover')}
            onFocus={() => finalAsyncViews.warm('info-popover')}
            onClick={props.onToggle}
            class={`inline-flex items-center justify-center w-[18px] h-[18px] rounded-full border text-[11px] leading-none cursor-pointer focus-visible:outline-2 focus-visible:outline-accent shrink-0 ${
                props.isOpen
                    ? 'border-accent bg-accent text-background font-semibold'
                    : 'border-border bg-background text-text-muted hover:border-accent hover:text-accent'
            }`}
        >
            <span
                style={{
                    fontFamily: 'Georgia, "Times New Roman", serif',
                    fontStyle: 'italic',
                }}
            >
                i
            </span>
        </button>
    );
}

/**
 * Lazy-mounted wrapper for `DerivedEquationCard` so the 144-entry bilingual `(i)` reference
 * dictionary is excluded from the initial `/dev-tools/calc-final` synchronous JS closure.
 */
export function LazyDerivedEquationCard(props: {
    readonly infoId: DerivedInfoId;
    readonly statusDetail?: BilingualCopy | null;
    readonly onClose: () => void;
}): JSX.Element {
    useFinalAsyncViewsVersion();

    useEffect(() => {
        if (!finalAsyncViews.getResolved('info-popover')) {
            void finalAsyncViews.load('info-popover').catch(() => {
                // Error is captured in finalAsyncViews.getError('info-popover') for UI retry.
            });
        }
    }, [props.infoId]);

    const CardComp = finalAsyncViews.getResolved('info-popover');
    if (CardComp) {
        return (
            <CardComp
                infoId={props.infoId}
                statusDetail={props.statusDetail ?? null}
                onClose={props.onClose}
            />
        );
    }

    const loadErr = finalAsyncViews.getError('info-popover');
    if (loadErr !== null) {
        return (
            <div
                id={`cf-eq-card-${props.infoId}`}
                role="region"
                class="cf-info-popover mt-2 border border-border rounded bg-surface p-2.5 flex items-center justify-between gap-2 flex-wrap text-xs"
            >
                <span class="text-foreground">
                    <Bi
                        en="Failed to load parameter reference dictionary."
                        zh="加载参数物理释义字典失败。"
                    />
                </span>
                <button
                    type="button"
                    onClick={() => {
                        void finalAsyncViews.retry('info-popover').catch(() => {});
                    }}
                    class={BTN_SMALL}
                >
                    <Bi en="Retry" zh="重试" />
                </button>
            </div>
        );
    }

    return (
        <div
            id={`cf-eq-card-${props.infoId}`}
            role="region"
            aria-busy="true"
            class="cf-info-popover mt-2 border border-border rounded bg-surface p-2.5 text-xs text-text-muted cf-skeleton-pulse"
        >
            <Bi en="Loading parameter reference..." zh="正在载入参数定义与物理约定..." />
        </div>
    );
}

/**
 * Viewport-clamped floating `(i)` popover container (`width: min(calc(100vw - 24px), 27.5rem)` = up to 440px).
 * Eliminates inline flex-row clipping (e.g., Chinese `a_0 / d_nn` row) and narrow-column cramping
 * (e.g., `m(r)` header, 3-col mesh/PBC cells, KPI grids) across Chromium, Firefox, and WebKit.
 * Uses flat 1px architectural border (`0` `shadow-*` utilities).
 */
export function FloatingInfoPopoverPanel(props: {
    readonly infoId: DerivedInfoId;
    readonly anchorRef: { current: HTMLElement | null };
    readonly statusDetail?: BilingualCopy | null;
    readonly onClose: () => void;
}): JSX.Element {
    const panelRef = useRef<HTMLDivElement | null>(null);
    const [boxStyle, setBoxStyle] = useState<{
        readonly top: number;
        readonly left: number;
        readonly width: number;
    }>(() => {
        if (typeof window === 'undefined') {
            return { top: 64, left: 16, width: 400 };
        }
        const vw = Math.max(280, window.innerWidth);
        const vh = Math.max(240, window.innerHeight);
        const w = Math.min(440, Math.max(256, vw - 24));
        const rect = props.anchorRef.current?.getBoundingClientRect();
        if (!rect) {
            return { top: 72, left: Math.max(12, Math.round((vw - w) / 2)), width: w };
        }
        const rawLeft = rect.left - 8;
        const clampedLeft = Math.min(Math.max(12, rawLeft), Math.max(12, vw - w - 12));
        const estH = Math.min(220, Math.max(120, vh - 24));
        const maxTop = Math.max(12, vh - estH - 12);
        const top = Math.min(Math.max(12, rect.bottom + 6), maxTop);
        return { top: Math.round(top), left: Math.round(clampedLeft), width: Math.round(w) };
    });

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const updatePosition = (): void => {
            const anchor = props.anchorRef.current;
            if (!anchor) return;
            const vw = Math.max(280, window.innerWidth);
            const vh = Math.max(240, window.innerHeight);
            const w = Math.min(440, Math.max(256, vw - 24));
            const rect = anchor.getBoundingClientRect();
            const rawPanelH = panelRef.current?.offsetHeight ?? 210;
            const effectivePanelH = Math.min(rawPanelH, Math.max(120, vh - 24));
            const maxTop = Math.max(12, vh - effectivePanelH - 12);
            const clampedLeft = Math.min(Math.max(12, rect.left - 8), Math.max(12, vw - w - 12));
            let nextTop = rect.bottom + 6;
            if (nextTop > maxTop) {
                const aboveTop = rect.top - 6 - effectivePanelH;
                if (aboveTop >= 12 && aboveTop <= maxTop) {
                    nextTop = aboveTop;
                } else {
                    nextTop = Math.min(Math.max(12, nextTop), maxTop);
                }
            }
            nextTop = Math.min(Math.max(12, nextTop), maxTop);
            setBoxStyle({
                top: Math.round(nextTop),
                left: Math.round(clampedLeft),
                width: Math.round(w),
            });
        };

        updatePosition();
        const rafId = window.requestAnimationFrame(updatePosition);
        const onPointerDownOutside = (ev: PointerEvent): void => {
            const target = ev.target as Node | null;
            if (!target) return;
            if (panelRef.current?.contains(target)) return;
            if (props.anchorRef.current?.contains(target)) return;
            props.onClose();
        };

        window.addEventListener('resize', updatePosition, { passive: true });
        window.addEventListener('scroll', updatePosition, { capture: true, passive: true });
        document.addEventListener('pointerdown', onPointerDownOutside, true);
        let ro: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined' && panelRef.current) {
            ro = new ResizeObserver(() => updatePosition());
            ro.observe(panelRef.current);
        }
        return () => {
            window.cancelAnimationFrame(rafId);
            window.removeEventListener('resize', updatePosition);
            window.removeEventListener('scroll', updatePosition, true);
            document.removeEventListener('pointerdown', onPointerDownOutside, true);
            ro?.disconnect();
        };
    }, [props.infoId]);

    return (
        <div
            ref={panelRef}
            data-floating-info-popover={props.infoId}
            class="cf-floating-popover fixed z-50 overflow-y-auto"
            style={{
                top: `${boxStyle.top}px`,
                left: `${boxStyle.left}px`,
                width: `${boxStyle.width}px`,
                maxWidth: 'calc(100vw - 24px)',
                maxHeight: 'calc(100vh - 24px)',
            }}
        >
            <LazyDerivedEquationCard
                infoId={props.infoId}
                statusDetail={props.statusDetail ?? null}
                onClose={props.onClose}
            />
        </div>
    );
}

const PROVENANCE_SHORT_TAG: Readonly<Record<ParameterSourceKind, BilingualCopy>> = Object.freeze({
    experiment: biCopy('Exp', '实验'),
    'literature-benchmark': biCopy('Benchmark', '基准'),
    'secondary-citation': biCopy('Cited', '转引'),
    'micromagnetic-fit': biCopy('Fit', '拟合'),
    dft: biCopy('DFT', '第一性原理'),
    'derived-conversion': biCopy('Derived', '换算'),
    assumed: biCopy('Assumed', '假设'),
    'author-thesis-setup': biCopy('Setup', '设定'),
    unmeasured: biCopy('Not in Paper', '文献未测'),
});

/**
 * Clean human-readable labels for `FinalInputRow` where `<MathSym />` already renders
 * the formatted symbol above the subtitle, eliminating duplicate raw ASCII identifiers
 * (`gamma_h`, `R_tex`, `B_z`, `B_ext`, `Lx..Lz`, `Nx..Nz`, `dx..dz`, `FixDt`, `m(T)`)
 * without modifying shared `units.ts` specs used by `v1..v5`.
 */
const FINAL_FIELD_LABEL_OVERRIDES: Readonly<Partial<Record<CalculatorFieldKey, BilingualCopy>>> =
    Object.freeze({
        K_u1: biCopy('Uniaxial Anisotropy', '单轴磁晶各向异性'),
        g_factor: biCopy('Land\u00e9 Factor', '朗德旋磁因子'),
        Lx: biCopy('Prism Length (x)', '棱柱长度 (x)'),
        Ly: biCopy('Prism Width (y)', '棱柱宽度 (y)'),
        Lz: biCopy('Prism Thickness (z)', '棱柱厚度 (z)'),
        Nx: biCopy('Grid Cell Count (x)', '网格单元数 (x)'),
        Ny: biCopy('Grid Cell Count (y)', '网格单元数 (y)'),
        Nz: biCopy('Grid Cell Count (z)', '网格单元数 (z)'),
        dx: biCopy('Cell Step Size (x)', '网格步长 (x)'),
        dy: biCopy('Cell Step Size (y)', '网格步长 (y)'),
        dz: biCopy('Cell Step Size (z)', '网格步长 (z)'),
        B_z: biCopy('Out-of-Plane Bias Field', '面外偏置磁感应强度'),
        B_ext: biCopy('Static Bias Field', '静态偏置磁场'),
        dt: biCopy('Fixed Integration Time Step', '固定时间积分步长'),
        callen_m: biCopy('Reduced Magnetization Ratio', '约化磁化强度比值'),
        m: biCopy('Topological Vorticity Integer', '拓扑涡度整数'),
        helicity_deg: biCopy('Helicity Offset Angle (\u00b0)', '螺旋度偏移角 (\u00b0)'),
        R_tex: biCopy('Characteristic Texture Radius (nm)', '自旋织构特征半径 (nm)'),
        topo_Nx: biCopy('Sampling Grid Cells (x)', '织构采样网格数 (x)'),
        topo_Ny: biCopy('Sampling Grid Cells (y)', '织构采样网格数 (y)'),
        topo_Lx: biCopy('Sampling Window Width (x)', '织构采样窗口宽度 (x)'),
        topo_Ly: biCopy('Sampling Window Height (y)', '织构采样窗口高度 (y)'),
    });

const MU_0_SI = 4 * Math.PI * 1e-7;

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

export function FinalPill(props: {
    readonly children: ComponentChildren;
    readonly tone?: FinalBadgeTone;
    readonly className?: string;
}): JSX.Element {
    const tone = props.tone ?? 'muted';
    const toneClass =
        tone === 'ok'
            ? 'border border-foreground text-foreground bg-background'
            : tone === 'warn'
              ? 'border border-dashed border-accent text-accent bg-background'
              : tone === 'fail'
                ? 'border-2 border-foreground text-foreground bg-background font-semibold'
                : tone === 'accent'
                  ? 'border border-accent text-accent bg-background'
                  : 'border border-border text-text-muted bg-background';

    return (
        <span
            class={`cf-pill inline-flex items-center gap-1 flex-wrap max-w-full rounded px-1.5 py-0.5 text-[11.5px] leading-tight ${toneClass}${props.className ? ` ${props.className}` : ''}`}
        >
            {props.children}
        </span>
    );
}

export function FinalCopyButton(props: {
    readonly copyText: string;
    readonly label?: ComponentChildren;
    readonly ariaLabel?: string;
    readonly className?: string;
}): JSX.Element {
    const [copied, setCopied] = useState(false);

    const handleCopy = (): void => {
        void copyToClipboardSafe(props.copyText).then((ok) => {
            if (ok) {
                setCopied(true);
                setTimeout(() => setCopied(false), 1300);
            }
        });
    };

    return (
        <button
            type="button"
            onClick={handleCopy}
            aria-label={props.ariaLabel ?? `Copy ${props.copyText}`}
            class={props.className ?? BTN_SMALL}
        >
            {copied ? (
                <Bi en="Copied" zh="已复制" />
            ) : (
                (props.label ?? <Bi en="Copy" zh="复制" />)
            )}
        </button>
    );
}

export function FinalDeltaSpan(props: {
    readonly delta: QuantityDeltaResult | undefined;
    readonly displayUnit?: string;
    readonly compact?: boolean;
}): JSX.Element | null {
    const d = props.delta;
    if (!d || !d.comparable || d.absDelta === null) {
        return null;
    }
    const compactCls = props.compact ? ' cf-delta-compact' : ' text-[11px]';
    if (d.direction === 'unchanged' || d.absDelta === 0) {
        return (
            <span
                data-delta-dir="unchanged"
                class={`cf-delta cf-delta-flat${compactCls} inline-flex items-center gap-0.5`}
            >
                = 0%
            </span>
        );
    }

    const scaledAbs =
        props.displayUnit && props.displayUnit.length > 0 && props.displayUnit !== '1'
            ? (convertFromSi(d.absDelta, props.displayUnit) ?? d.absDelta)
            : d.absDelta;
    const signPrefix = scaledAbs > 0 ? '+' : '';
    const absStr = `${signPrefix}${formatDisplayNumber(Number(scaledAbs.toPrecision(4)))}`;
    const pctDigits = props.compact
        ? d.percentDelta !== null && Math.abs(d.percentDelta) >= 100
            ? 0
            : 1
        : 2;
    const pctStr =
        d.percentDelta !== null
            ? `${d.percentDelta > 0 ? '+' : ''}${d.percentDelta.toFixed(pctDigits)}%`
            : d.zeroBaselineNonZeroDelta
              ? props.compact
                  ? absStr
                  : `${absStr} (from 0)`
              : absStr;
    const isUp = d.direction === 'up';
    const dirGlyph = isUp ? '\u25b2' : '\u25bc';
    const toneCls = isUp ? 'cf-delta-up' : 'cf-delta-down';

    return (
        <span
            data-delta-dir={d.direction}
            class={`cf-delta ${toneCls}${compactCls} inline-flex items-center gap-0.5`}
        >
            {dirGlyph} {pctStr}
            {!props.compact && d.percentDelta !== null ? ` (${absStr})` : ''}
        </span>
    );
}

/**
 * Live 3-state physical hint next to `K_u1` comparing uniaxial anisotropy against
 * demagnetizing energy density `K_d = 1/2 mu_0 M_s^2` (or active 3D prism `K_eff`).
 */
export function Ku1PhysicalStateHint(props: {
    readonly store: CalculatorStore;
}): JSX.Element | null {
    const { store } = props;
    const ku1 = store.fields.K_u1.siValue.value;
    const ms = store.fields.M_s.siValue.value;
    if (ku1 === null || !Number.isFinite(ku1)) {
        return null;
    }

    const statics = store.coreStatics.value;
    const kdVal =
        statics?.K_d.status === 'ok' && statics.K_d.value !== null
            ? statics.K_d.value
            : ms !== null && Number.isFinite(ms) && ms > 0
              ? 0.5 * MU_0_SI * ms * ms
              : null;

    const kEffVal =
        statics?.K_eff.status === 'ok' && statics.K_eff.value !== null
            ? statics.K_eff.value
            : kdVal !== null
              ? ku1 - kdVal
              : null;

    if (ku1 < 0) {
        return (
            <div
                data-ku1-state="easy-plane"
                class="cf-hint mt-1 flex items-start gap-1.5 text-[11.5px] text-text-muted leading-snug"
            >
                <span
                    aria-hidden="true"
                    class="mt-[0.38em] inline-block w-1.5 h-1.5 rounded-full bg-text-muted shrink-0"
                />
                <span class="min-w-0">
                    <Bi en="Easy-plane (" zh="易面各向异性 (" />
                    <MathSym symbol="K_u1" /> &lt; 0)
                </span>
            </div>
        );
    }

    if (ku1 === 0) {
        if (kEffVal !== null && kEffVal > 0) {
            return (
                <div
                    data-ku1-state="pma"
                    class="cf-hint mt-1 flex items-start gap-1.5 text-[11.5px] text-accent leading-snug"
                >
                    <span
                        aria-hidden="true"
                        class="mt-[0.38em] inline-block w-1.5 h-1.5 rounded-full bg-accent shrink-0"
                    />
                    <span class="min-w-0">
                        <Bi en="Shape-driven easy-axis (" zh="形状退磁垂直易轴 (" />
                        <MathSym symbol="K_u1" /> = 0, <MathSym symbol="K_eff" /> &gt; 0)
                    </span>
                </div>
            );
        }
        if (kEffVal !== null && kEffVal === 0) {
            return (
                <div
                    data-ku1-state="compensated"
                    class="cf-hint mt-1 flex items-start gap-1.5 text-[11.5px] text-text-muted leading-snug"
                >
                    <span
                        aria-hidden="true"
                        class="mt-[0.38em] inline-block w-1.5 h-1.5 rounded-full bg-text-muted shrink-0"
                    />
                    <span class="min-w-0">
                        <Bi en="Shape-compensated (" zh="各向同性/退磁补偿 (" />
                        <MathSym symbol="K_u1" /> = 0, <MathSym symbol="K_eff" /> = 0)
                    </span>
                </div>
            );
        }
        return (
            <div
                data-ku1-state="easy-plane"
                class="cf-hint mt-1 flex items-start gap-1.5 text-[11.5px] text-text-muted leading-snug"
            >
                <span
                    aria-hidden="true"
                    class="mt-[0.38em] inline-block w-1.5 h-1.5 rounded-full bg-text-muted shrink-0"
                />
                <span class="min-w-0">
                    <Bi en="Shape easy-plane (" zh="形状退磁易面 (" />
                    <MathSym symbol="K_u1" /> = 0, <MathSym symbol="K_eff" /> &lt; 0)
                </span>
            </div>
        );
    }

    if (kEffVal !== null && kEffVal > 0) {
        return (
            <div
                data-ku1-state="pma"
                class="cf-hint mt-1 flex items-start gap-1.5 text-[11.5px] text-accent leading-snug"
            >
                <span
                    aria-hidden="true"
                    class="mt-[0.38em] inline-block w-1.5 h-1.5 rounded-full bg-accent shrink-0"
                />
                <span class="min-w-0">
                    <Bi en="Perpendicular easy-axis (PMA, " zh="垂直易轴 (PMA, " />
                    <MathSym symbol="K_eff" /> &gt; 0)
                </span>
            </div>
        );
    }

    if (kEffVal !== null && kEffVal <= 0) {
        const isThinFilm = store.demagMode.value === 'thin-film';
        return (
            <div
                data-ku1-state="weak-easy-axis"
                class="cf-hint mt-1 flex items-start gap-1.5 text-[11.5px] text-foreground leading-snug"
            >
                <span
                    aria-hidden="true"
                    class="mt-[0.38em] inline-block w-1.5 h-1.5 rounded-full bg-foreground shrink-0"
                />
                <span class="min-w-0">
                    {isThinFilm ? (
                        <>
                            <Bi
                                en="Weak easy-axis / demag-dominated easy-plane (0 < "
                                zh="弱易轴/退磁主导易面 (0 < "
                            />
                            <MathSym symbol="K_u1" /> {'\u2264'} <MathSym symbol="K_d" />)
                        </>
                    ) : (
                        <>
                            <Bi
                                en="Weak easy-axis overridden by 3D shape demag (0 < "
                                zh="弱易轴被三维形状退磁抵消 (0 < "
                            />
                            <MathSym symbol="K_u1" />, <MathSym symbol="K_eff" /> {'\u2264'} 0)
                        </>
                    )}
                </span>
            </div>
        );
    }

    return null;
}

/**
 * Live chirality hint next to `D_ind` under the active DMI sign convention
 * (`MuMax3 Lifshitz` vs `BLS Cycloid`), reading exact `cycloidHandedness`,
 * `neelDirection`, and `corePolarity` from `store.chiralityPreview.value`.
 */
export function DmiChiralityStateHint(props: {
    readonly store: CalculatorStore;
}): JSX.Element | null {
    const { store } = props;
    const rawD = store.fields.D_ind.siValue.value;
    if (rawD === null || !Number.isFinite(rawD)) {
        return null;
    }

    const preview = store.chiralityPreview.value;
    const conv = store.dmiSignConvention.value;
    const convTag = conv === 'mumax3-lifshitz' ? 'MuMax3' : 'BLS';

    if (preview.requiresExplicitSignConfirmation) {
        return (
            <div
                data-dmi-state="magnitude-only"
                class="cf-hint mt-1 flex items-start gap-1.5 text-[11.5px] text-accent leading-snug"
            >
                <span
                    aria-hidden="true"
                    class="mt-[0.38em] inline-block w-1.5 h-1.5 rounded-full bg-accent shrink-0"
                />
                <span class="min-w-0">
                    <Bi
                        en="Magnitude |D| only: confirm +|D| or -|D| sign"
                        zh="仅含幅值 |D|：请确认 +|D| 或 -|D| 手性符号"
                    />
                </span>
            </div>
        );
    }

    if (rawD === 0 || preview.effectiveMuMax3Dind === 0) {
        return (
            <div
                data-dmi-state="zero"
                class="cf-hint mt-1 flex items-start gap-1.5 text-[11.5px] text-text-muted leading-snug"
            >
                <span
                    aria-hidden="true"
                    class="mt-[0.38em] inline-block w-1.5 h-1.5 rounded-full bg-text-muted shrink-0"
                />
                <span class="min-w-0">
                    <Bi
                        en="Zero interfacial DMI (achiral Bloch / Néel)"
                        zh="零界面 DMI（无手性对称畴壁）"
                    />
                </span>
            </div>
        );
    }

    const isLeftCycloid = preview.cycloidHandedness === 'left-handed';
    const isOutwardNeel = preview.neelDirection === 'outward';
    const polStr = preview.corePolarity === 1 ? 'p=+1' : 'p=\u22121';
    const stateAttr = `${isLeftCycloid ? 'left-handed' : 'right-handed'}-${
        isOutwardNeel ? 'outward' : 'inward'
    }`;
    const enLabel = `${isLeftCycloid ? 'Left-handed' : 'Right-handed'} ${
        isOutwardNeel ? 'outward' : 'inward'
    } N\u00e9el (${polStr}, ${convTag})`;
    const zhLabel = `${isLeftCycloid ? '左旋摆线' : '右旋摆线'} · ${
        isOutwardNeel ? '向外' : '向内'
    } N\u00e9el 壁 (${polStr}, ${convTag})`;

    return (
        <div
            data-dmi-state={stateAttr}
            class="cf-hint mt-1 flex items-start gap-1.5 text-[11.5px] text-accent leading-snug"
        >
            <span
                aria-hidden="true"
                class="mt-[0.38em] inline-block w-1.5 h-1.5 rounded-full bg-accent shrink-0"
            />
            <span class="min-w-0">
                <Bi en={enLabel} zh={zhLabel} />
            </span>
        </div>
    );
}

/**
 * Live chirality hint next to `D_bulk` under MuMax3 bulk Lifshitz DMI (`Dbulk`),
 * matching `solveSkyrmionVariational` (`a2 = -p * d_bulk * I_DMI`).
 */
export function BulkDmiChiralityStateHint(props: {
    readonly store: CalculatorStore;
}): JSX.Element | null {
    const { store } = props;
    const rawDbulk = store.fields.D_bulk.siValue.value;
    if (rawDbulk === null || !Number.isFinite(rawDbulk)) {
        return null;
    }
    if (
        rawDbulk !== 0 &&
        store.dmiSignState.value === 'magnitude-only' &&
        !store.magnitudeSignConfirmed.value
    ) {
        return (
            <div
                data-dbulk-state="magnitude-only"
                class="cf-hint mt-1 flex items-start gap-1.5 text-[11.5px] text-accent leading-snug"
            >
                <span
                    aria-hidden="true"
                    class="mt-[0.38em] inline-block w-1.5 h-1.5 rounded-full bg-accent shrink-0"
                />
                <span class="min-w-0">
                    <Bi
                        en="Magnitude |D| only: confirm +|D| or -|D| sign"
                        zh="仅含幅值 |D|：请确认 +|D| 或 -|D| 手性符号"
                    />
                </span>
            </div>
        );
    }
    const effDbulk =
        rawDbulk !== 0 &&
        store.dmiSignState.value === 'magnitude-only' &&
        store.magnitudeSignConfirmed.value
            ? Math.abs(rawDbulk) * store.magnitudeSignChoice.value
            : rawDbulk;

    if (effDbulk === 0) {
        return (
            <div
                data-dbulk-state="zero"
                class="cf-hint mt-1 flex items-start gap-1.5 text-[11.5px] text-text-muted leading-snug"
            >
                <span
                    aria-hidden="true"
                    class="mt-[0.38em] inline-block w-1.5 h-1.5 rounded-full bg-text-muted shrink-0"
                />
                <span class="min-w-0">
                    <Bi
                        en="Zero bulk DMI (achiral Bloch / Néel)"
                        zh="零体相 DMI（无手性对称畴壁）"
                    />
                </span>
            </div>
        );
    }

    const p = store.skyrmionPolarity.value;
    const isRightHelix = effDbulk > 0;
    const favorsCcw = -p * effDbulk > 0;
    const polStr = p === 1 ? 'p=+1' : 'p=\u22121';
    const enLabel = `${isRightHelix ? 'Right-handed' : 'Left-handed'} Bloch, ${
        favorsCcw ? 'CCW (+90\u00b0' : 'CW (\u221290\u00b0'
    }, ${polStr}, MuMax3)`;
    const zhLabel = `${isRightHelix ? '右旋' : '左旋'}体相螺旋 · ${
        favorsCcw ? '逆时针 Bloch (+90\u00b0' : '顺时针 Bloch (\u221290\u00b0'
    }, ${polStr}, MuMax3)`;

    return (
        <div
            data-dbulk-state={isRightHelix ? 'right-handed-bloch' : 'left-handed-bloch'}
            class="cf-hint mt-1 flex items-start gap-1.5 text-[11.5px] text-accent leading-snug"
        >
            <span
                aria-hidden="true"
                class="mt-[0.38em] inline-block w-1.5 h-1.5 rounded-full bg-accent shrink-0"
            />
            <span class="min-w-0">
                <Bi en={enLabel} zh={zhLabel} />
            </span>
        </div>
    );
}

export interface FinalInputRowProps {
    readonly store: CalculatorStore;
    readonly fieldKey: CalculatorFieldKey;
    readonly infoId?: DerivedInfoId;
    readonly compactLabel?: BilingualCopy;
    readonly stacked?: boolean;
    readonly showProvenance?: boolean;
    readonly showSiPreview?: boolean;
    readonly showDelta?: boolean;
    readonly inlineHint?: ComponentChildren;
    readonly labelAction?: ComponentChildren;
    readonly onAfterValidUserInput?: (nextSi: number | null) => void;
}

export function FinalInputRow(props: FinalInputRowProps): JSX.Element {
    const { store, fieldKey } = props;
    const showProv = props.showProvenance === true;
    const showDelta = props.showDelta === true;
    const field = store.fields[fieldKey];
    const spec = field.spec;
    const isDimensionless = isDimensionlessFieldSpec(spec);
    const showSi = props.showSiPreview === true && !isDimensionless;
    const unit = field.displayUnit.value;
    const preview = field.siPreview.value;
    const err = field.validationError.value;
    const attrs = field.inputAttributes.value;
    const locale = localeSignal.value;

    const resolvedInfoId = props.infoId ?? FIELD_KEY_TO_INFO_ID[fieldKey];
    const infoBtnRef = useRef<HTMLButtonElement | null>(null);
    const popover = usePopoverSlot(`in-${fieldKey}`, infoBtnRef);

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
        void copyToClipboardSafe(preview.copyText).then((ok) => {
            if (ok) {
                setSiCopied(true);
                setTimeout(() => setSiCopied(false), 1100);
            }
        });
    };

    const handleInputKeyDown = (e: KeyboardEvent): void => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        // Never overwrite or clamp typed out-of-range/invalid drafts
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
        const canonicalSiOpt = spec.category === 'angle-deg' ? 'rad' : spec.siUnit;
        const useSiSci =
            spec.category !== 'integer' &&
            spec.category !== 'temperature' &&
            (store.unitSystem.value === 'si' || (!isDimensionless && unit === canonicalSiOpt));
        const res = field.onInput(
            useSiSci ? formatSiScientificNumber(stepped, 12) : formatDisplayNumber(stepped),
        );
        if (res.ok) {
            props.onAfterValidUserInput?.(res.siValue);
        }
    };

    const rowAccentRule = isCarriedOver
        ? 'border-l-2 border-l-accent'
        : isUnmeasured
          ? 'border-l-2 border-l-border'
          : '';

    const comp = showDelta ? store.activeSnapshotComparison.value : null;
    const inputDelta = comp?.inputDeltas[fieldKey];

    const selectableUnits = isDimensionless
        ? []
        : spec.supportedUnits.filter((u) => u.length > 0 && u !== '1');
    const hasDropdown = selectableUnits.length > 1;
    const hasStaticUnit = !isDimensionless && selectableUnits.length === 1;

    const provTag =
        showProv && !isCarriedOver && !isUnmeasured && prov !== undefined ? (
            <FinalPill tone="muted">
                <Bi text={PROVENANCE_SHORT_TAG[prov.source]} />
            </FinalPill>
        ) : null;

    const activeLabel =
        props.compactLabel ?? FINAL_FIELD_LABEL_OVERRIDES[fieldKey] ?? spec.label;
    const isStacked = props.stacked === true;

    return (
        <div
            data-field-row={fieldKey}
            class={`grid ${
                isStacked
                    ? 'grid-cols-1'
                    : 'grid-cols-1 sm:grid-cols-[minmax(10.5rem,42%)_minmax(0,1fr)]'
            } bg-background ${rowAccentRule}`}
        >
            <div
                class={`px-2.5 pt-1.5 pb-0.5 ${
                    isStacked ? '' : 'sm:py-1 sm:border-r sm:border-border'
                } min-w-0 flex flex-col justify-center`}
            >
                <div class="flex items-center justify-between gap-1.5 flex-wrap">
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <MathSym symbol={fieldKey} className="text-[14px] text-foreground" />
                        {resolvedInfoId !== undefined ? (
                            <InfoTriggerButton
                                buttonRef={infoBtnRef}
                                infoId={resolvedInfoId}
                                isOpen={popover.isOpen}
                                ariaLabel={`Explain ${spec.symbolAscii}`}
                                onToggle={popover.toggle}
                            />
                        ) : null}
                        {isCarriedOver ? (
                            <FinalPill tone="warn">
                                <Bi en="Carried" zh="承接" />
                            </FinalPill>
                        ) : null}
                        {isUnmeasured ? (
                            <FinalPill tone="muted">
                                <Bi en="Not in Paper" zh="文献未测" />
                            </FinalPill>
                        ) : null}
                        {provTag}
                    </div>
                    {props.labelAction ?? null}
                </div>
                <div class="cf-label text-text-muted break-words">
                    <Bi text={activeLabel} />
                </div>
            </div>

            <div class="px-2.5 pt-0.5 pb-1 sm:py-1 min-w-0 flex flex-col justify-center">
                <div
                    class={`flex items-stretch rounded overflow-hidden bg-background min-w-0 ${
                        err !== null
                            ? 'border-2 border-foreground'
                            : 'border border-border focus-within:border-accent focus-within:outline-2 focus-within:outline-accent focus-within:-outline-offset-1'
                    }`}
                >
                    <input
                        type="text"
                        data-cf-field={fieldKey}
                        value={field.displayText.value}
                        inputMode={attrs.inputMode}
                        autoComplete="off"
                        spellcheck={false}
                        placeholder={
                            isUnmeasured
                                ? pickBilingual(biCopy('Not reported', '文献未报道'), locale)
                                : '--'
                        }
                        aria-label={`${spec.symbolAscii} (${pickBilingual(activeLabel, locale)})`}
                        aria-invalid={err !== null ? 'true' : 'false'}
                        onFocus={() => field.onFocus()}
                        onKeyDown={(e) => handleInputKeyDown(e as unknown as KeyboardEvent)}
                        onInput={(e) => {
                            const res = field.onInput((e.currentTarget as HTMLInputElement).value);
                            if (res.ok) {
                                props.onAfterValidUserInput?.(res.siValue);
                            } else if (res.isEmpty) {
                                props.onAfterValidUserInput?.(null);
                            }
                        }}
                        onBlur={() => field.onBlur()}
                        class="cf-input flex-1 min-w-[4.5rem] w-full border-0 bg-transparent px-2 py-1 text-foreground focus:outline-none"
                    />
                    {attrs.supportsSignFlip ? (
                        <button
                            type="button"
                            onClick={() => {
                                field.flipSign();
                                props.onAfterValidUserInput?.(field.siValue.value);
                            }}
                            title={pickBilingual(
                                biCopy(
                                    `Flip sign for ${spec.symbolAscii}`,
                                    `翻转 ${spec.symbolAscii} 正负号`,
                                ),
                                locale,
                            )}
                            aria-label={`Flip sign for ${spec.symbolAscii}`}
                            class="cf-btn shrink-0 border-l border-border bg-surface px-2 py-1 text-xs text-foreground hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            {'\u00b1'}
                        </button>
                    ) : null}
                    {hasDropdown ? (
                        <select
                            data-cf-unit-select={fieldKey}
                            aria-label={`Unit for ${spec.symbolAscii}`}
                            value={unit}
                            onChange={(e) =>
                                field.setUnitOverride(
                                    (e.currentTarget as HTMLSelectElement).value,
                                )
                            }
                            class="cf-unit cf-select shrink-0 border-l border-border bg-surface pl-2 py-1 text-foreground focus:outline-none cursor-pointer"
                        >
                            {selectableUnits.map((u) => (
                                <option key={u} value={u}>
                                    {formatUnitOptionLabel(u, spec)}
                                </option>
                            ))}
                        </select>
                    ) : hasStaticUnit ? (
                        <span class="shrink-0 inline-flex items-center border-l border-border bg-surface px-2.5 py-1 text-text-muted">
                            <ChemUnit unit={unit} />
                        </span>
                    ) : null}
                </div>

                {props.inlineHint ?? null}

                {err !== null ? (
                    <div role="alert" class="mt-1 text-xs text-foreground font-medium">
                        <Bi text={err.message} />
                    </div>
                ) : null}

                {showSi && preview !== null && err === null ? (
                    <div class="mt-1 flex items-center justify-between gap-2 flex-wrap text-xs text-text-muted">
                        <button
                            type="button"
                            onClick={handleCopySi}
                            title={pickBilingual(
                                biCopy('Click to copy SI value', '点击复制 SI 数值'),
                                locale,
                            )}
                            aria-label={`Copy SI value for ${spec.symbolAscii}`}
                            class="cf-code text-left text-text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            {siCopied ? (
                                <span class="text-accent font-medium">
                                    <Bi en="Copied SI" zh="已复制 SI" />
                                </span>
                            ) : (
                                <SiPreview preview={preview} />
                            )}
                        </button>
                        {showDelta && comp !== null ? (
                            <FinalDeltaSpan delta={inputDelta} displayUnit={unit} />
                        ) : null}
                    </div>
                ) : showDelta && comp !== null && err === null ? (
                    <div class="mt-1 flex justify-end">
                        <FinalDeltaSpan delta={inputDelta} displayUnit={unit} />
                    </div>
                ) : null}
            </div>

            {popover.isOpen && resolvedInfoId !== undefined ? (
                <FloatingInfoPopoverPanel
                    infoId={resolvedInfoId}
                    anchorRef={infoBtnRef}
                    onClose={() => {
                        popover.close();
                        infoBtnRef.current?.focus({ preventScroll: true });
                    }}
                />
            ) : null}
        </div>
    );
}

/**
 * Compact paired cell-spacing + grid-count control `(dx, Nx)`, `(dy, Ny)`, `(dz, Nz)`
 * for the Core Simulation Design mesh block, with per-axis `(i)` discretization popover.
 */
export function FinalMeshPairCell(props: {
    readonly store: CalculatorStore;
    readonly stepKey: 'dx' | 'dy' | 'dz';
    readonly countKey: 'Nx' | 'Ny' | 'Nz';
    readonly axisLabel: ComponentChildren;
}): JSX.Element {
    const { store, stepKey, countKey, axisLabel } = props;
    const stepField = store.fields[stepKey];
    const countField = store.fields[countKey];
    const stepSpec = stepField.spec;
    const stepUnit = stepField.displayUnit.value;
    const stepErr = stepField.validationError.value;
    const countErr = countField.validationError.value;

    const meshInfoId: DerivedInfoId =
        stepKey === 'dx' ? 'in_mesh_x' : stepKey === 'dy' ? 'in_mesh_y' : 'in_mesh_z';
    const infoBtnRef = useRef<HTMLButtonElement | null>(null);
    const popover = usePopoverSlot(`mesh-${stepKey}`, infoBtnRef);

    const handleStepKeyDown = (
        fieldKey: 'dx' | 'dy' | 'dz' | 'Nx' | 'Ny' | 'Nz',
        e: KeyboardEvent,
    ): void => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        const ctrl = store.fields[fieldKey];
        if (ctrl.validationError.value !== null) return;
        const raw = ctrl.displayText.value.trim();
        if (!raw) return;
        const parsed = Number(raw);
        if (!Number.isFinite(parsed)) return;
        const stepped = computeSmartStep(
            fieldKey,
            parsed,
            e.key === 'ArrowUp' ? 1 : -1,
            e.shiftKey,
            false,
        );
        if (stepped === null) return;
        e.preventDefault();
        const cSpec = ctrl.spec;
        const cUnit = ctrl.displayUnit.value;
        const useSiSci =
            cSpec.category !== 'integer' &&
            (store.unitSystem.value === 'si' ||
                (!isDimensionlessFieldSpec(cSpec) && cUnit === cSpec.siUnit));
        ctrl.onInput(
            useSiSci ? formatSiScientificNumber(stepped, 12) : formatDisplayNumber(stepped),
        );
    };

    const selectableUnits = stepSpec.supportedUnits.filter((u) => u.length > 0 && u !== '1');

    return (
        <div data-mesh-cell={stepKey} class="px-2 py-1.5 space-y-1 min-w-0 bg-background">
            <div class="flex items-center justify-between gap-1 text-xs text-text-muted">
                <span class="font-medium text-foreground">{axisLabel}</span>
                <span class="inline-flex items-center gap-1">
                    <span>
                        <MathSym symbol={stepKey} /> / <MathSym symbol={countKey} />
                    </span>
                    <InfoTriggerButton
                        buttonRef={infoBtnRef}
                        infoId={meshInfoId}
                        isOpen={popover.isOpen}
                        ariaLabel={`Explain ${stepKey} and ${countKey}`}
                        onToggle={popover.toggle}
                    />
                </span>
            </div>

            {/* Cell spacing dx / dy / dz */}
            <div
                class={`flex items-stretch rounded overflow-hidden bg-background min-w-0 ${
                    stepErr !== null
                        ? 'border-2 border-foreground'
                        : 'border border-border focus-within:border-accent'
                }`}
            >
                <input
                    type="text"
                    data-cf-field={stepKey}
                    value={stepField.displayText.value}
                    inputMode={stepField.inputAttributes.value.inputMode}
                    autoComplete="off"
                    spellcheck={false}
                    aria-label={`${stepSpec.symbolAscii} cell size`}
                    aria-invalid={stepErr !== null ? 'true' : 'false'}
                    onFocus={() => stepField.onFocus()}
                    onKeyDown={(e) => handleStepKeyDown(stepKey, e as unknown as KeyboardEvent)}
                    onInput={(e) =>
                        stepField.onInput((e.currentTarget as HTMLInputElement).value)
                    }
                    onBlur={() => stepField.onBlur()}
                    class="cf-input flex-1 min-w-[3.25rem] w-full border-0 bg-transparent px-1.5 py-0.5 text-foreground focus:outline-none"
                />
                <select
                    data-cf-unit-select={stepKey}
                    aria-label={`Unit for ${stepSpec.symbolAscii}`}
                    value={stepUnit}
                    onChange={(e) =>
                        stepField.setUnitOverride((e.currentTarget as HTMLSelectElement).value)
                    }
                    class="cf-unit cf-select shrink-0 border-l border-border bg-surface pl-1.5 py-0.5 text-foreground focus:outline-none cursor-pointer"
                >
                    {selectableUnits.map((u) => (
                        <option key={u} value={u}>
                            {formatUnitOptionLabel(u, stepSpec)}
                        </option>
                    ))}
                </select>
            </div>

            {/* Grid cell count Nx / Ny / Nz (pure integer, zero unit dropdown, zero '1' suffix) */}
            <div
                class={`flex items-stretch rounded overflow-hidden bg-background min-w-0 ${
                    countErr !== null
                        ? 'border-2 border-foreground'
                        : 'border border-border focus-within:border-accent'
                }`}
            >
                <span class="shrink-0 inline-flex items-center border-r border-border bg-surface px-1.5 py-0.5 text-xs text-text-muted">
                    <MathSym symbol={countKey} />
                </span>
                <input
                    type="text"
                    data-cf-field={countKey}
                    value={countField.displayText.value}
                    inputMode="decimal"
                    autoComplete="off"
                    spellcheck={false}
                    aria-label={`${countField.spec.symbolAscii} grid cells`}
                    aria-invalid={countErr !== null ? 'true' : 'false'}
                    onFocus={() => countField.onFocus()}
                    onKeyDown={(e) => handleStepKeyDown(countKey, e as unknown as KeyboardEvent)}
                    onInput={(e) =>
                        countField.onInput((e.currentTarget as HTMLInputElement).value)
                    }
                    onBlur={() => countField.onBlur()}
                    class="cf-input flex-1 min-w-[3rem] w-full border-0 bg-transparent px-1.5 py-0.5 text-foreground focus:outline-none"
                />
            </div>

            {stepErr !== null ? (
                <div role="alert" class="text-[11px] text-foreground font-medium">
                    <Bi text={stepErr.message} />
                </div>
            ) : null}
            {countErr !== null ? (
                <div role="alert" class="text-[11px] text-foreground font-medium">
                    <Bi text={countErr.message} />
                </div>
            ) : null}

            {popover.isOpen ? (
                <FloatingInfoPopoverPanel
                    infoId={meshInfoId}
                    anchorRef={infoBtnRef}
                    onClose={() => {
                        popover.close();
                        infoBtnRef.current?.focus({ preventScroll: true });
                    }}
                />
            ) : null}
        </div>
    );
}

/**
 * Single-column key-value readout row with 3-tier numeric hierarchy and an unobtrusive
 * `i` info popover presenting its formatted equation, physical meaning, and convention notes.
 */
export function FinalReadoutRow(props: {
    readonly symbol: string;
    readonly infoId?: DerivedInfoId;
    readonly label: BilingualCopy;
    readonly quantity: QuantityResult | null | undefined;
    readonly siUnit: string;
    readonly engUnit?: string;
    readonly store: CalculatorStore;
    readonly deltaKey?: string;
    readonly showDelta?: boolean;
    readonly showSiCopy?: boolean;
    readonly openInfoId?: DerivedInfoId | null;
    readonly onToggleInfo?: (id: DerivedInfoId | null) => void;
}): JSX.Element {
    const { store, quantity, infoId } = props;
    const unitMode = store.unitSystem.value;
    const formatted = formatQuantityForDisplay(quantity, {
        siUnit: props.siUnit,
        ...(props.engUnit !== undefined ? { engUnit: props.engUnit } : {}),
        unitSystem: unitMode,
    });
    const invalidity = formatted.status !== 'ok' ? localizeQuantityInvalidity(quantity) : null;

    const infoBtnRef = useRef<HTMLButtonElement | null>(null);
    const popover = usePopoverSlot(`out-${infoId ?? props.symbol}`, infoBtnRef);
    const isInfoOpen = infoId !== undefined && popover.isOpen;

    const handleToggleInfo = (): void => {
        if (!infoId) return;
        const nextOpen = !popover.isOpen;
        popover.toggle();
        props.onToggleInfo?.(nextOpen ? infoId : null);
    };

    const handleCloseInfo = (): void => {
        popover.close();
        props.onToggleInfo?.(null);
        infoBtnRef.current?.focus({ preventScroll: true });
    };

    const showDelta = props.showDelta === true;
    const comp = showDelta ? store.activeSnapshotComparison.value : null;
    const outDelta =
        comp && props.deltaKey ? comp.outputDeltas[props.deltaKey] : undefined;

    const [copiedSi, setCopiedSi] = useState(false);

    return (
        <div
            data-readout-row={props.symbol}
            class="px-2.5 py-1 bg-background min-w-0"
        >
            <div class="flex items-baseline justify-between gap-1.5 min-w-0">
                <div class="min-w-0 flex items-center gap-1 flex-wrap">
                    <MathSym symbol={props.symbol} className="text-[14px] text-foreground" />
                    <span class="cf-label text-text-muted break-words">
                        <Bi text={props.label} />
                    </span>
                    {infoId !== undefined ? (
                        <InfoTriggerButton
                            buttonRef={infoBtnRef}
                            infoId={infoId}
                            isOpen={isInfoOpen}
                            ariaLabel={`Explain ${props.symbol}`}
                            onToggle={handleToggleInfo}
                        />
                    ) : null}
                </div>

                <div class="shrink-0 flex items-baseline gap-1 text-right">
                    {formatted.status === 'ok' ? (
                        <>
                            <output
                                data-cf-kpi={props.symbol}
                                class="cf-kpi-value text-foreground"
                            >
                                {formatted.valueText}
                            </output>
                            {formatted.displayUnit ? (
                                <ChemUnit
                                    unit={formatted.displayUnit}
                                    className="text-text-muted"
                                />
                            ) : null}
                        </>
                    ) : invalidity !== null ? (
                        <output data-cf-kpi={props.symbol}>
                            <FinalPill tone={invalidity.tone}>
                                <RichBiProse text={invalidity.pill} />
                            </FinalPill>
                        </output>
                    ) : null}
                </div>
            </div>

            {(props.showSiCopy && formatted.status === 'ok' && formatted.siCopyText) ||
            (showDelta && outDelta !== undefined) ? (
                <div class="mt-0.5 flex items-center justify-between gap-2 flex-wrap">
                    {props.showSiCopy && formatted.status === 'ok' && formatted.siCopyText ? (
                        <button
                            type="button"
                            onClick={() => {
                                if (!formatted.siCopyText) return;
                                void copyToClipboardSafe(formatted.siCopyText).then((ok) => {
                                    if (ok) {
                                        setCopiedSi(true);
                                        setTimeout(() => setCopiedSi(false), 1100);
                                    }
                                });
                            }}
                            class="cf-code text-[11.5px] text-text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            {copiedSi ? (
                                <span class="text-accent">
                                    <Bi en="Copied SI" zh="已复制 SI" />
                                </span>
                            ) : (
                                <>
                                    SI: {formatted.siPreviewText ?? formatted.siCopyText}
                                    {props.siUnit && props.siUnit !== '1' ? (
                                        <>
                                            {' '}
                                            <ChemUnit unit={props.siUnit} />
                                        </>
                                    ) : null}
                                </>
                            )}
                        </button>
                    ) : (
                        <span />
                    )}
                    {showDelta && outDelta !== undefined ? (
                        <FinalDeltaSpan
                            delta={outDelta}
                            displayUnit={formatted.displayUnit}
                        />
                    ) : null}
                </div>
            ) : null}

            {isInfoOpen && infoId !== undefined ? (
                <FloatingInfoPopoverPanel
                    infoId={infoId}
                    anchorRef={infoBtnRef}
                    statusDetail={invalidity?.detail ?? null}
                    onClose={handleCloseInfo}
                />
            ) : null}
        </div>
    );
}

/**
 * Self-contained `(i)` parameter info trigger + structured 3-section popover
 * usable inside custom KPI cards and Specialized Lab scalar inputs.
 */
/**
 * Unclipped, dedicated integer Periodic Boundary Condition repeat-count cell
 * (`PBC_x`, `PBC_y`, `PBC_z`) with explicit `0 = Open BC` vs `> 0 = image repeats`
 * status and unified `(i)` physics popover (`in_PBC_x`, `in_PBC_y`, `in_PBC_z`).
 */
export function FinalPbcCell(props: {
    readonly store: CalculatorStore;
    readonly pbcKey: 'PBC_x' | 'PBC_y' | 'PBC_z';
    readonly axisLabel: BilingualCopy;
}): JSX.Element {
    const { store, pbcKey, axisLabel } = props;
    const field = store.fields[pbcKey];
    const err = field.validationError.value;
    const val = field.siValue.value ?? 0;
    const infoId = FIELD_KEY_TO_INFO_ID[pbcKey];
    const infoBtnRef = useRef<HTMLButtonElement | null>(null);
    const popover = usePopoverSlot(`pbc-${pbcKey}`, infoBtnRef);

    const applyDelta = (delta: 1 | -1): void => {
        const cur = field.siValue.value ?? 0;
        const next = Math.max(0, Math.trunc(cur) + delta);
        field.onInput(String(next));
    };

    const handleKeyDown = (e: KeyboardEvent): void => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            applyDelta(1);
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            applyDelta(-1);
        }
    };

    return (
        <div data-pbc-cell={pbcKey} class="px-2 py-1.5 space-y-1 min-w-0 bg-background">
            <div class="flex items-center justify-between gap-1 text-xs leading-tight">
                <span
                    class="inline-flex items-center gap-1 font-medium text-foreground min-w-0"
                    title={axisLabel.en}
                >
                    <MathSym symbol={pbcKey} />
                    {err === null ? (
                        <span class="cf-sublabel text-[11px] text-text-muted font-normal truncate">
                            {val === 0 ? (
                                <Bi en="(Open)" zh="(开放)" />
                            ) : (
                                <Bi
                                    en={`(\u00d7${2 * val + 1})`}
                                    zh={`(${2 * val + 1}\u955c\u50cf)`}
                                />
                            )}
                        </span>
                    ) : null}
                </span>
                <InfoTriggerButton
                    buttonRef={infoBtnRef}
                    infoId={infoId}
                    isOpen={popover.isOpen}
                    ariaLabel={`Explain ${pbcKey}`}
                    onToggle={popover.toggle}
                />
            </div>

            <div
                class={`flex items-stretch rounded overflow-hidden bg-background min-w-0 ${
                    err !== null
                        ? 'border-2 border-foreground'
                        : 'border border-border focus-within:border-accent'
                }`}
            >
                <button
                    type="button"
                    aria-label={`Decrease ${pbcKey}`}
                    disabled={val <= 0 && err === null}
                    onClick={() => applyDelta(-1)}
                    class="cf-btn shrink-0 w-6 border-r border-border bg-surface text-xs text-foreground hover:text-accent disabled:opacity-40 cursor-pointer"
                >
                    {'\u2212'}
                </button>
                <input
                    type="text"
                    data-cf-field={pbcKey}
                    value={
                        field.isFocused.value || err !== null
                            ? field.displayText.value
                            : field.displayText.value || String(val)
                    }
                    placeholder="0"
                    inputMode="numeric"
                    autoComplete="off"
                    spellcheck={false}
                    aria-label={`${pbcKey} periodic repeat count`}
                    aria-invalid={err !== null ? 'true' : 'false'}
                    onFocus={() => field.onFocus()}
                    onKeyDown={(e) => handleKeyDown(e as unknown as KeyboardEvent)}
                    onInput={(e) => field.onInput((e.currentTarget as HTMLInputElement).value)}
                    onBlur={() => {
                        field.onBlur();
                        if (field.siValue.value === null && field.validationError.value === null) {
                            field.setSiValue(0);
                        }
                    }}
                    class="cf-input flex-1 min-w-[2.5rem] w-full border-0 bg-transparent px-1.5 py-0.5 text-center text-foreground focus:outline-none"
                />
                <button
                    type="button"
                    aria-label={`Increase ${pbcKey}`}
                    onClick={() => applyDelta(1)}
                    class="cf-btn shrink-0 w-6 border-l border-border bg-surface text-xs text-foreground hover:text-accent cursor-pointer"
                >
                    +
                </button>
            </div>

            {err !== null ? (
                <div class="cf-sublabel text-[11px] text-foreground font-medium leading-tight">
                    <Bi text={err.message} />
                </div>
            ) : null}

            {popover.isOpen ? (
                <FloatingInfoPopoverPanel
                    infoId={infoId}
                    anchorRef={infoBtnRef}
                    statusDetail={null}
                    onClose={() => {
                        popover.close();
                        infoBtnRef.current?.focus({ preventScroll: true });
                    }}
                />
            ) : null}
        </div>
    );
}

export function StandaloneInfoPopover(props: {
    readonly infoId: DerivedInfoId;
    readonly symbolForAria?: string;
    readonly statusDetail?: BilingualCopy | null;
}): JSX.Element {
    const btnRef = useRef<HTMLButtonElement | null>(null);
    const popover = usePopoverSlot(`standalone-${props.infoId}`, btnRef);

    return (
        <>
            <InfoTriggerButton
                buttonRef={btnRef}
                infoId={props.infoId}
                isOpen={popover.isOpen}
                ariaLabel={`Explain ${props.symbolForAria ?? props.infoId}`}
                onToggle={popover.toggle}
            />
            {popover.isOpen ? (
                <FloatingInfoPopoverPanel
                    infoId={props.infoId}
                    anchorRef={btnRef}
                    statusDetail={props.statusDetail ?? null}
                    onClose={() => {
                        popover.close();
                        btnRef.current?.focus({ preventScroll: true });
                    }}
                />
            ) : null}
        </>
    );
}

/**
 * Compact KPI readout cell used in Specialized Labs (`Dynamics`, `Thermal`, `Multiscale`, `SQUID`),
 * supporting unified 3-section `(i)` parameter info popovers and compact localized invalidity pills.
 */
export function FinalKpiBox(props: {
    readonly symbol: string;
    readonly infoId?: DerivedInfoId;
    readonly label: BilingualCopy;
    readonly quantity: QuantityResult | null | undefined;
    readonly siUnit: string;
    readonly engUnit?: string;
    readonly store: CalculatorStore;
    readonly showSiCopy?: boolean;
}): JSX.Element {
    const infoBtnRef = useRef<HTMLButtonElement | null>(null);
    const popover = usePopoverSlot(`kpi-${props.infoId ?? props.symbol}`, infoBtnRef);

    const formatted = formatQuantityForDisplay(props.quantity, {
        siUnit: props.siUnit,
        ...(props.engUnit !== undefined ? { engUnit: props.engUnit } : {}),
        unitSystem: props.store.unitSystem.value,
    });
    const invalidity =
        formatted.status !== 'ok' ? localizeQuantityInvalidity(props.quantity) : null;

    return (
        <div
            data-kpi-box={props.symbol}
            class="border border-border rounded bg-background p-2.5 space-y-1 min-w-0"
        >
            <div class="flex items-center justify-between gap-1.5 flex-wrap">
                <span class="inline-flex items-center gap-1.5">
                    <MathSym symbol={props.symbol} className="text-[13.5px] text-foreground" />
                    {props.infoId !== undefined ? (
                        <InfoTriggerButton
                            buttonRef={infoBtnRef}
                            infoId={props.infoId}
                            isOpen={popover.isOpen}
                            ariaLabel={`Explain ${props.symbol}`}
                            onToggle={popover.toggle}
                        />
                    ) : null}
                </span>
                <span class="cf-sublabel text-text-muted">
                    <Bi text={props.label} />
                </span>
            </div>
            <div class="flex items-baseline gap-1.5 flex-wrap">
                {formatted.status === 'ok' ? (
                    <>
                        <output class="cf-kpi-value text-foreground">{formatted.valueText}</output>
                        {formatted.displayUnit ? (
                            <ChemUnit unit={formatted.displayUnit} className="text-text-muted" />
                        ) : null}
                    </>
                ) : invalidity !== null ? (
                    <output>
                        <FinalPill tone={invalidity.tone}>
                            <RichBiProse text={invalidity.pill} />
                        </FinalPill>
                    </output>
                ) : null}
            </div>
            {props.showSiCopy && formatted.status === 'ok' && formatted.siCopyText ? (
                <div class="cf-code text-xs text-text-muted truncate">
                    SI: {formatted.siPreviewText ?? formatted.siCopyText}
                </div>
            ) : null}
            {popover.isOpen && props.infoId !== undefined ? (
                <FloatingInfoPopoverPanel
                    infoId={props.infoId}
                    anchorRef={infoBtnRef}
                    statusDetail={invalidity?.detail ?? null}
                    onClose={() => {
                        popover.close();
                        infoBtnRef.current?.focus({ preventScroll: true });
                    }}
                />
            ) : null}
        </div>
    );
}

/**
 * On-demand collapsible disclosure drawer for Advanced Mode and Specialized Labs.
 */
export function CollapsibleDrawer(props: {
    readonly id: string;
    readonly title: BilingualCopy;
    readonly badge?: ComponentChildren;
    readonly open: boolean;
    readonly onToggle: () => void;
    readonly children: ComponentChildren;
}): JSX.Element {
    return (
        <section
            data-drawer-id={props.id}
            class="border border-border rounded bg-background overflow-hidden min-w-0"
        >
            <button
                type="button"
                aria-expanded={props.open ? 'true' : 'false'}
                aria-controls={`cf-drawer-panel-${props.id}`}
                onClick={props.onToggle}
                class="w-full px-3 py-2.5 bg-surface flex items-center justify-between gap-2 text-left hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
            >
                <span class="cf-section-title text-foreground min-w-0 break-words">
                    <Bi text={props.title} />
                </span>
                <span class="shrink-0 inline-flex items-center gap-2">
                    {props.badge ?? null}
                    <span class="cf-sublabel text-xs text-text-muted">
                        {props.open ? (
                            <Bi en="Hide ▴" zh="收起 ▴" />
                        ) : (
                            <Bi en="Expand ▾" zh="展开 ▾" />
                        )}
                    </span>
                </span>
            </button>
            {props.open ? (
                <div
                    id={`cf-drawer-panel-${props.id}`}
                    class="border-t border-border bg-background min-w-0"
                >
                    {props.children}
                </div>
            ) : null}
        </section>
    );
}

function mapReadinessFieldToFieldKeys(
    rawKey: string,
    store: CalculatorStore,
): readonly CalculatorFieldKey[] {
    if (rawKey === 'D') {
        const dBulk = store.fields.D_bulk.siValue.value;
        const presetType = store.lastLoadedPreset.value?.params.D_type;
        return [presetType === 'bulk' || (dBulk !== null && dBulk !== 0) ? 'D_bulk' : 'D_ind'];
    }
    if (rawKey === 'thickness_m' || rawKey === 't' || rawKey.startsWith('t (')) {
        return ['t'];
    }
    if (rawKey === 'alpha' || rawKey.startsWith('alpha (')) {
        return ['alpha'];
    }
    if (rawKey.includes('D_ind') && rawKey.includes('D_bulk')) {
        return ['D_ind', 'D_bulk'];
    }
    if (Object.prototype.hasOwnProperty.call(store.fields, rawKey)) {
        return [rawKey as CalculatorFieldKey];
    }
    const prefixMatch = /^([A-Za-z_][A-Za-z0-9_]*)\b/.exec(rawKey.trim());
    if (prefixMatch && Object.prototype.hasOwnProperty.call(store.fields, prefixMatch[1]!)) {
        return [prefixMatch[1] as CalculatorFieldKey];
    }
    return [];
}

/**
 * Calm, multi-tier Physics Readiness & Incomplete Literature Data Gate Banner.
 *
 * Clearly distinguishes:
 * 1. `invalid-input`: out-of-range or malformed draft values with direct jump-to-field buttons
 * 2. `incomplete-data`: unmeasured parameters in a published paper, presented calmly with
 *    direct jump-to-field guidance while keeping zero-silent-fallback safety intact
 * 3. `confirm-convention`: zero-assumption confirmations (`D = 0`, `alpha = 0`, `gamma_LL`, `+/-|D|`)
 */
export function ZeroAssumptionGateBanner(props: {
    readonly store: CalculatorStore;
    readonly target: 'coreStatics' | 'mx3Codegen' | 'skyrmionSolver';
    readonly targetLabel: BilingualCopy;
    readonly onJumpToField?: (fieldKey: CalculatorFieldKey) => void;
}): JSX.Element | null {
    const { store, target, targetLabel, onJumpToField } = props;
    const readiness = store.promotionReadiness[target].value;
    if (readiness.ready) {
        return null;
    }

    const hasInvalid = readiness.invalidDraftFields.length > 0;
    const hasMissing = readiness.missingRequiredFields.length > 0;
    const preset = store.lastLoadedPreset.value;
    const isLiteraturePreset = preset !== null;

    const gateKind: 'invalid-input' | 'incomplete-data' | 'confirm-convention' = hasInvalid
        ? 'invalid-input'
        : hasMissing
          ? 'incomplete-data'
          : 'confirm-convention';

    const needsZeroD = readiness.unconfirmedZeroFields.includes('D');
    const needsZeroAlpha = readiness.unconfirmedZeroFields.includes('alpha');
    const needsGamma = readiness.requiresFallbackGammaConfirmation;
    const needsMagSign = readiness.requiresMagnitudeSignConfirmation;

    const jumpFieldKeys: CalculatorFieldKey[] = [];
    const seenJumpKeys = new Set<CalculatorFieldKey>();
    const rawTargets: readonly string[] = hasInvalid
        ? readiness.invalidDraftFields
        : hasMissing
          ? readiness.missingRequiredFields
          : [];
    for (const rk of rawTargets) {
        for (const mapped of mapReadinessFieldToFieldKeys(rk, store)) {
            if (!seenJumpKeys.has(mapped)) {
                seenJumpKeys.add(mapped);
                jumpFieldKeys.push(mapped);
            }
        }
    }

    const meshNz = store.fields.Nz.siValue.value;
    const meshDz = store.fields.dz.siValue.value;
    const canSyncThicknessFromMesh =
        seenJumpKeys.has('t') &&
        meshNz !== null &&
        meshDz !== null &&
        Number.isFinite(meshNz * meshDz) &&
        meshNz * meshDz > 0;

    const handleJump = (fk: CalculatorFieldKey): void => {
        if (onJumpToField) {
            onJumpToField(fk);
            return;
        }
        if (typeof document !== 'undefined') {
            const el = document.querySelector<HTMLInputElement>(`[data-cf-field="${fk}"]`);
            if (el) {
                el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                el.focus();
            }
        }
    };

    const containerClass =
        gateKind === 'invalid-input'
            ? 'border-2 border-foreground rounded bg-background p-3 space-y-2 text-xs min-w-0'
            : gateKind === 'incomplete-data'
              ? 'border border-border border-l-2 border-l-accent rounded bg-background p-3 space-y-2 text-xs min-w-0'
              : 'border border-dashed border-accent rounded bg-background p-3 space-y-2 text-xs min-w-0';

    return (
        <div
            role="status"
            data-gate-kind={gateKind}
            class={containerClass}
        >
            <div class="flex items-center gap-2 flex-wrap">
                {gateKind === 'invalid-input' ? (
                    <FinalPill tone="fail">
                        <Bi en="Input Validation" zh="输入参数需修正" />
                    </FinalPill>
                ) : gateKind === 'incomplete-data' ? (
                    <FinalPill tone={isLiteraturePreset ? 'accent' : 'muted'}>
                        {isLiteraturePreset ? (
                            <Bi en="Incomplete Literature Data" zh="文献部分参数未测" />
                        ) : (
                            <Bi en="Parameters Needed" zh="待补充必填参数" />
                        )}
                    </FinalPill>
                ) : (
                    <FinalPill tone="warn">
                        <Bi en="Confirm Convention" zh="确认物理缺省约定" />
                    </FinalPill>
                )}
                <span class="font-semibold text-foreground">
                    <Bi text={targetLabel} />
                </span>
                {gateKind === 'incomplete-data' && isLiteraturePreset && preset ? (
                    <span class="cf-sublabel text-text-muted">
                        ({preset.citation.shortCitation})
                    </span>
                ) : null}
            </div>

            {gateKind === 'incomplete-data' && isLiteraturePreset ? (
                <p class="m-0 cf-sublabel text-text-muted leading-snug">
                    <Bi
                        en="This published study did not report all required micromagnetic parameters; zero silent fallback is applied. Select any unreported field shortcut in this prompt to supply an estimate."
                        zh="该文献未测定全部微磁必填参数（遵循零静默填充原则，不自动捏造缺省值）。点击本提示框中的字段快捷按钮可直接跳转并补充估计值。"
                    />
                </p>
            ) : readiness.prompt ? (
                <p class="m-0 cf-sublabel text-text-muted leading-snug">
                    <RichBiProse text={readiness.prompt} />
                </p>
            ) : null}

            <div class="flex items-center gap-1.5 flex-wrap">
                {jumpFieldKeys.map((fk) => (
                    <button
                        key={fk}
                        type="button"
                        data-jump-field={fk}
                        onClick={() => handleJump(fk)}
                        class="cf-jump-link focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        {gateKind === 'invalid-input' ? (
                            <Bi en="Fix " zh="修正 " />
                        ) : (
                            <Bi en="Enter " zh="跳转填写 " />
                        )}
                        <MathSym symbol={fk} /> {'\u2192'}
                    </button>
                ))}
                {canSyncThicknessFromMesh ? (
                    <button
                        type="button"
                        data-action="sync-t-from-mesh"
                        onClick={() => {
                            const slabT = meshNz! * meshDz!;
                            store.fields.t.setSiValue(slabT, { displaySignificantDigits: 5 });
                            store.fields.t_FM.setSiValue(slabT, { displaySignificantDigits: 5 });
                        }}
                        class={BTN_SMALL_PRIMARY}
                    >
                        <Bi en="Use Mesh " zh="直接采用当前网格总厚度 " />
                        <MathSym symbol="t" /> = <MathSym symbol="Nz" />
                        {'\u00b7'}
                        <MathSym symbol="dz" /> (
                        {formatScalarReadout(meshNz! * meshDz! * 1e9, 4)} nm)
                    </button>
                ) : null}
                {needsZeroD ? (
                    <>
                        <button
                            type="button"
                            onClick={() => store.confirmAssumptions({ assumeZeroDmi: true })}
                            class={BTN_SMALL_PRIMARY}
                        >
                            <Bi en="Confirm D = 0" zh="确认按 D = 0 计算" />
                        </button>
                        <button
                            type="button"
                            data-jump-field={mapReadinessFieldToFieldKeys('D', store)[0] ?? 'D_ind'}
                            onClick={() =>
                                handleJump(mapReadinessFieldToFieldKeys('D', store)[0] ?? 'D_ind')
                            }
                            class="cf-jump-link focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Enter " zh="填写 " />
                            <MathSym
                                symbol={mapReadinessFieldToFieldKeys('D', store)[0] ?? 'D_ind'}
                            />{' '}
                            {'\u2192'}
                        </button>
                    </>
                ) : null}
                {needsZeroAlpha ? (
                    <>
                        <button
                            type="button"
                            onClick={() => store.confirmAssumptions({ assumeZeroAlpha: true })}
                            class={BTN_SMALL_PRIMARY}
                        >
                            <Bi en="Confirm α = 0 (1D Statics)" zh="确认 α = 0 (静态)" />
                        </button>
                        {onJumpToField ? (
                            <button
                                type="button"
                                data-jump-field="alpha"
                                onClick={() => handleJump('alpha')}
                                class="cf-jump-link focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                            >
                                <Bi en="Enter " zh="填写 " />
                                <MathSym symbol="alpha" /> {'\u2192'}
                            </button>
                        ) : null}
                    </>
                ) : null}
                {needsGamma ? (
                    <>
                        <button
                            type="button"
                            onClick={() =>
                                store.confirmAssumptions({ fallbackGammaMode: 'mumax3' })
                            }
                            class={BTN_SMALL_PRIMARY}
                        >
                            <Bi en="Use MuMax3 " zh="采用 MuMax3 " />
                            <MathSym symbol="gamma_LL" />
                        </button>
                        <button
                            type="button"
                            onClick={() =>
                                store.confirmAssumptions({ fallbackGammaMode: 'codata' })
                            }
                            class={BTN_SMALL}
                        >
                            <Bi en="Use CODATA " zh="采用 CODATA " />
                            <MathSym symbol="gamma_LL" />
                        </button>
                    </>
                ) : null}
                {needsMagSign ? (
                    <>
                        <button
                            type="button"
                            onClick={() => store.confirmAssumptions({ magnitudeSign: 1 })}
                            class={BTN_SMALL_PRIMARY}
                        >
                            <Bi en="Confirm +|D|" zh="确认取 +|D|" />
                        </button>
                        <button
                            type="button"
                            onClick={() => store.confirmAssumptions({ magnitudeSign: -1 })}
                            class={BTN_SMALL}
                        >
                            <Bi en="Confirm -|D|" zh="确认取 -|D|" />
                        </button>
                    </>
                ) : null}
            </div>
        </div>
    );
}

/**
 * Multi-hop carried-over / partial-preset provenance notice strip.
 */
export function ProvenanceNoticeBanner(props: {
    readonly store: CalculatorStore;
}): JSX.Element | null {
    const { store } = props;
    const notice = store.mixedStateNotice.value;
    const carried = store.carriedOverFields.value;
    if (!notice || carried.length === 0) {
        return null;
    }

    return (
        <div class="border border-border border-l-2 border-l-accent rounded bg-background px-3 py-2 flex items-start justify-between gap-2 flex-wrap text-xs">
            <div class="space-y-0.5 min-w-0 flex-1">
                <div class="font-semibold text-foreground">
                    <RichBiProse text={notice.headline} />
                </div>
                <div class="cf-sublabel text-text-muted leading-snug flex items-center gap-1 flex-wrap">
                    <Bi
                        en="Retained from prior state ("
                        zh="保留自上一状态的未报道字段 ("
                    />
                    {carried.map((ck, idx) => (
                        <span key={ck}>
                            {idx > 0 ? ', ' : ''}
                            <MathSym symbol={ck === 'thickness_m' ? 't' : ck === 'temperature_K' ? 'T' : ck} />
                        </span>
                    ))}
                    <Bi
                        en='). Select "Clean Reload Preset" to clear carried-over values.'
                        zh=")。如需严格单文献纯净状态，请点击“纯净重载当前预设”。"
                    />
                </div>
            </div>
            <button
                type="button"
                onClick={() => {
                    const last = store.lastLoadedPreset.value;
                    if (last) {
                        void store.applyMaterialsPresetCleanAsync(last.id);
                    }
                }}
                class={BTN_SMALL}
            >
                <Bi en="Clean Reload Preset" zh="纯净重载当前预设" />
            </button>
        </div>
    );
}

/**
 * Non-destructive Tier-2 stale-result notice banner with semantic math variable badges.
 */
export function StaleResultBanner(props: {
    readonly guard: StaleResultGuard<Record<string, unknown>>;
    readonly workspaceLabel: BilingualCopy;
    readonly ctaLabel: BilingualCopy;
    readonly onRecompute: () => void;
    readonly disabled?: boolean;
}): JSX.Element | null {
    if (!props.guard.isStale.value) {
        return null;
    }
    const changed = props.guard.changedKeys.value;
    return (
        <div
            role="status"
            class="border border-dashed border-accent rounded bg-background px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs"
        >
            <div class="space-y-0.5 min-w-0">
                <div class="font-medium text-foreground flex items-center gap-1 flex-wrap">
                    <Bi text={props.workspaceLabel} />
                    <span>:</span>
                    <span class="text-accent inline-flex items-center gap-1 flex-wrap">
                        <Bi en="inputs changed (" zh="参数已变更 (" />
                        {changed.map((key: string, idx: number) => (
                            <span key={key}>
                                {idx > 0 ? ', ' : ''}
                                <MathSym symbol={key} />
                            </span>
                        ))}
                        <span>)</span>
                    </span>
                </div>
                <div class="cf-sublabel text-text-muted">
                    <Bi
                        en="Previous curves remain pinned for comparison until you trigger a refresh."
                        zh="先前结果保留在画布中以便对比，点击刷新按钮即可按需重算。"
                    />
                </div>
            </div>
            <button
                type="button"
                disabled={props.disabled}
                onClick={props.onRecompute}
                class={BTN_SMALL_PRIMARY}
            >
                <Bi text={props.ctaLabel} />
            </button>
        </div>
    );
}

export interface LabSubTabItem<T extends string> {
    readonly id: T;
    readonly label: BilingualCopy;
    readonly subtitle?: BilingualCopy;
    readonly indexLabel?: string;
    readonly badge?: ComponentChildren;
    readonly onWarm?: () => void;
}

/**
 * Architectural Workspace Module Selector Deck (`role="tablist"`, `data-lab-subtool-nav`)
 * inside multi-tool Specialized Labs so independent tools stand apart visually from inline
 * form option toggles while mounting and running compute kernels strictly on demand.
 */
export function LabSubTabStrip<T extends string>(props: {
    readonly ariaLabel: string;
    readonly items: ReadonlyArray<LabSubTabItem<T>>;
    readonly activeId: T;
    readonly onSelect: (id: T) => void;
}): JSX.Element {
    const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
    const gridColsClass =
        props.items.length >= 3 ? 'grid-cols-1 md:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2';

    const handleKeyDown = (idx: number, e: KeyboardEvent): void => {
        const count = props.items.length;
        if (count <= 1) return;
        let nextIdx: number | null = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            nextIdx = (idx + 1) % count;
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            nextIdx = (idx - 1 + count) % count;
        } else if (e.key === 'Home') {
            nextIdx = 0;
        } else if (e.key === 'End') {
            nextIdx = count - 1;
        }
        if (nextIdx === null) return;
        e.preventDefault();
        const targetItem = props.items[nextIdx];
        if (targetItem) {
            props.onSelect(targetItem.id);
            btnRefs.current[nextIdx]?.focus();
        }
    };

    return (
        <nav
            data-lab-subtool-nav
            aria-label={props.ariaLabel}
            class="cf-module-deck overflow-hidden min-w-0"
        >
            <div class="px-3 py-1.5 border-b border-border flex items-center justify-between gap-2 flex-wrap text-[11px]">
                <span class="font-semibold tracking-wider uppercase text-text-muted">
                    <Bi en="Workspace Modules" zh="独立工作区模块" />
                </span>
                <span class="cf-sublabel text-text-muted">
                    <Bi
                        en={`${props.items.length} independent tools · switch on demand`}
                        zh={`${props.items.length} 个独立分析模块 · 按需挂载切换`}
                    />
                </span>
            </div>
            <div
                role="tablist"
                aria-label={props.ariaLabel}
                class={`grid ${gridColsClass} gap-2 p-2`}
            >
                {props.items.map((item, idx) => {
                    const active = props.activeId === item.id;
                    const idxTag = item.indexLabel ?? String(idx + 1).padStart(2, '0');
                    return (
                        <button
                            type="button"
                            key={item.id}
                            ref={(el) => {
                                btnRefs.current[idx] = el;
                            }}
                            role="tab"
                            id={`cf-subtab-${item.id}`}
                            data-subtab={item.id}
                            tabIndex={active ? 0 : -1}
                            aria-selected={active ? 'true' : 'false'}
                            aria-controls={`cf-subpanel-${item.id}`}
                            onPointerEnter={() => item.onWarm?.()}
                            onFocus={() => item.onWarm?.()}
                            onKeyDown={(e) => handleKeyDown(idx, e as unknown as KeyboardEvent)}
                            onClick={() => props.onSelect(item.id)}
                            class="cf-module-card cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent min-w-0"
                        >
                            <div class="flex items-center justify-between gap-2 w-full min-w-0">
                                <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                                    <span
                                        class={`cf-tabular inline-flex items-center justify-center rounded px-1.5 py-0.5 text-[10.5px] leading-none shrink-0 ${
                                            active
                                                ? 'bg-accent text-background border border-accent font-semibold'
                                                : 'bg-surface text-text-muted border border-border font-medium'
                                        }`}
                                    >
                                        {idxTag}
                                    </span>
                                    <span
                                        class={`text-[13px] leading-snug break-words ${
                                            active
                                                ? 'font-semibold text-foreground'
                                                : 'font-medium text-foreground'
                                        }`}
                                    >
                                        <Bi text={item.label} />
                                    </span>
                                    {item.badge ?? null}
                                </div>
                                {active ? (
                                    <span class="shrink-0 text-[10.5px] font-semibold text-accent">
                                        <Bi en="Active" zh="当前" />
                                    </span>
                                ) : null}
                            </div>
                            {item.subtitle ? (
                                <div class="cf-sublabel text-[11.5px] text-text-muted leading-snug w-full">
                                    <Bi text={item.subtitle} />
                                </div>
                            ) : null}
                        </button>
                    );
                })}
            </div>
        </nav>
    );
}

export function formatMeshSummaryText(
    ratio: number | null,
    lMinSi: number | null,
): string {
    const rText = ratio !== null && Number.isFinite(ratio) ? formatScalarReadout(ratio, 3) : '--';
    const lText =
        lMinSi !== null && Number.isFinite(lMinSi)
            ? `${formatScalarReadout(lMinSi * 1e9, 3)} nm`
            : '--';
    return `d/l_min = ${rText} (l_min = ${lText})`;
}

/**
 * Splits a `.mx3` or manuscript export document into 1-based real `\n` logical lines
 * (`\r\n` and `\r` normalized cleanly without mutating caller copy/download strings),
 * guaranteeing identical physical line counts across Chromium, Firefox, and WebKit.
 */
export function splitLogicalCodeLines(rawText: string): readonly string[] {
    if (rawText.length === 0) {
        return [''];
    }
    return rawText.replace(/\r\n?/g, '\n').split('\n');
}

/**
 * Fast, full-width pure-CSS Grid soft-wrapping logical-line code view (`0px` horizontal scroll,
 * zero JS `getBoundingClientRect` mirror-height measurement). Real `\n` logical lines display
 * their 1-based physical line number in the left gutter, while visually wrapped continuations
 * stay inside the same row with a blank gutter and a `+2ch` hanging indent.
 */
export function SoftWrapLogicalCodeView(props: {
    readonly code: string;
    readonly placeholder?: string;
    readonly maxHeightClass?: string;
    readonly stretchDesktop?: boolean;
    readonly dataExportFormat?: string;
    readonly headerNote?: ComponentChildren;
    readonly headerAction?: ComponentChildren;
}): JSX.Element {
    const lines = useMemo(() => splitLogicalCodeLines(props.code), [props.code]);
    const isEmpty = props.code.length === 0;
    const scrollView = (
        <div
            data-mx3-line-gutter
            data-mx3-wrapped-lines
            class={`cf-mx3-softwrap-scroll ${props.maxHeightClass ?? 'max-h-[360px]'}`}
        >
            {isEmpty && props.placeholder ? (
                <div data-mx3-physical-line={1} class="cf-mx3-logical-row">
                    <span aria-hidden="true" data-mx3-line-num={1} class="cf-mx3-row-gutter">
                        1
                    </span>
                    <code class="cf-mx3-row-code text-text-muted">{props.placeholder}</code>
                </div>
            ) : (
                lines.map((lineText, idx) => (
                    <div
                        key={idx}
                        data-mx3-physical-line={idx + 1}
                        class="cf-mx3-logical-row"
                    >
                        <span
                            aria-hidden="true"
                            data-mx3-line-num={idx + 1}
                            class="cf-mx3-row-gutter"
                        >
                            {idx + 1}
                        </span>
                        <code class="cf-mx3-row-code">{lineText}</code>
                    </div>
                ))
            )}
        </div>
    );

    return (
        <div
            data-mx3-softwrap-shell
            data-mx3-stretch-desktop={props.stretchDesktop ? 'true' : undefined}
            data-export-code-preview={props.dataExportFormat}
            data-logical-line-count={lines.length}
            class={`cf-mx3-softwrap-shell${props.stretchDesktop ? ' cf-mx3-stretch-xl' : ''}`}
        >
            {props.headerNote !== undefined || props.headerAction !== undefined ? (
                <div class="px-2.5 py-1 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap text-[11px] text-text-muted shrink-0">
                    <span>{props.headerNote}</span>
                    {props.headerAction ?? null}
                </div>
            ) : null}
            {props.stretchDesktop ? (
                <div class="cf-mx3-stretch-viewport">{scrollView}</div>
            ) : (
                scrollView
            )}
        </div>
    );
}
