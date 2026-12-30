/**
 * Strictly Lazy-Loaded Browser-Local OVF 1.0 / 2.0 Format Converter, ParaView `.vtk` / `.vti`
 * Exporter & `magpost`-Inspired Post-Processing Diagnostics (`src/utils/calculator/ovfPost.ts`).
 *
 * Design guarantees:
 * - 100% client-side execution: zero network uploads, zero external dependencies.
 * - Loaded strictly on demand inside the OVF sub-module so initial synchronous bundle weight stays untouched.
 * - Supports OVF 1.0 & OVF 2.0 (`Binary 4` `<f4`/`>f4`, `Binary 8` `<f8`/`>f8`, and `Text`),
 *   auto-detecting binary endianness via the canonical OOMMF magic floats (`1234567.0` and `123456789012345.0`).
 * - Adapts publication-grade post-processing utilities for fast browser use:
 *   1. Gate 0 numerical integrity check (`NaN`/`Inf` detection) & active magnetic cell mask (`|m| >= 0.5`).
 *   2. Volume/layer magnetization statistics (`<m_x>, <m_y>, <m_z>, <|m|>`, wall fraction).
 *   3. Vacuum-masked discrete Berg-Luscher topological charge (`Q_BL` across bottom, top, and `<Q(z)>_z`).
 *   4. Domain-wall circular-mean helicity angle `gamma_h` [deg] & Neel/Bloch texture classification.
 *   5. 2D Z-slice / active-column Z-average extraction into `SpinTextureSampledGrid` for dual-colormap rendering.
 */

import { isFiniteNumber, isPositiveFinite, isPositiveInteger, normalizeZero } from '../micromag/types.ts';
import type { SpinTextureSampledGrid } from '../micromag/topology.ts';

export const DEFAULT_MAX_OVF_FILE_BYTES = 128 * 1024 * 1024; // 128 MiB browser guard
export const DEFAULT_MAX_OVF_TOTAL_CELLS = 8_500_000;
/** Safe upper bound for single-string ASCII OVF/VTK/VTI serialization in browser JS engines. */
export const MAX_BROWSER_ASCII_EXPORT_CELLS = 1_000_000;
export const OVF_BINARY4_MAGIC = 1234567.0;
export const OVF_BINARY8_MAGIC = 123456789012345.0;

export type OvfSourceRepresentation =
    | 'ovf2-binary4'
    | 'ovf2-binary8'
    | 'ovf2-text'
    | 'ovf1-binary4'
    | 'ovf1-binary8'
    | 'ovf1-text';

export type OvfExportFormat =
    | 'ovf2-binary4'
    | 'ovf1-binary4'
    | 'ovf2-text'
    | 'vtk-legacy'
    | 'vti-xml';

export interface OvfHeaderMetadata {
    readonly version: 1 | 2;
    readonly representation: OvfSourceRepresentation;
    readonly endianness: 'little' | 'big' | 'text';
    readonly title: string;
    readonly simulationTimeSec: number | null;
    readonly valueunit: string;
    readonly valuelabels: string;
    readonly valuedim: 1 | 3;
    readonly valuemultiplier: number;
    readonly Nx: number;
    readonly Ny: number;
    readonly Nz: number;
    readonly dx: number;
    readonly dy: number;
    readonly dz: number;
    readonly xmin: number;
    readonly ymin: number;
    readonly zmin: number;
    readonly xmax: number;
    readonly ymax: number;
    readonly zmax: number;
}

export interface ParsedOvfFrame {
    readonly ok: true;
    readonly fileName: string;
    readonly byteLength: number;
    readonly header: OvfHeaderMetadata;
    /**
     * Normalized magnetization / field array in OVF storage order:
     * `offset = valuedim * ((iz * Ny + iy) * Nx + ix)`.
     */
    readonly data: Float32Array;
    readonly nonFiniteCount: number;
}

export interface FailedOvfParse {
    readonly ok: false;
    readonly error: string;
    readonly errorZh: string;
}

export type ParseOvfResult = ParsedOvfFrame | FailedOvfParse;

export interface ParseOvfOptions {
    readonly fileName?: string;
    readonly maxBytes?: number;
    readonly maxCells?: number;
}

function findAsciiBytes(haystack: Uint8Array, needle: string, startOffset = 0): number {
    const nLen = needle.length;
    if (nLen === 0 || haystack.length < nLen) return -1;
    const firstCode = needle.charCodeAt(0);
    const limit = haystack.length - nLen;
    outer: for (let i = Math.max(0, startOffset); i <= limit; i++) {
        if (haystack[i] !== firstCode) continue;
        for (let j = 1; j < nLen; j++) {
            if (haystack[i + j] !== needle.charCodeAt(j)) {
                continue outer;
            }
        }
        return i;
    }
    return -1;
}

function findDataBeginLine(bytes: Uint8Array): {
    readonly headerEndOffset: number;
    readonly dataStartOffset: number;
    readonly rawMode: string;
} | null {
    // Scan line-by-line in ASCII header until `# Begin: Data ...` (case-insensitive)
    const maxHeaderScan = Math.min(bytes.length, 256 * 1024);
    let lineStart = 0;
    while (lineStart < maxHeaderScan) {
        let lineEnd = lineStart;
        while (lineEnd < bytes.length && bytes[lineEnd] !== 0x0a) {
            lineEnd++;
        }
        // Decode short ASCII header line only if it starts with '#'
        if (bytes[lineStart] === 0x23) {
            let str = '';
            const sliceEnd = Math.min(lineEnd, lineStart + 160);
            for (let k = lineStart; k < sliceEnd; k++) {
                const c = bytes[k]!;
                if (c !== 0x0d) str += String.fromCharCode(c);
            }
            const m = /^#\s*Begin\s*:\s*Data\s+(.+)$/i.exec(str.trim());
            if (m) {
                const dataStartOffset = lineEnd < bytes.length ? lineEnd + 1 : lineEnd;
                return {
                    headerEndOffset: lineStart,
                    dataStartOffset,
                    rawMode: m[1]!.trim(),
                };
            }
        }
        if (lineEnd >= bytes.length) break;
        lineStart = lineEnd + 1;
    }
    return null;
}

/**
 * Parses an OVF 1.0 or OVF 2.0 `ArrayBuffer` (`Binary 4`, `Binary 8`, or `Text`) in the browser.
 */
