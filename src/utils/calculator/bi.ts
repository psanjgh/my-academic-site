/**
 * Light-DOM bilingual (`<Bi />`) and semantic unit-superscript (`<SiPreview />`)
 * Preact helpers written in pure TypeScript (`preact` `h` / `Fragment`) so they
 * execute natively in both Node `node --test` and Stage 3B Preact `.tsx` islands.
 *
 * Parity with `src/styles/i18n.css` and `DESIGN-GUIDE.md`:
 * - `.lang-en` carries `lang="en"` and hides instantly when `<html lang="zh-CN">`.
 * - `.lang-zh` carries `lang="zh-CN"` and hides instantly when `<html lang="en">`.
 * - Zero `innerHTML`, zero KaTeX, and zero U+2014 em-dashes.
 */

import { Fragment, h, type JSX } from 'preact';
import type {
    BilingualCopy,
    CalculatorLocale,
    StructuredSiPreview,
    UnitDisplayPart,
} from './types.ts';

const EM_DASH_CHAR = '\u2014';

/** Constructs a frozen `BilingualCopy` pair while asserting zero U+2014 em-dashes. */
export function biCopy(en: string, zh: string): BilingualCopy {
    if (en.includes(EM_DASH_CHAR) || zh.includes(EM_DASH_CHAR)) {
        throw new Error('BilingualCopy must not contain Unicode em-dash (U+2014).');
    }
    return Object.freeze({ en, zh });
}

/** Selects the active single-language string for attributes (`aria-label`, `<title>`, SVG/Canvas text). */
export function pickBilingual(copy: BilingualCopy, locale: CalculatorLocale): string {
    if (copy.en.includes(EM_DASH_CHAR) || copy.zh.includes(EM_DASH_CHAR)) {
        throw new Error('BilingualCopy must not contain Unicode em-dash (U+2014).');
    }
    return locale === 'zh-CN' ? copy.zh : copy.en;
}

export type BiWrapperTag = 'span' | 'div' | 'p' | 'strong' | 'em';

export interface BiProps {
    /** Structured `{ en, zh }` copy object (mutually optional with `en` + `zh` props). */
    readonly text?: BilingualCopy;
    readonly en?: string;
    readonly zh?: string;
    /** Optional wrapper tag around each language node (default `'span'`). */
    readonly as?: BiWrapperTag;
    /** Optional extra CSS class appended alongside `lang-en` / `lang-zh`. */
    readonly className?: string;
}

/**
 * Light-DOM bilingual Preact component delivering `0 ms` CSS language switching
 * via `src/styles/i18n.css` (`html[lang="en"] .lang-zh` / `html[lang="zh-CN"] .lang-en`).
 */
export function Bi(props: BiProps): JSX.Element {
    const enText = props.text ? props.text.en : (props.en ?? '');
    const zhText = props.text ? props.text.zh : (props.zh ?? '');
    if (enText.includes(EM_DASH_CHAR) || zhText.includes(EM_DASH_CHAR)) {
        throw new Error('Bi props must not contain Unicode em-dash (U+2014).');
    }
    const tag: BiWrapperTag = props.as ?? 'span';
    const suffix = props.className ? ` ${props.className}` : '';

    return h(
        Fragment,
        null,
        h(tag, { class: `lang-en${suffix}`, lang: 'en' }, enText),
        h(tag, { class: `lang-zh${suffix}`, lang: 'zh-CN' }, zhText),
    );
}

/**
 * Splits an ASCII unit token containing `^` exponents (such as `'J/m^3'`, `'mJ/m^2'`,
 * `'emu/cm^3'`, `'MA/cm^2'`, `'rad*m^2/s'`) into semantic `{ base, sup }` segments
 * so UI components render clean HTML `<sup>` elements without `innerHTML` or KaTeX.
 */
export function tokenizeUnitDisplay(unit: string): readonly UnitDisplayPart[] {
    if (!unit || unit === '1') {
        return Object.freeze([]);
    }
    const parts: UnitDisplayPart[] = [];
    const regex = /([^^]+?)\^([+-]?\d+)/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(unit)) !== null) {
        if (match.index > lastIndex) {
            parts.push(Object.freeze({ base: unit.slice(lastIndex, match.index) }));
        }
        parts.push(
            Object.freeze({
                base: match[1]!,
                sup: match[2]!,
            }),
        );
        lastIndex = regex.lastIndex;
    }

    if (lastIndex < unit.length) {
        parts.push(Object.freeze({ base: unit.slice(lastIndex) }));
    }

    return Object.freeze(parts);
}

export interface UnitLabelProps {
    readonly unit: string;
    readonly parts?: readonly UnitDisplayPart[];
    readonly className?: string;
}

/** Semantic `<UnitLabel />` Preact helper rendering ASCII `^` powers as `<sup>`. */
export function UnitLabel(props: UnitLabelProps): JSX.Element | null {
    const resolvedParts = props.parts ?? tokenizeUnitDisplay(props.unit);
    if (resolvedParts.length === 0) {
        return null;
    }
    return h(
        'span',
        props.className ? { class: props.className } : null,
        resolvedParts.map((part, idx) =>
            part.sup !== undefined
                ? h(Fragment, { key: idx }, part.base, h('sup', null, part.sup))
                : h(Fragment, { key: idx }, part.base),
        ),
    );
}

export interface SiPreviewProps {
    readonly preview: StructuredSiPreview | null;
    readonly className?: string;
}

/**
 * Semantic Light-DOM Preact renderer for `StructuredSiPreview`
 * (renders e.g. `= 1.5 x 10` + `<sup>-11</sup>` + ` J/m` with zero KaTeX).
 */
export function SiPreviewText(props: SiPreviewProps): JSX.Element | null {
    const p = props.preview;
    if (p === null) {
        return null;
    }
    const unitChildren =
        p.siUnitParts.length > 0
            ? [' ', h(UnitLabel, { unit: p.siUnit, parts: p.siUnitParts })]
            : [];

    if (p.useScientific && p.exponent !== 0) {
        return h(
            'span',
            props.className ? { class: props.className } : null,
            `= ${p.mantissa} \u00d7 10`,
            h('sup', null, String(p.exponent)),
            ...unitChildren,
        );
    }

    return h(
        'span',
        props.className ? { class: props.className } : null,
        `= ${p.copyText}`,
        ...unitChildren,
    );
}
