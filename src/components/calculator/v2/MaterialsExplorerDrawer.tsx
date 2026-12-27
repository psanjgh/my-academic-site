import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
    Bi,
    formatDisplayNumber,
    loadMaterialsExplorerCatalogAsync,
    localeSignal,
    type CalculatorStore,
    type MaterialsExplorerCatalogSnapshot,
} from '../../../utils/calculator/index.ts';
import type {
    MaterialsExplorerParameterKey,
    MaterialsExplorerPreset,
    MaterialsExplorerPresetId,
    MaterialsExplorerRegimeId,
} from '../../../utils/micromag/materialsExplorer.ts';
import { getMonoBadgeClass, shortProvenanceTag } from './formatters.ts';

export interface MaterialsExplorerDrawerProps {
    readonly store: CalculatorStore;
    readonly isOpen: boolean;
    readonly onClose: () => void;
}

const PROVENANCE_PARAM_KEYS: readonly MaterialsExplorerParameterKey[] = [
    'M_s',
    'A_ex',
    'K_u1',
    'K_s',
    'D',
    'D_s',
    'alpha',
    'g_factor',
];

function formatPresetParamBrief(
    preset: MaterialsExplorerPreset,
    key: MaterialsExplorerParameterKey,
): string {
    const val = preset.params[key];
    if (val === null || val === undefined) {
        return 'NULL';
    }
    return formatDisplayNumber(Number(val.toPrecision(4)));
}

/**
 * Level-2 On-Demand Materials Explorer Drawer (33 Single-Source Literature Presets across 6 Regimes).
 * Strictly obeys Split B: `loadMaterialsExplorerCatalogAsync()` is invoked ONLY after
 * explicit user interaction (`isOpen === true`), never on initial page mount.
 */
