/**
 * Unified Top Utility Bar, Compact Inline `.mx3` Import Strip & Two-Group Tab Navigation
 * (`src/components/calculator/final/FinalToolbarHeader.tsx`).
 *
 * Implements Section 3.1 & Stage 4-R2 Polish:
 * - Consistent `h-8` (`32px`) 1px hairline borders across every toolbar control.
 * - Intent-driven chunk warming (`onPointerEnter` / `onFocus`) on Preset Browse,
 *   Advanced toggle, and Specialized Lab tabs so first switches feel instantaneous
 *   while preserving 0 B eager initial load.
 * - Compact post-import `.mx3` status banner with collapsible parameter details so rich
 *   scripts never push Core inputs below the `1440x900` fold.
 */

import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Bi, biCopy, pickBilingual } from '../../../utils/calculator/bi.ts';
import { localeSignal } from '../../../utils/calculator/runtime.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import { MathSym } from './MathTokens.tsx';
import { finalAsyncViews } from './asyncViewLoader.ts';
import {
    BTN_SECONDARY,
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalPill,
} from './FinalPrimitives.tsx';
import {
    FINAL_TABS,
    copyToClipboardSafe,
    formatScalarReadout,
    gradeToBadgeTone,
    localizeResolutionGrade,
    type AnyLabSubTabId,
    type FinalDisclosureMode,
    type FinalTabId,
    type Mx3ImportedState,
} from './finalTypes.ts';

export interface FinalToolbarHeaderProps {
    readonly store: CalculatorStore;
    readonly activeTab: FinalTabId;
    readonly onSelectTab: (tab: FinalTabId, subTab?: AnyLabSubTabId) => void;
    readonly disclosureMode: FinalDisclosureMode;
    readonly onChangeDisclosureMode: (mode: FinalDisclosureMode) => void;
    readonly onOpenMaterialsModal: (triggerEl: HTMLButtonElement | null) => void;
    readonly onImportMx3File: (file: File) => void;
    readonly mx3ImportState: Mx3ImportedState | null;
    readonly onDismissMx3Import: () => void;
    readonly onJumpToMx3AuditLab: () => void;
}

const COMPACT_APPLIED_PREVIEW_COUNT = 3;

