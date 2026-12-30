/**
 * Transparent lateral vs. active-vertical mesh discretization diagnostics,
 * thick-flake 1D wall magnetostatic caveat (`t > l_ex` on PMA slabs), and
 * interactive 2D spin-texture grid capping (`<= 256 x 256`) for Stage 3A.
 *
 * Split B compliant: synchronous imports strictly limited to `../micromag/core.ts`
 * and `../micromag/types.ts`. Zero Stage 1/2 physics formulas are altered.
 */

import { computeMeshDiagnostics } from '../micromag/core.ts';
import {
    invalidResult,
    isPositiveFinite,
    isPositiveInteger,
    naResult,
    normalizeZero,
    okResult,
    type CoreStaticOutput,
    type MeshDiagnosticsInput,
    type MeshDiagnosticsOutput,
    type QuantityResult,
    type ResolutionGrade,
} from '../micromag/types.ts';
import type { TopologyGridConfig } from '../micromag/topology.ts';
import { biCopy } from './bi.ts';
import type { BilingualCopy } from './types.ts';

/** Target domain-wall neighbor spin angle threshold [deg]: `20 deg = (pi / 9) * Delta_eff ~ 0.3491 * Delta_eff`. */
export const WALL_ANGLE_TARGET_DEG = 20;

/** Ratio `(pi / 9)` at which `max(dx, dy) / Delta_eff` reaches `20 deg`. */
export const WALL_ANGLE_RATIO_THRESHOLD = Math.PI / 9;

/** Maximum interactive 2D spin-texture grid axis count (`256 x 256 = 65,536` spins). */
export const MAX_INTERACTIVE_TOPOLOGY_AXIS = 256;

export type WallAngleSamplingStatus =
    | 'pass'
    | 'refinement-advisory'
    | 'undersampled'
    | 'na'
    | 'invalid';

export interface TransparentMeshHealth {
    readonly valid: boolean;
    /** Unmodified Stage 1 `computeMeshDiagnostics` output. */
    readonly raw: MeshDiagnosticsOutput;
    /** True when `Nz === 1` (single 2D finite-difference layer with zero z-derivatives). */
    readonly isSingle2DLayer: boolean;
    /** Lateral active finite-difference cell step `max(dx, dy)` [m]. */
    readonly lateralMaxCell: QuantityResult;
    /** Active vertical finite-difference cell step `Nz > 1 ? dz : 0` [m]. */
    readonly activeVerticalCell: QuantityResult;
    /** Controlling active finite-difference cell step `Nz > 1 ? max(dx, dy, dz) : max(dx, dy)` [m]. */
    readonly activeMaxCell: QuantityResult;
    /** Lateral resolution ratio `max(dx, dy) / l_min`. */
    readonly lateralResolutionRatio: QuantityResult;
    /** Active vertical resolution ratio `Nz > 1 ? dz / l_min : 0`. */
    readonly activeVerticalResolutionRatio: QuantityResult;
    /** Active finite-difference resolution ratio `activeMaxCell / l_min`. */
    readonly activeResolutionRatio: QuantityResult;
    /** Lateral resolution grade (`< 0.50` pass, `<= 0.75` warn, `> 0.75` fail). */
    readonly lateralGrade: ResolutionGrade;
    /** Vertical resolution grade (`'pass'` automatically when `Nz === 1`). */
    readonly verticalGrade: ResolutionGrade;
    /** Effective finite-difference resolution grade without false `Nz = 1` slab-thickness penalty. */
    readonly activeGrade: ResolutionGrade;
    /** True when `raw.resolutionGrade` was degraded solely because `Nz === 1` and `dz >= 0.50 * l_min`. */
    readonly nz1VerticalPenaltyBypassed: boolean;
    /** Domain-wall neighbor spin angle `dtheta_max_deg` classification relative to `< 20 deg` target. */
    readonly wallAngleStatus: WallAngleSamplingStatus;
    /** Bilingual explanation of vertical `Nz = 1` or `0.3491 * Delta_eff` vs `0.50 * l_min` nuances (`null` when none). */
    readonly transparencyNote: BilingualCopy | null;
}

