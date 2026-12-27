/**
 * Zero-Library Pure-TS 1D SVG Plot Geometry & Publication `.svg` Engine
 * (`src/utils/calculator/chartsSvg.ts`).
 *
 * Generates structured, CSP-safe SVG scene graphs (renderable directly as Preact
 * `<svg>` VNodes with zero `innerHTML`) and standalone XML `.svg` files for:
 * 1. Domain-wall profile `m_z(x)` & `m_ip(x)` with `dx` discretization gridlines
 * 2. Kittel FMR dispersion `f(B_ext)` (OOP & IP branches)
 * 3. Stoner-Wohlfarth switching curve `B_sw(theta_B)` & 2D astroid
 * 4. Callen-Callen thermal power-law scaling & `kappa(m)` / `K_eff(m)` crossovers
 * 5. Skyrmion variational `E(R)` energy landscape with minima & saddle barriers
 * 6. Skyrmion variational radial spin profile `m_z(r)`, `m_r(r)`, `m_phi(r)`
 *
 * Styled strictly via monochromatic `DESIGN-GUIDE.md` CSS variables (`var(--accent)`,
 * `var(--foreground)`, `var(--text-muted)`, `var(--border)`, `var(--background)`),
 * with zero drop shadows and zero `NaN` / `Infinity` / `-0` coordinate leaks.
 */

import { THEME_CONFIG } from '../../config/site.ts';
import { THEMES } from '../../config/themes.ts';
import { GAMMA_LL_MUMAX3, MU_0 } from '../micromag/constants.ts';
import { computeCoreStatics, computeStonerWohlfarthField } from '../micromag/core.ts';
import {
    isFiniteNumber,
    isPositiveFinite,
    normalizeZero,
    type CoreStaticInput,
    type CoreStaticOutput,
} from '../micromag/types.ts';
import type {
    RadialProfileSample,
    SkyrmionSolverResult,
} from '../micromag/skyrmionVariational.ts';

export type SvgStrokeToken = 'accent' | 'foreground' | 'muted' | 'border';

export type SvgDashStyle = 'solid' | 'dashed' | 'dotted';

export interface SvgPoint2D {
    readonly xData: number;
    readonly yData: number;
    readonly xPx: number;
    readonly yPx: number;
}

export interface SvgAxisTick {
    readonly value: number;
    readonly positionPx: number;
    readonly label: string;
}

export interface SvgGridline {
    readonly orientation: 'vertical' | 'horizontal';
    readonly positionPx: number;
    readonly dataValue: number;
    readonly kind: 'major' | 'dx-cell' | 'zero-axis';
}

export interface SvgPlotSeries {
    readonly id: string;
    readonly label: string;
    readonly strokeToken: SvgStrokeToken;
    readonly strokeWidth: number;
    readonly dashStyle: SvgDashStyle;
    readonly pathD: string;
    readonly points: readonly SvgPoint2D[];
}

export interface SvgPlotMarker {
    readonly id: string;
    readonly kind: 'minimum' | 'selected-minimum' | 'barrier' | 'operating-point' | 'cell-sample';
    readonly shape: 'circle' | 'diamond' | 'square';
    readonly xData: number;
    readonly yData: number;
    readonly xPx: number;
    readonly yPx: number;
    readonly radiusPx: number;
    readonly strokeToken: SvgStrokeToken;
    readonly fillToken: SvgStrokeToken | 'background';
    readonly label?: string;
}

export interface SvgReferenceLine {
    readonly id: string;
    readonly orientation: 'vertical' | 'horizontal';
    readonly dataValue: number;
    readonly positionPx: number;
    readonly strokeToken: SvgStrokeToken;
    readonly dashStyle: SvgDashStyle;
    readonly label?: string;
}

export interface SvgPlotBox {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly width: number;
    readonly height: number;
}

export interface SvgPlotDocument {
    readonly valid: boolean;
    readonly kind:
        | 'domain-wall'
        | 'kittel-fmr'
        | 'stoner-wohlfarth'
        | 'stoner-wohlfarth-astroid'
        | 'callen-callen'
        | 'skyrmion-energy'
        | 'skyrmion-radial';
    readonly emptyReason?: string;
    readonly title: string;
    readonly ariaLabel: string;
    readonly width: number;
    readonly height: number;
    readonly viewBox: string;
    readonly plotBox: SvgPlotBox;
    readonly xScale: 'linear' | 'log10';
    readonly xDomain: readonly [number, number];
    readonly yDomain: readonly [number, number];
    readonly xAxisLabel: string;
    readonly yAxisLabel: string;
    readonly xTicks: readonly SvgAxisTick[];
    readonly yTicks: readonly SvgAxisTick[];
    readonly gridlines: readonly SvgGridline[];
    readonly referenceLines: readonly SvgReferenceLine[];
    readonly series: readonly SvgPlotSeries[];
    readonly markers: readonly SvgPlotMarker[];
}

export interface ResolvedSvgPalette {
    readonly background: string;
    readonly foreground: string;
    readonly accent: string;
    readonly muted: string;
    readonly border: string;
    readonly fontSans: string;
    readonly fontMono: string;
}

export const CSS_VAR_SVG_PALETTE: ResolvedSvgPalette = Object.freeze({
    background: 'var(--background)',
    foreground: 'var(--foreground)',
    accent: 'var(--accent)',
    muted: 'var(--text-muted)',
    border: 'var(--border)',
    fontSans: 'var(--font-sans, Inter, system-ui, sans-serif)',
    fontMono: 'var(--font-mono, "JetBrains Mono", monospace)',
});

const RESOLVED_LIGHT_THEME =
    THEMES[
        THEME_CONFIG.themeLight.startsWith('light_')
            ? THEME_CONFIG.themeLight
            : `light_${THEME_CONFIG.themeLight}`
    ] ?? THEMES.light_default!;

const RESOLVED_DARK_THEME =
    THEMES[
        THEME_CONFIG.themeDark.startsWith('dark_')
            ? THEME_CONFIG.themeDark
            : `dark_${THEME_CONFIG.themeDark}`
    ] ?? THEMES.dark_default!;

/** Standalone publication palette resolved dynamically from `THEME_CONFIG.themeLight` (`src/config/site.ts`). */
export const PUBLICATION_LIGHT_SVG_PALETTE: ResolvedSvgPalette = Object.freeze({
    background: RESOLVED_LIGHT_THEME.background,
    foreground: RESOLVED_LIGHT_THEME.foreground,
    accent: RESOLVED_LIGHT_THEME.accent,
    muted: RESOLVED_LIGHT_THEME.muted,
    border: RESOLVED_LIGHT_THEME.border,
    fontSans:
        'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, "PingFang SC", "Microsoft YaHei", sans-serif',
    fontMono:
        '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
});

/** Standalone dark palette resolved dynamically from `THEME_CONFIG.themeDark` (`src/config/site.ts`). */
export const PUBLICATION_DARK_SVG_PALETTE: ResolvedSvgPalette = Object.freeze({
    background: RESOLVED_DARK_THEME.background,
    foreground: RESOLVED_DARK_THEME.foreground,
    accent: RESOLVED_DARK_THEME.accent,
    muted: RESOLVED_DARK_THEME.muted,
    border: RESOLVED_DARK_THEME.border,
    fontSans:
        'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, "PingFang SC", "Microsoft YaHei", sans-serif',
    fontMono:
        '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
});

const DEFAULT_SVG_WIDTH = 640;
const DEFAULT_SVG_HEIGHT = 360;
const DEFAULT_MARGINS = Object.freeze({
    left: 64,
    right: 24,
    top: 28,
    bottom: 48,
});

function buildPlotBox(width: number, height: number): SvgPlotBox {
    const w = Math.max(200, Math.round(width));
    const h = Math.max(160, Math.round(height));
    const left = DEFAULT_MARGINS.left;
    const right = w - DEFAULT_MARGINS.right;
    const top = DEFAULT_MARGINS.top;
    const bottom = h - DEFAULT_MARGINS.bottom;
    return Object.freeze({
        left,
        top,
        right,
        bottom,
        width: Math.max(1, right - left),
        height: Math.max(1, bottom - top),
    });
}

function fmtPx(px: number): number {
    if (!Number.isFinite(px)) {
        return 0;
    }
    return normalizeZero(Number(px.toFixed(2)));
}

function fmtTickLabel(val: number): string {
    const clean = normalizeZero(val);
    if (clean === 0) {
        return '0';
    }
    const abs = Math.abs(clean);
    if (abs >= 1e4 || abs < 1e-3) {
        return Number(clean.toPrecision(3)).toExponential();
    }
    return Number(clean.toPrecision(4)).toString();
}

function ensureNonDegenerateDomain(minVal: number, maxVal: number, padFraction: number = 0.05): [number, number] {
    let lo = Number.isFinite(minVal) ? minVal : 0;
    let hi = Number.isFinite(maxVal) ? maxVal : 1;
    if (lo > hi) {
        const tmp = lo;
        lo = hi;
        hi = tmp;
    }
    const span = hi - lo;
    if (!Number.isFinite(span) || span <= 0) {
        const delta = lo === 0 ? 1 : Math.max(Math.abs(lo) * 0.1, 1e-12);
        return [normalizeZero(lo - delta), normalizeZero(hi + delta)];
    }
    if (padFraction > 0) {
        const pad = span * padFraction;
        if (Number.isFinite(lo - pad) && Number.isFinite(hi + pad)) {
            return [normalizeZero(lo - pad), normalizeZero(hi + pad)];
        }
    }
    return [normalizeZero(lo), normalizeZero(hi)];
}

function computeNiceLinearTicks(
    minVal: number,
    maxVal: number,
    targetTickCount: number = 5,
): number[] {
    const [lo, hi] = ensureNonDegenerateDomain(minVal, maxVal, 0);
    const span = hi - lo;
    const rawStep = span / Math.max(2, targetTickCount);
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    if (!Number.isFinite(mag) || mag <= 0) {
        return [lo, normalizeZero(0.5 * (lo + hi)), hi];
    }
    const residual = rawStep / mag;
    const niceMult = residual <= 1.5 ? 1 : residual <= 3 ? 2 : residual <= 7 ? 5 : 10;
    const step = niceMult * mag;
    if (!Number.isFinite(step) || step <= 0) {
        return [lo, hi];
    }

    const first = Math.ceil((lo - 1e-12 * step) / step) * step;
    const ticks: number[] = [];
    for (let t = first, guard = 0; t <= hi + 1e-12 * step && guard < 32; t += step, guard++) {
        ticks.push(normalizeZero(Number(t.toPrecision(10))));
    }
    return ticks.length >= 2 ? ticks : [lo, hi];
}

