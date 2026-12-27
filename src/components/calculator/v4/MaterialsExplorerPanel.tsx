/**
 * Level-2 Lazy-Loaded 33-Preset Citation-Backed Materials Explorer Panel
 * (`src/components/calculator/v4/MaterialsExplorerPanel.tsx`).
 *
 * Shared between:
 * 1. The on-demand Materials Explorer drawer opened from `StudioHeaderAndContext`.
 * 2. Workflow 5A (`Workflow5LabDataBridge`).
 *
 * Split B compliant: imports zero runtime modules from `src/utils/micromag/**`
 * (`import type` only). `loadMaterialsExplorerCatalogAsync` is invoked strictly
 * upon explicit user interaction.
 */

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    DESIGN_CONTRACT,
    biCopy,
    formatDisplayNumber,
    localeSignal,
    pickBilingual,
    type CalculatorStore,
    type MaterialsExplorerCatalogSnapshot,
} from '../../../utils/calculator/index.ts';
import type {
    MaterialsExplorerPreset,
    MaterialsExplorerPresetId,
    MaterialsExplorerRegimeId,
} from '../../../utils/micromag/materialsExplorer.ts';
import { ReadinessGateCard } from './SharedPrimitives.tsx';
import { getMonochromeBadgeClass } from './types.ts';

export interface MaterialsExplorerPanelProps {
    readonly store: CalculatorStore;
    readonly catalog: MaterialsExplorerCatalogSnapshot | null;
    readonly catalogLoading: boolean;
    readonly catalogError: string | null;
    readonly onLoadCatalog: () => void;
    readonly onCloseDrawer?: () => void;
    readonly onJumpToWorkflow1?: () => void;
}

