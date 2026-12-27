/**
 * Lazy-Loaded Materials Explorer Modal Dialog for Prototype V1.
 *
 * Strictly loads the 33-preset catalog lazily via `loadMaterialsExplorerCatalogAsync()`
 * only when `isOpen` becomes `true` (never eager top-level).
 * Supports `Escape` key dismissal, backdrop click-outside dismissal, automatic focus
 * placement & restoration, `'featured'` default view (12 presets across 6 regimes),
 * toggleable full 33-preset catalog, bilingual titles/notes/citations/provenance, and
 * explicit Partial-Fill Overlay vs Clean Load actions.
 */

import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
    Bi,
    UnitLabel,
    convertFromSi,
    formatDisplayNumber,
    loadMaterialsExplorerCatalogAsync,
    localeSignal,
    pickBilingual,
    type CalculatorStore,
    type MaterialsExplorerCatalogSnapshot,
} from '../../../utils/calculator/index.ts';
import type {
    MaterialsExplorerParameterKey,
    MaterialsExplorerPreset,
    MaterialsExplorerRegimeId,
} from '../../../utils/micromag/materialsExplorer.ts';
import { BTN_MICRO, BTN_PRIMARY, BTN_SECONDARY, StatusBadge } from './SharedPrimitives.tsx';

export interface MaterialsExplorerModalProps {
    readonly isOpen: boolean;
    readonly onClose: () => void;
    readonly store: CalculatorStore;
}

const PARAM_DISPLAY_ROWS: ReadonlyArray<{
    readonly key: MaterialsExplorerParameterKey;
    readonly symbol: string;
    readonly engUnit: string;
    readonly siUnit: string;
}> = Object.freeze([
    { key: 'M_s', symbol: 'M_s', engUnit: 'kA/m', siUnit: 'A/m' },
    { key: 'A_ex', symbol: 'A_ex', engUnit: 'pJ/m', siUnit: 'J/m' },
    { key: 'K_u1', symbol: 'K_u1', engUnit: 'kJ/m^3', siUnit: 'J/m^3' },
    { key: 'D', symbol: 'D', engUnit: 'mJ/m^2', siUnit: 'J/m^2' },
    { key: 'K_s', symbol: 'K_s', engUnit: 'mJ/m^2', siUnit: 'J/m^2' },
    { key: 'D_s', symbol: 'D_s', engUnit: 'pJ/m', siUnit: 'J/m' },
    { key: 'alpha', symbol: 'alpha', engUnit: '', siUnit: '' },
    { key: 'g_factor', symbol: 'g', engUnit: '', siUnit: '' },
]);

function formatExplorerParamValue(
    siVal: number | null | undefined,
    engUnit: string,
    siUnit: string,
    useEng: boolean,
): { text: string; unit: string; isNull: boolean } {
    if (siVal === null || siVal === undefined) {
        return { text: '', unit: '', isNull: true };
    }
    const targetUnit = useEng ? engUnit : siUnit;
    if (targetUnit && targetUnit !== siUnit) {
        const conv = convertFromSi(siVal, targetUnit);
        if (conv !== null) {
            return { text: formatDisplayNumber(conv), unit: targetUnit, isNull: false };
        }
    }
    return { text: formatDisplayNumber(siVal), unit: siUnit, isNull: false };
}

