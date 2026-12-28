/**
 * Specialized Lab 5: On-Demand Multi-Format Publication Exporters (`.mx3`, Markdown,
 * LaTeX, JSON, PNG/SVG Figures) & Persistent A/B Baseline Snapshot Comparison
 * (`LabExportsCompare.tsx`).
 *
 * Splits `exports` and `ab-compare` into independent selectable sub-modules with
 * meaningful `Basic | Advanced` disclosure, explicit `Download PNG Image` /
 * `Download SVG Image` figure labels, and `(i)` parameter info popovers.
 * Zero `U+2014` em-dashes.
 */

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Bi, biCopy, pickBilingual } from '../../../utils/calculator/bi.ts';
import type { SvgPlotDocument } from '../../../utils/calculator/chartsSvg.ts';
import {
    downloadBlobSafe,
    formatJsonExport,
    formatLatexExport,
    formatMarkdownExport,
    type ExportMx3ScriptResult,
} from '../../../utils/calculator/exporters.ts';
import { localeSignal } from '../../../utils/calculator/runtime.ts';
import { DEFAULT_SVG_PLOT_BUILDERS } from '../../../utils/calculator/store.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type {
    BilingualCopy,
    CalculatorFieldKey,
} from '../../../utils/calculator/types.ts';
import {
    CALCULATOR_FIELD_SPECS,
    formatSiScientificNumber,
} from '../../../utils/calculator/units.ts';
import {
    downloadSvgPlotAsHiDpiPng,
    downloadSvgPlotAsVectorSvg,
} from './ChartExportLightbox.tsx';
import {
    BTN_PRIMARY,
    BTN_SECONDARY,
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalCopyButton,
    FinalDeltaSpan,
    FinalPill,
    LabSubTabStrip,
    StandaloneInfoPopover,
    ZeroAssumptionGateBanner,
    type LabSubTabItem,
} from './FinalPrimitives.tsx';
import { ChemUnit, MathSym, RichBiProse } from './MathTokens.tsx';
import {
    buildActiveParameterSubtitle,
    buildExportBundleFromStore,
    formatScalarReadout,
    formatSiReadoutValue,
    localizeMx3CodegenWarning,
    type ExportsSubTabId,
    type FinalDisclosureMode,
} from './finalTypes.ts';

export interface LabExportsCompareProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly committedAstroidPlot: SvgPlotDocument | null;
    readonly activeSubTab?: ExportsSubTabId;
    readonly onSelectSubTab?: (subTab: ExportsSubTabId) => void;
    readonly onJumpToField?: (fieldKey: CalculatorFieldKey) => void;
}

type ExportFormatTab = 'mx3' | 'markdown' | 'latex' | 'json';

const EXPORTS_SUBTABS: ReadonlyArray<LabSubTabItem<ExportsSubTabId>> = Object.freeze([
    {
        id: 'exports',
        indexLabel: '01',
        label: biCopy('Script & Manuscript Exporters', '仿真脚本与论文格式导出'),
        subtitle: biCopy(
            'Runnable MuMax3 .mx3, Markdown summary, LaTeX booktabs & JSON v1.0',
            '一键导出可运行 MuMax3 脚本、Markdown 摘要、LaTeX 三线表与 JSON 档案',
        ),
    },
    {
        id: 'ab-compare',
        indexLabel: '02',
        label: biCopy('A/B Baseline Snapshot Compare', 'A/B 基准快照对比矩阵'),
        subtitle: biCopy(
            'Pin up to two parameter baselines and audit relative physical shifts',
            '固定两组基准参数状态并按需检视全部导出特征量的相对偏移',
        ),
    },
]);

