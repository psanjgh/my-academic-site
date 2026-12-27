/**
 * Workflow 4: Audit & Repair `.mx3` Script (`src/components/calculator/v4/Workflow4Mx3Audit.tsx`).
 *
 * Level-2 Specialized Module with Progressive Disclosure:
 * - Primary `.mx3` script editor, Demag Audit Model selector, and 19-check static audit CTA
 *   crisp at top.
 * - Audit findings and 1-click Guided Mesh Advisor repair surfaced immediately on run;
 *   extracted scalar parameters, skipped lines, and `.mx3` download actions folded into
 *   a clean collapsible reference panel.
 */

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    DESIGN_CONTRACT,
    analyzeMx3ScriptAsync,
    applyGuidedMeshRepairToScript,
    biCopy,
    downloadBlobSafe,
    formatDisplayNumber,
    localeSignal,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import type { Mx3DiagnosticsReport } from '../../../utils/micromag/diagnostics.ts';
import type { DemagMode } from '../../../utils/micromag/types.ts';
import { CollapsibleSection } from './SharedPrimitives.tsx';
import {
    copyTextToClipboardSafe,
    getMonochromeBadgeClass,
    type StudioDisclosureMode,
} from './types.ts';

const SAMPLE_AUDIT_MX3_SCRIPT = `// Sample MuMax3 script with intentional discretization & solver pitfalls for testing
Nx := 101
Ny := 103
Nz := 1
dx := 5.5e-9
dy := 5.5e-9
dz := 0.6e-9

SetGridsize(Nx, Ny, Nz)
SetCellsize(dx, dy, dz)

Msat = 580e3
Aex = 15e-12
Ku1 = 800e3
anisU = vector(0, 0, 1)
Dind = 3.5e-3
alpha = 0.05

// Thermal bath without fixed integration step FixDt triggers solver diagnostic
Temp = 300
B_ext = vector(0, 0, 0.05)
Run(1e-9)
`;

export interface Workflow4Mx3AuditProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: StudioDisclosureMode;
}

