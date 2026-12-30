/**
 * Framed Materials / Literature Preset Modal (`src/components/calculator/final/FinalMaterialsModal.tsx`).
 *
 * Implements Section 3.4 & 4.2:
 * - Clearly framed modal (`border border-foreground`) with `Escape` dismissal and focus restoration.
 * - Separate **Featured Presets (6)** (`精选代表`) and **Full Literature Catalog (33)** (`完整文献目录`)
 *   tabs backed by the core catalog split:
 *   - Opening the modal loads ONLY `loadFeaturedMaterialsCatalogAsync()` (`materialsExplorerFeatured.ts`),
 *     making modal startup instantaneous with zero eager fetch of the full 33-preset catalog chunk.
 *   - Switching to Full Literature Catalog (33) or entering a search query lazily loads
 *     `loadMaterialsExplorerCatalogAsync()` (`materialsExplorer.ts`).
 * - Uses concise `Show Details` / `Hide Details` (`展开详情` / `收起详情`) triggers.
 */

import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Bi, biCopy, pickBilingual } from '../../../utils/calculator/bi.ts';
import { localeSignal } from '../../../utils/calculator/runtime.ts';
import {
    loadFeaturedMaterialsCatalogAsync,
    loadMaterialsExplorerCatalogAsync,
    type FeaturedMaterialsExplorerCatalogSnapshot,
    type MaterialsExplorerCatalogSnapshot,
} from '../../../utils/calculator/lazyEngines.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type { BilingualCopy } from '../../../utils/calculator/types.ts';
import {
    formatDisplayNumber,
    formatSiScientificNumber,
} from '../../../utils/calculator/units.ts';
import type {
    MaterialsExplorerParameterKey,
    MaterialsExplorerPreset,
    MaterialsExplorerPresetId,
    MaterialsExplorerRegimeGroup,
    MaterialsExplorerRegimeId,
    ParameterSourceKind,
} from '../../../utils/micromag/materialsExplorer.ts';
import { ChemUnit, MathSym, RichBiProse } from './MathTokens.tsx';
import {
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalPill,
} from './FinalPrimitives.tsx';

/**
 * Module-level resolved catalog caches + deduplicated in-flight loaders so closing and
 * reopening `FinalMaterialsModal` renders in 0 ms without flashing a loading state, while
 * keeping featured (12) and full (33) failure/retry states independent.
 */
let cachedFeaturedCatalog: FeaturedMaterialsExplorerCatalogSnapshot | null = null;
let inflightFeaturedCatalog: Promise<FeaturedMaterialsExplorerCatalogSnapshot> | null = null;
let cachedFullCatalog: MaterialsExplorerCatalogSnapshot | null = null;
let inflightFullCatalog: Promise<MaterialsExplorerCatalogSnapshot> | null = null;

function fetchFeaturedCatalogCached(): Promise<FeaturedMaterialsExplorerCatalogSnapshot> {
    if (cachedFeaturedCatalog !== null) {
        return Promise.resolve(cachedFeaturedCatalog);
    }
    if (inflightFeaturedCatalog !== null) {
        return inflightFeaturedCatalog;
    }
    const req = loadFeaturedMaterialsCatalogAsync()
        .then((snap) => {
            cachedFeaturedCatalog = snap;
            inflightFeaturedCatalog = null;
            return snap;
        })
        .catch((err: unknown) => {
            inflightFeaturedCatalog = null;
            throw err;
        });
    inflightFeaturedCatalog = req;
    return req;
}

function fetchFullCatalogCached(): Promise<MaterialsExplorerCatalogSnapshot> {
    if (cachedFullCatalog !== null) {
        return Promise.resolve(cachedFullCatalog);
    }
    if (inflightFullCatalog !== null) {
        return inflightFullCatalog;
    }
    const req = loadMaterialsExplorerCatalogAsync()
        .then((snap) => {
            cachedFullCatalog = snap;
            inflightFullCatalog = null;
            return snap;
        })
        .catch((err: unknown) => {
            inflightFullCatalog = null;
            throw err;
        });
    inflightFullCatalog = req;
    return req;
}

