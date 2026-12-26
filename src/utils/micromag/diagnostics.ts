/**
 * MuMax3 (.mx3) Physics Diagnostics & Box-Preserving Guided Mesh Advisor.
 *
 * Bridges statically extracted `.mx3` parameters (`parseMx3Script`) into Stage 1's
 * `computeCoreStatics`, `computeMeshDiagnostics`, and `checkSpintronicsRegisterConflict`,
 * detects canonical MuMax3 simulation pitfalls with exact 1-based line numbers, and
 * synthesizes 7-smooth box-preserving mesh repair snippets when discretization or cuFFT
 * criteria fail.
 */

import {
    checkSevenSmooth,
    computeCoreStatics,
    computeMeshDiagnostics,
    isSevenSmooth,
} from './core.ts';
import {
    parseMx3Script,
    type Mx3ParseResult,
} from './mx3Parser.ts';
import { checkSpintronicsRegisterConflict } from './spintronics.ts';
import {
    isPositiveFinite,
    isPositiveInteger,
    normalizeZero,
    type CoreStaticInput,
    type CoreStaticOutput,
    type DemagMode,
    type MeshDiagnosticsOutput,
    type ResolutionGrade,
    type SpintronicsConflictCheck,
} from './types.ts';

export type Mx3DiagnosticSeverity = 'error' | 'warning' | 'info';

export type Mx3DiagnosticCode =
    | 'MX3_CELL_RESOLUTION_FAIL'
    | 'MX3_CELL_RESOLUTION_WARN'
    | 'MX3_UNDERSAMPLED_DOMAIN_WALL'
    | 'MX3_HIGH_CELL_ASPECT_RATIO'
    | 'MX3_NON_SEVEN_SMOOTH_GRID'
    | 'MX3_PBC_SPIRAL_MISMATCH'
    | 'MX3_THERMAL_MISSING_FIXDT'
    | 'MX3_THERMAL_INCOMPATIBLE_SOLVER'
    | 'MX3_NEGATIVE_TEMPERATURE'
    | 'MX3_SUSPICIOUS_B_EXT_UNITS'
    | 'MX3_SIMULTANEOUS_DIND_DBULK'
    | 'MX3_SPINTRONICS_REGISTER_CONFLICT'
    | 'MX3_UNPHYSICAL_ALPHA'
    | 'MX3_REGION_INDEX_OVERFLOW'
    | 'MX3_REGION_OVERRIDES_PRESENT'
    | 'MX3_INVALID_MATERIAL_PARAMETER'
    | 'MX3_MISSING_REQUIRED_PARAMETERS'
    | 'MX3_PARSE_ERROR'
    | 'MX3_SKIPPED_CONTROL_FLOW';

export interface Mx3DiagnosticItem {
    code: Mx3DiagnosticCode;
    severity: Mx3DiagnosticSeverity;
    line: number | null;
    message: string;
    remediation: string;
}

export interface Mx3DiagnosticsOptions {
    /** Demagnetization model forwarded to `computeCoreStatics` (default `'thin-film'`). */
    demagMode?: DemagMode;
}

export interface GuidedMeshAdvisorInput {
    Nx: number;
    Ny: number;
    Nz: number;
    dx: number;
    dy: number;
    dz: number;
    PBC_x?: number;
    PBC_y?: number;
    PBC_z?: number;
    statics: CoreStaticOutput | CoreStaticInput;
    /** Optional precomputed baseline mesh diagnostics to avoid redundant evaluation. */
    baselineMesh?: MeshDiagnosticsOutput;
}

export interface GuidedMeshSnapshot {
    Nx: number;
    Ny: number;
    Nz: number;
    dx: number;
    dy: number;
    dz: number;
    N_total: number;
    vramEstimateMB: number;
    resolutionGrade: ResolutionGrade;
    allSevenSmooth: boolean;
    boxSize: {
        Lx: number;
        Ly: number;
        Lz: number;
    };
}

export interface GuidedMeshSuggestion {
    boxSize: {
        Lx: number;
        Ly: number;
        Lz: number;
    };
    targetLateralCellSize: number;
    targetThicknessCellSize: number;
    atomicFloorReached: boolean;
    before: GuidedMeshSnapshot;
    after: GuidedMeshSnapshot;
    afterMeshDiagnostics: MeshDiagnosticsOutput;
    mx3Lines: {
        setGridsize: string;
        setCellsize: string;
    };
    mx3Snippet: string;
    notes: string[];
}

export interface GuidedMeshAdvisorResult {
    valid: boolean;
    triggered: boolean;
    triggerReasons: string[];
    suggestion: GuidedMeshSuggestion | null;
}

export interface Mx3DiagnosticsReport {
    parseResult: Mx3ParseResult;
    assumedDefaults: string[];
    statics: CoreStaticOutput | null;
    mesh: MeshDiagnosticsOutput | null;
    spintronicsConflict: SpintronicsConflictCheck;
    diagnostics: Mx3DiagnosticItem[];
    counts: {
        error: number;
        warning: number;
        info: number;
    };
    guidedMeshAdvisor: GuidedMeshAdvisorResult | null;
}

const ATOMIC_CELL_FLOOR_M = 0.25e-9;
const MAX_RECOMMENDED_AXIS_CELLS = 65536;
const MAX_SAFE_SEVEN_SMOOTH = checkSevenSmooth(Number.MAX_SAFE_INTEGER)!.lower;

function formatMx3Number(x: number): string {
    const clean = normalizeZero(x);
    if (clean === 0) {
        return '0';
    }
    return clean.toString();
}

function isCoreStaticOutput(x: CoreStaticOutput | CoreStaticInput): x is CoreStaticOutput {
    return typeof (x as CoreStaticOutput).valid === 'boolean' && 'l_ex' in x;
}

function selectAxisSevenSmoothCount(params: {
    boxLen: number;
    currentN: number;
    currentD: number;
    targetMaxD: number;
}): { count: number; capped: boolean } {
    const { boxLen, currentN, currentD, targetMaxD } = params;
    const needsRefinement = currentD > targetMaxD;

    if (!needsRefinement) {
        if (isSevenSmooth(currentN)) {
            return { count: currentN, capped: false };
        }
        const bounds = checkSevenSmooth(currentN);
        if (bounds === null) {
            return { count: currentN, capped: false };
        }
        // When resolution already passes and only cuFFT 7-smoothness failed, choose
        // the nearest 7-smooth neighbor that still respects targetMaxD and safe-integer bounds.
        const lowerFits = bounds.lower >= 1 && boxLen / bounds.lower <= targetMaxD;
        const upperSafe = Number.isSafeInteger(bounds.upper);
        if (lowerFits && (!upperSafe || currentN - bounds.lower < bounds.upper - currentN)) {
            return { count: bounds.lower, capped: false };
        }
        if (upperSafe) {
            // Never clamp below bounds.upper if currentN already exceeds MAX_RECOMMENDED_AXIS_CELLS,
            // which would coarsen dx past targetMaxD.
            return { count: bounds.upper, capped: false };
        }
        return { count: bounds.lower, capped: true };
    }

    const currentBounds = checkSevenSmooth(currentN);
    const currentSmoothUpper =
        currentBounds !== null && Number.isSafeInteger(currentBounds.upper)
            ? currentBounds.upper
            : MAX_SAFE_SEVEN_SMOOTH;
    const axisCap = Math.min(
        MAX_SAFE_SEVEN_SMOOTH,
        Math.max(MAX_RECOMMENDED_AXIS_CELLS, currentSmoothUpper),
    );
    const rawMinN = Math.max(1, Math.ceil(boxLen / targetMaxD));
    const capped =
        rawMinN > axisCap ||
        (currentBounds !== null && !Number.isSafeInteger(currentBounds.upper));
    const clampedMinN = Math.min(axisCap, rawMinN);
    const firstSmooth = checkSevenSmooth(clampedMinN);
    if (firstSmooth === null) {
        return { count: clampedMinN, capped };
    }
    let cand = Number.isSafeInteger(firstSmooth.upper) ? firstSmooth.upper : firstSmooth.lower;
    if (boxLen / cand > targetMaxD && cand < axisCap) {
        const nextSmooth = checkSevenSmooth(cand + 1);
        if (nextSmooth !== null && Number.isSafeInteger(nextSmooth.upper)) {
            cand = nextSmooth.upper;
        }
    }
    if (cand > axisCap || !Number.isSafeInteger(cand)) {
        return {
            count: firstSmooth.isSmooth ? clampedMinN : firstSmooth.lower,
            capped: true,
        };
    }
    return { count: cand, capped };
}

