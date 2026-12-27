/**
 * Level-1 Default-Collapsed Reproducibility, A/B Snapshot Diff & Multi-Format
 * Research Export Dock (`src/components/calculator/v4/StudioDeliverablesDock.tsx`).
 *
 * Strictly collapsed by default on initial load (`open === false`) so no A/B diff
 * tables, permalink/reset button walls, or multi-format export docks clutter the
 * initial Level-0 workspace.
 */

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    CALCULATOR_FIELD_SPECS,
    DESIGN_CONTRACT,
    biCopy,
    downloadBlobSafe,
    formatDisplayNumber,
    formatJsonExport,
    formatLatexExport,
    formatMarkdownExport,
    localeSignal,
    type CalculatorExportBundleInput,
    type CalculatorFieldKey,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import { CollapsibleSection } from './SharedPrimitives.tsx';
import { copyTextToClipboardSafe } from './types.ts';

export function buildStoreExportBundle(store: CalculatorStore): CalculatorExportBundleInput {
    const fieldsObj: Partial<Record<CalculatorFieldKey, number | null>> = {};
    for (const k of Object.keys(CALCULATOR_FIELD_SPECS) as CalculatorFieldKey[]) {
        fieldsObj[k] = store.fields[k].siValue.value;
    }

    const assumed: string[] = [];
    if (
        store.confirmedZeroDmi.value &&
        store.fields.D_ind.siValue.value === null &&
        store.fields.D_bulk.siValue.value === null
    ) {
        assumed.push('D=0');
    }
    if (store.confirmedZeroAlpha.value && store.fields.alpha.siValue.value === null) {
        assumed.push('alpha=0 (1D statics)');
    }
    if (store.confirmedFallbackGamma.value !== null) {
        assumed.push(`gamma=${store.confirmedFallbackGamma.value}`);
    }

    const singleId = store.singleSourcePresetId.value;
    const presetCite =
        singleId !== null ? (store.lastLoadedPreset.value?.citation.shortCitation ?? null) : null;

    return {
        title: 'Micromagnetic & MuMax3 Calculation Summary',
        generatedAtISO: new Date().toISOString(),
        presetId: singleId,
        presetCitation: presetCite,
        dmiConvention: store.dmiSignConvention.value,
        assumedDefaults: assumed,
        fields: fieldsObj,
        statics: store.coreStatics.value,
        meshHealth: store.meshHealth.value,
        skyrmionResult: store.skyrmionWorker.result.value,
    };
}

export interface StudioDeliverablesDockProps {
    readonly store: CalculatorStore;
    readonly open: boolean;
    readonly onToggle: () => void;
}

