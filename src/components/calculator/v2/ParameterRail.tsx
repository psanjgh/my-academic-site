import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    biCopy,
    type CalculatorFieldKey,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import type { HelicityMode } from '../../../utils/micromag/skyrmionVariational.ts';
import type { TopologyWindingMode } from '../../../utils/micromag/topology.ts';
import type { DemagMode, GammaMode } from '../../../utils/micromag/types.ts';
import {
    getMonoBadgeClass,
    type DisclosureMode,
} from './formatters.ts';
import { ParameterFieldRow } from './ParameterFieldRow.tsx';

export interface ParameterRailProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: DisclosureMode;
    readonly onSwitchToAdvanced: () => void;
}

type RailSectionId =
    | 'material'
    | 'geometry'
    | 'mesh'
    | 'fields'
    | 'spintronics'
    | 'thermal'
    | 'topology';

const ALL_SECTIONS: readonly RailSectionId[] = [
    'material',
    'geometry',
    'mesh',
    'fields',
    'spintronics',
    'thermal',
    'topology',
];

const SECTION_FIELDS: Readonly<Record<RailSectionId, readonly CalculatorFieldKey[]>> =
    Object.freeze({
        material: ['M_s', 'A_ex', 'K_u1', 'alpha', 'D_ind', 'D_bulk', 'g_factor', 'K_s', 'D_s'],
        geometry: ['t', 'theta_B_deg', 'Lx', 'Ly', 'Lz'],
        mesh: ['Nx', 'Ny', 'Nz', 'dx', 'dy', 'dz', 'PBC_x', 'PBC_y', 'PBC_z'],
        fields: ['B_z', 'B_ext', 'Delta_B0', 'B_rf', 'f_max', 'dt_sample', 'T_total', 't_0'],
        spintronics: ['J', 't_FM', 'theta_SH', 'eta_FL', 'Pol', 'xi'],
        thermal: ['T', 'dt', 'callen_m'],
        topology: ['m', 'helicity_deg', 'R_tex', 'topo_Nx', 'topo_Ny', 'topo_Lx', 'topo_Ly'],
    });

