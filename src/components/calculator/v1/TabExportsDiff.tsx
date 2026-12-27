/**
 * Module Tab 06: Multi-Format Publication Exporters (`.mx3`, Markdown, LaTeX,
 * JSON, `.svg`), Permalink Sync/Reset & Side-by-Side A/B Baseline Snapshot Delta Matrix
 * (`src/components/calculator/v1/TabExportsDiff.tsx`).
 */

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
    Bi,
    CALCULATOR_FIELD_SPECS,
    biCopy,
    downloadBlobSafe,
    formatJsonExport,
    formatLatexExport,
    formatMarkdownExport,
    localeSignal,
    pickBilingual,
    serializePublicationSvg,
    themeSignal,
    type CalculatorFieldKey,
    type CalculatorStore,
    type ExportMx3ScriptResult,
    type SvgPlotDocument,
} from '../../../utils/calculator/index.ts';
import {
    BTN_MICRO,
    BTN_PRIMARY,
    BTN_SECONDARY,
    PromotionGateBanner,
    StatusBadge,
} from './SharedPrimitives.tsx';
import {
    buildExportBundleFromStore,
    copyToClipboardSafe,
    formatDeltaBadgeText,
    formatScalarReadout,
} from './v1Types.ts';

export interface TabExportsDiffProps {
    readonly store: CalculatorStore;
    readonly committedAstroidPlot: SvgPlotDocument | null;
}

type ExportFormatTab = 'mx3' | 'markdown' | 'latex' | 'json';

