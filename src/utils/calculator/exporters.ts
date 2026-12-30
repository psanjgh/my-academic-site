/**
 * Clean Formatters & `<ClientRouter />`-Safe Blob Download Helpers
 * (`src/utils/calculator/exporters.ts`).
 *
 * Covers all 5 Stage 3A export formats:
 * 1. MuMax3 `.mx3` script (lazy-loads `codegen.ts`, applies DMI sign-convention mapping,
 *    and appends provenance + `g != 2` Zhang-Li comments)
 * 2. Markdown summary table (zero U+2014 em-dashes)
 * 3. LaTeX `booktabs` publication table (strict special-character escaping)
 * 4. Schema-versioned JSON reproducibility artifact (`schemaVersion: '1.0.0'`, zero `NaN`/`Infinity`/`-0`)
 * 5. Standalone publication `.svg` (resolves CSS theme variables into concrete hex tokens)
 *
 * CRITICAL `<ClientRouter />` guard:
 * `downloadBlobSafe` ALWAYS assigns `anchor.download` (`setAttribute('download', ...)`)
 * strictly BEFORE calling `anchor.click()` so Astro's `<ClientRouter />` click listener
 * never intercepts the Blob URL as an internal route transition.
 */

import { isFiniteNumber, normalizeZero, type CoreStaticOutput, type QuantityResult } from '../micromag/types.ts';
import type { SkyrmionSolverResult } from '../micromag/skyrmionVariational.ts';
import {
    PUBLICATION_DARK_SVG_PALETTE,
    PUBLICATION_LIGHT_SVG_PALETTE,
    renderSvgPlotToString,
    type ResolvedSvgPalette,
    type SvgPlotDocument,
} from './chartsSvg.ts';
import type { TransparentMeshHealth } from './meshHealth.ts';
import {
    formatMx3ExportAsync,
    type ExportMx3ScriptOptions,
    type ExportMx3ScriptResult,
} from './lazyEngines.ts';
import type {
    CalculatorFieldKey,
    CalculatorThemeMode,
    DmiSignConventionMode,
} from './types.ts';
import { CALCULATOR_FIELD_SPECS, convertFromSi, formatDisplayNumber } from './units.ts';

export { formatMx3ExportAsync, type ExportMx3ScriptOptions, type ExportMx3ScriptResult };

export interface ExportParameterRow {
    readonly key: CalculatorFieldKey;
    readonly symbolLatex: string;
    readonly siValue: number | null;
    readonly provenanceSource?: string;
}

export interface CalculatorExportBundleInput {
    readonly title?: string;
    readonly generatedAtISO?: string;
    readonly presetId?: string | null;
    readonly presetCitation?: string | null;
    readonly dmiConvention?: DmiSignConventionMode;
    readonly assumedDefaults?: readonly string[];
    readonly fields: Readonly<Partial<Record<CalculatorFieldKey, number | null>>>;
    readonly statics: CoreStaticOutput | null;
    readonly meshHealth?: TransparentMeshHealth | null;
    readonly skyrmionResult?: SkyrmionSolverResult | null;
}

function fmtQuantitySi(q: QuantityResult | undefined | null, unit: string): string {
    if (!q || q.status !== 'ok' || q.value === null || !isFiniteNumber(q.value)) {
        return q?.status === 'invalid' ? 'Invalid' : 'N/A';
    }
    const numStr = formatDisplayNumber(q.value);
    return unit ? `${numStr} ${unit}` : numStr;
}

// (1. MuMax3 .mx3 exporter is re-exported from `./lazyEngines.ts` -> `./mx3ExportImpl.ts` above)

// ---------------------------------------------------------------------------
// 2. Markdown Summary Exporter (Zero U+2014 Em-Dashes)
// ---------------------------------------------------------------------------

const PRIMARY_EXPORT_FIELDS: readonly CalculatorFieldKey[] = [
    'M_s',
    'A_ex',
    'K_u1',
    'D_ind',
    'D_bulk',
    'alpha',
    'g_factor',
    't',
    'B_z',
    'Nx',
    'Ny',
    'Nz',
    'dx',
    'dy',
    'dz',
];

