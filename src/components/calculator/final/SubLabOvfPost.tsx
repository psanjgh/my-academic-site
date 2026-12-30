/**
 * Strictly Lazy-Loaded Sub-Module: Browser-Local OVF 1.0 / 2.0 Format Converter,
 * ParaView `.vtk` / `.vti` Exporter & 2D Z-Slice Dual-Colormap Inspector
 * (`src/components/calculator/final/SubLabOvfPost.tsx`).
 *
 * - 100% client-side execution (zero network uploads, zero external dependencies).
 * - Adapts publication-grade `Post_Processing` (`magpost`) conventions for fast browser use:
 *   1. Gate 0 numerical integrity check (`NaN` / `Inf`) & active magnetic mask (`|m| >= 0.5`).
 *   2. Magnetization statistics (`<m_x>, <m_y>, <m_z>, <|m|>`, domain-wall cell fraction).
 *   3. Vacuum-masked discrete Berg-Lüscher topological charge `Q_BL` & circular-mean wall helicity.
 *   4. 2D Z-slice real-space visualizer with Dual Colormap Toggle (`Pure m_z Blue-Red` vs
 *      `MuMax3 B/W + IP HSL`), Lightbox zoom, and HiDPI PNG / Hybrid SVG export.
 *   5. One-click OVF conversion across `OVF2_BINARY`, `OVF1_BINARY`, `OVF2_TEXT`, `.vtk`, and `.vti`.
 * - Zero `U+2014` em-dashes, zero raw ASCII math leaks.
 */

import type { JSX } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Bi, biCopy, pickBilingual } from '../../../utils/calculator/bi.ts';
import {
    paintSpinTextureCanvas,
    type CanvasElementLike,
    type SpinColormapMode,
} from '../../../utils/calculator/canvas2d.ts';
import { downloadBlobSafe } from '../../../utils/calculator/exporters.ts';
import { loadOvfPostModule } from '../../../utils/calculator/lazyEngines.ts';
import type {
    HelicityClassId,
    OvfExportFormat,
    OvfSliceMode,
    ParsedOvfFrame,
} from '../../../utils/calculator/ovfPost.ts';
import { localeSignal } from '../../../utils/calculator/runtime.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type { BilingualCopy } from '../../../utils/calculator/types.ts';
import {
    estimateSingleFrameOvfSizes,
    formatByteCount,
} from '../../../utils/calculator/units.ts';
import {
    Canvas2DLightboxModal,
    MagnifyingGlassZoomButton,
    SpinColormapLegend,
    computeFitted2DFrame,
    download2DTextureAsHiDpiPng,
    download2DTextureAsHybridSvg,
    type Canvas2DExportOptions,
} from './ChartExportLightbox.tsx';
import {
    BTN_PRIMARY,
    BTN_SECONDARY,
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalPill,
    StandaloneInfoPopover,
} from './FinalPrimitives.tsx';
import { MathSym } from './MathTokens.tsx';
import {
    formatScalarReadout,
    type FinalDisclosureMode,
} from './finalTypes.ts';

const MAX_OVF_FILE_BYTES = 128 * 1024 * 1024;

export interface ImportedOvfPayload {
    readonly fileName: string;
    readonly buffer: ArrayBuffer | null;
    readonly oversizedBytes?: number;
    readonly readError?: boolean;
    readonly seq: number;
}

export interface SubLabOvfPostProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly importedOvf?: ImportedOvfPayload | null;
    readonly initialFrame?: ParsedOvfFrame | null;
    readonly initialSliceRendered?: boolean;
}

const SLICE_CANVAS_CSS_SIZE = 272;

const HELICITY_CLASS_LABEL: Readonly<Record<HelicityClassId, BilingualCopy>> = Object.freeze({
    'outward-neel': biCopy('Outward Néel (~0°)', '外向 Néel (~0°)'),
    'inward-neel': biCopy('Inward Néel (~180°)', '内向 Néel (~180°)'),
    'ccw-bloch': biCopy('CCW Bloch (~+90°)', '逆时针 Bloch (~+90°)'),
    'cw-bloch': biCopy('CW Bloch (~−90°)', '顺时针 Bloch (~−90°)'),
    'hybrid-chiral': biCopy('Hybrid Helicity', '混合螺旋手性'),
    'uniform-or-na': biCopy('Uniform / N/A', '均匀态 / 无闭合畴壁'),
});

const REPR_LABEL: Readonly<Record<string, string>> = Object.freeze({
    'ovf2-binary4': 'OVF 2.0 Binary 4 (<f4)',
    'ovf2-binary8': 'OVF 2.0 Binary 8 (<f8)',
    'ovf2-text': 'OVF 2.0 Text (ASCII)',
    'ovf1-binary4': 'OVF 1.0 Binary 4 (>f4)',
    'ovf1-binary8': 'OVF 1.0 Binary 8 (>f8)',
    'ovf1-text': 'OVF 1.0 Text (ASCII)',
});

function stripOvfExtension(name: string): string {
    return name.replace(/\.(ovf|omf|ohf|oef|vtk|vti|txt)$/i, '') || 'frame';
}

function uint8ToBlob(bytes: Uint8Array): Blob {
    const copy = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    return new Blob([copy], { type: 'application/octet-stream' });
}

type OvfUploadBehaviorMode = 'convert-only' | 'render-slice';