export function ParameterRail({
    store,
    disclosureMode,
    onSwitchToAdvanced,
}: ParameterRailProps): JSX.Element {
    const [openSections, setOpenSections] = useState<ReadonlySet<RailSectionId>>(
        () => new Set<RailSectionId>(['material', 'geometry', 'mesh']),
    );

    const toggleSection = (id: RailSectionId): void => {
        setOpenSections((prev) => {
            const next = new Set(prev);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }
            return next;
        });
    };

    const expandAll = (): void => setOpenSections(new Set(ALL_SECTIONS));
    const collapseSecondary = (): void =>
        setOpenSections(new Set<RailSectionId>(['material', 'geometry', 'mesh']));

    const invalidDrafts = store.invalidDraftFields.value;
    const isWide = store.wideView.value;
    const advPairGridClass = isWide
        ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'
        : 'grid grid-cols-1 gap-2.5';
    const demagMode = store.demagMode.value;
    const gammaMode = store.gammaMode.value;
    const dmiConv = store.dmiSignConvention.value;
    const chirality = store.chiralityPreview.value;
    const mixedNotice = store.mixedStateNotice.value;
    const carriedFields = store.carriedOverFields.value;
    const unmeasuredFields = store.unmeasuredFields.value;
    const lastPreset = store.lastLoadedPreset.value;
    const enableSot = store.enableSot.value;
    const enableZhangLi = store.enableZhangLi.value;
    const sotWarn = store.sotThicknessWarning.value;
    const zlWarn = store.zhangLiGFactorWarning.value;

    const dIndVal = store.fields.D_ind.siValue.value;
    const dBulkVal = store.fields.D_bulk.siValue.value;
    const bothDmiNonZero =
        dIndVal !== null && dIndVal !== 0 && dBulkVal !== null && dBulkVal !== 0;
    const preferBulkDmiInBasic =
        !bothDmiNonZero &&
        dBulkVal !== null &&
        dBulkVal !== 0 &&
        (dIndVal === null || dIndVal === 0);

    const handleSyncPrismFromMesh = (): void => {
        const nx = store.fields.Nx.siValue.value;
        const ny = store.fields.Ny.siValue.value;
        const nz = store.fields.Nz.siValue.value;
        const dx = store.fields.dx.siValue.value;
        const dy = store.fields.dy.siValue.value;
        const dz = store.fields.dz.siValue.value;
        if (nx !== null && dx !== null) store.fields.Lx.setSiValue(nx * dx);
        if (ny !== null && dy !== null) store.fields.Ly.setSiValue(ny * dy);
        if (nz !== null && dz !== null) store.fields.Lz.setSiValue(nz * dz);
    };

    const handleSyncSingle2DLayer = (): void => {
        const tVal = store.fields.t.siValue.value;
        store.fields.Nz.setSiValue(1);
        if (tVal !== null && tVal > 0) {
            store.fields.dz.setSiValue(tVal);
        }
    };

    const showProvenanceBanner =
        (mixedNotice !== null &&
            (mixedNotice.clearSingleSourceBadge ||
                carriedFields.length > 0 ||
                mixedNotice.chiralitySignNote !== null)) ||
        (lastPreset !== null && (carriedFields.length > 0 || unmeasuredFields.length > 0));

    const provenanceBanner = showProvenanceBanner ? (
        <div
            role="status"
            class="border border-dashed border-accent rounded bg-background p-2.5 space-y-1.5 text-xs min-w-0"
        >
            {mixedNotice !== null ? (
                <>
                    <div class="font-semibold text-foreground break-words">
                        <span class="font-mono mr-1">[PROVENANCE]</span>
                        <Bi text={mixedNotice.headline} />
                    </div>
                    <div class="text-[11px] text-text-muted break-words">
                        <Bi text={mixedNotice.body} />
                    </div>
                    {mixedNotice.chiralitySignNote && (
                        <div class="text-[11px] font-medium text-foreground break-words">
                            <span class="font-mono mr-1">[|D| SIGN]</span>
                            <Bi text={mixedNotice.chiralitySignNote} />
                        </div>
                    )}
                </>
            ) : (
                lastPreset !== null && (
                    <div class="font-semibold text-foreground break-words">
                        <span class="font-mono mr-1">[PRESET PROVENANCE]</span>
                        <Bi
                            en={`${lastPreset.formula} partial-parameter audit:`}
                            zh={`${lastPreset.formula} 文献参数完备性溯源:`}
                        />
                    </div>
                )
            )}

            {(carriedFields.length > 0 || unmeasuredFields.length > 0) && (
                <div class="flex flex-wrap items-center gap-1 pt-0.5">
                    {carriedFields.map((fk) => (
                        <span key={`car-${fk}`} class={getMonoBadgeClass('warn')}>
                            {fk}: CARRIED
                        </span>
                    ))}
                    {unmeasuredFields.map((fk) => (
                        <span key={`null-${fk}`} class={getMonoBadgeClass('muted')}>
                            {fk}: NULL
                        </span>
                    ))}
                </div>
            )}
        </div>
    ) : null;

    // -----------------------------------------------------------------------
    // LEVEL-0 BASIC MODE: Calm, High-Signal Core Inputs Only
    // -----------------------------------------------------------------------
    if (disclosureMode === 'basic') {
        const basicVisibleSet = new Set<CalculatorFieldKey>([
            'M_s',
            'A_ex',
            'K_u1',
            ...(bothDmiNonZero
                ? (['D_ind', 'D_bulk'] as const)
                : preferBulkDmiInBasic
                  ? (['D_bulk'] as const)
                  : (['D_ind'] as const)),
            't',
            'dx',
            'dy',
            'dz',
            'Nx',
            'Ny',
            'Nz',
            ...(demagMode === 'aharoni-prism' ? (['Lx', 'Ly', 'Lz'] as const) : []),
        ]);
        const hiddenInvalidKeys = invalidDrafts.filter((k) => !basicVisibleSet.has(k));

        return (
            <aside aria-label="Primary Parameter Rail" class="space-y-3 min-w-0">
                {provenanceBanner}

                {/* 1. Core Continuum & Film Geometry Card */}
                <section class="border border-border rounded bg-background p-3 space-y-2.5 min-w-0">
                    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                        <h2 class="text-xs font-bold uppercase tracking-wider text-foreground m-0">
                            <Bi en="Core Material & Film" zh="核心材料与薄膜参数" />
                        </h2>
                        <button
                            type="button"
                            onClick={onSwitchToAdvanced}
                            class="text-xs font-mono text-text-muted hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
                        >
                            <Bi en="Advanced ->" zh="高级参数 ->" />
                        </button>
                    </div>

                    <div class="space-y-2">
                        <ParameterFieldRow
                            store={store}
                            fieldKey="M_s"
                            compactLabel={biCopy('Sat. Mag.', '饱和磁化')}
                            layout="inline"
                        />
                        <ParameterFieldRow
                            store={store}
                            fieldKey="A_ex"
                            compactLabel={biCopy('Exchange', '交换刚度')}
                            layout="inline"
                        />
                        <ParameterFieldRow
                            store={store}
                            fieldKey="K_u1"
                            compactLabel={biCopy('Anisotropy', '各向异性')}
                            layout="inline"
                        />
                        {bothDmiNonZero ? (
                            <>
                                <ParameterFieldRow
                                    store={store}
                                    fieldKey="D_ind"
                                    compactLabel={biCopy('Interfacial', '界面 DMI')}
                                    layout="inline"
                                />
                                <ParameterFieldRow
                                    store={store}
                                    fieldKey="D_bulk"
                                    compactLabel={biCopy('Bulk', '体相 DMI')}
                                    layout="inline"
                                />
                            </>
                        ) : preferBulkDmiInBasic ? (
                            <ParameterFieldRow
                                store={store}
                                fieldKey="D_bulk"
                                compactLabel={biCopy('Bulk', '体相 DMI')}
                                layout="inline"
                            />
                        ) : (
                            <ParameterFieldRow
                                store={store}
                                fieldKey="D_ind"
                                compactLabel={biCopy('Interfacial', '界面 DMI')}
                                layout="inline"
                            />
                        )}
                        <ParameterFieldRow
                            store={store}
                            fieldKey="t"
                            compactLabel={biCopy('Thickness', '薄膜厚度')}
                            layout="inline"
                        />
                    </div>

                    {bothDmiNonZero && (
                        <div class="border border-dashed border-accent rounded p-2 text-[11px] text-foreground">
                            <span class="font-mono font-bold mr-1">[NOTE]</span>
                            <Bi
                                en="Both D_ind and D_bulk are non-zero. Stock MuMax3 requires exclusive Dind or Dbulk."
                                zh="当前 D_ind 与 D_bulk 同时非零；原生 MuMax3 要求仅启用其一。"
                            />
                        </div>
                    )}

                    <div class="border-t border-border pt-2 space-y-2">
                        <div class="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 min-w-0">
                            <span class="sm:w-[6.375rem] shrink-0 text-xs text-text-muted leading-tight">
                                <Bi en="Geometry" zh="退磁几何" />
                            </span>
                            <div
                                role="group"
                                aria-label="Demagnetization Mode"
                                class="flex-1 grid grid-cols-2 border border-border rounded overflow-hidden min-w-0"
                            >
                                {(
                                    [
                                        ['thin-film', 'Thin-Film', '二维薄膜'],
                                        ['aharoni-prism', '3D Prism', '三维棱柱'],
                                    ] as const
                                ).map(([mode, enLabel, zhLabel], idx) => (
                                    <button
                                        key={mode}
                                        type="button"
                                        aria-pressed={demagMode === mode ? 'true' : 'false'}
                                        onClick={() => {
                                            store.demagMode.value = mode as DemagMode;
                                        }}
                                        class={
                                            demagMode === mode
                                                ? `bg-accent text-background px-2 py-1 text-xs font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground${idx > 0 ? ' border-l border-border' : ''}`
                                                : `bg-background text-foreground px-2 py-1 text-xs hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent${idx > 0 ? ' border-l border-border' : ''}`
                                        }
                                    >
                                        <Bi en={enLabel} zh={zhLabel} />
                                    </button>
                                ))}
                            </div>
                        </div>

                        {demagMode === 'aharoni-prism' && (
                            <div class="border border-border rounded p-2.5 space-y-2">
                                <div class="flex flex-wrap items-center justify-between gap-2">
                                    <span class="text-xs text-text-muted">
                                        <Bi
                                            en="3D Prism (Lx, Ly, Lz)"
                                            zh="三维棱柱尺寸 (Lx, Ly, Lz)"
                                        />
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handleSyncPrismFromMesh}
                                        class="border border-border rounded bg-background px-2 py-0.5 text-[11px] font-mono text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
                                    >
                                        <Bi en="Sync N*d" zh="同步 N*d" />
                                    </button>
                                </div>
                                <div class="space-y-1.5">
                                    <ParameterFieldRow
                                        store={store}
                                        fieldKey="Lx"
                                        compactLabel={biCopy('Length', '长')}
                                        layout="inline"
                                    />
                                    <ParameterFieldRow
                                        store={store}
                                        fieldKey="Ly"
                                        compactLabel={biCopy('Width', '宽')}
                                        layout="inline"
                                    />
                                    <ParameterFieldRow
                                        store={store}
                                        fieldKey="Lz"
                                        compactLabel={biCopy('Height', '厚')}
                                        layout="inline"
                                    />
                                </div>
                            </div>
                        )}
                    </div>
                </section>

                {/* 2. Core Finite-Difference Discretization Mesh Card (Axis-Paired 2-Column Grid) */}
                <section class="border border-border rounded bg-background p-3 space-y-2 min-w-0">
                    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                        <h2 class="text-xs font-bold uppercase tracking-wider text-foreground m-0">
                            <Bi en="Discretization Mesh" zh="有限差分网格" />
                        </h2>
                        <button
                            type="button"
                            onClick={handleSyncSingle2DLayer}
                            class="border border-border rounded bg-background px-2 py-0.5 text-[11px] font-mono text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
                        >
                            <Bi en="Set 2D (Nz=1, dz=t)" zh="设为单层 Nz=1" />
                        </button>
                    </div>

                    <div class="grid grid-cols-2 gap-x-2 gap-y-2">
                        <ParameterFieldRow
                            store={store}
                            fieldKey="Nx"
                            compactLabel={biCopy('Grid X', 'X 网格')}
                        />
                        <ParameterFieldRow
                            store={store}
                            fieldKey="dx"
                            compactLabel={biCopy('Cell X', 'X 步长')}
                            compactUnitStatic
                        />
                        <ParameterFieldRow
                            store={store}
                            fieldKey="Ny"
                            compactLabel={biCopy('Grid Y', 'Y 网格')}
                        />
                        <ParameterFieldRow
                            store={store}
                            fieldKey="dy"
                            compactLabel={biCopy('Cell Y', 'Y 步长')}
                            compactUnitStatic
                        />
                        <ParameterFieldRow
                            store={store}
                            fieldKey="Nz"
                            compactLabel={biCopy('Grid Z', 'Z 网格')}
                        />
                        <ParameterFieldRow
                            store={store}
                            fieldKey="dz"
                            compactLabel={biCopy('Cell Z', 'Z 步长')}
                            compactUnitStatic
                        />
                    </div>
                </section>

                {/* Mandatory Safety Exception: Surface Any Invalid Drafts Hidden in Advanced */}
                {hiddenInvalidKeys.length > 0 && (
                    <section
                        role="alert"
                        class="border-2 border-foreground rounded bg-background p-3 space-y-2 min-w-0"
                    >
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <span class="text-xs font-bold text-foreground">
                                <span class="font-mono mr-1.5">[INVALID DRAFT]</span>
                                <Bi
                                    en="Resolve invalid advanced field draft(s):"
                                    zh="请修正高级分区中的无效输入草稿:"
                                />
                            </span>
                            <span class={getMonoBadgeClass('fail')}>
                                [{hiddenInvalidKeys.length} ERR]
                            </span>
                        </div>
                        <div class={advPairGridClass}>
                            {hiddenInvalidKeys.map((k) => (
                                <ParameterFieldRow key={k} store={store} fieldKey={k} />
                            ))}
                        </div>
                    </section>
                )}
            </aside>
        );
    }

    // -----------------------------------------------------------------------
    // LEVEL-1 ADVANCED MODE: Structured Regex101-Style Multi-Zone Parameter Rail
    // -----------------------------------------------------------------------
    const isZoneOpen = (id: RailSectionId): boolean =>
        openSections.has(id) ||
        SECTION_FIELDS[id].some((fk) => invalidDrafts.includes(fk));

    return (
        <aside aria-label="Primary Parameter Rail (Advanced)" class="space-y-3 min-w-0">
            {/* Rail Header & Zone Controls */}
            <div class="flex flex-wrap items-center justify-between gap-2 px-0.5">
                <div class="flex items-center gap-2">
                    <h2 class="text-xs font-bold uppercase tracking-wider text-foreground m-0">
                        <Bi en="Advanced Parameter Zones" zh="高级参数结构分区" />
                    </h2>
                    {invalidDrafts.length > 0 && (
                        <span class={getMonoBadgeClass('fail')}>
                            [{invalidDrafts.length} INVALID]
                        </span>
                    )}
                </div>

                <div class="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={expandAll}
                        class="border border-border rounded bg-background px-2 py-0.5 text-[11px] font-mono text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
                    >
                        <Bi en="Expand All" zh="全部展开" />
                    </button>
                    <button
                        type="button"
                        onClick={collapseSecondary}
                        class="border border-border rounded bg-background px-2 py-0.5 text-[11px] font-mono text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
                    >
                        <Bi en="Core Zones" zh="仅核心组" />
                    </button>
                </div>
            </div>

            {provenanceBanner}

            {/* Zone 01: Material, Anisotropy, DMI Sign Convention & Gyromagnetic Ratio */}
            <section class="border border-border rounded bg-background min-w-0">
                <button
                    type="button"
                    onClick={() => toggleSection('material')}
                    aria-expanded={isZoneOpen('material') ? 'true' : 'false'}
                    class="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left bg-surface text-foreground hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                >
                    <span class="text-xs font-bold text-foreground">
                        <span class="font-mono mr-1.5">[01]</span>
                        <Bi
                            en="Material, Anisotropy, DMI Convention & Gamma"
                            zh="材料常数、DMI 符号约定与旋磁比"
                        />
                    </span>
                    <span class="font-mono text-xs text-foreground shrink-0">
                        {isZoneOpen('material') ? '[-]' : '[+]'}
                    </span>
                </button>

                {isZoneOpen('material') && (
                    <div class="border-t border-border p-3 space-y-3">
                        <div class={advPairGridClass}>
                            <ParameterFieldRow store={store} fieldKey="M_s" showExtendedMeta />
                            <ParameterFieldRow store={store} fieldKey="A_ex" showExtendedMeta />
                            <ParameterFieldRow store={store} fieldKey="K_u1" showExtendedMeta />
                            <ParameterFieldRow store={store} fieldKey="alpha" showExtendedMeta />
                            <ParameterFieldRow store={store} fieldKey="D_ind" showExtendedMeta />
                            <ParameterFieldRow store={store} fieldKey="D_bulk" showExtendedMeta />
                        </div>

                        {bothDmiNonZero && (
                            <div class="border border-dashed border-accent rounded p-2 text-[11px] text-foreground">
                                <span class="font-mono font-bold mr-1">[NOTE]</span>
                                <Bi
                                    en="Both D_ind and D_bulk are non-zero. Analytical 1D statics and the Skyrmion Variational Solver evaluate combined DMI, whereas stock MuMax3 forbids simultaneous Dind and Dbulk."
                                    zh="当前 D_ind 与 D_bulk 同时非零。一维解析静磁与斯格明子变分求解器支持复合 DMI，但原生 MuMax3 不允许同时设定非零 Dind 与 Dbulk。"
                                />
                            </div>
                        )}

                        {/* Level-1 DMI Sign Convention & Neel Chirality / Cycloid Preview */}
                        <div class="border border-border rounded p-2.5 space-y-2">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <span class="text-xs font-semibold text-foreground">
                                    <Bi en="DMI Sign Convention" zh="界面 DMI 符号约定" />
                                </span>
                                <div
                                    role="group"
                                    aria-label="DMI Sign Convention"
                                    class="inline-flex border border-border rounded overflow-hidden"
                                >
                                    <button
                                        type="button"
                                        onClick={() =>
                                            store.setDmiSignConvention('mumax3-lifshitz')
                                        }
                                        class={
                                            dmiConv === 'mumax3-lifshitz'
                                                ? 'bg-accent text-background px-2 py-0.5 text-[11px] font-mono font-semibold'
                                                : 'bg-background text-foreground px-2 py-0.5 text-[11px] font-mono hover:text-accent'
                                        }
                                    >
                                        <Bi en="MuMax3 (Dind > 0)" zh="MuMax3 (Dind > 0)" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => store.setDmiSignConvention('bls-cycloid')}
                                        class={
                                            dmiConv === 'bls-cycloid'
                                                ? 'bg-accent text-background px-2 py-0.5 text-[11px] font-mono font-semibold border-l border-border'
                                                : 'bg-background text-foreground px-2 py-0.5 text-[11px] font-mono border-l border-border hover:text-accent'
                                        }
                                    >
                                        <Bi en="BLS Cycloid (D < 0)" zh="BLS 摆线 (D < 0)" />
                                    </button>
                                </div>
                            </div>

                            <div class="flex flex-wrap items-center gap-2">
                                <span
                                    class={getMonoBadgeClass(
                                        chirality.requiresExplicitSignConfirmation
                                            ? 'fail'
                                            : chirality.signFlippedForMuMax3
                                              ? 'warn'
                                              : 'ok',
                                    )}
                                >
                                    <Bi text={chirality.badgeLabel} />
                                </span>
                                <span class="text-[11px] text-text-muted">
                                    <Bi text={chirality.detailNote} />
                                </span>
                            </div>
                        </div>

                        {/* Level-1 Gyromagnetic Standard & Optional Surface Constants */}
                        <div class="border border-border rounded p-2.5 space-y-2.5">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <span class="text-xs font-semibold text-foreground">
                                    <Bi
                                        en="Gyromagnetic Standard (gammaLL)"
                                        zh="旋磁比标准 (gammaLL)"
                                    />
                                </span>
                                <div
                                    role="group"
                                    aria-label="Gamma Mode"
                                    class="inline-flex border border-border rounded overflow-hidden"
                                >
                                    {(
                                        [
                                            ['mumax3', 'MuMax3'],
                                            ['codata', 'CODATA'],
                                            ['g-factor', 'Custom g'],
                                        ] as const
                                    ).map(([mode, label], idx) => (
                                        <button
                                            key={mode}
                                            type="button"
                                            onClick={() => {
                                                store.gammaMode.value = mode as GammaMode;
                                            }}
                                            class={
                                                gammaMode === mode
                                                    ? `bg-accent text-background px-2 py-0.5 text-[11px] font-mono font-semibold${idx > 0 ? ' border-l border-border' : ''}`
                                                    : `bg-background text-foreground px-2 py-0.5 text-[11px] font-mono hover:text-accent${idx > 0 ? ' border-l border-border' : ''}`
                                            }
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div class={advPairGridClass}>
                                <ParameterFieldRow
                                    store={store}
                                    fieldKey="g_factor"
                                    allowUnsetButton
                                    showExtendedMeta
                                />
                                <ParameterFieldRow
                                    store={store}
                                    fieldKey="K_s"
                                    allowUnsetButton
                                    showExtendedMeta
                                    hint={biCopy('Surface K_s', '表面 K_s')}
                                />
                                <ParameterFieldRow
                                    store={store}
                                    fieldKey="D_s"
                                    allowUnsetButton
                                    showExtendedMeta
                                    hint={biCopy('D_s = D*t', 'D_s = D*t')}
                                />
                            </div>
                        </div>
                    </div>
                )}
            </section>

            {/* Zone 02: Sample Geometry, Field Tilt & 3D Aharoni Prism */}
            <section class="border border-border rounded bg-background min-w-0">
                <button
                    type="button"
                    onClick={() => toggleSection('geometry')}
                    aria-expanded={isZoneOpen('geometry') ? 'true' : 'false'}
                    class="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left bg-surface text-foreground hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                >
                    <span class="text-xs font-bold text-foreground">
                        <span class="font-mono mr-1.5">[02]</span>
                        <Bi
                            en="Geometry, Field Tilt & 3D Aharoni Prism"
                            zh="样品几何、外场倾角与 Aharoni 三维棱柱"
                        />
                    </span>
                    <span class="font-mono text-xs text-foreground shrink-0">
                        {isZoneOpen('geometry') ? '[-]' : '[+]'}
                    </span>
                </button>

                {isZoneOpen('geometry') && (
                    <div class="border-t border-border p-3 space-y-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <span class="text-xs font-semibold text-foreground">
                                <Bi en="Demagnetization Tensor" zh="退磁张量近似" />
                            </span>
                            <div
                                role="group"
                                aria-label="Demagnetization Mode"
                                class="inline-flex border border-border rounded overflow-hidden"
                            >
                                {(
                                    [
                                        [
                                            'thin-film',
                                            'Thin-Film (Nz=1, dN=1)',
                                            '无限薄片 (Nz=1, dN=1)',
                                        ],
                                        ['aharoni-prism', 'Aharoni 3D Prism', 'Aharoni 三维棱柱'],
                                    ] as const
                                ).map(([mode, enLabel, zhLabel], idx) => (
                                    <button
                                        key={mode}
                                        type="button"
                                        onClick={() => {
                                            store.demagMode.value = mode as DemagMode;
                                        }}
                                        class={
                                            demagMode === mode
                                                ? `bg-accent text-background px-2.5 py-1 text-xs font-semibold${idx > 0 ? ' border-l border-border' : ''}`
                                                : `bg-background text-foreground px-2.5 py-1 text-xs hover:text-accent${idx > 0 ? ' border-l border-border' : ''}`
                                        }
                                    >
                                        <Bi en={enLabel} zh={zhLabel} />
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div class={advPairGridClass}>
                            <ParameterFieldRow store={store} fieldKey="t" showExtendedMeta />
                            <ParameterFieldRow
                                store={store}
                                fieldKey="theta_B_deg"
                                showExtendedMeta
                            />
                        </div>

                        <div class="border border-border rounded p-2.5 space-y-2.5">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <span class="text-xs font-semibold text-foreground">
                                    <Bi
                                        en="Aharoni Rectangular Prism Dimensions (Lx, Ly, Lz)"
                                        zh="Aharoni 矩形棱柱三维尺寸 (Lx, Ly, Lz)"
                                    />
                                </span>
                                <button
                                    type="button"
                                    onClick={handleSyncPrismFromMesh}
                                    class="border border-border rounded bg-background px-2 py-0.5 text-[11px] font-mono text-foreground hover:border-accent hover:text-accent"
                                >
                                    <Bi en="Sync from Mesh N*d" zh="从网格 N*d 同步" />
                                </button>
                            </div>
                            <div class={advPairGridClass}>
                                <ParameterFieldRow
                                    store={store}
                                    fieldKey="Lx"
                                    showExtendedMeta
                                />
                                <ParameterFieldRow
                                    store={store}
                                    fieldKey="Ly"
                                    showExtendedMeta
                                />
                                <ParameterFieldRow
                                    store={store}
                                    fieldKey="Lz"
                                    showExtendedMeta
                                />
                            </div>
                        </div>
                    </div>
                )}
            </section>

            {/* Zone 03: Finite-Difference Grid & Periodic Boundaries */}
            <section class="border border-border rounded bg-background min-w-0">
                <button
                    type="button"
                    onClick={() => toggleSection('mesh')}
                    aria-expanded={isZoneOpen('mesh') ? 'true' : 'false'}
                    class="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left bg-surface text-foreground hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                >
                    <span class="text-xs font-bold text-foreground">
                        <span class="font-mono mr-1.5">[03]</span>
                        <Bi
                            en="Finite-Difference Grid & Periodic Boundaries"
                            zh="有限差分网格与周期性边界 (PBC)"
                        />
                    </span>
                    <span class="font-mono text-xs text-foreground shrink-0">
                        {isZoneOpen('mesh') ? '[-]' : '[+]'}
                    </span>
                </button>

                {isZoneOpen('mesh') && (
                    <div class="border-t border-border p-3 space-y-2.5">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <span class="text-[11px] text-text-muted">
                                <Bi
                                    en="7-smooth counts (2^a * 3^b * 5^c * 7^d) maximize MuMax3 cuFFT throughput."
                                    zh="7-smooth 网格数 (2^a * 3^b * 5^c * 7^d) 可确保 MuMax3 cuFFT 最优性能。"
                                />
                            </span>
                            <button
                                type="button"
                                onClick={handleSyncSingle2DLayer}
                                class="border border-border rounded bg-background px-2 py-0.5 text-[11px] font-mono text-foreground hover:border-accent hover:text-accent"
                            >
                                <Bi en="Set Nz=1, dz=t" zh="设为单层 Nz=1, dz=t" />
                            </button>
                        </div>

                        <div class="grid grid-cols-2 gap-2.5">
                            <ParameterFieldRow
                                store={store}
                                fieldKey="Nx"
                                compactLabel={biCopy('Grid X', 'X 网格')}
                            />
                            <ParameterFieldRow
                                store={store}
                                fieldKey="dx"
                                compactLabel={biCopy('Cell X', 'X 步长')}
                                compactUnitStatic
                            />
                            <ParameterFieldRow
                                store={store}
                                fieldKey="Ny"
                                compactLabel={biCopy('Grid Y', 'Y 网格')}
                            />
                            <ParameterFieldRow
                                store={store}
                                fieldKey="dy"
                                compactLabel={biCopy('Cell Y', 'Y 步长')}
                                compactUnitStatic
                            />
                            <ParameterFieldRow
                                store={store}
                                fieldKey="Nz"
                                compactLabel={biCopy('Grid Z', 'Z 网格')}
                            />
                            <ParameterFieldRow
                                store={store}
                                fieldKey="dz"
                                compactLabel={biCopy('Cell Z', 'Z 步长')}
                                compactUnitStatic
                            />
                            <ParameterFieldRow
                                store={store}
                                fieldKey="PBC_x"
                                compactLabel={biCopy('PBC X', 'X 周期')}
                            />
                            <ParameterFieldRow
                                store={store}
                                fieldKey="PBC_y"
                                compactLabel={biCopy('PBC Y', 'Y 周期')}
                            />
                            <ParameterFieldRow
                                store={store}
                                fieldKey="PBC_z"
                                compactLabel={biCopy('PBC Z', 'Z 周期')}
                            />
                        </div>
                    </div>
                )}
            </section>

            {/* Zone 04: External Bias Fields & RF Sinc Excitation */}
            <section class="border border-border rounded bg-background min-w-0">
                <button
                    type="button"
                    onClick={() => toggleSection('fields')}
                    aria-expanded={isZoneOpen('fields') ? 'true' : 'false'}
                    class="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left bg-surface text-foreground hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                >
                    <span class="text-xs font-bold text-foreground">
                        <span class="font-mono mr-1.5">[04]</span>
                        <Bi
                            en="Magnetic Fields, FMR & Sinc-FFT Window"
                            zh="外加磁场、FMR 与 Sinc-FFT 采样窗口"
                        />
                    </span>
                    <span class="font-mono text-xs text-foreground shrink-0">
                        {isZoneOpen('fields') ? '[-]' : '[+]'}
                    </span>
                </button>

                {isZoneOpen('fields') && (
                    <div class={`border-t border-border p-3 ${advPairGridClass}`}>
                        <ParameterFieldRow
                            store={store}
                            fieldKey="B_z"
                            showExtendedMeta
                            hint={biCopy('Skyrmion OOP', '斯格明子面外场')}
                        />
                        <ParameterFieldRow
                            store={store}
                            fieldKey="B_ext"
                            showExtendedMeta
                            hint={biCopy('FMR bias', 'FMR 静态场')}
                        />
                        <ParameterFieldRow store={store} fieldKey="Delta_B0" showExtendedMeta />
                        <ParameterFieldRow store={store} fieldKey="B_rf" showExtendedMeta />
                        <ParameterFieldRow store={store} fieldKey="f_max" showExtendedMeta />
                        <ParameterFieldRow store={store} fieldKey="dt_sample" showExtendedMeta />
                        <ParameterFieldRow store={store} fieldKey="T_total" showExtendedMeta />
                        <ParameterFieldRow store={store} fieldKey="t_0" showExtendedMeta />
                    </div>
                )}
            </section>

            {/* Zone 05: Spintronics (Interfacial SOT & Bulk Zhang-Li STT) */}
            <section class="border border-border rounded bg-background min-w-0">
                <button
                    type="button"
                    onClick={() => toggleSection('spintronics')}
                    aria-expanded={isZoneOpen('spintronics') ? 'true' : 'false'}
                    class="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left bg-surface text-foreground hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                >
                    <span class="text-xs font-bold text-foreground flex flex-wrap items-center gap-1.5">
                        <span class="font-mono">[05]</span>
                        <Bi
                            en="Spintronics (SOT & Zhang-Li STT)"
                            zh="自旋电子学力矩 (SOT 与 Zhang-Li)"
                        />
                        {(enableSot || enableZhangLi) && (
                            <span class={getMonoBadgeClass('accent')}>[ACTIVE]</span>
                        )}
                    </span>
                    <span class="font-mono text-xs text-foreground shrink-0">
                        {isZoneOpen('spintronics') ? '[-]' : '[+]'}
                    </span>
                </button>

                {isZoneOpen('spintronics') && (
                    <div class="border-t border-border p-3 space-y-2.5">
                        <div class="flex flex-wrap items-center gap-4">
                            <label class="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={enableSot}
                                    onChange={(e) => {
                                        store.enableSot.value = (
                                            e.currentTarget as HTMLInputElement
                                        ).checked;
                                    }}
                                    class="accent-accent"
                                />
                                <Bi en="Enable Interfacial SOT" zh="启用界面自旋轨道力矩 (SOT)" />
                            </label>

                            <label class="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={enableZhangLi}
                                    onChange={(e) => {
                                        store.enableZhangLi.value = (
                                            e.currentTarget as HTMLInputElement
                                        ).checked;
                                    }}
                                    class="accent-accent"
                                />
                                <Bi en="Enable Bulk Zhang-Li STT" zh="启用体相 Zhang-Li 力矩" />
                            </label>
                        </div>

                        {sotWarn.triggered && sotWarn.message && (
                            <div class="border border-dashed border-accent rounded p-2 text-xs text-foreground">
                                <span class="font-mono font-bold mr-1">[WARN: SOT t_FM]</span>
                                <Bi text={sotWarn.message} />
                            </div>
                        )}

                        {zlWarn.message && (
                            <div
                                class={
                                    zlWarn.triggered
                                        ? 'border-2 border-foreground rounded p-2 text-xs text-foreground'
                                        : 'border border-dashed border-accent rounded p-2 text-xs text-foreground'
                                }
                            >
                                <span class="font-mono font-bold mr-1">
                                    {zlWarn.triggered ? '[WARN: g != 2]' : '[INFO: g != 2]'}
                                </span>
                                <Bi text={zlWarn.message} />
                            </div>
                        )}

                        <div class={advPairGridClass}>
                            <ParameterFieldRow store={store} fieldKey="J" showExtendedMeta />
                            <ParameterFieldRow store={store} fieldKey="t_FM" showExtendedMeta />
                            <ParameterFieldRow store={store} fieldKey="theta_SH" showExtendedMeta />
                            <ParameterFieldRow store={store} fieldKey="eta_FL" showExtendedMeta />
                            <ParameterFieldRow store={store} fieldKey="Pol" showExtendedMeta />
                            <ParameterFieldRow store={store} fieldKey="xi" showExtendedMeta />
                        </div>
                    </div>
                )}
            </section>

            {/* Zone 06: Thermal Bath & Callen-Callen */}
            <section class="border border-border rounded bg-background min-w-0">
                <button
                    type="button"
                    onClick={() => toggleSection('thermal')}
                    aria-expanded={isZoneOpen('thermal') ? 'true' : 'false'}
                    class="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left bg-surface text-foreground hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                >
                    <span class="text-xs font-bold text-foreground">
                        <span class="font-mono mr-1.5">[06]</span>
                        <Bi
                            en="Thermal Fluctuations & Callen-Callen Scaling"
                            zh="热涨落温度与 Callen-Callen 标度"
                        />
                    </span>
                    <span class="font-mono text-xs text-foreground shrink-0">
                        {isZoneOpen('thermal') ? '[-]' : '[+]'}
                    </span>
                </button>

                {isZoneOpen('thermal') && (
                    <div class={`border-t border-border p-3 ${advPairGridClass}`}>
                        <ParameterFieldRow store={store} fieldKey="T" />
                        <ParameterFieldRow store={store} fieldKey="dt" />
                        <ParameterFieldRow store={store} fieldKey="callen_m" />
                    </div>
                )}
            </section>

            {/* Zone 07: Skyrmion & 2D Spin-Texture Ansatz Parameters */}
            <section class="border border-border rounded bg-background min-w-0">
                <button
                    type="button"
                    onClick={() => toggleSection('topology')}
                    aria-expanded={isZoneOpen('topology') ? 'true' : 'false'}
                    class="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left bg-surface text-foreground hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                >
                    <span class="text-xs font-bold text-foreground">
                        <span class="font-mono mr-1.5">[07]</span>
                        <Bi
                            en="Skyrmion Variational & 2D Topology Ansatz"
                            zh="斯格明子变分极性与二维拓扑织构参数"
                        />
                    </span>
                    <span class="font-mono text-xs text-foreground shrink-0">
                        {isZoneOpen('topology') ? '[-]' : '[+]'}
                    </span>
                </button>

                {isZoneOpen('topology') && (
                    <div class="border-t border-border p-3 space-y-2.5">
                        <div class="flex flex-wrap items-center justify-between gap-2 border border-border rounded p-2">
                            <span class="text-xs font-semibold">
                                <Bi en="Skyrmion Solver:" zh="斯格明子变分模式:" />
                            </span>
                            <div class="flex flex-wrap items-center gap-2">
                                <select
                                    aria-label="Skyrmion Core Polarity"
                                    value={String(store.skyrmionPolarity.value)}
                                    onChange={(e) => {
                                        store.skyrmionPolarity.value =
                                            (e.currentTarget as HTMLSelectElement).value === '1'
                                                ? 1
                                                : -1;
                                    }}
                                    class="border border-border rounded bg-background px-2 py-0.5 text-xs font-mono text-foreground"
                                >
                                    <option value="-1">Core p = -1 (-z)</option>
                                    <option value="1">Core p = +1 (+z)</option>
                                </select>
                                <select
                                    aria-label="Skyrmion Helicity Mode"
                                    value={store.skyrmionHelicityMode.value}
                                    onChange={(e) => {
                                        store.skyrmionHelicityMode.value = (
                                            e.currentTarget as HTMLSelectElement
                                        ).value as HelicityMode;
                                    }}
                                    class="border border-border rounded bg-background px-2 py-0.5 text-xs font-mono text-foreground"
                                >
                                    <option value="neel">Helicity: Neel</option>
                                    <option value="bloch">Helicity: Bloch</option>
                                    <option value="free">Helicity: Free</option>
                                </select>
                            </div>
                        </div>

                        <div class="flex flex-wrap items-center gap-2 border border-border rounded p-2 text-xs">
                            <select
                                aria-label="2D Texture Polarity"
                                value={String(store.topologyPolarity.value)}
                                onChange={(e) => {
                                    store.topologyPolarity.value =
                                        (e.currentTarget as HTMLSelectElement).value === '1'
                                            ? 1
                                            : -1;
                                }}
                                class="border border-border rounded bg-background px-2 py-0.5 text-xs font-mono text-foreground"
                            >
                                <option value="-1">2D p = -1</option>
                                <option value="1">2D p = +1</option>
                            </select>

                            <select
                                aria-label="2D Winding Mode"
                                value={store.topologyWindingMode.value}
                                onChange={(e) => {
                                    store.topologyWindingMode.value = (
                                        e.currentTarget as HTMLSelectElement
                                    ).value as TopologyWindingMode;
                                }}
                                class="border border-border rounded bg-background px-2 py-0.5 text-xs font-mono text-foreground"
                            >
                                <option value="multi-pi">Winding: k*pi</option>
                                <option value="meron">Winding: Meron (pi/2)</option>
                            </select>

                            {store.topologyWindingMode.value === 'multi-pi' && (
                                <select
                                    aria-label="Radial Winding Integer k"
                                    value={String(store.topologyRadialWindingK.value)}
                                    onChange={(e) => {
                                        store.topologyRadialWindingK.value = Number(
                                            (e.currentTarget as HTMLSelectElement).value,
                                        );
                                    }}
                                    class="border border-border rounded bg-background px-2 py-0.5 text-xs font-mono text-foreground"
                                >
                                    <option value="1">k = 1 (Skyrmion)</option>
                                    <option value="2">k = 2 (Skyrmionium)</option>
                                    <option value="3">k = 3 (Target)</option>
                                </select>
                            )}

                            <label class="inline-flex items-center gap-1 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={store.topologyInPlaneBimeron.value}
                                    onChange={(e) => {
                                        store.topologyInPlaneBimeron.value = (
                                            e.currentTarget as HTMLInputElement
                                        ).checked;
                                    }}
                                    class="accent-accent"
                                />
                                <Bi en="Bimeron (IP)" zh="面内双半子" />
                            </label>

                            <label class="inline-flex items-center gap-1 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={store.topologyPeriodic.value}
                                    onChange={(e) => {
                                        store.topologyPeriodic.value = (
                                            e.currentTarget as HTMLInputElement
                                        ).checked;
                                    }}
                                    class="accent-accent"
                                />
                                <Bi en="Periodic Q_BL" zh="周期性 Q_BL" />
                            </label>
                        </div>

                        <div class={advPairGridClass}>
                            <ParameterFieldRow store={store} fieldKey="m" showExtendedMeta />
                            <ParameterFieldRow
                                store={store}
                                fieldKey="helicity_deg"
                                showExtendedMeta
                            />
                            <ParameterFieldRow store={store} fieldKey="R_tex" showExtendedMeta />
                            <ParameterFieldRow store={store} fieldKey="topo_Nx" />
                            <ParameterFieldRow store={store} fieldKey="topo_Ny" />
                            <ParameterFieldRow store={store} fieldKey="topo_Lx" />
                            <ParameterFieldRow store={store} fieldKey="topo_Ly" />
                        </div>
                    </div>
                )}
            </section>
        </aside>
    );
}
