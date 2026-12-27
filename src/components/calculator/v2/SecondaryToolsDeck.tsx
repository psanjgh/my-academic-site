import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    analyzeMx3ScriptAsync,
    applyGuidedMeshRepairToScript,
    Bi,
    checkSpintronicsConflictAsync,
    convertExperimentalMagnetizationAsync,
    downloadBlobSafe,
    parseChemicalFormulaAsync,
    resolveMuMax3Dind,
    runAtomisticToContinuumAsync,
    runCallenCallenAsync,
    runDynamicsAsync,
    runFftWindowDiagnosticsAsync,
    runLocalDefectModulationAsync,
    runSotAsync,
    runSurfaceAnisotropyAsync,
    runThermalFluctuationsAsync,
    runUnitCellMagnetizationAsync,
    runZhangLiAsync,
    UnitLabel,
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
import type {
    AtomisticConvention,
    AtomisticOutput,
    CallenCallenOutput,
    CoreStaticInput,
    DynamicsOutput,
    FftWindowOutput,
    FmrGeometry,
    GammaConfig,
    HoneycombLengthMode,
    LatticeType,
    LocalDefectOutput,
    QuantityResult,
    SotOutput,
    SpintronicsConflictCheck,
    SurfaceAnisotropyOutput,
    ThermalOutput,
    ZhangLiOutput,
} from '../../../utils/micromag/types.ts';
import { formatCompactNumber, getMonoBadgeClass } from './formatters.ts';
import { ParameterFieldRow } from './ParameterFieldRow.tsx';

export interface SecondaryToolsDeckProps {
    readonly store: CalculatorStore;
    readonly isOpen: boolean;
    readonly onToggleOpen: () => void;
}

type ToolTabId =
    | 'dynamics'
    | 'spintronics'
    | 'thermal'
    | 'multiscale'
    | 'mx3-audit'
    | 'squid';

const MEV_TO_JOULE = 1.602176634e-22;

const SAMPLE_MX3_AUDIT_SCRIPT = `// Sample Pt/Co thin-film script with non-7-smooth & coarse lateral cells for audit
SetGridsize(100, 100, 1)
SetCellsize(4.5e-9, 4.5e-9, 0.6e-9)

Msat = 580e3
Aex  = 15e-12
Ku1  = 0.8e6
anisU = vector(0, 0, 1)
Dind = 3.5e-3
alpha = 0.05

B_ext = vector(0, 0, 0.05)
m = neelskyrmion(1, -1)
relax()
`;

function resolveActiveGamma(store: CalculatorStore): GammaConfig | undefined {
    const mode = store.gammaMode.value;
    if (mode === 'g-factor') {
        const g = store.fields.g_factor.siValue.value;
        if (g !== null && Number.isFinite(g) && g > 0) {
            return { mode: 'g-factor', g };
        }
        if (store.confirmedFallbackGamma.value !== null) {
            return { mode: store.confirmedFallbackGamma.value };
        }
        return undefined;
    }
    return { mode };
}

function buildCoreReferenceFromStore(store: CalculatorStore): CoreStaticInput | null {
    const ms = store.fields.M_s.siValue.value;
    const aex = store.fields.A_ex.siValue.value;
    const ku1 = store.fields.K_u1.siValue.value;
    if (ms === null || aex === null || ku1 === null || ms <= 0 || aex <= 0) {
        return null;
    }
    const rawDind = store.fields.D_ind.siValue.value ?? 0;
    const dInd = resolveMuMax3Dind(rawDind, store.dmiSignConvention.value);
    const dBulk = store.fields.D_bulk.siValue.value ?? 0;
    const alpha = store.fields.alpha.siValue.value ?? 0;
    const tVal = store.fields.t.siValue.value;
    const dMode = store.demagMode.value;

    const inp: CoreStaticInput = {
        M_s: ms,
        A_ex: aex,
        K_u1: ku1,
        D_ind: dInd,
        D_bulk: dBulk,
        alpha,
        demagMode: dMode,
        theta_B_deg: store.fields.theta_B_deg.siValue.value ?? 0,
    };
    if (tVal !== null && tVal > 0) {
        inp.t = tVal;
    }
    if (dMode === 'aharoni-prism') {
        const lx = store.fields.Lx.siValue.value;
        const ly = store.fields.Ly.siValue.value;
        const lz = store.fields.Lz.siValue.value;
        if (lx !== null && ly !== null && lz !== null && lx > 0 && ly > 0 && lz > 0) {
            inp.dimensions = { Lx: lx, Ly: ly, Lz: lz };
        }
    }
    return inp;
}