export function parseOvfBuffer(
    buffer: ArrayBuffer,
    options?: ParseOvfOptions,
): ParseOvfResult {
    const fileName = options?.fileName ?? 'frame.ovf';
    const maxBytes = options?.maxBytes ?? DEFAULT_MAX_OVF_FILE_BYTES;
    const maxCells = options?.maxCells ?? DEFAULT_MAX_OVF_TOTAL_CELLS;

    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength === 0) {
        return {
            ok: false,
            error: 'OVF file is empty (0 bytes).',
            errorZh: 'OVF 文件为空（0 字节）。',
        };
    }
    if (buffer.byteLength > maxBytes) {
        const mb = (buffer.byteLength / (1024 * 1024)).toFixed(1);
        const capMb = Math.round(maxBytes / (1024 * 1024));
        return {
            ok: false,
            error: `OVF file (${mb} MB) exceeds the ${capMb} MB browser memory safety limit.`,
            errorZh: `OVF 文件大小（${mb} MB）超出浏览器端安全内存上限（${capMb} MB）。`,
        };
    }

    const bytes = new Uint8Array(buffer);
    const beginMarker = findDataBeginLine(bytes);
    if (beginMarker === null) {
        return {
            ok: false,
            error: 'Missing "# Begin: Data (Binary 4 | Binary 8 | Text)" block in OVF header.',
            errorZh: '未找到有效的 OVF 数据块起始标记 "# Begin: Data ..."。',
        };
    }

    const decoder = new TextDecoder('utf-8', { fatal: false });
    const headerText = decoder.decode(bytes.subarray(0, beginMarker.headerEndOffset));
    const firstLine = headerText.split(/\r?\n/, 1)[0]?.trim() ?? '';
    if (!firstLine.startsWith('# OOMMF')) {
        return {
            ok: false,
            error: 'Unrecognized file header: expected "# OOMMF OVF 2.0" or "# OOMMF: rectangular mesh v1.0".',
            errorZh: '文件头不匹配：期望以 "# OOMMF OVF 2.0" 或 "# OOMMF: rectangular mesh v1.0" 开头。',
        };
    }

    const version: 1 | 2 = /OVF\s*2\.0/i.test(firstLine) ? 2 : 1;
    const kv = new Map<string, string>();
    let simTimeSec: number | null = null;

    for (const rawLine of headerText.split(/\r?\n/)) {
        const trimmed = rawLine.trim();
        if (!trimmed.startsWith('#')) continue;
        const body = trimmed.slice(1).trim();
        const colonIdx = body.indexOf(':');
        if (colonIdx <= 0) continue;
        const rawKey = body.slice(0, colonIdx).trim().toLowerCase();
        const rawVal = body.slice(colonIdx + 1).trim();
        if (rawKey === 'desc') {
            const tm = /Total\s+simulation\s+time\s*:\s*([+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\s*s/i.exec(
                rawVal,
            );
            if (tm) {
                const parsedT = Number(tm[1]);
                if (Number.isFinite(parsedT)) {
                    simTimeSec = normalizeZero(parsedT);
                }
            }
            continue;
        }
        if (rawKey === 'begin' || rawKey === 'end') continue;
        kv.set(rawKey, rawVal);
    }

    const Nx = Number(kv.get('xnodes'));
    const Ny = Number(kv.get('ynodes'));
    const Nz = Number(kv.get('znodes'));
    const dx = Number(kv.get('xstepsize'));
    const dy = Number(kv.get('ystepsize'));
    const dz = Number(kv.get('zstepsize'));

    if (!isPositiveInteger(Nx) || !isPositiveInteger(Ny) || !isPositiveInteger(Nz)) {
        return {
            ok: false,
            error: `Invalid or missing OVF grid dimensions (xnodes=${String(kv.get('xnodes'))}, ynodes=${String(kv.get('ynodes'))}, znodes=${String(kv.get('znodes'))}).`,
            errorZh: 'OVF 网格节点数（xnodes / ynodes / znodes）缺失或非正整数。',
        };
    }
    if (!isPositiveFinite(dx) || !isPositiveFinite(dy) || !isPositiveFinite(dz)) {
        return {
            ok: false,
            error: 'Invalid or missing OVF cell step sizes (xstepsize / ystepsize / zstepsize must be > 0).',
            errorZh: 'OVF 网格步长（xstepsize / ystepsize / zstepsize）缺失或非正数。',
        };
    }

    const totalCells = Nx * Ny * Nz;
    if (!Number.isSafeInteger(totalCells) || totalCells > maxCells) {
        return {
            ok: false,
            error: `Total cell count (${Nx} x ${Ny} x ${Nz} = ${totalCells}) exceeds the ${maxCells.toLocaleString()} browser cell limit.`,
            errorZh: `总网格单元数（${Nx} × ${Ny} × ${Nz} = ${totalCells}）超出浏览器实时处理上限。`,
        };
    }

    const rawValuedim = kv.has('valuedim') ? Number(kv.get('valuedim')) : 3;
    if (rawValuedim !== 1 && rawValuedim !== 3) {
        return {
            ok: false,
            error: `Unsupported OVF valuedim = ${String(rawValuedim)} (only scalar 1 or 3D vector 3 is supported).`,
            errorZh: `暂不支持 valuedim = ${String(rawValuedim)}（仅支持标量场 1 或三维矢量场 3）。`,
        };
    }
    const valuedim: 1 | 3 = rawValuedim;
    const rawMult = kv.has('valuemultiplier') ? Number(kv.get('valuemultiplier')) : 1;
    const valuemultiplier = isFiniteNumber(rawMult) && rawMult !== 0 ? rawMult : 1;

    const xmin = isFiniteNumber(Number(kv.get('xmin'))) ? Number(kv.get('xmin')) : 0;
    const ymin = isFiniteNumber(Number(kv.get('ymin'))) ? Number(kv.get('ymin')) : 0;
    const zmin = isFiniteNumber(Number(kv.get('zmin'))) ? Number(kv.get('zmin')) : 0;
    const xmax = isFiniteNumber(Number(kv.get('xmax'))) ? Number(kv.get('xmax')) : xmin + Nx * dx;
    const ymax = isFiniteNumber(Number(kv.get('ymax'))) ? Number(kv.get('ymax')) : ymin + Ny * dy;
    const zmax = isFiniteNumber(Number(kv.get('zmax'))) ? Number(kv.get('zmax')) : zmin + Nz * dz;

    const totalFloats = totalCells * valuedim;
    const modeLower = beginMarker.rawMode.toLowerCase();
    const outData = new Float32Array(totalFloats);
    let representation: OvfSourceRepresentation;
    let endianness: 'little' | 'big' | 'text';
    let nonFiniteCount = 0;

    const view = new DataView(buffer);
    const dataOffset = beginMarker.dataStartOffset;

    if (modeLower === 'binary 4') {
        const neededBytes = 4 + totalFloats * 4;
        if (dataOffset + neededBytes > buffer.byteLength) {
            return {
                ok: false,
                error: `Truncated Binary 4 payload: expected ${neededBytes} bytes, found ${buffer.byteLength - dataOffset} bytes.`,
                errorZh: `Binary 4 二进制数据载荷被截断：期望 ${neededBytes} 字节，实际仅剩 ${buffer.byteLength - dataOffset} 字节。`,
            };
        }
        const leMagic = view.getFloat32(dataOffset, true);
        const beMagic = view.getFloat32(dataOffset, false);
        let isLittleEndian: boolean;
        if (Math.abs(leMagic - OVF_BINARY4_MAGIC) < 0.5) {
            isLittleEndian = true;
        } else if (Math.abs(beMagic - OVF_BINARY4_MAGIC) < 0.5) {
            isLittleEndian = false;
        } else {
            return {
                ok: false,
                error: `Invalid OVF Binary 4 endian check value (LE=${String(leMagic)}, BE=${String(beMagic)}; expected ${OVF_BINARY4_MAGIC}).`,
                errorZh: `OVF Binary 4 字节序校验魔数不匹配（期望 ${OVF_BINARY4_MAGIC}）。`,
            };
        }
        endianness = isLittleEndian ? 'little' : 'big';
        representation = version === 2 ? 'ovf2-binary4' : 'ovf1-binary4';
        const mult = version === 1 ? valuemultiplier : 1;
        let ptr = dataOffset + 4;
        for (let i = 0; i < totalFloats; i++, ptr += 4) {
            const v = view.getFloat32(ptr, isLittleEndian) * mult;
            if (!Number.isFinite(v)) {
                nonFiniteCount++;
                outData[i] = 0;
            } else {
                outData[i] = v === 0 ? 0 : v;
            }
        }
    } else if (modeLower === 'binary 8') {
        const neededBytes = 8 + totalFloats * 8;
        if (dataOffset + neededBytes > buffer.byteLength) {
            return {
                ok: false,
                error: `Truncated Binary 8 payload: expected ${neededBytes} bytes, found ${buffer.byteLength - dataOffset} bytes.`,
                errorZh: `Binary 8 双精度数据载荷被截断：期望 ${neededBytes} 字节，实际仅剩 ${buffer.byteLength - dataOffset} 字节。`,
            };
        }
        const leMagic = view.getFloat64(dataOffset, true);
        const beMagic = view.getFloat64(dataOffset, false);
        let isLittleEndian: boolean;
        if (Math.abs(leMagic - OVF_BINARY8_MAGIC) < 2.0) {
            isLittleEndian = true;
        } else if (Math.abs(beMagic - OVF_BINARY8_MAGIC) < 2.0) {
            isLittleEndian = false;
        } else {
            return {
                ok: false,
                error: `Invalid OVF Binary 8 endian check value (expected ${OVF_BINARY8_MAGIC}).`,
                errorZh: `OVF Binary 8 字节序校验魔数不匹配（期望 ${OVF_BINARY8_MAGIC}）。`,
            };
        }
        endianness = isLittleEndian ? 'little' : 'big';
        representation = version === 2 ? 'ovf2-binary8' : 'ovf1-binary8';
        const mult = version === 1 ? valuemultiplier : 1;
        let ptr = dataOffset + 8;
        for (let i = 0; i < totalFloats; i++, ptr += 8) {
            const v = view.getFloat64(ptr, isLittleEndian) * mult;
            if (!Number.isFinite(v)) {
                nonFiniteCount++;
                outData[i] = 0;
            } else {
                outData[i] = v === 0 ? 0 : v;
            }
        }
    } else if (modeLower === 'text') {
        endianness = 'text';
        representation = version === 2 ? 'ovf2-text' : 'ovf1-text';
        const endMarkerIdx = findAsciiBytes(bytes, '# End: Data', dataOffset);
        const textSliceEnd = endMarkerIdx >= 0 ? endMarkerIdx : bytes.length;
        const bodyText = decoder.decode(bytes.subarray(dataOffset, textSliceEnd));
        const mult = version === 1 ? valuemultiplier : 1;

        let count = 0;
        let idx = 0;
        const n = bodyText.length;
        while (idx < n && count < totalFloats) {
            const ch = bodyText.charCodeAt(idx);
            // Skip whitespace
            if (ch <= 32) {
                idx++;
                continue;
            }
            // Skip comment line starting with '#'
            if (ch === 35) {
                while (idx < n && bodyText.charCodeAt(idx) !== 10) idx++;
                continue;
            }
            const tokStart = idx;
            while (idx < n && bodyText.charCodeAt(idx) > 32 && bodyText.charCodeAt(idx) !== 35) {
                idx++;
            }
            const rawNum = Number(bodyText.slice(tokStart, idx));
            const scaled = rawNum * mult;
            if (!Number.isFinite(scaled)) {
                nonFiniteCount++;
                outData[count++] = 0;
            } else {
                outData[count++] = scaled === 0 ? 0 : scaled;
            }
        }

        if (count < totalFloats) {
            return {
                ok: false,
                error: `Truncated OVF Text data block: expected ${totalFloats} values, parsed ${count}.`,
                errorZh: `OVF Text 文本数据数量不足：期望 ${totalFloats} 个分量，实际解析到 ${count} 个。`,
            };
        }
    } else {
        return {
            ok: false,
            error: `Unsupported OVF data mode "${beginMarker.rawMode}" (expected Binary 4, Binary 8, or Text).`,
            errorZh: `不支持的 OVF 数据编码模式 "${beginMarker.rawMode}"（仅支持 Binary 4、Binary 8 或 Text）。`,
        };
    }

    const header: OvfHeaderMetadata = Object.freeze({
        version,
        representation,
        endianness,
        title: kv.get('title') ?? 'm',
        simulationTimeSec: simTimeSec,
        valueunit: kv.get('valueunit') ?? kv.get('valueunits') ?? '',
        valuelabels: kv.get('valuelabels') ?? (valuedim === 3 ? 'm_x m_y m_z' : 'scalar'),
        valuedim,
        valuemultiplier,
        Nx,
        Ny,
        Nz,
        dx,
        dy,
        dz,
        xmin,
        ymin,
        zmin,
        xmax,
        ymax,
        zmax,
    });

    return Object.freeze({
        ok: true,
        fileName,
        byteLength: buffer.byteLength,
        header,
        data: outData,
        nonFiniteCount,
    });
}

function fmtOvfHeaderNum(x: number): string {
    const clean = normalizeZero(x);
    return clean === 0 ? '0' : Number(clean.toPrecision(12)).toString();
}

function sanitizeHeaderLineValue(raw: string, fallback: string): string {
    const cleaned = raw.replace(/[\r\n\t\x00-\x1f]+/g, ' ').trim();
    return cleaned.length > 0 ? cleaned.slice(0, 180) : fallback;
}

function escapeVtiXmlAttr(raw: string): string {
    return raw
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function assertBrowserAsciiExportBudget(h: OvfHeaderMetadata, formatLabel: string): void {
    const totalCells = h.Nx * h.Ny * h.Nz;
    if (totalCells > MAX_BROWSER_ASCII_EXPORT_CELLS) {
        throw new Error(
            `${formatLabel} ASCII export is capped at ${MAX_BROWSER_ASCII_EXPORT_CELLS.toLocaleString()} cells in the browser (current grid has ${totalCells.toLocaleString()} cells). Use OVF2_BINARY for multi-million-cell fields.`,
        );
    }
}

function buildOvf2AsciiHeaderLines(
    h: OvfHeaderMetadata,
    dataMode: 'Binary 4' | 'Text',
): string[] {
    const safeTitle = sanitizeHeaderLineValue(h.title, 'm');
    const safeLabels = sanitizeHeaderLineValue(
        h.valuelabels,
        h.valuedim === 3 ? 'm_x m_y m_z' : 'scalar',
    );
    const safeUnit = sanitizeHeaderLineValue(h.valueunit, '');
    const lines: string[] = [
        '# OOMMF OVF 2.0',
        '# Segment count: 1',
        '# Begin: Segment',
        '# Begin: Header',
        `# Title: ${safeTitle}`,
        '# meshtype: rectangular',
        '# meshunit: m',
        `# xmin: ${fmtOvfHeaderNum(h.xmin)}`,
        `# ymin: ${fmtOvfHeaderNum(h.ymin)}`,
        `# zmin: ${fmtOvfHeaderNum(h.zmin)}`,
        `# xmax: ${fmtOvfHeaderNum(h.xmax)}`,
        `# ymax: ${fmtOvfHeaderNum(h.ymax)}`,
        `# zmax: ${fmtOvfHeaderNum(h.zmax)}`,
        `# valuedim: ${h.valuedim}`,
        `# valuelabels: ${safeLabels}`,
        `# valueunits: ${safeUnit ? (h.valuedim === 3 ? `${safeUnit} ${safeUnit} ${safeUnit}` : safeUnit) : h.valuedim === 3 ? '1 1 1' : '1'}`,
    ];
    if (h.simulationTimeSec !== null) {
        lines.push(`# Desc: Total simulation time: ${fmtOvfHeaderNum(h.simulationTimeSec)} s`);
    }
    lines.push(
        `# xbase: ${fmtOvfHeaderNum(h.xmin + 0.5 * h.dx)}`,
        `# ybase: ${fmtOvfHeaderNum(h.ymin + 0.5 * h.dy)}`,
        `# zbase: ${fmtOvfHeaderNum(h.zmin + 0.5 * h.dz)}`,
        `# xnodes: ${h.Nx}`,
        `# ynodes: ${h.Ny}`,
        `# znodes: ${h.Nz}`,
        `# xstepsize: ${fmtOvfHeaderNum(h.dx)}`,
        `# ystepsize: ${fmtOvfHeaderNum(h.dy)}`,
        `# zstepsize: ${fmtOvfHeaderNum(h.dz)}`,
        '# End: Header',
        `# Begin: Data ${dataMode}`,
    );
    return lines;
}

function buildOvf1AsciiHeaderLines(h: OvfHeaderMetadata): string[] {
    const safeTitle = sanitizeHeaderLineValue(h.title, 'm');
    const safeUnit = sanitizeHeaderLineValue(h.valueunit, '1');
    const lines: string[] = [
        '# OOMMF: rectangular mesh v1.0',
        '# Segment count: 1',
        '# Begin: Segment',
        '# Begin: Header',
        `# Title: ${safeTitle}`,
        '# meshtype: rectangular',
        '# meshunit: m',
        `# xbase: ${fmtOvfHeaderNum(h.xmin + 0.5 * h.dx)}`,
        `# ybase: ${fmtOvfHeaderNum(h.ymin + 0.5 * h.dy)}`,
        `# zbase: ${fmtOvfHeaderNum(h.zmin + 0.5 * h.dz)}`,
        `# xstepsize: ${fmtOvfHeaderNum(h.dx)}`,
        `# ystepsize: ${fmtOvfHeaderNum(h.dy)}`,
        `# zstepsize: ${fmtOvfHeaderNum(h.dz)}`,
        `# xnodes: ${h.Nx}`,
        `# ynodes: ${h.Ny}`,
        `# znodes: ${h.Nz}`,
        `# xmin: ${fmtOvfHeaderNum(h.xmin)}`,
        `# ymin: ${fmtOvfHeaderNum(h.ymin)}`,
        `# zmin: ${fmtOvfHeaderNum(h.zmin)}`,
        `# xmax: ${fmtOvfHeaderNum(h.xmax)}`,
        `# ymax: ${fmtOvfHeaderNum(h.ymax)}`,
        `# zmax: ${fmtOvfHeaderNum(h.zmax)}`,
        `# valueunit: ${safeUnit}`,
        '# valuemultiplier: 1',
        '# ValueRangeMinMag: 0',
        '# ValueRangeMaxMag: 1',
    ];
    if (h.simulationTimeSec !== null) {
        lines.push(`# Desc: Total simulation time: ${fmtOvfHeaderNum(h.simulationTimeSec)} s`);
    }
    lines.push('# End: Header', '# Begin: Data Binary 4');
    return lines;
}

/**
 * Serializes a parsed OVF frame into standard MuMax3 `OVF2_BINARY` (`Binary 4`, little-endian `<f4`).
 */
export function serializeOvf2Binary4(frame: ParsedOvfFrame): Uint8Array {
    const enc = new TextEncoder();
    const headBytes = enc.encode(buildOvf2AsciiHeaderLines(frame.header, 'Binary 4').join('\n') + '\n');
    const tailBytes = enc.encode('\n# End: Data Binary 4\n# End: Segment\n');
    const payloadBytes = 4 + frame.data.length * 4;
    const out = new Uint8Array(headBytes.length + payloadBytes + tailBytes.length);
    out.set(headBytes, 0);

    const dv = new DataView(out.buffer, out.byteOffset + headBytes.length, payloadBytes);
    dv.setFloat32(0, OVF_BINARY4_MAGIC, true);
    let ptr = 4;
    for (let i = 0; i < frame.data.length; i++, ptr += 4) {
        dv.setFloat32(ptr, frame.data[i] ?? 0, true);
    }
    out.set(tailBytes, headBytes.length + payloadBytes);
    return out;
}

/**
 * Serializes a parsed OVF frame into OOMMF v1.0 `OVF1_BINARY` (`Binary 4`, big-endian `>f4`).
 * Per upstream `oommf/ovf1.go:15-17`, OVF 1.0 strictly encodes 3-component vector fields (`valuedim = 3`).
 */
export function serializeOvf1Binary4(frame: ParsedOvfFrame): Uint8Array {
    if (frame.header.valuedim !== 3) {
        throw new Error(
            'OOMMF OVF 1.0 Binary 4 supports 3-component vector fields only (valuedim = 3). Use OVF2_BINARY, OVF2_TEXT, .vtk, or .vti for scalar fields.',
        );
    }
    const enc = new TextEncoder();
    const headBytes = enc.encode(buildOvf1AsciiHeaderLines(frame.header).join('\n') + '\n');
    const tailBytes = enc.encode('\n# End: Data Binary 4\n# End: Segment\n');
    const payloadBytes = 4 + frame.data.length * 4;
    const out = new Uint8Array(headBytes.length + payloadBytes + tailBytes.length);
    out.set(headBytes, 0);

    const dv = new DataView(out.buffer, out.byteOffset + headBytes.length, payloadBytes);
    dv.setFloat32(0, OVF_BINARY4_MAGIC, false);
    let ptr = 4;
    for (let i = 0; i < frame.data.length; i++, ptr += 4) {
        dv.setFloat32(ptr, frame.data[i] ?? 0, false);
    }
    out.set(tailBytes, headBytes.length + payloadBytes);
    return out;
}

/**
 * Serializes a parsed OVF frame into human-readable `OVF2_TEXT` (`# OOMMF OVF 2.0`, `# Begin: Data Text`).
 */
export function serializeOvf2Text(frame: ParsedOvfFrame): string {
    assertBrowserAsciiExportBudget(frame.header, 'OVF2_TEXT');
    const lines = buildOvf2AsciiHeaderLines(frame.header, 'Text');
    const dim = frame.header.valuedim;
    const d = frame.data;
    const fmtF32 = (v: number): string => {
        if (!Number.isFinite(v) || v === 0) return '0';
        return Number(v.toPrecision(7)).toString();
    };
    if (dim === 3) {
        for (let i = 0; i < d.length; i += 3) {
            lines.push(`${fmtF32(d[i] ?? 0)} ${fmtF32(d[i + 1] ?? 0)} ${fmtF32(d[i + 2] ?? 0)}`);
        }
    } else {
        for (let i = 0; i < d.length; i++) {
            lines.push(fmtF32(d[i] ?? 0));
        }
    }
    lines.push('# End: Data Text', '# End: Segment', '');
    return lines.join('\n');
}

/**
 * Serializes a parsed OVF frame into Legacy ParaView VTK `STRUCTURED_POINTS` (`CELL_DATA`) ASCII format.
 */
export function serializeVtkStructuredPoints(frame: ParsedOvfFrame): string {
    const h = frame.header;
    assertBrowserAsciiExportBudget(h, 'ParaView Legacy .vtk');
    const totalCells = h.Nx * h.Ny * h.Nz;
    const safeTitle = sanitizeHeaderLineValue(h.title, 'm');
    const fmtV = (v: number): string => (!Number.isFinite(v) || v === 0 ? '0' : Number(v.toPrecision(7)).toString());
    const lines: string[] = [
        '# vtk DataFile Version 3.0',
        `MuMax3 OVF converted by peiyucai.com (${safeTitle})`,
        'ASCII',
        'DATASET STRUCTURED_POINTS',
        `DIMENSIONS ${h.Nx + 1} ${h.Ny + 1} ${h.Nz + 1}`,
        `ORIGIN ${fmtOvfHeaderNum(h.xmin)} ${fmtOvfHeaderNum(h.ymin)} ${fmtOvfHeaderNum(h.zmin)}`,
        `SPACING ${fmtOvfHeaderNum(h.dx)} ${fmtOvfHeaderNum(h.dy)} ${fmtOvfHeaderNum(h.dz)}`,
        `CELL_DATA ${totalCells}`,
    ];
    if (h.valuedim === 3) {
        lines.push('VECTORS m float');
        for (let i = 0; i < frame.data.length; i += 3) {
            lines.push(`${fmtV(frame.data[i] ?? 0)} ${fmtV(frame.data[i + 1] ?? 0)} ${fmtV(frame.data[i + 2] ?? 0)}`);
        }
        lines.push('SCALARS mz float 1', 'LOOKUP_TABLE default');
        for (let i = 2; i < frame.data.length; i += 3) {
            lines.push(fmtV(frame.data[i] ?? 0));
        }
    } else {
        lines.push('SCALARS field float 1', 'LOOKUP_TABLE default');
        for (let i = 0; i < frame.data.length; i++) {
            lines.push(fmtV(frame.data[i] ?? 0));
        }
    }
    lines.push('');
    return lines.join('\n');
}

/**
 * Serializes a parsed OVF frame into ParaView XML ImageData (`.vti`) with `CellData`.
 */
export function serializeVtiImageDataXml(frame: ParsedOvfFrame): string {
    const h = frame.header;
    assertBrowserAsciiExportBudget(h, 'ParaView XML .vti');
    const fmtV = (v: number): string => (!Number.isFinite(v) || v === 0 ? '0' : Number(v.toPrecision(7)).toString());
    const vecChunks: string[] = [];
    const mzChunks: string[] = [];

    if (h.valuedim === 3) {
        for (let i = 0; i < frame.data.length; i += 3) {
            const mx = fmtV(frame.data[i] ?? 0);
            const my = fmtV(frame.data[i + 1] ?? 0);
            const mz = fmtV(frame.data[i + 2] ?? 0);
            vecChunks.push(`${mx} ${my} ${mz}`);
            mzChunks.push(mz);
        }
    } else {
        for (let i = 0; i < frame.data.length; i++) {
            mzChunks.push(fmtV(frame.data[i] ?? 0));
        }
    }

    const safeTitleXml = escapeVtiXmlAttr(sanitizeHeaderLineValue(h.title, 'm'));
    const cellAttrs = h.valuedim === 3 ? 'Vectors="m" Scalars="mz"' : 'Scalars="field"';
    const lines: string[] = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        `<!-- MuMax3 OVF Title: ${safeTitleXml.replace(/--/g, '-')} -->`,
        '<VTKFile type="ImageData" version="1.0" byte_order="LittleEndian">',
        `  <ImageData WholeExtent="0 ${h.Nx} 0 ${h.Ny} 0 ${h.Nz}" Origin="${fmtOvfHeaderNum(h.xmin)} ${fmtOvfHeaderNum(h.ymin)} ${fmtOvfHeaderNum(h.zmin)}" Spacing="${fmtOvfHeaderNum(h.dx)} ${fmtOvfHeaderNum(h.dy)} ${fmtOvfHeaderNum(h.dz)}">`,
        `    <Piece Extent="0 ${h.Nx} 0 ${h.Ny} 0 ${h.Nz}">`,
        `      <CellData ${cellAttrs}>`,
    ];
    if (h.valuedim === 3) {
        lines.push(
            '        <DataArray type="Float32" Name="m" NumberOfComponents="3" format="ascii">',
            `          ${vecChunks.join('\n          ')}`,
            '        </DataArray>',
            '        <DataArray type="Float32" Name="mz" NumberOfComponents="1" format="ascii">',
            `          ${mzChunks.join(' ')}`,
            '        </DataArray>',
        );
    } else {
        lines.push(
            '        <DataArray type="Float32" Name="field" NumberOfComponents="1" format="ascii">',
            `          ${mzChunks.join(' ')}`,
            '        </DataArray>',
        );
    }
    lines.push(
        '      </CellData>',
        '    </Piece>',
        '  </ImageData>',
        '</VTKFile>',
        '',
    );
    return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Post_Processing (`magpost`) Simplified Browser Diagnostics & Slice Extractor
// ---------------------------------------------------------------------------

export interface OvfMagnetizationStatistics {
    readonly totalCells: number;
    readonly activeCells: number;
    readonly vacuumCells: number;
    readonly activeFraction: number;
    readonly meanMx: number;
    readonly meanMy: number;
    readonly meanMz: number;
    readonly meanNorm: number;
    readonly minMz: number;
    readonly maxMz: number;
    /** Fraction of active cells inside domain walls (`|m_z| <= 0.5`). */
    readonly wallFraction: number;
}

export function computeOvfStatistics(
    frame: ParsedOvfFrame,
    activeNormThreshold = 0.5,
): OvfMagnetizationStatistics {
    const h = frame.header;
    const totalCells = h.Nx * h.Ny * h.Nz;
    const d = frame.data;

    if (h.valuedim === 1) {
        let sum = 0;
        let minV = Infinity;
        let maxV = -Infinity;
        for (let i = 0; i < totalCells; i++) {
            const v = d[i] ?? 0;
            sum += v;
            if (v < minV) minV = v;
            if (v > maxV) maxV = v;
        }
        const mean = totalCells > 0 ? normalizeZero(sum / totalCells) : 0;
        return Object.freeze({
            totalCells,
            activeCells: totalCells,
            vacuumCells: 0,
            activeFraction: 1,
            meanMx: 0,
            meanMy: 0,
            meanMz: mean,
            meanNorm: Math.abs(mean),
            minMz: Number.isFinite(minV) ? normalizeZero(minV) : 0,
            maxMz: Number.isFinite(maxV) ? normalizeZero(maxV) : 0,
            wallFraction: 0,
        });
    }

    let activeCells = 0;
    let sumMx = 0;
    let sumMy = 0;
    let sumMz = 0;
    let sumNorm = 0;
    let minMz = Infinity;
    let maxMz = -Infinity;
    let wallCells = 0;

    for (let i = 0; i < d.length; i += 3) {
        const mx = d[i] ?? 0;
        const my = d[i + 1] ?? 0;
        const mz = d[i + 2] ?? 0;
        const norm = Math.hypot(mx, my, mz);
        if (norm < activeNormThreshold) {
            continue;
        }
        activeCells++;
        sumMx += mx;
        sumMy += my;
        sumMz += mz;
        sumNorm += norm;
        if (mz < minMz) minMz = mz;
        if (mz > maxMz) maxMz = mz;
        if (Math.abs(mz / norm) <= 0.5) {
            wallCells++;
        }
    }

    const vacuumCells = totalCells - activeCells;
    if (activeCells === 0) {
        return Object.freeze({
            totalCells,
            activeCells: 0,
            vacuumCells,
            activeFraction: 0,
            meanMx: 0,
            meanMy: 0,
            meanMz: 0,
            meanNorm: 0,
            minMz: 0,
            maxMz: 0,
            wallFraction: 0,
        });
    }

    return Object.freeze({
        totalCells,
        activeCells,
        vacuumCells,
        activeFraction: normalizeZero(activeCells / totalCells),
        meanMx: normalizeZero(sumMx / activeCells),
        meanMy: normalizeZero(sumMy / activeCells),
        meanMz: normalizeZero(sumMz / activeCells),
        meanNorm: normalizeZero(sumNorm / activeCells),
        minMz: normalizeZero(minMz),
        maxMz: normalizeZero(maxMz),
        wallFraction: normalizeZero(wallCells / activeCells),
    });
}

export type OvfSliceMode = 'top' | 'middle' | 'bottom' | 'z-average' | number;

/**
 * Extracts a 2D XY `SpinTextureSampledGrid` (`offset = 3 * (ix * Ny + iy)`) from a 3D OVF frame
 * (`ovfOffset = 3 * ((iz * Ny + iy) * Nx + ix)`), optionally decimating grids > `maxRenderAxis`
 * for fast real-time 2D canvas rendering.
 */
export function extractOvf2DSlice(
    frame: ParsedOvfFrame,
    sliceMode: OvfSliceMode = 'middle',
    options?: {
        readonly maxRenderAxis?: number;
        readonly activeNormThreshold?: number;
    },
): SpinTextureSampledGrid {
    const h = frame.header;
    const maxAxis = Math.max(8, Math.trunc(options?.maxRenderAxis ?? 256));
    const activeThresh = options?.activeNormThreshold ?? 0.5;
    const strideX = h.Nx > maxAxis ? Math.ceil(h.Nx / maxAxis) : 1;
    const strideY = h.Ny > maxAxis ? Math.ceil(h.Ny / maxAxis) : 1;
    const outNx = Math.max(1, Math.floor((h.Nx - 1) / strideX) + 1);
    const outNy = Math.max(1, Math.floor((h.Ny - 1) / strideY) + 1);
    const outDx = h.dx * strideX;
    const outDy = h.dy * strideY;
    const flatSpins = new Float64Array(3 * outNx * outNy);

    const resolveIz = (): number | 'z-average' => {
        if (sliceMode === 'z-average') return 'z-average';
        if (sliceMode === 'bottom') return 0;
        if (sliceMode === 'top') return h.Nz - 1;
        if (sliceMode === 'middle') return Math.floor((h.Nz - 1) * 0.5);
        return Math.min(h.Nz - 1, Math.max(0, Math.trunc(sliceMode)));
    };

    const izTarget = resolveIz();
    let maxScalarAbs = 0;

    for (let cx = 0; cx < outNx; cx++) {
        const ix = Math.min(h.Nx - 1, cx * strideX);
        for (let cy = 0; cy < outNy; cy++) {
            const iy = Math.min(h.Ny - 1, cy * strideY);
            const destOff = 3 * (cx * outNy + cy);

            if (h.valuedim === 1) {
                let rawScalar = 0;
                if (izTarget === 'z-average') {
                    let s = 0;
                    for (let iz = 0; iz < h.Nz; iz++) {
                        s += frame.data[(iz * h.Ny + iy) * h.Nx + ix] ?? 0;
                    }
                    rawScalar = s / h.Nz;
                } else {
                    rawScalar = frame.data[(izTarget * h.Ny + iy) * h.Nx + ix] ?? 0;
                }
                const cleanScalar = Number.isFinite(rawScalar) ? rawScalar : 0;
                flatSpins[destOff + 2] = cleanScalar;
                const absS = Math.abs(cleanScalar);
                if (absS > maxScalarAbs) {
                    maxScalarAbs = absS;
                }
                continue;
            }

            if (izTarget === 'z-average') {
                let sx = 0;
                let sy = 0;
                let sz = 0;
                let cnt = 0;
                for (let iz = 0; iz < h.Nz; iz++) {
                    const src = 3 * ((iz * h.Ny + iy) * h.Nx + ix);
                    const mx = frame.data[src] ?? 0;
                    const my = frame.data[src + 1] ?? 0;
                    const mz = frame.data[src + 2] ?? 0;
                    const norm = Math.hypot(mx, my, mz);
                    if (norm >= activeThresh) {
                        sx += mx / norm;
                        sy += my / norm;
                        sz += mz / norm;
                        cnt++;
                    }
                }
                if (cnt > 0) {
                    flatSpins[destOff] = sx / cnt;
                    flatSpins[destOff + 1] = sy / cnt;
                    flatSpins[destOff + 2] = sz / cnt;
                }
            } else {
                const src = 3 * ((izTarget * h.Ny + iy) * h.Nx + ix);
                const mx = frame.data[src] ?? 0;
                const my = frame.data[src + 1] ?? 0;
                const mz = frame.data[src + 2] ?? 0;
                const norm = Math.hypot(mx, my, mz);
                if (norm >= activeThresh) {
                    flatSpins[destOff] = mx / norm;
                    flatSpins[destOff + 1] = my / norm;
                    flatSpins[destOff + 2] = mz / norm;
                }
            }
        }
    }

    if (h.valuedim === 1 && maxScalarAbs > 0) {
        const invMax = 1 / maxScalarAbs;
        for (let off = 2; off < flatSpins.length; off += 3) {
            flatSpins[off] = (flatSpins[off] ?? 0) * invMax;
        }
    }

    const xCoords: number[] = new Array<number>(outNx);
    for (let cx = 0; cx < outNx; cx++) {
        xCoords[cx] = h.xmin + (Math.min(h.Nx - 1, cx * strideX) + 0.5) * h.dx;
    }
    const yCoords: number[] = new Array<number>(outNy);
    for (let cy = 0; cy < outNy; cy++) {
        yCoords[cy] = h.ymin + (Math.min(h.Ny - 1, cy * strideY) + 0.5) * h.dy;
    }
    const spins: Array<Array<readonly [number, number, number]>> = new Array(outNx);
    for (let cx = 0; cx < outNx; cx++) {
        const colSpins: Array<readonly [number, number, number]> = new Array(outNy);
        for (let cy = 0; cy < outNy; cy++) {
            const off = 3 * (cx * outNy + cy);
            colSpins[cy] = [
                flatSpins[off] ?? 0,
                flatSpins[off + 1] ?? 0,
                flatSpins[off + 2] ?? 0,
            ];
        }
        spins[cx] = colSpins;
    }

    return Object.freeze({
        valid: true,
        Nx: outNx,
        Ny: outNy,
        Lx: h.Nx * h.dx,
        Ly: h.Ny * h.dy,
        dx: outDx,
        dy: outDy,
        xCoords: Object.freeze(xCoords),
        yCoords: Object.freeze(yCoords),
        spins: Object.freeze(spins),
        flatSpins,
    });
}

function sphericalTriangleSolidAngle(
    s1x: number,
    s1y: number,
    s1z: number,
    s2x: number,
    s2y: number,
    s2z: number,
    s3x: number,
    s3y: number,
    s3z: number,
): number {
    const cx = s2y * s3z - s2z * s3y;
    const cy = s2z * s3x - s2x * s3z;
    const cz = s2x * s3y - s2y * s3x;
    const triple = s1x * cx + s1y * cy + s1z * cz;
    const d12 = s1x * s2x + s1y * s2y + s1z * s2z;
    const d23 = s2x * s3x + s2y * s3y + s2z * s3z;
    const d31 = s3x * s1x + s3y * s1y + s3z * s1z;
    return 2 * Math.atan2(triple, 1 + d12 + d23 + d31);
}

/**
 * Evaluates the vacuum-masked discrete Berg-Luscher (1981) topological charge `Q_BL`
 * on a single XY layer `iz` of a 3D OVF frame (`periodic` vs `open` boundaries).
 */
export function computeOvfLayerBergLuscherQ(
    frame: ParsedOvfFrame,
    iz: number,
    options?: {
        readonly periodic?: boolean;
        readonly activeNormThreshold?: number;
    },
): number | null {
    const h = frame.header;
    if (h.valuedim !== 3 || h.Nx < 2 || h.Ny < 2 || iz < 0 || iz >= h.Nz) {
        return null;
    }
    const periodic = options?.periodic === true;
    const thresh = options?.activeNormThreshold ?? 0.5;
    const maxIx = periodic ? h.Nx : h.Nx - 1;
    const maxIy = periodic ? h.Ny : h.Ny - 1;
    const layerBase = iz * h.Ny * h.Nx;

    // Pre-normalize active unit spins on this Z layer
    const nCells = h.Nx * h.Ny;
    const ux = new Float64Array(nCells);
    const uy = new Float64Array(nCells);
    const uz = new Float64Array(nCells);
    const active = new Uint8Array(nCells);

    for (let iy = 0; iy < h.Ny; iy++) {
        for (let ix = 0; ix < h.Nx; ix++) {
            const flatIdx = iy * h.Nx + ix;
            const src = 3 * (layerBase + flatIdx);
            const mx = frame.data[src] ?? 0;
            const my = frame.data[src + 1] ?? 0;
            const mz = frame.data[src + 2] ?? 0;
            const norm = Math.hypot(mx, my, mz);
            if (norm >= thresh) {
                active[flatIdx] = 1;
                ux[flatIdx] = mx / norm;
                uy[flatIdx] = my / norm;
                uz[flatIdx] = mz / norm;
            }
        }
    }

    let totalOmega = 0;
    for (let iy = 0; iy < maxIy; iy++) {
        const iy1 = (iy + 1) % h.Ny;
        for (let ix = 0; ix < maxIx; ix++) {
            const ix1 = (ix + 1) % h.Nx;
            const i00 = iy * h.Nx + ix;
            const i10 = iy * h.Nx + ix1;
            const i11 = iy1 * h.Nx + ix1;
            const i01 = iy1 * h.Nx + ix;

            if (active[i00] && active[i10] && active[i11]) {
                totalOmega += sphericalTriangleSolidAngle(
                    ux[i00]!,
                    uy[i00]!,
                    uz[i00]!,
                    ux[i10]!,
                    uy[i10]!,
                    uz[i10]!,
                    ux[i11]!,
                    uy[i11]!,
                    uz[i11]!,
                );
            }
            if (active[i00] && active[i11] && active[i01]) {
                totalOmega += sphericalTriangleSolidAngle(
                    ux[i00]!,
                    uy[i00]!,
                    uz[i00]!,
                    ux[i11]!,
                    uy[i11]!,
                    uz[i11]!,
                    ux[i01]!,
                    uy[i01]!,
                    uz[i01]!,
                );
            }
        }
    }

    return normalizeZero(totalOmega / (4 * Math.PI));
}

export type HelicityClassId =
    | 'outward-neel'
    | 'inward-neel'
    | 'ccw-bloch'
    | 'cw-bloch'
    | 'hybrid-chiral'
    | 'uniform-or-na';

export interface OvfTopologyDiagnostics {
    readonly Q_bottom: number | null;
    readonly Q_top: number | null;
    readonly Q_zAverage: number | null;
    /** Circular-mean domain-wall helicity angle `gamma_h` [deg] in `(-180, +180]` on the inspected slice. */
    readonly helicityDeg: number | null;
    readonly helicityClass: HelicityClassId;
}

/**
 * Evaluates layer-resolved Berg-Luscher `Q_BL` (`bottom`, `top`, `<Q(z)>_z`) and
 * circular-mean domain-wall helicity `gamma_h` [deg] on the active 2D slice.
 */
export function computeOvfTopologyDiagnostics(
    frame: ParsedOvfFrame,
    activeSlice: SpinTextureSampledGrid,
    options?: {
        readonly periodic?: boolean;
    },
): OvfTopologyDiagnostics {
    const h = frame.header;
    if (h.valuedim !== 3 || h.Nx < 2 || h.Ny < 2) {
        return Object.freeze({
            Q_bottom: null,
            Q_top: null,
            Q_zAverage: null,
            helicityDeg: null,
            helicityClass: 'uniform-or-na',
        });
    }

    const qBottom = computeOvfLayerBergLuscherQ(frame, 0, options);
    const qTop = h.Nz === 1 ? qBottom : computeOvfLayerBergLuscherQ(frame, h.Nz - 1, options);

    let qAvg: number | null = qBottom;
    if (h.Nz > 1) {
        // Average across up to 8 evenly sampled Z layers to stay instantaneous on thick 3D stacks
        const zStep = Math.max(1, Math.floor(h.Nz / 8));
        let sumQ = 0;
        let cntQ = 0;
        for (let iz = 0; iz < h.Nz; iz += zStep) {
            const qz =
                iz === 0
                    ? qBottom
                    : iz === h.Nz - 1
                      ? qTop
                      : computeOvfLayerBergLuscherQ(frame, iz, options);
            if (qz !== null) {
                sumQ += qz;
                cntQ++;
            }
        }
        qAvg = cntQ > 0 ? normalizeZero(sumQ / cntQ) : null;
    }

    // Estimate domain-wall circular-mean helicity gamma_h [deg] around minority-mz core centroid
    const { Nx, Ny, dx, dy, flatSpins } = activeSlice;
    let sumBgMz = 0;
    let edgeCnt = 0;
    for (let ix = 0; ix < Nx; ix++) {
        for (const iy of [0, Ny - 1]) {
            const mz = flatSpins[3 * (ix * Ny + iy) + 2] ?? 0;
            sumBgMz += mz;
            edgeCnt++;
        }
    }
    const bgSign = edgeCnt > 0 && sumBgMz < 0 ? -1 : 1;

    let coreWeightSum = 0;
    let cx = 0;
    let cy = 0;
    for (let ix = 0; ix < Nx; ix++) {
        const x = (ix + 0.5) * dx;
        for (let iy = 0; iy < Ny; iy++) {
            const y = (iy + 0.5) * dy;
            const off = 3 * (ix * Ny + iy);
            const mz = flatSpins[off + 2] ?? 0;
            const norm = Math.hypot(flatSpins[off] ?? 0, flatSpins[off + 1] ?? 0, mz);
            if (norm < 0.5) continue;
            const w = Math.max(0, -bgSign * mz);
            if (w > 0.35) {
                coreWeightSum += w;
                cx += w * x;
                cy += w * y;
            }
        }
    }

    if (coreWeightSum <= 0) {
        cx = 0.5 * Nx * dx;
        cy = 0.5 * Ny * dy;
    } else {
        cx /= coreWeightSum;
        cy /= coreWeightSum;
    }

    let sumCos = 0;
    let sumSin = 0;
    let wallSamples = 0;
    for (let ix = 0; ix < Nx; ix++) {
        const rx = (ix + 0.5) * dx - cx;
        for (let iy = 0; iy < Ny; iy++) {
            const ry = (iy + 0.5) * dy - cy;
            const r = Math.hypot(rx, ry);
            if (r < 0.5 * Math.min(dx, dy)) continue;
            const off = 3 * (ix * Ny + iy);
            const mx = flatSpins[off] ?? 0;
            const my = flatSpins[off + 1] ?? 0;
            const mz = flatSpins[off + 2] ?? 0;
            const ip = Math.hypot(mx, my);
            if (Math.abs(mz) <= 0.45 && ip >= 0.5) {
                const phiPos = Math.atan2(ry, rx);
                const phiSpin = Math.atan2(my, mx);
                const gamma = phiSpin - phiPos;
                sumCos += ip * Math.cos(gamma);
                sumSin += ip * Math.sin(gamma);
                wallSamples++;
            }
        }
    }

    if (wallSamples < 4 || Math.hypot(sumCos, sumSin) < 1e-6) {
        return Object.freeze({
            Q_bottom: qBottom,
            Q_top: qTop,
            Q_zAverage: qAvg,
            helicityDeg: null,
            helicityClass: 'uniform-or-na',
        });
    }

    const helDeg = normalizeZero((Math.atan2(sumSin, sumCos) * 180) / Math.PI);
    const absDeg = Math.abs(helDeg);
    let helicityClass: HelicityClassId;
    if (absDeg <= 22) {
        helicityClass = 'outward-neel';
    } else if (absDeg >= 158) {
        helicityClass = 'inward-neel';
    } else if (Math.abs(helDeg - 90) <= 22) {
        helicityClass = 'ccw-bloch';
    } else if (Math.abs(helDeg + 90) <= 22) {
        helicityClass = 'cw-bloch';
    } else {
        helicityClass = 'hybrid-chiral';
    }

    return Object.freeze({
        Q_bottom: qBottom,
        Q_top: qTop,
        Q_zAverage: qAvg,
        helicityDeg: Number(helDeg.toFixed(1)),
        helicityClass,
    });
}

/**
 * Generates an in-memory synthetic `64 x 64 x 2` (`128 x 128 x 1.6 nm^3`) `OVF2_BINARY`
 * outward Neel skyrmion (`p = -1`, `Q_BL ≈ -1`, `gamma_h = 0 deg`) for 1-click browser demo & tests.
 */
export function generateSyntheticSkyrmionOvf2Binary(options?: {
    readonly Nx?: number;
    readonly Ny?: number;
    readonly Nz?: number;
    readonly helicityDeg?: number;
    readonly polarity?: 1 | -1;
}): Uint8Array {
    const Nx = options?.Nx ?? 64;
    const Ny = options?.Ny ?? 64;
    const Nz = options?.Nz ?? 2;
    const dx = 2.0e-9;
    const dy = 2.0e-9;
    const dz = 0.8e-9;
    const Lx = Nx * dx;
    const Ly = Ny * dy;
    const Lz = Nz * dz;
    const R0 = 0.22 * Math.min(Lx, Ly);
    const w0 = 0.08 * Math.min(Lx, Ly);
    const pol = options?.polarity ?? -1;
    const gammaRad = ((options?.helicityDeg ?? 0) * Math.PI) / 180;

    const data = new Float32Array(3 * Nx * Ny * Nz);
    for (let iz = 0; iz < Nz; iz++) {
        // Subtle dipolar surface twist +/-6 deg between bottom and top when Nz >= 2
        const zFrac = Nz > 1 ? iz / (Nz - 1) - 0.5 : 0;
        const localGamma = gammaRad + zFrac * ((10 * Math.PI) / 180);
        for (let iy = 0; iy < Ny; iy++) {
            const y = (iy + 0.5) * dy - 0.5 * Ly;
            for (let ix = 0; ix < Nx; ix++) {
                const x = (ix + 0.5) * dx - 0.5 * Lx;
                const r = Math.hypot(x, y);
                const phi = Math.atan2(y, x);
                // 360-deg compact double-soliton skyrmion radial profile
                const theta =
                    2 * Math.atan(Math.sinh(R0 / w0) / Math.sinh(Math.max(1e-12, r) / w0));
                const mz = -pol * Math.cos(theta);
                const mIp = Math.sin(theta);
                const psi = phi + localGamma;
                const off = 3 * ((iz * Ny + iy) * Nx + ix);
                data[off] = mIp * Math.cos(psi);
                data[off + 1] = mIp * Math.sin(psi);
                data[off + 2] = mz;
            }
        }
    }

    const frame: ParsedOvfFrame = {
        ok: true,
        fileName: 'demo_neel_skyrmion.ovf',
        byteLength: 0,
        header: {
            version: 2,
            representation: 'ovf2-binary4',
            endianness: 'little',
            title: 'm',
            simulationTimeSec: 1.0e-9,
            valueunit: '1',
            valuelabels: 'm_x m_y m_z',
            valuedim: 3,
            valuemultiplier: 1,
            Nx,
            Ny,
            Nz,
            dx,
            dy,
            dz,
            xmin: 0,
            ymin: 0,
            zmin: 0,
            xmax: Lx,
            ymax: Ly,
            zmax: Lz,
        },
        data,
        nonFiniteCount: 0,
    };

    return serializeOvf2Binary4(frame);
}
