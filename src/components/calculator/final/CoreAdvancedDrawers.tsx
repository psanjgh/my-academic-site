/**
 * Lazy-Loaded Advanced Mode Drawers for Core Simulation Design (`CoreAdvancedDrawers.tsx`).
 *
 * Keeps all 4 Advanced-only drawers (`adv-physics`, `adv-ab-compare`,
 * `adv-full-quantities`, `adv-mesh-advisor`) out of the Basic Mode synchronous
 * initial JS closure while preserving exact 2-column visual balance when toggled.
 */

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Bi, biCopy } from '../../../utils/calculator/bi.ts';
import { runGuidedMeshAdvisorAsync } from '../../../utils/calculator/lazyEngines.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type { BilingualCopy } from '../../../utils/calculator/types.ts';
import {
    estimateSingleFrameOvfSizes,
    formatSiScientificNumber,
} from '../../../utils/calculator/units.ts';
import type { SnapshotSlotId } from '../../../utils/calculator/snapshots.ts';
import { resolveGammaLL } from '../../../utils/micromag/constants.ts';
import type { GuidedMeshAdvisorResult } from '../../../utils/micromag/diagnostics.ts';
import type { GammaMode } from '../../../utils/micromag/types.ts';
import { ChemUnit, MathSym } from './MathTokens.tsx';
import {
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    CollapsibleDrawer,
    FinalInputRow,
    FinalPill,
    FinalReadoutRow,
    StandaloneInfoPopover,
} from './FinalPrimitives.tsx';
import {
    formatScalarReadout,
    gradeToBadgeTone,
    localizeResolutionGrade,
    type AnyLabSubTabId,
    type FinalTabId,
    type ParamConverterFocusTarget,
} from './finalTypes.ts';
import { finalAsyncViews } from './asyncViewLoader.ts';

export interface CoreAdvancedDrawersProps {
    readonly side: 'left' | 'right';
    readonly store: CalculatorStore;
    readonly effectiveDmiChannel: 'interfacial' | 'bulk';
    readonly onSelectDmiChannel: (channel: 'interfacial' | 'bulk') => void;
    readonly showDelta: boolean;
    readonly onSelectTab: (tab: FinalTabId, subTab?: AnyLabSubTabId) => void;
    readonly onOpenConverter?: (target: ParamConverterFocusTarget) => void;
    readonly forceOpenPhysicsSeq?: number;
}