/**
 * Evaluates mesh discretization & cuFFT 7-smoothness and synthesizes a concrete,
 * box-preserving (`Nx_rec * dx_rec === Lx`, `Ny_rec * dy_rec === Ly`, `Nz_rec * dz_rec === Lz`)
 * 7-smooth MuMax3 mesh repair suggestion whenever any mesh criterion warns or fails.
 */
export function computeGuidedMeshAdvisor(input: GuidedMeshAdvisorInput): GuidedMeshAdvisorResult {
    if (input === null || typeof input !== 'object' || input.statics === null || typeof input.statics !== 'object') {
        return {
            valid: false,
            triggered: false,
            triggerReasons: [],
            suggestion: null,
        };
    }
    const { Nx, Ny, Nz, dx, dy, dz } = input;
    const pbcX = input.PBC_x ?? 0;
    const pbcY = input.PBC_y ?? 0;
    const pbcZ = input.PBC_z ?? 0;

    const statics = isCoreStaticOutput(input.statics)
        ? input.statics
        : computeCoreStatics(input.statics);

    if (
        !isPositiveInteger(Nx) ||
        !isPositiveInteger(Ny) ||
        !isPositiveInteger(Nz) ||
        !isPositiveFinite(dx) ||
        !isPositiveFinite(dy) ||
        !isPositiveFinite(dz) ||
        !statics.valid
    ) {
        return {
            valid: false,
            triggered: false,
            triggerReasons: [],
            suggestion: null,
        };
    }

    const mesh =
        input.baselineMesh ??
        computeMeshDiagnostics({
            Nx,
            Ny,
            Nz,
            dx,
            dy,
            dz,
            PBC_x: pbcX,
            PBC_y: pbcY,
            PBC_z: pbcZ,
            statics,
        });

    if (
        !mesh.valid ||
        mesh.l_min.value === null ||
        mesh.boxSize.Lx.value === null ||
        mesh.boxSize.Ly.value === null ||
        mesh.boxSize.Lz.value === null ||
        mesh.N_total.value === null ||
        mesh.vramEstimateMB.value === null
    ) {
        return {
            valid: false,
            triggered: false,
            triggerReasons: [],
            suggestion: null,
        };
    }

    const triggerReasons: string[] = [];
    if (mesh.resolutionGrade !== 'pass') {
        const ratioStr =
            mesh.cellResolutionRatio.value !== null
                ? mesh.cellResolutionRatio.value.toFixed(3)
                : 'n/a';
        triggerReasons.push(
            `Cell resolution grade is '${mesh.resolutionGrade}' (max(dx,dy,dz)/l_min = ${ratioStr} >= 0.50).`,
        );
    }
    if (mesh.cells_per_DW.status === 'ok' && mesh.cells_per_DW.value !== null && mesh.cells_per_DW.value < 4) {
        triggerReasons.push(
            `Undersampled domain wall (cells_per_DW = ${mesh.cells_per_DW.value.toFixed(2)} < 4).`,
        );
    }
    if (mesh.dtheta_max_deg.status === 'ok' && mesh.dtheta_max_deg.value !== null && mesh.dtheta_max_deg.value > 20) {
        triggerReasons.push(
            `Excessive neighbor spin angle across wall (dtheta_max = ${mesh.dtheta_max_deg.value.toFixed(1)} deg > 20 deg).`,
        );
    }
    if (mesh.cellAspectRatio.status === 'ok' && mesh.cellAspectRatio.value !== null && mesh.cellAspectRatio.value > 4) {
        triggerReasons.push(
            `High cell aspect ratio (max/min cell size = ${mesh.cellAspectRatio.value.toFixed(2)} > 4).`,
        );
    }
    if (!mesh.cufft.allSmooth) {
        const badAxes: string[] = [];
        if (mesh.cufft.Nx !== null && !mesh.cufft.Nx.isSmooth) badAxes.push(`Nx=${Nx}`);
        if (mesh.cufft.Ny !== null && !mesh.cufft.Ny.isSmooth) badAxes.push(`Ny=${Ny}`);
        if (mesh.cufft.Nz !== null && !mesh.cufft.Nz.isSmooth) badAxes.push(`Nz=${Nz}`);
        triggerReasons.push(`Non-7-smooth cuFFT grid count(s): ${badAxes.join(', ')}.`);
    }

    if (triggerReasons.length === 0) {
        return {
            valid: true,
            triggered: false,
            triggerReasons: [],
            suggestion: null,
        };
    }

    const Lx = normalizeZero(mesh.boxSize.Lx.value);
    const Ly = normalizeZero(mesh.boxSize.Ly.value);
    const Lz = normalizeZero(mesh.boxSize.Lz.value);
    const lMin = mesh.l_min.value;

    // Safe physical lateral cell size target: <= 0.45 * l_min, <= delta_DW / 6, and <= 15 deg wall step
    let rawLatTarget = 0.45 * lMin;
    if (statics.delta_DW.status === 'ok' && statics.delta_DW.value !== null && statics.delta_DW.value > 0) {
        rawLatTarget = Math.min(rawLatTarget, statics.delta_DW.value / 6);
    }
    if (statics.Delta_eff.status === 'ok' && statics.Delta_eff.value !== null && statics.Delta_eff.value > 0) {
        rawLatTarget = Math.min(rawLatTarget, statics.Delta_eff.value * ((15 * Math.PI) / 180));
    } else if (statics.Delta_0.status === 'ok' && statics.Delta_0.value !== null && statics.Delta_0.value > 0) {
        rawLatTarget = Math.min(rawLatTarget, statics.Delta_0.value * ((15 * Math.PI) / 180));
    }

    const rawZTarget = 0.45 * lMin;
    let atomicFloorReached = false;
    const notes: string[] = [];

    let targetLateral = rawLatTarget;
    if (targetLateral < ATOMIC_CELL_FLOOR_M) {
        targetLateral = ATOMIC_CELL_FLOOR_M;
        atomicFloorReached = true;
    }
    let targetZ = rawZTarget;
    if (targetZ < ATOMIC_CELL_FLOOR_M) {
        targetZ = ATOMIC_CELL_FLOOR_M;
        atomicFloorReached = true;
    }

    if (atomicFloorReached) {
        notes.push(
            `Target continuum cell size (${(Math.min(rawLatTarget, rawZTarget) * 1e9).toFixed(3)} nm) reached the 0.25 nm atomic floor; consider atomistic spin dynamics for sub-nanometer exchange/DMI scales.`,
        );
    }

    // Initial 7-smooth grid counts along x, y, and z
    let nzRec: number;
    let zCapped = false;
    if (Nz === 1 && dz <= targetZ) {
        nzRec = 1;
    } else {
        const zSel = selectAxisSevenSmoothCount({
            boxLen: Lz,
            currentN: Nz,
            currentD: dz,
            targetMaxD: targetZ,
        });
        nzRec = zSel.count;
        zCapped = zSel.capped;
        if (Nz === 1 && nzRec > 1) {
            notes.push(
                `Subdivided thickness Lz = ${(Lz * 1e9).toFixed(2)} nm from Nz = 1 into Nz = ${nzRec} layers so dz <= 0.45 * l_min.`,
            );
        }
    }

    let dzRec = nzRec === Nz ? normalizeZero(dz) : normalizeZero(Lz / nzRec);
    const xSel = selectAxisSevenSmoothCount({
        boxLen: Lx,
        currentN: Nx,
        currentD: dx,
        targetMaxD: targetLateral,
    });
    let nxRec = xSel.count;
    let xCapped = xSel.capped;
    const ySel = selectAxisSevenSmoothCount({
        boxLen: Ly,
        currentN: Ny,
        currentD: dy,
        targetMaxD: targetLateral,
    });
    let nyRec = ySel.count;
    let yCapped = ySel.capped;

    let dxRec = nxRec === Nx ? normalizeZero(dx) : normalizeZero(Lx / nxRec);
    let dyRec = nyRec === Ny ? normalizeZero(dy) : normalizeZero(Ly / nyRec);

    // Reconcile cell aspect ratio (max/min <= 4) if cell aspect triggered or exceeds 4
    const minCellAfter = Math.min(dxRec, dyRec, dzRec);
    const maxAllowedByAspect = Math.max(ATOMIC_CELL_FLOOR_M, 3.95 * minCellAfter);
    if (Math.max(dxRec, dyRec, dzRec) / minCellAfter > 4) {
        if (3.95 * minCellAfter < ATOMIC_CELL_FLOOR_M && !atomicFloorReached) {
            atomicFloorReached = true;
            notes.push(
                'Aspect-ratio refinement capped at the 0.25 nm atomic floor alongside sub-angstrom cell thickness.',
            );
        }
        if (dxRec > 4 * minCellAfter) {
            const aspectTargetX = Math.min(targetLateral, maxAllowedByAspect);
            const xAsp = selectAxisSevenSmoothCount({
                boxLen: Lx,
                currentN: nxRec,
                currentD: dxRec,
                targetMaxD: aspectTargetX,
            });
            nxRec = xAsp.count;
            xCapped = xCapped || xAsp.capped;
            dxRec = nxRec === Nx ? normalizeZero(dx) : normalizeZero(Lx / nxRec);
        }
        if (dyRec > 4 * minCellAfter) {
            const aspectTargetY = Math.min(targetLateral, maxAllowedByAspect);
            const yAsp = selectAxisSevenSmoothCount({
                boxLen: Ly,
                currentN: nyRec,
                currentD: dyRec,
                targetMaxD: aspectTargetY,
            });
            nyRec = yAsp.count;
            yCapped = yCapped || yAsp.capped;
            dyRec = nyRec === Ny ? normalizeZero(dy) : normalizeZero(Ly / nyRec);
        }
        if (dzRec > 4 * minCellAfter) {
            const aspectTargetZ = Math.min(targetZ, maxAllowedByAspect);
            const zAsp = selectAxisSevenSmoothCount({
                boxLen: Lz,
                currentN: nzRec,
                currentD: dzRec,
                targetMaxD: aspectTargetZ,
            });
            nzRec = zAsp.count;
            zCapped = zCapped || zAsp.capped;
            dzRec = nzRec === Nz ? normalizeZero(dz) : normalizeZero(Lz / nzRec);
        }
    }

    if (xCapped || yCapped || zCapped) {
        const maxCapUsed = Math.max(
            xCapped ? nxRec : 0,
            yCapped ? nyRec : 0,
            zCapped ? nzRec : 0,
        );
        notes.push(
            `Grid recommendation capped at ${maxCapUsed} cells along at least one axis (recommended per-axis ceiling: ${MAX_RECOMMENDED_AXIS_CELLS}); consider simulating a smaller window with SetPBC.`,
        );
    }

    const afterMesh = computeMeshDiagnostics({
        Nx: nxRec,
        Ny: nyRec,
        Nz: nzRec,
        dx: dxRec,
        dy: dyRec,
        dz: dzRec,
        PBC_x: pbcX,
        PBC_y: pbcY,
        PBC_z: pbcZ,
        statics,
    });

    if (
        !afterMesh.valid ||
        afterMesh.N_total.value === null ||
        afterMesh.vramEstimateMB.value === null
    ) {
        return {
            valid: false,
            triggered: false,
            triggerReasons: [],
            suggestion: null,
        };
    }

    const setGridsizeLine = `SetGridsize(${nxRec}, ${nyRec}, ${nzRec})`;
    const setCellsizeLine = `SetCellsize(${formatMx3Number(dxRec)}, ${formatMx3Number(dyRec)}, ${formatMx3Number(dzRec)})`;

    const beforeSnapshot: GuidedMeshSnapshot = {
        Nx: normalizeZero(Nx),
        Ny: normalizeZero(Ny),
        Nz: normalizeZero(Nz),
        dx: normalizeZero(dx),
        dy: normalizeZero(dy),
        dz: normalizeZero(dz),
        N_total: normalizeZero(mesh.N_total.value),
        vramEstimateMB: normalizeZero(mesh.vramEstimateMB.value),
        resolutionGrade: mesh.resolutionGrade,
        allSevenSmooth: mesh.cufft.allSmooth,
        boxSize: { Lx, Ly, Lz },
    };

    const afterSnapshot: GuidedMeshSnapshot = {
        Nx: normalizeZero(nxRec),
        Ny: normalizeZero(nyRec),
        Nz: normalizeZero(nzRec),
        dx: dxRec,
        dy: dyRec,
        dz: dzRec,
        N_total: normalizeZero(afterMesh.N_total.value ?? nxRec * nyRec * nzRec),
        vramEstimateMB: normalizeZero(afterMesh.vramEstimateMB.value ?? 0),
        resolutionGrade: afterMesh.resolutionGrade,
        allSevenSmooth: afterMesh.cufft.allSmooth,
        boxSize: {
            Lx: normalizeZero(nxRec * dxRec),
            Ly: normalizeZero(nyRec * dyRec),
            Lz: normalizeZero(nzRec * dzRec),
        },
    };

    return {
        valid: true,
        triggered: true,
        triggerReasons,
        suggestion: {
            boxSize: { Lx, Ly, Lz },
            targetLateralCellSize: normalizeZero(targetLateral),
            targetThicknessCellSize: normalizeZero(targetZ),
            atomicFloorReached,
            before: beforeSnapshot,
            after: afterSnapshot,
            afterMeshDiagnostics: afterMesh,
            mx3Lines: {
                setGridsize: setGridsizeLine,
                setCellsize: setCellsizeLine,
            },
            mx3Snippet: `${setGridsizeLine}\n${setCellsizeLine}`,
            notes,
        },
    };
}

