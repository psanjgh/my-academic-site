import type { JSX } from 'preact';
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

export interface SvgPlotViewProps {
    readonly doc: SvgPlotDocument;
    readonly filenameBase: string;
    readonly compact?: boolean;
}

function resolveCssToken(token: SvgStrokeToken | 'background'): string {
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

function dashArrayValue(style: SvgDashStyle): string | undefined {
    if (style === 'dashed') return '6 4';
    if (style === 'dotted') return '2 3';
    return undefined;
}

/**
 * Pure Preact VNode renderer for `SvgPlotDocument` (100% declarative SVG elements).
 * Uses theme CSS custom properties in-DOM and resolves hex palettes via
 * `serializePublicationSvg` on standalone `.svg` download.
 */
export function SvgPlotView({ doc, filenameBase, compact }: SvgPlotViewProps): JSX.Element {
    const b = doc.plotBox;

    const handleDownloadSvg = (): void => {
        const xml = serializePublicationSvg(doc, {
            theme: themeSignal.value,
            includeBackgroundRect: true,
        });
        downloadBlobSafe({
            content: xml,
            filename: `${filenameBase}.svg`,
            mimeType: 'image/svg+xml;charset=utf-8',
        });
    };

    return (
        <div class="border border-border rounded bg-background p-3 space-y-2 min-w-0">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                <div class="min-w-0">
                    <h4 class="text-xs font-bold text-foreground m-0 truncate" title={doc.title}>
                        {doc.title}
                    </h4>
                    {doc.valid && doc.series.length > 0 && (
                        <div class="flex flex-wrap items-center gap-3 mt-1">
                            {doc.series.map((s) => (
                                <span
                                    key={s.id}
                                    class="inline-flex items-center gap-1.5 text-[11px] font-mono text-text-muted"
                                >
                                    <svg
                                        width="18"
                                        height="8"
                                        viewBox="0 0 18 8"
                                        aria-hidden="true"
                                        class="shrink-0"
                                    >
                                        <line
                                            x1="1"
                                            y1="4"
                                            x2="17"
                                            y2="4"
                                            stroke={resolveCssToken(s.strokeToken)}
                                            stroke-width={s.strokeWidth}
                                            stroke-dasharray={dashArrayValue(s.dashStyle)}
                                            stroke-linecap="round"
                                        />
                                    </svg>
                                    <span>{s.label}</span>
                                </span>
                            ))}
                        </div>
                    )}
                </div>
                <button
                    type="button"
                    onClick={handleDownloadSvg}
                    disabled={!doc.valid}
                    class="border border-border rounded bg-background px-2 py-1 text-[11px] font-mono font-medium text-foreground hover:border-accent hover:text-accent disabled:text-text-muted disabled:border-dotted disabled:cursor-not-allowed shrink-0"
                >
                    <Bi en="Export .svg" zh="导出 .svg" />
                </button>
            </div>

            <div class={compact ? 'w-full max-h-64 overflow-hidden' : 'w-full'}>
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox={doc.viewBox}
                    role="img"
                    aria-label={doc.ariaLabel}
                    class="w-full h-auto block select-none"
                >
                    <title>{doc.title}</title>

                    {!doc.valid ? (
                        <g>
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
                                x={Number((doc.width * 0.5).toFixed(2))}
                                y={Number((doc.height * 0.5).toFixed(2))}
                                text-anchor="middle"
                                fill={CSS_VAR_SVG_PALETTE.muted}
                                font-family={CSS_VAR_SVG_PALETTE.fontSans}
                                font-size="12"
                            >
                                {doc.emptyReason ?? 'No plot data'}
                            </text>
                        </g>
                    ) : (
                        <g>
                            {doc.gridlines.map((g, idx) =>
                                g.orientation === 'vertical' ? (
                                    <line
                                        key={`gv-${idx}`}
                                        x1={g.positionPx}
                                        y1={b.top}
                                        x2={g.positionPx}
                                        y2={b.bottom}
                                        stroke={CSS_VAR_SVG_PALETTE.border}
                                        stroke-width="1"
                                        stroke-opacity={g.kind === 'dx-cell' ? '0.45' : '0.85'}
                                    />
                                ) : (
                                    <line
                                        key={`gh-${idx}`}
                                        x1={b.left}
                                        y1={g.positionPx}
                                        x2={b.right}
                                        y2={g.positionPx}
                                        stroke={CSS_VAR_SVG_PALETTE.border}
                                        stroke-width="1"
                                        stroke-opacity={g.kind === 'dx-cell' ? '0.45' : '0.85'}
                                    />
                                ),
                            )}

                            {doc.referenceLines.map((r) =>
                                r.orientation === 'vertical' ? (
                                    <g key={r.id}>
                                        <line
                                            x1={r.positionPx}
                                            y1={b.top}
                                            x2={r.positionPx}
                                            y2={b.bottom}
                                            stroke={resolveCssToken(r.strokeToken)}
                                            stroke-width="1"
                                            stroke-dasharray={dashArrayValue(r.dashStyle)}
                                        />
                                        {r.label && (
                                            <text
                                                x={r.positionPx + 3}
                                                y={b.top + 11}
                                                fill={CSS_VAR_SVG_PALETTE.muted}
                                                font-family={CSS_VAR_SVG_PALETTE.fontMono}
                                                font-size="9.5"
                                            >
                                                {r.label}
                                            </text>
                                        )}
                                    </g>
                                ) : (
                                    <g key={r.id}>
                                        <line
                                            x1={b.left}
                                            y1={r.positionPx}
                                            x2={b.right}
                                            y2={r.positionPx}
                                            stroke={resolveCssToken(r.strokeToken)}
                                            stroke-width="1"
                                            stroke-dasharray={dashArrayValue(r.dashStyle)}
                                        />
                                        {r.label && (
                                            <text
                                                x={b.right - 4}
                                                y={r.positionPx - 4}
                                                text-anchor="end"
                                                fill={CSS_VAR_SVG_PALETTE.muted}
                                                font-family={CSS_VAR_SVG_PALETTE.fontMono}
                                                font-size="9.5"
                                            >
                                                {r.label}
                                            </text>
                                        )}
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
                                stroke-width="1"
                            />

                            {doc.series.map((s) =>
                                s.pathD ? (
                                    <path
                                        key={s.id}
                                        d={s.pathD}
                                        fill="none"
                                        stroke={resolveCssToken(s.strokeToken)}
                                        stroke-width={s.strokeWidth}
                                        stroke-linecap="round"
                                        stroke-linejoin="round"
                                        stroke-dasharray={dashArrayValue(s.dashStyle)}
                                    />
                                ) : null,
                            )}

                            {doc.markers.map((m) => {
                                const stroke = resolveCssToken(m.strokeToken);
                                const fill = resolveCssToken(m.fillToken);
                                const r = m.radiusPx;
                                if (m.shape === 'diamond') {
                                    const pts = `${m.xPx.toFixed(2)},${(m.yPx - r).toFixed(2)} ${(m.xPx + r).toFixed(2)},${m.yPx.toFixed(2)} ${m.xPx.toFixed(2)},${(m.yPx + r).toFixed(2)} ${(m.xPx - r).toFixed(2)},${m.yPx.toFixed(2)}`;
                                    return (
                                        <polygon
                                            key={m.id}
                                            points={pts}
                                            fill={fill}
                                            stroke={stroke}
                                            stroke-width="1.5"
                                        >
                                            {m.label && <title>{m.label}</title>}
                                        </polygon>
                                    );
                                }
                                if (m.shape === 'square') {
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
                                        >
                                            {m.label && <title>{m.label}</title>}
                                        </rect>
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
                                    >
                                        {m.label && <title>{m.label}</title>}
                                    </circle>
                                );
                            })}

                            {doc.xTicks.map((t, idx) => (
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

                            {doc.yTicks.map((t, idx) => (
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
                                        y={t.positionPx + 3.5}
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
                                x={Number((b.left + b.width * 0.5).toFixed(2))}
                                y={doc.height - 10}
                                text-anchor="middle"
                                fill={CSS_VAR_SVG_PALETTE.foreground}
                                font-family={CSS_VAR_SVG_PALETTE.fontSans}
                                font-size="12"
                                font-weight="600"
                            >
                                {doc.xAxisLabel}
                            </text>

                            <text
                                x={16}
                                y={Number((b.top + b.height * 0.5).toFixed(2))}
                                text-anchor="middle"
                                transform={`rotate(-90 16 ${Number((b.top + b.height * 0.5).toFixed(2))})`}
                                fill={CSS_VAR_SVG_PALETTE.foreground}
                                font-family={CSS_VAR_SVG_PALETTE.fontSans}
                                font-size="12"
                                font-weight="600"
                            >
                                {doc.yAxisLabel}
                            </text>
                        </g>
                    )}
                </svg>
            </div>
        </div>
    );
}
