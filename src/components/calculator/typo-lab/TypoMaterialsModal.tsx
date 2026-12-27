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
import { MathSym, TypoUnit } from './MathFormatting.tsx';
import { TypoPill } from './TypoSharedControls.tsx';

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

export interface TypoMaterialsModalProps {
    readonly open: boolean;
    readonly onClose: () => void;
    readonly store: CalculatorStore;
    readonly catalog: MaterialsExplorerCatalogSnapshot | null;
    readonly catalogLoading: boolean;
    readonly catalogError: string | null;
    readonly onRequestLoadCatalog: () => void;
}

export function TypoMaterialsModal(props: TypoMaterialsModalProps): JSX.Element | null {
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
    const searchInputRef = useRef<HTMLInputElement | null>(null);

    const [tierFilter, setTierFilter] = useState<'featured' | 'all'>('all');
    const [regimeFilter, setRegimeFilter] = useState<MaterialsExplorerRegimeId | 'all'>('all');
    const [searchText, setSearchText] = useState('');
    const [applyRecommendedMesh, setApplyRecommendedMesh] = useState(true);
    const [inspectedId, setInspectedId] = useState<MaterialsExplorerPresetId | null>(null);

    useEffect(() => {
        if (!open) return;
        onRequestLoadCatalog();
        if (searchInputRef.current) {
            searchInputRef.current.focus({ preventScroll: true });
        } else if (closeBtnRef.current) {
            closeBtnRef.current.focus({ preventScroll: true });
        }
    }, [open, catalog, onRequestLoadCatalog]);

    const filteredPresets = useMemo<readonly MaterialsExplorerPreset[]>(() => {
        if (!catalog) return [];
        const q = searchText.trim().toLowerCase();
        return catalog.presetList.filter((p) => {
            if (tierFilter === 'featured' && p.tier !== 'featured') return false;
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
            onClose();
        }
    };

    if (!open) return null;

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={pickBilingual(
                biCopy(
                    'Materials Explorer (33 Literature Presets)',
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
                <div class="typo-section-header px-3 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap">
                    <span class="typo-section-title text-sm text-foreground">
                        <Bi
                            en="Materials Explorer (33 Single-Source Literature Presets)"
                            zh="文献材料预设库（33 项单源实验与理论基准）"
                        />
                    </span>
                    <button
                        ref={closeBtnRef}
                        type="button"
                        onClick={onClose}
                        aria-label={pickBilingual(
                            biCopy('Close Materials Explorer (Esc)', '关闭材料预设库 (Esc)'),
                            locale,
                        )}
                        class="typo-btn border border-foreground rounded bg-background px-2.5 py-0.5 text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer shrink-0"
                    >
                        <Bi en="Close (Esc)" zh="关闭 (Esc)" />
                    </button>
                </div>

                <div class="px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs bg-background">
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <button
                            type="button"
                            onClick={() => setApplyRecommendedMesh(!applyRecommendedMesh)}
                            aria-pressed={applyRecommendedMesh ? 'true' : 'false'}
                            class={`typo-btn rounded border px-2 py-0.5 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                applyRecommendedMesh
                                    ? 'bg-accent text-background border-accent font-semibold'
                                    : 'bg-background border-border text-foreground hover:border-accent'
                            }`}
                        >
                            <Bi
                                en={
                                    applyRecommendedMesh
                                        ? '7-Smooth Mesh: On'
                                        : '7-Smooth Mesh: Off'
                                }
                                zh={applyRecommendedMesh ? '推荐网格: 开' : '推荐网格: 关'}
                            />
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                store.resetToDefaultBaseline();
                                onClose();
                            }}
                            class="typo-btn border border-border rounded bg-background px-2 py-0.5 text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Reset Pt/Co Baseline" zh="恢复 Pt/Co 默认基线" />
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                store.resetFormToEmpty();
                                onClose();
                            }}
                            class="typo-btn border border-border rounded bg-background px-2 py-0.5 text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Clear All Fields" zh="清空可配置字段" />
                        </button>
                    </div>
                </div>

                {!catalog ? (
                    <div class="p-4 text-xs text-text-muted">
                        {catalogLoading ? (
                            <Bi
                                en="Loading Materials Explorer catalog (33 presets)..."
                                zh="正在加载材料预设目录（33 项）..."
                            />
                        ) : catalogError ? (
                            catalogError
                        ) : (
                            <button
                                type="button"
                                onClick={onRequestLoadCatalog}
                                class="typo-btn bg-accent text-background border border-accent rounded px-3 py-1.5 font-semibold cursor-pointer"
                            >
                                <Bi en="Load Materials Catalog" zh="加载材料预设目录" />
                            </button>
                        )}
                    </div>
                ) : (
                    <>
                        <div class="px-3 py-2 space-y-2 text-xs bg-background">
                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                <div class="flex items-center gap-1.5 flex-wrap">
                                    <button
                                        type="button"
                                        onClick={() => setTierFilter('featured')}
                                        class={`typo-seg-btn rounded border px-2.5 py-0.5 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                            tierFilter === 'featured'
                                                ? 'bg-accent text-background border-accent font-semibold'
                                                : 'bg-background border-border text-foreground hover:border-accent'
                                        }`}
                                    >
                                        <Bi en="Featured (12)" zh="精选代表 (12)" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setTierFilter('all')}
                                        class={`typo-seg-btn rounded border px-2.5 py-0.5 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                            tierFilter === 'all'
                                                ? 'bg-accent text-background border-accent font-semibold'
                                                : 'bg-background border-border text-foreground hover:border-accent'
                                        }`}
                                    >
                                        <Bi
                                            en={`All Presets (${catalog.presetList.length})`}
                                            zh={`全部目录 (${catalog.presetList.length})`}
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
                                            'Search material, formula, author...',
                                            '搜索材料、化学式或文献作者...',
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
                                    class={`typo-btn rounded border bg-background px-2 py-0.5 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                        regimeFilter === 'all'
                                            ? 'border-foreground font-semibold text-foreground'
                                            : 'border-border text-text-muted hover:border-accent'
                                    }`}
                                >
                                    <Bi en="All Regimes" zh="全部磁相" />
                                </button>
                                {catalog.regimeList.map((reg) => (
                                    <button
                                        key={reg.regimeId}
                                        type="button"
                                        onClick={() => setRegimeFilter(reg.regimeId)}
                                        class={`typo-btn rounded border bg-background px-2 py-0.5 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                            regimeFilter === reg.regimeId
                                                ? 'border-foreground font-semibold text-foreground'
                                                : 'border-border text-text-muted hover:border-accent'
                                        }`}
                                    >
                                        <Bi text={reg.label} /> ({reg.presetIds.length})
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div class="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-border min-w-0">
                            <div class="xl:col-span-7 min-w-0 overflow-x-auto max-h-[360px] overflow-y-auto">
                                <table class="w-full border-collapse text-left text-xs">
                                    <thead class="typo-col-head border-b border-border bg-surface text-text-muted sticky top-0">
                                        <tr class="divide-x divide-border">
                                            <th class="px-2.5 py-1.5">
                                                <Bi en="Material & Sample" zh="材料与样品" />
                                            </th>
                                            <th class="px-2.5 py-1.5">
                                                <Bi en="SI Parameters" zh="核心参数 (SI)" />
                                            </th>
                                            <th class="px-2.5 py-1.5">
                                                <Bi en="Apply" zh="应用" />
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody class="divide-y divide-border bg-background">
                                        {filteredPresets.map((p) => {
                                            const isInspected = activeInspectedPreset?.id === p.id;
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
                                                    <td class="px-2.5 py-1.5 min-w-0">
                                                        <div class="flex items-center gap-1.5 flex-wrap">
                                                            <button
                                                                type="button"
                                                                onClick={() => setInspectedId(p.id)}
                                                                class="text-left font-medium text-foreground hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer break-words"
                                                            >
                                                                <Bi text={p.name} />
                                                            </button>
                                                            {hasNullParam ? (
                                                                <TypoPill tone="warn">
                                                                    <Bi en="Partial" zh="部分实测" />
                                                                </TypoPill>
                                                            ) : null}
                                                        </div>
                                                        <div class="typo-sublabel text-[11px] text-text-muted break-words">
                                                            {p.formula} |{' '}
                                                            {p.citation.shortCitation}
                                                        </div>
                                                    </td>
                                                    <td class="px-2.5 py-1.5 typo-tabular text-[11px] text-text-muted">
                                                        <div>
                                                            <MathSym symbol="M_s" />:{' '}
                                                            {p.params.M_s !== null
                                                                ? formatDisplayNumber(p.params.M_s)
                                                                : '--'}
                                                        </div>
                                                        <div>
                                                            <MathSym symbol="A_ex" />:{' '}
                                                            {p.params.A_ex !== null
                                                                ? formatDisplayNumber(p.params.A_ex)
                                                                : '--'}
                                                        </div>
                                                        <div>
                                                            <MathSym symbol="D" />:{' '}
                                                            {p.params.D !== null
                                                                ? formatDisplayNumber(p.params.D)
                                                                : '--'}
                                                        </div>
                                                    </td>
                                                    <td class="px-2.5 py-1.5">
                                                        <div class="flex flex-col gap-1">
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    void handleApplyPreset(
                                                                        p.id,
                                                                        'partial',
                                                                    )
                                                                }
                                                                class="typo-btn border border-border rounded bg-background px-2 py-0.5 text-[11px] text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer whitespace-nowrap"
                                                            >
                                                                <Bi en="Overlay" zh="叠载" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    void handleApplyPreset(
                                                                        p.id,
                                                                        'clean',
                                                                    )
                                                                }
                                                                class="typo-btn bg-accent text-background border border-accent rounded px-2 py-0.5 text-[11px] font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer whitespace-nowrap"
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

                            <div class="xl:col-span-5 min-w-0 p-3 space-y-2 max-h-[360px] overflow-y-auto text-xs">
                                {activeInspectedPreset ? (
                                    <>
                                        <div class="font-semibold text-foreground break-words">
                                            <Bi text={activeInspectedPreset.name} />
                                        </div>
                                        <p class="m-0 typo-sublabel text-text-muted leading-snug break-words">
                                            <Bi text={activeInspectedPreset.description} />
                                        </p>
                                        <div class="border border-border rounded overflow-x-auto">
                                            <table class="w-full border-collapse text-[11px] text-left">
                                                <thead class="typo-col-head border-b border-border bg-surface text-text-muted">
                                                    <tr class="divide-x divide-border">
                                                        <th class="px-2 py-1">
                                                            <Bi en="Symbol" zh="符号" />
                                                        </th>
                                                        <th class="px-2 py-1">
                                                            <Bi en="SI Value" zh="SI 数值" />
                                                        </th>
                                                        <th class="px-2 py-1">
                                                            <Bi en="Source" zh="来源" />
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
                                                                <td class="px-2 py-1 whitespace-nowrap">
                                                                    <MathSym symbol={pk} />
                                                                </td>
                                                                <td class="px-2 py-1 typo-tabular whitespace-nowrap">
                                                                    {rawVal !== null ? (
                                                                        <>
                                                                            {formatDisplayNumber(
                                                                                rawVal,
                                                                            )}
                                                                            {u ? (
                                                                                <>
                                                                                    {' '}
                                                                                    <TypoUnit
                                                                                        unit={u}
                                                                                    />
                                                                                </>
                                                                            ) : null}
                                                                        </>
                                                                    ) : (
                                                                        '--'
                                                                    )}
                                                                </td>
                                                                <td class="px-2 py-1 text-text-muted">
                                                                    {prov.source}
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    </>
                                ) : null}
                            </div>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
