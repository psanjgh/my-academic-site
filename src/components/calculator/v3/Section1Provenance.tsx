import type { JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
    Bi,
    DESIGN_CONTRACT,
    convertExperimentalMagnetizationAsync,
    loadMaterialsExplorerCatalogAsync,
    localeSignal,
    parseChemicalFormulaAsync,
    pickBilingual,
    type CalculatorStore,
    type MaterialsExplorerCatalogSnapshot,
} from '../../../utils/calculator/index.ts';
import type {
    ExperimentalConversionMode,
    ExperimentalMagneticInputSource,
    ExperimentalMagnetizationInput,
    ExperimentalMagnetizationOutput,
    ParsedFormulaResult,
} from '../../../utils/micromag/experiment.ts';
import type {
    MaterialsExplorerPreset,
    MaterialsExplorerPresetId,
    MaterialsExplorerRegimeId,
} from '../../../utils/micromag/materialsExplorer.ts';
import {
    AssumptionGatePanel,
    DerivedQuantityRow,
    NotebookCell,
    StatusBadge,
    formatScalarValue,
    type NotebookDisclosureMode,
} from './NotebookPrimitives.tsx';

const MAGNETIC_SOURCE_OPTIONS: ReadonlyArray<{
    readonly key: ExperimentalMagneticInputSource;
    readonly labelEn: string;
    readonly labelZh: string;
}> = [
    {
        key: 'M_mass_emu_g',
        labelEn: 'Specific Magnetization M_mass [emu/g]',
        labelZh: '比磁化强度 M_mass [emu/g]',
    },
    {
        key: 'mu_fu_bohr',
        labelEn: 'Formula-Unit Moment mu_fu [mu_B / f.u.]',
        labelZh: '单化学式磁矩 mu_fu [mu_B / f.u.]',
    },
    {
        key: 'mu_atom_bohr',
        labelEn: 'Atomic Moment mu_atom [mu_B / mag. atom]',
        labelZh: '单磁性原子磁矩 mu_atom [mu_B / mag. atom]',
    },
    {
        key: 'M_mol_emu_mol',
        labelEn: 'Molar Magnetization M_mol [emu/mol]',
        labelZh: '摩尔磁化强度 M_mol [emu/mol]',
    },
    {
        key: 'm_total_emu',
        labelEn: 'Total Dipole Moment m_total [emu] (Thin-Film/Flake)',
        labelZh: '样品总磁偶极矩 m_total [emu]（薄膜/薄片）',
    },
    {
        key: 'M_s_emu_cm3',
        labelEn: 'CGS Volume Magnetization M_s [emu/cm^3]',
        labelZh: 'CGS 体积磁化强度 M_s [emu/cm^3]',
    },
    {
        key: 'M_s_A_m',
        labelEn: 'SI Volume Magnetization M_s [A/m]',
        labelZh: 'SI 体积磁化强度 M_s [A/m]',
    },
    {
        key: 'mu0_Ms_T',
        labelEn: 'Saturation Induction B_s = mu_0 * M_s [T]',
        labelZh: '饱和磁感应强度 B_s = mu_0 * M_s [T]',
    },
    {
        key: 'fourPiMs_G',
        labelEn: 'Gaussian Induction 4 * pi * M_s [G]',
        labelZh: '高斯饱和磁感应强度 4 * pi * M_s [G]',
    },
];

