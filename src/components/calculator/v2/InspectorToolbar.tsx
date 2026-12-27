import type { JSX } from 'preact';
import {
    Bi,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import {
    switchGlobalUnitSystemClean,
    type DisclosureMode,
} from './formatters.ts';

export interface InspectorToolbarProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: DisclosureMode;
    readonly onChangeDisclosureMode: (mode: DisclosureMode) => void;
    readonly isExplorerOpen: boolean;
    readonly onToggleExplorer: () => void;
    readonly onPrefetchExplorer?: () => void;
}

/**
 * Slim Level-0 Utility Bar (`src/components/calculator/v2/InspectorToolbar.tsx`).
 *
 * Exposes only the four core Level-0 global controls on initial load:
 * 1. Compact Preset Trigger (active literature preset indicator + lazy Materials Explorer toggle)
 * 2. Engineering / SI unit mode switch
 * 3. Basic / Advanced progressive disclosure switch (default: Basic)
 * 4. Wide View layout width toggle
 */
export function InspectorToolbar({
    store,
    disclosureMode,
    onChangeDisclosureMode,
    isExplorerOpen,
    onToggleExplorer,
    onPrefetchExplorer,
}: InspectorToolbarProps): JSX.Element {
    const unitMode = store.unitSystem.value;
    const isWide = store.wideView.value;
    const singlePresetId = store.singleSourcePresetId.value;
    const lastPreset = store.lastLoadedPreset.value;
    const carriedCount = store.carriedOverFields.value.length;

    return (
        <section
            aria-label="Calculator global controls"
            class="border border-border rounded bg-surface px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 min-w-0"
        >
            {/* Compact Preset Trigger (Opens Level-2 Lazy Materials Explorer) */}
            <button
                id="v2-explorer-trigger"
                type="button"
                onClick={onToggleExplorer}
                onMouseEnter={() => onPrefetchExplorer?.()}
                onFocus={() => onPrefetchExplorer?.()}
                aria-expanded={isExplorerOpen ? 'true' : 'false'}
                class={
                    isExplorerOpen
                        ? 'border border-accent rounded bg-background px-2.5 py-1 text-xs font-medium text-accent inline-flex items-center gap-1.5 min-w-0 max-w-full sm:max-w-[20rem] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent'
                        : 'border border-border rounded bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-accent hover:text-accent inline-flex items-center gap-1.5 min-w-0 max-w-full sm:max-w-[20rem] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent'
                }
            >
                <span class="text-text-muted shrink-0">
                    <Bi en="Preset:" zh="预设:" />
                </span>
                <span class="font-mono font-semibold truncate">
                    {singlePresetId !== null && lastPreset !== null ? (
                        `${lastPreset.formula} (${lastPreset.citation.shortCitation})`
                    ) : carriedCount > 0 ? (
                        <Bi
                            en={`Mixed (${carriedCount} carried)`}
                            zh={`混合 (${carriedCount} 项保留)`}
                        />
                    ) : (
                        <Bi en="Pt/Co Baseline" zh="Pt/Co 默认基线" />
                    )}
                </span>
                <span class="font-mono text-[11px] text-accent shrink-0">
                    {isExplorerOpen ? (
                        <Bi en="[Close]" zh="[收起]" />
                    ) : (
                        <Bi en="[Browse]" zh="[浏览]" />
                    )}
                </span>
            </button>

            {/* Right Utility Controls: Units, Basic/Advanced Disclosure, Wide View */}
            <div class="flex flex-wrap items-center gap-1.5">
                {/* Engineering vs Pure SI Unit System */}
                <div
                    role="group"
                    aria-label="Unit System"
                    class="inline-flex items-center border border-border rounded overflow-hidden"
                >
                    <button
                        type="button"
                        aria-pressed={unitMode === 'engineering' ? 'true' : 'false'}
                        onClick={() => switchGlobalUnitSystemClean(store, 'engineering')}
                        class={
                            unitMode === 'engineering'
                                ? 'bg-accent text-background px-2.5 py-1 text-xs font-mono font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground'
                                : 'bg-background text-foreground px-2.5 py-1 text-xs font-mono hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent'
                        }
                    >
                        <Bi en="Eng" zh="工程" />
                    </button>
                    <button
                        type="button"
                        aria-pressed={unitMode === 'si' ? 'true' : 'false'}
                        onClick={() => switchGlobalUnitSystemClean(store, 'si')}
                        class={
                            unitMode === 'si'
                                ? 'bg-accent text-background px-2.5 py-1 text-xs font-mono font-semibold border-l border-border focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground'
                                : 'bg-background text-foreground px-2.5 py-1 text-xs font-mono border-l border-border hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent'
                        }
                    >
                        SI
                    </button>
                </div>

                {/* Explicit Basic / Advanced Disclosure Switch (Default: Basic) */}
                <div
                    role="group"
                    aria-label="Disclosure Mode"
                    class="inline-flex items-center border border-border rounded overflow-hidden"
                >
                    <button
                        type="button"
                        aria-pressed={disclosureMode === 'basic' ? 'true' : 'false'}
                        onClick={() => onChangeDisclosureMode('basic')}
                        class={
                            disclosureMode === 'basic'
                                ? 'bg-accent text-background px-2.5 py-1 text-xs font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground'
                                : 'bg-background text-foreground px-2.5 py-1 text-xs font-medium hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent'
                        }
                    >
                        <Bi en="Basic" zh="常用" />
                    </button>
                    <button
                        type="button"
                        aria-pressed={disclosureMode === 'advanced' ? 'true' : 'false'}
                        onClick={() => onChangeDisclosureMode('advanced')}
                        class={
                            disclosureMode === 'advanced'
                                ? 'bg-accent text-background px-2.5 py-1 text-xs font-semibold border-l border-border focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground'
                                : 'bg-background text-foreground px-2.5 py-1 text-xs font-medium border-l border-border hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent'
                        }
                    >
                        <Bi en="Advanced" zh="高级" />
                    </button>
                </div>

                {/* Wide View Toggle */}
                <button
                    type="button"
                    onClick={() => {
                        store.wideView.value = !store.wideView.value;
                    }}
                    aria-pressed={isWide ? 'true' : 'false'}
                    class={
                        isWide
                            ? 'bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent'
                            : 'border border-border rounded bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent'
                    }
                >
                    {isWide ? (
                        <Bi en="Wide: ON" zh="宽屏: 开" />
                    ) : (
                        <Bi en="Wide" zh="宽屏" />
                    )}
                </button>
            </div>
        </section>
    );
}
