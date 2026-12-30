/**
 * Split B Lazy-Loading Engine Bridge (`src/utils/calculator/lazyEngines.ts`).
 *
 * Strictly enforces Locked Architectural Decision 2 (Bundle Splitting `Split B`):
 * - Zero runtime imports from `src/utils/micromag/index.ts` or `src/utils/micromag/presets.ts`.
 * - Zero main-thread imports of `skyrmionVariational.ts` or `bessel.ts` (isolated in Web Worker).
 * - All secondary Stage 1 modules (`dynamics.ts`, `spintronics.ts`, `thermal.ts`, `multiscale.ts`,
 *   `codegen.ts`) and all Stage 2 modules (`materialsExplorer.ts`, `mx3Parser.ts`, `diagnostics.ts`,
 *   `topology.ts`, `experiment.ts`) load exclusively via direct-path dynamic `import()` so Vite/Rolldown
 *   emits separate, cacheable async chunks.
 */

import type {
    AtomisticInput,
    AtomisticOutput,
    CallenCallenInput,
    CallenCallenOutput,
    DynamicsInput,
    DynamicsOutput,
    ExchangeCflInput,
    ExchangeCflOutput,
    FftWindowInput,
    FftWindowOutput,
    LocalDefectInput,
    LocalDefectOutput,
    MtjSlonczewskiInput,
    MtjSlonczewskiOutput,
    Mx3CodegenInput,
    Mx3CodegenOutput,
    OrbitalTorqueInput,
    OrbitalTorqueOutput,
    QuantityResult,
    SingleDomainStabilityInput,
    SingleDomainStabilityOutput,
    SkyrmionThieleInput,
    SkyrmionThieleOutput,
    SotInput,
    SotOutput,
    SpintronicsConflictCheck,
    SpintronicsConflictInput,
    SurfaceAnisotropyInput,
    SurfaceAnisotropyOutput,
    ThermalInput,
    ThermalOutput,
    UnitCellMagnetizationInput,
    ZhangLiInput,
    ZhangLiOutput,
} from '../micromag/types.ts';
import type {
    GuidedMeshAdvisorInput,
    GuidedMeshAdvisorResult,
    Mx3DiagnosticsOptions,
    Mx3DiagnosticsReport,
} from '../micromag/diagnostics.ts';
import type {
    ExperimentalMagnetizationInput,
    ExperimentalMagnetizationOutput,
    ParsedFormulaResult,
} from '../micromag/experiment.ts';
import type {
    CoreStaticResolutionOptions,
    CoreStaticResolutionResult,
    FeaturedMaterialsExplorerPresetId,
    MaterialsExplorerEvaluationOutput,
    MaterialsExplorerParameters,
    MaterialsExplorerPreset,
    MaterialsExplorerPresetId,
    MaterialsExplorerRegimeGroup,
    MaterialsExplorerRegimeId,
    Mx3MaterialResolutionOptions,
    Mx3MaterialResolutionResult,
    PartialPresetPatchOptions,
    PartialPresetPatchResult,
} from '../micromag/materialsExplorer.ts';
import type { Mx3ParseResult } from '../micromag/mx3Parser.ts';
import type {
    SpinTextureSampledGrid,
    TopologyAnsatzInput,
    TopologyEvaluationOutput,
    TopologyGridConfig,
} from '../micromag/topology.ts';
import type {
    ExportMx3ScriptOptions,
    ExportMx3ScriptResult,
} from './mx3ExportImpl.ts';
import {
    clampInteractiveTopologyGrid,
    MAX_INTERACTIVE_TOPOLOGY_AXIS,
    type ClampedTopologyGridResult,
} from './meshHealth.ts';

type DynamicsMod = typeof import('../micromag/dynamics.ts');
type SpintronicsMod = typeof import('../micromag/spintronics.ts');
type ThermalMod = typeof import('../micromag/thermal.ts');
type MultiscaleMod = typeof import('../micromag/multiscale.ts');
type CodegenMod = typeof import('../micromag/codegen.ts');
type FeaturedMaterialsExplorerMod = typeof import('../micromag/materialsExplorerFeatured.ts');
type MaterialsExplorerMod = typeof import('../micromag/materialsExplorer.ts');
type Mx3ParserMod = typeof import('../micromag/mx3Parser.ts');
type DiagnosticsMod = typeof import('../micromag/diagnostics.ts');
type TopologyMod = typeof import('../micromag/topology.ts');
type ExperimentMod = typeof import('../micromag/experiment.ts');
type OvfPostMod = typeof import('./ovfPost.ts');