export function TabExportsDiff(props: TabExportsDiffProps): JSX.Element {
    const { store, committedAstroidPlot } = props;
    const [activeFormat, setActiveFormat] = useState<ExportFormatTab>('mx3');
    const [mx3Preview, setMx3Preview] = useState<ExportMx3ScriptResult | null>(null);
    const [copiedCode, setCopiedCode] = useState(false);
    const [permalinkCopied, setPermalinkCopied] = useState(false);
    const [snapshotLabelDraft, setSnapshotLabelDraft] = useState('');
    const [showOnlyChangedDeltas, setShowOnlyChangedDeltas] = useState(true);

    // Subscribe to reactive signals so `.mx3` preview stays fresh when this tab is open
    const mx3Ready = store.promotionReadiness.mx3Codegen.value.ready;
    const livePlotsSig = store.plotsStaleGuard.liveSignature.value;
    const enSot = store.enableSot.value;
    const enZl = store.enableZhangLi.value;
    const nx = store.fields.Nx.siValue.value;
    const ny = store.fields.Ny.siValue.value;
    const nz = store.fields.Nz.siValue.value;
    const dy = store.fields.dy.siValue.value;
    const dz = store.fields.dz.siValue.value;
    const alpha = store.fields.alpha.siValue.value;
    const jCurr = store.fields.J.siValue.value;
    const thetaSh = store.fields.theta_SH.siValue.value;
    const etaFl = store.fields.eta_FL.siValue.value;
    const tFm = store.fields.t_FM.siValue.value;
    const pol = store.fields.Pol.siValue.value;
    const xi = store.fields.xi.siValue.value;
    const pbcX = store.fields.PBC_x.siValue.value;
    const pbcY = store.fields.PBC_y.siValue.value;
    const pbcZ = store.fields.PBC_z.siValue.value;
    const dmiMode = store.dmiSignConvention.value;

    useEffect(() => {
        let cancelled = false;
        if (!mx3Ready) {
            setMx3Preview(null);
            return;
        }
        void store.exportMx3ScriptAsync().then((res) => {
            if (!cancelled) {
                setMx3Preview(res);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [
        store,
        mx3Ready,
        livePlotsSig,
        enSot,
        enZl,
        nx,
        ny,
        nz,
        dy,
        dz,
        alpha,
        jCurr,
        thetaSh,
        etaFl,
        tFm,
        pol,
        xi,
        pbcX,
        pbcY,
        pbcZ,
        dmiMode,
    ]);

    const bundle = buildExportBundleFromStore(store);
    const activePreviewText =
        activeFormat === 'mx3'
            ? (mx3Preview?.script ??
              '// Complete the MuMax3 promotion readiness gate above (including positive alpha and grid dimensions) to generate a runnable .mx3 script.')
            : activeFormat === 'markdown'
              ? formatMarkdownExport(bundle)
              : activeFormat === 'latex'
                ? formatLatexExport(bundle)
                : formatJsonExport(bundle);

    const handleDownloadActive = (): void => {
        if (activeFormat === 'mx3') {
            if (!mx3Preview || !mx3Preview.valid) return;
            downloadBlobSafe({
                content: mx3Preview.script,
                filename: 'simulation_setup.mx3',
                mimeType: 'text/plain;charset=utf-8',
            });
        } else if (activeFormat === 'markdown') {
            downloadBlobSafe({
                content: activePreviewText,
                filename: 'micromag_summary.md',
                mimeType: 'text/markdown;charset=utf-8',
            });
        } else if (activeFormat === 'latex') {
            downloadBlobSafe({
                content: activePreviewText,
                filename: 'micromag_table.tex',
                mimeType: 'application/x-tex;charset=utf-8',
            });
        } else {
            downloadBlobSafe({
                content: activePreviewText,
                filename: 'micromag_reproducibility.json',
                mimeType: 'application/json;charset=utf-8',
            });
        }
    };

    const handleCopyPermalink = async (): Promise<void> => {
        const syncedQuery = store.syncPermalinkToHistory();
        const urlStr =
            typeof window !== 'undefined'
                ? `${window.location.origin}${window.location.pathname}${syncedQuery ?? store.encodePermalink(window.location.search)}`
                : store.encodePermalink();
        const ok = await copyToClipboardSafe(urlStr);
        if (ok) {
            setPermalinkCopied(true);
            setTimeout(() => setPermalinkCopied(false), 1800);
        }
    };

    const availableSvgExports: Array<{ id: string; label: string; doc: SvgPlotDocument }> = [];
    const committedPlots = store.committedPlots.value;
    if (committedPlots) {
        if (committedPlots.domainWall.valid) {
            availableSvgExports.push({
                id: 'domain_wall_profile',
                label: '1D Domain Wall m_z(x)',
                doc: committedPlots.domainWall,
            });
        }
        if (committedPlots.kittelFmr.valid) {
            availableSvgExports.push({
                id: 'kittel_fmr_dispersion',
                label: 'Kittel FMR f(B_ext)',
                doc: committedPlots.kittelFmr,
            });
        }
        if (committedPlots.stonerWohlfarth.valid) {
            availableSvgExports.push({
                id: 'stoner_wohlfarth_switching',
                label: 'Stoner-Wohlfarth B_sw(theta)',
                doc: committedPlots.stonerWohlfarth,
            });
        }
        if (committedPlots.callenCallen.valid) {
            availableSvgExports.push({
                id: 'callen_callen_scaling',
                label: 'Callen-Callen X(m)',
                doc: committedPlots.callenCallen,
            });
        }
    }
    if (committedAstroidPlot?.valid) {
        availableSvgExports.push({
            id: 'stoner_wohlfarth_astroid',
            label: '2D SW Astroid',
            doc: committedAstroidPlot,
        });
    }
    if (store.skyrmionEnergyPlot.value.valid) {
        availableSvgExports.push({
            id: 'skyrmion_energy_landscape',
            label: 'Skyrmion E(R)',
            doc: store.skyrmionEnergyPlot.value,
        });
    }
    if (store.skyrmionRadialPlot.value.valid) {
        availableSvgExports.push({
            id: 'skyrmion_radial_profile',
            label: 'Skyrmion m(r)',
            doc: store.skyrmionRadialPlot.value,
        });
    }

    const snapA = store.snapshots.slotA.value;
    const snapB = store.snapshots.slotB.value;
    const activeSlot = store.snapshots.activeComparisonSlot.value;
    const diffReport = store.activeSnapshotComparison.value;

    return (
        <div
            id="v1-panel-exports-diff"
            role="tabpanel"
            aria-labelledby="v1-tab-exports-diff"
            class="space-y-5 min-w-0"
        >
            {/* ==============================================================
                PANEL A: Multi-Format Publication Exporters & Permalink Sync
               ============================================================== */}
            <section class="border border-border rounded bg-background overflow-hidden">
                <div class="px-4 py-2.5 bg-background border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div class="space-y-0.5 min-w-0">
                        <h2 class="text-sm font-bold m-0">
                            <Bi
                                en="1. Multi-Format Publication Exporters & Reproducibility Permalink"
                                zh="1. 多格式仿真脚本与论文级导出及可复现永久链接"
                            />
                        </h2>
                        <div class="text-xs text-text-muted">
                            <Bi
                                en="Generates runnable MuMax3 .mx3 scripts (with BLS/Lifshitz DMI mapping), Markdown tables, LaTeX booktabs tables, JSON artifacts, publication .svg figures, and shareable URL permalinks."
                                zh="支持生成可直接运行的 MuMax3 .mx3 脚本（自动处理 DMI 符号映射与溯源注释）、Markdown 摘要、LaTeX booktabs 表格、JSON 档案、矢量 .svg 图表及永久分享链接。"
                            />
                        </div>
                    </div>

                    <div class="flex items-center gap-1.5 flex-wrap shrink-0">
                        <button
                            type="button"
                            onClick={() => {
                                void handleCopyPermalink();
                            }}
                            class={BTN_SECONDARY}
                        >
                            {permalinkCopied ? (
                                <span class="font-mono text-accent font-bold">[LINK COPIED]</span>
                            ) : (
                                <Bi en="Copy Permalink" zh="复制永久链接" />
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={() => store.resetToDefaultBaseline()}
                            class={BTN_SECONDARY}
                        >
                            <Bi en="Reset Pt/Co Baseline" zh="恢复默认基准" />
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                void copyToClipboardSafe(activePreviewText).then((ok) => {
                                    if (ok) {
                                        setCopiedCode(true);
                                        setTimeout(() => setCopiedCode(false), 1500);
                                    }
                                });
                            }}
                            class={BTN_SECONDARY}
                        >
                            {copiedCode ? '[COPIED]' : <Bi en="Copy Code" zh="复制文本" />}
                        </button>
                        <button
                            type="button"
                            disabled={activeFormat === 'mx3' && (!mx3Preview || !mx3Preview.valid)}
                            onClick={handleDownloadActive}
                            class={BTN_PRIMARY}
                        >
                            <Bi
                                en={`Download .${activeFormat === 'markdown' ? 'md' : activeFormat === 'latex' ? 'tex' : activeFormat}`}
                                zh={`下载 .${activeFormat === 'markdown' ? 'md' : activeFormat === 'latex' ? 'tex' : activeFormat}`}
                            />
                        </button>
                    </div>
                </div>

                <div class="p-4 space-y-4 min-w-0">
                    <PromotionGateBanner
                        readiness={store.promotionReadiness.mx3Codegen.value}
                        targetName={biCopy('MuMax3 .mx3 Codegen', 'MuMax3 .mx3 脚本生成')}
                        store={store}
                    />

                    <div class="flex items-center gap-1.5 flex-wrap">
                        {(
                            [
                                { id: 'mx3', label: 'MuMax3 (.mx3)' },
                                { id: 'markdown', label: 'Markdown (.md)' },
                                { id: 'latex', label: 'LaTeX booktabs (.tex)' },
                                { id: 'json', label: 'JSON Schema v1.0 (.json)' },
                            ] as const
                        ).map((t) => (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => setActiveFormat(t.id)}
                                class={activeFormat === t.id ? BTN_PRIMARY : BTN_SECONDARY}
                            >
                                {t.label}
                            </button>
                        ))}
                    </div>

                    {activeFormat === 'mx3' && mx3Preview && mx3Preview.warnings.length > 0 ? (
                        <div class="border border-dashed border-foreground rounded p-2.5 text-xs font-mono space-y-0.5">
                            {mx3Preview.warnings.map((w, idx) => (
                                <div key={idx}>[CODEGEN NOTE] {w}</div>
                            ))}
                        </div>
                    ) : null}

                    <pre class="m-0 p-3 border border-border rounded bg-surface text-foreground font-mono tabular-nums text-xs overflow-x-auto max-h-[380px]">
                        <code>{activePreviewText}</code>
                    </pre>

                    {/* Committed Publication .svg Figure Downloads */}
                    <div class="border-t border-border pt-3 flex items-center justify-between gap-2 flex-wrap">
                        <span class="text-xs font-semibold text-foreground">
                            <Bi
                                en="Committed Tier-2 Publication .svg Vector Figures:"
                                zh="已生成的第二层论文级 .svg 矢量图下载:"
                            />
                        </span>
                        {availableSvgExports.length === 0 ? (
                            <span class="text-xs font-mono text-text-muted">
                                <Bi
                                    en="No Tier-2 plots committed yet (run Plots & Solvers first)."
                                    zh="尚未生成第二层曲线（请先在“图表与求解器”中点击生成）。"
                                />
                            </span>
                        ) : (
                            <div class="flex items-center gap-1.5 flex-wrap">
                                {availableSvgExports.map((item) => (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => {
                                            const xml = serializePublicationSvg(item.doc, {
                                                theme: themeSignal.value,
                                                includeBackgroundRect: true,
                                            });
                                            downloadBlobSafe({
                                                content: xml,
                                                filename: `${item.id}.svg`,
                                                mimeType: 'image/svg+xml;charset=utf-8',
                                            });
                                        }}
                                        class={BTN_MICRO}
                                    >
                                        {item.label} (.svg)
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </section>

            {/* ==============================================================
                PANEL B: A/B Baseline Snapshot Manager & Live Delta Matrix
               ============================================================== */}
            <section class="border border-border rounded bg-background overflow-hidden">
                <div class="px-4 py-2.5 bg-background border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div class="space-y-0.5 min-w-0">
                        <h2 class="text-sm font-bold m-0">
                            <Bi
                                en="2. Persistent A/B Baseline Snapshots & Live Quantity Delta Matrix"
                                zh="2. 持久化 A/B 基准快照管理与实时物理量差分矩阵"
                            />
                        </h2>
                        <div class="text-xs text-text-muted">
                            <Bi
                                en="Pin up to two named baselines in localStorage and inspect exact absolute and relative percentage shifts across inputs and derived scales."
                                zh="支持在本地固定两组命名基准状态（A 与 B），实时计算当前输入与导出特征尺度的绝对差值及相对百分比偏移。"
                            />
                        </div>
                    </div>

                    <div class="flex items-center gap-1.5 flex-wrap">
                        <input
                            type="text"
                            value={snapshotLabelDraft}
                            onInput={(e) => setSnapshotLabelDraft(e.currentTarget.value)}
                            placeholder={pickBilingual(
                                { en: 'Optional snapshot label...', zh: '可选快照备注名称...' },
                                localeSignal.value,
                            )}
                            class="bg-background text-foreground border border-border rounded px-2.5 py-1 text-xs font-mono focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent min-w-0"
                        />
                        <button
                            type="button"
                            onClick={() => {
                                const lbl = snapshotLabelDraft.trim();
                                store.pinCurrentSnapshot('A', lbl || undefined);
                                setSnapshotLabelDraft('');
                            }}
                            class={BTN_PRIMARY}
                        >
                            <Bi en="Pin Current -> A" zh="固定当前至 A" />
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                const lbl = snapshotLabelDraft.trim();
                                store.pinCurrentSnapshot('B', lbl || undefined);
                                setSnapshotLabelDraft('');
                            }}
                            class={BTN_SECONDARY}
                        >
                            <Bi en="Pin Current -> B" zh="固定当前至 B" />
                        </button>
                    </div>
                </div>

                <div class="p-4 space-y-4">
                    {/* Slot A & Slot B Cards */}
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {(
                            [
                                { slot: 'A' as const, snap: snapA },
                                { slot: 'B' as const, snap: snapB },
                            ] as const
                        ).map(({ slot, snap }) => {
                            const isComparing = activeSlot === slot && snap !== null;
                            return (
                                <div
                                    key={slot}
                                    class={`rounded bg-background p-3 flex items-center justify-between gap-2 flex-wrap ${
                                        isComparing
                                            ? 'border-2 border-accent'
                                            : 'border border-border'
                                    }`}
                                >
                                    <div class="space-y-0.5 min-w-0">
                                        <div class="flex items-center gap-2 flex-wrap">
                                            <span class="font-mono text-xs font-bold text-accent">
                                                SLOT {slot}
                                            </span>
                                            {snap ? (
                                                <span class="text-xs font-semibold truncate">
                                                    {snap.label}
                                                </span>
                                            ) : (
                                                <span class="text-xs text-text-muted">
                                                    <Bi en="Empty" zh="未固定" />
                                                </span>
                                            )}
                                            {isComparing ? (
                                                <StatusBadge tier="accent" prefix="COMPARING" />
                                            ) : null}
                                        </div>
                                        {snap ? (
                                            <div class="font-mono tabular-nums text-[11px] text-text-muted">
                                                Pinned:{' '}
                                                {snap.pinnedAtISO.slice(0, 19).replace('T', ' ')}
                                                {snap.presetId ? ` | ${snap.presetId}` : ''}
                                            </div>
                                        ) : null}
                                    </div>

                                    {snap ? (
                                        <div class="flex items-center gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    store.snapshots.selectComparisonSlot(
                                                        isComparing ? null : slot,
                                                    )
                                                }
                                                class={isComparing ? BTN_PRIMARY : BTN_MICRO}
                                            >
                                                {isComparing ? (
                                                    <Bi en="Stop Diff" zh="取消对比" />
                                                ) : (
                                                    <Bi
                                                        en={`Compare vs ${slot}`}
                                                        zh={`与 ${slot} 对比`}
                                                    />
                                                )}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => store.snapshots.clearSlot(slot)}
                                                class={BTN_MICRO}
                                            >
                                                <Bi en="Clear" zh="清除" />
                                            </button>
                                        </div>
                                    ) : null}
                                </div>
                            );
                        })}
                    </div>

                    {/* Live Delta Table */}
                    {!diffReport ? (
                        <div class="border border-dashed border-border rounded bg-background p-5 text-center text-xs text-text-muted">
                            <Bi
                                en="Pin a snapshot to Slot A or B and select it for comparison to view live input and output deltas."
                                zh="将当前参数固定至槽位 A 或 B 并开启对比后，此处将实时显示输入与导出物理量的精确差分表。"
                            />
                        </div>
                    ) : (
                        <div class="space-y-3">
                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                <span class="text-xs font-semibold">
                                    <Bi
                                        en={`Live Comparison vs Slot ${diffReport.slot} (${diffReport.baselineLabel})`}
                                        zh={`当前状态对比槽位 ${diffReport.slot} (${diffReport.baselineLabel})`}
                                    />
                                </span>
                                <label class="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={showOnlyChangedDeltas}
                                        onChange={(e) =>
                                            setShowOnlyChangedDeltas(e.currentTarget.checked)
                                        }
                                        class="accent-accent"
                                    />
                                    <Bi
                                        en="Show non-zero changes only"
                                        zh="仅显示发生变化的物理量"
                                    />
                                </label>
                            </div>

                            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                {/* Input Deltas */}
                                <div class="border border-border rounded overflow-hidden min-w-0">
                                    <div class="px-3 py-2 bg-surface border-b border-border text-xs font-semibold">
                                        <Bi
                                            en="Input Parameter Deltas (SI)"
                                            zh="输入参数差分 (SI)"
                                        />
                                    </div>
                                    <div class="divide-y divide-border max-h-72 overflow-y-auto font-mono tabular-nums text-xs">
                                        {Object.entries(diffReport.inputDeltas)
                                            .filter(([, d]) =>
                                                showOnlyChangedDeltas
                                                    ? d.comparable && d.direction !== 'unchanged'
                                                    : d.comparable,
                                            )
                                            .map(([k, d]) => {
                                                const spec =
                                                    CALCULATOR_FIELD_SPECS[k as CalculatorFieldKey];
                                                const badge = formatDeltaBadgeText(d);
                                                return (
                                                    <div
                                                        key={k}
                                                        class="px-3 py-2 flex items-baseline justify-between gap-2"
                                                    >
                                                        <span class="text-xs text-text-muted">
                                                            <span class="font-semibold text-foreground mr-1">
                                                                {spec ? spec.symbolAscii : k}
                                                            </span>
                                                            {spec?.siUnit
                                                                ? `[${spec.siUnit}]`
                                                                : ''}
                                                        </span>
                                                        <span class="text-right">
                                                            {formatScalarReadout(
                                                                d.baselineValue,
                                                                4,
                                                            )}{' '}
                                                            -&gt;{' '}
                                                            <strong class="text-sm">
                                                                {formatScalarReadout(
                                                                    d.currentValue,
                                                                    4,
                                                                )}
                                                            </strong>{' '}
                                                            {badge ? (
                                                                <span class="ml-1 text-accent font-semibold">
                                                                    ({badge})
                                                                </span>
                                                            ) : null}
                                                        </span>
                                                    </div>
                                                );
                                            })}
                                    </div>
                                </div>

                                {/* Output Deltas */}
                                <div class="border border-border rounded overflow-hidden min-w-0">
                                    <div class="px-3 py-2 bg-surface border-b border-border text-xs font-semibold">
                                        <Bi
                                            en="Derived Output Deltas (SI)"
                                            zh="导出特征量差分 (SI)"
                                        />
                                    </div>
                                    <div class="divide-y divide-border max-h-72 overflow-y-auto font-mono tabular-nums text-xs">
                                        {Object.entries(diffReport.outputDeltas)
                                            .filter(([, d]) =>
                                                showOnlyChangedDeltas
                                                    ? d.comparable && d.direction !== 'unchanged'
                                                    : d.comparable,
                                            )
                                            .map(([k, d]) => {
                                                const badge = formatDeltaBadgeText(d);
                                                return (
                                                    <div
                                                        key={k}
                                                        class="px-3 py-2 flex items-baseline justify-between gap-2"
                                                    >
                                                        <span class="font-semibold text-foreground">
                                                            {k}
                                                        </span>
                                                        <span class="text-right">
                                                            {formatScalarReadout(
                                                                d.baselineValue,
                                                                4,
                                                            )}{' '}
                                                            -&gt;{' '}
                                                            <strong class="text-sm">
                                                                {formatScalarReadout(
                                                                    d.currentValue,
                                                                    4,
                                                                )}
                                                            </strong>{' '}
                                                            {badge ? (
                                                                <span class="ml-1 text-accent font-semibold">
                                                                    ({badge})
                                                                </span>
                                                            ) : null}
                                                        </span>
                                                    </div>
                                                );
                                            })}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </section>
        </div>
    );
}
