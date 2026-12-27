/**
 * Pure Preact `<svg>` VNode Renderer from `SvgPlotDocument` (`SvgPlotView.tsx`).
 *
 * Extracted from `SharedPrimitives.tsx` so `TabPlotsSolvers.tsx` loads SVG plotting
 * and serialization strictly on demand without inflating V1's synchronous `Core & Mesh`
 * initial hydration bundle.
 */

import type { ComponentChildren, JSX } from 'preact';
import {
    Bi,
    CSS_VAR_SVG_PALETTE,
    downloadBlobSafe,
    serializePublicationSvg,
    themeSignal,
    type SvgDashStyle,
    type SvgPlotDocument,
    type SvgStrokeToken,
} from '../../../utils/calculator/index.ts';
import { BTN_MICRO } from './SharedPrimitives.tsx';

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

export interface SvgPlotViewProps {
    readonly plot: SvgPlotDocument;
    readonly filenameBase: string;
    readonly headerExtra?: ComponentChildren;
}

export function SvgPlotView(props: SvgPlotViewProps): JSX.Element {
    const { plot, filenameBase, headerExtra } = props;
    const b = plot.plotBox;

    const handleDownloadSvg = (): void => {
        const xml = serializePublicationSvg(plot, {
            theme: themeSignal.value,
            includeBackgroundRect: true,
        });
        downloadBlobSafe({
            content: xml,
            filename: `${filenameBase}.svg`,
            mimeType: 'image/svg+xml;charset=utf-8',
        });
    };

    const yTitleX = 16;
    const yTitleY = Number((b.top + b.height * 0.5).toFixed(2));
    const xTitleX = Number((b.left + b.width * 0.5).toFixed(2));
    const xTitleY = Number((plot.height - 10).toFixed(2));

    return (
        <figure class="m-0 border border-border rounded bg-background p-3 space-y-2 min-w-0">
            <div class="flex items-center justify-between gap-2 flex-wrap">
                <figcaption class="text-xs font-bold text-foreground min-w-0 break-words">
                    {plot.title}
                </figcaption>
                <div class="flex items-center gap-1.5 flex-wrap">
                    {headerExtra}
                    <button
                        type="button"
                        onClick={handleDownloadSvg}
                        disabled={!plot.valid}
                        class={BTN_MICRO}
                    >
                        <Bi en="Export .svg" zh="导出 .svg" />
                    </button>
                </div>
            </div>

            {plot.valid && plot.series.length > 0 ? (
                <div class="flex items-center gap-3 flex-wrap text-[11px] font-mono text-text-muted">
                    {plot.series.map((s) => (
                        <span key={s.id} class="inline-flex items-center gap-1.5">
                            <span
                                class="inline-block w-4 h-0.5"
                                style={{
                                    backgroundColor: resolveVNodeStroke(s.strokeToken),
                                    borderBottom:
                                        s.dashStyle === 'dashed'
                                            ? `2px dashed ${resolveVNodeStroke(s.strokeToken)}`
                                            : s.dashStyle === 'dotted'
                                              ? `2px dotted ${resolveVNodeStroke(s.strokeToken)}`
                                              : undefined,
                                }}
                            />
                            <span>{s.label}</span>
                        </span>
                    ))}
                </div>
            ) : null}

            <div class="w-full overflow-x-auto">
                <svg
                    viewBox={plot.viewBox}
                    role="img"
                    aria-label={plot.ariaLabel}
                    class="w-full h-auto max-h-[340px] block select-none"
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
            </div>
        </figure>
    );
}