export function SubLabOvfPost(props: SubLabOvfPostProps): JSX.Element {
    const { store, disclosureMode, importedOvf } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const locale = localeSignal.value;
    const f = store.fields;

    const [ovfMod, setOvfMod] = useState<Awaited<ReturnType<typeof loadOvfPostModule>> | null>(
        null,
    );
    const [uploadMode, setUploadMode] = useState<OvfUploadBehaviorMode>('convert-only');
    const [sliceRendered, setSliceRendered] = useState(props.initialSliceRendered === true);
    const [frame, setFrame] = useState<ParsedOvfFrame | null>(props.initialFrame ?? null);
    const [parseErr, setParseErr] = useState<BilingualCopy | null>(null);
    const [busy, setBusy] = useState(false);
    const [sliceMode, setSliceMode] = useState<'bottom' | 'middle' | 'top' | 'z-average'>(
        'z-average',
    );
    const [spinColormap, setSpinColormap] = useState<SpinColormapMode>('mumax3-hsl');
    const [showQuiver, setShowQuiver] = useState(true);
    const [periodicQ, setPeriodicQ] = useState(false);
    const [lightboxOpen, setLightboxOpen] = useState(false);
    const [exportNotice, setExportNotice] = useState<string | null>(null);

    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const sliceCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const zoomBtnRef = useRef<HTMLButtonElement | null>(null);

    useEffect(() => {
        let cancelled = false;
        void loadOvfPostModule()
            .then((mod) => {
                if (!cancelled) {
                    setOvfMod(mod);
                }
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, []);

    const parseAndCommitBuffer = async (
        buffer: ArrayBuffer,
        fileName: string,
        shouldRenderSlice: boolean,
    ): Promise<void> => {
        setBusy(true);
        setParseErr(null);
        setExportNotice(null);
        try {
            const mod = ovfMod ?? (await loadOvfPostModule());
            if (!ovfMod) setOvfMod(mod);
            const res = mod.parseOvfBuffer(buffer, { fileName });
            if (!res.ok) {
                setFrame(null);
                setSliceRendered(false);
                setParseErr(biCopy(res.error, res.errorZh));
                return;
            }
            setFrame(res);
            setSliceRendered(shouldRenderSlice);
        } finally {
            setBusy(false);
        }
    };

    // Consume picked or dropped `.ovf` buffer forwarded from `CalcFinalApp`
    useEffect(() => {
        if (!importedOvf || importedOvf.seq <= 0) return;
        if (importedOvf.oversizedBytes !== undefined) {
            const mb = (importedOvf.oversizedBytes / (1024 * 1024)).toFixed(1);
            const capMb = Math.round(MAX_OVF_FILE_BYTES / (1024 * 1024));
            setFrame(null);
            setExportNotice(null);
            setParseErr(
                biCopy(
                    `OVF file (${mb} MB) exceeds the ${capMb} MB browser memory safety limit.`,
                    `OVF 文件大小（${mb} MB）超出浏览器端安全内存上限（${capMb} MB）。`,
                ),
            );
            return;
        }
        if (importedOvf.readError || importedOvf.buffer === null) {
            setFrame(null);
            setExportNotice(null);
            setParseErr(
                biCopy(
                    `Failed to read local OVF file (${importedOvf.fileName}) from disk.`,
                    `读取本地 OVF 文件（${importedOvf.fileName}）失败。`,
                ),
            );
            return;
        }
        void parseAndCommitBuffer(
            importedOvf.buffer,
            importedOvf.fileName,
            uploadMode === 'render-slice',
        );
    }, [importedOvf?.seq]);

    const handleLoadDemoSkyrmion = async (): Promise<void> => {
        setBusy(true);
        setParseErr(null);
        setExportNotice(null);
        try {
            const mod = ovfMod ?? (await loadOvfPostModule());
            if (!ovfMod) setOvfMod(mod);
            const bytes = mod.generateSyntheticSkyrmionOvf2Binary({
                Nx: 64,
                Ny: 64,
                Nz: 2,
                helicityDeg: 0,
                polarity: -1,
            });
            const copyBuf = bytes.buffer.slice(
                bytes.byteOffset,
                bytes.byteOffset + bytes.byteLength,
            ) as ArrayBuffer;
            const parsed = mod.parseOvfBuffer(copyBuf, {
                fileName: 'demo_neel_skyrmion_64x64x2.ovf',
            });
            if (parsed.ok) {
                setFrame(parsed);
                setSliceRendered(uploadMode === 'render-slice');
            }
        } finally {
            setBusy(false);
        }
    };

    const handlePickLocalFile = async (file: File | undefined): Promise<void> => {
        if (!file) return;
        if (file.size > MAX_OVF_FILE_BYTES) {
            const mb = (file.size / (1024 * 1024)).toFixed(1);
            const capMb = Math.round(MAX_OVF_FILE_BYTES / (1024 * 1024));
            setFrame(null);
            setSliceRendered(false);
            setExportNotice(null);
            setParseErr(
                biCopy(
                    `OVF file (${mb} MB) exceeds the ${capMb} MB browser memory safety limit.`,
                    `OVF 文件大小（${mb} MB）超出浏览器端安全内存上限（${capMb} MB）。`,
                ),
            );
            return;
        }
        try {
            const buf = await file.arrayBuffer();
            await parseAndCommitBuffer(buf, file.name, uploadMode === 'render-slice');
        } catch {
            setFrame(null);
            setSliceRendered(false);
            setExportNotice(null);
            setParseErr(
                biCopy(
                    `Failed to read local OVF file (${file.name}) from disk.`,
                    `读取本地 OVF 文件（${file.name}）失败。`,
                ),
            );
        }
    };

    const stats = useMemo(() => {
        if (!isAdvanced || !sliceRendered || !ovfMod || !frame) return null;
        return ovfMod.computeOvfStatistics(frame, 0.5);
    }, [isAdvanced, sliceRendered, ovfMod, frame]);

    const activeSliceGrid = useMemo(() => {
        if (!sliceRendered || !ovfMod || !frame) return null;
        const effMode: OvfSliceMode = frame.header.Nz <= 1 ? 'bottom' : sliceMode;
        return ovfMod.extractOvf2DSlice(frame, effMode, { maxRenderAxis: 256 });
    }, [sliceRendered, ovfMod, frame, sliceMode]);

    const topoDiag = useMemo(() => {
        if (!isAdvanced || !ovfMod || !frame || !activeSliceGrid) return null;
        return ovfMod.computeOvfTopologyDiagnostics(frame, activeSliceGrid, {
            periodic: periodicQ,
        });
    }, [isAdvanced, ovfMod, frame, activeSliceGrid, periodicQ]);

    const isScalarField = frame?.header.valuedim === 1;

    useEffect(() => {
        if (!activeSliceGrid || !activeSliceGrid.valid || !sliceCanvasRef.current) return;
        const fitted = computeFitted2DFrame(
            activeSliceGrid.Lx,
            activeSliceGrid.Ly,
            SLICE_CANVAS_CSS_SIZE,
        );
        paintSpinTextureCanvas(
            sliceCanvasRef.current as unknown as CanvasElementLike,
            activeSliceGrid,
            {
                cssWidth: fitted.widthPx,
                cssHeight: fitted.heightPx,
                showQuiver: !isScalarField && showQuiver,
                targetArrowsPerAxis: 16,
                colormap: spinColormap,
                treatZeroAsActive: isScalarField,
            },
        );
    }, [activeSliceGrid, showQuiver, spinColormap, isScalarField]);

    const handleConvertAndDownload = (fmt: OvfExportFormat): void => {
        if (!ovfMod || !frame) return;
        const stem = stripOvfExtension(frame.fileName);
        setParseErr(null);
        try {
            if (fmt === 'ovf2-binary4') {
                const bytes = ovfMod.serializeOvf2Binary4(frame);
                const fname = `${stem}_ovf2_bin4.ovf`;
                downloadBlobSafe({ content: uint8ToBlob(bytes), filename: fname });
                setExportNotice(`${fname} (${formatByteCount(bytes.byteLength)})`);
            } else if (fmt === 'ovf1-binary4') {
                const bytes = ovfMod.serializeOvf1Binary4(frame);
                const fname = `${stem}_ovf1_bin4.ovf`;
                downloadBlobSafe({ content: uint8ToBlob(bytes), filename: fname });
                setExportNotice(`${fname} (${formatByteCount(bytes.byteLength)})`);
            } else if (fmt === 'ovf2-text') {
                const txt = ovfMod.serializeOvf2Text(frame);
                const fname = `${stem}_ovf2_text.ovf`;
                downloadBlobSafe({
                    content: txt,
                    filename: fname,
                    mimeType: 'text/plain;charset=utf-8',
                });
                setExportNotice(`${fname} (${formatByteCount(txt.length)})`);
            } else if (fmt === 'vtk-legacy') {
                const txt = ovfMod.serializeVtkStructuredPoints(frame);
                const fname = `${stem}.vtk`;
                downloadBlobSafe({
                    content: txt,
                    filename: fname,
                    mimeType: 'text/plain;charset=utf-8',
                });
                setExportNotice(`${fname} (${formatByteCount(txt.length)})`);
            } else if (fmt === 'vti-xml') {
                const txt = ovfMod.serializeVtiImageDataXml(frame);
                const fname = `${stem}.vti`;
                downloadBlobSafe({
                    content: txt,
                    filename: fname,
                    mimeType: 'application/xml;charset=utf-8',
                });
                setExportNotice(`${fname} (${formatByteCount(txt.length)})`);
            }
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            const msgZh = /valuedim\s*=\s*3/.test(msg)
                ? 'OOMMF OVF 1.0 Binary 4 仅支持三维矢量场（valuedim = 3）。标量场请导出为 OVF2_BINARY、OVF2_TEXT、.vtk 或 .vti。'
                : /ASCII export is capped/.test(msg)
                  ? `浏览器端单文件 ASCII 文本导出上限为 ${(1_000_000).toLocaleString()} 个网格单元；超大三维网格请优先导出为二进制 OVF2_BINARY。`
                  : msg;
            setParseErr(biCopy(msg, msgZh));
        }
    };

    // Core calculator mesh single-frame OVF footprint readout
    const coreNx = f.Nx.siValue.value ?? 0;
    const coreNy = f.Ny.siValue.value ?? 0;
    const coreNz = f.Nz.siValue.value ?? 0;
    const coreOvfSizes = estimateSingleFrameOvfSizes(coreNx, coreNy, coreNz);

    const sliceExportOpts: Canvas2DExportOptions | null =
        frame && activeSliceGrid && activeSliceGrid.valid
            ? {
                  kind: 'spin-texture',
                  grid: activeSliceGrid,
                  filenameBase: `${stripOvfExtension(frame.fileName)}_slice_${sliceMode}`,
                  title: pickBilingual(
                      biCopy(
                          `OVF 2D Slice Inspector (${frame.fileName})`,
                          `OVF 二维实空间切片检视 (${frame.fileName})`,
                      ),
                      locale,
                  ),
                  subtitle: pickBilingual(
                      biCopy(
                          `Grid ${frame.header.Nx}\u00d7${frame.header.Ny}\u00d7${frame.header.Nz} | Slice: ${sliceMode} | <m_z> = ${formatScalarReadout(stats?.meanMz ?? null, 4)} | Q_BL = ${formatScalarReadout(topoDiag?.Q_zAverage ?? null, 4)}`,
                          `网格 ${frame.header.Nx}\u00d7${frame.header.Ny}\u00d7${frame.header.Nz} | 切片: ${sliceMode} | <m_z> = ${formatScalarReadout(stats?.meanMz ?? null, 4)} | Q_BL = ${formatScalarReadout(topoDiag?.Q_zAverage ?? null, 4)}`,
                      ),
                      locale,
                  ),
                  paramSummary: `${REPR_LABEL[frame.header.representation] ?? frame.header.representation} | dx=${formatScalarReadout(frame.header.dx * 1e9, 3)} nm, dy=${formatScalarReadout(frame.header.dy * 1e9, 3)} nm, dz=${formatScalarReadout(frame.header.dz * 1e9, 3)} nm`,
                  showQuiver: !isScalarField && showQuiver,
                  treatZeroAsActive: isScalarField,
                  periodic: periodicQ,
                  colormap: spinColormap,
              }
            : null;

    return (
        <section
            id="cf-subpanel-ovf-post"
            role="tabpanel"
            aria-labelledby="cf-subtab-ovf-post"
            class="border border-border rounded bg-background overflow-hidden min-w-0"
        >
            <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                <div>
                    <h2 class="cf-section-title m-0 text-foreground">
                        <Bi
                            en="Browser-Local OVF 1.0 / 2.0 Format Converter & 2D Slice Inspector"
                            zh="纯浏览器端 OVF 1.0 / 2.0 格式转换器与二维实空间切片诊断"
                        />
                    </h2>
                    <div class="cf-sublabel text-text-muted">
                        <Bi
                            en="Zero-upload client-side conversion between OVF2 Binary, OVF1 Binary, OVF2 Text, and ParaView .vtk / .vti, with dual-colormap slice inspection."
                            zh="零上传纯本地转换 OVF2 Binary、OVF1 Binary、OVF2 Text 与 ParaView .vtk / .vti，内置双色图切片检视与拓扑荷诊断。"
                        />
                    </div>
                </div>

                <div class="flex items-center gap-1.5 flex-wrap">
                    <input
                        ref={fileInputRef}
                        type="file"
                        data-ovf-file-input
                        accept=".ovf,.omf,.ohf,.oef"
                        onChange={(e) => {
                            const fObj = (e.currentTarget as HTMLInputElement).files?.[0];
                            void handlePickLocalFile(fObj);
                            (e.currentTarget as HTMLInputElement).value = '';
                        }}
                        class="hidden"
                    />
                    <button
                        type="button"
                        data-action="open-ovf-file"
                        disabled={busy}
                        onClick={() => fileInputRef.current?.click()}
                        class={BTN_PRIMARY}
                    >
                        <Bi en="Open Local .ovf" zh="打开本地 .ovf 文件" />
                    </button>
                    <button
                        type="button"
                        data-action="load-demo-ovf"
                        disabled={busy}
                        onClick={() => {
                            void handleLoadDemoSkyrmion();
                        }}
                        class={BTN_SECONDARY}
                    >
                        <Bi
                            en="Load Demo Néel Skyrmion (.ovf)"
                            zh="载入示例 Néel 斯格明子 (.ovf)"
                        />
                    </button>
                </div>
            </div>

            <div class="p-3.5 space-y-3.5 min-w-0">
                {/* Explicit Upload Behavior Selector: Default Fast Read & Convert-Only vs Read & Render 2D Slice */}
                <div
                    data-ovf-upload-mode-bar
                    class="border border-border rounded bg-surface px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs"
                >
                    <span class="font-medium text-foreground">
                        <Bi en="Local .ovf Upload Action:" zh="本地 .ovf 读取模式：" />
                    </span>
                    <div
                        role="group"
                        aria-label="OVF upload action mode"
                        class="flex items-center gap-1.5 flex-wrap"
                    >
                        <button
                            type="button"
                            data-ovf-upload-mode="convert-only"
                            aria-pressed={uploadMode === 'convert-only' ? 'true' : 'false'}
                            onClick={() => {
                                setUploadMode('convert-only');
                                setSliceRendered(false);
                            }}
                            class={uploadMode === 'convert-only' ? BTN_SMALL_PRIMARY : BTN_SMALL}
                        >
                            <Bi
                                en="Read & Convert Only (Fast Default)"
                                zh="仅读取并转换本地 .ovf（快速默认）"
                            />
                        </button>
                        <button
                            type="button"
                            data-ovf-upload-mode="render-slice"
                            aria-pressed={uploadMode === 'render-slice' ? 'true' : 'false'}
                            onClick={() => {
                                setUploadMode('render-slice');
                                if (frame) {
                                    setSliceRendered(true);
                                }
                            }}
                            class={uploadMode === 'render-slice' ? BTN_SMALL_PRIMARY : BTN_SMALL}
                        >
                            <Bi
                                en="Read & Render 2D Slice"
                                zh="读取并渲染二维切片"
                            />
                        </button>
                    </div>
                </div>

                {/* Core Calculator Mesh Single-Frame OVF Disk Footprint Estimator */}
                {coreOvfSizes.valid ? (
                    <div
                        data-core-ovf-footprint
                        class="border border-border rounded bg-surface px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs cf-tabular"
                    >
                        <span class="inline-flex items-center gap-1.5 text-text-muted">
                            <Bi
                                en="Current Core Mesh 1-Frame OVF Footprint ("
                                zh="当前主计算器网格单帧 OVF 磁盘体积预估 ("
                            />
                            <MathSym symbol="N_x" />×<MathSym symbol="N_y" />×
                            <MathSym symbol="N_z" /> = {coreOvfSizes.totalCells.toLocaleString()}
                            ):
                            <StandaloneInfoPopover
                                infoId="ovf_size"
                                symbolForAria="Single-frame OVF file size"
                            />
                        </span>
                        <span class="text-foreground flex items-center gap-2.5 flex-wrap">
                            <span>
                                <code class="cf-code">OVF2_BINARY</code>:{' '}
                                <strong>{formatByteCount(coreOvfSizes.ovf2BinaryBytes)}</strong>
                            </span>
                            {isAdvanced ? (
                                <>
                                    <span class="text-text-muted">|</span>
                                    <span>
                                        <code class="cf-code">OVF1_BINARY</code>:{' '}
                                        <strong>
                                            {formatByteCount(coreOvfSizes.ovf1BinaryBytes)}
                                        </strong>
                                    </span>
                                </>
                            ) : null}
                            <span class="text-text-muted">|</span>
                            <span>
                                <code class="cf-code">OVF2_TEXT</code>:{' '}
                                <strong>~{formatByteCount(coreOvfSizes.ovf2TextBytes)}</strong>
                            </span>
                        </span>
                    </div>
                ) : null}

                {parseErr ? (
                    <div
                        role="alert"
                        data-ovf-error
                        class="border-2 border-foreground rounded bg-surface px-3 py-2.5 text-xs text-foreground"
                    >
                        <Bi text={parseErr} />
                    </div>
                ) : null}

                {!frame ? (
                    <div
                        onDragOver={(e) => {
                            e.preventDefault();
                        }}
                        onDrop={(e) => {
                            e.preventDefault();
                            const fObj = e.dataTransfer?.files?.[0];
                            void handlePickLocalFile(fObj);
                        }}
                        class="border border-dashed border-border rounded bg-surface p-6 text-center space-y-2 text-xs text-text-muted"
                    >
                        <div class="font-medium text-foreground">
                            <Bi
                                en="Drop any MuMax3 / OOMMF .ovf (.omf) file here, click 'Open Local .ovf', or load the built-in 64×64×2 Néel skyrmion demo."
                                zh="将任意 MuMax3 / OOMMF 生成的 .ovf (.omf) 文件拖入此处、点击“打开本地 .ovf 文件”，或一键载入内置 64×64×2 Néel 斯格明子示例。"
                            />
                        </div>
                        <div>
                            <Bi
                                en="All parsing, endianness conversion, Berg-Lüscher topology integration, and VTK serialization run 100% locally in your browser."
                                zh="所有二进制字节序解析、Berg-Lüscher 离散拓扑荷积分与 VTK 序列化均 100% 在浏览器本地内存完成，绝不上传任何研究数据。"
                            />
                        </div>
                    </div>
                ) : (
                    <div class="space-y-3.5">
                        {/* Header Metadata + Gate 0 Integrity + 1-Click Format Converter Bar */}
                        <div class="border border-border rounded bg-background p-3 space-y-3 text-xs">
                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                <div class="flex items-center gap-2 flex-wrap">
                                    <strong class="cf-code text-foreground">
                                        {frame.fileName}
                                    </strong>
                                    <FinalPill tone="muted">
                                        {formatByteCount(frame.byteLength)}
                                    </FinalPill>
                                    <FinalPill tone="accent">
                                        {REPR_LABEL[frame.header.representation] ??
                                            frame.header.representation}
                                    </FinalPill>
                                    <FinalPill
                                        tone={frame.nonFiniteCount === 0 ? 'ok' : 'fail'}
                                    >
                                        {frame.nonFiniteCount === 0 ? (
                                            <Bi
                                                en="Gate 0: 0 NaN/Inf"
                                                zh="数值完整性: 0 NaN/Inf"
                                            />
                                        ) : (
                                            <Bi
                                                en={`Gate 0: ${frame.nonFiniteCount} NaN/Inf`}
                                                zh={`检出 ${frame.nonFiniteCount} 个非有限值`}
                                            />
                                        )}
                                    </FinalPill>
                                </div>
                                <span class="cf-tabular text-text-muted">
                                    {frame.header.Nx}×{frame.header.Ny}×{frame.header.Nz} {' · '}
                                    {formatScalarReadout(frame.header.dx * 1e9, 3)}×
                                    {formatScalarReadout(frame.header.dy * 1e9, 3)}×
                                    {formatScalarReadout(frame.header.dz * 1e9, 3)} nm³
                                </span>
                            </div>

                            <div class="pt-2.5 border-t border-border space-y-2">
                                <span class="font-semibold text-foreground block">
                                    <Bi
                                        en="Convert & Download OVF / ParaView Files:"
                                        zh="格式转换并下载本地文件:"
                                    />
                                </span>
                                <div class="flex items-center gap-2 flex-wrap">
                                    <span class="inline-flex items-center gap-1">
                                        <button
                                            type="button"
                                            data-ovf-export="ovf2-binary4"
                                            onClick={() =>
                                                handleConvertAndDownload('ovf2-binary4')
                                            }
                                            class={BTN_SMALL_PRIMARY}
                                        >
                                            <Bi en="Download " zh="下载 " />
                                            <code class="cf-code">OVF2_BINARY</code> (.ovf)
                                        </button>
                                        <StandaloneInfoPopover
                                            infoId="ovf_fmt_ovf2_bin"
                                            symbolForAria="OVF2_BINARY format"
                                        />
                                    </span>

                                    <span class="inline-flex items-center gap-1">
                                        <button
                                            type="button"
                                            data-ovf-export="ovf2-text"
                                            onClick={() => handleConvertAndDownload('ovf2-text')}
                                            class={BTN_SMALL}
                                        >
                                            <Bi en="Download " zh="下载 " />
                                            <code class="cf-code">OVF2_TEXT</code> (.ovf)
                                        </button>
                                        <StandaloneInfoPopover
                                            infoId="ovf_fmt_ovf2_txt"
                                            symbolForAria="OVF2_TEXT format"
                                        />
                                    </span>

                                    <span class="inline-flex items-center gap-1">
                                        <button
                                            type="button"
                                            data-ovf-export="vti-xml"
                                            onClick={() => handleConvertAndDownload('vti-xml')}
                                            class={BTN_SMALL}
                                        >
                                            <Bi
                                                en="Download ParaView XML (.vti)"
                                                zh="下载 ParaView XML (.vti)"
                                            />
                                        </button>
                                        <StandaloneInfoPopover
                                            infoId="ovf_fmt_vti"
                                            symbolForAria="ParaView XML .vti format"
                                        />
                                    </span>

                                    {isAdvanced ? (
                                        <>
                                            <span class="inline-flex items-center gap-1">
                                                <button
                                                    type="button"
                                                    data-ovf-export="ovf1-binary4"
                                                    disabled={isScalarField}
                                                    title={
                                                        isScalarField
                                                            ? pickBilingual(
                                                                  biCopy(
                                                                      'OOMMF OVF 1.0 supports 3-vector fields only (valuedim = 3)',
                                                                      'OOMMF OVF 1.0 仅支持三维矢量场 (valuedim = 3)',
                                                                  ),
                                                                  locale,
                                                              )
                                                            : undefined
                                                    }
                                                    onClick={() =>
                                                        handleConvertAndDownload('ovf1-binary4')
                                                    }
                                                    class={BTN_SMALL}
                                                >
                                                    <Bi en="Download " zh="下载 " />
                                                    <code class="cf-code">OVF1_BINARY</code> (.ovf)
                                                </button>
                                                <StandaloneInfoPopover
                                                    infoId="ovf_fmt_ovf1_bin"
                                                    symbolForAria="OVF1_BINARY format"
                                                />
                                            </span>

                                            <span class="inline-flex items-center gap-1">
                                                <button
                                                    type="button"
                                                    data-ovf-export="vtk-legacy"
                                                    onClick={() =>
                                                        handleConvertAndDownload('vtk-legacy')
                                                    }
                                                    class={BTN_SMALL}
                                                >
                                                    <Bi
                                                        en="Download Legacy VTK (.vtk)"
                                                        zh="下载传统 VTK (.vtk)"
                                                    />
                                                </button>
                                                <StandaloneInfoPopover
                                                    infoId="ovf_fmt_vtk"
                                                    symbolForAria="ParaView legacy .vtk format"
                                                />
                                            </span>
                                        </>
                                    ) : (
                                        <span class="cf-sublabel text-[11px] text-text-muted">
                                            <Bi
                                                en="(Legacy OVF1_BINARY & .vtk in Advanced Mode)"
                                                zh="（切换至“高级模式”可展开旧版 OVF1_BINARY 与传统 .vtk 导出）"
                                            />
                                        </span>
                                    )}
                                </div>
                            </div>
                            {exportNotice ? (
                                <div
                                    role="status"
                                    data-ovf-export-status
                                    class="cf-code text-[11px] text-accent"
                                >
                                    {'\u2713'} {exportNotice}
                                </div>
                            ) : null}
                        </div>

                        {/* On-Demand 2D Z-Slice Visualizer (Basic: full-width plotting room; Advanced: adds Active-Mask & Topology stats) */}
                        {!sliceRendered ? (
                            <div
                                data-ovf-slice-deferred
                                class="border border-dashed border-border rounded bg-surface px-4 py-3.5 flex items-center justify-between gap-3 flex-wrap text-xs"
                            >
                                <span class="text-text-muted">
                                    <Bi
                                        en="Fast read/convert-only mode active (2D slice canvas skipped on upload to keep large OVF conversions instantaneous)."
                                        zh="当前处于快速仅读取与格式转换模式（未在读取时自动绘制二维切片，确保大体积 OVF 瞬时就绪）。"
                                    />
                                </span>
                                <button
                                    type="button"
                                    data-action="render-ovf-slice-now"
                                    onClick={() => setSliceRendered(true)}
                                    class={BTN_SMALL_PRIMARY}
                                >
                                    <Bi
                                        en="Render 2D Slice Now"
                                        zh="立即渲染二维实空间切片"
                                    />
                                </button>
                            </div>
                        ) : (
                            <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                                <figure
                                    data-canvas-card="ovf-slice"
                                    class={`m-0 ${
                                        isAdvanced ? 'lg:col-span-7' : 'lg:col-span-12'
                                    } border border-border rounded bg-background p-3 space-y-2.5 min-w-0`}
                                >
                                    <div class="flex items-center justify-between gap-2 flex-wrap">
                                        <figcaption class="text-xs font-semibold text-foreground">
                                            <Bi
                                                en="2D OVF Z-Slice Spin Inspector"
                                                zh="OVF 二维实空间切片检视"
                                            />
                                        </figcaption>
                                        <div class="flex items-center gap-1.5 flex-wrap">
                                            <label class="inline-flex items-center gap-1 text-xs cursor-pointer mr-1">
                                                <input
                                                    type="checkbox"
                                                    checked={showQuiver}
                                                    onChange={(e) =>
                                                        setShowQuiver(e.currentTarget.checked)
                                                    }
                                                    class="accent-accent"
                                                />
                                                <Bi en="Arrows" zh="矢量箭头" />
                                            </label>
                                            <button
                                                type="button"
                                                data-canvas-png="ovf-slice"
                                                onClick={() => {
                                                    if (sliceExportOpts) {
                                                        void download2DTextureAsHiDpiPng(
                                                            sliceExportOpts,
                                                        );
                                                    }
                                                }}
                                                class={BTN_SMALL}
                                            >
                                                <Bi en="Download PNG" zh="下载 PNG" />
                                            </button>
                                            <button
                                                type="button"
                                                data-canvas-svg="ovf-slice"
                                                onClick={() => {
                                                    if (sliceExportOpts) {
                                                        download2DTextureAsHybridSvg(
                                                            sliceExportOpts,
                                                        );
                                                    }
                                                }}
                                                class={BTN_SMALL}
                                            >
                                                <Bi en="Download SVG" zh="下载 SVG" />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Dual Spin Colormap Toggle (MuMax3 HSL default) + Z-Slice Layer Selector */}
                                    <div class="px-2.5 py-1.5 border border-border rounded bg-surface flex items-center justify-between gap-2 flex-wrap text-xs">
                                        <div class="flex items-center gap-1.5 flex-wrap">
                                            <span class="text-text-muted">
                                                <Bi en="Colormap:" zh="配色方案:" />
                                            </span>
                                            <div
                                                role="group"
                                                aria-label="OVF slice colormap"
                                                class="inline-flex items-stretch h-7 border border-border rounded overflow-hidden bg-background"
                                            >
                                                <button
                                                    type="button"
                                                    data-ovf-colormap="mumax3-hsl"
                                                    aria-pressed={
                                                        spinColormap === 'mumax3-hsl'
                                                            ? 'true'
                                                            : 'false'
                                                    }
                                                    onClick={() => setSpinColormap('mumax3-hsl')}
                                                    class={`cf-seg-btn px-2 text-xs cursor-pointer ${
                                                        spinColormap === 'mumax3-hsl'
                                                            ? 'bg-accent text-background font-semibold'
                                                            : 'bg-background text-foreground hover:text-accent'
                                                    }`}
                                                >
                                                    <Bi
                                                        en="MuMax3 B/W + IP HSL"
                                                        zh="MuMax3 黑白 + 面内 HSL"
                                                    />
                                                </button>
                                                <button
                                                    type="button"
                                                    data-ovf-colormap="mz-burd"
                                                    aria-pressed={
                                                        spinColormap === 'mz-burd'
                                                            ? 'true'
                                                            : 'false'
                                                    }
                                                    onClick={() => setSpinColormap('mz-burd')}
                                                    class={`cf-seg-btn px-2 text-xs border-l border-border cursor-pointer ${
                                                        spinColormap === 'mz-burd'
                                                            ? 'bg-accent text-background font-semibold'
                                                            : 'bg-background text-foreground hover:text-accent'
                                                    }`}
                                                >
                                                    <Bi en="Pure " zh="纯 " />
                                                    <MathSym symbol="m_z" />
                                                    <Bi en=" Blue-Red" zh=" 蓝红" />
                                                </button>
                                            </div>
                                        </div>

                                        {frame.header.Nz > 1 ? (
                                            <div
                                                role="group"
                                                aria-label="Z slice plane"
                                                class="inline-flex items-stretch h-7 border border-border rounded overflow-hidden bg-background"
                                            >
                                                {(
                                                    [
                                                        {
                                                            id: 'z-average',
                                                            en: 'Thickness Avg',
                                                            zh: '厚度均值',
                                                        },
                                                        {
                                                            id: 'bottom',
                                                            en: 'Bottom',
                                                            zh: '底层',
                                                        },
                                                        {
                                                            id: 'middle',
                                                            en: 'Mid',
                                                            zh: '中层',
                                                        },
                                                        {
                                                            id: 'top',
                                                            en: 'Top',
                                                            zh: '顶层',
                                                        },
                                                    ] as const
                                                ).map((sl, idx) => (
                                                    <button
                                                        key={sl.id}
                                                        type="button"
                                                        data-ovf-slice={sl.id}
                                                        aria-pressed={
                                                            sliceMode === sl.id ? 'true' : 'false'
                                                        }
                                                        onClick={() => setSliceMode(sl.id)}
                                                        class={`cf-seg-btn px-2 text-xs cursor-pointer ${
                                                            idx > 0 ? 'border-l border-border' : ''
                                                        } ${
                                                            sliceMode === sl.id
                                                                ? 'bg-accent text-background font-semibold'
                                                                : 'bg-background text-foreground hover:text-accent'
                                                        }`}
                                                    >
                                                        <Bi en={sl.en} zh={sl.zh} />
                                                    </button>
                                                ))}
                                            </div>
                                        ) : null}
                                    </div>

                                    <div class="relative flex justify-center min-w-0">
                                        {sliceExportOpts ? (
                                            <MagnifyingGlassZoomButton
                                                buttonRef={zoomBtnRef}
                                                dataZoomId="ovf-slice"
                                                dataAttrName="data-canvas-zoom"
                                                titleText={sliceExportOpts.title}
                                                onClick={() => setLightboxOpen(true)}
                                            />
                                        ) : null}
                                        <canvas
                                            ref={sliceCanvasRef}
                                            data-canvas="ovf-slice"
                                            onClick={() => setLightboxOpen(true)}
                                            class="border border-border rounded cursor-zoom-in block max-w-full"
                                        />
                                    </div>

                                    <SpinColormapLegend colormap={spinColormap} />
                                </figure>

                                {/* Advanced Only: Active-Cell Magnetization Stats & Berg-Lüscher Topology Summary */}
                                {isAdvanced ? (
                                    <div class="lg:col-span-5 space-y-3 min-w-0 text-xs cf-tabular">
                                        {stats ? (
                                            <div class="border border-border rounded bg-background overflow-hidden">
                                                <div class="px-3 py-2 bg-surface border-b border-border font-semibold text-foreground">
                                                    <Bi
                                                        en="Active-Mask Magnetization Statistics (|m| ≥ 0.5)"
                                                        zh="有效磁性区域统计 (|m| ≥ 0.5)"
                                                    />
                                                </div>
                                                <div class="divide-y divide-border">
                                                    <div class="px-3 py-2 flex items-center justify-between gap-2">
                                                        <span class="text-text-muted">
                                                            <Bi
                                                                en="Active Magnetic Cells"
                                                                zh="非真空磁性网格占比"
                                                            />
                                                        </span>
                                                        <strong>
                                                            {stats.activeCells.toLocaleString()} /{' '}
                                                            {stats.totalCells.toLocaleString()} (
                                                            {formatScalarReadout(
                                                                stats.activeFraction * 100,
                                                                4,
                                                            )}
                                                            %)
                                                        </strong>
                                                    </div>
                                                    <div class="px-3 py-2 flex items-center justify-between gap-2">
                                                        <span class="text-text-muted">
                                                            ⟨<MathSym symbol="m_x" />⟩, ⟨
                                                            <MathSym symbol="m_y" />⟩, ⟨
                                                            <MathSym symbol="m_z" />⟩
                                                        </span>
                                                        <strong>
                                                            ({formatScalarReadout(stats.meanMx, 3)},{' '}
                                                            {formatScalarReadout(stats.meanMy, 3)},{' '}
                                                            {formatScalarReadout(stats.meanMz, 3)})
                                                        </strong>
                                                    </div>
                                                    <div class="px-3 py-2 flex items-center justify-between gap-2">
                                                        <span class="text-text-muted">
                                                            <Bi
                                                                en="Min / Max "
                                                                zh="面外分量极值 "
                                                            />
                                                            <MathSym symbol="m_z" />
                                                        </span>
                                                        <strong>
                                                            [{formatScalarReadout(stats.minMz, 3)},{' '}
                                                            {formatScalarReadout(stats.maxMz, 3)}]
                                                        </strong>
                                                    </div>
                                                    <div class="px-3 py-2 flex items-center justify-between gap-2">
                                                        <span class="text-text-muted">
                                                            <Bi
                                                                en="In-Wall Fraction (|"
                                                                zh="畴壁过渡区占比 (|"
                                                            />
                                                            <MathSym symbol="m_z" />| ≤ 0.5)
                                                        </span>
                                                        <strong>
                                                            {formatScalarReadout(
                                                                stats.wallFraction * 100,
                                                                3,
                                                            )}
                                                            %
                                                        </strong>
                                                    </div>
                                                </div>
                                            </div>
                                        ) : null}

                                        {topoDiag && frame.header.valuedim === 3 ? (
                                            <div class="border border-border rounded bg-background overflow-hidden">
                                                <div class="px-3 py-2 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                                                    <span class="font-semibold text-foreground inline-flex items-center gap-1">
                                                        <Bi
                                                            en="Topology & Wall Helicity"
                                                            zh="离散拓扑荷与畴壁螺旋角"
                                                        />
                                                        <StandaloneInfoPopover
                                                            infoId="Q_BL"
                                                            symbolForAria="Q_BL"
                                                        />
                                                    </span>
                                                    <label class="inline-flex items-center gap-1 text-[11px] font-normal cursor-pointer">
                                                        <input
                                                            type="checkbox"
                                                            checked={periodicQ}
                                                            onChange={(e) =>
                                                                setPeriodicQ(
                                                                    e.currentTarget.checked,
                                                                )
                                                            }
                                                            class="accent-accent"
                                                        />
                                                        <Bi en="Periodic BC" zh="周期边界" />
                                                    </label>
                                                </div>
                                                <div class="divide-y divide-border">
                                                    <div class="px-3 py-2 flex items-center justify-between gap-2">
                                                        <span class="text-text-muted">
                                                            <Bi
                                                                en="Thickness-Avg "
                                                                zh="厚度平均 "
                                                            />
                                                            <MathSym symbol="Q_BL" />
                                                        </span>
                                                        <strong>
                                                            {formatScalarReadout(
                                                                topoDiag.Q_zAverage,
                                                                4,
                                                            )}
                                                        </strong>
                                                    </div>
                                                    {frame.header.Nz > 1 ? (
                                                        <div class="px-3 py-2 flex items-center justify-between gap-2">
                                                            <span class="text-text-muted">
                                                                <Bi
                                                                    en="Bottom / Top Layer "
                                                                    zh="底层 / 顶层 "
                                                                />
                                                                <MathSym symbol="Q_BL" />
                                                            </span>
                                                            <strong>
                                                                {formatScalarReadout(
                                                                    topoDiag.Q_bottom,
                                                                    4,
                                                                )}{' '}
                                                                /{' '}
                                                                {formatScalarReadout(
                                                                    topoDiag.Q_top,
                                                                    4,
                                                                )}
                                                            </strong>
                                                        </div>
                                                    ) : null}
                                                    <div class="px-3 py-2 flex items-center justify-between gap-2">
                                                        <span class="text-text-muted">
                                                            <Bi
                                                                en="Wall Helicity "
                                                                zh="畴壁平均螺旋角 "
                                                            />
                                                            <MathSym symbol="helicity_deg" />
                                                        </span>
                                                        <strong>
                                                            {topoDiag.helicityDeg !== null
                                                                ? `${formatScalarReadout(topoDiag.helicityDeg, 3)}°`
                                                                : '--'}
                                                        </strong>
                                                    </div>
                                                    <div class="px-3 py-2 flex items-center justify-between gap-2">
                                                        <span class="text-text-muted">
                                                            <Bi
                                                                en="Texture Class"
                                                                zh="手性织构判别"
                                                            />
                                                        </span>
                                                        <FinalPill tone="accent">
                                                            <Bi
                                                                text={
                                                                    HELICITY_CLASS_LABEL[
                                                                        topoDiag.helicityClass
                                                                    ]
                                                                }
                                                            />
                                                        </FinalPill>
                                                    </div>
                                                </div>
                                            </div>
                                        ) : null}
                                    </div>
                                ) : null}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {lightboxOpen && sliceExportOpts ? (
                <Canvas2DLightboxModal
                    open
                    onClose={() => {
                        setLightboxOpen(false);
                        zoomBtnRef.current?.focus({ preventScroll: true });
                    }}
                    exportOpts={sliceExportOpts}
                />
            ) : null}
        </section>
    );
}