export function FinalToolbarHeader(props: FinalToolbarHeaderProps): JSX.Element {
    const {
        store,
        activeTab,
        onSelectTab,
        disclosureMode,
        onChangeDisclosureMode,
        onOpenMaterialsModal,
        onImportMx3File,
        mx3ImportState,
        onDismissMx3Import,
        onJumpToMx3AuditLab,
    } = props;

    const locale = localeSignal.value;
    const unitSystem = store.unitSystem.value;
    const isWide = store.wideView.value;
    const singlePresetId = store.singleSourcePresetId.value;
    const lastPreset = store.lastLoadedPreset.value;

    const presetBtnRef = useRef<HTMLButtonElement | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const tabRefs = useRef<Partial<Record<FinalTabId, HTMLButtonElement | null>>>({});
    const [linkCopied, setLinkCopied] = useState(false);
    const [mx3DetailsExpanded, setMx3DetailsExpanded] = useState(false);

    useEffect(() => {
        setMx3DetailsExpanded(false);
    }, [mx3ImportState]);

    const handleCopyLink = async (): Promise<void> => {
        const syncedQuery = store.syncPermalinkToHistory();
        const urlStr =
            typeof window !== 'undefined'
                ? `${window.location.origin}${window.location.pathname}${syncedQuery ?? store.encodePermalink(window.location.search)}`
                : store.encodePermalink();
        const ok = await copyToClipboardSafe(urlStr);
        if (ok) {
            setLinkCopied(true);
            setTimeout(() => setLinkCopied(false), 1600);
        }
    };

    const handleTabKeyDown = (currentIdx: number, e: KeyboardEvent): void => {
        let nextIdx: number | null = null;
        if (e.key === 'ArrowRight') {
            nextIdx = (currentIdx + 1) % FINAL_TABS.length;
        } else if (e.key === 'ArrowLeft') {
            nextIdx = (currentIdx - 1 + FINAL_TABS.length) % FINAL_TABS.length;
        } else if (e.key === 'Home') {
            nextIdx = 0;
        } else if (e.key === 'End') {
            nextIdx = FINAL_TABS.length - 1;
        }
        if (nextIdx !== null) {
            e.preventDefault();
            const target = FINAL_TABS[nextIdx]!;
            onSelectTab(target.id);
            tabRefs.current[target.id]?.focus();
        }
    };

    const coreTab = FINAL_TABS[0]!;
    const labTabs = FINAL_TABS.slice(1);

    const statics = store.coreStatics.value;
    const mh = store.meshHealth.value;

    const appliedList = mx3ImportState?.appliedSummary ?? [];
    const hiddenAppliedCount = Math.max(0, appliedList.length - COMPACT_APPLIED_PREVIEW_COUNT);
    const visibleApplied = mx3DetailsExpanded
        ? appliedList
        : appliedList.slice(0, COMPACT_APPLIED_PREVIEW_COUNT);

    return (
        <header class="space-y-2.5 min-w-0">
            {/* Compact Title + Unified Utility Toolbar */}
            <div class="border border-border rounded bg-background divide-y divide-border min-w-0">
                <div class="px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
                    {/* Left Cluster: Preset Picker Trigger + Top-Level Import .mx3 */}
                    <div class="flex items-center gap-2 flex-wrap min-w-0">
                        <button
                            ref={presetBtnRef}
                            type="button"
                            data-action="open-materials-modal"
                            onPointerEnter={() => finalAsyncViews.warm('materials-modal')}
                            onFocus={() => finalAsyncViews.warm('materials-modal')}
                            onClick={() => onOpenMaterialsModal(presetBtnRef.current)}
                            class="cf-btn inline-flex items-center gap-2 h-8 max-w-full border border-border rounded bg-background px-2.5 text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer min-w-0"
                        >
                            <span class="text-xs text-text-muted shrink-0">
                                <Bi en="Preset:" zh="材料预设:" />
                            </span>
                            <span class="font-semibold text-foreground truncate max-w-[13rem]">
                                {singlePresetId !== null && lastPreset !== null ? (
                                    `${lastPreset.formula} (${lastPreset.citation.shortCitation})`
                                ) : lastPreset !== null ? (
                                    <Bi
                                        en={`${lastPreset.formula} (Modified)`}
                                        zh={`${lastPreset.formula} (已修改)`}
                                    />
                                ) : (
                                    <Bi en="Pt/Co Default" zh="Pt/Co 默认基准" />
                                )}
                            </span>
                            <span class="text-xs text-accent font-medium shrink-0">
                                <Bi en="Browse ▾" zh="浏览 ▾" />
                            </span>
                        </button>

                        <button
                            type="button"
                            data-action="import-mx3-top"
                            onClick={() => fileInputRef.current?.click()}
                            title={pickBilingual(
                                biCopy(
                                    'Import a local .mx3 script (or drag and drop anywhere on the calculator)',
                                    '导入本地 .mx3 脚本（也可直接将 .mx3 文件拖拽至计算器任意位置）',
                                ),
                                locale,
                            )}
                            class={BTN_SECONDARY}
                        >
                            <Bi en="Import .mx3" zh="导入 .mx3" />
                        </button>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".mx3,.txt"
                            aria-label="Import local MuMax3 .mx3 script"
                            onChange={(e) => {
                                const file = e.currentTarget.files?.[0];
                                if (file) {
                                    onImportMx3File(file);
                                }
                                e.currentTarget.value = '';
                            }}
                            class="hidden"
                        />
                    </div>

                    {/* Right Cluster: Eng Units|SI Units, Basic|Advanced, Wide: Off/On, Copy Link */}
                    <div class="flex items-center gap-2 flex-wrap">
                        {/* Segmented Unit Switch: Eng Units | SI Units */}
                        <div
                            role="group"
                            aria-label="Unit system"
                            class="inline-flex items-stretch h-8 border border-border rounded overflow-hidden bg-background"
                        >
                            <button
                                type="button"
                                data-unit-toggle="engineering"
                                aria-pressed={unitSystem === 'engineering' ? 'true' : 'false'}
                                onClick={() => store.setUnitSystem('engineering')}
                                class={`cf-seg-btn px-2.5 h-full cursor-pointer focus-visible:outline-2 focus-visible:outline-accent whitespace-nowrap ${
                                    unitSystem === 'engineering'
                                        ? 'bg-accent text-background'
                                        : 'bg-background text-foreground hover:text-accent'
                                }`}
                            >
                                <Bi en="Eng Units" zh="工程单位" />
                            </button>
                            <button
                                type="button"
                                data-unit-toggle="si"
                                aria-pressed={unitSystem === 'si' ? 'true' : 'false'}
                                onClick={() => store.setUnitSystem('si')}
                                class={`cf-seg-btn px-2.5 h-full border-l border-border cursor-pointer focus-visible:outline-2 focus-visible:outline-accent whitespace-nowrap ${
                                    unitSystem === 'si'
                                        ? 'bg-accent text-background'
                                        : 'bg-background text-foreground hover:text-accent'
                                }`}
                            >
                                <Bi en="SI Units" zh="SI 单位" />
                            </button>
                        </div>

                        {/* Segmented Complexity Switch: Basic | Advanced */}
                        <div
                            role="group"
                            aria-label="Complexity mode"
                            class="inline-flex items-stretch h-8 border border-border rounded overflow-hidden bg-background"
                        >
                            <button
                                type="button"
                                data-mode-toggle="basic"
                                aria-pressed={disclosureMode === 'basic' ? 'true' : 'false'}
                                onClick={() => onChangeDisclosureMode('basic')}
                                class={`cf-seg-btn px-2.5 h-full cursor-pointer focus-visible:outline-2 focus-visible:outline-accent ${
                                    disclosureMode === 'basic'
                                        ? 'bg-accent text-background'
                                        : 'bg-background text-foreground hover:text-accent'
                                }`}
                            >
                                <Bi en="Basic" zh="常用" />
                            </button>
                            <button
                                type="button"
                                data-mode-toggle="advanced"
                                aria-pressed={disclosureMode === 'advanced' ? 'true' : 'false'}
                                onPointerEnter={() =>
                                    finalAsyncViews.warm('core-advanced-drawers')
                                }
                                onFocus={() => finalAsyncViews.warm('core-advanced-drawers')}
                                onClick={() => onChangeDisclosureMode('advanced')}
                                class={`cf-seg-btn px-2.5 h-full border-l border-border cursor-pointer focus-visible:outline-2 focus-visible:outline-accent ${
                                    disclosureMode === 'advanced'
                                        ? 'bg-accent text-background'
                                        : 'bg-background text-foreground hover:text-accent'
                                }`}
                            >
                                <Bi en="Advanced" zh="高级" />
                            </button>
                        </div>

                        {/* Explicit Wide-Mode Toggle */}
                        <button
                            type="button"
                            data-action="toggle-wide"
                            aria-pressed={isWide ? 'true' : 'false'}
                            onClick={() => {
                                store.wideView.value = !isWide;
                            }}
                            class={`cf-btn inline-flex items-center justify-center h-8 rounded border px-2.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent whitespace-nowrap ${
                                isWide
                                    ? 'bg-accent text-background border-accent'
                                    : 'bg-background text-foreground border-border hover:border-accent hover:text-accent'
                            }`}
                        >
                            <Bi
                                en={isWide ? 'Wide: On' : 'Wide: Off'}
                                zh={isWide ? '宽屏: 开' : '宽屏: 关'}
                            />
                        </button>

                        {/* Explicit Copy Link Button (never bare '链接') */}
                        <button
                            type="button"
                            data-action="copy-permalink"
                            onClick={() => {
                                void handleCopyLink();
                            }}
                            class={`cf-btn inline-flex items-center justify-center h-8 rounded border px-2.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent whitespace-nowrap ${
                                linkCopied
                                    ? 'border-accent text-accent bg-background font-semibold'
                                    : 'border-border text-foreground bg-background hover:border-accent hover:text-accent'
                            }`}
                        >
                            {linkCopied ? (
                                <Bi en="Copied" zh="已复制" />
                            ) : (
                                <Bi en="Copy Link" zh="复制链接" />
                            )}
                        </button>
                    </div>
                </div>

                {/* Two-Group Tab Navigation: Core vs Specialized Labs */}
                <nav
                    aria-label="Calculator workspaces"
                    class="px-3 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap"
                >
                    <div
                        role="tablist"
                        aria-label="Micromagnetic calculator tabs"
                        class="flex items-center gap-2 flex-wrap min-w-0"
                    >
                        {/* Group 1: Core */}
                        <div class="inline-flex items-center gap-1.5 flex-wrap">
                            <span class="text-[11.5px] font-semibold text-text-muted">
                                <Bi en="Core:" zh="核心:" />
                            </span>
                            <button
                                type="button"
                                ref={(el) => {
                                    tabRefs.current[coreTab.id] = el;
                                }}
                                id={`cf-tab-${coreTab.id}`}
                                role="tab"
                                aria-selected={activeTab === coreTab.id ? 'true' : 'false'}
                                aria-controls={`cf-panel-${coreTab.id}`}
                                tabIndex={activeTab === coreTab.id ? 0 : -1}
                                onClick={() => onSelectTab(coreTab.id)}
                                onKeyDown={(e) => handleTabKeyDown(0, e as unknown as KeyboardEvent)}
                                class={`cf-btn inline-flex items-center h-7 rounded border px-2.5 text-xs cursor-pointer focus-visible:outline-2 focus-visible:outline-accent ${
                                    activeTab === coreTab.id
                                        ? 'bg-accent text-background border-accent font-semibold'
                                        : 'bg-background text-foreground border-border hover:border-accent hover:text-accent'
                                }`}
                            >
                                <Bi text={coreTab.label} />
                            </button>
                        </div>

                        <span
                            aria-hidden="true"
                            class="hidden sm:inline-block h-4 w-px bg-border mx-0.5"
                        />

                        {/* Group 2: Specialized Labs */}
                        <div class="inline-flex items-center gap-1.5 flex-wrap">
                            <span class="text-[11.5px] font-semibold text-text-muted">
                                <Bi en="Labs:" zh="专项:" />
                            </span>
                            {labTabs.map((t, idx) => {
                                const isActive = activeTab === t.id;
                                const labChunkKey = t.id as Exclude<FinalTabId, 'core-design'>;
                                return (
                                    <button
                                        key={t.id}
                                        type="button"
                                        ref={(el) => {
                                            tabRefs.current[t.id] = el;
                                        }}
                                        id={`cf-tab-${t.id}`}
                                        role="tab"
                                        aria-selected={isActive ? 'true' : 'false'}
                                        aria-controls={`cf-panel-${t.id}`}
                                        tabIndex={isActive ? 0 : -1}
                                        onPointerEnter={() => finalAsyncViews.warm(labChunkKey)}
                                        onFocus={() => finalAsyncViews.warm(labChunkKey)}
                                        onClick={() => onSelectTab(t.id)}
                                        onKeyDown={(e) =>
                                            handleTabKeyDown(
                                                idx + 1,
                                                e as unknown as KeyboardEvent,
                                            )
                                        }
                                        class={`cf-btn inline-flex items-center h-7 rounded border px-2.5 text-xs cursor-pointer focus-visible:outline-2 focus-visible:outline-accent ${
                                            isActive
                                                ? 'bg-accent text-background border-accent font-semibold'
                                                : 'bg-background text-foreground border-border hover:border-accent hover:text-accent'
                                        }`}
                                    >
                                        <Bi text={t.shortLabel} />
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </nav>
            </div>

            {/* Compact Post-Import .mx3 Status & Lab Jump Strip */}
            {mx3ImportState !== null ? (
                <div
                    role="status"
                    data-mx3-import-status={mx3ImportState.ok ? 'ok' : 'error'}
                    class={`rounded border px-3 py-1.5 space-y-1.5 text-xs ${
                        mx3ImportState.ok
                            ? 'border-accent bg-background'
                            : 'border-2 border-foreground bg-background'
                    }`}
                >
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <div class="flex items-center gap-1.5 flex-wrap min-w-0 flex-1">
                            <FinalPill tone={mx3ImportState.ok ? 'accent' : 'fail'}>
                                {mx3ImportState.ok ? (
                                    <Bi en=".mx3 Imported" zh="已导入 .mx3" />
                                ) : (
                                    <Bi en="Import Notice" zh="导入提示" />
                                )}
                            </FinalPill>
                            <span class="font-semibold text-foreground truncate max-w-[14rem]">
                                {mx3ImportState.fileName}
                            </span>
                            {mx3ImportState.report ? (
                                <FinalPill
                                    tone={
                                        mx3ImportState.report.counts.error > 0
                                            ? 'fail'
                                            : mx3ImportState.report.counts.warning > 0
                                              ? 'warn'
                                              : 'ok'
                                    }
                                >
                                    <Bi
                                        en={`${mx3ImportState.report.counts.error} Err / ${mx3ImportState.report.counts.warning} Warn`}
                                        zh={`${mx3ImportState.report.counts.error} 错误 / ${mx3ImportState.report.counts.warning} 警告`}
                                    />
                                </FinalPill>
                            ) : null}
                            <span class="cf-sublabel text-text-muted">
                                <Bi text={mx3ImportState.message} />
                            </span>
                            {visibleApplied.length > 0 ? (
                                <span class="cf-code text-[11px] text-foreground">
                                    ({visibleApplied.join(', ')}
                                    {!mx3DetailsExpanded && hiddenAppliedCount > 0 ? ', ...' : ''})
                                </span>
                            ) : null}
                            {hiddenAppliedCount > 0 ? (
                                <button
                                    type="button"
                                    data-action="toggle-mx3-applied-details"
                                    aria-expanded={mx3DetailsExpanded ? 'true' : 'false'}
                                    onClick={() => setMx3DetailsExpanded(!mx3DetailsExpanded)}
                                    class="cf-btn rounded border border-border bg-surface px-1.5 py-0.5 text-[11px] text-accent hover:border-accent cursor-pointer"
                                >
                                    {mx3DetailsExpanded ? (
                                        <Bi en="Less ▴" zh="收起 ▴" />
                                    ) : (
                                        <Bi
                                            en={`+${hiddenAppliedCount} more ▾`}
                                            zh={`展开其余 ${hiddenAppliedCount} 项 ▾`}
                                        />
                                    )}
                                </button>
                            ) : null}
                        </div>

                        <div
                            data-mx3-recommendations={
                                mx3ImportState.recommendations.length > 0 ? 'true' : undefined
                            }
                            class="flex items-center gap-1 flex-wrap shrink-0"
                        >
                            {mx3ImportState.recommendations.slice(0, 3).map((rec) => (
                                <button
                                    key={rec.id}
                                    type="button"
                                    data-mx3-rec={rec.id}
                                    title={pickBilingual(rec.reason, locale)}
                                    onPointerEnter={() => {
                                        if (rec.tabId !== 'core-design') {
                                            finalAsyncViews.warm(rec.tabId);
                                        }
                                    }}
                                    onClick={() => onSelectTab(rec.tabId, rec.subTabId)}
                                    class={BTN_SMALL_PRIMARY}
                                >
                                    <Bi text={rec.buttonLabel} />
                                </button>
                            ))}
                            {mx3ImportState.report ? (
                                <button
                                    type="button"
                                    data-action="jump-mx3-audit"
                                    onPointerEnter={() =>
                                        finalAsyncViews.warm('mx3-magnetometry')
                                    }
                                    onClick={onJumpToMx3AuditLab}
                                    class={BTN_SMALL}
                                >
                                    <Bi en=".mx3 Audit" zh="审计详情" />
                                </button>
                            ) : null}
                            <button
                                type="button"
                                aria-label={pickBilingual(
                                    biCopy('Dismiss .mx3 import notice', '关闭 .mx3 导入提示'),
                                    locale,
                                )}
                                onClick={onDismissMx3Import}
                                class={BTN_SMALL}
                            >
                                {'\u00d7'}
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}

            {/* Compact Live Context Strip When Inside a Specialized Lab */}
            {activeTab !== 'core-design' ? (
                <div class="border border-border rounded bg-background px-3 py-1.5 flex items-center justify-between gap-2 flex-wrap text-xs">
                    <div class="flex items-center gap-3 flex-wrap cf-tabular text-text-muted">
                        <span>
                            <MathSym symbol="M_s" />:{' '}
                            <strong class="text-foreground">
                                {store.fields.M_s.siValue.value !== null
                                    ? `${formatScalarReadout(store.fields.M_s.siValue.value * 1e-3, 4)} kA/m`
                                    : '--'}
                            </strong>
                        </span>
                        <span>
                            <MathSym symbol="A_ex" />:{' '}
                            <strong class="text-foreground">
                                {store.fields.A_ex.siValue.value !== null
                                    ? `${formatScalarReadout(store.fields.A_ex.siValue.value * 1e12, 4)} pJ/m`
                                    : '--'}
                            </strong>
                        </span>
                        <span>
                            <MathSym symbol="l_ex" />:{' '}
                            <strong class="text-foreground">
                                {statics?.l_ex.value !== null && statics?.l_ex.value !== undefined
                                    ? `${formatScalarReadout(statics.l_ex.value * 1e9, 3)} nm`
                                    : '--'}
                            </strong>
                        </span>
                        {mh ? (
                            <FinalPill tone={gradeToBadgeTone(mh.activeGrade)}>
                                <Bi en="Mesh:" zh="网格:" />{' '}
                                <Bi text={localizeResolutionGrade(mh.activeGrade)} />
                            </FinalPill>
                        ) : null}
                    </div>
                    <button
                        type="button"
                        onClick={() => onSelectTab('core-design')}
                        class={BTN_SMALL}
                    >
                        <Bi en="Back to Core Design" zh="返回基础仿真设计" />
                    </button>
                </div>
            ) : null}
        </header>
    );
}
