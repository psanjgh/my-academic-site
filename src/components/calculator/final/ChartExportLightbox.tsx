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
    computeFresnelLtemRgbaBuffer,
    computeQuiverArrows,
    computeSpinTextureRgbaBuffer,
    paintFresnelLtemCanvas,
    paintSpinTextureCanvas,
    type CanvasElementLike,
    type RgbaImageBuffer,
} from '../../../utils/calculator/canvas2d.ts';
import {
    CSS_VAR_SVG_PALETTE,
    PUBLICATION_DARK_SVG_PALETTE,
    PUBLICATION_LIGHT_SVG_PALETTE,
    escapeXml,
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
import { MathSym, RichBiProse } from './MathTokens.tsx';
import { BTN_SMALL } from './FinalPrimitives.tsx';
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
            'Callen-Callen Thermal Scaling vs Reduced Magnetization m(T)',
            'Callen-Callen 有限温度参数幂律标度曲线',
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
    if (locale === 'zh-CN') {
        const entry = PLOT_KIND_BILINGUAL_TITLE[plot.kind];
        return entry ? entry.zh : plot.title;
    }
    return plot.title;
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
            {props.series.map((s) => (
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
                            stroke={resolveVNodeStroke(s.strokeToken)}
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
    const activeTheme = themeSignal.value;
    const palette =
        activeTheme === 'dark' ? PUBLICATION_DARK_SVG_PALETTE : PUBLICATION_LIGHT_SVG_PALETTE;
    const resolvedTitle =
        titleOverride ?? resolveLocalizedPlotTitle(plot, localeSignal.value);
    const xml = serializePublicationSvg(plot, {
        theme: activeTheme,
        includeBackgroundRect: true,
        includeHeaderAndLegend: true,
        ...(subtitle !== undefined ? { subtitle } : {}),
        titleOverride: resolvedTitle,
    });
    const dims = parseSvgRootDimensions(xml, plot.width, plot.height);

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
    const resolvedTitle =
        titleOverride ?? resolveLocalizedPlotTitle(plot, localeSignal.value);
    const xml = serializePublicationSvg(plot, {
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
                        {plot.emptyReason ?? 'No plot data'}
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
                                stroke-width={1}
                                stroke-opacity={g.kind === 'dx-cell' ? 0.45 : 1}
                            />
                        ) : (
                            <line
                                key={`gh-${idx}`}
                                x1={b.left}
                                y1={g.positionPx}
                                x2={b.right}
                                y2={g.positionPx}
                                stroke={CSS_VAR_SVG_PALETTE.border}
                                stroke-width={1}
                                stroke-opacity={g.kind === 'dx-cell' ? 0.45 : 1}
                            />
                        ),
                    )}

                    {plot.referenceLines.map((r) =>
                        r.orientation === 'vertical' ? (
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
                                {r.label ? (
                                    <text
                                        x={r.positionPx + 3}
                                        y={b.top + 12}
                                        fill={CSS_VAR_SVG_PALETTE.muted}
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
                                {r.label ? (
                                    <text
                                        x={b.right - 4}
                                        y={r.positionPx - 4}
                                        text-anchor="end"
                                        fill={CSS_VAR_SVG_PALETTE.muted}
                                        font-family={CSS_VAR_SVG_PALETTE.fontMono}
                                        font-size={10}
                                    >
                                        {r.label}
                                    </text>
                                ) : null}
                            </g>
                        ),
                    )}

                    <rect
                        x={b.left}
                        y={b.top}
                        width={b.width}
                        height={b.height}
                        fill="none"
                        stroke={CSS_VAR_SVG_PALETTE.border}
                        stroke-width={1}
                    />

                    {plot.series.map((s) =>
                        s.pathD ? (
                            <path
                                key={s.id}
                                d={s.pathD}
                                fill="none"
                                stroke={resolveVNodeStroke(s.strokeToken)}
                                stroke-width={s.strokeWidth}
                                stroke-linecap="round"
                                stroke-linejoin="round"
                                stroke-dasharray={resolveDashArray(s.dashStyle)}
                            />
                        ) : null,
                    )}

                    {plot.markers.map((m) => {
                        const stroke = resolveVNodeStroke(m.strokeToken);
                        const fill = resolveVNodeStroke(m.fillToken);
                        const r = m.radiusPx;
                        return (
                            <g key={m.id}>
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
                                {m.label ? (
                                    <text
                                        x={m.xPx + r + 3}
                                        y={m.yPx - 3}
                                        fill={CSS_VAR_SVG_PALETTE.foreground}
                                        font-family={CSS_VAR_SVG_PALETTE.fontMono}
                                        font-size={10}
                                    >
                                        {m.label}
                                    </text>
                                ) : null}
                            </g>
                        );
                    })}

                    {plot.xTicks.map((t, idx) => (
                        <g key={`xt-${idx}`}>
                            <line
                                x1={t.positionPx}
                                y1={b.bottom}
                                x2={t.positionPx}
                                y2={b.bottom + 4}
                                stroke={CSS_VAR_SVG_PALETTE.foreground}
                                stroke-width={1}
                            />
                            <text
                                x={t.positionPx}
                                y={b.bottom + 17}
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
                                x1={b.left - 4}
                                y1={t.positionPx}
                                x2={b.left}
                                y2={t.positionPx}
                                stroke={CSS_VAR_SVG_PALETTE.foreground}
                                stroke-width={1}
                            />
                            <text
                                x={b.left - 8}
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
    readonly subtitle?: string;
    readonly headerExtra?: ComponentChildren;
}): JSX.Element {
    const { plot, filenameBase, subtitle, headerExtra } = props;
    const locale = localeSignal.value;
    const localizedTitle = resolveLocalizedPlotTitle(plot, locale);
    const [lightboxOpen, setLightboxOpen] = useState(false);
    const zoomBtnRef = useRef<HTMLButtonElement | null>(null);
    const closeBtnRef = useRef<HTMLButtonElement | null>(null);

    useEffect(() => {
        if (!lightboxOpen) return;
        closeBtnRef.current?.focus({ preventScroll: true });
        const onKey = (ev: KeyboardEvent): void => {
            if (ev.key === 'Escape') {
                ev.preventDefault();
                setLightboxOpen(false);
                zoomBtnRef.current?.focus({ preventScroll: true });
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [lightboxOpen]);

    const closeLightbox = (): void => {
        setLightboxOpen(false);
        zoomBtnRef.current?.focus({ preventScroll: true });
    };

    return (
        <>
            <figure
                data-svg-plot-card={filenameBase}
                class="m-0 border border-border rounded bg-background p-3 space-y-2 min-w-0"
            >
                <div class="flex items-start justify-between gap-2 flex-wrap">
                    <div class="min-w-0 space-y-0.5">
                        <figcaption class="text-xs font-semibold text-foreground break-words">
                            {localizedTitle}
                        </figcaption>
                        {subtitle ? (
                            <div class="cf-code text-[10.5px] text-text-muted break-words">
                                {subtitle}
                            </div>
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
                    data-lightbox-modal={filenameBase}
                    aria-label={localizedTitle}
                    onClick={(e) => {
                        if (e.target === e.currentTarget) {
                            closeLightbox();
                        }
                    }}
                    style={{ backgroundColor: 'rgba(0, 0, 0, 0.58)' }}
                    class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
                >
                    <div class="w-full max-w-4xl border border-foreground rounded bg-background divide-y divide-border overflow-hidden min-w-0">
                        <div class="px-4 py-2.5 bg-surface flex items-start justify-between gap-2 flex-wrap">
                            <div class="min-w-0 space-y-0.5">
                                <div class="cf-section-title text-foreground">{localizedTitle}</div>
                                {subtitle ? (
                                    <div class="cf-code text-[11px] text-text-muted break-words">
                                        {subtitle}
                                    </div>
                                ) : null}
                            </div>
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
    readonly defocusSign?: 1 | -1;
    readonly tiltDeg?: number;
    readonly characteristicLength_m?: number;
    readonly periodic?: boolean;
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

    const rgba =
        opts.kind === 'spin-texture'
            ? computeSpinTextureRgbaBuffer(opts.grid)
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
            ? isZh
                ? '图例：HSL 方位角色相 = atan2(m_y, m_x)，明度 = 0.5 + 0.5 m_z（黑色 −z，白色 +z）'
                : 'Legend: HSL azimuth hue = atan2(m_y, m_x), lightness = 0.5 + 0.5 m_z (black -z, white +z)'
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
    const svgH = footerTop + 88 + legendLines.length * 16;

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
            const isDark = a.mz < -0.15;
            const halo = isDark ? 'rgba(0,0,0,0.68)' : 'rgba(255,255,255,0.75)';
            const ink = isDark ? '#f9fafb' : '#111827';
            arrowXmlParts.push(
                `<path d="${dAttr}" fill="none" stroke="${halo}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`,
                `<path d="${dAttr}" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`,
            );
        }
    }

    const cbarLeft = marginX;
    const cbarW = 200;
    const cbarTop = footerTop + 18;
    const cbarH = 10;
    const cbarMidStop = opts.kind === 'spin-texture' ? '#dc2626' : '#808080';
    const cbarLeftLbl = opts.kind === 'spin-texture' ? 'm_z = \u22121' : '\u2212\u0394I';
    const cbarMidLbl = opts.kind === 'spin-texture' ? '0' : 'I\u2080';
    const cbarRightLbl = opts.kind === 'spin-texture' ? '+1' : '+\u0394I';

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
    let ly = cbarTop + 26;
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
        '    <stop offset="0%" stop-color="#0a0a0a"/>',
        `    <stop offset="50%" stop-color="${cbarMidStop}"/>`,
        '    <stop offset="100%" stop-color="#f8fafc"/>',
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
        // Vector Colorbar (Legend)
        '<g data-svg-legend="true">',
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

    const rgba =
        opts.kind === 'spin-texture'
            ? computeSpinTextureRgbaBuffer(opts.grid)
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
            ? isZh
                ? '图例：HSL 方位角色相 = atan2(m_y, m_x)，明度 = 0.5 + 0.5 m_z（黑色 −z，白色 +z）'
                : 'Legend: HSL azimuth hue = atan2(m_y, m_x), lightness = 0.5 + 0.5 m_z (black -z, white +z)'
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
    const outH = footerTop + 176 + legendLines.length * 32;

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
            const isDark = a.mz < -0.15;
            ctx.strokeStyle = isDark ? 'rgba(0,0,0,0.68)' : 'rgba(255,255,255,0.75)';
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

    // Colorbar
    const cbarX = marginX;
    const cbarY = footerTop + 34;
    const cbarW = 400;
    const cbarH = 20;
    const grad = ctx.createLinearGradient(cbarX, 0, cbarX + cbarW, 0);
    grad.addColorStop(0, '#0a0a0a');
    grad.addColorStop(0.5, opts.kind === 'spin-texture' ? '#dc2626' : '#808080');
    grad.addColorStop(1, '#f8fafc');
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
    let ly = cbarY + 52;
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

    useEffect(() => {
        if (!open) return;
        closeBtnRef.current?.focus({ preventScroll: true });
        const onKey = (ev: KeyboardEvent): void => {
            if (ev.key === 'Escape') {
                ev.preventDefault();
                onClose();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onClose]);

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
            data-lightbox-modal={exportOpts.filenameBase}
            aria-label={exportOpts.title}
            onClick={(e) => {
                if (e.target === e.currentTarget) {
                    onClose();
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
                    {/* Visible Colorbar & Legend Inside 2D Lightbox */}
                    <div
                        data-chart-legend
                        class="w-full max-w-md border border-border rounded bg-surface px-3 py-2 space-y-1.5 text-[11.5px]"
                    >
                        <div class="flex items-center gap-2">
                            <span class="text-[11px] text-text-muted shrink-0">
                                {exportOpts.kind === 'spin-texture' ? (
                                    <>
                                        <MathSym symbol="m_z" /> = {'\u2212'}1
                                    </>
                                ) : (
                                    '\u2212\u0394I'
                                )}
                            </span>
                            <div
                                class="flex-1 h-2.5 rounded-sm border border-border"
                                style={{
                                    background:
                                        exportOpts.kind === 'spin-texture'
                                            ? 'linear-gradient(90deg, #0a0a0a 0%, #dc2626 50%, #f8fafc 100%)'
                                            : 'linear-gradient(90deg, #0a0a0a 0%, #808080 50%, #f8fafc 100%)',
                                }}
                            />
                            <span class="text-[11px] text-text-muted shrink-0">
                                {exportOpts.kind === 'spin-texture' ? (
                                    <>
                                        <MathSym symbol="m_z" /> = +1
                                    </>
                                ) : (
                                    '+\u0394I'
                                )}
                            </span>
                        </div>
                        <div class="cf-sublabel text-foreground text-center">
                            {exportOpts.kind === 'spin-texture' ? (
                                <RichBiProse
                                    text={biCopy(
                                        'HSL azimuth color wheel: hue = atan2(m_y, m_x), lightness = 0.5 + 0.5 m_z (black \u2212z, white +z)',
                                        'HSL 方位角标准色轮：色相 = atan2(m_y, m_x)，明度 = 0.5 + 0.5 m_z（黑色 \u2212z，白色 +z）',
                                    )}
                                />
                            ) : (
                                <RichBiProse
                                    text={biCopy(
                                        `Thin-sample Fresnel L-TEM contrast: C_eff = (\u2202_x m_y \u2212 (1/cos\u00b2\u03b2)\u2202_y m_x) \u2212 (\u2202_x m_z) tan \u03b2 (\u03b2 = ${(exportOpts.tiltDeg ?? 0) > 0 ? `+${exportOpts.tiltDeg ?? 0}` : `${exportOpts.tiltDeg ?? 0}`}\u00b0)`,
                                        `薄样品 Fresnel L-TEM 有效相位旋度：C_eff = (\u2202_x m_y \u2212 (1/cos\u00b2\u03b2)\u2202_y m_x) \u2212 (\u2202_x m_z) tan \u03b2 (\u03b2 = ${(exportOpts.tiltDeg ?? 0) > 0 ? `+${exportOpts.tiltDeg ?? 0}` : `${exportOpts.tiltDeg ?? 0}`}\u00b0)`,
                                    )}
                                />
                            )}
                        </div>
                    </div>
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
