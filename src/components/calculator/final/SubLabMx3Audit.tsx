/**
 * Sub-Module: Local MuMax3 (`.mx3`) Static Parser, 19-Code Bilingual Physics Audit
 * & One-Click 7-Smooth Guided Mesh Repair (`src/components/calculator/final/SubLabMx3Audit.tsx`).
 *
 * Zero `U+2014` em-dashes, zero viewport-dependent directional wording, zero raw ASCII math leaks.
 */

import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Bi, biCopy, pickBilingual } from '../../../utils/calculator/bi.ts';
import { downloadBlobSafe } from '../../../utils/calculator/exporters.ts';
import {
    analyzeMx3ScriptAsync,
    applyGuidedMeshRepairToScript,
} from '../../../utils/calculator/lazyEngines.ts';
import { localeSignal } from '../../../utils/calculator/runtime.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type {
    BilingualCopy,
    CalculatorFieldKey,
} from '../../../utils/calculator/types.ts';
import {
    estimateSingleFrameOvfSizes,
    formatByteCount,
} from '../../../utils/calculator/units.ts';
import type {
    Mx3DiagnosticSeverity,
    Mx3DiagnosticsReport,
} from '../../../utils/micromag/diagnostics.ts';
import type { DemagMode } from '../../../utils/micromag/types.ts';
import {
    BTN_JUMP,
    BTN_PRIMARY,
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalCopyButton,
    FinalPill,
    SoftWrapLogicalCodeView,
    StandaloneInfoPopover,
    ZeroAssumptionGateBanner,
    splitLogicalCodeLines,
} from './FinalPrimitives.tsx';
import { RichBiProse } from './MathTokens.tsx';
import {
    applyExtractedMx3ToStore,
    type FinalDisclosureMode,
    type Mx3ImportedState,
} from './finalTypes.ts';

export interface SubLabMx3AuditProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly importedMx3State: Mx3ImportedState | null;
    readonly onJumpToField?: (fieldKey: CalculatorFieldKey) => void;
    readonly onNavigateExports?: () => void;
}

const SEVERITY_LABEL: Readonly<Record<Mx3DiagnosticSeverity, BilingualCopy>> = Object.freeze({
    error: biCopy('ERROR', '错误'),
    warning: biCopy('WARNING', '警告'),
    info: biCopy('INFO', '提示'),
});