export function StudioDeliverablesDock(props: StudioDeliverablesDockProps): JSX.Element {
    const { store, open, onToggle } = props;
    const [snapshotLabelDraft, setSnapshotLabelDraft] = useState('');
    const [permalinkCopied, setPermalinkCopied] = useState(false);
    const [mx3Preview, setMx3Preview] = useState<string | null>(null);
    const [mx3StatusNote, setMx3StatusNote] = useState<string | null>(null);
    const [mx3Copied, setMx3Copied] = useState(false);

    const locale = localeSignal.value;
    const singleId = store.singleSourcePresetId.value;
    const slotA = store.snapshots.slotA.value;
    const slotB = store.snapshots.slotB.value;
    const activeCompSlot = store.snapshots.activeComparisonSlot.value;
    const comparisonReport = store.activeSnapshotComparison.value;

    const handleSyncCopyPermalink = async (): Promise<void> => {
        const query = store.syncPermalinkToHistory();
        const fullUrl =
            typeof window !== 'undefined'
                ? `${window.location.origin}${window.location.pathname}${query ?? window.location.search}`
                : (query ?? '');
        await copyTextToClipboardSafe(fullUrl);
        setPermalinkCopied(true);
        setTimeout(() => setPermalinkCopied(false), 1800);
    };

    const handlePinSnapshot = (slot: 'A' | 'B'): void => {
        const trimmed = snapshotLabelDraft.trim();
        store.pinCurrentSnapshot(slot, trimmed.length > 0 ? trimmed : undefined);
        setSnapshotLabelDraft('');
    };

    const handleGenerateMx3Preview = async (): Promise<void> => {
        setMx3StatusNote(null);
        const res = await store.exportMx3ScriptAsync();
        if (!res || !res.valid) {
            setMx3Preview(null);
            setMx3StatusNote(
                locale === 'zh-CN'
                    ? '当前参数尚未满足 .mx3 生成门控（请检查必填项、alpha > 0 或未测字段零假设确认）。'
                    : 'Parameters are not yet ready for .mx3 codegen (verify required inputs, alpha > 0, or zero-assumption gates).',
            );
            return;
        }
        setMx3Preview(res.script);
        if (res.warnings.length > 0) {
            setMx3StatusNote(res.warnings.join(' | '));
        }
    };

    const handleDownloadMx3 = async (): Promise<void> => {
        const res = await store.exportMx3ScriptAsync();
        if (!res || !res.valid) {
            setMx3StatusNote(
                locale === 'zh-CN'
                    ? '无法导出 .mx3：请先完成任务 1 中的生成就绪检查。'
                    : 'Cannot export .mx3: complete the .mx3 readiness gate in Workflow 1 first.',
            );
            return;
        }
        setMx3Preview(res.script);
        const base = singleId ?? 'mumax3_simulation';
        downloadBlobSafe({
            content: res.script,
            filename: `${base}.mx3`,
            mimeType: 'text/plain;charset=utf-8',
        });
    };

    const handleDownloadFormat = (kind: 'md' | 'tex' | 'json'): void => {
        const bundle = buildStoreExportBundle(store);
        const base = singleId ?? 'micromag_summary';
        if (kind === 'md') {
            downloadBlobSafe({
                content: formatMarkdownExport(bundle),
                filename: `${base}.md`,
                mimeType: 'text/markdown;charset=utf-8',
            });
        } else if (kind === 'tex') {
            downloadBlobSafe({
                content: formatLatexExport(bundle),
                filename: `${base}.tex`,
                mimeType: 'application/x-tex;charset=utf-8',
            });
        } else {
            downloadBlobSafe({
                content: formatJsonExport(bundle),
                filename: `${base}.json`,
                mimeType: 'application/json;charset=utf-8',
            });
        }
    };

    const badgeSummary =
        activeCompSlot !== null
            ? `VS SLOT ${activeCompSlot}`
            : slotA !== null || slotB !== null
              ? 'PINNED'
              : '.MX3 / TEX / JSON';

    return (
        <CollapsibleSection
            id="v4-deliverables-dock"
            title={biCopy(
                'A/B Baseline Snapshots, Permalinks & Multi-Format Exports',
                'A/B 基准快照对比、永久参数链接与多格式科研导出',
            )}
            subtitle={biCopy(
                'Pin Slot A/B baselines for relative delta tracking, copy shareable URL state, or export .mx3, Markdown, LaTeX booktabs, and JSON.',
                '固定 A/B 基准槽位追踪物理量相对差分，复制可复现参数链接，或导出 .mx3 脚本、Markdown、LaTeX 三线表与 JSON。',
            )}
            badgeText={badgeSummary}
            badgeTone={activeCompSlot !== null ? 'active' : 'info'}
            open={open}
            onToggle={onToggle}
        >
            {/* 1. Permalink & Baseline Reset Bar */}
            <div class="border border-border rounded p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div class="text-xs text-text-muted">
                    <Bi
                        en="Shareable URL Permalink & Form Baseline Reset:"
                        zh="可分享参数永久链接与表单基线重置："
                    />
                </div>
                <div class="flex items-center gap-2 flex-wrap">
                    <button
                        type="button"
                        onClick={() => void handleSyncCopyPermalink()}
                        class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs`}
                    >
                        {permalinkCopied ? (
                            <Bi en="Permalink Copied" zh="永久链接已复制" />
                        ) : (
                            <Bi en="Sync & Copy Permalink" zh="同步并复制参数链接" />
                        )}
                    </button>
                    <button
                        type="button"
                        onClick={() => store.resetToDefaultBaseline()}
                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                    >
                        <Bi en="Reset Pt/Co Baseline" zh="恢复 Pt/Co 默认基线" />
                    </button>
                    <button
                        type="button"
                        onClick={() => store.resetFormToEmpty()}
                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                    >
                        <Bi en="Empty Form (Zero Assumptions)" zh="清空表单（零预设假设）" />
                    </button>
                </div>
            </div>

            {/* 2. A/B Baseline Snapshot Manager & Live Delta Table */}
            <div class="border border-border rounded p-3.5 space-y-3">
                <h3 class="text-sm font-bold m-0 text-foreground">
                    <Bi
                        en="A/B Baseline Snapshots & Live Quantity Deltas"
                        zh="A/B 基准参数快照与实时物理量差分"
                    />
                </h3>

                <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-wrap">
                    <input
                        type="text"
                        value={snapshotLabelDraft}
                        onInput={(e) =>
                            setSnapshotLabelDraft((e.currentTarget as HTMLInputElement).value)
                        }
                        placeholder={
                            locale === 'zh-CN'
                                ? '可选快照标签（如 Pt/Co 0.4 nm 基线）...'
                                : 'Optional snapshot label (e.g. Pt/Co 0.4 nm baseline)...'
                        }
                        class="w-full sm:flex-1 min-w-0 text-sm font-mono px-2.5 py-1.5 rounded border border-border bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                    />
                    <div class="flex items-center gap-2 flex-wrap">
                        <button
                            type="button"
                            onClick={() => handlePinSnapshot('A')}
                            class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs`}
                        >
                            <Bi en="Pin to Slot A" zh="固定至槽位 A" />
                        </button>
                        <button
                            type="button"
                            onClick={() => handlePinSnapshot('B')}
                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                        >
                            <Bi en="Pin to Slot B" zh="固定至槽位 B" />
                        </button>
                        {slotA !== null || slotB !== null ? (
                            <button
                                type="button"
                                onClick={() => store.snapshots.clearAll()}
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                            >
                                <Bi en="Clear All" zh="清空全部" />
                            </button>
                        ) : null}
                    </div>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {(['A', 'B'] as const).map((slotId) => {
                        const snap = slotId === 'A' ? slotA : slotB;
                        const isComparing = activeCompSlot === slotId;
                        return (
                            <div
                                key={slotId}
                                class={`rounded p-3 bg-background min-w-0 ${
                                    isComparing
                                        ? 'border-2 border-accent'
                                        : 'border border-border'
                                } flex items-center justify-between gap-2 flex-wrap`}
                            >
                                <div class="space-y-0.5 min-w-0">
                                    <div class="font-mono text-xs font-bold text-foreground break-words">
                                        Slot {slotId}:{' '}
                                        {snap ? snap.label : locale === 'zh-CN' ? '(空)' : '(Empty)'}
                                    </div>
                                    {snap ? (
                                        <div class="font-mono tabular-nums text-[11px] text-text-muted">
                                            {snap.pinnedAtISO.slice(0, 19).replace('T', ' ')}
                                            {snap.presetId ? ` | ${snap.presetId}` : ''}
                                        </div>
                                    ) : null}
                                </div>

                                {snap ? (
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                store.snapshots.selectComparisonSlot(
                                                    isComparing ? null : slotId,
                                                )
                                            }
                                            class={`${
                                                isComparing
                                                    ? DESIGN_CONTRACT.primaryCtaClass
                                                    : DESIGN_CONTRACT.secondaryButtonClass
                                            } text-xs`}
                                        >
                                            {isComparing ? (
                                                <Bi en="Comparing (Off)" zh="对比中（关闭）" />
                                            ) : (
                                                <Bi en={`Compare vs ${slotId}`} zh={`对比 ${slotId}`} />
                                            )}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => store.snapshots.clearSlot(slotId)}
                                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                                        >
                                            <Bi en="Clear" zh="清除" />
                                        </button>
                                    </div>
                                ) : null}
                            </div>
                        );
                    })}
                </div>

                {comparisonReport !== null ? (
                    <div class="border border-border rounded p-3 space-y-2 w-full max-w-full overflow-x-auto">
                        <div class="text-xs font-semibold text-foreground">
                            <Bi
                                en={`Live Quantity Deltas vs Slot ${comparisonReport.slot} (${comparisonReport.baselineLabel})`}
                                zh={`相对于基准槽位 ${comparisonReport.slot}（${comparisonReport.baselineLabel}）的实时物理量变化`}
                            />
                        </div>
                        <table class="w-full text-left border-collapse font-mono tabular-nums text-xs">
                            <thead>
                                <tr class="border-b border-border text-text-muted">
                                    <th class="py-1.5 pr-3">
                                        <Bi en="Quantity" zh="物理量" />
                                    </th>
                                    <th class="py-1.5 pr-3">
                                        <Bi en="Baseline (SI)" zh="基准值 (SI)" />
                                    </th>
                                    <th class="py-1.5 pr-3">
                                        <Bi en="Current (SI)" zh="当前值 (SI)" />
                                    </th>
                                    <th class="py-1.5 pr-3">
                                        <Bi en="Abs Delta" zh="绝对差分" />
                                    </th>
                                    <th class="py-1.5">
                                        <Bi en="Rel Delta" zh="相对变化" />
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {[
                                    'K_eff',
                                    'Q',
                                    'l_ex',
                                    'Delta_eff',
                                    'D_c',
                                    'kappa',
                                    'L_D',
                                    'B_Keff',
                                    'lateralResolutionRatio',
                                    'dtheta_max_deg',
                                ].map((qKey) => {
                                    const d = comparisonReport.outputDeltas[qKey];
                                    if (!d) return null;
                                    return (
                                        <tr key={qKey} class="border-b border-dotted border-border">
                                            <td class="py-1.5 pr-3 font-bold text-foreground">
                                                {qKey}
                                            </td>
                                            <td class="py-1.5 pr-3">
                                                {d.baselineValue !== null
                                                    ? formatDisplayNumber(
                                                          Number(d.baselineValue.toPrecision(5)),
                                                      )
                                                    : 'N/A'}
                                            </td>
                                            <td class="py-1.5 pr-3">
                                                {d.currentValue !== null
                                                    ? formatDisplayNumber(
                                                          Number(d.currentValue.toPrecision(5)),
                                                      )
                                                    : 'N/A'}
                                            </td>
                                            <td class="py-1.5 pr-3">
                                                {d.absDelta !== null
                                                    ? `${d.absDelta > 0 ? '+' : ''}${formatDisplayNumber(Number(d.absDelta.toPrecision(4)))}`
                                                    : 'N/A'}
                                            </td>
                                            <td class="py-1.5 font-semibold text-foreground">
                                                {d.percentDelta !== null
                                                    ? `${d.percentDelta > 0 ? '+' : ''}${d.percentDelta.toFixed(2)}%`
                                                    : d.zeroBaselineNonZeroDelta
                                                      ? '[from 0]'
                                                      : 'N/A'}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                ) : null}
            </div>

            {/* 3. Multi-Format Deliverables Export Dock */}
            <div class="border border-border rounded p-3.5 space-y-3">
                <h3 class="text-sm font-bold m-0 text-foreground">
                    <Bi
                        en="Multi-Format Research Exports (.mx3, Markdown, LaTeX, JSON)"
                        zh="多格式科研交付件导出（.mx3、Markdown、LaTeX 三线表、JSON）"
                    />
                </h3>

                <div class="flex items-center gap-2 flex-wrap">
                    <button
                        type="button"
                        onClick={() => void handleDownloadMx3()}
                        class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs`}
                    >
                        <Bi en="Download MuMax3 (.mx3)" zh="下载 MuMax3 脚本 (.mx3)" />
                    </button>
                    <button
                        type="button"
                        onClick={() => void handleGenerateMx3Preview()}
                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                    >
                        <Bi en="Preview .mx3 Code" zh="预览 .mx3 脚本" />
                    </button>
                    <button
                        type="button"
                        onClick={() => handleDownloadFormat('md')}
                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                    >
                        <Bi en="Markdown (.md)" zh="Markdown 摘要 (.md)" />
                    </button>
                    <button
                        type="button"
                        onClick={() => handleDownloadFormat('tex')}
                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                    >
                        <Bi en="LaTeX booktabs (.tex)" zh="LaTeX 三线表 (.tex)" />
                    </button>
                    <button
                        type="button"
                        onClick={() => handleDownloadFormat('json')}
                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                    >
                        <Bi en="JSON Schema (.json)" zh="可复现 JSON (.json)" />
                    </button>
                </div>

                {mx3StatusNote ? (
                    <div class="text-xs font-mono text-accent border-l-2 border-accent pl-2">
                        {mx3StatusNote}
                    </div>
                ) : null}

                {mx3Preview !== null ? (
                    <div class="space-y-1.5">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <span class="font-mono text-xs font-semibold text-text-muted">
                                Generated MuMax3 Script
                            </span>
                            <button
                                type="button"
                                onClick={async () => {
                                    const ok = await copyTextToClipboardSafe(mx3Preview);
                                    if (ok) {
                                        setMx3Copied(true);
                                        setTimeout(() => setMx3Copied(false), 1500);
                                    }
                                }}
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                            >
                                {mx3Copied ? (
                                    <Bi en="Copied" zh="已复制" />
                                ) : (
                                    <Bi en="Copy Script" zh="复制脚本" />
                                )}
                            </button>
                        </div>
                        <pre class="m-0 p-3 rounded border border-border bg-surface font-mono text-xs overflow-x-auto max-h-64 max-w-full">
                            <code>{mx3Preview}</code>
                        </pre>
                    </div>
                ) : null}
            </div>
        </CollapsibleSection>
    );
}