export function Workflow4Mx3Audit(props: Workflow4Mx3AuditProps): JSX.Element {
    const { store, disclosureMode } = props;
    const isAdvanced = disclosureMode === 'advanced';

    const [scriptText, setScriptText] = useState<string>(SAMPLE_AUDIT_MX3_SCRIPT);
    const [auditDemagMode, setAuditDemagMode] = useState<DemagMode>('thin-film');
    const [report, setReport] = useState<Mx3DiagnosticsReport | null>(null);
    const [auditBusy, setAuditBusy] = useState(false);
    const [repairBanner, setRepairBanner] = useState<string | null>(null);
    const [copiedScript, setCopiedScript] = useState(false);
    const [syncedNotice, setSyncedNotice] = useState(false);
    const [showExtractedLocal, setShowExtractedLocal] = useState(false);

    const locale = localeSignal.value;
    const extractedOpen = isAdvanced || showExtractedLocal;

    const handleAnalyze = async (sourceOverride?: string): Promise<void> => {
        const target = sourceOverride ?? scriptText;
        setAuditBusy(true);
        try {
            const nextReport = await analyzeMx3ScriptAsync(target, {
                demagMode: auditDemagMode,
            });
            setReport(nextReport);
        } finally {
            setAuditBusy(false);
        }
    };

    const handleOneClickRepair = async (): Promise<void> => {
        if (!report) return;
        const repaired = applyGuidedMeshRepairToScript(scriptText, report);
        if (!repaired.repaired) {
            setRepairBanner(
                locale === 'zh-CN'
                    ? '当前脚本无需网格替换修复。'
                    : 'No mesh repair replacement was required.',
            );
            return;
        }
        setScriptText(repaired.script);
        setRepairBanner(
            locale === 'zh-CN'
                ? `已在原位完成 7-光滑网格修复（SetGridsize 行: ${repaired.replacedGridLine ?? '新增'}, SetCellsize 行: ${repaired.replacedCellLine ?? '新增'}），并自动重新校验。`
                : `Applied 7-smooth box-preserving mesh repair in-place (SetGridsize line: ${repaired.replacedGridLine ?? 'prepended'}, SetCellsize line: ${repaired.replacedCellLine ?? 'prepended'}) and re-audited.`,
        );
        await handleAnalyze(repaired.script);
    };

    const handleLoadFromStudioStore = async (): Promise<void> => {
        setRepairBanner(null);
        const exported = await store.exportMx3ScriptAsync();
        if (!exported || !exported.valid) {
            setRepairBanner(
                locale === 'zh-CN'
                    ? '主工作室当前参数尚未通过 .mx3 生成门控，请先在任务 1 中确认必填参数。'
                    : 'Current Studio parameters have not passed the .mx3 readiness gate in Task 1 yet.',
            );
            return;
        }
        setScriptText(exported.script);
        await handleAnalyze(exported.script);
    };

    const handleSyncExtractedToStore = (): void => {
        if (!report) return;
        const ext = report.parseResult.extracted;
        if (ext.Msat) store.fields.M_s.setSiValue(ext.Msat.value);
        if (ext.Aex) store.fields.A_ex.setSiValue(ext.Aex.value);
        if (ext.Ku1) store.fields.K_u1.setSiValue(ext.Ku1.value);
        if (ext.Dind) store.fields.D_ind.setSiValue(ext.Dind.value);
        if (ext.Dbulk) store.fields.D_bulk.setSiValue(ext.Dbulk.value);
        if (ext.alpha) store.fields.alpha.setSiValue(ext.alpha.value);
        if (ext.Temp) store.fields.T.setSiValue(ext.Temp.value);
        if (ext.FixDt && ext.FixDt.value > 0) store.fields.dt.setSiValue(ext.FixDt.value);
        if (ext.grid && ext.cellSize) {
            store.applyGuidedMeshValues({
                Nx: ext.grid.Nx,
                Ny: ext.grid.Ny,
                Nz: ext.grid.Nz,
                dx: ext.cellSize.dx,
                dy: ext.cellSize.dy,
                dz: ext.cellSize.dz,
            });
            store.fields.t.setSiValue(ext.grid.Nz * ext.cellSize.dz);
        }
        setSyncedNotice(true);
        setTimeout(() => setSyncedNotice(false), 2000);
    };

    const advisor = report?.guidedMeshAdvisor ?? null;

    return (
        <div class="space-y-4 min-w-0">
            <section class="border border-border rounded bg-background p-4 space-y-4 min-w-0">
                <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-border pb-3">
                    <div class="min-w-0">
                        <h2 class="text-base font-bold m-0 text-foreground">
                            <Bi
                                en="Static MuMax3 (.mx3) Script Auditor & Guided Mesh Repair"
                                zh="本地静态 .mx3 脚本审计器与 7-光滑网格一键修复"
                            />
                        </h2>
                        <div class="text-xs text-text-muted">
                            <Bi
                                en="Browser-local recursive-descent arithmetic parser. Detects 19 physics, cuFFT, thermal, and spintronics pitfalls with 1-based line numbers."
                                zh="纯浏览器本地递归下降算术解析器，支持标量表达式求值、19 类物理与离散化缺陷精确定位及原位网格修复。"
                            />
                        </div>
                    </div>

                    <div class="flex items-center gap-2 flex-wrap shrink-0">
                        <button
                            type="button"
                            onClick={() => {
                                setRepairBanner(null);
                                setScriptText(SAMPLE_AUDIT_MX3_SCRIPT);
                                void handleAnalyze(SAMPLE_AUDIT_MX3_SCRIPT);
                            }}
                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                        >
                            <Bi en="Load Demo .mx3" zh="载入测试脚本" />
                        </button>
                        <button
                            type="button"
                            onClick={() => void handleLoadFromStudioStore()}
                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                        >
                            <Bi en="Load Studio .mx3" zh="载入当前工作室脚本" />
                        </button>
                    </div>
                </div>

                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        void handleAnalyze();
                    }}
                    class="space-y-3"
                >
                    <label htmlFor="v4-mx3-editor" class="block text-xs font-bold text-foreground">
                        <Bi
                            en="Paste or Edit MuMax3 (.mx3) Source Script:"
                            zh="粘贴或编辑 MuMax3 (.mx3) 脚本源码："
                        />
                    </label>
                    <textarea
                        id="v4-mx3-editor"
                        rows={10}
                        value={scriptText}
                        spellcheck={false}
                        onInput={(e) =>
                            setScriptText((e.currentTarget as HTMLTextAreaElement).value)
                        }
                        class="w-full font-mono tabular-nums text-xs p-3 rounded border border-border bg-surface text-foreground focus:border-accent focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                    />

                    <div class="flex items-center justify-between gap-3 flex-wrap">
                        <div class="flex items-center gap-2 flex-wrap">
                            <label htmlFor="v4-audit-demag" class="text-xs text-text-muted">
                                <Bi en="Demag Model:" zh="退磁审计模型：" />
                            </label>
                            <select
                                id="v4-audit-demag"
                                value={auditDemagMode}
                                onChange={(e) =>
                                    setAuditDemagMode(
                                        (e.currentTarget as HTMLSelectElement).value as DemagMode,
                                    )
                                }
                                class="font-mono text-xs px-2 py-1.5 rounded border border-border bg-surface text-foreground"
                            >
                                <option value="thin-film">Thin-Film Limit (dN = 1)</option>
                                <option value="aharoni-prism">Aharoni 3D Box Prism</option>
                            </select>

                            <button
                                type="button"
                                disabled={auditBusy || scriptText.trim().length === 0}
                                onClick={() => void handleAnalyze()}
                                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs disabled:opacity-50`}
                            >
                                <Bi
                                    en="Audit .mx3 Script (19 Checks)"
                                    zh="静态审计 .mx3 脚本（19 项诊断）"
                                />
                            </button>
                        </div>

                        <div class="flex items-center gap-2 flex-wrap">
                            <button
                                type="button"
                                onClick={async () => {
                                    const ok = await copyTextToClipboardSafe(scriptText);
                                    if (ok) {
                                        setCopiedScript(true);
                                        setTimeout(() => setCopiedScript(false), 1400);
                                    }
                                }}
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                            >
                                {copiedScript ? (
                                    <Bi en="Copied" zh="已复制" />
                                ) : (
                                    <Bi en="Copy .mx3" zh="复制脚本" />
                                )}
                            </button>

                            <button
                                type="button"
                                onClick={() =>
                                    downloadBlobSafe({
                                        content: scriptText,
                                        filename: 'audited_simulation.mx3',
                                        mimeType: 'text/plain;charset=utf-8',
                                    })
                                }
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                            >
                                <Bi en="Download .mx3" zh="下载 .mx3" />
                            </button>
                        </div>
                    </div>
                </form>

                {repairBanner ? (
                    <div class="border border-accent rounded p-3 text-xs font-mono text-foreground">
                        [REPAIR LOG] {repairBanner}
                    </div>
                ) : null}
            </section>

            {/* Audit Results & Guided Mesh Advisor */}
            {report !== null ? (
                <div class="space-y-4 min-w-0">
                    <section class="border border-border rounded bg-background p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span
                                class={getMonochromeBadgeClass(
                                    report.counts.error > 0 ? 'fail' : 'pass',
                                )}
                            >
                                [ERRORS: {report.counts.error}]
                            </span>
                            <span
                                class={getMonochromeBadgeClass(
                                    report.counts.warning > 0 ? 'warn' : 'info',
                                )}
                            >
                                [WARNINGS: {report.counts.warning}]
                            </span>
                            <span class={getMonochromeBadgeClass('info')}>
                                [INFO: {report.counts.info}]
                            </span>
                            {report.assumedDefaults.length > 0 ? (
                                <span class="font-mono text-xs text-text-muted">
                                    Defaults: {report.assumedDefaults.join(', ')}
                                </span>
                            ) : null}
                        </div>

                        <button
                            type="button"
                            onClick={handleSyncExtractedToStore}
                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                        >
                            {syncedNotice ? (
                                <Bi en="Synced into Studio Store" zh="已同步至主工作室状态" />
                            ) : (
                                <Bi
                                    en="Import Parameters into Studio"
                                    zh="导入提取参数至主工作室"
                                />
                            )}
                        </button>
                    </section>

                    {advisor !== null && advisor.triggered && advisor.suggestion ? (
                        <section class="border-2 border-dashed border-accent rounded bg-background p-4 space-y-3">
                            <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                                <div class="space-y-0.5 min-w-0">
                                    <div class="flex items-center gap-2 flex-wrap">
                                        <span class={getMonochromeBadgeClass('warn')}>
                                            [GUIDED MESH ADVISOR]
                                        </span>
                                        <h3 class="text-sm font-bold m-0 text-foreground">
                                            <Bi
                                                en="Box-Preserving 7-Smooth Mesh Repair Available"
                                                zh="检测到可一键修复的 7-光滑等盒尺寸网格优化方案"
                                            />
                                        </h3>
                                    </div>
                                    <div class="text-xs text-text-muted font-mono">
                                        Triggers: {advisor.triggerReasons.join(' | ')}
                                    </div>
                                </div>

                                <div class="flex items-center gap-2 flex-wrap shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => void handleOneClickRepair()}
                                        class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs`}
                                    >
                                        <Bi
                                            en="One-Click Repair .mx3 In-Place"
                                            zh="一键原位修复 .mx3 网格"
                                        />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const aft = advisor.suggestion!.after;
                                            store.applyGuidedMeshValues({
                                                Nx: aft.Nx,
                                                Ny: aft.Ny,
                                                Nz: aft.Nz,
                                                dx: aft.dx,
                                                dy: aft.dy,
                                                dz: aft.dz,
                                            });
                                        }}
                                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                                    >
                                        <Bi
                                            en="Apply Mesh to Store"
                                            zh="同步该网格至主状态库"
                                        />
                                    </button>
                                </div>
                            </div>

                            <div class="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono tabular-nums text-xs">
                                <div class="border border-border rounded p-3 space-y-1">
                                    <div class="font-bold text-text-muted">
                                        <Bi
                                            en="BEFORE (Current Script)"
                                            zh="修复前（当前脚本网格）"
                                        />
                                    </div>
                                    <div>
                                        Grid: {advisor.suggestion.before.Nx} x{' '}
                                        {advisor.suggestion.before.Ny} x{' '}
                                        {advisor.suggestion.before.Nz}
                                    </div>
                                    <div>
                                        Cell: {(advisor.suggestion.before.dx * 1e9).toFixed(3)} x{' '}
                                        {(advisor.suggestion.before.dy * 1e9).toFixed(3)} x{' '}
                                        {(advisor.suggestion.before.dz * 1e9).toFixed(3)} nm
                                    </div>
                                    <div>
                                        Grade:{' '}
                                        {advisor.suggestion.before.resolutionGrade.toUpperCase()} |
                                        7-Smooth: {String(advisor.suggestion.before.allSevenSmooth)}{' '}
                                        | VRAM: {advisor.suggestion.before.vramEstimateMB.toFixed(1)}{' '}
                                        MB
                                    </div>
                                </div>

                                <div class="border border-foreground rounded p-3 space-y-1">
                                    <div class="font-bold text-foreground">
                                        <Bi
                                            en="AFTER (7-Smooth Box-Preserving Repair)"
                                            zh="修复后（等盒尺寸 7-光滑网格）"
                                        />
                                    </div>
                                    <div>{advisor.suggestion.mx3Lines.setGridsize}</div>
                                    <div>{advisor.suggestion.mx3Lines.setCellsize}</div>
                                    <div>
                                        Grade:{' '}
                                        {advisor.suggestion.after.resolutionGrade.toUpperCase()} |
                                        7-Smooth: {String(advisor.suggestion.after.allSevenSmooth)}{' '}
                                        | VRAM: {advisor.suggestion.after.vramEstimateMB.toFixed(1)}{' '}
                                        MB
                                    </div>
                                </div>
                            </div>
                        </section>
                    ) : null}

                    {/* Diagnostics List */}
                    <section class="border border-border rounded bg-background p-4 space-y-3">
                        <h3 class="text-sm font-bold m-0 text-foreground">
                            <Bi
                                en="Diagnostics Findings & Remediation Guidance"
                                zh="诊断发现列表与修复指引"
                            />
                        </h3>

                        {report.diagnostics.length === 0 ? (
                            <div class="text-xs font-mono text-foreground">
                                [ALL CLEAR]{' '}
                                <Bi
                                    en="Zero errors, warnings, or advisories detected."
                                    zh="未检出任何物理、网格或求解器异常。"
                                />
                            </div>
                        ) : (
                            <div class="space-y-2.5">
                                {report.diagnostics.map((d, idx) => (
                                    <div
                                        key={`${d.code}-${idx}`}
                                        class={`rounded p-3 bg-background space-y-1 ${
                                            d.severity === 'error'
                                                ? 'border-2 border-solid border-accent'
                                                : d.severity === 'warning'
                                                  ? 'border-2 border-dashed border-accent'
                                                  : 'border border-border'
                                        }`}
                                    >
                                        <div class="flex items-center justify-between gap-2 flex-wrap font-mono tabular-nums text-xs">
                                            <span
                                                class={getMonochromeBadgeClass(
                                                    d.severity === 'error'
                                                        ? 'fail'
                                                        : d.severity === 'warning'
                                                          ? 'warn'
                                                          : 'info',
                                                )}
                                            >
                                                [{d.severity.toUpperCase()}] {d.code}
                                            </span>
                                            <span class="text-text-muted">
                                                {d.line !== null
                                                    ? `Line ${d.line}`
                                                    : 'Global check'}
                                            </span>
                                        </div>
                                        <div class="text-xs font-medium text-foreground">
                                            {d.message}
                                        </div>
                                        <div class="text-xs text-text-muted">
                                            <strong class="font-semibold">Fix: </strong>
                                            {d.remediation}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>

                    {/* Collapsible Extracted Parameters & Skipped Statements */}
                    <CollapsibleSection
                        title={biCopy(
                            'Statically Extracted Parameters & Skipped Statements',
                            '静态提取物理参数与跳过语句记录',
                        )}
                        badgeText={`SKIPPED: ${report.parseResult.skipped.length}`}
                        open={extractedOpen}
                        onToggle={() => setShowExtractedLocal(!extractedOpen)}
                    >
                        <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono tabular-nums text-xs">
                            <div class="border border-border rounded p-2.5">
                                <span class="text-text-muted block">Grid</span>
                                <span class="font-bold text-foreground">
                                    {report.parseResult.extracted.grid
                                        ? `${report.parseResult.extracted.grid.Nx}x${report.parseResult.extracted.grid.Ny}x${report.parseResult.extracted.grid.Nz}`
                                        : 'Unset'}
                                </span>
                            </div>
                            <div class="border border-border rounded p-2.5">
                                <span class="text-text-muted block">Cell [nm]</span>
                                <span class="font-bold text-foreground">
                                    {report.parseResult.extracted.cellSize
                                        ? `${formatDisplayNumber(report.parseResult.extracted.cellSize.dx * 1e9)}x${formatDisplayNumber(report.parseResult.extracted.cellSize.dy * 1e9)}x${formatDisplayNumber(report.parseResult.extracted.cellSize.dz * 1e9)}`
                                        : 'Unset'}
                                </span>
                            </div>
                            <div class="border border-border rounded p-2.5">
                                <span class="text-text-muted block">Msat [A/m]</span>
                                <span class="font-bold text-foreground">
                                    {report.parseResult.extracted.Msat
                                        ? formatDisplayNumber(
                                              report.parseResult.extracted.Msat.value,
                                          )
                                        : 'Unset'}
                                </span>
                            </div>
                            <div class="border border-border rounded p-2.5">
                                <span class="text-text-muted block">Aex [J/m]</span>
                                <span class="font-bold text-foreground">
                                    {report.parseResult.extracted.Aex
                                        ? formatDisplayNumber(
                                              report.parseResult.extracted.Aex.value,
                                          )
                                        : 'Unset'}
                                </span>
                            </div>
                            <div class="border border-border rounded p-2.5">
                                <span class="text-text-muted block">Ku1 [J/m^3]</span>
                                <span class="font-bold text-foreground">
                                    {report.parseResult.extracted.Ku1
                                        ? formatDisplayNumber(
                                              report.parseResult.extracted.Ku1.value,
                                          )
                                        : 'Unset'}
                                </span>
                            </div>
                            <div class="border border-border rounded p-2.5">
                                <span class="text-text-muted block">Dind / Dbulk</span>
                                <span class="font-bold text-foreground">
                                    {report.parseResult.extracted.Dind
                                        ? formatDisplayNumber(
                                              report.parseResult.extracted.Dind.value,
                                          )
                                        : report.parseResult.extracted.Dbulk
                                          ? formatDisplayNumber(
                                                report.parseResult.extracted.Dbulk.value,
                                            )
                                          : '0 / Unset'}
                                </span>
                            </div>
                        </div>

                        {report.parseResult.skipped.length > 0 ? (
                            <div class="border border-dotted border-border rounded p-2.5 space-y-1 font-mono tabular-nums text-xs text-text-muted max-h-40 overflow-y-auto">
                                <div class="font-bold text-foreground">
                                    Skipped / Non-Static Statements (
                                    {report.parseResult.skipped.length}):
                                </div>
                                {report.parseResult.skipped.map((sk, idx) => (
                                    <div key={idx}>
                                        L{sk.line} [{sk.reason}]: {sk.statement}
                                    </div>
                                ))}
                            </div>
                        ) : null}
                    </CollapsibleSection>
                </div>
            ) : null}
        </div>
    );
}