export function CoreAdvancedDrawers(props: CoreAdvancedDrawersProps): JSX.Element {
    const {
        side,
        store,
        effectiveDmiChannel,
        onSelectDmiChannel,
        showDelta,
        onSelectTab,
        forceOpenPhysicsSeq = 0,
    } = props;

    const [openAdvPhysics, setOpenAdvPhysics] = useState(true);
    const [previewSlot, setPreviewSlot] = useState<SnapshotSlotId | null>(null);
    const [openFullQuantities, setOpenFullQuantities] = useState(true);
    const [openMeshAdvisor, setOpenMeshAdvisor] = useState(false);
    const [advisorRes, setAdvisorRes] = useState<GuidedMeshAdvisorResult | null>(null);
    const [advisorBusy, setAdvisorBusy] = useState(false);

    useEffect(() => {
        if (forceOpenPhysicsSeq > 0) {
            setOpenAdvPhysics(true);
        }
    }, [forceOpenPhysicsSeq]);

    const statics = store.coreStatics.value;
    const mh = store.meshHealth.value;
    const ovfSizes = estimateSingleFrameOvfSizes(
        store.fields.Nx.siValue.value,
        store.fields.Ny.siValue.value,
        store.fields.Nz.siValue.value,
    );
    const dmiConv = store.dmiSignConvention.value;
    const demagOverride = store.demagOverrideMode.value;
    const gammaMode = store.gammaMode.value;
    const gFactorVal = store.fields.g_factor.siValue.value;
    const activeGammaRes = resolveGammaLL(
        gammaMode === 'g-factor'
            ? gFactorVal !== null && gFactorVal > 0
                ? { mode: 'g-factor', g: gFactorVal }
                : store.confirmedFallbackGamma.value !== null
                  ? { mode: store.confirmedFallbackGamma.value }
                  : { mode: 'g-factor', g: NaN }
            : { mode: gammaMode },
    );
    const activeGammaText =
        activeGammaRes.status === 'ok' && activeGammaRes.value !== null
            ? formatSiScientificNumber(activeGammaRes.value, 5)
            : null;
    const enableBext = store.enableStaticBext.value;
    const bVec = store.resolvedBextVector.value;
    const activeSlot = store.snapshots.activeComparisonSlot.value;
    const snapA = store.snapshots.slotA.value;
    const snapB = store.snapshots.slotB.value;
    const previewSnap = previewSlot === 'A' ? snapA : previewSlot === 'B' ? snapB : null;

    const handleRunMeshAdvisor = async (): Promise<void> => {
        const nx = store.fields.Nx.siValue.value;
        const ny = store.fields.Ny.siValue.value;
        const nz = store.fields.Nz.siValue.value;
        const dx = store.fields.dx.siValue.value;
        const dy = store.fields.dy.siValue.value;
        const dz = store.fields.dz.siValue.value;
        if (
            !statics ||
            !statics.valid ||
            nx === null ||
            ny === null ||
            nz === null ||
            dx === null ||
            dy === null ||
            dz === null
        ) {
            return;
        }
        setAdvisorBusy(true);
        try {
            const res = await runGuidedMeshAdvisorAsync({
                Nx: nx,
                Ny: ny,
                Nz: nz,
                dx,
                dy,
                dz,
                PBC_x: store.fields.PBC_x.siValue.value ?? 0,
                PBC_y: store.fields.PBC_y.siValue.value ?? 0,
                PBC_z: store.fields.PBC_z.siValue.value ?? 0,
                statics,
                ...(mh ? { baselineMesh: mh.raw } : {}),
            });
            setAdvisorRes(res);
        } finally {
            setAdvisorBusy(false);
        }
    };

    if (side === 'left') {
        return (
            <>
                {/* ADVANCED LEFT DRAWER 1: Extended Physics & Conventions */}
                <CollapsibleDrawer
                    id="adv-physics"
                    title={biCopy(
                        'Advanced Physics & Sign Conventions',
                        '高级物理参数与符号约定',
                    )}
                    badge={
                        <FinalPill tone="muted">
                            <Bi en="Demag, " zh="退磁覆盖, " />
                            <MathSym symbol="gamma_LL" />, <MathSym symbol="theta_B" />/
                            <MathSym symbol="phi_B" />
                        </FinalPill>
                    }
                    open={openAdvPhysics}
                    onToggle={() => setOpenAdvPhysics(!openAdvPhysics)}
                >
                    <div class="divide-y divide-border">
                        {/* Analytical Demagnetization Override (Auto from PBC vs Manual Thin-Film / 3D Prism) */}
                        <div class="px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs bg-background">
                            <span class="cf-label text-text-muted">
                                <Bi
                                    en="Analytical Demag Override:"
                                    zh="解析退磁模型覆盖:"
                                />
                            </span>
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <div
                                    role="group"
                                    aria-label="Analytical demagnetization override"
                                    class="inline-flex items-stretch h-7 border border-border rounded overflow-hidden bg-background"
                                >
                                    <button
                                        type="button"
                                        data-demag-override="auto"
                                        aria-pressed={demagOverride === 'auto' ? 'true' : 'false'}
                                        onClick={() => store.setDemagOverrideMode('auto')}
                                        class={`cf-seg-btn px-2 text-xs cursor-pointer ${
                                            demagOverride === 'auto'
                                                ? 'bg-accent text-background'
                                                : 'bg-background text-foreground hover:text-accent'
                                        }`}
                                    >
                                        <Bi en="Auto (from PBC)" zh="自动 (随 PBC)" />
                                    </button>
                                    <button
                                        type="button"
                                        data-demag-override="thin-film"
                                        aria-pressed={
                                            demagOverride === 'thin-film' ? 'true' : 'false'
                                        }
                                        onClick={() => store.setDemagOverrideMode('thin-film')}
                                        class={`cf-seg-btn px-2 text-xs border-l border-border cursor-pointer ${
                                            demagOverride === 'thin-film'
                                                ? 'bg-accent text-background'
                                                : 'bg-background text-foreground hover:text-accent'
                                        }`}
                                    >
                                        <Bi en="Thin Film" zh="无限大薄膜" />
                                    </button>
                                    <button
                                        type="button"
                                        data-demag-override="aharoni-prism"
                                        aria-pressed={
                                            demagOverride === 'aharoni-prism' ? 'true' : 'false'
                                        }
                                        onClick={() => store.setDemagOverrideMode('aharoni-prism')}
                                        class={`cf-seg-btn px-2 text-xs border-l border-border cursor-pointer ${
                                            demagOverride === 'aharoni-prism'
                                                ? 'bg-accent text-background'
                                                : 'bg-background text-foreground hover:text-accent'
                                        }`}
                                    >
                                        <Bi en="3D Prism" zh="三维棱柱" />
                                    </button>
                                </div>
                                <StandaloneInfoPopover
                                    infoId="in_demag_mode"
                                    symbolForAria="Analytical demagnetization override"
                                />
                            </div>
                        </div>

                        {/* Interfacial DMI Sign Convention */}
                        <div class="px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs bg-background">
                            <span class="cf-label text-text-muted inline-flex items-center gap-1.5">
                                <Bi
                                    en="Interfacial DMI Sign Convention:"
                                    zh="界面 DMI 符号约定:"
                                />
                            </span>
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <div
                                    role="group"
                                    aria-label="DMI sign convention"
                                    class="inline-flex items-stretch h-7 border border-border rounded overflow-hidden bg-background"
                                >
                                    <button
                                        type="button"
                                        data-dmi-conv="mumax3-lifshitz"
                                        aria-pressed={
                                            dmiConv === 'mumax3-lifshitz' ? 'true' : 'false'
                                        }
                                        onClick={() =>
                                            store.setDmiSignConvention('mumax3-lifshitz')
                                        }
                                        class={`cf-seg-btn px-2.5 text-xs cursor-pointer ${
                                            dmiConv === 'mumax3-lifshitz'
                                                ? 'bg-accent text-background'
                                                : 'bg-background text-foreground hover:text-accent'
                                        }`}
                                    >
                                        <Bi en="MuMax3 Lifshitz" zh="MuMax3 Lifshitz" />
                                    </button>
                                    <button
                                        type="button"
                                        data-dmi-conv="bls-cycloid"
                                        aria-pressed={dmiConv === 'bls-cycloid' ? 'true' : 'false'}
                                        onClick={() => store.setDmiSignConvention('bls-cycloid')}
                                        class={`cf-seg-btn px-2.5 text-xs border-l border-border cursor-pointer ${
                                            dmiConv === 'bls-cycloid'
                                                ? 'bg-accent text-background'
                                                : 'bg-background text-foreground hover:text-accent'
                                        }`}
                                    >
                                        <Bi en="BLS Cycloid" zh="BLS 摆线约定" />
                                    </button>
                                </div>
                                <StandaloneInfoPopover
                                    infoId="in_dmi_convention"
                                    symbolForAria="DMI sign convention"
                                />
                            </div>
                        </div>

                        {/* Mutually Exclusive Active DMI Symmetry Switch (Interfacial vs Bulk, auto-zeroes inactive channel) */}
                        <div class="px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs bg-background">
                            <span class="cf-label text-text-muted">
                                <Bi en="Active DMI Symmetry (Exclusive):" zh="有效 DMI 对称性 (互斥单通道):" />
                            </span>
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <div class="inline-flex items-stretch h-7 border border-border rounded overflow-hidden">
                                    <button
                                        type="button"
                                        data-dmi-channel="interfacial"
                                        aria-pressed={
                                            effectiveDmiChannel === 'interfacial' ? 'true' : 'false'
                                        }
                                        onClick={() => onSelectDmiChannel('interfacial')}
                                        class={`cf-seg-btn px-2.5 text-xs cursor-pointer ${
                                            effectiveDmiChannel === 'interfacial'
                                                ? 'bg-accent text-background'
                                                : 'bg-background text-foreground'
                                        }`}
                                    >
                                        <Bi en="Interfacial (" zh="界面 Néel (" />
                                        <MathSym symbol="D_ind" />)
                                    </button>
                                    <button
                                        type="button"
                                        data-dmi-channel="bulk"
                                        aria-pressed={
                                            effectiveDmiChannel === 'bulk' ? 'true' : 'false'
                                        }
                                        onClick={() => onSelectDmiChannel('bulk')}
                                        class={`cf-seg-btn px-2.5 text-xs border-l border-border cursor-pointer ${
                                            effectiveDmiChannel === 'bulk'
                                                ? 'bg-accent text-background'
                                                : 'bg-background text-foreground'
                                        }`}
                                    >
                                        <Bi en="Bulk (" zh="体相 Bloch (" />
                                        <MathSym symbol="D_bulk" />)
                                    </button>
                                </div>
                                <StandaloneInfoPopover
                                    infoId="in_dmi_symmetry"
                                    symbolForAria="Active DMI symmetry"
                                />
                            </div>
                        </div>

                        {/* Gyromagnetic ratio standard */}
                        <div class="px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs bg-background">
                            <span class="cf-label text-text-muted inline-flex items-center gap-1.5 flex-wrap">
                                <span>
                                    <Bi en="Gyromagnetic Ratio " zh="旋磁比标准 " />(
                                    <MathSym symbol="gamma_LL" />
                                    ):
                                </span>
                                {activeGammaText !== null ? (
                                    <span
                                        data-active-gamma-ll={activeGammaText}
                                        class="cf-code text-[11px] text-foreground font-medium"
                                    >
                                        {activeGammaText} rad/(s{'\u00b7'}T)
                                    </span>
                                ) : null}
                            </span>
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <div
                                    role="group"
                                    aria-label="Gyromagnetic ratio standard"
                                    class="inline-flex items-stretch h-7 border border-border rounded overflow-hidden"
                                >
                                    {(
                                        [
                                            {
                                                id: 'mumax3',
                                                label: biCopy('MuMax3', 'MuMax3'),
                                            },
                                            {
                                                id: 'codata',
                                                label: biCopy('CODATA', 'CODATA'),
                                            },
                                            {
                                                id: 'g-factor',
                                                label: biCopy('Custom g', '自定义 g'),
                                            },
                                        ] as ReadonlyArray<{
                                            id: GammaMode;
                                            label: BilingualCopy;
                                        }>
                                    ).map((gm, idx) => (
                                        <button
                                            key={gm.id}
                                            type="button"
                                            data-gamma-mode={gm.id}
                                            aria-pressed={gammaMode === gm.id ? 'true' : 'false'}
                                            onClick={() => {
                                                store.gammaMode.value = gm.id;
                                            }}
                                            class={`cf-seg-btn px-2 text-xs cursor-pointer ${
                                                idx > 0 ? 'border-l border-border' : ''
                                            } ${
                                                gammaMode === gm.id
                                                    ? 'bg-accent text-background'
                                                    : 'bg-background text-foreground hover:text-accent'
                                            }`}
                                        >
                                            <Bi text={gm.label} />
                                        </button>
                                    ))}
                                </div>
                                <StandaloneInfoPopover
                                    infoId="in_gamma_mode"
                                    symbolForAria="Gyromagnetic ratio standard"
                                />
                            </div>
                        </div>

                        {gammaMode === 'g-factor' ? (
                            <FinalInputRow
                                store={store}
                                fieldKey="g_factor"
                                showProvenance
                                showDelta={showDelta}
                            />
                        ) : null}

                        {/* 3D External Magnetic Field Direction & Amplitude (B_ext, theta_B, phi_B) */}
                        <div class="px-3 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap text-xs">
                            <span class="font-medium text-foreground inline-flex items-center gap-1.5 flex-wrap">
                                <Bi en="3D External Field Vector" zh="三维外加磁场矢量" />
                                <span class="cf-code text-[11px] text-text-muted">
                                    ({formatScalarReadout(bVec[0], 3)},{' '}
                                    {formatScalarReadout(bVec[1], 3)},{' '}
                                    {formatScalarReadout(bVec[2], 3)}) T
                                </span>
                            </span>
                            <button
                                type="button"
                                data-action="toggle-static-bext-export"
                                aria-pressed={enableBext ? 'true' : 'false'}
                                onClick={() => {
                                    store.enableStaticBext.value = !enableBext;
                                }}
                                class={enableBext ? BTN_SMALL_PRIMARY : BTN_SMALL}
                            >
                                <Bi en="Emit " zh="写入 .mx3 静态 " />
                                <code class="cf-code">B_ext</code>
                                <Bi
                                    en={enableBext ? ' in .mx3: On' : ' in .mx3: Off'}
                                    zh={enableBext ? ': 开' : ': 关'}
                                />
                            </button>
                        </div>
                        <FinalInputRow
                            store={store}
                            fieldKey="B_ext"
                            showSiPreview
                            showDelta={showDelta}
                        />
                        <FinalInputRow
                            store={store}
                            fieldKey="theta_B_deg"
                            showSiPreview
                            showDelta={showDelta}
                        />
                        <FinalInputRow
                            store={store}
                            fieldKey="phi_B_deg"
                            showSiPreview
                            showDelta={showDelta}
                        />

                        {/* Surface Anisotropy K_s/t & Surface DMI D_s/t Cross-Link (No Fake MuMax3 Keywords in Core) */}
                        <div class="px-3 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap text-xs">
                            <span class="cf-sublabel text-text-muted">
                                <Bi en="MuMax3 uses volume " zh="MuMax3 原生仅含体积项 " />
                                <code class="cf-code">Ku1</code> &amp;{' '}
                                <code class="cf-code">Dind</code>
                                <Bi
                                    en=" (no native Ks/Ds); convert thickness-scaled "
                                    zh="（无 Ks/Ds 关键字）；界面 "
                                />
                                <MathSym symbol="K_s" />/<MathSym symbol="t" /> &amp;{' '}
                                <MathSym symbol="D_s" />/<MathSym symbol="t" />
                                <Bi en=" in:" zh=" 厚度折算请前往：" />
                            </span>
                            <button
                                type="button"
                                onPointerEnter={() => finalAsyncViews.warm('mx3-thermal')}
                                onFocus={() => finalAsyncViews.warm('mx3-thermal')}
                                onClick={() => onSelectTab('mx3-thermal', 'thermal')}
                                class="cf-jump-link focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                            >
                                <Bi
                                    en="Surface Anisotropy & DMI Scaling →"
                                    zh="界面各向异性与 DMI 厚度标度 →"
                                />
                            </button>
                        </div>
                    </div>
                </CollapsibleDrawer>

                {/* COMPACT LOW-HEIGHT A/B SNAPSHOT STRIP (Section 2.6) */}
                <section
                    data-core-snapshot-strip
                    class="border border-border rounded bg-background overflow-hidden text-xs min-w-0"
                >
                    <div class="px-3 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap">
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="font-semibold text-foreground mr-1">
                                <Bi en="A/B Snapshots:" zh="A/B 方案快照:" />
                            </span>
                            <button
                                type="button"
                                data-action="save-snapshot-a"
                                onClick={() => {
                                    const wasComparing = activeSlot;
                                    store.pinCurrentSnapshot('A');
                                    store.snapshots.selectComparisonSlot(wasComparing);
                                }}
                                class={BTN_SMALL}
                            >
                                <Bi en="Save as A" zh="存为方案 A" />
                            </button>
                            <button
                                type="button"
                                data-action="save-snapshot-b"
                                onClick={() => {
                                    const wasComparing = activeSlot;
                                    store.pinCurrentSnapshot('B');
                                    store.snapshots.selectComparisonSlot(wasComparing);
                                }}
                                class={BTN_SMALL}
                            >
                                <Bi en="Save as B" zh="存为方案 B" />
                            </button>
                            <button
                                type="button"
                                data-action="preview-snapshot-a"
                                disabled={snapA === null}
                                aria-pressed={previewSlot === 'A' ? 'true' : 'false'}
                                onClick={() =>
                                    setPreviewSlot(previewSlot === 'A' ? null : 'A')
                                }
                                class={previewSlot === 'A' ? BTN_SMALL_PRIMARY : BTN_SMALL}
                            >
                                <Bi
                                    en={snapA ? 'Preview A' : 'Preview A (Empty)'}
                                    zh={snapA ? '速览 A' : '速览 A (空)'}
                                />
                            </button>
                            <button
                                type="button"
                                data-action="preview-snapshot-b"
                                disabled={snapB === null}
                                aria-pressed={previewSlot === 'B' ? 'true' : 'false'}
                                onClick={() =>
                                    setPreviewSlot(previewSlot === 'B' ? null : 'B')
                                }
                                class={previewSlot === 'B' ? BTN_SMALL_PRIMARY : BTN_SMALL}
                            >
                                <Bi
                                    en={snapB ? 'Preview B' : 'Preview B (Empty)'}
                                    zh={snapB ? '速览 B' : '速览 B (空)'}
                                />
                            </button>
                            <button
                                type="button"
                                data-action="quick-compare-toggle"
                                disabled={snapA === null && snapB === null}
                                aria-pressed={activeSlot !== null ? 'true' : 'false'}
                                onClick={() => {
                                    if (activeSlot !== null) {
                                        store.snapshots.selectComparisonSlot(null);
                                    } else if (previewSlot === 'B' && snapB !== null) {
                                        store.snapshots.selectComparisonSlot('B');
                                    } else if (snapA !== null) {
                                        store.snapshots.selectComparisonSlot('A');
                                    } else if (snapB !== null) {
                                        store.snapshots.selectComparisonSlot('B');
                                    }
                                }}
                                class={activeSlot !== null ? BTN_SMALL_PRIMARY : BTN_SMALL}
                            >
                                {activeSlot !== null ? (
                                    <Bi
                                        en={`Quick Compare: vs ${activeSlot}`}
                                        zh={`快速对比: 基准 ${activeSlot}`}
                                    />
                                ) : (
                                    <Bi en="Quick Compare" zh="快速对比" />
                                )}
                            </button>
                        </div>

                        <button
                            type="button"
                            data-action="jump-full-ab-compare"
                            onPointerEnter={() => finalAsyncViews.warm('exports-compare')}
                            onFocus={() => finalAsyncViews.warm('exports-compare')}
                            onClick={() => onSelectTab('exports-compare', 'ab-compare')}
                            class="cf-jump-link focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                        >
                            <Bi en="Full Compare & Export →" zh="完整对比与导出 →" />
                        </button>
                    </div>

                    {previewSnap !== null && previewSlot !== null ? (
                        <div
                            data-snapshot-preview-card={previewSlot}
                            class="px-3 py-2.5 border-t border-border bg-background flex items-center justify-between gap-2 flex-wrap"
                        >
                            <div class="space-y-0.5 min-w-0">
                                <div class="font-semibold text-foreground">
                                    <Bi
                                        en={`Scheme ${previewSlot}: `}
                                        zh={`方案 ${previewSlot}: `}
                                    />
                                    {previewSnap.label === 'Baseline A' ? (
                                        <Bi en="Baseline A" zh="快照基准 A" />
                                    ) : previewSnap.label === 'Baseline B' ? (
                                        <Bi en="Baseline B" zh="快照基准 B" />
                                    ) : (
                                        previewSnap.label
                                    )}
                                </div>
                                <div class="cf-tabular text-text-muted">
                                    <MathSym symbol="M_s" /> ={' '}
                                    {previewSnap.inputs.M_s !== null &&
                                    previewSnap.inputs.M_s !== undefined
                                        ? `${formatScalarReadout(previewSnap.inputs.M_s * 1e-3, 4)} kA/m`
                                        : '--'}{' '}
                                    | <MathSym symbol="A_ex" /> ={' '}
                                    {previewSnap.inputs.A_ex !== null &&
                                    previewSnap.inputs.A_ex !== undefined
                                        ? `${formatScalarReadout(previewSnap.inputs.A_ex * 1e12, 4)} pJ/m`
                                        : '--'}{' '}
                                    | <MathSym symbol="K_u1" /> ={' '}
                                    {previewSnap.inputs.K_u1 !== null &&
                                    previewSnap.inputs.K_u1 !== undefined
                                        ? `${formatScalarReadout(previewSnap.inputs.K_u1 * 1e-3, 4)} kJ/m\u00b3`
                                        : '--'}{' '}
                                    | <MathSym symbol="D_ind" /> ={' '}
                                    {previewSnap.inputs.D_ind !== null &&
                                    previewSnap.inputs.D_ind !== undefined
                                        ? `${formatScalarReadout(previewSnap.inputs.D_ind * 1e3, 4)} mJ/m\u00b2`
                                        : '--'}
                                </div>
                            </div>
                            <div class="flex items-center gap-1.5 flex-wrap">
                                {activeSlot !== previewSlot ? (
                                    <button
                                        type="button"
                                        data-action={`set-quick-baseline-${previewSlot.toLowerCase()}`}
                                        onClick={() =>
                                            store.snapshots.selectComparisonSlot(previewSlot)
                                        }
                                        class={BTN_SMALL}
                                    >
                                        <Bi
                                            en={`Compare vs ${previewSlot}`}
                                            zh={`以 ${previewSlot} 为快速对比基准`}
                                        />
                                    </button>
                                ) : null}
                                <button
                                    type="button"
                                    data-action={`load-snapshot-${previewSlot.toLowerCase()}`}
                                    onClick={() => store.loadSnapshotIntoForm(previewSnap)}
                                    class={BTN_SMALL_PRIMARY}
                                >
                                    <Bi en="Load into Core" zh="载入此方案" />
                                </button>
                                <button
                                    type="button"
                                    data-action={`delete-snapshot-${previewSlot.toLowerCase()}`}
                                    onClick={() => {
                                        store.snapshots.clearSlot(previewSlot);
                                        setPreviewSlot(null);
                                    }}
                                    class={BTN_SMALL}
                                >
                                    <Bi en="Delete Snapshot" zh="删除快照" />
                                </button>
                            </div>
                        </div>
                    ) : null}
                </section>
            </>
        );
    }

    return (
        <>
            {/* ADVANCED RIGHT DRAWER 1: Full 28 Derived Quantities Table */}
            <CollapsibleDrawer
                id="adv-full-quantities"
                title={biCopy(
                    'Full Derived Quantities Table (28)',
                    '完整导出特征物理量表 (28 项)',
                )}
                badge={
                    <FinalPill tone="muted">
                        <Bi en="4 Groups" zh="4 大物理分组" />
                    </FinalPill>
                }
                open={openFullQuantities}
                onToggle={() => setOpenFullQuantities(!openFullQuantities)}
            >
                <div class="divide-y divide-border">
                    <div class="px-3 py-1.5 bg-surface text-[11.5px] font-semibold text-text-muted">
                        <Bi
                            en="1. Demagnetizing Factors & Anisotropy"
                            zh="1. 静磁退磁因子与各向异性"
                        />
                    </div>
                    <FinalReadoutRow
                        symbol="N_x"
                        infoId="N_x"
                        label={biCopy('x-Axis Demag Factor', 'x 向退磁因子')}
                        quantity={statics?.demag.Nx}
                        siUnit=""
                        store={store}
                    />
                    <FinalReadoutRow
                        symbol="N_y"
                        infoId="N_y"
                        label={biCopy('y-Axis Demag Factor', 'y 向退磁因子')}
                        quantity={statics?.demag.Ny}
                        siUnit=""
                        store={store}
                    />
                    <FinalReadoutRow
                        symbol="N_z"
                        infoId="N_z"
                        label={biCopy('z-Axis Demag Factor', 'z 向退磁因子')}
                        quantity={statics?.demag.Nz}
                        siUnit=""
                        store={store}
                    />
                    <FinalReadoutRow
                        symbol="K_d"
                        infoId="K_d"
                        label={biCopy('Demag Energy Density', '静磁退磁能量密度')}
                        quantity={statics?.K_d}
                        siUnit="J/m^3"
                        engUnit="kJ/m^3"
                        store={store}
                        deltaKey="K_d"
                        showDelta={showDelta}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="Q"
                        infoId="Q"
                        label={biCopy('Quality Factor', '无量纲品质因数')}
                        quantity={statics?.Q}
                        siUnit=""
                        store={store}
                        deltaKey="Q"
                        showDelta={showDelta}
                    />
                    <FinalReadoutRow
                        symbol="kappa"
                        infoId="kappa"
                        label={biCopy('DMI Stability Ratio', 'DMI 手性稳定参数')}
                        quantity={statics?.kappa}
                        siUnit=""
                        store={store}
                        deltaKey="kappa"
                        showDelta={showDelta}
                    />

                    <div class="px-3 py-1.5 bg-surface text-[11.5px] font-semibold text-text-muted">
                        <Bi
                            en="2. Exchange, Domain-Wall & Single-Domain Scales"
                            zh="2. 交换、畴壁全宽与单畴临界尺寸"
                        />
                    </div>
                    <FinalReadoutRow
                        symbol="Delta_0"
                        infoId="Delta_0"
                        label={biCopy('Bare Wall Parameter', '本征磁晶畴壁参数')}
                        quantity={statics?.Delta_0}
                        siUnit="m"
                        engUnit="nm"
                        store={store}
                        deltaKey="Delta_0"
                        showDelta={showDelta}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="delta_DW"
                        infoId="delta_DW"
                        label={biCopy('Lilley Full Wall Width', 'Lilley 畴壁全宽')}
                        quantity={statics?.delta_DW}
                        siUnit="m"
                        engUnit="nm"
                        store={store}
                        deltaKey="delta_DW"
                        showDelta={showDelta}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="R_sd"
                        infoId="R_sd"
                        label={biCopy('Single-Domain Radius', '球形单畴临界半径')}
                        quantity={statics?.R_sd}
                        siUnit="m"
                        engUnit="nm"
                        store={store}
                        showSiCopy
                    />

                    <div class="px-3 py-1.5 bg-surface text-[11.5px] font-semibold text-text-muted">
                        <Bi
                            en="3. Chiral Wall Energy & Thiele Lengths"
                            zh="3. 手性畴壁能、临界 DMI 与特征长度"
                        />
                    </div>
                    <FinalReadoutRow
                        symbol="sigma_0"
                        infoId="sigma_0"
                        label={biCopy('Achiral Wall Energy', '无手性本征畴壁能')}
                        quantity={statics?.sigma_0}
                        siUnit="J/m^2"
                        engUnit="mJ/m^2"
                        store={store}
                        deltaKey="sigma_0"
                        showDelta={showDelta}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="sigma_DW"
                        infoId="sigma_DW"
                        label={biCopy('Chiral Wall Energy', '计入 DMI 的手性畴壁能')}
                        quantity={statics?.sigma_DW}
                        siUnit="J/m^2"
                        engUnit="mJ/m^2"
                        store={store}
                        deltaKey="sigma_DW"
                        showDelta={showDelta}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="D_c"
                        infoId="D_c"
                        label={biCopy('Critical DMI Threshold', '临界 DMI 阈值')}
                        quantity={statics?.D_c}
                        siUnit="J/m^2"
                        engUnit="mJ/m^2"
                        store={store}
                        deltaKey="D_c"
                        showDelta={showDelta}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="L_D"
                        infoId="L_D"
                        label={biCopy('Zero-Field Helical Pitch', '零场螺旋调制周期')}
                        quantity={statics?.L_D}
                        siUnit="m"
                        engUnit="nm"
                        store={store}
                        deltaKey="L_D"
                        showDelta={showDelta}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="xi_DMI"
                        infoId="xi_DMI"
                        label={biCopy('DMI Edge-Twist Length', '边界自旋手性倾斜长度')}
                        quantity={statics?.xi_DMI}
                        siUnit="m"
                        engUnit="nm"
                        store={store}
                        deltaKey="xi_DMI"
                        showDelta={showDelta}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="l_c_0"
                        infoId="l_c_0"
                        label={biCopy('Bare Thiele Length', '无手性 Thiele 特征长度')}
                        quantity={statics?.l_c_0}
                        siUnit="m"
                        engUnit="nm"
                        store={store}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="l_c"
                        infoId="l_c"
                        label={biCopy('Chiral Thiele Length', '手性 Thiele 特征长度')}
                        quantity={statics?.l_c}
                        siUnit="m"
                        engUnit="nm"
                        store={store}
                        deltaKey="l_c"
                        showDelta={showDelta}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="t_c"
                        infoId="t_c"
                        label={biCopy('Critical Stripe Thickness', '多畴演化临界厚度')}
                        quantity={statics?.t_c}
                        siUnit="m"
                        engUnit="nm"
                        store={store}
                        showSiCopy
                    />

                    <div class="px-3 py-1.5 bg-surface text-[11.5px] font-semibold text-text-muted">
                        <Bi
                            en="4. Characteristic, Walker & Switching Fields"
                            zh="4. 饱和场、Walker 击穿场与一致翻转场"
                        />
                    </div>
                    <FinalReadoutRow
                        symbol="B_s"
                        infoId="B_s"
                        label={biCopy('Saturation Induction', '饱和磁感应强度')}
                        quantity={statics?.B_s}
                        siUnit="T"
                        engUnit="mT"
                        store={store}
                        deltaKey="B_s"
                        showDelta={showDelta}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="B_K"
                        infoId="B_K"
                        label={biCopy('Crystalline Aniso. Field', '本征磁晶各向异性场')}
                        quantity={statics?.B_K}
                        siUnit="T"
                        engUnit="mT"
                        store={store}
                        deltaKey="B_K"
                        showDelta={showDelta}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="B_Keff"
                        infoId="B_Keff"
                        label={biCopy('Effective Aniso. Field', '有效各向异性场')}
                        quantity={statics?.B_Keff}
                        siUnit="T"
                        engUnit="mT"
                        store={store}
                        deltaKey="B_Keff"
                        showDelta={showDelta}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="B_DMI"
                        infoId="B_DMI"
                        label={biCopy('Domain-Wall DMI Field', '畴壁有效 DMI 场')}
                        quantity={statics?.B_DMI}
                        siUnit="T"
                        engUnit="mT"
                        store={store}
                        deltaKey="B_DMI"
                        showDelta={showDelta}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="B_D"
                        infoId="B_D"
                        label={biCopy('Conical Saturation Field', '螺旋圆锥饱和场')}
                        quantity={statics?.B_D}
                        siUnit="T"
                        engUnit="mT"
                        store={store}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="B_W_0"
                        infoId="B_W_0"
                        label={biCopy('Achiral Walker Field', '无手性 Walker 击穿场')}
                        quantity={statics?.B_W_0}
                        siUnit="T"
                        engUnit="mT"
                        store={store}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="B_W_DMI"
                        infoId="B_W_DMI"
                        label={biCopy('DMI Walker Field', 'DMI 增强 Walker 击穿场')}
                        quantity={statics?.B_W_DMI}
                        siUnit="T"
                        engUnit="mT"
                        store={store}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="B_sw"
                        infoId="B_sw"
                        label={biCopy('Stoner-Wohlfarth Field', 'Stoner-Wohlfarth 翻转场')}
                        quantity={statics?.B_sw}
                        siUnit="T"
                        engUnit="mT"
                        store={store}
                        deltaKey="B_sw"
                        showDelta={showDelta}
                        showSiCopy
                    />
                </div>
            </CollapsibleDrawer>

            {/* ADVANCED RIGHT DRAWER 2: Detailed Mesh Diagnostics & 7-Smooth Guided Advisor */}
            <CollapsibleDrawer
                id="adv-mesh-advisor"
                title={biCopy(
                    'Detailed Mesh Diagnostics & 7-Smooth Advisor',
                    '详细网格诊断与 7-Smooth 修复顾问',
                )}
                badge={
                    mh ? (
                        <FinalPill tone={gradeToBadgeTone(mh.activeGrade)}>
                            <Bi text={localizeResolutionGrade(mh.activeGrade)} />
                        </FinalPill>
                    ) : undefined
                }
                open={openMeshAdvisor || mh?.activeGrade === 'fail'}
                onToggle={() => setOpenMeshAdvisor(!openMeshAdvisor)}
            >
                <div class="divide-y divide-border">
                    <FinalReadoutRow
                        symbol="l_min"
                        infoId="l_min"
                        label={biCopy(
                            `Limiting Scale (${mh?.raw.controllingScale ?? 'min'})`,
                            `最严格控制尺度 (${mh?.raw.controllingScale ?? 'min'})`,
                        )}
                        quantity={mh?.raw.l_min}
                        siUnit="m"
                        engUnit="nm"
                        store={store}
                    />
                    <FinalReadoutRow
                        symbol="lateralResolutionRatio"
                        infoId="lateralResolutionRatio"
                        label={biCopy('Lateral Cell Ratio', '面内离散步长比')}
                        quantity={mh?.lateralResolutionRatio}
                        siUnit=""
                        store={store}
                    />
                    <FinalReadoutRow
                        symbol="dz/l_min"
                        infoId="dz/l_min"
                        label={biCopy(
                            mh?.isSingle2DLayer
                                ? 'Vertical Ratio (Nz = 1)'
                                : 'Vertical Cell Ratio',
                            mh?.isSingle2DLayer
                                ? '纵向步长比 (Nz = 1 已豁免)'
                                : '纵向离散步长比',
                        )}
                        quantity={mh?.activeVerticalResolutionRatio}
                        siUnit=""
                        store={store}
                    />
                    <FinalReadoutRow
                        symbol="dtheta_max_deg"
                        infoId="dtheta_max_deg"
                        label={biCopy('Max Neighbor Angle', '最大相邻格点自旋夹角')}
                        quantity={mh?.raw.dtheta_max_deg}
                        siUnit="deg"
                        store={store}
                    />
                    <FinalReadoutRow
                        symbol="cells_per_DW"
                        infoId="cells_per_DW"
                        label={biCopy('Cells per Wall Width', '横跨畴壁全宽格点数')}
                        quantity={mh?.raw.cells_per_DW}
                        siUnit=""
                        store={store}
                    />
                    <FinalReadoutRow
                        symbol="vramEstimateMB"
                        infoId="vramEstimateMB"
                        label={biCopy('Est. GPU VRAM', 'MuMax3 预估显存占用')}
                        quantity={mh?.raw.vramEstimateMB}
                        siUnit="MB"
                        store={store}
                    />

                    {ovfSizes.valid ? (
                        <div class="px-3 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap text-xs cf-tabular">
                            <span class="text-text-muted inline-flex items-center gap-1">
                                <Bi
                                    en="Single-Frame 3D Vector OVF Footprint:"
                                    zh="单帧三维磁化场 OVF 磁盘体积:"
                                />
                                <StandaloneInfoPopover
                                    infoId="ovf_size"
                                    symbolForAria="Single-frame OVF footprint"
                                />
                            </span>
                            <span class="text-foreground">
                                <code class="cf-code cf-inline-code">OVF2_BINARY</code>{' '}
                                <strong>{ovfSizes.ovf2BinaryFormatted}</strong> {'\u00b7'}{' '}
                                <code class="cf-code cf-inline-code">OVF1_BINARY</code>{' '}
                                {ovfSizes.ovf1BinaryFormatted} {'\u00b7'}{' '}
                                <code class="cf-code cf-inline-code">OVF2_TEXT</code>{' '}
                                {ovfSizes.ovf2TextFormatted}
                            </span>
                        </div>
                    ) : null}

                    {/* Lazy 1-Click Guided 7-Smooth Mesh Advisor */}
                    <div class="p-3 space-y-2 text-xs bg-background">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <span class="font-medium text-foreground">
                                <Bi
                                    en="Box-Preserving 7-Smooth Guided Mesh Advisor"
                                    zh="保持物理盒尺寸的 7-Smooth 网格优化顾问"
                                />
                            </span>
                            <button
                                type="button"
                                disabled={advisorBusy || !statics?.valid}
                                onClick={() => {
                                    void handleRunMeshAdvisor();
                                }}
                                class={BTN_SMALL}
                            >
                                <Bi
                                    en={
                                        advisorBusy
                                            ? 'Computing...'
                                            : 'Check Optimal 7-Smooth Grid'
                                    }
                                    zh={
                                        advisorBusy
                                            ? '正在计算...'
                                            : '计算最优 7-Smooth 网格'
                                    }
                                />
                            </button>
                        </div>

                        {advisorRes ? (
                            advisorRes.triggered && advisorRes.suggestion ? (
                                <div class="border border-accent rounded p-2.5 space-y-2 bg-surface">
                                    <div class="cf-tabular text-foreground">
                                        <Bi en="Suggested: " zh="推荐网格: " />
                                        <strong>
                                            {advisorRes.suggestion.after.Nx} {'\u00d7'}{' '}
                                            {advisorRes.suggestion.after.Ny} {'\u00d7'}{' '}
                                            {advisorRes.suggestion.after.Nz}
                                        </strong>{' '}
                                        (
                                        {store.unitSystem.value === 'si' ? (
                                            <>
                                                {formatSiScientificNumber(
                                                    advisorRes.suggestion.after.dx,
                                                    4,
                                                )}{' '}
                                                <ChemUnit unit="m" />
                                            </>
                                        ) : (
                                            <>
                                                {formatScalarReadout(
                                                    advisorRes.suggestion.after.dx * 1e9,
                                                    3,
                                                )}{' '}
                                                <ChemUnit unit="nm" />
                                            </>
                                        )}
                                        ,{' '}
                                        <Bi en="Est. VRAM: " zh="估算显存: " />~
                                        {formatScalarReadout(
                                            advisorRes.suggestion.after.vramEstimateMB,
                                            2,
                                        )}{' '}
                                        MB)
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (advisorRes.suggestion) {
                                                store.applyGuidedMeshValues(
                                                    advisorRes.suggestion.after,
                                                    { displaySignificantDigits: 5 },
                                                );
                                                setAdvisorRes(null);
                                            }
                                        }}
                                        class={BTN_SMALL_PRIMARY}
                                    >
                                        <Bi
                                            en="Apply Suggested 7-Smooth Mesh"
                                            zh="一键应用推荐 7-Smooth 网格"
                                        />
                                    </button>
                                </div>
                            ) : (
                                <div class="text-text-muted">
                                    <Bi
                                        en="Current mesh already satisfies 7-smooth cuFFT and resolution criteria."
                                        zh="当前网格已同时满足 cuFFT 7-Smooth 与物理分辨率判据。"
                                    />
                                </div>
                            )
                        ) : null}
                    </div>
                </div>
            </CollapsibleDrawer>
        </>
    );
}
