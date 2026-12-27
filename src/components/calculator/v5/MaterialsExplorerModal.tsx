import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
    Bi,
    biCopy,
    formatDisplayNumber,
    localeSignal,
    pickBilingual,
    type CalculatorStore,
    type MaterialsExplorerCatalogSnapshot,
} from '../../../utils/calculator/index.ts';
import type {
    MaterialsExplorerParameterKey,
    MaterialsExplorerPreset,
    MaterialsExplorerPresetId,
    MaterialsExplorerRegimeId,
} from '../../../utils/micromag/materialsExplorer.ts';
import { ConsoleBadge } from './consoleShared.tsx';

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

export interface MaterialsCatalogBrowserProps {
    readonly store: CalculatorStore;
    readonly catalog: MaterialsExplorerCatalogSnapshot | null;
    readonly catalogLoading: boolean;
    readonly catalogError: string | null;
    readonly onRequestLoadCatalog: () => void;
    readonly onAppliedPreset?: () => void;
    readonly autoFocusSearch?: boolean;
    readonly isModal?: boolean;
}

export function MaterialsCatalogBrowser(props: MaterialsCatalogBrowserProps): JSX.Element {
    const {
        store,
        catalog,
        catalogLoading,
        catalogError,
        onRequestLoadCatalog,
        onAppliedPreset,
        autoFocusSearch,
        isModal,
    } = props;
    const locale = localeSignal.value;
    const isWide = store.wideView.value;

    const [tierFilter, setTierFilter] = useState<'featured' | 'all'>('all');
    const [regimeFilter, setRegimeFilter] = useState<MaterialsExplorerRegimeId | 'all'>('all');
    const [searchText, setSearchText] = useState('');
    const [applyRecommendedMesh, setApplyRecommendedMesh] = useState(true);
    const [inspectedId, setInspectedId] = useState<MaterialsExplorerPresetId | null>(null);
    const [applyFeedback, setApplyFeedback] = useState<string | null>(null);
    const searchInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        if (autoFocusSearch && catalog && searchInputRef.current) {
            searchInputRef.current.focus({ preventScroll: true });
        }
    }, [autoFocusSearch, catalog]);

    const filteredPresets = useMemo<readonly MaterialsExplorerPreset[]>(() => {
        if (!catalog) return [];
        const q = searchText.trim().toLowerCase();
        return catalog.presetList.filter((p) => {
            if (tierFilter === 'featured' && p.tier !== 'featured') {
                return false;
            }
            if (regimeFilter !== 'all' && p.regimeId !== regimeFilter) {
                return false;
            }
            if (!q) return true;
            return (
                p.id.toLowerCase().includes(q) ||
                p.formula.toLowerCase().includes(q) ||
                p.name.en.toLowerCase().includes(q) ||
                p.name.zh.toLowerCase().includes(q) ||
                p.citation.shortCitation.toLowerCase().includes(q)
            );
        });
    }, [catalog, tierFilter, regimeFilter, searchText]);

    const activeInspectedPreset: MaterialsExplorerPreset | null = useMemo(() => {
        if (!catalog) return null;
        if (inspectedId && catalog.presets[inspectedId]) {
            return catalog.presets[inspectedId];
        }
        const loaded = store.lastLoadedPreset.value;
        if (loaded && catalog.presets[loaded.id]) {
            return catalog.presets[loaded.id];
        }
        return filteredPresets[0] ?? catalog.presetList[0] ?? null;
    }, [catalog, inspectedId, filteredPresets, store]);

    const handleApplyPreset = async (
        id: MaterialsExplorerPresetId,
        mode: 'partial' | 'clean',
    ): Promise<void> => {
        setInspectedId(id);
        const res =
            mode === 'clean'
                ? await store.applyMaterialsPresetCleanAsync(id, { applyRecommendedMesh })
                : await store.applyMaterialsPresetAsync(id, { applyRecommendedMesh });
        if (res.ok) {
            setApplyFeedback(
                `${mode === 'clean' ? 'CLEAN LOAD' : 'PARTIAL OVERLAY'} -> ${id}${applyRecommendedMesh ? ' (+7-smooth mesh)' : ''}`,
            );
            if (onAppliedPreset) {
                onAppliedPreset();
            }
        } else {
            setApplyFeedback(`ERROR: ${res.error ?? 'Failed to apply preset'}`);
        }
    };

    const splitGridClass =
        isModal || isWide
            ? 'grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-border min-w-0'
            : 'grid grid-cols-1 divide-y divide-border min-w-0';

    return (
        <div class="divide-y divide-border bg-background min-w-0">
            {/* Toolbar: Active Status + 7-Smooth Mesh Option + Reset/Clear */}
            <div class="px-2.5 py-2 flex items-center justify-between gap-2 flex-wrap">
                <div class="flex items-center gap-2 flex-wrap min-w-0">
                    <ConsoleBadge
                        prefix={
                            store.singleSourcePresetId.value
                                ? `SINGLE-SOURCE:${store.singleSourcePresetId.value}`
                                : store.carriedOverFields.value.length > 0
                                  ? 'MIXED-OVERLAY'
                                  : 'CUSTOM'
                        }
                        tone={
                            store.singleSourcePresetId.value
                                ? 'ok'
                                : store.carriedOverFields.value.length > 0
                                  ? 'warn'
                                  : 'muted'
                        }
                    />
                    {applyFeedback ? (
                        <span class="font-mono text-[11px] font-semibold text-accent break-words">
                            [{applyFeedback}]
                        </span>
                    ) : null}
                </div>

                <div class="flex items-center gap-1.5 flex-wrap font-mono text-xs">
                    <button
                        type="button"
                        onClick={() => setApplyRecommendedMesh(!applyRecommendedMesh)}
                        aria-pressed={applyRecommendedMesh ? 'true' : 'false'}
                        class={`rounded border bg-background px-2 py-0.5 text-[11px] focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                            applyRecommendedMesh
                                ? 'border-foreground font-semibold text-foreground'
                                : 'border-border text-text-muted hover:border-accent'
                        }`}
                    >
                        [{applyRecommendedMesh ? 'x' : ' '}]{' '}
                        <Bi en="Apply 7-Smooth Mesh" zh="同步推荐网格" />
                    </button>

                    <button
                        type="button"
                        onClick={() => store.resetToDefaultBaseline()}
                        class="border border-border rounded bg-background px-2 py-0.5 text-[11px] text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        <Bi en="Reset Baseline" zh="恢复默认基线" />
                    </button>

                    <button
                        type="button"
                        onClick={() => store.resetFormToEmpty()}
                        class="border border-border rounded bg-background px-2 py-0.5 text-[11px] text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        <Bi en="Clear Empty" zh="清空全部字段" />
                    </button>
                </div>
            </div>

            {!catalog ? (
                <div class="p-4 flex items-center justify-between gap-3 flex-wrap font-mono text-xs">
                    <span class="text-text-muted">
                        {catalogLoading ? (
                            <Bi
                                en="Loading async materialsExplorer chunk (33 literature presets)..."
                                zh="正在按需加载 materialsExplorer 异步分包（33 项文献预设）..."
                            />
                        ) : catalogError ? (
                            `[LOAD ERROR] ${catalogError}`
                        ) : (
                            <Bi
                                en="Materials Explorer dataset is isolated in a dedicated async chunk (Split B). Click to load all 33 presets."
                                zh="材料预设库已隔离为独立异步分包 (Split B)。点击右侧按钮加载全部 33 项文献预设。"
                            />
                        )}
                    </span>
                    <button
                        type="button"
                        onClick={onRequestLoadCatalog}
                        disabled={catalogLoading}
                        class="bg-accent text-background border border-accent rounded px-3 py-1.5 font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                    >
                        <Bi
                            en="Load Materials Catalog (33 Presets)"
                            zh="加载材料预设目录 (33 项)"
                        />
                    </button>
                </div>
            ) : (
                <>
                    {/* Tier, 6-Regime & Search Filter Bar */}
                    <div class="px-2.5 py-2 space-y-2 font-mono text-xs">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <button
                                    type="button"
                                    onClick={() => setTierFilter('featured')}
                                    class={`rounded border px-2.5 py-0.5 text-[11px] focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                        tierFilter === 'featured'
                                            ? 'bg-accent text-background border-accent font-bold'
                                            : 'bg-background border-border text-foreground hover:border-accent'
                                    }`}
                                >
                                    <Bi en="Featured Tier (12)" zh="精选代表层 (12 项)" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setTierFilter('all')}
                                    class={`rounded border px-2.5 py-0.5 text-[11px] focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                        tierFilter === 'all'
                                            ? 'bg-accent text-background border-accent font-bold'
                                            : 'bg-background border-border text-foreground hover:border-accent'
                                    }`}
                                >
                                    <Bi
                                        en={`Full Catalog (${catalog.presetList.length})`}
                                        zh={`全部单源目录 (${catalog.presetList.length} 项)`}
                                    />
                                </button>
                            </div>

                            <input
                                ref={searchInputRef}
                                type="text"
                                value={searchText}
                                onInput={(e) =>
                                    setSearchText((e.currentTarget as HTMLInputElement).value)
                                }
                                placeholder={pickBilingual(
                                    biCopy(
                                        'Filter by material, formula, author, ID...',
                                        '按材料、化学式、作者或 ID 筛选...',
                                    ),
                                    locale,
                                )}
                                aria-label={pickBilingual(
                                    biCopy('Search materials presets', '搜索材料预设'),
                                    locale,
                                )}
                                class="w-full sm:w-64 min-w-[8rem] rounded border border-border bg-background px-2 py-1 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            />
                        </div>

                        <div class="flex items-center gap-1 flex-wrap text-[11px]">
                            <button
                                type="button"
                                onClick={() => setRegimeFilter('all')}
                                class={`rounded border bg-background px-2 py-0.5 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                    regimeFilter === 'all'
                                        ? 'border-foreground font-bold text-foreground'
                                        : 'border-border text-text-muted hover:border-accent'
                                }`}
                            >
                                <Bi en="ALL (6 Regimes)" zh="全部 (6 类磁相)" />
                            </button>
                            {catalog.regimeList.map((reg) => (
                                <button
                                    key={reg.regimeId}
                                    type="button"
                                    onClick={() => setRegimeFilter(reg.regimeId)}
                                    class={`rounded border bg-background px-2 py-0.5 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                        regimeFilter === reg.regimeId
                                            ? 'border-foreground font-bold text-foreground'
                                            : 'border-border text-text-muted hover:border-accent'
                                    }`}
                                >
                                    <Bi text={reg.label} /> ({reg.presetIds.length})
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Preset Matrix + Detailed Provenance Inspector */}
                    <div class={splitGridClass}>
                        <div
                            class={`${isModal || isWide ? 'xl:col-span-7' : ''} min-w-0 overflow-x-auto max-h-[380px] overflow-y-auto`}
                        >
                            <table class="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
                                <thead class="border-b border-border bg-surface text-foreground uppercase sticky top-0">
                                    <tr class="divide-x divide-border">
                                        <th class="px-2 py-1.5">
                                            <Bi en="Preset / Sample" zh="预设 / 样品形态" />
                                        </th>
                                        <th class="px-2 py-1.5">
                                            <Bi en="Key Scales (SI)" zh="核心参数 (SI)" />
                                        </th>
                                        <th class="px-2 py-1.5 hidden sm:table-cell">
                                            <Bi en="Citation" zh="文献出处" />
                                        </th>
                                        <th class="px-2 py-1.5">
                                            <Bi en="Load" zh="载入操作" />
                                        </th>
                                    </tr>
                                </thead>
                                <tbody class="divide-y divide-border bg-background">
                                    {filteredPresets.map((p) => {
                                        const isInspected = activeInspectedPreset?.id === p.id;
                                        const isSingleActive =
                                            store.singleSourcePresetId.value === p.id;
                                        const hasNullParam = INSPECTED_PARAM_KEYS.some(
                                            (pk) => p.params[pk] === null,
                                        );
                                        return (
                                            <tr
                                                key={p.id}
                                                class={`divide-x divide-border align-top ${
                                                    isInspected
                                                        ? 'border-l-2 border-l-accent'
                                                        : ''
                                                }`}
                                            >
                                                <td class="px-2 py-1.5 min-w-0">
                                                    <div class="flex items-center gap-1 flex-wrap">
                                                        <button
                                                            type="button"
                                                            onClick={() => setInspectedId(p.id)}
                                                            class="text-left font-bold text-foreground hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer break-words"
                                                        >
                                                            <Bi text={p.name} />
                                                        </button>
                                                        {p.tier === 'featured' ? (
                                                            <ConsoleBadge
                                                                prefix="FEAT"
                                                                tone="accent"
                                                            />
                                                        ) : null}
                                                        {hasNullParam ? (
                                                            <ConsoleBadge
                                                                prefix="PARTIAL"
                                                                tone="warn"
                                                            />
                                                        ) : null}
                                                        {isSingleActive ? (
                                                            <ConsoleBadge
                                                                prefix="ACTIVE"
                                                                tone="ok"
                                                            />
                                                        ) : null}
                                                    </div>
                                                    <div class="text-text-muted break-words">
                                                        {p.formula} | <Bi text={p.sampleForm} />
                                                        {p.params.temperature_K !== null
                                                            ? ` | ${p.params.temperature_K} K`
                                                            : ''}
                                                    </div>
                                                </td>

                                                <td class="px-2 py-1.5 text-text-muted">
                                                    <div>
                                                        Ms:{' '}
                                                        {p.params.M_s !== null
                                                            ? formatDisplayNumber(p.params.M_s)
                                                            : 'NULL'}
                                                    </div>
                                                    <div>
                                                        A:{' '}
                                                        {p.params.A_ex !== null
                                                            ? formatDisplayNumber(p.params.A_ex)
                                                            : 'NULL'}
                                                    </div>
                                                    <div>
                                                        D:{' '}
                                                        {p.params.D !== null
                                                            ? formatDisplayNumber(p.params.D)
                                                            : 'NULL'}
                                                    </div>
                                                </td>

                                                <td class="px-2 py-1.5 text-text-muted hidden sm:table-cell">
                                                    <div class="text-foreground break-words">
                                                        {p.citation.shortCitation}
                                                    </div>
                                                    <div class="text-[10px] break-words">
                                                        {p.citation.sourceLocator}
                                                    </div>
                                                </td>

                                                <td class="px-2 py-1.5">
                                                    <div class="flex flex-col gap-1">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                void handleApplyPreset(
                                                                    p.id,
                                                                    'partial',
                                                                )
                                                            }
                                                            class="border border-border rounded bg-background px-2 py-0.5 font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer whitespace-nowrap"
                                                        >
                                                            <Bi
                                                                en="Partial Overlay"
                                                                zh="部分叠载"
                                                            />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                void handleApplyPreset(
                                                                    p.id,
                                                                    'clean',
                                                                )
                                                            }
                                                            class="bg-accent text-background border border-accent rounded px-2 py-0.5 font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer whitespace-nowrap"
                                                        >
                                                            <Bi en="Clean Load" zh="纯净加载" />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {/* Detailed Single-Source Provenance & Citation Inspector */}
                        <div
                            class={`${isModal || isWide ? 'xl:col-span-5' : ''} min-w-0 p-2.5 space-y-2 max-h-[380px] overflow-y-auto font-mono text-xs tabular-nums`}
                        >
                            {activeInspectedPreset ? (
                                <>
                                    <div class="flex items-start justify-between gap-2 flex-wrap">
                                        <div class="min-w-0">
                                            <div class="font-bold text-foreground break-words">
                                                <Bi text={activeInspectedPreset.name} />
                                            </div>
                                            <div class="text-[11px] text-text-muted break-all">
                                                ID: {activeInspectedPreset.id}
                                            </div>
                                        </div>
                                        <div class="flex items-center gap-1.5 flex-wrap">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    void handleApplyPreset(
                                                        activeInspectedPreset.id,
                                                        'partial',
                                                    )
                                                }
                                                class="border border-border rounded bg-background px-2 py-0.5 text-[11px] font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                            >
                                                <Bi en="Partial Overlay" zh="部分覆盖" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    void handleApplyPreset(
                                                        activeInspectedPreset.id,
                                                        'clean',
                                                    )
                                                }
                                                class="bg-accent text-background border border-accent rounded px-2 py-0.5 text-[11px] font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                                            >
                                                <Bi en="Clean Load" zh="纯净加载" />
                                            </button>
                                        </div>
                                    </div>

                                    <p class="m-0 text-[11px] leading-snug text-foreground break-words">
                                        <Bi text={activeInspectedPreset.description} />
                                    </p>

                                    <div class="border border-border rounded p-2 text-[11px] space-y-0.5 min-w-0">
                                        <div class="font-semibold text-foreground break-words">
                                            {activeInspectedPreset.citation.journalReference}
                                        </div>
                                        <div class="text-text-muted break-words">
                                            <Bi en="Locator:" zh="出处定位:" />{' '}
                                            {activeInspectedPreset.citation.sourceLocator}
                                        </div>
                                        {activeInspectedPreset.citation.canonicalUrl ? (
                                            <div class="break-all">
                                                <a
                                                    href={
                                                        activeInspectedPreset.citation.canonicalUrl
                                                    }
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    class="link text-[11px]"
                                                >
                                                    {activeInspectedPreset.citation.doi
                                                        ? `DOI: ${activeInspectedPreset.citation.doi}`
                                                        : activeInspectedPreset.citation
                                                              .canonicalUrl}
                                                </a>
                                            </div>
                                        ) : null}
                                    </div>

                                    <div class="border border-border rounded overflow-x-auto">
                                        <table class="w-full border-collapse text-[11px] text-left">
                                            <thead class="border-b border-border bg-surface text-foreground">
                                                <tr class="divide-x divide-border">
                                                    <th class="px-1.5 py-1">
                                                        <Bi en="Param" zh="参数" />
                                                    </th>
                                                    <th class="px-1.5 py-1">
                                                        <Bi en="SI Value" zh="SI 数值" />
                                                    </th>
                                                    <th class="px-1.5 py-1">
                                                        <Bi en="Source & Method" zh="来源与方法" />
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody class="divide-y divide-border bg-background">
                                                {INSPECTED_PARAM_KEYS.map((pk) => {
                                                    const rawVal =
                                                        activeInspectedPreset.params[pk];
                                                    const prov =
                                                        activeInspectedPreset.provenance[pk];
                                                    const u = PARAM_SI_UNITS[pk];
                                                    return (
                                                        <tr
                                                            key={pk}
                                                            class="divide-x divide-border align-top"
                                                        >
                                                            <td class="px-1.5 py-1 font-bold whitespace-nowrap">
                                                                {pk}
                                                            </td>
                                                            <td class="px-1.5 py-1 whitespace-nowrap">
                                                                {rawVal !== null
                                                                    ? `${formatDisplayNumber(rawVal)}${u ? ` ${u}` : ''}`
                                                                    : '[NULL]'}
                                                                {pk === 'D' && rawVal !== null ? (
                                                                    <div class="text-[10px] text-text-muted">
                                                                        {activeInspectedPreset
                                                                            .params.D_type ??
                                                                            '-'}{' '}
                                                                        /{' '}
                                                                        {activeInspectedPreset
                                                                            .params
                                                                            .D_sign_convention ??
                                                                            '-'}
                                                                    </div>
                                                                ) : null}
                                                            </td>
                                                            <td class="px-1.5 py-1">
                                                                <span class="font-semibold text-foreground">
                                                                    [{prov.source}]
                                                                </span>
                                                                {prov.method ? (
                                                                    <div class="text-text-muted break-words">
                                                                        <Bi text={prov.method} />
                                                                    </div>
                                                                ) : null}
                                                                {prov.upstreamCitation ? (
                                                                    <div class="text-[10px] text-text-muted break-words">
                                                                        Ref:{' '}
                                                                        {prov.upstreamCitation}
                                                                    </div>
                                                                ) : null}
                                                                {prov.caveat ? (
                                                                    <div class="text-[10px] text-accent break-words">
                                                                        <Bi text={prov.caveat} />
                                                                    </div>
                                                                ) : null}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>

                                    {activeInspectedPreset.recommendedMesh ? (
                                        <div class="border border-border rounded p-2 text-[11px] space-y-0.5">
                                            <div class="font-semibold text-foreground break-words">
                                                Mesh (
                                                {activeInspectedPreset.recommendedMesh.provenance}
                                                ): {activeInspectedPreset.recommendedMesh.Nx} x{' '}
                                                {activeInspectedPreset.recommendedMesh.Ny} x{' '}
                                                {activeInspectedPreset.recommendedMesh.Nz} @{' '}
                                                {formatDisplayNumber(
                                                    activeInspectedPreset.recommendedMesh.dx * 1e9,
                                                )}
                                                ,{' '}
                                                {formatDisplayNumber(
                                                    activeInspectedPreset.recommendedMesh.dy * 1e9,
                                                )}
                                                ,{' '}
                                                {formatDisplayNumber(
                                                    activeInspectedPreset.recommendedMesh.dz * 1e9,
                                                )}{' '}
                                                nm
                                            </div>
                                            <div class="text-text-muted break-words">
                                                <Bi
                                                    text={
                                                        activeInspectedPreset.recommendedMesh
                                                            .rationale
                                                    }
                                                />
                                            </div>
                                        </div>
                                    ) : null}

                                    {activeInspectedPreset.caveats.length > 0 ? (
                                        <div class="space-y-1 text-[11px]">
                                            {activeInspectedPreset.caveats.map((cav, idx) => (
                                                <div
                                                    key={`${cav.kind}-${idx}`}
                                                    class="border border-dashed border-border rounded p-1.5 text-text-muted break-words"
                                                >
                                                    <span class="font-semibold text-foreground">
                                                        [{cav.kind}]
                                                    </span>{' '}
                                                    <Bi text={cav.summary} />
                                                </div>
                                            ))}
                                        </div>
                                    ) : null}
                                </>
                            ) : null}
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}

export interface MaterialsExplorerModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
    readonly store: CalculatorStore;
    readonly catalog: MaterialsExplorerCatalogSnapshot | null;
    readonly catalogLoading: boolean;
    readonly catalogError: string | null;
    readonly onRequestLoadCatalog: () => void;
}

export function MaterialsExplorerModal(props: MaterialsExplorerModalProps): JSX.Element | null {
    const {
        open,
        onClose,
        store,
        catalog,
        catalogLoading,
        catalogError,
        onRequestLoadCatalog,
    } = props;
    const locale = localeSignal.value;
    const closeBtnRef = useRef<HTMLButtonElement | null>(null);

    useEffect(() => {
        if (!open) return;
        onRequestLoadCatalog();
        if (closeBtnRef.current) {
            closeBtnRef.current.focus({ preventScroll: true });
        }
    }, [open, onRequestLoadCatalog]);

    if (!open) return null;

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={pickBilingual(
                biCopy(
                    'Materials Explorer (33 Citation-Backed Presets)',
                    '文献溯源材料预设目录 (33 项)',
                ),
                locale,
            )}
            onClick={(e) => {
                if (e.target === e.currentTarget) {
                    onClose();
                }
            }}
            style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
            class="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-2 sm:p-4 overflow-y-auto"
        >
            <div class="w-full max-w-5xl border border-foreground rounded bg-background divide-y divide-border overflow-hidden my-auto min-w-0">
                <div class="px-3 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap">
                    <div class="flex items-center gap-2 flex-wrap min-w-0">
                        <span class="font-mono text-xs font-bold uppercase text-foreground">
                            <Bi
                                en="MATERIALS EXPLORER // 33 Single-Source Literature Presets"
                                zh="MATERIALS EXPLORER // 33 项单源文献材料预设库"
                            />
                        </span>
                    </div>
                    <button
                        ref={closeBtnRef}
                        type="button"
                        onClick={onClose}
                        aria-label={pickBilingual(
                            biCopy('Close Materials Explorer (Esc)', '关闭材料预设库 (Esc)'),
                            locale,
                        )}
                        class="border border-foreground rounded bg-background px-2.5 py-0.5 font-mono text-xs font-bold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer shrink-0"
                    >
                        <Bi en="[ESC / CLOSE]" zh="[ESC / 关闭]" />
                    </button>
                </div>

                <MaterialsCatalogBrowser
                    store={store}
                    catalog={catalog}
                    catalogLoading={catalogLoading}
                    catalogError={catalogError}
                    onRequestLoadCatalog={onRequestLoadCatalog}
                    onAppliedPreset={onClose}
                    autoFocusSearch={true}
                    isModal={true}
                />
            </div>
        </div>
    );
}
