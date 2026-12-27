/**
 * Specialized Lab 4: On-Demand Local `.mx3` Script Static Parser, 19-Code Bilingual
 * Physics Audit, Guided Mesh Repair & 118-Element SQUID/VSM Magnetometry Converter
 * (`LabMx3Magnetometry.tsx`).
 *
 * Splits `mx3-audit` and `squid-converter` into independent architectural workspace
 * modules, auto-syncs live calculator `.mx3` audits when a complete preset is active
 * (with calm readiness/jump-to-field guidance on partial presets), provides `(i)`
 * popovers on all SQUID inputs, and formats applied SQUID `M_s` display values cleanly
 * while preserving exact SI float64 precision in the store. Zero `U+2014` em-dashes.
 */

import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Bi, biCopy, pickBilingual } from '../../../utils/calculator/bi.ts';
import { downloadBlobSafe } from '../../../utils/calculator/exporters.ts';
import { localeSignal } from '../../../utils/calculator/runtime.ts';
import {
    analyzeMx3ScriptAsync,
    applyGuidedMeshRepairToScript,
    convertExperimentalMagnetizationAsync,
    parseChemicalFormulaAsync,
} from '../../../utils/calculator/lazyEngines.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type {
    BilingualCopy,
    CalculatorFieldKey,
} from '../../../utils/calculator/types.ts';
import type {
    Mx3DiagnosticSeverity,
    Mx3DiagnosticsReport,
} from '../../../utils/micromag/diagnostics.ts';
import type {
    ExperimentalConversionMode,
    ExperimentalMagneticInputSource,
    ExperimentalMagnetizationInput,
    ExperimentalMagnetizationOutput,
    ParsedFormulaResult,
} from '../../../utils/micromag/experiment.ts';
import type { DemagMode } from '../../../utils/micromag/types.ts';
import {
    BTN_PRIMARY,
    BTN_SECONDARY,
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalCopyButton,
    FinalKpiBox,
    FinalPill,
    LabSubTabStrip,
    StandaloneInfoPopover,
    ZeroAssumptionGateBanner,
    type LabSubTabItem,
} from './FinalPrimitives.tsx';
import { ChemUnit, MathSym, RichBiProse, type DerivedInfoId } from './MathTokens.tsx';
import {
    applyExtractedMx3ToStore,
    formatQuantityForDisplay,
    formatScalarReadout,
    type FinalDisclosureMode,
    type Mx3ImportedState,
    type Mx3SubTabId,
} from './finalTypes.ts';

export interface LabMx3MagnetometryProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly importedMx3State: Mx3ImportedState | null;
    readonly activeSubTab?: Mx3SubTabId;
    readonly onSelectSubTab?: (subTab: Mx3SubTabId) => void;
    readonly onReturnToCore?: () => void;
    readonly onJumpToField?: (fieldKey: CalculatorFieldKey) => void;
}

const MX3_SUBTABS: ReadonlyArray<LabSubTabItem<Mx3SubTabId>> = Object.freeze([
    {
        id: 'mx3-audit',
        indexLabel: '01',
        label: biCopy('MuMax3 (.mx3) Static Audit', 'MuMax3 (.mx3) 静态物理审计'),
        subtitle: biCopy(
            '19-code discretization, thermal & spin-torque register diagnostics',
            '19 类网格离散、随机热涨落与自旋力矩寄存器静态诊断与一键修复',
        ),
    },
    {
        id: 'squid-converter',
        indexLabel: '02',
        label: biCopy('SQUID / VSM Magnetometry Converter', 'SQUID / VSM 实验磁矩换算'),
        subtitle: biCopy(
            '118-element IUPAC formula & experimental moment to SI magnetization',
            '118 元素化学式解析与实验磁矩至 SI 饱和磁化强度精确换算',
        ),
    },
]);

const SEVERITY_LABEL: Readonly<Record<Mx3DiagnosticSeverity, BilingualCopy>> = Object.freeze({
    error: biCopy('ERROR', '错误'),
    warning: biCopy('WARNING', '警告'),
    info: biCopy('INFO', '提示'),
});

const AUDIT_DEMAG_LABEL: Readonly<Record<DemagMode, BilingualCopy>> = Object.freeze({
    'thin-film': biCopy('Thin-Film', '二维无限薄膜'),
    'aharoni-prism': biCopy('3D Prism', '三维矩形棱柱'),
});

const CONV_MODE_NODE: Readonly<Record<ExperimentalConversionMode, ComponentChildren>> =
    Object.freeze({
        'unit-cell': (
            <>
                <Bi en="Unit Cell (" zh="晶胞体积 (" />
                <MathSym symbol="Z_fu" />, <MathSym symbol="V_uc" />)
            </>
        ),
        'mass-density': (
            <>
                <Bi en="Mass Density (" zh="质量密度 (" />
                <MathSym symbol="rho" />)
            </>
        ),
        'thin-film': <Bi en="Thin Film (A, t)" zh="薄膜体积模式" />,
        'molar-only': <Bi en="Molar Only" zh="纯摩尔磁矩" />,
    });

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
outputFormat = OVF1_TEXT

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