const INSPECTED_PARAM_KEYS: readonly MaterialsExplorerParameterKey[] = [
    'M_s',
    'A_ex',
    'K_u1',
    'K_s',
    'D',
    'D_s',
    'alpha',
    'g_factor',
];

const PARAM_SI_UNITS: Readonly<Record<MaterialsExplorerParameterKey, string>> = Object.freeze({
    M_s: 'A/m',
    A_ex: 'J/m',
    K_u1: 'J/m^3',
    K_s: 'J/m^2',
    D: 'J/m^2',
    D_s: 'J/m',
    alpha: '',
    g_factor: '',
});

const SOURCE_LABELS: Readonly<Record<ParameterSourceKind, BilingualCopy>> = Object.freeze({
    experiment: biCopy('Experiment', '实验实测'),
    'literature-benchmark': biCopy('Benchmark', '标准基准'),
    'secondary-citation': biCopy('Cited', '文献转引'),
    'micromagnetic-fit': biCopy('Fit', '微磁拟合'),
    dft: biCopy('DFT', '第一性原理'),
    'derived-conversion': biCopy('Derived', '公式换算'),
    assumed: biCopy('Assumed', '模拟假设'),
    'author-thesis-setup': biCopy('Setup', '模拟设定'),
    unmeasured: biCopy('Not in Paper', '文献未测'),
});

export interface FinalMaterialsModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
    readonly store: CalculatorStore;
}

