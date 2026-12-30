/**
 * Interactive 1D SVG & 2D Canvas Charts with Click-to-Zoom Lightbox and
 * HiDPI PNG + Vector/Hybrid SVG Exporters (`ChartExportLightbox.tsx`).
 *
 * Implements Section 3.5:
 * - Click-to-Zoom Lightbox on every 1D SVG plot and 2D Spin Texture / Fresnel L-TEM
 *   canvas (`Escape` close + backdrop close + focus restoration).
 * - Export Formats: **PNG (HiDPI)** and **SVG (Vector)** ONLY (strictly zero PDF export
 *   or PDF libraries).
 *   - 1D SVG plots: native vector `.svg` and 3x HiDPI rasterized `.png`.
 *   - 2D Spin / L-TEM canvases: 1200px HiDPI `.png` and hybrid `.svg` embedding crisp
 *     unsmoothed `Nx x Ny` pixel data alongside vector frame, quiver arrows, scale bar,
 *     and legend/annotations.
 */

import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Bi, biCopy, pickBilingual } from '../../../utils/calculator/bi.ts';
import {
    THESIS_BURD_STOPS,
    computeFresnelLtemRgbaBuffer,
    computeHslColorWheelSectors,
    computeQuiverArrows,
    computeSpinTextureRgbaBuffer,
    paintFresnelLtemCanvas,
    paintSpinTextureCanvas,
    type CanvasElementLike,
    type RgbaImageBuffer,
    type SpinColormapMode,
} from '../../../utils/calculator/canvas2d.ts';
import {
    CSS_VAR_SVG_PALETTE,
    PUBLICATION_DARK_SVG_PALETTE,
    PUBLICATION_LIGHT_SVG_PALETTE,
    computeAxisMinorTickPositions,
    computePlotAnnotationPlacements,
    escapeXml,
    resolveSeriesColor,
    wrapSvgHeaderText,
    type SvgDashStyle,
    type SvgPlotDocument,
    type SvgPlotSeries,
    type SvgStrokeToken,
} from '../../../utils/calculator/chartsSvg.ts';
import {
    downloadBlobSafe,
    serializePublicationSvg,
} from '../../../utils/calculator/exporters.ts';
import { localeSignal, themeSignal } from '../../../utils/calculator/runtime.ts';
import type {
    BilingualCopy,
    CalculatorLocale,
} from '../../../utils/calculator/types.ts';
import type { SpinTextureSampledGrid } from '../../../utils/micromag/topology.ts';
import { MathSym, RichBiProse, type DerivedInfoId } from './MathTokens.tsx';
import { BTN_SMALL, StandaloneInfoPopover } from './FinalPrimitives.tsx';
import { formatScalarReadout } from './finalTypes.ts';

function resolveVNodeStroke(token: SvgStrokeToken | 'background'): string {
    switch (token) {
        case 'accent':
            return CSS_VAR_SVG_PALETTE.accent;
        case 'foreground':
            return CSS_VAR_SVG_PALETTE.foreground;
        case 'muted':
            return CSS_VAR_SVG_PALETTE.muted;
        case 'border':
            return CSS_VAR_SVG_PALETTE.border;
        case 'background':
            return CSS_VAR_SVG_PALETTE.background;
    }
}

function resolveDashArray(style: SvgDashStyle): string | undefined {
    if (style === 'dashed') return '6 4';
    if (style === 'dotted') return '2 3';
    return undefined;
}

const PLOT_KIND_BILINGUAL_TITLE: Readonly<Record<SvgPlotDocument['kind'], BilingualCopy>> =
    Object.freeze({
        'domain-wall': biCopy(
            '1D Walker Domain-Wall Profile & Mesh Sampling',
            '一维 Walker 磁畴壁自旋剖面与网格离散采样',
        ),
        'kittel-fmr': biCopy(
            'Kittel FMR Dispersion f(B_ext)',
            'Kittel 铁磁共振频散关系 f(B_ext)',
        ),
        'stoner-wohlfarth': biCopy(
            'Stoner-Wohlfarth Angular Switching Field B_SW(θ_B)',
            'Stoner-Wohlfarth 角度依赖一致翻转场 B_SW(θ_B)',
        ),
        'stoner-wohlfarth-astroid': biCopy(
            '2D Stoner-Wohlfarth Critical Switching Astroid',
            '二维 Stoner-Wohlfarth 临界翻转星形线',
        ),
        'callen-callen': biCopy(
            'Callen-Callen Finite-Temperature Power-Law Scaling vs T / T_C',
            'Callen-Callen 有限温度参数幂律标度曲线 (随 T / T_C)',
        ),
        'skyrmion-energy': biCopy(
            'Finite-Thickness Skyrmion Variational Energy Landscape E(R)',
            '有限厚度斯格明子变分能量势景 E(R)',
        ),
        'skyrmion-radial': biCopy(
            'Equilibrium Skyrmion Radial Spin Profile m(r)',
            '斯格明子平衡态径向自旋分量剖面 m(r)',
        ),
    });

export function resolveLocalizedPlotTitle(
    plot: SvgPlotDocument,
    locale: CalculatorLocale,
): string {
    const entry = PLOT_KIND_BILINGUAL_TITLE[plot.kind];
    if (locale === 'zh-CN') {
        const baseZh = entry ? entry.zh : plot.title;
        if (plot.kind === 'skyrmion-radial') {
            const branchMatch = /\((unique|dmi-small|dipolar-large)\)$/.exec(plot.title);
            if (branchMatch) {
                const branchZh =
                    branchMatch[1] === 'dmi-small'
                        ? 'DMI 紧凑支'
                        : branchMatch[1] === 'dipolar-large'
                          ? '偶极磁泡支'
                          : '平衡态';
                return `${baseZh} (${branchZh})`;
            }
        }
        return baseZh;
    }
    return entry ? entry.en : plot.title;
}

const SVG_X_AXIS_ZH_MAP: Readonly<Record<string, string>> = Object.freeze({
    'Position x [nm]': '空间坐标 x [nm]',
    'Applied Field B_ext [T]': '外加磁场 B_ext [T]',
    'Applied Magnetic Flux Density B_ext [T]': '外加磁感应强度 B_ext [T]',
    'Field Angle theta_B [deg]': '外场极角 θ_B [°]',
    'Polar Field Angle theta_B [deg]': '外场极角 θ_B [°]',
    'Transverse Field B_perp [T]': '难轴横向场 B_perp [T]',
    'Hard-Axis Field B_perp [T]': '难轴磁场 B_perp [T]',
    'Reduced Temperature T / T_C  (m = [1 - (T/T_C)^(3/2)]^0.365)':
        '约化温度 T / T_C (m = [1 − (T/T_C)^(3/2)]^0.365)',
    'Skyrmion Radius R_Sk [nm]': '斯格明子半径 R_Sk [nm]',
    'Skyrmion Radius R [nm]': '斯格明子半径 R [nm]',
    'Radius r [nm]': '径向坐标 r [nm]',
    'Radial Coordinate r [nm]': '径向坐标 r [nm]',
    'Radial Distance r [nm]': '径向距离 r [nm]',
});

const SVG_Y_AXIS_ZH_MAP: Readonly<Record<string, string>> = Object.freeze({
    'Magnetization Component': '归一化磁化分量 m',
    'Normalized Spin Component m': '归一化自旋分量 m',
    'Resonance Frequency f [GHz]': '共振频率 f [GHz]',
    'Kittel Frequency f [GHz]': 'Kittel 共振频率 f [GHz]',
    'Switching Field B_sw [T]': '一致翻转场 B_SW [T]',
    'Coherent Switching Field B_sw [T]': '一致翻转场 B_SW [T]',
    'Easy-Axis Field B_easy [T]': '易轴磁场 B_easy [T]',
    'Normalized Scaling Ratio': '归一化幂律标度比',
    'Normalized Scaling Ratio / kappa(T)': '归一化幂律标度比',
    'Isolated Energy E(R) [k_B T_300]': '孤立能量 E(R) [k_B T_300]',
    'Reduced Energy E(R) / (t * A)': '无量纲能量 E(R) / (t·A)',
    'Isolated Energy E(R) [J]': '孤立能量 E(R) [J]',
    'Relative Energy E(R)': '相对能量 E(R)',
});

const SVG_EMPTY_REASON_ZH_MAP: Readonly<Record<string, string>> = Object.freeze({
    'No solver plot data committed yet.': '暂未提交变分求解绘图数据。',
    'Perpendicular domain-wall width Delta_eff is undefined (K_eff <= 0 in-plane state).':
        '有效磁畴壁宽度参数 Δ_eff 未定义（当前 K_eff ≤ 0 处于面内易面态）。',
    'Domain-wall width scale out of displayable nanometer range.':
        '磁畴壁特征宽度超出可显示的纳米量级范围。',
    'Effective anisotropy field B_Keff or gyromagnetic ratio gammaLL is invalid.':
        '有效各向异性场 B_Keff 或旋磁比 γ_LL 无效。',
    'Effective anisotropy field B_Keff is zero or invalid (compensated isotropic state).':
        '有效各向异性场 B_Keff 为零或无效（当前处于各向同性补偿态）。',
    'Effective anisotropy field B_Keff is zero or invalid.':
        '有效各向异性场 B_Keff 为零或无效。',
    'Reference T = 0 core static parameters are invalid.':
        '零温参考态主微磁静态参数无效。',
    'Solver parameters are invalid or lack a confining energy scale.':
        '变分求解参数无效或缺乏约束能标。',
    'Run the Skyrmion Variational Solver to plot E(R).':
        '运行斯格明子变分求解器即可绘制 E(R) 势景。',
    'No finite E(R) landscape points available.': '无有效的有限 E(R) 能量采样点。',
    'No converged equilibrium skyrmion branch available for radial profile.':
        '当前参数区无收敛的平衡态斯格明子极小值分支，暂无径向自旋剖面。',
    'Radial coordinate range is invalid.': '径向坐标范围无效。',
});

const SVG_SERIES_ZH_MAP: Readonly<Record<string, string>> = Object.freeze({
    'OOP Saturated f_FMR': '面外饱和支 f_FMR',
    'IP Saturated f_FMR': '面内饱和支 f_FMR',
    'Astroid Boundary': '临界翻转星形线边界',
    'm_r(r) (Neel)': 'm_r(r) (Néel 径向)',
    'm_phi(r) (Bloch)': 'm_φ(r) (Bloch 切向)',
});

function localizeSvgAnnotationLabelZh(raw: string | undefined): string | undefined {
    if (raw === undefined) return undefined;
    if (raw === 'E = 0 (uniform FM)') return 'E = 0 (均匀铁磁态)';
    if (raw === '45 deg') return '45°';
    if (raw === 'kappa(T) = 1') return 'κ(T) = 1';
    if (raw.startsWith('kappa = 1 ')) return raw.replace(/^kappa = 1 /, 'κ = 1 ');
    const barrierMatch = /^Barrier \((.+)\)$/.exec(raw);
    if (barrierMatch) return `势垒 (${barrierMatch[1]})`;
    return raw;
}