export function SecondaryToolsDeck({
    store,
    isOpen,
    onToggleOpen,
}: SecondaryToolsDeckProps): JSX.Element {
    const [activeTool, setActiveTool] = useState<ToolTabId>('mx3-audit');

    // 1. Dynamics & FFT state
    const [fmrGeometry, setFmrGeometry] = useState<FmrGeometry>('OOP');
    const [dynResult, setDynResult] = useState<DynamicsOutput | null>(null);
    const [fftResult, setFftResult] = useState<FftWindowOutput | null>(null);
    const [dynBusy, setDynBusy] = useState(false);

    // 2. Spintronics state
    const [sotResult, setSotResult] = useState<SotOutput | null>(null);
    const [zlResult, setZlResult] = useState<ZhangLiOutput | null>(null);
    const [conflictResult, setConflictResult] = useState<SpintronicsConflictCheck | null>(null);
    const [spinBusy, setSpinBusy] = useState(false);

    // 3. Thermal, Callen-Callen, Surface & Defects state
    const [pAStr, setPAStr] = useState('2');
    const [pKStr, setPKStr] = useState('3');
    const [pDStr, setPDStr] = useState('2');
    const [nSurf, setNSurf] = useState<1 | 2>(1);
    const [localKsStr, setLocalKsStr] = useState('1.2');
    const [betaKStr, setBetaKStr] = useState('0.7');
    const [betaDStr, setBetaDStr] = useState('1.0');
    const [scaleAStr, setScaleAStr] = useState('1.0');
    const [thermResult, setThermResult] = useState<ThermalOutput | null>(null);
    const [ccResult, setCcResult] = useState<CallenCallenOutput | null>(null);
    const [surfResult, setSurfResult] = useState<SurfaceAnisotropyOutput | null>(null);
    const [defectResult, setDefectResult] = useState<LocalDefectOutput | null>(null);
    const [thermBusy, setThermBusy] = useState(false);

    // 4. Multiscale state
    const [ucZStr, setUcZStr] = useState('2');
    const [ucMuStr, setUcMuStr] = useState('14.5');
    const [ucVucA3Str, setUcVucA3Str] = useState('228.5');
    const [ucMsResult, setUcMsResult] = useState<QuantityResult | null>(null);

    const [atLattice, setAtLattice] = useState<LatticeType>('honeycomb');
    const [atConv, setAtConv] = useState<AtomisticConvention>('half-sum');
    const [atHoneyMode, setAtHoneyMode] = useState<HoneycombLengthMode>('lattice');
    const [atJmevStr, setAtJmevStr] = useState('12.5');
    const [atDmevStr, setAtDmevStr] = useState('0.8');
    const [atKmevStr, setAtKmevStr] = useState('0.25');
    const [atMuStr, setAtMuStr] = useState('2.2');
    const [atAAngStr, setAtAAngStr] = useState('4.05');
    const [atTzAngStr, setAtTzAngStr] = useState('8.1');
    const [atomResult, setAtomResult] = useState<AtomisticOutput | null>(null);
    const [multiBusy, setMultiBusy] = useState(false);

    // 5. .mx3 Audit & Guided Mesh Repair state
    const [mx3Text, setMx3Text] = useState(SAMPLE_MX3_AUDIT_SCRIPT);
    const [mx3Report, setMx3Report] = useState<Mx3DiagnosticsReport | null>(null);
    const [mx3RepairNotice, setMx3RepairNotice] = useState<string | null>(null);
    const [mx3AuditBusy, setMx3AuditBusy] = useState(false);

    // 6. SQUID / VSM 118-Element Converter state
    const [formulaStr, setFormulaStr] = useState('Fe3GaTe2');
    const [manualWmStr, setManualWmStr] = useState('');
    const [nMagStr, setNMagStr] = useState('3');
    const [expMode, setExpMode] = useState<ExperimentalConversionMode>('mass-density');
    const [rhoStr, setRhoStr] = useState('6.81');
    const [expZStr, setExpZStr] = useState('2');
    const [expVucA3Str, setExpVucA3Str] = useState('228.5');
    const [areaMm2Str, setAreaMm2Str] = useState('4.0');
    const [thickNmStr, setThickNmStr] = useState('12.0');
    const [magSource, setMagSource] = useState<ExperimentalMagneticInputSource>('M_mass_emu_g');
    const [magValStr, setMagValStr] = useState('45.2');
    const [parsedFormula, setParsedFormula] = useState<ParsedFormulaResult | null>(null);
    const [expOutput, setExpOutput] = useState<ExperimentalMagnetizationOutput | null>(null);
    const [squidBusy, setSquidBusy] = useState(false);

    const handleRunDynamicsAndFft = (): void => {
        const ms = store.fields.M_s.siValue.value;
        const aex = store.fields.A_ex.siValue.value;
        const ku1 = store.fields.K_u1.siValue.value;
        if (ms === null || aex === null || ku1 === null) return;

        setDynBusy(true);
        const gamma = resolveActiveGamma(store);
        const bExt = store.fields.B_ext.siValue.value ?? 0.1;
        const alpha = store.fields.alpha.siValue.value ?? 0.01;
        const deltaB0 = store.fields.Delta_B0.siValue.value ?? 0;
        const dMode = store.demagMode.value;
        const lx = store.fields.Lx.siValue.value;
        const ly = store.fields.Ly.siValue.value;
        const lz = store.fields.Lz.siValue.value;

        const dynPromise = runDynamicsAsync({
            M_s: ms,
            A_ex: aex,
            K_u1: ku1,
            B_ext: bExt,
            alpha,
            ...(gamma !== undefined ? { gamma } : {}),
            demagMode: dMode,
            ...(dMode === 'aharoni-prism' &&
            lx !== null &&
            ly !== null &&
            lz !== null &&
            lx > 0 &&
            ly > 0 &&
            lz > 0
                ? { dimensions: { Lx: lx, Ly: ly, Lz: lz } }
                : {}),
            geometry: fmrGeometry,
            Delta_B0: deltaB0,
        });

        const dtSample = store.fields.dt_sample.siValue.value ?? 5e-12;
        const tTotal = store.fields.T_total.siValue.value ?? 10e-9;
        const fMax = store.fields.f_max.siValue.value ?? 40e9;
        const bRf = store.fields.B_rf.siValue.value ?? 1e-3;
        const t0 = store.fields.t_0.siValue.value;
        const bKeff = store.coreStatics.value?.B_Keff.value;

        const fftPromise = runFftWindowDiagnosticsAsync({
            dt_sample: dtSample,
            T_total: tTotal,
            f_max: fMax,
            B_rf: bRf,
            ...(bKeff !== null && bKeff !== undefined ? { B_Keff: bKeff } : {}),
            B_static: bExt,
            ...(t0 !== null ? { t_0: t0 } : {}),
        });

        void Promise.all([dynPromise, fftPromise])
            .then(([dOut, fOut]) => {
                setDynResult(dOut);
                setFftResult(fOut);
                setDynBusy(false);
            })
            .catch(() => {
                setDynBusy(false);
            });
    };

    const handleRunSpintronics = (): void => {
        const ms = store.fields.M_s.siValue.value;
        if (ms === null || ms <= 0) return;

        setSpinBusy(true);
        const jVal = store.fields.J.siValue.value ?? 1e11;
        const nz = store.fields.Nz.siValue.value ?? 1;
        const dz = store.fields.dz.siValue.value ?? 1e-9;
        const tFm = store.fields.t_FM.siValue.value ?? store.fields.t.siValue.value ?? nz * dz;
        const thetaSh = store.fields.theta_SH.siValue.value ?? 0.08;
        const etaFl = store.fields.eta_FL.siValue.value ?? 0;
        const polVal = store.fields.Pol.siValue.value ?? 0.5;
        const xiVal = store.fields.xi.siValue.value ?? 0.05;
        const alpha = store.fields.alpha.siValue.value ?? 0.02;
        const gamma = resolveActiveGamma(store);

        void Promise.all([
            runSotAsync({
                M_s: ms,
                t_FM: tFm,
                J: jVal,
                theta_SH: thetaSh,
                eta_FL: etaFl,
                alpha,
                enableZhangLi: store.enableZhangLi.value,
            }),
            runZhangLiAsync({
                M_s: ms,
                J: jVal,
                Pol: polVal,
                xi: xiVal,
                alpha,
                ...(gamma !== undefined ? { gamma } : {}),
                enableSlonczewski: store.enableSot.value,
            }),
            checkSpintronicsConflictAsync({
                enableSlonczewski: store.enableSot.value,
                enableZhangLi: store.enableZhangLi.value,
            }),
        ])
            .then(([sOut, zOut, cOut]) => {
                setSotResult(sOut);
                setZlResult(zOut);
                setConflictResult(cOut);
                setSpinBusy(false);
            })
            .catch(() => {
                setSpinBusy(false);
            });
    };

    const handleRunThermalSuite = (): void => {
        const refInput = buildCoreReferenceFromStore(store);
        if (!refInput) return;

        setThermBusy(true);
        const tempK = store.fields.T.siValue.value ?? 300;
        const fixDt = store.fields.dt.siValue.value ?? 50e-15;
        const dx = store.fields.dx.siValue.value;
        const dy = store.fields.dy.siValue.value;
        const dz = store.fields.dz.siValue.value;
        const vCell =
            dx !== null && dy !== null && dz !== null && dx > 0 && dy > 0 && dz > 0
                ? dx * dy * dz
                : undefined;
        const kEff = store.coreStatics.value?.K_eff.value ?? undefined;
        const gamma = resolveActiveGamma(store);
        const mRed = store.fields.callen_m.siValue.value ?? 0.85;
        const ksSi =
            store.fields.K_s.siValue.value ??
            (Number.isFinite(Number(localKsStr)) ? Number(localKsStr) * 1e-3 : 1.0e-3);
        const tFilm = store.fields.t.siValue.value ?? 1e-9;

        const pA = Number.isFinite(Number(pAStr)) ? Number(pAStr) : 2;
        const pK = Number.isFinite(Number(pKStr)) ? Number(pKStr) : 3;
        const pD = Number.isFinite(Number(pDStr)) ? Number(pDStr) : 2;

        const betaK = Number.isFinite(Number(betaKStr)) ? Number(betaKStr) : 0.7;
        const betaD = Number.isFinite(Number(betaDStr)) ? Number(betaDStr) : 1.0;
        const scaleA = Number.isFinite(Number(scaleAStr)) ? Number(scaleAStr) : 1.0;

        void Promise.all([
            runThermalFluctuationsAsync({
                T: tempK,
                dt: fixDt,
                ...(vCell !== undefined ? { V_cell: vCell } : {}),
                ...(kEff !== undefined ? { K_eff: kEff } : {}),
                M_s: refInput.M_s,
                alpha: refInput.alpha ?? 0.02,
                ...(gamma !== undefined ? { gamma } : {}),
            }),
            runCallenCallenAsync({
                reference: refInput,
                m: mRed,
                pA,
                pK,
                pD,
            }),
            runSurfaceAnisotropyAsync({
                K_v: refInput.K_u1,
                K_s: ksSi,
                t: tFilm,
                n_surf: nSurf,
                M_s: refInput.M_s,
            }),
            runLocalDefectModulationAsync({
                baseline: refInput,
                beta_K: betaK,
                beta_D: betaD,
                scale_A: scaleA,
            }),
        ])
            .then(([thOut, ccOut, sfOut, dfOut]) => {
                setThermResult(thOut);
                setCcResult(ccOut);
                setSurfResult(sfOut);
                setDefectResult(dfOut);
                setThermBusy(false);
            })
            .catch(() => {
                setThermBusy(false);
            });
    };

    const handleRunMultiscale = (): void => {
        setMultiBusy(true);
        const zFu = Number(ucZStr);
        const muFu = Number(ucMuStr);
        const vUcM3 = Number(ucVucA3Str) * 1e-30;

        const jJ = Number(atJmevStr) * MEV_TO_JOULE;
        const dJ = Number(atDmevStr) * MEV_TO_JOULE;
        const kuJ = Number(atKmevStr) * MEV_TO_JOULE;
        const muBohr = Number(atMuStr);
        const aM = Number(atAAngStr) * 1e-10;
        const tzM = Number(atTzAngStr) * 1e-10;

        void Promise.all([
            runUnitCellMagnetizationAsync({
                Z_fu: zFu,
                mu_fu: muFu,
                V_uc: vUcM3,
            }),
            runAtomisticToContinuumAsync({
                lattice: atLattice,
                convention: atConv,
                honeycombLengthMode: atHoneyMode,
                J_J: jJ,
                d_J: dJ,
                k_u_J: kuJ,
                mu_s_bohr: muBohr,
                a: aM,
                t_z: tzM,
            }),
        ])
            .then(([ucOut, atOut]) => {
                setUcMsResult(ucOut);
                setAtomResult(atOut);
                setMultiBusy(false);
            })
            .catch(() => {
                setMultiBusy(false);
            });
    };

    const handleAuditMx3Script = (scriptOverride?: string): void => {
        const target = scriptOverride ?? mx3Text;
        setMx3AuditBusy(true);
        void analyzeMx3ScriptAsync(target, {
            demagMode: store.demagMode.value,
        })
            .then((rep) => {
                setMx3Report(rep);
                setMx3AuditBusy(false);
            })
            .catch(() => {
                setMx3AuditBusy(false);
            });
    };

    const handleRepairMx3ScriptInPlace = (): void => {
        if (!mx3Report) return;
        const repairRes = applyGuidedMeshRepairToScript(mx3Text, mx3Report);
        if (repairRes.repaired) {
            setMx3Text(repairRes.script);
            setMx3RepairNotice(
                `Repaired SetGridsize (line ${repairRes.replacedGridLine ?? 'prepended'}) & SetCellsize (line ${repairRes.replacedCellLine ?? 'prepended'}) in-place.`,
            );
            handleAuditMx3Script(repairRes.script);
        }
    };

    const handleLoadActiveCalculatorMx3 = (): void => {
        void store.exportMx3ScriptAsync().then((res) => {
            if (res) {
                setMx3Text(res.script);
                setMx3RepairNotice(null);
                handleAuditMx3Script(res.script);
            }
        });
    };

    const handleMx3FileUpload = (ev: Event): void => {
        const input = ev.currentTarget as HTMLInputElement;
        const file = input.files?.[0];
        if (!file || typeof FileReader === 'undefined') return;
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === 'string') {
                setMx3Text(reader.result);
                setMx3RepairNotice(null);
                handleAuditMx3Script(reader.result);
            }
        };
        reader.readAsText(file);
    };

    const handleRunSquidConverter = (): void => {
        setSquidBusy(true);
        const manualWm =
            manualWmStr.trim().length > 0 && Number.isFinite(Number(manualWmStr))
                ? Number(manualWmStr)
                : undefined;
        const nMag =
            nMagStr.trim().length > 0 && Number.isFinite(Number(nMagStr))
                ? Number(nMagStr)
                : undefined;
        const magVal = Number(magValStr);

        const expInput: ExperimentalMagnetizationInput = {
            mode: expMode,
            formula: formulaStr,
            ...(manualWm !== undefined ? { W_m_g_mol: manualWm } : {}),
            ...(nMag !== undefined ? { n_mag: nMag } : {}),
        };

        if (expMode === 'mass-density' && Number.isFinite(Number(rhoStr))) {
            expInput.rho_g_cm3 = Number(rhoStr);
        } else if (expMode === 'unit-cell') {
            if (Number.isFinite(Number(expZStr))) expInput.Z_fu = Number(expZStr);
            if (Number.isFinite(Number(expVucA3Str))) expInput.V_uc_A3 = Number(expVucA3Str);
            if (rhoStr.trim().length > 0 && Number.isFinite(Number(rhoStr))) {
                expInput.rho_g_cm3 = Number(rhoStr);
            }
        } else if (expMode === 'thin-film') {
            if (Number.isFinite(Number(areaMm2Str))) {
                expInput.area_m2 = Number(areaMm2Str) * 1e-6;
            }
            if (Number.isFinite(Number(thickNmStr))) {
                expInput.thickness_m = Number(thickNmStr) * 1e-9;
            }
        }

        if (Number.isFinite(magVal)) {
            expInput[magSource] = magVal;
        }

        void Promise.all([
            parseChemicalFormulaAsync(formulaStr, manualWm),
            convertExperimentalMagnetizationAsync(expInput),
        ])
            .then(([fRes, cRes]) => {
                setParsedFormula(fRes);
                setExpOutput(cRes);
                setSquidBusy(false);
            })
            .catch(() => {
                setSquidBusy(false);
            });
    };

    return (
        <section
            id="v2-lab-utilities"
            aria-labelledby="v2-lab-heading"
            class="border border-border rounded bg-background min-w-0 scroll-mt-16"
        >
            {/* On-Demand Section Bar (Collapsed by Default on Initial Load) */}
            <div class="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-background">
                <div class="min-w-0 space-y-0.5">
                    <span class="font-mono text-[11px] uppercase tracking-wider text-text-muted block">
                        <Bi
                            en="Specialized Lab Tools (6 Async Engines)"
                            zh="专业物理内核与实验数据桥接（6 项异步模块）"
                        />
                    </span>
                    <h2 id="v2-lab-heading" class="text-sm font-bold text-foreground m-0">
                        <Bi
                            en=".mx3 Audit & Repair, SQUID 118-Element Converter, FMR, SOT/STT, Thermal & Multiscale"
                            zh=".mx3 静态诊断修复、SQUID 磁化换算、铁磁共振、自旋力矩、热标度与跨尺度映射"
                        />
                    </h2>
                </div>

                <button
                    type="button"
                    aria-expanded={isOpen ? 'true' : 'false'}
                    onClick={onToggleOpen}
                    class={
                        isOpen
                            ? 'border border-border rounded bg-background px-3 py-1 text-xs font-mono text-foreground hover:border-accent hover:text-accent shrink-0'
                            : 'border border-border rounded bg-background px-3 py-1 text-xs font-semibold text-foreground hover:border-accent hover:text-accent shrink-0'
                    }
                >
                    {isOpen ? (
                        <Bi en="Collapse [-]" zh="收起工具箱 [-]" />
                    ) : (
                        <Bi en="Open Lab Tools [+]" zh="展开实验工具箱 [+]" />
                    )}
                </button>
            </div>

            {isOpen && (
                <div class="border-t border-border p-4 space-y-4">
                    <div
                        role="tablist"
                        aria-label="Stage 1 and Stage 2 Lazy Tools"
                        class="flex flex-wrap items-center gap-1.5 border-b border-border pb-3"
                    >
                        {(
                            [
                                ['mx3-audit', '.mx3 Audit & Repair', '.mx3 诊断修复'],
                                ['squid', 'SQUID 118-Element', 'SQUID 磁化换算'],
                                ['dynamics', 'FMR & Sinc-FFT', 'FMR 与 Sinc-FFT'],
                                ['spintronics', 'SOT & Zhang-Li', 'SOT 与 Zhang-Li'],
                                ['thermal', 'Thermal & Defects', '热涨落与缺陷'],
                                ['multiscale', 'Atomistic Bridge', '原子跨尺度映射'],
                            ] as const
                        ).map(([id, enL, zhL]) => (
                            <button
                                key={id}
                                type="button"
                                role="tab"
                                aria-selected={activeTool === id ? 'true' : 'false'}
                                onClick={() => setActiveTool(id)}
                                class={
                                    activeTool === id
                                        ? 'bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold'
                                        : 'border border-border rounded bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-accent hover:text-accent'
                                }
                            >
                                <Bi en={enL} zh={zhL} />
                            </button>
                        ))}
                    </div>

                    {/* 1. Local .mx3 Script Parser, 19-Code Diagnostics & Guided Mesh Repair */}
                    {activeTool === 'mx3-audit' && (
                        <div class="space-y-3">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <div class="flex flex-wrap items-center gap-1.5">
                                    <button
                                        type="button"
                                        disabled={mx3AuditBusy}
                                        onClick={() => handleAuditMx3Script()}
                                        class="bg-accent text-background border border-accent rounded px-3 py-1.5 text-xs font-semibold disabled:bg-background disabled:text-text-muted disabled:border-border disabled:border-dotted disabled:cursor-not-allowed"
                                    >
                                        <Bi
                                            en="Audit .mx3 Script"
                                            zh="静态解析并诊断 .mx3"
                                        />
                                    </button>

                                    <button
                                        type="button"
                                        onClick={handleLoadActiveCalculatorMx3}
                                        class="border border-border rounded bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:border-accent hover:text-accent"
                                    >
                                        <Bi
                                            en="Load Current Calculator .mx3"
                                            zh="载入当前计算器 .mx3"
                                        />
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() =>
                                            downloadBlobSafe({
                                                content: mx3Text,
                                                filename: 'audited_script.mx3',
                                                mimeType: 'text/plain;charset=utf-8',
                                            })
                                        }
                                        class="border border-border rounded bg-background px-2.5 py-1.5 text-xs font-mono text-foreground hover:border-accent hover:text-accent"
                                    >
                                        <Bi en="Download .mx3" zh="下载 .mx3" />
                                    </button>
                                </div>

                                <label class="inline-flex items-center gap-1.5 border border-border rounded px-2.5 py-1 text-xs cursor-pointer hover:border-accent">
                                    <Bi en="Open Local .mx3 File" zh="打开本地 .mx3 文件" />
                                    <input
                                        type="file"
                                        accept=".mx3,.txt"
                                        onChange={handleMx3FileUpload}
                                        class="hidden"
                                    />
                                </label>
                            </div>

                            <textarea
                                rows={9}
                                value={mx3Text}
                                onInput={(e) => {
                                    setMx3Text((e.currentTarget as HTMLTextAreaElement).value);
                                    setMx3RepairNotice(null);
                                }}
                                spellcheck={false}
                                aria-label="MuMax3 Script Editor"
                                class="w-full border border-border rounded bg-background p-2.5 text-xs font-mono tabular-nums text-foreground"
                            />

                            {mx3RepairNotice !== null && (
                                <div class="border border-accent rounded p-2 text-xs font-mono text-accent">
                                    [REPAIRED] {mx3RepairNotice}
                                </div>
                            )}

                            {mx3Report !== null && (
                                <div class="space-y-2.5 text-xs">
                                    <div class="flex flex-wrap items-center gap-2">
                                        <span
                                            class={getMonoBadgeClass(
                                                mx3Report.counts.error > 0 ? 'fail' : 'ok',
                                            )}
                                        >
                                            Errors: {mx3Report.counts.error}
                                        </span>
                                        <span
                                            class={getMonoBadgeClass(
                                                mx3Report.counts.warning > 0 ? 'warn' : 'ok',
                                            )}
                                        >
                                            Warnings: {mx3Report.counts.warning}
                                        </span>
                                        <span class={getMonoBadgeClass('muted')}>
                                            Info: {mx3Report.counts.info}
                                        </span>
                                        <span class={getMonoBadgeClass('muted')}>
                                            Skipped blocks/cmds:{' '}
                                            {mx3Report.parseResult.skipped.length}
                                        </span>
                                    </div>

                                    {mx3Report.guidedMeshAdvisor?.triggered &&
                                        mx3Report.guidedMeshAdvisor.suggestion && (
                                            <div class="border-2 border-accent rounded bg-background p-3 space-y-2">
                                                <div class="flex flex-wrap items-center justify-between gap-2">
                                                    <strong class="font-bold text-foreground">
                                                        <span class="font-mono mr-1.5">
                                                            [GUIDED MESH ADVISOR]
                                                        </span>
                                                        <Bi
                                                            en="Box-Preserving 7-Smooth Mesh Repair Available"
                                                            zh="可应用保持仿真盒尺寸的 7-Smooth 网格修复"
                                                        />
                                                    </strong>

                                                    <div class="flex flex-wrap items-center gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={handleRepairMx3ScriptInPlace}
                                                            class="bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold"
                                                        >
                                                            <Bi
                                                                en="Repair .mx3 Script In-Place"
                                                                zh="原地修复 .mx3 脚本网格"
                                                            />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const aft =
                                                                    mx3Report.guidedMeshAdvisor!
                                                                        .suggestion!.after;
                                                                store.applyGuidedMeshValues({
                                                                    Nx: aft.Nx,
                                                                    Ny: aft.Ny,
                                                                    Nz: aft.Nz,
                                                                    dx: aft.dx,
                                                                    dy: aft.dy,
                                                                    dz: aft.dz,
                                                                });
                                                            }}
                                                            class="border border-border rounded bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-accent hover:text-accent"
                                                        >
                                                            <Bi
                                                                en="Apply Mesh to Calculator"
                                                                zh="同步推荐网格至计算器"
                                                            />
                                                        </button>
                                                    </div>
                                                </div>

                                                <div class="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono tabular-nums text-[11px]">
                                                    <div class="border border-border rounded p-2">
                                                        Before:{' '}
                                                        {
                                                            mx3Report.guidedMeshAdvisor.suggestion
                                                                .before.Nx
                                                        }{' '}
                                                        x{' '}
                                                        {
                                                            mx3Report.guidedMeshAdvisor.suggestion
                                                                .before.Ny
                                                        }{' '}
                                                        x{' '}
                                                        {
                                                            mx3Report.guidedMeshAdvisor.suggestion
                                                                .before.Nz
                                                        }{' '}
                                                        (
                                                        {
                                                            mx3Report.guidedMeshAdvisor.suggestion
                                                                .before.resolutionGrade
                                                        }
                                                        , 7-smooth:{' '}
                                                        {String(
                                                            mx3Report.guidedMeshAdvisor.suggestion
                                                                .before.allSevenSmooth,
                                                        )}
                                                        , VRAM:{' '}
                                                        {formatCompactNumber(
                                                            mx3Report.guidedMeshAdvisor.suggestion
                                                                .before.vramEstimateMB,
                                                            3,
                                                        )}{' '}
                                                        MB)
                                                    </div>
                                                    <div class="border border-accent rounded p-2">
                                                        After:{' '}
                                                        {
                                                            mx3Report.guidedMeshAdvisor.suggestion
                                                                .after.Nx
                                                        }{' '}
                                                        x{' '}
                                                        {
                                                            mx3Report.guidedMeshAdvisor.suggestion
                                                                .after.Ny
                                                        }{' '}
                                                        x{' '}
                                                        {
                                                            mx3Report.guidedMeshAdvisor.suggestion
                                                                .after.Nz
                                                        }{' '}
                                                        (
                                                        {
                                                            mx3Report.guidedMeshAdvisor.suggestion
                                                                .after.resolutionGrade
                                                        }
                                                        , 7-smooth:{' '}
                                                        {String(
                                                            mx3Report.guidedMeshAdvisor.suggestion
                                                                .after.allSevenSmooth,
                                                        )}
                                                        , VRAM:{' '}
                                                        {formatCompactNumber(
                                                            mx3Report.guidedMeshAdvisor.suggestion
                                                                .after.vramEstimateMB,
                                                            3,
                                                        )}{' '}
                                                        MB)
                                                    </div>
                                                </div>
                                                <pre class="m-0 p-2 border border-border rounded text-[11px] font-mono overflow-x-auto">
                                                    <code>
                                                        {
                                                            mx3Report.guidedMeshAdvisor.suggestion
                                                                .mx3Snippet
                                                        }
                                                    </code>
                                                </pre>
                                            </div>
                                        )}

                                    {mx3Report.diagnostics.length === 0 ? (
                                        <div class="border border-border rounded p-3 font-mono text-xs">
                                            [PASS]{' '}
                                            <Bi
                                                en="Zero diagnostic errors or warnings detected across all 19 MuMax3 checks."
                                                zh="全部 19 项 MuMax3 物理与离散化检验均已通过（零错误、零警告）。"
                                            />
                                        </div>
                                    ) : (
                                        <div class="space-y-1.5">
                                            {mx3Report.diagnostics.map((item, idx) => (
                                                <div
                                                    key={`${item.code}-${idx}`}
                                                    class={
                                                        item.severity === 'error'
                                                            ? 'border-2 border-foreground rounded p-2.5 space-y-1'
                                                            : item.severity === 'warning'
                                                              ? 'border border-dashed border-accent rounded p-2.5 space-y-1'
                                                              : 'border border-border rounded p-2.5 space-y-1'
                                                    }
                                                >
                                                    <div class="flex flex-wrap items-center gap-1.5 font-mono tabular-nums text-[11px]">
                                                        <span
                                                            class={getMonoBadgeClass(
                                                                item.severity === 'error'
                                                                    ? 'fail'
                                                                    : item.severity === 'warning'
                                                                      ? 'warn'
                                                                      : 'muted',
                                                            )}
                                                        >
                                                            [{item.severity.toUpperCase()}]{' '}
                                                            {item.code}
                                                        </span>
                                                        {item.line !== null && (
                                                            <span class="text-text-muted">
                                                                Line {item.line}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div class="text-xs font-medium text-foreground">
                                                        {item.message}
                                                    </div>
                                                    <div class="text-[11px] text-text-muted">
                                                        Remediation: {item.remediation}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* 2. SQUID / VSM 118-Element Chemical Formula & Magnetometry Converter */}
                    {activeTool === 'squid' && (
                        <div class="space-y-3 text-xs">
                            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                                <label class="space-y-1 block min-w-0">
                                    <span class="text-text-muted block">
                                        <Bi
                                            en="Chemical Formula (118 IUPAC)"
                                            zh="化学式 (支持 118 元素)"
                                        />
                                    </span>
                                    <input
                                        type="text"
                                        value={formulaStr}
                                        onInput={(e) =>
                                            setFormulaStr(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        placeholder="e.g. Fe3GaTe2, Y3Fe5O12"
                                        class="w-full border border-border rounded bg-background px-2.5 py-1.5 font-mono text-foreground"
                                    />
                                </label>

                                <label class="space-y-1 block min-w-0">
                                    <span class="text-text-muted block">
                                        <Bi
                                            en="Mag. Atoms / f.u. (n_mag)"
                                            zh="每化学式磁性原子数 n_mag"
                                        />
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={nMagStr}
                                        onInput={(e) =>
                                            setNMagStr(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        class="w-full border border-border rounded bg-background px-2.5 py-1.5 font-mono tabular-nums text-foreground"
                                    />
                                </label>

                                <label class="space-y-1 block min-w-0">
                                    <span class="text-text-muted block">
                                        <Bi
                                            en="Manual W_m [g/mol] (opt.)"
                                            zh="手动摩尔质量覆盖 (可选)"
                                        />
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={manualWmStr}
                                        onInput={(e) =>
                                            setManualWmStr(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        placeholder="Auto from IUPAC"
                                        class="w-full border border-border rounded bg-background px-2.5 py-1.5 font-mono tabular-nums text-foreground"
                                    />
                                </label>

                                <label class="space-y-1 block min-w-0">
                                    <span class="text-text-muted block">
                                        <Bi
                                            en="Volume Conversion Path"
                                            zh="体积归一化换算路径"
                                        />
                                    </span>
                                    <select
                                        value={expMode}
                                        onChange={(e) =>
                                            setExpMode(
                                                (e.currentTarget as HTMLSelectElement)
                                                    .value as ExperimentalConversionMode,
                                            )
                                        }
                                        class="w-full border border-border rounded bg-background px-2 py-1.5 font-mono text-foreground"
                                    >
                                        <option value="mass-density">
                                            Path 1: Mass Density rho [g/cm^3]
                                        </option>
                                        <option value="unit-cell">
                                            Path 2: Unit Cell (Z_fu, V_uc)
                                        </option>
                                        <option value="thin-film">
                                            Path 3: Thin Film / 2D Flake
                                        </option>
                                        <option value="molar-only">
                                            Molar / Atomic Moment Only
                                        </option>
                                    </select>
                                </label>
                            </div>

                            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                                {expMode === 'mass-density' && (
                                    <label class="space-y-1 block min-w-0">
                                        <span class="text-text-muted block">
                                            <Bi
                                                en="Mass Density rho [g/cm^3]"
                                                zh="质量密度 rho [g/cm^3]"
                                            />
                                        </span>
                                        <input
                                            type="text"
                                            inputMode="decimal"
                                            value={rhoStr}
                                            onInput={(e) =>
                                                setRhoStr(
                                                    (e.currentTarget as HTMLInputElement).value,
                                                )
                                            }
                                            class="w-full border border-border rounded bg-background px-2.5 py-1.5 font-mono tabular-nums text-foreground"
                                        />
                                    </label>
                                )}

                                {expMode === 'unit-cell' && (
                                    <>
                                        <label class="space-y-1 block min-w-0">
                                            <span class="text-text-muted block">
                                                Z_fu (f.u. / cell)
                                            </span>
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                value={expZStr}
                                                onInput={(e) =>
                                                    setExpZStr(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full border border-border rounded bg-background px-2.5 py-1.5 font-mono tabular-nums text-foreground"
                                            />
                                        </label>
                                        <label class="space-y-1 block min-w-0">
                                            <span class="text-text-muted block">
                                                V_uc [Angstrom^3]
                                            </span>
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                value={expVucA3Str}
                                                onInput={(e) =>
                                                    setExpVucA3Str(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full border border-border rounded bg-background px-2.5 py-1.5 font-mono tabular-nums text-foreground"
                                            />
                                        </label>
                                    </>
                                )}

                                {expMode === 'thin-film' && (
                                    <>
                                        <label class="space-y-1 block min-w-0">
                                            <span class="text-text-muted block">
                                                <Bi
                                                    en="Lateral Area [mm^2]"
                                                    zh="薄片面积 [mm^2]"
                                                />
                                            </span>
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                value={areaMm2Str}
                                                onInput={(e) =>
                                                    setAreaMm2Str(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full border border-border rounded bg-background px-2.5 py-1.5 font-mono tabular-nums text-foreground"
                                            />
                                        </label>
                                        <label class="space-y-1 block min-w-0">
                                            <span class="text-text-muted block">
                                                <Bi en="Thickness [nm]" zh="厚度 [nm]" />
                                            </span>
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                value={thickNmStr}
                                                onInput={(e) =>
                                                    setThickNmStr(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full border border-border rounded bg-background px-2.5 py-1.5 font-mono tabular-nums text-foreground"
                                            />
                                        </label>
                                    </>
                                )}

                                <label class="space-y-1 block min-w-0">
                                    <span class="text-text-muted block">
                                        <Bi
                                            en="Measured Input Quantity"
                                            zh="实验测量输入量纲"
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
                                        class="w-full border border-border rounded bg-background px-2 py-1.5 font-mono text-foreground"
                                    >
                                        <option value="M_mass_emu_g">M_mass [emu/g]</option>
                                        <option value="M_mol_emu_mol">M_mol [emu/mol]</option>
                                        <option value="mu_fu_bohr">mu_fu [mu_B / f.u.]</option>
                                        <option value="mu_atom_bohr">
                                            mu_atom [mu_B / mag. atom]
                                        </option>
                                        <option value="M_s_emu_cm3">M_s [emu/cm^3]</option>
                                        <option value="M_s_A_m">M_s [A/m]</option>
                                        <option value="mu0_Ms_T">mu_0 * M_s [T]</option>
                                        <option value="fourPiMs_G">4 * pi * M_s [G]</option>
                                        <option value="m_total_emu">m_total [emu] (Path 3)</option>
                                    </select>
                                </label>

                                <label class="space-y-1 block min-w-0">
                                    <span class="text-text-muted block">
                                        <Bi en="Measured Value" zh="测量数值" />
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={magValStr}
                                        onInput={(e) =>
                                            setMagValStr(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        class="w-full border border-border rounded bg-background px-2.5 py-1.5 font-mono tabular-nums text-foreground"
                                    />
                                </label>
                            </div>

                            <div class="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    disabled={squidBusy}
                                    onClick={handleRunSquidConverter}
                                    class="bg-accent text-background border border-accent rounded px-3 py-1.5 text-xs font-semibold disabled:bg-background disabled:text-text-muted disabled:border-border disabled:border-dotted disabled:cursor-not-allowed"
                                >
                                    <Bi
                                        en="Parse Formula & Convert Magnetization"
                                        zh="解析化学式并执行磁化换算"
                                    />
                                </button>

                                {expOutput?.valid &&
                                    expOutput.M_s_A_m.status === 'ok' &&
                                    expOutput.M_s_A_m.value !== null && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                store.fields.M_s.setSiValue(expOutput.M_s_A_m.value)
                                            }
                                            class="border border-accent rounded bg-background px-2.5 py-1.5 text-xs font-semibold font-mono tabular-nums text-accent hover:bg-accent hover:text-background"
                                        >
                                            <Bi
                                                en={`Apply M_s (${formatCompactNumber(expOutput.M_s_A_m.value / 1e3, 4)} kA/m)`}
                                                zh={`将 M_s (${formatCompactNumber(expOutput.M_s_A_m.value / 1e3, 4)} kA/m) 填入计算器`}
                                            />
                                        </button>
                                    )}
                            </div>

                            {parsedFormula !== null && (
                                <div class="border border-border rounded p-2.5 space-y-1.5">
                                    {parsedFormula.valid ? (
                                        <>
                                            <div class="font-mono tabular-nums font-bold">
                                                {parsedFormula.formula}: W_m ={' '}
                                                {formatCompactNumber(
                                                    parsedFormula.molarMass_g_mol.value ?? 0,
                                                    5,
                                                )}{' '}
                                                g/mol (
                                                {parsedFormula.totalAtomsPerFormulaUnit.value ?? 0}{' '}
                                                atoms/f.u.)
                                            </div>
                                            <div class="flex flex-wrap gap-1">
                                                {parsedFormula.elements.map((el) => (
                                                    <span
                                                        key={el.symbol}
                                                        class={getMonoBadgeClass('ok')}
                                                    >
                                                        {el.symbol} (Z={el.atomicNumber}): x
                                                        {el.countPerFormulaUnit} (
                                                        {el.massPercent.toFixed(1)} wt%)
                                                    </span>
                                                ))}
                                            </div>
                                        </>
                                    ) : (
                                        <div class="font-mono text-foreground">
                                            [FORMULA ERR] {parsedFormula.error}
                                        </div>
                                    )}
                                </div>
                            )}

                            {expOutput !== null && (
                                <div class="border border-border rounded p-2.5 space-y-2">
                                    {!expOutput.valid ? (
                                        <div class="font-mono">[ERR] {expOutput.error}</div>
                                    ) : (
                                        <>
                                            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums text-[11px]">
                                                <div>
                                                    M_s ={' '}
                                                    <strong>
                                                        {expOutput.M_s_A_m.value !== null
                                                            ? `${formatCompactNumber(expOutput.M_s_A_m.value, 5)} A/m`
                                                            : 'N/A'}
                                                    </strong>
                                                </div>
                                                <div>
                                                    M_s (CGS) ={' '}
                                                    {expOutput.M_s_emu_cm3.value !== null
                                                        ? `${formatCompactNumber(expOutput.M_s_emu_cm3.value, 4)} emu/cm^3`
                                                        : 'N/A'}
                                                </div>
                                                <div>
                                                    mu_0*M_s ={' '}
                                                    {expOutput.mu0_Ms_T.value !== null
                                                        ? `${formatCompactNumber(expOutput.mu0_Ms_T.value, 4)} T`
                                                        : 'N/A'}
                                                </div>
                                                <div>
                                                    4*pi*M_s ={' '}
                                                    {expOutput.fourPiMs_G.value !== null
                                                        ? `${formatCompactNumber(expOutput.fourPiMs_G.value, 4)} G`
                                                        : 'N/A'}
                                                </div>
                                                <div>
                                                    M_mass ={' '}
                                                    {expOutput.M_mass_emu_g.value !== null
                                                        ? `${formatCompactNumber(expOutput.M_mass_emu_g.value, 4)} emu/g`
                                                        : 'N/A'}
                                                </div>
                                                <div>
                                                    mu_fu ={' '}
                                                    {expOutput.mu_fu_bohr.value !== null
                                                        ? `${formatCompactNumber(expOutput.mu_fu_bohr.value, 4)} mu_B/f.u.`
                                                        : 'N/A'}
                                                </div>
                                                <div>
                                                    mu_atom ={' '}
                                                    {expOutput.mu_per_mag_atom_bohr.value !== null
                                                        ? `${formatCompactNumber(expOutput.mu_per_mag_atom_bohr.value, 4)} mu_B/atom`
                                                        : 'N/A'}
                                                </div>
                                                <div>
                                                    rho_XRD ={' '}
                                                    {expOutput.rho_xrd_g_cm3.value !== null
                                                        ? `${formatCompactNumber(expOutput.rho_xrd_g_cm3.value, 4)} g/cm^3`
                                                        : 'N/A'}
                                                </div>
                                            </div>

                                            {expOutput.warnings.length > 0 && (
                                                <ul class="m-0 pl-4 text-[11px] text-text-muted space-y-0.5">
                                                    {expOutput.warnings.map((w, idx) => (
                                                        <li key={idx} class="m-0">
                                                            [WARN] {w}
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* 3. Dynamics & Sinc-FFT Window Diagnostics */}
                    {activeTool === 'dynamics' && (
                        <div class="space-y-3 text-xs">
                            <div
                                class={
                                    store.wideView.value
                                        ? 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5'
                                        : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'
                                }
                            >
                                <ParameterFieldRow store={store} fieldKey="B_ext" />
                                <ParameterFieldRow store={store} fieldKey="Delta_B0" />
                                <ParameterFieldRow store={store} fieldKey="f_max" />
                                <ParameterFieldRow store={store} fieldKey="dt_sample" />
                                <ParameterFieldRow store={store} fieldKey="T_total" />
                                <ParameterFieldRow store={store} fieldKey="B_rf" />
                                <ParameterFieldRow store={store} fieldKey="t_0" />

                                <div class="space-y-1 min-w-0">
                                    <span class="text-text-muted block">
                                        <Bi
                                            en="FMR Linewidth Geometry"
                                            zh="FMR 线宽偏置几何"
                                        />
                                    </span>
                                    <select
                                        value={fmrGeometry}
                                        onChange={(e) =>
                                            setFmrGeometry(
                                                (e.currentTarget as HTMLSelectElement)
                                                    .value as FmrGeometry,
                                            )
                                        }
                                        class="w-full border border-border rounded bg-background px-2 py-1.5 font-mono text-foreground"
                                    >
                                        <option value="OOP">Out-of-Plane (OOP)</option>
                                        <option value="IP">In-Plane (IP)</option>
                                    </select>
                                </div>
                            </div>

                            <button
                                type="button"
                                disabled={dynBusy}
                                onClick={handleRunDynamicsAndFft}
                                class="bg-accent text-background border border-accent rounded px-3 py-1.5 text-xs font-semibold disabled:bg-background disabled:text-text-muted disabled:border-border disabled:border-dotted disabled:cursor-not-allowed"
                            >
                                <Bi
                                    en="Evaluate FMR Dynamics & Sinc-FFT Diagnostics"
                                    zh="计算 FMR 动力学与 Sinc-FFT 频谱诊断"
                                />
                            </button>

                            {(dynResult !== null || fftResult !== null) && (
                                <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                    {dynResult && (
                                        <div class="border border-border rounded p-3 space-y-1.5 font-mono tabular-nums text-[11px]">
                                            <div class="font-sans font-bold text-xs">
                                                <Bi
                                                    en="Kittel Resonance, Linewidth & Spin-Wave Stiffness"
                                                    zh="Kittel 共振频率、线宽与自旋波刚度"
                                                />
                                            </div>
                                            <div>
                                                gammaLL ={' '}
                                                {formatCompactNumber(
                                                    dynResult.gammaLL.value ?? 0,
                                                    5,
                                                )}{' '}
                                                rad/(s*T)
                                            </div>
                                            <div>
                                                f_FMR (OOP) ={' '}
                                                {dynResult.f_FMR_OOP.value !== null
                                                    ? `${formatCompactNumber(dynResult.f_FMR_OOP.value * 1e-9, 4)} GHz`
                                                    : (dynResult.f_FMR_OOP.reason ?? 'N/A')}
                                            </div>
                                            <div>
                                                f_FMR (IP) ={' '}
                                                {dynResult.f_FMR_IP.value !== null
                                                    ? `${formatCompactNumber(dynResult.f_FMR_IP.value * 1e-9, 4)} GHz`
                                                    : (dynResult.f_FMR_IP.reason ?? 'N/A')}
                                            </div>
                                            <div>
                                                Delta_B_FWHM ={' '}
                                                {dynResult.Delta_B_FWHM.value !== null
                                                    ? `${formatCompactNumber(dynResult.Delta_B_FWHM.value * 1e3, 4)} mT`
                                                    : 'N/A'}{' '}
                                                | pp ={' '}
                                                {dynResult.Delta_B_pp.value !== null
                                                    ? `${formatCompactNumber(dynResult.Delta_B_pp.value * 1e3, 4)} mT`
                                                    : 'N/A'}
                                            </div>
                                            <div>
                                                T_Larmor ={' '}
                                                {dynResult.T_Larmor.value !== null
                                                    ? `${formatCompactNumber(dynResult.T_Larmor.value * 1e12, 4)} ps`
                                                    : 'N/A'}{' '}
                                                | tau_rel ={' '}
                                                {dynResult.tau_rel.value !== null
                                                    ? `${formatCompactNumber(dynResult.tau_rel.value * 1e9, 4)} ns`
                                                    : 'N/A'}
                                            </div>
                                            <div>
                                                D_sw ={' '}
                                                {dynResult.D_sw_meV_A2.value !== null
                                                    ? `${formatCompactNumber(dynResult.D_sw_meV_A2.value, 4)} meV*A^2`
                                                    : 'N/A'}{' '}
                                                | mu_DW ={' '}
                                                {dynResult.mu_DW.value !== null
                                                    ? `${formatCompactNumber(dynResult.mu_DW.value, 4)} m/(s*T)`
                                                    : 'N/A'}
                                            </div>
                                        </div>
                                    )}

                                    {fftResult && (
                                        <div class="border border-border rounded p-3 space-y-1.5 font-mono tabular-nums text-[11px]">
                                            <div class="font-sans font-bold text-xs">
                                                <Bi
                                                    en="Sinc-Pulse Ring-Down FFT Window Audit"
                                                    zh="Sinc 脉冲激发与 FFT 采样窗口诊断"
                                                />
                                            </div>
                                            <div>
                                                f_Nyquist ={' '}
                                                {fftResult.f_Nyquist.value !== null
                                                    ? `${formatCompactNumber(fftResult.f_Nyquist.value * 1e-9, 4)} GHz`
                                                    : 'N/A'}
                                            </div>
                                            <div>
                                                df_res ={' '}
                                                {fftResult.df_res.value !== null
                                                    ? `${formatCompactNumber(fftResult.df_res.value * 1e-6, 4)} MHz`
                                                    : 'N/A'}{' '}
                                                (N_samples = {fftResult.N_samples.value ?? 0})
                                            </div>
                                            <div class="flex flex-wrap gap-1 pt-1">
                                                <span
                                                    class={getMonoBadgeClass(
                                                        fftResult.aliasingWarning ? 'fail' : 'ok',
                                                    )}
                                                >
                                                    Aliasing:{' '}
                                                    {fftResult.aliasingWarning ? 'WARN' : 'OK'}
                                                </span>
                                                <span
                                                    class={getMonoBadgeClass(
                                                        fftResult.linearRegimeWarning
                                                            ? 'warn'
                                                            : 'ok',
                                                    )}
                                                >
                                                    Linear RF:{' '}
                                                    {fftResult.linearRegimeWarning
                                                        ? 'NONLINEAR'
                                                        : 'OK'}
                                                </span>
                                                <span
                                                    class={getMonoBadgeClass(
                                                        fftResult.sincTruncationWarning
                                                            ? 'warn'
                                                            : 'ok',
                                                    )}
                                                >
                                                    Sinc Lobe:{' '}
                                                    {fftResult.sincTruncationWarning
                                                        ? 'TRUNCATED'
                                                        : 'OK'}
                                                </span>
                                            </div>
                                            {fftResult.warnings.map((w, idx) => (
                                                <div key={idx} class="font-sans text-text-muted">
                                                    [WARN] {w}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* 4. Spintronics: SOT & Zhang-Li STT */}
                    {activeTool === 'spintronics' && (
                        <div class="space-y-3 text-xs">
                            <div class="flex flex-wrap items-center gap-4">
                                <label class="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={store.enableSot.value}
                                        onChange={(e) => {
                                            store.enableSot.value = (
                                                e.currentTarget as HTMLInputElement
                                            ).checked;
                                        }}
                                        class="accent-accent"
                                    />
                                    <Bi en="Active SOT in .mx3" zh="在 .mx3 中启用 SOT" />
                                </label>

                                <label class="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={store.enableZhangLi.value}
                                        onChange={(e) => {
                                            store.enableZhangLi.value = (
                                                e.currentTarget as HTMLInputElement
                                            ).checked;
                                        }}
                                        class="accent-accent"
                                    />
                                    <Bi
                                        en="Active Zhang-Li in .mx3"
                                        zh="在 .mx3 中启用 Zhang-Li"
                                    />
                                </label>
                            </div>

                            {store.sotThicknessWarning.value.triggered &&
                                store.sotThicknessWarning.value.message && (
                                    <div class="border border-dashed border-accent rounded p-2">
                                        <span class="font-mono font-bold mr-1">
                                            [WARN: t_FM vs Nz*dz]
                                        </span>
                                        <Bi text={store.sotThicknessWarning.value.message} />
                                    </div>
                                )}

                            {store.zhangLiGFactorWarning.value.message && (
                                <div class="border-2 border-foreground rounded p-2 flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <span class="font-mono font-bold mr-1">
                                            [g != 2 ZHANG-LI]
                                        </span>
                                        <Bi text={store.zhangLiGFactorWarning.value.message} />
                                    </div>
                                    {store.zhangLiGFactorWarning.value.compensatedMuMax3Pol !==
                                        null && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                store.fields.Pol.setSiValue(
                                                    store.zhangLiGFactorWarning.value
                                                        .compensatedMuMax3Pol,
                                                )
                                            }
                                            class="border border-border rounded px-2 py-1 text-[11px] font-mono hover:border-accent hover:text-accent shrink-0"
                                        >
                                            <Bi en="Scale Pol *= g/2" zh="按 g/2 修正 Pol" />
                                        </button>
                                    )}
                                </div>
                            )}

                            <div
                                class={
                                    store.wideView.value
                                        ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5'
                                        : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'
                                }
                            >
                                <ParameterFieldRow store={store} fieldKey="J" />
                                <ParameterFieldRow store={store} fieldKey="t_FM" />
                                <ParameterFieldRow store={store} fieldKey="theta_SH" />
                                <ParameterFieldRow store={store} fieldKey="eta_FL" />
                                <ParameterFieldRow store={store} fieldKey="Pol" />
                                <ParameterFieldRow store={store} fieldKey="xi" />
                            </div>

                            <button
                                type="button"
                                disabled={spinBusy}
                                onClick={handleRunSpintronics}
                                class="bg-accent text-background border border-accent rounded px-3 py-1.5 text-xs font-semibold disabled:bg-background disabled:text-text-muted disabled:border-border disabled:border-dotted disabled:cursor-not-allowed"
                            >
                                <Bi
                                    en="Evaluate SOT Effective Fields, Zhang-Li Drift & Register Conflicts"
                                    zh="计算 SOT 等效场、Zhang-Li 自旋漂移速度与寄存器冲突"
                                />
                            </button>

                            {conflictResult?.hasConflict && conflictResult.warning && (
                                <div class="border border-dashed border-accent rounded p-2.5 text-xs">
                                    <span class="font-mono font-bold mr-1">
                                        [MUMAX3 REGISTER CONFLICT]
                                    </span>
                                    {conflictResult.warning} (Codegen automatically decouples SOT
                                    via <code>AddFieldTerm</code> when both are enabled.)
                                </div>
                            )}

                            {(sotResult || zlResult) && (
                                <div class="grid grid-cols-1 lg:grid-cols-2 gap-3 font-mono tabular-nums text-[11px]">
                                    {sotResult && (
                                        <div class="border border-border rounded p-3 space-y-1">
                                            <div class="font-sans font-bold text-xs">
                                                <Bi
                                                    en="Interfacial SOT Fields & Slonczewski Mapping"
                                                    zh="界面 SOT 等效场与 Slonczewski 寄存器映射"
                                                />
                                            </div>
                                            <div>
                                                B_DL ={' '}
                                                {sotResult.B_DL.value !== null
                                                    ? `${formatCompactNumber(sotResult.B_DL.value * 1e3, 4)} mT`
                                                    : 'N/A'}{' '}
                                                | B_FL ={' '}
                                                {sotResult.B_FL.value !== null
                                                    ? `${formatCompactNumber(sotResult.B_FL.value * 1e3, 4)} mT`
                                                    : 'N/A'}
                                            </div>
                                            <div>
                                                eta_FL / alpha ={' '}
                                                {sotResult.eta_FL_over_alpha.value !== null
                                                    ? formatCompactNumber(
                                                          sotResult.eta_FL_over_alpha.value,
                                                          4,
                                                      )
                                                    : 'N/A'}
                                            </div>
                                            <div>
                                                Slonczewski: Lambda=
                                                {sotResult.slonczewskiMapping.Lambda}, Pol=
                                                {formatCompactNumber(
                                                    sotResult.slonczewskiMapping.Pol.value ?? 0,
                                                    4,
                                                )}
                                                , EpsilonPrime=
                                                {formatCompactNumber(
                                                    sotResult.slonczewskiMapping.EpsilonPrime
                                                        .value ?? 0,
                                                    4,
                                                )}
                                            </div>
                                        </div>
                                    )}

                                    {zlResult && (
                                        <div class="border border-border rounded p-3 space-y-1">
                                            <div class="font-sans font-bold text-xs">
                                                <Bi
                                                    en="Bulk Zhang-Li Spin-Drift Velocity (u_LLG vs u_mx3)"
                                                    zh="体相 Zhang-Li 自旋漂移速度 (物理 u_LLG 对比 u_mx3)"
                                                />
                                            </div>
                                            <div>
                                                Active g ={' '}
                                                {formatCompactNumber(
                                                    zlResult.g_resolved.value ?? 2,
                                                    5,
                                                )}
                                            </div>
                                            <div>
                                                Physical u_LLG ={' '}
                                                {zlResult.u_LLG.value !== null
                                                    ? `${formatCompactNumber(zlResult.u_LLG.value, 4)} m/s`
                                                    : 'N/A'}
                                            </div>
                                            <div>
                                                MuMax3 u_mx3 (g=2) ={' '}
                                                {zlResult.u_mx3.value !== null
                                                    ? `${formatCompactNumber(zlResult.u_mx3.value, 4)} m/s`
                                                    : 'N/A'}
                                            </div>
                                            <div>
                                                xi / alpha ={' '}
                                                {zlResult.xi_over_alpha.value !== null
                                                    ? formatCompactNumber(
                                                          zlResult.xi_over_alpha.value,
                                                          4,
                                                      )
                                                    : 'N/A'}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* 5. Thermal Fluctuations, Callen-Callen, Surface Anisotropy & Defects */}
                    {activeTool === 'thermal' && (
                        <div class="space-y-3 text-xs">
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <ParameterFieldRow store={store} fieldKey="T" />
                                <ParameterFieldRow store={store} fieldKey="dt" />
                                <ParameterFieldRow store={store} fieldKey="callen_m" />
                            </div>

                            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                <label class="space-y-0.5 block min-w-0">
                                    <span class="font-mono text-[11px] text-text-muted block">
                                        p_A (A~m^pA)
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={pAStr}
                                        onInput={(e) =>
                                            setPAStr((e.currentTarget as HTMLInputElement).value)
                                        }
                                        class="w-full border border-border rounded bg-background px-2 py-1 font-mono tabular-nums text-foreground"
                                    />
                                </label>
                                <label class="space-y-0.5 block min-w-0">
                                    <span class="font-mono text-[11px] text-text-muted block">
                                        p_K (K~m^pK)
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={pKStr}
                                        onInput={(e) =>
                                            setPKStr((e.currentTarget as HTMLInputElement).value)
                                        }
                                        class="w-full border border-border rounded bg-background px-2 py-1 font-mono tabular-nums text-foreground"
                                    />
                                </label>
                                <label class="space-y-0.5 block min-w-0">
                                    <span class="font-mono text-[11px] text-text-muted block">
                                        p_D (D~m^pD)
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={pDStr}
                                        onInput={(e) =>
                                            setPDStr((e.currentTarget as HTMLInputElement).value)
                                        }
                                        class="w-full border border-border rounded bg-background px-2 py-1 font-mono tabular-nums text-foreground"
                                    />
                                </label>
                                <label class="space-y-0.5 block min-w-0">
                                    <span class="font-mono text-[11px] text-text-muted block">
                                        K_s [mJ/m^2]
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={localKsStr}
                                        onInput={(e) =>
                                            setLocalKsStr(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        class="w-full border border-border rounded bg-background px-2 py-1 font-mono tabular-nums text-foreground"
                                    />
                                </label>
                                <label class="space-y-0.5 block min-w-0">
                                    <span class="font-mono text-[11px] text-text-muted block">
                                        n_surf
                                    </span>
                                    <select
                                        value={String(nSurf)}
                                        onChange={(e) =>
                                            setNSurf(
                                                (e.currentTarget as HTMLSelectElement).value === '2'
                                                    ? 2
                                                    : 1,
                                            )
                                        }
                                        class="w-full border border-border rounded bg-background px-2 py-1 font-mono text-foreground"
                                    >
                                        <option value="1">1 interface</option>
                                        <option value="2">2 interfaces</option>
                                    </select>
                                </label>
                                <label class="space-y-0.5 block min-w-0">
                                    <span class="font-mono text-[11px] text-text-muted block">
                                        beta_K
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={betaKStr}
                                        onInput={(e) =>
                                            setBetaKStr(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        class="w-full border border-border rounded bg-background px-2 py-1 font-mono tabular-nums text-foreground"
                                    />
                                </label>
                                <label class="space-y-0.5 block min-w-0">
                                    <span class="font-mono text-[11px] text-text-muted block">
                                        beta_D
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={betaDStr}
                                        onInput={(e) =>
                                            setBetaDStr(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        class="w-full border border-border rounded bg-background px-2 py-1 font-mono tabular-nums text-foreground"
                                    />
                                </label>
                                <label class="space-y-0.5 block min-w-0">
                                    <span class="font-mono text-[11px] text-text-muted block">
                                        scale_A
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={scaleAStr}
                                        onInput={(e) =>
                                            setScaleAStr(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        class="w-full border border-border rounded bg-background px-2 py-1 font-mono tabular-nums text-foreground"
                                    />
                                </label>
                            </div>

                            <button
                                type="button"
                                disabled={thermBusy}
                                onClick={handleRunThermalSuite}
                                class="bg-accent text-background border border-accent rounded px-3 py-1.5 text-xs font-semibold disabled:bg-background disabled:text-text-muted disabled:border-border disabled:border-dotted disabled:cursor-not-allowed"
                            >
                                <Bi
                                    en="Evaluate Brown Thermal Field, Callen-Callen, Surface SRT & Defect Pinning"
                                    zh="计算 Brown 随机热场、Callen-Callen 标度、表面各向异性厚度与缺陷钉扎"
                                />
                            </button>

                            {(thermResult || ccResult || surfResult || defectResult) && (
                                <div class="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono tabular-nums text-[11px]">
                                    {thermResult && (
                                        <div class="border border-border rounded p-3 space-y-1">
                                            <div class="font-sans font-bold text-xs">
                                                <Bi
                                                    en="Brown Stochastic Thermal Field"
                                                    zh="Brown 随机热涨落场与热稳定因子"
                                                />
                                            </div>
                                            <div>
                                                k_B*T ={' '}
                                                {formatCompactNumber(
                                                    thermResult.E_th_meV.value ?? 0,
                                                    4,
                                                )}{' '}
                                                meV | Delta_th ={' '}
                                                {thermResult.Delta_th.value !== null
                                                    ? formatCompactNumber(
                                                          thermResult.Delta_th.value,
                                                          4,
                                                      )
                                                    : 'N/A'}
                                            </div>
                                            <div>
                                                B_th_rms ={' '}
                                                {thermResult.B_th_rms.value !== null
                                                    ? `${formatCompactNumber(thermResult.B_th_rms.value * 1e3, 4)} mT`
                                                    : 'N/A'}{' '}
                                                {thermResult.highNoiseWarning ? '[HIGH NOISE]' : ''}
                                            </div>
                                            <div class="font-sans text-text-muted">
                                                {thermResult.solverNote}
                                            </div>
                                        </div>
                                    )}

                                    {ccResult && (
                                        <div class="border border-border rounded p-3 space-y-1">
                                            <div class="font-sans font-bold text-xs">
                                                <Bi
                                                    en="Callen-Callen Finite-T Parameters"
                                                    zh="Callen-Callen 有限温度重整化参数"
                                                />
                                            </div>
                                            <div>
                                                M_s(T) ={' '}
                                                {formatCompactNumber(
                                                    (ccResult.M_s_T.value ?? 0) / 1e3,
                                                    4,
                                                )}{' '}
                                                kA/m | A_ex(T) ={' '}
                                                {formatCompactNumber(
                                                    (ccResult.A_ex_T.value ?? 0) * 1e12,
                                                    4,
                                                )}{' '}
                                                pJ/m
                                            </div>
                                            <div>
                                                K_u1(T) ={' '}
                                                {formatCompactNumber(
                                                    (ccResult.K_u1_T.value ?? 0) / 1e3,
                                                    4,
                                                )}{' '}
                                                <UnitLabel unit="kJ/m^3" /> | |D(T)| ={' '}
                                                {formatCompactNumber(
                                                    (ccResult.D_T.value ?? 0) * 1e3,
                                                    4,
                                                )}{' '}
                                                <UnitLabel unit="mJ/m^2" />
                                            </div>
                                            <div>
                                                Regime(T): {ccResult.statics.easyAxisRegime} /{' '}
                                                {ccResult.statics.chiralRegime} (kappa ={' '}
                                                {ccResult.statics.kappa.value !== null
                                                    ? formatCompactNumber(
                                                          ccResult.statics.kappa.value,
                                                          3,
                                                      )
                                                    : 'N/A'}
                                                )
                                            </div>
                                        </div>
                                    )}

                                    {surfResult && (
                                        <div class="border border-border rounded p-3 space-y-1.5">
                                            <div class="flex items-center justify-between gap-2">
                                                <span class="font-sans font-bold text-xs">
                                                    <Bi
                                                        en="Surface Anisotropy & Critical SRT"
                                                        zh="表面各向异性叠加与自旋重取向临界厚度"
                                                    />
                                                </span>
                                                {surfResult.K_eff_surf.value !== null && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            store.fields.K_u1.setSiValue(
                                                                surfResult.K_eff_surf.value,
                                                            )
                                                        }
                                                        class="border border-border rounded px-2 py-0.5 text-[10px] hover:border-accent hover:text-accent"
                                                    >
                                                        <Bi en="Apply to K_u1" zh="写入 K_u1" />
                                                    </button>
                                                )}
                                            </div>
                                            <div>
                                                K_u(t) = K_v + n*K_s/t ={' '}
                                                {surfResult.K_eff_surf.value !== null
                                                    ? `${formatCompactNumber(surfResult.K_eff_surf.value / 1e3, 4)} kJ/m^3`
                                                    : 'N/A'}
                                            </div>
                                            <div>
                                                K_eff,net ={' '}
                                                {surfResult.K_eff_net_thinFilm.value !== null
                                                    ? `${formatCompactNumber(surfResult.K_eff_net_thinFilm.value / 1e3, 4)} kJ/m^3`
                                                    : 'N/A'}{' '}
                                                | t_SRT ={' '}
                                                {surfResult.t_SRT.value !== null
                                                    ? `${formatCompactNumber(surfResult.t_SRT.value * 1e9, 4)} nm`
                                                    : 'N/A'}
                                            </div>
                                        </div>
                                    )}

                                    {defectResult && (
                                        <div class="border border-border rounded p-3 space-y-1">
                                            <div class="font-sans font-bold text-xs">
                                                <Bi
                                                    en="Local Defect Wall-Pinning Energy Step"
                                                    zh="局域缺陷调制与畴壁钉扎势垒"
                                                />
                                            </div>
                                            <div>
                                                sigma_DW,loc ={' '}
                                                {defectResult.sigma_DW_loc.value !== null
                                                    ? `${formatCompactNumber(defectResult.sigma_DW_loc.value * 1e3, 4)} mJ/m^2`
                                                    : 'N/A'}{' '}
                                                (Delta_sigma ={' '}
                                                {defectResult.Delta_sigma_DW.value !== null
                                                    ? `${formatCompactNumber(defectResult.Delta_sigma_DW.value * 1e3, 4)} mJ/m^2`
                                                    : 'N/A'}
                                                )
                                            </div>
                                            <div>
                                                2-DW crit. size d_crit ={' '}
                                                {defectResult.d_crit_2dw.value !== null
                                                    ? `${formatCompactNumber(defectResult.d_crit_2dw.value * 1e9, 4)} nm`
                                                    : 'N/A'}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* 6. Multiscale Unit-Cell & Atomistic Spin-Hamiltonian Bridge */}
                    {activeTool === 'multiscale' && (
                        <div class="space-y-3 text-xs">
                            <div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                <div class="border border-border rounded p-3 space-y-2">
                                    <strong class="font-bold block">
                                        <Bi
                                            en="Crystallographic Unit-Cell Magnetization"
                                            zh="晶体单胞磁矩换算连续介质 M_s"
                                        />
                                    </strong>
                                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        <label class="space-y-0.5 block min-w-0">
                                            <span class="font-mono text-[11px] text-text-muted block">
                                                Z_fu
                                            </span>
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                value={ucZStr}
                                                onInput={(e) =>
                                                    setUcZStr(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full border border-border rounded bg-background px-2 py-1 font-mono tabular-nums text-foreground"
                                            />
                                        </label>
                                        <label class="space-y-0.5 block min-w-0">
                                            <span class="font-mono text-[11px] text-text-muted block">
                                                mu_fu [mu_B]
                                            </span>
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                value={ucMuStr}
                                                onInput={(e) =>
                                                    setUcMuStr(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full border border-border rounded bg-background px-2 py-1 font-mono tabular-nums text-foreground"
                                            />
                                        </label>
                                        <label class="space-y-0.5 block min-w-0">
                                            <span class="font-mono text-[11px] text-text-muted block">
                                                V_uc [A^3]
                                            </span>
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                value={ucVucA3Str}
                                                onInput={(e) =>
                                                    setUcVucA3Str(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full border border-border rounded bg-background px-2 py-1 font-mono tabular-nums text-foreground"
                                            />
                                        </label>
                                    </div>
                                    {ucMsResult?.status === 'ok' && ucMsResult.value !== null && (
                                        <div class="flex flex-wrap items-center justify-between gap-2 pt-1 font-mono tabular-nums">
                                            <span>
                                                M_s ={' '}
                                                {formatCompactNumber(ucMsResult.value / 1e3, 5)}{' '}
                                                kA/m
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    store.fields.M_s.setSiValue(ucMsResult.value)
                                                }
                                                class="border border-accent rounded px-2 py-0.5 text-[11px] text-accent hover:bg-accent hover:text-background"
                                            >
                                                <Bi en="Apply M_s" zh="填入 M_s" />
                                            </button>
                                        </div>
                                    )}
                                </div>

                                <div class="border border-border rounded p-3 space-y-2">
                                    <strong class="font-bold block">
                                        <Bi
                                            en="Atomistic Spin Hamiltonian to Continuum Bridge"
                                            zh="原子自旋哈密顿量至连续微磁参数映射"
                                        />
                                    </strong>
                                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        <label class="space-y-0.5 block min-w-0">
                                            <span class="font-mono text-[11px] text-text-muted block">
                                                Lattice
                                            </span>
                                            <select
                                                value={atLattice}
                                                onChange={(e) =>
                                                    setAtLattice(
                                                        (e.currentTarget as HTMLSelectElement)
                                                            .value as LatticeType,
                                                    )
                                                }
                                                class="w-full border border-border rounded bg-background px-1.5 py-1 font-mono text-foreground"
                                            >
                                                <option value="honeycomb">2D Honeycomb</option>
                                                <option value="triangular">2D Triangular</option>
                                                <option value="square">2D Square</option>
                                                <option value="cubic">3D Simple Cubic</option>
                                            </select>
                                        </label>
                                        <label class="space-y-0.5 block min-w-0">
                                            <span class="font-mono text-[11px] text-text-muted block">
                                                Pair Sum
                                            </span>
                                            <select
                                                value={atConv}
                                                onChange={(e) =>
                                                    setAtConv(
                                                        (e.currentTarget as HTMLSelectElement)
                                                            .value as AtomisticConvention,
                                                    )
                                                }
                                                class="w-full border border-border rounded bg-background px-1.5 py-1 font-mono text-foreground"
                                            >
                                                <option value="half-sum">1/2 sum (Spirit)</option>
                                                <option value="unique-bond">
                                                    Unique &lt;i,j&gt;
                                                </option>
                                                <option value="double-sum">Double sum (2x)</option>
                                            </select>
                                        </label>
                                        {atLattice === 'honeycomb' && (
                                            <label class="space-y-0.5 block min-w-0">
                                                <span class="font-mono text-[11px] text-text-muted block">
                                                    a Definition
                                                </span>
                                                <select
                                                    value={atHoneyMode}
                                                    onChange={(e) =>
                                                        setAtHoneyMode(
                                                            (e.currentTarget as HTMLSelectElement)
                                                                .value as HoneycombLengthMode,
                                                        )
                                                    }
                                                    class="w-full border border-border rounded bg-background px-1.5 py-1 font-mono text-foreground"
                                                >
                                                    <option value="lattice">Bravais a_lat</option>
                                                    <option value="bond">NN bond r_nn</option>
                                                </select>
                                            </label>
                                        )}
                                        <label class="space-y-0.5 block min-w-0">
                                            <span class="font-mono text-[11px] text-text-muted block">
                                                J [meV]
                                            </span>
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                value={atJmevStr}
                                                onInput={(e) =>
                                                    setAtJmevStr(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full border border-border rounded bg-background px-2 py-1 font-mono tabular-nums text-foreground"
                                            />
                                        </label>
                                        <label class="space-y-0.5 block min-w-0">
                                            <span class="font-mono text-[11px] text-text-muted block">
                                                d_DMI [meV]
                                            </span>
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                value={atDmevStr}
                                                onInput={(e) =>
                                                    setAtDmevStr(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full border border-border rounded bg-background px-2 py-1 font-mono tabular-nums text-foreground"
                                            />
                                        </label>
                                        <label class="space-y-0.5 block min-w-0">
                                            <span class="font-mono text-[11px] text-text-muted block">
                                                k_u [meV/site]
                                            </span>
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                value={atKmevStr}
                                                onInput={(e) =>
                                                    setAtKmevStr(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full border border-border rounded bg-background px-2 py-1 font-mono tabular-nums text-foreground"
                                            />
                                        </label>
                                        <label class="space-y-0.5 block min-w-0">
                                            <span class="font-mono text-[11px] text-text-muted block">
                                                mu_s [mu_B]
                                            </span>
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                value={atMuStr}
                                                onInput={(e) =>
                                                    setAtMuStr(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full border border-border rounded bg-background px-2 py-1 font-mono tabular-nums text-foreground"
                                            />
                                        </label>
                                        <label class="space-y-0.5 block min-w-0">
                                            <span class="font-mono text-[11px] text-text-muted block">
                                                a [Angstrom]
                                            </span>
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                value={atAAngStr}
                                                onInput={(e) =>
                                                    setAtAAngStr(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full border border-border rounded bg-background px-2 py-1 font-mono tabular-nums text-foreground"
                                            />
                                        </label>
                                        {atLattice !== 'cubic' && (
                                            <label class="space-y-0.5 block min-w-0">
                                                <span class="font-mono text-[11px] text-text-muted block">
                                                    t_z [Angstrom]
                                                </span>
                                                <input
                                                    type="text"
                                                    inputMode="decimal"
                                                    value={atTzAngStr}
                                                    onInput={(e) =>
                                                        setAtTzAngStr(
                                                            (e.currentTarget as HTMLInputElement)
                                                                .value,
                                                        )
                                                    }
                                                    class="w-full border border-border rounded bg-background px-2 py-1 font-mono tabular-nums text-foreground"
                                                />
                                            </label>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <div class="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    disabled={multiBusy}
                                    onClick={handleRunMultiscale}
                                    class="bg-accent text-background border border-accent rounded px-3 py-1.5 text-xs font-semibold disabled:bg-background disabled:text-text-muted disabled:border-border disabled:border-dotted disabled:cursor-not-allowed"
                                >
                                    <Bi
                                        en="Compute Multiscale & Atomistic Continuum Parameters"
                                        zh="计算单胞与原子哈密顿量连续化参数"
                                    />
                                </button>

                                {atomResult?.valid && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (
                                                atomResult.M_s.value !== null &&
                                                atomResult.M_s.value > 0
                                            ) {
                                                store.fields.M_s.setSiValue(atomResult.M_s.value);
                                            }
                                            if (
                                                atomResult.A_ex.value !== null &&
                                                atomResult.A_ex.value > 0
                                            ) {
                                                store.fields.A_ex.setSiValue(atomResult.A_ex.value);
                                            }
                                            if (atomResult.K_u1.value !== null) {
                                                store.fields.K_u1.setSiValue(atomResult.K_u1.value);
                                            }
                                            if (atomResult.D.value !== null) {
                                                store.fields.D_ind.setSiValue(atomResult.D.value);
                                            }
                                        }}
                                        class="border border-accent rounded bg-background px-2.5 py-1.5 text-xs font-semibold text-accent hover:bg-accent hover:text-background"
                                    >
                                        <Bi
                                            en="Apply Continuum Tuple (M_s, A_ex, K_u1, D_ind)"
                                            zh="将连续化四元组 (M_s, A_ex, K_u1, D_ind) 填入计算器"
                                        />
                                    </button>
                                )}
                            </div>

                            {atomResult && atomResult.valid && (
                                <div class="border border-border rounded p-3 space-y-1 font-mono tabular-nums text-[11px]">
                                    <div class="text-text-muted">
                                        {atomResult.hamiltonianEquation} (z ={' '}
                                        {atomResult.coordinationNumber}, mult ={' '}
                                        {atomResult.bondMultiplicity}, r_nn ={' '}
                                        {formatCompactNumber(
                                            (atomResult.r_nn.value ?? 0) * 1e10,
                                            4,
                                        )}{' '}
                                        A)
                                    </div>
                                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-bold">
                                        <div>
                                            M_s ={' '}
                                            {formatCompactNumber(
                                                (atomResult.M_s.value ?? 0) / 1e3,
                                                4,
                                            )}{' '}
                                            kA/m
                                        </div>
                                        <div>
                                            A_ex ={' '}
                                            {formatCompactNumber(
                                                (atomResult.A_ex.value ?? 0) * 1e12,
                                                4,
                                            )}{' '}
                                            pJ/m
                                        </div>
                                        <div>
                                            K_u1 ={' '}
                                            {formatCompactNumber(
                                                (atomResult.K_u1.value ?? 0) / 1e3,
                                                4,
                                            )}{' '}
                                            <UnitLabel unit="kJ/m^3" />
                                        </div>
                                        <div>
                                            D ={' '}
                                            {formatCompactNumber(
                                                (atomResult.D.value ?? 0) * 1e3,
                                                4,
                                            )}{' '}
                                            <UnitLabel unit="mJ/m^2" />
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}
        </section>
    );
}
