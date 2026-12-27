/**
 * Cohesive Scientific Workbench Chrome (`WorkbenchHeader.tsx`):
 * - Row 1 (Level 0): Slim single-row utility bar (Literature Preset trigger, conditional Reset,
 *   ENG/SI Unit toggle, Basic/Advanced disclosure switch, quick Permalink copy, Wide View toggle).
 * - Row 1B (Level 1, gated behind Advanced mode): DMI sign convention toggle, live Neel chirality
 *   preview, A/B snapshot quick pin/compare selector, and Quick Export dropdown.
 * - Row 2 (Level 0): Visually separated Core vs Specialized Labs ARIA `tablist` with
 *   `ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard focus navigation and hover chunk preloading.
 * - Row 3 (Cross-Tab Context, shown ONLY when `activeTab !== 'core-mesh'`): Compact Tier-1 context
 *   telemetry strip so `l_ex`, `Delta_eff`, `K_eff`, `Q`, `kappa`, `REGIME`, and `MESH` remain
 *   visible across specialized tabs without duplicating `Core & Mesh` on initial load.
 * - Mandatory Safety Gates: Global invalid draft alert, zero-assumption `PromotionGateBanner`,
 *   and collapsible Partial-Overlay provenance notice.
 */

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
    Bi,
    DEFAULT_CALCULATOR_FIELDS_SI,
    UnitLabel,
    biCopy,
    downloadBlobSafe,
    formatJsonExport,
    formatLatexExport,
    formatMarkdownExport,
    localeSignal,
    pickBilingual,
    type CalculatorFieldKey,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import {
    BTN_MICRO,
    BTN_PRIMARY,
    BTN_SECONDARY,
    PromotionGateBanner,
    StatusBadge,
} from './SharedPrimitives.tsx';
import {
    V1_TABS,
    buildExportBundleFromStore,
    copyToClipboardSafe,
    describeMagneticRegime,
    formatDeltaBadgeText,
    formatQuantityForDisplay,
    gradeToStatusTier,
    type V1DisclosureMode,
    type V1TabId,
} from './v1Types.ts';

export interface WorkbenchHeaderProps {
    readonly store: CalculatorStore;
    readonly activeTab: V1TabId;
    readonly onSelectTab: (tab: V1TabId) => void;
    readonly onPreloadTab?: (tab: V1TabId) => void;
    readonly disclosureMode: V1DisclosureMode;
    readonly onSetDisclosureMode: (mode: V1DisclosureMode) => void;
    readonly onOpenExplorer: () => void;
    readonly onPreloadExplorer?: () => void;
}

function isUnmodifiedDefaultBaseline(store: CalculatorStore): boolean {
    if (store.singleSourcePresetId.value !== null || store.lastLoadedPreset.value !== null) {
        return false;
    }
    const coreKeys: readonly CalculatorFieldKey[] = [
        'M_s',
        'A_ex',
        'K_u1',
        'D_ind',
        'D_bulk',
        't',
        'dx',
        'dy',
        'dz',
        'Nx',
        'Ny',
        'Nz',
    ];
    return coreKeys.every(
        (k) => store.fields[k].siValue.value === DEFAULT_CALCULATOR_FIELDS_SI[k],
    );
}