function computeLog10Ticks(minPositive: number, maxPositive: number): number[] {
    const loExp = Math.floor(Math.log10(minPositive));
    const hiExp = Math.ceil(Math.log10(maxPositive));
    const decadeSpan = hiExp - loExp;
    const expStep = Math.max(1, Math.ceil(decadeSpan / 10));
    const multipliers = decadeSpan <= 2 ? [1, 2, 5] : [1];
    const ticks: number[] = [];
    for (let e = loExp; e <= hiExp && ticks.length < 24; e += expStep) {
        const base = Math.pow(10, e);
        for (const m of multipliers) {
            const v = m * base;
            if (v >= minPositive * 0.999 && v <= maxPositive * 1.001 && Number.isFinite(v)) {
                ticks.push(normalizeZero(v));
            }
        }
    }
    if (ticks.length < 2) {
        return [normalizeZero(minPositive), normalizeZero(maxPositive)];
    }
    return ticks;
}

function mapLinearX(val: number, domain: readonly [number, number], box: SvgPlotBox): number {
    const span = domain[1] - domain[0];
    const t = span > 0 ? (val - domain[0]) / span : 0.5;
    return fmtPx(box.left + Math.min(1, Math.max(0, t)) * box.width);
}

function mapLog10X(val: number, domain: readonly [number, number], box: SvgPlotBox): number {
    const logLo = Math.log10(domain[0]);
    const logHi = Math.log10(domain[1]);
    const span = logHi - logLo;
    const t = span > 0 && val > 0 ? (Math.log10(val) - logLo) / span : 0;
    return fmtPx(box.left + Math.min(1, Math.max(0, t)) * box.width);
}

function mapLinearY(val: number, domain: readonly [number, number], box: SvgPlotBox): number {
    const span = domain[1] - domain[0];
    const t = span > 0 ? (val - domain[0]) / span : 0.5;
    return fmtPx(box.bottom - Math.min(1, Math.max(0, t)) * box.height);
}

function buildPathD(points: readonly SvgPoint2D[]): string {
    if (points.length === 0) {
        return '';
    }
    const cmds = new Array<string>(points.length);
    for (let i = 0; i < points.length; i++) {
        const pt = points[i]!;
        cmds[i] = `${i === 0 ? 'M' : 'L'} ${pt.xPx} ${pt.yPx}`;
    }
    return cmds.join(' ');
}

function buildEmptyPlot(params: {
    kind: SvgPlotDocument['kind'];
    title: string;
    xAxisLabel: string;
    yAxisLabel: string;
    reason: string;
    width?: number;
    height?: number;
}): SvgPlotDocument {
    const width = params.width ?? DEFAULT_SVG_WIDTH;
    const height = params.height ?? DEFAULT_SVG_HEIGHT;
    const plotBox = buildPlotBox(width, height);
    return Object.freeze({
        valid: false,
        kind: params.kind,
        emptyReason: params.reason,
        title: params.title,
        ariaLabel: `${params.title} (${params.reason})`,
        width,
        height,
        viewBox: `0 0 ${width} ${height}`,
        plotBox,
        xScale: 'linear',
        xDomain: Object.freeze([0, 1] as const),
        yDomain: Object.freeze([0, 1] as const),
        xAxisLabel: params.xAxisLabel,
        yAxisLabel: params.yAxisLabel,
        xTicks: Object.freeze([]),
        yTicks: Object.freeze([]),
        gridlines: Object.freeze([]),
        referenceLines: Object.freeze([]),
        series: Object.freeze([]),
        markers: Object.freeze([]),
    });
}

// ---------------------------------------------------------------------------
// 1. Domain-Wall Profile m_z(x) & m_ip(x) with Finite-Difference dx Gridlines
// ---------------------------------------------------------------------------

export interface DomainWallPlotInput {
    /** Effective or bare domain-wall width parameter Delta [m] (> 0). */
    readonly Delta_m: number | null;
    /** Lateral mesh cell step dx [m] (> 0, optional for discretization overlay). */
    readonly dx_m?: number | null;
    /** Wall polarity sign (+1: -z to +z; -1: +z to -z; default +1). */
    readonly wallSign?: 1 | -1;
    readonly samplePoints?: number;
    readonly width?: number;
    readonly height?: number;
}

export function buildDomainWallPlot(input: DomainWallPlotInput): SvgPlotDocument {
    if (input.Delta_m === null || !isPositiveFinite(input.Delta_m)) {
        return buildEmptyPlot({
            kind: 'domain-wall',
            title: '1D Domain-Wall Profile m_z(x)',
            xAxisLabel: 'Position x [nm]',
            yAxisLabel: 'Magnetization Component',
            reason: 'Perpendicular domain-wall width Delta_eff is undefined (K_eff <= 0 in-plane state).',
            ...(input.width !== undefined ? { width: input.width } : {}),
            ...(input.height !== undefined ? { height: input.height } : {}),
        });
    }

    const width = input.width ?? DEFAULT_SVG_WIDTH;
    const height = input.height ?? DEFAULT_SVG_HEIGHT;
    const box = buildPlotBox(width, height);
    const deltaNm = input.Delta_m * 1e9;
    const dxNm = input.dx_m !== undefined && input.dx_m !== null && isPositiveFinite(input.dx_m)
        ? input.dx_m * 1e9
        : null;

    if (!isPositiveFinite(deltaNm)) {
        return buildEmptyPlot({
            kind: 'domain-wall',
            title: '1D Domain-Wall Profile m_z(x)',
            xAxisLabel: 'Position x [nm]',
            yAxisLabel: 'Magnetization Component',
            reason: 'Domain-wall width scale out of displayable nanometer range.',
            width,
            height,
        });
    }

    const sign = input.wallSign === -1 ? -1 : 1;
    const halfSpanNm = normalizeZero(
        dxNm !== null ? Math.max(4 * deltaNm, Math.min(3 * dxNm, 16 * deltaNm)) : 4 * deltaNm,
    );
    const xDomain: readonly [number, number] = Object.freeze([-halfSpanNm, halfSpanNm]);
    const yDomain: readonly [number, number] = Object.freeze([-1.08, 1.08]);

    const nPts = Math.min(512, Math.max(64, Math.floor(input.samplePoints ?? 181)));
    const mzPts: SvgPoint2D[] = [];
    const mipPts: SvgPoint2D[] = [];

    for (let i = 0; i < nPts; i++) {
        const xNm = -halfSpanNm + (2 * halfSpanNm * i) / (nPts - 1);
        const u = xNm / deltaNm;
        const mz = normalizeZero(sign * Math.tanh(u));
        const mip = normalizeZero(1 / Math.cosh(Math.min(40, Math.abs(u))));
        const xPx = mapLinearX(xNm, xDomain, box);
        mzPts.push({
            xData: normalizeZero(xNm),
            yData: mz,
            xPx,
            yPx: mapLinearY(mz, yDomain, box),
        });
        mipPts.push({
            xData: normalizeZero(xNm),
            yData: mip,
            xPx,
            yPx: mapLinearY(mip, yDomain, box),
        });
    }

    const gridlines: SvgGridline[] = [];
    const markers: SvgPlotMarker[] = [];

    // Zero axes
    gridlines.push({
        orientation: 'horizontal',
        dataValue: 0,
        positionPx: mapLinearY(0, yDomain, box),
        kind: 'zero-axis',
    });

    // Finite-difference dx cell gridlines & discrete cell-center m_z samples (capped <= 80 lines for DOM lightness)
    if (dxNm !== null && dxNm > 0) {
        const maxCellsEachSide = Math.floor(halfSpanNm / dxNm);
        if (maxCellsEachSide >= 1 && maxCellsEachSide <= 40) {
            for (let k = -maxCellsEachSide; k <= maxCellsEachSide; k++) {
                const boundaryNm = normalizeZero(k * dxNm);
                gridlines.push({
                    orientation: 'vertical',
                    dataValue: boundaryNm,
                    positionPx: mapLinearX(boundaryNm, xDomain, box),
                    kind: 'dx-cell',
                });
            }
            if (maxCellsEachSide <= 24) {
                for (let k = -maxCellsEachSide; k < maxCellsEachSide; k++) {
                    const centerNm = normalizeZero((k + 0.5) * dxNm);
                    if (Math.abs(centerNm) <= halfSpanNm) {
                        const mzSample = normalizeZero(sign * Math.tanh(centerNm / deltaNm));
                        markers.push({
                            id: `cell-${k}`,
                            kind: 'cell-sample',
                            shape: 'circle',
                            xData: centerNm,
                            yData: mzSample,
                            xPx: mapLinearX(centerNm, xDomain, box),
                            yPx: mapLinearY(mzSample, yDomain, box),
                            radiusPx: 2.8,
                            strokeToken: 'accent',
                            fillToken: 'background',
                        });
                    }
                }
            }
        }
    }

    const halfLilleyNm = normalizeZero(0.5 * Math.PI * deltaNm);
    const referenceLines: SvgReferenceLine[] = [];
    if (halfLilleyNm < halfSpanNm) {
        referenceLines.push(
            {
                id: 'dw-left',
                orientation: 'vertical',
                dataValue: normalizeZero(-halfLilleyNm),
                positionPx: mapLinearX(-halfLilleyNm, xDomain, box),
                strokeToken: 'muted',
                dashStyle: 'dotted',
                label: '-delta_DW/2',
            },
            {
                id: 'dw-right',
                orientation: 'vertical',
                dataValue: halfLilleyNm,
                positionPx: mapLinearX(halfLilleyNm, xDomain, box),
                strokeToken: 'muted',
                dashStyle: 'dotted',
                label: '+delta_DW/2',
            },
        );
    }

    const xTicks = computeNiceLinearTicks(xDomain[0], xDomain[1], 6).map((v) => ({
        value: v,
        positionPx: mapLinearX(v, xDomain, box),
        label: fmtTickLabel(v),
    }));
    const yTicks = [-1, -0.5, 0, 0.5, 1].map((v) => ({
        value: v,
        positionPx: mapLinearY(v, yDomain, box),
        label: fmtTickLabel(v),
    }));

    const doc: SvgPlotDocument = {
        valid: true,
        kind: 'domain-wall',
        title: '1D Walker Domain-Wall Profile & Mesh Sampling',
        ariaLabel: `Domain-wall profile m_z(x) and transverse m_ip(x) for Delta = ${fmtTickLabel(deltaNm)} nm`,
        width,
        height,
        viewBox: `0 0 ${width} ${height}`,
        plotBox: box,
        xScale: 'linear',
        xDomain,
        yDomain,
        xAxisLabel: 'Position x [nm]',
        yAxisLabel: 'Normalized Spin Component m',
        xTicks: Object.freeze(xTicks),
        yTicks: Object.freeze(yTicks),
        gridlines: Object.freeze(gridlines),
        referenceLines: Object.freeze(referenceLines),
        series: Object.freeze<SvgPlotSeries[]>([
            {
                id: 'mz',
                label: 'm_z(x)',
                strokeToken: 'accent',
                strokeWidth: 2.2,
                dashStyle: 'solid',
                pathD: buildPathD(mzPts),
                points: Object.freeze(mzPts),
            },
            {
                id: 'mip',
                label: 'm_perp(x)',
                strokeToken: 'muted',
                strokeWidth: 1.5,
                dashStyle: 'dashed',
                pathD: buildPathD(mipPts),
                points: Object.freeze(mipPts),
            },
        ]),
        markers: Object.freeze(markers),
    };
    return Object.freeze(doc);
}

