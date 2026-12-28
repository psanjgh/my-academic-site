/**
 * Sub-Module: 118-Element SQUID / VSM Experimental Magnetometry Converter
 * (`src/components/calculator/final/SubLabSquidConverter.tsx`).
 *
 * - Converts emu/g, emu/mol, Bohr magnetons per f.u. or magnetic atom, thin-film emu
 *   dipole moment, and Gaussian `4*pi*M_s` into authoritative SI `M_s` [A/m].
 * - Provides a one-click cross-link to the DFT / Unit-Cell Lattice `M_s` converter so
 *   both experimental and crystallographic `M_s` workflows are seamlessly connected.
 * - Disambiguates the two apply buttons (`Apply to Core & Return ->` vs
 *   `Apply Only (Stay Here)`) with clear inline confirmation feedback.
 * - Zero `U+2014` em-dashes, zero raw ASCII math leaks.
 */

import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Bi, biCopy, pickBilingual } from '../../../utils/calculator/bi.ts';
import {
    convertExperimentalMagnetizationAsync,
    parseChemicalFormulaAsync,
} from '../../../utils/calculator/lazyEngines.ts';
import { localeSignal } from '../../../utils/calculator/runtime.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import { formatSiScientificNumber } from '../../../utils/calculator/units.ts';
import type {
    ExperimentalConversionMode,
    ExperimentalMagneticInputSource,
    ExperimentalMagnetizationInput,
    ExperimentalMagnetizationOutput,
    ParsedFormulaResult,
} from '../../../utils/micromag/experiment.ts';
import {
    BTN_PRIMARY,
    BTN_SECONDARY,
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalKpiBox,
    StandaloneInfoPopover,
} from './FinalPrimitives.tsx';
import { ChemUnit, MathSym, RichBiProse, type DerivedInfoId } from './MathTokens.tsx';
import {
    formatQuantityForDisplay,
    formatScalarReadout,
    type FinalDisclosureMode,
    type ParamConverterFocusRequest,
} from './finalTypes.ts';

export interface SubLabSquidConverterProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly onReturnToCore?: () => void;
    readonly onSwitchToLatticeMs?: () => void;
    readonly focusRequest?: ParamConverterFocusRequest | null;
}

const CONV_MODE_NODE: Readonly<Record<ExperimentalConversionMode, ComponentChildren>> =
    Object.freeze({
        'unit-cell': (
            <>
                <Bi en="Unit Cell (" zh="晶胞体积 (" />
                <MathSym symbol="Z_fu" />, <MathSym symbol="V_uc" />)
            </>
        ),
        'mass-density': (
            <>
                <Bi en="Mass Density (" zh="质量密度 (" />
                <MathSym symbol="rho" />)
            </>
        ),
        'thin-film': <Bi en="Thin Film (A, t)" zh="薄膜体积模式" />,
        'molar-only': <Bi en="Molar Only" zh="纯摩尔磁矩" />,
    });

function parseOptPositive(raw: string): number | undefined {
    const t = raw.trim();
    if (!t) return undefined;
    const n = Number(t);
    return Number.isFinite(n) && n > 0 ? n : undefined;
}

