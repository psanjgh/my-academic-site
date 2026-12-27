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

function resolveSvgTokenColor(token: SvgStrokeToken | 'background'): string {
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

function resolveSvgDashArray(style: SvgDashStyle): string | undefined {
    if (style === 'dashed') return '6 4';
    if (style === 'dotted') return '2 3';
    return undefined;
}

export interface SvgPlotPanelProps {
    readonly plot: SvgPlotDocument;
    readonly filenamePrefix?: string;
}

/**
 * Renders any `SvgPlotDocument` strictly as Preact `<svg>` VNodes (pure VNode tree)
 * with live CSS-variable theming and one-click `<ClientRouter />`-safe `.svg` export.
 */
export function SvgPlotPanel(props: SvgPlotPanelProps): JSX.Element {
    const { plot } = props;
    const b = plot.plotBox;

    const handleDownloadSvg = (): void => {
        const xml = serializePublicationSvg(plot, {
            theme: themeSignal.value,
            includeBackgroundRect: true,
        });
        const prefix = props.filenamePrefix ?? plot.kind;
        downloadBlobSafe({
            content: xml,
            filename: `${prefix}.svg`,
            mimeType: 'image/svg+xml;charset=utf-8',
        });
    };

    return (
        <div class="border border-border rounded bg-background overflow-hidden min-w-0">
            <div class="border-b border-border px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap">
                <div class="font-mono text-xs font-semibold text-foreground break-words min-w-0">
                    {plot.title}
                </div>
                <div class="flex items-center gap-2 flex-wrap">
                    {plot.series.map((s) => (
                        <span
                            key={s.id}
                            class="inline-flex items-center gap-1 font-mono text-[11px] text-text-muted"
                        >
                            <span
                                class="inline-block w-3 border-t-2"
                                style={{
                                    borderColor: resolveSvgTokenColor(s.strokeToken),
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
                    <button
                        type="button"
                        onClick={handleDownloadSvg}
                        disabled={!plot.valid}
                        class="border border-border rounded bg-background px-2 py-0.5 font-mono text-[11px] font-medium text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 cursor-pointer"
                    >
                        <Bi en="Export .svg" zh="导出 .svg" />
                    </button>
                </div>
            </div>

            <div class="p-2">
                <svg
                    viewBox={plot.viewBox}
                    role="img"
                    aria-label={plot.ariaLabel}
                    class="w-full h-auto block bg-background"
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
                                strokeWidth={1}
                            />
                            <text
                                x={plot.width * 0.5}
                                y={plot.height * 0.5}
                                textAnchor="middle"
                                fill={CSS_VAR_SVG_PALETTE.muted}
                                fontFamily={CSS_VAR_SVG_PALETTE.fontMono}
                                fontSize={12}
                            >
                                {plot.emptyReason ?? 'No plot data'}
                            </text>
                        </>
                    ) : (
                        <>
                            {plot.gridlines.map((g, idx) =>
                                g.orientation === 'vertical' ? (
                                    <line
                                        key={`gv-${idx}`}
                                        x1={g.positionPx}
                                        y1={b.top}
                                        x2={g.positionPx}
                                        y2={b.bottom}
                                        stroke={CSS_VAR_SVG_PALETTE.border}
                                        strokeWidth={1}
                                        strokeOpacity={g.kind === 'dx-cell' ? 0.45 : 1}
                                    />
                                ) : (
                                    <line
                                        key={`gh-${idx}`}
                                        x1={b.left}
                                        y1={g.positionPx}
                                        x2={b.right}
                                        y2={g.positionPx}
                                        stroke={CSS_VAR_SVG_PALETTE.border}
                                        strokeWidth={1}
                                        strokeOpacity={g.kind === 'dx-cell' ? 0.45 : 1}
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
                                            stroke={resolveSvgTokenColor(r.strokeToken)}
                                            strokeWidth={1}
                                            strokeDasharray={resolveSvgDashArray(r.dashStyle)}
                                        />
                                        {r.label ? (
                                            <text
                                                x={r.positionPx + 3}
                                                y={b.top + 12}
                                                fill={CSS_VAR_SVG_PALETTE.muted}
                                                fontFamily={CSS_VAR_SVG_PALETTE.fontMono}
                                                fontSize={10}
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
                                            stroke={resolveSvgTokenColor(r.strokeToken)}
                                            strokeWidth={1}
                                            strokeDasharray={resolveSvgDashArray(r.dashStyle)}
                                        />
                                        {r.label ? (
                                            <text
                                                x={b.right - 4}
                                                y={r.positionPx - 4}
                                                textAnchor="end"
                                                fill={CSS_VAR_SVG_PALETTE.muted}
                                                fontFamily={CSS_VAR_SVG_PALETTE.fontMono}
                                                fontSize={10}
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
                                strokeWidth={1}
                            />

                            {plot.series.map((s) =>
                                s.pathD ? (
                                    <path
                                        key={s.id}
                                        d={s.pathD}
                                        fill="none"
                                        stroke={resolveSvgTokenColor(s.strokeToken)}
                                        strokeWidth={s.strokeWidth}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        strokeDasharray={resolveSvgDashArray(s.dashStyle)}
                                    />
                                ) : null,
                            )}

                            {plot.markers.map((m) => {
                                const stroke = resolveSvgTokenColor(m.strokeToken);
                                const fill = resolveSvgTokenColor(m.fillToken);
                                const r = m.radiusPx;
                                if (m.shape === 'diamond') {
                                    const pts = `${m.xPx},${m.yPx - r} ${m.xPx + r},${m.yPx} ${m.xPx},${m.yPx + r} ${m.xPx - r},${m.yPx}`;
                                    return (
                                        <polygon
                                            key={m.id}
                                            points={pts}
                                            fill={fill}
                                            stroke={stroke}
                                            strokeWidth={1.5}
                                        >
                                            {m.label ? <title>{m.label}</title> : null}
                                        </polygon>
                                    );
                                }
                                if (m.shape === 'square') {
                                    return (
                                        <rect
                                            key={m.id}
                                            x={m.xPx - r}
                                            y={m.yPx - r}
                                            width={2 * r}
                                            height={2 * r}
                                            fill={fill}
                                            stroke={stroke}
                                            strokeWidth={1.5}
                                        >
                                            {m.label ? <title>{m.label}</title> : null}
                                        </rect>
                                    );
                                }
                                return (
                                    <circle
                                        key={m.id}
                                        cx={m.xPx}
                                        cy={m.yPx}
                                        r={r}
                                        fill={fill}
                                        stroke={stroke}
                                        strokeWidth={1.5}
                                    >
                                        {m.label ? <title>{m.label}</title> : null}
                                    </circle>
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
                                        strokeWidth={1}
                                    />
                                    <text
                                        x={t.positionPx}
                                        y={b.bottom + 17}
                                        textAnchor="middle"
                                        fill={CSS_VAR_SVG_PALETTE.muted}
                                        fontFamily={CSS_VAR_SVG_PALETTE.fontMono}
                                        fontSize={11}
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
                                        strokeWidth={1}
                                    />
                                    <text
                                        x={b.left - 8}
                                        y={t.positionPx + 3.5}
                                        textAnchor="end"
                                        fill={CSS_VAR_SVG_PALETTE.muted}
                                        fontFamily={CSS_VAR_SVG_PALETTE.fontMono}
                                        fontSize={11}
                                    >
                                        {t.label}
                                    </text>
                                </g>
                            ))}

                            <text
                                x={b.left + b.width * 0.5}
                                y={plot.height - 10}
                                textAnchor="middle"
                                fill={CSS_VAR_SVG_PALETTE.foreground}
                                fontFamily={CSS_VAR_SVG_PALETTE.fontSans}
                                fontSize={12}
                                fontWeight={600}
                            >
                                {plot.xAxisLabel}
                            </text>

                            <text
                                x={16}
                                y={b.top + b.height * 0.5}
                                textAnchor="middle"
                                transform={`rotate(-90 16 ${b.top + b.height * 0.5})`}
                                fill={CSS_VAR_SVG_PALETTE.foreground}
                                fontFamily={CSS_VAR_SVG_PALETTE.fontSans}
                                fontSize={12}
                                fontWeight={600}
                            >
                                {plot.yAxisLabel}
                            </text>
                        </>
                    )}
                </svg>

                {plot.valid && plot.markers.some((m) => m.label) ? (
                    <div class="mt-1.5 border-t border-border pt-1.5 flex items-center gap-2 flex-wrap font-mono text-[11px] tabular-nums text-text-muted">
                        {plot.markers
                            .filter((m) => m.label)
                            .map((m) => (
                                <span
                                    key={m.id}
                                    class="border border-border rounded px-1.5 py-0.5 bg-background"
                                >
                                    [{m.kind}] {m.label}
                                </span>
                            ))}
                    </div>
                ) : null}
            </div>
        </div>
    );
}