/**
 * Localizes all axis titles, empty-state messages, legend labels, and prose annotations
 * on a 1D `SvgPlotDocument` when `locale === 'zh-CN'`, returning `plot` unchanged in `en`.
 */
export function localizeSvgPlotForLocale(
    plot: SvgPlotDocument,
    locale: CalculatorLocale,
): SvgPlotDocument {
    if (locale !== 'zh-CN') {
        return plot;
    }
    const localizedTitle = resolveLocalizedPlotTitle(plot, 'zh-CN');
    const localizedEmpty =
        plot.emptyReason !== undefined
            ? (SVG_EMPTY_REASON_ZH_MAP[plot.emptyReason] ?? plot.emptyReason)
            : undefined;
    return Object.freeze({
        ...plot,
        title: localizedTitle,
        ariaLabel:
            !plot.valid && localizedEmpty
                ? `${localizedTitle}（${localizedEmpty}）`
                : localizedTitle,
        ...(localizedEmpty !== undefined ? { emptyReason: localizedEmpty } : {}),
        xAxisLabel: SVG_X_AXIS_ZH_MAP[plot.xAxisLabel] ?? plot.xAxisLabel,
        yAxisLabel: SVG_Y_AXIS_ZH_MAP[plot.yAxisLabel] ?? plot.yAxisLabel,
        series: Object.freeze(
            plot.series.map((s) =>
                SVG_SERIES_ZH_MAP[s.label]
                    ? Object.freeze({ ...s, label: SVG_SERIES_ZH_MAP[s.label]! })
                    : s,
            ),
        ),
        referenceLines: Object.freeze(
            plot.referenceLines.map((r) => {
                const nextLbl = localizeSvgAnnotationLabelZh(r.label);
                return nextLbl !== r.label ? Object.freeze({ ...r, label: nextLbl }) : r;
            }),
        ),
        markers: Object.freeze(
            plot.markers.map((m) => {
                const nextLbl = localizeSvgAnnotationLabelZh(m.label);
                return nextLbl !== m.label ? Object.freeze({ ...m, label: nextLbl }) : m;
            }),
        ),
    });
}

function isCoarseTouchDevice(): boolean {
    return (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(hover: none) and (pointer: coarse)').matches
    );
}

export function MagnifyingGlassZoomButton(props: {
    readonly buttonRef?: { current: HTMLButtonElement | null };
    readonly dataZoomId: string;
    readonly dataAttrName?: 'data-plot-zoom' | 'data-canvas-zoom';
    readonly titleText: string;
    readonly disabled?: boolean;
    readonly onClick: () => void;
}): JSX.Element {
    const locale = localeSignal.value;
    const label = pickBilingual(
        biCopy(`Zoom ${props.titleText}`, `放大检视 ${props.titleText}`),
        locale,
    );
    const attrObj =
        props.dataAttrName === 'data-canvas-zoom'
            ? { 'data-canvas-zoom': props.dataZoomId }
            : { 'data-plot-zoom': props.dataZoomId };

    return (
        <button
            ref={props.buttonRef}
            type="button"
            {...attrObj}
            disabled={props.disabled}
            aria-label={label}
            title={label}
            onClick={(e) => {
                e.stopPropagation();
                props.onClick();
            }}
            class="cf-btn absolute top-2 right-2 z-10 inline-flex items-center justify-center w-7 h-7 rounded border border-border bg-background text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
        >
            <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                stroke-width="1.75"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
            >
                <circle cx="8.5" cy="8.5" r="5.25" />
                <line x1="12.4" y1="12.4" x2="17" y2="17" />
                <line x1="8.5" y1="6.25" x2="8.5" y2="10.75" />
                <line x1="6.25" y1="8.5" x2="10.75" y2="8.5" />
            </svg>
        </button>
    );
}

function SvgSeriesLegendStrip(props: {
    readonly series: readonly SvgPlotSeries[];
}): JSX.Element | null {
    if (props.series.length === 0) return null;
    return (
        <div
            data-chart-legend
            class="flex items-center gap-3.5 flex-wrap text-[11.5px] text-foreground"
        >
            {props.series.map((s, sIdx) => (
                <span key={s.id} class="inline-flex items-center gap-1.5">
                    <svg
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 22 8"
                        width="22"
                        height="8"
                        aria-hidden="true"
                        class="shrink-0"
                    >
                        <line
                            x1="1"
                            y1="4"
                            x2="21"
                            y2="4"
                            stroke={resolveSeriesColor(sIdx, s.strokeToken, CSS_VAR_SVG_PALETTE)}
                            stroke-width={Math.max(1.8, s.strokeWidth)}
                            stroke-linecap="round"
                            stroke-dasharray={resolveDashArray(s.dashStyle)}
                        />
                    </svg>
                    <span class="cf-code text-[11px]">{s.label}</span>
                </span>
            ))}
        </div>
    );
}

async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
    return new Promise((resolve) => {
        canvas.toBlob((blob) => resolve(blob), 'image/png');
    });
}

function rgbaBufferToExactPngDataUrl(rgba: RgbaImageBuffer): string | null {
    if (typeof document === 'undefined' || rgba.width < 1 || rgba.height < 1) {
        return null;
    }
    const scratch = document.createElement('canvas');
    scratch.width = rgba.width;
    scratch.height = rgba.height;
    const ctx = scratch.getContext('2d');
    if (!ctx) return null;
    const imgData = ctx.createImageData(rgba.width, rgba.height);
    imgData.data.set(rgba.data);
    ctx.putImageData(imgData, 0, 0);
    return scratch.toDataURL('image/png');
}

function parseSvgRootDimensions(
    svgXml: string,
    fallbackW: number,
    fallbackH: number,
): { readonly width: number; readonly height: number } {
    const wMatch = /\bwidth="(\d+(?:\.\d+)?)"/.exec(svgXml);
    const hMatch = /\bheight="(\d+(?:\.\d+)?)"/.exec(svgXml);
    const w = wMatch ? Number(wMatch[1]) : fallbackW;
    const h = hMatch ? Number(hMatch[1]) : fallbackH;
    return {
        width: Number.isFinite(w) && w > 0 ? w : fallbackW,
        height: Number.isFinite(h) && h > 0 ? h : fallbackH,
    };
}

/**
 * Rasterizes a 1D `SvgPlotDocument` (with embedded title, parameter metadata subtitle,
 * and vector series legend) into a crisp 3x HiDPI PNG across Chromium, Firefox, and Safari.
 */
export async function downloadSvgPlotAsHiDpiPng(
    plot: SvgPlotDocument,
    filenameBase: string,
    subtitle?: string,
    titleOverride?: string,
): Promise<boolean> {
    if (!plot.valid || typeof document === 'undefined' || typeof Image === 'undefined') {
        return false;
    }
    const activeLocale = localeSignal.value;
    const localizedPlot = localizeSvgPlotForLocale(plot, activeLocale);
    const activeTheme = themeSignal.value;
    const palette =
        activeTheme === 'dark' ? PUBLICATION_DARK_SVG_PALETTE : PUBLICATION_LIGHT_SVG_PALETTE;
    const resolvedTitle =
        titleOverride ?? resolveLocalizedPlotTitle(plot, activeLocale);
    const xml = serializePublicationSvg(localizedPlot, {
        theme: activeTheme,
        includeBackgroundRect: true,
        includeHeaderAndLegend: true,
        ...(subtitle !== undefined ? { subtitle } : {}),
        titleOverride: resolvedTitle,
    });
    const dims = parseSvgRootDimensions(xml, localizedPlot.width, localizedPlot.height);

    const loadSvgImageFromUrl = async (url: string): Promise<HTMLImageElement> => {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image(Math.round(dims.width), Math.round(dims.height));
            el.decoding = 'sync';
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('SVG image load failed'));
            el.src = url;
        });
        if (typeof img.decode === 'function') {
            await img.decode().catch(() => {
                // Ignore decode() rejection on older engines once onload succeeded.
            });
        }
        return img;
    };

    const canvasHasRenderedInk = (
        ctx: CanvasRenderingContext2D,
        w: number,
        h: number,
    ): boolean => {
        try {
            const stepX = Math.max(1, Math.floor(w / 48));
            const stepY = Math.max(1, Math.floor(h / 36));
            const base = ctx.getImageData(0, 0, 1, 1).data;
            const r0 = base[0] ?? 0;
            const g0 = base[1] ?? 0;
            const b0 = base[2] ?? 0;
            for (let y = stepY; y < h; y += stepY) {
                const row = ctx.getImageData(0, y, w, 1).data;
                for (let x = 0; x < w; x += stepX) {
                    const off = x * 4;
                    if (
                        Math.abs((row[off] ?? 0) - r0) > 3 ||
                        Math.abs((row[off + 1] ?? 0) - g0) > 3 ||
                        Math.abs((row[off + 2] ?? 0) - b0) > 3
                    ) {
                        return true;
                    }
                }
            }
            return false;
        } catch {
            return true;
        }
    };

    const rasterizeFromUrl = async (url: string): Promise<Blob | null> => {
        const img = await loadSvgImageFromUrl(url);
        const scale = 3;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(dims.width * scale));
        canvas.height = Math.max(1, Math.round(dims.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.fillStyle = palette.background;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        if (!canvasHasRenderedInk(ctx, canvas.width, canvas.height)) {
            await new Promise<void>((r) => setTimeout(r, 24));
            ctx.fillStyle = palette.background;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            if (!canvasHasRenderedInk(ctx, canvas.width, canvas.height)) {
                return null;
            }
        }
        return canvasToPngBlob(canvas);
    };

    // Prefer self-contained UTF-8 data URI first across WebKit, Firefox, and Chromium
    let pngBlob: Blob | null = null;
    try {
        const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
        pngBlob = await rasterizeFromUrl(dataUrl);
    } catch {
        pngBlob = null;
    }

    if (!pngBlob) {
        const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
        const blobUrl = URL.createObjectURL(svgBlob);
        try {
            pngBlob = await rasterizeFromUrl(blobUrl);
        } catch {
            pngBlob = null;
        } finally {
            URL.revokeObjectURL(blobUrl);
        }
    }
    if (!pngBlob) return false;
    return downloadBlobSafe({
        content: pngBlob,
        filename: `${filenameBase}.png`,
        mimeType: 'image/png',
    }).triggered;
}

