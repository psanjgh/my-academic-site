/**
 * Module Tab 05: Static `.mx3` Script Parser, 19-Code Physics Diagnostics,
 * One-Click Guided Mesh Repair & 118-Element SQUID/VSM Magnetometry Lab
 * (`src/components/calculator/v1/TabMx3Squid.tsx`).
 *
 * Pure static recursive-descent AST inspection without dynamic code execution.
 * Uses `analyzeMx3ScriptAsync`, `applyGuidedMeshRepairToScript`,
 * `parseChemicalFormulaAsync`, and `convertExperimentalMagnetizationAsync` via `lazyEngines.ts`.
 */

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    analyzeMx3ScriptAsync,
    applyGuidedMeshRepairToScript,
    biCopy,
    convertExperimentalMagnetizationAsync,
    downloadBlobSafe,
    localeSignal,
    parseChemicalFormulaAsync,
    pickBilingual,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import type { Mx3DiagnosticsReport } from '../../../utils/micromag/diagnostics.ts';
import type {
    ExperimentalConversionMode,
    ExperimentalMagneticInputSource,
    ExperimentalMagnetizationInput,
    ExperimentalMagnetizationOutput,
    ParsedFormulaResult,
} from '../../../utils/micromag/experiment.ts';
import type { DemagMode } from '../../../utils/micromag/types.ts';
import {
    BTN_MICRO,
    BTN_PRIMARY,
    BTN_SECONDARY,
    KpiCard,
    StatusBadge,
} from './SharedPrimitives.tsx';
import { copyToClipboardSafe, formatScalarReadout } from './v1Types.ts';

export interface TabMx3SquidProps {
    readonly store: CalculatorStore;
}

const SAMPLE_MX3_WITH_ISSUES = `// Sample Pt/Co chiral thin-film MuMax3 script (contains intentional audit findings)
Nx := 250
Ny := 250
Nz := 1
SetGridsize(Nx, Ny, Nz)
SetCellsize(2.5e-9, 2.5e-9, 0.6e-9)

Msat = 580e3
Aex = 15e-12
Ku1 = 800e3
anisU = vector(0, 0, 1)
Dind = 3.5e-3
alpha = 0.3

Temp = 300
B_ext = vector(0, 0, 50)
Run(1e-9)
`;

function parseOptPositive(raw: string): number | undefined {
    const t = raw.trim();
    if (!t) return undefined;
    const n = Number(t);
    return Number.isFinite(n) && n > 0 ? n : undefined;
}