// ---------------------------------------------------------------------------
// 2. Kittel FMR Dispersion f(B_ext) [GHz vs T]
// ---------------------------------------------------------------------------

export interface KittelFmrPlotInput {
    /** Effective perpendicular anisotropy field B_Keff = 2 * K_eff / M_s [T]. */
    readonly B_Keff_T: number;
    /** Gyromagnetic ratio gammaLL [rad/(s*T)] (default MuMax3 1.7595e11). */
    readonly gammaLL?: number;
    /** Optional active static bias field operating point B_ext [T] (>= 0 for sweep overlay). */
    readonly activeB_ext_T?: number | null;
    /** Optional maximum sweep field B_max [T]. */
    readonly B_max_T?: number;
    readonly samplePoints?: number;
    readonly width?: number;
    readonly height?: number;
}

export function buildKittelFmrPlot(input: KittelFmrPlotInput): SvgPlotDocument {
    const gammaLL = input.gammaLL ?? GAMMA_LL_MUMAX3;
    if (!isFiniteNumber(input.B_Keff_T) || !isPositiveFinite(gammaLL)) {
        return buildEmptyPlot({
            kind: 'kittel-fmr',
            title: 'Kittel FMR Dispersion f(B_ext)',
            xAxisLabel: 'Applied Field B_ext [T]',
            yAxisLabel: 'Resonance Frequency f [GHz]',
            reason: 'Effective anisotropy field B_Keff or gyromagnetic ratio gammaLL is invalid.',
            ...(input.width !== undefined ? { width: input.width } : {}),
            ...(input.height !== undefined ? { height: input.height } : {}),
        });
    }

    const width = input.width ?? DEFAULT_SVG_WIDTH;
    const height = input.height ?? DEFAULT_SVG_HEIGHT;
    const box = buildPlotBox(width, height);
    const bKeff = input.B_Keff_T;
    const absBKeff = Math.abs(bKeff);
    const activeB =
        input.activeB_ext_T !== undefined &&
        input.activeB_ext_T !== null &&
        isFiniteNumber(input.activeB_ext_T)
            ? normalizeZero(input.activeB_ext_T)
            : null;

    const bMin =
        activeB !== null && activeB < 0
            ? normalizeZero(
                  Math.min(
                      1.25 * activeB,
                      bKeff > 0 && -bKeff >= 2.5 * activeB ? -bKeff : 1.25 * activeB,
                  ),
              )
            : 0;
    const defaultBMax = Math.max(
        1.0,
        2.2 * absBKeff,
        activeB !== null && activeB > 0 ? 1.35 * activeB : 0,
    );
    const bMax =
        input.B_max_T !== undefined && isPositiveFinite(input.B_max_T)
            ? input.B_max_T
            : defaultBMax;

    const hzPerT = gammaLL / (2 * Math.PI);
    const ghzPerT = hzPerT * 1e-9;
    const nPts = Math.min(400, Math.max(80, Math.floor(input.samplePoints ?? 161)));

    const oopRaw: Array<{ b: number; fGhz: number }> = [];
    const ipRaw: Array<{ b: number; fGhz: number }> = [];
    let fMaxGhz = 0;

    // Ensure exact threshold points -B_Keff, 0, and +B_Keff are sampled when within [bMin, bMax]
    const bGridSet = new Set<number>();
    const bSpan = bMax - bMin;
    for (let i = 0; i < nPts; i++) {
        bGridSet.add(normalizeZero(bMin + (bSpan * i) / (nPts - 1)));
    }
    if (0 >= bMin && 0 <= bMax) {
        bGridSet.add(0);
    }
    if (-bKeff >= bMin && -bKeff <= bMax) {
        bGridSet.add(normalizeZero(-bKeff));
    }
    if (bKeff >= bMin && bKeff <= bMax) {
        bGridSet.add(normalizeZero(bKeff));
    }
    const bSamples = Array.from(bGridSet).sort((a, b) => a - b);

    const oopThreshold = -bKeff;
    const ipThreshold = Math.max(0, bKeff);

    for (const b of bSamples) {
        const oopStiffness = b + bKeff;
        if (b >= oopThreshold && Number.isFinite(oopStiffness) && oopStiffness >= 0) {
            const fOop = normalizeZero(ghzPerT * oopStiffness);
            if (Number.isFinite(fOop)) {
                oopRaw.push({ b, fGhz: fOop });
                if (fOop > fMaxGhz) fMaxGhz = fOop;
            }
        }
        if (b >= ipThreshold) {
            const ipDiff = Math.max(0, b - bKeff);
            if (Number.isFinite(ipDiff)) {
                // Factor sqrt(b) * sqrt(b - B_Keff) matching Stage 1 `dynamics.ts` to prevent intermediate float64 product overflow
                const fIp = normalizeZero(ghzPerT * (Math.sqrt(Math.max(0, b)) * Math.sqrt(ipDiff)));
                if (Number.isFinite(fIp)) {
                    ipRaw.push({ b, fGhz: fIp });
                    if (fIp > fMaxGhz) fMaxGhz = fIp;
                }
            }
        }
    }

    const xDomain: readonly [number, number] = Object.freeze([
        normalizeZero(bMin),
        normalizeZero(bMax),
    ]);
    const yDomain = Object.freeze(ensureNonDegenerateDomain(0, fMaxGhz * 1.06, 0));

    const oopPts: SvgPoint2D[] = oopRaw.map((p) => ({
        xData: p.b,
        yData: p.fGhz,
        xPx: mapLinearX(p.b, xDomain, box),
        yPx: mapLinearY(p.fGhz, yDomain, box),
    }));
    const ipPts: SvgPoint2D[] = ipRaw.map((p) => ({
        xData: p.b,
        yData: p.fGhz,
        xPx: mapLinearX(p.b, xDomain, box),
        yPx: mapLinearY(p.fGhz, yDomain, box),
    }));

    const referenceLines: SvgReferenceLine[] = [];
    if (bMin < 0) {
        referenceLines.push({
            id: 'b-zero',
            orientation: 'vertical',
            dataValue: 0,
            positionPx: mapLinearX(0, xDomain, box),
            strokeToken: 'border',
            dashStyle: 'dashed',
            label: 'B_ext = 0',
        });
    }
    if (absBKeff > 0 && absBKeff >= bMin && absBKeff <= bMax) {
        referenceLines.push({
            id: 'b-sat',
            orientation: 'vertical',
            dataValue: normalizeZero(absBKeff),
            positionPx: mapLinearX(absBKeff, xDomain, box),
            strokeToken: 'muted',
            dashStyle: 'dotted',
            label: '|B_Keff|',
        });
    }

    // Operating-point markers strictly match Stage 1 `computeDynamics` domain gates (`B_ext + B_Keff > 0` and `B_ext > max(0, B_Keff)`)
    const markers: SvgPlotMarker[] = [];
    if (activeB !== null && activeB >= bMin && activeB <= bMax) {
        const activeOopStiffness = activeB + bKeff;
        if (Number.isFinite(activeOopStiffness) && activeOopStiffness > 0) {
            const fActOop = normalizeZero(ghzPerT * activeOopStiffness);
            if (Number.isFinite(fActOop)) {
                markers.push({
                    id: 'op-oop',
                    kind: 'operating-point',
                    shape: 'circle',
                    xData: activeB,
                    yData: fActOop,
                    xPx: mapLinearX(activeB, xDomain, box),
                    yPx: mapLinearY(fActOop, yDomain, box),
                    radiusPx: 4,
                    strokeToken: 'accent',
                    fillToken: 'accent',
                    label: `${fmtTickLabel(fActOop)} GHz`,
                });
            }
        }
        if (activeB > ipThreshold) {
            const activeIpDiff = activeB - bKeff;
            if (Number.isFinite(activeIpDiff) && activeIpDiff > 0) {
                const fActIp = normalizeZero(
                    ghzPerT * (Math.sqrt(activeB) * Math.sqrt(activeIpDiff)),
                );
                if (Number.isFinite(fActIp)) {
                    markers.push({
                        id: 'op-ip',
                        kind: 'operating-point',
                        shape: 'diamond',
                        xData: activeB,
                        yData: fActIp,
                        xPx: mapLinearX(activeB, xDomain, box),
                        yPx: mapLinearY(fActIp, yDomain, box),
                        radiusPx: 4,
                        strokeToken: 'foreground',
                        fillToken: 'background',
                    });
                }
            }
        }
    }

    const xTicks = computeNiceLinearTicks(xDomain[0], xDomain[1], 6).map((v) => ({
        value: v,
        positionPx: mapLinearX(v, xDomain, box),
        label: fmtTickLabel(v),
    }));
    const yTicks = computeNiceLinearTicks(yDomain[0], yDomain[1], 5).map((v) => ({
        value: v,
        positionPx: mapLinearY(v, yDomain, box),
        label: fmtTickLabel(v),
    }));
    const gridlines: SvgGridline[] = yTicks.map((t) => ({
        orientation: 'horizontal',
        dataValue: t.value,
        positionPx: t.positionPx,
        kind: t.value === 0 ? 'zero-axis' : 'major',
    }));

    const series: SvgPlotSeries[] = [];
    if (oopPts.length >= 2) {
        series.push({
            id: 'fmr-oop',
            label: 'OOP Saturated f_FMR',
            strokeToken: 'accent',
            strokeWidth: 2.2,
            dashStyle: 'solid',
            pathD: buildPathD(oopPts),
            points: Object.freeze(oopPts),
        });
    }
    if (ipPts.length >= 2) {
        series.push({
            id: 'fmr-ip',
            label: 'IP Saturated f_FMR',
            strokeToken: 'foreground',
            strokeWidth: 1.8,
            dashStyle: 'dashed',
            pathD: buildPathD(ipPts),
            points: Object.freeze(ipPts),
        });
    }

    return Object.freeze({
        valid: series.length > 0,
        kind: 'kittel-fmr',
        title: 'Kittel Ferromagnetic Resonance Dispersion f(B_ext)',
        ariaLabel: `Kittel FMR frequency vs magnetic field for B_Keff = ${fmtTickLabel(bKeff)} T`,
        width,
        height,
        viewBox: `0 0 ${width} ${height}`,
        plotBox: box,
        xScale: 'linear',
        xDomain,
        yDomain,
        xAxisLabel: 'Applied Magnetic Flux Density B_ext [T]',
        yAxisLabel: 'Kittel Frequency f [GHz]',
        xTicks: Object.freeze(xTicks),
        yTicks: Object.freeze(yTicks),
        gridlines: Object.freeze(gridlines),
        referenceLines: Object.freeze(referenceLines),
        series: Object.freeze(series),
        markers: Object.freeze(markers),
    });
}