export function downloadSvgPlotAsVectorSvg(
    plot: SvgPlotDocument,
    filenameBase: string,
    subtitle?: string,
    titleOverride?: string,
): boolean {
    if (!plot.valid) return false;
    const activeLocale = localeSignal.value;
    const localizedPlot = localizeSvgPlotForLocale(plot, activeLocale);
    const resolvedTitle =
        titleOverride ?? resolveLocalizedPlotTitle(plot, activeLocale);
    const xml = serializePublicationSvg(localizedPlot, {
        theme: themeSignal.value,
        includeBackgroundRect: true,
        includeHeaderAndLegend: true,
        ...(subtitle !== undefined ? { subtitle } : {}),
        titleOverride: resolvedTitle,
    });
    return downloadBlobSafe({
        content: xml,
        filename: `${filenameBase}.svg`,
        mimeType: 'image/svg+xml;charset=utf-8',
    }).triggered;
}

function PureSvgPlotVNode(props: {
    readonly plot: SvgPlotDocument;
    readonly maxHeightClass?: string;
}): JSX.Element {
    const { plot } = props;
    const b = plot.plotBox;
    const yTitleX = 16;
    const yTitleY = Number((b.top + b.height * 0.5).toFixed(2));
    const xTitleX = Number((b.left + b.width * 0.5).toFixed(2));
    const xTitleY = Number((plot.height - 10).toFixed(2));

    const xMinor =
        plot.valid && plot.xScale === 'linear'
            ? computeAxisMinorTickPositions(plot.xTicks, b.left, b.right)
            : [];
    const yMinor = plot.valid ? computeAxisMinorTickPositions(plot.yTicks, b.top, b.bottom) : [];
    const annotationLayout = plot.valid ? computePlotAnnotationPlacements(plot) : null;

    return (
        <svg
            viewBox={plot.viewBox}
            role="img"
            aria-label={plot.ariaLabel}
            class={`w-full h-auto ${props.maxHeightClass ?? 'max-h-[320px]'} block select-none`}
        >
            <title>{plot.title}</title>

            {!plot.valid ? (
                <g>
                    <rect
                        x={b.left}
                        y={b.top}
                        width={b.width}
                        height={b.height}
                        fill="none"
                        stroke={CSS_VAR_SVG_PALETTE.border}
                        stroke-width={1}
                    />
                    <text
                        x={Number((plot.width * 0.5).toFixed(2))}
                        y={Number((plot.height * 0.5).toFixed(2))}
                        text-anchor="middle"
                        fill={CSS_VAR_SVG_PALETTE.muted}
                        font-family={CSS_VAR_SVG_PALETTE.fontSans}
                        font-size={12}
                    >
                        {plot.emptyReason ??
                            (localeSignal.value === 'zh-CN' ? '暂无绘图数据' : 'No plot data')}
                    </text>
                </g>
            ) : (
                <g>
                    {plot.gridlines.map((g, idx) =>
                        g.orientation === 'vertical' ? (
                            <line
                                key={`gv-${idx}`}
                                x1={g.positionPx}
                                y1={b.top}
                                x2={g.positionPx}
                                y2={b.bottom}
                                stroke={CSS_VAR_SVG_PALETTE.border}
                                stroke-width={0.9}
                                stroke-dasharray={g.kind === 'dx-cell' ? '2 2' : undefined}
                                stroke-opacity={
                                    g.kind === 'zero-axis' ? 0.7 : g.kind === 'dx-cell' ? 0.4 : 0.38
                                }
                            />
                        ) : (
                            <line
                                key={`gh-${idx}`}
                                x1={b.left}
                                y1={g.positionPx}
                                x2={b.right}
                                y2={g.positionPx}
                                stroke={CSS_VAR_SVG_PALETTE.border}
                                stroke-width={0.9}
                                stroke-dasharray={g.kind === 'dx-cell' ? '2 2' : undefined}
                                stroke-opacity={
                                    g.kind === 'zero-axis' ? 0.7 : g.kind === 'dx-cell' ? 0.4 : 0.38
                                }
                            />
                        ),
                    )}

                    {plot.referenceLines.map((r) => {
                        const placed = annotationLayout?.referenceLabels[r.id];
                        return r.orientation === 'vertical' ? (
                            <g key={r.id}>
                                <line
                                    x1={r.positionPx}
                                    y1={b.top}
                                    x2={r.positionPx}
                                    y2={b.bottom}
                                    stroke={resolveVNodeStroke(r.strokeToken)}
                                    stroke-width={1}
                                    stroke-dasharray={resolveDashArray(r.dashStyle)}
                                />
                                {r.label && placed ? (
                                    <text
                                        x={placed.x}
                                        y={placed.y}
                                        text-anchor={
                                            placed.anchor === 'end' ? 'end' : undefined
                                        }
                                        fill={CSS_VAR_SVG_PALETTE.muted}
                                        stroke={CSS_VAR_SVG_PALETTE.background}
                                        stroke-width={3}
                                        stroke-linejoin="round"
                                        style={{ paintOrder: 'stroke fill' }}
                                        font-family={CSS_VAR_SVG_PALETTE.fontMono}
                                        font-size={10}
                                    >
                                        {r.label}
                                    </text>
                                ) : null}
                            </g>
                        ) : (
                            <g key={r.id}>
                                <line
                                    x1={b.left}
                                    y1={r.positionPx}
                                    x2={b.right}
                                    y2={r.positionPx}
                                    stroke={resolveVNodeStroke(r.strokeToken)}
                                    stroke-width={1}
                                    stroke-dasharray={resolveDashArray(r.dashStyle)}
                                />
                                {r.label && placed ? (
                                    <text
                                        x={placed.x}
                                        y={placed.y}
                                        text-anchor={
                                            placed.anchor === 'end' ? 'end' : undefined
                                        }
                                        fill={CSS_VAR_SVG_PALETTE.muted}
                                        stroke={CSS_VAR_SVG_PALETTE.background}
                                        stroke-width={3}
                                        stroke-linejoin="round"
                                        style={{ paintOrder: 'stroke fill' }}
                                        font-family={CSS_VAR_SVG_PALETTE.fontMono}
                                        font-size={10}
                                    >
                                        {r.label}
                                    </text>
                                ) : null}
                            </g>
                        );
                    })}

                    {plot.series.map((s, sIdx) =>
                        s.pathD ? (
                            <path
                                key={s.id}
                                d={s.pathD}
                                fill="none"
                                stroke={resolveSeriesColor(
                                    sIdx,
                                    s.strokeToken,
                                    CSS_VAR_SVG_PALETTE,
                                )}
                                stroke-width={s.strokeWidth}
                                stroke-linecap="round"
                                stroke-linejoin="round"
                                stroke-dasharray={resolveDashArray(s.dashStyle)}
                            />
                        ) : null,
                    )}

                    {/* Enclosed 4-sided publication frame (`Post_Processing` four_sided = True) */}
                    <rect
                        x={b.left}
                        y={b.top}
                        width={b.width}
                        height={b.height}
                        fill="none"
                        stroke={CSS_VAR_SVG_PALETTE.foreground}
                        stroke-width={1.15}
                    />

                    {plot.markers.map((m) => {
                        const stroke = resolveVNodeStroke(m.strokeToken);
                        const fill = resolveVNodeStroke(m.fillToken);
                        const r = m.radiusPx;
                        const placed = annotationLayout?.markerLabels[m.id];
                        return (
                            <g key={m.id}>
                                {m.label && placed?.leaderTo ? (
                                    <line
                                        x1={m.xPx}
                                        y1={m.yPx}
                                        x2={placed.leaderTo.x}
                                        y2={placed.leaderTo.y}
                                        stroke={CSS_VAR_SVG_PALETTE.muted}
                                        stroke-width={0.85}
                                        stroke-dasharray="2 2"
                                    />
                                ) : null}
                                {m.shape === 'diamond' ? (
                                    <polygon
                                        points={`${m.xPx},${m.yPx - r} ${m.xPx + r},${m.yPx} ${m.xPx},${m.yPx + r} ${m.xPx - r},${m.yPx}`}
                                        fill={fill}
                                        stroke={stroke}
                                        stroke-width={1.5}
                                    />
                                ) : m.shape === 'square' ? (
                                    <rect
                                        x={m.xPx - r}
                                        y={m.yPx - r}
                                        width={2 * r}
                                        height={2 * r}
                                        fill={fill}
                                        stroke={stroke}
                                        stroke-width={1.5}
                                    />
                                ) : (
                                    <circle
                                        cx={m.xPx}
                                        cy={m.yPx}
                                        r={r}
                                        fill={fill}
                                        stroke={stroke}
                                        stroke-width={1.5}
                                    />
                                )}
                                {m.label && placed ? (
                                    <text
                                        x={placed.x}
                                        y={placed.y}
                                        text-anchor={
                                            placed.anchor === 'end' ? 'end' : undefined
                                        }
                                        fill={CSS_VAR_SVG_PALETTE.foreground}
                                        stroke={CSS_VAR_SVG_PALETTE.background}
                                        stroke-width={3}
                                        stroke-linejoin="round"
                                        style={{ paintOrder: 'stroke fill' }}
                                        font-family={CSS_VAR_SVG_PALETTE.fontMono}
                                        font-size={10}
                                    >
                                        {m.label}
                                    </text>
                                ) : null}
                            </g>
                        );
                    })}

                    {/* 4-sided inward minor ticks */}
                    {xMinor.map((xm, idx) => (
                        <g key={`xmn-${idx}`}>
                            <line
                                x1={xm}
                                y1={b.bottom}
                                x2={xm}
                                y2={b.bottom - 2.75}
                                stroke={CSS_VAR_SVG_PALETTE.foreground}
                                stroke-width={0.85}
                            />
                            <line
                                x1={xm}
                                y1={b.top}
                                x2={xm}
                                y2={b.top + 2.75}
                                stroke={CSS_VAR_SVG_PALETTE.foreground}
                                stroke-width={0.85}
                            />
                        </g>
                    ))}
                    {yMinor.map((ym, idx) => (
                        <g key={`ymn-${idx}`}>
                            <line
                                x1={b.left}
                                y1={ym}
                                x2={b.left + 2.75}
                                y2={ym}
                                stroke={CSS_VAR_SVG_PALETTE.foreground}
                                stroke-width={0.85}
                            />
                            <line
                                x1={b.right}
                                y1={ym}
                                x2={b.right - 2.75}
                                y2={ym}
                                stroke={CSS_VAR_SVG_PALETTE.foreground}
                                stroke-width={0.85}
                            />
                        </g>
                    ))}

                    {/* 4-sided inward major ticks + bottom/left labels */}
                    {plot.xTicks.map((t, idx) => (
                        <g key={`xt-${idx}`}>
                            <line
                                x1={t.positionPx}
                                y1={b.bottom}
                                x2={t.positionPx}
                                y2={b.bottom - 5}
                                stroke={CSS_VAR_SVG_PALETTE.foreground}
                                stroke-width={1.05}
                            />
                            <line
                                x1={t.positionPx}
                                y1={b.top}
                                x2={t.positionPx}
                                y2={b.top + 5}
                                stroke={CSS_VAR_SVG_PALETTE.foreground}
                                stroke-width={1.05}
                            />
                            <text
                                x={t.positionPx}
                                y={b.bottom + 16}
                                text-anchor="middle"
                                fill={CSS_VAR_SVG_PALETTE.muted}
                                font-family={CSS_VAR_SVG_PALETTE.fontMono}
                                font-size={11}
                            >
                                {t.label}
                            </text>
                        </g>
                    ))}

                    {plot.yTicks.map((t, idx) => (
                        <g key={`yt-${idx}`}>
                            <line
                                x1={b.left}
                                y1={t.positionPx}
                                x2={b.left + 5}
                                y2={t.positionPx}
                                stroke={CSS_VAR_SVG_PALETTE.foreground}
                                stroke-width={1.05}
                            />
                            <line
                                x1={b.right}
                                y1={t.positionPx}
                                x2={b.right - 5}
                                y2={t.positionPx}
                                stroke={CSS_VAR_SVG_PALETTE.foreground}
                                stroke-width={1.05}
                            />
                            <text
                                x={b.left - 7}
                                y={t.positionPx + 3.5}
                                text-anchor="end"
                                fill={CSS_VAR_SVG_PALETTE.muted}
                                font-family={CSS_VAR_SVG_PALETTE.fontMono}
                                font-size={11}
                            >
                                {t.label}
                            </text>
                        </g>
                    ))}

                    <text
                        x={xTitleX}
                        y={xTitleY}
                        text-anchor="middle"
                        fill={CSS_VAR_SVG_PALETTE.foreground}
                        font-family={CSS_VAR_SVG_PALETTE.fontSans}
                        font-size={12}
                        font-weight={600}
                    >
                        {plot.xAxisLabel}
                    </text>

                    <text
                        x={yTitleX}
                        y={yTitleY}
                        text-anchor="middle"
                        transform={`rotate(-90 ${yTitleX} ${yTitleY})`}
                        fill={CSS_VAR_SVG_PALETTE.foreground}
                        font-family={CSS_VAR_SVG_PALETTE.fontSans}
                        font-size={12}
                        font-weight={600}
                    >
                        {plot.yAxisLabel}
                    </text>
                </g>
            )}
        </svg>
    );
}

