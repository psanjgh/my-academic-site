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
    readonly series2: string;
    readonly series3: string;
    readonly muted: string;
    readonly border: string;
    readonly fontSans: string;
    readonly fontMono: string;
}

export const CSS_VAR_SVG_PALETTE: ResolvedSvgPalette = Object.freeze({
    background: 'var(--cf-card-bg, var(--background))',
    foreground: 'var(--foreground)',
    accent: 'var(--accent)',
    series2: 'var(--cf-plot-series-2, #b22222)',
    series3: 'var(--cf-plot-series-3, #0f766e)',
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
    series2: '#b22222',
    series3: '#0f766e',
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
    series2: '#7dd3fc',
    series3: '#6ee7b7',
    muted: RESOLVED_DARK_THEME.muted,
    border: RESOLVED_DARK_THEME.border,
    fontSans:
        'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, "PingFang SC", "Microsoft YaHei", sans-serif',
    fontMono:
        '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
});

/**
 * Resolves a distinct publication curve color for multi-series 1D plots (`Post_Processing` style:
 * primary navy/terracotta accent, secondary crimson/sky, tertiary deep-teal/mint).
 */
export function resolveSeriesColor(
    seriesIndex: number,
    strokeToken: SvgStrokeToken,
    palette: ResolvedSvgPalette,
): string {
    if (seriesIndex === 0 && strokeToken === 'accent') {
        return palette.accent;
    }
    if (seriesIndex === 1) {
        return palette.series2;
    }
    if (seriesIndex === 2) {
        return palette.series3;
    }
    switch (strokeToken) {
        case 'accent':
            return palette.accent;
        case 'foreground':
            return palette.foreground;
        case 'muted':
            return palette.muted;
        case 'border':
            return palette.border;
    }
}

/**
 * Computes midpoint minor-tick pixel positions (`n_minor = 2` subdivisions between
 * adjacent evenly spaced major ticks, clamped inside `[minPx, maxPx]`) matching
 * `Post_Processing` (`magpost/plot/core.py`) 4-sided inward minor ticks.
 */
export function computeAxisMinorTickPositions(
    majorTicks: readonly SvgAxisTick[],
    minPx: number,
    maxPx: number,
): readonly number[] {
    if (majorTicks.length < 2) {
        return Object.freeze([]);
    }
    const sorted = [...majorTicks].sort((a, b) => a.positionPx - b.positionPx);
    const stepPx = sorted[1]!.positionPx - sorted[0]!.positionPx;
    if (!Number.isFinite(stepPx) || stepPx < 14) {
        return Object.freeze([]);
    }
    // Skip log-spaced ticks whose pixel spacing varies across decades
    for (let i = 1; i < sorted.length - 1; i++) {
        const d = sorted[i + 1]!.positionPx - sorted[i]!.positionPx;
        if (Math.abs(d - stepPx) > 2.5) {
            return Object.freeze([]);
        }
    }
    const halfStep = 0.5 * stepPx;
    const out: number[] = [];
    const lo = Math.min(minPx, maxPx) + 1.5;
    const hi = Math.max(minPx, maxPx) - 1.5;
    const beforeFirst = fmtPx(sorted[0]!.positionPx - halfStep);
    if (beforeFirst >= lo && beforeFirst <= hi) {
        out.push(beforeFirst);
    }
    for (let i = 0; i < sorted.length - 1; i++) {
        const mid = fmtPx(sorted[i]!.positionPx + halfStep);
        if (mid >= lo && mid <= hi) {
            out.push(mid);
        }
    }
    const afterLast = fmtPx(sorted[sorted.length - 1]!.positionPx + halfStep);
    if (afterLast >= lo && afterLast <= hi) {
        out.push(afterLast);
    }
    return Object.freeze(out);
}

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
// 4. Callen-Callen Finite-Temperature Power-Law Scaling vs T / T_C
// ---------------------------------------------------------------------------

/** Critical exponent beta in Kuz'min / Bloch-spin-wave interpolation m(T/T_C) = [1 - (T/T_C)^(3/2)]^beta. */
export const CALLEN_REDUCED_TEMP_BETA = 0.365;

/** Evaluates reduced magnetization m(T/T_C) = [1 - (T/T_C)^(3/2)]^0.365 on t_r = T / T_C in [0, 1]. */
export function evaluateReducedMagFromTempRatio(tRatio: number): number {
    if (!Number.isFinite(tRatio) || tRatio <= 0) return 1;
    if (tRatio >= 1) return 0;
    const base = Math.max(0, 1 - Math.pow(tRatio, 1.5));
    return normalizeZero(Math.pow(base, CALLEN_REDUCED_TEMP_BETA));
}