let dynamicsPromise: Promise<DynamicsMod> | null = null;
let spintronicsPromise: Promise<SpintronicsMod> | null = null;
let thermalPromise: Promise<ThermalMod> | null = null;
let multiscalePromise: Promise<MultiscaleMod> | null = null;
let codegenPromise: Promise<CodegenMod> | null = null;
let featuredMaterialsExplorerPromise: Promise<FeaturedMaterialsExplorerMod> | null = null;
let materialsExplorerPromise: Promise<MaterialsExplorerMod> | null = null;
let mx3ParserPromise: Promise<Mx3ParserMod> | null = null;
let diagnosticsPromise: Promise<DiagnosticsMod> | null = null;
let topologyPromise: Promise<TopologyMod> | null = null;
let experimentPromise: Promise<ExperimentMod> | null = null;
let ovfPostPromise: Promise<OvfPostMod> | null = null;

export function loadDynamicsModule(): Promise<DynamicsMod> {
    if (dynamicsPromise === null) {
        dynamicsPromise = import('../micromag/dynamics.ts').catch((err: unknown) => {
            dynamicsPromise = null;
            throw err;
        });
    }
    return dynamicsPromise;
}

export function loadSpintronicsModule(): Promise<SpintronicsMod> {
    if (spintronicsPromise === null) {
        spintronicsPromise = import('../micromag/spintronics.ts').catch((err: unknown) => {
            spintronicsPromise = null;
            throw err;
        });
    }
    return spintronicsPromise;
}

export async function runOrbitalTorqueAsync(
    input: OrbitalTorqueInput,
): Promise<OrbitalTorqueOutput> {
    const mod = await loadSpintronicsModule();
    return mod.computeOrbitalTorque(input);
}

export function loadThermalModule(): Promise<ThermalMod> {
    if (thermalPromise === null) {
        thermalPromise = import('../micromag/thermal.ts').catch((err: unknown) => {
            thermalPromise = null;
            throw err;
        });
    }
    return thermalPromise;
}

export function loadMultiscaleModule(): Promise<MultiscaleMod> {
    if (multiscalePromise === null) {
        multiscalePromise = import('../micromag/multiscale.ts').catch((err: unknown) => {
            multiscalePromise = null;
            throw err;
        });
    }
    return multiscalePromise;
}

export function loadCodegenModule(): Promise<CodegenMod> {
    if (codegenPromise === null) {
        codegenPromise = import('../micromag/codegen.ts').catch((err: unknown) => {
            codegenPromise = null;
            throw err;
        });
    }
    return codegenPromise;
}

export function loadFeaturedMaterialsExplorerModule(): Promise<FeaturedMaterialsExplorerMod> {
    if (featuredMaterialsExplorerPromise === null) {
        featuredMaterialsExplorerPromise = import('../micromag/materialsExplorerFeatured.ts').catch(
            (err: unknown) => {
                featuredMaterialsExplorerPromise = null;
                throw err;
            },
        );
    }
    return featuredMaterialsExplorerPromise;
}

export function loadMaterialsExplorerModule(): Promise<MaterialsExplorerMod> {
    if (materialsExplorerPromise === null) {
        materialsExplorerPromise = import('../micromag/materialsExplorer.ts').catch(
            (err: unknown) => {
                materialsExplorerPromise = null;
                throw err;
            },
        );
    }
    return materialsExplorerPromise;
}

export function loadMx3ParserModule(): Promise<Mx3ParserMod> {
    if (mx3ParserPromise === null) {
        mx3ParserPromise = import('../micromag/mx3Parser.ts').catch((err: unknown) => {
            mx3ParserPromise = null;
            throw err;
        });
    }
    return mx3ParserPromise;
}

export function loadDiagnosticsModule(): Promise<DiagnosticsMod> {
    if (diagnosticsPromise === null) {
        diagnosticsPromise = import('../micromag/diagnostics.ts').catch((err: unknown) => {
            diagnosticsPromise = null;
            throw err;
        });
    }
    return diagnosticsPromise;
}