/**
 * 1D Analytical SVG Plot Card with Corner Magnifying-Glass Icon, Click-to-Zoom Lightbox,
 * Preserved Lightbox Legend, and Explicit PNG + SVG Image Downloads.
 */
export function SvgPlotCardWithLightbox(props: {
    readonly plot: SvgPlotDocument;
    readonly filenameBase: string;
    readonly infoId?: DerivedInfoId;
    readonly subtitle?: string;
    readonly headerExtra?: ComponentChildren;
}): JSX.Element {
    const { plot: rawPlot, filenameBase, infoId, subtitle, headerExtra } = props;
    const locale = localeSignal.value;
    const plot = localizeSvgPlotForLocale(rawPlot, locale);
    const localizedTitle = resolveLocalizedPlotTitle(rawPlot, locale);
    const [lightboxOpen, setLightboxOpen] = useState(false);
    const zoomBtnRef = useRef<HTMLButtonElement | null>(null);
    const closeBtnRef = useRef<HTMLButtonElement | null>(null);

    useEffect(() => {
        if (!lightboxOpen) return;
        if (!isCoarseTouchDevice()) {
            closeBtnRef.current?.focus({ preventScroll: true });
        }
        const onKey = (ev: KeyboardEvent): void => {
            if (ev.key === 'Escape') {
                ev.preventDefault();
                setLightboxOpen(false);
                if (!isCoarseTouchDevice()) {
                    zoomBtnRef.current?.focus({ preventScroll: true });
                }
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [lightboxOpen]);

    const closeLightbox = (): void => {
        setLightboxOpen(false);
        if (!isCoarseTouchDevice()) {
            zoomBtnRef.current?.focus({ preventScroll: true });
        }
    };

    return (
        <>
            <figure
                data-svg-plot-card={filenameBase}
                class="m-0 border border-border rounded bg-background p-3 space-y-2 min-w-0"
            >
                <div class="space-y-1 min-w-0">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <div class="min-w-0 flex items-center gap-1.5 flex-wrap">
                            <figcaption class="text-xs font-semibold text-foreground break-words">
                                {localizedTitle}
                            </figcaption>
                            {infoId !== undefined ? (
                                <StandaloneInfoPopover
                                    infoId={infoId}
                                    symbolForAria={localizedTitle}
                                />
                            ) : null}
                        </div>
                        <div class="flex items-center gap-1.5 flex-wrap">
                            {headerExtra}
                            <button
                                type="button"
                                data-plot-png={filenameBase}
                                disabled={!plot.valid}
                                onClick={() => {
                                    void downloadSvgPlotAsHiDpiPng(
                                        plot,
                                        filenameBase,
                                        subtitle,
                                        localizedTitle,
                                    );
                                }}
                                class={BTN_SMALL}
                            >
                                <Bi en="Download PNG Image" zh="下载 PNG 图像" />
                            </button>
                            <button
                                type="button"
                                data-plot-svg={filenameBase}
                                disabled={!plot.valid}
                                onClick={() =>
                                    downloadSvgPlotAsVectorSvg(
                                        plot,
                                        filenameBase,
                                        subtitle,
                                        localizedTitle,
                                    )
                                }
                                class={BTN_SMALL}
                            >
                                <Bi en="Download SVG Image" zh="下载 SVG 图像" />
                            </button>
                        </div>
                    </div>
                    {subtitle ? (
                        <div
                            data-chart-param-bar
                            class="cf-code text-[10.5px] text-text-muted break-words w-full"
                        >
                            {subtitle}
                        </div>
                    ) : null}
                </div>

                {plot.valid && plot.series.length > 0 ? (
                    <SvgSeriesLegendStrip series={plot.series} />
                ) : null}

                <div class="relative min-w-0">
                    <MagnifyingGlassZoomButton
                        buttonRef={zoomBtnRef}
                        dataZoomId={filenameBase}
                        dataAttrName="data-plot-zoom"
                        titleText={localizedTitle}
                        disabled={!plot.valid}
                        onClick={() => {
                            if (plot.valid) setLightboxOpen(true);
                        }}
                    />
                    <div
                        role={plot.valid ? 'button' : undefined}
                        tabIndex={plot.valid ? 0 : undefined}
                        aria-label={
                            plot.valid
                                ? pickBilingual(
                                      biCopy(`Zoom ${localizedTitle}`, `放大检视 ${localizedTitle}`),
                                      locale,
                                  )
                                : undefined
                        }
                        onClick={() => {
                            if (plot.valid) setLightboxOpen(true);
                        }}
                        onKeyDown={(e) => {
                            if (plot.valid && (e.key === 'Enter' || e.key === ' ')) {
                                e.preventDefault();
                                setLightboxOpen(true);
                            }
                        }}
                        class={`w-full overflow-x-auto ${plot.valid ? 'cursor-zoom-in' : ''}`}
                    >
                        <PureSvgPlotVNode plot={plot} />
                    </div>
                </div>
            </figure>

            {lightboxOpen ? (
                <div
                    role="dialog"
                    aria-modal="true"
                    tabIndex={-1}
                    data-lightbox-modal={filenameBase}
                    aria-label={localizedTitle}
                    onKeyDown={(e) => {
                        if ((e as unknown as KeyboardEvent).key === 'Escape') {
                            e.preventDefault();
                            e.stopPropagation();
                            closeLightbox();
                        }
                    }}
                    onClick={(e) => {
                        if (e.target === e.currentTarget) {
                            closeLightbox();
                        }
                    }}
                    style={{ backgroundColor: 'rgba(0, 0, 0, 0.58)' }}
                    class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
                >
                    <div class="w-full max-w-4xl border border-foreground rounded bg-background divide-y divide-border overflow-hidden min-w-0">
                        <div class="px-4 py-2.5 bg-surface space-y-1 min-w-0">
                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                <div class="cf-section-title text-foreground min-w-0">{localizedTitle}</div>
                                <div class="flex items-center gap-1.5 flex-wrap">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            void downloadSvgPlotAsHiDpiPng(
                                                plot,
                                                filenameBase,
                                                subtitle,
                                                localizedTitle,
                                            );
                                        }}
                                        class={BTN_SMALL}
                                    >
                                        <Bi en="Download PNG Image" zh="下载 PNG 图像" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            downloadSvgPlotAsVectorSvg(
                                                plot,
                                                filenameBase,
                                                subtitle,
                                                localizedTitle,
                                            )
                                        }
                                        class={BTN_SMALL}
                                    >
                                        <Bi en="Download SVG Image" zh="下载 SVG 图像" />
                                    </button>
                                    <button
                                        ref={closeBtnRef}
                                        type="button"
                                        data-action="close-lightbox"
                                        onClick={closeLightbox}
                                        class="cf-btn inline-flex items-center h-7 border border-foreground rounded bg-background px-2.5 text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                    >
                                        <Bi en="Close (Esc)" zh="关闭 (Esc)" />
                                    </button>
                                </div>
                            </div>
                            {subtitle ? (
                                <div class="cf-code text-[11px] text-text-muted break-words w-full">
                                    {subtitle}
                                </div>
                            ) : null}
                        </div>
                        <div class="p-4 bg-background space-y-2.5">
                            {plot.valid && plot.series.length > 0 ? (
                                <SvgSeriesLegendStrip series={plot.series} />
                            ) : null}
                            <PureSvgPlotVNode plot={plot} maxHeightClass="max-h-[68vh]" />
                        </div>
                    </div>
                </div>
            ) : null}
        </>
    );
}

// ---------------------------------------------------------------------------
// 2D Spin Texture & Tilted Fresnel L-TEM Hybrid Vector SVG & HiDPI PNG Exporters
// ---------------------------------------------------------------------------

export interface Canvas2DExportOptions {
    readonly kind: 'spin-texture' | 'fresnel-ltem';
    readonly grid: SpinTextureSampledGrid;
    readonly filenameBase: string;
    readonly title: string;
    readonly subtitle: string;
    readonly paramSummary?: string;
    readonly showQuiver?: boolean;
    readonly colormap?: SpinColormapMode;
    readonly treatZeroAsActive?: boolean;
    readonly defocusSign?: 1 | -1;
    readonly tiltDeg?: number;
    readonly characteristicLength_m?: number;
    readonly periodic?: boolean;
}

const HSL_WHEEL_SECTORS_36 = computeHslColorWheelSectors(36);