// ---------------------------------------------------------------------------
// 3. Stoner-Wohlfarth Switching Curve B_sw(theta_B) & 2D Astroid
// ---------------------------------------------------------------------------

export interface StonerWohlfarthPlotInput {
    readonly B_Keff_T: number;
    readonly activeThetaDeg?: number | null;
    readonly width?: number;
    readonly height?: number;
}

export function buildStonerWohlfarthPlot(input: StonerWohlfarthPlotInput): SvgPlotDocument {
    if (!isFiniteNumber(input.B_Keff_T) || input.B_Keff_T === 0) {
        return buildEmptyPlot({
            kind: 'stoner-wohlfarth',
            title: 'Stoner-Wohlfarth Switching Field B_sw(theta_B)',
            xAxisLabel: 'Field Angle theta_B [deg]',
            yAxisLabel: 'Switching Field B_sw [T]',
            reason: 'Effective anisotropy field B_Keff is zero or invalid (compensated isotropic state).',
            ...(input.width !== undefined ? { width: input.width } : {}),
            ...(input.height !== undefined ? { height: input.height } : {}),
        });
    }

    const width = input.width ?? DEFAULT_SVG_WIDTH;
    const height = input.height ?? DEFAULT_SVG_HEIGHT;
    const box = buildPlotBox(width, height);
    const absBKeff = Math.abs(input.B_Keff_T);

    const xDomain: readonly [number, number] = Object.freeze([0, 90]);
    const yDomain = Object.freeze(ensureNonDegenerateDomain(0, absBKeff * 1.08, 0));

    const pts: SvgPoint2D[] = [];
    for (let deg = 0; deg <= 90; deg += 1) {
        const res = computeStonerWohlfarthField(absBKeff, deg);
        if (res.status === 'ok' && res.value !== null) {
            pts.push({
                xData: deg,
                yData: res.value,
                xPx: mapLinearX(deg, xDomain, box),
                yPx: mapLinearY(res.value, yDomain, box),
            });
        }
    }

    const minBsw = normalizeZero(0.5 * absBKeff);
    const markers: SvgPlotMarker[] = [
        {
            id: 'sw-min-45',
            kind: 'minimum',
            shape: 'diamond',
            xData: 45,
            yData: minBsw,
            xPx: mapLinearX(45, xDomain, box),
            yPx: mapLinearY(minBsw, yDomain, box),
            radiusPx: 4,
            strokeToken: 'muted',
            fillToken: 'background',
            label: `0.5 |B_Keff| = ${fmtTickLabel(minBsw)} T`,
        },
    ];

    if (input.activeThetaDeg !== undefined && input.activeThetaDeg !== null && isFiniteNumber(input.activeThetaDeg)) {
        let folded = Math.abs(input.activeThetaDeg) % 180;
        if (folded > 90) folded = 180 - folded;
        const opRes = computeStonerWohlfarthField(absBKeff, folded);
        if (opRes.status === 'ok' && opRes.value !== null) {
            markers.push({
                id: 'sw-active',
                kind: 'operating-point',
                shape: 'circle',
                xData: normalizeZero(folded),
                yData: opRes.value,
                xPx: mapLinearX(folded, xDomain, box),
                yPx: mapLinearY(opRes.value, yDomain, box),
                radiusPx: 4.5,
                strokeToken: 'accent',
                fillToken: 'accent',
                label: `${fmtTickLabel(opRes.value)} T`,
            });
        }
    }

    const xTicks = [0, 15, 30, 45, 60, 75, 90].map((v) => ({
        value: v,
        positionPx: mapLinearX(v, xDomain, box),
        label: `${v}`,
    }));
    const yTicks = computeNiceLinearTicks(yDomain[0], yDomain[1], 5).map((v) => ({
        value: v,
        positionPx: mapLinearY(v, yDomain, box),
        label: fmtTickLabel(v),
    }));
    const gridlines: SvgGridline[] = yTicks.map((t) => ({
        orientation: 'horizontal',
        dataValue: t.value,
        positionPx: t.positionPx,
        kind: t.value === 0 ? 'zero-axis' : 'major',
    }));

    const doc: SvgPlotDocument = {
        valid: pts.length >= 2,
        kind: 'stoner-wohlfarth',
        title: 'Stoner-Wohlfarth Angular Switching Field B_sw(theta_B)',
        ariaLabel: `Stoner-Wohlfarth switching field vs polar angle for |B_Keff| = ${fmtTickLabel(absBKeff)} T`,
        width,
        height,
        viewBox: `0 0 ${width} ${height}`,
        plotBox: box,
        xScale: 'linear',
        xDomain,
        yDomain,
        xAxisLabel: 'Polar Field Angle theta_B [deg]',
        yAxisLabel: 'Coherent Switching Field B_sw [T]',
        xTicks: Object.freeze(xTicks),
        yTicks: Object.freeze(yTicks),
        gridlines: Object.freeze(gridlines),
        referenceLines: Object.freeze<SvgReferenceLine[]>([
            {
                id: 'sw-45',
                orientation: 'vertical',
                dataValue: 45,
                positionPx: mapLinearX(45, xDomain, box),
                strokeToken: 'muted',
                dashStyle: 'dotted',
                label: '45 deg',
            },
        ]),
        series: Object.freeze<SvgPlotSeries[]>([
            {
                id: 'bsw',
                label: 'B_sw(theta_B)',
                strokeToken: 'accent',
                strokeWidth: 2.2,
                dashStyle: 'solid',
                pathD: buildPathD(pts),
                points: Object.freeze(pts),
            },
        ]),
        markers: Object.freeze(markers),
    };
    return Object.freeze(doc);
}

export function buildStonerWohlfarthAstroidPlot(input: StonerWohlfarthPlotInput): SvgPlotDocument {
    if (!isFiniteNumber(input.B_Keff_T) || input.B_Keff_T === 0) {
        return buildEmptyPlot({
            kind: 'stoner-wohlfarth-astroid',
            title: 'Stoner-Wohlfarth Critical Astroid',
            xAxisLabel: 'Transverse Field B_perp [T]',
            yAxisLabel: 'Easy-Axis Field B_easy [T]',
            reason: 'Effective anisotropy field B_Keff is zero or invalid.',
            ...(input.width !== undefined ? { width: input.width } : {}),
            ...(input.height !== undefined ? { height: input.height } : {}),
        });
    }

    const width = input.width ?? 420;
    const height = input.height ?? 380;
    const box = buildPlotBox(width, height);
    const bK = Math.abs(input.B_Keff_T);
    const lim = normalizeZero(bK * 1.12);
    const domain: readonly [number, number] = Object.freeze([-lim, lim]);

    const pts: SvgPoint2D[] = [];
    const nSteps = 180;
    for (let i = 0; i <= nSteps; i++) {
        const phi = (2 * Math.PI * i) / nSteps;
        const c = Math.cos(phi);
        const s = Math.sin(phi);
        const bx = normalizeZero(bK * c * c * c);
        const bz = normalizeZero(bK * s * s * s);
        pts.push({
            xData: bx,
            yData: bz,
            xPx: mapLinearX(bx, domain, box),
            yPx: mapLinearY(bz, domain, box),
        });
    }

    const ticks = computeNiceLinearTicks(domain[0], domain[1], 5);
    const xTicks = ticks.map((v) => ({
        value: v,
        positionPx: mapLinearX(v, domain, box),
        label: fmtTickLabel(v),
    }));
    const yTicks = ticks.map((v) => ({
        value: v,
        positionPx: mapLinearY(v, domain, box),
        label: fmtTickLabel(v),
    }));

    const doc: SvgPlotDocument = {
        valid: true,
        kind: 'stoner-wohlfarth-astroid',
        title: 'Stoner-Wohlfarth 2D Astroid (B_perp^(2/3) + B_easy^(2/3) = |B_Keff|^(2/3))',
        ariaLabel: `2D Stoner-Wohlfarth critical astroid with vertex field ${fmtTickLabel(bK)} T`,
        width,
        height,
        viewBox: `0 0 ${width} ${height}`,
        plotBox: box,
        xScale: 'linear',
        xDomain: domain,
        yDomain: domain,
        xAxisLabel: 'Hard-Axis Field B_perp [T]',
        yAxisLabel: 'Easy-Axis Field B_easy [T]',
        xTicks: Object.freeze(xTicks),
        yTicks: Object.freeze(yTicks),
        gridlines: Object.freeze<SvgGridline[]>([
            {
                orientation: 'horizontal',
                dataValue: 0,
                positionPx: mapLinearY(0, domain, box),
                kind: 'zero-axis',
            },
            {
                orientation: 'vertical',
                dataValue: 0,
                positionPx: mapLinearX(0, domain, box),
                kind: 'zero-axis',
            },
        ]),
        referenceLines: Object.freeze([]),
        series: Object.freeze<SvgPlotSeries[]>([
            {
                id: 'sw-astroid',
                label: 'Astroid Boundary',
                strokeToken: 'accent',
                strokeWidth: 2.2,
                dashStyle: 'solid',
                pathD: buildPathD(pts),
                points: Object.freeze(pts),
            },
        ]),
        markers: Object.freeze([]),
    };
    return Object.freeze(doc);
}

// ---------------------------------------------------------------------------
// 4. Callen-Callen Thermal Power-Law Scaling X(m) & Chiral / SRT Crossovers
// ---------------------------------------------------------------------------

export interface CallenCallenPlotInput {
    readonly reference: CoreStaticInput;
    readonly pA?: number;
    readonly pK?: number;
    readonly pD?: number;
    readonly activeM?: number | null;
    readonly samplePoints?: number;
    readonly width?: number;
    readonly height?: number;
}