export function loadTopologyModule(): Promise<TopologyMod> {
    if (topologyPromise === null) {
        topologyPromise = import('../micromag/topology.ts').catch((err: unknown) => {
            topologyPromise = null;
            throw err;
        });
    }
    return topologyPromise;
}

export function loadOvfPostModule(): Promise<OvfPostMod> {
    if (ovfPostPromise === null) {
        ovfPostPromise = import('./ovfPost.ts').catch((err: unknown) => {
            ovfPostPromise = null;
            throw err;
        });
    }
    return ovfPostPromise;
}

export function loadExperimentModule(): Promise<ExperimentMod> {
    if (experimentPromise === null) {
        experimentPromise = import('../micromag/experiment.ts').catch((err: unknown) => {
            experimentPromise = null;
            throw err;
        });
    }
    return experimentPromise;
}

// ---------------------------------------------------------------------------
// 1. Secondary Stage 1 Async Runners
// ---------------------------------------------------------------------------

export async function runDynamicsAsync(input: DynamicsInput): Promise<DynamicsOutput> {
    const mod = await loadDynamicsModule();
    return mod.computeDynamics(input);
}

export async function runFftWindowDiagnosticsAsync(
    input: FftWindowInput,
): Promise<FftWindowOutput> {
    const mod = await loadDynamicsModule();
    return mod.computeFftWindowDiagnostics(input);
}

export async function runExchangeCflAdvisoryAsync(
    input: ExchangeCflInput,
): Promise<ExchangeCflOutput> {
    const mod = await loadDynamicsModule();
    return mod.computeExchangeCflAdvisory(input);
}

export async function runSotAsync(input: SotInput): Promise<SotOutput> {
    const mod = await loadSpintronicsModule();
    return mod.computeSot(input);
}

export async function runMtjSlonczewskiAsync(
    input: MtjSlonczewskiInput,
): Promise<MtjSlonczewskiOutput> {
    const mod = await loadSpintronicsModule();
    return mod.computeMtjSlonczewski(input);
}

export async function runSkyrmionThieleAsync(
    input: SkyrmionThieleInput,
): Promise<SkyrmionThieleOutput> {
    const mod = await loadSpintronicsModule();
    return mod.computeSkyrmionThieleDynamics(input);
}

export async function runZhangLiAsync(input: ZhangLiInput): Promise<ZhangLiOutput> {
    const mod = await loadSpintronicsModule();
    return mod.computeZhangLi(input);
}

export async function checkSpintronicsConflictAsync(
    input: SpintronicsConflictInput,
): Promise<SpintronicsConflictCheck> {
    const mod = await loadSpintronicsModule();
    return mod.checkSpintronicsRegisterConflict(input);
}

export async function runThermalFluctuationsAsync(input: ThermalInput): Promise<ThermalOutput> {
    const mod = await loadThermalModule();
    return mod.computeThermalFluctuations(input);
}

export async function runSingleDomainStabilityAsync(
    input: SingleDomainStabilityInput,
): Promise<SingleDomainStabilityOutput> {
    const mod = await loadThermalModule();
    return mod.computeSingleDomainThermalStability(input);
}

export async function runCallenCallenAsync(
    input: CallenCallenInput,
): Promise<CallenCallenOutput> {
    const mod = await loadThermalModule();
    return mod.computeCallenCallenScaling(input);
}

export async function runSurfaceAnisotropyAsync(
    input: SurfaceAnisotropyInput,
): Promise<SurfaceAnisotropyOutput> {
    const mod = await loadThermalModule();
    return mod.computeSurfaceAnisotropy(input);
}

export async function runLocalDefectModulationAsync(
    input: LocalDefectInput,
): Promise<LocalDefectOutput> {
    const mod = await loadThermalModule();
    return mod.computeLocalDefectModulation(input);
}

export async function runUnitCellMagnetizationAsync(
    input: UnitCellMagnetizationInput,
): Promise<QuantityResult> {
    const mod = await loadMultiscaleModule();
    return mod.computeUnitCellMagnetization(input);
}

export async function runAtomisticToContinuumAsync(
    input: AtomisticInput,
): Promise<AtomisticOutput> {
    const mod = await loadMultiscaleModule();
    return mod.convertAtomisticToContinuum(input);
}