function buildSvgWheelSectorPath(
    cx: number,
    cy: number,
    rOuter: number,
    rInner: number,
    startRad: number,
    endRad: number,
): string {
    const f = (n: number): string => Number(n.toFixed(2)).toString();
    const x0o = cx + rOuter * Math.cos(startRad);
    const y0o = cy - rOuter * Math.sin(startRad);
    const x1o = cx + rOuter * Math.cos(endRad);
    const y1o = cy - rOuter * Math.sin(endRad);
    const x1i = cx + rInner * Math.cos(endRad);
    const y1i = cy - rInner * Math.sin(endRad);
    const x0i = cx + rInner * Math.cos(startRad);
    const y0i = cy - rInner * Math.sin(startRad);
    return `M${f(x0o)},${f(y0o)} A${f(rOuter)},${f(rOuter)} 0 0 0 ${f(x1o)},${f(y1o)} L${f(x1i)},${f(y1i)} A${f(rInner)},${f(rInner)} 0 0 1 ${f(x0i)},${f(y0i)} Z`;
}

/**
 * Shared Dual-Colormap Legend rendering either:
 * 1. `mz-burd`: 5-stop `Post_Processing` `thesis_burd` Blue-White-Red `m_z in [-1, +1]` colorbar, or
 * 2. `mumax3-hsl`: Chirality-locked 36-sector vector HSL azimuth color wheel (`+x` Red, `+y` Yellow-Green)
 *    paired with the B/W `m_z` lightness bar (`-1` black -> `0` mid -> `+1` white).
 */
export function SpinColormapLegend(props: {
    readonly colormap: SpinColormapMode;
    readonly showDetailedCaption?: boolean;
    readonly className?: string;
}): JSX.Element {
    const { colormap, showDetailedCaption = false, className } = props;
    const isBurd = colormap === 'mz-burd';

    return (
        <div
            data-chart-legend
            data-active-colormap={colormap}
            class={className ?? 'space-y-1 text-[11px] text-text-muted'}
        >
            <div class="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
                {!isBurd ? (
                    <div class="inline-flex items-center gap-1 shrink-0">
                        <svg
                            data-hsl-colorwheel="true"
                            viewBox="0 0 58 44"
                            width="58"
                            height="44"
                            role="img"
                            aria-label={
                                localeSignal.value === 'zh-CN'
                                    ? '面内 HSL 方位角色轮（+x 红，+y 黄绿，−x 青，−y 紫）'
                                    : 'In-plane HSL azimuth color wheel (+x red, +y yellow-green, -x cyan, -y violet)'
                            }
                            class="block shrink-0 overflow-visible"
                        >
                            {HSL_WHEEL_SECTORS_36.map((sec) => (
                                <path
                                    key={sec.index}
                                    d={buildSvgWheelSectorPath(
                                        21,
                                        25,
                                        13.5,
                                        4.6,
                                        sec.startRad,
                                        sec.endRad,
                                    )}
                                    fill={sec.hex}
                                    stroke={sec.hex}
                                    stroke-width="0.45"
                                />
                            ))}
                            <circle
                                cx="21"
                                cy="25"
                                r="13.5"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="0.8"
                            />
                            <circle
                                cx="21"
                                cy="25"
                                r="4.6"
                                fill="none"
                                stroke="currentColor"
                                stroke-width="0.7"
                            />
                            <text
                                x="21"
                                y="8.5"
                                text-anchor="middle"
                                fill="currentColor"
                                font-size="8.5"
                                class="cf-code"
                            >
                                +y
                            </text>
                            <text
                                x="37.5"
                                y="28"
                                fill="currentColor"
                                font-size="8.5"
                                class="cf-code"
                            >
                                +x
                            </text>
                        </svg>
                    </div>
                ) : null}

                <div class="flex-1 min-w-[9rem] flex items-center gap-2">
                    <span class="shrink-0">
                        <MathSym symbol="m_z" /> = {'\u2212'}1
                    </span>
                    <div
                        class="flex-1 h-2.5 rounded-sm border border-border"
                        style={{
                            background: isBurd
                                ? 'linear-gradient(90deg, #053061 0%, #4393c3 25%, #f7f7f7 50%, #d6604d 75%, #67001f 100%)'
                                : 'linear-gradient(90deg, #050505 0%, #808080 50%, #fafafa 100%)',
                        }}
                    />
                    <span class="cf-code shrink-0">+1</span>
                    {!showDetailedCaption ? (
                        <span class="shrink-0">
                            {isBurd ? (
                                <Bi en="(Blue-White-Red)" zh="(蓝白红发散色条)" />
                            ) : (
                                <>
                                    (<Bi en="HSL wheel + B/W " zh="HSL 色轮 + " />
                                    <MathSym symbol="m_z" />
                                    <Bi en="" zh=" 明度" />)
                                </>
                            )}
                        </span>
                    ) : null}
                </div>
            </div>

            {showDetailedCaption ? (
                <div class="cf-sublabel text-foreground text-center">
                    {isBurd ? (
                        <RichBiProse
                            text={biCopy(
                                'Pure m_z Blue-White-Red diverging map (deep blue \u2212z, white 0, crimson +z) with in-plane quiver vectors',
                                '纯 m_z 蓝白红发散色图（深蓝 \u2212z，近白 0，深红 +z）叠加面内自旋方向矢量箭头',
                            )}
                        />
                    ) : (
                        <RichBiProse
                            text={biCopy(
                                'MuMax3 B/W + IP HSL color wheel: hue = atan2(m_y, m_x), lightness = 0.5 + 0.5 m_z (black \u2212z, white +z)',
                                'MuMax3 黑白明度 + 面内 HSL 方位角色轮：色相 = atan2(m_y, m_x)，明度 = 0.5 + 0.5 m_z（黑色 \u2212z，白色 +z）',
                            )}
                        />
                    )}
                </div>
            ) : null}
        </div>
    );
}

export interface PhysicalScaleBarSpec {
    readonly length_m: number;
    readonly fractionOfWidth: number;
    readonly label: string;
}

/**
 * Selects a 1-2-2.5-5 decade physical scale bar guaranteed to span `[12.5%, 35%]`
 * of `boxWidth_m` across arbitrary physical scales (`pm`, `Å`, `nm`, `μm`, `mm`, `m`).
 */
export function choosePhysicalScaleBar(boxWidth_m: number): PhysicalScaleBarSpec {
    if (!Number.isFinite(boxWidth_m) || boxWidth_m <= 0) {
        return { length_m: 10e-9, fractionOfWidth: 0.25, label: '10 nm' };
    }
    const target = 0.25 * boxWidth_m;
    const maxAllowed = 0.35 * boxWidth_m;
    const decade = Math.pow(10, Math.floor(Math.log10(target)));
    const mantissas = [0.5, 1, 2, 2.5, 5, 10];
    let best = 0.5 * decade;
    for (const m of mantissas) {
        const cand = m * decade;
        if (cand <= maxAllowed * (1 + 1e-12)) {
            best = cand;
        }
    }

    let label: string;
    if (best >= 1) {
        label = `${Number(best.toPrecision(4))} m`;
    } else if (best >= 1e-3) {
        label = `${Number((best * 1e3).toPrecision(4))} mm`;
    } else if (best >= 1e-6) {
        label = `${Number((best * 1e6).toPrecision(4))} \u03bcm`;
    } else if (best >= 1e-9) {
        label = `${Number((best * 1e9).toPrecision(4))} nm`;
    } else if (best >= 1e-10) {
        label = `${Number((best * 1e10).toPrecision(4))} \u00c5`;
    } else {
        label = `${Number((best * 1e12).toPrecision(4))} pm`;
    }

    return {
        length_m: best,
        fractionOfWidth: Math.min(0.35, Math.max(0.05, best / boxWidth_m)),
        label,
    };
}

export function formatPhysicalLengthAuto(length_m: number): string {
    if (!Number.isFinite(length_m) || length_m <= 0) return '0 nm';
    if (length_m >= 1) return `${formatScalarReadout(length_m, 4)} m`;
    if (length_m >= 1e-3) return `${formatScalarReadout(length_m * 1e3, 4)} mm`;
    if (length_m >= 1e-6) return `${formatScalarReadout(length_m * 1e6, 4)} \u03bcm`;
    if (length_m >= 1e-9) return `${formatScalarReadout(length_m * 1e9, 4)} nm`;
    if (length_m >= 1e-10) return `${formatScalarReadout(length_m * 1e10, 4)} \u00c5`;
    return `${formatScalarReadout(length_m * 1e12, 4)} pm`;
}

export function computeFitted2DFrame(
    Lx: number,
    Ly: number,
    maxSidePx: number,
): { readonly widthPx: number; readonly heightPx: number } {
    if (
        !Number.isFinite(Lx) ||
        !Number.isFinite(Ly) ||
        Lx <= 0 ||
        Ly <= 0 ||
        Math.abs(Lx - Ly) <= 1e-9 * Math.max(Lx, Ly)
    ) {
        return { widthPx: maxSidePx, heightPx: maxSidePx };
    }
    const minSidePx = Math.max(64, Math.round(maxSidePx * 0.25));
    if (Lx >= Ly) {
        return {
            widthPx: maxSidePx,
            heightPx: Math.max(minSidePx, Math.round(maxSidePx * (Ly / Lx))),
        };
    }
    return {
        widthPx: Math.max(minSidePx, Math.round(maxSidePx * (Lx / Ly))),
        heightPx: maxSidePx,
    };
}

/**
 * Generates a publication hybrid `.svg` combining crisp unsmoothed `Nx x Ny` pixel data
 * with true vector frame, vector quiver arrows, vector scale bar, vector colorbar, and legend.
 */
