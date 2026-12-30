/**
 * Shared Stage 3A public types, design-system contract tokens, unit descriptors,
 * bilingual copy primitives, and Two-Tier stale-tracking interfaces for the
 * headless Micromagnetic & MuMax3 Calculator foundation (`src/utils/calculator/`).
 *
 * Strict Split B note: only type-only imports from individual Stage 1/2 files are
 * referenced here; zero runtime barrel imports are ever used.
 */

import type { ReadonlySignal, Signal } from '@preact/signals-core';

export type CalculatorLocale = 'en' | 'zh-CN';

export type CalculatorThemeMode = 'light' | 'dark';

export type UnitSystemMode = 'engineering' | 'si';

/**
 * Bilingual user-facing copy contract. Structurally identical to `BilingualText`
 * in `src/utils/micromag/materialsExplorer.ts`. Must contain zero U+2014 em-dashes.
 */
export interface BilingualCopy {
    readonly en: string;
    readonly zh: string;
}

/**
 * Explicit DMI sign-convention selector bridging Damon-Eshbach BLS literature
 * values (where Pt(bottom)/Co/AlOx left-handed cycloids report D < 0) and
 * MuMax3 Lifshitz invariants (`cuda/dmi.cu`, where Dind > 0 favors left-handed
 * cycloids / -z core outward Neel skyrmions).
 */
export type DmiSignConventionMode = 'mumax3-lifshitz' | 'bls-cycloid';

export type NeelChiralityDirection = 'outward' | 'inward' | 'achiral';

export type CycloidHandedness = 'left-handed' | 'right-handed' | 'achiral';

export interface ChiralityPreview {
    /** Input DMI value prior to sign-convention mapping [J/m^2]. */
    readonly rawD_ind: number;
    /** Effective MuMax3 `Dind` value after applying `conventionMode` [J/m^2]. */
    readonly effectiveMuMax3Dind: number;
    readonly conventionMode: DmiSignConventionMode;
    readonly corePolarity: 1 | -1;
    /** Whether `D` was negated from BLS cycloid literature convention into MuMax3 `Dind`. */
    readonly signFlippedForMuMax3: boolean;
    /** True when active preset provenance is `'magnitude-only'` and non-zero `|D|` lacks chirality sign. */
    readonly requiresExplicitSignConfirmation: boolean;
    /** Equilibrium Neel helicity direction (`gamma_h = 0` outward vs `gamma_h = pi` inward). */
    readonly neelDirection: NeelChiralityDirection;
    /** Equilibrium Neel helicity angle [rad] (`0` for outward, `Math.PI` for inward, `null` when `D_ind === 0`). */
    readonly equilibriumHelicityRad: number | null;
    readonly cycloidHandedness: CycloidHandedness;
    readonly badgeLabel: BilingualCopy;
    readonly detailNote: BilingualCopy;
}

/**
 * Tokenized unit display fragment allowing Stage 3B UI components to render
 * semantic `<sup>` tags (e.g. `J/m` + `<sup>3</sup>`) without KaTeX or `innerHTML`.
 */
export interface UnitDisplayPart {
    readonly base: string;
    readonly sup?: string;
}

/**
 * Structured live SI equivalent preview attached to every numeric input field.
 * Example: typing `15` in `pJ/m` produces `mantissa: '1.5'`, `exponent: -11`,
 * `siUnit: 'J/m'`, `copyText: '1.5e-11'`, and `plainText: '= 1.5 x 10^-11 J/m'`.
 */
export interface StructuredSiPreview {
    readonly siValue: number;
    readonly siUnit: string;
    readonly siUnitParts: readonly UnitDisplayPart[];
    readonly mantissa: string;
    readonly exponent: number;
    /** True when scientific `mantissa x 10^exponent` display is recommended (`exponent !== 0 && |exponent| >= 2`). */
    readonly useScientific: boolean;
    /** Exact scientific `mantissa` + `e` + `exponent` string (or `mantissa` when `exponent === 0`). */
    readonly scientificText: string;
    /** One-click clipboard value (e.g. `'1.5e-11'`, `'3.76e5'`, `'0.02'`, `'0'`). */
    readonly copyText: string;
    /** Plain ASCII fallback representation (e.g. `'= 1.5 x 10^-11 J/m'`). */
    readonly plainText: string;
}

/**
 * Canonical signed calculator field keys explicitly supporting mobile decimal
 * keypad `+/-` sign-flip actions (`inputmode="decimal"` in engineering mode).
 */
export type PrimarySignedCalculatorFieldKey =
    | 'K_u1'
    | 'D_ind'
    | 'D_bulk'
    | 'B_z'
    | 'theta_SH'
    | 'J'
    | 'm';