export function buildCallenCallenPlot(input: CallenCallenPlotInput): SvgPlotDocument {
    const baseStatics: CoreStaticOutput = computeCoreStatics(input.reference);
    if (!baseStatics.valid) {
        return buildEmptyPlot({
            kind: 'callen-callen',
            title: 'Callen-Callen Thermal Scaling vs Reduced Magnetization m',
            xAxisLabel: 'Reduced Magnetization m = M_s(T) / M_s(0)',
            yAxisLabel: 'Normalized Scaling Ratio',
            reason: 'Reference T = 0 core static parameters are invalid.',
            ...(input.width !== undefined ? { width: input.width } : {}),
            ...(input.height !== undefined ? { height: input.height } : {}),
        });
    }

    const width = input.width ?? DEFAULT_SVG_WIDTH;
    const height = input.height ?? DEFAULT_SVG_HEIGHT;
    const box = buildPlotBox(width, height);
    const pA = isFiniteNumber(input.pA) && input.pA >= 0 ? input.pA : 2;
    const pK = isFiniteNumber(input.pK) && input.pK >= 0 ? input.pK : 3;
    const pD = isFiniteNumber(input.pD) && input.pD >= 0 ? input.pD : 2;

    const d0Abs = baseStatics.D_abs.status === 'ok' && baseStatics.D_abs.value !== null
        ? baseStatics.D_abs.value
        : 0;
    const dN = baseStatics.demag.dN.value ?? 1;

    const nPts = Math.min(240, Math.max(50, Math.floor(input.samplePoints ?? 100)));
    const mMin = 0.05;
    const xDomain: readonly [number, number] = Object.freeze([0, 1]);

    const aRatioRaw: Array<{ m: number; y: number }> = [];
    const kRatioRaw: Array<{ m: number; y: number }> = [];
    const kappaRaw: Array<{ m: number; y: number }> = [];
    let yMax = 1.05;
    let kappaOneCrossM: number | null = null;
    let prevKappaDiff: number | null = null;
    let prevM = mMin;

    for (let i = 0; i < nPts; i++) {
        const m = normalizeZero(mMin + ((1 - mMin) * i) / (nPts - 1));
        const rA = normalizeZero(Math.pow(m, pA));
        const rK = normalizeZero(Math.pow(m, pK));
        aRatioRaw.push({ m, y: rA });
        kRatioRaw.push({ m, y: rK });

        if (d0Abs > 0) {
            const msT = input.reference.M_s * m;
            const aT = input.reference.A_ex * rA;
            const kuT = input.reference.K_u1 * rK;
            const dT = d0Abs * Math.pow(m, pD);
            const kEffT = kuT - dN * 0.5 * MU_0 * msT * msT;
            if (kEffT > 0 && aT > 0) {
                const dcT = (4 / Math.PI) * Math.sqrt(aT) * Math.sqrt(kEffT);
                const kap = dcT > 0 ? dT / dcT : NaN;
                if (Number.isFinite(kap)) {
                    const cleanKap = normalizeZero(kap);
                    const diff = cleanKap - 1;
                    if (
                        prevKappaDiff !== null &&
                        ((prevKappaDiff < 0 && diff >= 0) || (prevKappaDiff > 0 && diff <= 0))
                    ) {
                        const denom = Math.abs(prevKappaDiff) + Math.abs(diff);
                        const frac = denom > 0 ? Math.abs(prevKappaDiff) / denom : 0;
                        kappaOneCrossM = normalizeZero(prevM + frac * (m - prevM));
                    }
                    prevKappaDiff = diff;
                    prevM = m;

                    if (cleanKap <= 3.5) {
                        kappaRaw.push({ m, y: cleanKap });
                        if (cleanKap > yMax) yMax = cleanKap;
                    }
                }
            }
        }
    }

    const yDomain = Object.freeze(ensureNonDegenerateDomain(0, Math.min(3.6, yMax * 1.06), 0));

    const toPts = (arr: ReadonlyArray<{ m: number; y: number }>): SvgPoint2D[] =>
        arr.map((p) => ({
            xData: p.m,
            yData: p.y,
            xPx: mapLinearX(p.m, xDomain, box),
            yPx: mapLinearY(p.y, yDomain, box),
        }));

    const aPts = toPts(aRatioRaw);
    const kPts = toPts(kRatioRaw);
    const kapPts = toPts(kappaRaw);

    const series: SvgPlotSeries[] = [
        {
            id: 'cc-ku',
            label: `K_u1(m)/K_0 = m^${fmtTickLabel(pK)}`,
            strokeToken: 'accent',
            strokeWidth: 2.2,
            dashStyle: 'solid',
            pathD: buildPathD(kPts),
            points: Object.freeze(kPts),
        },
        {
            id: 'cc-aex',
            label: `A_ex(m)/A_0 = m^${fmtTickLabel(pA)}`,
            strokeToken: 'muted',
            strokeWidth: 1.6,
            dashStyle: 'dashed',
            pathD: buildPathD(aPts),
            points: Object.freeze(aPts),
        },
    ];

    const referenceLines: SvgReferenceLine[] = [];
    if (kapPts.length >= 2) {
        series.push({
            id: 'cc-kappa',
            label: 'kappa(m) = |D(m)| / D_c(m)',
            strokeToken: 'foreground',
            strokeWidth: 1.8,
            dashStyle: 'dotted',
            pathD: buildPathD(kapPts),
            points: Object.freeze(kapPts),
        });
        if (yDomain[1] >= 1) {
            referenceLines.push({
                id: 'kappa-1',
                orientation: 'horizontal',
                dataValue: 1,
                positionPx: mapLinearY(1, yDomain, box),
                strokeToken: 'muted',
                dashStyle: 'dotted',
                label: 'kappa = 1 (stripe threshold)',
            });
        }
    }

    const markers: SvgPlotMarker[] = [];
    if (kappaOneCrossM !== null) {
        markers.push({
            id: 'kappa-crossover',
            kind: 'barrier',
            shape: 'diamond',
            xData: kappaOneCrossM,
            yData: 1,
            xPx: mapLinearX(kappaOneCrossM, xDomain, box),
            yPx: mapLinearY(1, yDomain, box),
            radiusPx: 4,
            strokeToken: 'foreground',
            fillToken: 'background',
            label: `kappa = 1 at m = ${kappaOneCrossM.toFixed(2)}`,
        });
    }

    if (
        input.activeM !== undefined &&
        input.activeM !== null &&
        isFiniteNumber(input.activeM) &&
        input.activeM > 0 &&
        input.activeM <= 1
    ) {
        const mOp = normalizeZero(input.activeM);
        const yOp = normalizeZero(Math.pow(mOp, pK));
        markers.push({
            id: 'cc-active-m',
            kind: 'operating-point',
            shape: 'circle',
            xData: mOp,
            yData: yOp,
            xPx: mapLinearX(mOp, xDomain, box),
            yPx: mapLinearY(yOp, yDomain, box),
            radiusPx: 4.5,
            strokeToken: 'accent',
            fillToken: 'accent',
            label: `m = ${fmtTickLabel(mOp)}`,
        });
    }

    const xTicks = [0, 0.2, 0.4, 0.6, 0.8, 1].map((v) => ({
        value: v,
        positionPx: mapLinearX(v, xDomain, box),
        label: fmtTickLabel(v),
    }));
    const yTicks = computeNiceLinearTicks(yDomain[0], yDomain[1], 5).map((v) => ({
        value: v,
        positionPx: mapLinearY(v, yDomain, box),
        label: fmtTickLabel(v),
    }));
    const gridlines: SvgGridline[] = yTicks.map((t) => ({
        orientation: 'horizontal',
        dataValue: t.value,
        positionPx: t.positionPx,
        kind: t.value === 0 ? 'zero-axis' : 'major',
    }));

    return Object.freeze({
        valid: true,
        kind: 'callen-callen',
        title: 'Callen-Callen Thermal Power-Law Scaling',
        ariaLabel: `Callen-Callen scaling of anisotropy (m^${pK}), exchange (m^${pA}), and chiral stability parameter kappa(m)`,
        width,
        height,
        viewBox: `0 0 ${width} ${height}`,
        plotBox: box,
        xScale: 'linear',
        xDomain,
        yDomain,
        xAxisLabel: 'Reduced Magnetization m = M_s(T) / M_s(0)',
        yAxisLabel: 'Normalized Scaling Ratio / kappa(m)',
        xTicks: Object.freeze(xTicks),
        yTicks: Object.freeze(yTicks),
        gridlines: Object.freeze(gridlines),
        referenceLines: Object.freeze(referenceLines),
        series: Object.freeze(series),
        markers: Object.freeze(markers),
    });
}

// ---------------------------------------------------------------------------
// 5. Skyrmion Variational Energy Landscape E(R) with Minima & Barrier Markers
// ---------------------------------------------------------------------------

export type SkyrmionEnergyPlotUnit = 'kBT300' | 'dimless-tA' | 'J';

export interface SkyrmionEnergyPlotInput {
    readonly solverResult: SkyrmionSolverResult | null;
    readonly selectedBranchIndex?: number;
    readonly energyUnit?: SkyrmionEnergyPlotUnit;
    readonly xScale?: 'log10' | 'linear';
    readonly width?: number;
    readonly height?: number;
}

const K_B_T300_J = 1.380649e-23 * 300;