export async function runMx3CodegenAsync(input: Mx3CodegenInput): Promise<Mx3CodegenOutput> {
    const mod = await loadCodegenModule();
    return mod.generateMx3Script(input);
}

/**
 * Generates a complete `.mx3` script lazily via `mx3ExportImpl.ts` + `codegen.ts`,
 * applying the active BLS vs. MuMax3 Lifshitz DMI sign convention and prepending
 * provenance & `g != 2` Zhang-Li drift-velocity notes.
 */
export async function formatMx3ExportAsync(
    options: ExportMx3ScriptOptions,
): Promise<ExportMx3ScriptResult> {
    const { formatMx3ExportImplAsync } = await import('./mx3ExportImpl.ts');
    return formatMx3ExportImplAsync(options);
}

export type { ExportMx3ScriptOptions, ExportMx3ScriptResult };

// ---------------------------------------------------------------------------
// 2. Materials Explorer Catalog & Promotion Bridges (12 Featured + 33 Full)
// ---------------------------------------------------------------------------

export interface FeaturedMaterialsExplorerCatalogSnapshot {
    readonly regimeIds: readonly MaterialsExplorerRegimeId[];
    readonly regimeList: readonly MaterialsExplorerRegimeGroup[];
    readonly regimes: Readonly<Record<MaterialsExplorerRegimeId, MaterialsExplorerRegimeGroup>>;
    readonly featuredPresetIds: readonly FeaturedMaterialsExplorerPresetId[];
    readonly featuredPresetList: readonly MaterialsExplorerPreset[];
    readonly featuredPresets: Readonly<
        Record<FeaturedMaterialsExplorerPresetId, MaterialsExplorerPreset>
    >;
    readonly totalCatalogPresetCount: number;
}

/**
 * Loads ONLY the lightweight 12-preset featured Materials Explorer catalog and 6 regime
 * summaries (`materialsExplorerFeatured.ts`) without fetching the full 33-preset catalog
 * and evaluator chunk (`materialsExplorer.ts`).
 */
export async function loadFeaturedMaterialsCatalogAsync(): Promise<FeaturedMaterialsExplorerCatalogSnapshot> {
    const mod = await loadFeaturedMaterialsExplorerModule();
    return Object.freeze({
        regimeIds: mod.MATERIALS_EXPLORER_REGIME_IDS,
        regimeList: mod.MATERIALS_EXPLORER_REGIME_LIST,
        regimes: mod.MATERIALS_EXPLORER_REGIMES,
        featuredPresetIds: mod.FEATURED_MATERIALS_EXPLORER_PRESET_IDS,
        featuredPresetList: mod.FEATURED_MATERIALS_EXPLORER_PRESET_LIST,
        featuredPresets: mod.FEATURED_MATERIALS_EXPLORER_PRESETS,
        totalCatalogPresetCount: mod.TOTAL_MATERIALS_EXPLORER_PRESET_COUNT,
    });
}

export interface MaterialsExplorerCatalogSnapshot {
    readonly regimeIds: readonly MaterialsExplorerRegimeId[];
    readonly regimeList: readonly MaterialsExplorerRegimeGroup[];
    readonly regimes: Readonly<Record<MaterialsExplorerRegimeId, MaterialsExplorerRegimeGroup>>;
    readonly presetList: readonly MaterialsExplorerPreset[];
    readonly presets: Readonly<Record<MaterialsExplorerPresetId, MaterialsExplorerPreset>>;
}

export async function loadMaterialsExplorerCatalogAsync(): Promise<MaterialsExplorerCatalogSnapshot> {
    const mod = await loadMaterialsExplorerModule();
    return Object.freeze({
        regimeIds: mod.MATERIALS_EXPLORER_REGIME_IDS,
        regimeList: mod.MATERIALS_EXPLORER_REGIME_LIST,
        regimes: mod.MATERIALS_EXPLORER_REGIMES,
        presetList: mod.MATERIALS_EXPLORER_PRESET_LIST,
        presets: mod.MATERIALS_EXPLORER_PRESETS,
    });
}

export async function buildMaterialsPresetPatchAsync(
    presetOrParams:
        | MaterialsExplorerPreset
        | MaterialsExplorerPresetId
        | MaterialsExplorerParameters,
    options?: PartialPresetPatchOptions,
): Promise<PartialPresetPatchResult> {
    const mod = await loadMaterialsExplorerModule();
    return mod.buildPartialPresetPatch(presetOrParams, options);
}

