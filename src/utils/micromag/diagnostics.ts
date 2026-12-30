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
    messageZh: string;
    remediationZh: string;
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
    assumedDefaultsZh: string[];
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

function countSigDigits12(x: number): number {
    const abs = Math.abs(normalizeZero(x));
    if (abs === 0 || !Number.isFinite(abs)) {
        return 1;
    }
    const expStr = Number(abs.toPrecision(12)).toExponential();
    const mantissa = (expStr.split('e')[0] ?? '').replace('.', '');
    return mantissa.replace(/0+$/, '').length || 1;
}

/**
 * Formats a finite-difference cell step [m] for MuMax3 `SetCellsize` / `SetMesh` without
 * noisy 17-digit float64 mantissas exceeding MuMax3 CUDA/HIP `float32` grid storage:
 * - Short exact decimals (<= 6 significant digits, e.g. `2e-9`, `1.5625e-9`) emit verbatim.
 * - Non-terminating box ratios `L / N` where `L = N * d` is a clean <= 6-sig-fig length emit
 *   an exact arithmetic ratio (e.g. `625e-9 / 480`) evaluated natively by MuMax3 and `parseMx3Script`.
 * - Arbitrary non-terminating steps fall back to a clean float32-safe 6-sig-fig literal.
 */
export function formatMx3CellStep(stepM: number, axisCells?: number): string {
    const clean = normalizeZero(stepM);
    if (clean === 0) {
        return '0';
    }
    if (countSigDigits12(clean) <= 6) {
        return Number(clean.toPrecision(6)).toString();
    }
    if (axisCells !== undefined && Number.isSafeInteger(axisCells) && axisCells > 1) {
        const boxLen = normalizeZero(clean * axisCells);
        if (isPositiveFinite(boxLen) && countSigDigits12(boxLen) <= 6) {
            const boxNm = Number((boxLen * 1e9).toPrecision(6));
            if (boxNm >= 0.01 && boxNm < 1e6 && countSigDigits12(boxNm) <= 6) {
                return `${boxNm.toString()}e-9 / ${axisCells}`;
            }
            return `${Number(boxLen.toPrecision(6)).toString()} / ${axisCells}`;
        }
    }
    return Number(clean.toPrecision(6)).toString();
}

function isCoreStaticOutput(x: CoreStaticOutput | CoreStaticInput): x is CoreStaticOutput {
    return typeof (x as CoreStaticOutput).valid === 'boolean' && 'l_ex' in x;
}

/**
 * Translates any `Mx3SkippedStatement` parser detail into natural Chinese with zero
 * raw English fallback dumps when rendering in `zh` / `zh-CN`.
 */