export function buildSkyrmionEnergyPlot(input: SkyrmionEnergyPlotInput): SvgPlotDocument {
    const res = input.solverResult;
    const energyUnit: SkyrmionEnergyPlotUnit = input.energyUnit ?? 'kBT300';
    const yLabel =
        energyUnit === 'kBT300'
            ? 'Isolated Energy E(R) [k_B T_300]'
            : energyUnit === 'dimless-tA'
              ? 'Reduced Energy E(R) / (t * A)'
              : 'Isolated Energy E(R) [J]';

    if (!res || res.energyLandscape.length < 2) {
        return buildEmptyPlot({
            kind: 'skyrmion-energy',
            title: 'Skyrmion Variational Energy Landscape E(R)',
            xAxisLabel: 'Skyrmion Radius R_Sk [nm]',
            yAxisLabel: yLabel,
            reason:
                res?.status === 'invalid'
                    ? 'Solver parameters are invalid or lack a confining energy scale.'
                    : 'Run the Skyrmion Variational Solver to plot E(R).',
            ...(input.width !== undefined ? { width: input.width } : {}),
            ...(input.height !== undefined ? { height: input.height } : {}),
        });
    }

    const width = input.width ?? DEFAULT_SVG_WIDTH;
    const height = input.height ?? DEFAULT_SVG_HEIGHT;
    const box = buildPlotBox(width, height);

    const convertE = (eDimless: number, eJ: number): number => {
        if (energyUnit === 'dimless-tA') return normalizeZero(eDimless);
        if (energyUnit === 'J') return normalizeZero(eJ);
        return normalizeZero(eJ / K_B_T300_J);
    };

    const rawPts: Array<{ rNm: number; eVal: number }> = [];
    for (const pt of res.energyLandscape) {
        const rNm = pt.R * 1e9;
        const eVal = convertE(pt.E_dimless, pt.E_J);
        if (isPositiveFinite(rNm) && isFiniteNumber(eVal)) {
            rawPts.push({ rNm: normalizeZero(rNm), eVal });
        }
    }

    if (rawPts.length < 2) {
        return buildEmptyPlot({
            kind: 'skyrmion-energy',
            title: 'Skyrmion Variational Energy Landscape E(R)',
            xAxisLabel: 'Skyrmion Radius R_Sk [nm]',
            yAxisLabel: yLabel,
            reason: 'No finite E(R) landscape points available.',
            width,
            height,
        });
    }

    rawPts.sort((a, b) => a.rNm - b.rNm);
    const rMin = rawPts[0]!.rNm;
    const rMax = rawPts[rawPts.length - 1]!.rNm;
    const useLogX = (input.xScale ?? 'log10') === 'log10' && rMax / rMin >= 2.5;
    const xScaleMode: 'linear' | 'log10' = useLogX ? 'log10' : 'linear';

    let eMin = Math.min(0, ...rawPts.map((p) => p.eVal));
    let eMax = Math.max(0, ...rawPts.map((p) => p.eVal));
    for (const m of res.minima) {
        const em = convertE(m.energy.totalDimless, m.energy.totalJ);
        if (isFiniteNumber(em)) {
            if (em < eMin) eMin = em;
            if (em > eMax) eMax = em;
        }
    }
    for (const b of res.barriers) {
        const eb = convertE(b.E_dimless, b.E_J);
        if (isFiniteNumber(eb)) {
            if (eb < eMin) eMin = eb;
            if (eb > eMax) eMax = eb;
        }
    }

    // Clamp extreme small-R exchange divergence blow-up at top of plot so barrier & minima stay legible
    if (res.minima.length > 0) {
        const interestingValues: number[] = [0];
        for (const m of res.minima) {
            const vm = convertE(m.energy.totalDimless, m.energy.totalJ);
            if (isFiniteNumber(vm)) interestingValues.push(vm);
        }
        for (const b of res.barriers) {
            const vb = convertE(b.E_dimless, b.E_J);
            if (isFiniteNumber(vb)) interestingValues.push(vb);
        }
        const maxInteresting = Math.max(...interestingValues);
        const minInteresting = Math.min(...interestingValues);
        const interestingSpan = Math.max(Math.abs(maxInteresting - minInteresting), Math.abs(maxInteresting), 1e-12);
        const softCap = maxInteresting + 2.5 * interestingSpan;
        if (Number.isFinite(softCap) && eMax > softCap && softCap > eMin) {
            eMax = softCap;
        }
    }

    const xDomain: readonly [number, number] = useLogX
        ? Object.freeze([rMin, rMax])
        : Object.freeze(ensureNonDegenerateDomain(rMin, rMax, 0.02));
    const yDomain = Object.freeze(ensureNonDegenerateDomain(eMin, eMax, 0.08));

    const mapX = (rNm: number): number =>
        useLogX ? mapLog10X(rNm, xDomain, box) : mapLinearX(rNm, xDomain, box);

    const seriesPts: SvgPoint2D[] = rawPts.map((p) => ({
        xData: p.rNm,
        yData: p.eVal,
        xPx: mapX(p.rNm),
        yPx: mapLinearY(Math.min(yDomain[1], Math.max(yDomain[0], p.eVal)), yDomain, box),
    }));

    const selectedIdx = input.selectedBranchIndex ?? 0;
    const markers: SvgPlotMarker[] = [];

    for (let i = 0; i < res.minima.length; i++) {
        const m = res.minima[i]!;
        const rNm = normalizeZero(m.R_Sk * 1e9);
        const eVal = convertE(m.energy.totalDimless, m.energy.totalJ);
        if (isPositiveFinite(rNm) && isFiniteNumber(eVal)) {
            const isSelected = i === selectedIdx;
            markers.push({
                id: `min-${i}`,
                kind: isSelected ? 'selected-minimum' : 'minimum',
                shape: 'circle',
                xData: rNm,
                yData: eVal,
                xPx: mapX(rNm),
                yPx: mapLinearY(eVal, yDomain, box),
                radiusPx: isSelected ? 5 : 4,
                strokeToken: 'accent',
                fillToken: isSelected ? 'accent' : 'background',
                label: `R_Sk = ${fmtTickLabel(rNm)} nm`,
            });
        }
    }

    for (let i = 0; i < res.barriers.length; i++) {
        const b = res.barriers[i]!;
        const rNm = normalizeZero(b.R_barrier * 1e9);
        const eVal = convertE(b.E_dimless, b.E_J);
        if (isPositiveFinite(rNm) && isFiniteNumber(eVal)) {
            const dE =
                energyUnit === 'dimless-tA'
                    ? `${fmtTickLabel(b.deltaESmallToLargeDimless)} t*A`
                    : energyUnit === 'J'
                      ? `${fmtTickLabel(normalizeZero(b.deltaESmallToLargeKBT300 * K_B_T300_J))} J`
                      : `${fmtTickLabel(b.deltaESmallToLargeKBT300)} k_B T`;
            markers.push({
                id: `barrier-${i}`,
                kind: 'barrier',
                shape: 'diamond',
                xData: rNm,
                yData: eVal,
                xPx: mapX(rNm),
                yPx: mapLinearY(eVal, yDomain, box),
                radiusPx: 4.5,
                strokeToken: 'foreground',
                fillToken: 'background',
                label: `Barrier (${dE})`,
            });
        }
    }

    const xTickVals = useLogX
        ? computeLog10Ticks(xDomain[0], xDomain[1])
        : computeNiceLinearTicks(xDomain[0], xDomain[1], 6);
    const xTicks = xTickVals.map((v) => ({
        value: v,
        positionPx: mapX(v),
        label: fmtTickLabel(v),
    }));
    const yTicks = computeNiceLinearTicks(yDomain[0], yDomain[1], 5).map((v) => ({
        value: v,
        positionPx: mapLinearY(v, yDomain, box),
        label: fmtTickLabel(v),
    }));
    const gridlines: SvgGridline[] = yTicks.map((t) => ({
        orientation: 'horizontal',
        dataValue: t.value,
        positionPx: t.positionPx,
        kind: t.value === 0 ? 'zero-axis' : 'major',
    }));

    const referenceLines: SvgReferenceLine[] = [];
    if (yDomain[0] <= 0 && yDomain[1] >= 0) {
        referenceLines.push({
            id: 'e-zero-bg',
            orientation: 'horizontal',
            dataValue: 0,
            positionPx: mapLinearY(0, yDomain, box),
            strokeToken: 'muted',
            dashStyle: 'dashed',
            label: 'E = 0 (uniform FM)',
        });
    }

    const doc: SvgPlotDocument = {
        valid: true,
        kind: 'skyrmion-energy',
        title: `Skyrmion Variational Energy Landscape (${res.status})`,
        ariaLabel: `Skyrmion energy E(R) landscape with ${res.minima.length} equilibrium minima and ${res.barriers.length} barriers`,
        width,
        height,
        viewBox: `0 0 ${width} ${height}`,
        plotBox: box,
        xScale: xScaleMode,
        xDomain,
        yDomain,
        xAxisLabel: 'Skyrmion Radius R_Sk [nm]',
        yAxisLabel: yLabel,
        xTicks: Object.freeze(xTicks),
        yTicks: Object.freeze(yTicks),
        gridlines: Object.freeze(gridlines),
        referenceLines: Object.freeze(referenceLines),
        series: Object.freeze<SvgPlotSeries[]>([
            {
                id: 'skyrmion-e-r',
                label: 'E(R)',
                strokeToken: 'accent',
                strokeWidth: 2.2,
                dashStyle: 'solid',
                pathD: buildPathD(seriesPts),
                points: Object.freeze(seriesPts),
            },
        ]),
        markers: Object.freeze(markers),
    };
    return Object.freeze(doc);
}

// ---------------------------------------------------------------------------
// 6. Skyrmion Variational Radial Spin Profile m_z(r), m_r(r), m_phi(r)
// ---------------------------------------------------------------------------

export interface SkyrmionRadialProfilePlotInput {
    readonly profile: readonly RadialProfileSample[];
    readonly R_Sk_m?: number | null;
    readonly branchLabel?: string;
    readonly width?: number;
    readonly height?: number;
}