const AUDIT_DEMAG_LABEL: Readonly<Record<DemagMode, BilingualCopy>> = Object.freeze({
    'thin-film': biCopy('Thin-Film', '二维无限薄膜'),
    'aharoni-prism': biCopy('3D Prism', '三维矩形棱柱'),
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

type Mx3EditorSourceMode = 'live' | 'imported' | 'demo' | 'manual';

export function SubLabMx3Audit(props: SubLabMx3AuditProps): JSX.Element {
    const { store, disclosureMode, importedMx3State, onJumpToField, onNavigateExports } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const locale = localeSignal.value;
    const mx3FileInputRef = useRef<HTMLInputElement | null>(null);

    const [sourceMode, setSourceMode] = useState<Mx3EditorSourceMode>(() =>
        importedMx3State && importedMx3State.script.trim().length > 0 ? 'imported' : 'live',
    );
    const [mx3Script, setMx3Script] = useState(() => importedMx3State?.script || '');
    const [auditDemag, setAuditDemag] = useState<DemagMode>(() => store.demagMode.value);
    const [auditReport, setAuditReport] = useState<Mx3DiagnosticsReport | null>(
        () => importedMx3State?.report ?? null,
    );
    const [auditedScript, setAuditedScript] = useState<string>(() =>
        importedMx3State?.report ? importedMx3State.script : '',
    );
    const [auditBusy, setAuditBusy] = useState(false);
    const [repairNotice, setRepairNotice] = useState<BilingualCopy | null>(null);
    const [syncedCountNotice, setSyncedCountNotice] = useState<number | null>(null);
    const [isEditingSource, setIsEditingSource] = useState(false);
    const editorTextareaRef = useRef<HTMLTextAreaElement | null>(null);
    const sourceReqSeqRef = useRef(0);
    const physicalLineCount = useMemo(
        () => splitLogicalCodeLines(mx3Script).length,
        [mx3Script],
    );

    useEffect(() => {
        if (importedMx3State && importedMx3State.script.trim().length > 0) {
            sourceReqSeqRef.current += 1;
            setSourceMode('imported');
            setMx3Script(importedMx3State.script);
            if (importedMx3State.report) {
                setAuditReport(importedMx3State.report);
                setAuditedScript(importedMx3State.script);
            }
        }
    }, [importedMx3State]);

    const mx3Ready = store.promotionReadiness.mx3Codegen.value.ready;
    const livePlotsSig = store.plotsStaleGuard.liveSignature.value;
    const nx = store.fields.Nx.siValue.value;
    const ny = store.fields.Ny.siValue.value;
    const nz = store.fields.Nz.siValue.value;
    const dx = store.fields.dx.siValue.value;
    const dy = store.fields.dy.siValue.value;
    const dz = store.fields.dz.siValue.value;
    const pbcX = store.fields.PBC_x.siValue.value;
    const pbcY = store.fields.PBC_y.siValue.value;
    const pbcZ = store.fields.PBC_z.siValue.value;
    const alpha = store.fields.alpha.siValue.value;
    const gFac = store.fields.g_factor.siValue.value;
    const gammaMode = store.gammaMode.value;
    const dmiMode = store.dmiSignConvention.value;
    const enStaticBext = store.enableStaticBext.value;
    const bExt = store.fields.B_ext.siValue.value;
    const thetaB = store.fields.theta_B_deg.siValue.value;
    const phiB = store.fields.phi_B_deg.siValue.value;
    const jCurr = store.fields.J.siValue.value;
    const thetaSh = store.fields.theta_SH.siValue.value;
    const etaFl = store.fields.eta_FL.siValue.value;
    const tFm = store.fields.t_FM.siValue.value;
    const pol = store.fields.Pol.siValue.value;
    const xi = store.fields.xi.siValue.value;
    const enSot = store.enableSot.value;
    const enMtj = store.enableMtj.value;
    const mtjLam = store.mtjLambda.value;
    const mtjEps = store.mtjEpsilonPrime.value;
    const mtjPos = store.mtjFixedLayerPos.value;
    const mtjVec = store.mtjFixedLayerVec.value;
    const enZl = store.enableZhangLi.value;
    const enOt = store.enableOt.value;
    const otTheta = store.otThetaOh.value;
    const otTint = store.otTint.value;
    const otLs = store.otEtaLs.value;
    const otFl = store.otEtaFl.value;
    const otVec = store.otPvec.value;
    const storeDemag = store.demagMode.value;

    useEffect(() => {
        if (sourceMode !== 'live') return;
        let cancelled = false;
        const reqId = ++sourceReqSeqRef.current;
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
                if (cancelled || sourceReqSeqRef.current !== reqId) return;
                if (!exp || !exp.valid) {
                    setMx3Script('');
                    setAuditReport(null);
                    setAuditedScript('');
                    return;
                }
                setMx3Script(exp.script);
                const rep = await analyzeMx3ScriptAsync(exp.script, {
                    demagMode: storeDemag,
                });
                if (!cancelled && sourceReqSeqRef.current === reqId) {
                    setAuditReport(rep);
                    setAuditedScript(exp.script);
                }
            })
            .catch(() => {})
            .finally(() => {
                if (!cancelled && sourceReqSeqRef.current === reqId) {
                    setAuditBusy(false);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [
        sourceMode,
        store,
        mx3Ready,
        livePlotsSig,
        nx,
        ny,
        nz,
        dx,
        dy,
        dz,
        pbcX,
        pbcY,
        pbcZ,
        alpha,
        gFac,
        gammaMode,
        dmiMode,
        enStaticBext,
        bExt,
        thetaB,
        phiB,
        jCurr,
        thetaSh,
        etaFl,
        tFm,
        pol,
        xi,
        enSot,
        enMtj,
        mtjLam,
        mtjEps,
        mtjPos,
        mtjVec,
        enZl,
        enOt,
        otTheta,
        otTint,
        otLs,
        otFl,
        otVec,
        storeDemag,
    ]);

    const handleAnalyzeMx3 = async (
        scriptOverride?: string,
        expectedReqId?: number,
    ): Promise<void> => {
        const target = scriptOverride ?? mx3Script;
        if (!target.trim()) return;
        const reqId = expectedReqId ?? ++sourceReqSeqRef.current;
        setAuditBusy(true);
        setRepairNotice(null);
        setSyncedCountNotice(null);
        try {
            const rep = await analyzeMx3ScriptAsync(target, { demagMode: auditDemag });
            if (sourceReqSeqRef.current !== reqId) return;
            setAuditReport(rep);
            setAuditedScript(target);
            setIsEditingSource(false);
        } finally {
            if (sourceReqSeqRef.current === reqId) {
                setAuditBusy(false);
            }
        }
    };

    const handleLoadLiveMx3 = async (): Promise<void> => {
        const reqId = ++sourceReqSeqRef.current;
        setSourceMode('live');
        setRepairNotice(null);
        setSyncedCountNotice(null);
        const exp = await store.exportMx3ScriptAsync();
        if (sourceReqSeqRef.current !== reqId) return;
        if (exp && exp.valid) {
            setMx3Script(exp.script);
            await handleAnalyzeMx3(exp.script, reqId);
        }
    };

    const handleLoadFaultyDemo = (): void => {
        const reqId = ++sourceReqSeqRef.current;
        setSourceMode('demo');
        setIsEditingSource(false);
        setMx3Script(SAMPLE_MX3_WITH_ISSUES);
        void handleAnalyzeMx3(SAMPLE_MX3_WITH_ISSUES, reqId);
    };

    const handleRepairMx3InPlace = async (): Promise<void> => {
        if (!auditReport) return;
        const freshReport =
            auditedScript === mx3Script
                ? auditReport
                : await analyzeMx3ScriptAsync(mx3Script, { demagMode: auditDemag });
        const repaired = applyGuidedMeshRepairToScript(mx3Script, freshReport);
        if (repaired.repaired) {
            const reqId = ++sourceReqSeqRef.current;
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
            await handleAnalyzeMx3(repaired.script, reqId);
        }
    };

    const editorPlaceholder = pickBilingual(
        biCopy(
            '// Paste or drop an existing .mx3 script here to audit discretization, thermal solvers, and spin-torque registers, or click "Load Audit Demo" / "Open .mx3 File".',
            '// 在此粘贴或拖入已有 .mx3 脚本以诊断网格离散、有限温度求解器与自旋力矩寄存器，也可点击“打开本地 .mx3”或“载入含缺陷示例”。',
        ),
        locale,
    );

    const extractedGrid = auditReport?.parseResult.extracted.grid ?? null;
    const isAuditStale = auditReport !== null && auditedScript !== mx3Script;
    const rawAuditedOvfSizes = extractedGrid
        ? estimateSingleFrameOvfSizes(extractedGrid.Nx, extractedGrid.Ny, extractedGrid.Nz)
        : null;
    const auditedOvfSizes = rawAuditedOvfSizes?.valid ? rawAuditedOvfSizes : null;

    return (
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
                            en="Existing MuMax3 (.mx3) Script Static Audit & One-Click Guided Mesh Repair"
                            zh="已有 MuMax3 (.mx3) 脚本静态语法诊断与一键 7-Smooth 网格修复"
                        />
                    </h2>
                    <div class="cf-sublabel text-text-muted">
                        <Bi
                            en="100% browser-local static syntax & physics audit (zero code execution) for pasted or local .mx3 scripts."
                            zh="纯浏览器本地静态语法与物理审计（零动态执行），专用于诊断和原地修复您本地或粘贴的 .mx3 脚本。"
                        />
                    </div>
                </div>

                <div class="flex items-center gap-1.5 flex-wrap">
                    <input
                        ref={mx3FileInputRef}
                        type="file"
                        accept=".mx3,.txt"
                        onChange={(e) => {
                            const fObj = (e.currentTarget as HTMLInputElement).files?.[0];
                            if (fObj) {
                                const reqId = ++sourceReqSeqRef.current;
                                void fObj.text().then((txt) => {
                                    if (sourceReqSeqRef.current !== reqId) return;
                                    setSourceMode('imported');
                                    setMx3Script(txt);
                                    void handleAnalyzeMx3(txt, reqId);
                                });
                            }
                            (e.currentTarget as HTMLInputElement).value = '';
                        }}
                        class="hidden"
                    />
                    <button
                        type="button"
                        data-action="pull-live-mx3"
                        aria-pressed={sourceMode === 'live' ? 'true' : 'false'}
                        onClick={() => {
                            void handleLoadLiveMx3();
                        }}
                        class={sourceMode === 'live' ? BTN_SMALL_PRIMARY : BTN_SMALL}
                    >
                        <Bi
                            en="Audit Current Core Calculator Parameters"
                            zh="审计当前主计算器参数"
                        />
                    </button>
                    <button
                        type="button"
                        data-action="open-local-mx3"
                        onClick={() => mx3FileInputRef.current?.click()}
                        class={BTN_SMALL}
                    >
                        <Bi en="Open .mx3 File" zh="打开本地 .mx3" />
                    </button>
                    <button
                        type="button"
                        data-action="load-mx3-demo"
                        aria-pressed={sourceMode === 'demo' ? 'true' : 'false'}
                        onClick={handleLoadFaultyDemo}
                        class={sourceMode === 'demo' ? BTN_SMALL_PRIMARY : BTN_SMALL}
                    >
                        <Bi en="Load Audit Demo" zh="载入含缺陷示例" />
                    </button>
                </div>
            </div>

            <div class="p-3.5 space-y-3.5 min-w-0">
                {/* Clean Role-Separation Cross-Link to Tab 5 Commented .mx3 Template & Paper Tables */}
                {onNavigateExports ? (
                    <div
                        data-mx3-role-crosslink="to-exports"
                        class="border border-border rounded bg-surface px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs"
                    >
                        <span class="cf-sublabel text-text-muted">
                            <Bi
                                en="Need to generate a rich self-documenting .mx3 template, LaTeX booktabs table, or JSON snapshot from the current calculator?"
                                zh="若需从当前主计算器参数生成带完整单位与弛豫工作流注释的 .mx3 模板、LaTeX 论文表格或 JSON 存档："
                            />
                        </span>
                        <button
                            type="button"
                            data-action="jump-mx3-audit-to-exports"
                            onClick={onNavigateExports}
                            class={BTN_JUMP}
                        >
                            <Bi
                                en="Export Commented .mx3 & Tables →"
                                zh="前往导出带注释 .mx3 模板与表格 →"
                            />
                        </button>
                    </div>
                ) : null}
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
                    <div class="xl:col-span-6 cf-mx3-audit-left-col min-w-0">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            {isAdvanced ? (
                                <div class="flex items-center gap-1">
                                    {(['thin-film', 'aharoni-prism'] as const).map((dm) => (
                                        <button
                                            key={dm}
                                            type="button"
                                            aria-pressed={auditDemag === dm ? 'true' : 'false'}
                                            onClick={() => setAuditDemag(dm)}
                                            class={
                                                auditDemag === dm ? BTN_SMALL_PRIMARY : BTN_SMALL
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
                                    <Bi en="Save Repaired .mx3" zh="保存修复后 .mx3" />
                                </button>
                                <button
                                    type="button"
                                    data-action="toggle-mx3-soft-wrap"
                                    aria-pressed={isEditingSource ? 'true' : 'false'}
                                    onClick={() => {
                                        const nextEdit = !isEditingSource;
                                        setIsEditingSource(nextEdit);
                                        if (nextEdit && typeof window !== 'undefined') {
                                            window.requestAnimationFrame(() => {
                                                editorTextareaRef.current?.focus();
                                            });
                                        }
                                    }}
                                    class={isEditingSource ? BTN_SMALL_PRIMARY : BTN_SMALL}
                                >
                                    <Bi
                                        en={
                                            isEditingSource
                                                ? 'Numbered View'
                                                : 'Edit Script'
                                        }
                                        zh={
                                            isEditingSource
                                                ? '带行号检视'
                                                : '编辑脚本'
                                        }
                                    />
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

                        {!isEditingSource ? (
                            <div
                                data-mx3-editor-mode="softwrap-numbered"
                                class="cf-mx3-audit-editor-slot min-w-0 max-w-full"
                            >
                                <SoftWrapLogicalCodeView
                                    code={mx3Script}
                                    placeholder={editorPlaceholder}
                                    maxHeightClass="max-h-[300px]"
                                    stretchDesktop
                                    headerNote={
                                        <Bi
                                            en={`${physicalLineCount} logical \\n lines · soft-wrapped (continuations indented, no line number)`}
                                            zh={`共 ${physicalLineCount} 个真实 \\n 物理行 · 自动折行（续行悬挂缩进且不标行号）`}
                                        />
                                    }
                                    headerAction={
                                        <button
                                            type="button"
                                            data-action="mx3-open-edit"
                                            onClick={() => {
                                                setIsEditingSource(true);
                                                if (typeof window !== 'undefined') {
                                                    window.requestAnimationFrame(() => {
                                                        editorTextareaRef.current?.focus();
                                                    });
                                                }
                                            }}
                                            class="text-accent underline cursor-pointer"
                                        >
                                            <Bi en="Edit Script →" zh="编辑脚本源码 →" />
                                        </button>
                                    }
                                />
                            </div>
                        ) : (
                            <div
                                data-mx3-editor-mode="softwrap-edit"
                                class="cf-mx3-softwrap-shell cf-mx3-stretch-xl min-w-0 max-w-full"
                            >
                                <div class="px-2.5 py-1 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap text-[11px] text-text-muted shrink-0">
                                    <span>
                                        <Bi
                                            en={`Editing .mx3 source (${physicalLineCount} logical \\n lines · soft-wrapped)`}
                                            zh={`正在编辑 .mx3 源码（共 ${physicalLineCount} 个真实 \\n 物理行 · 自动换行）`}
                                        />
                                    </span>
                                    <button
                                        type="button"
                                        data-action="mx3-return-numbered"
                                        onClick={() => setIsEditingSource(false)}
                                        class="text-accent underline cursor-pointer"
                                    >
                                        <Bi en="Numbered View →" zh="返回带行号检视 →" />
                                    </button>
                                </div>
                                <textarea
                                    ref={editorTextareaRef}
                                    rows={13}
                                    wrap="soft"
                                    value={mx3Script}
                                    placeholder={editorPlaceholder}
                                    onInput={(e) => {
                                        sourceReqSeqRef.current += 1;
                                        setSourceMode('manual');
                                        setMx3Script(
                                            (e.currentTarget as HTMLTextAreaElement).value,
                                        );
                                    }}
                                    spellcheck={false}
                                    aria-label="MuMax3 script source editor"
                                    class="cf-code cf-mx3-softwrap-textarea h-[280px] text-foreground focus:outline-none"
                                />
                            </div>
                        )}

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
                                        en="Complete the physics convention prompt (or click 'Load Audit Demo') to run the 19-code MuMax3 physical audit."
                                        zh="请先完成零假设物理约定确认（或点击“载入含缺陷示例”）以运行 19 类 MuMax3 物理审计。"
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
                                            tone={auditReport.counts.error > 0 ? 'fail' : 'ok'}
                                        >
                                            <Bi
                                                en={`Errors: ${auditReport.counts.error}`}
                                                zh={`错误: ${auditReport.counts.error}`}
                                            />
                                        </FinalPill>
                                        <FinalPill
                                            tone={auditReport.counts.warning > 0 ? 'warn' : 'ok'}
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
                                        {isAuditStale ? (
                                            <FinalPill tone="warn">
                                                <Bi
                                                    en="Script Modified · Click Analyze .mx3"
                                                    zh="脚本已修改 · 请点击执行物理审计"
                                                />
                                            </FinalPill>
                                        ) : null}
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
                                                disabled={isAuditStale}
                                                onClick={() => {
                                                    const applied = applyExtractedMx3ToStore(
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

                                {auditedOvfSizes ? (
                                    <div
                                        data-audit-ovf-size
                                        class="border border-border rounded bg-surface px-3 py-1.5 flex items-center justify-between gap-2 flex-wrap text-[11.5px] cf-tabular"
                                    >
                                        <span class="inline-flex items-center gap-1 text-text-muted">
                                            <Bi
                                                en="Audited Script 1-Frame OVF Size:"
                                                zh="该脚本单帧 OVF 体积:"
                                            />
                                            <StandaloneInfoPopover
                                                infoId="ovf_size"
                                                symbolForAria="Audited script OVF file size"
                                            />
                                        </span>
                                        <span class="text-foreground">
                                            <code class="cf-code">OVF2_BINARY</code>{' '}
                                            <strong>
                                                {formatByteCount(auditedOvfSizes.ovf2BinaryBytes)}
                                            </strong>{' '}
                                            · <code class="cf-code">OVF1_BINARY</code>{' '}
                                            {formatByteCount(auditedOvfSizes.ovf1BinaryBytes)} ·{' '}
                                            <code class="cf-code">OVF2_TEXT</code> ~
                                            {formatByteCount(auditedOvfSizes.ovf2TextBytes)}
                                        </span>
                                    </div>
                                ) : null}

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
                                                    disabled={isAuditStale}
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
                                                    disabled={isAuditStale}
                                                    onClick={() => {
                                                        const sug =
                                                            auditReport.guidedMeshAdvisor
                                                                ?.suggestion;
                                                        if (sug) {
                                                            store.applyGuidedMeshValues(sug.after, {
                                                                displaySignificantDigits: 5,
                                                            });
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
                                        <div class="w-full max-w-full min-w-0 overflow-hidden">
                                            <pre class="cf-code m-0 p-2 w-full max-w-full min-w-0 border border-border rounded bg-surface overflow-x-auto">
                                                {
                                                    auditReport.guidedMeshAdvisor.suggestion
                                                        .mx3Snippet
                                                }
                                            </pre>
                                        </div>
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
                                                        <Bi text={SEVERITY_LABEL[d.severity]} /> ·{' '}
                                                        {d.code}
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
                                                                d.remediationZh ?? d.remediation,
                                                            )}
                                                        />
                                                    </div>
                                                ) : null}
                                            </div>
                                        ))
                                    )}
                                </div>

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
                                                            auditReport.assumedDefaultsZh?.[i] ??
                                                                defEn,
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
    );
}