function translateSkippedStatementZh(item: Mx3ParseResult['skipped'][number]): string {
    const d = item.detail;
    const quoted = [...d.matchAll(/'([^']*)'/g)].map((m) => m[1] ?? '');
    const q0 = quoted[0] ?? '';
    const q1 = quoted[1] ?? '';

    if (item.kind === 'control-flow') {
        if (item.reason === 'control-flow-for') {
            return '静态解析器已跳过 for 循环控制流及其内部语句块。';
        }
        if (item.reason === 'control-flow-if') {
            return '静态解析器已跳过 if/else 条件分支块（不猜测动态执行分支）。';
        }
        return '静态解析器已跳过局部花括号作用域或控制流块。';
    }

    if (item.reason === 'unresolved-identifier') {
        if (q0 && q1) {
            return `无法求值 '${q0}'：存在未定义的标识符 '${q1}'`;
        }
        if (q0) {
            return `存在未定义的标识符 '${q0}'`;
        }
        return '静态表达式中存在未定义的变量或标识符';
    }

    if (item.reason === 'division-by-zero') {
        return q0
            ? `求值 '${q0}' 时发生除以零错误`
            : '静态算术表达式中发生除以零错误';
    }

    if (item.reason === 'arithmetic-overflow') {
        return q0
            ? `求值 '${q0}' 时数值超出 IEEE-754 双精度浮点数范围`
            : '算术运算超出 IEEE-754 双精度浮点数范围';
    }

    if (item.reason === 'type-mismatch') {
        if (d.includes('3D vector')) {
            return `参数 '${q0 || 'vector'}' 需要三维矢量 vector(x, y, z)`;
        }
        if (d.includes('boolean')) {
            return `参数 '${q0 || 'bool'}' 需要布尔值 (true 或 false)`;
        }
        if (d.includes('FixedLayerPosition')) {
            return 'FixedLayerPosition 需要取值为 FIXEDLAYER_TOP 或 FIXEDLAYER_BOTTOM';
        }
        return q0 ? `参数或变量 '${q0}' 的赋值类型不匹配` : '静态表达式赋值类型不匹配';
    }

    if (item.reason === 'invalid-argument') {
        if (d.includes('vector(x, y, z)')) {
            return 'vector(x, y, z) 构造器必须传入恰好 3 个标量分量参数';
        }
        if (d.includes('SetMesh')) {
            if (d.includes('positive integers')) {
                return 'SetMesh 网格数 (Nx, Ny, Nz) 必须为大于等于 1 的正整数';
            }
            if (d.includes('strictly positive')) {
                return 'SetMesh 网格步长 (dx, dy, dz) 必须严格大于 0';
            }
            if (d.includes('non-negative integers')) {
                return 'SetMesh 周期边界重复数 (Rx, Ry, Rz) 必须为非负整数';
            }
            return 'SetMesh(Nx, Ny, Nz, dx, dy, dz, Rx, Ry, Rz) 必须传入恰好 9 个参数';
        }
        if (d.includes('SetGridsize')) {
            return d.includes('positive integer')
                ? 'SetGridsize(Nx, Ny, Nz) 各轴网格数必须为大于等于 1 的正整数'
                : 'SetGridsize(Nx, Ny, Nz) 必须传入恰好 3 个参数';
        }
        if (d.includes('SetCellsize')) {
            return d.includes('strictly positive')
                ? 'SetCellsize(dx, dy, dz) 各轴步长必须为严格大于 0 的正数'
                : 'SetCellsize(dx, dy, dz) 必须传入恰好 3 个参数';
        }
        if (d.includes('SetPBC')) {
            return 'SetPBC(rx, ry, rz) 必须传入 3 个非负整数周期重复次数';
        }
        if (d.includes('SetSolver')) {
            return 'SetSolver(id) 必须传入 1 个整数积分器编号 (-1 或 1..6)';
        }
        if (d.includes('ThermSeed')) {
            return 'ThermSeed(seed) 必须传入 1 个整数随机数种子';
        }
        if (d.includes('DefRegion')) {
            return 'DefRegion(regionId, shape) 必须传入恰好 2 个参数';
        }
        if (d.includes('.SetRegion')) {
            return '.SetRegion(regionId, value) 必须传入恰好 2 个参数';
        }
        return '函数调用参数个数或数值定义域不合法';
    }

    if (d.includes('Unterminated multi-line block comment')) {
        return '存在未闭合的多行块注释（缺少 */）';
    }
    if (d.includes('Malformed for-loop') || d.includes('unterminated for-loop')) {
        return 'for 循环头部语法错误或缺少花括号闭合';
    }
    if (d.includes('else block') || d.includes('else keyword')) {
        return '出现孤立的 else 语句，缺少前置匹配的 if 代码块';
    }
    if (d.includes('if/else block')) {
        return 'if/else 条件语句语法错误或代码块未闭合';
    }
    if (d.includes('Unterminated brace block') || d.includes('unterminated block')) {
        return '花括号代码块未正确闭合（缺少 }）';
    }
    if (d.includes('Unmatched closing brace')) {
        return '顶层出现多余的未匹配右花括号 }';
    }
    if (d.includes('Unclosed parenthesis or bracket')) {
        return '顶层语句存在未闭合的圆括号或方括号';
    }
    if (d.includes('Unrecognized character or unterminated string')) {
        return '包含无法识别的字符或未闭合的字符串字面量';
    }
    if (d.includes('Cannot shadow built-in') || d.includes('Cannot mutate built-in')) {
        return `不允许覆盖或修改 MuMax3 内置常量 '${q0}'`;
    }
    if (d.includes('Malformed numeric literal')) {
        return `数值字面量格式错误 '${q0}'`;
    }
    if (d.includes('Missing right-hand side')) {
        return '赋值语句缺少右侧表达式';
    }
    if (d.includes('Missing closing parenthesis')) {
        return '算术表达式缺少右圆括号 )';
    }

    return q0
        ? `静态语法或表达式解析失败（涉及 '${q0}'）`
        : '存在静态解析器无法识别或语法不完整的顶层语句';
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
    const setCellsizeLine = `SetCellsize(${formatMx3CellStep(dxRec, nxRec)}, ${formatMx3CellStep(dyRec, nyRec)}, ${formatMx3CellStep(dzRec, nzRec)})`;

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
    const assumedDefaultsZh: string[] = [];
    const diagnostics: Mx3DiagnosticItem[] = [];

    // 1. Surface parser evaluation/syntax errors and skipped control flow transparently
    for (const item of parseResult.skipped) {
        if (item.kind === 'evaluation-error' || item.kind === 'syntax-error') {
            const detailZh = translateSkippedStatementZh(item);
            diagnostics.push({
                code: 'MX3_PARSE_ERROR',
                severity: 'warning',
                line: item.line,
                message: `Line ${item.line}: ${item.detail} (${item.statement})`,
                remediation:
                    'Define all referenced constants as top-level scalar literals/expressions and fix syntax or division-by-zero errors.',
                messageZh: `第 ${item.line} 行：${detailZh} (${item.statement})`,
                remediationZh:
                    '请将引用的自定义常量声明为顶层标量字面量或表达式，并修正语法、括号闭合或除以零错误。',
            });
        } else if (item.kind === 'control-flow') {
            const detailZh = translateSkippedStatementZh(item);
            diagnostics.push({
                code: 'MX3_SKIPPED_CONTROL_FLOW',
                severity: 'info',
                line: item.line,
                message: `Line ${item.line}: ${item.detail}`,
                remediation:
                    'Static analysis evaluates top-level initial setup without executing dynamic loops or conditional branches.',
                messageZh: `第 ${item.line} 行：${detailZh}`,
                remediationZh:
                    '静态物理审计仅评估顶层初始参数设定，不动态执行循环或条件分支。',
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
                messageZh: `DefRegion(${reg.regionId}, ...) 超出 MuMax3 单字节 uint8 区域索引上限 [0, 255]（最多支持 256 个区域）。`,
                remediationZh: '请将区域索引 ID 严格限制在 0 至 255 的整数范围内。',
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
                messageZh: `${sreg.parameter}.SetRegion(${sreg.regionId}, ...) 超出 MuMax3 单字节 uint8 区域索引范围 [0, 255]。`,
                remediationZh: '请将区域索引 ID 严格限制在 0 至 255 的整数范围内。',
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
            messageZh: `检测到 ${validRegionOverrideCount} 处分区域 .SetRegion 局部参数覆盖；当前特征物理尺度基于全局基准参数计算。`,
            remediationZh:
                '请同时针对最高 Msat、最强各向异性或最大 DMI 的局部区域核验网格步长分辨率。',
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
                messageZh: `非物理的 Gilbert 阻尼系数 alpha = ${aVal} <= 0（${aVal < 0 ? '负阻尼会向系统注入能量并导致数值发散崩溃' : '零阻尼在时间演化中无能量耗散'}）。`,
                remediationZh:
                    '请设置正值无量纲阻尼系数（铁磁体通常取 0.001 <= alpha <= 0.5；注：relax() 内部会自动忽略 alpha）。',
            });
        } else if (aVal > 1) {
            diagnostics.push({
                code: 'MX3_UNPHYSICAL_ALPHA',
                severity: 'warning',
                line: extracted.alpha.line,
                message: `Unusually large Gilbert damping alpha = ${aVal} > 1 (overdamped regime or unit/parameter mix-up).`,
                remediation:
                    'Verify that alpha is the dimensionless Gilbert damping parameter (typically 0.001..0.5 in ferromagnets).',
                messageZh: `Gilbert 阻尼系数 alpha = ${aVal} > 1 异常偏大（处于过阻尼区，或存在参数误填）。`,
                remediationZh:
                    '请核实 alpha 是否为无量纲 Gilbert 阻尼系数（常见铁磁材料一般为 0.001 至 0.5）。',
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
            messageZh: `同时设置了非零界面 Dind = ${extracted.Dind.value} J/m² 与体相 Dbulk = ${extracted.Dbulk.value} J/m²：MuMax3 内置交换核禁止同时激活两种内置 DMI。`,
            remediationZh:
                '请将 Dind 或 Dbulk 其中之一设为 0，或通过 AddFieldTerm 自定义有效场引入第二类手性相互作用。',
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
                messageZh:
                    '|B_ext| 超出 IEEE-754 双精度浮点数上限。MuMax3 要求外磁场 B_ext 使用国际单位特斯拉 [T]。',
                remediationZh:
                    '请以特斯拉 [T] 为单位输入外磁场（1 mT = 1e-3 T，1 Oe = 1e-4 T）。',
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
                messageZh: `|B_ext| = ${bMag.toPrecision(6)} T > 50 T 异常偏高。MuMax3 要求 B_ext 使用特斯拉 [T]，该数值通常源于误将 mT 或 Oe/Gauss 直接当作 T 输入。`,
                remediationZh: `若原单位为 mT 请乘以 1e-3（如 ${bMag.toPrecision(6)} mT 写为 ${mTExample}），若为 Oe/Gauss 请乘以 1e-4（写为 ${oeExample}）。`,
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
                messageZh: `热浴温度 Temp = ${tempVal} K 为负值，违背热力学物理定义。`,
                remediationZh: '请将温度 Temp 设为大于等于 0 K 的开尔文温度。',
            });
        } else if (tempVal > 0) {
            const sId = extracted.SetSolver?.value;
            // Upstream `engine/backwardeuler.go:34-36` sets `Dt_si = FixDt` unconditionally and aborts on `FixDt == 0` (`AssertMsg(dt > 0, ...)`).
            // All explicit Runge-Kutta steppers (`1..6`, incl. `rk4.go:19-77`) adapt `Dt_si` from `1e-15` (`engine/run.go:20`) when `FixDt == 0`.
            const solverAbortsWithoutFixDt = sId === -1;

            if (extracted.FixDt !== undefined && extracted.FixDt.value < 0) {
                diagnostics.push({
                    code: 'MX3_THERMAL_MISSING_FIXDT',
                    severity: 'error',
                    line: extracted.FixDt.line,
                    message: `Temp = ${tempVal} K enabled with negative FixDt = ${extracted.FixDt.value} s < 0 (crashes MuMax3 engine assertion dt > 0).`,
                    remediation:
                        'Specify a positive fixed timestep FixDt > 0 [s] (e.g., FixDt = 1e-14 with SetSolver(2)), or set FixDt = 0 with SetSolver(6) (RK56 Fehlberg, Leliaert et al. 2017) for adaptive thermal stepping.',
                    messageZh: `有限温度 Temp = ${tempVal} K 下设置了负值时间步长 FixDt = ${extracted.FixDt.value} s < 0（将触发 MuMax3 底层 dt > 0 断言崩溃）。`,
                    remediationZh:
                        '请设置正值固定时间步长 FixDt > 0 [s]（例如 FixDt = 1e-14 搭配 SetSolver(2)），或设为 FixDt = 0 搭配 SetSolver(6)（Leliaert 等 2017 推荐的自适应 RK56 求解器）。',
                });
            } else if (
                (extracted.FixDt === undefined || extracted.FixDt.value === 0) &&
                sId !== 6
            ) {
                diagnostics.push({
                    code: 'MX3_THERMAL_MISSING_FIXDT',
                    severity: solverAbortsWithoutFixDt ? 'error' : 'warning',
                    line: extracted.FixDt?.line ?? extracted.Temp.line,
                    message: solverAbortsWithoutFixDt
                        ? `Temp = ${tempVal} K enabled with SetSolver(-1) (BackwardEuler) and without FixDt > 0: engine/backwardeuler.go:34-36 sets Dt_si = FixDt and aborts fatally on FixDt == 0.`
                        : `Temp = ${tempVal} K enabled without FixDt > 0: upstream MuMax3 permits adaptive thermal stepping via per-step noise caching and sqrt(dt_old / dt_new) rejection rescaling (engine/temperature.go:80-89, Leliaert et al. 2017), though FixDt > 0 with SetSolver(2) Heun remains the classic fixed-step Langevin benchmark free of step-rejection bias.`,
                    remediation: solverAbortsWithoutFixDt
                        ? 'Specify an explicit positive FixDt > 0 [s] (and prefer SetSolver(2) Heun for calibrated stochastic thermal noise).'
                        : 'For classic fixed-step Stratonovich benchmarks, set explicit FixDt > 0 (e.g., 1e-14 s) with SetSolver(2); if using adaptive thermal stepping, prefer SetSolver(6) (RK56 Fehlberg) and bound MaxDt / MaxErr.',
                    messageZh: solverAbortsWithoutFixDt
                        ? `有限温度 Temp = ${tempVal} K 下使用了 SetSolver(-1)（BackwardEuler）且未指定 FixDt > 0：engine/backwardeuler.go:34-36 强制令 Dt_si = FixDt，在 FixDt == 0 时将触发断言直接崩溃退出。`
                        : `已启用有限温度 Temp = ${tempVal} K 但未指定固定步长 FixDt > 0：MuMax3 原生支持通过单步热噪声缓存与拒绝步长 sqrt(dt_old / dt_new) 重标度实现自适应热动力学（engine/temperature.go:80-89，Leliaert 等 2017），但经典随机 Langevin 基准仍推荐显式设置 FixDt > 0 并配合 SetSolver(2)（Heun）以彻底消除拒绝步偏置。`,
                    remediationZh: solverAbortsWithoutFixDt
                        ? '请显式设置正值固定步长 FixDt > 0 [s]（并建议改用 SetSolver(2) Heun 随机积分器以保证热平衡涨落标度）。'
                        : '经典固定步长热模拟请设置 FixDt > 0（如 1e-14 s）并搭配 SetSolver(2)；若采用自适应步长热模拟，建议选用 SetSolver(6)（RK56 Fehlberg）并合理限制 MaxDt 与 MaxErr。',
                });
            }

            if (extracted.SetSolver === undefined) {
                diagnostics.push({
                    code: 'MX3_THERMAL_INCOMPATIBLE_SOLVER',
                    severity: 'warning',
                    line: extracted.Temp.line,
                    message: `Temp = ${tempVal} K enabled without SetSolver(...): MuMax3 defaults to adaptive Dormand-Prince RK45 (solver 5, FSAL disabled at Temp != 0 in engine/rk45dp.go:34-36), whereas Leliaert et al. (2017) recommend SetSolver(6) (6-stage Fehlberg RK56) for adaptive thermal runs or SetSolver(2) (Heun) with FixDt > 0 for fixed-step benchmarks.`,
                    remediation:
                        'Add SetSolver(2) alongside FixDt > 0 for classic fixed-step Heun Langevin dynamics, or SetSolver(6) for Leliaert et al. (2017) adaptive thermal stepping.',
                    messageZh: `已启用有限温度 Temp = ${tempVal} K 但未显式调用 SetSolver(...)：MuMax3 默认采用自适应 RK45（编号 5，Temp != 0 时自动关闭 FSAL，见 engine/rk45dp.go:34-36）；自适应热模拟更推荐 Leliaert 等 (2017) 验证的 SetSolver(6)（六级 Fehlberg RK56），经典固定步长基准则推荐 SetSolver(2)（Heun）配合 FixDt > 0。`,
                    remediationZh:
                        '经典固定步长随机动力学请添加 SetSolver(2) 并配合 FixDt > 0；自适应步长热动力学请显式指定 SetSolver(6)。',
                });
            } else if (sId !== 2) {
                const isValidId =
                    Number.isSafeInteger(sId) && (sId === -1 || (sId! >= 1 && sId! <= 6));
                if (!isValidId) {
                    diagnostics.push({
                        code: 'MX3_THERMAL_INCOMPATIBLE_SOLVER',
                        severity: 'error',
                        line: extracted.SetSolver.line,
                        message: `Temp = ${tempVal} K enabled with invalid SetSolver(${sId}) outside MuMax3's {-1, 1..6} solver table (fatal in engine/run.go:76).`,
                        remediation:
                            'Use SetSolver(2) (Heun) with FixDt > 0 for fixed-step thermal runs, or SetSolver(6) (RK56 Fehlberg) for adaptive thermal runs.',
                        messageZh: `有限温度 Temp = ${tempVal} K 下指定了超出 MuMax3 {-1, 1..6} 范围的无效求解器编号 SetSolver(${sId})（将在 engine/run.go:76 触发致命错误）。`,
                        remediationZh:
                            '固定步长有限温度模拟请使用 SetSolver(2)（Heun）配合 FixDt > 0；自适应步长热模拟请使用 SetSolver(6)（RK56 Fehlberg）。',
                    });
                } else if (sId === 1) {
                    diagnostics.push({
                        code: 'MX3_THERMAL_INCOMPATIBLE_SOLVER',
                        severity: 'error',
                        line: extracted.SetSolver.line,
                        message: `Temp = ${tempVal} K enabled with SetSolver(1) (1st-order Euler, engine/euler.go:16-28): Euler integration lacks the Stratonovich drift term required for stochastic LLG thermal equilibrium (and evaluates B_therm before updating Dt_si when FixDt == 0), violating Boltzmann equipartition.`,
                        remediation:
                            'Replace SetSolver(1) with SetSolver(2) (Heun Stratonovich integrator) alongside FixDt > 0.',
                        messageZh: `有限温度 Temp = ${tempVal} K 下使用了 SetSolver(1)（一阶显式 Euler 法，engine/euler.go:16-28）：一阶 Euler 积分缺失随机 LLG 方程所需的 Stratonovich 漂移修正项（且在 FixDt == 0 时先于步长更新计算热场），无法收敛至正确的玻尔兹曼热平衡分布。`,
                        remediationZh:
                            '请将 SetSolver(1) 替换为 SetSolver(2)（二阶 Heun 随机积分器）并配合正值固定步长 FixDt > 0。',
                    });
                } else if (sId === -1 || sId === 4) {
                    const solverLabel =
                        sId === -1
                            ? 'BackwardEuler (engine/backwardeuler.go:42-52)'
                            : '4-stage RK4 (engine/rk4.go:29-31)';
                    const solverLabelZh =
                        sId === -1
                            ? 'BackwardEuler（engine/backwardeuler.go:42-52）'
                            : '四级 RK4（engine/rk4.go:29-31）';
                    diagnostics.push({
                        code: 'MX3_THERMAL_INCOMPATIBLE_SOLVER',
                        severity: 'warning',
                        line: extracted.SetSolver.line,
                        message: `Temp = ${tempVal} K enabled with SetSolver(${sId}) (${solverLabel}): MuMax3 holds B_therm constant across sub-stages without calibrated multi-stage stochastic thermal convergence.`,
                        remediation:
                            'Prefer SetSolver(2) (Heun) with FixDt > 0 for fixed-step thermal simulations, or SetSolver(6) (RK56 Fehlberg, Leliaert et al. 2017) for adaptive thermal stepping.',
                        messageZh: `有限温度 Temp = ${tempVal} K 下使用了 SetSolver(${sId})（${solverLabelZh}）：MuMax3 在单步子级间保持热场 B_therm 恒定，该积分器未经随机热涨落收敛性标定。`,
                        remediationZh:
                            '固定步长热模拟建议改用 SetSolver(2)（Heun）配合 FixDt > 0；自适应热模拟建议改用 SetSolver(6)（RK56 Fehlberg）。',
                    });
                } else if (sId === 6) {
                    diagnostics.push({
                        code: 'MX3_THERMAL_INCOMPATIBLE_SOLVER',
                        severity: 'info',
                        line: extracted.SetSolver.line,
                        message: `Temp = ${tempVal} K enabled with SetSolver(6) (6-stage Fehlberg RK56, engine/rk56.go): supported adaptive thermal solver recommended by Leliaert et al., AIP Adv. 7, 125010 (2017); compare against fixed-step SetSolver(2) + FixDt > 0 if tight MaxErr causes frequent step rejections.`,
                        remediation:
                            'Keep MaxErr moderate (e.g., 1e-5) and bound MaxDt when using SetSolver(6) at Temp > 0, or use SetSolver(2) + FixDt > 0 for a fixed-step Heun reference.',
                        messageZh: `有限温度 Temp = ${tempVal} K 下使用了 SetSolver(6)（六级 Fehlberg RK56，engine/rk56.go）：这是 Leliaert 等 (AIP Adv. 7, 125010, 2017) 验证推荐的 MuMax3 自适应热动力学求解器；若过严的 MaxErr 引发频繁步长拒绝，可与固定步长 SetSolver(2) + FixDt > 0 基准交叉核对。`,
                        remediationZh:
                            '使用 SetSolver(6) 进行自适应热模拟时建议保持适度误差容限（如 MaxErr = 1e-5）并设置合理的 MaxDt 上限，或使用 SetSolver(2) + FixDt > 0 进行固定步长对照。',
                    });
                } else {
                    // sId === 3 (RK23) or sId === 5 (RK45DP): FSAL disabled when Temp != 0 in engine/rk23.go:44-46 & engine/rk45dp.go:34-36
                    const rkName = sId === 3 ? 'Bogacki-Shampine RK23' : 'Dormand-Prince RK45';
                    diagnostics.push({
                        code: 'MX3_THERMAL_INCOMPATIBLE_SOLVER',
                        severity: 'warning',
                        line: extracted.SetSolver.line,
                        message: `Temp = ${tempVal} K enabled with SetSolver(${sId}) (${rkName}): upstream MuMax3 disables FSAL reuse at Temp != 0 and rescales rejected steps by sqrt(dt_old / dt_new), but Leliaert et al. (2017) recommend SetSolver(6) (RK56 Fehlberg) for adaptive thermal runs or SetSolver(2) (Heun) + FixDt > 0 for fixed-step benchmarks.`,
                        remediation:
                            'Switch to SetSolver(2) with explicit FixDt > 0 for classic fixed-step Langevin dynamics, or SetSolver(6) for adaptive thermal stepping.',
                        messageZh: `有限温度 Temp = ${tempVal} K 下使用了 SetSolver(${sId})（${rkName}）：MuMax3 虽在 Temp != 0 时自动禁用 FSAL 复用并对拒绝步执行 sqrt(dt_old / dt_new) 重标度，但 Leliaert 等 (2017) 对自适应热模拟更推荐 SetSolver(6)（RK56 Fehlberg），经典固定步长基准则推荐 SetSolver(2)（Heun）配合 FixDt > 0。`,
                        remediationZh:
                            '建议切换为 SetSolver(2) 并配合显式 FixDt > 0（经典固定步长基准），或切换为 SetSolver(6)（自适应步长热模拟）。',
                    });
                }
            }

            if (extracted.grid !== undefined) {
                const { Nx, Ny, Nz, line: gridLine } = extracted.grid;
                const totalCells = Nx * Ny * Nz;
                if (Number.isSafeInteger(totalCells) && totalCells % 2 !== 0) {
                    diagnostics.push({
                        code: 'MX3_INVALID_MATERIAL_PARAMETER',
                        severity: 'warning',
                        line: gridLine,
                        message: `Temp = ${tempVal} K enabled on an odd total cell count (${Nx} x ${Ny} x ${Nz} = ${totalCells}): cuRAND normal noise generation requires an even cell count and may fail with CURAND_STATUS_LENGTH_NOT_MULTIPLE (engine/temperature.go:100).`,
                        remediation:
                            'Make at least one grid axis even (preferably a 7-smooth even count) when running finite-temperature simulations.',
                        messageZh: `有限温度 Temp = ${tempVal} K 下总网格数为奇数（${Nx} × ${Ny} × ${Nz} = ${totalCells}）：MuMax3 底层 cuRAND 正态随机数生成要求偶数总网格，可能触发 CURAND_STATUS_LENGTH_NOT_MULTIPLE 错误（engine/temperature.go:100）。`,
                        remediationZh:
                            '启用有限温度模拟时，请将至少一个坐标轴的网格数设为偶数（推荐采用偶数 7-Smooth 网格）。',
                    });
                }
            }
        }
    }

    // 6b. Out-of-range SetSolver IDs (outside MuMax3's 1..6 RK table) when Temp is omitted or <= 0,
    // and negative or non-integer EdgeSmooth geometry sub-sampling counts.
    const hasPositiveTemp = extracted.Temp !== undefined && extracted.Temp.value > 0;
    if (!hasPositiveTemp && extracted.SetSolver !== undefined) {
        const sId = extracted.SetSolver.value;
        const isBackwardEuler = sId === -1;
        const isValidSolverId =
            Number.isSafeInteger(sId) && (isBackwardEuler || (sId >= 1 && sId <= 6));
        if (!isValidSolverId) {
            diagnostics.push({
                code: 'MX3_INVALID_MATERIAL_PARAMETER',
                severity: 'error',
                line: extracted.SetSolver.line,
                message: `SetSolver(${sId}) is outside MuMax3's valid solver ID set {-1, 1..6} (-1=BackwardEuler, 1=Euler, 2=Heun, 3=RK23, 4=RK4, 5=RK45, 6=RK56; engine/run.go).`,
                remediation:
                    'Specify an integer solver ID in 1..6 (or -1 with explicit FixDt > 0 and MaxErr > 0; default is 5 for athermal dynamics and 2 when Temp > 0).',
                messageZh: `SetSolver(${sId}) 超出 MuMax3 有效求解器编号集合 {-1, 1..6}（-1=BackwardEuler, 1=Euler, 2=Heun, 3=RK23, 4=RK4, 5=RK45, 6=RK56；对应 engine/run.go）。`,
                remediationZh:
                    '请指定 1 至 6 之间的整数求解器编号（或使用 -1 并显式指定 FixDt > 0 与 MaxErr > 0；零温动力学默认推荐 5，有限温度 Temp > 0 时请用 2）。',
            });
        } else if (
            isBackwardEuler &&
            !(extracted.FixDt !== undefined && extracted.FixDt.value > 0)
        ) {
            diagnostics.push({
                code: 'MX3_INVALID_MATERIAL_PARAMETER',
                severity: 'error',
                line: extracted.SetSolver.line,
                message:
                    'SetSolver(-1) (BackwardEuler implicit midpoint) requires an explicit fixed timestep FixDt > 0 in MuMax3 (engine/backwardeuler.go:35).',
                remediation:
                    'Set FixDt > 0 [s] (with MaxErr > 0) when using SetSolver(-1), or switch to adaptive Dormand-Prince SetSolver(5).',
                messageZh:
                    'SetSolver(-1)（BackwardEuler 隐式中点法）在 MuMax3 中强制要求显式指定正值固定时间步长 FixDt > 0（engine/backwardeuler.go:35）。',
                remediationZh:
                    '使用 SetSolver(-1) 时请同时设置 FixDt > 0 [s]（且保持 MaxErr > 0），或切换为自适应步长求解器 SetSolver(5)。',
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
                messageZh: `EdgeSmooth = ${esVal} 必须为大于等于 0 的非负整数（MuMax3 对每个网格进行 EdgeSmooth³ 几何子采样）。`,
                remediationZh:
                    '请将 EdgeSmooth 设为 0（关闭阶梯平滑）或如 8 等小正整数。',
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
            messageZh: `固定时间步长 FixDt = ${extracted.FixDt.value} s 不能为负值（固定步长需 > 0，或设为 0 关闭）。`,
            remediationZh: '请设置正值积分时间步长 FixDt > 0 [s]，或移除 FixDt 以使用自适应步长。',
        });
    }
    if (extracted.MinDt !== undefined && extracted.MinDt.value < 0) {
        diagnostics.push({
            code: 'MX3_INVALID_MATERIAL_PARAMETER',
            severity: 'error',
            line: extracted.MinDt.line,
            message: `MinDt = ${extracted.MinDt.value} s cannot be negative.`,
            remediation: 'Specify a non-negative minimum adaptive timestep MinDt >= 0 [s].',
            messageZh: `最小自适应时间步长 MinDt = ${extracted.MinDt.value} s 不能为负值。`,
            remediationZh: '请指定非负最小时间步长 MinDt >= 0 [s]。',
        });
    }
    if (extracted.MaxDt !== undefined && extracted.MaxDt.value < 0) {
        diagnostics.push({
            code: 'MX3_INVALID_MATERIAL_PARAMETER',
            severity: 'error',
            line: extracted.MaxDt.line,
            message: `MaxDt = ${extracted.MaxDt.value} s cannot be negative.`,
            remediation: 'Specify a non-negative maximum adaptive timestep MaxDt >= 0 [s].',
            messageZh: `最大自适应时间步长 MaxDt = ${extracted.MaxDt.value} s 不能为负值。`,
            remediationZh: '请指定非负最大时间步长 MaxDt >= 0 [s]。',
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
            messageZh: `最小步长 MinDt = ${extracted.MinDt.value} s 大于最大步长 MaxDt = ${extracted.MaxDt.value} s。`,
            remediationZh: '限制自适应 Runge-Kutta 步长区间时请确保满足 0 <= MinDt <= MaxDt。',
        });
    }
    if (extracted.MaxErr !== undefined && extracted.MaxErr.value <= 0) {
        diagnostics.push({
            code: 'MX3_INVALID_MATERIAL_PARAMETER',
            severity: 'error',
            line: extracted.MaxErr.line,
            message: `MaxErr = ${extracted.MaxErr.value} must be strictly positive (> 0) for adaptive Runge-Kutta step control.`,
            remediation: 'Specify a positive dimensionless error tolerance per step (MuMax3 default is MaxErr = 1e-5).',
            messageZh: `单步最大误差容限 MaxErr = ${extracted.MaxErr.value} 必须严格大于 0。`,
            remediationZh: '请设置正值无量纲单步误差容限（MuMax3 默认值为 MaxErr = 1e-5）。',
        });
    }
    if (extracted.FreeLayerThickness !== undefined && extracted.FreeLayerThickness.value < 0) {
        diagnostics.push({
            code: 'MX3_INVALID_MATERIAL_PARAMETER',
            severity: 'error',
            line: extracted.FreeLayerThickness.line,
            message: `FreeLayerThickness = ${extracted.FreeLayerThickness.value} m cannot be negative.`,
            remediation: 'Specify a positive free-layer thickness in meters (or 0 to use mesh thickness Lz).',
            messageZh: `自由层厚度 FreeLayerThickness = ${extracted.FreeLayerThickness.value} m 不能为负值。`,
            remediationZh: '请以米 [m] 为单位指定正值自由层厚度（或设为 0 以沿用网格总厚度 Lz）。',
        });
    }
    if (extracted.Lambda !== undefined && extracted.Lambda.value <= 0) {
        diagnostics.push({
            code: 'MX3_INVALID_MATERIAL_PARAMETER',
            severity: 'error',
            line: extracted.Lambda.line,
            message: `Slonczewski parameter Lambda = ${extracted.Lambda.value} <= 0 is unphysical (Lambda = 0 causes 0/0 NaN division when m || FixedLayer in cuda/slonczewski2.cu).`,
            remediation: 'Set Lambda > 0 (MuMax3 default is Lambda = 1 for symmetric Slonczewski / SOT mapping).',
            messageZh: `Slonczewski 不对称参数 Lambda = ${extracted.Lambda.value} <= 0 非物理（Lambda = 0 在 m || FixedLayer 时会导致底层 CUDA 核出现 0/0 NaN 崩溃）。`,
            remediationZh: '请设置 Lambda > 0（对称 Slonczewski 及 SOT 等效映射下默认取 Lambda = 1）。',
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
            messageZh:
                'MuMax3 全局寄存器冲突：内置 Slonczewski 力矩与 Zhang-Li 力矩共用全局电流密度 J 与极化率 Pol 寄存器，同时激活将产生非预期的交叉力矩。',
            remediationZh:
                '纯 SOT/Slonczewski 模拟请设置 DisableZhangLiTorque = true；纯体相 Zhang-Li 模拟请设置 DisableSlonczewskiTorque = true；若需两者共存，请通过 AddFieldTerm 自定义有效场解耦 SOT。',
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
            messageZh: `饱和磁化强度 Msat = ${extracted.Msat!.value} A/m 必须严格大于 0。`,
            remediationZh: '请以国际单位 [A/m] 输入正值饱和磁化强度（例如坡莫合金约为 800e3）。',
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
            messageZh: `交换刚度系数 Aex = ${extracted.Aex!.value} J/m 必须严格大于 0。`,
            remediationZh:
                '请以国际单位 [J/m] 输入正值铁磁交换刚度（例如 13e-12）。',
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
            messageZh: `在 Ku1 = ${extracted.Ku1.value} J/m³ 非零时设置了零矢量 AnisU = vector(0, 0, 0)，将导致单轴各向异性场在 MuMax3 中完全失效。`,
            remediationZh:
                '请指定非零易轴方向单位矢量，例如垂直易轴 AnisU = vector(0, 0, 1)。',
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
            messageZh: `电子旋磁比 GammaLL = ${extracted.GammaLL.value} rad/(s·T) 必须严格大于 0。`,
            remediationZh:
                '请以国际单位 [rad/(s·T)] 指定正值旋磁比（MuMax3 默认值为 1.7595e11）。',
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
            messageZh: `顶层未定义 ${missing.join(' 与 ')}，已跳过核心微磁特征尺度与网格步长比诊断。`,
            remediationZh: '请在脚本顶层定义 Msat [A/m] 与 Aex [J/m] 以启用交换长度与畴壁分辨率校验。',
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
                    assumedDefaultsZh.push(
                        '垂直特征尺度计算默认假定易轴为 AnisU = vector(0, 0, 1)（MuMax3 中建议显式声明 AnisU）',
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
                            assumedDefaultsZh.push(
                                '检测到非 z 方向易轴 AnisU；核心静态垂直尺度公式仍按垂直膜面参考系给出',
                            );
                        }
                    }
                }
            }
        } else {
            ku1Val = 0;
            assumedDefaults.push('Ku1 = 0 J/m^3 (MuMax3 default)');
            assumedDefaultsZh.push('Ku1 = 0 J/m³（MuMax3 默认值）');
        }
        if (extracted.Kc1 !== undefined && extracted.Kc1.value !== 0) {
            assumedDefaults.push(
                'Kc1 != 0 detected in script; CoreStaticOutput models uniaxial Ku1 only (cubic Kc1 excluded)',
            );
            assumedDefaultsZh.push(
                '脚本包含非零立方各向异性 Kc1；核心静态特征尺度仅计入单轴 Ku1',
            );
        }

        let dIndVal: number;
        if (extracted.Dind !== undefined) {
            dIndVal = extracted.Dind.value;
        } else {
            dIndVal = 0;
            assumedDefaults.push('Dind = 0 J/m^2 (MuMax3 default)');
            assumedDefaultsZh.push('Dind = 0 J/m²（MuMax3 默认值）');
        }

        let dBulkVal: number;
        if (extracted.Dbulk !== undefined) {
            dBulkVal = extracted.Dbulk.value;
        } else {
            dBulkVal = 0;
            assumedDefaults.push('Dbulk = 0 J/m^2 (MuMax3 default)');
            assumedDefaultsZh.push('Dbulk = 0 J/m²（MuMax3 默认值）');
        }

        let alphaForStatics: number;
        if (extracted.alpha !== undefined) {
            alphaForStatics = extracted.alpha.value >= 0 ? extracted.alpha.value : 0;
        } else {
            alphaForStatics = 0;
            assumedDefaults.push('alpha = 0 (MuMax3 default)');
            assumedDefaultsZh.push('alpha = 0（MuMax3 默认值）');
        }

        if (extracted.EnableDemag !== undefined && !extracted.EnableDemag.value) {
            assumedDefaults.push(
                'EnableDemag = false detected in script, while CoreStaticOutput includes shape demagnetization K_d',
            );
            assumedDefaultsZh.push(
                '脚本中设置了 EnableDemag = false，但核心特征尺度参比仍包含形状退磁能 K_d',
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
            assumedDefaultsZh.push(
                '缺少完整网格盒尺寸，已自动回退至超薄膜退磁极限 (thin-film)',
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
                assumedDefaultsZh.push('SetPBC(0, 0, 0)（MuMax3 默认开放边界）');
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
                messageZh:
                    '核心静态微磁参数超出 IEEE-754 双精度有效计算范围，无法计算特征物理尺度。',
                remediationZh:
                    '请核查 Msat [A/m]、Aex [J/m]、Ku1 [J/m³] 与 DMI [J/m²] 是否采用合理的国际单位物理量级。',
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
                    messageZh:
                        '网格几何尺寸或单胞体积超出双精度有效范围，离散网格设置无效。',
                    remediationZh:
                        '请采用合理的国际单位网格步长（如 0.5e-9 至 10e-9 m）与有限网格数。',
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
                        messageZh: `网格步长严重不足：max(dx,dy,dz)/${scaleName} = ${ratio.toFixed(3)} > 0.75（控制特征尺度 ${scaleName} = ${lMinNm} nm），极易引发人工有限差分网格钉扎失真。`,
                        remediationZh:
                            '请将网格步长加密至 0.5 * l_min 以下（可直接应用 7-Smooth 网格修复建议保持模拟盒尺寸不变）。',
                    });
                } else if (mesh.resolutionGrade === 'warn') {
                    diagnostics.push({
                        code: 'MX3_CELL_RESOLUTION_WARN',
                        severity: 'warning',
                        line: cellLine,
                        message: `Marginal cell resolution: max(dx,dy,dz)/${scaleName} = ${ratio.toFixed(3)} lies in [0.50, 0.75] (${scaleName} = ${lMinNm} nm).`,
                        remediation:
                            'Refine cell size to <= 0.45 * l_min for quantitative domain-wall and skyrmion accuracy.',
                        messageZh: `网格离散处于临界警告区：max(dx,dy,dz)/${scaleName} = ${ratio.toFixed(3)} 位于 [0.50, 0.75] 区间（${scaleName} = ${lMinNm} nm）。`,
                        remediationZh:
                            '定量模拟磁畴壁与斯格明子动力学时，建议将网格步长进一步加密至 <= 0.45 * l_min。',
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
                    const detailsZh: string[] = [];
                    if (cpdwLow && mesh.cells_per_DW.value !== null) {
                        details.push(`cells_per_DW = ${mesh.cells_per_DW.value.toFixed(2)} < 4`);
                        detailsZh.push(`横跨畴壁全宽格点数 = ${mesh.cells_per_DW.value.toFixed(2)} < 4`);
                    }
                    if (dthetaHigh && mesh.dtheta_max_deg.value !== null) {
                        details.push(`dtheta_max = ${mesh.dtheta_max_deg.value.toFixed(1)} deg > 20 deg`);
                        detailsZh.push(`相邻格点最大自旋夹角 = ${mesh.dtheta_max_deg.value.toFixed(1)}° > 20°`);
                    }
                    diagnostics.push({
                        code: 'MX3_UNDERSAMPLED_DOMAIN_WALL',
                        severity: 'warning',
                        line: cellLine,
                        message: `Undersampled domain-wall profile (${details.join('; ')}).`,
                        remediation:
                            'Refine lateral cell dimensions (dx, dy) so at least 6 cells span delta_DW and neighbor spin angle stays <= 15 deg.',
                        messageZh: `磁畴壁空间采样不足（${detailsZh.join('；')}）。`,
                        remediationZh:
                            '请加密横向步长 (dx, dy)，确保完整畴壁宽度内至少包含 6 个网格且相邻自旋夹角不超过 15°。',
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
                        messageZh: `单胞长宽比偏大：最大/最小步长比 = ${mesh.cellAspectRatio.value.toFixed(2)} > 4，可能降低退磁张量数值积分精度。`,
                        remediationZh:
                            '在显存允许范围内建议保持 max(dx, dy, dz) / min(dx, dy, dz) <= 4。',
                    });
                }

                if (!mesh.cufft.allSmooth) {
                    const nonSmoothParts: string[] = [];
                    const nonSmoothPartsZh: string[] = [];
                    for (const [label, chk] of [
                        ['Nx', mesh.cufft.Nx],
                        ['Ny', mesh.cufft.Ny],
                        ['Nz', mesh.cufft.Nz],
                    ] as const) {
                        if (chk !== null && !chk.isSmooth) {
                            nonSmoothParts.push(
                                `${label} = ${chk.n} (nearest 7-smooth: ${chk.lower} or ${chk.upper})`,
                            );
                            nonSmoothPartsZh.push(
                                `${label} = ${chk.n}（邻近 7-Smooth 值：${chk.lower} 或 ${chk.upper}）`,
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
                        messageZh: `网格数含有大于 7 的质因数，将触发 MuMax3 较慢的 cuFFT 回退算法：${nonSmoothPartsZh.join('；')}。`,
                        remediationZh:
                            '建议采用仅含 {2, 3, 5, 7} 质因数的 7-Smooth 网格数，并同步微调步长以保持物理盒尺寸。',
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
                            messageZh: nWindZero
                                ? `沿 ${sw.axis} 轴的周期边界盒长度 (${(sw.boxLength * 1e9).toFixed(2)} nm) 小于本征螺旋周期 L_D 的一半。`
                                : `沿 ${sw.axis} 轴的周期边界盒尺寸与本征螺旋周期 L_D 存在 ${((sw.relativePitchMismatch.value ?? 0) * 100).toFixed(1)}% 的公度失配。`,
                            remediationZh:
                                '启用周期性边界条件模拟螺旋相时，建议将横向盒尺寸设为 L_D = 4π Aex / |D| 的整数倍附近。',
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
            const badPartsZh: string[] = [];
            if (sx !== null && !sx.isSmooth) {
                badParts.push(`Nx = ${Nx} (nearest 7-smooth: ${sx.lower} or ${sx.upper})`);
                badPartsZh.push(`Nx = ${Nx}（邻近 7-Smooth 值：${sx.lower} 或 ${sx.upper}）`);
            }
            if (sy !== null && !sy.isSmooth) {
                badParts.push(`Ny = ${Ny} (nearest 7-smooth: ${sy.lower} or ${sy.upper})`);
                badPartsZh.push(`Ny = ${Ny}（邻近 7-Smooth 值：${sy.lower} 或 ${sy.upper}）`);
            }
            if (sz !== null && !sz.isSmooth) {
                badParts.push(`Nz = ${Nz} (nearest 7-smooth: ${sz.lower} or ${sz.upper})`);
                badPartsZh.push(`Nz = ${Nz}（邻近 7-Smooth 值：${sz.lower} 或 ${sz.upper}）`);
            }
            if (badParts.length > 0) {
                diagnostics.push({
                    code: 'MX3_NON_SEVEN_SMOOTH_GRID',
                    severity: 'warning',
                    line,
                    message: `Grid count(s) contain prime factors > 7, triggering slow cuFFT fallback in MuMax3: ${badParts.join('; ')}.`,
                    remediation:
                        'Choose 7-smooth grid dimensions (prime factors strictly in {2, 3, 5, 7}).',
                    messageZh: `网格数含有大于 7 的质因数，将触发 MuMax3 较慢的 cuFFT 回退路径：${badPartsZh.join('；')}。`,
                    remediationZh:
                        '建议选用质因数仅含 {2, 3, 5, 7} 的 7-Smooth 网格尺寸。',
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
                    messageZh: `单胞长宽比偏大：最大/最小步长比 = ${aspect.toFixed(2)} > 4，可能降低退磁核积分精度。`,
                    remediationZh: '在显存允许范围内建议保持 max(dx, dy, dz) / min(dx, dy, dz) <= 4。',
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
        assumedDefaultsZh,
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