function escapeMdCell(s: string): string {
    return s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').replace(/\u2014/g, '--');
}

export function formatMarkdownExport(bundle: CalculatorExportBundleInput): string {
    const title = escapeMdCell(bundle.title ?? 'Micromagnetic & MuMax3 Calculation Summary');
    const lines: string[] = [`# ${title}`, '', '- **Source**: https://peiyucai.com/calculator'];

    if (bundle.presetId) {
        const cite = bundle.presetCitation ? ` (${escapeMdCell(bundle.presetCitation)})` : '';
        lines.push(`- **Preset**: \`${escapeMdCell(bundle.presetId)}\`${cite}`);
    }
    if (bundle.dmiConvention) {
        lines.push(`- **DMI Sign Convention**: \`${bundle.dmiConvention}\``);
    }
    if (bundle.assumedDefaults && bundle.assumedDefaults.length > 0) {
        lines.push(`- **Confirmed Assumed Defaults**: \`${bundle.assumedDefaults.join(', ')}\``);
    }
    if (bundle.generatedAtISO) {
        lines.push(`- **Generated**: \`${escapeMdCell(bundle.generatedAtISO)}\``);
    }
    if (lines[lines.length - 1] !== '') {
        lines.push('');
    }

    lines.push('## Input Parameters');
    lines.push('');
    lines.push('| Parameter | Engineering Value | SI Base Value |');
    lines.push('| :--- | :--- | :--- |');

    for (const key of PRIMARY_EXPORT_FIELDS) {
        if (!Object.prototype.hasOwnProperty.call(bundle.fields, key)) {
            continue;
        }
        const siVal = bundle.fields[key];
        const spec = CALCULATOR_FIELD_SPECS[key];
        if (siVal === null || siVal === undefined) {
            lines.push(`| \`${spec.symbolAscii}\` | Unmeasured | Unmeasured |`);
            continue;
        }
        const engConverted = convertFromSi(siVal, spec.engineeringUnit);
        const engUnitPart = spec.engineeringUnit ? ` ${spec.engineeringUnit}` : '';
        const siUnitPart = spec.siUnit ? ` ${spec.siUnit}` : '';
        const engCell =
            engConverted !== null ? `${formatDisplayNumber(engConverted)}${engUnitPart}` : 'N/A';
        const siCell = `${formatDisplayNumber(siVal)}${siUnitPart}`;
        lines.push(`| \`${spec.symbolAscii}\` | ${escapeMdCell(engCell)} | ${escapeMdCell(siCell)} |`);
    }

    if (bundle.statics?.valid) {
        const s = bundle.statics;
        lines.push('');
        lines.push('## Derived Characteristic Scales & Regimes');
        lines.push('');
        lines.push('| Quantity | Value (SI) | Notes |');
        lines.push('| :--- | :--- | :--- |');
        lines.push(`| Easy-Axis Regime | \`${s.easyAxisRegime}\` | -- |`);
        lines.push(`| Chiral Regime | \`${s.chiralRegime}\` | -- |`);
        lines.push(`| Quality Factor \`Q\` | ${fmtQuantitySi(s.Q, '')} | \`2 * K_u1 / (mu_0 * M_s^2)\` |`);
        lines.push(`| Effective Anisotropy \`K_eff\` | ${fmtQuantitySi(s.K_eff, 'J/m^3')} | \`K_u1 - dN * K_d\` |`);
        lines.push(`| Exchange Length \`l_ex\` | ${fmtQuantitySi(s.l_ex, 'm')} | MuMax3 magnetostatic exchange length |`);
        lines.push(`| Effective Wall Width \`Delta_eff\` | ${fmtQuantitySi(s.Delta_eff, 'm')} | \`sqrt(A_ex / K_eff)\` |`);
        lines.push(`| Critical DMI \`D_c\` | ${fmtQuantitySi(s.D_c, 'J/m^2')} | \`(4 / pi) * sqrt(A_ex * K_eff)\` |`);
        lines.push(`| Chiral Stability \`kappa\` | ${fmtQuantitySi(s.kappa, '')} | \`|D| / D_c\` |`);
        lines.push(`| Helical Pitch \`L_D\` | ${fmtQuantitySi(s.L_D, 'm')} | \`4 * pi * A_ex / |D|\` |`);
        lines.push(`| Anisotropy Field \`B_Keff\` | ${fmtQuantitySi(s.B_Keff, 'T')} | \`2 * K_eff / M_s\` |`);
    }

    if (bundle.meshHealth?.valid) {
        const mh = bundle.meshHealth;
        lines.push('');
        lines.push('## Mesh Discretization Diagnostics');
        lines.push('');
        lines.push(`- **Active Finite-Difference Grade**: \`${mh.activeGrade}\``);
        lines.push(`- **Lateral Ratio \`max(dx, dy) / l_min\`**: ${fmtQuantitySi(mh.lateralResolutionRatio, '')}`);
        lines.push(`- **Neighbor Wall Angle \`dtheta_max\`**: ${fmtQuantitySi(mh.raw.dtheta_max_deg, 'deg')} (\`${mh.wallAngleStatus}\`)`);
        lines.push(`- **7-Smooth cuFFT Grid**: \`${mh.raw.cufft.allSmooth}\``);
    }

    if (bundle.skyrmionResult && bundle.skyrmionResult.status !== 'invalid') {
        const sk = bundle.skyrmionResult;
        lines.push('');
        lines.push('## Skyrmion Variational Solver');
        lines.push('');
        lines.push(`- **Status**: \`${sk.status}\` (${sk.minima.length} equilibrium branch(es))`);
        for (const m of sk.minima) {
            lines.push(
                `- **Branch \`${m.branchKind}\`**: \`R_Sk = ${formatDisplayNumber(m.R_Sk * 1e9)} nm\`, \`w = ${formatDisplayNumber(m.w * 1e9)} nm\`, \`E = ${formatDisplayNumber(m.energy.totalKBT300)} k_B T_300\``,
            );
        }
    }

    return lines.join('\n');
}