function classifyRatioGrade(ratio: number): ResolutionGrade {
    if (!Number.isFinite(ratio) || ratio < 0) {
        return 'invalid';
    }
    if (ratio < 0.5) {
        return 'pass';
    }
    if (ratio <= 0.75) {
        return 'warn';
    }
    return 'fail';
}

/**
 * Wraps `computeMeshDiagnostics` to expose lateral (`max(dx, dy)`) vs. active vertical
 * (`Nz > 1 ? dz : 0`) resolution diagnostics transparently so `Nz = 1` thin films are
 * not falsely penalized by slab thickness `dz`, and distinguishes `< 0.50 * l_min`
 * exchange stability from the stricter `< 20 deg` (`0.3491 * Delta_eff`) wall-angle target.
 */
export function evaluateTransparentMeshHealth(
    input: MeshDiagnosticsInput,
): TransparentMeshHealth {
    const raw = computeMeshDiagnostics(input);
    if (!raw.valid || raw.l_min.status !== 'ok' || raw.l_min.value === null) {
        const err = invalidResult(raw.l_min.reason ?? 'Invalid mesh diagnostics input');
        return {
            valid: false,
            raw,
            isSingle2DLayer: false,
            lateralMaxCell: err,
            activeVerticalCell: err,
            activeMaxCell: err,
            lateralResolutionRatio: err,
            activeVerticalResolutionRatio: err,
            activeResolutionRatio: err,
            lateralGrade: 'invalid',
            verticalGrade: 'invalid',
            activeGrade: 'invalid',
            nz1VerticalPenaltyBypassed: false,
            wallAngleStatus: 'invalid',
            transparencyNote: null,
        };
    }

    const lMin = raw.l_min.value;
    const isSingle2DLayer = input.Nz === 1;
    const latCell = normalizeZero(Math.max(input.dx, input.dy));
    const vertCell = isSingle2DLayer ? 0 : normalizeZero(input.dz);
    const actCell = isSingle2DLayer ? latCell : normalizeZero(Math.max(latCell, input.dz));

    const latRatio = normalizeZero(latCell / lMin);
    const vertRatio = isSingle2DLayer ? 0 : normalizeZero(input.dz / lMin);
    const actRatio = normalizeZero(actCell / lMin);

    const lateralGrade = classifyRatioGrade(latRatio);
    const verticalGrade: ResolutionGrade = isSingle2DLayer ? 'pass' : classifyRatioGrade(vertRatio);
    const activeGrade = classifyRatioGrade(actRatio);
    const nz1VerticalPenaltyBypassed =
        isSingle2DLayer && raw.resolutionGrade !== activeGrade;

    let wallAngleStatus: WallAngleSamplingStatus;
    if (raw.dtheta_max_deg.status !== 'ok' || raw.dtheta_max_deg.value === null) {
        wallAngleStatus = 'na';
    } else if (raw.dtheta_max_deg.value <= WALL_ANGLE_TARGET_DEG) {
        wallAngleStatus = 'pass';
    } else if (activeGrade === 'pass') {
        wallAngleStatus = 'refinement-advisory';
    } else {
        wallAngleStatus = 'undersampled';
    }

    let transparencyNote: BilingualCopy | null = null;
    if (nz1VerticalPenaltyBypassed && wallAngleStatus === 'refinement-advisory') {
        const dthetaStr = raw.dtheta_max_deg.value!.toFixed(1);
        transparencyNote = biCopy(
            `Single 2D layer (Nz = 1): no z-axis finite-difference derivative acts across dz, so active lateral resolution passes (${latRatio.toFixed(3)} < 0.50). Neighbor wall angle (${dthetaStr} deg > 20 deg) suggests refining dx, dy below 0.35 * Delta_eff for high-accuracy domain-wall profiles.`,
            `单层二维网格（Nz = 1）：沿 z 轴无有限差分导数，因此有效横向分辨率达标（${latRatio.toFixed(3)} < 0.50）。但相邻格点畴壁转角（${dthetaStr} deg > 20 deg）偏大，建议将 dx, dy 加密至 0.35 * Delta_eff 以下以提升畴壁剖面精度。`,
        );
    } else if (nz1VerticalPenaltyBypassed) {
        transparencyNote = biCopy(
            `Single 2D layer (Nz = 1): vertical cell thickness dz models the full film thickness without z-axis finite-difference derivatives; active lateral resolution ratio max(dx, dy) / l_min = ${latRatio.toFixed(3)} (${activeGrade}).`,
            `单层二维网格（Nz = 1）：纵向步长 dz 仅代表总膜厚且无 z 向有限差分导数；有效横向分辨率比值 max(dx, dy) / l_min = ${latRatio.toFixed(3)}（${activeGrade}）。`,
        );
    } else if (wallAngleStatus === 'refinement-advisory') {
        const dthetaStr = raw.dtheta_max_deg.value!.toFixed(1);
        transparencyNote = biCopy(
            `Active cell ratio (${actRatio.toFixed(3)} < 0.50) passes exchange-pinning stability, while domain-wall neighbor angle (${dthetaStr} deg > 20 deg = 0.349 * Delta_eff) triggers an accuracy refinement advisory.`,
            `有效网格比值（${actRatio.toFixed(3)} < 0.50）满足交换钉扎稳定性要求，但畴壁相邻自旋转角（${dthetaStr} deg > 20 deg = 0.349 * Delta_eff）触发了剖面精度加密建议。`,
        );
    }

    return {
        valid: true,
        raw,
        isSingle2DLayer,
        lateralMaxCell: okResult(latCell),
        activeVerticalCell: isSingle2DLayer
            ? okResult(0, 'Single 2D layer (Nz = 1): zero finite-difference derivatives along z')
            : okResult(vertCell),
        activeMaxCell: okResult(actCell),
        lateralResolutionRatio: okResult(latRatio),
        activeVerticalResolutionRatio: isSingle2DLayer
            ? okResult(0, 'Single 2D layer (Nz = 1): zero finite-difference derivatives along z')
            : okResult(vertRatio),
        activeResolutionRatio: okResult(actRatio),
        lateralGrade,
        verticalGrade,
        activeGrade,
        nz1VerticalPenaltyBypassed,
        wallAngleStatus,
        transparencyNote,
    };
}

