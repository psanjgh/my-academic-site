import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
    Bi,
    CALCULATOR_FIELD_SPECS,
    DESIGN_CONTRACT,
    downloadBlobSafe,
    formatJsonExport,
    formatLatexExport,
    formatMarkdownExport,
    localeSignal,
    serializePublicationSvg,
    themeSignal,
    type CalculatorExportBundleInput,
    type CalculatorFieldKey,
    type CalculatorStore,
    type CalculatorThemeMode,
    type ExportMx3ScriptResult,
    type QuantityDeltaResult,
    type SnapshotSlotId,
    type SvgPlotDocument,
} from '../../../utils/calculator/index.ts';
import {
    AssumptionGatePanel,
    NotebookCell,
    copyTextSafe,
    formatScalarValue,
    type NotebookDisclosureMode,
} from './NotebookPrimitives.tsx';

const COMPARISON_OUTPUT_KEYS: ReadonlyArray<{
    readonly key: string;
    readonly label: string;
    readonly unit: string;
}> = [
    { key: 'K_eff', label: 'K_eff', unit: 'J/m^3' },
    { key: 'Q', label: 'Q', unit: '' },
    { key: 'l_ex', label: 'l_ex', unit: 'm' },
    { key: 'Delta_eff', label: 'Delta_eff', unit: 'm' },
    { key: 'delta_DW', label: 'delta_DW', unit: 'm' },
    { key: 'sigma_DW', label: 'sigma_DW', unit: 'J/m^2' },
    { key: 'D_c', label: 'D_c', unit: 'J/m^2' },
    { key: 'kappa', label: 'kappa', unit: '' },
    { key: 'L_D', label: 'L_D', unit: 'm' },
    { key: 'B_Keff', label: 'B_Keff', unit: 'T' },
    { key: 'B_sw', label: 'B_sw', unit: 'T' },
    { key: 'lateralResolutionRatio', label: 'max(dx,dy)/l_min', unit: '' },
    { key: 'dtheta_max_deg', label: 'dtheta_max', unit: 'deg' },
    { key: 'vramEstimateMB', label: 'VRAM', unit: 'MB' },
];

function formatDeltaSummary(d: QuantityDeltaResult): string {
    if (!d.comparable || d.absDelta === null) {
        return 'N/A';
    }
    if (d.absDelta === 0) {
        return '0 (0%)';
    }
    const sign = d.absDelta > 0 ? '+' : '';
    const absStr = `${sign}${formatScalarValue(d.absDelta, 4)}`;
    if (d.zeroBaselineNonZeroDelta) {
        return `${absStr} [from 0]`;
    }
    if (d.percentDelta !== null) {
        const pctSign = d.percentDelta > 0 ? '+' : '';
        return `${absStr} (${pctSign}${d.percentDelta.toFixed(2)}%)`;
    }
    return absStr;
}

