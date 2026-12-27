/**
 * Workflow 5: Lab Data: Literature Presets, SQUID & Atomistic Bridge
 * (`src/components/calculator/v4/Workflow5LabDataBridge.tsx`).
 *
 * Level-2 Specialized Module with Focused Sub-Tool Navigation & Progressive Disclosure:
 * - 5A: Citation-Backed Materials Explorer (33 Bilingual Single-Source Presets)
 * - 5B: SQUID / VSM 118-Element Chemical Formula & Magnetometry Converter
 * - 5C: Multiscale Crystallographic Unit-Cell & DFT Atomistic-to-Continuum Spin Bridge
 */

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    DESIGN_CONTRACT,
    biCopy,
    convertExperimentalMagnetizationAsync,
    formatDisplayNumber,
    parseChemicalFormulaAsync,
    runAtomisticToContinuumAsync,
    runUnitCellMagnetizationAsync,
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
    AtomisticConvention,
    AtomisticOutput,
    HoneycombLengthMode,
    LatticeType,
    QuantityResult,
} from '../../../utils/micromag/types.ts';
import { MaterialsExplorerPanel } from './MaterialsExplorerPanel.tsx';
import { CollapsibleSection } from './SharedPrimitives.tsx';
import type { StudioDisclosureMode } from './types.ts';

const MEV_TO_JOULE = 1.602176634e-22;
const ANGSTROM_TO_M = 1e-10;
const ANGSTROM3_TO_M3 = 1e-30;

type Workflow5SubTab = 'presets-catalog' | 'squid-magnetometry' | 'atomistic-bridge';

export interface Workflow5LabDataBridgeProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: StudioDisclosureMode;
    readonly catalog: MaterialsExplorerCatalogSnapshot | null;
    readonly catalogLoading: boolean;
    readonly catalogError: string | null;
    readonly onLoadCatalog: () => void;
    readonly onJumpToWorkflow1: () => void;
}