function parseOptNonNegative(raw: string): number | undefined {
    const t = raw.trim();
    if (!t) return undefined;
    const n = Number(t);
    return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function SquidInputCell(props: {
    readonly id: string;
    readonly infoId?: DerivedInfoId;
    readonly labelEn: string;
    readonly labelZh: string;
    readonly symbolBadge?: string;
    readonly unit?: string;
    readonly value: string;
    readonly inputMode?: 'text' | 'decimal';
    readonly highlighted?: boolean;
    readonly onInput: (val: string) => void;
}): JSX.Element {
    return (
        <div
            class={`p-2.5 space-y-1 min-w-0 bg-background ${
                props.highlighted ? 'cf-target-highlight' : ''
            }`}
        >
            <div class="flex items-center justify-between gap-1.5 flex-wrap min-w-0">
                <span class="inline-flex items-center gap-1.5 flex-wrap min-w-0">
                    <label for={props.id} class="cf-label text-text-muted cursor-pointer">
                        <Bi en={props.labelEn} zh={props.labelZh} />
                        {props.symbolBadge ? (
                            <>
                                {' '}
                                (<MathSym symbol={props.symbolBadge} />)
                            </>
                        ) : null}
                    </label>
                    {props.infoId !== undefined ? (
                        <StandaloneInfoPopover
                            infoId={props.infoId}
                            symbolForAria={props.labelEn}
                        />
                    ) : null}
                </span>
                {props.unit ? <ChemUnit unit={props.unit} className="text-text-muted" /> : null}
            </div>
            <input
                id={props.id}
                type="text"
                inputMode={props.inputMode ?? 'decimal'}
                value={props.value}
                onInput={(e) => props.onInput((e.currentTarget as HTMLInputElement).value)}
                class="cf-input w-full min-w-0 border border-border rounded bg-background px-2.5 py-1 text-foreground focus:border-accent focus:outline-none"
            />
        </div>
    );
}

export function SubLabSquidConverter(props: SubLabSquidConverterProps): JSX.Element {
    const { store, disclosureMode, onReturnToCore, onSwitchToLatticeMs, focusRequest } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const locale = localeSignal.value;

    const [formulaDraft, setFormulaDraft] = useState('Fe3GaTe2');
    const [nMagDraft, setNMagDraft] = useState('3');
    const [convMode, setConvMode] = useState<ExperimentalConversionMode>('unit-cell');
    const [rhoDraft, setRhoDraft] = useState('6.82');
    const [zFuDraft, setZFuDraft] = useState('2');
    const [vUcA3Draft, setVUcA3Draft] = useState('238.5');
    const [areaMm2Draft, setAreaMm2Draft] = useState('4.0');
    const [thickNmDraft, setThickNmDraft] = useState('12.0');
    const [useVdwLayers, setUseVdwLayers] = useState(false);
    const [layerCountDraft, setLayerCountDraft] = useState('10');
    const [monoNmDraft, setMonoNmDraft] = useState('0.815');
    const [magSource, setMagSource] = useState<ExperimentalMagneticInputSource>('mu_atom_bohr');
    const [magValueDraft, setMagValueDraft] = useState('1.68');

    const [formulaRes, setFormulaRes] = useState<ParsedFormulaResult | null>(null);
    const [squidOut, setSquidOut] = useState<ExperimentalMagnetizationOutput | null>(null);
    const [squidBusy, setSquidBusy] = useState(false);
    const [appliedFeedback, setAppliedFeedback] = useState<{
        readonly displaySummary: string;
        readonly siScientific: string;
    } | null>(null);
    const [highlightMeasured, setHighlightMeasured] = useState(false);

    useEffect(() => {
        if (!focusRequest || focusRequest.target !== 'squid-ms' || focusRequest.seq <= 0) return;
        setHighlightMeasured(true);
        const timer = setTimeout(() => setHighlightMeasured(false), 1800);
        if (typeof document !== 'undefined') {
            requestAnimationFrame(() => {
                const inputEl = document.getElementById('cf-sq-val') as HTMLInputElement | null;
                if (inputEl) {
                    inputEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                    inputEl.focus();
                }
            });
        }
        return () => clearTimeout(timer);
    }, [focusRequest?.seq, focusRequest?.target]);

    const handleRunSquidConversion = async (): Promise<void> => {
        setSquidBusy(true);
        setAppliedFeedback(null);
        try {
            const cleanFormula = formulaDraft.trim();
            if (cleanFormula) {
                const fParsed = await parseChemicalFormulaAsync(cleanFormula);
                setFormulaRes(fParsed);
            } else {
                setFormulaRes(null);
            }

            const magVal = parseOptNonNegative(magValueDraft);
            if (magVal === undefined) {
                setSquidOut(null);
                return;
            }

            const nMag = parseOptPositive(nMagDraft);
            const rho = parseOptPositive(rhoDraft);
            const zFu = parseOptPositive(zFuDraft);
            const vUcA3 = parseOptPositive(vUcA3Draft);
            const areaMm2 = parseOptPositive(areaMm2Draft);
            const thickNm = parseOptPositive(thickNmDraft);
            const layers = parseOptPositive(layerCountDraft);
            const monoNm = parseOptPositive(monoNmDraft);
            const effUseVdw = isAdvanced && useVdwLayers;

            const input: ExperimentalMagnetizationInput = {
                mode: convMode,
                ...(cleanFormula ? { formula: cleanFormula } : {}),
                ...(nMag !== undefined ? { n_mag: nMag } : {}),
                ...(convMode === 'mass-density' && rho !== undefined ? { rho_g_cm3: rho } : {}),
                ...((convMode === 'unit-cell' || convMode === 'mass-density') &&
                zFu !== undefined &&
                vUcA3 !== undefined
                    ? { Z_fu: zFu, V_uc_A3: vUcA3 }
                    : {}),
                ...(convMode === 'unit-cell' && isAdvanced && rho !== undefined
                    ? { rho_g_cm3: rho }
                    : {}),
                ...(convMode === 'thin-film' && areaMm2 !== undefined
                    ? { area_m2: areaMm2 * 1e-6 }
                    : {}),
                ...(convMode === 'thin-film' && !effUseVdw && thickNm !== undefined
                    ? { thickness_m: thickNm * 1e-9 }
                    : {}),
                ...(convMode === 'thin-film' &&
                effUseVdw &&
                layers !== undefined &&
                monoNm !== undefined
                    ? {
                          layerCount: layers,
                          monolayerThickness_m: monoNm * 1e-9,
                      }
                    : {}),
                ...(magSource === 'M_mass_emu_g' ? { M_mass_emu_g: magVal } : {}),
                ...(magSource === 'M_mol_emu_mol' ? { M_mol_emu_mol: magVal } : {}),
                ...(magSource === 'mu_fu_bohr' ? { mu_fu_bohr: magVal } : {}),
                ...(magSource === 'mu_atom_bohr' ? { mu_atom_bohr: magVal } : {}),
                ...(magSource === 'M_s_A_m' ? { M_s_A_m: magVal } : {}),
                ...(magSource === 'M_s_emu_cm3' ? { M_s_emu_cm3: magVal } : {}),
                ...(magSource === 'mu0_Ms_T' ? { mu0_Ms_T: magVal } : {}),
                ...(magSource === 'fourPiMs_G' ? { fourPiMs_G: magVal } : {}),
                ...(magSource === 'm_total_emu' ? { m_total_emu: magVal } : {}),
            };

            const out = await convertExperimentalMagnetizationAsync(input);
            setSquidOut(out);
        } finally {
            setSquidBusy(false);
        }
    };

    const squidSeededRef = useRef(false);
    useEffect(() => {
        if (!squidSeededRef.current && squidOut === null) {
            squidSeededRef.current = true;
            void handleRunSquidConversion();
        }
    });

    const applyConvertedMsToStore = (): boolean => {
        const exactSi = squidOut?.M_s_A_m.value ?? null;
        if (exactSi === null || !Number.isFinite(exactSi) || exactSi <= 0) {
            return false;
        }
        store.fields.M_s.setSiValue(exactSi, { displaySignificantDigits: 5 });
        const fmt = formatQuantityForDisplay(squidOut?.M_s_A_m, {
            siUnit: 'A/m',
            engUnit: 'kA/m',
            unitSystem: store.unitSystem.value,
            precisionDigits: 5,
        });
        setAppliedFeedback({
            displaySummary: `${fmt.valueText} ${fmt.displayUnit}`.trim(),
            siScientific: `${formatSiScientificNumber(exactSi, 5)} A/m`,
        });
        return true;
    };

    return (
        <section
            id="cf-subpanel-squid-converter"
            role="tabpanel"
            aria-labelledby="cf-subtab-squid-converter"
            class="border border-border rounded bg-background overflow-hidden min-w-0"
        >
            <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                <div>
                    <h2 class="cf-section-title m-0 text-foreground">
                        <Bi
                            en="118-Element SQUID / VSM Experimental Magnetometry Converter"
                            zh="118 元素化学式解析与 SQUID / VSM 实验磁矩换算器"
                        />
                    </h2>
                    <div class="cf-sublabel text-text-muted">
                        <Bi
                            en="Converts emu/g, emu/mol, Bohr magnetons per f.u. or atom, and thin-film emu moment into SI saturation magnetization [A/m]."
                            zh="将 emu/g、emu/mol、玻尔磁子/化学式或磁性原子、以及薄膜总磁矩 emu 精确换算为国际单位饱和磁化强度 [A/m]。"
                        />
                    </div>
                </div>

                <div class="flex items-center gap-1.5 flex-wrap">
                    {(
                        [
                            'unit-cell',
                            'mass-density',
                            'thin-film',
                        ] as ReadonlyArray<ExperimentalConversionMode>
                    ).map((cm) => (
                        <button
                            key={cm}
                            type="button"
                            aria-pressed={convMode === cm ? 'true' : 'false'}
                            onClick={() => setConvMode(cm)}
                            class={convMode === cm ? BTN_SMALL_PRIMARY : BTN_SMALL}
                        >
                            {CONV_MODE_NODE[cm]}
                        </button>
                    ))}
                    <button
                        type="button"
                        data-action="run-squid-convert"
                        disabled={squidBusy}
                        onClick={() => {
                            void handleRunSquidConversion();
                        }}
                        class={BTN_PRIMARY}
                    >
                        <Bi en="Convert " zh="换算 " />
                        <MathSym symbol="M_s" />
                    </button>
                </div>
            </div>

            <div class="p-3.5 space-y-3.5">
                {/* Frictionless Dual-M_s Cross-Link Banner (SQUID/VSM <-> DFT & Unit-Cell Lattice Mapping) */}
                {onSwitchToLatticeMs ? (
                    <div
                        data-ms-crosslink="to-lattice"
                        class="border border-border rounded bg-surface px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs"
                    >
                        <span class="cf-sublabel text-text-muted">
                            <Bi
                                en="Starting from DFT site moments or crystallographic CIF cell parameters ("
                                zh="若从第一性原理格点磁矩或晶体学晶胞参数 ("
                            />
                            <MathSym symbol="Z_fu" /> · <MathSym symbol="mu_fu" /> /{' '}
                            <MathSym symbol="V_uc" />
                            <Bi
                                en=") instead of SQUID / VSM?"
                                zh=") 出发换算饱和磁化强度："
                            />
                        </span>
                        <button
                            type="button"
                            data-action="crosslink-to-lattice-ms"
                            onClick={onSwitchToLatticeMs}
                            class={BTN_SMALL}
                        >
                            <Bi en="DFT & Unit-Cell Lattice " zh="切换至晶格映射换算 " />
                            <MathSym symbol="M_s" /> {'\u2192'}
                        </button>
                    </div>
                ) : null}

                <div class="border border-border rounded grid grid-cols-1 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
                    <SquidInputCell
                        id="cf-sq-formula"
                        infoId="in_sq_formula"
                        labelEn="Chemical Formula"
                        labelZh="化学式 (IUPAC)"
                        inputMode="text"
                        value={formulaDraft}
                        onInput={setFormulaDraft}
                    />
                    <SquidInputCell
                        id="cf-sq-nmag"
                        infoId="in_sq_nmag"
                        labelEn="Magnetic Atoms / f.u."
                        labelZh="每化学式磁性原子数"
                        value={nMagDraft}
                        onInput={setNMagDraft}
                    />
                    {convMode === 'thin-film' ? (
                        <>
                            <SquidInputCell
                                id="cf-sq-area"
                                infoId="in_sq_area"
                                labelEn="Sample Area"
                                labelZh="薄膜面积"
                                unit="mm^2"
                                value={areaMm2Draft}
                                onInput={setAreaMm2Draft}
                            />
                            {isAdvanced && useVdwLayers ? (
                                <SquidInputCell
                                    id="cf-sq-layers"
                                    infoId="in_sq_layers"
                                    labelEn="vdW Layer Count"
                                    labelZh="范德瓦尔斯层数"
                                    value={layerCountDraft}
                                    onInput={setLayerCountDraft}
                                />
                            ) : (
                                <SquidInputCell
                                    id="cf-sq-thick"
                                    infoId="in_sq_thick"
                                    labelEn="Film Thickness"
                                    labelZh="薄膜厚度"
                                    unit="nm"
                                    value={thickNmDraft}
                                    onInput={setThickNmDraft}
                                />
                            )}
                        </>
                    ) : (
                        <>
                            <SquidInputCell
                                id="cf-sq-zfu"
                                infoId="in_Z_fu"
                                labelEn="Formula Units"
                                labelZh="单胞化学式数"
                                symbolBadge="Z_fu"
                                value={zFuDraft}
                                onInput={setZFuDraft}
                            />
                            <SquidInputCell
                                id="cf-sq-vuc"
                                infoId="in_V_uc"
                                labelEn="Unit-Cell Volume"
                                labelZh="晶胞体积"
                                symbolBadge="V_uc"
                                unit="Å^3"
                                value={vUcA3Draft}
                                onInput={setVUcA3Draft}
                            />
                        </>
                    )}
                </div>

                <div
                    class={`border border-border rounded grid grid-cols-1 ${
                        convMode === 'mass-density' || isAdvanced
                            ? 'sm:grid-cols-3'
                            : 'sm:grid-cols-2'
                    } divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden items-center`}
                >
                    <div class="p-2.5 space-y-1">
                        <div class="flex items-center justify-between gap-1.5 flex-wrap">
                            <span class="inline-flex items-center gap-1.5 flex-wrap">
                                <label
                                    for="cf-sq-src"
                                    class="cf-label text-text-muted cursor-pointer"
                                >
                                    <Bi en="Measured Quantity" zh="实验测量输入源" />
                                </label>
                                <StandaloneInfoPopover
                                    infoId="in_sq_source"
                                    symbolForAria="Measured experimental quantity"
                                />
                            </span>
                        </div>
                        <select
                            id="cf-sq-src"
                            value={magSource}
                            onChange={(e) =>
                                setMagSource(
                                    (e.currentTarget as HTMLSelectElement)
                                        .value as ExperimentalMagneticInputSource,
                                )
                            }
                            class="cf-select w-full h-8 border border-border rounded bg-background pl-2 py-1 text-xs text-foreground cursor-pointer"
                        >
                            <option value="mu_atom_bohr">
                                {pickBilingual(
                                    biCopy(
                                        '\u03bc (per magnetic atom) [\u03bcB / atom]',
                                        '单磁性原子磁矩 [\u03bcB / atom]',
                                    ),
                                    locale,
                                )}
                            </option>
                            <option value="mu_fu_bohr">
                                {pickBilingual(
                                    biCopy(
                                        '\u03bc (per formula unit) [\u03bcB / f.u.]',
                                        '每化学式磁矩 [\u03bcB / f.u.]',
                                    ),
                                    locale,
                                )}
                            </option>
                            <option value="M_mass_emu_g">
                                {pickBilingual(
                                    biCopy(
                                        'Mass magnetization [emu/g]',
                                        '质量比磁化强度 [emu/g]',
                                    ),
                                    locale,
                                )}
                            </option>
                            <option value="M_mol_emu_mol">
                                {pickBilingual(
                                    biCopy(
                                        'Molar magnetization [emu/mol]',
                                        '摩尔磁化强度 [emu/mol]',
                                    ),
                                    locale,
                                )}
                            </option>
                            <option value="M_s_emu_cm3">
                                {pickBilingual(
                                    biCopy(
                                        'Volume magnetization [emu/cm\u00b3]',
                                        'CGS 体积磁化强度 [emu/cm\u00b3]',
                                    ),
                                    locale,
                                )}
                            </option>
                            <option value="m_total_emu">
                                {pickBilingual(
                                    biCopy(
                                        'Total dipole moment m [emu]',
                                        '薄膜样品总磁矩 m [emu]',
                                    ),
                                    locale,
                                )}
                            </option>
                            <option value="mu0_Ms_T">
                                {pickBilingual(
                                    biCopy(
                                        'Saturation induction \u03bc\u2080Ms [T]',
                                        '饱和磁感应强度 \u03bc\u2080Ms [T]',
                                    ),
                                    locale,
                                )}
                            </option>
                            <option value="fourPiMs_G">
                                {pickBilingual(
                                    biCopy(
                                        'Gaussian 4\u03c0Ms [G]',
                                        '高斯饱和磁化 4\u03c0Ms [G]',
                                    ),
                                    locale,
                                )}
                            </option>
                        </select>
                    </div>

                    <SquidInputCell
                        id="cf-sq-val"
                        infoId="in_sq_val"
                        labelEn="Measured Value"
                        labelZh="实测数值"
                        highlighted={highlightMeasured}
                        value={magValueDraft}
                        onInput={setMagValueDraft}
                    />

                    {convMode === 'mass-density' ||
                    (convMode === 'unit-cell' && isAdvanced) ? (
                        <SquidInputCell
                            id="cf-sq-rho"
                            infoId="in_sq_rho"
                            labelEn={
                                convMode === 'unit-cell'
                                    ? 'Exp. Density (XRD Check)'
                                    : 'Mass Density'
                            }
                            labelZh={
                                convMode === 'unit-cell'
                                    ? '实测密度 (XRD 核验)'
                                    : '质量密度'
                            }
                            symbolBadge="rho"
                            unit="g/cm^3"
                            value={rhoDraft}
                            onInput={setRhoDraft}
                        />
                    ) : convMode === 'thin-film' && isAdvanced ? (
                        <div class="p-2.5 flex items-center justify-between gap-2 flex-wrap text-xs">
                            <label class="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={useVdwLayers}
                                    onChange={(e) => setUseVdwLayers(e.currentTarget.checked)}
                                    class="accent-accent"
                                />
                                <Bi
                                    en="Use vdW layers × thickness"
                                    zh="按二维层数 × 单层厚度"
                                />
                            </label>
                            {useVdwLayers ? (
                                <input
                                    type="text"
                                    value={monoNmDraft}
                                    onInput={(e) =>
                                        setMonoNmDraft((e.currentTarget as HTMLInputElement).value)
                                    }
                                    aria-label="Monolayer thickness in nm"
                                    class="cf-input w-20 border border-border rounded px-2 py-0.5 text-xs"
                                />
                            ) : null}
                        </div>
                    ) : null}
                </div>

                {isAdvanced && formulaRes?.valid ? (
                    <div class="text-xs cf-tabular text-text-muted">
                        <Bi en="IUPAC Molar Mass: " zh="IUPAC 摩尔质量: " />
                        <strong class="text-foreground">
                            {formatScalarReadout(formulaRes.molarMass_g_mol.value, 5)} g/mol
                        </strong>
                    </div>
                ) : null}

                {squidOut?.valid ? (
                    <div class="space-y-3">
                        <div
                            class={`grid grid-cols-2 ${
                                isAdvanced ? 'sm:grid-cols-4' : 'sm:grid-cols-2'
                            } gap-2.5`}
                        >
                            <FinalKpiBox
                                symbol="M_s"
                                infoId="M_s_squid"
                                label={biCopy('SI Saturation', '国际单位饱和磁化')}
                                quantity={squidOut.M_s_A_m}
                                siUnit="A/m"
                                engUnit="kA/m"
                                store={store}
                                showSiCopy
                            />
                            <FinalKpiBox
                                symbol="B_s"
                                infoId="mu0_Ms_squid"
                                label={biCopy('Saturation Induction', '饱和磁感应强度')}
                                quantity={squidOut.mu0_Ms_T}
                                siUnit="T"
                                engUnit="mT"
                                store={store}
                            />
                            {isAdvanced ? (
                                <>
                                    <FinalKpiBox
                                        symbol="mu_fu"
                                        infoId="mu_fu_squid"
                                        label={biCopy('Moment / f.u.', '每化学式磁矩')}
                                        quantity={squidOut.mu_fu_bohr}
                                        siUnit="uB"
                                        store={store}
                                    />
                                    <FinalKpiBox
                                        symbol="B_s"
                                        infoId="fourPiMs_squid"
                                        label={biCopy(
                                            'Gaussian 4\u03c0 Magnetization',
                                            '高斯单位磁化',
                                        )}
                                        quantity={squidOut.fourPiMs_G}
                                        siUnit="G"
                                        store={store}
                                    />
                                </>
                            ) : null}
                        </div>

                        {/* Disambiguated Primary vs Secondary Apply Actions */}
                        <div class="flex items-center gap-2 flex-wrap">
                            {onReturnToCore ? (
                                <button
                                    type="button"
                                    data-action="apply-squid-ms-return"
                                    disabled={squidOut.M_s_A_m.value === null}
                                    onClick={() => {
                                        if (applyConvertedMsToStore()) {
                                            onReturnToCore();
                                        }
                                    }}
                                    class={BTN_PRIMARY}
                                >
                                    <Bi
                                        en="Apply & Return to Core →"
                                        zh="填入主计算器并返回 →"
                                    />
                                </button>
                            ) : null}
                            <button
                                type="button"
                                data-action="apply-squid-ms"
                                disabled={squidOut.M_s_A_m.value === null}
                                onClick={() => {
                                    applyConvertedMsToStore();
                                }}
                                class={BTN_SECONDARY}
                            >
                                <Bi en="Apply & Stay Here" zh="仅填入（留在本页）" />
                            </button>
                            {appliedFeedback !== null ? (
                                <span
                                    role="status"
                                    data-squid-applied-pill
                                    class="inline-flex items-center gap-1 rounded border border-accent bg-surface px-2.5 py-1 text-xs text-accent font-medium"
                                >
                                    <span>{'\u2713'}</span>
                                    <Bi en="Applied " zh="已填入主计算器 " />
                                    <MathSym symbol="M_s" /> = {appliedFeedback.displaySummary}{' '}
                                    <span class="cf-code text-text-muted font-normal">
                                        ({appliedFeedback.siScientific})
                                    </span>
                                </span>
                            ) : null}
                        </div>
                    </div>
                ) : !squidBusy ? (
                    <div
                        role="alert"
                        data-squid-error
                        class="border border-dashed border-accent rounded bg-surface px-3 py-2.5 flex items-center justify-between gap-2 flex-wrap text-xs text-foreground"
                    >
                        <div class="space-y-0.5 min-w-0">
                            {formulaRes !== null && !formulaRes.valid ? (
                                <RichBiProse
                                    text={biCopy(
                                        `Invalid IUPAC chemical formula (${formulaRes.molarMass_g_mol.reason ?? 'check element symbols and stoichiometry'}).`,
                                        '化学式格式无效（请核对 IUPAC 元素符号大小写与化学计量数，如 Fe3GaTe2）。',
                                    )}
                                />
                            ) : magSource === 'm_total_emu' && convMode !== 'thin-film' ? (
                                <RichBiProse
                                    text={biCopy(
                                        'Total dipole moment m [emu] requires sample area and thickness to normalize volume. Switch mode to Thin Film (A, t) and run Convert.',
                                        '薄膜样品总磁矩 m [emu] 需已知样品面积与厚度方可归一化体积：请切换至“薄膜体积模式”并点击换算。',
                                    )}
                                />
                            ) : parseOptNonNegative(magValueDraft) === undefined ? (
                                <RichBiProse
                                    text={biCopy(
                                        'Enter a valid non-negative numeric value for the measured magnetic quantity, then click Convert.',
                                        '请输入有效的非负实测磁学数值后点击换算。',
                                    )}
                                />
                            ) : (
                                <RichBiProse
                                    text={biCopy(
                                        squidOut?.warnings[0] ??
                                            'Provide positive structural/volume parameters matching the selected conversion mode, then click Convert.',
                                        '请补全与当前换算模式匹配的正值晶胞、密度或薄膜几何参数后点击换算。',
                                    )}
                                />
                            )}
                        </div>
                        {magSource === 'm_total_emu' && convMode !== 'thin-film' ? (
                            <button
                                type="button"
                                data-action="squid-switch-thin-film"
                                onClick={() => {
                                    setConvMode('thin-film');
                                }}
                                class={BTN_SMALL_PRIMARY}
                            >
                                <Bi
                                    en="Switch to Thin Film (A, t)"
                                    zh="切换至薄膜体积模式"
                                />
                            </button>
                        ) : null}
                    </div>
                ) : null}
            </div>
        </section>
    );
}
