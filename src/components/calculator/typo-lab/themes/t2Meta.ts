import { biCopy } from '../../../../utils/calculator/index.ts';
import type { TypoThemeMeta } from './types.ts';

export const T2_THEME_META: TypoThemeMeta = Object.freeze({
    id: 't2',
    code: 'T2',
    shortName: biCopy('Swiss Plex', '瑞士仪器 Plex'),
    archetypeName: biCopy(
        'Swiss Scientific Instrument (IBM Plex Pair)',
        '瑞士精密科学仪器（IBM Plex 家族配对）',
    ),
    uiFontSpec: 'IBM Plex Sans + Noto Sans SC (400/500/600)',
    numericFontSpec: 'IBM Plex Mono tabular-nums',
    mathSymbolSpec: 'IBM Plex Sans True Italic (400i/500i) + upright sub',
    numericWeightSpec: '400 Regular inputs & code / 500 Medium KPIs',
    opticalScaleSpec: '1.00x UI / 0.96x Plex Mono / 0.96x CJK',
    aestheticNote: biCopy(
        'Swiss precision-instrument grotesque paired with 400/500 IBM Plex Mono registers optically scaled to match Chinese stroke density.',
        '瑞士精密仪器风 IBM Plex Sans 无衬线配合 400/500 字重 IBM Plex Mono 读数，光学缩放匹配中文笔画灰度。',
    ),
    googleFontsUrls: Object.freeze([
        'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:ital,wght@0,400;0,500;1,400;1,500&family=IBM+Plex+Sans:ital,wght@0,400;0,500;0,600;1,400;1,500&family=Noto+Sans+SC:wght@400;500;600&display=swap',
    ]),
    expectedWebfonts: Object.freeze(['IBM Plex Sans', 'IBM Plex Mono', 'Noto Sans SC']),
});