export function FinalMaterialsModal(props: FinalMaterialsModalProps): JSX.Element | null {
    const { open, onClose, store } = props;
    const locale = localeSignal.value;
    const closeBtnRef = useRef<HTMLButtonElement | null>(null);

    const [activeCatalogTab, setActiveCatalogTab] = useState<'featured' | 'full'>('featured');
    const [regimeFilter, setRegimeFilter] = useState<MaterialsExplorerRegimeId | 'all'>('all');
    const [searchText, setSearchText] = useState('');
    const [applyRecommendedMesh, setApplyRecommendedMesh] = useState(true);
    const [expandedPresetId, setExpandedPresetId] = useState<MaterialsExplorerPresetId | null>(
        null,
    );

    const [featuredSnap, setFeaturedSnap] =
        useState<FeaturedMaterialsExplorerCatalogSnapshot | null>(() => cachedFeaturedCatalog);
    const [featuredLoading, setFeaturedLoading] = useState(false);
    const [featuredError, setFeaturedError] = useState<string | null>(null);
    const [fullSnap, setFullSnap] = useState<MaterialsExplorerCatalogSnapshot | null>(
        () => cachedFullCatalog,
    );
    const [fullLoading, setFullLoading] = useState(false);
    const [fullError, setFullError] = useState<string | null>(null);
    const [retrySeq, setRetrySeq] = useState(0);

    // 1. On modal open: fetch ONLY the lightweight curated featured module (0 ms if already cached)
    useEffect(() => {
        if (!open) return;
        const isCoarseTouch =
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(hover: none) and (pointer: coarse)').matches;
        if (!isCoarseTouch) {
            closeBtnRef.current?.focus({ preventScroll: true });
        }
        if (featuredSnap !== null) {
            return;
        }
        let cancelled = false;
        setFeaturedLoading(true);
        setFeaturedError(null);
        void fetchFeaturedCatalogCached()
            .then((snap) => {
                if (!cancelled) {
                    setFeaturedSnap(snap);
                    setFeaturedError(null);
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setFeaturedError(err instanceof Error ? err.message : String(err));
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setFeaturedLoading(false);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [open, featuredSnap, retrySeq]);

    // 2. Fetch full 33-preset catalog ONLY when switching to 'full' tab or running a search query
    const needsFullCatalog = activeCatalogTab === 'full' || searchText.trim().length > 0;
    useEffect(() => {
        if (!open || !needsFullCatalog || fullSnap !== null) {
            return;
        }
        let cancelled = false;
        setFullLoading(true);
        setFullError(null);
        void fetchFullCatalogCached()
            .then((snap) => {
                if (!cancelled) {
                    setFullSnap(snap);
                    setFullError(null);
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setFullError(err instanceof Error ? err.message : String(err));
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setFullLoading(false);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [open, needsFullCatalog, fullSnap, retrySeq]);

    // 3. Escape key dismissal
    useEffect(() => {
        if (!open) return;
        const onKey = (ev: KeyboardEvent): void => {
            if (ev.key === 'Escape') {
                ev.preventDefault();
                onClose();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    const regimeList: readonly MaterialsExplorerRegimeGroup[] =
        fullSnap?.regimeList ?? featuredSnap?.regimeList ?? [];

    const sourcePresets: readonly MaterialsExplorerPreset[] = useMemo(() => {
        if (needsFullCatalog) {
            return fullSnap?.presetList ?? featuredSnap?.featuredPresetList ?? [];
        }
        return featuredSnap?.featuredPresetList ?? [];
    }, [needsFullCatalog, fullSnap, featuredSnap]);

    const filteredPresets = useMemo<readonly MaterialsExplorerPreset[]>(() => {
        const q = searchText.trim().toLowerCase();
        return sourcePresets.filter((p) => {
            if (!needsFullCatalog && p.tier !== 'featured') return false;
            if (regimeFilter !== 'all' && p.regimeId !== regimeFilter) return false;
            if (!q) return true;
            return (
                p.id.toLowerCase().includes(q) ||
                p.formula.toLowerCase().includes(q) ||
                p.name.en.toLowerCase().includes(q) ||
                p.name.zh.toLowerCase().includes(q) ||
                p.citation.shortCitation.toLowerCase().includes(q)
            );
        });
    }, [sourcePresets, needsFullCatalog, regimeFilter, searchText]);

    const handleApply = async (
        id: MaterialsExplorerPresetId,
        mode: 'clean' | 'overlay',
    ): Promise<void> => {
        const res =
            mode === 'clean'
                ? await store.applyMaterialsPresetCleanAsync(id, { applyRecommendedMesh })
                : await store.applyMaterialsPresetAsync(id, { applyRecommendedMesh });
        if (res.ok) {
            onClose();
        }
    };

    if (!open) return null;

    const featuredCount = featuredSnap?.featuredPresetList.length ?? 6;
    const totalCount = featuredSnap?.totalCatalogPresetCount ?? 33;

    return (
        <div
            role="dialog"
            aria-modal="true"
            data-materials-modal
            aria-label={pickBilingual(
                biCopy('Materials & Literature Presets', '材料与文献预设库'),
                locale,
            )}
            onClick={(e) => {
                if (e.target === e.currentTarget) {
                    onClose();
                }
            }}
            style={{ backgroundColor: 'rgba(0, 0, 0, 0.52)' }}
            class="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-2 sm:p-4 overflow-y-auto overflow-x-hidden"
        >
            <div class="w-full max-w-4xl border border-foreground rounded bg-background divide-y divide-border overflow-hidden my-auto min-w-0">
                {/* Modal Header */}
                <div class="px-3.5 py-2.5 bg-surface flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-2 flex-wrap min-w-0">
                        <h2 class="cf-section-title m-0 text-foreground">
                            <Bi
                                en="Literature Material Presets"
                                zh="单源文献材料预设库"
                            />
                        </h2>
                        <FinalPill tone="muted">
                            <Bi en="Zero Composite Fallbacks" zh="严格单源溯源 · 零拼凑" />
                        </FinalPill>
                    </div>
                    <button
                        ref={closeBtnRef}
                        type="button"
                        data-action="close-materials-modal"
                        onClick={onClose}
                        class="cf-btn inline-flex items-center h-7 border border-foreground rounded bg-background px-2.5 text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        <Bi en="Close (Esc)" zh="关闭 (Esc)" />
                    </button>
                </div>

                {/* Primary Tabs (Featured vs Full Literature Catalog) + Search + Mesh Toggle */}
                <div class="px-3.5 py-2.5 space-y-2.5 bg-background text-xs min-w-0">
                    <div class="flex items-center justify-between gap-2 flex-wrap min-w-0">
                        <div
                            role="tablist"
                            aria-label="Preset catalog views"
                            class="grid grid-cols-2 sm:inline-flex w-full sm:w-auto items-stretch min-h-8 border border-border rounded overflow-hidden bg-background min-w-0"
                        >
                            <button
                                type="button"
                                role="tab"
                                data-catalog-tab="featured"
                                aria-selected={
                                    activeCatalogTab === 'featured' && !searchText.trim()
                                        ? 'true'
                                        : 'false'
                                }
                                onClick={() => {
                                    setActiveCatalogTab('featured');
                                    setSearchText('');
                                    if (
                                        regimeFilter !== 'all' &&
                                        regimeList.some(
                                            (r) =>
                                                r.regimeId === regimeFilter &&
                                                r.featuredPresetIds.length === 0,
                                        )
                                    ) {
                                        setRegimeFilter('all');
                                    }
                                }}
                                class={`cf-seg-btn px-2 sm:px-3 py-1 text-center justify-center truncate cursor-pointer focus-visible:outline-2 focus-visible:outline-accent ${
                                    activeCatalogTab === 'featured' && !searchText.trim()
                                        ? 'bg-accent text-background'
                                        : 'bg-background text-foreground hover:text-accent'
                                }`}
                            >
                                <Bi
                                    en={`Featured Presets (${featuredCount})`}
                                    zh={`精选代表 (${featuredCount})`}
                                />
                            </button>
                            <button
                                type="button"
                                role="tab"
                                data-catalog-tab="full"
                                aria-selected={needsFullCatalog ? 'true' : 'false'}
                                onClick={() => setActiveCatalogTab('full')}
                                class={`cf-seg-btn px-2 sm:px-3 py-1 text-center justify-center truncate border-l border-border cursor-pointer focus-visible:outline-2 focus-visible:outline-accent ${
                                    needsFullCatalog
                                        ? 'bg-accent text-background'
                                        : 'bg-background text-foreground hover:text-accent'
                                }`}
                            >
                                <Bi
                                    en={`Full Literature Catalog (${totalCount})`}
                                    zh={`完整文献目录 (${totalCount})`}
                                />
                            </button>
                        </div>

                        <div class="flex items-center gap-2 flex-wrap w-full sm:w-auto min-w-0">
                            <input
                                type="text"
                                data-catalog-search
                                value={searchText}
                                onInput={(e) =>
                                    setSearchText((e.currentTarget as HTMLInputElement).value)
                                }
                                placeholder={pickBilingual(
                                    biCopy(
                                        'Search formula, author, regime...',
                                        '搜索化学式、作者或磁相...',
                                    ),
                                    locale,
                                )}
                                aria-label={pickBilingual(
                                    biCopy('Search literature presets', '搜索文献材料预设'),
                                    locale,
                                )}
                                class="flex-1 min-w-0 sm:flex-none sm:w-56 h-8 rounded border border-border bg-background px-2.5 text-xs text-foreground focus:border-accent focus:outline-none"
                            />
                            <button
                                type="button"
                                aria-pressed={applyRecommendedMesh ? 'true' : 'false'}
                                onClick={() => setApplyRecommendedMesh(!applyRecommendedMesh)}
                                class={applyRecommendedMesh ? BTN_SMALL_PRIMARY : BTN_SMALL}
                            >
                                <Bi
                                    en={
                                        applyRecommendedMesh
                                            ? 'Recommended Mesh: On'
                                            : 'Recommended Mesh: Off'
                                    }
                                    zh={applyRecommendedMesh ? '同步推荐网格: 开' : '同步推荐网格: 关'}
                                />
                            </button>
                        </div>
                    </div>

                    {/* Regime Filter Strip + Reset Helpers */}
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <div class="flex items-center gap-1 flex-wrap">
                            <button
                                type="button"
                                onClick={() => setRegimeFilter('all')}
                                class={`cf-btn rounded border px-2 py-0.5 text-[11.5px] cursor-pointer ${
                                    regimeFilter === 'all'
                                        ? 'border-foreground font-semibold text-foreground bg-surface'
                                        : 'border-border text-text-muted bg-background hover:border-accent'
                                }`}
                            >
                                <Bi en="All Regimes" zh="全部体系" />
                            </button>
                            {regimeList.map((reg) => (
                                <button
                                    key={reg.regimeId}
                                    type="button"
                                    onClick={() => {
                                        setRegimeFilter(reg.regimeId);
                                        if (
                                            activeCatalogTab === 'featured' &&
                                            reg.featuredPresetIds.length === 0
                                        ) {
                                            setActiveCatalogTab('full');
                                        }
                                    }}
                                    class={`cf-btn rounded border px-2 py-0.5 text-[11.5px] cursor-pointer ${
                                        regimeFilter === reg.regimeId
                                            ? 'border-foreground font-semibold text-foreground bg-surface'
                                            : 'border-border text-text-muted bg-background hover:border-accent'
                                    }`}
                                >
                                    {reg.formula} (<Bi text={reg.targetTemperatureLabel} />)
                                </button>
                            ))}
                        </div>

                        <div class="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => {
                                    store.resetToDefaultBaseline();
                                    onClose();
                                }}
                                class={BTN_SMALL}
                            >
                                <Bi en="Reset Default" zh="恢复默认基准" />
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    store.resetFormToEmpty();
                                    onClose();
                                }}
                                class={BTN_SMALL}
                            >
                                <Bi en="Empty Form" zh="清空表单" />
                            </button>
                        </div>
                    </div>
                </div>

                {/* Preset List Body */}
                <div class="max-h-[440px] overflow-y-auto divide-y divide-border bg-background">
                    {(needsFullCatalog ? fullError : featuredError) ? (
                        <div class="p-4 flex items-center justify-between gap-2 flex-wrap text-xs text-foreground">
                            <span>
                                <Bi
                                    en="Failed to load literature preset catalog: "
                                    zh="加载文献材料预设目录失败："
                                />
                                {needsFullCatalog ? fullError : featuredError}
                            </span>
                            <button
                                type="button"
                                data-action="retry-materials-catalog"
                                onClick={() => setRetrySeq((n) => n + 1)}
                                class={BTN_SMALL_PRIMARY}
                            >
                                <Bi en="Retry Load" zh="重试加载" />
                            </button>
                        </div>
                    ) : (!featuredSnap && featuredLoading) ||
                      (needsFullCatalog && fullLoading && !fullSnap) ? (
                        <div class="p-5 text-xs text-text-muted text-center">
                            <Bi
                                en="Loading literature presets..."
                                zh="正在加载文献材料预设..."
                            />
                        </div>
                    ) : filteredPresets.length === 0 ? (
                        <div class="p-5 text-xs text-text-muted text-center">
                            <Bi
                                en="No presets matched your filter."
                                zh="未找到匹配的文献材料预设。"
                            />
                        </div>
                    ) : (
                        filteredPresets.map((p) => {
                            const isExpanded = expandedPresetId === p.id;
                            const isActive = store.singleSourcePresetId.value === p.id;
                            const hasRequiredStaticScales =
                                p.params.M_s !== null &&
                                p.params.A_ex !== null &&
                                p.params.K_u1 !== null;
                            const isSimulationComplete =
                                hasRequiredStaticScales &&
                                p.params.D !== null &&
                                p.params.alpha !== null;

                            return (
                                <div
                                    key={p.id}
                                    data-preset-card={p.id}
                                    class={`px-3.5 py-2.5 space-y-2 ${
                                        isActive ? 'border-l-2 border-l-accent bg-surface' : ''
                                    }`}
                                >
                                    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                                        <div class="min-w-0 space-y-0.5">
                                            <div class="flex items-center gap-1.5 flex-wrap">
                                                <span class="font-semibold text-[13.5px] text-foreground break-words">
                                                    <Bi text={p.name} />
                                                </span>
                                                <FinalPill tone="muted">
                                                    {p.citation.shortCitation}
                                                </FinalPill>
                                                {isSimulationComplete ? (
                                                    <FinalPill tone="ok">
                                                        <Bi
                                                            en="Complete Dataset"
                                                            zh="全参数完备"
                                                        />
                                                    </FinalPill>
                                                ) : hasRequiredStaticScales ? (
                                                    <FinalPill tone="accent">
                                                        <Bi
                                                            en="Core Scales (Confirm D/α)"
                                                            zh="核心完备 (确认 D/α)"
                                                        />
                                                    </FinalPill>
                                                ) : (
                                                    <FinalPill tone="muted">
                                                        <Bi
                                                            en="Partial Literature Data"
                                                            zh="文献部分实测"
                                                        />
                                                    </FinalPill>
                                                )}
                                            </div>

                                            {/* Key parameter preview line */}
                                            <div class="flex items-center gap-3 flex-wrap cf-tabular text-xs text-text-muted">
                                                <span>
                                                    <MathSym symbol="M_s" />:{' '}
                                                    <strong class="text-foreground">
                                                        {p.params.M_s !== null
                                                            ? `${formatDisplayNumber(Number((p.params.M_s * 1e-3).toPrecision(4)))} kA/m`
                                                            : '--'}
                                                    </strong>
                                                </span>
                                                <span>
                                                    <MathSym symbol="A_ex" />:{' '}
                                                    <strong class="text-foreground">
                                                        {p.params.A_ex !== null
                                                            ? `${formatDisplayNumber(Number((p.params.A_ex * 1e12).toPrecision(4)))} pJ/m`
                                                            : '--'}
                                                    </strong>
                                                </span>
                                                <span>
                                                    <MathSym symbol="K_u1" />:{' '}
                                                    <strong class="text-foreground">
                                                        {p.params.K_u1 !== null
                                                            ? `${formatDisplayNumber(Number((p.params.K_u1 * 1e-3).toPrecision(4)))} kJ/m\u00b3`
                                                            : '--'}
                                                    </strong>
                                                </span>
                                                <span>
                                                    <MathSym symbol="D" />:{' '}
                                                    <strong class="text-foreground">
                                                        {p.params.D !== null
                                                            ? `${formatDisplayNumber(Number((p.params.D * 1e3).toPrecision(4)))} mJ/m\u00b2`
                                                            : '--'}
                                                    </strong>
                                                </span>
                                            </div>
                                        </div>

                                        {/* Concise Actions: Show Details / Hide Details + Overlay + Load */}
                                        <div class="flex items-center gap-1.5 flex-wrap shrink-0">
                                            <button
                                                type="button"
                                                data-preset-details-toggle={p.id}
                                                aria-expanded={isExpanded ? 'true' : 'false'}
                                                onClick={() =>
                                                    setExpandedPresetId(isExpanded ? null : p.id)
                                                }
                                                class={BTN_SMALL}
                                            >
                                                {isExpanded ? (
                                                    <Bi en="Hide Details" zh="收起详情" />
                                                ) : (
                                                    <Bi en="Show Details" zh="展开详情" />
                                                )}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    void handleApply(p.id, 'overlay');
                                                }}
                                                title={pickBilingual(
                                                    biCopy(
                                                        'Overlay measured parameters while keeping existing values for unmeasured fields',
                                                        '仅覆盖该文献已测字段，保留当前表单其余参数',
                                                    ),
                                                    locale,
                                                )}
                                                class={BTN_SMALL}
                                            >
                                                <Bi en="Overlay" zh="叠加载入" />
                                            </button>
                                            <button
                                                type="button"
                                                data-preset-load={p.id}
                                                onClick={() => {
                                                    void handleApply(p.id, 'clean');
                                                }}
                                                class={BTN_SMALL_PRIMARY}
                                            >
                                                <Bi en="Load Preset" zh="纯净加载" />
                                            </button>
                                        </div>
                                    </div>

                                    {/* On-Demand Expandable Provenance & Mesh Rationale Drawer */}
                                    {isExpanded ? (
                                        <div class="pt-2 border-t border-border space-y-2 text-xs">
                                            <p class="m-0 cf-sublabel text-text-muted leading-snug">
                                                <RichBiProse text={p.description} />
                                            </p>

                                            <div class="border border-border rounded overflow-x-auto">
                                                <table class="w-full border-collapse text-left text-[11.5px]">
                                                    <thead class="cf-col-head border-b border-border bg-surface text-text-muted">
                                                        <tr class="divide-x divide-border">
                                                            <th class="px-2 py-1">
                                                                <Bi en="Param" zh="参数" />
                                                            </th>
                                                            <th class="px-2 py-1">
                                                                <Bi en="SI Value" zh="SI 数值" />
                                                            </th>
                                                            <th class="px-2 py-1">
                                                                <Bi en="Source" zh="来源类别" />
                                                            </th>
                                                            <th class="px-2 py-1">
                                                                <Bi en="Note" zh="溯源说明" />
                                                            </th>
                                                        </tr>
                                                    </thead>
                                                    <tbody class="divide-y divide-border bg-background">
                                                        {INSPECTED_PARAM_KEYS.map((pk) => {
                                                            const val = p.params[pk];
                                                            const prov = p.provenance[pk];
                                                            const u = PARAM_SI_UNITS[pk];
                                                            return (
                                                                <tr
                                                                    key={pk}
                                                                    class="divide-x divide-border align-top"
                                                                >
                                                                    <td class="px-2 py-1 whitespace-nowrap">
                                                                        <MathSym symbol={pk} />
                                                                    </td>
                                                                    <td class="px-2 py-1 cf-tabular whitespace-nowrap">
                                                                        {val !== null ? (
                                                                            <>
                                                                                {formatSiScientificNumber(
                                                                                    val,
                                                                                    5,
                                                                                )}{' '}
                                                                                {u ? (
                                                                                    <ChemUnit
                                                                                        unit={u}
                                                                                        className="text-text-muted"
                                                                                    />
                                                                                ) : null}
                                                                            </>
                                                                        ) : (
                                                                            <span class="text-text-muted">
                                                                                <Bi
                                                                                    en="Unmeasured"
                                                                                    zh="未测"
                                                                                />
                                                                            </span>
                                                                        )}
                                                                    </td>
                                                                    <td class="px-2 py-1 whitespace-nowrap">
                                                                        <FinalPill tone="muted">
                                                                            <Bi
                                                                                text={
                                                                                    SOURCE_LABELS[
                                                                                        prov.source
                                                                                    ]
                                                                                }
                                                                            />
                                                                        </FinalPill>
                                                                    </td>
                                                                    <td class="px-2 py-1 cf-sublabel text-text-muted">
                                                                        {prov.upstreamCitation ? (
                                                                            <span class="text-foreground font-medium mr-1">
                                                                                [{prov.upstreamCitation}]
                                                                            </span>
                                                                        ) : null}
                                                                        {prov.method ? (
                                                                            <span class="mr-1">
                                                                                <RichBiProse
                                                                                    text={prov.method}
                                                                                />
                                                                            </span>
                                                                        ) : null}
                                                                        {prov.caveat ? (
                                                                            <RichBiProse
                                                                                text={prov.caveat}
                                                                            />
                                                                        ) : null}
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </table>
                                            </div>

                                            <div class="flex items-center justify-between gap-2 flex-wrap cf-sublabel text-text-muted">
                                                <span>
                                                    <strong class="text-foreground">
                                                        {p.citation.shortCitation}
                                                    </strong>
                                                    : {p.citation.journalReference} (
                                                    {p.citation.sourceLocator})
                                                    {p.citation.doi
                                                        ? ` · DOI: ${p.citation.doi}`
                                                        : ''}
                                                </span>
                                                {p.recommendedMesh ? (
                                                    <span class="cf-tabular text-foreground">
                                                        <Bi en="Mesh:" zh="推荐网格:" />{' '}
                                                        {p.recommendedMesh.Nx} {'\u00d7'}{' '}
                                                        {p.recommendedMesh.Ny} {'\u00d7'}{' '}
                                                        {p.recommendedMesh.Nz} (
                                                        {formatDisplayNumber(
                                                            Number(
                                                                (
                                                                    p.recommendedMesh.dx * 1e9
                                                                ).toPrecision(3),
                                                            ),
                                                        )}{' '}
                                                        nm)
                                                    </span>
                                                ) : null}
                                            </div>
                                        </div>
                                    ) : null}
                                </div>
                            );
                        })
                    )}
                </div>
            </div>
        </div>
    );
}