export function Section1Provenance(props: {
    readonly store: CalculatorStore;
    readonly disclosureMode: NotebookDisclosureMode;
}): JSX.Element {
    const { store, disclosureMode } = props;
    const locale = localeSignal.value;
    const isWide = store.wideView.value;
    const presetsTriggerRef = useRef<HTMLButtonElement | null>(null);
    const squidTriggerRef = useRef<HTMLButtonElement | null>(null);

    // Level-1 Provenance metadata disclosure (collapsed in Basic mode; open in Advanced mode)
    const [provDetailsOpen, setProvDetailsOpen] = useState<boolean>(
        disclosureMode === 'advanced',
    );

    // Level-2 On-demand subsections (NEVER expanded on default mount so Split B chunks stay unloaded)
    const [explorerOpen, setExplorerOpen] = useState<boolean>(false);
    const [squidOpen, setSquidOpen] = useState<boolean>(false);

    // Lazy Materials Explorer catalog state (loaded strictly on user interaction)
    const [catalog, setCatalog] = useState<MaterialsExplorerCatalogSnapshot | null>(null);
    const [catalogLoading, setCatalogLoading] = useState(false);
    const [catalogError, setCatalogError] = useState<string | null>(null);
    const [catalogTierMode, setCatalogTierMode] = useState<'featured' | 'all'>('featured');
    const [selectedRegime, setSelectedRegime] = useState<'all' | MaterialsExplorerRegimeId>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [applyRecommendedMesh, setApplyRecommendedMesh] = useState(true);
    const [presetActionMsg, setPresetActionMsg] = useState<string | null>(null);

    // SQUID / VSM 118-element converter state
    const [formulaInput, setFormulaInput] = useState('Fe3GaTe2');
    const [manualWmText, setManualWmText] = useState('');
    const [nMagText, setNMagText] = useState('3');
    const [convMode, setConvMode] = useState<ExperimentalConversionMode>('unit-cell');
    const [rhoText, setRhoText] = useState('6.80');
    const [zFuText, setZFuText] = useState('2');
    const [vUcA3Text, setVUcA3Text] = useState('238.5');
    const [areaMm2Text, setAreaMm2Text] = useState('4.0');
    const [thinFilmUseLayers, setThinFilmUseLayers] = useState(false);
    const [filmThicknessNmText, setFilmThicknessNmText] = useState('12.0');
    const [layerCountText, setLayerCountText] = useState('10');
    const [monolayerNmText, setMonolayerNmText] = useState('0.80');
    const [magSource, setMagSource] = useState<ExperimentalMagneticInputSource>('M_mass_emu_g');
    const [magValueText, setMagValueText] = useState('40.2');

    const [parsedFormula, setParsedFormula] = useState<ParsedFormulaResult | null>(null);
    const [squidOutput, setSquidOutput] = useState<ExperimentalMagnetizationOutput | null>(null);
    const [squidBusy, setSquidBusy] = useState(false);

    useEffect(() => {
        setProvDetailsOpen(disclosureMode === 'advanced');
    }, [disclosureMode]);

    // Escape key dismissal for Materials Explorer & SQUID Converter drawers
    useEffect(() => {
        if (!explorerOpen && !squidOpen) {
            return;
        }
        const handleKeyDown = (ev: KeyboardEvent): void => {
            if (ev.key !== 'Escape') {
                return;
            }
            if (explorerOpen) {
                ev.preventDefault();
                setExplorerOpen(false);
                presetsTriggerRef.current?.focus();
            } else if (squidOpen) {
                ev.preventDefault();
                setSquidOpen(false);
                squidTriggerRef.current?.focus();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [explorerOpen, squidOpen]);

    const handleOpenCatalog = async (): Promise<void> => {
        if (catalog !== null || catalogLoading) return;
        setCatalogLoading(true);
        setCatalogError(null);
        try {
            const snap = await loadMaterialsExplorerCatalogAsync();
            setCatalog(snap);
        } catch (err) {
            setCatalogError(
                err instanceof Error ? err.message : 'Failed to load Materials Explorer catalog.',
            );
        } finally {
            setCatalogLoading(false);
        }
    };

    const handleToggleExplorer = (): void => {
        const nextOpen = !explorerOpen;
        setExplorerOpen(nextOpen);
        if (nextOpen) {
            void handleOpenCatalog();
        }
    };

    const singlePresetId = store.singleSourcePresetId.value;
    const loadedPreset = store.lastLoadedPreset.value;
    const mixedNotice = store.mixedStateNotice.value;

    const handleApplyPreset = async (
        presetId: MaterialsExplorerPresetId,
        cleanMode: boolean,
    ): Promise<void> => {
        setPresetActionMsg(null);
        const res = cleanMode
            ? await store.applyMaterialsPresetCleanAsync(presetId, { applyRecommendedMesh })
            : await store.applyMaterialsPresetAsync(presetId, { applyRecommendedMesh });
        if (!res.ok) {
            setPresetActionMsg(res.error ?? 'Preset load failed.');
        } else {
            setPresetActionMsg(
                cleanMode
                    ? locale === 'zh-CN'
                        ? `已纯净加载预设: ${presetId}`
                        : `Clean-loaded single-source preset: ${presetId}`
                    : locale === 'zh-CN'
                      ? `已增量叠加预设: ${presetId}（未测参数保留旧值并高亮）`
                      : `Partial-fill overlay applied: ${presetId} (unmeasured fields preserved)`,
            );
        }
    };

    const handleRunSquidConversion = async (ev?: Event): Promise<void> => {
        ev?.preventDefault();
        setSquidBusy(true);
        try {
            const manualWm = Number(manualWmText);
            const hasManualWm =
                manualWmText.trim().length > 0 && Number.isFinite(manualWm) && manualWm > 0;
            const fRes = await parseChemicalFormulaAsync(
                formulaInput,
                hasManualWm ? manualWm : undefined,
            );
            setParsedFormula(fRes);

            const nMag = Number(nMagText);
            const magVal = Number(magValueText);

            const input: ExperimentalMagnetizationInput = {
                mode: convMode,
                ...(formulaInput.trim() ? { formula: formulaInput.trim() } : {}),
                ...(hasManualWm ? { W_m_g_mol: manualWm } : {}),
                ...(nMagText.trim() && Number.isFinite(nMag) && nMag > 0 ? { n_mag: nMag } : {}),
            };

            if (convMode === 'mass-density') {
                const rho = Number(rhoText);
                if (Number.isFinite(rho) && rho > 0) input.rho_g_cm3 = rho;
            } else if (convMode === 'unit-cell') {
                const zFu = Number(zFuText);
                const vUc = Number(vUcA3Text);
                const rho = Number(rhoText);
                if (Number.isFinite(zFu) && zFu > 0) input.Z_fu = zFu;
                if (Number.isFinite(vUc) && vUc > 0) input.V_uc_A3 = vUc;
                if (rhoText.trim().length > 0 && Number.isFinite(rho) && rho > 0) {
                    input.rho_g_cm3 = rho;
                }
            } else if (convMode === 'thin-film') {
                const areaMm2 = Number(areaMm2Text);
                if (Number.isFinite(areaMm2) && areaMm2 > 0) {
                    input.area_m2 = areaMm2 * 1e-6;
                }
                if (thinFilmUseLayers) {
                    const layers = Number(layerCountText);
                    const monoNm = Number(monolayerNmText);
                    if (Number.isFinite(layers) && layers > 0) input.layerCount = layers;
                    if (Number.isFinite(monoNm) && monoNm > 0) {
                        input.monolayerThickness_m = monoNm * 1e-9;
                    }
                } else {
                    const tNm = Number(filmThicknessNmText);
                    if (Number.isFinite(tNm) && tNm > 0) {
                        input.thickness_m = tNm * 1e-9;
                    }
                }
            }

            if (Number.isFinite(magVal)) {
                (input as unknown as Record<string, number>)[magSource] = magVal;
            }

            const convRes = await convertExperimentalMagnetizationAsync(input);
            setSquidOutput(convRes);
        } finally {
            setSquidBusy(false);
        }
    };

    const filteredPresets: readonly MaterialsExplorerPreset[] = (() => {
        if (!catalog) return [];
        const q = searchQuery.trim().toLowerCase();
        return catalog.presetList.filter((p) => {
            if (catalogTierMode === 'featured' && p.tier !== 'featured') {
                return false;
            }
            if (selectedRegime !== 'all' && p.regimeId !== selectedRegime) {
                return false;
            }
            if (!q) return true;
            return (
                p.id.toLowerCase().includes(q) ||
                p.formula.toLowerCase().includes(q) ||
                p.name.en.toLowerCase().includes(q) ||
                p.name.zh.toLowerCase().includes(q) ||
                p.citation.shortCitation.toLowerCase().includes(q)
            );
        });
    })();

    const headerBadge =
        singlePresetId !== null && loadedPreset !== null ? (
            <StatusBadge tone="active" prefix="PRESET" monoText={loadedPreset.formula} />
        ) : store.carriedOverFields.value.length > 0 ? (
            <StatusBadge tone="warn" prefix="MIXED" en="Partial Overlay" zh="混合叠加态" />
        ) : (
            <StatusBadge tone="neutral" prefix="BASELINE" en="Pt/Co / Custom" zh="Pt/Co / 自定义" />
        );

    const provEntries = Object.entries(store.parameterProvenance.value);

    return (
        <section
            id="v3-sec-1"
            aria-labelledby="v3-sec-1-heading"
            class="border border-border rounded bg-background scroll-mt-20 px-2.5 py-1.5 space-y-2 min-w-0 max-w-full"
        >
            {/* Slim Single-Row §01 Provenance & On-Demand Drawer Bar (Saves ~72px Above the Fold) */}
            <div class="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                    <span class="font-mono tabular-nums text-xs font-bold px-1.5 py-0.5 border border-border rounded shrink-0">
                        §01
                    </span>
                    <span id="v3-sec-1-heading" class="text-xs font-bold text-foreground">
                        <Bi en="Provenance" zh="材料溯源" />
                    </span>
                    {headerBadge}
                    {singlePresetId !== null && loadedPreset !== null ? (
                        <span class="font-mono text-xs text-text-muted">
                            ({loadedPreset.citation.shortCitation})
                        </span>
                    ) : (
                        loadedPreset && (
                            <span class="font-mono text-xs text-text-muted">
                                (<Bi en="Base: " zh="前序基准: " />
                                {loadedPreset.citation.shortCitation})
                            </span>
                        )
                    )}
                    <button
                        type="button"
                        onClick={() => store.resetToDefaultBaseline()}
                        class="font-mono text-xs px-2 py-0.5 border border-border rounded bg-background text-text-muted hover:border-accent hover:text-accent cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                        <Bi en="Reset" zh="重置" />
                    </button>
                    <button
                        type="button"
                        onClick={() => store.resetFormToEmpty()}
                        class="font-mono text-xs px-2 py-0.5 border border-border rounded bg-background text-text-muted hover:border-accent hover:text-accent cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                        <Bi en="Clear" zh="清空" />
                    </button>
                </div>

                {/* Inline Pill Triggers for On-Demand Subsections */}
                <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                    <button
                        ref={presetsTriggerRef}
                        type="button"
                        aria-expanded={explorerOpen}
                        aria-keyshortcuts="Escape"
                        onClick={handleToggleExplorer}
                        class={`font-mono text-xs px-2.5 py-0.5 rounded border cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                            explorerOpen
                                ? 'border-foreground text-foreground font-semibold bg-background'
                                : 'bg-accent text-background border-accent font-semibold hover:border-foreground'
                        }`}
                    >
                        {explorerOpen ? (
                            <Bi en="[- Presets (33)]" zh="[- 文献预设库 (33)]" />
                        ) : (
                            <Bi en="[+ Presets (33)]" zh="[+ 文献预设库 (33)]" />
                        )}
                    </button>
                    <button
                        ref={squidTriggerRef}
                        type="button"
                        aria-expanded={squidOpen}
                        onClick={() => setSquidOpen((v) => !v)}
                        class={`font-mono text-xs px-2 py-0.5 rounded border cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                            squidOpen
                                ? 'border-foreground text-foreground font-semibold bg-background'
                                : 'border-border text-foreground bg-background hover:border-accent hover:text-accent'
                        }`}
                    >
                        {squidOpen ? (
                            <Bi en="[- SQUID 1.3]" zh="[- SQUID 换算]" />
                        ) : (
                            <Bi en="[+ SQUID 1.3]" zh="[+ SQUID 换算]" />
                        )}
                    </button>
                    <button
                        type="button"
                        aria-expanded={provDetailsOpen}
                        onClick={() => setProvDetailsOpen((v) => !v)}
                        class={`font-mono text-xs px-2 py-0.5 rounded border cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                            provDetailsOpen
                                ? 'border-foreground text-foreground font-semibold bg-background'
                                : 'border-border text-text-muted bg-background hover:border-accent hover:text-accent'
                        }`}
                    >
                        {provDetailsOpen ? (
                            <Bi en="[- Citation]" zh="[- 溯源详情]" />
                        ) : (
                            <Bi en="[+ Citation]" zh="[+ 溯源详情]" />
                        )}
                    </button>
                </div>
            </div>

            {presetActionMsg && (
                <div
                    role="status"
                    class="text-xs font-mono border border-accent text-accent rounded px-2.5 py-1 bg-background break-words"
                >
                    {presetActionMsg}
                </div>
            )}

            {/* Safety Exception: Mixed-State Notice, Carried-Over/Unmeasured Fields & Zero-Assumption Gate */}
            {mixedNotice !== null && (
                <div class="border border-dashed border-foreground rounded p-2 bg-background space-y-1 text-xs min-w-0">
                    <div class="font-bold break-words">
                        {pickBilingual(mixedNotice.headline, locale)}
                    </div>
                    <div class="break-words">{pickBilingual(mixedNotice.body, locale)}</div>
                    {mixedNotice.chiralitySignNote && (
                        <div class="font-medium text-accent break-words">
                            {pickBilingual(mixedNotice.chiralitySignNote, locale)}
                        </div>
                    )}
                </div>
            )}

            {(store.carriedOverFields.value.length > 0 ||
                store.unmeasuredFields.value.length > 0) && (
                <div class="flex flex-wrap gap-3 text-xs font-mono min-w-0">
                    {store.carriedOverFields.value.length > 0 && (
                        <span class="break-words">
                            <Bi en="Carried-over: " zh="沿用旧值: " />
                            <strong>{store.carriedOverFields.value.join(', ')}</strong>
                        </span>
                    )}
                    {store.unmeasuredFields.value.length > 0 && (
                        <span class="text-text-muted break-words">
                            <Bi en="Unmeasured (null): " zh="文献未测 (null): " />
                            {store.unmeasuredFields.value.join(', ')}
                        </span>
                    )}
                </div>
            )}

            <AssumptionGatePanel store={store} target="all" />

            {/* Level-1 Subsection (Rendered ONLY when opened or in Advanced mode) */}
            {provDetailsOpen && (
                <NotebookCell
                    cellTag="1.1b"
                    titleEn="Provenance Metadata, Citation Locator & Experimental Caveats"
                    titleZh="完整文献溯源元数据、出处定位与实验附注"
                    collapsible={true}
                    isOpen={true}
                    onToggle={() => setProvDetailsOpen(false)}
                >
                    {singlePresetId !== null && loadedPreset !== null ? (
                        <div class="space-y-2 text-xs">
                            <div class="break-words">
                                {pickBilingual(loadedPreset.description, locale)}
                            </div>
                            <div class="font-mono text-text-muted flex flex-wrap gap-x-4 gap-y-1">
                                <span class="break-words">
                                    Ref: {loadedPreset.citation.journalReference}
                                </span>
                                <span class="break-words">
                                    Loc: {loadedPreset.citation.sourceLocator}
                                </span>
                                {loadedPreset.citation.canonicalUrl && (
                                    <a
                                        href={loadedPreset.citation.canonicalUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        class="text-accent break-all"
                                    >
                                        DOI: {loadedPreset.citation.doi ?? 'Link'}
                                    </a>
                                )}
                            </div>
                            {loadedPreset.caveats.length > 0 && (
                                <ul class="space-y-1 m-0 pl-4">
                                    {loadedPreset.caveats.map((cav, idx) => (
                                        <li key={idx} class="m-0 break-words">
                                            <code class="text-[11px] mr-1">[{cav.kind}]</code>
                                            {pickBilingual(cav.summary, locale)}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    ) : (
                        <div class="text-xs text-text-muted">
                            <Bi
                                en="Default parameters match Sampaio et al. (2013) Pt/Co ultrathin chiral PMA film (M_s = 580 kA/m, A_ex = 15 pJ/m, K_u1 = 800 kJ/m^3, D_ind = 4.0 mJ/m^2, t = 0.4 nm). Manual edits clear any active single-source citation badge so exported scripts never misattribute modified values."
                                zh="初始基线对应 Sampaio 等人 (2013) Pt/Co 超薄手性垂直磁各向异性薄膜（M_s = 580 kA/m, A_ex = 15 pJ/m, K_u1 = 800 kJ/m^3, D_ind = 4.0 mJ/m^2, t = 0.4 nm）。手动修改任意常数后将自动清除单文献徽章，防止导出脚本误标文献出处。"
                            />
                        </div>
                    )}

                    {provEntries.length > 0 && (
                        <div class="border-t border-border pt-2 flex flex-wrap gap-1.5 font-mono text-[11px] text-text-muted">
                            {provEntries.map(([k, pv]) =>
                                pv ? (
                                    <span
                                        key={k}
                                        class="border border-border rounded px-1.5 py-0.5 bg-background break-words max-w-full"
                                    >
                                        {k}: <strong class="text-foreground">{pv.source}</strong>
                                    </span>
                                ) : null,
                            )}
                        </div>
                    )}
                </NotebookCell>
            )}

            {/* Level-2 On-Demand Subsection: Lazy-Loaded Materials Explorer (Esc dismisses) */}
            {explorerOpen && (
                <NotebookCell
                    id="v3-cell-explorer"
                    cellTag="In 1.2"
                    titleEn="Literature Materials Explorer (33 Single-Source Presets)"
                    titleZh="文献材料预设浏览器（33 组单文献溯源预设）"
                    collapsible={true}
                    isOpen={true}
                    onToggle={() => {
                        setExplorerOpen(false);
                        presetsTriggerRef.current?.focus();
                    }}
                    headerExtra={
                        <div class="flex items-center gap-1.5 flex-wrap">
                            {catalog !== null && (
                                <StatusBadge
                                    tone="pass"
                                    prefix="LOADED"
                                    monoText={`${filteredPresets.length}/${catalog.presetList.length}`}
                                />
                            )}
                            <button
                                type="button"
                                aria-keyshortcuts="Escape"
                                onClick={() => {
                                    setExplorerOpen(false);
                                    presetsTriggerRef.current?.focus();
                                }}
                                class="font-mono text-xs border border-border rounded px-2 py-0.5 bg-background text-text-muted hover:border-accent hover:text-accent cursor-pointer"
                            >
                                <Bi en="Close [Esc]" zh="关闭 [Esc]" />
                            </button>
                        </div>
                    }
                >
                    {catalogError && (
                        <p
                            role="alert"
                            class="text-xs font-mono border border-foreground rounded p-2 m-0"
                        >
                            [ERR] {catalogError}
                        </p>
                    )}

                    {catalog === null ? (
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div class="text-xs text-text-muted">
                                <Bi
                                    en="Loading 33 bilingual single-source presets (Permalloy, Pt/Co, YIG, Fe3GaTe2, Fe3GeTe2, B20 helimagnets)..."
                                    zh="正在异步加载 33 组双语单文献预设（涵盖坡莫合金、Pt/Co、YIG、Fe3GaTe2、Fe3GeTe2 与 B20 手性磁体）..."
                                />
                            </div>
                            <button
                                type="button"
                                disabled={catalogLoading}
                                onClick={() => void handleOpenCatalog()}
                                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer`}
                            >
                                {catalogLoading ? (
                                    <Bi en="Loading..." zh="正在加载..." />
                                ) : (
                                    <Bi en="Load 33 Presets" zh="加载 33 组预设" />
                                )}
                            </button>
                        </div>
                    ) : (
                        <div class="space-y-3 min-w-0">
                            <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border min-w-0">
                                <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                                    <button
                                        type="button"
                                        onClick={() => setCatalogTierMode('featured')}
                                        class={`text-xs font-mono tabular-nums px-2.5 py-1 rounded border cursor-pointer ${
                                            catalogTierMode === 'featured'
                                                ? 'bg-accent text-background border-accent font-semibold'
                                                : 'bg-background text-foreground border-border hover:border-accent'
                                        }`}
                                    >
                                        <Bi en="Featured (12)" zh="精选代表 (12)" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setCatalogTierMode('all')}
                                        class={`text-xs font-mono tabular-nums px-2.5 py-1 rounded border cursor-pointer ${
                                            catalogTierMode === 'all'
                                                ? 'bg-accent text-background border-accent font-semibold'
                                                : 'bg-background text-foreground border-border hover:border-accent'
                                        }`}
                                    >
                                        <Bi en="Full Catalog (33)" zh="完整目录 (33)" />
                                    </button>

                                    <select
                                        aria-label={
                                            locale === 'zh-CN'
                                                ? '按材料体系筛选'
                                                : 'Filter by material regime'
                                        }
                                        value={selectedRegime}
                                        onChange={(e) =>
                                            setSelectedRegime(
                                                (e.currentTarget as HTMLSelectElement).value as
                                                    | 'all'
                                                    | MaterialsExplorerRegimeId,
                                            )
                                        }
                                        class="text-xs font-mono px-2 py-1 border border-border rounded bg-background text-foreground max-w-full min-w-0"
                                    >
                                        <option value="all">
                                            {locale === 'zh-CN'
                                                ? '全部 6 大物理体系'
                                                : 'All 6 Material Regimes'}
                                        </option>
                                        {catalog.regimeList.map((reg) => (
                                            <option key={reg.regimeId} value={reg.regimeId}>
                                                {pickBilingual(reg.label, locale)} (
                                                {reg.presetIds.length})
                                            </option>
                                        ))}
                                    </select>

                                    <input
                                        type="search"
                                        value={searchQuery}
                                        onInput={(e) =>
                                            setSearchQuery(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        placeholder={
                                            locale === 'zh-CN'
                                                ? '检索化学式 / 作者 / 年份...'
                                                : 'Search formula / author / year...'
                                        }
                                        class="text-xs font-mono px-2 py-1 border border-border rounded bg-background text-foreground max-w-full min-w-0"
                                    />
                                </div>

                                <label class="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={applyRecommendedMesh}
                                        onChange={(e) =>
                                            setApplyRecommendedMesh(
                                                (e.currentTarget as HTMLInputElement).checked,
                                            )
                                        }
                                    />
                                    <Bi
                                        en="Apply preset 7-smooth mesh"
                                        zh="同步应用预设 7-smooth 网格"
                                    />
                                </label>
                            </div>

                            <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[30rem] overflow-y-auto pr-1">
                                {filteredPresets.map((preset) => {
                                    const isActiveSingle = singlePresetId === preset.id;
                                    const p = preset.params;
                                    return (
                                        <article
                                            key={preset.id}
                                            class={`rounded p-2.5 bg-background space-y-2 min-w-0 ${
                                                isActiveSingle
                                                    ? 'border-2 border-accent'
                                                    : 'border border-border'
                                            }`}
                                        >
                                            <div class="flex items-start justify-between gap-2">
                                                <div class="min-w-0">
                                                    <div class="flex items-center gap-1.5 flex-wrap">
                                                        <span class="font-mono text-[11px] font-bold px-1.5 py-0.5 border border-border rounded">
                                                            {preset.formula}
                                                        </span>
                                                        <span class="font-mono text-[11px] text-text-muted">
                                                            [{preset.tier}]
                                                        </span>
                                                    </div>
                                                    <h4 class="text-xs font-bold mt-1 m-0 break-words">
                                                        {pickBilingual(preset.name, locale)}
                                                    </h4>
                                                </div>
                                                <span class="font-mono text-[11px] text-text-muted shrink-0">
                                                    {preset.citation.shortCitation}
                                                </span>
                                            </div>

                                            <div class="text-xs text-text-muted break-words">
                                                {pickBilingual(preset.description, locale)}
                                            </div>

                                            <div class="grid grid-cols-2 sm:grid-cols-3 gap-1 text-[11px] font-mono tabular-nums border-t border-b border-border py-1.5">
                                                <span class="min-w-0 break-words">
                                                    M_s:{' '}
                                                    {p.M_s !== null
                                                        ? `${formatScalarValue(p.M_s * 1e-3, 4)} kA/m`
                                                        : 'null'}
                                                </span>
                                                <span class="min-w-0 break-words">
                                                    A_ex:{' '}
                                                    {p.A_ex !== null
                                                        ? `${formatScalarValue(p.A_ex * 1e12, 4)} pJ/m`
                                                        : 'null'}
                                                </span>
                                                <span class="min-w-0 break-words">
                                                    K_u1:{' '}
                                                    {p.K_u1 !== null
                                                        ? `${formatScalarValue(p.K_u1 * 1e-3, 4)} kJ/m^3`
                                                        : 'null'}
                                                </span>
                                                <span class="min-w-0 break-words">
                                                    D:{' '}
                                                    {p.D !== null
                                                        ? `${formatScalarValue(p.D * 1e3, 4)} mJ/m^2`
                                                        : 'null'}
                                                </span>
                                                <span class="min-w-0 break-words">
                                                    alpha:{' '}
                                                    {p.alpha !== null
                                                        ? formatScalarValue(p.alpha, 4)
                                                        : 'null'}
                                                </span>
                                                <span class="min-w-0 break-words">
                                                    t:{' '}
                                                    {p.thickness_m !== null
                                                        ? `${formatScalarValue(p.thickness_m * 1e9, 4)} nm`
                                                        : preset.isBulkCrystal
                                                          ? 'Bulk'
                                                          : 'null'}
                                                </span>
                                            </div>

                                            {preset.params.D_sign_convention ===
                                                'magnitude-only' && (
                                                <div class="text-[11px] font-mono text-accent font-semibold break-words">
                                                    <Bi
                                                        en="[|D| magnitude-only: requires +/- stacking sign confirmation]"
                                                        zh="[仅提供 |D| 幅值：需显式确认叠层手性正负号]"
                                                    />
                                                </div>
                                            )}

                                            <div class="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                                                <div class="flex items-center gap-1.5 flex-wrap">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            void handleApplyPreset(preset.id, true)
                                                        }
                                                        class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer`}
                                                    >
                                                        <Bi en="Clean Load" zh="纯净加载" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            void handleApplyPreset(preset.id, false)
                                                        }
                                                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                                                    >
                                                        <Bi en="Partial Overlay" zh="增量叠加" />
                                                    </button>
                                                </div>
                                                {preset.citation.canonicalUrl && (
                                                    <a
                                                        href={preset.citation.canonicalUrl}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        class="font-mono text-[11px] text-text-muted hover:text-accent"
                                                    >
                                                        DOI
                                                    </a>
                                                )}
                                            </div>
                                        </article>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </NotebookCell>
            )}

            {/* Level-2 On-Demand Subsection: SQUID / VSM 118-Element Magnetometry Converter */}
            {squidOpen && (
                <NotebookCell
                    cellTag="In/Out 1.3"
                    titleEn="SQUID / VSM 118-Element Magnetometry-to-Continuum Converter"
                    titleZh="SQUID / VSM 118 元素化学式与实验磁矩换算工作单"
                    equationAscii="1 emu/cm^3 = 1000 A/m | M_s = (Z_fu * mu_fu * mu_B) / V_uc"
                    collapsible={true}
                    isOpen={true}
                    onToggle={() => {
                        setSquidOpen(false);
                        squidTriggerRef.current?.focus();
                    }}
                >
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            void handleRunSquidConversion();
                        }}
                        class={`${isWide ? 'grid grid-cols-1 lg:grid-cols-2 gap-4' : 'space-y-3'} min-w-0`}
                    >
                        <div class="space-y-2.5 min-w-0">
                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <label class="text-xs space-y-1 min-w-0">
                                    <span class="text-text-muted block">
                                        <Bi en="Chemical Formula" zh="化学式 (支持括号/小数)" />
                                    </span>
                                    <input
                                        type="text"
                                        value={formulaInput}
                                        onInput={(e) =>
                                            setFormulaInput(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        placeholder="Fe3GaTe2"
                                        class="w-full font-mono text-xs px-2 py-1.5 border border-border rounded bg-background text-foreground"
                                    />
                                </label>
                                <label class="text-xs space-y-1 min-w-0">
                                    <span class="text-text-muted block">
                                        <Bi en="Mag. Atoms n_mag / f.u." zh="每式磁性原子数 n_mag" />
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={nMagText}
                                        onInput={(e) =>
                                            setNMagText((e.currentTarget as HTMLInputElement).value)
                                        }
                                        placeholder="3"
                                        class="w-full font-mono tabular-nums text-xs px-2 py-1.5 border border-border rounded bg-background text-foreground"
                                    />
                                </label>
                                <label class="text-xs space-y-1 min-w-0">
                                    <span class="text-text-muted block">
                                        <Bi
                                            en="Manual W_m [g/mol] (opt)"
                                            zh="手动摩尔质量 W_m (可选)"
                                        />
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={manualWmText}
                                        onInput={(e) =>
                                            setManualWmText(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        placeholder="IUPAC auto"
                                        class="w-full font-mono tabular-nums text-xs px-2 py-1.5 border border-border rounded bg-background text-foreground"
                                    />
                                </label>
                            </div>

                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <label class="text-xs space-y-1 min-w-0">
                                    <span class="text-text-muted block">
                                        <Bi en="Volume Conversion Path" zh="体积归一化路径" />
                                    </span>
                                    <select
                                        value={convMode}
                                        onChange={(e) =>
                                            setConvMode(
                                                (e.currentTarget as HTMLSelectElement)
                                                    .value as ExperimentalConversionMode,
                                            )
                                        }
                                        class="w-full max-w-full min-w-0 font-mono text-xs px-2 py-1.5 border border-border rounded bg-background text-foreground"
                                    >
                                        <option value="mass-density">
                                            {locale === 'zh-CN'
                                                ? '路径 1: 质量密度 rho [g/cm^3]'
                                                : 'Path 1: Mass Density rho [g/cm^3]'}
                                        </option>
                                        <option value="unit-cell">
                                            {locale === 'zh-CN'
                                                ? '路径 2: 晶体单胞 (Z_fu, V_uc)'
                                                : 'Path 2: Unit Cell (Z_fu, V_uc)'}
                                        </option>
                                        <option value="thin-film">
                                            {locale === 'zh-CN'
                                                ? '路径 3: 薄膜 / 二维薄片几何'
                                                : 'Path 3: Thin-Film / 2D Flake Geometry'}
                                        </option>
                                        <option value="molar-only">
                                            {locale === 'zh-CN'
                                                ? '仅摩尔 / 原子磁矩互转'
                                                : 'Molar / Atomic Moment Only'}
                                        </option>
                                    </select>
                                </label>

                                <label class="text-xs space-y-1 min-w-0">
                                    <span class="text-text-muted block">
                                        <Bi en="Measured Quantity" zh="实测输入物理量" />
                                    </span>
                                    <select
                                        value={magSource}
                                        onChange={(e) =>
                                            setMagSource(
                                                (e.currentTarget as HTMLSelectElement)
                                                    .value as ExperimentalMagneticInputSource,
                                            )
                                        }
                                        class="w-full max-w-full min-w-0 font-mono text-xs px-2 py-1.5 border border-border rounded bg-background text-foreground"
                                    >
                                        {MAGNETIC_SOURCE_OPTIONS.map((opt) => (
                                            <option key={opt.key} value={opt.key}>
                                                {locale === 'zh-CN' ? opt.labelZh : opt.labelEn}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            </div>

                            {convMode === 'mass-density' && (
                                <label class="text-xs space-y-1 block min-w-0">
                                    <span class="text-text-muted block">
                                        <Bi
                                            en="Mass Density rho [g/cm^3]"
                                            zh="样品质量密度 rho [g/cm^3]"
                                        />
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={rhoText}
                                        onInput={(e) =>
                                            setRhoText((e.currentTarget as HTMLInputElement).value)
                                        }
                                        class="w-full font-mono tabular-nums text-xs px-2 py-1.5 border border-border rounded bg-background text-foreground"
                                    />
                                </label>
                            )}

                            {convMode === 'unit-cell' && (
                                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    <label class="text-xs space-y-1 min-w-0">
                                        <span class="text-text-muted block">
                                            <Bi en="Formula Units Z_fu" zh="单胞化学式数 Z_fu" />
                                        </span>
                                        <input
                                            type="text"
                                            inputMode="decimal"
                                            value={zFuText}
                                            onInput={(e) =>
                                                setZFuText(
                                                    (e.currentTarget as HTMLInputElement).value,
                                                )
                                            }
                                            class="w-full font-mono tabular-nums text-xs px-2 py-1.5 border border-border rounded bg-background text-foreground"
                                        />
                                    </label>
                                    <label class="text-xs space-y-1 min-w-0">
                                        <span class="text-text-muted block">
                                            <Bi
                                                en="Cell Volume V_uc [A^3]"
                                                zh="单胞体积 V_uc [A^3]"
                                            />
                                        </span>
                                        <input
                                            type="text"
                                            inputMode="decimal"
                                            value={vUcA3Text}
                                            onInput={(e) =>
                                                setVUcA3Text(
                                                    (e.currentTarget as HTMLInputElement).value,
                                                )
                                            }
                                            class="w-full font-mono tabular-nums text-xs px-2 py-1.5 border border-border rounded bg-background text-foreground"
                                        />
                                    </label>
                                    <label class="text-xs space-y-1 min-w-0">
                                        <span class="text-text-muted block">
                                            <Bi
                                                en="Exp. rho [g/cm^3] (opt)"
                                                zh="实测密度 rho (可选校验)"
                                            />
                                        </span>
                                        <input
                                            type="text"
                                            inputMode="decimal"
                                            value={rhoText}
                                            onInput={(e) =>
                                                setRhoText(
                                                    (e.currentTarget as HTMLInputElement).value,
                                                )
                                            }
                                            class="w-full font-mono tabular-nums text-xs px-2 py-1.5 border border-border rounded bg-background text-foreground"
                                        />
                                    </label>
                                </div>
                            )}

                            {convMode === 'thin-film' && (
                                <div class="space-y-2 border border-border rounded p-2.5 min-w-0">
                                    <label class="text-xs flex items-center gap-1.5 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={thinFilmUseLayers}
                                            onChange={(e) =>
                                                setThinFilmUseLayers(
                                                    (e.currentTarget as HTMLInputElement).checked,
                                                )
                                            }
                                        />
                                        <Bi
                                            en="Specify by vdW Layer Count N_L * d_1L"
                                            zh="按二维范德华层数 N_L * 单层厚度 d_1L 输入"
                                        />
                                    </label>
                                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                        <label class="text-xs space-y-1 min-w-0">
                                            <span class="text-text-muted block">
                                                <Bi en="Lateral Area [mm^2]" zh="样品面积 [mm^2]" />
                                            </span>
                                            <input
                                                type="text"
                                                inputMode="decimal"
                                                value={areaMm2Text}
                                                onInput={(e) =>
                                                    setAreaMm2Text(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full font-mono tabular-nums text-xs px-2 py-1.5 border border-border rounded bg-background text-foreground"
                                            />
                                        </label>
                                        {thinFilmUseLayers ? (
                                            <>
                                                <label class="text-xs space-y-1 min-w-0">
                                                    <span class="text-text-muted block">
                                                        <Bi en="Layer Count N_L" zh="层数 N_L" />
                                                    </span>
                                                    <input
                                                        type="text"
                                                        inputMode="decimal"
                                                        value={layerCountText}
                                                        onInput={(e) =>
                                                            setLayerCountText(
                                                                (
                                                                    e.currentTarget as HTMLInputElement
                                                                ).value,
                                                            )
                                                        }
                                                        class="w-full font-mono tabular-nums text-xs px-2 py-1.5 border border-border rounded bg-background text-foreground"
                                                    />
                                                </label>
                                                <label class="text-xs space-y-1 min-w-0">
                                                    <span class="text-text-muted block">
                                                        <Bi
                                                            en="Monolayer d_1L [nm]"
                                                            zh="单层厚 d_1L [nm]"
                                                        />
                                                    </span>
                                                    <input
                                                        type="text"
                                                        inputMode="decimal"
                                                        value={monolayerNmText}
                                                        onInput={(e) =>
                                                            setMonolayerNmText(
                                                                (
                                                                    e.currentTarget as HTMLInputElement
                                                                ).value,
                                                            )
                                                        }
                                                        class="w-full font-mono tabular-nums text-xs px-2 py-1.5 border border-border rounded bg-background text-foreground"
                                                    />
                                                </label>
                                            </>
                                        ) : (
                                            <label class="text-xs space-y-1 sm:col-span-2 min-w-0">
                                                <span class="text-text-muted block">
                                                    <Bi
                                                        en="Thickness t [nm]"
                                                        zh="薄膜厚度 t [nm]"
                                                    />
                                                </span>
                                                <input
                                                    type="text"
                                                    inputMode="decimal"
                                                    value={filmThicknessNmText}
                                                    onInput={(e) =>
                                                        setFilmThicknessNmText(
                                                            (e.currentTarget as HTMLInputElement)
                                                                .value,
                                                        )
                                                    }
                                                    class="w-full font-mono tabular-nums text-xs px-2 py-1.5 border border-border rounded bg-background text-foreground"
                                                />
                                            </label>
                                        )}
                                    </div>
                                </div>
                            )}

                            <div class="flex items-end gap-2 flex-wrap">
                                <label class="text-xs space-y-1 flex-1 min-w-[8rem]">
                                    <span class="text-text-muted block">
                                        <Bi en="Measured Value" zh="实测数值" />
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={magValueText}
                                        onInput={(e) =>
                                            setMagValueText(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        class="w-full font-mono tabular-nums text-xs px-2 py-1.5 border border-border rounded bg-background text-foreground"
                                    />
                                </label>
                                <button
                                    type="submit"
                                    disabled={squidBusy}
                                    class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer shrink-0`}
                                >
                                    {squidBusy ? (
                                        <Bi en="Converting..." zh="换算中..." />
                                    ) : (
                                        <Bi en="Convert Magnetometry" zh="执行磁矩换算" />
                                    )}
                                </button>
                            </div>
                        </div>

                        {/* Right paired derivation & converted readout cell */}
                        <div class="border border-border rounded p-2.5 bg-background space-y-2 min-w-0">
                            <div class="flex items-center justify-between gap-2 flex-wrap">
                                <span class="font-mono text-xs font-bold">
                                    <Bi
                                        en="Converted Stoichiometry & SI M_s"
                                        zh="化学计量解析与 SI M_s 输出"
                                    />
                                </span>
                                {squidOutput?.valid &&
                                    squidOutput.M_s_A_m.status === 'ok' &&
                                    squidOutput.M_s_A_m.value !== null && (
                                        <div class="flex items-center gap-1.5 flex-wrap">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const v = squidOutput.M_s_A_m.value;
                                                    if (v !== null && v > 0) {
                                                        store.fields.M_s.setSiValue(v);
                                                    }
                                                }}
                                                class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs cursor-pointer`}
                                            >
                                                <Bi
                                                    en="Apply M_s to Notebook"
                                                    zh="将 M_s 填入计算器"
                                                />
                                            </button>
                                            {squidOutput.filmThickness_m.status === 'ok' &&
                                                squidOutput.filmThickness_m.value !== null && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            const tVal =
                                                                squidOutput.filmThickness_m.value;
                                                            if (tVal !== null && tVal > 0) {
                                                                store.fields.t.setSiValue(tVal);
                                                            }
                                                        }}
                                                        class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs cursor-pointer`}
                                                    >
                                                        <Bi en="Apply t" zh="填入厚度 t" />
                                                    </button>
                                                )}
                                        </div>
                                    )}
                            </div>

                            {parsedFormula === null && squidOutput === null ? (
                                <div class="text-xs text-text-muted">
                                    <Bi
                                        en="Enter a chemical formula and measured SQUID/VSM moment, then click Convert Magnetometry to derive molar mass, Bohr magnetons, XRD density, and continuum SI M_s."
                                        zh="输入化学式与 SQUID/VSM 实测磁矩并点击“执行磁矩换算”，即可自动推导 IUPAC 摩尔质量、玻尔磁子数、XRD 理论密度及连续介质 SI M_s。"
                                    />
                                </div>
                            ) : (
                                <div class="space-y-2 min-w-0">
                                    {parsedFormula && !parsedFormula.valid && (
                                        <p class="text-xs font-mono border border-foreground rounded p-2 m-0 break-words">
                                            [Formula Error] {parsedFormula.error}
                                        </p>
                                    )}
                                    {parsedFormula?.valid && (
                                        <div class="text-xs font-mono tabular-nums border border-border rounded p-2 space-y-1">
                                            <div>
                                                W_m ={' '}
                                                <strong>
                                                    {formatScalarValue(
                                                        parsedFormula.molarMass_g_mol.value,
                                                        6,
                                                    )}{' '}
                                                    g/mol
                                                </strong>{' '}
                                                ({parsedFormula.elements.length} elements)
                                            </div>
                                            <div class="text-[11px] text-text-muted flex flex-wrap gap-2">
                                                {parsedFormula.elements.map((el) => (
                                                    <span key={el.symbol}>
                                                        {el.symbol}
                                                        <sub>
                                                            {formatScalarValue(
                                                                el.countPerFormulaUnit,
                                                                4,
                                                            )}
                                                        </sub>
                                                        (Z={el.atomicNumber},{' '}
                                                        {el.massPercent.toFixed(1)} wt%)
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}

                                    {squidOutput && !squidOutput.valid && (
                                        <p class="text-xs font-mono border border-foreground rounded p-2 m-0 break-words">
                                            [Conversion Error] {squidOutput.error}
                                        </p>
                                    )}

                                    {squidOutput?.valid && (
                                        <div class="divide-y divide-border">
                                            <DerivedQuantityRow
                                                symbol="M_s"
                                                labelEn="Continuum Saturation Magnetization"
                                                labelZh="连续介质饱和磁化强度"
                                                formula="SI canonical / MuMax3 Msat"
                                                quantity={squidOutput.M_s_A_m}
                                                siUnit="A/m"
                                                engUnit="kA/m"
                                                preferEngineering={
                                                    store.unitSystem.value === 'engineering'
                                                }
                                            />
                                            <DerivedQuantityRow
                                                symbol="B_s"
                                                labelEn="Saturation Magnetic Induction"
                                                labelZh="饱和磁感应强度"
                                                formula="mu_0 * M_s"
                                                quantity={squidOutput.mu0_Ms_T}
                                                siUnit="T"
                                                engUnit="mT"
                                                preferEngineering={
                                                    store.unitSystem.value === 'engineering'
                                                }
                                            />
                                            <DerivedQuantityRow
                                                symbol="mu_fu"
                                                labelEn="Moment per Formula Unit"
                                                labelZh="单化学式磁矩"
                                                formula="M_mol / (N_A * mu_B)"
                                                quantity={squidOutput.mu_fu_bohr}
                                                siUnit="mu_B/f.u."
                                            />
                                            <DerivedQuantityRow
                                                symbol="mu_atom"
                                                labelEn="Moment per Magnetic Atom"
                                                labelZh="单磁性原子磁矩"
                                                formula="mu_fu / n_mag"
                                                quantity={squidOutput.mu_per_mag_atom_bohr}
                                                siUnit="mu_B/atom"
                                            />
                                            <DerivedQuantityRow
                                                symbol="M_mass"
                                                labelEn="Specific Mass Magnetization"
                                                labelZh="质量比磁化强度"
                                                formula="1 emu/g = 1 A*m^2/kg"
                                                quantity={squidOutput.M_mass_emu_g}
                                                siUnit="emu/g"
                                            />
                                            <DerivedQuantityRow
                                                symbol="rho_XRD"
                                                labelEn="Crystallographic XRD Density"
                                                labelZh="晶体学理论密度"
                                                formula="(Z_fu * W_m) / (N_A * V_uc)"
                                                quantity={squidOutput.rho_xrd_g_cm3}
                                                siUnit="g/cm^3"
                                            />
                                            {squidOutput.arealMoment_emu_cm2.status === 'ok' && (
                                                <DerivedQuantityRow
                                                    symbol="m/Area"
                                                    labelEn="Areal Dipole Density"
                                                    labelZh="面磁矩密度"
                                                    formula="M_s * t"
                                                    quantity={squidOutput.arealMoment_emu_cm2}
                                                    siUnit="emu/cm^2"
                                                />
                                            )}
                                        </div>
                                    )}

                                    {squidOutput && squidOutput.warnings.length > 0 && (
                                        <div class="border border-dashed border-foreground rounded p-2 text-xs font-mono space-y-1">
                                            {squidOutput.warnings.map((w, idx) => (
                                                <div key={idx} class="break-words">
                                                    [WARN] {w}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </form>
                </NotebookCell>
            )}
        </section>
    );
}