export function download2DTextureAsHybridSvg(opts: Canvas2DExportOptions): boolean {
    if (!opts.grid.valid) return false;
    const palette =
        themeSignal.value === 'dark' ? PUBLICATION_DARK_SVG_PALETTE : PUBLICATION_LIGHT_SVG_PALETTE;

    const spinCmap: SpinColormapMode = opts.colormap ?? 'mumax3-hsl';
    const rgba =
        opts.kind === 'spin-texture'
            ? computeSpinTextureRgbaBuffer(opts.grid, {
                  colormap: spinCmap,
                  ...(opts.treatZeroAsActive !== undefined
                      ? { treatZeroAsActive: opts.treatZeroAsActive }
                      : {}),
              })
            : computeFresnelLtemRgbaBuffer(opts.grid, {
                  defocusSign: opts.defocusSign ?? 1,
                  tiltDeg: opts.tiltDeg ?? 0,
                  ...(opts.characteristicLength_m !== undefined
                      ? { characteristicLength_m: opts.characteristicLength_m }
                      : {}),
                  periodic: opts.periodic ?? false,
              });

    const pngDataUrl = rgbaBufferToExactPngDataUrl(rgba);
    if (!pngDataUrl) return false;

    const maxBox = 460;
    const fitted = computeFitted2DFrame(opts.grid.Lx, opts.grid.Ly, maxBox);
    const imgW = fitted.widthPx;
    const imgH = fitted.heightPx;
    const svgW = 640;
    const marginX = 48;
    const imgLeft = Math.round((svgW - imgW) * 0.5);

    const titleLines = wrapSvgHeaderText(opts.title, 58);
    const subtitleLines = wrapSvgHeaderText(opts.subtitle, 78);
    const paramLines =
        opts.paramSummary && opts.paramSummary.trim().length > 0
            ? wrapSvgHeaderText(opts.paramSummary, 82)
            : [];

    const tiltVal = opts.tiltDeg ?? 0;
    const tiltStr = tiltVal > 0 ? `+${tiltVal}\u00b0` : `${tiltVal}\u00b0`;
    const isZh = localeSignal.value === 'zh-CN';
    const rawLegendText =
        opts.kind === 'spin-texture'
            ? spinCmap === 'mz-burd'
                ? isZh
                    ? '图例：纯 m_z 蓝白红发散色图（深蓝 −z，近白 0，深红 +z）叠加面内自旋方向矢量箭头'
                    : 'Legend: Pure m_z Blue-White-Red diverging map (deep blue -z, white 0, crimson +z) with in-plane quiver vectors'
                : isZh
                  ? '图例：MuMax3 黑白明度 (0.5 + 0.5 m_z) + 面内 HSL 方位角色相 atan2(m_y, m_x)'
                  : 'Legend: MuMax3 B/W lightness (0.5 + 0.5 m_z) + in-plane HSL azimuth hue = atan2(m_y, m_x)'
            : isZh
              ? `图例：薄样品 Fresnel L-TEM 有效旋度 C_eff = (\u2202_x m_y \u2212 (1/cos\u00b2\u03b2)\u2202_y m_x) \u2212 (\u2202_x m_z)tan\u03b2 (\u03b2 = ${tiltStr}, ${
                    (opts.defocusSign ?? 1) === 1 ? '过焦 +\u0394f' : '欠焦 \u2212\u0394f'
                })`
              : `Legend: Fresnel L-TEM thin-sample C_eff = (\u2202_x m_y \u2212 (1/cos\u00b2\u03b2)\u2202_y m_x) \u2212 (\u2202_x m_z)tan\u03b2 (\u03b2 = ${tiltStr}, ${
                    (opts.defocusSign ?? 1) === 1 ? 'overfocus +\u0394f' : 'underfocus \u2212\u0394f'
                })`;
    const legendLines = wrapSvgHeaderText(rawLegendText, 76);

    const headerHeight =
        20 +
        titleLines.length * 19 +
        subtitleLines.length * 16 +
        (paramLines.length > 0 ? 3 + paramLines.length * 14 : 0);
    const imgTop = headerHeight + 10;
    const footerTop = imgTop + imgH;
    const hasSvgHslWheel = opts.kind === 'spin-texture' && spinCmap === 'mumax3-hsl';
    const svgH = footerTop + (hasSvgHslWheel ? 104 : 88) + legendLines.length * 16;

    const scaleBar = choosePhysicalScaleBar(opts.grid.Lx);
    const barPx = Number((scaleBar.fractionOfWidth * imgW).toFixed(2));
    const barX2 = imgLeft + imgW - 16;
    const barX1 = Number((barX2 - barPx).toFixed(2));
    const barY = imgTop + imgH - 16;

    const arrowXmlParts: string[] = [];
    if (opts.kind === 'spin-texture' && opts.showQuiver !== false) {
        const arrows = computeQuiverArrows(opts.grid, imgW, imgH, {
            targetArrowsPerAxis: 16,
        });
        for (const a of arrows) {
            const tx = Number((imgLeft + a.tailXPx).toFixed(2));
            const ty = Number((imgTop + a.tailYPx).toFixed(2));
            const px = Number((imgLeft + a.tipXPx).toFixed(2));
            const py = Number((imgTop + a.tipYPx).toFixed(2));
            const w1x = Number((imgLeft + a.wing1XPx).toFixed(2));
            const w1y = Number((imgTop + a.wing1YPx).toFixed(2));
            const w2x = Number((imgLeft + a.wing2XPx).toFixed(2));
            const w2y = Number((imgTop + a.wing2YPx).toFixed(2));
            const dAttr = `M${tx},${ty} L${px},${py} M${w1x},${w1y} L${px},${py} L${w2x},${w2y}`;
            const isDark = spinCmap === 'mumax3-hsl' && a.mz < -0.15;
            const halo =
                spinCmap === 'mz-burd'
                    ? 'rgba(255,255,255,0.88)'
                    : isDark
                      ? 'rgba(0,0,0,0.68)'
                      : 'rgba(255,255,255,0.75)';
            const ink = isDark ? '#f9fafb' : '#111827';
            arrowXmlParts.push(
                `<path d="${dAttr}" fill="none" stroke="${halo}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`,
                `<path d="${dAttr}" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`,
            );
        }
    }

    const cbarLeft = hasSvgHslWheel ? marginX + 68 : marginX;
    const cbarW = 200;
    const cbarTop = footerTop + (hasSvgHslWheel ? 22 : 18);
    const cbarH = 10;
    const cbarStopsXml =
        opts.kind === 'spin-texture' && spinCmap === 'mz-burd'
            ? THESIS_BURD_STOPS.map(
                  (st) => `    <stop offset="${Math.round(st.t * 100)}%" stop-color="${st.hex}"/>`,
              )
            : [
                  '    <stop offset="0%" stop-color="#050505"/>',
                  '    <stop offset="50%" stop-color="#808080"/>',
                  '    <stop offset="100%" stop-color="#fafafa"/>',
              ];
    const cbarLeftLbl = opts.kind === 'spin-texture' ? 'm_z = \u22121' : '\u2212\u0394I';
    const cbarMidLbl = opts.kind === 'spin-texture' ? '0' : 'I\u2080';
    const cbarRightLbl = opts.kind === 'spin-texture' ? '+1' : '+\u0394I';

    const wheelXmlParts: string[] = [];
    if (hasSvgHslWheel) {
        const wCx = marginX + 18;
        const wCy = footerTop + 31;
        const wRo = 14.5;
        const wRi = 5.0;
        wheelXmlParts.push('<g data-svg-colorwheel="true">');
        for (const sec of HSL_WHEEL_SECTORS_36) {
            const dPath = buildSvgWheelSectorPath(wCx, wCy, wRo, wRi, sec.startRad, sec.endRad);
            wheelXmlParts.push(
                `  <path d="${dPath}" fill="${sec.hex}" stroke="${sec.hex}" stroke-width="0.45"/>`,
            );
        }
        wheelXmlParts.push(
            `  <circle cx="${wCx}" cy="${wCy}" r="${wRo}" fill="none" stroke="${palette.foreground}" stroke-width="0.85"/>`,
            `  <circle cx="${wCx}" cy="${wCy}" r="${wRi}" fill="none" stroke="${palette.foreground}" stroke-width="0.75"/>`,
            `  <text x="${wCx}" y="${wCy - 17}" text-anchor="middle" fill="${palette.muted}" font-family="${escapeXml(palette.fontMono)}" font-size="9.5">+y</text>`,
            `  <text x="${wCx + 17.5}" y="${wCy + 3.5}" fill="${palette.muted}" font-family="${escapeXml(palette.fontMono)}" font-size="9.5">+x</text>`,
            '</g>',
        );
    }

    const headerTextXml: string[] = [];
    let hy = 10;
    for (const tLine of titleLines) {
        hy += 19;
        headerTextXml.push(
            `<text x="${marginX}" y="${hy}" fill="${palette.foreground}" font-family="${escapeXml(palette.fontSans)}" font-size="15" font-weight="600">${escapeXml(tLine)}</text>`,
        );
    }
    for (const sLine of subtitleLines) {
        hy += 16;
        headerTextXml.push(
            `<text x="${marginX}" y="${hy}" fill="${palette.muted}" font-family="${escapeXml(palette.fontMono)}" font-size="11">${escapeXml(sLine)}</text>`,
        );
    }
    if (paramLines.length > 0) {
        hy += 3;
        for (const pLine of paramLines) {
            hy += 14;
            headerTextXml.push(
                `<text x="${marginX}" y="${hy}" fill="${palette.muted}" font-family="${escapeXml(palette.fontMono)}" font-size="10.5">${escapeXml(pLine)}</text>`,
            );
        }
    }

    const legendTextXml: string[] = [];
    let ly = hasSvgHslWheel ? footerTop + 54 : cbarTop + 26;
    for (const lLine of legendLines) {
        ly += 16;
        legendTextXml.push(
            `<text x="${marginX}" y="${ly}" fill="${palette.foreground}" font-family="${escapeXml(palette.fontSans)}" font-size="11">${escapeXml(lLine)}</text>`,
        );
    }
    const gridFooterStr = isZh
        ? `采样网格: ${opts.grid.Nx} \u00d7 ${opts.grid.Ny} | 视场尺寸: ${formatPhysicalLengthAuto(opts.grid.Lx)} \u00d7 ${formatPhysicalLengthAuto(opts.grid.Ly)}`
        : `Grid: ${opts.grid.Nx} \u00d7 ${opts.grid.Ny} cells | Field of view: ${formatPhysicalLengthAuto(opts.grid.Lx)} \u00d7 ${formatPhysicalLengthAuto(opts.grid.Ly)}`;

    const svgXml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}">`,
        '<defs>',
        '  <linearGradient id="cf-export-cbar" x1="0%" y1="0%" x2="100%" y2="0%">',
        ...cbarStopsXml,
        '  </linearGradient>',
        '</defs>',
        `<rect x="0" y="0" width="${svgW}" height="${svgH}" fill="${palette.background}"/>`,
        ...headerTextXml,
        `<image x="${imgLeft}" y="${imgTop}" width="${imgW}" height="${imgH}" href="${pngDataUrl}" xlink:href="${pngDataUrl}" preserveAspectRatio="none" image-rendering="pixelated" style="image-rendering: crisp-edges; image-rendering: pixelated;"/>`,
        ...arrowXmlParts,
        `<rect x="${imgLeft}" y="${imgTop}" width="${imgW}" height="${imgH}" fill="none" stroke="${palette.foreground}" stroke-width="1.25"/>`,
        // Scale bar with high-contrast backing capsule
        `<rect x="${Number((barX1 - 8).toFixed(2))}" y="${barY - 18}" width="${Number((barPx + 16).toFixed(2))}" height="26" rx="3" fill="rgba(17,24,39,0.78)"/>`,
        `<line x1="${barX1}" y1="${barY}" x2="${barX2}" y2="${barY}" stroke="#f9fafb" stroke-width="2.5"/>`,
        `<text x="${Number(((barX1 + barX2) * 0.5).toFixed(2))}" y="${barY - 5}" text-anchor="middle" fill="#f9fafb" font-family="${escapeXml(palette.fontMono)}" font-size="11">${escapeXml(scaleBar.label)}</text>`,
        // Vector Colorbar (+ HSL Color Wheel in mumax3-hsl mode)
        '<g data-svg-legend="true">',
        ...wheelXmlParts,
        `<rect x="${cbarLeft}" y="${cbarTop}" width="${cbarW}" height="${cbarH}" fill="url(#cf-export-cbar)" stroke="${palette.foreground}" stroke-width="0.9"/>`,
        `<text x="${cbarLeft}" y="${cbarTop + 23}" fill="${palette.muted}" font-family="${escapeXml(palette.fontMono)}" font-size="10.5">${escapeXml(cbarLeftLbl)}</text>`,
        `<text x="${cbarLeft + cbarW * 0.5}" y="${cbarTop + 23}" text-anchor="middle" fill="${palette.muted}" font-family="${escapeXml(palette.fontMono)}" font-size="10.5">${escapeXml(cbarMidLbl)}</text>`,
        `<text x="${cbarLeft + cbarW}" y="${cbarTop + 23}" text-anchor="end" fill="${palette.muted}" font-family="${escapeXml(palette.fontMono)}" font-size="10.5">${escapeXml(cbarRightLbl)}</text>`,
        ...legendTextXml,
        '</g>',
        `<text x="${marginX}" y="${ly + 20}" fill="${palette.muted}" font-family="${escapeXml(palette.fontMono)}" font-size="11">${escapeXml(gridFooterStr)}</text>`,
        '</svg>',
    ].join('\n');

    return downloadBlobSafe({
        content: svgXml,
        filename: `${opts.filenameBase}.svg`,
        mimeType: 'image/svg+xml;charset=utf-8',
    }).triggered;
}