export interface ThickFlake1DCaveat {
    readonly triggered: boolean;
    readonly thickness_m: number | null;
    readonly l_ex_m: number | null;
    readonly tOverLex: number | null;
    readonly headline: BilingualCopy | null;
    readonly body: BilingualCopy | null;
}

/**
 * Evaluates the thick-slab 1D domain-wall caveat (`STAGE2_TO_STAGE3_HANDOFF.md` Section 1.4):
 * triggers whenever active thickness `t > l_ex` on a perpendicular easy-axis (`K_eff > 0`) state,
 * prompting cross-verification in the finite-thickness Skyrmion Variational solver.
 */
export function evaluateThickFlake1DCaveat(
    statics: CoreStaticOutput | null,
    thickness_m: number | null,
): ThickFlake1DCaveat {
    if (
        statics === null ||
        !statics.valid ||
        thickness_m === null ||
        !isPositiveFinite(thickness_m) ||
        statics.K_eff.status !== 'ok' ||
        statics.K_eff.value === null ||
        statics.K_eff.value <= 0 ||
        statics.l_ex.status !== 'ok' ||
        statics.l_ex.value === null ||
        statics.l_ex.value <= 0
    ) {
        return {
            triggered: false,
            thickness_m: thickness_m !== null && isPositiveFinite(thickness_m) ? normalizeZero(thickness_m) : null,
            l_ex_m:
                statics?.l_ex.status === 'ok' && statics.l_ex.value !== null
                    ? statics.l_ex.value
                    : null,
            tOverLex: null,
            headline: null,
            body: null,
        };
    }

    const lex = statics.l_ex.value;
    const ratio = normalizeZero(thickness_m / lex);
    if (!Number.isFinite(ratio) || thickness_m <= lex) {
        return {
            triggered: false,
            thickness_m: normalizeZero(thickness_m),
            l_ex_m: lex,
            tOverLex: Number.isFinite(ratio) ? ratio : null,
            headline: null,
            body: null,
        };
    }

    return {
        triggered: true,
        thickness_m: normalizeZero(thickness_m),
        l_ex_m: lex,
        tOverLex: ratio,
        headline: biCopy(
            `Thick-slab magnetostatic regime (t / l_ex = ${ratio.toFixed(2)} > 1)`,
            `厚薄片静磁区间（t / l_ex = ${ratio.toFixed(2)} > 1）`,
        ),
        body: biCopy(
            '1D analytical statics uses the local thin-film demagnetization limit (dN = 1) and omits internal Bloch-wall transverse demagnetization and 3D Neel surface twist caps. Cross-check stability in the Finite-Thickness Skyrmion Variational Solver.',
            '一维解析静磁基于局域超薄膜退磁近似（dN = 1），未计入厚片内部横向 Bloch 畴壁退磁及三维表面 Neel 扭转帽效应。建议跳转至有限厚度斯格明子变分求解器核验稳定性。',
        ),
    };
}

