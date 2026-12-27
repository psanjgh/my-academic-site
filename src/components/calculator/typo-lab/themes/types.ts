import type { BilingualCopy } from '../../../../utils/calculator/index.ts';

export type TypoThemeId = 't1' | 't2' | 't3' | 't4' | 't5';

export const TYPO_THEME_IDS: readonly TypoThemeId[] = Object.freeze([
    't1',
    't2',
    't3',
    't4',
    't5',
]);

export function parseTypoThemeParam(raw: string | null | undefined): TypoThemeId | null {
    if (!raw) return null;
    const normalized = raw.trim().toLowerCase();
    if (
        normalized === 't1' ||
        normalized === 't2' ||
        normalized === 't3' ||
        normalized === 't4' ||
        normalized === 't5'
    ) {
        return normalized;
    }
    return null;
}

/**
 * Metadata and client-only preview font configuration for a Typography Bake-Off theme.
 *
 * Semantic CSS class hooks inside `.typo-lab-root[data-typo-theme="tN"]`:
 * - `.typo-bar`: Top theme switcher and utility control bar
 * - `.typo-spec-strip`: Collapsible one-line active theme font specification strip
 * - `.typo-section-header` / `.typo-section-title`: Two-column card header bar & heading
 * - `.typo-col-head`: Table column header row
 * - `.typo-label`: Primary English/Chinese parameter or quantity name (`.lang-en` / `.lang-zh`)
 * - `.typo-sublabel`: Muted secondary hint or caption (`opacity: 1` mandatory for WCAG AA)
 * - `.typo-math-var`: Physics variable container (`<var class="typo-math-base">` + `<sub>`/`<sup>`)
 * - `.typo-math-base`: Italic physics symbol stem (e.g. M, A, K, D, l, Delta, delta, kappa)
 * - `.typo-math-roman`: Upright math operator/qualifier (e.g. max, PBC, VRAM)
 * - `.typo-input`: Numeric `<input type="text">` (`tabular-nums` mandatory)
 * - `.typo-kpi-value`: Primary numeric readout value (`tabular-nums` mandatory)
 * - `.typo-regime-value`: Magnetic regime classification value
 * - `.typo-unit`: Unit suffix / `<select>` unit selector (`nm`, `kJ/m3`, `mJ/m2`, `mT`)
 * - `.typo-pill`: Clean status indicator pill (`Pass`, `Warn`, `Fail`, `Carried`)
 * - `.typo-btn` / `.typo-seg-btn`: Interactive controls & segmented switch buttons
 * - `.typo-code`: `.mx3` script preview and raw copyable SI strings
 */
export interface TypoThemeMeta {
    readonly id: TypoThemeId;
    readonly code: 'T1' | 'T2' | 'T3' | 'T4' | 'T5';
    readonly shortName: BilingualCopy;
    readonly archetypeName: BilingualCopy;
    readonly uiFontSpec: string;
    readonly numericFontSpec: string;
    readonly mathSymbolSpec: string;
    readonly numericWeightSpec: string;
    readonly opticalScaleSpec: string;
    readonly aestheticNote: BilingualCopy;
    /**
     * Client-only Google Fonts CSS2 stylesheet URLs injected exclusively while viewing
     * `/dev-tools/calc-typo` (`[]` for `T5` zero-webfont native baseline).
     */
    readonly googleFontsUrls: readonly string[];
    /**
     * Expected webfont family names verified via `document.fonts` in headless Chromium
     * (`[]` for `T5` native/site-inherited baseline).
     */
    readonly expectedWebfonts: readonly string[];
}
