/**
 * Lazy-Loaded Advanced Mode Drawers for Core Simulation Design (`CoreAdvancedDrawers.tsx`).
 *
 * Keeps all 4 Advanced-only drawers (`adv-physics`, `adv-ab-compare`,
 * `adv-full-quantities`, `adv-mesh-advisor`) out of the Basic Mode synchronous
 * initial JS closure while preserving exact 2-column visual balance when toggled.
 */

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Bi, biCopy, pickBilingual } from '../../../utils/calculator/bi.ts';
import { localeSignal } from '../../../utils/calculator/runtime.ts';
import { runGuidedMeshAdvisorAsync } from '../../../utils/calculator/lazyEngines.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type { BilingualCopy } from '../../../utils/calculator/types.ts';
import { formatSiScientificNumber } from '../../../utils/calculator/units.ts';
import type { GuidedMeshAdvisorResult } from '../../../utils/micromag/diagnostics.ts';
import type { GammaMode } from '../../../utils/micromag/types.ts';
import { ChemUnit, MathSym } from './MathTokens.tsx';
import {
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    BulkDmiChiralityStateHint,
    CollapsibleDrawer,
    DmiChiralityStateHint,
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
    const locale = localeSignal.value;

    const [openAdvPhysics, setOpenAdvPhysics] = useState(forceOpenPhysicsSeq > 0);
    const [openAbCompare, setOpenAbCompare] = useState(false);
    const [openFullQuantities, setOpenFullQuantities] = useState(false);
    const [openMeshAdvisor, setOpenMeshAdvisor] = useState(false);
    const [advisorRes, setAdvisorRes] = useState<GuidedMeshAdvisorResult | null>(null);
    const [advisorBusy, setAdvisorBusy] = useState(false);
    const [snapshotLabelDraft, setSnapshotLabelDraft] = useState('');

    useEffect(() => {
        if (forceOpenPhysicsSeq > 0) {
            setOpenAdvPhysics(true);
        }
    }, [forceOpenPhysicsSeq]);

    const statics = store.coreStatics.value;
    const mh = store.meshHealth.value;
    const dmiConv = store.dmiSignConvention.value;
    const gammaMode = store.gammaMode.value;
    const activeSlot = store.snapshots.activeComparisonSlot.value;
    const snapA = store.snapshots.slotA.value;
    const snapB = store.snapshots.slotB.value;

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
                            <MathSym symbol="alpha" />, <MathSym symbol="g" />,{' '}
                            <MathSym symbol="K_s" />, PBC
                        </FinalPill>
                    }
                    open={openAdvPhysics}
                    onToggle={() => setOpenAdvPhysics(!openAdvPhysics)}
                >
                    <div class="divide-y divide-border">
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

                        {/* DMI Symmetry Switch (Interfacial vs Bulk) */}
                        <div class="px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs bg-background">
                            <span class="cf-label text-text-muted">
                                <Bi en="Active DMI Symmetry:" zh="DMI 对称性类别:" />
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
                                        <Bi en="Interfacial (" zh="界面型 (" />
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
                                        <Bi en="Bulk (" zh="体相型 (" />
                                        <MathSym symbol="D_bulk" />)
                                    </button>
                                </div>
                                <StandaloneInfoPopover
                                    infoId="in_dmi_symmetry"
                                    symbolForAria="Active DMI symmetry"
                                />
                            </div>
                        </div>

                        {/* Secondary DMI channel so both are inspectable in Advanced */}
                        <FinalInputRow
                            store={store}
                            fieldKey={
                                effectiveDmiChannel === 'interfacial' ? 'D_bulk' : 'D_ind'
                            }
                            showProvenance
                            showSiPreview
                            showDelta={showDelta}
                            inlineHint={
                                effectiveDmiChannel === 'interfacial' ? (
                                    <BulkDmiChiralityStateHint store={store} />
                                ) : (
                                    <DmiChiralityStateHint store={store} />
                                )
                            }
                            labelAction={
                                <button
                                    type="button"
                                    onPointerEnter={() =>
                                        finalAsyncViews.warm('param-converters')
                                    }
                                    onFocus={() => finalAsyncViews.warm('param-converters')}
                                    onClick={() => {
                                        const secondaryTarget: ParamConverterFocusTarget =
                                            effectiveDmiChannel === 'interfacial'
                                                ? 'lattice-dbulk'
                                                : 'lattice-dind';
                                        if (props.onOpenConverter) {
                                            props.onOpenConverter(secondaryTarget);
                                        } else {
                                            onSelectTab('param-converters', 'multiscale');
                                        }
                                    }}
                                    class="cf-convert-link inline-flex items-center focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                                >
                                    <Bi en="Convert →" zh="换算 →" />
                                </button>
                            }
                        />

                        {/* Dimensionless Gilbert damping alpha */}
                        <FinalInputRow
                            store={store}
                            fieldKey="alpha"
                            showProvenance
                            showDelta={showDelta}
                        />

                        {/* Gyromagnetic ratio standard */}
                        <div class="px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs bg-background">
                            <span class="cf-label text-text-muted">
                                <Bi en="Gyromagnetic Ratio " zh="旋磁比标准 " />(
                                <MathSym symbol="gamma_LL" />
                                ):
                            </span>
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <div class="inline-flex items-stretch h-7 border border-border rounded overflow-hidden">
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
                                            onClick={() => {
                                                store.gammaMode.value = gm.id;
                                            }}
                                            class={`cf-seg-btn px-2 text-xs cursor-pointer ${
                                                idx > 0 ? 'border-l border-border' : ''
                                            } ${
                                                gammaMode === gm.id
                                                    ? 'bg-accent text-background'
                                                    : 'bg-background text-foreground'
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

                        <FinalInputRow
                            store={store}
                            fieldKey="K_s"
                            showProvenance
                            showSiPreview
                            showDelta={showDelta}
                        />
                        <FinalInputRow
                            store={store}
                            fieldKey="D_s"
                            showProvenance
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
                            fieldKey="B_z"
                            showSiPreview
                            showDelta={showDelta}
                        />

                        {/* Periodic Boundary Condition Repeats */}
                        <div class="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border">
                            <FinalInputRow
                                store={store}
                                fieldKey="PBC_x"
                                compactLabel={biCopy('PBC X', 'X 周期重复')}
                            />
                            <FinalInputRow
                                store={store}
                                fieldKey="PBC_y"
                                compactLabel={biCopy('PBC Y', 'Y 周期重复')}
                            />
                            <FinalInputRow
                                store={store}
                                fieldKey="PBC_z"
                                compactLabel={biCopy('PBC Z', 'Z 周期重复')}
                            />
                        </div>
                    </div>
                </CollapsibleDrawer>

                {/* ADVANCED LEFT DRAWER 2: A/B Snapshot Compare & Quick Export */}
                <CollapsibleDrawer
                    id="adv-ab-compare"
                    title={biCopy(
                        'A/B Snapshot Compare & Quick Export',
                        'A/B 基准快照对比与快捷导出',
                    )}
                    badge={
                        activeSlot !== null ? (
                            <FinalPill tone="accent">
                                <Bi
                                    en={`Comparing vs ${activeSlot}`}
                                    zh={`正在对比 ${activeSlot}`}
                                />
                            </FinalPill>
                        ) : (
                            <FinalPill tone="muted">
                                <Bi en="Compare: Off" zh="对比: 关" />
                            </FinalPill>
                        )
                    }
                    open={openAbCompare || activeSlot !== null}
                    onToggle={() => setOpenAbCompare(!openAbCompare)}
                >
                    <div class="p-3 space-y-3 text-xs">
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <input
                                type="text"
                                value={snapshotLabelDraft}
                                onInput={(e) =>
                                    setSnapshotLabelDraft(
                                        (e.currentTarget as HTMLInputElement).value,
                                    )
                                }
                                placeholder={pickBilingual(
                                    biCopy('Optional baseline label...', '可选快照备注名称...'),
                                    locale,
                                )}
                                aria-label="Snapshot label"
                                class="flex-1 min-w-[9rem] h-7 border border-border rounded bg-background px-2 text-xs text-foreground focus:border-accent focus:outline-none"
                            />
                            <button
                                type="button"
                                onClick={() => {
                                    const lbl = snapshotLabelDraft.trim();
                                    store.pinCurrentSnapshot('A', lbl || undefined);
                                    store.snapshots.selectComparisonSlot('A');
                                    setSnapshotLabelDraft('');
                                }}
                                class={BTN_SMALL_PRIMARY}
                            >
                                <Bi en="Pin & Compare A" zh="固定并对比 A" />
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    const lbl = snapshotLabelDraft.trim();
                                    store.pinCurrentSnapshot('B', lbl || undefined);
                                    store.snapshots.selectComparisonSlot('B');
                                    setSnapshotLabelDraft('');
                                }}
                                class={BTN_SMALL}
                            >
                                <Bi en="Pin & Compare B" zh="固定并对比 B" />
                            </button>
                        </div>

                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <div class="flex items-center gap-1.5 flex-wrap">
                                {snapA ? (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            store.snapshots.selectComparisonSlot(
                                                activeSlot === 'A' ? null : 'A',
                                            )
                                        }
                                        class={
                                            activeSlot === 'A' ? BTN_SMALL_PRIMARY : BTN_SMALL
                                        }
                                    >
                                        <Bi en="Slot A" zh="快照 A" />: {snapA.label}
                                    </button>
                                ) : null}
                                {snapB ? (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            store.snapshots.selectComparisonSlot(
                                                activeSlot === 'B' ? null : 'B',
                                            )
                                        }
                                        class={
                                            activeSlot === 'B' ? BTN_SMALL_PRIMARY : BTN_SMALL
                                        }
                                    >
                                        <Bi en="Slot B" zh="快照 B" />: {snapB.label}
                                    </button>
                                ) : null}
                                {activeSlot !== null ? (
                                    <button
                                        type="button"
                                        data-action="turn-off-compare"
                                        onClick={() =>
                                            store.snapshots.selectComparisonSlot(null)
                                        }
                                        class={BTN_SMALL}
                                    >
                                        <Bi en="Turn Off Compare" zh="关闭对比" />
                                    </button>
                                ) : null}
                                {snapA !== null || snapB !== null ? (
                                    <button
                                        type="button"
                                        data-action="clear-all-snapshots"
                                        onClick={() => store.snapshots.clearAll()}
                                        class={BTN_SMALL}
                                    >
                                        <Bi en="Clear Slots" zh="清空快照" />
                                    </button>
                                ) : null}
                            </div>

                            <button
                                type="button"
                                onClick={() => onSelectTab('exports-compare')}
                                class={BTN_SMALL}
                            >
                                <Bi
                                    en="Open .mx3 / LaTeX / Diff Lab →"
                                    zh="打开完整导出与对比页 →"
                                />
                            </button>
                        </div>
                    </div>
                </CollapsibleDrawer>
            </>
        );
    }

    return (
        <>
            {/* ADVANCED RIGHT DRAWER 1: Full 27 Derived Quantities Table */}
            <CollapsibleDrawer
                id="adv-full-quantities"
                title={biCopy(
                    'Full Derived Quantities Table (27)',
                    '完整导出特征物理量表 (27 项)',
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
                        label={biCopy('Spherical Single-Domain Radius', '球形单畴临界半径')}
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
                        label={biCopy('Crystalline Anisotropy Field', '本征磁晶各向异性场')}
                        quantity={statics?.B_K}
                        siUnit="T"
                        engUnit="mT"
                        store={store}
                        deltaKey="B_K"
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
                        label={biCopy('Conical Helix Saturation Field', '螺旋圆锥饱和场')}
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
                        label={biCopy('DMI-Enhanced Walker Field', 'DMI 增强 Walker 击穿场')}
                        quantity={statics?.B_W_DMI}
                        siUnit="T"
                        engUnit="mT"
                        store={store}
                        showSiCopy
                    />
                    <FinalReadoutRow
                        symbol="B_sw"
                        infoId="B_sw"
                        label={biCopy('Stoner-Wohlfarth Switching Field', 'Stoner-Wohlfarth 翻转场')}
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
                            `Controlling Scale (${mh?.raw.controllingScale ?? 'min'})`,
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
                        label={biCopy('Lateral Resolution Ratio', '面内离散步长比')}
                        quantity={mh?.lateralResolutionRatio}
                        siUnit=""
                        store={store}
                    />
                    <FinalReadoutRow
                        symbol="dz/l_min"
                        infoId="dz/l_min"
                        label={biCopy(
                            mh?.isSingle2DLayer
                                ? 'Vertical Ratio (Nz = 1 Bypassed)'
                                : 'Vertical Resolution Ratio',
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
                        label={biCopy('Max Neighbor Spin Angle', '最大相邻格点自旋夹角')}
                        quantity={mh?.raw.dtheta_max_deg}
                        siUnit="deg"
                        store={store}
                    />
                    <FinalReadoutRow
                        symbol="cells_per_DW"
                        infoId="cells_per_DW"
                        label={biCopy('Cells Across Domain Wall', '横跨畴壁全宽格点数')}
                        quantity={mh?.raw.cells_per_DW}
                        siUnit=""
                        store={store}
                    />
                    <FinalReadoutRow
                        symbol="vramEstimateMB"
                        infoId="vramEstimateMB"
                        label={biCopy('Estimated MuMax3 GPU VRAM', 'MuMax3 预估显存占用')}
                        quantity={mh?.raw.vramEstimateMB}
                        siUnit="MB"
                        store={store}
                    />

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
