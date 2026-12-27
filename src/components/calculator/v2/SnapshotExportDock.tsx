import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    downloadBlobSafe,
    formatJsonExport,
    formatLatexExport,
    formatMarkdownExport,
    localeSignal,
    type CalculatorStore,
    type ExportMx3ScriptResult,
} from '../../../utils/calculator/index.ts';
import {
    buildExportBundleFromStore,
    copyTextSafe,
    formatCompactNumber,
    formatDeltaPillText,
    getMonoBadgeClass,
} from './formatters.ts';

export interface SnapshotExportDockProps {
    readonly store: CalculatorStore;
}

/**
 * Level-1 Utility Drawer Content: Session / Permalink Controls, A/B Baseline Snapshots & Diffs,
 * and Multi-Format Script / Reproducibility Exports (`.mx3`, `.md`, `LaTeX .tex`, `.json`).
 */
export function SnapshotExportDock({ store }: SnapshotExportDockProps): JSX.Element {
    const [customLabel, setCustomLabel] = useState('');
    const [permalinkStatus, setPermalinkStatus] = useState<'idle' | 'copied' | 'synced'>('idle');
    const [mx3Preview, setMx3Preview] = useState<ExportMx3ScriptResult | null>(null);
    const [mx3Busy, setMx3Busy] = useState(false);
    const [copiedMx3, setCopiedMx3] = useState(false);

    const slotA = store.snapshots.slotA.value;
    const slotB = store.snapshots.slotB.value;
    const activeSlot = store.snapshots.activeComparisonSlot.value;
    const comparison = store.activeSnapshotComparison.value;
    const mx3Gate = store.promotionReadiness.mx3Codegen.value;
    const locale = localeSignal.value;

    const handleSyncAndCopyPermalink = (): void => {
        const synced = store.syncPermalinkToHistory();
        const fullUrl =
            typeof window !== 'undefined' && window.location
                ? window.location.href
                : (synced ?? '');
        if (!fullUrl) return;

        void copyTextSafe(fullUrl).then((copied) => {
            setPermalinkStatus(copied ? 'copied' : 'synced');
            setTimeout(() => setPermalinkStatus('idle'), 1800);
        });
    };

    const handlePinSlot = (slot: 'A' | 'B'): void => {
        const trimmed = customLabel.trim();
        store.pinCurrentSnapshot(slot, trimmed.length > 0 ? trimmed : undefined);
        setCustomLabel('');
    };

    const handleDownloadMx3 = (): void => {
        if (!mx3Gate.ready) return;
        setMx3Busy(true);
        void store
            .exportMx3ScriptAsync()
            .then((res) => {
                setMx3Busy(false);
                if (res) {
                    setMx3Preview(res);
                    downloadBlobSafe({
                        content: res.script,
                        filename: 'micromag_simulation.mx3',
                        mimeType: 'text/plain;charset=utf-8',
                    });
                }
            })
            .catch(() => {
                setMx3Busy(false);
            });
    };

    const handlePreviewMx3 = (): void => {
        if (!mx3Gate.ready) return;
        if (mx3Preview !== null) {
            setMx3Preview(null);
            return;
        }
        setMx3Busy(true);
        void store
            .exportMx3ScriptAsync()
            .then((res) => {
                setMx3Busy(false);
                if (res) {
                    setMx3Preview(res);
                }
            })
            .catch(() => {
                setMx3Busy(false);
            });
    };

    const handleDownloadMarkdown = (): void => {
        const md = formatMarkdownExport(buildExportBundleFromStore(store));
        downloadBlobSafe({
            content: md,
            filename: 'micromag_summary.md',
            mimeType: 'text/markdown;charset=utf-8',
        });
    };

    const handleDownloadLatex = (): void => {
        const tex = formatLatexExport(buildExportBundleFromStore(store));
        downloadBlobSafe({
            content: tex,
            filename: 'micromag_table.tex',
            mimeType: 'application/x-tex;charset=utf-8',
        });
    };

    const handleDownloadJson = (): void => {
        const json = formatJsonExport(buildExportBundleFromStore(store));
        downloadBlobSafe({
            content: json,
            filename: 'micromag_reproducibility.json',
            mimeType: 'application/json;charset=utf-8',
        });
    };

    const changedOutputs = comparison
        ? Object.entries(comparison.outputDeltas).filter(
              ([, d]) => d.comparable && d.direction !== 'unchanged',
          )
        : [];
    const changedInputs = comparison
        ? Object.entries(comparison.inputDeltas).filter(
              ([, d]) => d.comparable && d.direction !== 'unchanged',
          )
        : [];

    return (
        <div class="space-y-3.5 min-w-0">
            {/* 1. Permalink & Baseline Reset Controls */}
            <div class="space-y-2">
                <h4 class="text-xs font-semibold text-text-muted m-0">
                    <Bi en="Permalink & Form Reset" zh="永久链接与表单重置" />
                </h4>
                <div class="flex flex-wrap items-center gap-1.5">
                    <button
                        type="button"
                        onClick={handleSyncAndCopyPermalink}
                        class="border border-border rounded bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-accent hover:text-accent"
                    >
                        {permalinkStatus === 'copied' ? (
                            <Bi en="Permalink Copied" zh="永久链接已复制" />
                        ) : permalinkStatus === 'synced' ? (
                            <Bi en="URL Synced" zh="地址栏已同步" />
                        ) : (
                            <Bi en="Copy Permalink" zh="复制永久链接" />
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={() => store.resetToDefaultBaseline()}
                        class="border border-border rounded bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-accent hover:text-accent"
                    >
                        <Bi en="Reset Pt/Co Baseline" zh="重置 Pt/Co 基线" />
                    </button>

                    <button
                        type="button"
                        onClick={() => store.resetFormToEmpty()}
                        class="border border-border rounded bg-background px-2.5 py-1 text-xs font-medium text-text-muted hover:border-accent hover:text-accent"
                    >
                        <Bi en="Clear Empty" zh="清空为未测" />
                    </button>
                </div>
            </div>

            {/* 2. A/B Baseline Snapshots & Tabular Diff */}
            <div class="border-t border-border pt-3 space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <h4 class="text-xs font-semibold text-text-muted m-0">
                        <Bi en="A/B Baseline Snapshots" zh="A/B 基线快照差分" />
                    </h4>
                    {(slotA !== null || slotB !== null) && (
                        <button
                            type="button"
                            onClick={() => store.snapshots.clearAll()}
                            class="border border-border rounded bg-background px-2 py-0.5 text-[11px] font-mono text-text-muted hover:border-accent hover:text-accent"
                        >
                            <Bi en="Clear All" zh="清空全部" />
                        </button>
                    )}
                </div>

                <div class="flex flex-wrap items-center gap-1.5">
                    <input
                        type="text"
                        value={customLabel}
                        onInput={(e) =>
                            setCustomLabel((e.currentTarget as HTMLInputElement).value)
                        }
                        placeholder={
                            locale === 'zh-CN'
                                ? '快照标签（可选）...'
                                : 'Snapshot label (optional)...'
                        }
                        class="w-0 flex-1 min-w-[120px] border border-border rounded bg-background px-2.5 py-1 text-xs font-mono text-foreground placeholder:text-text-muted"
                    />
                    <button
                        type="button"
                        onClick={() => handlePinSlot('A')}
                        class="border border-border rounded bg-background px-2.5 py-1 text-xs font-mono font-semibold text-foreground hover:border-accent hover:text-accent"
                    >
                        <Bi en="Pin A" zh="固定 A" />
                    </button>
                    <button
                        type="button"
                        onClick={() => handlePinSlot('B')}
                        class="border border-border rounded bg-background px-2.5 py-1 text-xs font-mono font-semibold text-foreground hover:border-accent hover:text-accent"
                    >
                        <Bi en="Pin B" zh="固定 B" />
                    </button>
                </div>

                {(slotA !== null || slotB !== null) && (
                    <div class="flex flex-wrap items-center gap-1.5 text-xs">
                        <span class="text-[11px] text-text-muted">
                            <Bi en="Compare against:" zh="当前对比基线:" />
                        </span>
                        {slotA !== null && (
                            <span class="inline-flex items-center border border-border rounded overflow-hidden">
                                <button
                                    type="button"
                                    onClick={() =>
                                        store.snapshots.selectComparisonSlot(
                                            activeSlot === 'A' ? null : 'A',
                                        )
                                    }
                                    class={
                                        activeSlot === 'A'
                                            ? 'bg-accent text-background px-2 py-0.5 text-[11px] font-mono font-semibold'
                                            : 'bg-background text-foreground px-2 py-0.5 text-[11px] font-mono hover:text-accent'
                                    }
                                >
                                    A: {slotA.label}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => store.snapshots.clearSlot('A')}
                                    aria-label="Clear Slot A"
                                    class="bg-background text-text-muted px-1.5 py-0.5 text-[11px] font-mono border-l border-border hover:text-accent"
                                >
                                    x
                                </button>
                            </span>
                        )}

                        {slotB !== null && (
                            <span class="inline-flex items-center border border-border rounded overflow-hidden">
                                <button
                                    type="button"
                                    onClick={() =>
                                        store.snapshots.selectComparisonSlot(
                                            activeSlot === 'B' ? null : 'B',
                                        )
                                    }
                                    class={
                                        activeSlot === 'B'
                                            ? 'bg-accent text-background px-2 py-0.5 text-[11px] font-mono font-semibold'
                                            : 'bg-background text-foreground px-2 py-0.5 text-[11px] font-mono hover:text-accent'
                                    }
                                >
                                    B: {slotB.label}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => store.snapshots.clearSlot('B')}
                                    aria-label="Clear Slot B"
                                    class="bg-background text-text-muted px-1.5 py-0.5 text-[11px] font-mono border-l border-border hover:text-accent"
                                >
                                    x
                                </button>
                            </span>
                        )}

                        {activeSlot !== null && (
                            <button
                                type="button"
                                onClick={() => store.snapshots.selectComparisonSlot(null)}
                                class="border border-border rounded bg-background px-2 py-0.5 text-[11px] font-mono text-text-muted hover:text-accent"
                            >
                                <Bi en="Diff Off" zh="关闭对比" />
                            </button>
                        )}
                    </div>
                )}

                {comparison !== null && (
                    <div class="border border-dashed border-border rounded p-2.5 space-y-1.5 text-[11px]">
                        <div class="flex flex-wrap items-center justify-between gap-1 font-mono tabular-nums text-text-muted">
                            <span>
                                <Bi
                                    en={`Baseline ${comparison.slot}: ${comparison.baselineLabel}`}
                                    zh={`基线 ${comparison.slot}: ${comparison.baselineLabel}`}
                                />
                            </span>
                            <span>
                                <Bi
                                    en={`${changedInputs.length} input(s), ${changedOutputs.length} output(s) shifted`}
                                    zh={`${changedInputs.length} 项输入、${changedOutputs.length} 项输出变化`}
                                />
                            </span>
                        </div>

                        {changedOutputs.length > 0 ? (
                            <div class="max-h-40 overflow-y-auto overflow-x-auto">
                                <table class="w-full text-left font-mono tabular-nums text-[11px] border-collapse">
                                    <thead>
                                        <tr class="border-b border-border text-text-muted">
                                            <th class="py-1 pr-2">
                                                <Bi en="Qty" zh="参量" />
                                            </th>
                                            <th class="py-1 pr-2">
                                                <Bi en="Base (SI)" zh="基线 (SI)" />
                                            </th>
                                            <th class="py-1 pr-2">
                                                <Bi en="Live (SI)" zh="当前 (SI)" />
                                            </th>
                                            <th class="py-1">
                                                <Bi en="Delta" zh="相对偏移" />
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {changedOutputs.map(([k, d]) => (
                                            <tr key={k} class="border-b border-border">
                                                <td class="py-1 pr-2 font-semibold text-foreground">
                                                    {k}
                                                </td>
                                                <td class="py-1 pr-2 text-text-muted">
                                                    {d.baselineValue !== null
                                                        ? formatCompactNumber(d.baselineValue)
                                                        : 'N/A'}
                                                </td>
                                                <td class="py-1 pr-2 text-foreground">
                                                    {d.currentValue !== null
                                                        ? formatCompactNumber(d.currentValue)
                                                        : 'N/A'}
                                                </td>
                                                <td class="py-1 text-accent font-semibold">
                                                    {formatDeltaPillText(d) ?? 'N/A'}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <div class="text-text-muted">
                                <Bi
                                    en="No derived quantity differences relative to pinned baseline."
                                    zh="当前派生量与所选基线完全一致（零偏移）。"
                                />
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* 3. Multi-Format Reproducibility & Script Exports */}
            <div class="border-t border-border pt-3 space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <h4 class="text-xs font-semibold text-text-muted m-0">
                        <Bi en="Reproducibility & Script Exports" zh="脚本与可复现数据导出" />
                    </h4>
                    <span class={getMonoBadgeClass(mx3Gate.ready ? 'ok' : 'fail')}>
                        .mx3: {mx3Gate.ready ? 'READY' : 'GATED'}
                    </span>
                </div>

                {!mx3Gate.ready && mx3Gate.prompt && (
                    <div class="text-[11px] text-text-muted">
                        <Bi text={mx3Gate.prompt} />
                    </div>
                )}

                <div class="flex flex-wrap items-center gap-1.5">
                    <button
                        type="button"
                        disabled={!mx3Gate.ready || mx3Busy}
                        onClick={handleDownloadMx3}
                        class="bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold disabled:bg-background disabled:text-text-muted disabled:border-border disabled:border-dotted disabled:cursor-not-allowed"
                    >
                        <Bi en="Export .mx3" zh="导出 .mx3 脚本" />
                    </button>

                    <button
                        type="button"
                        disabled={!mx3Gate.ready || mx3Busy}
                        onClick={handlePreviewMx3}
                        class="border border-border rounded bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-accent hover:text-accent disabled:text-text-muted disabled:border-dotted disabled:cursor-not-allowed"
                    >
                        {mx3Preview !== null ? (
                            <Bi en="Hide .mx3" zh="收起 .mx3" />
                        ) : (
                            <Bi en="Preview .mx3" zh="预览 .mx3" />
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={handleDownloadMarkdown}
                        class="border border-border rounded bg-background px-2 py-1 text-xs font-mono text-foreground hover:border-accent hover:text-accent"
                    >
                        .md
                    </button>

                    <button
                        type="button"
                        onClick={handleDownloadLatex}
                        class="border border-border rounded bg-background px-2 py-1 text-xs font-mono text-foreground hover:border-accent hover:text-accent"
                    >
                        LaTeX .tex
                    </button>

                    <button
                        type="button"
                        onClick={handleDownloadJson}
                        class="border border-border rounded bg-background px-2 py-1 text-xs font-mono text-foreground hover:border-accent hover:text-accent"
                    >
                        .json
                    </button>
                </div>

                {mx3Preview !== null && (
                    <div class="border border-border rounded bg-background p-2.5 space-y-1.5">
                        <div class="flex items-center justify-between gap-2">
                            <span class="text-[11px] font-mono tabular-nums font-semibold text-text-muted">
                                MuMax3 Script (Dind = {formatCompactNumber(mx3Preview.effectiveDind)} J/m^2)
                            </span>
                            <button
                                type="button"
                                onClick={() => {
                                    void copyTextSafe(mx3Preview.script).then((ok) => {
                                        if (ok) {
                                            setCopiedMx3(true);
                                            setTimeout(() => setCopiedMx3(false), 1400);
                                        }
                                    });
                                }}
                                class="border border-border rounded px-2 py-0.5 text-[11px] font-mono text-foreground hover:border-accent hover:text-accent"
                            >
                                {copiedMx3 ? (
                                    <Bi en="Copied" zh="已复制" />
                                ) : (
                                    <Bi en="Copy .mx3" zh="复制代码" />
                                )}
                            </button>
                        </div>
                        <pre class="m-0 p-2 border border-border rounded bg-background text-[11px] font-mono overflow-x-auto max-h-56 overflow-y-auto">
                            <code>{mx3Preview.script}</code>
                        </pre>
                        {mx3Preview.warnings.length > 0 && (
                            <ul class="m-0 pl-4 text-[11px] text-text-muted space-y-0.5">
                                {mx3Preview.warnings.map((w, i) => (
                                    <li key={i} class="m-0">
                                        {w}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