export function WorkbenchHeader(props: WorkbenchHeaderProps): JSX.Element {
    const {
        store,
        activeTab,
        onSelectTab,
        onPreloadTab,
        disclosureMode,
        onSetDisclosureMode,
        onOpenExplorer,
        onPreloadExplorer,
    } = props;
    const [permalinkCopied, setPermalinkCopied] = useState(false);
    const [showChiralityNote, setShowChiralityNote] = useState(false);
    const [showExportMenu, setShowExportMenu] = useState(false);
    const [showProvenanceDetails, setShowProvenanceDetails] = useState(false);
    const [exportError, setExportError] = useState<string | null>(null);

    useEffect(() => {
        if (!showExportMenu) return;
        const onKey = (ev: KeyboardEvent): void => {
            if (ev.key === 'Escape') {
                ev.preventDefault();
                setShowExportMenu(false);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [showExportMenu]);

    const isAdvanced = disclosureMode === 'advanced';
    const unitMode = store.unitSystem.value;
    const dmiMode = store.dmiSignConvention.value;
    const chirality = store.chiralityPreview.value;
    const isWide = store.wideView.value;
    const statics = store.coreStatics.value;
    const mh = store.meshHealth.value;
    const mixedNotice = store.mixedStateNotice.value;
    const singlePresetId = store.singleSourcePresetId.value;
    const lastPreset = store.lastLoadedPreset.value;
    const snapA = store.snapshots.slotA.value;
    const snapB = store.snapshots.slotB.value;
    const activeSnapSlot = store.snapshots.activeComparisonSlot.value;
    const snapDiff = store.activeSnapshotComparison.value;
    const invalidDrafts = store.invalidDraftFields.value;

    const isDefaultPtCo = isUnmodifiedDefaultBaseline(store);
    const regimeSummary = describeMagneticRegime(statics);

    const handleSyncAndCopyPermalink = async (): Promise<void> => {
        const syncedQuery = store.syncPermalinkToHistory();
        const urlStr =
            typeof window !== 'undefined'
                ? `${window.location.origin}${window.location.pathname}${syncedQuery ?? store.encodePermalink(window.location.search)}`
                : store.encodePermalink();
        const ok = await copyToClipboardSafe(urlStr);
        if (ok) {
            setPermalinkCopied(true);
            setTimeout(() => setPermalinkCopied(false), 1800);
        }
    };

    const handleQuickExport = async (fmt: 'mx3' | 'md' | 'tex' | 'json'): Promise<void> => {
        setExportError(null);
        setShowExportMenu(false);
        if (fmt === 'mx3') {
            const mx3Res = await store.exportMx3ScriptAsync();
            if (!mx3Res || !mx3Res.valid) {
                setExportError(
                    pickBilingual(
                        {
                            en: 'Cannot export .mx3 yet: complete the readiness gate or missing mesh/damping fields.',
                            zh: '暂无法导出 .mx3：请先通过参数确认门控并补齐阻尼或网格字段。',
                        },
                        localeSignal.value,
                    ),
                );
                onSelectTab('exports-diff');
                return;
            }
            downloadBlobSafe({
                content: mx3Res.script,
                filename: 'simulation_setup.mx3',
                mimeType: 'text/plain;charset=utf-8',
            });
            return;
        }
        const bundle = buildExportBundleFromStore(store);
        if (fmt === 'md') {
            downloadBlobSafe({
                content: formatMarkdownExport(bundle),
                filename: 'micromag_summary.md',
                mimeType: 'text/markdown;charset=utf-8',
            });
        } else if (fmt === 'tex') {
            downloadBlobSafe({
                content: formatLatexExport(bundle),
                filename: 'micromag_parameters.tex',
                mimeType: 'application/x-tex;charset=utf-8',
            });
        } else {
            downloadBlobSafe({
                content: formatJsonExport(bundle),
                filename: 'micromag_reproducibility.json',
                mimeType: 'application/json;charset=utf-8',
            });
        }
    };

    const activateAndFocusTab = (targetId: V1TabId): void => {
        onPreloadTab?.(targetId);
        onSelectTab(targetId);
        if (typeof window !== 'undefined') {
            window.requestAnimationFrame(() => {
                document.getElementById(`v1-tab-${targetId}`)?.focus();
            });
        }
    };

    const handleTabKeyDown = (e: KeyboardEvent, idx: number): void => {
        if (e.key === 'ArrowRight') {
            e.preventDefault();
            const next = V1_TABS[(idx + 1) % V1_TABS.length];
            if (next) activateAndFocusTab(next.id);
        } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            const prev = V1_TABS[(idx - 1 + V1_TABS.length) % V1_TABS.length];
            if (prev) activateAndFocusTab(prev.id);
        } else if (e.key === 'Home') {
            e.preventDefault();
            const first = V1_TABS[0];
            if (first) activateAndFocusTab(first.id);
        } else if (e.key === 'End') {
            e.preventDefault();
            const last = V1_TABS[V1_TABS.length - 1];
            if (last) activateAndFocusTab(last.id);
        }
    };

    const coreTabs = V1_TABS.filter((t) => t.group === 'core');
    const labTabs = V1_TABS.filter((t) => t.group === 'lab');

    const contextMetrics =
        activeTab !== 'core-mesh'
            ? [
                  {
                      symbol: 'l_ex',
                      fmt: formatQuantityForDisplay(statics?.l_ex, {
                          siUnit: 'm',
                          engUnit: 'nm',
                          unitSystem: unitMode,
                          precisionDigits: 4,
                      }),
                      delta: formatDeltaBadgeText(snapDiff?.outputDeltas.l_ex),
                  },
                  {
                      symbol: 'Delta_eff',
                      fmt: formatQuantityForDisplay(statics?.Delta_eff, {
                          siUnit: 'm',
                          engUnit: 'nm',
                          unitSystem: unitMode,
                          precisionDigits: 4,
                      }),
                      delta: formatDeltaBadgeText(snapDiff?.outputDeltas.Delta_eff),
                  },
                  {
                      symbol: 'K_eff',
                      fmt: formatQuantityForDisplay(statics?.K_eff, {
                          siUnit: 'J/m^3',
                          engUnit: 'kJ/m^3',
                          unitSystem: unitMode,
                          precisionDigits: 4,
                      }),
                      delta: formatDeltaBadgeText(snapDiff?.outputDeltas.K_eff),
                  },
                  {
                      symbol: 'Q',
                      fmt: formatQuantityForDisplay(statics?.Q, {
                          siUnit: '',
                          unitSystem: unitMode,
                          precisionDigits: 3,
                      }),
                      delta: formatDeltaBadgeText(snapDiff?.outputDeltas.Q),
                  },
                  {
                      symbol: 'kappa',
                      fmt: formatQuantityForDisplay(statics?.kappa, {
                          siUnit: '',
                          unitSystem: unitMode,
                          precisionDigits: 3,
                      }),
                      delta: formatDeltaBadgeText(snapDiff?.outputDeltas.kappa),
                  },
              ]
            : [];

    return (
        <div class="space-y-2.5 min-w-0">
            {/* Unified Workbench Header Chrome (Toolbar + Separated Core/Labs Tablist + Cross-Tab Telemetry) */}
            <div class="border border-border rounded bg-background overflow-hidden">
                {/* ROW 1: Slim Utility Bar */}
                <div class="px-3 py-1.5 space-y-2">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <div class="flex items-center gap-1.5 flex-wrap min-w-0 max-w-full">
                            {/* Compact Active Preset Trigger (Opens Lazy 33-Preset Materials Explorer) */}
                            <button
                                type="button"
                                onMouseEnter={onPreloadExplorer}
                                onFocus={onPreloadExplorer}
                                onClick={onOpenExplorer}
                                class="inline-flex items-center gap-2 bg-background text-foreground border border-border rounded px-2.5 py-1 text-xs hover:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition-colors cursor-pointer min-w-0 max-w-full"
                                title={pickBilingual(
                                    {
                                        en: 'Open citation-backed Materials Explorer (33 literature presets)',
                                        zh: '打开文献溯源材料预设库（33 组单一来源参数集）',
                                    },
                                    localeSignal.value,
                                )}
                            >
                                <span class="text-text-muted shrink-0">
                                    <Bi en="Preset:" zh="材料:" />
                                </span>
                                {singlePresetId !== null && lastPreset !== null ? (
                                    <span class="font-mono font-semibold text-foreground truncate">
                                        <span class="text-accent mr-1">{lastPreset.formula}</span>
                                        <span class="text-text-muted">
                                            ({lastPreset.citation.shortCitation})
                                        </span>
                                    </span>
                                ) : isDefaultPtCo ? (
                                    <span class="font-mono font-semibold text-foreground truncate">
                                        Pt/Co{' '}
                                        <span class="text-text-muted font-normal">(Baseline)</span>
                                    </span>
                                ) : (
                                    <span class="font-mono font-semibold text-foreground truncate">
                                        <Bi en="Custom" zh="自定义" />
                                    </span>
                                )}
                                <span class="shrink-0 border-l border-border pl-2 font-mono text-[11px] font-semibold text-accent">
                                    <Bi en="Browse 33" zh="浏览 33 组" />
                                </span>
                            </button>

                            {!isDefaultPtCo ? (
                                <button
                                    type="button"
                                    onClick={() => store.resetToDefaultBaseline()}
                                    class={BTN_MICRO}
                                    title={pickBilingual(
                                        {
                                            en: 'Reset form to default Pt/Co baseline',
                                            zh: '重置表单至默认 Pt/Co 基准参数',
                                        },
                                        localeSignal.value,
                                    )}
                                >
                                    <Bi en="Reset" zh="重置" />
                                </button>
                            ) : null}
                        </div>

                        {/* Right Utility Controls: Unit Toggle + Basic/Advanced Switch + Permalink + Wide View */}
                        <div class="flex items-center gap-1.5 flex-wrap">
                            {/* Engineering / SI Unit Mode Toggle */}
                            <button
                                type="button"
                                onClick={() => store.toggleUnitSystem()}
                                class="inline-flex items-center gap-1.5 bg-background text-foreground border border-border rounded px-2.5 py-1 text-xs font-medium hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent transition-colors cursor-pointer"
                                title={pickBilingual(
                                    {
                                        en: 'Switch between Engineering units (kA/m, pJ/m, nm, mT) and Pure SI units (A/m, J/m, m, T)',
                                        zh: '在工程制单位 (kA/m, pJ/m, nm, mT) 与纯国际单位制 SI 之间切换',
                                    },
                                    localeSignal.value,
                                )}
                            >
                                <span class="text-text-muted">
                                    <Bi en="Units:" zh="单位:" />
                                </span>
                                <span class="font-mono font-bold text-accent">
                                    {unitMode === 'engineering' ? 'ENG' : 'SI'}
                                </span>
                            </button>

                            {/* Explicit Basic / Advanced Disclosure Switch (Default: Basic) */}
                            <div
                                role="group"
                                aria-label="Interface disclosure level"
                                class="inline-flex items-center border border-border rounded p-0.5 bg-background"
                            >
                                <button
                                    type="button"
                                    aria-pressed={!isAdvanced}
                                    onClick={() => onSetDisclosureMode('basic')}
                                    class={`px-2 py-0.5 text-xs rounded transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer ${
                                        !isAdvanced
                                            ? 'bg-accent text-background font-semibold'
                                            : 'text-foreground hover:text-accent font-medium'
                                    }`}
                                >
                                    <Bi en="Basic" zh="常用" />
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={isAdvanced}
                                    onClick={() => onSetDisclosureMode('advanced')}
                                    class={`px-2 py-0.5 text-xs rounded transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer ${
                                        isAdvanced
                                            ? 'bg-accent text-background font-semibold'
                                            : 'text-foreground hover:text-accent font-medium'
                                    }`}
                                >
                                    <Bi en="Advanced" zh="高级" />
                                </button>
                            </div>

                            {/* Quick Permalink Share */}
                            <button
                                type="button"
                                onClick={() => {
                                    void handleSyncAndCopyPermalink();
                                }}
                                class={BTN_SECONDARY}
                                title={pickBilingual(
                                    {
                                        en: 'Sync state to URL query and copy shareable permalink',
                                        zh: '同步当前参数至 URL 并复制可复现永久链接',
                                    },
                                    localeSignal.value,
                                )}
                            >
                                {permalinkCopied ? (
                                    <span class="font-mono text-accent font-bold">[COPIED]</span>
                                ) : (
                                    <Bi en="Link" zh="链接" />
                                )}
                            </button>

                            {/* Wide View Toggle */}
                            <button
                                type="button"
                                aria-pressed={isWide}
                                onClick={() => {
                                    store.wideView.value = !store.wideView.value;
                                }}
                                class={isWide ? BTN_PRIMARY : BTN_SECONDARY}
                            >
                                <Bi
                                    en={isWide ? 'Wide: ON' : 'Wide'}
                                    zh={isWide ? '宽屏: 开' : '宽屏'}
                                />
                            </button>
                        </div>
                    </div>

                    {/* ROW 1B: Advanced Engineering Strip (Gated Behind Advanced Mode) */}
                    {isAdvanced ? (
                        <div class="pt-2 border-t border-border space-y-2">
                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                {/* DMI Sign Convention + Live Neel Chirality Preview + Reset */}
                                <div class="flex items-center gap-1.5 flex-wrap">
                                    <button
                                        type="button"
                                        onClick={() =>
                                            store.setDmiSignConvention(
                                                dmiMode === 'mumax3-lifshitz'
                                                    ? 'bls-cycloid'
                                                    : 'mumax3-lifshitz',
                                            )
                                        }
                                        class={BTN_MICRO}
                                        title={pickBilingual(
                                            {
                                                en: 'Switch interfacial DMI sign convention between MuMax3 Lifshitz (Dind > 0 left-handed) and BLS Cycloid literature (D < 0 left-handed)',
                                                zh: '切换界面 DMI 符号约定：MuMax3 Lifshitz (Dind > 0 左旋) 与 BLS 文献约定 (D < 0 左旋)',
                                            },
                                            localeSignal.value,
                                        )}
                                    >
                                        <span class="font-bold text-accent">DMI:</span>
                                        <Bi
                                            en={
                                                dmiMode === 'mumax3-lifshitz'
                                                    ? 'MuMax3 Lifshitz'
                                                    : 'BLS Cycloid (-D)'
                                            }
                                            zh={
                                                dmiMode === 'mumax3-lifshitz'
                                                    ? 'MuMax3 约定'
                                                    : 'BLS 文献约定 (-D)'
                                            }
                                        />
                                    </button>

                                    <button
                                        type="button"
                                        aria-expanded={showChiralityNote}
                                        onClick={() => setShowChiralityNote(!showChiralityNote)}
                                        class={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 font-mono text-[11px] bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent cursor-pointer ${
                                            chirality.requiresExplicitSignConfirmation
                                                ? 'border border-dashed border-foreground text-foreground font-semibold'
                                                : chirality.neelDirection === 'achiral'
                                                  ? 'border border-dotted border-border text-text-muted'
                                                  : 'border border-accent text-accent font-semibold'
                                        }`}
                                    >
                                        <span>[CHIRALITY]</span>
                                        <Bi text={chirality.badgeLabel} />
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => store.resetToDefaultBaseline()}
                                        class={BTN_MICRO}
                                    >
                                        <Bi en="Reset Pt/Co" zh="重置默认" />
                                    </button>
                                </div>

                                {/* Quick A/B Snapshots + Quick Export */}
                                <div class="flex items-center gap-1.5 flex-wrap">
                                    <div class="inline-flex items-center gap-1 border border-border rounded bg-background px-1.5 py-0.5">
                                        <span class="font-mono text-[10px] text-text-muted">
                                            A/B:
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => store.pinCurrentSnapshot('A')}
                                            class="font-mono text-[11px] text-foreground hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent rounded px-1 cursor-pointer"
                                        >
                                            {snapA ? 'Pin A*' : 'Pin A'}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => store.pinCurrentSnapshot('B')}
                                            class="font-mono text-[11px] text-foreground hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent rounded px-1 cursor-pointer"
                                        >
                                            {snapB ? 'Pin B*' : 'Pin B'}
                                        </button>
                                        <select
                                            value={activeSnapSlot ?? ''}
                                            aria-label="Active A/B baseline comparison slot"
                                            onChange={(e) => {
                                                const v = e.currentTarget.value;
                                                store.snapshots.selectComparisonSlot(
                                                    v === 'A' ? 'A' : v === 'B' ? 'B' : null,
                                                );
                                            }}
                                            class="bg-background text-foreground font-mono text-[11px] border-l border-border pl-1 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                                        >
                                            <option value="">
                                                {pickBilingual(
                                                    { en: 'Diff: Off', zh: '对比: 关' },
                                                    localeSignal.value,
                                                )}
                                            </option>
                                            <option value="A" disabled={!snapA}>
                                                {pickBilingual(
                                                    { en: 'vs Slot A', zh: '对比 A' },
                                                    localeSignal.value,
                                                )}
                                            </option>
                                            <option value="B" disabled={!snapB}>
                                                {pickBilingual(
                                                    { en: 'vs Slot B', zh: '对比 B' },
                                                    localeSignal.value,
                                                )}
                                            </option>
                                        </select>
                                        {snapA || snapB ? (
                                            <button
                                                type="button"
                                                onClick={() => store.snapshots.clearAll()}
                                                class="font-mono text-[10px] text-text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent rounded px-1 cursor-pointer"
                                                title={pickBilingual(
                                                    {
                                                        en: 'Clear pinned A/B snapshots',
                                                        zh: '清除所有 A/B 快照',
                                                    },
                                                    localeSignal.value,
                                                )}
                                            >
                                                x
                                            </button>
                                        ) : null}
                                    </div>

                                    <div class="relative">
                                        <button
                                            type="button"
                                            aria-expanded={showExportMenu}
                                            onClick={() => setShowExportMenu(!showExportMenu)}
                                            class={BTN_MICRO}
                                        >
                                            <Bi en="Quick Export" zh="快捷导出" />
                                        </button>
                                        {showExportMenu ? (
                                            <div class="absolute right-0 mt-1 z-20 border border-foreground rounded bg-background text-foreground p-1.5 flex flex-col gap-1 min-w-[165px]">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        void handleQuickExport('mx3');
                                                    }}
                                                    class="text-left text-foreground font-mono text-xs px-2 py-1 rounded hover:bg-accent hover:text-background focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                                >
                                                    MuMax3 (.mx3)
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        void handleQuickExport('md');
                                                    }}
                                                    class="text-left text-foreground font-mono text-xs px-2 py-1 rounded hover:bg-accent hover:text-background focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                                >
                                                    Markdown (.md)
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        void handleQuickExport('tex');
                                                    }}
                                                    class="text-left text-foreground font-mono text-xs px-2 py-1 rounded hover:bg-accent hover:text-background focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                                >
                                                    LaTeX booktabs (.tex)
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        void handleQuickExport('json');
                                                    }}
                                                    class="text-left text-foreground font-mono text-xs px-2 py-1 rounded hover:bg-accent hover:text-background focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                                >
                                                    JSON Schema (.json)
                                                </button>
                                            </div>
                                        ) : null}
                                    </div>
                                </div>
                            </div>

                            {showChiralityNote ? (
                                <div class="border-t border-border pt-2 text-xs text-text-muted leading-relaxed">
                                    <Bi text={chirality.detailNote} />
                                </div>
                            ) : null}

                            {exportError ? (
                                <div class="border border-dashed border-foreground rounded bg-background text-foreground p-2 text-xs font-mono">
                                    [EXPORT NOTICE] {exportError}
                                </div>
                            ) : null}
                        </div>
                    ) : null}
                </div>

                {/* ROW 2: Visually Separated Core vs Specialized Labs ARIA Tablist */}
                <nav
                    aria-label="Calculator Scientific Workbench Modules"
                    class="border-t border-border bg-background px-2.5 py-1.5"
                >
                    <div
                        role="tablist"
                        aria-label="Workbench tabs"
                        class="flex flex-col sm:flex-row sm:items-center gap-1.5 flex-wrap"
                    >
                        {/* Core Navigation Group */}
                        <div role="none" class="flex items-center gap-1.5 flex-wrap">
                            <span class="font-mono text-[10px] font-semibold uppercase tracking-wider text-text-muted px-1 select-none">
                                <Bi en="Core" zh="核心" />
                            </span>
                            {coreTabs.map((tab) => {
                                const idx = V1_TABS.findIndex((t) => t.id === tab.id);
                                const isSelected = activeTab === tab.id;
                                return (
                                    <button
                                        key={tab.id}
                                        id={`v1-tab-${tab.id}`}
                                        role="tab"
                                        type="button"
                                        aria-selected={isSelected}
                                        aria-controls={`v1-panel-${tab.id}`}
                                        tabIndex={isSelected ? 0 : -1}
                                        onKeyDown={(e) => handleTabKeyDown(e, idx)}
                                        onClick={() => onSelectTab(tab.id)}
                                        class={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent cursor-pointer ${
                                            isSelected
                                                ? 'bg-accent text-background border-accent'
                                                : 'bg-background text-foreground border-border hover:border-accent hover:text-accent'
                                        }`}
                                    >
                                        <Bi text={tab.label} />
                                    </button>
                                );
                            })}
                        </div>

                        {/* Visual Group Separator */}
                        <div
                            aria-hidden="true"
                            class="hidden sm:block w-px h-4 bg-border mx-0.5 shrink-0"
                        />
                        <div aria-hidden="true" class="sm:hidden border-t border-border" />

                        {/* Specialized Labs & Exports Navigation Group */}
                        <div role="none" class="flex items-center gap-1.5 flex-wrap min-w-0">
                            <span class="font-mono text-[10px] font-semibold uppercase tracking-wider text-text-muted px-1 select-none">
                                <Bi en="Labs" zh="专项" />
                            </span>
                            {labTabs.map((tab) => {
                                const idx = V1_TABS.findIndex((t) => t.id === tab.id);
                                const isSelected = activeTab === tab.id;
                                const hasStaleIndicator =
                                    tab.id === 'plots-solvers' &&
                                    (store.plotsStaleGuard.isStale.value ||
                                        store.topologyStaleGuard.isStale.value ||
                                        store.skyrmionStaleGuard.isStale.value);

                                return (
                                    <button
                                        key={tab.id}
                                        id={`v1-tab-${tab.id}`}
                                        role="tab"
                                        type="button"
                                        aria-selected={isSelected}
                                        aria-controls={`v1-panel-${tab.id}`}
                                        tabIndex={isSelected ? 0 : -1}
                                        onMouseEnter={() => onPreloadTab?.(tab.id)}
                                        onFocus={() => onPreloadTab?.(tab.id)}
                                        onKeyDown={(e) => handleTabKeyDown(e, idx)}
                                        onClick={() => onSelectTab(tab.id)}
                                        class={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent cursor-pointer ${
                                            isSelected
                                                ? 'bg-accent text-background border-accent font-semibold'
                                                : 'bg-background text-foreground border-border hover:border-accent hover:text-accent'
                                        }`}
                                    >
                                        <Bi text={tab.label} />
                                        {hasStaleIndicator ? (
                                            <span
                                                class={`font-mono text-[10px] px-1 rounded border ${
                                                    isSelected
                                                        ? 'border-background text-background'
                                                        : 'border-dashed border-foreground text-foreground'
                                                }`}
                                            >
                                                STALE
                                            </span>
                                        ) : null}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </nav>

                {/* ROW 3: Cross-Tab Context Telemetry Strip (ONLY on Specialized Lab tabs 02..06; never duplicated on Core & Mesh) */}
                {activeTab !== 'core-mesh' ? (
                    <div
                        aria-label="Active Tier-1 Micromagnetic Context"
                        class="border-t border-border bg-background px-3 py-1.5 flex items-center justify-between gap-2 flex-wrap text-xs"
                    >
                        <div class="flex items-center gap-3 flex-wrap min-w-0 font-mono tabular-nums">
                            {contextMetrics.map((m) => (
                                <span key={m.symbol} class="inline-flex items-baseline gap-1">
                                    <span class="text-text-muted">{m.symbol}=</span>
                                    <span class="font-bold text-foreground">{m.fmt.valueText}</span>
                                    {m.fmt.status === 'ok' && m.fmt.displayUnit ? (
                                        <span class="text-[11px] text-text-muted">
                                            <UnitLabel unit={m.fmt.displayUnit} />
                                        </span>
                                    ) : null}
                                    {m.delta && m.delta !== '0%' ? (
                                        <span class="text-[10px] text-accent font-semibold">
                                            ({m.delta})
                                        </span>
                                    ) : null}
                                </span>
                            ))}
                        </div>

                        <div class="flex items-center gap-1.5 flex-wrap">
                            <StatusBadge
                                tier={regimeSummary.tier}
                                prefix="REGIME"
                                label={regimeSummary.pillLabel}
                            />
                            {mh?.valid ? (
                                <StatusBadge
                                    tier={gradeToStatusTier(mh.activeGrade)}
                                    prefix="MESH"
                                    label={`${mh.activeGrade.toUpperCase()} (${
                                        formatQuantityForDisplay(mh.activeResolutionRatio, {
                                            siUnit: '',
                                            unitSystem: unitMode,
                                            precisionDigits: 3,
                                        }).valueText
                                    }x)`}
                                />
                            ) : (
                                <StatusBadge tier="na" prefix="MESH" label="N/A" />
                            )}
                        </div>
                    </div>
                ) : null}
            </div>

            {/* MANDATORY SAFETY EXCEPTION: Global Invalid Draft Alert (Surfaces Even in Basic Mode) */}
            {invalidDrafts.length > 0 ? (
                <div
                    role="alert"
                    class="border-2 border-foreground rounded bg-background px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs"
                >
                    <div class="flex items-center gap-2 flex-wrap min-w-0">
                        <StatusBadge tier="fail" prefix="INVALID INPUT" />
                        <span class="text-foreground break-words">
                            <Bi
                                en={`Fix invalid numeric draft(s): ${invalidDrafts.join(', ')}`}
                                zh={`请修正无效数值输入: ${invalidDrafts.join(', ')}`}
                            />
                        </span>
                    </div>
                    {!isAdvanced ? (
                        <button
                            type="button"
                            onClick={() => onSetDisclosureMode('advanced')}
                            class={BTN_MICRO}
                        >
                            <Bi en="Inspect All Fields" zh="展开全部字段排查" />
                        </button>
                    ) : null}
                </div>
            ) : null}

            {/* MANDATORY SAFETY EXCEPTION: Core-Statics Zero-Assumption Confirmation Gate */}
            <PromotionGateBanner
                readiness={store.promotionReadiness.coreStatics.value}
                targetName={biCopy('Tier-1 Core Statics', '第一层核心静磁尺度')}
                store={store}
            />

            {/* Level-1 Collapsible Partial-Preset Provenance Notice (Compact 1-Line Summary When Active) */}
            {mixedNotice !== null &&
            (mixedNotice.highlightCarriedOverFields.length > 0 ||
                mixedNotice.chiralitySignNote !== null) ? (
                <div class="border border-dashed border-foreground rounded bg-background px-3 py-2 space-y-1.5 text-xs min-w-0">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <div class="flex items-center gap-2 flex-wrap min-w-0">
                            <StatusBadge tier="warn" prefix="PARTIAL OVERLAY" />
                            <span class="font-semibold text-foreground break-words">
                                <Bi text={mixedNotice.headline} />
                            </span>
                        </div>
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <button
                                type="button"
                                aria-expanded={isAdvanced || showProvenanceDetails}
                                onClick={() => setShowProvenanceDetails(!showProvenanceDetails)}
                                class={BTN_MICRO}
                            >
                                {isAdvanced || showProvenanceDetails ? (
                                    <Bi en="Hide Details" zh="收起溯源" />
                                ) : (
                                    <Bi en="Provenance Details" zh="展开溯源详情" />
                                )}
                            </button>
                            <button type="button" onClick={onOpenExplorer} class={BTN_MICRO}>
                                <Bi en="Clean Load" zh="纯净载入" />
                            </button>
                        </div>
                    </div>
                    {isAdvanced || showProvenanceDetails ? (
                        <div class="pt-1.5 border-t border-border space-y-1">
                            <div class="text-text-muted leading-snug break-words">
                                <Bi text={mixedNotice.body} />
                            </div>
                            {mixedNotice.chiralitySignNote ? (
                                <div class="text-foreground font-medium leading-snug break-words">
                                    <Bi text={mixedNotice.chiralitySignNote} />
                                </div>
                            ) : null}
                        </div>
                    ) : null}
                </div>
            ) : null}
        </div>
    );
}