export async function evaluateMaterialsPresetAsync(
    presetOrId: MaterialsExplorerPreset | MaterialsExplorerPresetId,
    geometryOptions?: Pick<MaterialsExplorerParameters, 'demagMode' | 'dimensions' | 'theta_B_deg'>,
): Promise<MaterialsExplorerEvaluationOutput> {
    const mod = await loadMaterialsExplorerModule();
    return mod.evaluateMaterialsExplorerPreset(presetOrId, geometryOptions);
}

export async function evaluateMaterialsParametersAsync(
    params: MaterialsExplorerParameters,
): Promise<MaterialsExplorerEvaluationOutput> {
    const mod = await loadMaterialsExplorerModule();
    return mod.evaluateMaterialsExplorerParameters(params);
}

export async function resolveExplorerCoreStaticAsync(
    presetOrParams:
        | MaterialsExplorerPreset
        | MaterialsExplorerPresetId
        | MaterialsExplorerParameters,
    options?: CoreStaticResolutionOptions,
): Promise<CoreStaticResolutionResult> {
    const mod = await loadMaterialsExplorerModule();
    return mod.resolvePresetCoreStaticInput(presetOrParams, options);
}

export async function resolveExplorerMx3MaterialAsync(
    presetOrParams:
        | MaterialsExplorerPreset
        | MaterialsExplorerPresetId
        | MaterialsExplorerParameters,
    options?: Mx3MaterialResolutionOptions,
): Promise<Mx3MaterialResolutionResult> {
    const mod = await loadMaterialsExplorerModule();
    return mod.resolvePresetMx3MaterialInput(presetOrParams, options);
}

// ---------------------------------------------------------------------------
// 3. Local .mx3 Parser, Diagnostics & One-Click Guided Mesh Advisor Repair
// ---------------------------------------------------------------------------

export async function parseMx3ScriptAsync(script: string): Promise<Mx3ParseResult> {
    const mod = await loadMx3ParserModule();
    return mod.parseMx3Script(script);
}

export async function analyzeMx3ScriptAsync(
    script: string,
    options?: Mx3DiagnosticsOptions,
): Promise<Mx3DiagnosticsReport> {
    const mod = await loadDiagnosticsModule();
    return mod.analyzeMx3Script(script, options);
}

export async function runGuidedMeshAdvisorAsync(
    input: GuidedMeshAdvisorInput,
): Promise<GuidedMeshAdvisorResult> {
    const mod = await loadDiagnosticsModule();
    return mod.computeGuidedMeshAdvisor(input);
}

interface ScannedMx3CallSpan {
    readonly fnLower: 'setgridsize' | 'setcellsize' | 'setmesh';
    readonly startOffset: number;
    readonly endOffset: number;
    readonly startLine: number;
}