/** Exact inverse T / T_C = [1 - m^(1 / 0.365)]^(2/3) mapping m in [0, 1] onto T / T_C in [0, 1]. */
export function evaluateTempRatioFromReducedMag(m: number): number {
    if (!Number.isFinite(m) || m >= 1) return 0;
    if (m <= 0) return 1;
    const inner = Math.max(0, 1 - Math.pow(m, 1 / CALLEN_REDUCED_TEMP_BETA));
    return normalizeZero(Math.pow(inner, 2 / 3));
}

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
            title: 'Callen-Callen Finite-Temperature Power-Law Scaling',
            xAxisLabel: 'Reduced Temperature T / T_C  (m = [1 - (T/T_C)^(3/2)]^0.365)',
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

    const d0Abs =
        baseStatics.D_abs.status === 'ok' && baseStatics.D_abs.value !== null
            ? baseStatics.D_abs.value
            : 0;
    const dN = baseStatics.demag.dN.value ?? 1;

    const nPts = Math.min(240, Math.max(60, Math.floor(input.samplePoints ?? 120)));
    const xDomain: readonly [number, number] = Object.freeze([0, 1]);

    const mRatioRaw: Array<{ tRatio: number; y: number }> = [];
    const aRatioRaw: Array<{ tRatio: number; y: number }> = [];
    const kRatioRaw: Array<{ tRatio: number; y: number }> = [];
    let kappaOneCrossTr: number | null = null;
    let kappaOneCrossM: number | null = null;
    let prevKappaDiff: number | null = null;
    let prevTr = 0;

    for (let i = 0; i < nPts; i++) {
        const tRatio = normalizeZero(i / (nPts - 1));
        const m = evaluateReducedMagFromTempRatio(tRatio);
        const rA = m === 0 ? (pA === 0 ? 1 : 0) : normalizeZero(Math.pow(m, pA));
        const rK = m === 0 ? (pK === 0 ? 1 : 0) : normalizeZero(Math.pow(m, pK));
        mRatioRaw.push({ tRatio, y: m });
        aRatioRaw.push({ tRatio, y: rA });
        kRatioRaw.push({ tRatio, y: rK });

        if (d0Abs > 0 && m > 0.02) {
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
                        const crossTr = normalizeZero(prevTr + frac * (tRatio - prevTr));
                        kappaOneCrossTr = crossTr;
                        kappaOneCrossM = evaluateReducedMagFromTempRatio(crossTr);
                    }
                    prevKappaDiff = diff;
                    prevTr = tRatio;
                }
            }
        }
    }

    // Keep yDomain strictly normalized to [0, 1.05] so kappa(T) > 1 never compresses the [0, 1] power-law curves.
    const yDomain = Object.freeze(ensureNonDegenerateDomain(0, 1.05, 0));

    const toPts = (arr: ReadonlyArray<{ tRatio: number; y: number }>): SvgPoint2D[] =>
        arr.map((p) => ({
            xData: p.tRatio,
            yData: p.y,
            xPx: mapLinearX(p.tRatio, xDomain, box),
            yPx: mapLinearY(p.y, yDomain, box),
        }));

    const mPts = toPts(mRatioRaw);
    const aPts = toPts(aRatioRaw);
    const kPts = toPts(kRatioRaw);

    const series: SvgPlotSeries[] = [
        {
            id: 'cc-ku',
            label: `K_u1(T)/K_0 = m^${fmtTickLabel(pK)}`,
            strokeToken: 'accent',
            strokeWidth: 2.2,
            dashStyle: 'solid',
            pathD: buildPathD(kPts),
            points: Object.freeze(kPts),
        },
        {
            id: 'cc-aex',
            label: `A_ex(T)/A_0 = m^${fmtTickLabel(pA)}`,
            strokeToken: 'muted',
            strokeWidth: 1.8,
            dashStyle: 'dashed',
            pathD: buildPathD(aPts),
            points: Object.freeze(aPts),
        },
        {
            id: 'cc-ms',
            label: 'M_s(T)/M_0 = m(T)',
            strokeToken: 'foreground',
            strokeWidth: 1.5,
            dashStyle: 'solid',
            pathD: buildPathD(mPts),
            points: Object.freeze(mPts),
        },
    ];

    const referenceLines: SvgReferenceLine[] = [];

    const markers: SvgPlotMarker[] = [];
    if (kappaOneCrossTr !== null && kappaOneCrossM !== null) {
        referenceLines.push({
            id: 'kappa-one-tr',
            orientation: 'vertical',
            dataValue: kappaOneCrossTr,
            positionPx: mapLinearX(kappaOneCrossTr, xDomain, box),
            strokeToken: 'muted',
            dashStyle: 'dotted',
            label: '\u03ba(T) = 1',
        });
        const crossY =
            kappaOneCrossM === 0
                ? pK === 0
                    ? 1
                    : 0
                : normalizeZero(Math.pow(kappaOneCrossM, pK));
        markers.push({
            id: 'kappa-crossover',
            kind: 'barrier',
            shape: 'diamond',
            xData: kappaOneCrossTr,
            yData: crossY,
            xPx: mapLinearX(kappaOneCrossTr, xDomain, box),
            yPx: mapLinearY(crossY, yDomain, box),
            radiusPx: 4,
            strokeToken: 'foreground',
            fillToken: 'background',
            label: `\u03ba = 1 (T/T_C = ${kappaOneCrossTr.toFixed(2)}, m = ${kappaOneCrossM.toFixed(2)})`,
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
        const trOp = evaluateTempRatioFromReducedMag(mOp);
        const yOp = normalizeZero(Math.pow(mOp, pK));
        markers.push({
            id: 'cc-active-m',
            kind: 'operating-point',
            shape: 'circle',
            xData: trOp,
            yData: yOp,
            xPx: mapLinearX(trOp, xDomain, box),
            yPx: mapLinearY(yOp, yDomain, box),
            radiusPx: 4.5,
            strokeToken: 'accent',
            fillToken: 'accent',
            label: `m = ${fmtTickLabel(mOp)} (T/T_C = ${trOp.toFixed(2)})`,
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
        title: 'Callen-Callen Finite-Temperature Power-Law Scaling',
        ariaLabel: `Callen-Callen finite-temperature scaling vs T/T_C of anisotropy (m^${pK}), exchange (m^${pA}), and magnetization m(T)`,
        width,
        height,
        viewBox: `0 0 ${width} ${height}`,
        plotBox: box,
        xScale: 'linear',
        xDomain,
        yDomain,
        xAxisLabel: 'Reduced Temperature T / T_C  (m = [1 - (T/T_C)^(3/2)]^0.365)',
        yAxisLabel: 'Normalized Scaling Ratio',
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
        title: 'Finite-Thickness Skyrmion Variational Energy Landscape E(R)',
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

export interface SvgPlacedLabel {
    readonly x: number;
    readonly y: number;
    readonly anchor: 'start' | 'end';
    readonly bbox: {
        readonly left: number;
        readonly top: number;
        readonly right: number;
        readonly bottom: number;
    };
    readonly leaderTo?: { readonly x: number; readonly y: number };
}

export interface SvgAnnotationLayout {
    readonly referenceLabels: Readonly<Record<string, SvgPlacedLabel>>;
    readonly markerLabels: Readonly<Record<string, SvgPlacedLabel>>;
}

function pointToSegmentDistSq(
    px: number,
    py: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
): number {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 1e-9) {
        const ux = px - x1;
        const uy = py - y1;
        return ux * ux + uy * uy;
    }
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const qx = x1 + t * dx;
    const qy = y1 + t * dy;
    const rx = px - qx;
    const ry = py - qy;
    return rx * rx + ry * ry;
}

function segmentsIntersect2D(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    cx: number,
    cy: number,
    dx: number,
    dy: number,
): boolean {
    const orient = (px: number, py: number, qx: number, qy: number, rx: number, ry: number): number =>
        (qx - px) * (ry - py) - (qy - py) * (rx - px);
    const o1 = orient(ax, ay, bx, by, cx, cy);
    const o2 = orient(ax, ay, bx, by, dx, dy);
    const o3 = orient(cx, cy, dx, dy, ax, ay);
    const o4 = orient(cx, cy, dx, dy, bx, by);
    return (
        ((o1 <= 0 && o2 >= 0) || (o1 >= 0 && o2 <= 0)) &&
        ((o3 <= 0 && o4 >= 0) || (o3 >= 0 && o4 <= 0))
    );
}

function rectToSegmentClearance(
    rect: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number },
    x1: number,
    y1: number,
    x2: number,
    y2: number,
): number {
    // Quick inside test on endpoints
    if (
        (x1 >= rect.left && x1 <= rect.right && y1 >= rect.top && y1 <= rect.bottom) ||
        (x2 >= rect.left && x2 <= rect.right && y2 >= rect.top && y2 <= rect.bottom)
    ) {
        return 0;
    }
    // Quick AABB reject when segment AABB is far from rect
    const segMinX = Math.min(x1, x2);
    const segMaxX = Math.max(x1, x2);
    const segMinY = Math.min(y1, y2);
    const segMaxY = Math.max(y1, y2);
    if (segMaxX < rect.left - 48 || segMinX > rect.right + 48 || segMaxY < rect.top - 48 || segMinY > rect.bottom + 48) {
        const dxOut = segMaxX < rect.left ? rect.left - segMaxX : segMinX > rect.right ? segMinX - rect.right : 0;
        const dyOut = segMaxY < rect.top ? rect.top - segMaxY : segMinY > rect.bottom ? segMinY - rect.bottom : 0;
        return Math.hypot(dxOut, dyOut);
    }
    // Edge intersection check against all 4 rectangle edges
    if (
        segmentsIntersect2D(x1, y1, x2, y2, rect.left, rect.top, rect.right, rect.top) ||
        segmentsIntersect2D(x1, y1, x2, y2, rect.right, rect.top, rect.right, rect.bottom) ||
        segmentsIntersect2D(x1, y1, x2, y2, rect.right, rect.bottom, rect.left, rect.bottom) ||
        segmentsIntersect2D(x1, y1, x2, y2, rect.left, rect.bottom, rect.left, rect.top)
    ) {
        return 0;
    }
    const dSq = Math.min(
        pointToSegmentDistSq(rect.left, rect.top, x1, y1, x2, y2),
        pointToSegmentDistSq(rect.right, rect.top, x1, y1, x2, y2),
        pointToSegmentDistSq(rect.right, rect.bottom, x1, y1, x2, y2),
        pointToSegmentDistSq(rect.left, rect.bottom, x1, y1, x2, y2),
        pointToSegmentDistSq(x1, y1, rect.left, rect.top, rect.right, rect.top),
        pointToSegmentDistSq(x1, y1, rect.right, rect.top, rect.right, rect.bottom),
        pointToSegmentDistSq(x1, y1, rect.right, rect.bottom, rect.left, rect.bottom),
        pointToSegmentDistSq(x1, y1, rect.left, rect.bottom, rect.left, rect.top),
        pointToSegmentDistSq(x2, y2, rect.left, rect.top, rect.right, rect.top),
        pointToSegmentDistSq(x2, y2, rect.right, rect.top, rect.right, rect.bottom),
        pointToSegmentDistSq(x2, y2, rect.right, rect.bottom, rect.left, rect.bottom),
        pointToSegmentDistSq(x2, y2, rect.left, rect.bottom, rect.left, rect.top),
    );
    return Math.sqrt(dSq);
}

function rectsOverlap(
    a: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number },
    b: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number },
    pad: number = 3,
): boolean {
    return !(
        a.right + pad < b.left ||
        a.left - pad > b.right ||
        a.bottom + pad < b.top ||
        a.top - pad > b.bottom
    );
}

/**
 * Deterministically places all reference-line and marker labels inside `doc.plotBox`
 * so zero label bounding boxes intersect curve polylines, markers, axes, or one another.
 */
export function computePlotAnnotationPlacements(doc: SvgPlotDocument): SvgAnnotationLayout {
    if (!doc.valid) {
        return { referenceLabels: Object.freeze({}), markerLabels: Object.freeze({}) };
    }
    const b = doc.plotBox;
    const minLeft = b.left + 5;
    const maxRight = b.right - 5;
    const minTop = b.top + 4;
    const maxBottom = b.bottom - 4;

    const curveSegments: Array<readonly [number, number, number, number]> = [];
    for (const s of doc.series) {
        const pts = s.points;
        for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[i]!;
            const p1 = pts[i + 1]!;
            curveSegments.push([p0.xPx, p0.yPx, p1.xPx, p1.yPx]);
        }
    }

    const refSegments: Array<{
        readonly id: string;
        readonly seg: readonly [number, number, number, number];
    }> = doc.referenceLines.map((r) => ({
        id: r.id,
        seg:
            r.orientation === 'vertical'
                ? [r.positionPx, b.top, r.positionPx, b.bottom]
                : [b.left, r.positionPx, b.right, r.positionPx],
    }));

    const placedBoxes: Array<{
        readonly left: number;
        readonly top: number;
        readonly right: number;
        readonly bottom: number;
    }> = [];

    const makeTextRect = (
        x: number,
        baselineY: number,
        anchor: 'start' | 'end',
        w: number,
    ): { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number } => {
        const left = anchor === 'start' ? x - 1.5 : x - w + 1.5;
        const right = anchor === 'start' ? x + w - 1.5 : x + 1.5;
        const top = baselineY - 11;
        const bottom = baselineY + 3.5;
        return { left, top, right, bottom };
    };

    const scoreRect = (
        rect: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number },
        ownRefId: string | null,
        ownMarkerId: string | null,
        prefDist: number,
    ): number => {
        if (
            rect.left < minLeft ||
            rect.right > maxRight ||
            rect.top < minTop ||
            rect.bottom > maxBottom
        ) {
            return -1e9;
        }
        for (const prev of placedBoxes) {
            if (rectsOverlap(rect, prev, 5)) {
                return -1e8;
            }
        }
        for (const m of doc.markers) {
            const mr = m.radiusPx + (m.id === ownMarkerId ? 3 : 5);
            const mBox = {
                left: m.xPx - mr,
                top: m.yPx - mr,
                right: m.xPx + mr,
                bottom: m.yPx + mr,
            };
            if (rectsOverlap(rect, mBox, 0)) {
                return -5e7;
            }
        }

        const padded = {
            left: rect.left - 3.5,
            top: rect.top - 3.5,
            right: rect.right + 3.5,
            bottom: rect.bottom + 3.5,
        };
        const ownRefPadded = {
            left: rect.left - 2,
            top: rect.top - 2,
            right: rect.right + 2,
            bottom: rect.bottom + 2,
        };

        let minCurveClear = 40;
        for (const [x1, y1, x2, y2] of curveSegments) {
            const d = rectToSegmentClearance(padded, x1, y1, x2, y2);
            if (d < minCurveClear) {
                minCurveClear = d;
                if (minCurveClear === 0) break;
            }
        }

        let minRefClear = 20;
        for (const rf of refSegments) {
            const [x1, y1, x2, y2] = rf.seg;
            const d = rectToSegmentClearance(
                rf.id === ownRefId ? ownRefPadded : padded,
                x1,
                y1,
                x2,
                y2,
            );
            if (d < minRefClear) minRefClear = d;
        }

        const curveScore = minCurveClear === 0 ? -2e6 : Math.min(minCurveClear, 26) * 20;
        const refScore = minRefClear === 0 ? -8e5 : Math.min(minRefClear, 14) * 5;
        return curveScore + refScore - prefDist * 0.22;
    };

    const refOut: Record<string, SvgPlacedLabel> = {};
    for (const r of doc.referenceLines) {
        if (!r.label) continue;
        const w = Math.ceil(measureVisualCharUnits(r.label) * 6.75) + 6;
        let best: SvgPlacedLabel | null = null;
        let bestScore = -Infinity;

        if (r.orientation === 'vertical') {
            const yFracs = [0.06, 0.14, 0.23, 0.33, 0.44, 0.56, 0.68, 0.79, 0.88, 0.94];
            const anchors: ReadonlyArray<'start' | 'end'> = ['start', 'end'];
            for (let yi = 0; yi < yFracs.length; yi++) {
                const baseY = fmtPx(b.top + 12 + yFracs[yi]! * Math.max(10, b.height - 20));
                for (const anchor of anchors) {
                    const cx = fmtPx(anchor === 'start' ? r.positionPx + 8 : r.positionPx - 8);
                    const rect = makeTextRect(cx, baseY, anchor, w);
                    const sc = scoreRect(
                        rect,
                        r.id,
                        null,
                        yi * 2 + (anchor === 'start' ? 0 : 3),
                    );
                    if (sc > bestScore) {
                        bestScore = sc;
                        best = { x: cx, y: baseY, anchor, bbox: rect };
                    }
                }
            }
        } else {
            const xCandidates: ReadonlyArray<{ readonly x: number; readonly anchor: 'start' | 'end'; readonly pen: number }> = [
                { x: fmtPx(b.right - 8), anchor: 'end', pen: 0 },
                { x: fmtPx(b.left + 8), anchor: 'start', pen: 3 },
                { x: fmtPx(b.right - 0.25 * b.width), anchor: 'end', pen: 6 },
                { x: fmtPx(b.left + 0.25 * b.width), anchor: 'start', pen: 8 },
            ];
            const yOffsets = [-7, 14, -19, 26];
            for (const xc of xCandidates) {
                for (let oi = 0; oi < yOffsets.length; oi++) {
                    const baseY = fmtPx(r.positionPx + yOffsets[oi]!);
                    const rect = makeTextRect(xc.x, baseY, xc.anchor, w);
                    const sc = scoreRect(rect, r.id, null, xc.pen + oi * 4);
                    if (sc > bestScore) {
                        bestScore = sc;
                        best = { x: xc.x, y: baseY, anchor: xc.anchor, bbox: rect };
                    }
                }
            }
        }

        if (!best) {
            const fx =
                r.orientation === 'vertical'
                    ? fmtPx(Math.min(maxRight - w, Math.max(minLeft, r.positionPx + 7)))
                    : fmtPx(maxRight);
            const fy =
                r.orientation === 'vertical'
                    ? fmtPx(b.top + 15)
                    : fmtPx(Math.max(minTop + 11, r.positionPx - 6));
            const fa: 'start' | 'end' = r.orientation === 'vertical' ? 'start' : 'end';
            best = { x: fx, y: fy, anchor: fa, bbox: makeTextRect(fx, fy, fa, w) };
        }
        placedBoxes.push(best.bbox);
        refOut[r.id] = best;
    }

    const markerOut: Record<string, SvgPlacedLabel> = {};
    for (const m of doc.markers) {
        if (!m.label) continue;
        const w = Math.ceil(measureVisualCharUnits(m.label) * 6.75) + 6;
        const rad = m.radiusPx;
        const rawCandidates: Array<{
            readonly x: number;
            readonly y: number;
            readonly anchor: 'start' | 'end';
            readonly dist: number;
        }> = [
            { x: m.xPx + rad + 6, y: m.yPx - 6, anchor: 'start', dist: 6 },
            { x: m.xPx + rad + 6, y: m.yPx + 13, anchor: 'start', dist: 8 },
            { x: m.xPx - rad - 6, y: m.yPx - 6, anchor: 'end', dist: 8 },
            { x: m.xPx - rad - 6, y: m.yPx + 13, anchor: 'end', dist: 10 },
            { x: m.xPx + rad + 8, y: m.yPx - 19, anchor: 'start', dist: 18 },
            { x: m.xPx + rad + 8, y: m.yPx + 25, anchor: 'start', dist: 20 },
            { x: m.xPx - rad - 8, y: m.yPx - 19, anchor: 'end', dist: 20 },
            { x: m.xPx - rad - 8, y: m.yPx + 25, anchor: 'end', dist: 22 },
            { x: m.xPx + rad + 16, y: m.yPx - 32, anchor: 'start', dist: 34 },
            { x: m.xPx + rad + 16, y: m.yPx + 38, anchor: 'start', dist: 36 },
            { x: m.xPx - rad - 16, y: m.yPx - 32, anchor: 'end', dist: 36 },
            { x: m.xPx - rad - 16, y: m.yPx + 38, anchor: 'end', dist: 38 },
            { x: m.xPx + rad + 26, y: m.yPx - 48, anchor: 'start', dist: 50 },
            { x: m.xPx + rad + 26, y: m.yPx + 52, anchor: 'start', dist: 52 },
            { x: m.xPx - rad - 26, y: m.yPx - 48, anchor: 'end', dist: 52 },
            { x: m.xPx - rad - 26, y: m.yPx + 52, anchor: 'end', dist: 54 },
            { x: m.xPx + rad + 14, y: m.yPx - 68, anchor: 'start', dist: 68 },
            { x: m.xPx + rad + 14, y: m.yPx + 72, anchor: 'start', dist: 72 },
            { x: m.xPx - rad - 14, y: m.yPx - 68, anchor: 'end', dist: 68 },
            { x: m.xPx - rad - 14, y: m.yPx + 72, anchor: 'end', dist: 72 },
            { x: m.xPx + rad + 14, y: m.yPx - 92, anchor: 'start', dist: 92 },
            { x: m.xPx + rad + 14, y: m.yPx + 96, anchor: 'start', dist: 96 },
            { x: m.xPx - rad - 14, y: m.yPx - 92, anchor: 'end', dist: 92 },
            { x: m.xPx - rad - 14, y: m.yPx + 96, anchor: 'end', dist: 96 },
            // Open interior quadrant fallbacks (curve-free zones on dense diagonal plots)
            { x: b.right - 10, y: b.top + 20, anchor: 'end', dist: 110 },
            { x: b.right - 10, y: b.top + 40, anchor: 'end', dist: 116 },
            { x: b.right - 10, y: b.top + 60, anchor: 'end', dist: 122 },
            { x: b.left + 10, y: b.bottom - 12, anchor: 'start', dist: 114 },
            { x: b.left + 10, y: b.bottom - 32, anchor: 'start', dist: 120 },
            { x: b.left + 10, y: b.bottom - 52, anchor: 'start', dist: 126 },
        ];

        let best: SvgPlacedLabel | null = null;
        let bestScore = -Infinity;

        for (const c of rawCandidates) {
            const clampedX =
                c.anchor === 'start'
                    ? fmtPx(Math.min(maxRight - w, Math.max(minLeft, c.x)))
                    : fmtPx(Math.min(maxRight, Math.max(minLeft + w, c.x)));
            const clampedY = fmtPx(Math.min(maxBottom - 3, Math.max(minTop + 10, c.y)));
            const rect = makeTextRect(clampedX, clampedY, c.anchor, w);
            const actualDist = Math.hypot(
                (rect.left + rect.right) * 0.5 - m.xPx,
                (rect.top + rect.bottom) * 0.5 - m.yPx,
            );
            const sc = scoreRect(rect, null, m.id, actualDist);
            if (sc > bestScore) {
                bestScore = sc;
                const needsLeader = actualDist > rad + w * 0.5 + 16;
                const nearX =
                    c.anchor === 'start'
                        ? Math.max(rect.left, Math.min(rect.right, m.xPx))
                        : Math.min(rect.right, Math.max(rect.left, m.xPx));
                const nearY = Math.max(rect.top, Math.min(rect.bottom, m.yPx));
                best = {
                    x: clampedX,
                    y: clampedY,
                    anchor: c.anchor,
                    bbox: rect,
                    ...(needsLeader ? { leaderTo: { x: fmtPx(nearX), y: fmtPx(nearY) } } : {}),
                };
            }
        }

        if (!best) {
            const fx = fmtPx(Math.min(maxRight - w, Math.max(minLeft, m.xPx + rad + 4)));
            const fy = fmtPx(Math.min(maxBottom - 3, Math.max(minTop + 10, m.yPx - 4)));
            best = { x: fx, y: fy, anchor: 'start', bbox: makeTextRect(fx, fy, 'start', w) };
        }
        placedBoxes.push(best.bbox);
        markerOut[m.id] = best;
    }

    return {
        referenceLabels: Object.freeze(refOut),
        markerLabels: Object.freeze(markerOut),
    };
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
        readonly seriesIndex: number;
        readonly x: number;
        readonly row: number;
    }
    const legendPlacements: LegendItemPlacement[] = [];
    let legendRowCount = 0;
    if (embedHeader && hasSeriesLegend) {
        const rightLimit = totalWidth - 24;
        let curX = b.left;
        let curRow = 0;
        for (let sIdx = 0; sIdx < doc.series.length; sIdx++) {
            const s = doc.series[sIdx]!;
            const itemW = 34 + Math.max(4, measureVisualCharUnits(s.label)) * 6.9;
            if (curX > b.left && curX + itemW > rightLimit) {
                curRow += 1;
                curX = b.left;
            }
            legendPlacements.push({ series: s, seriesIndex: sIdx, x: curX, row: curRow });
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
                const col = escapeXml(
                    resolveSeriesColor(item.seriesIndex, s.strokeToken, palette),
                );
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

    // Subtle interior gridlines
    for (const g of doc.gridlines) {
        const opacity =
            g.kind === 'zero-axis'
                ? ' stroke-opacity="0.7"'
                : g.kind === 'dx-cell'
                  ? ' stroke-opacity="0.4" stroke-dasharray="2 2"'
                  : ' stroke-opacity="0.38"';
        if (g.orientation === 'vertical') {
            lines.push(
                `  <line x1="${g.positionPx}" y1="${b.top}" x2="${g.positionPx}" y2="${b.bottom}" stroke="${escapeXml(palette.border)}" stroke-width="0.9"${opacity} />`,
            );
        } else {
            lines.push(
                `  <line x1="${b.left}" y1="${g.positionPx}" x2="${b.right}" y2="${g.positionPx}" stroke="${escapeXml(palette.border)}" stroke-width="0.9"${opacity} />`,
            );
        }
    }

    const annotationLayout = computePlotAnnotationPlacements(doc);

    // Reference lines & collision-resolved labels
    for (const r of doc.referenceLines) {
        const col = escapeXml(resolveColorToken(r.strokeToken, palette));
        const dash = dashArrayAttr(r.dashStyle);
        const placed = annotationLayout.referenceLabels[r.id];
        if (r.orientation === 'vertical') {
            lines.push(
                `  <line x1="${r.positionPx}" y1="${b.top}" x2="${r.positionPx}" y2="${b.bottom}" stroke="${col}" stroke-width="1"${dash} />`,
            );
        } else {
            lines.push(
                `  <line x1="${b.left}" y1="${r.positionPx}" x2="${b.right}" y2="${r.positionPx}" stroke="${col}" stroke-width="1"${dash} />`,
            );
        }
        if (r.label && placed) {
            const anchorAttr = placed.anchor === 'end' ? ' text-anchor="end"' : '';
            lines.push(
                `  <text x="${fmtPx(placed.x)}" y="${fmtPx(placed.y)}"${anchorAttr} fill="${escapeXml(palette.muted)}" stroke="${escapeXml(palette.background)}" stroke-width="3" stroke-linejoin="round" paint-order="stroke fill" font-family="${escapeXml(palette.fontMono)}" font-size="10">${escapeXml(r.label)}</text>`,
            );
        }
    }

    // Series paths (multi-curve publication color distinction)
    for (let sIdx = 0; sIdx < doc.series.length; sIdx++) {
        const s = doc.series[sIdx]!;
        if (!s.pathD) continue;
        const col = escapeXml(resolveSeriesColor(sIdx, s.strokeToken, palette));
        const dash = dashArrayAttr(s.dashStyle);
        lines.push(
            `  <path d="${escapeXml(s.pathD)}" fill="none" stroke="${col}" stroke-width="${s.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dash} />`,
        );
    }

    // Enclosed 4-sided publication box frame (`Post_Processing` four_sided = True)
    lines.push(
        `  <rect x="${b.left}" y="${b.top}" width="${b.width}" height="${b.height}" fill="none" stroke="${escapeXml(palette.foreground)}" stroke-width="1.15" />`,
    );

    // Markers & collision-resolved labels
    for (const m of doc.markers) {
        const stroke = escapeXml(resolveColorToken(m.strokeToken, palette));
        const fill = escapeXml(resolveColorToken(m.fillToken, palette));
        const r = m.radiusPx;
        const placed = annotationLayout.markerLabels[m.id];
        if (m.label && placed?.leaderTo) {
            lines.push(
                `  <line x1="${fmtPx(m.xPx)}" y1="${fmtPx(m.yPx)}" x2="${fmtPx(placed.leaderTo.x)}" y2="${fmtPx(placed.leaderTo.y)}" stroke="${escapeXml(palette.muted)}" stroke-width="0.85" stroke-dasharray="2 2" />`,
            );
        }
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
        if (m.label && placed) {
            const anchorAttr = placed.anchor === 'end' ? ' text-anchor="end"' : '';
            lines.push(
                `  <text x="${fmtPx(placed.x)}" y="${fmtPx(placed.y)}"${anchorAttr} fill="${escapeXml(palette.foreground)}" stroke="${escapeXml(palette.background)}" stroke-width="3" stroke-linejoin="round" paint-order="stroke fill" font-family="${escapeXml(palette.fontMono)}" font-size="10">${escapeXml(m.label)}</text>`,
            );
        }
    }

    // 4-sided inward-pointing major & minor ticks (`Post_Processing` inward tick convention)
    const xMinor =
        doc.xScale === 'linear'
            ? computeAxisMinorTickPositions(doc.xTicks, b.left, b.right)
            : [];
    const yMinor = computeAxisMinorTickPositions(doc.yTicks, b.top, b.bottom);

    for (const xm of xMinor) {
        lines.push(
            `  <line x1="${xm}" y1="${b.bottom}" x2="${xm}" y2="${fmtPx(b.bottom - 2.75)}" stroke="${escapeXml(palette.foreground)}" stroke-width="0.85" />`,
            `  <line x1="${xm}" y1="${b.top}" x2="${xm}" y2="${fmtPx(b.top + 2.75)}" stroke="${escapeXml(palette.foreground)}" stroke-width="0.85" />`,
        );
    }
    for (const ym of yMinor) {
        lines.push(
            `  <line x1="${b.left}" y1="${ym}" x2="${fmtPx(b.left + 2.75)}" y2="${ym}" stroke="${escapeXml(palette.foreground)}" stroke-width="0.85" />`,
            `  <line x1="${b.right}" y1="${ym}" x2="${fmtPx(b.right - 2.75)}" y2="${ym}" stroke="${escapeXml(palette.foreground)}" stroke-width="0.85" />`,
        );
    }

    // X major inward ticks (bottom & top) + bottom labels
    for (const t of doc.xTicks) {
        lines.push(
            `  <line x1="${t.positionPx}" y1="${b.bottom}" x2="${t.positionPx}" y2="${fmtPx(b.bottom - 5)}" stroke="${escapeXml(palette.foreground)}" stroke-width="1.05" />`,
            `  <line x1="${t.positionPx}" y1="${b.top}" x2="${t.positionPx}" y2="${fmtPx(b.top + 5)}" stroke="${escapeXml(palette.foreground)}" stroke-width="1.05" />`,
            `  <text x="${t.positionPx}" y="${fmtPx(b.bottom + 16)}" text-anchor="middle" fill="${escapeXml(palette.muted)}" font-family="${escapeXml(palette.fontMono)}" font-size="11">${escapeXml(t.label)}</text>`,
        );
    }

    // Y major inward ticks (left & right) + left labels
    for (const t of doc.yTicks) {
        lines.push(
            `  <line x1="${b.left}" y1="${t.positionPx}" x2="${fmtPx(b.left + 5)}" y2="${t.positionPx}" stroke="${escapeXml(palette.foreground)}" stroke-width="1.05" />`,
            `  <line x1="${b.right}" y1="${t.positionPx}" x2="${fmtPx(b.right - 5)}" y2="${t.positionPx}" stroke="${escapeXml(palette.foreground)}" stroke-width="1.05" />`,
            `  <text x="${fmtPx(b.left - 7)}" y="${fmtPx(t.positionPx + 3.5)}" text-anchor="end" fill="${escapeXml(palette.muted)}" font-family="${escapeXml(palette.fontMono)}" font-size="11">${escapeXml(t.label)}</text>`,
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
