import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
    Bi,
    DESIGN_CONTRACT,
    WALL_ANGLE_TARGET_DEG,
    analyzeMx3ScriptAsync,
    applyGuidedMeshRepairToScript,
    localeSignal,
    runGuidedMeshAdvisorAsync,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import type {
    GuidedMeshAdvisorResult,
    Mx3DiagnosticsReport,
} from '../../../utils/micromag/diagnostics.ts';
import {
    DerivedQuantityRow,
    NotebookCell,
    NotebookFieldInput,
    StatusBadge,
    copyTextSafe,
    formatScalarValue,
    gradeToBadgeTone,
    type NotebookDisclosureMode,
} from './NotebookPrimitives.tsx';

const SAMPLE_MX3_SCRIPT = `// Sample Pt/Co thin-film .mx3 script with intentional mesh & cuFFT issues
SetGridsize(250, 250, 1)
SetCellsize(4e-9, 4e-9, 0.4e-9)

Msat = 580e3
Aex = 15e-12
Ku1 = 800e3
anisU = vector(0, 0, 1)
Dind = 3.0e-3
alpha = 0.3

m = neelskyrmion(1, -1)
relax()
`;

export function Section3MeshAndMx3Body(props: {
    readonly store: CalculatorStore;
    readonly disclosureMode: NotebookDisclosureMode;
}): JSX.Element {
    const { store, disclosureMode } = props;
    const locale = localeSignal.value;
    const mh = store.meshHealth.value;
    const statics = store.coreStatics.value;
    const preferEng = store.unitSystem.value === 'engineering';
    const isAdvMode = disclosureMode === 'advanced';

    // Progressive subsections inside §03
    const [pbcDetailsOpen, setPbcDetailsOpen] = useState<boolean>(isAdvMode);
    const [mx3AuditorOpen, setMx3AuditorOpen] = useState<boolean>(isAdvMode);

    useEffect(() => {
        setPbcDetailsOpen(isAdvMode);
        setMx3AuditorOpen(isAdvMode);
    }, [isAdvMode]);

    // Live notebook Guided Mesh Advisor state
    const [liveAdvisor, setLiveAdvisor] = useState<GuidedMeshAdvisorResult | null>(null);
    const [advisorBusy, setAdvisorBusy] = useState(false);

    // Local .mx3 Script Auditor state
    const [mx3Script, setMx3Script] = useState(SAMPLE_MX3_SCRIPT);
    const [mx3Report, setMx3Report] = useState<Mx3DiagnosticsReport | null>(null);
    const [mx3Busy, setMx3Busy] = useState(false);
    const [repairFeedback, setRepairFeedback] = useState<string | null>(null);
    const [copiedSnippet, setCopiedSnippet] = useState(false);

    const hasPbcInvalidOrNonZero =
        store.invalidDraftFields.value.some(
            (k) => k === 'PBC_x' || k === 'PBC_y' || k === 'PBC_z',
        ) ||
        (store.fields.PBC_x.siValue.value ?? 0) > 0 ||
        (store.fields.PBC_y.siValue.value ?? 0) > 0 ||
        (store.fields.PBC_z.siValue.value ?? 0) > 0;

    const effectivePbcOpen = pbcDetailsOpen || hasPbcInvalidOrNonZero;

    const handleRunLiveAdvisor = async (): Promise<void> => {
        const nx = store.fields.Nx.siValue.value;
        const ny = store.fields.Ny.siValue.value;
        const nz = store.fields.Nz.siValue.value;
        const dx = store.fields.dx.siValue.value;
        const dy = store.fields.dy.siValue.value;
        const dz = store.fields.dz.siValue.value;
        if (
            !statics ||
            !statics.valid ||
            nx === null ||
            ny === null ||
            nz === null ||
            dx === null ||
            dy === null ||
            dz === null
        ) {
            return;
        }
        setAdvisorBusy(true);
        try {
            const res = await runGuidedMeshAdvisorAsync({
                Nx: nx,
                Ny: ny,
                Nz: nz,
                dx,
                dy,
                dz,
                PBC_x: store.fields.PBC_x.siValue.value ?? 0,
                PBC_y: store.fields.PBC_y.siValue.value ?? 0,
                PBC_z: store.fields.PBC_z.siValue.value ?? 0,
                statics,
                ...(mh?.valid ? { baselineMesh: mh.raw } : {}),
            });
            setLiveAdvisor(res);
        } finally {
            setAdvisorBusy(false);
        }
    };

    const handleAuditMx3 = async (overrideScript?: string): Promise<void> => {
        const targetScript = overrideScript ?? mx3Script;
        setMx3AuditorOpen(true);
        setMx3Busy(true);
        try {
            const rep = await analyzeMx3ScriptAsync(targetScript, {
                demagMode: store.demagMode.value,
            });
            setMx3Report(rep);
        } finally {
            setMx3Busy(false);
        }
    };

    const handleRepairMx3InPlace = async (): Promise<void> => {
        if (!mx3Report) return;
        const repaired = applyGuidedMeshRepairToScript(mx3Script, mx3Report);
        if (repaired.repaired) {
            setMx3Script(repaired.script);
            setRepairFeedback(
                locale === 'zh-CN'
                    ? `已原地替换 SetGridsize (第 ${repaired.replacedGridLine ?? '新增'} 行) 与 SetCellsize (第 ${repaired.replacedCellLine ?? '新增'} 行)，并重新执行诊断。`
                    : `Replaced SetGridsize (line ${repaired.replacedGridLine ?? 'prepended'}) & SetCellsize (line ${repaired.replacedCellLine ?? 'prepended'}) in-place and re-verified.`,
            );
            await handleAuditMx3(repaired.script);
        }
    };

    const handleLoadFromNotebook = async (): Promise<void> => {
        setMx3AuditorOpen(true);
        const exported = await store.exportMx3ScriptAsync();
        if (exported && exported.script) {
            setMx3Script(exported.script);
            setRepairFeedback(null);
            await handleAuditMx3(exported.script);
        }
    };

    const handleFileUpload = (ev: Event): void => {
        const inputEl = ev.currentTarget as HTMLInputElement;
        const file = inputEl.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === 'string') {
                setMx3AuditorOpen(true);
                setMx3Script(reader.result);
                setRepairFeedback(null);
                void handleAuditMx3(reader.result);
            }
        };
        reader.readAsText(file);
    };

    return (
        <>
            {/* Cell 3.1: Finite-Difference Grid & Transparent Mesh Health */}
            <NotebookCell
                cellTag="In/Out 3.1"
                titleEn="Finite-Difference Grid & Transparent Lateral / Vertical Discretization Audit"
                titleZh="有限差分网格输入与横向 / 纵向透明离散健康度审计"
                equationAscii="max(dx, dy) / l_min < 0.50 | dtheta_max <= 20 deg"
                headerExtra={
                    <button
                        type="button"
                        onClick={() => {
                            const tVal = store.fields.t.siValue.value;
                            const nz = store.fields.Nz.siValue.value ?? 1;
                            if (tVal !== null && tVal > 0 && nz >= 1) {
                                store.fields.dz.setSiValue(tVal / nz);
                            }
                        }}
                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                    >
                        <Bi en="Sync dz = t / Nz" zh="同步 dz = t / Nz" />
                    </button>
                }
            >
                {mh === null || !mh.valid ? (
                    <div class="text-xs text-text-muted">
                        <Bi
                            en="Mesh health diagnostics activate automatically once Section 02 core statics and positive grid dimensions (Nx, Ny, Nz, dx, dy, dz) are valid."
                            zh="完善第 02 节核心静磁参数与正整数网格步长后，将自动实时计算网格离散健康度指标。"
                        />
                    </div>
                ) : (
                    <div class="space-y-2.5">
                        {/* Four Separate Transparent 3-Tier Discretization KPI Cards */}
                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                            {/* 1. Lateral Discretization */}
                            <div class="border border-border rounded p-2.5 space-y-1 min-w-0">
                                <div class="flex items-center justify-between gap-1 flex-wrap">
                                    <span class="text-xs text-text-muted">
                                        <Bi en="Lateral Ratio" zh="横向网格比值" />
                                    </span>
                                    <StatusBadge
                                        tone={gradeToBadgeTone(mh.lateralGrade)}
                                        prefix={mh.lateralGrade.toUpperCase()}
                                    />
                                </div>
                                <div class="font-mono tabular-nums text-lg font-bold text-foreground">
                                    {formatScalarValue(mh.lateralResolutionRatio.value, 4)}
                                </div>
                                <div class="font-mono tabular-nums text-[11px] text-text-muted break-words">
                                    max(dx,dy) / {mh.raw.controllingScale ?? 'l_min'} (
                                    {formatScalarValue((mh.raw.l_min.value ?? 0) * 1e9, 4)} nm)
                                </div>
                            </div>

                            {/* 2. Active Vertical Discretization (Nz = 1 vs Nz > 1) */}
                            <div class="border border-border rounded p-2.5 space-y-1 min-w-0">
                                <div class="flex items-center justify-between gap-1 flex-wrap">
                                    <span class="text-xs text-text-muted">
                                        <Bi en="Active Vertical" zh="有效纵向离散" />
                                    </span>
                                    <StatusBadge
                                        tone={gradeToBadgeTone(mh.verticalGrade)}
                                        prefix={
                                            mh.isSingle2DLayer
                                                ? '2D (Nz=1)'
                                                : mh.verticalGrade.toUpperCase()
                                        }
                                    />
                                </div>
                                <div class="font-mono tabular-nums text-lg font-bold text-foreground">
                                    {mh.isSingle2DLayer ? (
                                        <Bi en="0 (d/dz = 0)" zh="0 (无 z 导数)" />
                                    ) : (
                                        formatScalarValue(mh.activeVerticalResolutionRatio.value, 4)
                                    )}
                                </div>
                                <div class="font-mono tabular-nums text-[11px] text-text-muted break-words">
                                    {mh.isSingle2DLayer ? (
                                        mh.nz1VerticalPenaltyBypassed ? (
                                            <Bi
                                                en="False Nz=1 dz penalty bypassed"
                                                zh="已豁免单层 Nz=1 伪纵向惩罚"
                                            />
                                        ) : (
                                            <Bi
                                                en="Single 2D layer (no z-derivative)"
                                                zh="单层二维薄膜 (d/dz = 0)"
                                            />
                                        )
                                    ) : (
                                        `dz / l_min (Nz = ${store.fields.Nz.siValue.value ?? ''})`
                                    )}
                                </div>
                            </div>

                            {/* 3. Domain-Wall Neighbor Angle (<= 20 deg target) */}
                            <div class="border border-border rounded p-2.5 space-y-1 min-w-0">
                                <div class="flex items-center justify-between gap-1 flex-wrap">
                                    <span class="text-xs text-text-muted">
                                        <Bi en="Wall Spin Angle" zh="畴壁相邻转角" />
                                    </span>
                                    <StatusBadge
                                        tone={
                                            mh.wallAngleStatus === 'pass'
                                                ? 'pass'
                                                : mh.wallAngleStatus === 'refinement-advisory'
                                                  ? 'warn'
                                                  : mh.wallAngleStatus === 'undersampled'
                                                    ? 'fail'
                                                    : 'neutral'
                                        }
                                        prefix={mh.wallAngleStatus.toUpperCase()}
                                    />
                                </div>
                                <div class="flex items-baseline gap-1">
                                    <span class="font-mono tabular-nums text-lg font-bold text-foreground">
                                        {mh.raw.dtheta_max_deg.status === 'ok' &&
                                        mh.raw.dtheta_max_deg.value !== null
                                            ? formatScalarValue(mh.raw.dtheta_max_deg.value, 4)
                                            : 'N/A'}
                                    </span>
                                    {mh.raw.dtheta_max_deg.status === 'ok' &&
                                        mh.raw.dtheta_max_deg.value !== null && (
                                            <span class="font-mono text-xs text-text-muted">
                                                deg
                                            </span>
                                        )}
                                </div>
                                <div class="font-mono tabular-nums text-[11px] text-text-muted break-words">
                                    <Bi en="Target" zh="目标" /> {'<='} {WALL_ANGLE_TARGET_DEG} deg
                                    (0.349 * Delta_eff)
                                </div>
                            </div>

                            {/* 4. 7-Smooth cuFFT & GPU VRAM */}
                            <div class="border border-border rounded p-2.5 space-y-1 min-w-0">
                                <div class="flex items-center justify-between gap-1 flex-wrap">
                                    <span class="text-xs text-text-muted">
                                        <Bi en="cuFFT & VRAM" zh="cuFFT 与显存" />
                                    </span>
                                    <StatusBadge
                                        tone={mh.raw.cufft.allSmooth ? 'pass' : 'warn'}
                                        prefix={mh.raw.cufft.allSmooth ? '7-SMOOTH' : 'NON-SMOOTH'}
                                    />
                                </div>
                                <div class="flex items-baseline gap-1">
                                    <span class="font-mono tabular-nums text-lg font-bold text-foreground">
                                        {formatScalarValue(mh.raw.vramEstimateMB.value, 4)}
                                    </span>
                                    <span class="font-mono text-xs text-text-muted">MB</span>
                                </div>
                                <div class="font-mono tabular-nums text-[11px] text-text-muted break-words">
                                    N = {formatScalarValue(mh.raw.N_total.value, 6)} | OVF:{' '}
                                    {formatScalarValue(
                                        (mh.raw.ovfBinary4Bytes.value ?? 0) / (1024 * 1024),
                                        3,
                                    )}{' '}
                                    MiB
                                </div>
                            </div>
                        </div>

                        {mh.transparencyNote && (
                            <div class="border border-dashed border-foreground rounded p-2 text-xs bg-background break-words">
                                <span class="font-mono font-bold mr-1.5">[NOTE]</span>
                                <Bi text={mh.transparencyNote} />
                            </div>
                        )}
                    </div>
                )}

                {/* Primary 6 Grid & Cell Size Inputs (all unsigned, short units -> >= 145px inner width) */}
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-border">
                    <NotebookFieldInput
                        field={store.fields.Nx}
                        store={store}
                        idPrefix="v3-sec3"
                    />
                    <NotebookFieldInput
                        field={store.fields.Ny}
                        store={store}
                        idPrefix="v3-sec3"
                    />
                    <NotebookFieldInput
                        field={store.fields.Nz}
                        store={store}
                        idPrefix="v3-sec3"
                    />
                    <NotebookFieldInput
                        field={store.fields.dx}
                        store={store}
                        idPrefix="v3-sec3"
                    />
                    <NotebookFieldInput
                        field={store.fields.dy}
                        store={store}
                        idPrefix="v3-sec3"
                    />
                    <NotebookFieldInput
                        field={store.fields.dz}
                        store={store}
                        idPrefix="v3-sec3"
                    />
                </div>

                {/* Live Notebook Guided Mesh Advisor */}
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <button
                        type="button"
                        disabled={advisorBusy || !statics?.valid}
                        onClick={() => void handleRunLiveAdvisor()}
                        class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer disabled:opacity-40`}
                    >
                        {advisorBusy ? (
                            <Bi en="Synthesizing..." zh="正在计算修复网格..." />
                        ) : (
                            <Bi
                                en="Run Box-Preserving 7-Smooth Guided Mesh Advisor"
                                zh="运行保尺寸 7-Smooth 网格优化顾问"
                            />
                        )}
                    </button>
                    {liveAdvisor !== null && !liveAdvisor.triggered && (
                        <span class="text-xs font-mono text-text-muted">
                            <Bi
                                en="Current notebook mesh already satisfies all resolution and 7-smooth cuFFT checks."
                                zh="当前网格已满足全部空间分辨率与 7-smooth cuFFT 判据，无需修复。"
                            />
                        </span>
                    )}
                </div>

                {liveAdvisor?.triggered && liveAdvisor.suggestion && (
                    <div class="border border-accent rounded p-2.5 bg-background space-y-2 text-xs">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <strong class="font-mono">
                                <Bi
                                    en="Box-Preserving 7-Smooth Mesh Suggestion"
                                    zh="保持物理尺寸不变的 7-Smooth 网格建议"
                                />
                            </strong>
                            <button
                                type="button"
                                onClick={() => {
                                    const after = liveAdvisor.suggestion!.after;
                                    store.applyGuidedMeshValues({
                                        Nx: after.Nx,
                                        Ny: after.Ny,
                                        Nz: after.Nz,
                                        dx: after.dx,
                                        dy: after.dy,
                                        dz: after.dz,
                                    });
                                }}
                                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer`}
                            >
                                <Bi
                                    en="Apply Recommended Mesh to Notebook"
                                    zh="一键应用推荐网格至计算器"
                                />
                            </button>
                        </div>
                        <pre class="font-mono text-xs border border-border rounded p-2 overflow-x-auto max-w-full m-0">
                            <code>{liveAdvisor.suggestion.mx3Snippet}</code>
                        </pre>
                    </div>
                )}

                {/* Level-1 Collapsible Sub-block: PBC Copies & Per-Axis cuFFT / Box Breakdown */}
                <NotebookCell
                    cellTag="3.1b"
                    titleEn="Periodic Boundary Copies (PBC) & Per-Axis 7-Smooth cuFFT Breakdown"
                    titleZh="周期边界镜像重数 (PBC) 与各轴 7-Smooth cuFFT 质因数分解明细"
                    collapsible={true}
                    isOpen={effectivePbcOpen}
                    onToggle={() => setPbcDetailsOpen((v) => !v)}
                    collapsedSummary={`PBC = (${store.fields.PBC_x.siValue.value ?? 0}, ${store.fields.PBC_y.siValue.value ?? 0}, ${store.fields.PBC_z.siValue.value ?? 0})`}
                >
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <NotebookFieldInput
                            field={store.fields.PBC_x}
                            store={store}
                            idPrefix="v3-sec3"
                        />
                        <NotebookFieldInput
                            field={store.fields.PBC_y}
                            store={store}
                            idPrefix="v3-sec3"
                        />
                        <NotebookFieldInput
                            field={store.fields.PBC_z}
                            store={store}
                            idPrefix="v3-sec3"
                        />
                    </div>

                    {mh?.valid && (
                        <div class="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                            <div class="border border-border rounded p-2.5 min-w-0">
                                <DerivedQuantityRow
                                    symbol="l_min"
                                    labelEn={`Controlling Continuum Scale (${mh.raw.controllingScale ?? 'auto'})`}
                                    labelZh={`主导微磁特征长度 (${mh.raw.controllingScale ?? 'auto'})`}
                                    formula="min(l_ex, Delta_eff, xi_DMI)"
                                    quantity={mh.raw.l_min}
                                    siUnit="m"
                                    engUnit="nm"
                                    preferEngineering={preferEng}
                                />
                                <DerivedQuantityRow
                                    symbol="N_DW"
                                    labelEn="Cells Across Lilley Domain Wall"
                                    labelZh="Lilley 全畴壁内采样格点数"
                                    formula="delta_DW / max(dx, dy)"
                                    quantity={mh.raw.cells_per_DW}
                                    siUnit="cells"
                                />
                                <DerivedQuantityRow
                                    symbol="Box"
                                    labelEn="Simulation Box Lateral Length Lx"
                                    labelZh="模拟盒子横向尺寸 Lx"
                                    formula="Lx = Nx * dx"
                                    quantity={mh.raw.boxSize.Lx}
                                    siUnit="m"
                                    engUnit="nm"
                                    preferEngineering={preferEng}
                                />
                            </div>

                            <div class="border border-border rounded p-2.5 space-y-2 text-xs font-mono tabular-nums min-w-0">
                                <div class="font-bold text-text-muted">
                                    <Bi
                                        en="Per-Axis 7-Smooth cuFFT Prime Check (2^a * 3^b * 5^c * 7^d)"
                                        zh="各轴 7-Smooth cuFFT 质因数分解校验 (2^a * 3^b * 5^c * 7^d)"
                                    />
                                </div>
                                {(['Nx', 'Ny', 'Nz'] as const).map((ax) => {
                                    const chk = mh.raw.cufft[ax];
                                    if (!chk) return null;
                                    return (
                                        <div
                                            key={ax}
                                            class="flex items-center justify-between gap-2 border-b border-border pb-1 last:border-b-0 flex-wrap"
                                        >
                                            <span>
                                                {ax} = <strong>{chk.n}</strong>
                                            </span>
                                            {chk.isSmooth ? (
                                                <span>[7-smooth OK]</span>
                                            ) : (
                                                <span>
                                                    [Non-smooth {'->'} {chk.lower} / {chk.upper}]
                                                </span>
                                            )}
                                        </div>
                                    );
                                })}
                                {mh.raw.spiralWinding.length > 0 && (
                                    <div class="pt-1 border-t border-border space-y-1">
                                        {mh.raw.spiralWinding.map((sw) => (
                                            <div key={sw.axis} class="text-[11px] break-words">
                                                PBC-{sw.axis}: N_wind ={' '}
                                                {formatScalarValue(sw.N_wind.value, 3)}, mismatch ={' '}
                                                {formatScalarValue(
                                                    (sw.relativePitchMismatch.value ?? 0) * 100,
                                                    3,
                                                )}
                                                %
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </NotebookCell>
            </NotebookCell>

            {/* Level-2 On-Demand Cell 3.2: Local .mx3 Parser, 19-Code Diagnostics & One-Click Repair */}
            <NotebookCell
                cellTag="In/Out 3.2"
                titleEn="Static .mx3 Script Parser, 19-Code Physics Auditor & One-Click Mesh Repair"
                titleZh="本地 .mx3 脚本静态解析器、19 类物理陷阱诊断与一键原地网格修复"
                collapsible={true}
                isOpen={mx3AuditorOpen}
                onToggle={() => setMx3AuditorOpen((v) => !v)}
                collapsedSummary={
                    mx3Report ? (
                        `ERR:${mx3Report.counts.error} | WARN:${mx3Report.counts.warning} | INFO:${mx3Report.counts.info}`
                    ) : (
                        <Bi
                            en="Zero-eval static lexer audit & one-click in-place mesh repair"
                            zh="零动态执行静态词法解析与一键保尺寸网格原地修复"
                        />
                    )
                }
                headerExtra={
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <button
                            type="button"
                            onClick={() => void handleLoadFromNotebook()}
                            class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                        >
                            <Bi en="Load Active .mx3" zh="载入当前 .mx3" />
                        </button>
                        <label class="text-xs font-medium border border-border rounded px-2.5 py-1.5 cursor-pointer hover:border-accent hover:text-accent bg-background text-foreground">
                            <Bi en="Open .mx3 File" zh="打开本地 .mx3" />
                            <input
                                type="file"
                                accept=".mx3,.txt"
                                onChange={handleFileUpload}
                                class="hidden"
                            />
                        </label>
                    </div>
                }
            >
                <div class="space-y-2.5 min-w-0">
                    <textarea
                        rows={8}
                        value={mx3Script}
                        aria-label={
                            locale === 'zh-CN'
                                ? '待诊断的 MuMax3 .mx3 脚本源码'
                                : 'MuMax3 .mx3 script source for static audit'
                        }
                        onInput={(e) =>
                            setMx3Script((e.currentTarget as HTMLTextAreaElement).value)
                        }
                        spellcheck={false}
                        class="w-full font-mono text-xs p-2.5 border border-border rounded bg-background text-foreground"
                    />

                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <div class="flex items-center gap-2 flex-wrap">
                            <button
                                type="button"
                                disabled={mx3Busy}
                                onClick={() => void handleAuditMx3()}
                                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer`}
                            >
                                {mx3Busy ? (
                                    <Bi en="Auditing .mx3..." zh="正在静态审计..." />
                                ) : (
                                    <Bi
                                        en="Audit .mx3 Script (Zero-Eval Static Lexer)"
                                        zh="静态审计 .mx3 脚本（零动态执行）"
                                    />
                                )}
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setMx3Script(SAMPLE_MX3_SCRIPT);
                                    setRepairFeedback(null);
                                }}
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                            >
                                <Bi en="Reset Sample" zh="恢复示例脚本" />
                            </button>
                        </div>

                        {mx3Report && (
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <StatusBadge
                                    tone={mx3Report.counts.error > 0 ? 'fail' : 'pass'}
                                    prefix="ERR"
                                    monoText={String(mx3Report.counts.error)}
                                />
                                <StatusBadge
                                    tone={mx3Report.counts.warning > 0 ? 'warn' : 'neutral'}
                                    prefix="WARN"
                                    monoText={String(mx3Report.counts.warning)}
                                />
                                <StatusBadge
                                    tone="neutral"
                                    prefix="INFO"
                                    monoText={String(mx3Report.counts.info)}
                                />
                            </div>
                        )}
                    </div>

                    {repairFeedback && (
                        <div
                            role="status"
                            class="text-xs font-mono border border-accent text-accent rounded p-2 bg-background break-words"
                        >
                            [REPAIRED] {repairFeedback}
                        </div>
                    )}

                    {mx3Report && (
                        <div class="space-y-2.5 pt-2 border-t border-border min-w-0">
                            <div class="border border-border rounded p-2.5 text-xs font-mono tabular-nums space-y-1">
                                <div class="font-bold">
                                    <Bi en="Extracted Top-Level Parameters:" zh="静态提取顶层参数:" />
                                </div>
                                <div class="flex flex-wrap gap-x-4 gap-y-1 text-text-muted">
                                    {mx3Report.parseResult.extracted.grid && (
                                        <span>
                                            Grid: {mx3Report.parseResult.extracted.grid.Nx} x{' '}
                                            {mx3Report.parseResult.extracted.grid.Ny} x{' '}
                                            {mx3Report.parseResult.extracted.grid.Nz} (L
                                            {mx3Report.parseResult.extracted.grid.line})
                                        </span>
                                    )}
                                    {mx3Report.parseResult.extracted.cellSize && (
                                        <span>
                                            Cell:{' '}
                                            {formatScalarValue(
                                                mx3Report.parseResult.extracted.cellSize.dx * 1e9,
                                                4,
                                            )}{' '}
                                            x{' '}
                                            {formatScalarValue(
                                                mx3Report.parseResult.extracted.cellSize.dy * 1e9,
                                                4,
                                            )}{' '}
                                            x{' '}
                                            {formatScalarValue(
                                                mx3Report.parseResult.extracted.cellSize.dz * 1e9,
                                                4,
                                            )}{' '}
                                            nm
                                        </span>
                                    )}
                                    {mx3Report.parseResult.extracted.Msat && (
                                        <span>
                                            Msat ={' '}
                                            {formatScalarValue(
                                                mx3Report.parseResult.extracted.Msat.value,
                                                4,
                                            )}{' '}
                                            A/m
                                        </span>
                                    )}
                                    {mx3Report.parseResult.extracted.Aex && (
                                        <span>
                                            Aex ={' '}
                                            {formatScalarValue(
                                                mx3Report.parseResult.extracted.Aex.value,
                                                4,
                                            )}{' '}
                                            J/m
                                        </span>
                                    )}
                                    {mx3Report.parseResult.extracted.Ku1 && (
                                        <span>
                                            Ku1 ={' '}
                                            {formatScalarValue(
                                                mx3Report.parseResult.extracted.Ku1.value,
                                                4,
                                            )}{' '}
                                            J/m^3
                                        </span>
                                    )}
                                    {mx3Report.parseResult.extracted.Dind && (
                                        <span>
                                            Dind ={' '}
                                            {formatScalarValue(
                                                mx3Report.parseResult.extracted.Dind.value,
                                                4,
                                            )}{' '}
                                            J/m^2
                                        </span>
                                    )}
                                    {mx3Report.parseResult.extracted.alpha && (
                                        <span>
                                            alpha ={' '}
                                            {formatScalarValue(
                                                mx3Report.parseResult.extracted.alpha.value,
                                                4,
                                            )}
                                        </span>
                                    )}
                                </div>
                                {mx3Report.assumedDefaults.length > 0 && (
                                    <div class="text-[11px] break-words">
                                        <Bi en="Assumed defaults: " zh="默认参数项: " />
                                        {mx3Report.assumedDefaults.join(', ')}
                                    </div>
                                )}
                            </div>

                            {mx3Report.guidedMeshAdvisor?.triggered &&
                                mx3Report.guidedMeshAdvisor.suggestion && (
                                    <div class="border-2 border-accent rounded p-2.5 bg-background space-y-2 min-w-0">
                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                            <StatusBadge
                                                tone="active"
                                                prefix="ADVISOR"
                                                en="Box-Preserving 7-Smooth Mesh Repair Ready"
                                                zh="保尺寸 7-Smooth 网格一键修复方案就绪"
                                            />
                                            <div class="flex items-center gap-1.5 flex-wrap">
                                                <button
                                                    type="button"
                                                    onClick={() => void handleRepairMx3InPlace()}
                                                    class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer`}
                                                >
                                                    <Bi
                                                        en="Repair .mx3 In-Place"
                                                        zh="一键原地修复 .mx3"
                                                    />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const aft =
                                                            mx3Report.guidedMeshAdvisor!.suggestion!
                                                                .after;
                                                        store.applyGuidedMeshValues({
                                                            Nx: aft.Nx,
                                                            Ny: aft.Ny,
                                                            Nz: aft.Nz,
                                                            dx: aft.dx,
                                                            dy: aft.dy,
                                                            dz: aft.dz,
                                                        });
                                                    }}
                                                    class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                                                >
                                                    <Bi
                                                        en="Copy Mesh to Notebook"
                                                        zh="应用网格至计算器"
                                                    />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const snip =
                                                            mx3Report.guidedMeshAdvisor!.suggestion!
                                                                .mx3Snippet;
                                                        void copyTextSafe(snip).then((ok) => {
                                                            if (ok) {
                                                                setCopiedSnippet(true);
                                                                setTimeout(
                                                                    () => setCopiedSnippet(false),
                                                                    1200,
                                                                );
                                                            }
                                                        });
                                                    }}
                                                    class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                                                >
                                                    {copiedSnippet ? (
                                                        <Bi en="Copied" zh="已复制" />
                                                    ) : (
                                                        <Bi en="Copy Snippet" zh="复制片段" />
                                                    )}
                                                </button>
                                            </div>
                                        </div>

                                        <div class="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                                            <div class="border border-border rounded p-2">
                                                <div class="text-text-muted">
                                                    <Bi en="Before:" zh="修复前:" />
                                                </div>
                                                <div>
                                                    {mx3Report.guidedMeshAdvisor.suggestion.before.Nx}{' '}
                                                    x{' '}
                                                    {mx3Report.guidedMeshAdvisor.suggestion.before.Ny}{' '}
                                                    x{' '}
                                                    {mx3Report.guidedMeshAdvisor.suggestion.before.Nz}{' '}
                                                    (grade:{' '}
                                                    {
                                                        mx3Report.guidedMeshAdvisor.suggestion.before
                                                            .resolutionGrade
                                                    }
                                                    , VRAM:{' '}
                                                    {formatScalarValue(
                                                        mx3Report.guidedMeshAdvisor.suggestion.before
                                                            .vramEstimateMB,
                                                        3,
                                                    )}{' '}
                                                    MB)
                                                </div>
                                            </div>
                                            <div class="border border-border rounded p-2">
                                                <div class="text-accent font-bold">
                                                    <Bi
                                                        en="After (7-smooth, exact box preserved):"
                                                        zh="修复后 (7-smooth，物理尺寸严格不变):"
                                                    />
                                                </div>
                                                <div>
                                                    {mx3Report.guidedMeshAdvisor.suggestion.after.Nx}{' '}
                                                    x{' '}
                                                    {mx3Report.guidedMeshAdvisor.suggestion.after.Ny}{' '}
                                                    x{' '}
                                                    {mx3Report.guidedMeshAdvisor.suggestion.after.Nz}{' '}
                                                    (grade:{' '}
                                                    {
                                                        mx3Report.guidedMeshAdvisor.suggestion.after
                                                            .resolutionGrade
                                                    }
                                                    , VRAM:{' '}
                                                    {formatScalarValue(
                                                        mx3Report.guidedMeshAdvisor.suggestion.after
                                                            .vramEstimateMB,
                                                        3,
                                                    )}{' '}
                                                    MB)
                                                </div>
                                            </div>
                                        </div>

                                        <pre class="font-mono text-xs border border-border rounded p-2 overflow-x-auto max-w-full m-0">
                                            <code>
                                                {mx3Report.guidedMeshAdvisor.suggestion.mx3Snippet}
                                            </code>
                                        </pre>
                                    </div>
                                )}

                            {mx3Report.diagnostics.length === 0 ? (
                                <div class="border border-foreground rounded p-2.5 text-xs font-mono">
                                    <Bi
                                        en="[PASS] Zero diagnostic errors or warnings detected in .mx3 script."
                                        zh="[通过] 当前 .mx3 脚本未检出任何物理陷阱或网格离散告警。"
                                    />
                                </div>
                            ) : (
                                <div class="space-y-2">
                                    {mx3Report.diagnostics.map((d, idx) => (
                                        <div
                                            key={`${d.code}-${idx}`}
                                            class="border border-border rounded p-2.5 text-xs space-y-1 bg-background"
                                        >
                                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                                <StatusBadge
                                                    tone={
                                                        d.severity === 'error'
                                                            ? 'fail'
                                                            : d.severity === 'warning'
                                                              ? 'warn'
                                                              : 'neutral'
                                                    }
                                                    prefix={d.severity.toUpperCase()}
                                                    monoText={d.code}
                                                />
                                                {d.line !== null && (
                                                    <span class="font-mono tabular-nums text-text-muted">
                                                        Line {d.line}
                                                    </span>
                                                )}
                                            </div>
                                            <p class="m-0 font-medium break-words">{d.message}</p>
                                            <div class="text-text-muted font-mono text-[11px] break-words">
                                                Fix: {d.remediation}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {mx3Report.parseResult.skipped.length > 0 && (
                                <details class="border border-border rounded p-2.5 text-xs">
                                    <summary class="font-mono font-semibold cursor-pointer">
                                        <Bi
                                            en={`Skipped Runtime / Control-Flow Statements (${mx3Report.parseResult.skipped.length})`}
                                            zh={`已跳过的运行时命令或控制流语句 (${mx3Report.parseResult.skipped.length})`}
                                        />
                                    </summary>
                                    <ul class="font-mono text-[11px] text-text-muted mt-2 mb-0 space-y-1 pl-4">
                                        {mx3Report.parseResult.skipped
                                            .slice(0, 20)
                                            .map((sk, idx) => (
                                                <li key={idx} class="m-0 break-words">
                                                    L{sk.line} [{sk.reason}]: {sk.statement}
                                                </li>
                                            ))}
                                    </ul>
                                </details>
                            )}
                        </div>
                    )}
                </div>
            </NotebookCell>
        </>
    );
}