function SquidInputCell(props: {
    readonly id: string;
    readonly infoId?: DerivedInfoId;
    readonly labelEn: string;
    readonly labelZh: string;
    readonly symbolBadge?: string;
    readonly unit?: string;
    readonly value: string;
    readonly inputMode?: 'text' | 'decimal';
    readonly onInput: (val: string) => void;
}): JSX.Element {
    return (
        <div class="p-2.5 space-y-1 min-w-0 bg-background">
            <div class="flex items-center justify-between gap-1.5 flex-wrap min-w-0">
                <span class="inline-flex items-center gap-1.5 flex-wrap min-w-0">
                    <label for={props.id} class="cf-label text-text-muted cursor-pointer">
                        <Bi en={props.labelEn} zh={props.labelZh} />
                        {props.symbolBadge ? (
                            <>
                                {' '}
                                (<MathSym symbol={props.symbolBadge} />)
                            </>
                        ) : null}
                    </label>
                    {props.infoId !== undefined ? (
                        <StandaloneInfoPopover
                            infoId={props.infoId}
                            symbolForAria={props.labelEn}
                        />
                    ) : null}
                </span>
                {props.unit ? <ChemUnit unit={props.unit} className="text-text-muted" /> : null}
            </div>
            <input
                id={props.id}
                type="text"
                inputMode={props.inputMode ?? 'decimal'}
                value={props.value}
                onInput={(e) => props.onInput((e.currentTarget as HTMLInputElement).value)}
                class="cf-input w-full min-w-0 border border-border rounded bg-background px-2.5 py-1 text-foreground focus:border-accent focus:outline-none"
            />
        </div>
    );
}

type Mx3EditorSourceMode = 'live' | 'imported' | 'demo' | 'manual';

