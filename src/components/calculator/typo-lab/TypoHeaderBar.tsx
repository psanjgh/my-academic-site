import type { JSX } from 'preact';
import {
    Bi,
    biCopy,
    localeSignal,
    pickBilingual,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import type { TypoFontLoadState } from './fontLoader.ts';
import { TYPO_THEMES } from './themes/registry.ts';
import type { TypoThemeId, TypoThemeMeta } from './themes/types.ts';
import { TypoPill, type TypoDisclosureMode } from './TypoSharedControls.tsx';

export interface TypoHeaderBarProps {
    readonly store: CalculatorStore;
    readonly activeTheme: TypoThemeId;
    readonly activeThemeMeta: TypoThemeMeta;
    readonly fontStatus: TypoFontLoadState;
    readonly specOpen: boolean;
    readonly disclosureMode: TypoDisclosureMode;
    readonly materialsModalOpen: boolean;
    readonly onSelectTheme: (themeId: TypoThemeId) => void;
    readonly onToggleSpec: () => void;
    readonly onSetDisclosureMode: (mode: TypoDisclosureMode) => void;
    readonly onOpenMaterialsModal: () => void;
}

export function TypoHeaderBar(props: TypoHeaderBarProps): JSX.Element {
    const {
        store,
        activeTheme,
        activeThemeMeta,
        fontStatus,
        specOpen,
        disclosureMode,
        materialsModalOpen,
        onSelectTheme,
        onToggleSpec,
        onSetDisclosureMode,
        onOpenMaterialsModal,
    } = props;

    const unitMode = store.unitSystem.value;
    const isEng = unitMode === 'engineering';
    const isWide = store.wideView.value;
    const invalidCount = store.invalidDraftFields.value.length;
    const locale = localeSignal.value;

    const presetId = store.singleSourcePresetId.value;
    const loadedPreset = store.lastLoadedPreset.value;
    const carriedCount = store.carriedOverFields.value.length;

    return (
        <section
            aria-label={pickBilingual(
                biCopy(
                    'Typography Theme Switcher & Calculator Controls',
                    '字体主题切换与计算器控制栏',
                ),
                locale,
            )}
            class="typo-bar border border-border rounded bg-background divide-y divide-border"
        >
            {/* Row 1: Typography Theme Switcher (T1..T5) + Utility Controls */}
            <div class="px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap bg-background">
                <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                    <div
                        role="group"
                        aria-label={pickBilingual(
                            biCopy(
                                'Typography theme switcher (Alt+1 to Alt+5)',
                                '字体主题切换 (Alt+1 至 Alt+5)',
                            ),
                            locale,
                        )}
                        class="inline-flex items-center flex-wrap rounded border border-border overflow-hidden text-xs"
                    >
                        {TYPO_THEMES.map((theme, idx) => {
                            const isActive = activeTheme === theme.id;
                            return (
                                <button
                                    key={theme.id}
                                    type="button"
                                    data-typo-theme-btn={theme.id}
                                    aria-pressed={isActive ? 'true' : 'false'}
                                    title={pickBilingual(theme.archetypeName, locale)}
                                    onClick={() => onSelectTheme(theme.id)}
                                    class={`typo-seg-btn px-2 py-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent cursor-pointer ${
                                        idx > 0 ? 'border-l border-border ' : ''
                                    }${
                                        isActive
                                            ? 'bg-accent text-background font-semibold'
                                            : 'bg-background text-foreground hover:text-accent'
                                    }`}
                                >
                                    <span>{theme.code}</span>
                                    <span class="hidden md:inline ml-1">
                                        <Bi text={theme.shortName} />
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    <button
                        type="button"
                        data-testid="typo-spec-toggle"
                        aria-expanded={specOpen ? 'true' : 'false'}
                        onClick={onToggleSpec}
                        class="typo-btn rounded border border-border bg-background px-2 py-1 text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        {specOpen ? (
                            <Bi en="Hide Spec" zh="收起规格" />
                        ) : (
                            <Bi en="Font Spec" zh="字体规格" />
                        )}
                    </button>
                </div>

                {/* Calculator Utility Controls (Materials Modal, ENG/SI, Basic/Adv, Wide) */}
                <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                    <button
                        id="typo-preset-trigger"
                        type="button"
                        aria-haspopup="dialog"
                        aria-expanded={materialsModalOpen ? 'true' : 'false'}
                        onClick={onOpenMaterialsModal}
                        class="typo-btn inline-flex items-center gap-1.5 min-w-0 max-w-full rounded border border-border bg-background px-2 py-1 text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        <span class="text-text-muted shrink-0">
                            <Bi en="Material:" zh="材料:" />
                        </span>
                        <span class="font-medium break-words">
                            {presetId !== null && loadedPreset ? (
                                loadedPreset.formula
                            ) : presetId !== null ? (
                                presetId
                            ) : carriedCount > 0 ? (
                                <Bi en="Overlay" zh="叠载" />
                            ) : (
                                'Pt/Co'
                            )}
                        </span>
                    </button>

                    <div
                        role="group"
                        aria-label={pickBilingual(
                            biCopy('Unit system switch', '单位制切换'),
                            locale,
                        )}
                        class="inline-flex items-center rounded border border-border overflow-hidden text-xs"
                    >
                        <button
                            type="button"
                            data-typo-unit-btn="engineering"
                            aria-pressed={isEng ? 'true' : 'false'}
                            onClick={() => store.setUnitSystem('engineering')}
                            class={`typo-seg-btn px-2 py-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent cursor-pointer ${
                                isEng
                                    ? 'bg-accent text-background font-semibold'
                                    : 'bg-background text-foreground hover:text-accent'
                            }`}
                        >
                            <Bi en="ENG" zh="工程" />
                        </button>
                        <button
                            type="button"
                            data-typo-unit-btn="si"
                            aria-pressed={!isEng ? 'true' : 'false'}
                            onClick={() => store.setUnitSystem('si')}
                            class={`typo-seg-btn border-l border-border px-2 py-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent cursor-pointer ${
                                !isEng
                                    ? 'bg-accent text-background font-semibold'
                                    : 'bg-background text-foreground hover:text-accent'
                            }`}
                        >
                            SI
                        </button>
                    </div>

                    <div
                        role="group"
                        aria-label={pickBilingual(
                            biCopy('Parameter disclosure level', '参数显示级别'),
                            locale,
                        )}
                        class="inline-flex items-center rounded border border-border overflow-hidden text-xs"
                    >
                        <button
                            type="button"
                            aria-pressed={disclosureMode === 'basic' ? 'true' : 'false'}
                            onClick={() => onSetDisclosureMode('basic')}
                            class={`typo-seg-btn px-2 py-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent cursor-pointer ${
                                disclosureMode === 'basic'
                                    ? 'bg-accent text-background font-semibold'
                                    : 'bg-background text-foreground hover:text-accent'
                            }`}
                        >
                            <Bi en="Basic" zh="常用" />
                        </button>
                        <button
                            type="button"
                            aria-pressed={disclosureMode === 'advanced' ? 'true' : 'false'}
                            onClick={() => onSetDisclosureMode('advanced')}
                            class={`typo-seg-btn border-l border-border px-2 py-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent cursor-pointer ${
                                disclosureMode === 'advanced'
                                    ? 'bg-accent text-background font-semibold'
                                    : 'bg-background text-foreground hover:text-accent'
                            }`}
                        >
                            <Bi en="Advanced" zh="高级" />
                        </button>
                    </div>

                    <button
                        type="button"
                        data-typo-wide-btn="true"
                        onClick={() => {
                            store.wideView.value = !store.wideView.value;
                        }}
                        aria-pressed={isWide ? 'true' : 'false'}
                        class={`typo-btn rounded border px-2 py-1 text-xs focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                            isWide
                                ? 'bg-accent text-background border-accent font-semibold'
                                : 'bg-background text-foreground border-border hover:border-accent hover:text-accent'
                        }`}
                    >
                        <Bi en={isWide ? 'Wide: On' : 'Wide'} zh={isWide ? '宽屏: 开' : '宽屏'} />
                    </button>

                    {invalidCount > 0 ? (
                        <TypoPill tone="fail">
                            <Bi
                                en={`${invalidCount} invalid`}
                                zh={`${invalidCount} 项输入错误`}
                            />
                        </TypoPill>
                    ) : null}
                </div>
            </div>

            {/* Row 2: One-Line Collapsible Active Theme Typography Spec Strip */}
            {specOpen ? (
                <div
                    data-testid="typo-spec-strip"
                    class="typo-spec-strip px-2.5 py-1.5 bg-surface text-xs flex items-center justify-between gap-2 flex-wrap"
                >
                    <div class="flex items-center gap-x-2 gap-y-0.5 flex-wrap min-w-0 text-foreground">
                        <span class="font-semibold text-accent shrink-0">
                            {activeThemeMeta.code}: <Bi text={activeThemeMeta.archetypeName} />
                        </span>
                        <span aria-hidden="true" class="text-text-muted">
                            |
                        </span>
                        <span class="text-text-muted">
                            <Bi en="UI:" zh="界面:" />{' '}
                            <span class="text-foreground">{activeThemeMeta.uiFontSpec}</span>
                        </span>
                        <span aria-hidden="true" class="text-text-muted">
                            |
                        </span>
                        <span class="text-text-muted">
                            <Bi en="Num:" zh="数字:" />{' '}
                            <span class="text-foreground">
                                {activeThemeMeta.numericFontSpec} ({activeThemeMeta.numericWeightSpec})
                            </span>
                        </span>
                        <span aria-hidden="true" class="text-text-muted">
                            |
                        </span>
                        <span class="text-text-muted">
                            <Bi en="Scale:" zh="光学比例:" />{' '}
                            <span class="text-foreground">{activeThemeMeta.opticalScaleSpec}</span>
                        </span>
                    </div>

                    <TypoPill
                        tone={
                            fontStatus === 'error'
                                ? 'fail'
                                : fontStatus === 'loaded' || fontStatus === 'native-zero'
                                  ? 'ok'
                                  : 'muted'
                        }
                    >
                        {fontStatus === 'native-zero' ? (
                            <Bi en="0 Webfonts (Native)" zh="零外链原生栈" />
                        ) : fontStatus === 'loaded' ? (
                            <Bi en="Webfonts Ready" zh="预览字体已加载" />
                        ) : fontStatus === 'error' ? (
                            <Bi en="Font CDN Blocked" zh="字体 CDN 受阻" />
                        ) : (
                            <Bi en="Loading Fonts..." zh="正在加载字体..." />
                        )}
                    </TypoPill>
                </div>
            ) : null}
        </section>
    );
}