export interface ClampedTopologyGridResult {
    readonly grid: TopologyGridConfig;
    readonly wasClamped: boolean;
    readonly requestedNx: number;
    readonly requestedNy: number;
    readonly clampNotice: BilingualCopy | null;
}

/**
 * Safely clamps interactive 2D spin-texture grids to `[2, 256] x [2, 256]` so browser
 * Canvas 2D and discrete Berg-Luscher `Q_BL` evaluations stay responsive (`<= 65,536` spins).
 */
export function clampInteractiveTopologyGrid(
    grid: TopologyGridConfig,
    maxAxis: number = MAX_INTERACTIVE_TOPOLOGY_AXIS,
): ClampedTopologyGridResult {
    const cap = isPositiveInteger(maxAxis)
        ? Math.min(maxAxis, MAX_INTERACTIVE_TOPOLOGY_AXIS)
        : MAX_INTERACTIVE_TOPOLOGY_AXIS;
    const reqNx = Number.isFinite(grid.Nx) ? Math.trunc(grid.Nx) : 64;
    const reqNy = Number.isFinite(grid.Ny) ? Math.trunc(grid.Ny) : 64;

    const clampedNx = Math.min(cap, Math.max(2, reqNx));
    const clampedNy = Math.min(cap, Math.max(2, reqNy));
    const wasClamped = clampedNx !== grid.Nx || clampedNy !== grid.Ny;

    const nextGrid: TopologyGridConfig = {
        ...grid,
        Nx: clampedNx,
        Ny: clampedNy,
    };

    return {
        grid: nextGrid,
        wasClamped,
        requestedNx: reqNx,
        requestedNy: reqNy,
        clampNotice: wasClamped
            ? biCopy(
                  `Interactive 2D spin grid capped from ${reqNx} x ${reqNy} to ${clampedNx} x ${clampedNy} (max ${cap} x ${cap}).`,
                  `交互式二维自旋采样网格已由 ${reqNx} x ${reqNy} 限制至 ${clampedNx} x ${clampedNy}（上限 ${cap} x ${cap}）。`,
              )
            : null,
    };
}

/** Formats `naResult` helper re-export convenience without barrel leakage. */
export { naResult };