export type CalculatorFieldKey =
    // Core material & geometry
    | 'M_s'
    | 'A_ex'
    | 'K_u1'
    | 'D_ind'
    | 'D_bulk'
    | 'K_s'
    | 'D_s'
    | 'alpha'
    | 'g_factor'
    | 't'
    | 'Lx'
    | 'Ly'
    | 'Lz'
    | 'theta_B_deg'
    | 'phi_B_deg'
    // Mesh & PBC
    | 'Nx'
    | 'Ny'
    | 'Nz'
    | 'dx'
    | 'dy'
    | 'dz'
    | 'PBC_x'
    | 'PBC_y'
    | 'PBC_z'
    // External fields & dynamics
    | 'B_z'
    | 'B_ext'
    | 'Delta_B0'
    | 'B_rf'
    | 'f_max'
    | 'dt_sample'
    | 'T_total'
    | 't_0'
    // Spintronics
    | 'theta_SH'
    | 'eta_FL'
    | 'J'
    | 't_FM'
    | 'Pol'
    | 'xi'
    // Thermal & Callen-Callen
    | 'T'
    | 'dt'
    | 'callen_m'
    // Topology
    | 'm'
    | 'helicity_deg'
    | 'R_tex'
    | 'topo_Nx'
    | 'topo_Ny'
    | 'topo_Lx'
    | 'topo_Ly';

export type FieldInputMode = 'decimal' | 'numeric' | 'text';

export interface FieldInputAttributes {
    readonly inputMode: FieldInputMode;
    readonly supportsSignFlip: boolean;
    readonly autoComplete: 'off';
    readonly spellCheck: false;
}

export type FieldParseErrorCode =
    | 'empty'
    | 'incomplete-number'
    | 'invalid-syntax'
    | 'non-finite'
    | 'unknown-unit'
    | 'incompatible-unit'
    | 'domain-positive'
    | 'domain-non-negative'
    | 'domain-integer'
    | 'domain-positive-integer'
    | 'domain-unit-interval';

export interface FieldValidationError {
    readonly code: FieldParseErrorCode;
    readonly message: BilingualCopy;
}

export type ParsedFieldResult =
    | {
          readonly ok: true;
          /** Parsed numeric value in the resolved unit (`explicitUnit ?? activeDisplayUnit`). */
          readonly displayValue: number;
          /** Authoritative IEEE-754 float64 value in SI base units (`normalizeZero` applied). */
          readonly siValue: number;
          /** Unit token explicitly pasted in input string, or `null` when bare number was parsed. */
          readonly explicitUnit: string | null;
          /** Unit used for conversion into SI. */
          readonly resolvedUnit: string;
      }
    | {
          readonly ok: false;
          readonly isEmpty: boolean;
          readonly error: FieldValidationError;
      };

/**
 * Deterministic Two-Tier stale-result tracker comparing the parameter snapshot
 * committed at the last Tier-2 calculation against live user inputs without
 * wiping previously rendered plots or tables.
 */
export interface StaleResultGuard<TParams extends Record<string, unknown>> {
    readonly committedParams: ReadonlySignal<TParams | null>;
    readonly committedSignature: ReadonlySignal<string | null>;
    readonly liveSignature: ReadonlySignal<string>;
    readonly changedKeys: ReadonlySignal<readonly (keyof TParams & string)[]>;
    readonly isStale: ReadonlySignal<boolean>;
    readonly hasCommitted: ReadonlySignal<boolean>;
    commit(snapshot?: TParams): void;
    clearCommitted(): void;
}

/**
 * Locked visual & layout contract tokens aligned with `DESIGN-GUIDE.md` and
 * `BaseLayout.astro` for Stage 3B UI prototypes.
 */
export const DESIGN_CONTRACT = Object.freeze({
    /** `BaseLayout.astro` shell container width (`0 px` View Transition jump). */
    defaultContainerMaxWidthClass: 'max-w-6xl',
    /** Expanded container class applied when `wideView` signal is toggled `true`. */
    wideViewContainerMaxWidthClass: 'max-w-[90rem]',
    /** Root `<html>` data attribute toggled when `wideView` is active. */
    wideViewHtmlAttribute: 'data-calculator-wide',
    /** Note: `--surface === --background` in all site themes (`src/config/themes.ts`). */
    surfaceEqualsBackground: true,
    /** Primary CTA button classes satisfying WCAG AA contrast in both light and dark modes. */
    primaryCtaClass:
        'bg-accent text-background border border-accent rounded px-3 py-1.5 font-semibold transition-opacity hover:opacity-90',
    /** Secondary flat action button classes (1px solid border, zero drop shadows). */
    secondaryButtonClass:
        'bg-surface text-foreground border border-border rounded px-3 py-1.5 font-medium transition-colors hover:border-accent hover:text-accent',
    /** Flat panel container classes (1px border, subtle 0.25rem radius, zero drop shadows). */
    flatCardClass: 'border border-border rounded bg-background p-4',
    /** KaTeX must never be loaded on `/calculator` (`<BaseLayout hasMath={false}>`). */
    hasMath: false,
    /** Drop shadows, glassmorphism, and multi-accent palettes are strictly forbidden. */
    zeroShadows: true,
} as const);

export interface BrowserRuntimeHandle {
    readonly locale: Signal<CalculatorLocale>;
    readonly theme: Signal<CalculatorThemeMode>;
    readonly wideView: Signal<boolean>;
    readonly isMounted: ReadonlySignal<boolean>;
    dispose(): void;
}
