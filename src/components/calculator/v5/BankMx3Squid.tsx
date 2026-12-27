import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    analyzeMx3ScriptAsync,
    applyGuidedMeshRepairToScript,
    biCopy,
    convertExperimentalMagnetizationAsync,
    formatDisplayNumber,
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
import { ConsoleBadge, CopyTextButton } from './consoleShared.tsx';

export interface BankMx3SquidProps {
    readonly store: CalculatorStore;
}

const SAMPLE_DIAGNOSTIC_MX3 = `// Sample MuMax3 setup with non-7-smooth grid & coarse lateral cell step
SetGridsize(130, 130, 1)
SetCellsize(4.5e-9, 4.5e-9, 0.6e-9)
Msat = 580e3
Aex = 15e-12
Ku1 = 0.8e6
anisU = vector(0, 0, 1)
Dind = 3.0e-3
alpha = 0.3
Temp = 300
m = neelskyrmion(1, -1)
run(1e-9)`;

export function BankMx3Squid(props: BankMx3SquidProps): JSX.Element {
    const { store } = props;
    const locale = localeSignal.value;
    const isWide = store.wideView.value;

    // -----------------------------------------------------------------------
    // 4A. Local .mx3 Parser, 19-Code Diagnostics & Guided Mesh Repair
    // -----------------------------------------------------------------------
    const [mx3Script, setMx3Script] = useState(SAMPLE_DIAGNOSTIC_MX3);
    const [mx3Report, setMx3Report] = useState<Mx3DiagnosticsReport | null>(null);
    const [mx3Busy, setMx3Busy] = useState(false);
    const [repairNote, setRepairNote] = useState<string | null>(null);

    const handleAnalyzeMx3 = async (targetScript?: string): Promise<void> => {
        const src = targetScript ?? mx3Script;
        setMx3Busy(true);
        try {
            const rep = await analyzeMx3ScriptAsync(src, {
                demagMode: store.demagMode.value,
            });
            setMx3Report(rep);
        } finally {
            setMx3Busy(false);
        }
    };

    const handleLoadConsoleMx3 = async (): Promise<void> => {
        setMx3Busy(true);
        try {
            const exported = await store.exportMx3ScriptAsync();
            if (exported && exported.valid) {
                setMx3Script(exported.script);
                setRepairNote(null);
                const rep = await analyzeMx3ScriptAsync(exported.script, {
                    demagMode: store.demagMode.value,
                });
                setMx3Report(rep);
            }
        } finally {
            setMx3Busy(false);
        }
    };

    const handleOneClickRepairMx3 = async (): Promise<void> => {
        if (!mx3Report) return;
        const repaired = applyGuidedMeshRepairToScript(mx3Script, mx3Report);
        if (repaired.repaired) {
            setMx3Script(repaired.script);
            setRepairNote(
                `Repaired SetGridsize (line ${repaired.replacedGridLine ?? 'prepended'}) & SetCellsize (line ${repaired.replacedCellLine ?? 'prepended'}) in-place.`,
            );
            await handleAnalyzeMx3(repaired.script);
        }
    };

    // -----------------------------------------------------------------------
    // 4B. SQUID / VSM 118-Element Chemical Formula & Magnetometry Converter
    // -----------------------------------------------------------------------
    const [formulaStr, setFormulaStr] = useState('Fe3GaTe2');
    const [manualWm, setManualWm] = useState('');
    const [nMagStr, setNMagStr] = useState('3');
    const [formulaRes, setFormulaRes] = useState<ParsedFormulaResult | null>(null);

    const [expMode, setExpMode] = useState<ExperimentalConversionMode>('mass-density');
    const [rhoStr, setRhoStr] = useState('6.81');
    const [zFuStr, setZFuStr] = useState('2');
    const [vUcA3Str, setVUcA3Str] = useState('246.5');
    const [areaMm2Str, setAreaMm2Str] = useState('4.0');
    const [thinFilmUseLayers, setThinFilmUseLayers] = useState(false);
    const [filmThickNmStr, setFilmThickNmStr] = useState('12.0');
    const [layerCountStr, setLayerCountStr] = useState('10');
    const [monoThickNmStr, setMonoThickNmStr] = useState('0.81');

    const [magSource, setMagSource] =
        useState<ExperimentalMagneticInputSource>('M_mass_emu_g');
    const [magValueStr, setMagValueStr] = useState('55.4');
    const [expOut, setExpOut] = useState<ExperimentalMagnetizationOutput | null>(null);
    const [squidBusy, setSquidBusy] = useState(false);

    const handleParseFormula = async (): Promise<void> => {
        setSquidBusy(true);
        try {
            const wmNum = manualWm.trim() ? Number(manualWm) : undefined;
            const parsed = await parseChemicalFormulaAsync(
                formulaStr,
                wmNum !== undefined && Number.isFinite(wmNum) && wmNum > 0 ? wmNum : undefined,
            );
            setFormulaRes(parsed);
        } finally {
            setSquidBusy(false);
        }
    };

    const handleConvertSquid = async (): Promise<void> => {
        setSquidBusy(true);
        try {
            const wmNum = manualWm.trim() ? Number(manualWm) : undefined;
            const nMagNum = nMagStr.trim() ? Number(nMagStr) : undefined;
            const valNum = Number(magValueStr);

            const input: ExperimentalMagnetizationInput = {
                mode: expMode,
                ...(formulaStr.trim() ? { formula: formulaStr.trim() } : {}),
                ...(wmNum !== undefined && Number.isFinite(wmNum) && wmNum > 0
                    ? { W_m_g_mol: wmNum }
                    : {}),
                ...(nMagNum !== undefined && Number.isFinite(nMagNum) && nMagNum > 0
                    ? { n_mag: nMagNum }
                    : {}),
            };

            if (expMode === 'mass-density') {
                const rho = Number(rhoStr);
                if (Number.isFinite(rho) && rho > 0) input.rho_g_cm3 = rho;
            } else if (expMode === 'unit-cell') {
                const z = Number(zFuStr);
                const vA3 = Number(vUcA3Str);
                const rho = rhoStr.trim() ? Number(rhoStr) : NaN;
                if (Number.isFinite(z) && z > 0) input.Z_fu = z;
                if (Number.isFinite(vA3) && vA3 > 0) input.V_uc_A3 = vA3;
                if (Number.isFinite(rho) && rho > 0) input.rho_g_cm3 = rho;
            } else if (expMode === 'thin-film') {
                const areaMm2 = Number(areaMm2Str);
                if (Number.isFinite(areaMm2) && areaMm2 > 0) {
                    input.area_m2 = areaMm2 * 1e-6;
                }
                if (thinFilmUseLayers) {
                    const lc = Number(layerCountStr);
                    const monoNm = Number(monoThickNmStr);
                    if (Number.isFinite(lc) && lc > 0) input.layerCount = lc;
                    if (Number.isFinite(monoNm) && monoNm > 0)
                        input.monolayerThickness_m = monoNm * 1e-9;
                } else {
                    const tNm = Number(filmThickNmStr);
                    if (Number.isFinite(tNm) && tNm > 0) input.thickness_m = tNm * 1e-9;
                }
            }

            if (Number.isFinite(valNum)) {
                input[magSource] = valNum;
            }

            const converted = await convertExperimentalMagnetizationAsync(input);
            setExpOut(converted);
            if (converted.parsedFormula) {
                setFormulaRes(converted.parsedFormula);
            }
        } finally {
            setSquidBusy(false);
        }
    };

    return (
        <div
            id="v5-panel-mx3-squid"
            role="tabpanel"
            aria-labelledby="v5-tab-mx3-squid"
            class={
                isWide
                    ? 'grid grid-cols-1 xl:grid-cols-2 gap-3 items-start min-w-0'
                    : 'grid grid-cols-1 gap-3 items-start min-w-0'
            }
        >
            {/* ==============================================================
                SECTION 4A: Local .mx3 Parser, 19-Code Diagnostics & Repair
               ============================================================== */}
            <section class="border border-border rounded bg-background divide-y divide-border min-w-0 overflow-hidden">
                <div class="px-2.5 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap">
                    <span class="font-mono text-xs font-bold uppercase text-foreground">
                        <Bi
                            en="TOOL_4A // Local .mx3 Parser, 19-Code Audit & Mesh Repair"
                            zh="TOOL_4A // 本地 .mx3 脚本解析、19 项物理诊断与网格修复"
                        />
                    </span>
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <button
                            type="button"
                            onClick={() => void handleLoadConsoleMx3()}
                            disabled={mx3Busy || !store.promotionReadiness.mx3Codegen.value.ready}
                            class="border border-border rounded bg-background px-2 py-0.5 font-mono text-[11px] text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                        >
                            <Bi en="Load Console .mx3" zh="载入控制台脚本" />
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setMx3Script(SAMPLE_DIAGNOSTIC_MX3);
                                setRepairNote(null);
                            }}
                            class="border border-border rounded bg-background px-2 py-0.5 font-mono text-[11px] text-text-muted hover:border-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Sample Coarse .mx3" zh="示例粗网格脚本" />
                        </button>
                        <button
                            type="button"
                            onClick={() => void handleAnalyzeMx3()}
                            disabled={mx3Busy}
                            class="bg-accent text-background border border-accent rounded px-2.5 py-0.5 font-mono text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                        >
                            <Bi
                                en={mx3Busy ? 'Auditing...' : 'Analyze .mx3 Script'}
                                zh={mx3Busy ? '诊断中...' : '诊断 .mx3 脚本'}
                            />
                        </button>
                    </div>
                </div>

                <div class="p-2.5 space-y-2 bg-background">
                    <textarea
                        rows={10}
                        value={mx3Script}
                        spellcheck={false}
                        aria-label={pickBilingual(
                            biCopy('MuMax3 .mx3 script source', 'MuMax3 .mx3 脚本源码'),
                            locale,
                        )}
                        onInput={(e) =>
                            setMx3Script((e.currentTarget as HTMLTextAreaElement).value)
                        }
                        class="w-full rounded border border-border bg-background p-2 font-mono text-xs leading-relaxed text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                    />
                    <div class="flex items-center justify-between gap-2 flex-wrap font-mono text-[11px]">
                        <span class="text-text-muted">
                            <Bi
                                en="100% client-side static AST scanner (zero network upload)."
                                zh="100% 浏览器本地静态语法与量纲扫描（零网络上传）。"
                            />
                        </span>
                        <CopyTextButton
                            copyText={mx3Script}
                            label={<Bi en="[COPY SCRIPT]" zh="[复制脚本]" />}
                        />
                    </div>
                </div>

                {repairNote ? (
                    <div class="px-2.5 py-1.5 font-mono text-[11px] text-accent bg-background break-words">
                        [REPAIRED] {repairNote}
                    </div>
                ) : null}

                {mx3Report ? (
                    <div class="divide-y divide-border font-mono text-xs tabular-nums bg-background">
                        <div class="px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap">
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <ConsoleBadge
                                    prefix={`ERRORS:${mx3Report.counts.error}`}
                                    tone={mx3Report.counts.error > 0 ? 'fail' : 'ok'}
                                />
                                <ConsoleBadge
                                    prefix={`WARNINGS:${mx3Report.counts.warning}`}
                                    tone={mx3Report.counts.warning > 0 ? 'warn' : 'ok'}
                                />
                                <ConsoleBadge
                                    prefix={`INFO:${mx3Report.counts.info}`}
                                    tone="muted"
                                />
                            </div>
                            {mx3Report.assumedDefaults.length > 0 ? (
                                <span class="text-[11px] text-text-muted break-words">
                                    Defaults: {mx3Report.assumedDefaults.join(', ')}
                                </span>
                            ) : null}
                        </div>

                        {mx3Report.guidedMeshAdvisor?.triggered &&
                        mx3Report.guidedMeshAdvisor.suggestion ? (
                            <div class="p-2.5 space-y-2 bg-background border-l-2 border-l-accent">
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <ConsoleBadge
                                            prefix="GUIDED MESH ADVISOR"
                                            tone="warn"
                                        />
                                        <span class="font-semibold text-foreground">
                                            <Bi
                                                en="7-Smooth Box-Preserving Mesh Repair Available"
                                                zh="可应用保持盒子尺寸不变的 7-Smooth 网格修复方案"
                                            />
                                        </span>
                                    </div>
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <button
                                            type="button"
                                            onClick={() => void handleOneClickRepairMx3()}
                                            class="bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                                        >
                                            <Bi
                                                en="Repair .mx3 In-Place"
                                                zh="一键就地修复 .mx3"
                                            />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const aft =
                                                    mx3Report.guidedMeshAdvisor?.suggestion?.after;
                                                if (aft) {
                                                    store.applyGuidedMeshValues({
                                                        Nx: aft.Nx,
                                                        Ny: aft.Ny,
                                                        Nz: aft.Nz,
                                                        dx: aft.dx,
                                                        dy: aft.dy,
                                                        dz: aft.dz,
                                                    });
                                                }
                                            }}
                                            class="border border-border rounded bg-background px-2 py-1 text-xs font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                        >
                                            <Bi
                                                en="Sync Mesh to Console"
                                                zh="同步网格至主寄存器"
                                            />
                                        </button>
                                    </div>
                                </div>

                                <div class="overflow-x-auto border border-border rounded">
                                    <table class="w-full border-collapse text-[11px] text-left">
                                        <thead class="border-b border-border bg-surface text-foreground">
                                            <tr class="divide-x divide-border">
                                                <th class="px-2 py-1">
                                                    <Bi en="State" zh="状态" />
                                                </th>
                                                <th class="px-2 py-1">
                                                    <Bi en="Grid (Nx,Ny,Nz)" zh="格点数" />
                                                </th>
                                                <th class="px-2 py-1">
                                                    <Bi en="Cell [nm]" zh="步长 [nm]" />
                                                </th>
                                                <th class="px-2 py-1">
                                                    <Bi en="Grade / Smooth" zh="评级 / 7-Smooth" />
                                                </th>
                                                <th class="px-2 py-1">VRAM</th>
                                            </tr>
                                        </thead>
                                        <tbody class="divide-y divide-border bg-background">
                                            {[
                                                {
                                                    tag: 'BEFORE',
                                                    snap: mx3Report.guidedMeshAdvisor.suggestion
                                                        .before,
                                                },
                                                {
                                                    tag: 'AFTER',
                                                    snap: mx3Report.guidedMeshAdvisor.suggestion
                                                        .after,
                                                },
                                            ].map(({ tag, snap }) => (
                                                <tr key={tag} class="divide-x divide-border">
                                                    <td class="px-2 py-1 font-bold">{tag}</td>
                                                    <td class="px-2 py-1">
                                                        {snap.Nx} x {snap.Ny} x {snap.Nz}
                                                    </td>
                                                    <td class="px-2 py-1">
                                                        {formatDisplayNumber(snap.dx * 1e9)} x{' '}
                                                        {formatDisplayNumber(snap.dy * 1e9)} x{' '}
                                                        {formatDisplayNumber(snap.dz * 1e9)}
                                                    </td>
                                                    <td class="px-2 py-1">
                                                        {snap.resolutionGrade.toUpperCase()} /{' '}
                                                        {snap.allSevenSmooth ? '7-SM' : 'NON-SM'}
                                                    </td>
                                                    <td class="px-2 py-1">
                                                        {snap.vramEstimateMB.toFixed(2)} MB
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        ) : null}

                        {mx3Report.diagnostics.length > 0 ? (
                            <div class="overflow-x-auto">
                                <table class="w-full border-collapse text-[11px] text-left">
                                    <thead class="border-b border-border bg-surface text-foreground uppercase">
                                        <tr class="divide-x divide-border">
                                            <th class="px-2 py-1">
                                                <Bi en="Severity / Code" zh="级别 / 编号" />
                                            </th>
                                            <th class="px-2 py-1">
                                                <Bi en="Line" zh="行号" />
                                            </th>
                                            <th class="px-2 py-1">
                                                <Bi
                                                    en="Diagnostic & Remediation"
                                                    zh="诊断信息与修复建议"
                                                />
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody class="divide-y divide-border bg-background">
                                        {mx3Report.diagnostics.map((item, idx) => (
                                            <tr
                                                key={`${item.code}-${idx}`}
                                                class="divide-x divide-border align-top"
                                            >
                                                <td class="px-2 py-1.5 whitespace-nowrap">
                                                    <ConsoleBadge
                                                        prefix={item.severity.toUpperCase()}
                                                        tone={
                                                            item.severity === 'error'
                                                                ? 'fail'
                                                                : item.severity === 'warning'
                                                                  ? 'warn'
                                                                  : 'muted'
                                                        }
                                                    />
                                                    <div class="mt-0.5 font-semibold text-foreground">
                                                        {item.code}
                                                    </div>
                                                </td>
                                                <td class="px-2 py-1.5 whitespace-nowrap text-text-muted">
                                                    {item.line !== null ? `L${item.line}` : '--'}
                                                </td>
                                                <td class="px-2 py-1.5 space-y-0.5">
                                                    <div class="text-foreground break-words">
                                                        {item.message}
                                                    </div>
                                                    <div class="text-text-muted break-words">
                                                        FIX: {item.remediation}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <div class="p-2.5 text-foreground">
                                <ConsoleBadge
                                    prefix="ALL CHECKS PASSED"
                                    tone="ok"
                                    className="mr-2"
                                />
                                <Bi
                                    en="Zero diagnostic errors or warnings found in this .mx3 script."
                                    zh="当前 .mx3 脚本未检出任何离散化、量纲或寄存器冲突告警。"
                                />
                            </div>
                        )}
                    </div>
                ) : null}
            </section>

            {/* ==============================================================
                SECTION 4B: SQUID / VSM 118-Element Chemical Formula & Converter
               ============================================================== */}
            <section class="border border-border rounded bg-background divide-y divide-border min-w-0 overflow-hidden">
                <div class="px-2.5 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap">
                    <span class="font-mono text-xs font-bold uppercase text-foreground">
                        <Bi
                            en="TOOL_4B // SQUID / VSM 118-Element Magnetometry -> SI M_s"
                            zh="TOOL_4B // SQUID / VSM 118 元素化学式与磁强计双向 SI 换算"
                        />
                    </span>
                    <button
                        type="button"
                        onClick={() => void handleConvertSquid()}
                        disabled={squidBusy}
                        class="bg-accent text-background border border-accent rounded px-3 py-0.5 font-mono text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                    >
                        <Bi
                            en={squidBusy ? 'Converting...' : 'Convert Magnetometry'}
                            zh={squidBusy ? '换算中...' : '执行磁矩单位换算'}
                        />
                    </button>
                </div>

                {/* Step 1: 118-Element Chemical Formula & Multiplicity */}
                <div class="p-2.5 space-y-2 font-mono text-xs tabular-nums bg-background">
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 items-end text-[11px]">
                        <label class="space-y-0.5 min-w-0">
                            <span class="text-text-muted block">
                                <Bi en="Chemical Formula (118 IUPAC)" zh="化学式 (支持小数与括号)" />
                            </span>
                            <input
                                type="text"
                                value={formulaStr}
                                onInput={(e) =>
                                    setFormulaStr((e.currentTarget as HTMLInputElement).value)
                                }
                                placeholder="e.g. Fe3GaTe2, Y3Fe5O12"
                                class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            />
                        </label>
                        <label class="space-y-0.5 min-w-0">
                            <span class="text-text-muted block">
                                <Bi en="Manual W_m [g/mol]" zh="手动摩尔质量 [g/mol] (可选)" />
                            </span>
                            <input
                                type="text"
                                value={manualWm}
                                onInput={(e) =>
                                    setManualWm((e.currentTarget as HTMLInputElement).value)
                                }
                                placeholder="Auto IUPAC"
                                class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            />
                        </label>
                        <label class="space-y-0.5 min-w-0">
                            <span class="text-text-muted block">
                                <Bi en="Magnetic Atoms n_mag / f.u." zh="单分子磁性原子数 n_mag" />
                            </span>
                            <input
                                type="text"
                                value={nMagStr}
                                onInput={(e) =>
                                    setNMagStr((e.currentTarget as HTMLInputElement).value)
                                }
                                class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            />
                        </label>
                        <div>
                            <button
                                type="button"
                                onClick={() => void handleParseFormula()}
                                disabled={squidBusy}
                                class="w-full border border-border rounded bg-background px-2 py-1 text-xs font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                            >
                                <Bi en="Parse Formula" zh="解析化学式" />
                            </button>
                        </div>
                    </div>

                    {formulaRes ? (
                        formulaRes.valid ? (
                            <div class="border border-border rounded overflow-x-auto text-[11px]">
                                <div class="border-b border-border bg-background px-2 py-1 flex items-center justify-between gap-2 flex-wrap">
                                    <span>
                                        <strong>{formulaRes.formula}</strong>: W_m ={' '}
                                        {formulaRes.molarMass_g_mol.value !== null
                                            ? `${formulaRes.molarMass_g_mol.value.toFixed(4)} g/mol`
                                            : 'N/A'}
                                        {formulaRes.isManualMolarMassOverride
                                            ? ' (Manual Override)'
                                            : ' (IUPAC 118)'}
                                    </span>
                                    <span class="text-text-muted">
                                        Atoms/f.u. ={' '}
                                        {formulaRes.totalAtomsPerFormulaUnit.value !== null
                                            ? formatDisplayNumber(
                                                  formulaRes.totalAtomsPerFormulaUnit.value,
                                              )
                                            : 'N/A'}
                                    </span>
                                </div>
                                <table class="w-full border-collapse text-left">
                                    <thead class="border-b border-border bg-surface text-foreground">
                                        <tr class="divide-x divide-border">
                                            <th class="px-2 py-0.5">
                                                <Bi en="Element (Z)" zh="元素 (Z)" />
                                            </th>
                                            <th class="px-2 py-0.5">
                                                <Bi en="Stoich" zh="计量比" />
                                            </th>
                                            <th class="px-2 py-0.5">
                                                <Bi en="At. Weight [g/mol]" zh="原子量 [g/mol]" />
                                            </th>
                                            <th class="px-2 py-0.5">
                                                <Bi en="Mass %" zh="质量占比" />
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody class="divide-y divide-border bg-background">
                                        {formulaRes.elements.map((el) => (
                                            <tr key={el.symbol} class="divide-x divide-border">
                                                <td class="px-2 py-0.5 font-semibold">
                                                    {el.symbol} (Z={el.atomicNumber})
                                                </td>
                                                <td class="px-2 py-0.5">
                                                    {formatDisplayNumber(el.countPerFormulaUnit)}
                                                </td>
                                                <td class="px-2 py-0.5">
                                                    {el.atomicWeight_g_mol.toFixed(4)}
                                                </td>
                                                <td class="px-2 py-0.5">
                                                    {el.massPercent.toFixed(2)}%
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        ) : (
                            <div class="text-[11px] text-foreground border-l-2 border-l-foreground pl-2">
                                [FORMULA ERROR] {formulaRes.error}
                            </div>
                        )
                    ) : null}
                </div>

                {/* Step 2: Volume Conversion Path & Primary Magnetic Input */}
                <div class="p-2.5 space-y-2.5 font-mono text-xs tabular-nums bg-background">
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="text-[11px] text-text-muted uppercase">
                            <Bi en="PATH:" zh="换算路径:" />
                        </span>
                        {(
                            [
                                {
                                    id: 'mass-density',
                                    label: biCopy('1: Mass Density rho', '1: 质量密度 rho'),
                                },
                                {
                                    id: 'unit-cell',
                                    label: biCopy('2: Unit Cell (Z, V_uc)', '2: 晶胞参数 (Z, V_uc)'),
                                },
                                {
                                    id: 'thin-film',
                                    label: biCopy('3: Thin Film / Flake', '3: 薄膜 / 二维薄片'),
                                },
                                {
                                    id: 'molar-only',
                                    label: biCopy('4: Molar / Moment Only', '4: 仅摩尔 / 单原子磁矩'),
                                },
                            ] as const
                        ).map((pm) => (
                            <button
                                key={pm.id}
                                type="button"
                                onClick={() => setExpMode(pm.id)}
                                class={`rounded border px-2 py-0.5 text-[11px] focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                    expMode === pm.id
                                        ? 'bg-accent text-background border-accent font-bold'
                                        : 'bg-background border-border text-foreground hover:border-accent'
                                }`}
                            >
                                <Bi text={pm.label} />
                            </button>
                        ))}
                    </div>

                    {expMode === 'mass-density' ? (
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                            <label class="space-y-0.5 min-w-0">
                                <span class="text-text-muted block">
                                    <Bi en="Mass Density rho [g/cm^3]" zh="质量密度 rho [g/cm^3]" />
                                </span>
                                <input
                                    type="text"
                                    value={rhoStr}
                                    onInput={(e) =>
                                        setRhoStr((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                                />
                            </label>
                        </div>
                    ) : null}

                    {expMode === 'unit-cell' ? (
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                            <label class="space-y-0.5 min-w-0">
                                <span class="text-text-muted block">
                                    <Bi en="Z_fu [f.u./cell]" zh="晶胞分子数 Z_fu" />
                                </span>
                                <input
                                    type="text"
                                    value={zFuStr}
                                    onInput={(e) =>
                                        setZFuStr((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                                />
                            </label>
                            <label class="space-y-0.5 min-w-0">
                                <span class="text-text-muted block">
                                    <Bi en="V_uc [Angstrom^3]" zh="晶胞体积 V_uc [A^3]" />
                                </span>
                                <input
                                    type="text"
                                    value={vUcA3Str}
                                    onInput={(e) =>
                                        setVUcA3Str((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                                />
                            </label>
                            <label class="space-y-0.5 min-w-0">
                                <span class="text-text-muted block">
                                    <Bi en="Exp. rho [g/cm^3] (opt)" zh="实测密度 rho (可选)" />
                                </span>
                                <input
                                    type="text"
                                    value={rhoStr}
                                    onInput={(e) =>
                                        setRhoStr((e.currentTarget as HTMLInputElement).value)
                                    }
                                    placeholder="Check vs XRD"
                                    class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                                />
                            </label>
                        </div>
                    ) : null}

                    {expMode === 'thin-film' ? (
                        <div class="space-y-2 text-[11px]">
                            <div class="flex items-center gap-2 flex-wrap">
                                <button
                                    type="button"
                                    onClick={() => setThinFilmUseLayers(false)}
                                    class={`rounded border bg-background px-2 py-0.5 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                        !thinFilmUseLayers
                                            ? 'border-foreground font-bold text-foreground'
                                            : 'border-border text-text-muted'
                                    }`}
                                >
                                    <Bi en="Direct Thickness [nm]" zh="直接厚度 [nm]" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setThinFilmUseLayers(true)}
                                    class={`rounded border bg-background px-2 py-0.5 focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                        thinFilmUseLayers
                                            ? 'border-foreground font-bold text-foreground'
                                            : 'border-border text-text-muted'
                                    }`}
                                >
                                    <Bi
                                        en="vdW Layer Count * Monolayer [nm]"
                                        zh="范德华层数 * 单层厚度 [nm]"
                                    />
                                </button>
                            </div>
                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <label class="space-y-0.5 min-w-0">
                                    <span class="text-text-muted block">
                                        <Bi en="Lateral Area [mm^2]" zh="样品面积 [mm^2]" />
                                    </span>
                                    <input
                                        type="text"
                                        value={areaMm2Str}
                                        onInput={(e) =>
                                            setAreaMm2Str(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                                    />
                                </label>
                                {!thinFilmUseLayers ? (
                                    <label class="space-y-0.5 min-w-0">
                                        <span class="text-text-muted block">
                                            <Bi en="Thickness t [nm]" zh="薄膜厚度 t [nm]" />
                                        </span>
                                        <input
                                            type="text"
                                            value={filmThickNmStr}
                                            onInput={(e) =>
                                                setFilmThickNmStr(
                                                    (e.currentTarget as HTMLInputElement).value,
                                                )
                                            }
                                            class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                                        />
                                    </label>
                                ) : (
                                    <>
                                        <label class="space-y-0.5 min-w-0">
                                            <span class="text-text-muted block">
                                                <Bi en="Layer Count N" zh="层数 N" />
                                            </span>
                                            <input
                                                type="text"
                                                value={layerCountStr}
                                                onInput={(e) =>
                                                    setLayerCountStr(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                                            />
                                        </label>
                                        <label class="space-y-0.5 min-w-0">
                                            <span class="text-text-muted block">
                                                <Bi en="Monolayer t_1L [nm]" zh="单层厚 t_1L [nm]" />
                                            </span>
                                            <input
                                                type="text"
                                                value={monoThickNmStr}
                                                onInput={(e) =>
                                                    setMonoThickNmStr(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                                            />
                                        </label>
                                    </>
                                )}
                            </div>
                        </div>
                    ) : null}

                    {/* Measured Magnetometry Input Quantity */}
                    <div class="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end text-[11px]">
                        <label class="sm:col-span-7 space-y-0.5 min-w-0">
                            <span class="text-text-muted block">
                                <Bi
                                    en="Measured Magnetometry Input Quantity"
                                    zh="实验测得磁矩 / 磁化输入量"
                                />
                            </span>
                            <select
                                value={magSource}
                                onChange={(e) =>
                                    setMagSource(
                                        (e.currentTarget as HTMLSelectElement)
                                            .value as ExperimentalMagneticInputSource,
                                    )
                                }
                                class="w-full rounded border border-border bg-background px-2 py-1 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            >
                                <option value="M_mass_emu_g">
                                    Specific Magnetization M_mass [emu/g === A*m^2/kg]
                                </option>
                                <option value="M_mol_emu_mol">
                                    Molar Magnetization M_mol [emu/mol]
                                </option>
                                <option value="mu_fu_bohr">
                                    Formula-Unit Moment mu_fu [mu_B / f.u.]
                                </option>
                                <option value="mu_atom_bohr">
                                    Atomic Moment mu_atom [mu_B / magnetic atom]
                                </option>
                                <option value="m_total_emu">
                                    Total Dipole Moment m_total [emu] (Path 3 Thin Film)
                                </option>
                                <option value="M_s_emu_cm3">
                                    Volume Magnetization M_s [emu/cm^3] (CGS)
                                </option>
                                <option value="M_s_A_m">
                                    Continuum Saturation M_s [A/m] (SI / MuMax3 Msat)
                                </option>
                                <option value="mu0_Ms_T">
                                    Saturation Induction B_s = mu_0*M_s [T]
                                </option>
                                <option value="fourPiMs_G">
                                    Gaussian Saturation 4*pi*M_s [G]
                                </option>
                            </select>
                        </label>

                        <label class="sm:col-span-5 space-y-0.5 min-w-0">
                            <span class="text-text-muted block">
                                <Bi en="Measured Value" zh="实测数值" />
                            </span>
                            <input
                                type="text"
                                value={magValueStr}
                                onInput={(e) =>
                                    setMagValueStr((e.currentTarget as HTMLInputElement).value)
                                }
                                class="w-full min-w-[6.75rem] rounded border border-border bg-background px-2 py-1 text-xs tabular-nums text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                            />
                        </label>
                    </div>
                </div>

                {/* Step 3: Bidirectional SI / CGS Readout Matrix + One-Click Apply M_s */}
                {expOut ? (
                    expOut.valid ? (
                        <div class="divide-y divide-border font-mono text-xs tabular-nums bg-background">
                            <div class="px-2.5 py-2 flex items-center justify-between gap-2 flex-wrap">
                                <div class="flex items-center gap-1.5 flex-wrap">
                                    <ConsoleBadge
                                        prefix={`PATH:${(expOut.resolvedMode ?? 'ok').toUpperCase()}`}
                                        tone="ok"
                                    />
                                    {expOut.M_s_A_m.status === 'ok' &&
                                    expOut.M_s_A_m.value !== null ? (
                                        <span class="font-bold text-foreground">
                                            M_s = {formatDisplayNumber(expOut.M_s_A_m.value * 1e-3)}{' '}
                                            kA/m ({formatDisplayNumber(expOut.M_s_A_m.value)} A/m)
                                        </span>
                                    ) : null}
                                </div>

                                {expOut.M_s_A_m.status === 'ok' && expOut.M_s_A_m.value !== null ? (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            store.fields.M_s.setSiValue(expOut.M_s_A_m.value)
                                        }
                                        class="bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent cursor-pointer"
                                    >
                                        <Bi
                                            en="Apply M_s to Console"
                                            zh="一键将 M_s 写入主寄存器"
                                        />
                                    </button>
                                ) : null}
                            </div>

                            {expOut.warningItems.map((wi, idx) => (
                                <div
                                    key={`${wi.code}-${idx}`}
                                    class="px-2.5 py-1.5 text-[11px] text-accent break-words"
                                >
                                    [{wi.code}] {wi.message}
                                </div>
                            ))}

                            <div class="overflow-x-auto">
                                <table class="w-full border-collapse text-[11px] text-left">
                                    <tbody class="divide-y divide-border">
                                        {[
                                            {
                                                sym: 'M_s (SI / MuMax3 Msat)',
                                                q: expOut.M_s_A_m,
                                                unit: 'A/m',
                                            },
                                            {
                                                sym: 'M_s (CGS Volume)',
                                                q: expOut.M_s_emu_cm3,
                                                unit: 'emu/cm^3',
                                            },
                                            {
                                                sym: 'mu_0 * M_s (Induction)',
                                                q: expOut.mu0_Ms_T,
                                                unit: 'T',
                                            },
                                            {
                                                sym: '4 * pi * M_s (Gaussian)',
                                                q: expOut.fourPiMs_G,
                                                unit: 'G',
                                            },
                                            {
                                                sym: 'M_mass (Specific)',
                                                q: expOut.M_mass_emu_g,
                                                unit: 'emu/g',
                                            },
                                            {
                                                sym: 'M_mol (Molar)',
                                                q: expOut.M_mol_emu_mol,
                                                unit: 'emu/mol',
                                            },
                                            {
                                                sym: 'mu_fu (Per Formula Unit)',
                                                q: expOut.mu_fu_bohr,
                                                unit: 'mu_B/f.u.',
                                            },
                                            {
                                                sym: 'mu_atom (Per Magnetic Atom)',
                                                q: expOut.mu_per_mag_atom_bohr,
                                                unit: 'mu_B/atom',
                                            },
                                            {
                                                sym: 'rho_XRD (Crystallographic)',
                                                q: expOut.rho_xrd_g_cm3,
                                                unit: 'g/cm^3',
                                            },
                                            {
                                                sym: 'Areal Moment m/Area (CGS)',
                                                q: expOut.arealMoment_emu_cm2,
                                                unit: 'emu/cm^2',
                                            },
                                        ].map((row) => (
                                            <tr key={row.sym} class="divide-x divide-border">
                                                <td class="px-2 py-1 text-text-muted">{row.sym}</td>
                                                <td class="px-2 py-1 font-semibold text-foreground">
                                                    {row.q.status === 'ok' && row.q.value !== null
                                                        ? `${formatDisplayNumber(row.q.value)} ${row.unit}`
                                                        : (row.q.reason ?? 'N/A')}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    ) : (
                        <div class="p-2.5 font-mono text-xs border-l-2 border-l-foreground text-foreground bg-background break-words">
                            [CONVERSION ERROR] {expOut.error}
                        </div>
                    )
                ) : null}
            </section>
        </div>
    );
}