function parseOptNonNegative(raw: string): number | undefined {
    const t = raw.trim();
    if (!t) return undefined;
    const n = Number(t);
    return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function SquidUnifiedInput(props: {
    readonly id: string;
    readonly labelEn: string;
    readonly labelZh: string;
    readonly unit?: string;
    readonly value: string;
    readonly placeholder?: string;
    readonly inputMode?: 'text' | 'decimal';
    readonly onInput: (val: string) => void;
}): JSX.Element {
    return (
        <div class="flex flex-col gap-1 min-w-0">
            <div class="flex items-center justify-between gap-1.5 min-w-0">
                <label
                    for={props.id}
                    class="text-xs text-text-muted leading-tight cursor-pointer min-w-0"
                >
                    <Bi en={props.labelEn} zh={props.labelZh} />
                </label>
                {props.unit ? (
                    <span class="shrink-0 inline-flex items-center bg-background text-text-muted border border-border rounded px-1.5 py-0.5 font-mono text-[11px] leading-tight select-none">
                        {props.unit}
                    </span>
                ) : null}
            </div>
            <input
                id={props.id}
                type="text"
                inputMode={props.inputMode ?? 'decimal'}
                value={props.value}
                placeholder={props.placeholder}
                onInput={(e) => props.onInput(e.currentTarget.value)}
                class="w-full min-w-0 bg-background text-foreground border border-border rounded px-2.5 py-1.5 font-mono tabular-nums text-sm font-semibold focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
            />
        </div>
    );
}

export function TabMx3Squid(props: TabMx3SquidProps): JSX.Element {
    const { store } = props;
    const unitMode = store.unitSystem.value;

    // --- Panel A: .mx3 Script Audit & Guided Repair State ---
    const [mx3Script, setMx3Script] = useState(SAMPLE_MX3_WITH_ISSUES);
    const [auditDemag, setAuditDemag] = useState<DemagMode>('thin-film');
    const [auditReport, setAuditReport] = useState<Mx3DiagnosticsReport | null>(null);
    const [auditBusy, setAuditBusy] = useState(false);
    const [repairNotice, setRepairNotice] = useState<string | null>(null);
    const [copiedRepaired, setCopiedRepaired] = useState(false);

    // --- Panel B: SQUID / VSM 118-Element Converter State ---
    const [formulaDraft, setFormulaDraft] = useState('Fe3GaTe2');
    const [manualWmDraft, setManualWmDraft] = useState('');
    const [nMagDraft, setNMagDraft] = useState('3');
    const [convMode, setConvMode] = useState<ExperimentalConversionMode>('unit-cell');
    const [rhoDraft, setRhoDraft] = useState('6.82');
    const [zFuDraft, setZFuDraft] = useState('2');
    const [vUcA3Draft, setVUcA3Draft] = useState('238.5');
    const [areaMm2Draft, setAreaMm2Draft] = useState('4.0');
    const [thickNmDraft, setThickNmDraft] = useState('12.0');
    const [useVdwLayers, setUseVdwLayers] = useState(false);
    const [layerCountDraft, setLayerCountDraft] = useState('10');
    const [monoNmDraft, setMonoNmDraft] = useState('0.815');
    const [magSource, setMagSource] = useState<ExperimentalMagneticInputSource>('mu_atom_bohr');
    const [magValueDraft, setMagValueDraft] = useState('1.68');

    const [formulaRes, setFormulaRes] = useState<ParsedFormulaResult | null>(null);
    const [squidOut, setSquidOut] = useState<ExperimentalMagnetizationOutput | null>(null);
    const [squidBusy, setSquidBusy] = useState(false);
    const [appliedMsNotice, setAppliedMsNotice] = useState(false);

    const handleAnalyzeMx3 = async (scriptOverride?: string): Promise<void> => {
        const target = scriptOverride ?? mx3Script;
        setAuditBusy(true);
        setRepairNotice(null);
        try {
            const rep = await analyzeMx3ScriptAsync(target, { demagMode: auditDemag });
            setAuditReport(rep);
        } finally {
            setAuditBusy(false);
        }
    };

    const handleLoadLiveMx3 = async (): Promise<void> => {
        const exp = await store.exportMx3ScriptAsync();
        if (exp && exp.valid) {
            setMx3Script(exp.script);
            await handleAnalyzeMx3(exp.script);
        }
    };

    const handleUploadMx3File = async (file: File | undefined): Promise<void> => {
        if (!file) return;
        const text = await file.text();
        setMx3Script(text);
        await handleAnalyzeMx3(text);
    };

    const handleRepairMx3InPlace = async (): Promise<void> => {
        if (!auditReport) return;
        const repaired = applyGuidedMeshRepairToScript(mx3Script, auditReport);
        if (repaired.repaired) {
            setMx3Script(repaired.script);
            setRepairNotice(
                `Repaired SetGridsize (line ${repaired.replacedGridLine ?? 'prepended'}) & SetCellsize (line ${repaired.replacedCellLine ?? 'prepended'}).`,
            );
            await handleAnalyzeMx3(repaired.script);
        }
    };

    const handleImportExtractedToCalculator = (): void => {
        if (!auditReport) return;
        const ext = auditReport.parseResult.extracted;
        const f = store.fields;
        if (ext.Msat) f.M_s.setSiValue(ext.Msat.value);
        if (ext.Aex) f.A_ex.setSiValue(ext.Aex.value);
        if (ext.Ku1) f.K_u1.setSiValue(ext.Ku1.value);
        if (ext.Dind) f.D_ind.setSiValue(ext.Dind.value);
        if (ext.Dbulk) f.D_bulk.setSiValue(ext.Dbulk.value);
        if (ext.alpha) f.alpha.setSiValue(ext.alpha.value);
        if (ext.Temp) f.T.setSiValue(ext.Temp.value);
        if (ext.FixDt) f.dt.setSiValue(ext.FixDt.value);
        if (ext.grid && ext.cellSize) {
            store.applyGuidedMeshValues({
                Nx: ext.grid.Nx,
                Ny: ext.grid.Ny,
                Nz: ext.grid.Nz,
                dx: ext.cellSize.dx,
                dy: ext.cellSize.dy,
                dz: ext.cellSize.dz,
            });
            if (ext.grid.Nz === 1) {
                f.t.setSiValue(ext.cellSize.dz);
            }
        }
        if (ext.pbc) {
            f.PBC_x.setSiValue(ext.pbc.rx);
            f.PBC_y.setSiValue(ext.pbc.ry);
            f.PBC_z.setSiValue(ext.pbc.rz);
        }
    };

    const handleRunSquidConversion = async (): Promise<void> => {
        setSquidBusy(true);
        setAppliedMsNotice(false);
        try {
            const cleanFormula = formulaDraft.trim();
            const manualWm = parseOptPositive(manualWmDraft);
            if (cleanFormula) {
                const fParsed = await parseChemicalFormulaAsync(cleanFormula, manualWm);
                setFormulaRes(fParsed);
            } else {
                setFormulaRes(null);
            }

            const magVal = parseOptNonNegative(magValueDraft);
            if (magVal === undefined) {
                setSquidOut(null);
                return;
            }

            const nMag = parseOptPositive(nMagDraft);
            const rho = parseOptPositive(rhoDraft);
            const zFu = parseOptPositive(zFuDraft);
            const vUcA3 = parseOptPositive(vUcA3Draft);
            const areaMm2 = parseOptPositive(areaMm2Draft);
            const thickNm = parseOptPositive(thickNmDraft);
            const layers = parseOptPositive(layerCountDraft);
            const monoNm = parseOptPositive(monoNmDraft);

            const input: ExperimentalMagnetizationInput = {
                mode: convMode,
                ...(cleanFormula ? { formula: cleanFormula } : {}),
                ...(manualWm !== undefined ? { W_m_g_mol: manualWm } : {}),
                ...(nMag !== undefined ? { n_mag: nMag } : {}),
                ...(convMode === 'mass-density' && rho !== undefined
                    ? { rho_g_cm3: rho }
                    : {}),
                ...((convMode === 'unit-cell' || convMode === 'mass-density') &&
                zFu !== undefined &&
                vUcA3 !== undefined
                    ? { Z_fu: zFu, V_uc_A3: vUcA3 }
                    : {}),
                ...(convMode === 'unit-cell' && rho !== undefined
                    ? { rho_g_cm3: rho }
                    : {}),
                ...(convMode === 'thin-film' && areaMm2 !== undefined
                    ? { area_m2: areaMm2 * 1e-6 }
                    : {}),
                ...(convMode === 'thin-film' && !useVdwLayers && thickNm !== undefined
                    ? { thickness_m: thickNm * 1e-9 }
                    : {}),
                ...(convMode === 'thin-film' &&
                useVdwLayers &&
                layers !== undefined &&
                monoNm !== undefined
                    ? {
                          layerCount: layers,
                          monolayerThickness_m: monoNm * 1e-9,
                      }
                    : {}),
                ...(magSource === 'M_mass_emu_g' ? { M_mass_emu_g: magVal } : {}),
                ...(magSource === 'M_mol_emu_mol' ? { M_mol_emu_mol: magVal } : {}),
                ...(magSource === 'mu_fu_bohr' ? { mu_fu_bohr: magVal } : {}),
                ...(magSource === 'mu_atom_bohr' ? { mu_atom_bohr: magVal } : {}),
                ...(magSource === 'M_s_A_m' ? { M_s_A_m: magVal } : {}),
                ...(magSource === 'M_s_emu_cm3' ? { M_s_emu_cm3: magVal } : {}),
                ...(magSource === 'mu0_Ms_T' ? { mu0_Ms_T: magVal } : {}),
                ...(magSource === 'fourPiMs_G' ? { fourPiMs_G: magVal } : {}),
                ...(magSource === 'm_total_emu' ? { m_total_emu: magVal } : {}),
            };

            const out = await convertExperimentalMagnetizationAsync(input);
            setSquidOut(out);
        } finally {
            setSquidBusy(false);
        }
    };

    return (
        <div
            id="v1-panel-mx3-squid"
            role="tabpanel"
            aria-labelledby="v1-tab-mx3-squid"
            class="space-y-5 min-w-0"
        >
            {/* ==============================================================
                PANEL A: Static .mx3 Parser, 19-Code Physics Audit & Repair
               ============================================================== */}
            <section class="border border-border rounded bg-background overflow-hidden">
                <div class="px-4 py-2.5 bg-background border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div class="space-y-0.5 min-w-0">
                        <h2 class="text-sm font-bold m-0">
                            <Bi
                                en="1. Local MuMax3 (.mx3) Static Parser, 19-Code Physics Audit & Guided Mesh Repair"
                                zh="1. 本地 MuMax3 (.mx3) 静态语法解析、19 类物理陷阱审计与一键网格修复"
                            />
                        </h2>
                        <div class="text-xs text-text-muted">
                            <Bi
                                en="100% browser-local recursive-descent static analyzer (zero code execution). Flags undersampled cells, non-7-smooth cuFFT grids, missing FixDt, B_ext Tesla typos, and register collisions."
                                zh="纯本地静态递归下降解析（零动态执行）。自动定位网格欠采样、非 7-smooth 尺寸、热涨落漏设 FixDt、特斯拉单位误写及自旋力矩寄存器冲突。"
                            />
                        </div>
                    </div>

                    <div class="flex items-center gap-1.5 flex-wrap shrink-0">
                        <button
                            type="button"
                            onClick={() => setMx3Script(SAMPLE_MX3_WITH_ISSUES)}
                            class={BTN_MICRO}
                        >
                            <Bi en="Load Audit Demo" zh="载入含缺陷示例" />
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                void handleLoadLiveMx3();
                            }}
                            class={BTN_MICRO}
                        >
                            <Bi en="Pull Live Calculator .mx3" zh="载入当前计算器 .mx3" />
                        </button>
                        <label class={`${BTN_MICRO} cursor-pointer`}>
                            <Bi en="Open .mx3 File" zh="打开本地 .mx3" />
                            <input
                                type="file"
                                accept=".mx3,.txt"
                                onChange={(e) => {
                                    void handleUploadMx3File(e.currentTarget.files?.[0]);
                                }}
                                class="hidden"
                            />
                        </label>
                    </div>
                </div>

                <div class="p-4 grid grid-cols-1 xl:grid-cols-12 gap-4">
                    {/* Script Editor Column */}
                    <div class="xl:col-span-6 space-y-2.5 min-w-0">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <span class="text-xs font-mono text-text-muted">Demag:</span>
                                {(['thin-film', 'aharoni-prism'] as const).map((dm) => (
                                    <button
                                        key={dm}
                                        type="button"
                                        onClick={() => setAuditDemag(dm)}
                                        class={auditDemag === dm ? BTN_PRIMARY : BTN_MICRO}
                                    >
                                        {dm}
                                    </button>
                                ))}
                            </div>
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <button
                                    type="button"
                                    onClick={() => {
                                        void copyToClipboardSafe(mx3Script).then((ok) => {
                                            if (ok) {
                                                setCopiedRepaired(true);
                                                setTimeout(() => setCopiedRepaired(false), 1400);
                                            }
                                        });
                                    }}
                                    class={BTN_MICRO}
                                >
                                    {copiedRepaired ? (
                                        '[COPIED]'
                                    ) : (
                                        <Bi en="Copy" zh="复制" />
                                    )}
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        downloadBlobSafe({
                                            content: mx3Script,
                                            filename: 'audited_script.mx3',
                                            mimeType: 'text/plain;charset=utf-8',
                                        })
                                    }
                                    class={BTN_MICRO}
                                >
                                    <Bi en="Download .mx3" zh="下载 .mx3" />
                                </button>
                                <button
                                    type="button"
                                    disabled={auditBusy}
                                    onClick={() => {
                                        void handleAnalyzeMx3();
                                    }}
                                    class={BTN_PRIMARY}
                                >
                                    <Bi
                                        en={auditBusy ? 'Auditing...' : 'Analyze .mx3 Script'}
                                        zh={auditBusy ? '正在审计...' : '执行 .mx3 物理审计'}
                                    />
                                </button>
                            </div>
                        </div>

                        <textarea
                            rows={14}
                            value={mx3Script}
                            onInput={(e) => setMx3Script(e.currentTarget.value)}
                            spellcheck={false}
                            aria-label="MuMax3 script source editor"
                            class="w-full min-w-0 bg-background text-foreground border border-border rounded p-2.5 font-mono tabular-nums text-xs leading-relaxed focus:border-accent focus:outline-none"
                        />

                        {repairNotice ? (
                            <div class="border border-accent rounded bg-background p-2 text-xs font-mono tabular-nums text-accent">
                                [REPAIRED] {repairNotice}
                            </div>
                        ) : null}
                    </div>

                    {/* Diagnostics & One-Click Guided Mesh Advisor Column */}
                    <div class="xl:col-span-6 space-y-3 min-w-0">
                        {!auditReport ? (
                            <div class="border border-dashed border-border rounded bg-background p-6 text-center text-xs text-text-muted">
                                <Bi
                                    en="Paste or upload a .mx3 script and click 'Analyze .mx3 Script' to run the 19-code diagnostics and Guided Mesh Advisor."
                                    zh="粘贴或打开 .mx3 脚本后点击“执行 .mx3 物理审计”，运行 19 类静态物理诊断与网格修复顾问。"
                                />
                            </div>
                        ) : (
                            <>
                                {/* Summary Bar */}
                                <div class="border border-border rounded bg-background p-2.5 flex items-center justify-between gap-2 flex-wrap">
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <StatusBadge
                                            tier={auditReport.counts.error > 0 ? 'fail' : 'pass'}
                                            prefix="ERRORS"
                                            label={String(auditReport.counts.error)}
                                        />
                                        <StatusBadge
                                            tier={auditReport.counts.warning > 0 ? 'warn' : 'pass'}
                                            prefix="WARNINGS"
                                            label={String(auditReport.counts.warning)}
                                        />
                                        <StatusBadge
                                            tier="na"
                                            prefix="INFO"
                                            label={String(auditReport.counts.info)}
                                        />
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleImportExtractedToCalculator}
                                        class={BTN_SECONDARY}
                                    >
                                        <Bi
                                            en="Import Parameters to Calculator"
                                            zh="将解析参数导入主计算器"
                                        />
                                    </button>
                                </div>

                                {/* Guided Mesh Advisor One-Click Repair Box */}
                                {auditReport.guidedMeshAdvisor?.triggered &&
                                auditReport.guidedMeshAdvisor.suggestion ? (
                                    <div class="border-2 border-foreground rounded bg-background p-3 space-y-2.5 text-xs min-w-0">
                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                            <StatusBadge
                                                tier="warn"
                                                prefix="GUIDED MESH REPAIR READY"
                                            />
                                            <div class="flex items-center gap-1.5 flex-wrap">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        void handleRepairMx3InPlace();
                                                    }}
                                                    class={BTN_PRIMARY}
                                                >
                                                    <Bi
                                                        en="Repair .mx3 In-Place"
                                                        zh="一键原地修复 .mx3 脚本"
                                                    />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const sug =
                                                            auditReport.guidedMeshAdvisor
                                                                ?.suggestion;
                                                        if (sug) {
                                                            store.applyGuidedMeshValues(sug.after);
                                                        }
                                                    }}
                                                    class={BTN_SECONDARY}
                                                >
                                                    <Bi
                                                        en="Apply Mesh to Calculator"
                                                        zh="同步网格至主计算器"
                                                    />
                                                </button>
                                            </div>
                                        </div>

                                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono tabular-nums text-[11px]">
                                            <div class="border border-border rounded bg-background p-2">
                                                <div class="text-text-muted">BEFORE</div>
                                                <div>
                                                    {
                                                        auditReport.guidedMeshAdvisor.suggestion
                                                            .before.Nx
                                                    }{' '}
                                                    x{' '}
                                                    {
                                                        auditReport.guidedMeshAdvisor.suggestion
                                                            .before.Ny
                                                    }{' '}
                                                    x{' '}
                                                    {
                                                        auditReport.guidedMeshAdvisor.suggestion
                                                            .before.Nz
                                                    }{' '}
                                                    (
                                                    {
                                                        auditReport.guidedMeshAdvisor.suggestion
                                                            .before.resolutionGrade
                                                    }
                                                    , smooth=
                                                    {String(
                                                        auditReport.guidedMeshAdvisor.suggestion
                                                            .before.allSevenSmooth,
                                                    )}
                                                    )
                                                </div>
                                            </div>
                                            <div class="border border-accent rounded bg-background p-2">
                                                <div class="text-accent font-bold">
                                                    AFTER (Box-Preserving 7-Smooth)
                                                </div>
                                                <div>
                                                    {
                                                        auditReport.guidedMeshAdvisor.suggestion
                                                            .after.Nx
                                                    }{' '}
                                                    x{' '}
                                                    {
                                                        auditReport.guidedMeshAdvisor.suggestion
                                                            .after.Ny
                                                    }{' '}
                                                    x{' '}
                                                    {
                                                        auditReport.guidedMeshAdvisor.suggestion
                                                            .after.Nz
                                                    }{' '}
                                                    (~
                                                    {formatScalarReadout(
                                                        auditReport.guidedMeshAdvisor.suggestion
                                                            .after.vramEstimateMB,
                                                        3,
                                                    )}{' '}
                                                    MB VRAM)
                                                </div>
                                            </div>
                                        </div>

                                        <pre class="m-0 p-2 border border-border rounded bg-background font-mono tabular-nums text-[11px] overflow-x-auto">
                                            {auditReport.guidedMeshAdvisor.suggestion.mx3Snippet}
                                        </pre>
                                    </div>
                                ) : null}

                                {/* 19-Code Diagnostic Items */}
                                <div class="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                                    {auditReport.diagnostics.length === 0 ? (
                                        <div class="border border-accent rounded bg-background p-3 text-xs font-mono text-accent">
                                            [PASS] Zero physics or discretization findings detected.
                                        </div>
                                    ) : (
                                        auditReport.diagnostics.map((d, idx) => (
                                            <div
                                                key={`${d.code}-${idx}`}
                                                class={`rounded p-2.5 space-y-1 text-xs ${
                                                    d.severity === 'error'
                                                        ? 'border-2 border-foreground'
                                                        : d.severity === 'warning'
                                                          ? 'border border-dashed border-foreground'
                                                          : 'border border-border'
                                                }`}
                                            >
                                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                                    <StatusBadge
                                                        tier={
                                                            d.severity === 'error'
                                                                ? 'fail'
                                                                : d.severity === 'warning'
                                                                  ? 'warn'
                                                                  : 'na'
                                                        }
                                                        prefix={d.severity.toUpperCase()}
                                                        label={d.code}
                                                    />
                                                    {d.line !== null ? (
                                                        <span class="font-mono tabular-nums text-[11px] text-text-muted">
                                                            Line {d.line}
                                                        </span>
                                                    ) : null}
                                                </div>
                                                <div class="font-medium text-foreground">
                                                    {d.message}
                                                </div>
                                                <div class="text-text-muted">{d.remediation}</div>
                                            </div>
                                        ))
                                    )}
                                </div>

                                {auditReport.parseResult.skipped.length > 0 ? (
                                    <details class="border border-border rounded bg-background p-2 text-xs">
                                        <summary class="font-mono tabular-nums text-[11px] cursor-pointer">
                                            <Bi
                                                en={`Skipped runtime / control-flow statements (${auditReport.parseResult.skipped.length})`}
                                                zh={`已跳过的运行时 / 控制流语句 (${auditReport.parseResult.skipped.length})`}
                                            />
                                        </summary>
                                        <div class="mt-2 space-y-1 font-mono tabular-nums text-[11px] text-text-muted max-h-28 overflow-y-auto">
                                            {auditReport.parseResult.skipped.map((sk, idx) => (
                                                <div key={idx}>
                                                    L{sk.line} [{sk.reason}]: {sk.statement}
                                                </div>
                                            ))}
                                        </div>
                                    </details>
                                ) : null}
                            </>
                        )}
                    </div>
                </div>
            </section>

            {/* ==============================================================
                PANEL B: SQUID / VSM 118-Element Chemical Formula & Magnetometry
               ============================================================== */}
            <section class="border border-border rounded bg-background overflow-hidden">
                <div class="px-4 py-2.5 bg-background border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div class="space-y-0.5 min-w-0">
                        <h2 class="text-sm font-bold m-0">
                            <Bi
                                en="2. SQUID / VSM Magnetometry & 118-Element Chemical Formula Converter"
                                zh="2. SQUID / VSM 实验磁矩单位换算与 118 元素化学式摩尔质量解析器"
                            />
                        </h2>
                        <div class="text-xs text-text-muted">
                            <Bi
                                en="Converts emu/g, emu/mol, mu_B/f.u., mu_B/atom, and 2D flake total emu moments bidirectionally into continuum M_s [A/m] with XRD density cross-checks."
                                zh="支持分数计量比化学式（如 Fe2.85GeTe2），将实验 emu/g、mu_B/atom 或二维薄片总磁矩 emu 双向换算为微磁饱和磁化强度 M_s [A/m]，并校验 XRD 理论密度偏差。"
                            />
                        </div>
                    </div>

                    <button
                        type="button"
                        disabled={squidBusy}
                        onClick={() => {
                            void handleRunSquidConversion();
                        }}
                        class={`${BTN_PRIMARY} shrink-0`}
                    >
                        <Bi
                            en={squidBusy ? 'Converting...' : 'Convert Magnetometry'}
                            zh={squidBusy ? '正在换算...' : '执行实验磁矩换算'}
                        />
                    </button>
                </div>

                <div class="p-4 space-y-4">
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            void handleRunSquidConversion();
                        }}
                        class="grid grid-cols-1 lg:grid-cols-3 gap-3.5"
                    >
                        {/* Column 1: Formula & Multiplicity */}
                        <div class="border border-border rounded bg-background p-3.5 space-y-2.5 min-w-0">
                            <div class="text-xs font-bold text-foreground">
                                <Bi
                                    en="A. Composition & Magnetic Atoms"
                                    zh="A. 化学组成与磁性原子数"
                                />
                            </div>
                            <SquidUnifiedInput
                                id="v1-sq-formula"
                                labelEn="Chemical Formula (118 IUPAC)"
                                labelZh="化学式 (118 种 IUPAC 元素)"
                                inputMode="text"
                                value={formulaDraft}
                                placeholder="e.g. Fe3GaTe2, Y3Fe5O12"
                                onInput={setFormulaDraft}
                            />
                            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
                                <SquidUnifiedInput
                                    id="v1-sq-nmag"
                                    labelEn="Magnetic atoms n_mag"
                                    labelZh="磁性原子数 n_mag"
                                    unit="atoms/f.u."
                                    value={nMagDraft}
                                    onInput={setNMagDraft}
                                />
                                <SquidUnifiedInput
                                    id="v1-sq-wm"
                                    labelEn="Manual Molar Mass"
                                    labelZh="手动摩尔质量"
                                    unit="g/mol"
                                    value={manualWmDraft}
                                    placeholder="Auto"
                                    onInput={setManualWmDraft}
                                />
                            </div>
                        </div>

                        {/* Column 2: Volume Conversion Path */}
                        <div class="border border-border rounded bg-background p-3.5 space-y-2.5 min-w-0">
                            <div class="text-xs font-bold text-foreground">
                                <Bi en="B. Volume Normalization Path" zh="B. 体积归一化路径" />
                            </div>
                            <div class="flex items-center gap-1 flex-wrap">
                                {(
                                    [
                                        {
                                            id: 'unit-cell',
                                            en: 'Unit Cell',
                                            zh: '晶体单胞',
                                        },
                                        {
                                            id: 'mass-density',
                                            en: 'Density rho',
                                            zh: '质量密度',
                                        },
                                        {
                                            id: 'thin-film',
                                            en: '2D Flake / Film',
                                            zh: '二维薄片/薄膜',
                                        },
                                        {
                                            id: 'molar-only',
                                            en: 'Molar Only',
                                            zh: '仅摩尔换算',
                                        },
                                    ] as const
                                ).map((m) => (
                                    <button
                                        key={m.id}
                                        type="button"
                                        onClick={() => setConvMode(m.id)}
                                        class={convMode === m.id ? BTN_PRIMARY : BTN_MICRO}
                                    >
                                        <Bi en={m.en} zh={m.zh} />
                                    </button>
                                ))}
                            </div>

                            {convMode === 'unit-cell' || convMode === 'mass-density' ? (
                                <div class="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2">
                                    <SquidUnifiedInput
                                        id="v1-sq-rho"
                                        labelEn="Density rho"
                                        labelZh="质量密度 rho"
                                        unit="g/cm^3"
                                        value={rhoDraft}
                                        onInput={setRhoDraft}
                                    />
                                    <SquidUnifiedInput
                                        id="v1-sq-z"
                                        labelEn="Formula Z_fu"
                                        labelZh="单胞化学式数 Z_fu"
                                        value={zFuDraft}
                                        onInput={setZFuDraft}
                                    />
                                    <SquidUnifiedInput
                                        id="v1-sq-v"
                                        labelEn="Volume V_uc"
                                        labelZh="晶胞体积 V_uc"
                                        unit="A^3"
                                        value={vUcA3Draft}
                                        onInput={setVUcA3Draft}
                                    />
                                </div>
                            ) : null}

                            {convMode === 'thin-film' ? (
                                <div class="space-y-2">
                                    <label class="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={useVdwLayers}
                                            onChange={(e) =>
                                                setUseVdwLayers(e.currentTarget.checked)
                                            }
                                            class="accent-accent"
                                        />
                                        <Bi
                                            en="Specify by vdW layer count N_L * d_mono"
                                            zh="按范德华层数 N_L * d_mono 指定厚度"
                                        />
                                    </label>
                                    <div class="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2">
                                        <SquidUnifiedInput
                                            id="v1-sq-area"
                                            labelEn="Area"
                                            labelZh="样品面积"
                                            unit="mm^2"
                                            value={areaMm2Draft}
                                            onInput={setAreaMm2Draft}
                                        />
                                        {useVdwLayers ? (
                                            <>
                                                <SquidUnifiedInput
                                                    id="v1-sq-nl"
                                                    labelEn="Layers N_L"
                                                    labelZh="层数 N_L"
                                                    value={layerCountDraft}
                                                    onInput={setLayerCountDraft}
                                                />
                                                <SquidUnifiedInput
                                                    id="v1-sq-dmono"
                                                    labelEn="Monolayer d"
                                                    labelZh="单层厚度 d"
                                                    unit="nm"
                                                    value={monoNmDraft}
                                                    onInput={setMonoNmDraft}
                                                />
                                            </>
                                        ) : (
                                            <div class="sm:col-span-2 lg:col-span-1">
                                                <SquidUnifiedInput
                                                    id="v1-sq-tnm"
                                                    labelEn="Thickness t"
                                                    labelZh="薄膜厚度 t"
                                                    unit="nm"
                                                    value={thickNmDraft}
                                                    onInput={setThickNmDraft}
                                                />
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ) : null}
                        </div>

                        {/* Column 3: Measured Magnetic Input */}
                        <div class="border border-border rounded bg-background p-3.5 space-y-2.5 min-w-0">
                            <div class="text-xs font-bold text-foreground">
                                <Bi en="C. Measured Magnetometry Value" zh="C. 实验测量磁矩输入" />
                            </div>
                            <div class="flex flex-col gap-1 min-w-0">
                                <label
                                    class="text-xs text-text-muted leading-snug"
                                    for="v1-sq-src"
                                >
                                    <Bi
                                        en="Input Quantity & Unit"
                                        zh="实验输入物理量与单位"
                                    />
                                </label>
                                <select
                                    id="v1-sq-src"
                                    value={magSource}
                                    onChange={(e) =>
                                        setMagSource(
                                            e.currentTarget
                                                .value as ExperimentalMagneticInputSource,
                                        )
                                    }
                                    class="w-full min-w-0 bg-background text-foreground border border-border rounded px-2.5 py-1.5 font-mono text-xs focus:border-accent focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
                                >
                                    <option value="mu_atom_bohr">
                                        {pickBilingual(
                                            {
                                                en: 'mu_atom [mu_B / magnetic atom]',
                                                zh: '单磁性原子磁矩 mu_atom [mu_B/atom]',
                                            },
                                            localeSignal.value,
                                        )}
                                    </option>
                                    <option value="mu_fu_bohr">
                                        {pickBilingual(
                                            {
                                                en: 'mu_fu [mu_B / formula unit]',
                                                zh: '化学式单元磁矩 mu_fu [mu_B/f.u.]',
                                            },
                                            localeSignal.value,
                                        )}
                                    </option>
                                    <option value="M_mass_emu_g">
                                        {pickBilingual(
                                            {
                                                en: 'Specific Magnetization [emu/g]',
                                                zh: '质量比磁化强度 [emu/g]',
                                            },
                                            localeSignal.value,
                                        )}
                                    </option>
                                    <option value="M_mol_emu_mol">
                                        {pickBilingual(
                                            {
                                                en: 'Molar Magnetization [emu/mol]',
                                                zh: '摩尔磁化强度 [emu/mol]',
                                            },
                                            localeSignal.value,
                                        )}
                                    </option>
                                    <option value="m_total_emu">
                                        {pickBilingual(
                                            {
                                                en: 'Total Sample Dipole Moment [emu]',
                                                zh: '样品总磁偶极矩 m_total [emu]',
                                            },
                                            localeSignal.value,
                                        )}
                                    </option>
                                    <option value="M_s_emu_cm3">Volume M_s [emu/cm^3]</option>
                                    <option value="M_s_A_m">Continuum M_s [A/m]</option>
                                    <option value="mu0_Ms_T">
                                        Polarization B_s = mu_0 * M_s [T]
                                    </option>
                                    <option value="fourPiMs_G">Gaussian 4 * pi * M_s [G]</option>
                                </select>
                            </div>
                            <SquidUnifiedInput
                                id="v1-sq-val"
                                labelEn="Measured Numerical Value"
                                labelZh="实验测量数值"
                                value={magValueDraft}
                                onInput={setMagValueDraft}
                            />
                        </div>
                    </form>

                    {/* Formula Elemental Breakdown */}
                    {formulaRes ? (
                        formulaRes.valid ? (
                            <div class="border border-border rounded bg-background p-2.5 flex items-center justify-between gap-2 flex-wrap text-xs font-mono tabular-nums">
                                <div>
                                    <span class="text-accent font-bold">{formulaRes.formula}</span>:
                                    W_m ={' '}
                                    <strong>
                                        {formatScalarReadout(formulaRes.molarMass_g_mol.value, 6)}
                                    </strong>{' '}
                                    g/mol (
                                    {formatScalarReadout(
                                        formulaRes.totalAtomsPerFormulaUnit.value,
                                        4,
                                    )}{' '}
                                    atoms/f.u.)
                                </div>
                                <div class="flex items-center gap-2 flex-wrap text-[11px] text-text-muted">
                                    {formulaRes.elements.map((el) => (
                                        <span
                                            key={el.symbol}
                                            class="border border-border bg-background rounded px-1.5 py-0.5"
                                        >
                                            {el.symbol} (Z={el.atomicNumber}):{' '}
                                            {formatScalarReadout(el.countPerFormulaUnit, 4)} (
                                            {el.massPercent.toFixed(1)} wt%)
                                        </span>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <div class="border-2 border-foreground rounded p-2 text-xs font-mono">
                                [FORMULA ERROR] {formulaRes.error}
                            </div>
                        )
                    ) : null}

                    {/* Magnetometry Conversion Output Matrix */}
                    {squidOut ? (
                        squidOut.valid ? (
                            <div class="space-y-3 pt-3 border-t border-border">
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    <div class="flex items-center gap-2 flex-wrap">
                                        <StatusBadge
                                            tier="pass"
                                            prefix="CONVERTED"
                                            label={squidOut.resolvedMode ?? 'ok'}
                                        />
                                        {squidOut.densityDiscrepancyWarning ? (
                                            <StatusBadge
                                                tier="warn"
                                                prefix="XRD DENSITY MISMATCH > 2%"
                                            />
                                        ) : null}
                                        {appliedMsNotice ? (
                                            <StatusBadge
                                                tier="accent"
                                                prefix="M_s APPLIED TO CALCULATOR"
                                            />
                                        ) : null}
                                    </div>

                                    {squidOut.M_s_A_m.status === 'ok' &&
                                    squidOut.M_s_A_m.value !== null &&
                                    squidOut.M_s_A_m.value > 0 ? (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (
                                                    squidOut.M_s_A_m.value !== null &&
                                                    squidOut.M_s_A_m.value > 0
                                                ) {
                                                    store.fields.M_s.setSiValue(
                                                        squidOut.M_s_A_m.value,
                                                    );
                                                    if (
                                                        squidOut.filmThickness_m.status === 'ok' &&
                                                        squidOut.filmThickness_m.value !== null &&
                                                        squidOut.filmThickness_m.value > 0
                                                    ) {
                                                        store.fields.t.setSiValue(
                                                            squidOut.filmThickness_m.value,
                                                        );
                                                    }
                                                    setAppliedMsNotice(true);
                                                }
                                            }}
                                            class={BTN_PRIMARY}
                                        >
                                            <Bi
                                                en="Apply Converted M_s to Calculator"
                                                zh="一键将换算 M_s 写入主计算器"
                                            />
                                        </button>
                                    ) : null}
                                </div>

                                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                    <KpiCard
                                        symbol="M_s (SI)"
                                        label={biCopy('MuMax3 Msat', '微磁饱和磁化强度')}
                                        quantity={squidOut.M_s_A_m}
                                        siUnit="A/m"
                                        engUnit="kA/m"
                                        unitSystem={unitMode}
                                    />
                                    <KpiCard
                                        symbol="M_s (CGS)"
                                        label={biCopy('CGS Volume M_s', 'CGS 体积磁化强度')}
                                        quantity={squidOut.M_s_emu_cm3}
                                        siUnit="emu/cm^3"
                                        unitSystem="si"
                                    />
                                    <KpiCard
                                        symbol="mu_0 M_s"
                                        label={biCopy('Saturation B_s', '饱和磁极化强度')}
                                        quantity={squidOut.mu0_Ms_T}
                                        siUnit="T"
                                        engUnit="mT"
                                        unitSystem={unitMode}
                                    />
                                    <KpiCard
                                        symbol="4*pi*M_s"
                                        label={biCopy('Gaussian Induction', '高斯磁感应')}
                                        quantity={squidOut.fourPiMs_G}
                                        siUnit="G"
                                        unitSystem="si"
                                    />
                                    <KpiCard
                                        symbol="M_mass"
                                        label={biCopy('Mass Magnetization', '质量磁化强度')}
                                        quantity={squidOut.M_mass_emu_g}
                                        siUnit="emu/g"
                                        unitSystem="si"
                                    />
                                    <KpiCard
                                        symbol="mu_fu"
                                        label={biCopy('Moment / f.u.', '每化学式单元磁矩')}
                                        quantity={squidOut.mu_fu_bohr}
                                        siUnit="mu_B"
                                        unitSystem="si"
                                    />
                                    <KpiCard
                                        symbol="mu_atom"
                                        label={biCopy('Moment / Mag Atom', '单磁性原子磁矩')}
                                        quantity={squidOut.mu_per_mag_atom_bohr}
                                        siUnit="mu_B"
                                        unitSystem="si"
                                    />
                                    <KpiCard
                                        symbol="rho_XRD"
                                        label={biCopy('XRD Density', '理论晶胞密度')}
                                        quantity={squidOut.rho_xrd_g_cm3}
                                        siUnit="g/cm^3"
                                        unitSystem="si"
                                    />
                                </div>

                                {squidOut.warnings.length > 0 ? (
                                    <div class="border border-dashed border-foreground rounded p-2 text-xs font-mono space-y-0.5">
                                        {squidOut.warnings.map((w, idx) => (
                                            <div key={idx}>[WARN] {w}</div>
                                        ))}
                                    </div>
                                ) : null}
                            </div>
                        ) : (
                            <div class="border-2 border-foreground rounded p-2.5 text-xs font-mono">
                                [CONVERSION ERROR] {squidOut.error}
                            </div>
                        )
                    ) : null}
                </div>
            </section>
        </div>
    );
}