export function LabExportsCompare(props: LabExportsCompareProps): JSX.Element {
    const { store, disclosureMode, committedAstroidPlot, onJumpToField } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const locale = localeSignal.value;

    // Register SVG plot builders lazily inside useEffect (never mutate signals mid-render)
    useEffect(() => {
        store.registerPlotBuilders(DEFAULT_SVG_PLOT_BUILDERS);
    }, [store]);

    const [internalSubTab, setInternalSubTab] = useState<ExportsSubTabId>(
        props.activeSubTab ?? 'exports',
    );
    const currentSubTab: ExportsSubTabId = props.activeSubTab ?? internalSubTab;

    const handleSelectSubTab = (next: ExportsSubTabId): void => {
        setInternalSubTab(next);
        props.onSelectSubTab?.(next);
    };

    const [activeFormat, setActiveFormat] = useState<ExportFormatTab>('mx3');
    const [mx3Preview, setMx3Preview] = useState<ExportMx3ScriptResult | null>(null);
    const [snapshotLabelDraft, setSnapshotLabelDraft] = useState('');
    const [showOnlyChanged, setShowOnlyChanged] = useState(true);

    const effectiveFormat: ExportFormatTab =
        !isAdvanced && (activeFormat === 'latex' || activeFormat === 'json')
            ? 'mx3'
            : activeFormat;
    const effectiveShowOnlyChanged = isAdvanced ? showOnlyChanged : true;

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

    // On-demand execution: generate .mx3 preview strictly when `exports` sub-tab is active
    useEffect(() => {
        if (currentSubTab !== 'exports') return;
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
        currentSubTab,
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

    const bundle =
        currentSubTab === 'exports' && effectiveFormat !== 'mx3'
            ? buildExportBundleFromStore(store)
            : null;
    const mx3Placeholder = pickBilingual(
        biCopy(
            '// Complete the Zero-Assumption Physics Gate prompt (including positive alpha and grid dimensions) to generate a runnable .mx3 script.',
            '// 请先完成零假设物理约定确认（包含正值阻尼 alpha 与网格尺寸）以生成可运行的 .mx3 脚本。',
        ),
        locale,
    );

    const activePreviewText =
        effectiveFormat === 'mx3'
            ? (mx3Preview?.script ?? mx3Placeholder)
            : bundle === null
              ? ''
              : effectiveFormat === 'markdown'
                ? formatMarkdownExport(bundle)
                : effectiveFormat === 'latex'
                  ? formatLatexExport(bundle)
                  : formatJsonExport(bundle);

    const handleDownloadActive = (): void => {
        if (effectiveFormat === 'mx3') {
            if (!mx3Preview || !mx3Preview.valid) return;
            downloadBlobSafe({
                content: mx3Preview.script,
                filename: 'simulation_setup.mx3',
                mimeType: 'text/plain;charset=utf-8',
            });
        } else if (effectiveFormat === 'markdown') {
            downloadBlobSafe({
                content: activePreviewText,
                filename: 'micromag_summary.md',
                mimeType: 'text/markdown;charset=utf-8',
            });
        } else if (effectiveFormat === 'latex') {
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

    const availableFigures: Array<{
        id: string;
        label: BilingualCopy;
        doc: SvgPlotDocument;
    }> = [];
    const committedPlots = store.committedPlots.value;
    if (committedPlots) {
        if (committedPlots.domainWall.valid) {
            availableFigures.push({
                id: 'domain_wall_profile',
                label: biCopy('Domain Wall m_z(x)', '畴壁剖面 m_z(x)'),
                doc: committedPlots.domainWall,
            });
        }
        if (committedPlots.kittelFmr.valid) {
            availableFigures.push({
                id: 'kittel_fmr_dispersion',
                label: biCopy('Kittel FMR', 'Kittel 铁磁共振'),
                doc: committedPlots.kittelFmr,
            });
        }
        if (committedPlots.stonerWohlfarth.valid) {
            availableFigures.push({
                id: 'stoner_wohlfarth_switching',
                label: biCopy('Stoner-Wohlfarth', 'SW 翻转曲线'),
                doc: committedPlots.stonerWohlfarth,
            });
        }
        if (committedPlots.callenCallen.valid) {
            availableFigures.push({
                id: 'callen_callen_scaling',
                label: biCopy('Callen-Callen', 'Callen-Callen 温度标度'),
                doc: committedPlots.callenCallen,
            });
        }
    }
    if (committedAstroidPlot?.valid) {
        availableFigures.push({
            id: 'stoner_wohlfarth_astroid',
            label: biCopy('2D SW Astroid', '二维 SW 星形线'),
            doc: committedAstroidPlot,
        });
    }
    if (store.skyrmionEnergyPlot.value.valid) {
        availableFigures.push({
            id: 'skyrmion_energy_landscape',
            label: biCopy('Skyrmion E(R)', '斯格明子 E(R)'),
            doc: store.skyrmionEnergyPlot.value,
        });
    }
    if (store.skyrmionRadialPlot.value.valid) {
        availableFigures.push({
            id: 'skyrmion_radial_profile',
            label: biCopy('Skyrmion m(r)', '斯格明子 m(r)'),
            doc: store.skyrmionRadialPlot.value,
        });
    }

    const formatTabs: ReadonlyArray<{ id: ExportFormatTab; label: BilingualCopy }> = isAdvanced
        ? [
              { id: 'mx3', label: biCopy('MuMax3 (.mx3)', 'MuMax3 脚本 (.mx3)') },
              { id: 'markdown', label: biCopy('Markdown (.md)', 'Markdown 摘要 (.md)') },
              { id: 'latex', label: biCopy('LaTeX booktabs (.tex)', 'LaTeX 论文表 (.tex)') },
              { id: 'json', label: biCopy('JSON v1.0 (.json)', 'JSON 可复现包 (.json)') },
          ]
        : [
              { id: 'mx3', label: biCopy('MuMax3 (.mx3)', 'MuMax3 脚本 (.mx3)') },
              { id: 'markdown', label: biCopy('Markdown (.md)', 'Markdown 摘要 (.md)') },
          ];

    const paramSubtitle = buildActiveParameterSubtitle(store);

    const snapA = store.snapshots.slotA.value;
    const snapB = store.snapshots.slotB.value;
    const activeSlot = store.snapshots.activeComparisonSlot.value;
    const diffReport = store.activeSnapshotComparison.value;

    const extLabel =
        effectiveFormat === 'markdown'
            ? 'md'
            : effectiveFormat === 'latex'
              ? 'tex'
              : effectiveFormat;

    return (
        <div
            id="cf-panel-exports-compare"
            role="tabpanel"
            aria-labelledby="cf-tab-exports-compare"
            class="space-y-3.5 min-w-0"
        >
            <LabSubTabStrip
                ariaLabel="Exporters and A/B Comparison Sub-Modules"
                items={EXPORTS_SUBTABS}
                activeId={currentSubTab}
                onSelect={handleSelectSubTab}
            />

            {/* ==============================================================
                SUB-MODULE 1: Multi-Format Simulation & Manuscript Exporters
               ============================================================== */}
            {currentSubTab === 'exports' ? (
                <section
                    id="cf-subpanel-exports"
                    role="tabpanel"
                    aria-labelledby="cf-subtab-exports"
                    class="border border-border rounded bg-background overflow-hidden min-w-0"
                >
                    <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                        <div>
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi
                                    en="Multi-Format Simulation & Manuscript Exporters"
                                    zh="多格式仿真脚本与论文表格导出"
                                />
                            </h2>
                            <div class="cf-sublabel text-text-muted">
                                <Bi
                                    en="Generates runnable MuMax3 .mx3 scripts and Markdown summaries (switch to Advanced for LaTeX booktabs & JSON v1.0)."
                                    zh="一键导出可直接运行的 MuMax3 .mx3 脚本与 Markdown 摘要（切换至高级模式可解锁 LaTeX booktabs 与 JSON 档案）。"
                                />
                            </div>
                        </div>

                        <div class="flex items-center gap-1.5 flex-wrap">
                            <FinalCopyButton copyText={activePreviewText} />
                            <button
                                type="button"
                                disabled={
                                    effectiveFormat === 'mx3' &&
                                    (!mx3Preview || !mx3Preview.valid)
                                }
                                onClick={handleDownloadActive}
                                class={BTN_PRIMARY}
                            >
                                <Bi en={`Download .${extLabel}`} zh={`下载 .${extLabel}`} />
                            </button>
                        </div>
                    </div>

                    <div class="p-3.5 space-y-3">
                        <ZeroAssumptionGateBanner
                            store={store}
                            target="mx3Codegen"
                            targetLabel={biCopy(
                                'MuMax3 .mx3 Script Codegen',
                                'MuMax3 .mx3 脚本生成',
                            )}
                            onJumpToField={onJumpToField}
                        />

                        <div class="flex items-center gap-1.5 flex-wrap">
                            {formatTabs.map((t) => (
                                <button
                                    key={t.id}
                                    type="button"
                                    aria-pressed={effectiveFormat === t.id ? 'true' : 'false'}
                                    onClick={() => setActiveFormat(t.id)}
                                    class={
                                        effectiveFormat === t.id ? BTN_SMALL_PRIMARY : BTN_SMALL
                                    }
                                >
                                    <Bi text={t.label} />
                                </button>
                            ))}
                        </div>

                        {isAdvanced &&
                        effectiveFormat === 'mx3' &&
                        mx3Preview &&
                        mx3Preview.warnings.length > 0 ? (
                            <div class="border border-dashed border-accent rounded p-2.5 text-xs cf-sublabel space-y-0.5">
                                {mx3Preview.warnings.map((w: string, idx: number) => (
                                    <div key={idx}>
                                        <RichBiProse text={localizeMx3CodegenWarning(w)} />
                                    </div>
                                ))}
                            </div>
                        ) : null}

                        <pre class="cf-code m-0 p-3 border border-border rounded bg-surface text-foreground overflow-x-auto max-h-[340px]">
                            <code>{activePreviewText}</code>
                        </pre>

                        {/* Committed PNG & SVG Figure Downloads (No PDF) */}
                        {availableFigures.length > 0 ? (
                            <div class="pt-2 border-t border-border space-y-2 text-xs">
                                <div class="font-medium text-foreground">
                                    <Bi
                                        en="Committed Tier-2 Figures (HiDPI PNG & Vector SVG with Metadata & Legend):"
                                        zh="已生成的第二层图表快捷导出（内嵌参数摘要与图例）："
                                    />
                                </div>
                                <div class="flex items-center gap-2 flex-wrap">
                                    {availableFigures.map((fig) => (
                                        <div
                                            key={fig.id}
                                            class="inline-flex items-center border border-border rounded overflow-hidden flex-wrap"
                                        >
                                            <span class="px-2 py-1 bg-surface text-foreground font-medium">
                                                <RichBiProse text={fig.label} />
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    void downloadSvgPlotAsHiDpiPng(
                                                        fig.doc,
                                                        fig.id,
                                                        paramSubtitle,
                                                    );
                                                }}
                                                class="cf-btn px-2 py-1 border-l border-border bg-background hover:text-accent cursor-pointer"
                                            >
                                                <Bi
                                                    en="Download PNG Image"
                                                    zh="下载 PNG 图像"
                                                />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    downloadSvgPlotAsVectorSvg(
                                                        fig.doc,
                                                        fig.id,
                                                        paramSubtitle,
                                                    )
                                                }
                                                class="cf-btn px-2 py-1 border-l border-border bg-background hover:text-accent cursor-pointer"
                                            >
                                                <Bi
                                                    en="Download SVG Image"
                                                    zh="下载 SVG 图像"
                                                />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ) : null}
                    </div>
                </section>
            ) : null}

            {/* ==============================================================
                SUB-MODULE 2: A/B Baseline Snapshots & Delta Matrix
               ============================================================== */}
            {currentSubTab === 'ab-compare' ? (
                <section
                    id="cf-subpanel-ab-compare"
                    role="tabpanel"
                    aria-labelledby="cf-subtab-ab-compare"
                    class="border border-border rounded bg-background overflow-hidden min-w-0"
                >
                    <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                        <div>
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi
                                    en="A/B Baseline Snapshot Comparison Matrix"
                                    zh="A/B 基准快照管理与物理量差分对比矩阵"
                                />
                            </h2>
                            <div class="cf-sublabel text-text-muted">
                                <Bi
                                    en="Pin up to two baselines and inspect relative shifts on demand; turn off comparison anytime."
                                    zh="支持固定两组基准状态并按需检视参数偏移，随时可一键关闭对比。"
                                />
                            </div>
                        </div>

                        <div class="flex items-center gap-1.5 flex-wrap">
                            {isAdvanced ? (
                                <input
                                    type="text"
                                    value={snapshotLabelDraft}
                                    onInput={(e) =>
                                        setSnapshotLabelDraft(
                                            (e.currentTarget as HTMLInputElement).value,
                                        )
                                    }
                                    placeholder={pickBilingual(
                                        biCopy('Optional baseline label...', '可选快照备注名称...'),
                                        locale,
                                    )}
                                    aria-label="Snapshot label"
                                    class="h-8 border border-border rounded bg-background px-2.5 text-xs text-foreground focus:border-accent focus:outline-none"
                                />
                            ) : null}
                            <button
                                type="button"
                                onClick={() => {
                                    const lbl = snapshotLabelDraft.trim();
                                    store.pinCurrentSnapshot('A', lbl || undefined);
                                    store.snapshots.selectComparisonSlot('A');
                                    setSnapshotLabelDraft('');
                                }}
                                class={BTN_PRIMARY}
                            >
                                <Bi en="Pin -> A" zh="固定至 A" />
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    const lbl = snapshotLabelDraft.trim();
                                    store.pinCurrentSnapshot('B', lbl || undefined);
                                    store.snapshots.selectComparisonSlot('B');
                                    setSnapshotLabelDraft('');
                                }}
                                class={BTN_SECONDARY}
                            >
                                <Bi en="Pin -> B" zh="固定至 B" />
                            </button>
                            {activeSlot !== null ? (
                                <button
                                    type="button"
                                    onClick={() => store.snapshots.selectComparisonSlot(null)}
                                    class={BTN_SECONDARY}
                                >
                                    <Bi en="Turn Off Compare" zh="关闭对比" />
                                </button>
                            ) : null}
                            {isAdvanced && (snapA !== null || snapB !== null) ? (
                                <button
                                    type="button"
                                    onClick={() => store.snapshots.clearAll()}
                                    class={BTN_SECONDARY}
                                >
                                    <Bi en="Clear All" zh="清空快照" />
                                </button>
                            ) : null}
                        </div>
                    </div>

                    <div class="p-3.5 space-y-3.5">
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {(
                                [
                                    { slot: 'A' as const, snap: snapA },
                                    { slot: 'B' as const, snap: snapB },
                                ] as const
                            ).map(({ slot, snap }) => {
                                const isComparing = activeSlot === slot;
                                return (
                                    <div
                                        key={slot}
                                        class={`border rounded p-3 space-y-2 text-xs ${
                                            isComparing
                                                ? 'border-accent bg-surface'
                                                : 'border-border'
                                        }`}
                                    >
                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                            <span class="font-semibold text-foreground">
                                                <Bi
                                                    en={`Slot ${slot}: `}
                                                    zh={`快照槽 ${slot}: `}
                                                />
                                                {snap ? (
                                                    snap.label
                                                ) : (
                                                    <Bi en="(Empty)" zh="(未固定)" />
                                                )}
                                            </span>
                                            {snap ? (
                                                <div class="flex items-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            store.snapshots.selectComparisonSlot(
                                                                isComparing ? null : slot,
                                                            )
                                                        }
                                                        class={
                                                            isComparing
                                                                ? BTN_SMALL_PRIMARY
                                                                : BTN_SMALL
                                                        }
                                                    >
                                                        {isComparing ? (
                                                            <Bi en="Comparing" zh="对比中" />
                                                        ) : (
                                                            <Bi en="Compare" zh="设为对比基准" />
                                                        )}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            store.snapshots.clearSlot(slot)
                                                        }
                                                        class={BTN_SMALL}
                                                    >
                                                        <Bi en="Clear" zh="清除" />
                                                    </button>
                                                </div>
                                            ) : null}
                                        </div>
                                        {snap ? (
                                            <div class="cf-tabular text-text-muted">
                                                <MathSym symbol="M_s" /> ={' '}
                                                {snap.inputs.M_s !== undefined &&
                                                snap.inputs.M_s !== null
                                                    ? store.unitSystem.value === 'si'
                                                        ? `${formatSiScientificNumber(snap.inputs.M_s, 4)} A/m`
                                                        : `${formatScalarReadout(snap.inputs.M_s * 1e-3, 4)} kA/m`
                                                    : '--'}{' '}
                                                | <MathSym symbol="A_ex" /> ={' '}
                                                {snap.inputs.A_ex !== undefined &&
                                                snap.inputs.A_ex !== null
                                                    ? store.unitSystem.value === 'si'
                                                        ? `${formatSiScientificNumber(snap.inputs.A_ex, 4)} J/m`
                                                        : `${formatScalarReadout(snap.inputs.A_ex * 1e12, 4)} pJ/m`
                                                    : '--'}
                                            </div>
                                        ) : null}
                                    </div>
                                );
                            })}
                        </div>

                        {diffReport ? (
                            <div class="space-y-2">
                                <div class="flex items-center justify-between gap-2 flex-wrap text-xs">
                                    <FinalPill tone="accent">
                                        <Bi
                                            en={`Comparing Live State vs Slot ${diffReport.slot} (${diffReport.baselineLabel})`}
                                            zh={`当前状态对比基准 ${diffReport.slot} (${diffReport.baselineLabel})`}
                                        />
                                    </FinalPill>
                                    {isAdvanced ? (
                                        <label class="inline-flex items-center gap-1.5 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={showOnlyChanged}
                                                onChange={(e) =>
                                                    setShowOnlyChanged(e.currentTarget.checked)
                                                }
                                                class="accent-accent"
                                            />
                                            <Bi
                                                en="Show Changed Quantities Only"
                                                zh="仅显示有变化的物理量"
                                            />
                                        </label>
                                    ) : null}
                                </div>

                                <div class="border border-border rounded overflow-x-auto">
                                    <table class="w-full border-collapse text-left text-xs">
                                        <thead class="cf-col-head border-b border-border bg-surface text-text-muted">
                                            <tr class="divide-x divide-border">
                                                <th class="px-2.5 py-1.5">
                                                    <Bi en="Quantity" zh="物理量" />
                                                </th>
                                                <th class="px-2.5 py-1.5">
                                                    <Bi en="Baseline (SI)" zh="基准值 (SI)" />
                                                </th>
                                                <th class="px-2.5 py-1.5">
                                                    <Bi en="Current (SI)" zh="当前值 (SI)" />
                                                </th>
                                                <th class="px-2.5 py-1.5">
                                                    <div class="inline-flex items-center gap-1.5 flex-wrap">
                                                        <Bi en="Shift" zh="偏移量" />
                                                        <StandaloneInfoPopover
                                                            infoId="delta_AB"
                                                            symbolForAria="A/B Shift"
                                                        />
                                                    </div>
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody class="divide-y divide-border bg-background cf-tabular">
                                            {(
                                                Object.keys(diffReport.outputDeltas) as Array<
                                                    keyof typeof diffReport.outputDeltas & string
                                                >
                                            )
                                                .filter((k) => {
                                                    const d = diffReport.outputDeltas[k];
                                                    if (!d) return false;
                                                    return effectiveShowOnlyChanged
                                                        ? d.direction === 'up' ||
                                                              d.direction === 'down'
                                                        : true;
                                                })
                                                .map((k) => {
                                                    const d = diffReport.outputDeltas[k]!;
                                                    return (
                                                        <tr
                                                            key={`out-${k}`}
                                                            class="divide-x divide-border"
                                                        >
                                                            <td class="px-2.5 py-1.5">
                                                                <MathSym symbol={k} />
                                                            </td>
                                                            <td class="px-2.5 py-1.5 text-text-muted">
                                                                {formatSiReadoutValue(
                                                                    d.baselineValue,
                                                                    5,
                                                                )}
                                                            </td>
                                                            <td class="px-2.5 py-1.5 text-foreground">
                                                                {formatSiReadoutValue(
                                                                    d.currentValue,
                                                                    5,
                                                                )}
                                                            </td>
                                                            <td class="px-2.5 py-1.5">
                                                                <FinalDeltaSpan delta={d} />
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            {(
                                                Object.keys(
                                                    diffReport.inputDeltas,
                                                ) as CalculatorFieldKey[]
                                            )
                                                .filter((k) => {
                                                    const d = diffReport.inputDeltas[k];
                                                    if (!d) return false;
                                                    return effectiveShowOnlyChanged
                                                        ? d.direction === 'up' ||
                                                              d.direction === 'down'
                                                        : true;
                                                })
                                                .map((k) => {
                                                    const d = diffReport.inputDeltas[k]!;
                                                    const spec = CALCULATOR_FIELD_SPECS[k];
                                                    return (
                                                        <tr
                                                            key={`in-${k}`}
                                                            class="divide-x divide-border"
                                                        >
                                                            <td class="px-2.5 py-1.5">
                                                                <MathSym symbol={k} />{' '}
                                                                <span class="text-text-muted">
                                                                    (
                                                                    {spec.siUnit ? (
                                                                        <ChemUnit
                                                                            unit={spec.siUnit}
                                                                        />
                                                                    ) : (
                                                                        <Bi
                                                                            en="dimensionless"
                                                                            zh="无量纲"
                                                                        />
                                                                    )}
                                                                    )
                                                                </span>
                                                            </td>
                                                            <td class="px-2.5 py-1.5 text-text-muted">
                                                                {formatSiReadoutValue(
                                                                    d.baselineValue,
                                                                    5,
                                                                    spec.category === 'integer',
                                                                )}
                                                            </td>
                                                            <td class="px-2.5 py-1.5 text-foreground">
                                                                {formatSiReadoutValue(
                                                                    d.currentValue,
                                                                    5,
                                                                    spec.category === 'integer',
                                                                )}
                                                            </td>
                                                            <td class="px-2.5 py-1.5">
                                                                <FinalDeltaSpan delta={d} />
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        ) : null}
                    </div>
                </section>
            ) : null}
        </div>
    );
}
