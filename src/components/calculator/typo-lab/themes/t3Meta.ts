import { biCopy } from '../../../../utils/calculator/index.ts';
import type { TypoThemeMeta } from './types.ts';

export const T3_THEME_META: TypoThemeMeta = Object.freeze({
    id: 't3',
    code: 'T3',
    shortName: biCopy('Editorial Serif', '学术期刊衬线'),
    archetypeName: biCopy(
        'Academic Journal Editorial (Nature / APS Style)',
        '学术期刊编辑排版（Nature / APS 论文风格）',
    ),
    uiFontSpec: 'Source Sans 3 + Noto Sans SC (400/500/600)',
    numericFontSpec: 'Source Sans 3 tabular-nums lining-nums',
    mathSymbolSpec: 'Source Serif 4 Italic (opsz 8..60) + upright Roman/sub',
    numericWeightSpec: '500 Medium',
    opticalScaleSpec: '14.5px Serif Titles & KPIs / 14px Inputs & Math',
    aestheticNote: biCopy(
        'Nature Physics and Physical Review editorial serif headings and italic math symbols paired with humanist Source Sans 3 (500) tabular numerals and 0.92em weight-400 JetBrains Mono code.',
        '参照 Nature Physics 与 Physical Review 期刊规范，章节标题与物理变量采用 Source Serif 4 光学尺寸衬线（变量斜体、算符与下标正体），控件与表格读数采用 Source Sans 3（500 字重等宽齐线数字）。',
    ),
    googleFontsUrls: Object.freeze([
        'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;600&family=Source+Sans+3:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,500;0,8..60,600;0,8..60,700;1,8..60,400;1,8..60,500;1,8..60,600&display=swap',
    ]),
    expectedWebfonts: Object.freeze(['Source Serif 4', 'Source Sans 3', 'Noto Sans SC']),
});