export function MaterialsExplorerModal(props: MaterialsExplorerModalProps): JSX.Element | null {
    const { isOpen, onClose, store } = props;
    const [catalog, setCatalog] = useState<MaterialsExplorerCatalogSnapshot | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [tierFilter, setTierFilter] = useState<'featured' | 'all'>('featured');
    const [regimeFilter, setRegimeFilter] = useState<MaterialsExplorerRegimeId | 'all'>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [applyRecommendedMesh, setApplyRecommendedMesh] = useState(true);
    const [expandedPresetId, setExpandedPresetId] = useState<string | null>(null);
    const [applyingId, setApplyingId] = useState<string | null>(null);
    const searchInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        if (!isOpen) return;
        const prevActive =
            typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;

        const onKeyDown = (ev: KeyboardEvent): void => {
            if (ev.key === 'Escape') {
                ev.preventDefault();
                ev.stopPropagation();
                onClose();
            }
        };
        window.addEventListener('keydown', onKeyDown);

        const focusFrame = window.requestAnimationFrame(() => {
            searchInputRef.current?.focus();
        });

        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.cancelAnimationFrame(focusFrame);
            prevActive?.focus?.();
        };
    }, [isOpen, onClose]);

    useEffect(() => {
        if (!isOpen || catalog !== null) {
            return;
        }
        let cancelled = false;
        setLoadError(null);
        void loadMaterialsExplorerCatalogAsync()
            .then((snap) => {
                if (!cancelled) {
                    setCatalog(snap);
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    setLoadError(
                        err instanceof Error
                            ? err.message
                            : 'Failed to load Materials Explorer catalog.',
                    );
                }
            });
        return () => {
            cancelled = true;
        };
    }, [isOpen, catalog]);

    const filteredPresets = useMemo<readonly MaterialsExplorerPreset[]>(() => {
        if (!catalog) return [];
        const q = searchQuery.trim().toLowerCase();
        return catalog.presetList.filter((p) => {
            if (tierFilter === 'featured' && p.tier !== 'featured') {
                return false;
            }
            if (regimeFilter !== 'all' && p.regimeId !== regimeFilter) {
                return false;
            }
            if (q.length > 0) {
                const hay = [
                    p.id,
                    p.formula,
                    p.materialSystem,
                    p.name.en,
                    p.name.zh,
                    p.citation.shortCitation,
                    p.citation.journalReference,
                ]
                    .join(' ')
                    .toLowerCase();
                return hay.includes(q);
            }
            return true;
        });
    }, [catalog, tierFilter, regimeFilter, searchQuery]);

    if (!isOpen) {
        return null;
    }

    const useEng = store.unitSystem.value === 'engineering';
    const activeSingleId = store.singleSourcePresetId.value;

    const handleApply = async (
        preset: MaterialsExplorerPreset,
        mode: 'partial' | 'clean',
    ): Promise<void> => {
        setApplyingId(preset.id);
        try {
            const res =
                mode === 'clean'
                    ? await store.applyMaterialsPresetCleanAsync(preset.id, {
                          applyRecommendedMesh,
                      })
                    : await store.applyMaterialsPresetAsync(preset.id, {
                          applyRecommendedMesh,
                      });
            if (res.ok) {
                onClose();
            }
        } finally {
            setApplyingId(null);
        }
    };

    return (
        <div class="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-2.5 sm:p-6 overflow-y-auto">
            {/* Click-outside backdrop (zero text inside backdrop; dialog below is 100% solid bg-background) */}
            <div
                aria-hidden="true"
                onClick={onClose}
                class="fixed inset-0 bg-foreground opacity-25"
            />

            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="v1-explorer-modal-title"
                class="relative z-10 w-full max-w-4xl max-h-[88vh] flex flex-col border-2 border-foreground rounded bg-background text-foreground overflow-hidden min-w-0"
            >
                <div class="px-3.5 py-3 bg-background border-b border-border flex items-start justify-between gap-3 flex-wrap shrink-0">
                    <div class="space-y-1 min-w-0">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="font-mono text-xs font-bold uppercase px-1.5 py-0.5 border border-accent text-accent bg-background rounded">
                                CATALOG
                            </span>
                            <h2 id="v1-explorer-modal-title" class="text-base font-bold m-0">
                                <Bi
                                    en="Citation-Backed Materials Explorer (33 Single-Source Presets)"
                                    zh="文献溯源材料预设库（33 组单一来源参数集）"
                                />
                            </h2>
                        </div>
                        <div class="text-xs text-text-muted leading-relaxed">
                            <Bi
                                en="Zero silent cross-sample merging: unmeasured literature constants stay null (Unmeasured). Choose Partial-Fill Overlay to patch onto existing fields or Clean Load for isolated single-paper evaluation."
                                zh="严禁跨样品静默拼凑：文献未测参数严格保持 null (未测)。可选择增量覆盖（保留当前未覆盖字段并标记溯源）或纯净加载（先清空再载入单一文献）。"
                            />
                        </div>
                    </div>

                    <div class="flex items-center gap-1.5 flex-wrap">
                        <button
                            type="button"
                            onClick={() => {
                                store.resetToDefaultBaseline();
                                onClose();
                            }}
                            class={BTN_SECONDARY}
                        >
                            <Bi en="Reset Default (Pt/Co)" zh="恢复默认基准 (Pt/Co)" />
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                store.resetFormToEmpty();
                                onClose();
                            }}
                            class={BTN_SECONDARY}
                        >
                            <Bi en="Empty Form (All Null)" zh="清空表单 (全置空)" />
                        </button>
                        <button type="button" onClick={onClose} class={BTN_PRIMARY}>
                            <Bi en="Close [Esc]" zh="关闭 [Esc]" />
                        </button>
                    </div>
                </div>

                <div class="p-3.5 space-y-3 overflow-y-auto flex-1 min-w-0">
                    {/* Catalog Filter Controls */}
                    <div class="flex flex-col md:flex-row md:items-center justify-between gap-2.5 border border-border rounded bg-background p-2.5">
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <button
                                type="button"
                                onClick={() => setTierFilter('featured')}
                                class={tierFilter === 'featured' ? BTN_PRIMARY : BTN_SECONDARY}
                            >
                                <Bi en="Featured (12)" zh="精选代表 (12)" />
                            </button>
                            <button
                                type="button"
                                onClick={() => setTierFilter('all')}
                                class={tierFilter === 'all' ? BTN_PRIMARY : BTN_SECONDARY}
                            >
                                <Bi en="Full Catalog (33)" zh="完整目录 (33)" />
                            </button>

                            <label class="inline-flex items-center gap-1.5 sm:ml-2 text-xs text-foreground cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={applyRecommendedMesh}
                                    onChange={(e) =>
                                        setApplyRecommendedMesh(e.currentTarget.checked)
                                    }
                                    class="accent-accent"
                                />
                                <Bi
                                    en="Apply 7-smooth recommended mesh"
                                    zh="同步应用推荐 7-smooth 网格"
                                />
                            </label>
                        </div>

                        <div class="w-full md:w-64 min-w-0">
                            <input
                                ref={searchInputRef}
                                type="search"
                                value={searchQuery}
                                onInput={(e) => setSearchQuery(e.currentTarget.value)}
                                placeholder={pickBilingual(
                                    {
                                        en: 'Filter by formula, author, system...',
                                        zh: '按化学式、作者或体系筛选...',
                                    },
                                    localeSignal.value,
                                )}
                                class="w-full min-w-0 bg-background text-foreground border border-border rounded px-2.5 py-1.5 text-xs font-mono focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
                            />
                        </div>
                    </div>

                    {/* 6 Regime Pills */}
                    {catalog ? (
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <button
                                type="button"
                                onClick={() => setRegimeFilter('all')}
                                class={regimeFilter === 'all' ? BTN_PRIMARY : BTN_MICRO}
                            >
                                <Bi en="All 6 Regimes" zh="全部 6 大体系" />
                            </button>
                            {catalog.regimeList.map((reg) => (
                                <button
                                    key={reg.regimeId}
                                    type="button"
                                    onClick={() => setRegimeFilter(reg.regimeId)}
                                    class={regimeFilter === reg.regimeId ? BTN_PRIMARY : BTN_MICRO}
                                >
                                    <Bi text={reg.label} />
                                    <span class="font-mono tabular-nums ml-1">
                                        ({reg.presetIds.length})
                                    </span>
                                </button>
                            ))}
                        </div>
                    ) : null}

                    {/* Loading / Error / Preset Cards */}
                    {loadError ? (
                        <div class="border-2 border-foreground rounded p-3 text-xs font-mono">
                            [ERR] {loadError}
                        </div>
                    ) : !catalog ? (
                        <div class="border border-dashed border-border rounded p-6 text-center text-xs font-mono text-text-muted">
                            <Bi
                                en="Loading 33-preset Materials Explorer async chunk..."
                                zh="正在按需加载 33 组文献材料预设模块..."
                            />
                        </div>
                    ) : (
                        <div class="space-y-2.5">
                            <div class="text-xs font-mono tabular-nums text-text-muted">
                                <Bi
                                    en={`Showing ${filteredPresets.length} of ${catalog.presetList.length} single-source presets`}
                                    zh={`当前显示 ${filteredPresets.length} / ${catalog.presetList.length} 组单一文献预设`}
                                />
                            </div>

                            {filteredPresets.map((preset) => {
                                const isExpanded = expandedPresetId === preset.id;
                                const isCurrentSingle = activeSingleId === preset.id;
                                const isBusy = applyingId === preset.id;

                                return (
                                    <article
                                        key={preset.id}
                                        class={`rounded bg-background p-3 space-y-2.5 min-w-0 ${
                                            isCurrentSingle
                                                ? 'border-2 border-accent'
                                                : 'border border-border'
                                        }`}
                                    >
                                        <div class="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-2.5">
                                            <div class="space-y-1 min-w-0">
                                                <div class="flex items-center gap-1.5 flex-wrap">
                                                    <span class="font-mono text-[11px] font-bold px-1.5 py-0.5 border border-border bg-surface text-foreground rounded">
                                                        {preset.formula}
                                                    </span>
                                                    {preset.tier === 'featured' ? (
                                                        <StatusBadge
                                                            tier="pass"
                                                            prefix="FEATURED"
                                                        />
                                                    ) : (
                                                        <StatusBadge tier="na" prefix="SERIES" />
                                                    )}
                                                    {preset.params.D_sign_convention ===
                                                        'magnitude-only' &&
                                                    preset.params.D !== null &&
                                                    preset.params.D !== 0 ? (
                                                        <StatusBadge
                                                            tier="warn"
                                                            prefix="|D| MAG-ONLY"
                                                        />
                                                    ) : null}
                                                    {isCurrentSingle ? (
                                                        <StatusBadge
                                                            tier="accent"
                                                            prefix="ACTIVE"
                                                        />
                                                    ) : null}
                                                </div>

                                                <h3 class="text-sm font-bold m-0 text-foreground">
                                                    <Bi text={preset.name} />
                                                </h3>

                                                <div class="text-xs text-text-muted flex items-center gap-2 flex-wrap break-words">
                                                    <span class="font-semibold text-foreground">
                                                        {preset.citation.shortCitation}
                                                    </span>
                                                    <span>|</span>
                                                    <span>{preset.citation.journalReference}</span>
                                                    <span>({preset.citation.sourceLocator})</span>
                                                    {preset.citation.canonicalUrl ? (
                                                        <a
                                                            href={preset.citation.canonicalUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            class="font-mono text-[11px] text-accent break-all"
                                                        >
                                                            {preset.citation.doi
                                                                ? `DOI:${preset.citation.doi}`
                                                                : 'Source URL'}
                                                        </a>
                                                    ) : null}
                                                </div>

                                                <div class="text-xs text-foreground leading-relaxed">
                                                    <Bi text={preset.description} />
                                                </div>
                                            </div>

                                            <div class="flex items-center gap-1.5 shrink-0 flex-wrap">
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => {
                                                        void handleApply(preset, 'partial');
                                                    }}
                                                    class={BTN_PRIMARY}
                                                    title={pickBilingual(
                                                        {
                                                            en: 'Patch measured parameters onto form while keeping prior values for unmeasured fields',
                                                            zh: '将已测参数增量覆盖至当前表单，未测项保留原值并标记沿用提示',
                                                        },
                                                        localeSignal.value,
                                                    )}
                                                >
                                                    <Bi en="Partial-Fill Overlay" zh="增量覆盖" />
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => {
                                                        void handleApply(preset, 'clean');
                                                    }}
                                                    class={BTN_SECONDARY}
                                                    title={pickBilingual(
                                                        {
                                                            en: 'Clear form first and load strictly this paper without carry-over',
                                                            zh: '先清空表单再纯净载入该文献（未测参数严格留空）',
                                                        },
                                                        localeSignal.value,
                                                    )}
                                                >
                                                    <Bi en="Clean Load" zh="纯净载入" />
                                                </button>
                                                <button
                                                    type="button"
                                                    aria-expanded={isExpanded}
                                                    onClick={() =>
                                                        setExpandedPresetId(
                                                            isExpanded ? null : preset.id,
                                                        )
                                                    }
                                                    class={BTN_MICRO}
                                                >
                                                    {isExpanded ? (
                                                        <Bi en="Hide Provenance" zh="收起溯源" />
                                                    ) : (
                                                        <Bi
                                                            en="Provenance & Mesh"
                                                            zh="参数溯源与网格"
                                                        />
                                                    )}
                                                </button>
                                            </div>
                                        </div>

                                        {/* Compact Parameter Summary Row */}
                                        <div class="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-1.5 pt-2 border-t border-border">
                                            {PARAM_DISPLAY_ROWS.map((row) => {
                                                const val = preset.params[row.key];
                                                const fmt = formatExplorerParamValue(
                                                    val,
                                                    row.engUnit,
                                                    row.siUnit,
                                                    useEng,
                                                );
                                                const prov = preset.provenance[row.key];
                                                return (
                                                    <div
                                                        key={row.key}
                                                        class={`rounded px-1.5 py-1 font-mono tabular-nums text-[11px] min-w-0 ${
                                                            fmt.isNull
                                                                ? 'border border-dotted border-border text-text-muted bg-background'
                                                                : 'border border-border bg-background text-foreground'
                                                        }`}
                                                        title={`Source: ${prov.source}`}
                                                    >
                                                        <div class="text-[10px] text-text-muted font-semibold">
                                                            {row.symbol}
                                                        </div>
                                                        <div class="truncate font-semibold">
                                                            {fmt.isNull ? (
                                                                <Bi en="Unset" zh="未测" />
                                                            ) : (
                                                                <>
                                                                    {fmt.text}
                                                                    {fmt.unit ? (
                                                                        <span class="ml-0.5 text-[10px] font-normal text-text-muted">
                                                                            <UnitLabel
                                                                                unit={fmt.unit}
                                                                            />
                                                                        </span>
                                                                    ) : null}
                                                                </>
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                            <div class="rounded px-1.5 py-1 font-mono tabular-nums text-[11px] border border-border bg-background text-foreground min-w-0">
                                                <div class="text-[10px] text-text-muted font-semibold">
                                                    t
                                                </div>
                                                <div class="truncate font-semibold">
                                                    {preset.params.thickness_m !== null ? (
                                                        `${formatDisplayNumber(preset.params.thickness_m * 1e9)} nm`
                                                    ) : preset.isBulkCrystal ? (
                                                        <Bi en="Bulk" zh="体材料" />
                                                    ) : (
                                                        <Bi en="Unset" zh="未设" />
                                                    )}
                                                </div>
                                            </div>
                                            <div class="rounded px-1.5 py-1 font-mono tabular-nums text-[11px] border border-border bg-background text-foreground min-w-0">
                                                <div class="text-[10px] text-text-muted font-semibold">
                                                    T
                                                </div>
                                                <div class="truncate font-semibold">
                                                    {preset.params.temperature_K !== null ? (
                                                        `${formatDisplayNumber(preset.params.temperature_K)} K`
                                                    ) : (
                                                        <Bi en="Athermal" zh="零温静态" />
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Expanded Parameter Provenance, Caveats & Mesh Recommendation */}
                                        {isExpanded ? (
                                            <div class="border-t border-border pt-2.5 space-y-2.5 text-xs">
                                                <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
                                                    {PARAM_DISPLAY_ROWS.map((row) => {
                                                        const prov = preset.provenance[row.key];
                                                        return (
                                                            <div
                                                                key={`prov-${row.key}`}
                                                                class="border border-border rounded bg-background p-2 space-y-0.5"
                                                            >
                                                                <div class="flex items-center justify-between gap-2">
                                                                    <span class="font-mono font-bold text-accent">
                                                                        {row.symbol}
                                                                    </span>
                                                                    <span class="font-mono text-[10px] border border-border bg-background text-foreground rounded px-1">
                                                                        {prov.source}
                                                                    </span>
                                                                </div>
                                                                {prov.method ? (
                                                                    <div class="text-[11px] text-foreground">
                                                                        <Bi text={prov.method} />
                                                                    </div>
                                                                ) : null}
                                                                {prov.upstreamCitation ? (
                                                                    <div class="text-[11px] font-mono text-text-muted">
                                                                        <Bi
                                                                            en="Upstream:"
                                                                            zh="上游文献:"
                                                                        />{' '}
                                                                        {prov.upstreamCitation}
                                                                    </div>
                                                                ) : null}
                                                                {prov.caveat ? (
                                                                    <div class="text-[11px] text-text-muted">
                                                                        <Bi text={prov.caveat} />
                                                                    </div>
                                                                ) : null}
                                                            </div>
                                                        );
                                                    })}
                                                </div>

                                                {preset.caveats.length > 0 ? (
                                                    <div class="border border-dashed border-foreground rounded p-2 space-y-1">
                                                        <div class="font-mono text-[11px] font-bold">
                                                            <Bi
                                                                en="[LITERATURE CAVEATS]"
                                                                zh="[文献注意事项]"
                                                            />
                                                        </div>
                                                        {preset.caveats.map((c, idx) => (
                                                            <div
                                                                key={idx}
                                                                class="text-xs leading-snug"
                                                            >
                                                                <span class="font-mono text-[10px] mr-1.5 text-text-muted">
                                                                    ({c.kind})
                                                                </span>
                                                                <Bi text={c.summary} />
                                                            </div>
                                                        ))}
                                                    </div>
                                                ) : null}

                                                {preset.recommendedMesh ? (
                                                    <div class="border border-border rounded bg-background p-2 space-y-1">
                                                        <div class="flex items-center justify-between gap-2 flex-wrap font-mono tabular-nums text-[11px]">
                                                            <span class="font-bold text-accent">
                                                                RECOMMENDED MESH (
                                                                {preset.recommendedMesh.provenance})
                                                            </span>
                                                            <span>
                                                                Grid: {preset.recommendedMesh.Nx} x{' '}
                                                                {preset.recommendedMesh.Ny} x{' '}
                                                                {preset.recommendedMesh.Nz} | Cell:{' '}
                                                                {formatDisplayNumber(
                                                                    preset.recommendedMesh.dx * 1e9,
                                                                )}{' '}
                                                                x{' '}
                                                                {formatDisplayNumber(
                                                                    preset.recommendedMesh.dy * 1e9,
                                                                )}{' '}
                                                                x{' '}
                                                                {formatDisplayNumber(
                                                                    preset.recommendedMesh.dz * 1e9,
                                                                )}{' '}
                                                                nm
                                                            </span>
                                                        </div>
                                                        <div class="text-[11px] text-text-muted">
                                                            <Bi
                                                                text={
                                                                    preset.recommendedMesh.rationale
                                                                }
                                                            />
                                                        </div>
                                                    </div>
                                                ) : null}
                                            </div>
                                        ) : null}
                                    </article>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
