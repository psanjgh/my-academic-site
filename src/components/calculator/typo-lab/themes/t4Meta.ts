import { biCopy } from '../../../../utils/calculator/index.ts';
import type { TypoThemeMeta } from './types.ts';

export const T4_THEME_META: TypoThemeMeta = Object.freeze({
    id: 't4',
    code: 'T4',
    shortName: biCopy('Tech Console', '光学平衡控制台'),
    archetypeName: biCopy(
        'Refined Technical Console (Optical-Balanced v5 Evolution)',
        '精调技术控制台（光学平衡 V5 演进版）',
    ),
    uiFontSpec: 'Plus Jakarta Sans + Noto Sans SC (400/500/600)',
    numericFontSpec: 'JetBrains Mono tabular-nums (12.6px input / 13px KPI)',
    mathSymbolSpec: 'Plus Jakarta Sans Italic + upright 0.73em sub/sup',
    numericWeightSpec: '400 Input & Code / 500 KPI (never 700)',
    opticalScaleSpec: '1.00x UI / 0.93x JetBrains Mono / 0.96x CJK',
    aestheticNote: biCopy(
        'Neo-grotesque Plus Jakarta Sans UI paired with optically scaled 0.93x JetBrains Mono at weight 400-500 and tight tracking (-0.015em light / -0.01em dark) so scientific notation harmonizes with Noto Sans SC strokes without bold-700 glare.',
        'Plus Jakarta Sans 现代无衬线界面配合 0.93x 光学缩放、400-500 字重与微收字距的 JetBrains Mono，使科学计数法数字与思源黑体中文笔画密度自然协调，消除 700 粗体眩光与深色光晕。',
    ),
    googleFontsUrls: Object.freeze([
        'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;600&family=Plus+Jakarta+Sans:ital,wght@0,400;0,500;0,600;1,400;1,500&display=swap',
    ]),
    expectedWebfonts: Object.freeze(['Plus Jakarta Sans', 'Noto Sans SC', 'JetBrains Mono']),
});
