import './base.css';
import './t1.css';
import './t2.css';
import './t3.css';
import './t4.css';
import './t5.css';

import { T1_THEME_META } from './t1Meta.ts';
import { T2_THEME_META } from './t2Meta.ts';
import { T3_THEME_META } from './t3Meta.ts';
import { T4_THEME_META } from './t4Meta.ts';
import { T5_THEME_META } from './t5Meta.ts';
import type { TypoThemeId, TypoThemeMeta } from './types.ts';

export const TYPO_THEMES: readonly TypoThemeMeta[] = Object.freeze([
    T1_THEME_META,
    T2_THEME_META,
    T3_THEME_META,
    T4_THEME_META,
    T5_THEME_META,
]);

export const TYPO_THEME_BY_ID: Readonly<Record<TypoThemeId, TypoThemeMeta>> = Object.freeze({
    t1: T1_THEME_META,
    t2: T2_THEME_META,
    t3: T3_THEME_META,
    t4: T4_THEME_META,
    t5: T5_THEME_META,
});
