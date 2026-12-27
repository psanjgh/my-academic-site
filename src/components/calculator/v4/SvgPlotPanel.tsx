/**
 * Pure Preact `<svg>` VNode Scene-Graph Renderer & `.svg` Publication Exporter
 * (`src/components/calculator/v4/SvgPlotPanel.tsx`).
 *
 * Strict invariants:
 * - Renders `SvgPlotDocument` directly as Preact VNodes using `CSS_VAR_SVG_PALETTE`
 *   theme variables (`var(--accent)`, `var(--foreground)`, `var(--text-muted)`, `var(--border)`).
 * - Pure declarative VNode tree, zero raw string DOM injection, zero third-party chart libraries, flat borders.
 * - Exports standalone publication `.svg` via `serializePublicationSvg` + `downloadBlobSafe`.
 */

import type { JSX } from 'preact';
import {
    Bi,
    CSS_VAR_SVG_PALETTE,
    DESIGN_CONTRACT,
    downloadBlobSafe,
    serializePublicationSvg,
    themeSignal,
    type BilingualCopy,
    type SvgDashStyle,
    type SvgPlotDocument,
    type SvgStrokeToken,
} from '../../../utils/calculator/index.ts';

function resolveDomToken(token: SvgStrokeToken | 'background'): string {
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

export interface SvgPlotPanelProps {
    readonly plot: SvgPlotDocument;
    readonly heading: BilingualCopy;
    readonly subtitle?: BilingualCopy;
    readonly filenameBase: string;
}

export function SvgPlotPanel(props: SvgPlotPanelProps): JSX.Element {
    const { plot, heading, subtitle, filenameBase } = props;
    const b = plot.plotBox;
    const cx = Number((plot.width * 0.5).toFixed(2));
    const cy = Number((plot.height * 0.5).toFixed(2));
    const xTitleX = Number((b.left + b.width * 0.5).toFixed(2));
    const xTitleY = Number((plot.height - 10).toFixed(2));
    const yTitleX = 16;
    const yTitleY = Number((b.top + b.height * 0.5).toFixed(2));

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

    const labeledMarkers = plot.markers.filter((m) => Boolean(m.label));

    return (
        <div class="border border-border rounded bg-background p-3.5 space-y-2.5 min-w-0">
            <div class="flex items-start justify-between gap-2 flex-wrap">
                <div class="space-y-0.5 min-w-0">
                    <h4 class="text-sm font-bold m-0 text-foreground">
                        <Bi text={heading} />
                    </h4>
                    {subtitle ? (
                        <div class="text-xs text-text-muted">
                            <Bi text={subtitle} />
                        </div>
                    ) : null}
                </div>

                <button
                    type="button"
                    disabled={!plot.valid}
                    onClick={handleDownloadSvg}
                    class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs disabled:opacity-40`}
                >
                    <Bi en="Export .svg" zh="导出 .svg" />
                </button>
            </div>

            {plot.valid && plot.series.length > 0 ? (
                <div class="flex items-center gap-3 flex-wrap text-xs font-mono tabular-nums text-text-muted">
                    {plot.series.map((s) => (
                        <span key={s.id} class="inline-flex items-center gap-1.5">
                            <span
                                class="inline-block w-4 border-t-2"
                                style={{
                                    borderColor: resolveDomToken(s.strokeToken),
                                    borderTopStyle:
                                        s.dashStyle === 'dashed'
                                            ? 'dashed'
                                            : s.dashStyle === 'dotted'
                                              ? 'dotted'
                                              : 'solid',
                                }}
                            />
                            <span>{s.label}</span>
                        </span>
                    ))}
                </div>
            ) : null}

            <div class="w-full max-w-full overflow-x-auto border border-border rounded bg-background">
                <svg
                    viewBox={plot.viewBox}
                    role="img"
                    aria-label={plot.ariaLabel}
                    class="w-full h-auto block"
                >
                    <title>{plot.title}</title>

                    {!plot.valid ? (
                        <>
                            <rect
                                x={b.left}
                                y={b.top}
                                width={b.width}
                                height={b.height}
                                fill="none"
                                stroke={CSS_VAR_SVG_PALETTE.border}
                                stroke-width="1"
                            />
                            <text
                                x={cx}
                                y={cy}
                                text-anchor="middle"
                                fill={CSS_VAR_SVG_PALETTE.muted}
                                font-family={CSS_VAR_SVG_PALETTE.fontSans}
                                font-size="12"
                            >
                                {plot.emptyReason ?? 'No plot data'}
                            </text>
                        </>
                    ) : (
                        <>
                            {plot.gridlines.map((g, idx) =>
                                g.orientation === 'vertical' ? (
                                    <line
                                        key={`g-${idx}`}
                                        x1={g.positionPx}
                                        y1={b.top}
                                        x2={g.positionPx}
                                        y2={b.bottom}
                                        stroke={CSS_VAR_SVG_PALETTE.border}
                                        stroke-width="1"
                                        stroke-opacity={g.kind === 'dx-cell' ? '0.45' : '1'}
                                    />
                                ) : (
                                    <line
                                        key={`g-${idx}`}
                                        x1={b.left}
                                        y1={g.positionPx}
                                        x2={b.right}
                                        y2={g.positionPx}
                                        stroke={CSS_VAR_SVG_PALETTE.border}
                                        stroke-width="1"
                                        stroke-opacity={g.kind === 'dx-cell' ? '0.45' : '1'}
                                    />
                                ),
                            )}

                            {plot.referenceLines.map((r) =>
                                r.orientation === 'vertical' ? (
                                    <line
                                        key={r.id}
                                        x1={r.positionPx}
                                        y1={b.top}
                                        x2={r.positionPx}
                                        y2={b.bottom}
                                        stroke={resolveDomToken(r.strokeToken)}
                                        stroke-width="1"
                                        stroke-dasharray={resolveDashArray(r.dashStyle)}
                                    />
                                ) : (
                                    <line
                                        key={r.id}
                                        x1={b.left}
                                        y1={r.positionPx}
                                        x2={b.right}
                                        y2={r.positionPx}
                                        stroke={resolveDomToken(r.strokeToken)}
                                        stroke-width="1"
                                        stroke-dasharray={resolveDashArray(r.dashStyle)}
                                    />
                                ),
                            )}

                            <rect
                                x={b.left}
                                y={b.top}
                                width={b.width}
                                height={b.height}
                                fill="none"
                                stroke={CSS_VAR_SVG_PALETTE.border}
                                stroke-width="1"
                            />

                            {plot.series.map((s) =>
                                s.pathD ? (
                                    <path
                                        key={s.id}
                                        d={s.pathD}
                                        fill="none"
                                        stroke={resolveDomToken(s.strokeToken)}
                                        stroke-width={s.strokeWidth}
                                        stroke-linecap="round"
                                        stroke-linejoin="round"
                                        stroke-dasharray={resolveDashArray(s.dashStyle)}
                                    />
                                ) : null,
                            )}

                            {plot.markers.map((m) => {
                                const stroke = resolveDomToken(m.strokeToken);
                                const fill = resolveDomToken(m.fillToken);
                                if (m.shape === 'diamond') {
                                    const r = m.radiusPx;
                                    const pts = `${Number(m.xPx.toFixed(2))},${Number((m.yPx - r).toFixed(2))} ${Number((m.xPx + r).toFixed(2))},${Number(m.yPx.toFixed(2))} ${Number(m.xPx.toFixed(2))},${Number((m.yPx + r).toFixed(2))} ${Number((m.xPx - r).toFixed(2))},${Number(m.yPx.toFixed(2))}`;
                                    return (
                                        <polygon
                                            key={m.id}
                                            points={pts}
                                            fill={fill}
                                            stroke={stroke}
                                            stroke-width="1.5"
                                        />
                                    );
                                }
                                if (m.shape === 'square') {
                                    const r = m.radiusPx;
                                    return (
                                        <rect
                                            key={m.id}
                                            x={Number((m.xPx - r).toFixed(2))}
                                            y={Number((m.yPx - r).toFixed(2))}
                                            width={Number((2 * r).toFixed(2))}
                                            height={Number((2 * r).toFixed(2))}
                                            fill={fill}
                                            stroke={stroke}
                                            stroke-width="1.5"
                                        />
                                    );
                                }
                                return (
                                    <circle
                                        key={m.id}
                                        cx={m.xPx}
                                        cy={m.yPx}
                                        r={m.radiusPx}
                                        fill={fill}
                                        stroke={stroke}
                                        stroke-width="1.5"
                                    />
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
                                        stroke-width="1"
                                    />
                                    <text
                                        x={t.positionPx}
                                        y={b.bottom + 17}
                                        text-anchor="middle"
                                        fill={CSS_VAR_SVG_PALETTE.muted}
                                        font-family={CSS_VAR_SVG_PALETTE.fontMono}
                                        font-size="11"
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
                                        stroke-width="1"
                                    />
                                    <text
                                        x={b.left - 8}
                                        y={Number((t.positionPx + 3.5).toFixed(2))}
                                        text-anchor="end"
                                        fill={CSS_VAR_SVG_PALETTE.muted}
                                        font-family={CSS_VAR_SVG_PALETTE.fontMono}
                                        font-size="11"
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
                                font-size="12"
                                font-weight="600"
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
                                font-size="12"
                                font-weight="600"
                            >
                                {plot.yAxisLabel}
                            </text>
                        </>
                    )}
                </svg>
            </div>

            {plot.valid && labeledMarkers.length > 0 ? (
                <div class="flex items-center gap-2 flex-wrap text-xs font-mono tabular-nums text-text-muted">
                    {labeledMarkers.map((m) => (
                        <span
                            key={m.id}
                            class="px-2 py-0.5 border border-border rounded bg-background text-foreground"
                        >
                            {m.kind === 'barrier' ? '[Barrier] ' : '[Point] '}
                            {m.label}
                        </span>
                    ))}
                </div>
            ) : null}
        </div>
    );
}