function isIdentStartChar(ch: string): boolean {
    return (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_';
}

function isIdentPartChar(ch: string): boolean {
    return isIdentStartChar(ch) || (ch >= '0' && ch <= '9');
}

/**
 * Scans a `.mx3` script (normalized to LF `\n`) for top-level `SetGridsize(...)` and
 * `SetCellsize(...)` invocations while strictly skipping `//` line comments, `/* ... *\/`
 * block comments, `"..."` string literals, `{ ... }` control-flow blocks, and `.Method(...)`
 * member calls, and supporting multiline balanced argument lists.
 */
function scanTopLevelMx3MeshCalls(scriptLf: string): readonly ScannedMx3CallSpan[] {
    const spans: ScannedMx3CallSpan[] = [];
    const len = scriptLf.length;
    let i = 0;
    let line = 1;
    let braceDepth = 0;
    let prevNonWsChar = '';

    const skipCommentOrString = (): boolean => {
        const c0 = scriptLf[i];
        const c1 = i + 1 < len ? scriptLf[i + 1] : '';
        if (c0 === '/' && c1 === '/') {
            i += 2;
            while (i < len && scriptLf[i] !== '\n') {
                i++;
            }
            return true;
        }
        if (c0 === '/' && c1 === '*') {
            i += 2;
            while (i < len) {
                if (scriptLf[i] === '*' && scriptLf[i + 1] === '/') {
                    i += 2;
                    break;
                }
                if (scriptLf[i] === '\n') {
                    line++;
                }
                i++;
            }
            return true;
        }
        if (c0 === '"') {
            i++;
            while (i < len) {
                const sc = scriptLf[i]!;
                if (sc === '\\') {
                    if (i + 1 < len && scriptLf[i + 1] === '\n') {
                        line++;
                    }
                    i += 2;
                    continue;
                }
                if (sc === '\n') {
                    line++;
                }
                i++;
                if (sc === '"') {
                    break;
                }
            }
            prevNonWsChar = '"';
            return true;
        }
        return false;
    };

    while (i < len) {
        if (skipCommentOrString()) {
            continue;
        }
        const ch = scriptLf[i]!;
        if (ch === '\n') {
            line++;
            i++;
            continue;
        }
        if (ch === ' ' || ch === '\t' || ch === '\r') {
            i++;
            continue;
        }
        if (ch === '{') {
            braceDepth++;
            prevNonWsChar = '{';
            i++;
            continue;
        }
        if (ch === '}') {
            braceDepth = Math.max(0, braceDepth - 1);
            prevNonWsChar = '}';
            i++;
            continue;
        }

        if (isIdentStartChar(ch)) {
            const identStart = i;
            const identLine = line;
            i++;
            while (i < len && isIdentPartChar(scriptLf[i]!)) {
                i++;
            }
            const identLower = scriptLf.slice(identStart, i).toLowerCase();
            const isTopLevelCallCandidate =
                braceDepth === 0 &&
                prevNonWsChar !== '.' &&
                (identLower === 'setgridsize' ||
                    identLower === 'setcellsize' ||
                    identLower === 'setmesh');
            prevNonWsChar = 'a';

            if (!isTopLevelCallCandidate) {
                continue;
            }

            // Skip optional whitespace and comments between identifier and opening '('
            const savedIdx = i;
            const savedLine = line;
            while (i < len) {
                if (scriptLf[i] === ' ' || scriptLf[i] === '\t') {
                    i++;
                    continue;
                }
                if (
                    scriptLf[i] === '/' &&
                    (scriptLf[i + 1] === '/' || scriptLf[i + 1] === '*')
                ) {
                    skipCommentOrString();
                    continue;
                }
                break;
            }

            if (i >= len || scriptLf[i] !== '(') {
                i = savedIdx;
                line = savedLine;
                continue;
            }

            // Consume balanced '( ... )' across single or multiple lines
            let parenDepth = 0;
            let closeEndOffset = -1;
            while (i < len) {
                if (skipCommentOrString()) {
                    continue;
                }
                const pc = scriptLf[i]!;
                if (pc === '\n') {
                    line++;
                    i++;
                    continue;
                }
                if (pc === '(') {
                    parenDepth++;
                    i++;
                    continue;
                }
                if (pc === ')') {
                    parenDepth--;
                    i++;
                    if (parenDepth === 0) {
                        closeEndOffset = i;
                        break;
                    }
                    continue;
                }
                i++;
            }

            if (closeEndOffset !== -1) {
                spans.push({
                    fnLower: identLower as 'setgridsize' | 'setcellsize' | 'setmesh',
                    startOffset: identStart,
                    endOffset: closeEndOffset,
                    startLine: identLine,
                });
                prevNonWsChar = ')';
            }
            continue;
        }

        prevNonWsChar = ch;
        i++;
    }

    return spans;
}

function selectActiveCallSpan(
    spans: readonly ScannedMx3CallSpan[],
    fnLower: 'setgridsize' | 'setcellsize' | 'setmesh',
    targetLine: number | null,
): ScannedMx3CallSpan | null {
    const matchingFn = spans.filter((s) => s.fnLower === fnLower);
    if (matchingFn.length === 0) {
        return null;
    }
    if (targetLine !== null) {
        const onLine = matchingFn.filter((s) => s.startLine === targetLine);
        if (onLine.length > 0) {
            return onLine[onLine.length - 1]!;
        }
    }
    return matchingFn[matchingFn.length - 1]!;
}

export interface Mx3GuidedRepairResult {
    readonly repaired: boolean;
    readonly script: string;
    readonly replacedGridLine: number | null;
    readonly replacedCellLine: number | null;
}

/**
 * Pure one-click Guided Mesh Advisor `.mx3` script repair helper.
 * Replaces `SetGridsize(...)` and `SetCellsize(...)` calls in-place (supporting single-line
 * and multiline calls while ignoring `//` and `/* ... *\/` comments and preserving surrounding
 * code, indentation, same-line semicolons, and trailing inline comments) using the 7-smooth
 * box-preserving suggestion from `analyzeMx3Script`.
 */
export function applyGuidedMeshRepairToScript(
    script: string,
    report: Mx3DiagnosticsReport,
): Mx3GuidedRepairResult {
    const normalizedScript = script.replace(/\r\n?/g, '\n');
    const suggestion = report.guidedMeshAdvisor?.suggestion;
    if (!report.guidedMeshAdvisor?.triggered || !suggestion) {
        return {
            repaired: false,
            script: normalizedScript,
            replacedGridLine: null,
            replacedCellLine: null,
        };
    }

    const gridLineNum = report.parseResult.extracted.grid?.line ?? null;
    const cellLineNum = report.parseResult.extracted.cellSize?.line ?? null;

    const allCallSpans = scanTopLevelMx3MeshCalls(normalizedScript);
    const gridSpan = selectActiveCallSpan(allCallSpans, 'setgridsize', gridLineNum);
    const cellSpan = selectActiveCallSpan(allCallSpans, 'setcellsize', cellLineNum);
    const setMeshSpan =
        gridLineNum !== null && gridLineNum === cellLineNum
            ? selectActiveCallSpan(allCallSpans, 'setmesh', gridLineNum)
            : null;

    if (setMeshSpan !== null && gridSpan === null && cellSpan === null) {
        const pbc = report.parseResult.extracted.pbc;
        const rx = pbc?.rx ?? 0;
        const ry = pbc?.ry ?? 0;
        const rz = pbc?.rz ?? 0;
        const a = suggestion.after;
        const countSig = (x: number): number => {
            const abs = Math.abs(x);
            if (abs === 0 || !Number.isFinite(abs)) return 1;
            const mantissa = (Number(abs.toPrecision(12)).toExponential().split('e')[0] ?? '').replace('.', '');
            return mantissa.replace(/0+$/, '').length || 1;
        };
        const fmtStep = (v: number, n: number): string => {
            if (v === 0) return '0';
            if (countSig(v) <= 6) return Number(v.toPrecision(6)).toString();
            if (Number.isSafeInteger(n) && n > 1) {
                const box = v * n;
                if (Number.isFinite(box) && box > 0 && countSig(box) <= 6) {
                    const boxNm = Number((box * 1e9).toPrecision(6));
                    if (boxNm >= 0.01 && boxNm < 1e6 && countSig(boxNm) <= 6) {
                        return `${boxNm.toString()}e-9 / ${n}`;
                    }
                    return `${Number(box.toPrecision(6)).toString()} / ${n}`;
                }
            }
            return Number(v.toPrecision(6)).toString();
        };
        const setMeshLine = `SetMesh(${a.Nx}, ${a.Ny}, ${a.Nz}, ${fmtStep(a.dx, a.Nx)}, ${fmtStep(a.dy, a.Ny)}, ${fmtStep(a.dz, a.Nz)}, ${rx}, ${ry}, ${rz})`;
        const updatedMeshScript =
            normalizedScript.slice(0, setMeshSpan.startOffset) +
            setMeshLine +
            normalizedScript.slice(setMeshSpan.endOffset);
        return {
            repaired: true,
            script: updatedMeshScript,
            replacedGridLine: setMeshSpan.startLine,
            replacedCellLine: setMeshSpan.startLine,
        };
    }

    const edits: Array<{ startOffset: number; endOffset: number; replacement: string }> = [];
    if (gridSpan !== null) {
        edits.push({
            startOffset: gridSpan.startOffset,
            endOffset: gridSpan.endOffset,
            replacement: suggestion.mx3Lines.setGridsize,
        });
    }
    if (cellSpan !== null) {
        edits.push({
            startOffset: cellSpan.startOffset,
            endOffset: cellSpan.endOffset,
            replacement: suggestion.mx3Lines.setCellsize,
        });
    }

    // Apply in descending offset order so earlier character indices remain invariant
    edits.sort((a, b) => b.startOffset - a.startOffset);
    let updated = normalizedScript;
    for (const edit of edits) {
        updated =
            updated.slice(0, edit.startOffset) +
            edit.replacement +
            updated.slice(edit.endOffset);
    }

    const prepended: string[] = [];
    if (gridSpan === null) {
        prepended.push(suggestion.mx3Lines.setGridsize);
    }
    if (cellSpan === null) {
        prepended.push(suggestion.mx3Lines.setCellsize);
    }

    const finalScript =
        prepended.length > 0 ? `${prepended.join('\n')}\n${updated}` : updated;

    return {
        repaired: true,
        script: finalScript,
        replacedGridLine: gridSpan?.startLine ?? null,
        replacedCellLine: cellSpan?.startLine ?? null,
    };
}

// ---------------------------------------------------------------------------
// 4. Interactive Topological Spin-Texture Controller (Capped <= 256 x 256)
// ---------------------------------------------------------------------------

export interface InteractiveTopologyResult {
    readonly evaluation: TopologyEvaluationOutput;
    readonly sampledGrid: SpinTextureSampledGrid | null;
    readonly gridClamp: ClampedTopologyGridResult | null;
}

/**
 * Evaluates a 2D topological spin texture (analytical charge `Q`, discrete Berg-Luscher
 * `Q_BL`, zero-tilt Fresnel L-TEM visibility, MuMax3 initialization recipe, and sampled
 * 2D spin field) while strictly capping interactive grids to `<= 256 x 256`.
 */
export async function analyzeInteractiveTopologyAsync(params: {
    ansatz: TopologyAnsatzInput;
    grid?: TopologyGridConfig;
    maxAxis?: number;
}): Promise<InteractiveTopologyResult> {
    const mod = await loadTopologyModule();

    if (params.grid === undefined) {
        const evaluation = mod.analyzeTopologicalTexture({ ansatz: params.ansatz });
        return {
            evaluation,
            sampledGrid: null,
            gridClamp: null,
        };
    }

    const clamped = clampInteractiveTopologyGrid(
        params.grid,
        params.maxAxis ?? MAX_INTERACTIVE_TOPOLOGY_AXIS,
    );
    const analytical = mod.computeAnalyticalTopologicalCharge(params.ansatz);
    if (!analytical.valid || analytical.Q.value === null) {
        const evaluation = mod.analyzeTopologicalTexture({
            ansatz: params.ansatz,
            grid: clamped.grid,
        });
        return {
            evaluation,
            sampledGrid: null,
            gridClamp: clamped,
        };
    }

    const sampledGrid = mod.sampleSpinTextureGrid(params.ansatz, clamped.grid);
    if (!sampledGrid.valid) {
        const evaluation = mod.analyzeTopologicalTexture({
            ansatz: params.ansatz,
            grid: clamped.grid,
        });
        return {
            evaluation,
            sampledGrid,
            gridClamp: clamped,
        };
    }

    const discretization = mod.computeBergLuscherTopologicalCharge({
        Nx: sampledGrid.Nx,
        Ny: sampledGrid.Ny,
        spins: sampledGrid.flatSpins,
        periodic: clamped.grid.periodic ?? false,
        analyticalCharge: analytical.Q.value,
    });
    const ltem = mod.classifyLtemFresnelVisibility(params.ansatz);
    const mx3Hint = mod.buildTopologyMx3Hint(params.ansatz);

    return {
        evaluation: {
            valid: discretization.valid,
            reason: discretization.reason,
            textureKind: analytical.textureKind,
            analytical,
            discretization,
            ltem,
            mx3Hint,
        },
        sampledGrid,
        gridClamp: clamped,
    };
}

// ---------------------------------------------------------------------------
// 5. SQUID / VSM 118-Element Chemical Formula & Magnetometry Converter
// ---------------------------------------------------------------------------

export async function parseChemicalFormulaAsync(
    formula: string,
    manualMolarMass_g_mol?: number,
): Promise<ParsedFormulaResult> {
    const mod = await loadExperimentModule();
    return mod.parseChemicalFormula(formula, manualMolarMass_g_mol);
}

export async function convertExperimentalMagnetizationAsync(
    input: ExperimentalMagnetizationInput,
): Promise<ExperimentalMagnetizationOutput> {
    const mod = await loadExperimentModule();
    return mod.convertExperimentalMagnetization(input);
}