export function MaterialsExplorerPanel(props: MaterialsExplorerPanelProps): JSX.Element {
    const {
        store,
        catalog,
        catalogLoading,
        catalogError,
        onLoadCatalog,
        onCloseDrawer,
        onJumpToWorkflow1,
    } = props;

    const [tierFilter, setTierFilter] = useState<'featured' | 'all'>('featured');
    const [regimeFilter, setRegimeFilter] = useState<MaterialsExplorerRegimeId | 'all'>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [applyRecommendedMesh, setApplyRecommendedMesh] = useState(true);
    const [expandedPresetId, setExpandedPresetId] = useState<MaterialsExplorerPresetId | null>(
        null,
    );
    const [presetActionNote, setPresetActionNote] = useState<string | null>(null);

    const locale = localeSignal.value;
    const singleId = store.singleSourcePresetId.value;
    const mixedNotice = store.mixedStateNotice.value;

    const handleApplyPreset = async (
        preset: MaterialsExplorerPreset,
        mode: 'clean' | 'partial',
    ): Promise<void> => {
        setPresetActionNote(null);
        const res =
            mode === 'clean'
                ? await store.applyMaterialsPresetCleanAsync(preset.id, { applyRecommendedMesh })
                : await store.applyMaterialsPresetAsync(preset.id, { applyRecommendedMesh });
        if (!res.ok) {
            setPresetActionNote(res.error ?? 'Failed to apply preset');
            return;
        }
        setPresetActionNote(
            mode === 'clean'
                ? locale === 'zh-CN'
                    ? `已纯净加载单源文献预设：${preset.citation.shortCitation}（未测量字段保持为 null 空值）。`
                    : `Clean-loaded single-source preset: ${preset.citation.shortCitation} (unmeasured fields kept strictly null).`
                : locale === 'zh-CN'
                  ? `已局部叠加预设：${preset.citation.shortCitation}（未测量字段保留原有输入并高亮标记）。`
                  : `Applied partial-fill overlay: ${preset.citation.shortCitation} (unmeasured fields preserved carried-over values).`,
        );
    };

    const filteredPresets: readonly MaterialsExplorerPreset[] =
        catalog === null
            ? []
            : catalog.presetList.filter((p) => {
                  if (tierFilter === 'featured' && p.tier !== 'featured') return false;
                  if (regimeFilter !== 'all' && p.regimeId !== regimeFilter) return false;
                  const q = searchQuery.trim().toLowerCase();
                  if (q.length > 0) {
                      const hay =
                          `${p.id} ${p.formula} ${p.name.en} ${p.name.zh} ${p.citation.shortCitation} ${p.materialSystem}`.toLowerCase();
                      if (!hay.includes(q)) return false;
                  }
                  return true;
              });

    return (
        <section
            id="v4-materials-explorer-drawer"
            aria-label="Materials Explorer Catalog"
            onKeyDown={(e) => {
                if (e.key === 'Escape' && onCloseDrawer) {
                    e.preventDefault();
                    onCloseDrawer();
                }
            }}
            class="border border-border rounded bg-background p-3.5 space-y-3.5 min-w-0"
        >
            <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-border pb-3">
                <div class="min-w-0 space-y-0.5">
                    <div class="flex items-center gap-2 flex-wrap">
                        <span class={getMonochromeBadgeClass('info')}>[LEVEL-2 CATALOG]</span>
                        <h2 class="text-base font-bold m-0 text-foreground">
                            <Bi
                                en="Citation-Backed Materials Explorer (33 Single-Source Presets)"
                                zh="文献溯源材料预设库（6 大体系、33 组单源双语基准数据）"
                            />
                        </h2>
                    </div>
                    <div class="text-xs text-text-muted">
                        <Bi
                            en="Unmeasured constants remain strictly null until you confirm assumptions or apply a partial-fill overlay."
                            zh="未测定参数严格保持 null 空值，绝不静默填 0，支持纯净单源加载或局部覆盖叠加。"
                        />
                    </div>
                </div>

                <div class="flex items-center gap-2 flex-wrap shrink-0">
                    <button
                        type="button"
                        onClick={() => store.resetToDefaultBaseline()}
                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                    >
                        <Bi en="Reset Pt/Co Baseline" zh="恢复 Pt/Co 基线" />
                    </button>
                    <button
                        type="button"
                        onClick={() => store.resetFormToEmpty()}
                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                    >
                        <Bi en="Empty Form" zh="全部置空" />
                    </button>
                    {onJumpToWorkflow1 ? (
                        <button
                            type="button"
                            onClick={onJumpToWorkflow1}
                            class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs`}
                        >
                            <Bi en="Open Task 1 Setup ->" zh="前往任务 1 仿真设置 ->" />
                        </button>
                    ) : null}
                    {onCloseDrawer ? (
                        <button
                            type="button"
                            onClick={onCloseDrawer}
                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs font-mono`}
                        >
                            <Bi en="Close [Esc]" zh="关闭 [Esc]" />
                        </button>
                    ) : null}
                </div>
            </div>

            {presetActionNote ? (
                <div class="border border-foreground rounded p-2.5 text-xs font-mono text-foreground">
                    [PRESET APPLIED] {presetActionNote}
                </div>
            ) : null}

            {mixedNotice ? (
                <div class="border-2 border-dashed border-accent rounded p-3 space-y-1">
                    <div class="font-mono text-xs font-bold text-accent">
                        [MIXED / PARTIAL STATE] {pickBilingual(mixedNotice.headline, locale)}
                    </div>
                    <div class="text-xs text-foreground">
                        {pickBilingual(mixedNotice.body, locale)}
                    </div>
                    {mixedNotice.chiralitySignNote ? (
                        <div class="text-xs font-medium text-accent">
                            {pickBilingual(mixedNotice.chiralitySignNote, locale)}
                        </div>
                    ) : null}
                </div>
            ) : null}

            {(!store.promotionReadiness.coreStatics.value.ready ||
                !store.promotionReadiness.mx3Codegen.value.ready) ? (
                <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {!store.promotionReadiness.coreStatics.value.ready ? (
                        <ReadinessGateCard
                            store={store}
                            title={biCopy('1D Core Statics Gate', '一维核心静磁门控')}
                            readiness={store.promotionReadiness.coreStatics.value}
                            compact={true}
                        />
                    ) : null}
                    {!store.promotionReadiness.mx3Codegen.value.ready ? (
                        <ReadinessGateCard
                            store={store}
                            title={biCopy('MuMax3 .mx3 Export Gate', 'MuMax3 .mx3 导出门控')}
                            readiness={store.promotionReadiness.mx3Codegen.value}
                            compact={true}
                        />
                    ) : null}
                </div>
            ) : null}

            {catalog === null ? (
                <div class="border border-border rounded p-6 text-center space-y-3">
                    <div class="text-xs text-text-muted">
                        <Bi
                            en="The 33-preset bilingual literature catalog loads lazily as a separate async Split-B chunk upon interaction."
                            zh="33 组双语文献材料库作为独立 Split-B 异步代码块按需加载，保持初始页面极致轻量。"
                        />
                    </div>
                    {catalogError ? (
                        <div class="text-xs font-mono text-accent">[ERROR] {catalogError}</div>
                    ) : null}
                    <button
                        type="button"
                        disabled={catalogLoading}
                        onClick={onLoadCatalog}
                        class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs disabled:opacity-50`}
                    >
                        {catalogLoading ? (
                            <Bi en="Loading 33 Presets..." zh="正在加载 33 组预设..." />
                        ) : (
                            <Bi
                                en="Load 33-Preset Materials Explorer Catalog"
                                zh="加载 33 组文献材料预设库"
                            />
                        )}
                    </button>
                </div>
            ) : (
                <div class="space-y-3.5">
                    <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <button
                                type="button"
                                onClick={() => setTierFilter('featured')}
                                class={`text-xs font-mono tabular-nums px-2.5 py-1 rounded border ${
                                    tierFilter === 'featured'
                                        ? 'bg-accent text-background border-accent font-bold'
                                        : 'bg-surface text-foreground border-border'
                                }`}
                            >
                                <Bi en="Featured (12)" zh="精选代表 (12)" />
                            </button>
                            <button
                                type="button"
                                onClick={() => setTierFilter('all')}
                                class={`text-xs font-mono tabular-nums px-2.5 py-1 rounded border ${
                                    tierFilter === 'all'
                                        ? 'bg-accent text-background border-accent font-bold'
                                        : 'bg-surface text-foreground border-border'
                                }`}
                            >
                                <Bi en="All Presets (33)" zh="全部目录 (33)" />
                            </button>

                            <label class="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ml-1">
                                <input
                                    type="checkbox"
                                    checked={applyRecommendedMesh}
                                    onChange={(e) =>
                                        setApplyRecommendedMesh(
                                            (e.currentTarget as HTMLInputElement).checked,
                                        )
                                    }
                                />
                                <Bi
                                    en="Include 7-Smooth Mesh"
                                    zh="同步推荐 7-光滑网格"
                                />
                            </label>
                        </div>

                        <input
                            type="text"
                            value={searchQuery}
                            onInput={(e) =>
                                setSearchQuery((e.currentTarget as HTMLInputElement).value)
                            }
                            placeholder={
                                locale === 'zh-CN'
                                    ? '搜索化学式或文献（如 Fe3GaTe2, Sampaio）...'
                                    : 'Search formula or citation (e.g. Fe3GaTe2, Sampaio)...'
                            }
                            class="w-full lg:w-72 min-w-0 font-mono text-sm px-2.5 py-1.5 rounded border border-border bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                        />
                    </div>

                    <div class="flex items-center gap-1.5 flex-wrap">
                        <button
                            type="button"
                            onClick={() => setRegimeFilter('all')}
                            class={`text-xs font-mono tabular-nums px-2.5 py-1 rounded border ${
                                regimeFilter === 'all'
                                    ? 'bg-accent text-background border-accent font-semibold'
                                    : 'bg-surface text-foreground border-border hover:border-accent'
                            }`}
                        >
                            <Bi en="All 6 Regimes" zh="全部 6 大体系" />
                        </button>
                        {catalog.regimeList.map((reg) => (
                            <button
                                key={reg.regimeId}
                                type="button"
                                onClick={() => setRegimeFilter(reg.regimeId)}
                                class={`text-xs font-mono tabular-nums px-2.5 py-1 rounded border ${
                                    regimeFilter === reg.regimeId
                                        ? 'bg-accent text-background border-accent font-semibold'
                                        : 'bg-surface text-foreground border-border hover:border-accent'
                                }`}
                            >
                                <Bi text={reg.label} /> ({reg.presetIds.length})
                            </button>
                        ))}
                    </div>

                    <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        {filteredPresets.map((preset) => {
                            const isSingleActive = singleId === preset.id;
                            const isExpanded = expandedPresetId === preset.id;
                            const p = preset.params;
                            return (
                                <article
                                    key={preset.id}
                                    class={`rounded p-3.5 bg-background min-w-0 flex flex-col justify-between gap-3 ${
                                        isSingleActive
                                            ? 'border-2 border-accent'
                                            : 'border border-border'
                                    }`}
                                >
                                    <div class="space-y-2 min-w-0">
                                        <div class="space-y-0.5 min-w-0">
                                            <div class="flex items-center gap-1.5 flex-wrap">
                                                <span
                                                    class={getMonochromeBadgeClass(
                                                        isSingleActive
                                                            ? 'active'
                                                            : preset.tier === 'featured'
                                                              ? 'pass'
                                                              : 'info',
                                                    )}
                                                >
                                                    {isSingleActive
                                                        ? '[ACTIVE]'
                                                        : preset.tier === 'featured'
                                                          ? '[FEATURED]'
                                                          : '[SERIES]'}
                                                </span>
                                                <span class="font-mono text-xs font-bold text-foreground">
                                                    {preset.formula}
                                                </span>
                                                <span class="text-xs text-text-muted">
                                                    (<Bi text={preset.sampleForm} />)
                                                </span>
                                            </div>
                                            <h3 class="text-sm font-bold m-0 text-foreground">
                                                <Bi text={preset.name} />
                                            </h3>
                                        </div>

                                        <div class="text-xs font-mono text-text-muted space-y-0.5 break-words">
                                            <div>
                                                <strong class="text-foreground">
                                                    {preset.citation.shortCitation}
                                                </strong>{' '}
                                                | {preset.citation.journalReference} (
                                                {preset.citation.sourceLocator})
                                            </div>
                                            {preset.citation.canonicalUrl ? (
                                                <a
                                                    href={preset.citation.canonicalUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    class="text-[11px] underline hover:text-accent break-all"
                                                >
                                                    {preset.citation.doi
                                                        ? `DOI: ${preset.citation.doi}`
                                                        : 'Primary Source Link'}
                                                </a>
                                            ) : null}
                                        </div>

                                        <div class="grid grid-cols-2 sm:grid-cols-3 gap-1.5 font-mono tabular-nums text-[11px]">
                                            <div class="border border-border rounded px-2 py-1 min-w-0">
                                                <span class="text-text-muted block">M_s</span>
                                                <span class="font-semibold text-foreground">
                                                    {p.M_s !== null
                                                        ? `${formatDisplayNumber(Number((p.M_s * 1e-3).toPrecision(4)))} kA/m`
                                                        : 'null'}
                                                </span>
                                            </div>
                                            <div class="border border-border rounded px-2 py-1 min-w-0">
                                                <span class="text-text-muted block">A_ex</span>
                                                <span class="font-semibold text-foreground">
                                                    {p.A_ex !== null
                                                        ? `${formatDisplayNumber(Number((p.A_ex * 1e12).toPrecision(4)))} pJ/m`
                                                        : 'null'}
                                                </span>
                                            </div>
                                            <div class="border border-border rounded px-2 py-1 min-w-0">
                                                <span class="text-text-muted block">K_u1</span>
                                                <span class="font-semibold text-foreground">
                                                    {p.K_u1 !== null
                                                        ? `${formatDisplayNumber(Number((p.K_u1 * 1e-3).toPrecision(4)))} kJ/m^3`
                                                        : 'null'}
                                                </span>
                                            </div>
                                            <div class="border border-border rounded px-2 py-1 min-w-0">
                                                <span class="text-text-muted block">D</span>
                                                <span class="font-semibold text-foreground">
                                                    {p.D !== null
                                                        ? `${formatDisplayNumber(Number((p.D * 1e3).toPrecision(4)))} mJ/m^2`
                                                        : 'null'}
                                                </span>
                                            </div>
                                            <div class="border border-border rounded px-2 py-1 min-w-0">
                                                <span class="text-text-muted block">alpha</span>
                                                <span class="font-semibold text-foreground">
                                                    {p.alpha !== null
                                                        ? formatDisplayNumber(p.alpha)
                                                        : 'null'}
                                                </span>
                                            </div>
                                            <div class="border border-border rounded px-2 py-1 min-w-0">
                                                <span class="text-text-muted block">t / T</span>
                                                <span class="font-semibold text-foreground">
                                                    {p.thickness_m !== null
                                                        ? `${formatDisplayNumber(Number((p.thickness_m * 1e9).toPrecision(3)))}nm`
                                                        : 'bulk'}{' '}
                                                    /{' '}
                                                    {p.temperature_K !== null
                                                        ? `${p.temperature_K}K`
                                                        : '-'}
                                                </span>
                                            </div>
                                        </div>

                                        {isExpanded ? (
                                            <div class="border-t border-dotted border-border pt-2 space-y-2 text-xs">
                                                <div class="text-foreground leading-relaxed">
                                                    <Bi text={preset.description} />
                                                </div>
                                                <div class="font-bold text-foreground">
                                                    <Bi
                                                        en="Per-Parameter Provenance & Caveats:"
                                                        zh="逐参数文献溯源与物理注意事项："
                                                    />
                                                </div>
                                                <div class="space-y-1 font-mono text-[11px] break-words">
                                                    {(
                                                        [
                                                            'M_s',
                                                            'A_ex',
                                                            'K_u1',
                                                            'D',
                                                            'alpha',
                                                            'g_factor',
                                                            'K_s',
                                                            'D_s',
                                                        ] as const
                                                    ).map((pk) => {
                                                        const pr = preset.provenance[pk];
                                                        return (
                                                            <div key={pk}>
                                                                <strong>{pk}</strong> [{pr.source}
                                                                {pr.upstreamCitation
                                                                    ? `: ${pr.upstreamCitation}`
                                                                    : ''}
                                                                ]
                                                                {pr.method
                                                                    ? ` - ${pickBilingual(pr.method, locale)}`
                                                                    : ''}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                                {preset.caveats.map((cav, cIdx) => (
                                                    <div
                                                        key={cIdx}
                                                        class="border-l-2 border-accent pl-2 text-[11px] text-text-muted"
                                                    >
                                                        [{cav.kind}]{' '}
                                                        {pickBilingual(cav.summary, locale)}
                                                    </div>
                                                ))}
                                                {preset.recommendedMesh ? (
                                                    <div class="font-mono tabular-nums text-[11px] text-text-muted">
                                                        Mesh [{preset.recommendedMesh.provenance}]:{' '}
                                                        {preset.recommendedMesh.Nx}x
                                                        {preset.recommendedMesh.Ny}x
                                                        {preset.recommendedMesh.Nz}, dx=
                                                        {(preset.recommendedMesh.dx * 1e9).toFixed(2)}{' '}
                                                        nm (
                                                        {pickBilingual(
                                                            preset.recommendedMesh.rationale,
                                                            locale,
                                                        )}
                                                        )
                                                    </div>
                                                ) : null}
                                            </div>
                                        ) : null}
                                    </div>

                                    <div class="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-border">
                                        <div class="flex items-center gap-1.5 flex-wrap">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    void handleApplyPreset(preset, 'clean')
                                                }
                                                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs`}
                                            >
                                                <Bi en="Clean Load" zh="纯净单源加载" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    void handleApplyPreset(preset, 'partial')
                                                }
                                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                                            >
                                                <Bi en="Partial Overlay" zh="局部叠加" />
                                            </button>
                                        </div>

                                        <button
                                            type="button"
                                            aria-expanded={isExpanded}
                                            onClick={() =>
                                                setExpandedPresetId(isExpanded ? null : preset.id)
                                            }
                                            class="text-xs font-mono underline text-text-muted hover:text-accent"
                                        >
                                            {isExpanded ? (
                                                <Bi en="Hide Provenance" zh="收起溯源" />
                                            ) : (
                                                <Bi en="Provenance & Mesh" zh="溯源与网格" />
                                            )}
                                        </button>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                </div>
            )}
        </section>
    );
}