export function Workflow5LabDataBridge(props: Workflow5LabDataBridgeProps): JSX.Element {
    const {
        store,
        disclosureMode,
        catalog,
        catalogLoading,
        catalogError,
        onLoadCatalog,
        onJumpToWorkflow1,
    } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const isWide = store.wideView.value;

    const [subTab, setSubTab] = useState<Workflow5SubTab>('presets-catalog');

    // 5B SQUID / VSM state
    const [showSquidAdvancedLocal, setShowSquidAdvancedLocal] = useState(false);
    const [formulaInput, setFormulaInput] = useState('Fe3GaTe2');
    const [manualWm, setManualWm] = useState('');
    const [nMagInput, setNMagInput] = useState('3');
    const [convMode, setConvMode] = useState<ExperimentalConversionMode>('mass-density');
    const [rhoInput, setRhoInput] = useState('6.81');
    const [zFuSquid, setZFuSquid] = useState('2');
    const [vUcA3Squid, setVUcA3Squid] = useState('222.5');
    const [areaMm2, setAreaMm2] = useState('4.0');
    const [useLayerThickness, setUseLayerThickness] = useState(false);
    const [filmThickNm, setFilmThickNm] = useState('10.0');
    const [vdwLayers, setVdwLayers] = useState('8');
    const [vdwMonolayerNm, setVdwMonolayerNm] = useState('0.81');
    const [magSource, setMagSource] =
        useState<ExperimentalMagneticInputSource>('M_mass_emu_g');
    const [magValue, setMagValue] = useState('55.2');
    const [parsedFormula, setParsedFormula] = useState<ParsedFormulaResult | null>(null);
    const [squidOut, setSquidOut] = useState<ExperimentalMagnetizationOutput | null>(null);
    const [squidApplied, setSquidApplied] = useState(false);

    // 5C Multiscale & Atomistic state
    const [showUnitCellDirectLocal, setShowUnitCellDirectLocal] = useState(false);
    const [ucZ, setUcZ] = useState('2');
    const [ucMuFu, setUcMuFu] = useState('5.1');
    const [ucVolA3, setUcVolA3] = useState('222.5');
    const [ucMsResult, setUcMsResult] = useState<QuantityResult | null>(null);

    const [lattice, setLattice] = useState<LatticeType>('honeycomb');
    const [honeycombMode, setHoneycombMode] = useState<HoneycombLengthMode>('lattice');
    const [atomConv, setAtomConv] = useState<AtomisticConvention>('half-sum');
    const [jMev, setJMev] = useState('12.5');
    const [dMev, setDMev] = useState('0.8');
    const [kuMev, setKuMev] = useState('0.35');
    const [muSBohr, setMuSBohr] = useState('2.1');
    const [aAngstrom, setAAngstrom] = useState('4.02');
    const [tzAngstrom, setTzAngstrom] = useState('8.1');
    const [atomOut, setAtomOut] = useState<AtomisticOutput | null>(null);
    const [atomApplied, setAtomApplied] = useState(false);

    const squidAdvancedOpen = isAdvanced || showSquidAdvancedLocal;
    const unitCellDirectOpen = isAdvanced || showUnitCellDirectLocal;

    const handleParseFormulaOnly = async (): Promise<void> => {
        const manualNum = manualWm.trim().length > 0 ? Number(manualWm) : undefined;
        const res = await parseChemicalFormulaAsync(formulaInput, manualNum);
        setParsedFormula(res);
        setShowSquidAdvancedLocal(true);
    };

    const handleConvertSquid = async (): Promise<void> => {
        const manualNum = manualWm.trim().length > 0 ? Number(manualWm) : undefined;
        const fRes = await parseChemicalFormulaAsync(formulaInput, manualNum);
        setParsedFormula(fRes);

        const numMagVal = Number(magValue);
        const req: ExperimentalMagnetizationInput = {
            mode: convMode,
            ...(formulaInput.trim().length > 0 ? { formula: formulaInput.trim() } : {}),
            ...(manualNum !== undefined && Number.isFinite(manualNum)
                ? { W_m_g_mol: manualNum }
                : {}),
            ...(nMagInput.trim().length > 0 && Number.isFinite(Number(nMagInput))
                ? { n_mag: Number(nMagInput) }
                : {}),
            ...(convMode === 'mass-density' && rhoInput.trim().length > 0
                ? { rho_g_cm3: Number(rhoInput) }
                : {}),
            ...(convMode === 'unit-cell'
                ? {
                      Z_fu: Number(zFuSquid),
                      V_uc_A3: Number(vUcA3Squid),
                      ...(rhoInput.trim().length > 0 ? { rho_g_cm3: Number(rhoInput) } : {}),
                  }
                : {}),
            ...(convMode === 'thin-film'
                ? {
                      area_m2: Number(areaMm2) * 1e-6,
                      ...(useLayerThickness
                          ? {
                                layerCount: Number(vdwLayers),
                                monolayerThickness_m: Number(vdwMonolayerNm) * 1e-9,
                            }
                          : {
                                thickness_m: Number(filmThickNm) * 1e-9,
                            }),
                  }
                : {}),
            [magSource]: numMagVal,
        };

        const out = await convertExperimentalMagnetizationAsync(req);
        setSquidOut(out);
    };

    const handleRunUnitCell = async (): Promise<void> => {
        const res = await runUnitCellMagnetizationAsync({
            Z_fu: Number(ucZ),
            mu_fu: Number(ucMuFu),
            V_uc: Number(ucVolA3) * ANGSTROM3_TO_M3,
        });
        setUcMsResult(res);
    };

    const handleRunAtomistic = async (): Promise<void> => {
        const res = await runAtomisticToContinuumAsync({
            lattice,
            convention: atomConv,
            J_J: Number(jMev) * MEV_TO_JOULE,
            d_J: Number(dMev) * MEV_TO_JOULE,
            k_u_J: Number(kuMev) * MEV_TO_JOULE,
            mu_s_bohr: Number(muSBohr),
            a: Number(aAngstrom) * ANGSTROM_TO_M,
            ...(lattice !== 'cubic' ? { t_z: Number(tzAngstrom) * ANGSTROM_TO_M } : {}),
            ...(lattice === 'honeycomb' ? { honeycombLengthMode: honeycombMode } : {}),
        });
        setAtomOut(res);
    };

    return (
        <div class="space-y-4 min-w-0">
            {/* Sub-Tool Selector Bar */}
            <div class="border border-border rounded bg-background p-3 flex items-center gap-2 flex-wrap">
                <button
                    type="button"
                    aria-pressed={subTab === 'presets-catalog'}
                    onClick={() => setSubTab('presets-catalog')}
                    class={`text-xs font-semibold px-3 py-1.5 rounded border transition-colors ${
                        subTab === 'presets-catalog'
                            ? 'bg-accent text-background border-accent'
                            : 'bg-surface text-foreground border-border hover:border-accent'
                    }`}
                >
                    <Bi
                        en="5A. Literature Presets (33)"
                        zh="5A. 文献材料预设库 (33)"
                    />
                </button>
                <button
                    type="button"
                    aria-pressed={subTab === 'squid-magnetometry'}
                    onClick={() => setSubTab('squid-magnetometry')}
                    class={`text-xs font-semibold px-3 py-1.5 rounded border transition-colors ${
                        subTab === 'squid-magnetometry'
                            ? 'bg-accent text-background border-accent'
                            : 'bg-surface text-foreground border-border hover:border-accent'
                    }`}
                >
                    <Bi
                        en="5B. SQUID / VSM Magnetometry"
                        zh="5B. SQUID / VSM 实验磁矩换算"
                    />
                </button>
                <button
                    type="button"
                    aria-pressed={subTab === 'atomistic-bridge'}
                    onClick={() => setSubTab('atomistic-bridge')}
                    class={`text-xs font-semibold px-3 py-1.5 rounded border transition-colors ${
                        subTab === 'atomistic-bridge'
                            ? 'bg-accent text-background border-accent'
                            : 'bg-surface text-foreground border-border hover:border-accent'
                    }`}
                >
                    <Bi
                        en="5C. DFT Atomistic & Unit-Cell Bridge"
                        zh="5C. 第一性原理与单胞磁矩桥接"
                    />
                </button>
            </div>

            {/* 5A: Materials Explorer (33 Bilingual Presets) */}
            {subTab === 'presets-catalog' ? (
                <MaterialsExplorerPanel
                    store={store}
                    catalog={catalog}
                    catalogLoading={catalogLoading}
                    catalogError={catalogError}
                    onLoadCatalog={onLoadCatalog}
                    onJumpToWorkflow1={onJumpToWorkflow1}
                />
            ) : null}

            {/* 5B: SQUID / VSM 118-Element Chemical Formula & Magnetometry Converter */}
            {subTab === 'squid-magnetometry' ? (
                <div class="space-y-4 min-w-0">
                    <section class="border border-border rounded bg-background p-4 space-y-4 min-w-0">
                        <div class="border-b border-border pb-3">
                            <h2 class="text-base font-bold m-0 text-foreground">
                                <Bi
                                    en="5B. SQUID / VSM 118-Element Formula & Magnetometry Converter"
                                    zh="5B. SQUID / VSM 118 元素化学式与实验磁矩双向换算器"
                                />
                            </h2>
                            <div class="text-xs text-text-muted">
                                <Bi
                                    en="Supports decimal stoichiometry and nested groups (e.g. Fe2.85GeTe2, Co(FeB)2, Y3Fe5O12) across mass-density, XRD unit-cell, and 2D flake paths."
                                    zh="支持非整比化学计量与嵌套括号（如 Fe2.85GeTe2、Co(FeB)2、Y3Fe5O12），涵盖体密度、XRD 晶胞与二维薄片三条换算路径。"
                                />
                            </div>
                        </div>

                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                void handleConvertSquid();
                            }}
                            class="space-y-3"
                        >
                            {/* Primary Conversion Inputs */}
                            <div
                                class={`grid grid-cols-1 sm:grid-cols-2 ${
                                    isWide ? 'xl:grid-cols-3' : ''
                                } gap-2.5 text-xs`}
                            >
                                <label class="border border-border rounded p-2.5 block space-y-1">
                                    <span class="text-text-muted block">
                                        <Bi
                                            en="Chemical Formula (H..Og)"
                                            zh="化学式 (支持 118 元素)"
                                        />
                                    </span>
                                    <input
                                        type="text"
                                        value={formulaInput}
                                        onInput={(e) =>
                                            setFormulaInput(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        class="w-full font-mono text-sm font-semibold px-2.5 py-1.5 rounded border border-border bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                    />
                                </label>

                                <label class="border border-border rounded p-2.5 block space-y-1">
                                    <span class="text-text-muted block">
                                        <Bi
                                            en="Volume Normalization Path"
                                            zh="体积归一化换算路径"
                                        />
                                    </span>
                                    <select
                                        value={convMode}
                                        onChange={(e) =>
                                            setConvMode(
                                                (e.currentTarget as HTMLSelectElement)
                                                    .value as ExperimentalConversionMode,
                                            )
                                        }
                                        class="w-full font-mono text-xs px-2.5 py-1.5 rounded border border-border bg-surface text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                    >
                                        <option value="mass-density">
                                            Path 1: Mass Density rho [g/cm^3]
                                        </option>
                                        <option value="unit-cell">
                                            Path 2: Unit Cell (Z_fu, V_uc [A^3])
                                        </option>
                                        <option value="thin-film">
                                            Path 3: Thin Film / 2D Flake
                                        </option>
                                        <option value="molar-only">
                                            Molar / Formula-Unit Only
                                        </option>
                                    </select>
                                </label>

                                <label class="border border-border rounded p-2.5 block space-y-1">
                                    <span class="text-text-muted block">
                                        <Bi
                                            en="Magnetic Atoms / f.u. (n_mag)"
                                            zh="每化学式磁性原子数 (n_mag)"
                                        />
                                    </span>
                                    <input
                                        type="text"
                                        value={nMagInput}
                                        onInput={(e) =>
                                            setNMagInput(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        class="w-full font-mono tabular-nums text-sm font-semibold px-2.5 py-1.5 rounded border border-border bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                    />
                                </label>
                            </div>

                            {/* Path-Specific Geometry & Unified Measured Quantity Composite Control */}
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                                {convMode === 'mass-density' ? (
                                    <label class="border border-border rounded p-2.5 block space-y-1">
                                        <span class="text-text-muted block">
                                            <Bi
                                                en="Density rho [g/cm^3]"
                                                zh="体质量密度 rho [g/cm^3]"
                                            />
                                        </span>
                                        <input
                                            type="text"
                                            value={rhoInput}
                                            onInput={(e) =>
                                                setRhoInput(
                                                    (e.currentTarget as HTMLInputElement).value,
                                                )
                                            }
                                            class="w-full font-mono tabular-nums text-sm font-semibold px-2.5 py-1.5 rounded border border-border bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                        />
                                    </label>
                                ) : null}

                                {convMode === 'unit-cell' ? (
                                    <>
                                        <label class="border border-border rounded p-2.5 block space-y-1">
                                            <span class="text-text-muted block">
                                                <Bi
                                                    en="Formula Units Z_fu"
                                                    zh="单胞化学式数 Z_fu"
                                                />
                                            </span>
                                            <input
                                                type="text"
                                                value={zFuSquid}
                                                onInput={(e) =>
                                                    setZFuSquid(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full font-mono tabular-nums text-sm font-semibold px-2.5 py-1.5 rounded border border-border bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                            />
                                        </label>
                                        <label class="border border-border rounded p-2.5 block space-y-1">
                                            <span class="text-text-muted block">
                                                <Bi
                                                    en="Unit-Cell Volume V_uc [A^3]"
                                                    zh="晶胞体积 V_uc [A^3]"
                                                />
                                            </span>
                                            <input
                                                type="text"
                                                value={vUcA3Squid}
                                                onInput={(e) =>
                                                    setVUcA3Squid(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full font-mono tabular-nums text-sm font-semibold px-2.5 py-1.5 rounded border border-border bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                            />
                                        </label>
                                    </>
                                ) : null}

                                {convMode === 'thin-film' ? (
                                    <>
                                        <label class="border border-border rounded p-2.5 block space-y-1">
                                            <span class="text-text-muted block">
                                                <Bi
                                                    en="Sample Area [mm^2]"
                                                    zh="薄膜面积 [mm^2]"
                                                />
                                            </span>
                                            <input
                                                type="text"
                                                value={areaMm2}
                                                onInput={(e) =>
                                                    setAreaMm2(
                                                        (e.currentTarget as HTMLInputElement).value,
                                                    )
                                                }
                                                class="w-full font-mono tabular-nums text-sm font-semibold px-2.5 py-1.5 rounded border border-border bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                            />
                                        </label>
                                        <div
                                            class={`border border-border rounded p-2.5 space-y-1.5 ${
                                                useLayerThickness ? 'sm:col-span-2' : ''
                                            }`}
                                        >
                                            <label class="inline-flex items-center gap-1.5 text-text-muted cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={useLayerThickness}
                                                    onChange={(e) =>
                                                        setUseLayerThickness(
                                                            (e.currentTarget as HTMLInputElement)
                                                                .checked,
                                                        )
                                                    }
                                                />
                                                <Bi
                                                    en="2D vdW Layer Count Mode"
                                                    zh="二维范德瓦尔斯层数模式"
                                                />
                                            </label>
                                            {useLayerThickness ? (
                                                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                    <input
                                                        type="text"
                                                        aria-label="vdW layer count"
                                                        placeholder="Layers N"
                                                        value={vdwLayers}
                                                        onInput={(e) =>
                                                            setVdwLayers(
                                                                (
                                                                    e.currentTarget as HTMLInputElement
                                                                ).value,
                                                            )
                                                        }
                                                        class="w-full min-w-0 font-mono tabular-nums text-sm font-semibold px-2.5 py-1.5 rounded border border-border bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                                    />
                                                    <input
                                                        type="text"
                                                        aria-label="Monolayer thickness nm"
                                                        placeholder="t_1L [nm]"
                                                        value={vdwMonolayerNm}
                                                        onInput={(e) =>
                                                            setVdwMonolayerNm(
                                                                (
                                                                    e.currentTarget as HTMLInputElement
                                                                ).value,
                                                            )
                                                        }
                                                        class="w-full min-w-0 font-mono tabular-nums text-sm font-semibold px-2.5 py-1.5 rounded border border-border bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                                    />
                                                </div>
                                            ) : (
                                                <input
                                                    type="text"
                                                    aria-label="Film thickness nm"
                                                    value={filmThickNm}
                                                    onInput={(e) =>
                                                        setFilmThickNm(
                                                            (e.currentTarget as HTMLInputElement)
                                                                .value,
                                                        )
                                                    }
                                                    class="w-full font-mono tabular-nums text-sm font-semibold px-2.5 py-1.5 rounded border border-border bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                                />
                                            )}
                                        </div>
                                    </>
                                ) : null}

                                {/* Unified Measured Magnetic Value + Source Unit Composite Control */}
                                <div class="border border-border rounded p-2.5 space-y-1 sm:col-span-2">
                                    <label
                                        htmlFor="v4-squid-val"
                                        class="text-text-muted block"
                                    >
                                        <Bi
                                            en="Measured Experimental Magnetization & Unit"
                                            zh="输入实验测量磁化数值与对应量纲"
                                        />
                                    </label>
                                    <div class="flex flex-col sm:flex-row items-stretch rounded border border-border overflow-hidden">
                                        <input
                                            id="v4-squid-val"
                                            type="text"
                                            value={magValue}
                                            onInput={(e) =>
                                                setMagValue(
                                                    (e.currentTarget as HTMLInputElement).value,
                                                )
                                            }
                                            class="min-w-0 flex-1 font-mono tabular-nums text-sm font-semibold px-2.5 py-1.5 bg-background text-foreground border-0"
                                        />
                                        <select
                                            aria-label="Measured magnetic quantity unit"
                                            value={magSource}
                                            onChange={(e) =>
                                                setMagSource(
                                                    (e.currentTarget as HTMLSelectElement)
                                                        .value as ExperimentalMagneticInputSource,
                                                )
                                            }
                                            class="font-mono text-xs px-2.5 py-1.5 border-t sm:border-t-0 sm:border-l border-border bg-surface text-foreground"
                                        >
                                            <option value="M_mass_emu_g">
                                                M_mass [emu/g == A*m^2/kg]
                                            </option>
                                            <option value="mu_fu_bohr">
                                                mu_fu [mu_B / formula unit]
                                            </option>
                                            <option value="mu_atom_bohr">
                                                mu_atom [mu_B / mag. atom]
                                            </option>
                                            <option value="M_mol_emu_mol">
                                                M_mol [emu / mol]
                                            </option>
                                            <option value="m_total_emu">
                                                m_total [emu] (Path 3 Film)
                                            </option>
                                            <option value="M_s_emu_cm3">
                                                M_s [emu / cm^3]
                                            </option>
                                            <option value="M_s_A_m">M_s [A / m] (SI)</option>
                                            <option value="mu0_Ms_T">
                                                B_s = mu_0 * M_s [T]
                                            </option>
                                            <option value="fourPiMs_G">4 * pi * M_s [G]</option>
                                        </select>
                                    </div>
                                </div>
                            </div>

                            <div class="flex items-center gap-2 flex-wrap">
                                <button
                                    type="button"
                                    onClick={() => void handleConvertSquid()}
                                    class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs`}
                                >
                                    <Bi
                                        en="Convert SQUID / VSM Magnetization"
                                        zh="执行 SQUID / VSM 磁化换算"
                                    />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => void handleParseFormulaOnly()}
                                    class={`${DESIGN_CONTRACT.secondaryButtonClass} text-xs`}
                                >
                                    <Bi
                                        en="Inspect 118-Element Molar Mass"
                                        zh="查看元素摩尔质量占比"
                                    />
                                </button>
                            </div>
                        </form>

                        {/* 3-Tier Tabular Conversion Results */}
                        {squidOut !== null ? (
                            <div class="border border-border rounded p-3.5 space-y-3 text-xs">
                                {squidOut.valid ? (
                                    <>
                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                            <strong class="font-bold text-foreground">
                                                <Bi
                                                    en="Converted Continuum & Atomic Magnetometry Outputs"
                                                    zh="连续介质微磁学与原子磁矩双向换算结果"
                                                />
                                            </strong>
                                            {squidOut.M_s_A_m.status === 'ok' &&
                                            squidOut.M_s_A_m.value !== null ? (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        store.fields.M_s.setSiValue(
                                                            squidOut.M_s_A_m.value!,
                                                        );
                                                        setSquidApplied(true);
                                                        setTimeout(
                                                            () => setSquidApplied(false),
                                                            1800,
                                                        );
                                                    }}
                                                    class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs`}
                                                >
                                                    {squidApplied ? (
                                                        <Bi
                                                            en="Applied M_s to Studio Store"
                                                            zh="已写入主工作室 M_s"
                                                        />
                                                    ) : (
                                                        <Bi
                                                            en="Apply Converted M_s to Store"
                                                            zh="应用换算 M_s 至主工作室"
                                                        />
                                                    )}
                                                </button>
                                            ) : null}
                                        </div>

                                        <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                            <div class="border border-border rounded p-2.5 space-y-1">
                                                <span class="text-text-muted block">
                                                    MuMax3 M_s
                                                </span>
                                                <div class="font-mono tabular-nums text-base font-bold text-foreground">
                                                    {squidOut.M_s_A_m.value !== null
                                                        ? formatDisplayNumber(
                                                              Number(
                                                                  squidOut.M_s_A_m.value.toPrecision(
                                                                      5,
                                                                  ),
                                                              ),
                                                          )
                                                        : 'N/A'}
                                                    <span class="text-xs font-normal text-text-muted ml-1">
                                                        A/m
                                                    </span>
                                                </div>
                                            </div>
                                            <div class="border border-border rounded p-2.5 space-y-1">
                                                <span class="text-text-muted block">
                                                    Volume M_s
                                                </span>
                                                <div class="font-mono tabular-nums text-base font-bold text-foreground">
                                                    {squidOut.M_s_emu_cm3.value !== null
                                                        ? squidOut.M_s_emu_cm3.value.toFixed(3)
                                                        : 'N/A'}
                                                    <span class="text-xs font-normal text-text-muted ml-1">
                                                        kA/m
                                                    </span>
                                                </div>
                                            </div>
                                            <div class="border border-border rounded p-2.5 space-y-1">
                                                <span class="text-text-muted block">
                                                    Induction mu_0*M_s
                                                </span>
                                                <div class="font-mono tabular-nums text-base font-bold text-foreground">
                                                    {squidOut.mu0_Ms_T.value !== null
                                                        ? squidOut.mu0_Ms_T.value.toFixed(4)
                                                        : 'N/A'}
                                                    <span class="text-xs font-normal text-text-muted ml-1">
                                                        T
                                                    </span>
                                                </div>
                                            </div>
                                            <div class="border border-border rounded p-2.5 space-y-1">
                                                <span class="text-text-muted block">
                                                    Formula-Unit Moment
                                                </span>
                                                <div class="font-mono tabular-nums text-base font-bold text-foreground">
                                                    {squidOut.mu_fu_bohr.value !== null
                                                        ? squidOut.mu_fu_bohr.value.toFixed(4)
                                                        : 'N/A'}
                                                    <span class="text-xs font-normal text-text-muted ml-1">
                                                        mu_B/f.u.
                                                    </span>
                                                </div>
                                            </div>
                                            <div class="border border-border rounded p-2.5 space-y-1">
                                                <span class="text-text-muted block">
                                                    Atomic Moment
                                                </span>
                                                <div class="font-mono tabular-nums text-base font-bold text-foreground">
                                                    {squidOut.mu_per_mag_atom_bohr.value !== null
                                                        ? squidOut.mu_per_mag_atom_bohr.value.toFixed(
                                                              4,
                                                          )
                                                        : 'N/A'}
                                                    <span class="text-xs font-normal text-text-muted ml-1">
                                                        mu_B/atom
                                                    </span>
                                                </div>
                                            </div>
                                            <div class="border border-border rounded p-2.5 space-y-1">
                                                <span class="text-text-muted block">
                                                    Specific Moment
                                                </span>
                                                <div class="font-mono tabular-nums text-base font-bold text-foreground">
                                                    {squidOut.M_mass_emu_g.value !== null
                                                        ? squidOut.M_mass_emu_g.value.toFixed(3)
                                                        : 'N/A'}
                                                    <span class="text-xs font-normal text-text-muted ml-1">
                                                        emu/g
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        {squidOut.warnings.length > 0 ? (
                                            <div class="font-mono text-accent space-y-0.5">
                                                {squidOut.warnings.map((w, idx) => (
                                                    <div key={idx}>[WARN] {w}</div>
                                                ))}
                                            </div>
                                        ) : null}
                                    </>
                                ) : (
                                    <div role="alert" class="font-mono text-accent">
                                        [CONVERSION ERROR] {squidOut.error}
                                    </div>
                                )}
                            </div>
                        ) : null}
                    </section>

                    {/* Collapsible Stoichiometry Override & 118-Element Molar Mass Breakdown */}
                    <CollapsibleSection
                        title={biCopy(
                            'Manual Molar Mass Override & 118-Element Composition Breakdown',
                            '手动摩尔质量覆盖与 118 元素质量百分比构成',
                        )}
                        badgeText={
                            parsedFormula?.valid && parsedFormula.molarMass_g_mol.value !== null
                                ? `${parsedFormula.molarMass_g_mol.value.toFixed(2)} g/mol`
                                : 'IUPAC'
                        }
                        open={squidAdvancedOpen}
                        onToggle={() => setShowSquidAdvancedLocal(!squidAdvancedOpen)}
                    >
                        <label class="border border-border rounded p-2.5 block space-y-1 text-xs max-w-sm">
                            <span class="text-text-muted block">
                                <Bi
                                    en="Manual Molar Mass Override W_m [g/mol]"
                                    zh="手动覆盖摩尔质量 W_m [g/mol]（留空则按 IUPAC 自动计算）"
                                />
                            </span>
                            <input
                                type="text"
                                value={manualWm}
                                placeholder="Auto from IUPAC atomic weights"
                                onInput={(e) =>
                                    setManualWm((e.currentTarget as HTMLInputElement).value)
                                }
                                class="w-full font-mono tabular-nums text-sm font-semibold px-2.5 py-1.5 rounded border border-border bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                            />
                        </label>

                        {parsedFormula !== null ? (
                            <div class="border border-border rounded p-3 space-y-2 text-xs font-mono tabular-nums">
                                {parsedFormula.valid ? (
                                    <>
                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                            <strong class="text-foreground">
                                                Formula: {parsedFormula.formula} | W_m ={' '}
                                                {parsedFormula.molarMass_g_mol.value?.toFixed(4)}{' '}
                                                g/mol
                                            </strong>
                                            <span class="text-text-muted">
                                                Atoms/f.u. ={' '}
                                                {parsedFormula.totalAtomsPerFormulaUnit.value}
                                            </span>
                                        </div>
                                        <div class="flex items-center gap-2 flex-wrap">
                                            {parsedFormula.elements.map((el) => (
                                                <span
                                                    key={el.symbol}
                                                    class="px-2 py-0.5 border border-border rounded text-foreground"
                                                >
                                                    {el.symbol} (Z={el.atomicNumber}): x
                                                    {el.countPerFormulaUnit} (
                                                    {el.massPercent.toFixed(2)} wt%)
                                                </span>
                                            ))}
                                        </div>
                                    </>
                                ) : (
                                    <div role="alert" class="text-accent">
                                        [FORMULA ERROR] {parsedFormula.error}
                                    </div>
                                )}
                            </div>
                        ) : null}
                    </CollapsibleSection>
                </div>
            ) : null}

            {/* 5C: Multiscale Unit-Cell & Atomistic-to-Continuum Bridge */}
            {subTab === 'atomistic-bridge' ? (
                <div class="space-y-4 min-w-0">
                    <section class="border border-border rounded bg-background p-4 space-y-4 min-w-0">
                        <div class="border-b border-border pb-3">
                            <h2 class="text-base font-bold m-0 text-foreground">
                                <Bi
                                    en="5C. DFT Atomistic-to-Continuum Spin Hamiltonian Bridge"
                                    zh="5C. 第一性原理 (DFT) 原子自旋哈密顿量连续化桥接"
                                />
                            </h2>
                            <div class="text-xs text-text-muted">
                                <Bi
                                    en="Map Heisenberg J, DMI vector d, and on-site k_u [meV] into continuum (M_s, A_ex, K_u1, D) with explicit VAMPIRE half-sum vs UppASD double-sum conventions."
                                    zh="区分 VAMPIRE 半和约定 (1/2) 与无 1/2 双重求和约定，将 J、d、k_u [meV] 映射为连续微磁学常数。"
                                />
                            </div>
                        </div>

                        <div
                            class={`grid grid-cols-1 sm:grid-cols-2 ${
                                isWide ? 'xl:grid-cols-3' : ''
                            } gap-2.5 text-xs font-mono tabular-nums`}
                        >
                            <label class="border border-border rounded p-2.5 block space-y-1">
                                <span class="font-sans text-text-muted block">
                                    <Bi en="Lattice" zh="晶格类型" />
                                </span>
                                <select
                                    value={lattice}
                                    onChange={(e) =>
                                        setLattice(
                                            (e.currentTarget as HTMLSelectElement)
                                                .value as LatticeType,
                                        )
                                    }
                                    class="w-full px-2 py-1.5 border border-border rounded bg-surface text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                >
                                    <option value="honeycomb">2D Honeycomb</option>
                                    <option value="triangular">2D Triangular</option>
                                    <option value="square">2D Square</option>
                                    <option value="cubic">3D Simple Cubic</option>
                                </select>
                            </label>

                            <label class="border border-border rounded p-2.5 block space-y-1">
                                <span class="font-sans text-text-muted block">
                                    <Bi en="Pair Summation Convention" zh="自旋对求和约定" />
                                </span>
                                <select
                                    value={atomConv}
                                    onChange={(e) =>
                                        setAtomConv(
                                            (e.currentTarget as HTMLSelectElement)
                                                .value as AtomisticConvention,
                                        )
                                    }
                                    class="w-full px-2 py-1.5 border border-border rounded bg-surface text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                >
                                    <option value="half-sum">
                                        Half-Sum -(1/2) sum J s_i.s_j
                                    </option>
                                    <option value="unique-bond">
                                        Unique Bonds -sum_&lt;ij&gt; J
                                    </option>
                                    <option value="double-sum">
                                        Double-Sum -sum_{'{i!=j}'} J (2x)
                                    </option>
                                </select>
                            </label>

                            {lattice === 'honeycomb' ? (
                                <label class="border border-border rounded p-2.5 block space-y-1">
                                    <span class="font-sans text-text-muted block">
                                        <Bi
                                            en="Honeycomb Length Definition"
                                            zh="蜂窝晶格长度定义"
                                        />
                                    </span>
                                    <select
                                        value={honeycombMode}
                                        onChange={(e) =>
                                            setHoneycombMode(
                                                (e.currentTarget as HTMLSelectElement)
                                                    .value as HoneycombLengthMode,
                                            )
                                        }
                                        class="w-full px-2 py-1.5 border border-border rounded bg-surface text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                    >
                                        <option value="lattice">Bravais a_lat [A]</option>
                                        <option value="bond">NN Bond r_nn [A]</option>
                                    </select>
                                </label>
                            ) : null}

                            <label class="border border-border rounded p-2.5 block space-y-1">
                                <span class="font-sans text-text-muted block">
                                    <Bi en="Exchange J [meV]" zh="交换积分 J [meV]" />
                                </span>
                                <input
                                    type="text"
                                    value={jMev}
                                    onInput={(e) =>
                                        setJMev((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full text-sm font-semibold px-2.5 py-1.5 border border-border rounded bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                />
                            </label>

                            <label class="border border-border rounded p-2.5 block space-y-1">
                                <span class="font-sans text-text-muted block">
                                    <Bi en="DMI d [meV]" zh="原子 DMI d [meV]" />
                                </span>
                                <input
                                    type="text"
                                    value={dMev}
                                    onInput={(e) =>
                                        setDMev((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full text-sm font-semibold px-2.5 py-1.5 border border-border rounded bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                />
                            </label>

                            <label class="border border-border rounded p-2.5 block space-y-1">
                                <span class="font-sans text-text-muted block">
                                    <Bi en="On-Site k_u [meV]" zh="单格点各向异性 k_u [meV]" />
                                </span>
                                <input
                                    type="text"
                                    value={kuMev}
                                    onInput={(e) =>
                                        setKuMev((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full text-sm font-semibold px-2.5 py-1.5 border border-border rounded bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                />
                            </label>

                            <label class="border border-border rounded p-2.5 block space-y-1">
                                <span class="font-sans text-text-muted block">
                                    <Bi en="Site Moment mu_s [mu_B]" zh="格点磁矩 mu_s [mu_B]" />
                                </span>
                                <input
                                    type="text"
                                    value={muSBohr}
                                    onInput={(e) =>
                                        setMuSBohr((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full text-sm font-semibold px-2.5 py-1.5 border border-border rounded bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                />
                            </label>

                            <label class="border border-border rounded p-2.5 block space-y-1">
                                <span class="font-sans text-text-muted block">
                                    <Bi en="Length a [Angstrom]" zh="晶格常数 a [Angstrom]" />
                                </span>
                                <input
                                    type="text"
                                    value={aAngstrom}
                                    onInput={(e) =>
                                        setAAngstrom((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full text-sm font-semibold px-2.5 py-1.5 border border-border rounded bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                />
                            </label>

                            {lattice !== 'cubic' ? (
                                <label class="border border-border rounded p-2.5 block space-y-1">
                                    <span class="font-sans text-text-muted block">
                                        <Bi
                                            en="Layer Spacing t_z [Angstrom]"
                                            zh="层间距 t_z [Angstrom]"
                                        />
                                    </span>
                                    <input
                                        type="text"
                                        value={tzAngstrom}
                                        onInput={(e) =>
                                            setTzAngstrom(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        class="w-full text-sm font-semibold px-2.5 py-1.5 border border-border rounded bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                    />
                                </label>
                            ) : null}
                        </div>

                        <button
                            type="button"
                            onClick={() => void handleRunAtomistic()}
                            class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs`}
                        >
                            <Bi
                                en="Convert Atomistic Hamiltonian to Continuum Parameters"
                                zh="将原子自旋哈密顿量映射为连续介质微磁学参数"
                            />
                        </button>

                        {atomOut !== null && atomOut.valid ? (
                            <div class="border-t border-dotted border-border pt-3 space-y-3 text-xs">
                                <div class="flex items-center justify-between gap-2 flex-wrap font-mono tabular-nums">
                                    <span class="text-text-muted">
                                        {atomOut.hamiltonianEquation} | z ={' '}
                                        {atomOut.coordinationNumber}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (
                                                atomOut.M_s.value !== null &&
                                                atomOut.M_s.value > 0
                                            ) {
                                                store.fields.M_s.setSiValue(atomOut.M_s.value);
                                            }
                                            if (
                                                atomOut.A_ex.value !== null &&
                                                atomOut.A_ex.value > 0
                                            ) {
                                                store.fields.A_ex.setSiValue(atomOut.A_ex.value);
                                            }
                                            if (atomOut.K_u1.value !== null) {
                                                store.fields.K_u1.setSiValue(atomOut.K_u1.value);
                                            }
                                            if (atomOut.D.value !== null) {
                                                store.fields.D_ind.setSiValue(atomOut.D.value);
                                            }
                                            setAtomApplied(true);
                                            setTimeout(() => setAtomApplied(false), 1800);
                                        }}
                                        class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs font-sans`}
                                    >
                                        {atomApplied ? (
                                            <Bi
                                                en="Applied (M_s, A_ex, K_u1, D_ind) to Store"
                                                zh="已同步全部四项连续参数至主工作室"
                                            />
                                        ) : (
                                            <Bi
                                                en="Apply Continuum Tuple to Studio Store"
                                                zh="应用连续参数组至主工作室"
                                            />
                                        )}
                                    </button>
                                </div>

                                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                    <div class="border border-border rounded p-2.5 space-y-1">
                                        <span class="text-text-muted block">M_s</span>
                                        <div class="font-mono tabular-nums text-base font-bold text-foreground">
                                            {atomOut.M_s.value !== null
                                                ? (atomOut.M_s.value * 1e-3).toFixed(2)
                                                : 'N/A'}
                                            <span class="text-xs font-normal text-text-muted ml-1">
                                                kA/m
                                            </span>
                                        </div>
                                    </div>
                                    <div class="border border-border rounded p-2.5 space-y-1">
                                        <span class="text-text-muted block">A_ex</span>
                                        <div class="font-mono tabular-nums text-base font-bold text-foreground">
                                            {atomOut.A_ex.value !== null
                                                ? (atomOut.A_ex.value * 1e12).toFixed(3)
                                                : 'N/A'}
                                            <span class="text-xs font-normal text-text-muted ml-1">
                                                pJ/m
                                            </span>
                                        </div>
                                    </div>
                                    <div class="border border-border rounded p-2.5 space-y-1">
                                        <span class="text-text-muted block">K_u1</span>
                                        <div class="font-mono tabular-nums text-base font-bold text-foreground">
                                            {atomOut.K_u1.value !== null
                                                ? (atomOut.K_u1.value * 1e-3).toFixed(2)
                                                : 'N/A'}
                                            <span class="text-xs font-normal text-text-muted ml-1">
                                                kJ/m^3
                                            </span>
                                        </div>
                                    </div>
                                    <div class="border border-border rounded p-2.5 space-y-1">
                                        <span class="text-text-muted block">D</span>
                                        <div class="font-mono tabular-nums text-base font-bold text-foreground">
                                            {atomOut.D.value !== null
                                                ? (atomOut.D.value * 1e3).toFixed(3)
                                                : 'N/A'}
                                            <span class="text-xs font-normal text-text-muted ml-1">
                                                mJ/m^2
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ) : null}
                    </section>

                    {/* Collapsible Direct Crystallographic Unit-Cell M_s Calculator */}
                    <CollapsibleSection
                        title={biCopy(
                            'Direct Crystallographic Unit-Cell Magnetization M_s = Z_fu * mu_fu * mu_B / V_uc',
                            '晶体学单胞饱和磁化直算工具 M_s = Z_fu * mu_fu * mu_B / V_uc',
                        )}
                        badgeText="UNIT CELL"
                        open={unitCellDirectOpen}
                        onToggle={() => setShowUnitCellDirectLocal(!unitCellDirectOpen)}
                    >
                        <div
                            class={`grid grid-cols-1 sm:grid-cols-2 ${
                                isWide ? 'xl:grid-cols-4' : ''
                            } gap-2.5 items-end text-xs font-mono tabular-nums`}
                        >
                            <label class="block space-y-1">
                                <span class="font-sans text-text-muted block">
                                    <Bi en="Formula Units Z_fu" zh="化学式数 Z_fu" />
                                </span>
                                <input
                                    type="text"
                                    value={ucZ}
                                    onInput={(e) =>
                                        setUcZ((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full text-sm font-semibold px-2.5 py-1.5 border border-border rounded bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                />
                            </label>
                            <label class="block space-y-1">
                                <span class="font-sans text-text-muted block">
                                    <Bi en="Moment mu_fu [mu_B]" zh="单式磁矩 mu_fu [mu_B]" />
                                </span>
                                <input
                                    type="text"
                                    value={ucMuFu}
                                    onInput={(e) =>
                                        setUcMuFu((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full text-sm font-semibold px-2.5 py-1.5 border border-border rounded bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                />
                            </label>
                            <label class="block space-y-1">
                                <span class="font-sans text-text-muted block">
                                    <Bi en="Volume V_uc [Angstrom^3]" zh="晶胞体积 V_uc [A^3]" />
                                </span>
                                <input
                                    type="text"
                                    value={ucVolA3}
                                    onInput={(e) =>
                                        setUcVolA3((e.currentTarget as HTMLInputElement).value)
                                    }
                                    class="w-full text-sm font-semibold px-2.5 py-1.5 border border-border rounded bg-background text-foreground focus-visible:outline-2 focus-visible:outline-dashed focus-visible:outline-accent"
                                />
                            </label>
                            <button
                                type="button"
                                onClick={() => void handleRunUnitCell()}
                                class={`${DESIGN_CONTRACT.secondaryButtonClass} font-sans text-xs`}
                            >
                                <Bi en="Compute Unit-Cell M_s" zh="计算单胞 M_s" />
                            </button>
                        </div>

                        {ucMsResult !== null ? (
                            <div class="flex items-center justify-between gap-2 flex-wrap font-mono tabular-nums text-xs pt-1">
                                <span class="text-foreground">
                                    M_s ={' '}
                                    {ucMsResult.status === 'ok' && ucMsResult.value !== null
                                        ? `${formatDisplayNumber(Number(ucMsResult.value.toPrecision(5)))} A/m (${(ucMsResult.value * 1e-3).toFixed(2)} kA/m)`
                                        : (ucMsResult.reason ?? 'Invalid')}
                                </span>
                                {ucMsResult.status === 'ok' && ucMsResult.value !== null ? (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            store.fields.M_s.setSiValue(ucMsResult.value!)
                                        }
                                        class={`${DESIGN_CONTRACT.primaryCtaClass} text-xs font-sans`}
                                    >
                                        <Bi en="Apply M_s to Store" zh="写入主工作室 M_s" />
                                    </button>
                                ) : null}
                            </div>
                        ) : null}
                    </CollapsibleSection>
                </div>
            ) : null}
        </div>
    );
}