export function Section6ReproducibilityBody(props: {
    readonly store: CalculatorStore;
    readonly disclosureMode: NotebookDisclosureMode;
}): JSX.Element {
    const { store, disclosureMode } = props;
    const locale = localeSignal.value;
    const isAdvMode = disclosureMode === 'advanced';

    // A/B Snapshot labels
    const [labelA, setLabelA] = useState('');
    const [labelB, setLabelB] = useState('');
    const [showUnchangedInputs, setShowUnchangedInputs] = useState(false);

    // Permalink status & raw query disclosure
    const [permalinkMsg, setPermalinkMsg] = useState<string | null>(null);
    const [showRawPermalink, setShowRawPermalink] = useState<boolean>(isAdvMode);

    useEffect(() => {
        setShowRawPermalink(isAdvMode);
    }, [isAdvMode]);

    // Multi-format export preview
    const [previewKind, setPreviewKind] = useState<'mx3' | 'md' | 'latex' | 'json' | null>(null);
    const [previewContent, setPreviewContent] = useState<string>('');
    const [mx3ExportMeta, setMx3ExportMeta] = useState<ExportMx3ScriptResult | null>(null);
    const [copiedExport, setCopiedExport] = useState(false);
    const [svgPaletteChoice, setSvgPaletteChoice] = useState<'auto' | CalculatorThemeMode>('auto');

    // Escape key dismissal for Live Export Preview Drawer
    useEffect(() => {
        if (previewKind === null) return;
        const handleKeyDown = (ev: KeyboardEvent): void => {
            if (ev.key === 'Escape') {
                ev.preventDefault();
                setPreviewKind(null);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [previewKind]);

    const slotA = store.snapshots.slotA.value;
    const slotB = store.snapshots.slotB.value;
    const activeSlot = store.snapshots.activeComparisonSlot.value;
    const comparison = store.activeSnapshotComparison.value;

    const buildBundleInput = (): CalculatorExportBundleInput => {
        const fieldsMap: Partial<Record<CalculatorFieldKey, number | null>> = {};
        for (const k of Object.keys(CALCULATOR_FIELD_SPECS) as CalculatorFieldKey[]) {
            fieldsMap[k] = store.fields[k].siValue.value;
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
            assumed.push('alpha=0');
        }
        if (store.confirmedFallbackGamma.value !== null) {
            assumed.push(`gamma=${store.confirmedFallbackGamma.value}`);
        }

        const singleId = store.singleSourcePresetId.value;
        const cite =
            singleId !== null
                ? (store.lastLoadedPreset.value?.citation.shortCitation ?? null)
                : null;

        return {
            title: 'Micromagnetic & MuMax3 Lab Notebook Record',
            generatedAtISO: new Date().toISOString(),
            presetId: singleId,
            presetCitation: cite,
            dmiConvention: store.dmiSignConvention.value,
            assumedDefaults: assumed,
            fields: fieldsMap,
            statics: store.coreStatics.value,
            meshHealth: store.meshHealth.value,
            skyrmionResult: store.skyrmionWorker.result.value,
        };
    };

    const handlePreviewOrDownloadMx3 = async (download: boolean): Promise<void> => {
        const res = await store.exportMx3ScriptAsync();
        setMx3ExportMeta(res);
        if (!res) {
            setPreviewKind('mx3');
            setPreviewContent('');
            return;
        }
        setPreviewKind('mx3');
        setPreviewContent(res.script);
        if (download) {
            const slug = store.singleSourcePresetId.value ?? 'micromag_notebook';
            downloadBlobSafe({
                content: res.script,
                filename: `${slug}.mx3`,
                mimeType: 'text/plain;charset=utf-8',
            });
        }
    };

    const handleExportTextFormat = (
        kind: 'md' | 'latex' | 'json',
        download: boolean,
    ): void => {
        const bundle = buildBundleInput();
        const slug = store.singleSourcePresetId.value ?? 'micromag_notebook';
        let content = '';
        let ext = '.txt';
        let mime = 'text/plain;charset=utf-8';

        if (kind === 'md') {
            content = formatMarkdownExport(bundle);
            ext = '.md';
            mime = 'text/markdown;charset=utf-8';
        } else if (kind === 'latex') {
            content = formatLatexExport(bundle);
            ext = '.tex';
        } else {
            content = formatJsonExport(bundle);
            ext = '.json';
            mime = 'application/json;charset=utf-8';
        }

        setPreviewKind(kind);
        setPreviewContent(content);
        if (download) {
            downloadBlobSafe({
                content,
                filename: `${slug}${ext}`,
                mimeType: mime,
            });
        }
    };

    const handleExportPlotSvg = (plot: SvgPlotDocument, nameSlug: string): void => {
        const resolvedTheme: CalculatorThemeMode =
            svgPaletteChoice === 'auto' ? themeSignal.value : svgPaletteChoice;
        const xml = serializePublicationSvg(plot, {
            theme: resolvedTheme,
            includeBackgroundRect: true,
        });
        downloadBlobSafe({
            content: xml,
            filename: `${nameSlug}_${resolvedTheme}.svg`,
            mimeType: 'image/svg+xml;charset=utf-8',
        });
    };

    const handleSyncPermalink = (): void => {
        const synced = store.syncPermalinkToHistory();
        if (synced !== null) {
            setPermalinkMsg(
                locale === 'zh-CN'
                    ? '已将当前完整参数状态同步写入浏览器地址栏 URL。'
                    : 'Synced current notebook state to browser address bar URL.',
            );
        }
    };

    const handleCopyFullPermalink = (): void => {
        const query =
            typeof window !== 'undefined'
                ? store.encodePermalink(window.location.search)
                : store.encodePermalink();
        const fullUrl =
            typeof window !== 'undefined'
                ? `${window.location.origin}${window.location.pathname}${query}`
                : query;
        void copyTextSafe(fullUrl).then((ok) => {
            setPermalinkMsg(
                ok
                    ? locale === 'zh-CN'
                        ? '已复制完整可复现分享链接至剪贴板。'
                        : 'Copied full shareable permalink URL to clipboard.'
                    : query,
            );
        });
    };

    const mx3Ready = store.promotionReadiness.mx3Codegen.value.ready;
    const committedPlots = store.committedPlots.value;
    const skyEnergyPlot = store.skyrmionEnergyPlot.value;
    const skyRadialPlot = store.skyrmionRadialPlot.value;

    return (
        <>
            {/* Cell 6.1: A/B Baseline Snapshot Pinning & Live Delta Matrix */}
            <NotebookCell
                cellTag="In/Out 6.1"
                titleEn="A/B Reference Baseline Snapshots & Live Relative Delta Comparison"
                titleZh="A/B 参考基线快照固定与实时相对偏差对比矩阵"
                headerExtra={
                    (slotA !== null || slotB !== null) && (
                        <button
                            type="button"
                            onClick={() => store.snapshots.clearAll()}
                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                        >
                            <Bi en="Clear All Snapshots" zh="清空全部快照" />
                        </button>
                    )
                }
            >
                <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {(
                        [
                            {
                                id: 'A' as SnapshotSlotId,
                                snap: slotA,
                                labelDraft: labelA,
                                setLabelDraft: setLabelA,
                            },
                            {
                                id: 'B' as SnapshotSlotId,
                                snap: slotB,
                                labelDraft: labelB,
                                setLabelDraft: setLabelB,
                            },
                        ] as const
                    ).map((slotItem) => {
                        const isComparing = activeSlot === slotItem.id && slotItem.snap !== null;
                        return (
                            <div
                                key={slotItem.id}
                                class={`rounded p-2.5 bg-background space-y-2 min-w-0 ${
                                    isComparing
                                        ? 'border-2 border-accent'
                                        : 'border border-border'
                                }`}
                            >
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    <div class="flex items-center gap-1.5 min-w-0">
                                        <span class="font-mono text-xs font-bold px-2 py-0.5 border border-border rounded shrink-0">
                                            <Bi
                                                en={`Slot ${slotItem.id}`}
                                                zh={`槽位 ${slotItem.id}`}
                                            />
                                        </span>
                                        {slotItem.snap ? (
                                            <strong class="text-xs break-words">
                                                {slotItem.snap.label}
                                            </strong>
                                        ) : (
                                            <span class="text-xs text-text-muted">
                                                <Bi en="Empty slot" zh="空槽位" />
                                            </span>
                                        )}
                                    </div>
                                    {slotItem.snap && (
                                        <span class="font-mono tabular-nums text-[11px] text-text-muted">
                                            {slotItem.snap.pinnedAtISO.slice(0, 19).replace('T', ' ')}
                                        </span>
                                    )}
                                </div>

                                <div class="flex items-center gap-1.5 flex-wrap">
                                    <input
                                        type="text"
                                        value={slotItem.labelDraft}
                                        onInput={(e) =>
                                            slotItem.setLabelDraft(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        placeholder={
                                            locale === 'zh-CN'
                                                ? `可选快照标签 ${slotItem.id}...`
                                                : `Optional label for ${slotItem.id}...`
                                        }
                                        class="w-0 min-w-[7rem] flex-1 font-mono text-xs px-2 py-1 border border-border rounded bg-background text-foreground"
                                    />
                                    <button
                                        type="button"
                                        onClick={() =>
                                            store.pinCurrentSnapshot(
                                                slotItem.id,
                                                slotItem.labelDraft.trim() || undefined,
                                            )
                                        }
                                        class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer shrink-0`}
                                    >
                                        <Bi
                                            en={`Pin to ${slotItem.id}`}
                                            zh={`固定至 ${slotItem.id}`}
                                        />
                                    </button>
                                </div>

                                {slotItem.snap && (
                                    <div class="flex items-center gap-1.5 flex-wrap pt-1">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                store.snapshots.selectComparisonSlot(
                                                    isComparing ? null : slotItem.id,
                                                )
                                            }
                                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                                        >
                                            {isComparing ? (
                                                <Bi en="Hide Comparison" zh="收起差分对比" />
                                            ) : (
                                                <Bi
                                                    en={`Compare Live vs ${slotItem.id}`}
                                                    zh={`对比当前状态与 ${slotItem.id}`}
                                                />
                                            )}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => store.snapshots.clearSlot(slotItem.id)}
                                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                                        >
                                            <Bi en="Clear" zh="清除" />
                                        </button>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>

                {comparison && (
                    <div class="space-y-2.5 pt-2 border-t border-border min-w-0">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <div class="text-xs font-bold break-words">
                                <Bi
                                    en={`Live Notebook vs. Baseline ${comparison.slot} (${comparison.baselineLabel})`}
                                    zh={`当前计算单 vs. 基线 ${comparison.slot} (${comparison.baselineLabel})`}
                                />
                            </div>
                            <label class="text-xs inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={showUnchangedInputs}
                                    onChange={(e) =>
                                        setShowUnchangedInputs(
                                            (e.currentTarget as HTMLInputElement).checked,
                                        )
                                    }
                                />
                                <Bi en="Show unchanged inputs" zh="显示未变更输入项" />
                            </label>
                        </div>

                        {/* Input Deltas */}
                        <div class="overflow-x-auto max-w-full border border-border rounded">
                            <table class="w-full text-left border-collapse text-xs font-mono tabular-nums">
                                <thead>
                                    <tr class="border-b border-border text-text-muted">
                                        <th class="p-2">
                                            <Bi en="Input Field (SI)" zh="输入参数 (SI)" />
                                        </th>
                                        <th class="p-2">
                                            <Bi
                                                en={`Baseline ${comparison.slot}`}
                                                zh={`基线 ${comparison.slot}`}
                                            />
                                        </th>
                                        <th class="p-2">
                                            <Bi en="Current Live" zh="当前实时值" />
                                        </th>
                                        <th class="p-2">
                                            <Bi en="Delta (Rel %)" zh="绝对/相对偏差" />
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {Object.entries(comparison.inputDeltas)
                                        .filter(([, d]) =>
                                            showUnchangedInputs
                                                ? true
                                                : d.direction !== 'unchanged' &&
                                                  (d.baselineValue !== null ||
                                                      d.currentValue !== null),
                                        )
                                        .map(([k, d]) => {
                                            const spec =
                                                CALCULATOR_FIELD_SPECS[k as CalculatorFieldKey];
                                            return (
                                                <tr
                                                    key={k}
                                                    class="border-b border-border last:border-b-0"
                                                >
                                                    <td class="p-2 font-bold">
                                                        {spec?.symbolAscii ?? k}{' '}
                                                        {spec?.siUnit ? `[${spec.siUnit}]` : ''}
                                                    </td>
                                                    <td class="p-2">
                                                        {formatScalarValue(d.baselineValue, 5)}
                                                    </td>
                                                    <td class="p-2">
                                                        {formatScalarValue(d.currentValue, 5)}
                                                    </td>
                                                    <td class="p-2 font-semibold">
                                                        [{d.direction.toUpperCase()}]{' '}
                                                        {formatDeltaSummary(d)}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                </tbody>
                            </table>
                        </div>

                        {/* Output Deltas */}
                        <div class="overflow-x-auto max-w-full border border-border rounded">
                            <table class="w-full text-left border-collapse text-xs font-mono tabular-nums">
                                <thead>
                                    <tr class="border-b border-border text-text-muted">
                                        <th class="p-2">
                                            <Bi en="Derived Output (SI)" zh="推导特征量 (SI)" />
                                        </th>
                                        <th class="p-2">
                                            <Bi
                                                en={`Baseline ${comparison.slot}`}
                                                zh={`基线 ${comparison.slot}`}
                                            />
                                        </th>
                                        <th class="p-2">
                                            <Bi en="Current Live" zh="当前实时值" />
                                        </th>
                                        <th class="p-2">
                                            <Bi en="Delta (Rel %)" zh="绝对/相对偏差" />
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {COMPARISON_OUTPUT_KEYS.map((row) => {
                                        const d = comparison.outputDeltas[row.key];
                                        if (!d) return null;
                                        return (
                                            <tr
                                                key={row.key}
                                                class="border-b border-border last:border-b-0"
                                            >
                                                <td class="p-2 font-bold">
                                                    {row.label} {row.unit ? `[${row.unit}]` : ''}
                                                </td>
                                                <td class="p-2">
                                                    {formatScalarValue(d.baselineValue, 5)}
                                                </td>
                                                <td class="p-2">
                                                    {formatScalarValue(d.currentValue, 5)}
                                                </td>
                                                <td class="p-2 font-semibold">
                                                    [{d.direction.toUpperCase()}]{' '}
                                                    {formatDeltaSummary(d)}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
            </NotebookCell>

            {/* Cell 6.2: Shareable URL Permalink */}
            <NotebookCell
                cellTag="In/Out 6.2"
                titleEn="Deterministic Schema-Versioned Shareable URL Permalink"
                titleZh="确定性版本化 URL 状态永久分享链接"
                headerExtra={
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <button
                            type="button"
                            onClick={() => setShowRawPermalink((v) => !v)}
                            class="font-mono text-xs px-2 py-1 border border-border rounded bg-background text-text-muted hover:border-accent hover:text-accent cursor-pointer"
                        >
                            {showRawPermalink ? (
                                <Bi en="Hide Query [-]" zh="收起参数串 [-]" />
                            ) : (
                                <Bi en="Inspect Query [+]" zh="查看参数串 [+]" />
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={handleSyncPermalink}
                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                        >
                            <Bi en="Sync to Browser URL" zh="同步写入地址栏" />
                        </button>
                        <button
                            type="button"
                            onClick={handleCopyFullPermalink}
                            class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer`}
                        >
                            <Bi en="Copy Shareable Permalink" zh="复制永久分享链接" />
                        </button>
                    </div>
                }
            >
                <div class="text-xs text-text-muted">
                    <Bi
                        en="Encodes active SI values, unit mode, DMI convention, and explicit assumption confirmations into a self-contained query string."
                        zh="将当前全部 SI 物理常数、单位制、DMI 符号约定及零假设确认状态编码为可复现分享链接。"
                    />
                </div>
                {showRawPermalink && (
                    <div class="font-mono text-xs border border-border rounded p-2.5 overflow-x-auto max-w-full whitespace-nowrap bg-background text-text-muted">
                        {store.encodePermalink()}
                    </div>
                )}
                {permalinkMsg && (
                    <div class="text-xs font-mono text-accent break-words">{permalinkMsg}</div>
                )}
            </NotebookCell>

            {/* Cell 6.3: Multi-Format Publication & Simulation Exports */}
            <NotebookCell
                cellTag="Out 6.3"
                titleEn="Publication & Simulation Artifact Exporters (.mx3, LaTeX booktabs, Markdown, JSON, .svg)"
                titleZh="仿真与学术出版多格式导出器（.mx3 脚本、LaTeX 三线表、Markdown、JSON、矢量 .svg）"
            >
                <AssumptionGatePanel store={store} target="mx3-codegen" />

                <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {/* Text / Script Formats */}
                    <div class="border border-border rounded p-2.5 space-y-2 min-w-0">
                        <div class="text-xs font-bold">
                            <Bi
                                en="1. Simulation Script & Manuscript Tables"
                                zh="1. MuMax3 仿真脚本与论文数据表"
                            />
                        </div>
                        <div class="flex flex-wrap gap-1.5">
                            <button
                                type="button"
                                disabled={!mx3Ready}
                                onClick={() => void handlePreviewOrDownloadMx3(true)}
                                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer disabled:opacity-40`}
                            >
                                <Bi en="Download .mx3" zh="下载 .mx3 脚本" />
                            </button>
                            <button
                                type="button"
                                disabled={!mx3Ready}
                                onClick={() => void handlePreviewOrDownloadMx3(false)}
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer disabled:opacity-40`}
                            >
                                <Bi en="Preview .mx3" zh="预览 .mx3" />
                            </button>
                            <button
                                type="button"
                                onClick={() => handleExportTextFormat('latex', true)}
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                            >
                                <Bi en="LaTeX (.tex)" zh="LaTeX 三线表" />
                            </button>
                            <button
                                type="button"
                                onClick={() => handleExportTextFormat('md', true)}
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                            >
                                <Bi en="Markdown (.md)" zh="Markdown" />
                            </button>
                            <button
                                type="button"
                                onClick={() => handleExportTextFormat('json', true)}
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                            >
                                <Bi en="JSON (.json)" zh="JSON 档案" />
                            </button>
                        </div>
                        <div class="flex flex-wrap gap-2 text-[11px] font-mono">
                            <button
                                type="button"
                                onClick={() => handleExportTextFormat('latex', false)}
                                class="underline hover:text-accent cursor-pointer bg-transparent border-0 p-0 text-text-muted"
                            >
                                <Bi en="[Preview LaTeX]" zh="[预览 LaTeX]" />
                            </button>
                            <button
                                type="button"
                                onClick={() => handleExportTextFormat('md', false)}
                                class="underline hover:text-accent cursor-pointer bg-transparent border-0 p-0 text-text-muted"
                            >
                                <Bi en="[Preview Markdown]" zh="[预览 Markdown]" />
                            </button>
                            <button
                                type="button"
                                onClick={() => handleExportTextFormat('json', false)}
                                class="underline hover:text-accent cursor-pointer bg-transparent border-0 p-0 text-text-muted"
                            >
                                <Bi en="[Preview JSON]" zh="[预览 JSON]" />
                            </button>
                        </div>
                    </div>

                    {/* Vector .svg Plot Exports */}
                    <div class="border border-border rounded p-2.5 space-y-2 min-w-0">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <span class="text-xs font-bold">
                                <Bi
                                    en="2. Standalone Publication Vector Plots (.svg)"
                                    zh="2. 独立出版级矢量插图 (.svg)"
                                />
                            </span>
                            <select
                                aria-label={
                                    locale === 'zh-CN' ? 'SVG 导出配色方案' : 'SVG export palette'
                                }
                                value={svgPaletteChoice}
                                onChange={(e) =>
                                    setSvgPaletteChoice(
                                        (e.currentTarget as HTMLSelectElement).value as
                                            | 'auto'
                                            | CalculatorThemeMode,
                                    )
                                }
                                class="font-mono text-xs px-2 py-0.5 border border-border rounded bg-background text-foreground max-w-full min-w-0"
                            >
                                <option value="auto">
                                    {locale === 'zh-CN' ? '跟随当前主题' : 'Match Active Theme'}
                                </option>
                                <option value="light">
                                    {locale === 'zh-CN' ? '论文浅色配色' : 'Publication Light Hex'}
                                </option>
                                <option value="dark">
                                    {locale === 'zh-CN' ? '深色演示配色' : 'Publication Dark Hex'}
                                </option>
                            </select>
                        </div>

                        <div class="flex flex-wrap gap-1.5">
                            {committedPlots ? (
                                <>
                                    <button
                                        type="button"
                                        disabled={!committedPlots.domainWall.valid}
                                        onClick={() =>
                                            handleExportPlotSvg(
                                                committedPlots.domainWall,
                                                'domain_wall_profile',
                                            )
                                        }
                                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer disabled:opacity-40`}
                                    >
                                        Domain Wall .svg
                                    </button>
                                    <button
                                        type="button"
                                        disabled={!committedPlots.kittelFmr.valid}
                                        onClick={() =>
                                            handleExportPlotSvg(
                                                committedPlots.kittelFmr,
                                                'kittel_fmr_dispersion',
                                            )
                                        }
                                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer disabled:opacity-40`}
                                    >
                                        Kittel FMR .svg
                                    </button>
                                    <button
                                        type="button"
                                        disabled={!committedPlots.stonerWohlfarth.valid}
                                        onClick={() =>
                                            handleExportPlotSvg(
                                                committedPlots.stonerWohlfarth,
                                                'stoner_wohlfarth',
                                            )
                                        }
                                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer disabled:opacity-40`}
                                    >
                                        Stoner-Wohlfarth .svg
                                    </button>
                                    <button
                                        type="button"
                                        disabled={!committedPlots.callenCallen.valid}
                                        onClick={() =>
                                            handleExportPlotSvg(
                                                committedPlots.callenCallen,
                                                'callen_callen_scaling',
                                            )
                                        }
                                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer disabled:opacity-40`}
                                    >
                                        Callen-Callen .svg
                                    </button>
                                </>
                            ) : (
                                <span class="text-xs text-text-muted">
                                    <Bi
                                        en="Run Section 05.1 1D Plots first to enable 1D .svg exports."
                                        zh="请先在第 05.1 节生成一维解析图组以启用 .svg 导出。"
                                    />
                                </span>
                            )}

                            {skyEnergyPlot.valid && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        handleExportPlotSvg(skyEnergyPlot, 'skyrmion_energy_ER')
                                    }
                                    class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                                >
                                    Skyrmion E(R) .svg
                                </button>
                            )}
                            {skyRadialPlot.valid && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        handleExportPlotSvg(skyRadialPlot, 'skyrmion_radial_mz')
                                    }
                                    class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                                >
                                    Skyrmion m(r) .svg
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                {/* Live Export Preview Drawer (Esc dismisses) */}
                {previewKind !== null && previewContent.length > 0 && (
                    <div class="border border-border rounded p-2.5 bg-background space-y-2 min-w-0">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <span class="font-mono text-xs font-bold uppercase">
                                <Bi en={`Preview: ${previewKind}`} zh={`预览: ${previewKind}`} />
                            </span>
                            <div class="flex items-center gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => {
                                        void copyTextSafe(previewContent).then((ok) => {
                                            if (ok) {
                                                setCopiedExport(true);
                                                setTimeout(() => setCopiedExport(false), 1200);
                                            }
                                        });
                                    }}
                                    class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                                >
                                    {copiedExport ? (
                                        <Bi en="Copied" zh="已复制" />
                                    ) : (
                                        <Bi en="Copy Text" zh="复制全文" />
                                    )}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPreviewKind(null)}
                                    class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                                >
                                    <Bi en="Close [Esc]" zh="关闭 [Esc]" />
                                </button>
                            </div>
                        </div>
                        {previewKind === 'mx3' &&
                            mx3ExportMeta &&
                            mx3ExportMeta.warnings.length > 0 && (
                                <div class="border border-dashed border-foreground rounded p-2 text-xs font-mono space-y-1">
                                    {mx3ExportMeta.warnings.map((w, idx) => (
                                        <div key={idx} class="break-words">
                                            [CODEGEN NOTE] {w}
                                        </div>
                                    ))}
                                </div>
                            )}
                        <pre class="font-mono text-xs border border-border rounded p-2.5 overflow-x-auto max-w-full max-h-72 m-0">
                            <code>{previewContent}</code>
                        </pre>
                    </div>
                )}
            </NotebookCell>
        </>
    );
}
