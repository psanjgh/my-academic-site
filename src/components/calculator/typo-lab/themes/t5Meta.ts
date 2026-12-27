import { biCopy } from '../../../../utils/calculator/index.ts';
import type { TypoThemeMeta } from './types.ts';

/**
 * T5: Zero-Webfont Native & Site-Inherited Control Baseline.
 *
 * Physics symbol font rationale:
 * `BaseLayout.astro` bundles upright `@fontsource/inter` (400-800) without italic `.woff2` faces,
 * so italicizing `Inter` produces synthetic faux-oblique glyphs where `l` (`l_ex`, `l_min`, `l_c`)
 * lacks serif contrast against sans-serif UI labels. Using `Georgia, "Times New Roman", Times, serif`
 * supplies true OS-native hinted italic Latin and Greek stems at `1.05x` optical scale paired with
 * upright lining-numeral subscripts (`"lnum" 1`), while maintaining `0` external webfont requests.
 */
export const T5_THEME_META: TypoThemeMeta = Object.freeze({
    id: 't5',
    code: 'T5',
    shortName: biCopy('Native Zero-Font', '零外链原生基线'),
    archetypeName: biCopy(
        'Zero-Webfont Native & Site-Inherited Control Baseline',
        '零外部字体原生与站点继承控制基线',
    ),
    uiFontSpec: 'system-ui / -apple-system / Segoe UI / PingFang SC / Microsoft YaHei (400)',
    numericFontSpec: 'Site Inter / system-ui tabular-nums',
    mathSymbolSpec: 'Native Georgia / Times New Roman true italic (1.05x) + lining sub/sup',
    numericWeightSpec: '500 Medium inputs / 600 SemiBold KPIs (500 dark)',
    opticalScaleSpec: '1.00x UI / 1.05x Math / 0.92x JetBrains Mono (0 KB external)',
    aestheticNote: biCopy(
        'Zero external webfont requests: pairs OS native Latin/CJK UI stacks (400) with site-bundled Inter tabular numerals (500/600, 500 in dark mode), screen-hinted Georgia/Times true italic physics variables (avoiding faux-oblique Inter), and 400 JetBrains Mono code at 0.92x.',
        '零外部网络字体请求：将操作系统原生中英文界面栈 (400) 与站点内置 Inter 等宽对齐数字 (500/600，暗色 500 防光晕)、原生真斜体 Georgia/Times 物理符号 (避免无斜体字重下的伪斜体) 及 0.92x JetBrains Mono (400) 代码结合，提供零开销对照基准。',
    ),
    googleFontsUrls: Object.freeze([]),
    expectedWebfonts: Object.freeze([]),
});
