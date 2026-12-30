/**
 * Unified Top Utility Bar, Action-Clear `.mx3` Import Strip & Modular Workspace Navigation Deck
 * (`src/components/calculator/final/FinalToolbarHeader.tsx`).
 *
 * Implements Stage 4-R3 Toolbar Clarity & Anti-Crowding Architecture:
 * - Balanced two-row utility bar so controls never crowd or orphan-wrap across standard
 *   (~800px `<main>`), `wideView` (~1090px `<main>`), and `390px` mobile in both `en` and `zh-CN`,
 *   while keeping `1440x900` Core Basic inputs and outputs cleanly above `y = 900px`.
 * - Action-clear `.mx3` import trigger (`Click or Drop .mx3` / `单击或拖入导入 .mx3`) with
 *   upload/drop icon affordance.
 * - Unmistakable `Basic Mode | Advanced Mode` (`常用模式 | 高级模式`) segmented contrast.
 * - Elevated top-level Core + 5 Specialized Lab modular workspace deck (`cf-workspace-deck`)
 *   sharing `LabSubTabStrip`'s architectural card-in-well feel, clearly separated from inline
 *   parameter toggles.
 */

import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Bi, biCopy, pickBilingual } from '../../../utils/calculator/bi.ts';
import { localeSignal } from '../../../utils/calculator/runtime.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import { formatSiScientificNumber } from '../../../utils/calculator/units.ts';
import { ChemUnit, MathSym } from './MathTokens.tsx';
import { finalAsyncViews } from './asyncViewLoader.ts';
import {
    BTN_JUMP,
    BTN_SMALL,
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

export function buildShareablePermalinkUrl(
    store: Pick<CalculatorStore, 'syncPermalinkToHistory' | 'encodePermalink'>,
    loc?: {
        readonly origin: string;
        readonly pathname: string;
        readonly search: string;
        readonly hash: string;
    } | null,
): string {
    const syncedPathAndQuery = store.syncPermalinkToHistory();
    if (loc) {
        if (syncedPathAndQuery !== null) {
            return `${loc.origin}${syncedPathAndQuery}`;
        }
        const rawQuery = store.encodePermalink(loc.search);
        const searchPart = rawQuery.length > 0 ? `?${rawQuery}` : '';
        return `${loc.origin}${loc.pathname}${searchPart}${loc.hash || ''}`;
    }
    const fallbackQuery = store.encodePermalink();
    return fallbackQuery.length > 0 ? `?${fallbackQuery}` : '';
}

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
    const isDefaultBaseline = store.isDefaultBaseline.value;

    const presetBtnRef = useRef<HTMLButtonElement | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const tabRefs = useRef<Partial<Record<FinalTabId, HTMLButtonElement | null>>>({});
    const [linkCopied, setLinkCopied] = useState(false);
    const [mx3DetailsExpanded, setMx3DetailsExpanded] = useState(false);

    useEffect(() => {
        setMx3DetailsExpanded(false);
    }, [mx3ImportState]);

    const handleCopyLink = async (): Promise<void> => {
        const urlStr = buildShareablePermalinkUrl(
            store,
            typeof window !== 'undefined' ? window.location : null,
        );
        const ok = await copyToClipboardSafe(urlStr);
        if (ok) {
            setLinkCopied(true);
            setTimeout(() => setLinkCopied(false), 1600);
        }
    };

    const handleTabKeyDown = (currentIdx: number, e: KeyboardEvent): void => {
        let nextIdx: number | null = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            nextIdx = (currentIdx + 1) % FINAL_TABS.length;
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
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

    const statics = store.coreStatics.value;
    const mh = store.meshHealth.value;

    const appliedList = mx3ImportState?.appliedSummary ?? [];
    const hiddenAppliedCount = Math.max(0, appliedList.length - COMPACT_APPLIED_PREVIEW_COUNT);
    const visibleApplied = mx3DetailsExpanded
        ? appliedList
        : appliedList.slice(0, COMPACT_APPLIED_PREVIEW_COUNT);

    const msVal = store.fields.M_s.siValue.value;
    const aexVal = store.fields.A_ex.siValue.value;
    const lexVal = statics?.l_ex.value ?? null;

    return (
        <header class="space-y-1.5 min-w-0">
            {/* Balanced Two-Row Utility Deck (Zero Horizontal Crowding at ~800px, Wide & 390px) */}
            <div
                data-toolbar-utility-deck
                class="border border-border rounded bg-background divide-y divide-border min-w-0"
            >
                {/* Row 1: Literature Preset Source, Action-Clear .mx3 Import, Wide Toggle & Permalink */}
                <div class="px-2.5 py-1 flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-2 flex-wrap min-w-0">
                        <button
                            ref={presetBtnRef}
                            type="button"
                            data-action="open-materials-modal"
                            onPointerEnter={() => finalAsyncViews.warm('materials-modal')}
                            onFocus={() => finalAsyncViews.warm('materials-modal')}
                            onClick={() => onOpenMaterialsModal(presetBtnRef.current)}
                            class="cf-btn inline-flex items-center gap-1.5 h-7 max-w-full border border-border rounded bg-background px-2.5 text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer min-w-0"
                        >
                            <span class="text-xs text-text-muted shrink-0">
                                <Bi en="Preset:" zh="材料预设:" />
                            </span>
                            <span class="font-semibold text-foreground truncate max-w-[13.5rem]">
                                {singlePresetId !== null && lastPreset !== null ? (
                                    `${lastPreset.formula} (${lastPreset.citation.shortCitation})`
                                ) : lastPreset !== null ? (
                                    <Bi
                                        en={`${lastPreset.formula} (Modified)`}
                                        zh={`${lastPreset.formula} (已修改)`}
                                    />
                                ) : isDefaultBaseline ? (
                                    <Bi en="Pt/Co Default" zh="Pt/Co 默认基准" />
                                ) : (
                                    <Bi en="Custom Parameters" zh="自定义参数" />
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
                                    'Click to browse for a local .mx3 script or .ovf/.omf magnetization file, or drag and drop anywhere on this page',
                                    '单击选择本地 .mx3 脚本或 .ovf/.omf 磁化文件，或直接将文件拖入本页任意区域',
                                ),
                                locale,
                            )}
                            class="cf-btn inline-flex items-center gap-1.5 h-7 rounded border border-dashed border-accent bg-surface px-2.5 text-foreground hover:bg-background hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer whitespace-nowrap"
                        >
                            <svg
                                aria-hidden="true"
                                width="13"
                                height="13"
                                viewBox="0 0 16 16"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="1.6"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                                class="text-accent shrink-0"
                            >
                                <path d="M8 10V2.5M8 2.5L5 5.5M8 2.5l3 3" />
                                <path d="M2.5 10.5v2.25c0 .41.34.75.75.75h9.5c.41 0 .75-.34.75-.75V10.5" />
                            </svg>
                            <Bi en="Click or Drop .mx3 / .ovf" zh="单击或拖入导入 .mx3 / .ovf" />
                        </button>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".mx3,.txt,.ovf,.omf,.ohf,.oef"
                            aria-label="Import local MuMax3 .mx3 script or .ovf magnetization file"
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

                    <div class="flex items-center gap-2 flex-wrap">
                        <button
                            type="button"
                            data-action="toggle-wide"
                            aria-pressed={isWide ? 'true' : 'false'}
                            onClick={() => {
                                store.wideView.value = !isWide;
                            }}
                            class={`cf-btn inline-flex items-center justify-center h-7 rounded border px-2.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent whitespace-nowrap ${
                                isWide
                                    ? 'bg-accent text-background border-accent font-semibold'
                                    : 'bg-background text-foreground border-border hover:border-accent hover:text-accent'
                            }`}
                        >
                            <Bi
                                en={isWide ? 'Wide Layout: On' : 'Wide Layout: Off'}
                                zh={isWide ? '宽屏布局: 开' : '宽屏布局: 关'}
                            />
                        </button>

                        <button
                            type="button"
                            data-action="copy-permalink"
                            onClick={() => {
                                void handleCopyLink();
                            }}
                            class={`cf-btn inline-flex items-center justify-center h-7 rounded border px-2.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent whitespace-nowrap ${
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

                {/* Row 2: Unit System & Basic Mode | Advanced Mode (Unmistakable Active Contrast) */}
                <div class="px-2.5 py-1 bg-surface flex items-center justify-between gap-2 flex-wrap">
                    <div
                        role="group"
                        aria-label="Unit system"
                        class="inline-flex items-stretch h-[26px] border border-border rounded overflow-hidden bg-background"
                    >
                        <button
                            type="button"
                            data-unit-toggle="engineering"
                            aria-pressed={unitSystem === 'engineering' ? 'true' : 'false'}
                            onClick={() => store.setUnitSystem('engineering')}
                            class={`cf-seg-btn px-2.5 h-full inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent whitespace-nowrap ${
                                unitSystem === 'engineering'
                                    ? 'bg-accent text-background font-semibold'
                                    : 'bg-background text-text-muted hover:text-foreground'
                            }`}
                        >
                            <Bi en="Eng Units" zh="工程单位" />
                        </button>
                        <button
                            type="button"
                            data-unit-toggle="si"
                            aria-pressed={unitSystem === 'si' ? 'true' : 'false'}
                            onClick={() => store.setUnitSystem('si')}
                            class={`cf-seg-btn px-2.5 h-full inline-flex items-center gap-1.5 border-l border-border cursor-pointer focus-visible:outline-2 focus-visible:outline-accent whitespace-nowrap ${
                                unitSystem === 'si'
                                    ? 'bg-accent text-background font-semibold'
                                    : 'bg-background text-text-muted hover:text-foreground'
                            }`}
                        >
                            <Bi en="SI Units" zh="SI 单位" />
                        </button>
                    </div>

                    <div
                        role="group"
                        aria-label="Complexity mode"
                        class="inline-flex items-stretch h-[26px] border border-border rounded overflow-hidden bg-background"
                    >
                        <button
                            type="button"
                            data-mode-toggle="basic"
                            aria-pressed={disclosureMode === 'basic' ? 'true' : 'false'}
                            onClick={() => onChangeDisclosureMode('basic')}
                            class={`cf-seg-btn px-2.5 h-full inline-flex items-center gap-1.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent whitespace-nowrap ${
                                disclosureMode === 'basic'
                                    ? 'bg-accent text-background font-semibold'
                                    : 'bg-background text-text-muted hover:text-foreground'
                            }`}
                        >
                            {disclosureMode === 'basic' ? (
                                <span
                                    aria-hidden="true"
                                    class="inline-block w-1.5 h-1.5 rounded-full bg-background shrink-0"
                                />
                            ) : null}
                            <Bi en="Basic Mode" zh="常用模式" />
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
                            class={`cf-seg-btn px-2.5 h-full inline-flex items-center gap-1.5 border-l border-border cursor-pointer focus-visible:outline-2 focus-visible:outline-accent whitespace-nowrap ${
                                disclosureMode === 'advanced'
                                    ? 'bg-accent text-background font-semibold'
                                    : 'bg-background text-text-muted hover:text-foreground'
                            }`}
                        >
                            {disclosureMode === 'advanced' ? (
                                <span
                                    aria-hidden="true"
                                    class="inline-block w-1.5 h-1.5 rounded-full bg-background shrink-0"
                                />
                            ) : null}
                            <Bi en="Advanced Mode" zh="高级模式" />
                        </button>
                    </div>
                </div>
            </div>

            {/* Elevated Top-Level Modular Workspace Navigation Deck (Core + 5 Specialized Labs) */}
            <nav
                data-workspace-nav
                aria-label="Calculator workspaces"
                class="cf-workspace-deck p-1 min-w-0"
            >
                <div
                    role="tablist"
                    aria-label="Micromagnetic calculator tabs"
                    class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1 min-w-0"
                >
                    {FINAL_TABS.map((tab, idx) => {
                        const isActive = activeTab === tab.id;
                        const isCore = tab.group === 'core';
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                ref={(el) => {
                                    tabRefs.current[tab.id] = el;
                                }}
                                id={`cf-tab-${tab.id}`}
                                role="tab"
                                data-workspace-tab={tab.id}
                                aria-selected={isActive ? 'true' : 'false'}
                                aria-controls={`cf-panel-${tab.id}`}
                                tabIndex={isActive ? 0 : -1}
                                onPointerEnter={() => {
                                    if (!isCore) {
                                        finalAsyncViews.warm(
                                            tab.id as Exclude<FinalTabId, 'core-design'>,
                                        );
                                    }
                                }}
                                onFocus={() => {
                                    if (!isCore) {
                                        finalAsyncViews.warm(
                                            tab.id as Exclude<FinalTabId, 'core-design'>,
                                        );
                                    }
                                }}
                                onClick={() => onSelectTab(tab.id)}
                                onKeyDown={(e) =>
                                    handleTabKeyDown(idx, e as unknown as KeyboardEvent)
                                }
                                class="cf-workspace-card cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent min-w-0"
                            >
                                <div class="flex items-center justify-between gap-1 w-full min-w-0">
                                    <span
                                        class={`cf-tabular text-[10px] leading-none tracking-wide uppercase ${
                                            isActive
                                                ? 'text-accent font-semibold'
                                                : isCore
                                                  ? 'text-foreground font-semibold'
                                                  : 'text-text-muted font-medium'
                                        }`}
                                    >
                                        <Bi text={tab.indexTag} />
                                    </span>
                                    {isActive ? (
                                        <span
                                            aria-hidden="true"
                                            class="inline-block w-1.5 h-1.5 rounded-full bg-accent shrink-0"
                                        />
                                    ) : null}
                                </div>
                                <span
                                    class={`text-[12.5px] leading-snug break-words ${
                                        isActive
                                            ? 'font-semibold text-foreground'
                                            : 'font-medium text-foreground'
                                    }`}
                                >
                                    <Bi text={tab.shortLabel} />
                                </span>
                            </button>
                        );
                    })}
                </div>
            </nav>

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
                                    class={BTN_JUMP}
                                >
                                    <Bi text={rec.buttonLabel} />
                                </button>
                            ))}
                            {mx3ImportState.report ? (
                                <button
                                    type="button"
                                    data-action="jump-mx3-audit"
                                    onPointerEnter={() => finalAsyncViews.warm('mx3-thermal')}
                                    onClick={onJumpToMx3AuditLab}
                                    class={BTN_JUMP}
                                >
                                    <Bi en="View .mx3 Audit →" zh="查看 .mx3 审计 →" />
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
                                {msVal !== null ? (
                                    unitSystem === 'si' ? (
                                        <>
                                            {formatSiScientificNumber(msVal, 4)}{' '}
                                            <ChemUnit unit="A/m" className="text-text-muted" />
                                        </>
                                    ) : (
                                        <>
                                            {formatScalarReadout(msVal * 1e-3, 4)}{' '}
                                            <ChemUnit unit="kA/m" className="text-text-muted" />
                                        </>
                                    )
                                ) : (
                                    '--'
                                )}
                            </strong>
                        </span>
                        <span>
                            <MathSym symbol="A_ex" />:{' '}
                            <strong class="text-foreground">
                                {aexVal !== null ? (
                                    unitSystem === 'si' ? (
                                        <>
                                            {formatSiScientificNumber(aexVal, 4)}{' '}
                                            <ChemUnit unit="J/m" className="text-text-muted" />
                                        </>
                                    ) : (
                                        <>
                                            {formatScalarReadout(aexVal * 1e12, 4)}{' '}
                                            <ChemUnit unit="pJ/m" className="text-text-muted" />
                                        </>
                                    )
                                ) : (
                                    '--'
                                )}
                            </strong>
                        </span>
                        <span>
                            <MathSym symbol="l_ex" />:{' '}
                            <strong class="text-foreground">
                                {lexVal !== null ? (
                                    unitSystem === 'si' ? (
                                        <>
                                            {formatSiScientificNumber(lexVal, 4)}{' '}
                                            <ChemUnit unit="m" className="text-text-muted" />
                                        </>
                                    ) : (
                                        <>
                                            {formatScalarReadout(lexVal * 1e9, 3)}{' '}
                                            <ChemUnit unit="nm" className="text-text-muted" />
                                        </>
                                    )
                                ) : (
                                    '--'
                                )}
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
                        class={BTN_JUMP}
                    >
                        <Bi en="← Back to Core Design" zh="← 返回基础仿真设计" />
                    </button>
                </div>
            ) : null}
        </header>
    );
}