export function LabMx3Magnetometry(props: LabMx3MagnetometryProps): JSX.Element {
    const { store, disclosureMode, importedMx3State, onReturnToCore, onJumpToField } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const locale = localeSignal.value;

    const [internalSubTab, setInternalSubTab] = useState<Mx3SubTabId>(
        props.activeSubTab ?? 'mx3-audit',
    );
    const currentSubTab: Mx3SubTabId = props.activeSubTab ?? internalSubTab;

    const handleSelectSubTab = (next: Mx3SubTabId): void => {
        setInternalSubTab(next);
        props.onSelectSubTab?.(next);
    };

    // Panel A: .mx3 Script Audit & Guided Repair State
    const [sourceMode, setSourceMode] = useState<Mx3EditorSourceMode>(() =>
        importedMx3State && importedMx3State.script.trim().length > 0 ? 'imported' : 'live',
    );
    const [mx3Script, setMx3Script] = useState(() => importedMx3State?.script || '');
    const [auditDemag, setAuditDemag] = useState<DemagMode>(() => store.demagMode.value);
    const [auditReport, setAuditReport] = useState<Mx3DiagnosticsReport | null>(
        () => importedMx3State?.report ?? null,
    );
    const [auditBusy, setAuditBusy] = useState(false);
    const [repairNotice, setRepairNotice] = useState<BilingualCopy | null>(null);
    const [syncedCountNotice, setSyncedCountNotice] = useState<number | null>(null);

    // Sync whenever user imports a new .mx3 file via Top Bar or Drag-and-Drop
    useEffect(() => {
        if (importedMx3State && importedMx3State.script.trim().length > 0) {
            setSourceMode('imported');
            setMx3Script(importedMx3State.script);
            if (importedMx3State.report) {
                setAuditReport(importedMx3State.report);
            }
        }
    }, [importedMx3State]);

    const mx3Ready = store.promotionReadiness.mx3Codegen.value.ready;
    const livePlotsSig = store.plotsStaleGuard.liveSignature.value;
    const nx = store.fields.Nx.siValue.value;
    const ny = store.fields.Ny.siValue.value;
    const nz = store.fields.Nz.siValue.value;
    const dy = store.fields.dy.siValue.value;
    const dz = store.fields.dz.siValue.value;
    const alpha = store.fields.alpha.siValue.value;
    const enSot = store.enableSot.value;
    const enZl = store.enableZhangLi.value;
    const storeDemag = store.demagMode.value;

    // Auto-sync live calculator .mx3 script & physical audit when in 'live' mode and ready
    useEffect(() => {
        if (currentSubTab !== 'mx3-audit' || sourceMode !== 'live') return;
        let cancelled = false;
        setAuditDemag(storeDemag);
        if (!mx3Ready) {
            setMx3Script('');
            setAuditReport(null);
            return;
        }
        setAuditBusy(true);
        void store
            .exportMx3ScriptAsync()
            .then(async (exp) => {
                if (cancelled) return;
                if (!exp || !exp.valid) {
                    setMx3Script('');
                    setAuditReport(null);
                    return;
                }
                setMx3Script(exp.script);
                const rep = await analyzeMx3ScriptAsync(exp.script, {
                    demagMode: storeDemag,
                });
                if (!cancelled) {
                    setAuditReport(rep);
                }
            })
            .catch(() => {})
            .finally(() => {
                if (!cancelled) {
                    setAuditBusy(false);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [
        currentSubTab,
        sourceMode,
        store,
        mx3Ready,
        livePlotsSig,
        nx,
        ny,
        nz,
        dy,
        dz,
        alpha,
        enSot,
        enZl,
        storeDemag,
    ]);

    // Panel B: SQUID / VSM 118-Element Converter State
    const [formulaDraft, setFormulaDraft] = useState('Fe3GaTe2');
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
    const [appliedMsSummary, setAppliedMsSummary] = useState<string | null>(null);

    const handleAnalyzeMx3 = async (scriptOverride?: string): Promise<void> => {
        const target = scriptOverride ?? mx3Script;
        if (!target.trim()) return;
        setAuditBusy(true);
        setRepairNotice(null);
        setSyncedCountNotice(null);
        try {
            const rep = await analyzeMx3ScriptAsync(target, { demagMode: auditDemag });
            setAuditReport(rep);
        } finally {
            setAuditBusy(false);
        }
    };

    const handleLoadLiveMx3 = async (): Promise<void> => {
        setSourceMode('live');
        setRepairNotice(null);
        setSyncedCountNotice(null);
        const exp = await store.exportMx3ScriptAsync();
        if (exp && exp.valid) {
            setMx3Script(exp.script);
            await handleAnalyzeMx3(exp.script);
        }
    };

    const handleLoadFaultyDemo = (): void => {
        setSourceMode('demo');
        setMx3Script(SAMPLE_MX3_WITH_ISSUES);
        void handleAnalyzeMx3(SAMPLE_MX3_WITH_ISSUES);
    };

    const handleRepairMx3InPlace = async (): Promise<void> => {
        if (!auditReport) return;
        const repaired = applyGuidedMeshRepairToScript(mx3Script, auditReport);
        if (repaired.repaired) {
            if (sourceMode === 'live') {
                setSourceMode('manual');
            }
            setMx3Script(repaired.script);
            const gLocEn =
                repaired.replacedGridLine !== null
                    ? `line ${repaired.replacedGridLine}`
                    : 'prepended';
            const cLocEn =
                repaired.replacedCellLine !== null
                    ? `line ${repaired.replacedCellLine}`
                    : 'prepended';
            const gLocZh =
                repaired.replacedGridLine !== null
                    ? `第 ${repaired.replacedGridLine} 行`
                    : '头部插入';
            const cLocZh =
                repaired.replacedCellLine !== null
                    ? `第 ${repaired.replacedCellLine} 行`
                    : '头部插入';
            setRepairNotice(
                biCopy(
                    `Repaired SetGridsize (${gLocEn}) & SetCellsize (${cLocEn}).`,
                    `已原地修复 SetGridsize (${gLocZh}) 与 SetCellsize (${cLocZh})。`,
                ),
            );
            await handleAnalyzeMx3(repaired.script);
        }
    };

    const handleRunSquidConversion = async (): Promise<void> => {
        setSquidBusy(true);
        setAppliedMsSummary(null);
        try {
            const cleanFormula = formulaDraft.trim();
            if (cleanFormula) {
                const fParsed = await parseChemicalFormulaAsync(cleanFormula);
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
            const effUseVdw = isAdvanced && useVdwLayers;

            const input: ExperimentalMagnetizationInput = {
                mode: convMode,
                ...(cleanFormula ? { formula: cleanFormula } : {}),
                ...(nMag !== undefined ? { n_mag: nMag } : {}),
                ...(convMode === 'mass-density' && rho !== undefined ? { rho_g_cm3: rho } : {}),
                ...((convMode === 'unit-cell' || convMode === 'mass-density') &&
                zFu !== undefined &&
                vUcA3 !== undefined
                    ? { Z_fu: zFu, V_uc_A3: vUcA3 }
                    : {}),
                ...(convMode === 'unit-cell' && isAdvanced && rho !== undefined
                    ? { rho_g_cm3: rho }
                    : {}),
                ...(convMode === 'thin-film' && areaMm2 !== undefined
                    ? { area_m2: areaMm2 * 1e-6 }
                    : {}),
                ...(convMode === 'thin-film' && !effUseVdw && thickNm !== undefined
                    ? { thickness_m: thickNm * 1e-9 }
                    : {}),
                ...(convMode === 'thin-film' &&
                effUseVdw &&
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

    // Auto-seed SQUID conversion strictly on first entry to `squid-converter`
    const squidSeededRef = useRef(false);
    useEffect(() => {
        if (currentSubTab === 'squid-converter' && !squidSeededRef.current && squidOut === null) {
            squidSeededRef.current = true;
            void handleRunSquidConversion();
        }
    });

    const applyConvertedMsToStore = (): boolean => {
        const exactSi = squidOut?.M_s_A_m.value ?? null;
        if (exactSi === null || !Number.isFinite(exactSi) || exactSi <= 0) {
            return false;
        }
        // Keep full IEEE-754 float64 SI precision in store while formatting the input text cleanly (5 sig figs)
        store.fields.M_s.setSiValue(exactSi, { displaySignificantDigits: 5 });
        const fmt = formatQuantityForDisplay(squidOut?.M_s_A_m, {
            siUnit: 'A/m',
            engUnit: 'kA/m',
            unitSystem: store.unitSystem.value,
            precisionDigits: 5,
        });
        setAppliedMsSummary(`${fmt.valueText} ${fmt.displayUnit}`.trim());
        return true;
    };

    const editorPlaceholder = pickBilingual(
        biCopy(
            '// Confirm the physics readiness prompt above to audit the live preset .mx3 script, paste any custom .mx3 script here, or click "Load Audit Demo".',
            '// 请在上方确认缺省物理约定以自动审计当前预设生成的 .mx3 脚本，也可直接在此粘贴任意 .mx3 脚本或点击右上方“载入含缺陷示例”。',
        ),
        locale,
    );

    return (
        <div
            id="cf-panel-mx3-magnetometry"
            role="tabpanel"
            aria-labelledby="cf-tab-mx3-magnetometry"
            class="space-y-3.5 min-w-0"
        >
            <LabSubTabStrip
                ariaLabel="MuMax3 Audit and SQUID Magnetometry Sub-Modules"
                items={MX3_SUBTABS}
                activeId={currentSubTab}
                onSelect={handleSelectSubTab}
            />

            {/* ==============================================================
                SUB-MODULE 1: Static .mx3 Audit & Guided Mesh Repair
               ============================================================== */}
            {currentSubTab === 'mx3-audit' ? (
                <section
                    id="cf-subpanel-mx3-audit"
                    role="tabpanel"
                    aria-labelledby="cf-subtab-mx3-audit"
                    class="border border-border rounded bg-background overflow-hidden min-w-0"
                >
                    <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                        <div>
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi
                                    en="Local MuMax3 (.mx3) Static Audit & One-Click Guided Mesh Repair"
                                    zh="本地 MuMax3 (.mx3) 静态语法解析、19 类物理诊断与一键网格修复"
                                />
                            </h2>
                            <div class="cf-sublabel text-text-muted">
                                <Bi
                                    en="100% browser-local recursive-descent AST audit (zero code execution). Syncs live calculator scripts or audits pasted/dropped .mx3 files."
                                    zh="纯浏览器本地递归下降语法静态审计（零动态执行），自动同步当前计算器脚本或审计粘贴/拖入的本地 .mx3 文件。"
                                />
                            </div>
                        </div>

                        <div class="flex items-center gap-1.5 flex-wrap">
                            <button
                                type="button"
                                data-action="pull-live-mx3"
                                onClick={() => {
                                    void handleLoadLiveMx3();
                                }}
                                class={sourceMode === 'live' ? BTN_SMALL_PRIMARY : BTN_SMALL}
                            >
                                <Bi en="Live Calculator .mx3" zh="当前计算器 .mx3" />
                            </button>
                            <button
                                type="button"
                                data-action="load-mx3-demo"
                                onClick={handleLoadFaultyDemo}
                                class={sourceMode === 'demo' ? BTN_SMALL_PRIMARY : BTN_SMALL}
                            >
                                <Bi en="Load Audit Demo" zh="载入含缺陷示例" />
                            </button>
                        </div>
                    </div>

                    <div class="p-3.5 space-y-3.5 min-w-0">
                        {sourceMode === 'live' ? (
                            <ZeroAssumptionGateBanner
                                store={store}
                                target="mx3Codegen"
                                targetLabel={biCopy(
                                    'Live Calculator .mx3 Audit',
                                    '当前材料参数 .mx3 静态审计',
                                )}
                                onJumpToField={onJumpToField}
                            />
                        ) : null}

                        <div class="grid grid-cols-1 xl:grid-cols-12 gap-4">
                            <div class="xl:col-span-6 space-y-2.5 min-w-0">
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    {isAdvanced ? (
                                        <div class="flex items-center gap-1">
                                            {(['thin-film', 'aharoni-prism'] as const).map((dm) => (
                                                <button
                                                    key={dm}
                                                    type="button"
                                                    aria-pressed={
                                                        auditDemag === dm ? 'true' : 'false'
                                                    }
                                                    onClick={() => setAuditDemag(dm)}
                                                    class={
                                                        auditDemag === dm
                                                            ? BTN_SMALL_PRIMARY
                                                            : BTN_SMALL
                                                    }
                                                >
                                                    <Bi text={AUDIT_DEMAG_LABEL[dm]} />
                                                </button>
                                            ))}
                                        </div>
                                    ) : (
                                        <span class="text-xs text-text-muted">
                                            {sourceMode === 'live' ? (
                                                <Bi
                                                    en="Live Calculator .mx3 Source"
                                                    zh="当前计算器 .mx3 脚本"
                                                />
                                            ) : sourceMode === 'demo' ? (
                                                <Bi
                                                    en="Intentional-Defect Demo Script"
                                                    zh="含典型缺陷的教学示例脚本"
                                                />
                                            ) : (
                                                <Bi en=".mx3 Script Source" zh=".mx3 脚本源码" />
                                            )}
                                        </span>
                                    )}
                                    <div class="flex items-center gap-1.5 flex-wrap">
                                        <FinalCopyButton copyText={mx3Script} />
                                        <button
                                            type="button"
                                            disabled={!mx3Script.trim()}
                                            onClick={() =>
                                                downloadBlobSafe({
                                                    content: mx3Script,
                                                    filename: 'audited_script.mx3',
                                                    mimeType: 'text/plain;charset=utf-8',
                                                })
                                            }
                                            class={BTN_SMALL}
                                        >
                                            <Bi en="Download .mx3" zh="下载 .mx3" />
                                        </button>
                                        <button
                                            type="button"
                                            data-action="analyze-mx3"
                                            disabled={auditBusy || !mx3Script.trim()}
                                            onClick={() => {
                                                void handleAnalyzeMx3();
                                            }}
                                            class={BTN_PRIMARY}
                                        >
                                            <Bi
                                                en={auditBusy ? 'Auditing...' : 'Analyze .mx3'}
                                                zh={auditBusy ? '正在审计...' : '执行物理审计'}
                                            />
                                        </button>
                                    </div>
                                </div>

                                <textarea
                                    rows={13}
                                    value={mx3Script}
                                    placeholder={editorPlaceholder}
                                    onInput={(e) => {
                                        setSourceMode('manual');
                                        setMx3Script(
                                            (e.currentTarget as HTMLTextAreaElement).value,
                                        );
                                    }}
                                    spellcheck={false}
                                    aria-label="MuMax3 script source editor"
                                    class="cf-code w-full min-w-0 border border-border rounded bg-background p-2.5 text-foreground focus:border-accent focus:outline-none"
                                />

                                {repairNotice ? (
                                    <div class="border border-accent rounded p-2 text-xs text-accent">
                                        <RichBiProse text={repairNotice} />
                                    </div>
                                ) : null}
                            </div>

                            <div class="xl:col-span-6 space-y-3 min-w-0">
                                {!auditReport ? (
                                    <div class="border border-dashed border-border rounded p-6 text-center text-xs text-text-muted">
                                        {sourceMode === 'live' && !mx3Ready ? (
                                            <Bi
                                                en="Confirm the parameter prompt above (or click 'Load Audit Demo') to run the 19-code MuMax3 physical audit."
                                                zh="请先完成上方参数确认提示（或点击右上角“载入含缺陷示例”）以运行 19 类 MuMax3 物理审计。"
                                            />
                                        ) : (
                                            <Bi
                                                en="Click 'Analyze .mx3' to run the 19-code discretization, thermal, and spintronics diagnostics."
                                                zh="点击“执行物理审计”运行 19 类网格离散、随机热涨落与自旋力矩寄存器诊断。"
                                            />
                                        )}
                                    </div>
                                ) : (
                                    <>
                                        <div class="border border-border rounded p-2.5 flex items-center justify-between gap-2 flex-wrap">
                                            <div class="flex items-center gap-1.5 flex-wrap">
                                                <FinalPill
                                                    tone={
                                                        auditReport.counts.error > 0 ? 'fail' : 'ok'
                                                    }
                                                >
                                                    <Bi
                                                        en={`Errors: ${auditReport.counts.error}`}
                                                        zh={`错误: ${auditReport.counts.error}`}
                                                    />
                                                </FinalPill>
                                                <FinalPill
                                                    tone={
                                                        auditReport.counts.warning > 0
                                                            ? 'warn'
                                                            : 'ok'
                                                    }
                                                >
                                                    <Bi
                                                        en={`Warnings: ${auditReport.counts.warning}`}
                                                        zh={`警告: ${auditReport.counts.warning}`}
                                                    />
                                                </FinalPill>
                                                <FinalPill tone="muted">
                                                    <Bi
                                                        en={`Info: ${auditReport.counts.info}`}
                                                        zh={`提示: ${auditReport.counts.info}`}
                                                    />
                                                </FinalPill>
                                            </div>
                                            <div class="flex items-center gap-1.5 flex-wrap">
                                                {syncedCountNotice !== null ? (
                                                    <span class="text-xs text-accent">
                                                        <Bi
                                                            en={`Synced ${syncedCountNotice} item(s)`}
                                                            zh={`已同步 ${syncedCountNotice} 组参数`}
                                                        />
                                                    </span>
                                                ) : null}
                                                {sourceMode !== 'live' ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const applied =
                                                                applyExtractedMx3ToStore(
                                                                    store,
                                                                    auditReport,
                                                                );
                                                            setSyncedCountNotice(applied.length);
                                                        }}
                                                        class={BTN_SMALL}
                                                    >
                                                        <Bi
                                                            en="Sync Parameters to Calculator"
                                                            zh="同步参数至主计算器"
                                                        />
                                                    </button>
                                                ) : null}
                                            </div>
                                        </div>

                                        {auditReport.guidedMeshAdvisor?.triggered &&
                                        auditReport.guidedMeshAdvisor.suggestion ? (
                                            <div class="border border-foreground rounded p-3 space-y-2 text-xs">
                                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                                    <FinalPill tone="warn">
                                                        <Bi
                                                            en="7-Smooth Mesh Repair Ready"
                                                            zh="可一键修复为 7-Smooth 安全网格"
                                                        />
                                                    </FinalPill>
                                                    <div class="flex items-center gap-1.5 flex-wrap">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                void handleRepairMx3InPlace();
                                                            }}
                                                            class={BTN_SMALL_PRIMARY}
                                                        >
                                                            <Bi
                                                                en="Repair .mx3 In-Place"
                                                                zh="原地修复 .mx3 脚本"
                                                            />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const sug =
                                                                    auditReport.guidedMeshAdvisor
                                                                        ?.suggestion;
                                                                if (sug) {
                                                                    store.applyGuidedMeshValues(
                                                                        sug.after,
                                                                        {
                                                                            displaySignificantDigits: 5,
                                                                        },
                                                                    );
                                                                }
                                                            }}
                                                            class={BTN_SMALL}
                                                        >
                                                            <Bi
                                                                en="Apply Mesh to Calculator"
                                                                zh="应用网格至主计算器"
                                                            />
                                                        </button>
                                                    </div>
                                                </div>
                                                <pre class="cf-code m-0 p-2 border border-border rounded bg-surface overflow-x-auto">
                                                    {
                                                        auditReport.guidedMeshAdvisor.suggestion
                                                            .mx3Snippet
                                                    }
                                                </pre>
                                            </div>
                                        ) : null}

                                        <div
                                            data-mx3-diagnostics-list
                                            class="space-y-2 max-h-[320px] overflow-y-auto pr-1"
                                        >
                                            {auditReport.diagnostics.length === 0 ? (
                                                <div class="border border-accent rounded p-3 text-xs text-accent">
                                                    <Bi
                                                        en="Zero physics or discretization findings detected."
                                                        zh="未检出物理参数或网格离散隐患。"
                                                    />
                                                </div>
                                            ) : (
                                                auditReport.diagnostics.map((d, idx) => (
                                                    <div
                                                        key={`${d.code}-${idx}`}
                                                        data-diagnostic-code={d.code}
                                                        class={`rounded p-2.5 space-y-1 text-xs ${
                                                            d.severity === 'error'
                                                                ? 'border-2 border-foreground'
                                                                : d.severity === 'warning'
                                                                  ? 'border border-dashed border-accent'
                                                                  : 'border border-border'
                                                        }`}
                                                    >
                                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                                            <FinalPill
                                                                tone={
                                                                    d.severity === 'error'
                                                                        ? 'fail'
                                                                        : d.severity === 'warning'
                                                                          ? 'warn'
                                                                          : 'muted'
                                                                }
                                                            >
                                                                <Bi
                                                                    text={
                                                                        SEVERITY_LABEL[d.severity]
                                                                    }
                                                                />{' '}
                                                                · {d.code}
                                                            </FinalPill>
                                                            {d.line !== null ? (
                                                                <span class="cf-tabular text-text-muted">
                                                                    <Bi
                                                                        en={`Line ${d.line}`}
                                                                        zh={`第 ${d.line} 行`}
                                                                    />
                                                                </span>
                                                            ) : null}
                                                        </div>
                                                        <div class="font-medium text-foreground">
                                                            <RichBiProse
                                                                text={biCopy(
                                                                    d.message,
                                                                    d.messageZh ?? d.message,
                                                                )}
                                                            />
                                                        </div>
                                                        {d.remediation ? (
                                                            <div class="cf-sublabel text-text-muted">
                                                                <RichBiProse
                                                                    text={biCopy(
                                                                        d.remediation,
                                                                        d.remediationZh ??
                                                                            d.remediation,
                                                                    )}
                                                                />
                                                            </div>
                                                        ) : null}
                                                    </div>
                                                ))
                                            )}
                                        </div>

                                        {/* Advanced Only: Implicit MuMax3 Defaults Assumed During Audit */}
                                        {isAdvanced && auditReport.assumedDefaults.length > 0 ? (
                                            <div class="border border-border rounded bg-surface p-2.5 space-y-1 text-xs">
                                                <div class="font-medium text-foreground">
                                                    <Bi
                                                        en="Implicit MuMax3 Defaults Assumed:"
                                                        zh="审计过程中按 MuMax3 默认值处理的未显式赋值项："
                                                    />
                                                </div>
                                                <ul class="m-0 pl-4 space-y-0.5 text-text-muted">
                                                    {auditReport.assumedDefaults.map((defEn, i) => (
                                                        <li key={i}>
                                                            <RichBiProse
                                                                text={biCopy(
                                                                    defEn,
                                                                    auditReport.assumedDefaultsZh?.[
                                                                        i
                                                                    ] ?? defEn,
                                                                )}
                                                            />
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        ) : null}
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                </section>
            ) : null}

            {/* ==============================================================
                SUB-MODULE 2: 118-Element SQUID / VSM Magnetometry Converter
               ============================================================== */}
            {currentSubTab === 'squid-converter' ? (
                <section
                    id="cf-subpanel-squid-converter"
                    role="tabpanel"
                    aria-labelledby="cf-subtab-squid-converter"
                    class="border border-border rounded bg-background overflow-hidden min-w-0"
                >
                    <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                        <div>
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi
                                    en="118-Element SQUID / VSM Experimental Magnetometry Converter"
                                    zh="118 元素化学式解析与 SQUID / VSM 实验磁矩换算器"
                                />
                            </h2>
                            <div class="cf-sublabel text-text-muted">
                                <Bi
                                    en="Converts emu/g, emu/mol, Bohr magnetons per f.u. or atom, and thin-film emu moment into SI saturation magnetization [A/m]."
                                    zh="将 emu/g、emu/mol、玻尔磁子/化学式或磁性原子、以及薄膜总磁矩 emu 精确换算为国际单位饱和磁化强度 [A/m]。"
                                />
                            </div>
                        </div>

                        <div class="flex items-center gap-1.5 flex-wrap">
                            {(
                                [
                                    'unit-cell',
                                    'mass-density',
                                    'thin-film',
                                ] as ReadonlyArray<ExperimentalConversionMode>
                            ).map((cm) => (
                                <button
                                    key={cm}
                                    type="button"
                                    aria-pressed={convMode === cm ? 'true' : 'false'}
                                    onClick={() => setConvMode(cm)}
                                    class={convMode === cm ? BTN_SMALL_PRIMARY : BTN_SMALL}
                                >
                                    {CONV_MODE_NODE[cm]}
                                </button>
                            ))}
                            <button
                                type="button"
                                data-action="run-squid-convert"
                                disabled={squidBusy}
                                onClick={() => {
                                    void handleRunSquidConversion();
                                }}
                                class={BTN_PRIMARY}
                            >
                                <Bi en="Convert " zh="换算 " />
                                <MathSym symbol="M_s" />
                            </button>
                        </div>
                    </div>

                    <div class="p-3.5 space-y-3.5">
                        <div class="border border-border rounded grid grid-cols-1 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
                            <SquidInputCell
                                id="cf-sq-formula"
                                infoId="in_sq_formula"
                                labelEn="Chemical Formula"
                                labelZh="化学式 (IUPAC)"
                                inputMode="text"
                                value={formulaDraft}
                                onInput={setFormulaDraft}
                            />
                            <SquidInputCell
                                id="cf-sq-nmag"
                                infoId="in_sq_nmag"
                                labelEn="Magnetic Atoms / f.u."
                                labelZh="每化学式磁性原子数"
                                value={nMagDraft}
                                onInput={setNMagDraft}
                            />
                            {convMode === 'thin-film' ? (
                                <>
                                    <SquidInputCell
                                        id="cf-sq-area"
                                        infoId="in_sq_area"
                                        labelEn="Sample Area"
                                        labelZh="薄膜面积"
                                        unit="mm^2"
                                        value={areaMm2Draft}
                                        onInput={setAreaMm2Draft}
                                    />
                                    {isAdvanced && useVdwLayers ? (
                                        <SquidInputCell
                                            id="cf-sq-layers"
                                            infoId="in_sq_layers"
                                            labelEn="vdW Layer Count"
                                            labelZh="范德瓦尔斯层数"
                                            value={layerCountDraft}
                                            onInput={setLayerCountDraft}
                                        />
                                    ) : (
                                        <SquidInputCell
                                            id="cf-sq-thick"
                                            infoId="in_sq_thick"
                                            labelEn="Film Thickness"
                                            labelZh="薄膜厚度"
                                            unit="nm"
                                            value={thickNmDraft}
                                            onInput={setThickNmDraft}
                                        />
                                    )}
                                </>
                            ) : (
                                <>
                                    <SquidInputCell
                                        id="cf-sq-zfu"
                                        infoId="in_Z_fu"
                                        labelEn="Formula Units"
                                        labelZh="单胞化学式数"
                                        symbolBadge="Z_fu"
                                        value={zFuDraft}
                                        onInput={setZFuDraft}
                                    />
                                    <SquidInputCell
                                        id="cf-sq-vuc"
                                        infoId="in_V_uc"
                                        labelEn="Unit-Cell Volume"
                                        labelZh="晶胞体积"
                                        symbolBadge="V_uc"
                                        unit="Å^3"
                                        value={vUcA3Draft}
                                        onInput={setVUcA3Draft}
                                    />
                                </>
                            )}
                        </div>

                        <div
                            class={`border border-border rounded grid grid-cols-1 ${
                                convMode === 'mass-density' || isAdvanced
                                    ? 'sm:grid-cols-3'
                                    : 'sm:grid-cols-2'
                            } divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden items-center`}
                        >
                            <div class="p-2.5 space-y-1">
                                <div class="flex items-center justify-between gap-1.5 flex-wrap">
                                    <span class="inline-flex items-center gap-1.5 flex-wrap">
                                        <label
                                            for="cf-sq-src"
                                            class="cf-label text-text-muted cursor-pointer"
                                        >
                                            <Bi en="Measured Quantity" zh="实验测量输入源" />
                                        </label>
                                        <StandaloneInfoPopover
                                            infoId="in_sq_source"
                                            symbolForAria="Measured experimental quantity"
                                        />
                                    </span>
                                </div>
                                <select
                                    id="cf-sq-src"
                                    value={magSource}
                                    onChange={(e) =>
                                        setMagSource(
                                            (e.currentTarget as HTMLSelectElement)
                                                .value as ExperimentalMagneticInputSource,
                                        )
                                    }
                                    class="cf-select w-full h-8 border border-border rounded bg-background pl-2 py-1 text-xs text-foreground cursor-pointer"
                                >
                                    <option value="mu_atom_bohr">
                                        {pickBilingual(
                                            biCopy(
                                                '\u03bc (per magnetic atom) [\u03bcB / atom]',
                                                '单磁性原子磁矩 [\u03bcB / atom]',
                                            ),
                                            locale,
                                        )}
                                    </option>
                                    <option value="mu_fu_bohr">
                                        {pickBilingual(
                                            biCopy(
                                                '\u03bc (per formula unit) [\u03bcB / f.u.]',
                                                '每化学式磁矩 [\u03bcB / f.u.]',
                                            ),
                                            locale,
                                        )}
                                    </option>
                                    <option value="M_mass_emu_g">
                                        {pickBilingual(
                                            biCopy(
                                                'Mass magnetization [emu/g]',
                                                '质量比磁化强度 [emu/g]',
                                            ),
                                            locale,
                                        )}
                                    </option>
                                    <option value="M_mol_emu_mol">
                                        {pickBilingual(
                                            biCopy(
                                                'Molar magnetization [emu/mol]',
                                                '摩尔磁化强度 [emu/mol]',
                                            ),
                                            locale,
                                        )}
                                    </option>
                                    <option value="M_s_emu_cm3">
                                        {pickBilingual(
                                            biCopy(
                                                'Volume magnetization [emu/cm\u00b3]',
                                                'CGS 体积磁化强度 [emu/cm\u00b3]',
                                            ),
                                            locale,
                                        )}
                                    </option>
                                    <option value="m_total_emu">
                                        {pickBilingual(
                                            biCopy(
                                                'Total dipole moment m [emu]',
                                                '薄膜样品总磁矩 m [emu]',
                                            ),
                                            locale,
                                        )}
                                    </option>
                                    <option value="mu0_Ms_T">
                                        {pickBilingual(
                                            biCopy(
                                                'Saturation induction \u03bc\u2080Ms [T]',
                                                '饱和磁感应强度 \u03bc\u2080Ms [T]',
                                            ),
                                            locale,
                                        )}
                                    </option>
                                    <option value="fourPiMs_G">
                                        {pickBilingual(
                                            biCopy(
                                                'Gaussian 4\u03c0Ms [G]',
                                                '高斯饱和磁化 4\u03c0Ms [G]',
                                            ),
                                            locale,
                                        )}
                                    </option>
                                </select>
                            </div>

                            <SquidInputCell
                                id="cf-sq-val"
                                infoId="in_sq_val"
                                labelEn="Measured Value"
                                labelZh="实测数值"
                                value={magValueDraft}
                                onInput={setMagValueDraft}
                            />

                            {convMode === 'mass-density' ||
                            (convMode === 'unit-cell' && isAdvanced) ? (
                                <SquidInputCell
                                    id="cf-sq-rho"
                                    infoId="in_sq_rho"
                                    labelEn={
                                        convMode === 'unit-cell'
                                            ? 'Exp. Density (XRD Check)'
                                            : 'Mass Density'
                                    }
                                    labelZh={
                                        convMode === 'unit-cell'
                                            ? '实测密度 (XRD 核验)'
                                            : '质量密度'
                                    }
                                    symbolBadge="rho"
                                    unit="g/cm^3"
                                    value={rhoDraft}
                                    onInput={setRhoDraft}
                                />
                            ) : convMode === 'thin-film' && isAdvanced ? (
                                <div class="p-2.5 flex items-center justify-between gap-2 flex-wrap text-xs">
                                    <label class="inline-flex items-center gap-1.5 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={useVdwLayers}
                                            onChange={(e) =>
                                                setUseVdwLayers(e.currentTarget.checked)
                                            }
                                            class="accent-accent"
                                        />
                                        <Bi
                                            en="Use vdW layers × thickness"
                                            zh="按二维层数 × 单层厚度"
                                        />
                                    </label>
                                    {useVdwLayers ? (
                                        <input
                                            type="text"
                                            value={monoNmDraft}
                                            onInput={(e) =>
                                                setMonoNmDraft(
                                                    (e.currentTarget as HTMLInputElement).value,
                                                )
                                            }
                                            aria-label="Monolayer thickness in nm"
                                            class="cf-input w-20 border border-border rounded px-2 py-0.5 text-xs"
                                        />
                                    ) : null}
                                </div>
                            ) : null}
                        </div>

                        {isAdvanced && formulaRes?.valid ? (
                            <div class="text-xs cf-tabular text-text-muted">
                                <Bi en="IUPAC Molar Mass: " zh="IUPAC 摩尔质量: " />
                                <strong class="text-foreground">
                                    {formatScalarReadout(formulaRes.molarMass_g_mol.value, 5)} g/mol
                                </strong>
                            </div>
                        ) : null}

                        {squidOut?.valid ? (
                            <div class="space-y-3">
                                <div
                                    class={`grid grid-cols-2 ${
                                        isAdvanced ? 'sm:grid-cols-4' : 'sm:grid-cols-2'
                                    } gap-2.5`}
                                >
                                    <FinalKpiBox
                                        symbol="M_s"
                                        infoId="M_s_squid"
                                        label={biCopy('SI Saturation', '国际单位饱和磁化')}
                                        quantity={squidOut.M_s_A_m}
                                        siUnit="A/m"
                                        engUnit="kA/m"
                                        store={store}
                                        showSiCopy
                                    />
                                    <FinalKpiBox
                                        symbol="B_s"
                                        infoId="mu0_Ms_squid"
                                        label={biCopy('Saturation Induction', '饱和磁感应强度')}
                                        quantity={squidOut.mu0_Ms_T}
                                        siUnit="T"
                                        engUnit="mT"
                                        store={store}
                                    />
                                    {isAdvanced ? (
                                        <>
                                            <FinalKpiBox
                                                symbol="mu_fu"
                                                infoId="mu_fu_squid"
                                                label={biCopy('Moment / f.u.', '每化学式磁矩')}
                                                quantity={squidOut.mu_fu_bohr}
                                                siUnit="uB"
                                                store={store}
                                            />
                                            <FinalKpiBox
                                                symbol="B_s"
                                                infoId="fourPiMs_squid"
                                                label={biCopy(
                                                    'Gaussian 4\u03c0 Magnetization',
                                                    '高斯单位磁化',
                                                )}
                                                quantity={squidOut.fourPiMs_G}
                                                siUnit="G"
                                                store={store}
                                            />
                                        </>
                                    ) : null}
                                </div>

                                <div class="flex items-center gap-2 flex-wrap">
                                    {onReturnToCore ? (
                                        <button
                                            type="button"
                                            data-action="apply-squid-ms-return"
                                            disabled={squidOut.M_s_A_m.value === null}
                                            onClick={() => {
                                                if (applyConvertedMsToStore()) {
                                                    onReturnToCore();
                                                }
                                            }}
                                            class={BTN_PRIMARY}
                                        >
                                            <Bi en="Apply " zh="应用 " />
                                            <MathSym symbol="M_s" />
                                            <Bi
                                                en=" & Return to Simulation Design →"
                                                zh=" 并返回基础仿真设计 →"
                                            />
                                        </button>
                                    ) : null}
                                    <button
                                        type="button"
                                        data-action="apply-squid-ms"
                                        disabled={squidOut.M_s_A_m.value === null}
                                        onClick={() => {
                                            applyConvertedMsToStore();
                                        }}
                                        class={BTN_SECONDARY}
                                    >
                                        <Bi en="Apply Converted " zh="将换算 " />
                                        <MathSym symbol="M_s" />
                                        <Bi en=" to Calculator" zh=" 填入主计算器" />
                                    </button>
                                    {appliedMsSummary !== null ? (
                                        <span
                                            data-squid-applied-pill
                                            class="text-xs text-accent font-medium"
                                        >
                                            <Bi en="Applied " zh="已填入 " />
                                            <MathSym symbol="M_s" /> = {appliedMsSummary}{' '}
                                            <span class="text-text-muted font-normal">
                                                <Bi
                                                    en="(exact SI stored)"
                                                    zh="（底层保留精确 SI）"
                                                />
                                            </span>
                                        </span>
                                    ) : null}
                                </div>
                            </div>
                        ) : null}
                    </div>
                </section>
            ) : null}
        </div>
    );
}