export function buildSkyrmionRadialProfilePlot(
    input: SkyrmionRadialProfilePlotInput,
): SvgPlotDocument {
    if (!input.profile || input.profile.length < 2) {
        return buildEmptyPlot({
            kind: 'skyrmion-radial',
            title: 'Skyrmion Radial Spin Profile m_z(r)',
            xAxisLabel: 'Radius r [nm]',
            yAxisLabel: 'Magnetization Component',
            reason: 'No converged equilibrium skyrmion branch available for radial profile.',
            ...(input.width !== undefined ? { width: input.width } : {}),
            ...(input.height !== undefined ? { height: input.height } : {}),
        });
    }

    const width = input.width ?? DEFAULT_SVG_WIDTH;
    const height = input.height ?? DEFAULT_SVG_HEIGHT;
    const box = buildPlotBox(width, height);

    const rMaxNm = normalizeZero(input.profile[input.profile.length - 1]!.r * 1e9);
    if (!isPositiveFinite(rMaxNm)) {
        return buildEmptyPlot({
            kind: 'skyrmion-radial',
            title: 'Skyrmion Radial Spin Profile m_z(r)',
            xAxisLabel: 'Radius r [nm]',
            yAxisLabel: 'Magnetization Component',
            reason: 'Radial coordinate range is invalid.',
            width,
            height,
        });
    }

    const xDomain: readonly [number, number] = Object.freeze([0, rMaxNm]);
    const yDomain: readonly [number, number] = Object.freeze([-1.08, 1.08]);

    const mzPts: SvgPoint2D[] = [];
    const mrPts: SvgPoint2D[] = [];
    const mphiPts: SvgPoint2D[] = [];
    let maxAbsMr = 0;
    let maxAbsMphi = 0;

    for (const s of input.profile) {
        const rNm = normalizeZero(s.r * 1e9);
        const xPx = mapLinearX(rNm, xDomain, box);
        mzPts.push({
            xData: rNm,
            yData: s.mz,
            xPx,
            yPx: mapLinearY(s.mz, yDomain, box),
        });
        mrPts.push({
            xData: rNm,
            yData: s.mRadial,
            xPx,
            yPx: mapLinearY(s.mRadial, yDomain, box),
        });
        mphiPts.push({
            xData: rNm,
            yData: s.mAzimuthal,
            xPx,
            yPx: mapLinearY(s.mAzimuthal, yDomain, box),
        });
        if (Math.abs(s.mRadial) > maxAbsMr) maxAbsMr = Math.abs(s.mRadial);
        if (Math.abs(s.mAzimuthal) > maxAbsMphi) maxAbsMphi = Math.abs(s.mAzimuthal);
    }

    const series: SvgPlotSeries[] = [
        {
            id: 'sk-mz',
            label: 'm_z(r)',
            strokeToken: 'accent',
            strokeWidth: 2.2,
            dashStyle: 'solid',
            pathD: buildPathD(mzPts),
            points: Object.freeze(mzPts),
        },
    ];
    if (maxAbsMr > 1e-4) {
        series.push({
            id: 'sk-mr',
            label: 'm_r(r) (Neel)',
            strokeToken: 'foreground',
            strokeWidth: 1.6,
            dashStyle: 'dashed',
            pathD: buildPathD(mrPts),
            points: Object.freeze(mrPts),
        });
    }
    if (maxAbsMphi > 1e-4) {
        series.push({
            id: 'sk-mphi',
            label: 'm_phi(r) (Bloch)',
            strokeToken: 'muted',
            strokeWidth: 1.6,
            dashStyle: 'dotted',
            pathD: buildPathD(mphiPts),
            points: Object.freeze(mphiPts),
        });
    }

    const referenceLines: SvgReferenceLine[] = [
        {
            id: 'mz-zero',
            orientation: 'horizontal',
            dataValue: 0,
            positionPx: mapLinearY(0, yDomain, box),
            strokeToken: 'muted',
            dashStyle: 'dotted',
        },
    ];
    const markers: SvgPlotMarker[] = [];

    if (input.R_Sk_m !== undefined && input.R_Sk_m !== null && isPositiveFinite(input.R_Sk_m)) {
        const rSkNm = normalizeZero(input.R_Sk_m * 1e9);
        if (rSkNm <= rMaxNm) {
            referenceLines.push({
                id: 'r-sk',
                orientation: 'vertical',
                dataValue: rSkNm,
                positionPx: mapLinearX(rSkNm, xDomain, box),
                strokeToken: 'muted',
                dashStyle: 'dashed',
                label: `R_Sk = ${fmtTickLabel(rSkNm)} nm`,
            });
            markers.push({
                id: 'r-sk-zero',
                kind: 'selected-minimum',
                shape: 'circle',
                xData: rSkNm,
                yData: 0,
                xPx: mapLinearX(rSkNm, xDomain, box),
                yPx: mapLinearY(0, yDomain, box),
                radiusPx: 4,
                strokeToken: 'accent',
                fillToken: 'accent',
            });
        }
    }

    const xTicks = computeNiceLinearTicks(xDomain[0], xDomain[1], 6).map((v) => ({
        value: v,
        positionPx: mapLinearX(v, xDomain, box),
        label: fmtTickLabel(v),
    }));
    const yTicks = [-1, -0.5, 0, 0.5, 1].map((v) => ({
        value: v,
        positionPx: mapLinearY(v, yDomain, box),
        label: fmtTickLabel(v),
    }));

    const titleSuffix = input.branchLabel ? ` (${input.branchLabel})` : '';
    const gridlines: SvgGridline[] = yTicks.map((t) => ({
        orientation: 'horizontal',
        dataValue: t.value,
        positionPx: t.positionPx,
        kind: t.value === 0 ? 'zero-axis' : 'major',
    }));
    const doc: SvgPlotDocument = {
        valid: true,
        kind: 'skyrmion-radial',
        title: `Skyrmion Radial Profile m(r)${titleSuffix}`,
        ariaLabel: `Skyrmion radial magnetization profile${titleSuffix}`,
        width,
        height,
        viewBox: `0 0 ${width} ${height}`,
        plotBox: box,
        xScale: 'linear',
        xDomain,
        yDomain,
        xAxisLabel: 'Radial Coordinate r [nm]',
        yAxisLabel: 'Normalized Spin Component m',
        xTicks: Object.freeze(xTicks),
        yTicks: Object.freeze(yTicks),
        gridlines: Object.freeze(gridlines),
        referenceLines: Object.freeze(referenceLines),
        series: Object.freeze(series),
        markers: Object.freeze(markers),
    };
    return Object.freeze(doc);
}

// ---------------------------------------------------------------------------
// 7. Pure-TS SVG XML Serializer (In-DOM CSS Variables & Standalone Publication .svg)
// ---------------------------------------------------------------------------

export function escapeXml(raw: string): string {
    return raw
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function resolveColorToken(
    token: SvgStrokeToken | 'background',
    palette: ResolvedSvgPalette,
): string {
    switch (token) {
        case 'accent':
            return palette.accent;
        case 'foreground':
            return palette.foreground;
        case 'muted':
            return palette.muted;
        case 'border':
            return palette.border;
        case 'background':
            return palette.background;
    }
}

function dashArrayAttr(style: SvgDashStyle): string {
    if (style === 'dashed') return ' stroke-dasharray="6 4"';
    if (style === 'dotted') return ' stroke-dasharray="2 3"';
    return '';
}

export interface RenderSvgStringOptions {
    /** Include `<?xml version="1.0" encoding="UTF-8"?>` header (default `true` for standalone `.svg`). */
    readonly xmlDeclaration?: boolean;
    /** Include solid background `<rect>` (default `true` for standalone publication `.svg`). */
    readonly includeBackgroundRect?: boolean;
    /** Color palette (`CSS_VAR_SVG_PALETTE` for live DOM theming; `PUBLICATION_LIGHT_SVG_PALETTE` for standalone export). */
    readonly palette?: ResolvedSvgPalette;
    /** Embed visible header block (chart title, optional parameter subtitle, and vector series legend) above plot box. */
    readonly includeHeaderAndLegend?: boolean;
    /** Optional concise active parameter summary line rendered below the chart title when `includeHeaderAndLegend` is active. */
    readonly subtitle?: string;
    /** Optional localized chart title override for publication headers. */
    readonly titleOverride?: string;
}

function measureVisualCharUnits(text: string): number {
    let total = 0;
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        // Full-width CJK / East Asian characters occupy ~1.85 ASCII character cells
        if (
            (code >= 0x2e80 && code <= 0x9fff) ||
            (code >= 0xf900 && code <= 0xfaff) ||
            (code >= 0xff00 && code <= 0xffef)
        ) {
            total += 1.85;
        } else {
            total += 1;
        }
    }
    return total;
}

/**
 * Wraps header/subtitle/legend text onto multiple lines within `maxUnits` ASCII-equivalent
 * visual width, preferring `' | '` clause breaks, then whitespace, then character boundaries.
 */
export function wrapSvgHeaderText(rawText: string, maxUnits: number): readonly string[] {
    const trimmed = rawText.trim();
    if (trimmed.length === 0) return [];
    const safeMax = Math.max(16, maxUnits);
    if (measureVisualCharUnits(trimmed) <= safeMax) {
        return [trimmed];
    }

    const wrapSingleSegment = (seg: string): string[] => {
        if (measureVisualCharUnits(seg) <= safeMax) return [seg];
        const words = seg.split(/\s+/).filter((w) => w.length > 0);
        const out: string[] = [];
        let cur = '';
        const pushHardWrapped = (token: string): void => {
            let chunk = '';
            for (const ch of token) {
                if (chunk.length > 0 && measureVisualCharUnits(chunk + ch) > safeMax) {
                    out.push(chunk);
                    chunk = ch;
                } else {
                    chunk += ch;
                }
            }
            if (chunk.length > 0) {
                cur = chunk;
            }
        };
        for (const w of words) {
            if (cur.length === 0) {
                if (measureVisualCharUnits(w) <= safeMax) {
                    cur = w;
                } else {
                    pushHardWrapped(w);
                }
            } else if (measureVisualCharUnits(`${cur} ${w}`) <= safeMax) {
                cur = `${cur} ${w}`;
            } else {
                out.push(cur);
                cur = '';
                if (measureVisualCharUnits(w) <= safeMax) {
                    cur = w;
                } else {
                    pushHardWrapped(w);
                }
            }
        }
        if (cur.length > 0) out.push(cur);
        return out;
    };

    const pipeClauses = trimmed
        .split(/\s*\|\s*/)
        .map((c) => c.trim())
        .filter((c) => c.length > 0);

    if (pipeClauses.length <= 1) {
        return wrapSingleSegment(trimmed);
    }

    const lines: string[] = [];
    let current = '';
    for (const clause of pipeClauses) {
        if (current.length === 0) {
            if (measureVisualCharUnits(clause) <= safeMax) {
                current = clause;
            } else {
                const sub = wrapSingleSegment(clause);
                for (let i = 0; i < sub.length - 1; i++) lines.push(sub[i]!);
                current = sub[sub.length - 1] ?? '';
            }
        } else {
            const joined = `${current} | ${clause}`;
            if (measureVisualCharUnits(joined) <= safeMax) {
                current = joined;
            } else {
                lines.push(current);
                if (measureVisualCharUnits(clause) <= safeMax) {
                    current = clause;
                } else {
                    const sub = wrapSingleSegment(clause);
                    for (let i = 0; i < sub.length - 1; i++) lines.push(sub[i]!);
                    current = sub[sub.length - 1] ?? '';
                }
            }
        }
    }
    if (current.length > 0) {
        lines.push(current);
    }
    return lines;
}

/**
 * Serializes any `SvgPlotDocument` into a valid, XML-escaped `<svg>` document string.
 */