export function MaterialsExplorerDrawer({
    store,
    isOpen,
    onClose,
}: MaterialsExplorerDrawerProps): JSX.Element | null {
    const [isLoading, setIsLoading] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [catalog, setCatalog] = useState<MaterialsExplorerCatalogSnapshot | null>(null);
    const [catalogTier, setCatalogTier] = useState<'featured' | 'all'>('featured');
    const [selectedRegime, setSelectedRegime] = useState<MaterialsExplorerRegimeId | 'all'>('all');
    const [searchText, setSearchText] = useState('');
    const [applyRecommendedMesh, setApplyRecommendedMesh] = useState(true);
    const [expandedPresetId, setExpandedPresetId] = useState<MaterialsExplorerPresetId | null>(null);
    const [applyBusyId, setApplyBusyId] = useState<MaterialsExplorerPresetId | null>(null);

    const singlePresetId = store.singleSourcePresetId.value;
    const lastPreset = store.lastLoadedPreset.value;
    const mixedNotice = store.mixedStateNotice.value;
    const carriedFields = store.carriedOverFields.value;
    const locale = localeSignal.value;

    useEffect(() => {
        if (!isOpen) {
            return;
        }
        const handleKeyDown = (ev: KeyboardEvent): void => {
            if (ev.key === 'Escape') {
                ev.preventDefault();
                onClose();
                if (typeof document !== 'undefined') {
                    const trigger = document.getElementById('v2-explorer-trigger');
                    trigger?.focus();
                }
            }
        };
        if (typeof window !== 'undefined') {
            window.addEventListener('keydown', handleKeyDown);
            return () => window.removeEventListener('keydown', handleKeyDown);
        }
        return undefined;
    }, [isOpen, onClose]);

    useEffect(() => {
        if (!isOpen || catalog !== null || isLoading) {
            return;
        }
        setIsLoading(true);
        setLoadError(null);
        void loadMaterialsExplorerCatalogAsync()
            .then((snap) => {
                setCatalog(snap);
                setIsLoading(false);
            })
            .catch((err: unknown) => {
                setLoadError(
                    err instanceof Error
                        ? err.message
                        : 'Failed to lazy-load Materials Explorer catalog.',
                );
                setIsLoading(false);
            });
    }, [isOpen, catalog, isLoading]);

    if (!isOpen) {
        return null;
    }

    const handleApplyPreset = (
        presetId: MaterialsExplorerPresetId,
        mode: 'partial-overlay' | 'clean-load',
    ): void => {
        setApplyBusyId(presetId);
        const runner =
            mode === 'clean-load'
                ? store.applyMaterialsPresetCleanAsync(presetId, { applyRecommendedMesh })
                : store.applyMaterialsPresetAsync(presetId, { applyRecommendedMesh });
        void runner
            .then((res) => {
                setApplyBusyId(null);
                if (!res.ok && res.error) {
                    setLoadError(res.error);
                }
            })
            .catch((err: unknown) => {
                setApplyBusyId(null);
                setLoadError(err instanceof Error ? err.message : 'Preset load failed.');
            });
    };

    const filteredPresets: readonly MaterialsExplorerPreset[] = (() => {
        if (!catalog) return [];
        const q = searchText.trim().toLowerCase();
        return catalog.presetList.filter((p) => {
            if (catalogTier === 'featured' && p.tier !== 'featured') {
                return false;
            }
            if (selectedRegime !== 'all' && p.regimeId !== selectedRegime) {
                return false;
            }
            if (q.length > 0) {
                const hay =
                    `${p.id} ${p.formula} ${p.materialSystem} ${p.name.en} ${p.name.zh} ${p.citation.shortCitation} ${p.citation.journalReference}`.toLowerCase();
                return hay.includes(q);
            }
            return true;
        });
    })();

    return (
        <section
            aria-label="Literature Materials Explorer"
            class="border border-accent rounded bg-background p-4 space-y-3 min-w-0"
        >
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
                <div class="min-w-0 space-y-0.5">
                    <div class="flex flex-wrap items-center gap-2">
                        <h2 class="text-sm font-bold text-foreground m-0">
                            <Bi
                                en="Literature Materials Explorer (33 Single-Source Presets)"
                                zh="文献材料预设库（33 组单篇文献实测参数）"
                            />
                        </h2>
                        {singlePresetId !== null && lastPreset !== null ? (
                            <span class={getMonoBadgeClass('accent')}>
                                [SINGLE-SOURCE] {lastPreset.citation.shortCitation}
                            </span>
                        ) : carriedFields.length > 0 ? (
                            <span class={getMonoBadgeClass('warn')}>
                                [MIXED: {carriedFields.length} CARRIED]
                            </span>
                        ) : (
                            <span class={getMonoBadgeClass('muted')}>[CUSTOM / BASELINE]</span>
                        )}
                    </div>
                    {singlePresetId !== null && lastPreset !== null && (
                        <div class="text-xs text-text-muted">
                            <Bi text={lastPreset.name} /> ({lastPreset.citation.journalReference})
                        </div>
                    )}
                </div>

                <button
                    type="button"
                    onClick={() => {
                        onClose();
                        if (typeof document !== 'undefined') {
                            document.getElementById('v2-explorer-trigger')?.focus();
                        }
                    }}
                    class="border border-border rounded bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
                >
                    <Bi en="Close [Esc]" zh="收起 [Esc]" />
                </button>
            </div>

            {mixedNotice !== null &&
                (mixedNotice.clearSingleSourceBadge ||
                    carriedFields.length > 0 ||
                    mixedNotice.chiralitySignNote !== null) && (
                    <div class="border border-dashed border-accent rounded bg-background p-2.5 space-y-1 text-xs">
                        <div class="font-semibold text-foreground">
                            <span class="font-mono mr-1">[PROVENANCE]</span>
                            <Bi text={mixedNotice.headline} />
                        </div>
                        <div class="text-[11px] text-text-muted">
                            <Bi text={mixedNotice.body} />
                        </div>
                        {mixedNotice.chiralitySignNote && (
                            <div class="text-[11px] font-medium text-foreground">
                                <span class="font-mono mr-1">[|D| SIGN]</span>
                                <Bi text={mixedNotice.chiralitySignNote} />
                            </div>
                        )}
                    </div>
                )}

            {loadError !== null && (
                <div role="alert" class="border-2 border-foreground rounded p-2 text-xs font-mono">
                    [ERR] {loadError}
                </div>
            )}

            {isLoading || catalog === null ? (
                <div class="text-xs font-mono text-text-muted py-3">
                    <Bi
                        en="Lazy-loading 33-preset Materials Explorer async chunk..."
                        zh="正在按需异步加载 33 组文献材料预设库..."
                    />
                </div>
            ) : (
                <div class="space-y-2.5">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div
                            role="group"
                            aria-label="Preset Catalog Tier"
                            class="inline-flex border border-border rounded overflow-hidden"
                        >
                            <button
                                type="button"
                                onClick={() => setCatalogTier('featured')}
                                class={
                                    catalogTier === 'featured'
                                        ? 'bg-accent text-background px-2.5 py-1 text-xs font-semibold'
                                        : 'bg-background text-foreground px-2.5 py-1 text-xs hover:text-accent'
                                }
                            >
                                <Bi en="Featured (12)" zh="精选代表 (12)" />
                            </button>
                            <button
                                type="button"
                                onClick={() => setCatalogTier('all')}
                                class={
                                    catalogTier === 'all'
                                        ? 'bg-accent text-background px-2.5 py-1 text-xs font-semibold border-l border-border'
                                        : 'bg-background text-foreground px-2.5 py-1 text-xs border-l border-border hover:text-accent'
                                }
                            >
                                <Bi
                                    en={`Full Catalog (${catalog.presetList.length})`}
                                    zh={`完整目录 (${catalog.presetList.length})`}
                                />
                            </button>
                        </div>

                        <label class="inline-flex items-center gap-1.5 text-xs text-foreground cursor-pointer">
                            <input
                                type="checkbox"
                                checked={applyRecommendedMesh}
                                onChange={(e) =>
                                    setApplyRecommendedMesh(
                                        (e.currentTarget as HTMLInputElement).checked,
                                    )
                                }
                                class="accent-accent"
                            />
                            <Bi
                                en="Apply recommended 7-smooth mesh"
                                zh="同步应用推荐 7-smooth 网格"
                            />
                        </label>
                    </div>

                    <div class="flex flex-wrap items-center gap-1">
                        <button
                            type="button"
                            onClick={() => setSelectedRegime('all')}
                            class={
                                selectedRegime === 'all'
                                    ? 'bg-accent text-background border border-accent rounded px-2 py-0.5 text-[11px] font-mono font-semibold'
                                    : 'border border-border rounded bg-background px-2 py-0.5 text-[11px] font-mono text-text-muted hover:border-accent hover:text-accent'
                            }
                        >
                            <Bi en="All 6 Regimes" zh="全部 6 类体系" />
                        </button>
                        {catalog.regimeList.map((reg) => (
                            <button
                                key={reg.regimeId}
                                type="button"
                                onClick={() => setSelectedRegime(reg.regimeId)}
                                class={
                                    selectedRegime === reg.regimeId
                                        ? 'bg-accent text-background border border-accent rounded px-2 py-0.5 text-[11px] font-mono font-semibold'
                                        : 'border border-border rounded bg-background px-2 py-0.5 text-[11px] font-mono text-text-muted hover:border-accent hover:text-accent'
                                }
                            >
                                <Bi text={reg.label} />
                            </button>
                        ))}
                    </div>

                    <input
                        type="text"
                        value={searchText}
                        onInput={(e) =>
                            setSearchText((e.currentTarget as HTMLInputElement).value)
                        }
                        placeholder={
                            locale === 'zh-CN'
                                ? '搜索化学式、作者年份或体系（如 Fe3GaTe2, Sampaio, YIG）...'
                                : 'Filter by formula, author, year, or regime (e.g. Fe3GaTe2, Sampaio, YIG)...'
                        }
                        class="w-full border border-border rounded bg-background px-2.5 py-1.5 text-xs font-mono text-foreground placeholder:text-text-muted"
                    />

                    <div class="max-h-96 overflow-y-auto grid grid-cols-1 lg:grid-cols-2 gap-2.5 pr-1">
                        {filteredPresets.length === 0 ? (
                            <div class="text-xs text-text-muted py-2 lg:col-span-2">
                                <Bi
                                    en="No presets match the active filter. Switch to Full Catalog (33) to view extended series."
                                    zh="当前筛选条件下无匹配预设，可切换至完整目录 (33) 查看扩展序列。"
                                />
                            </div>
                        ) : (
                            filteredPresets.map((preset) => {
                                const isActiveSingle = singlePresetId === preset.id;
                                const isDetailsOpen = expandedPresetId === preset.id;
                                const isBusy = applyBusyId === preset.id;
                                const citeHref =
                                    preset.citation.canonicalUrl ??
                                    (preset.citation.doi
                                        ? `https://doi.org/${preset.citation.doi}`
                                        : null);

                                return (
                                    <article
                                        key={preset.id}
                                        class={
                                            isActiveSingle
                                                ? 'border-2 border-accent rounded bg-background p-3 space-y-2 min-w-0'
                                                : 'border border-border rounded bg-background p-3 space-y-2 min-w-0'
                                        }
                                    >
                                        <div class="flex flex-wrap items-start justify-between gap-2">
                                            <div class="min-w-0 space-y-0.5">
                                                <div class="flex flex-wrap items-center gap-1.5">
                                                    <code class="font-mono text-xs font-bold text-accent">
                                                        {preset.formula}
                                                    </code>
                                                    <span class="text-xs font-bold text-foreground">
                                                        <Bi text={preset.name} />
                                                    </span>
                                                    <span
                                                        class={getMonoBadgeClass(
                                                            preset.tier === 'featured'
                                                                ? 'ok'
                                                                : 'muted',
                                                        )}
                                                    >
                                                        {preset.tier === 'featured'
                                                            ? 'FEATURED'
                                                            : 'EXTENDED'}
                                                    </span>
                                                </div>
                                                <div class="text-[11px] text-text-muted flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                                    <span>
                                                        <Bi text={preset.sampleForm} />
                                                    </span>
                                                    <span>|</span>
                                                    <span class="font-mono">
                                                        {preset.citation.shortCitation}
                                                    </span>
                                                    {citeHref && (
                                                        <a
                                                            href={citeHref}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            class="font-mono text-[11px] text-accent"
                                                        >
                                                            [DOI/Ref]
                                                        </a>
                                                    )}
                                                </div>
                                            </div>

                                            <div class="flex flex-wrap items-center gap-1 shrink-0">
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() =>
                                                        handleApplyPreset(
                                                            preset.id,
                                                            'partial-overlay',
                                                        )
                                                    }
                                                    class="bg-accent text-background border border-accent rounded px-2 py-1 text-[11px] font-semibold disabled:bg-background disabled:text-text-muted disabled:border-border disabled:border-dotted disabled:cursor-not-allowed"
                                                    title={
                                                        locale === 'zh-CN'
                                                            ? '仅覆盖已测参数，保留当前表单其余字段并标记溯源'
                                                            : 'Overlay measured parameters onto current form while preserving unmeasured provenance'
                                                    }
                                                >
                                                    <Bi en="Partial-Fill" zh="增量覆盖" />
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() =>
                                                        handleApplyPreset(preset.id, 'clean-load')
                                                    }
                                                    class="border border-border rounded bg-background px-2 py-1 text-[11px] font-medium text-foreground hover:border-accent hover:text-accent disabled:text-text-muted disabled:border-dotted disabled:cursor-not-allowed"
                                                    title={
                                                        locale === 'zh-CN'
                                                            ? '先将表单清空为未测状态，再严格加载该单篇文献预设'
                                                            : 'Reset form to empty first, then load strictly this single-source preset'
                                                    }
                                                >
                                                    <Bi en="Clean Load" zh="纯净加载" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setExpandedPresetId(
                                                            isDetailsOpen ? null : preset.id,
                                                        )
                                                    }
                                                    class="border border-border rounded bg-background px-1.5 py-1 text-[11px] font-mono text-text-muted hover:text-accent"
                                                >
                                                    {isDetailsOpen ? (
                                                        <Bi en="Less" zh="收起" />
                                                    ) : (
                                                        <Bi en="Info" zh="详情" />
                                                    )}
                                                </button>
                                            </div>
                                        </div>

                                        <div class="flex flex-wrap gap-1">
                                            {PROVENANCE_PARAM_KEYS.map((pk) => {
                                                const prov = preset.provenance[pk];
                                                const isNull =
                                                    preset.params[pk] === null ||
                                                    preset.params[pk] === undefined;
                                                return (
                                                    <span
                                                        key={pk}
                                                        class={getMonoBadgeClass(
                                                            isNull ? 'muted' : 'ok',
                                                        )}
                                                    >
                                                        {pk}={formatPresetParamBrief(preset, pk)} [
                                                        {shortProvenanceTag(prov.source)}]
                                                    </span>
                                                );
                                            })}
                                        </div>

                                        {isDetailsOpen && (
                                            <div class="border-t border-border pt-2 space-y-1.5 text-[11px]">
                                                <div class="text-foreground">
                                                    <Bi text={preset.description} />
                                                </div>
                                                <div class="font-mono text-text-muted break-words">
                                                    {preset.citation.journalReference} (
                                                    {preset.citation.sourceLocator})
                                                </div>
                                                {preset.recommendedMesh && (
                                                    <div class="border border-border rounded p-1.5 font-mono tabular-nums text-text-muted">
                                                        <div>
                                                            Mesh [{preset.recommendedMesh.provenance}
                                                            ]: {preset.recommendedMesh.Nx} x{' '}
                                                            {preset.recommendedMesh.Ny} x{' '}
                                                            {preset.recommendedMesh.Nz} @{' '}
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
                                                        </div>
                                                        <div class="font-sans mt-0.5">
                                                            <Bi
                                                                text={
                                                                    preset.recommendedMesh.rationale
                                                                }
                                                            />
                                                        </div>
                                                    </div>
                                                )}
                                                {preset.caveats.length > 0 && (
                                                    <ul class="m-0 pl-4 space-y-0.5 text-text-muted">
                                                        {preset.caveats.map((cav, idx) => (
                                                            <li key={idx} class="m-0">
                                                                <span class="font-mono text-foreground mr-1">
                                                                    [{cav.kind}]
                                                                </span>
                                                                <Bi text={cav.summary} />
                                                            </li>
                                                        ))}
                                                    </ul>
                                                )}
                                            </div>
                                        )}
                                    </article>
                                );
                            })
                        )}
                    </div>
                </div>
            )}
        </section>
    );
}
