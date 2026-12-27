import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
    Bi,
    CALCULATOR_FIELD_SPECS,
    downloadBlobSafe,
    formatJsonExport,
    formatLatexExport,
    formatMarkdownExport,
    serializePublicationSvg,
    themeSignal,
    type CalculatorExportBundleInput,
    type CalculatorFieldKey,
    type CalculatorStore,
    type CalculatorThemeMode,
    type ExportMx3ScriptResult,
    type MaterialsExplorerCatalogSnapshot,
    type SvgPlotDocument,
} from '../../../utils/calculator/index.ts';
import { MaterialsCatalogBrowser } from './MaterialsExplorerModal.tsx';
import {
    ConsoleBadge,
    CopyTextButton,
    ProvenanceOverlayBanner,
    ZeroAssumptionGateBanner,
} from './consoleShared.tsx';

export interface BankMaterialsExportsProps {
    readonly store: CalculatorStore;
    readonly catalog: MaterialsExplorerCatalogSnapshot | null;
    readonly catalogLoading: boolean;
    readonly catalogError: string | null;
    readonly onRequestLoadCatalog: () => void;
    readonly committedAstroidPlot: SvgPlotDocument | null;
}

export function BankMaterialsExports(props: BankMaterialsExportsProps): JSX.Element {
    const { store, catalog, catalogLoading, catalogError, onRequestLoadCatalog } = props;

    // 5B. Exports state
    const [mx3Preview, setMx3Preview] = useState<ExportMx3ScriptResult | null>(null);
    const [mx3Busy, setMx3Busy] = useState(false);
    const [svgExportTheme, setSvgExportTheme] = useState<CalculatorThemeMode>(
        () => themeSignal.value,
    );
    const [exportPreviewText, setExportPreviewText] = useState<string | null>(null);
    const [exportPreviewTitle, setExportPreviewTitle] = useState<string>('');

    useEffect(() => {
        if (exportPreviewText === null || typeof window === 'undefined') return;
        const onKeyDown = (ev: KeyboardEvent): void => {
            if (ev.key === 'Escape') {
                setExportPreviewText(null);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
        };
    }, [exportPreviewText]);

    const buildCurrentExportBundle = (): CalculatorExportBundleInput => {
        const fieldsMap: Partial<Record<CalculatorFieldKey, number | null>> = {};
        for (const k of Object.keys(CALCULATOR_FIELD_SPECS) as CalculatorFieldKey[]) {
            fieldsMap[k] = store.fields[k].siValue.value;
        }
        const assumed: string[] = [];
        if (store.confirmedZeroDmi.value) assumed.push('D=0');
        if (store.confirmedZeroAlpha.value) assumed.push('alpha=0');
        if (store.confirmedFallbackGamma.value !== null) {
            assumed.push(`gamma=${store.confirmedFallbackGamma.value}`);
        }
        const presetId = store.singleSourcePresetId.value;
        const presetCitation =
            presetId !== null
                ? (store.lastLoadedPreset.value?.citation.shortCitation ?? null)
                : null;

        return {
            title: 'Micromagnetic & MuMax3 Console Register Export',
            generatedAtISO: new Date().toISOString(),
            presetId,
            presetCitation,
            dmiConvention: store.dmiSignConvention.value,
            assumedDefaults: assumed,
            fields: fieldsMap,
            statics: store.coreStatics.value,
            meshHealth: store.meshHealth.value,
            skyrmionResult: store.skyrmionWorker.result.value,
        };
    };

    const handlePreviewMx3 = async (): Promise<ExportMx3ScriptResult | null> => {
        setMx3Busy(true);
        try {
            const res = await store.exportMx3ScriptAsync();
            setMx3Preview(res);
            if (res && res.valid) {
                setExportPreviewTitle('MuMax3 (.mx3) Script Preview');
                setExportPreviewText(res.script);
            }
            return res;
        } finally {
            setMx3Busy(false);
        }
    };

    const handleDownloadMx3 = async (): Promise<void> => {
        const res = await handlePreviewMx3();
        if (res && res.valid) {
            downloadBlobSafe({
                content: res.script,
                filename: 'micromag_simulation.mx3',
                mimeType: 'text/plain;charset=utf-8',
            });
        }
    };

    const handleDownloadMarkdown = (): void => {
        const md = formatMarkdownExport(buildCurrentExportBundle());
        setExportPreviewTitle('Markdown (.md) Summary Preview');
        setExportPreviewText(md);
        downloadBlobSafe({
            content: md,
            filename: 'micromag_summary.md',
            mimeType: 'text/markdown;charset=utf-8',
        });
    };

    const handleDownloadLatex = (): void => {
        const tex = formatLatexExport(buildCurrentExportBundle());
        setExportPreviewTitle('LaTeX booktabs (.tex) Table Preview');
        setExportPreviewText(tex);
        downloadBlobSafe({
            content: tex,
            filename: 'micromag_table.tex',
            mimeType: 'application/x-tex;charset=utf-8',
        });
    };

    const handleDownloadJson = (): void => {
        const json = formatJsonExport(buildCurrentExportBundle());
        setExportPreviewTitle('Reproducibility Artifact (.json) Preview');
        setExportPreviewText(json);
        downloadBlobSafe({
            content: json,
            filename: 'micromag_artifact.json',
            mimeType: 'application/json;charset=utf-8',
        });
    };

    const committedPlots = store.committedPlots.value;
    const skEPlot = store.skyrmionEnergyPlot.value;
    const skRPlot = store.skyrmionRadialPlot.value;

    return (
        <div
            id="v5-panel-materials-exports"
            role="tabpanel"
            aria-labelledby="v5-tab-materials-exports"
            class="space-y-3 min-w-0"
        >
            <ZeroAssumptionGateBanner store={store} />
            <ProvenanceOverlayBanner store={store} />

            {/* ==============================================================
                SECTION 5A: Lazy-Loaded Materials Explorer (12 Featured / 33 Full)
               ============================================================== */}
            <section class="border border-border rounded bg-background divide-y divide-border overflow-hidden">
                <div class="px-2.5 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap">
                    <span class="font-mono text-xs font-bold uppercase text-foreground">
                        <Bi
                            en="CAT_5A // Citation-Backed Materials Explorer (12 Featured / 33 Total)"
                            zh="CAT_5A // 文献溯源材料预设库 (12 精选代表项 / 33 完整单源项)"
                        />
                    </span>
                </div>

                <MaterialsCatalogBrowser
                    store={store}
                    catalog={catalog}
                    catalogLoading={catalogLoading}
                    catalogError={catalogError}
                    onRequestLoadCatalog={onRequestLoadCatalog}
                />
            </section>

            {/* ==============================================================
                SECTION 5B: Multi-Format Exports (.mx3, .md, .tex, .json, .svg)
               ============================================================== */}
            <section class="border border-border rounded bg-background divide-y divide-border overflow-hidden">
                <div class="px-2.5 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap">
                    <span class="font-mono text-xs font-bold uppercase text-foreground">
                        <Bi
                            en="EXP_5B // Multi-Format Reproducibility, Script & Publication SVG Exports"
                            zh="EXP_5B // 多格式可复现文档、MuMax3 脚本与出版级矢量图导出"
                        />
                    </span>
                    <ConsoleBadge
                        prefix={
                            store.promotionReadiness.mx3Codegen.value.ready
                                ? 'MX3 CODEGEN: READY'
                                : 'MX3 CODEGEN: GATE BLOCKED'
                        }
                        tone={store.promotionReadiness.mx3Codegen.value.ready ? 'ok' : 'warn'}
                    />
                </div>

                <div class="p-2.5 space-y-3 font-mono text-xs bg-background">
                    {/* Primary Multi-Format Download Buttons */}
                    <div class="flex items-center gap-2 flex-wrap">
                        <button
                            type="button"
                            onClick={() => void handlePreviewMx3()}
                            disabled={
                                mx3Busy || !store.promotionReadiness.mx3Codegen.value.ready
                            }
                            class="border border-foreground rounded bg-background px-2.5 py-1 font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                        >
                            <Bi en="Preview .mx3 Script" zh="预览 .mx3 脚本" />
                        </button>

                        <button
                            type="button"
                            onClick={() => void handleDownloadMx3()}
                            disabled={
                                mx3Busy || !store.promotionReadiness.mx3Codegen.value.ready
                            }
                            class="bg-accent text-background border border-accent rounded px-3 py-1 font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                        >
                            <Bi en="Download .mx3" zh="导出 .mx3 脚本" />
                        </button>

                        <button
                            type="button"
                            onClick={handleDownloadMarkdown}
                            class="border border-border rounded bg-background px-2.5 py-1 font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Download Markdown (.md)" zh="导出 Markdown (.md)" />
                        </button>

                        <button
                            type="button"
                            onClick={handleDownloadLatex}
                            class="border border-border rounded bg-background px-2.5 py-1 font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Download LaTeX booktabs (.tex)" zh="导出 LaTeX 表格 (.tex)" />
                        </button>

                        <button
                            type="button"
                            onClick={handleDownloadJson}
                            class="border border-border rounded bg-background px-2.5 py-1 font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Download JSON Artifact (.json)" zh="导出复现 JSON (.json)" />
                        </button>
                    </div>

                    {/* Standalone Publication .svg Plot Exporter */}
                    <div class="border border-border rounded p-2 space-y-2 bg-background">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <span class="font-semibold text-foreground">
                                <Bi
                                    en="Standalone Publication .svg Vector Plot Exports"
                                    zh="独立出版级 .svg 矢量图导出"
                                />
                            </span>
                            <div class="flex items-center gap-1.5 text-[11px]">
                                <span class="text-text-muted">
                                    <Bi en="PALETTE:" zh="主题配色:" />
                                </span>
                                {(['light', 'dark'] as readonly CalculatorThemeMode[]).map(
                                    (pal) => (
                                        <button
                                            key={pal}
                                            type="button"
                                            onClick={() => setSvgExportTheme(pal)}
                                            class={`rounded border bg-background px-2 py-0.5 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                                svgExportTheme === pal
                                                    ? 'border-foreground font-bold text-foreground'
                                                    : 'border-border text-text-muted'
                                            }`}
                                        >
                                            {pal.toUpperCase()}
                                        </button>
                                    ),
                                )}
                            </div>
                        </div>
                        <div class="flex items-center gap-1.5 flex-wrap text-[11px]">
                            {[
                                {
                                    label: 'Domain Wall .svg',
                                    doc: committedPlots?.domainWall ?? null,
                                    file: 'domain_wall.svg',
                                },
                                {
                                    label: 'Kittel FMR .svg',
                                    doc: committedPlots?.kittelFmr ?? null,
                                    file: 'kittel_fmr.svg',
                                },
                                {
                                    label: 'Stoner-Wohlfarth .svg',
                                    doc: committedPlots?.stonerWohlfarth ?? null,
                                    file: 'stoner_wohlfarth.svg',
                                },
                                {
                                    label: 'S-W 2D Astroid .svg',
                                    doc: props.committedAstroidPlot,
                                    file: 'stoner_wohlfarth_astroid.svg',
                                },
                                {
                                    label: 'Callen-Callen .svg',
                                    doc: committedPlots?.callenCallen ?? null,
                                    file: 'callen_callen.svg',
                                },
                                {
                                    label: 'Skyrmion E(R) .svg',
                                    doc: skEPlot.valid ? skEPlot : null,
                                    file: 'skyrmion_energy.svg',
                                },
                                {
                                    label: 'Skyrmion m(r) .svg',
                                    doc: skRPlot.valid ? skRPlot : null,
                                    file: 'skyrmion_radial.svg',
                                },
                            ].map((item) => (
                                <button
                                    key={item.file}
                                    type="button"
                                    disabled={!item.doc || !item.doc.valid}
                                    onClick={() => {
                                        if (!item.doc) return;
                                        const xml = serializePublicationSvg(item.doc, {
                                            theme: svgExportTheme,
                                            includeBackgroundRect: true,
                                        });
                                        downloadBlobSafe({
                                            content: xml,
                                            filename: item.file,
                                            mimeType: 'image/svg+xml;charset=utf-8',
                                        });
                                    }}
                                    class="border border-border rounded bg-background px-2 py-0.5 text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                                >
                                    {item.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Permalink Query String Inspector */}
                    <div class="border border-border rounded p-2 space-y-1 min-w-0 bg-background">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <span class="font-semibold text-foreground">
                                <Bi
                                    en="Deterministic URL Permalink Query"
                                    zh="确定性状态分享参数串"
                                />
                            </span>
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <button
                                    type="button"
                                    onClick={() => {
                                        store.syncPermalinkToHistory();
                                    }}
                                    class="border border-border rounded bg-background px-2 py-0.5 text-[11px] text-foreground hover:border-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                >
                                    <Bi en="Sync to Browser URL" zh="写入地址栏" />
                                </button>
                                <CopyTextButton
                                    copyText={store.encodePermalink()}
                                    label={<Bi en="[COPY QUERY]" zh="[复制参数串]" />}
                                />
                            </div>
                        </div>
                        <div class="break-all text-[11px] text-text-muted min-w-0">
                            {store.encodePermalink()}
                        </div>
                    </div>

                    {mx3Preview && mx3Preview.warnings.length > 0 ? (
                        <div class="space-y-0.5 text-[11px] text-accent">
                            {mx3Preview.warnings.map((w, i) => (
                                <div key={i} class="break-words">
                                    [CODEGEN NOTE] {w}
                                </div>
                            ))}
                        </div>
                    ) : null}

                    {exportPreviewText !== null ? (
                        <div class="border border-border rounded overflow-hidden">
                            <div class="border-b border-border bg-surface px-2 py-1 flex items-center justify-between gap-2">
                                <span class="font-semibold text-[11px] text-foreground">
                                    {exportPreviewTitle}
                                </span>
                                <div class="flex items-center gap-1.5">
                                    <CopyTextButton
                                        copyText={exportPreviewText}
                                        label={<Bi en="[COPY BUFFER]" zh="[复制内容]" />}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setExportPreviewText(null)}
                                        class="border border-border rounded bg-background px-1.5 py-0.5 text-[10px] text-foreground hover:border-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                    >
                                        <Bi en="[ESC / CLOSE]" zh="[ESC / 关闭]" />
                                    </button>
                                </div>
                            </div>
                            <pre class="m-0 p-2.5 text-[11px] max-h-80 overflow-auto bg-background text-foreground">
                                {exportPreviewText}
                            </pre>
                        </div>
                    ) : null}
                </div>
            </section>
        </div>
    );
}