export function renderSvgPlotToString(
    doc: SvgPlotDocument,
    options?: RenderSvgStringOptions,
): string {
    const palette = options?.palette ?? PUBLICATION_LIGHT_SVG_PALETTE;
    const includeXml = options?.xmlDeclaration !== false;
    const includeBg = options?.includeBackgroundRect !== false;
    const embedHeader = options?.includeHeaderAndLegend === true;
    const resolvedTitle = options?.titleOverride?.trim() || doc.title;
    const subtitleText = options?.subtitle?.trim() ?? '';
    const hasSeriesLegend = doc.valid && doc.series.length > 0;
    const totalWidth = doc.width;
    const b = doc.plotBox;

    // Conservative horizontal character-unit budgets within `[b.left, totalWidth - 24]`
    const availPx = Math.max(240, totalWidth - b.left - 24);
    const maxTitleUnits = Math.floor(availPx / 8.6);
    const maxSubtitleUnits = Math.floor(availPx / 6.6);
    const titleLines = embedHeader ? wrapSvgHeaderText(resolvedTitle, maxTitleUnits) : [];
    const subtitleLines =
        embedHeader && subtitleText.length > 0
            ? wrapSvgHeaderText(subtitleText, maxSubtitleUnits)
            : [];

    interface LegendItemPlacement {
        readonly series: SvgPlotSeries;
        readonly x: number;
        readonly row: number;
    }
    const legendPlacements: LegendItemPlacement[] = [];
    let legendRowCount = 0;
    if (embedHeader && hasSeriesLegend) {
        const rightLimit = totalWidth - 24;
        let curX = b.left;
        let curRow = 0;
        for (const s of doc.series) {
            const itemW = 34 + Math.max(4, measureVisualCharUnits(s.label)) * 6.9;
            if (curX > b.left && curX + itemW > rightLimit) {
                curRow += 1;
                curX = b.left;
            }
            legendPlacements.push({ series: s, x: curX, row: curRow });
            curX += itemW;
        }
        legendRowCount = curRow + 1;
    }

    let headerOffset = 0;
    if (embedHeader) {
        headerOffset = 12 + titleLines.length * 18;
        if (subtitleLines.length > 0) {
            headerOffset += 4 + subtitleLines.length * 15;
        }
        if (legendRowCount > 0) {
            headerOffset += 6 + legendRowCount * 18;
        }
    }

    const totalHeight = doc.height + headerOffset;
    const effectiveViewBox =
        headerOffset > 0 ? `0 0 ${totalWidth} ${totalHeight}` : doc.viewBox;

    const lines: string[] = [];
    if (includeXml) {
        lines.push('<?xml version="1.0" encoding="UTF-8"?>');
    }
    lines.push(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${escapeXml(effectiveViewBox)}" width="${totalWidth}" height="${totalHeight}" role="img" aria-label="${escapeXml(doc.ariaLabel)}">`,
    );
    lines.push(`  <title>${escapeXml(resolvedTitle)}</title>`);

    if (includeBg) {
        lines.push(
            `  <rect x="0" y="0" width="${totalWidth}" height="${totalHeight}" fill="${escapeXml(palette.background)}" />`,
        );
    }

    if (embedHeader) {
        let cursorY = 6;
        for (const tLine of titleLines) {
            cursorY += 18;
            lines.push(
                `  <text x="${b.left}" y="${cursorY}" fill="${escapeXml(palette.foreground)}" font-family="${escapeXml(palette.fontSans)}" font-size="14" font-weight="600">${escapeXml(tLine)}</text>`,
            );
        }
        if (subtitleLines.length > 0) {
            cursorY += 4;
            for (const sLine of subtitleLines) {
                cursorY += 15;
                lines.push(
                    `  <text x="${b.left}" y="${cursorY}" fill="${escapeXml(palette.muted)}" font-family="${escapeXml(palette.fontMono)}" font-size="10.5">${escapeXml(sLine)}</text>`,
                );
            }
        }
        if (legendPlacements.length > 0) {
            const baseLegendY = cursorY + 20;
            lines.push('  <g data-svg-legend="true">');
            for (const item of legendPlacements) {
                const s = item.series;
                const rowY = baseLegendY + item.row * 18;
                const col = escapeXml(resolveColorToken(s.strokeToken, palette));
                const dash = dashArrayAttr(s.dashStyle);
                const lineY = fmtPx(rowY - 4);
                lines.push(
                    `    <line x1="${fmtPx(item.x)}" y1="${lineY}" x2="${fmtPx(item.x + 18)}" y2="${lineY}" stroke="${col}" stroke-width="${Math.max(1.8, s.strokeWidth)}" stroke-linecap="round"${dash} />`,
                );
                lines.push(
                    `    <text x="${fmtPx(item.x + 23)}" y="${rowY}" fill="${escapeXml(palette.foreground)}" font-family="${escapeXml(palette.fontMono)}" font-size="11">${escapeXml(s.label)}</text>`,
                );
            }
            lines.push('  </g>');
        }
    }

    if (headerOffset > 0) {
        lines.push(`  <g transform="translate(0 ${headerOffset})">`);
    }

    if (!doc.valid) {
        const cx = fmtPx(doc.width * 0.5);
        const cy = fmtPx(doc.height * 0.5);
        lines.push(
            `  <rect x="${b.left}" y="${b.top}" width="${b.width}" height="${b.height}" fill="none" stroke="${escapeXml(palette.border)}" stroke-width="1" />`,
        );
        lines.push(
            `  <text x="${cx}" y="${cy}" text-anchor="middle" fill="${escapeXml(palette.muted)}" font-family="${escapeXml(palette.fontSans)}" font-size="12">${escapeXml(doc.emptyReason ?? 'No plot data')}</text>`,
        );
        if (headerOffset > 0) {
            lines.push('  </g>');
        }
        lines.push('</svg>');
        return lines.join('\n');
    }

    // Gridlines
    for (const g of doc.gridlines) {
        const opacity = g.kind === 'dx-cell' ? ' stroke-opacity="0.45"' : '';
        if (g.orientation === 'vertical') {
            lines.push(
                `  <line x1="${g.positionPx}" y1="${b.top}" x2="${g.positionPx}" y2="${b.bottom}" stroke="${escapeXml(palette.border)}" stroke-width="1"${opacity} />`,
            );
        } else {
            lines.push(
                `  <line x1="${b.left}" y1="${g.positionPx}" x2="${b.right}" y2="${g.positionPx}" stroke="${escapeXml(palette.border)}" stroke-width="1"${opacity} />`,
            );
        }
    }

    // Reference lines & labels
    for (const r of doc.referenceLines) {
        const col = escapeXml(resolveColorToken(r.strokeToken, palette));
        const dash = dashArrayAttr(r.dashStyle);
        if (r.orientation === 'vertical') {
            lines.push(
                `  <line x1="${r.positionPx}" y1="${b.top}" x2="${r.positionPx}" y2="${b.bottom}" stroke="${col}" stroke-width="1"${dash} />`,
            );
            if (r.label) {
                lines.push(
                    `  <text x="${fmtPx(r.positionPx + 3)}" y="${fmtPx(b.top + 12)}" fill="${escapeXml(palette.muted)}" font-family="${escapeXml(palette.fontMono)}" font-size="10">${escapeXml(r.label)}</text>`,
                );
            }
        } else {
            lines.push(
                `  <line x1="${b.left}" y1="${r.positionPx}" x2="${b.right}" y2="${r.positionPx}" stroke="${col}" stroke-width="1"${dash} />`,
            );
            if (r.label) {
                lines.push(
                    `  <text x="${fmtPx(b.right - 4)}" y="${fmtPx(r.positionPx - 4)}" text-anchor="end" fill="${escapeXml(palette.muted)}" font-family="${escapeXml(palette.fontMono)}" font-size="10">${escapeXml(r.label)}</text>`,
                );
            }
        }
    }

    // Plot frame
    lines.push(
        `  <rect x="${b.left}" y="${b.top}" width="${b.width}" height="${b.height}" fill="none" stroke="${escapeXml(palette.border)}" stroke-width="1" />`,
    );

    // Series paths
    for (const s of doc.series) {
        if (!s.pathD) continue;
        const col = escapeXml(resolveColorToken(s.strokeToken, palette));
        const dash = dashArrayAttr(s.dashStyle);
        lines.push(
            `  <path d="${escapeXml(s.pathD)}" fill="none" stroke="${col}" stroke-width="${s.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dash} />`,
        );
    }

    // Markers & labels
    for (const m of doc.markers) {
        const stroke = escapeXml(resolveColorToken(m.strokeToken, palette));
        const fill = escapeXml(resolveColorToken(m.fillToken, palette));
        const r = m.radiusPx;
        if (m.shape === 'diamond') {
            const pts = `${fmtPx(m.xPx)},${fmtPx(m.yPx - r)} ${fmtPx(m.xPx + r)},${fmtPx(m.yPx)} ${fmtPx(m.xPx)},${fmtPx(m.yPx + r)} ${fmtPx(m.xPx - r)},${fmtPx(m.yPx)}`;
            lines.push(
                `  <polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="1.5" />`,
            );
        } else if (m.shape === 'square') {
            lines.push(
                `  <rect x="${fmtPx(m.xPx - r)}" y="${fmtPx(m.yPx - r)}" width="${fmtPx(2 * r)}" height="${fmtPx(2 * r)}" fill="${fill}" stroke="${stroke}" stroke-width="1.5" />`,
            );
        } else {
            lines.push(
                `  <circle cx="${m.xPx}" cy="${m.yPx}" r="${m.radiusPx}" fill="${fill}" stroke="${stroke}" stroke-width="1.5" />`,
            );
        }
        if (m.label) {
            lines.push(
                `  <text x="${fmtPx(m.xPx + r + 3)}" y="${fmtPx(m.yPx - 3)}" fill="${escapeXml(palette.foreground)}" font-family="${escapeXml(palette.fontMono)}" font-size="10">${escapeXml(m.label)}</text>`,
            );
        }
    }

    // X ticks & labels
    for (const t of doc.xTicks) {
        lines.push(
            `  <line x1="${t.positionPx}" y1="${b.bottom}" x2="${t.positionPx}" y2="${fmtPx(b.bottom + 4)}" stroke="${escapeXml(palette.foreground)}" stroke-width="1" />`,
        );
        lines.push(
            `  <text x="${t.positionPx}" y="${fmtPx(b.bottom + 17)}" text-anchor="middle" fill="${escapeXml(palette.muted)}" font-family="${escapeXml(palette.fontMono)}" font-size="11">${escapeXml(t.label)}</text>`,
        );
    }

    // Y ticks & labels
    for (const t of doc.yTicks) {
        lines.push(
            `  <line x1="${fmtPx(b.left - 4)}" y1="${t.positionPx}" x2="${b.left}" y2="${t.positionPx}" stroke="${escapeXml(palette.foreground)}" stroke-width="1" />`,
        );
        lines.push(
            `  <text x="${fmtPx(b.left - 8)}" y="${fmtPx(t.positionPx + 3.5)}" text-anchor="end" fill="${escapeXml(palette.muted)}" font-family="${escapeXml(palette.fontMono)}" font-size="11">${escapeXml(t.label)}</text>`,
        );
    }

    // Axis titles
    const xTitleX = fmtPx(b.left + b.width * 0.5);
    const xTitleY = fmtPx(doc.height - 10);
    lines.push(
        `  <text x="${xTitleX}" y="${xTitleY}" text-anchor="middle" fill="${escapeXml(palette.foreground)}" font-family="${escapeXml(palette.fontSans)}" font-size="12" font-weight="600">${escapeXml(doc.xAxisLabel)}</text>`,
    );

    const yTitleX = 16;
    const yTitleY = fmtPx(b.top + b.height * 0.5);
    lines.push(
        `  <text x="${yTitleX}" y="${yTitleY}" text-anchor="middle" transform="rotate(-90 ${yTitleX} ${yTitleY})" fill="${escapeXml(palette.foreground)}" font-family="${escapeXml(palette.fontSans)}" font-size="12" font-weight="600">${escapeXml(doc.yAxisLabel)}</text>`,
    );

    if (headerOffset > 0) {
        lines.push('  </g>');
    }

    lines.push('</svg>');
    return lines.join('\n');
}
