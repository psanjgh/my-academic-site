/**
 * Calm, Unified Level-0 Studio Header, Utility Bar, Keyboard-Navigable Workflow
 * Switcher (Primary Simulation Design vs Specialized Labs), and Non-Duplicating
 * Context Strip for Prototype V4 (`src/components/calculator/v4/StudioHeaderAndContext.tsx`).
 *
 * Above-the-Fold & Deduplication Discipline:
 * - On Workflow 1 (`design-mumax3`), omits duplicate `l_ex` / `K_eff` / `[OUT-OF-PLANE]`
 *   header KPIs because Workflow 1 renders the primary Tier-1 scales & mesh bar directly below.
 * - On Specialized Workflows 2..5, displays a compact 1-line Shared Baseline Context strip
 *   for cross-workflow continuity.
 */

import type { JSX, RefObject } from 'preact';
import { useRef } from 'preact/hooks';
import {
    Bi,
    DESIGN_CONTRACT,
    UnitLabel,
    localeSignal,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import {
    CORE_STUDIO_WORKFLOW,
    SPECIALIZED_STUDIO_WORKFLOWS,
    STUDIO_WORKFLOWS,
    formatQuantityForMode,
    getMonochromeBadgeClass,
    type StudioDisclosureMode,
    type StudioWorkflowId,
} from './types.ts';

export interface StudioHeaderAndContextProps {
    readonly store: CalculatorStore;
    readonly activeWorkflow: StudioWorkflowId;
    readonly disclosureMode: StudioDisclosureMode;
    readonly showPresetsDrawer: boolean;
    readonly showDeliverablesDock: boolean;
    readonly presetsButtonRef?: RefObject<HTMLButtonElement | null>;
    readonly onSelectWorkflow: (next: StudioWorkflowId) => void;
    readonly onChangeDisclosureMode: (next: StudioDisclosureMode) => void;
    readonly onTogglePresetsDrawer: () => void;
    readonly onToggleDeliverablesDock: () => void;
}

export function StudioHeaderAndContext(props: StudioHeaderAndContextProps): JSX.Element {
    const {
        store,
        activeWorkflow,
        disclosureMode,
        showPresetsDrawer,
        showDeliverablesDock,
        presetsButtonRef,
        onSelectWorkflow,
        onChangeDisclosureMode,
        onTogglePresetsDrawer,
        onToggleDeliverablesDock,
    } = props;

    const wfButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

    const locale = localeSignal.value;
    const unitMode = store.unitSystem.value;
    const isWide = store.wideView.value;
    const statics = store.coreStatics.value;
    const mesh = store.meshHealth.value;
    const singleId = store.singleSourcePresetId.value;
    const lastPreset = store.lastLoadedPreset.value;
    const invalidFields = store.invalidDraftFields.value;
    const coreReady = store.promotionReadiness.coreStatics.value;
    const activeCompSlot = store.snapshots.activeComparisonSlot.value;

    const lexDisp = formatQuantityForMode(statics?.l_ex, unitMode, 'nm', 'm', 3);
    const keffDisp = formatQuantityForMode(statics?.K_eff, unitMode, 'kJ/m^3', 'J/m^3', 3);

    const handleWorkflowKeyDown = (e: KeyboardEvent, idx: number): void => {
        const count = STUDIO_WORKFLOWS.length;
        let nextIdx: number | null = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            nextIdx = (idx + 1) % count;
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            nextIdx = (idx + count - 1) % count;
        } else if (e.key === 'Home') {
            nextIdx = 0;
        } else if (e.key === 'End') {
            nextIdx = count - 1;
        }
        if (nextIdx !== null) {
            e.preventDefault();
            const targetWf = STUDIO_WORKFLOWS[nextIdx];
            if (targetWf) {
                onSelectWorkflow(targetWf.id);
                wfButtonRefs.current[nextIdx]?.focus();
            }
        }
    };

    // Compact readiness cue on Workflow 01 button only when attention is needed
    const coreCue = !coreReady.ready
        ? '!'
        : mesh?.valid && mesh.activeGrade === 'fail'
          ? '!'
          : null;

    const showContextStrip =
        activeWorkflow !== 'design-mumax3' ||
        invalidFields.length > 0 ||
        activeCompSlot !== null;

    return (
        <header class="border border-border rounded bg-background px-3 py-2.5 space-y-2 min-w-0">
            {/* Row 1: Calm Studio Identity + Level-0 Utility Controls */}
            <div class="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div class="flex items-center gap-2 flex-wrap min-w-0">
                    <span class="font-mono text-[11px] font-bold uppercase px-1.5 py-0.5 border border-foreground rounded text-foreground">
                        V4
                    </span>
                    <h1 class="text-base font-extrabold tracking-tight m-0 text-foreground">
                        <Bi
                            en="MuMax3 Guided Studio"
                            zh="MuMax3 任务引导工作室"
                        />
                    </h1>
                    <a
                        href="/dev-tools/calc-compare"
                        class="text-xs font-mono text-text-muted underline hover:text-accent focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                    >
                        <Bi en="Compare" zh="原型对比" />
                    </a>
                </div>

                {/* Essential Utility Bar */}
                <div class="flex items-center gap-1.5 flex-wrap">
                    {/* 1. Literature Presets Drawer Trigger */}
                    <button
                        type="button"
                        ref={presetsButtonRef}
                        aria-expanded={showPresetsDrawer}
                        aria-controls="v4-materials-explorer-drawer"
                        onClick={onTogglePresetsDrawer}
                        class={`${
                            showPresetsDrawer
                                ? DESIGN_CONTRACT.primaryCtaClass
                                : DESIGN_CONTRACT.secondaryButtonClass
                        } !px-2.5 !py-1 text-xs font-mono tabular-nums`}
                    >
                        {singleId !== null && lastPreset !== null ? (
                            <Bi
                                en={`Preset: ${lastPreset.formula}`}
                                zh={`预设: ${lastPreset.formula}`}
                            />
                        ) : store.carriedOverFields.value.length > 0 ? (
                            <Bi
                                en={`Mixed (${store.carriedOverFields.value.length})`}
                                zh={`局部叠加 (${store.carriedOverFields.value.length})`}
                            />
                        ) : (
                            <Bi en="Presets (33)" zh="文献库 (33)" />
                        )}
                    </button>

                    {/* 2. ENG / SI Unit System Toggle */}
                    <button
                        type="button"
                        onClick={() => store.toggleUnitSystem()}
                        class={`${DESIGN_CONTRACT.secondaryButtonClass} !px-2.5 !py-1 text-xs font-mono`}
                        title={
                            locale === 'zh-CN'
                                ? '切换工程常用单位制与纯国际单位制 (SI)'
                                : 'Toggle Engineering units vs Pure SI units'
                        }
                    >
                        {unitMode === 'engineering' ? (
                            <Bi en="Units: ENG" zh="单位: 工程" />
                        ) : (
                            <Bi en="Units: SI" zh="单位: SI" />
                        )}
                    </button>

                    {/* 3. Basic / Advanced Progressive Disclosure Switch */}
                    <div
                        role="group"
                        aria-label={
                            locale === 'zh-CN' ? '参数展示层级切换' : 'Disclosure level switch'
                        }
                        class="inline-flex items-center rounded border border-border overflow-hidden"
                    >
                        <button
                            type="button"
                            aria-pressed={disclosureMode === 'basic'}
                            onClick={() => onChangeDisclosureMode('basic')}
                            class={`px-2 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent focus-visible:-outline-offset-2 ${
                                disclosureMode === 'basic'
                                    ? 'bg-accent text-background'
                                    : 'bg-surface text-foreground hover:text-accent'
                            }`}
                        >
                            <Bi en="Basic" zh="常用" />
                        </button>
                        <button
                            type="button"
                            aria-pressed={disclosureMode === 'advanced'}
                            onClick={() => onChangeDisclosureMode('advanced')}
                            class={`px-2 py-1 text-xs font-semibold border-l border-border transition-colors focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent focus-visible:-outline-offset-2 ${
                                disclosureMode === 'advanced'
                                    ? 'bg-accent text-background'
                                    : 'bg-surface text-foreground hover:text-accent'
                            }`}
                        >
                            <Bi en="Adv" zh="高级" />
                        </button>
                    </div>

                    {/* 4. Wide View Toggle */}
                    <button
                        type="button"
                        aria-pressed={isWide}
                        onClick={() => {
                            store.wideView.value = !store.wideView.value;
                        }}
                        class={`${
                            isWide
                                ? DESIGN_CONTRACT.primaryCtaClass
                                : DESIGN_CONTRACT.secondaryButtonClass
                        } !px-2.5 !py-1 text-xs`}
                    >
                        {isWide ? (
                            <Bi en="Standard" zh="标准宽" />
                        ) : (
                            <Bi en="Wide" zh="宽屏" />
                        )}
                    </button>
                </div>
            </div>

            {/* Row 2: Compact Guided Workflow Switcher (Primary Simulation Design vs Specialized Labs 02-05) */}
            <nav
                aria-label={locale === 'zh-CN' ? '科研任务流程切换' : 'Researcher Workflows'}
                class="pt-2 border-t border-border flex items-center gap-1.5 flex-wrap min-w-0"
            >
                {/* Primary Simulation Design Path (Step 01) */}
                {(() => {
                    const isSelected = activeWorkflow === CORE_STUDIO_WORKFLOW.id;
                    return (
                        <button
                            type="button"
                            ref={(el) => {
                                wfButtonRefs.current[0] = el;
                            }}
                            aria-current={isSelected ? 'step' : undefined}
                            onKeyDown={(e) => handleWorkflowKeyDown(e, 0)}
                            onClick={() => onSelectWorkflow(CORE_STUDIO_WORKFLOW.id)}
                            class={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent focus-visible:outline-offset-2 ${
                                isSelected
                                    ? 'bg-accent text-background border border-accent'
                                    : 'bg-surface text-foreground border border-foreground hover:border-accent hover:text-accent'
                            }`}
                        >
                            <span class="font-mono tabular-nums">01</span>
                            <Bi text={CORE_STUDIO_WORKFLOW.shortTitle} />
                            {coreCue ? (
                                <span class="font-mono font-extrabold">[{coreCue}]</span>
                            ) : null}
                        </button>
                    );
                })()}

                <span
                    aria-hidden="true"
                    class="hidden sm:inline-block w-px h-4 bg-border mx-0.5"
                />
                <span class="font-mono text-[11px] font-semibold uppercase tracking-wide text-text-muted px-0.5">
                    <Bi en="Labs:" zh="专项:" />
                </span>

                {/* Specialized Lab Workflows (Steps 02-05) */}
                {SPECIALIZED_STUDIO_WORKFLOWS.map((wf, idx) => {
                    const isSelected = wf.id === activeWorkflow;
                    const btnIdx = idx + 1;
                    const skActive =
                        wf.id === 'skyrmion-topology' &&
                        store.skyrmionWorker.status.value === 'solving';
                    return (
                        <button
                            key={wf.id}
                            type="button"
                            ref={(el) => {
                                wfButtonRefs.current[btnIdx] = el;
                            }}
                            aria-current={isSelected ? 'step' : undefined}
                            onKeyDown={(e) => handleWorkflowKeyDown(e, btnIdx)}
                            onClick={() => onSelectWorkflow(wf.id)}
                            class={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent focus-visible:outline-offset-2 ${
                                isSelected
                                    ? 'bg-accent text-background border border-accent font-bold'
                                    : 'bg-background text-foreground border border-border hover:border-accent hover:text-accent'
                            }`}
                        >
                            <span
                                class={`font-mono tabular-nums text-[11px] ${
                                    isSelected ? 'text-background' : 'text-text-muted'
                                }`}
                            >
                                {wf.stepNumber}
                            </span>
                            <Bi text={wf.shortTitle} />
                            {skActive ? (
                                <span class="font-mono text-[10px]">[...]</span>
                            ) : null}
                        </button>
                    );
                })}
            </nav>

            {/* Conditional Context / Alert Strip: zero duplicate KPIs on Workflow 1 unless error/diff is active */}
            {showContextStrip ? (
                <div class="pt-1.5 border-t border-dotted border-border flex items-center justify-between gap-2 flex-wrap text-xs">
                    <div class="flex items-center gap-2 flex-wrap min-w-0">
                        {invalidFields.length > 0 ? (
                            <span class={getMonochromeBadgeClass('fail')}>
                                <Bi
                                    en={`[ERR: ${invalidFields.join(', ')}]`}
                                    zh={`[输入错误: ${invalidFields.join(', ')}]`}
                                />
                            </span>
                        ) : null}

                        {activeCompSlot !== null ? (
                            <span class={getMonochromeBadgeClass('active')}>
                                <Bi
                                    en={`[Diff vs ${activeCompSlot}]`}
                                    zh={`[对比槽位 ${activeCompSlot}]`}
                                />
                            </span>
                        ) : null}

                        {activeWorkflow !== 'design-mumax3' ? (
                            <div class="flex items-center gap-2.5 flex-wrap font-mono tabular-nums text-xs">
                                {statics?.valid ? (
                                    <span class={getMonochromeBadgeClass('pass')}>
                                        [{statics.easyAxisRegime.toUpperCase()}]
                                    </span>
                                ) : (
                                    <span class={getMonochromeBadgeClass('warn')}>
                                        <Bi en="[GATE PENDING]" zh="[门控待确认]" />
                                    </span>
                                )}
                                <span class="text-text-muted">
                                    l_ex:{' '}
                                    <strong class="text-foreground">{lexDisp.primaryValue}</strong>
                                    {lexDisp.primaryUnit ? (
                                        <span class="ml-0.5">
                                            <UnitLabel unit={lexDisp.primaryUnit} />
                                        </span>
                                    ) : null}
                                </span>
                                <span class="text-text-muted">
                                    K_eff:{' '}
                                    <strong class="text-foreground">{keffDisp.primaryValue}</strong>
                                    {keffDisp.primaryUnit ? (
                                        <span class="ml-0.5">
                                            <UnitLabel unit={keffDisp.primaryUnit} />
                                        </span>
                                    ) : null}
                                </span>
                                {mesh?.valid ? (
                                    <span class="text-text-muted">
                                        Mesh:{' '}
                                        <strong class="text-foreground">
                                            {mesh.activeGrade.toUpperCase()}
                                        </strong>
                                    </span>
                                ) : null}
                            </div>
                        ) : null}
                    </div>

                    <div class="flex items-center gap-2.5 flex-wrap">
                        {activeWorkflow !== 'design-mumax3' ? (
                            <button
                                type="button"
                                onClick={() => onSelectWorkflow('design-mumax3')}
                                class="font-mono text-xs underline text-foreground hover:text-accent focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                            >
                                <Bi en="<- 01 Setup" zh="<- 返回 01 设计" />
                            </button>
                        ) : null}
                        {disclosureMode === 'advanced' ? (
                            <button
                                type="button"
                                aria-expanded={showDeliverablesDock}
                                onClick={onToggleDeliverablesDock}
                                class="text-xs font-semibold underline text-foreground hover:text-accent focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                            >
                                <Bi en="A/B & Exports" zh="快照与导出" />
                            </button>
                        ) : null}
                    </div>
                </div>
            ) : null}
        </header>
    );
}