/**
 * Analyzes either a raw `.mx3` script string or a pre-parsed `Mx3ParseResult`,
 * executing Stage 1 physics engines, structured MuMax3 pitfall diagnostics, and
 * the Guided Mesh Advisor.
 */
export function analyzeMx3Diagnostics(
    scriptOrParsed: string | Mx3ParseResult,
    options?: Mx3DiagnosticsOptions,
): Mx3DiagnosticsReport {
    const parseResult =
        scriptOrParsed !== null &&
        typeof scriptOrParsed === 'object' &&
        'extracted' in scriptOrParsed &&
        'skipped' in scriptOrParsed
            ? scriptOrParsed
            : parseMx3Script(scriptOrParsed as unknown as string);
    const { extracted } = parseResult;
    const assumedDefaults: string[] = [];
    const diagnostics: Mx3DiagnosticItem[] = [];

    // 1. Surface parser evaluation/syntax errors and skipped control flow transparently
    for (const item of parseResult.skipped) {
        if (item.kind === 'evaluation-error' || item.kind === 'syntax-error') {
            diagnostics.push({
                code: 'MX3_PARSE_ERROR',
                severity: 'warning',
                line: item.line,
                message: `Line ${item.line}: ${item.detail} (${item.statement})`,
                remediation:
                    'Define all referenced constants as top-level scalar literals/expressions and fix syntax or division-by-zero errors.',
            });
        } else if (item.kind === 'control-flow') {
            diagnostics.push({
                code: 'MX3_SKIPPED_CONTROL_FLOW',
                severity: 'info',
                line: item.line,
                message: `Line ${item.line}: ${item.detail}`,
                remediation:
                    'Static analysis evaluates top-level initial setup without executing dynamic loops or conditional branches.',
            });
        }
    }

    // 2. Region index bounds (`uint8` 0..255 in MuMax3 `engine/regions.go`)
    for (const reg of extracted.defRegions) {
        if (!Number.isSafeInteger(reg.regionId) || reg.regionId < 0 || reg.regionId >= 256) {
            diagnostics.push({
                code: 'MX3_REGION_INDEX_OVERFLOW',
                severity: 'error',
                line: reg.line,
                message: `DefRegion(${reg.regionId}, ...) exceeds MuMax3's 1-byte uint8 region table [0, 255] (max 256 regions).`,
                remediation: 'Use integer region IDs strictly within 0..255.',
            });
        }
    }
    let validRegionOverrideCount = 0;
    for (const sreg of extracted.setRegions) {
        if (!Number.isSafeInteger(sreg.regionId) || sreg.regionId < 0 || sreg.regionId >= 256) {
            diagnostics.push({
                code: 'MX3_REGION_INDEX_OVERFLOW',
                severity: 'error',
                line: sreg.line,
                message: `${sreg.parameter}.SetRegion(${sreg.regionId}, ...) exceeds MuMax3's 1-byte uint8 region table [0, 255].`,
                remediation: 'Use integer region IDs strictly within 0..255.',
            });
        } else {
            validRegionOverrideCount++;
        }
    }
    if (validRegionOverrideCount > 0) {
        diagnostics.push({
            code: 'MX3_REGION_OVERRIDES_PRESENT',
            severity: 'info',
            line: extracted.setRegions[0]?.line ?? null,
            message: `${validRegionOverrideCount} region-scoped .SetRegion override(s) detected; core length scales reflect global baseline parameters.`,
            remediation:
                'Verify mesh resolution against the stiffest/highest-Msat/highest-DMI region as well as the global baseline.',
        });
    }

    // 3. Gilbert damping pitfall (`alpha <= 0` or `alpha > 1`)
    if (extracted.alpha !== undefined) {
        const aVal = extracted.alpha.value;
        if (aVal <= 0) {
            diagnostics.push({
                code: 'MX3_UNPHYSICAL_ALPHA',
                severity: 'error',
                line: extracted.alpha.line,
                message: `Unphysical Gilbert damping alpha = ${aVal} <= 0 (${aVal < 0 ? 'negative damping pumps energy and causes numerical blow-up' : 'zero damping prevents energy dissipation during time integration'}).`,
                remediation:
                    'Set a positive dimensionless Gilbert damping factor (typically 0.001 <= alpha <= 0.5; Note: relax() ignores alpha internally).',
            });
        } else if (aVal > 1) {
            diagnostics.push({
                code: 'MX3_UNPHYSICAL_ALPHA',
                severity: 'warning',
                line: extracted.alpha.line,
                message: `Unusually large Gilbert damping alpha = ${aVal} > 1 (overdamped regime or unit/parameter mix-up).`,
                remediation:
                    'Verify that alpha is the dimensionless Gilbert damping parameter (typically 0.001..0.5 in ferromagnets).',
            });
        }
    }

    // 4. Simultaneous interfacial `Dind != 0` and bulk `Dbulk != 0`
    if (
        extracted.Dind !== undefined &&
        extracted.Dind.value !== 0 &&
        extracted.Dbulk !== undefined &&
        extracted.Dbulk.value !== 0
    ) {
        diagnostics.push({
            code: 'MX3_SIMULTANEOUS_DIND_DBULK',
            severity: 'error',
            line: Math.max(extracted.Dind.line, extracted.Dbulk.line),
            message: `Simultaneous Dind = ${extracted.Dind.value} J/m^2 and Dbulk = ${extracted.Dbulk.value} J/m^2: MuMax3's built-in exchange kernel cannot activate interfacial and bulk DMI simultaneously.`,
            remediation:
                'Set either Dind = 0 or Dbulk = 0, or implement the secondary magnetochiral symmetry term via custom AddFieldTerm.',
        });
    }

    // 5. Suspicious external magnetic field magnitude (`|B_ext| > 50` T)
    if (extracted.B_ext !== undefined) {
        const [bx, by, bz] = extracted.B_ext.value;
        const bMag = normalizeZero(Math.hypot(bx, by, bz));
        if (!Number.isFinite(bMag)) {
            diagnostics.push({
                code: 'MX3_INVALID_MATERIAL_PARAMETER',
                severity: 'error',
                line: extracted.B_ext.line,
                message:
                    '|B_ext| overflowed IEEE-754 double precision (> 1.79769e+308 T). MuMax3 expects B_ext in SI Tesla [T].',
                remediation:
                    'Specify physical external magnetic fields in SI Tesla [T] (1 mT = 1e-3 T, 1 Oe = 1e-4 T).',
            });
        } else if (bMag > 50) {
            const rawStr = String(bMag);
            const hasExp = rawStr.includes('e') || rawStr.includes('E');
            const mTExample = hasExp
                ? normalizeZero(bMag * 1e-3).toPrecision(6)
                : `${rawStr}e-3`;
            const oeExample = hasExp
                ? normalizeZero(bMag * 1e-4).toPrecision(6)
                : `${rawStr}e-4`;
            diagnostics.push({
                code: 'MX3_SUSPICIOUS_B_EXT_UNITS',
                severity: 'warning',
                line: extracted.B_ext.line,
                message: `|B_ext| = ${bMag.toPrecision(6)} T > 50 T. MuMax3 expects B_ext in SI Tesla [T]; this magnitude likely indicates an mT or Oe/Gauss unit mix-up.`,
                remediation: `Scale millitesla by 1e-3 (e.g., ${mTExample} for ${bMag.toPrecision(6)} mT) or Oersted/Gauss by 1e-4 (e.g., ${oeExample} for ${bMag.toPrecision(6)} Oe).`,
            });
        }
    }

    // 6. Stochastic thermal pitfalls (`Temp > 0` without `FixDt > 0` or `SetSolver(2)`)
    if (extracted.Temp !== undefined) {
        const tempVal = extracted.Temp.value;
        if (tempVal < 0) {
            diagnostics.push({
                code: 'MX3_NEGATIVE_TEMPERATURE',
                severity: 'error',
                line: extracted.Temp.line,
                message: `Negative bath temperature Temp = ${tempVal} K is unphysical.`,
                remediation: 'Set Temp >= 0 K in Kelvin.',
            });
        } else if (tempVal > 0) {
            if (extracted.FixDt === undefined || extracted.FixDt.value <= 0) {
                diagnostics.push({
                    code: 'MX3_THERMAL_MISSING_FIXDT',
                    severity: 'error',
                    line: extracted.FixDt?.line ?? extracted.Temp.line,
                    message:
                        extracted.FixDt === undefined
                            ? `Temp = ${tempVal} K enabled without FixDt: adaptive time-stepping invalidates Brown white-noise variance scaling.`
                            : `Temp = ${tempVal} K enabled with FixDt = ${extracted.FixDt.value} s <= 0: stochastic thermal integration requires a fixed positive time step.`,
                    remediation:
                        'Specify an explicit fixed integration step (e.g., FixDt = 1e-14 or 5e-15) alongside SetSolver(2).',
                });
            }

            if (extracted.SetSolver === undefined) {
                diagnostics.push({
                    code: 'MX3_THERMAL_INCOMPATIBLE_SOLVER',
                    severity: 'error',
                    line: extracted.Temp.line,
                    message: `Temp = ${tempVal} K enabled without SetSolver(2): MuMax3 defaults to adaptive Dormand-Prince RK45 (solver 5), which corrupts stochastic thermal noise scaling.`,
                    remediation: 'Add SetSolver(2) (Heun stochastic solver) alongside FixDt > 0.',
                });
            } else if (extracted.SetSolver.value !== 2) {
                const sId = extracted.SetSolver.value;
                const isAdaptiveOrInvalid =
                    !Number.isSafeInteger(sId) || sId < 1 || sId > 6 || sId === 5 || sId === 6;
                diagnostics.push({
                    code: 'MX3_THERMAL_INCOMPATIBLE_SOLVER',
                    severity: isAdaptiveOrInvalid ? 'error' : 'warning',
                    line: extracted.SetSolver.line,
                    message: `Temp = ${tempVal} K enabled with SetSolver(${sId}): ${isAdaptiveOrInvalid ? 'adaptive/invalid RK solver breaks thermal white-noise scaling' : 'non-Heun solver selected for stochastic Langevin dynamics'}.`,
                    remediation:
                        'Use SetSolver(2) (Heun integrator) with an explicit FixDt > 0 for finite-temperature MuMax3 runs.',
                });
            }
        }
    }

    // 6b. Out-of-range SetSolver IDs (outside MuMax3's 1..6 RK table) when Temp is omitted or <= 0,
    // and negative or non-integer EdgeSmooth geometry sub-sampling counts.
    const hasPositiveTemp = extracted.Temp !== undefined && extracted.Temp.value > 0;
    if (!hasPositiveTemp && extracted.SetSolver !== undefined) {
        const sId = extracted.SetSolver.value;
        if (!Number.isSafeInteger(sId) || sId < 1 || sId > 6) {
            diagnostics.push({
                code: 'MX3_INVALID_MATERIAL_PARAMETER',
                severity: 'error',
                line: extracted.SetSolver.line,
                message: `SetSolver(${sId}) is outside MuMax3's valid Runge-Kutta solver ID range 1..6 (1=Euler, 2=Heun, 3=RK23, 4=RK4, 5=RK45, 6=RK56).`,
                remediation:
                    'Specify an integer solver ID between 1 and 6 (MuMax3 default is 5 for athermal dynamics; use 2 with FixDt > 0 when Temp > 0).',
            });
        }
    }
    if (extracted.EdgeSmooth !== undefined) {
        const esVal = extracted.EdgeSmooth.value;
        if (!Number.isSafeInteger(esVal) || esVal < 0) {
            diagnostics.push({
                code: 'MX3_INVALID_MATERIAL_PARAMETER',
                severity: 'error',
                line: extracted.EdgeSmooth.line,
                message: `EdgeSmooth = ${esVal} must be a non-negative integer >= 0 (MuMax3 uses EdgeSmooth^3 geometry sub-samples per cell).`,
                remediation:
                    'Set EdgeSmooth to 0 (no staircase smoothing) or a small positive integer such as 8.',
            });
        }
    }
    if (!hasPositiveTemp && extracted.FixDt !== undefined && extracted.FixDt.value < 0) {
        diagnostics.push({
            code: 'MX3_INVALID_MATERIAL_PARAMETER',
            severity: 'error',
            line: extracted.FixDt.line,
            message: `FixDt = ${extracted.FixDt.value} s cannot be negative (use FixDt > 0 for fixed timestep or 0 to disable).`,
            remediation: 'Specify a positive integration step FixDt > 0 [s] or remove FixDt for adaptive RK stepping.',
        });
    }
    if (extracted.MinDt !== undefined && extracted.MinDt.value < 0) {
        diagnostics.push({
            code: 'MX3_INVALID_MATERIAL_PARAMETER',
            severity: 'error',
            line: extracted.MinDt.line,
            message: `MinDt = ${extracted.MinDt.value} s cannot be negative.`,
            remediation: 'Specify a non-negative minimum adaptive timestep MinDt >= 0 [s].',
        });
    }
    if (extracted.MaxDt !== undefined && extracted.MaxDt.value < 0) {
        diagnostics.push({
            code: 'MX3_INVALID_MATERIAL_PARAMETER',
            severity: 'error',
            line: extracted.MaxDt.line,
            message: `MaxDt = ${extracted.MaxDt.value} s cannot be negative.`,
            remediation: 'Specify a non-negative maximum adaptive timestep MaxDt >= 0 [s].',
        });
    }
    if (
        extracted.MinDt !== undefined &&
        extracted.MaxDt !== undefined &&
        extracted.MinDt.value > 0 &&
        extracted.MaxDt.value > 0 &&
        extracted.MinDt.value > extracted.MaxDt.value
    ) {
        diagnostics.push({
            code: 'MX3_INVALID_MATERIAL_PARAMETER',
            severity: 'error',
            line: Math.max(extracted.MinDt.line, extracted.MaxDt.line),
            message: `MinDt = ${extracted.MinDt.value} s exceeds MaxDt = ${extracted.MaxDt.value} s.`,
            remediation: 'Ensure 0 <= MinDt <= MaxDt when bounding adaptive Runge-Kutta step sizes.',
        });
    }
    if (extracted.MaxErr !== undefined && extracted.MaxErr.value <= 0) {
        diagnostics.push({
            code: 'MX3_INVALID_MATERIAL_PARAMETER',
            severity: 'error',
            line: extracted.MaxErr.line,
            message: `MaxErr = ${extracted.MaxErr.value} must be strictly positive (> 0) for adaptive Runge-Kutta step control.`,
            remediation: 'Specify a positive dimensionless error tolerance per step (MuMax3 default is MaxErr = 1e-5).',
        });
    }
    if (extracted.FreeLayerThickness !== undefined && extracted.FreeLayerThickness.value < 0) {
        diagnostics.push({
            code: 'MX3_INVALID_MATERIAL_PARAMETER',
            severity: 'error',
            line: extracted.FreeLayerThickness.line,
            message: `FreeLayerThickness = ${extracted.FreeLayerThickness.value} m cannot be negative.`,
            remediation: 'Specify a positive free-layer thickness in meters (or 0 to use mesh thickness Lz).',
        });
    }
    if (extracted.Lambda !== undefined && extracted.Lambda.value <= 0) {
        diagnostics.push({
            code: 'MX3_INVALID_MATERIAL_PARAMETER',
            severity: 'error',
            line: extracted.Lambda.line,
            message: `Slonczewski parameter Lambda = ${extracted.Lambda.value} <= 0 is unphysical (Lambda = 0 causes 0/0 NaN division when m || FixedLayer in cuda/slonczewski2.cu).`,
            remediation: 'Set Lambda > 0 (MuMax3 default is Lambda = 1 for symmetric Slonczewski / SOT mapping).',
        });
    }

    // 7. Shared `J` and `Pol` register conflict (Zhang-Li vs native Slonczewski)
    const hasNonZeroJ =
        extracted.J !== undefined &&
        Math.hypot(extracted.J.value[0], extracted.J.value[1], extracted.J.value[2]) > 0;
    const hasNonZeroFixedLayer =
        extracted.FixedLayer !== undefined &&
        Math.hypot(
            extracted.FixedLayer.value[0],
            extracted.FixedLayer.value[1],
            extracted.FixedLayer.value[2],
        ) > 0;
    const hasSlonSetup =
        hasNonZeroFixedLayer ||
        (extracted.FreeLayerThickness !== undefined && extracted.FreeLayerThickness.value > 0) ||
        extracted.EpsilonPrime !== undefined ||
        extracted.Lambda !== undefined ||
        extracted.FixedLayerPosition !== undefined;
    const hasZhangLiSetup =
        (extracted.Pol !== undefined && extracted.Pol.value !== 0) ||
        (extracted.xi !== undefined && extracted.xi.value !== 0);

    const disableZL = extracted.DisableZhangLiTorque?.value ?? false;
    const disableSlon = extracted.DisableSlonczewskiTorque?.value ?? false;

    const spintronicsConflict = checkSpintronicsRegisterConflict({
        enableSlonczewski: hasNonZeroJ && hasSlonSetup,
        enableZhangLi: hasNonZeroJ && hasZhangLiSetup,
        disableZhangLiTorque: disableZL,
        disableSlonczewskiTorque: disableSlon,
    });

    if (spintronicsConflict.hasConflict) {
        const conflictLine =
            extracted.J?.line ?? extracted.Pol?.line ?? extracted.FixedLayer?.line ?? null;
        diagnostics.push({
            code: 'MX3_SPINTRONICS_REGISTER_CONFLICT',
            severity: 'error',
            line: conflictLine,
            message:
                spintronicsConflict.warning ??
                'MuMax3 shared-register conflict: native Slonczewski and Zhang-Li torques share global J and Pol registers.',
            remediation:
                'Set DisableZhangLiTorque = true (for pure Slonczewski/SOT), DisableSlonczewskiTorque = true (for pure Zhang-Li), or implement SOT via decoupled AddFieldTerm.',
        });
    }

    // 8. Pipe extracted SI parameters into Stage 1 `computeCoreStatics` & `computeMeshDiagnostics`
    let statics: CoreStaticOutput | null = null;
    let mesh: MeshDiagnosticsOutput | null = null;
    let guidedMeshAdvisor: GuidedMeshAdvisorResult | null = null;

    const hasMsat = extracted.Msat !== undefined;
    const hasAex = extracted.Aex !== undefined;

    if (hasMsat && extracted.Msat!.value <= 0) {
        diagnostics.push({
            code: 'MX3_INVALID_MATERIAL_PARAMETER',
            severity: 'error',
            line: extracted.Msat!.line,
            message: `Msat = ${extracted.Msat!.value} A/m must be strictly positive (> 0).`,
            remediation: 'Provide saturation magnetization Msat in SI [A/m] (e.g., 800e3 for Permalloy).',
        });
    }
    if (hasAex && extracted.Aex!.value <= 0) {
        diagnostics.push({
            code: 'MX3_INVALID_MATERIAL_PARAMETER',
            severity: 'error',
            line: extracted.Aex!.line,
            message: `Aex = ${extracted.Aex!.value} J/m must be strictly positive (> 0).`,
            remediation:
                'Provide positive ferromagnetic exchange stiffness Aex in SI [J/m] (e.g., 13e-12).',
        });
    }
    if (
        extracted.Ku1 !== undefined &&
        extracted.Ku1.value !== 0 &&
        extracted.anisU !== undefined &&
        Math.hypot(
            extracted.anisU.value[0],
            extracted.anisU.value[1],
            extracted.anisU.value[2],
        ) === 0
    ) {
        diagnostics.push({
            code: 'MX3_INVALID_MATERIAL_PARAMETER',
            severity: 'error',
            line: extracted.anisU.line,
            message: `AnisU = vector(0, 0, 0) has zero magnitude while Ku1 = ${extracted.Ku1.value} J/m^3 != 0 (disables uniaxial anisotropy torque in MuMax3).`,
            remediation:
                'Specify a non-zero unit easy-axis direction vector, e.g., AnisU = vector(0, 0, 1).',
        });
    }
    if (extracted.GammaLL !== undefined && extracted.GammaLL.value <= 0) {
        diagnostics.push({
            code: 'MX3_INVALID_MATERIAL_PARAMETER',
            severity: 'error',
            line: extracted.GammaLL.line,
            message: `GammaLL = ${extracted.GammaLL.value} rad/(s*T) must be strictly positive (> 0).`,
            remediation:
                'Provide positive electron gyromagnetic ratio GammaLL in SI [rad/(s*T)] (MuMax3 default is 1.7595e11).',
        });
    }

    if (!hasMsat || !hasAex) {
        const missing: string[] = [];
        if (!hasMsat) missing.push('Msat');
        if (!hasAex) missing.push('Aex');
        diagnostics.push({
            code: 'MX3_MISSING_REQUIRED_PARAMETERS',
            severity: 'info',
            line: null,
            message: `Core static length scales skipped because ${missing.join(' and ')} ${missing.length === 1 ? 'was' : 'were'} not set at top level.`,
            remediation: 'Define top-level Msat [A/m] and Aex [J/m] to enable exchange/domain-wall mesh checks.',
        });
    } else if (extracted.Msat!.value > 0 && extracted.Aex!.value > 0) {
        let ku1Val: number;
        if (extracted.Ku1 !== undefined) {
            ku1Val = extracted.Ku1.value;
            if (ku1Val !== 0) {
                if (extracted.anisU === undefined) {
                    assumedDefaults.push(
                        'AnisU = vector(0, 0, 1) assumed for perpendicular core scales (set AnisU explicitly in MuMax3)',
                    );
                } else {
                    const [ux, uy, uz] = extracted.anisU.value;
                    const uMax = Math.max(Math.abs(ux), Math.abs(uy), Math.abs(uz));
                    if (uMax > 0) {
                        const uNormScaled = Math.hypot(ux / uMax, uy / uMax, uz / uMax);
                        if (uNormScaled > 0 && Math.abs(uz) / uMax / uNormScaled < 1 - 1e-6) {
                            assumedDefaults.push(
                                'CoreStaticOutput models perpendicular easy-axis (AnisU || z); explicit non-z AnisU detected',
                            );
                        }
                    }
                }
            }
        } else {
            ku1Val = 0;
            assumedDefaults.push('Ku1 = 0 J/m^3 (MuMax3 default)');
        }
        if (extracted.Kc1 !== undefined && extracted.Kc1.value !== 0) {
            assumedDefaults.push(
                'Kc1 != 0 detected in script; CoreStaticOutput models uniaxial Ku1 only (cubic Kc1 excluded)',
            );
        }

        let dIndVal: number;
        if (extracted.Dind !== undefined) {
            dIndVal = extracted.Dind.value;
        } else {
            dIndVal = 0;
            assumedDefaults.push('Dind = 0 J/m^2 (MuMax3 default)');
        }

        let dBulkVal: number;
        if (extracted.Dbulk !== undefined) {
            dBulkVal = extracted.Dbulk.value;
        } else {
            dBulkVal = 0;
            assumedDefaults.push('Dbulk = 0 J/m^2 (MuMax3 default)');
        }

        let alphaForStatics: number;
        if (extracted.alpha !== undefined) {
            alphaForStatics = extracted.alpha.value >= 0 ? extracted.alpha.value : 0;
        } else {
            alphaForStatics = 0;
            assumedDefaults.push('alpha = 0 (MuMax3 default)');
        }

        if (extracted.EnableDemag !== undefined && !extracted.EnableDemag.value) {
            assumedDefaults.push(
                'EnableDemag = false detected in script, while CoreStaticOutput includes shape demagnetization K_d',
            );
        }

        const requestedDemagMode = options?.demagMode ?? 'thin-film';
        const hasFullBox = extracted.grid !== undefined && extracted.cellSize !== undefined;
        let activeDemagMode: DemagMode = requestedDemagMode;
        if (requestedDemagMode === 'aharoni-prism' && !hasFullBox) {
            activeDemagMode = 'thin-film';
            assumedDefaults.push(
                'demagMode = thin-film fallback (SetGridsize and SetCellsize required for aharoni-prism)',
            );
        }

        let pbcX = 0;
        let pbcY = 0;
        let pbcZ = 0;
        if (hasFullBox) {
            if (extracted.pbc !== undefined) {
                pbcX = extracted.pbc.rx;
                pbcY = extracted.pbc.ry;
                pbcZ = extracted.pbc.rz;
            } else {
                assumedDefaults.push('SetPBC(0, 0, 0) (MuMax3 open boundary default)');
            }
        }

        const coreInput: CoreStaticInput = {
            M_s: extracted.Msat!.value,
            A_ex: extracted.Aex!.value,
            K_u1: ku1Val,
            D_ind: dIndVal,
            D_bulk: dBulkVal,
            alpha: alphaForStatics,
            demagMode: activeDemagMode,
        };

        if (hasFullBox) {
            const { Nx, Ny, Nz } = extracted.grid!;
            const { dx, dy, dz } = extracted.cellSize!;
            const Lz = normalizeZero(Nz * dz);
            if (isPositiveFinite(Lz)) {
                coreInput.t = Lz;
            }
            if (activeDemagMode === 'aharoni-prism') {
                // Match Stage 1 codegen.ts & MuMax3 engine/demag.go: SetPBC(rx, ry, rz) integrates
                // the magnetostatic demag tensor across (2*rx + 1) x (2*ry + 1) x (2*rz + 1) images.
                const px = 2 * pbcX + 1;
                const py = 2 * pbcY + 1;
                const pz = 2 * pbcZ + 1;
                const lxEff = normalizeZero(px * Nx * dx);
                const lyEff = normalizeZero(py * Ny * dy);
                const lzEff = normalizeZero(pz * Nz * dz);
                if (isPositiveFinite(lxEff) && isPositiveFinite(lyEff) && isPositiveFinite(lzEff)) {
                    coreInput.dimensions = { Lx: lxEff, Ly: lyEff, Lz: lzEff };
                } else {
                    const maxP = Math.max(px, py, pz);
                    const maxN = Math.max(Nx, Ny, Nz);
                    const maxD = Math.max(dx, dy, dz);
                    coreInput.dimensions = {
                        Lx: Math.max(Number.MIN_VALUE, (px / maxP) * (Nx / maxN) * (dx / maxD)),
                        Ly: Math.max(Number.MIN_VALUE, (py / maxP) * (Ny / maxN) * (dy / maxD)),
                        Lz: Math.max(Number.MIN_VALUE, (pz / maxP) * (Nz / maxN) * (dz / maxD)),
                    };
                }
            }
        }

        statics = computeCoreStatics(coreInput);

        if (!statics.valid) {
            const staticsReason =
                statics.K_d.reason ??
                statics.l_ex.reason ??
                statics.B_sw.reason ??
                'Core static material parameters overflowed or underflowed IEEE-754 double precision.';
            diagnostics.push({
                code: 'MX3_INVALID_MATERIAL_PARAMETER',
                severity: 'error',
                line: extracted.Msat!.line,
                message: `Unable to evaluate core static parameters: ${staticsReason}`,
                remediation:
                    'Verify that Msat [A/m], Aex [J/m], Ku1 [J/m^3], and DMI [J/m^2] use physical SI magnitudes within IEEE-754 float64 range.',
            });
        } else if (hasFullBox) {
            mesh = computeMeshDiagnostics({
                Nx: extracted.grid!.Nx,
                Ny: extracted.grid!.Ny,
                Nz: extracted.grid!.Nz,
                dx: extracted.cellSize!.dx,
                dy: extracted.cellSize!.dy,
                dz: extracted.cellSize!.dz,
                PBC_x: pbcX,
                PBC_y: pbcY,
                PBC_z: pbcZ,
                statics,
            });

            if (!mesh.valid) {
                const meshReason =
                    mesh.warnings[0] ??
                    mesh.boxSize.Lx.reason ??
                    'Mesh dimensions or cell volume overflowed or underflowed IEEE-754 double precision.';
                diagnostics.push({
                    code: 'MX3_CELL_RESOLUTION_FAIL',
                    severity: 'error',
                    line: extracted.cellSize!.line,
                    message: `Invalid mesh geometry or discretization scale: ${meshReason}`,
                    remediation:
                        'Choose physical SI cell dimensions (e.g., 0.5e-9..10e-9 m) and safe grid counts so box dimensions and cell volumes remain finite.',
                });
            } else {
                const cellLine = extracted.cellSize!.line;
                const gridLine = extracted.grid!.line;
                const ratio = mesh.cellResolutionRatio.value ?? 0;
                const lMinNm = ((mesh.l_min.value ?? 0) * 1e9).toFixed(3);
                const scaleName = mesh.controllingScale ?? 'l_min';

                if (mesh.resolutionGrade === 'fail') {
                    diagnostics.push({
                        code: 'MX3_CELL_RESOLUTION_FAIL',
                        severity: 'error',
                        line: cellLine,
                        message: `Insufficient cell resolution: max(dx,dy,dz)/${scaleName} = ${ratio.toFixed(3)} > 0.75 (${scaleName} = ${lMinNm} nm), risking artificial finite-difference lattice pinning.`,
                        remediation:
                            'Reduce cell dimensions below 0.5 * l_min (see Guided Mesh Advisor for box-preserving 7-smooth grid counts).',
                    });
                } else if (mesh.resolutionGrade === 'warn') {
                    diagnostics.push({
                        code: 'MX3_CELL_RESOLUTION_WARN',
                        severity: 'warning',
                        line: cellLine,
                        message: `Marginal cell resolution: max(dx,dy,dz)/${scaleName} = ${ratio.toFixed(3)} lies in [0.50, 0.75] (${scaleName} = ${lMinNm} nm).`,
                        remediation:
                            'Refine cell size to <= 0.45 * l_min for quantitative domain-wall and skyrmion accuracy.',
                    });
                }

                const cpdwLow =
                    mesh.cells_per_DW.status === 'ok' &&
                    mesh.cells_per_DW.value !== null &&
                    mesh.cells_per_DW.value < 4;
                const dthetaHigh =
                    mesh.dtheta_max_deg.status === 'ok' &&
                    mesh.dtheta_max_deg.value !== null &&
                    mesh.dtheta_max_deg.value > 20;
                if (cpdwLow || dthetaHigh) {
                    const details: string[] = [];
                    if (cpdwLow && mesh.cells_per_DW.value !== null) {
                        details.push(`cells_per_DW = ${mesh.cells_per_DW.value.toFixed(2)} < 4`);
                    }
                    if (dthetaHigh && mesh.dtheta_max_deg.value !== null) {
                        details.push(`dtheta_max = ${mesh.dtheta_max_deg.value.toFixed(1)} deg > 20 deg`);
                    }
                    diagnostics.push({
                        code: 'MX3_UNDERSAMPLED_DOMAIN_WALL',
                        severity: 'warning',
                        line: cellLine,
                        message: `Undersampled domain-wall profile (${details.join('; ')}).`,
                        remediation:
                            'Refine lateral cell dimensions (dx, dy) so at least 6 cells span delta_DW and neighbor spin angle stays <= 15 deg.',
                    });
                }

                if (
                    mesh.cellAspectRatio.status === 'ok' &&
                    mesh.cellAspectRatio.value !== null &&
                    mesh.cellAspectRatio.value > 4
                ) {
                    diagnostics.push({
                        code: 'MX3_HIGH_CELL_ASPECT_RATIO',
                        severity: 'warning',
                        line: cellLine,
                        message: `High cell aspect ratio: max/min cell size = ${mesh.cellAspectRatio.value.toFixed(2)} > 4, which can degrade demag tensor integration accuracy.`,
                        remediation:
                            'Keep max(dx, dy, dz) / min(dx, dy, dz) <= 4 where VRAM permits.',
                    });
                }

                if (!mesh.cufft.allSmooth) {
                    const nonSmoothParts: string[] = [];
                    for (const [label, chk] of [
                        ['Nx', mesh.cufft.Nx],
                        ['Ny', mesh.cufft.Ny],
                        ['Nz', mesh.cufft.Nz],
                    ] as const) {
                        if (chk !== null && !chk.isSmooth) {
                            nonSmoothParts.push(
                                `${label} = ${chk.n} (nearest 7-smooth: ${chk.lower} or ${chk.upper})`,
                            );
                        }
                    }
                    diagnostics.push({
                        code: 'MX3_NON_SEVEN_SMOOTH_GRID',
                        severity: 'warning',
                        line: gridLine,
                        message: `Grid count(s) contain prime factors > 7, triggering slow cuFFT fallback in MuMax3: ${nonSmoothParts.join('; ')}.`,
                        remediation:
                            'Use 7-smooth grid dimensions (prime factors strictly in {2, 3, 5, 7}) while adjusting cell size to preserve box dimensions.',
                    });
                }

                for (const sw of mesh.spiralWinding) {
                    const nWindZero = sw.N_wind.status === 'ok' && sw.N_wind.value === 0;
                    const mismatchHigh =
                        sw.relativePitchMismatch.status === 'ok' &&
                        sw.relativePitchMismatch.value !== null &&
                        Math.abs(sw.relativePitchMismatch.value) > 0.05;
                    if (nWindZero || mismatchHigh) {
                        diagnostics.push({
                            code: 'MX3_PBC_SPIRAL_MISMATCH',
                            severity: 'warning',
                            line: extracted.pbc?.line ?? gridLine,
                            message: nWindZero
                                ? `Periodic box length along ${sw.axis} (${(sw.boxLength * 1e9).toFixed(2)} nm) is smaller than half the helical pitch L_D.`
                                : `Periodic box along ${sw.axis} forces a ${((sw.relativePitchMismatch.value ?? 0) * 100).toFixed(1)}% spiral pitch mismatch relative to intrinsic L_D.`,
                            remediation:
                                'Choose lateral box dimensions close to an integer multiple of L_D = 4*pi*Aex/|D| under periodic boundary conditions.',
                        });
                    }
                }

                guidedMeshAdvisor = computeGuidedMeshAdvisor({
                    Nx: extracted.grid!.Nx,
                    Ny: extracted.grid!.Ny,
                    Nz: extracted.grid!.Nz,
                    dx: extracted.cellSize!.dx,
                    dy: extracted.cellSize!.dy,
                    dz: extracted.cellSize!.dz,
                    PBC_x: pbcX,
                    PBC_y: pbcY,
                    PBC_z: pbcZ,
                    statics,
                    baselineMesh: mesh,
                });
            }
        }
    }

    // Fallback standalone checks when `SetGridsize` or `SetCellsize` was provided without valid full mesh diagnostics
    if (mesh === null || !mesh.valid) {
        if (extracted.grid !== undefined) {
            const { Nx, Ny, Nz, line } = extracted.grid;
            const sx = checkSevenSmooth(Nx);
            const sy = checkSevenSmooth(Ny);
            const sz = checkSevenSmooth(Nz);
            const badParts: string[] = [];
            if (sx !== null && !sx.isSmooth) {
                badParts.push(`Nx = ${Nx} (nearest 7-smooth: ${sx.lower} or ${sx.upper})`);
            }
            if (sy !== null && !sy.isSmooth) {
                badParts.push(`Ny = ${Ny} (nearest 7-smooth: ${sy.lower} or ${sy.upper})`);
            }
            if (sz !== null && !sz.isSmooth) {
                badParts.push(`Nz = ${Nz} (nearest 7-smooth: ${sz.lower} or ${sz.upper})`);
            }
            if (badParts.length > 0) {
                diagnostics.push({
                    code: 'MX3_NON_SEVEN_SMOOTH_GRID',
                    severity: 'warning',
                    line,
                    message: `Grid count(s) contain prime factors > 7, triggering slow cuFFT fallback in MuMax3: ${badParts.join('; ')}.`,
                    remediation:
                        'Choose 7-smooth grid dimensions (prime factors strictly in {2, 3, 5, 7}).',
                });
            }
        }
        if (extracted.cellSize !== undefined) {
            const { dx, dy, dz, line } = extracted.cellSize;
            const aspect = Math.max(dx, dy, dz) / Math.min(dx, dy, dz);
            if (Number.isFinite(aspect) && aspect > 4) {
                diagnostics.push({
                    code: 'MX3_HIGH_CELL_ASPECT_RATIO',
                    severity: 'warning',
                    line,
                    message: `High cell aspect ratio: max/min cell size = ${aspect.toFixed(2)} > 4, which can degrade demag tensor integration accuracy.`,
                    remediation: 'Keep max(dx, dy, dz) / min(dx, dy, dz) <= 4 where VRAM permits.',
                });
            }
        }
    }

    let errorCount = 0;
    let warningCount = 0;
    let infoCount = 0;
    for (const d of diagnostics) {
        if (d.severity === 'error') errorCount++;
        else if (d.severity === 'warning') warningCount++;
        else infoCount++;
    }

    return {
        parseResult,
        assumedDefaults,
        statics,
        mesh,
        spintronicsConflict,
        diagnostics,
        counts: {
            error: errorCount,
            warning: warningCount,
            info: infoCount,
        },
        guidedMeshAdvisor,
    };
}

/**
 * Convenience entry point accepting a raw `.mx3` script string and returning the
 * complete parse, physics diagnostics, and Guided Mesh Advisor report.
 */
export function analyzeMx3Script(
    script: string,
    options?: Mx3DiagnosticsOptions,
): Mx3DiagnosticsReport {
    return analyzeMx3Diagnostics(script, options);
}