/**
 * Renders a crisp HiDPI publication `.png` of a 2D Spin Texture or Tilted Fresnel L-TEM
 * micrograph with unsmoothed pixels, quiver vectors, scale bar, colorbar, and annotations.
 */
export async function download2DTextureAsHiDpiPng(
    opts: Canvas2DExportOptions,
): Promise<boolean> {
    if (!opts.grid.valid || typeof document === 'undefined') return false;
    const palette =
        themeSignal.value === 'dark' ? PUBLICATION_DARK_SVG_PALETTE : PUBLICATION_LIGHT_SVG_PALETTE;

    const spinCmapPng: SpinColormapMode = opts.colormap ?? 'mumax3-hsl';
    const hasPngHslWheel = opts.kind === 'spin-texture' && spinCmapPng === 'mumax3-hsl';
    const rgba =
        opts.kind === 'spin-texture'
            ? computeSpinTextureRgbaBuffer(opts.grid, {
                  colormap: spinCmapPng,
                  ...(opts.treatZeroAsActive !== undefined
                      ? { treatZeroAsActive: opts.treatZeroAsActive }
                      : {}),
              })
            : computeFresnelLtemRgbaBuffer(opts.grid, {
                  defocusSign: opts.defocusSign ?? 1,
                  tiltDeg: opts.tiltDeg ?? 0,
                  ...(opts.characteristicLength_m !== undefined
                      ? { characteristicLength_m: opts.characteristicLength_m }
                      : {}),
                  periodic: opts.periodic ?? false,
              });

    const scratch = document.createElement('canvas');
    scratch.width = rgba.width;
    scratch.height = rgba.height;
    const sCtx = scratch.getContext('2d');
    if (!sCtx) return false;
    const imgData = sCtx.createImageData(rgba.width, rgba.height);
    imgData.data.set(rgba.data);
    sCtx.putImageData(imgData, 0, 0);

    const maxBox = 920;
    const fitted = computeFitted2DFrame(opts.grid.Lx, opts.grid.Ly, maxBox);
    const imgW = fitted.widthPx;
    const imgH = fitted.heightPx;
    const outW = 1280;
    const marginX = 96;
    const padX = Math.round((outW - imgW) * 0.5);

    const titleLines = wrapSvgHeaderText(opts.title, 58);
    const subtitleLines = wrapSvgHeaderText(opts.subtitle, 78);
    const paramLines =
        opts.paramSummary && opts.paramSummary.trim().length > 0
            ? wrapSvgHeaderText(opts.paramSummary, 82)
            : [];

    const tiltVal = opts.tiltDeg ?? 0;
    const tiltStr = tiltVal > 0 ? `+${tiltVal}\u00b0` : `${tiltVal}\u00b0`;
    const isZh = localeSignal.value === 'zh-CN';
    const rawLegendText =
        opts.kind === 'spin-texture'
            ? spinCmapPng === 'mz-burd'
                ? isZh
                    ? '图例：纯 m_z 蓝白红发散色图（深蓝 −z，近白 0，深红 +z）叠加面内自旋方向矢量箭头'
                    : 'Legend: Pure m_z Blue-White-Red diverging map (deep blue -z, white 0, crimson +z) with in-plane quiver vectors'
                : isZh
                  ? '图例：MuMax3 黑白明度 (0.5 + 0.5 m_z) + 面内 HSL 方位角色相 atan2(m_y, m_x)'
                  : 'Legend: MuMax3 B/W lightness (0.5 + 0.5 m_z) + in-plane HSL azimuth hue = atan2(m_y, m_x)'
            : isZh
              ? `图例：薄样品 Fresnel L-TEM 有效旋度 C_eff = (\u2202_x m_y \u2212 (1/cos\u00b2\u03b2)\u2202_y m_x) \u2212 (\u2202_x m_z)tan\u03b2 (\u03b2 = ${tiltStr}, ${
                    (opts.defocusSign ?? 1) === 1 ? '过焦 +\u0394f' : '欠焦 \u2212\u0394f'
                })`
              : `Legend: Fresnel L-TEM thin-sample C_eff = (\u2202_x m_y \u2212 (1/cos\u00b2\u03b2)\u2202_y m_x) \u2212 (\u2202_x m_z)tan\u03b2 (\u03b2 = ${tiltStr}, ${
                    (opts.defocusSign ?? 1) === 1 ? 'overfocus +\u0394f' : 'underfocus \u2212\u0394f'
                })`;
    const legendLines = wrapSvgHeaderText(rawLegendText, 76);

    const headerHeight =
        40 +
        titleLines.length * 38 +
        subtitleLines.length * 32 +
        (paramLines.length > 0 ? 6 + paramLines.length * 28 : 0);
    const padTop = headerHeight + 20;
    const footerTop = padTop + imgH;
    const outH = footerTop + (hasPngHslWheel ? 204 : 176) + legendLines.length * 32;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) return false;

    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, outW, outH);

    let hy = 20;
    ctx.fillStyle = palette.foreground;
    ctx.font = `600 30px ${palette.fontSans}`;
    for (const tLine of titleLines) {
        hy += 38;
        ctx.fillText(tLine, marginX, hy);
    }

    ctx.fillStyle = palette.muted;
    ctx.font = `400 22px ${palette.fontMono}`;
    for (const sLine of subtitleLines) {
        hy += 32;
        ctx.fillText(sLine, marginX, hy);
    }

    if (paramLines.length > 0) {
        hy += 6;
        ctx.font = `400 20px ${palette.fontMono}`;
        for (const pLine of paramLines) {
            hy += 28;
            ctx.fillText(pLine, marginX, hy);
        }
    }

    ctx.imageSmoothingEnabled = false;
    const vendorCtx = ctx as unknown as Record<string, unknown>;
    if ('webkitImageSmoothingEnabled' in vendorCtx) vendorCtx.webkitImageSmoothingEnabled = false;
    if ('mozImageSmoothingEnabled' in vendorCtx) vendorCtx.mozImageSmoothingEnabled = false;
    ctx.drawImage(scratch, padX, padTop, imgW, imgH);

    if (opts.kind === 'spin-texture' && opts.showQuiver !== false) {
        const arrows = computeQuiverArrows(opts.grid, imgW, imgH, {
            targetArrowsPerAxis: 16,
        });
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const a of arrows) {
            const isDark = spinCmapPng === 'mumax3-hsl' && a.mz < -0.15;
            ctx.strokeStyle =
                spinCmapPng === 'mz-burd'
                    ? 'rgba(255,255,255,0.88)'
                    : isDark
                      ? 'rgba(0,0,0,0.68)'
                      : 'rgba(255,255,255,0.75)';
            ctx.lineWidth = 5.2;
            ctx.beginPath();
            ctx.moveTo(padX + a.tailXPx, padTop + a.tailYPx);
            ctx.lineTo(padX + a.tipXPx, padTop + a.tipYPx);
            ctx.moveTo(padX + a.wing1XPx, padTop + a.wing1YPx);
            ctx.lineTo(padX + a.tipXPx, padTop + a.tipYPx);
            ctx.lineTo(padX + a.wing2XPx, padTop + a.wing2YPx);
            ctx.stroke();

            ctx.strokeStyle = isDark ? '#f9fafb' : '#111827';
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.moveTo(padX + a.tailXPx, padTop + a.tailYPx);
            ctx.lineTo(padX + a.tipXPx, padTop + a.tipYPx);
            ctx.moveTo(padX + a.wing1XPx, padTop + a.wing1YPx);
            ctx.lineTo(padX + a.tipXPx, padTop + a.tipYPx);
            ctx.lineTo(padX + a.wing2XPx, padTop + a.wing2YPx);
            ctx.stroke();
        }
    }

    ctx.strokeStyle = palette.foreground;
    ctx.lineWidth = 2;
    ctx.strokeRect(padX, padTop, imgW, imgH);

    // Scale bar
    const scaleBar = choosePhysicalScaleBar(opts.grid.Lx);
    const barPx = scaleBar.fractionOfWidth * imgW;
    const barX2 = padX + imgW - 32;
    const barX1 = barX2 - barPx;
    const barY = padTop + imgH - 32;

    ctx.fillStyle = 'rgba(17, 24, 39, 0.78)';
    ctx.fillRect(barX1 - 14, barY - 36, barPx + 28, 50);
    ctx.strokeStyle = '#f9fafb';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(barX1, barY);
    ctx.lineTo(barX2, barY);
    ctx.stroke();
    ctx.fillStyle = '#f9fafb';
    ctx.font = '500 20px "JetBrains Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(scaleBar.label, (barX1 + barX2) * 0.5, barY - 10);
    ctx.textAlign = 'start';

    // Colorbar (+ HiDPI HSL Azimuth Color Wheel in mumax3-hsl mode)
    if (hasPngHslWheel) {
        const wCx = marginX + 34;
        const wCy = footerTop + 60;
        const wRo = 27;
        const wRi = 9.5;
        for (const sec of HSL_WHEEL_SECTORS_36) {
            ctx.beginPath();
            ctx.arc(wCx, wCy, wRo, -sec.startRad, -sec.endRad, true);
            ctx.arc(wCx, wCy, wRi, -sec.endRad, -sec.startRad, false);
            ctx.closePath();
            ctx.fillStyle = sec.hex;
            ctx.fill();
            ctx.strokeStyle = sec.hex;
            ctx.lineWidth = 0.9;
            ctx.stroke();
        }
        ctx.strokeStyle = palette.foreground;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(wCx, wCy, wRo, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(wCx, wCy, wRi, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.fillStyle = palette.muted;
        ctx.font = '400 18px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('+y', wCx, wCy - 32);
        ctx.textAlign = 'start';
        ctx.fillText('+x', wCx + 33, wCy + 6);
    }

    const cbarX = hasPngHslWheel ? marginX + 128 : marginX;
    const cbarY = footerTop + (hasPngHslWheel ? 42 : 34);
    const cbarW = 400;
    const cbarH = 20;
    const grad = ctx.createLinearGradient(cbarX, 0, cbarX + cbarW, 0);
    if (opts.kind === 'spin-texture' && spinCmapPng === 'mz-burd') {
        for (const st of THESIS_BURD_STOPS) {
            grad.addColorStop(st.t, st.hex);
        }
    } else {
        grad.addColorStop(0, '#050505');
        grad.addColorStop(0.5, '#808080');
        grad.addColorStop(1, '#fafafa');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(cbarX, cbarY, cbarW, cbarH);
    ctx.strokeStyle = palette.foreground;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(cbarX, cbarY, cbarW, cbarH);

    ctx.fillStyle = palette.muted;
    ctx.font = '400 19px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(opts.kind === 'spin-texture' ? 'm_z = \u22121' : '\u2212\u0394I', cbarX, cbarY + 44);
    ctx.textAlign = 'center';
    ctx.fillText(opts.kind === 'spin-texture' ? '0' : 'I\u2080', cbarX + cbarW * 0.5, cbarY + 44);
    ctx.textAlign = 'end';
    ctx.fillText(opts.kind === 'spin-texture' ? '+1' : '+\u0394I', cbarX + cbarW, cbarY + 44);
    ctx.textAlign = 'start';

    ctx.fillStyle = palette.foreground;
    ctx.font = `400 22px ${palette.fontSans}`;
    let ly = hasPngHslWheel ? footerTop + 104 : cbarY + 52;
    for (const lLine of legendLines) {
        ly += 32;
        ctx.fillText(lLine, marginX, ly);
    }

    const gridFooterStr = isZh
        ? `采样网格: ${opts.grid.Nx} \u00d7 ${opts.grid.Ny} | 视场尺寸: ${formatPhysicalLengthAuto(opts.grid.Lx)} \u00d7 ${formatPhysicalLengthAuto(opts.grid.Ly)}`
        : `Grid: ${opts.grid.Nx} \u00d7 ${opts.grid.Ny} cells | Field of view: ${formatPhysicalLengthAuto(opts.grid.Lx)} \u00d7 ${formatPhysicalLengthAuto(opts.grid.Ly)}`;
    ctx.fillStyle = palette.muted;
    ctx.font = '400 20px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(gridFooterStr, marginX, ly + 38);

    const pngBlob = await canvasToPngBlob(outCanvas);
    if (!pngBlob) return false;
    return downloadBlobSafe({
        content: pngBlob,
        filename: `${opts.filenameBase}.png`,
        mimeType: 'image/png',
    }).triggered;
}

/**
 * Lightbox Modal for 2D Spin Texture or Tilted Fresnel L-TEM Canvas (`480px` max side HiDPI).
 */
export function Canvas2DLightboxModal(props: {
    readonly open: boolean;
    readonly onClose: () => void;
    readonly exportOpts: Canvas2DExportOptions;
}): JSX.Element | null {
    const { open, onClose, exportOpts } = props;
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const closeBtnRef = useRef<HTMLButtonElement | null>(null);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        if (!open) return;
        if (!isCoarseTouchDevice()) {
            closeBtnRef.current?.focus({ preventScroll: true });
        }
        const onKey = (ev: KeyboardEvent): void => {
            if (ev.key === 'Escape') {
                ev.preventDefault();
                onCloseRef.current();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open]);

    useEffect(() => {
        if (!open || !canvasRef.current || !exportOpts.grid.valid) return;
        const fitted = computeFitted2DFrame(exportOpts.grid.Lx, exportOpts.grid.Ly, 480);
        if (exportOpts.kind === 'spin-texture') {
                    paintSpinTextureCanvas(
                canvasRef.current as unknown as CanvasElementLike,
                exportOpts.grid,
                {
                    cssWidth: fitted.widthPx,
                    cssHeight: fitted.heightPx,
                    showQuiver: exportOpts.showQuiver !== false,
                    colormap: exportOpts.colormap ?? 'mumax3-hsl',
                    ...(exportOpts.treatZeroAsActive !== undefined
                        ? { treatZeroAsActive: exportOpts.treatZeroAsActive }
                        : {}),
                    targetArrowsPerAxis: 18,
                },
            );
        } else {
            paintFresnelLtemCanvas(
                canvasRef.current as unknown as CanvasElementLike,
                exportOpts.grid,
                {
                    cssWidth: fitted.widthPx,
                    cssHeight: fitted.heightPx,
                    defocusSign: exportOpts.defocusSign ?? 1,
                    tiltDeg: exportOpts.tiltDeg ?? 0,
                    ...(exportOpts.characteristicLength_m !== undefined
                        ? { characteristicLength_m: exportOpts.characteristicLength_m }
                        : {}),
                    periodic: exportOpts.periodic ?? false,
                },
            );
        }
    }, [open, exportOpts]);

    if (!open) return null;

    return (
        <div
            role="dialog"
            aria-modal="true"
            tabIndex={-1}
            data-lightbox-modal={exportOpts.filenameBase}
            aria-label={exportOpts.title}
            onKeyDown={(e) => {
                if ((e as unknown as KeyboardEvent).key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    onCloseRef.current();
                }
            }}
            onClick={(e) => {
                if (e.target === e.currentTarget) {
                    onCloseRef.current();
                }
            }}
            style={{ backgroundColor: 'rgba(0, 0, 0, 0.58)' }}
            class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
        >
            <div class="w-full max-w-2xl border border-foreground rounded bg-background divide-y divide-border overflow-hidden min-w-0">
                <div class="px-4 py-2.5 bg-surface flex items-start justify-between gap-2 flex-wrap">
                    <div class="min-w-0 space-y-0.5">
                        <div class="cf-section-title text-foreground">{exportOpts.title}</div>
                        <div class="cf-sublabel text-text-muted">{exportOpts.subtitle}</div>
                        {exportOpts.paramSummary ? (
                            <div class="cf-code text-[11px] text-text-muted break-words">
                                {exportOpts.paramSummary}
                            </div>
                        ) : null}
                    </div>
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <button
                            type="button"
                            onClick={() => {
                                void download2DTextureAsHiDpiPng(exportOpts);
                            }}
                            class={BTN_SMALL}
                        >
                            <Bi en="Download PNG Image" zh="下载 PNG 图像" />
                        </button>
                        <button
                            type="button"
                            onClick={() => download2DTextureAsHybridSvg(exportOpts)}
                            class={BTN_SMALL}
                        >
                            <Bi en="Download SVG Image" zh="下载 SVG 图像" />
                        </button>
                        <button
                            ref={closeBtnRef}
                            type="button"
                            data-action="close-lightbox"
                            onClick={onClose}
                            class="cf-btn inline-flex items-center h-7 border border-foreground rounded bg-background px-2.5 text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Close (Esc)" zh="关闭 (Esc)" />
                        </button>
                    </div>
                </div>
                <div class="p-4 flex flex-col items-center gap-2.5 bg-background overflow-x-auto">
                    <canvas
                        ref={canvasRef}
                        class="border border-border rounded block max-w-full"
                    />
                    {/* Visible Colorbar (+ HSL Color Wheel in mumax3-hsl mode) Inside 2D Lightbox */}
                    {exportOpts.kind === 'spin-texture' ? (
                        <SpinColormapLegend
                            colormap={exportOpts.colormap ?? 'mumax3-hsl'}
                            showDetailedCaption
                            className="w-full max-w-md border border-border rounded bg-surface px-3 py-2 space-y-1.5 text-[11.5px]"
                        />
                    ) : (
                        <div
                            data-chart-legend
                            class="w-full max-w-md border border-border rounded bg-surface px-3 py-2 space-y-1.5 text-[11.5px]"
                        >
                            <div class="flex items-center gap-2">
                                <span class="text-[11px] text-text-muted shrink-0">
                                    {'\u2212\u0394I'}
                                </span>
                                <div
                                    class="flex-1 h-2.5 rounded-sm border border-border"
                                    style={{
                                        background:
                                            'linear-gradient(90deg, #0a0a0a 0%, #808080 50%, #f8fafc 100%)',
                                    }}
                                />
                                <span class="text-[11px] text-text-muted shrink-0">
                                    {'+\u0394I'}
                                </span>
                            </div>
                            <div class="cf-sublabel text-foreground text-center">
                                <RichBiProse
                                    text={biCopy(
                                        `Thin-sample Fresnel L-TEM contrast: C_eff = (\u2202_x m_y \u2212 (1/cos\u00b2\u03b2)\u2202_y m_x) \u2212 (\u2202_x m_z) tan \u03b2 (\u03b2 = ${(exportOpts.tiltDeg ?? 0) > 0 ? `+${exportOpts.tiltDeg ?? 0}` : `${exportOpts.tiltDeg ?? 0}`}\u00b0)`,
                                        `薄样品 Fresnel L-TEM 有效相位旋度：C_eff = (\u2202_x m_y \u2212 (1/cos\u00b2\u03b2)\u2202_y m_x) \u2212 (\u2202_x m_z) tan \u03b2 (\u03b2 = ${(exportOpts.tiltDeg ?? 0) > 0 ? `+${exportOpts.tiltDeg ?? 0}` : `${exportOpts.tiltDeg ?? 0}`}\u00b0)`,
                                    )}
                                />
                            </div>
                        </div>
                    )}
                    <div class="cf-sublabel text-text-muted text-center">
                        <Bi en="Grid" zh="采样网格" /> {exportOpts.grid.Nx} {'\u00d7'}{' '}
                        {exportOpts.grid.Ny} |{' '}
                        {formatPhysicalLengthAuto(exportOpts.grid.Lx)} {'\u00d7'}{' '}
                        {formatPhysicalLengthAuto(exportOpts.grid.Ly)}
                    </div>
                </div>
            </div>
        </div>
    );
}
