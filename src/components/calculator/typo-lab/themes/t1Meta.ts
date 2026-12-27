import { biCopy } from '../../../../utils/calculator/index.ts';
import type { TypoThemeMeta } from './types.ts';

export const T1_THEME_META: TypoThemeMeta = Object.freeze({
    id: 't1',
    code: 'T1',
    shortName: biCopy('Fintech Sans', '现代无衬线'),
    archetypeName: biCopy(
        'Modern Fintech Clean Sans (Wise / Linear Style)',
        '现代金融科技纯净无衬线（Wise / Linear 风格）',
    ),
    uiFontSpec: 'Inter + Noto Sans SC (400/500/600)',
    numericFontSpec: 'Inter tabular-nums (tnum, lnum, cv05)',
    mathSymbolSpec: 'Inter 500 Italic + upright micro-spaced sub/sup',
    numericWeightSpec: '500 Medium (code 400)',
    opticalScaleSpec: '1.00x UI / 1.00x KPI / 0.97x CJK / 0.94x Code',
    aestheticNote: biCopy(
        'Proportional Inter + Noto Sans SC with rigid tabular numerals (tnum, lnum, cv05) at weight 500 across all inputs and KPIs; JetBrains Mono (400) isolated strictly to .mx3 code and copyable SI strings.',
        '全界面、输入框与核心读数统一采用 Inter + Noto Sans SC 比例无衬线等宽数字（字重 500，启用 tnum/lnum/cv05），消除粗体数字与中文标签的字重割裂；JetBrains Mono（字重 400）严格限定于 .mx3 脚本与 SI 复制串。',
    ),
    googleFontsUrls: Object.freeze([
        'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;600&display=swap',
    ]),
    expectedWebfonts: Object.freeze(['Inter', 'Noto Sans SC', 'JetBrains Mono']),
});