// ---------------------------------------------------------------------------
// 3. LaTeX (booktabs) Publication Table Exporter
// ---------------------------------------------------------------------------

const LATEX_SPECIAL_CHAR_MAP: Readonly<Record<string, string>> = {
    '\\': '\\textbackslash{}',
    '&': '\\&',
    '%': '\\%',
    $: '\\$',
    '#': '\\#',
    _: '\\_',
    '{': '\\{',
    '}': '\\}',
    '~': '\\textasciitilde{}',
    '^': '\\textasciicircum{}',
};

export function escapeLatexText(raw: string): string {
    return raw
        .replace(/\u2014/g, '--')
        .replace(/[\\&%$#_{}~^]/g, (ch) => LATEX_SPECIAL_CHAR_MAP[ch] ?? ch);
}

const LATEX_FIELD_SYMBOLS: Readonly<Partial<Record<CalculatorFieldKey, string>>> = {
    M_s: '$M_{\\mathrm{s}}$',
    A_ex: '$A_{\\mathrm{ex}}$',
    K_u1: '$K_{\\mathrm{u1}}$',
    D_ind: '$D_{\\mathrm{ind}}$',
    D_bulk: '$D_{\\mathrm{bulk}}$',
    alpha: '$\\alpha$',
    g_factor: '$g$',
    t: '$t$',
    B_z: '$B_z$',
    Nx: '$N_x$',
    Ny: '$N_y$',
    Nz: '$N_z$',
    dx: '$\\Delta x$',
    dy: '$\\Delta y$',
    dz: '$\\Delta z$',
};

const LATEX_UNIT_MAP: Readonly<Record<string, string>> = {
    'A/m': '$\\mathrm{A\\,m^{-1}}$',
    'kA/m': '$\\mathrm{kA\\,m^{-1}}$',
    'J/m': '$\\mathrm{J\\,m^{-1}}$',
    'pJ/m': '$\\mathrm{pJ\\,m^{-1}}$',
    'J/m^3': '$\\mathrm{J\\,m^{-3}}$',
    'kJ/m^3': '$\\mathrm{kJ\\,m^{-3}}$',
    'MJ/m^3': '$\\mathrm{MJ\\,m^{-3}}$',
    'J/m^2': '$\\mathrm{J\\,m^{-2}}$',
    'mJ/m^2': '$\\mathrm{mJ\\,m^{-2}}$',
    m: '$\\mathrm{m}$',
    nm: '$\\mathrm{nm}$',
    T: '$\\mathrm{T}$',
    mT: '$\\mathrm{mT}$',
    '': '--',
};

function formatLatexNumber(val: number): string {
    const clean = normalizeZero(val);
    if (clean === 0) {
        return '$0$';
    }
    const rounded = Number(clean.toPrecision(6));
    const abs = Math.abs(rounded);
    if (abs >= 1e4 || abs < 1e-2) {
        const [m, e] = rounded.toExponential().split('e');
        const cleanM = (m ?? '0').replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
        const expInt = Number(e ?? '0');
        return `$${cleanM} \\times 10^{${expInt}}$`;
    }
    return `$${rounded.toString()}$`;
}

export function formatLatexExport(bundle: CalculatorExportBundleInput): string {
    const caption = escapeLatexText(
        bundle.title ?? 'Micromagnetic simulation parameters and characteristic scales.',
    );
    const lines: string[] = [
        '% Generated by Micromagnetic & MuMax3 Calculator (https://peiyucai.com/calculator)',
        '% Requires \\usepackage{booktabs}',
        '\\begin{table}[htbp]',
        '  \\centering',
        `  \\caption{${caption}}`,
        '  \\begin{tabular}{llll}',
        '    \\toprule',
        '    Quantity & Engineering Value & SI Value & SI Unit \\\\',
        '    \\midrule',
    ];

    for (const key of PRIMARY_EXPORT_FIELDS) {
        if (!Object.prototype.hasOwnProperty.call(bundle.fields, key)) {
            continue;
        }
        const siVal = bundle.fields[key];
        const spec = CALCULATOR_FIELD_SPECS[key];
        const sym = LATEX_FIELD_SYMBOLS[key] ?? `\\texttt{${escapeLatexText(spec.symbolAscii)}}`;
        const siUnitTex = LATEX_UNIT_MAP[spec.siUnit] ?? escapeLatexText(spec.siUnit);

        if (siVal === null || siVal === undefined) {
            lines.push(`    ${sym} & Unmeasured & Unmeasured & ${siUnitTex} \\\\`);
            continue;
        }

        const engVal = convertFromSi(siVal, spec.engineeringUnit);
        const engUnitTex = LATEX_UNIT_MAP[spec.engineeringUnit] ?? escapeLatexText(spec.engineeringUnit);
        const engCell =
            engVal !== null
                ? spec.engineeringUnit
                    ? `${formatLatexNumber(engVal)} ${engUnitTex}`
                    : formatLatexNumber(engVal)
                : '--';
        lines.push(`    ${sym} & ${engCell} & ${formatLatexNumber(siVal)} & ${siUnitTex} \\\\`);
    }

    if (bundle.statics?.valid) {
        const s = bundle.statics;
        lines.push('    \\midrule');
        const derivedRows: ReadonlyArray<[string, QuantityResult, string, string]> = [
            ['$Q$', s.Q, '', ''],
            ['$K_{\\mathrm{eff}}$', s.K_eff, 'kJ/m^3', 'J/m^3'],
            ['$\\ell_{\\mathrm{ex}}$', s.l_ex, 'nm', 'm'],
            ['$\\Delta_{\\mathrm{eff}}$', s.Delta_eff, 'nm', 'm'],
            ['$D_{\\mathrm{c}}$', s.D_c, 'mJ/m^2', 'J/m^2'],
            ['$\\kappa$', s.kappa, '', ''],
            ['$B_{K,\\mathrm{eff}}$', s.B_Keff, 'mT', 'T'],
        ];
        for (const [sym, q, engUnit, siUnit] of derivedRows) {
            const siUnitTex = LATEX_UNIT_MAP[siUnit] ?? '--';
            if (q.status !== 'ok' || q.value === null) {
                lines.push(`    ${sym} & N/A & N/A & ${siUnitTex} \\\\`);
                continue;
            }
            const engVal = engUnit ? convertFromSi(q.value, engUnit) : q.value;
            const engUnitTex = engUnit ? ` ${LATEX_UNIT_MAP[engUnit] ?? ''}` : '';
            const engCell = engVal !== null ? `${formatLatexNumber(engVal)}${engUnitTex}` : '--';
            lines.push(`    ${sym} & ${engCell} & ${formatLatexNumber(q.value)} & ${siUnitTex} \\\\`);
        }
    }

    lines.push('    \\bottomrule');
    lines.push('  \\end{tabular}');
    lines.push('\\end{table}');
    return lines.join('\n');
}

// ---------------------------------------------------------------------------
// 4. Schema-Versioned JSON Reproducibility Exporter
// ---------------------------------------------------------------------------

function sanitizeJsonNumbersDeep(val: unknown): unknown {
    if (typeof val === 'number') {
        return Number.isFinite(val) ? normalizeZero(val) : null;
    }
    if (Array.isArray(val)) {
        return val.map(sanitizeJsonNumbersDeep);
    }
    if (val !== null && typeof val === 'object') {
        if (ArrayBuffer.isView(val)) {
            return Array.from(val as unknown as ArrayLike<number>, (n) =>
                Number.isFinite(n) ? normalizeZero(n) : null,
            );
        }
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
            if (v !== undefined) {
                out[k] = sanitizeJsonNumbersDeep(v);
            }
        }
        return out;
    }
    return val;
}

export function formatJsonExport(bundle: CalculatorExportBundleInput): string {
    const payload = sanitizeJsonNumbersDeep({
        schemaVersion: '1.0.0',
        generator: 'https://peiyucai.com/calculator',
        generatedAtISO: bundle.generatedAtISO ?? new Date().toISOString(),
        presetId: bundle.presetId ?? null,
        presetCitation: bundle.presetCitation ?? null,
        dmiConvention: bundle.dmiConvention ?? 'mumax3-lifshitz',
        assumedDefaults: bundle.assumedDefaults ?? [],
        inputsSI: bundle.fields,
        tier1Statics: bundle.statics,
        tier1MeshHealth: bundle.meshHealth ?? null,
        tier2SkyrmionVariational: bundle.skyrmionResult ?? null,
    });
    return JSON.stringify(payload, null, 2);
}

// ---------------------------------------------------------------------------
// 5. Standalone Publication .svg Exporter
// ---------------------------------------------------------------------------

export function serializePublicationSvg(
    plot: SvgPlotDocument,
    options?: {
        readonly theme?: CalculatorThemeMode;
        readonly palette?: ResolvedSvgPalette;
        readonly includeBackgroundRect?: boolean;
        readonly includeHeaderAndLegend?: boolean;
        readonly subtitle?: string;
        readonly titleOverride?: string;
    },
): string {
    const palette =
        options?.palette ??
        (options?.theme === 'dark'
            ? PUBLICATION_DARK_SVG_PALETTE
            : PUBLICATION_LIGHT_SVG_PALETTE);
    return renderSvgPlotToString(plot, {
        xmlDeclaration: true,
        includeBackgroundRect: options?.includeBackgroundRect !== false,
        includeHeaderAndLegend: options?.includeHeaderAndLegend !== false,
        ...(options?.subtitle !== undefined ? { subtitle: options.subtitle } : {}),
        ...(options?.titleOverride !== undefined ? { titleOverride: options.titleOverride } : {}),
        palette,
    });
}

// ---------------------------------------------------------------------------
// 6. `<ClientRouter />`-Safe Blob Download Helper
// ---------------------------------------------------------------------------

export interface DownloadAnchorLike {
    href: string;
    download: string;
    rel: string;
    style?: { display?: string };
    setAttribute(name: string, value: string): void;
    getAttribute(name: string): string | null;
    click(): void;
    remove?(): void;
}

export interface DownloadDomAdapters {
    readonly createAnchor?: () => DownloadAnchorLike;
    readonly appendAnchor?: (a: DownloadAnchorLike) => void;
    readonly removeAnchor?: (a: DownloadAnchorLike) => void;
    readonly createObjectUrl?: (blob: Blob) => string;
    readonly revokeObjectUrl?: (url: string) => void;
    readonly scheduleRevoke?: (fn: () => void, delayMs: number) => void;
}

export function sanitizeDownloadFilename(rawName: string, fallbackExt: string = '.txt'): string {
    const cleaned = rawName
        .trim()
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
        .replace(/\s+/g, '_');
    if (!cleaned) {
        return `micromag_export${fallbackExt}`;
    }
    return cleaned;
}

/**
 * Triggers a browser file download from string/Blob content while strictly setting
 * the `download` attribute BEFORE `.click()` so Astro `<ClientRouter />` never
 * intercepts the synthetic anchor click as a client-side page transition.
 */
export function downloadBlobSafe(params: {
    readonly content: string | Blob;
    readonly filename: string;
    readonly mimeType?: string;
    readonly adapters?: DownloadDomAdapters;
}): { readonly triggered: boolean; readonly filename: string; readonly blobUrl: string | null } {
    const cleanFilename = sanitizeDownloadFilename(params.filename);
    const mime = params.mimeType ?? 'text/plain;charset=utf-8';
    const blob =
        params.content instanceof Blob
            ? params.content
            : new Blob([params.content], { type: mime });

    const createUrl =
        params.adapters?.createObjectUrl ??
        (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
            ? (b: Blob) => URL.createObjectURL(b)
            : null);
    const revokeUrl =
        params.adapters?.revokeObjectUrl ??
        (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function'
            ? (u: string) => URL.revokeObjectURL(u)
            : null);
    const createAnchor =
        params.adapters?.createAnchor ??
        (typeof document !== 'undefined' && typeof document.createElement === 'function'
            ? () => document.createElement('a') as unknown as DownloadAnchorLike
            : null);

    if (createUrl === null || createAnchor === null) {
        return { triggered: false, filename: cleanFilename, blobUrl: null };
    }

    const appendAnchor =
        params.adapters?.appendAnchor ??
        (typeof document !== 'undefined' && document.body
            ? (a: DownloadAnchorLike) => {
                  document.body.appendChild(a as unknown as Node);
              }
            : () => {});
    const removeAnchor =
        params.adapters?.removeAnchor ??
        ((a: DownloadAnchorLike) => {
            if (typeof a.remove === 'function') {
                a.remove();
            }
        });
    const scheduleRevoke =
        params.adapters?.scheduleRevoke ??
        ((fn: () => void, ms: number) => {
            setTimeout(fn, ms);
        });

    const blobUrl = createUrl(blob);
    const anchor = createAnchor();
    if (anchor.style) {
        anchor.style.display = 'none';
    }
    anchor.href = blobUrl;
    anchor.rel = 'noopener';
    // CRITICAL ORDERING INVARIANT: set `download` both via property and `setAttribute` BEFORE `.click()`
    anchor.download = cleanFilename;
    anchor.setAttribute('download', cleanFilename);

    appendAnchor(anchor);
    try {
        anchor.click();
    } finally {
        scheduleRevoke(() => {
            removeAnchor(anchor);
            if (revokeUrl !== null) {
                revokeUrl(blobUrl);
            }
        }, 1500);
    }

    return { triggered: true, filename: cleanFilename, blobUrl };
}
