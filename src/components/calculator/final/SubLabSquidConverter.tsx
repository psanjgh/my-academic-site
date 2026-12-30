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
import { useEffect, useState } from 'preact/hooks';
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
    BTN_JUMP,
    BTN_PRIMARY,
    BTN_SECONDARY,
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalKpiBox,
    FinalPill,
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
                <Bi en="From XRD Unit Cell (" zh="由 XRD 晶胞推算 (" />
                <MathSym symbol="Z_fu" />, <MathSym symbol="V_uc" />)
            </>
        ),
        'mass-density': (
            <>
                <Bi en="Direct Mass Density " zh="直接输入质量密度 " />
                <MathSym symbol="rho" />
            </>
        ),
        'thin-film': <Bi en="Thin-Film Volume (A × t)" zh="薄膜面积×厚度 (A × t)" />,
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

export interface SquidConversionIssueDiagnosis {
    readonly kind:
        | 'invalid-formula'
        | 'missing-measured-value'
        | 'mtotal-requires-thin-film'
        | 'thin-film-incompatible-source'
        | 'missing-required-fields';
    readonly missingFieldsEn: readonly string[];
    readonly missingFieldsZh: readonly string[];
    readonly message: { readonly en: string; readonly zh: string };
}

const MICROSCOPIC_OR_MASS_SOURCES: ReadonlySet<ExperimentalMagneticInputSource> = new Set([
    'mu_atom_bohr',
    'mu_fu_bohr',
    'M_mass_emu_g',
    'M_mol_emu_mol',
]);

const DIRECT_VOLUME_SOURCES: ReadonlySet<ExperimentalMagneticInputSource> = new Set([
    'M_s_A_m',
    'M_s_emu_cm3',
    'mu0_Ms_T',
    'fourPiMs_G',
]);

const MAG_SOURCE_SHORT_LABEL: Readonly<
    Record<ExperimentalMagneticInputSource, { readonly en: string; readonly zh: string }>
> = Object.freeze({
    mu_atom_bohr: { en: '\u03bc per magnetic atom [\u03bcB/atom]', zh: '单磁性原子磁矩 [\u03bcB/atom]' },
    mu_fu_bohr: { en: '\u03bc per formula unit [\u03bcB/f.u.]', zh: '每化学式磁矩 [\u03bcB/f.u.]' },
    M_mass_emu_g: { en: 'Mass magnetization [emu/g]', zh: '质量比磁化强度 [emu/g]' },
    M_mol_emu_mol: { en: 'Molar magnetization [emu/mol]', zh: '摩尔磁化强度 [emu/mol]' },
    M_s_emu_cm3: { en: 'Volume magnetization [emu/cm\u00b3]', zh: 'CGS 体积磁化强度 [emu/cm\u00b3]' },
    M_s_A_m: { en: 'SI magnetization [A/m]', zh: '国际单位磁化强度 [A/m]' },
    m_total_emu: { en: 'Total dipole moment m [emu]', zh: '薄膜样品总磁矩 m [emu]' },
    mu0_Ms_T: { en: 'Saturation induction [T]', zh: '饱和磁感应强度 [T]' },
    fourPiMs_G: { en: 'Gaussian magnetization [G]', zh: '高斯饱和磁化 [G]' },
});

/**
 * Diagnoses the exact missing, non-positive, or mode-incompatible fields preventing
 * live SQUID / VSM conversion so the UI never falls back to a generic prompt.
 */
export function describeSquidConversionIssue(params: {
    readonly convMode: ExperimentalConversionMode;
    readonly magSource: ExperimentalMagneticInputSource;
    readonly magValueDraft: string;
    readonly formulaDraft: string;
    readonly formulaValid: boolean | null;
    readonly formulaReason?: string | null;
    readonly nMagDraft: string;
    readonly zFuDraft: string;
    readonly vUcA3Draft: string;
    readonly rhoDraft: string;
    readonly areaMm2Draft: string;
    readonly thickNmDraft: string;
    readonly useVdwLayers: boolean;
    readonly isAdvanced: boolean;
    readonly layerCountDraft: string;
    readonly monoNmDraft: string;
}): SquidConversionIssueDiagnosis {
    const {
        convMode,
        magSource,
        magValueDraft,
        formulaDraft,
        formulaValid,
        formulaReason,
        nMagDraft,
        zFuDraft,
        vUcA3Draft,
        rhoDraft,
        areaMm2Draft,
        thickNmDraft,
        useVdwLayers,
        isAdvanced,
        layerCountDraft,
        monoNmDraft,
    } = params;

    const cleanFormula = formulaDraft.trim();
    const formulaOptionalForActiveThinFilm = convMode === 'thin-film';
    if (
        cleanFormula.length > 0 &&
        formulaValid === false &&
        !formulaOptionalForActiveThinFilm
    ) {
        return {
            kind: 'invalid-formula',
            missingFieldsEn: ['Chemical Formula (IUPAC)'],
            missingFieldsZh: ['化学式 (IUPAC)'],
            message: {
                en: `Invalid IUPAC chemical formula (${formulaReason ?? 'check element symbols and stoichiometry'}).`,
                zh: '化学式 (IUPAC) 格式无效：请核对元素符号大小写与化学计量数（如 Fe3GaTe2）。',
            },
        };
    }

    if (parseOptNonNegative(magValueDraft) === undefined) {
        return {
            kind: 'missing-measured-value',
            missingFieldsEn: ['Measured Value (\u2265 0)'],
            missingFieldsZh: ['实测数值 (\u2265 0)'],
            message: {
                en: 'Missing or invalid field: Measured Value (enter a non-negative number \u2265 0).',
                zh: '缺少或输入无效的字段：实测数值（请输入大于或等于 0 的有效数值）。',
            },
        };
    }

    if (magSource === 'm_total_emu' && convMode !== 'thin-film') {
        return {
            kind: 'mtotal-requires-thin-film',
            missingFieldsEn: ['Thin-Film Volume (A \u00d7 t) mode'],
            missingFieldsZh: ['薄膜面积\u00d7厚度 (A \u00d7 t) 模式'],
            message: {
                en: 'Total dipole moment m [emu] requires sample area A and thickness t to normalize film volume V = A \u00b7 t. Switch conversion mode to Thin-Film Volume (A \u00d7 t).',
                zh: '薄膜样品总磁矩 m [emu] 需通过样品面积 A 与厚度 t 归一化体积 V = A \u00b7 t：请切换至“薄膜面积\u00d7厚度 (A \u00d7 t)”模式。',
            },
        };
    }

    const effUseVdw = isAdvanced && useVdwLayers;
    const missingEn: string[] = [];
    const missingZh: string[] = [];

    if (convMode === 'thin-film') {
        if (parseOptPositive(areaMm2Draft) === undefined) {
            missingEn.push('Sample Area A (mm\u00b2 > 0)');
            missingZh.push('薄膜面积 A (mm\u00b2 > 0)');
        }
        if (effUseVdw) {
            if (parseOptPositive(layerCountDraft) === undefined) {
                missingEn.push('vdW Layer Count (> 0)');
                missingZh.push('范德瓦尔斯层数 (> 0)');
            }
            if (parseOptPositive(monoNmDraft) === undefined) {
                missingEn.push('Monolayer Thickness (nm > 0)');
                missingZh.push('单原子层厚度 (nm > 0)');
            }
        } else if (parseOptPositive(thickNmDraft) === undefined) {
            missingEn.push('Film Thickness t (nm > 0)');
            missingZh.push('薄膜厚度 t (nm > 0)');
        }

        if (MICROSCOPIC_OR_MASS_SOURCES.has(magSource)) {
            const srcLabel = MAG_SOURCE_SHORT_LABEL[magSource];
            const extraMissingEn =
                missingEn.length > 0 ? ` Also missing/non-positive: ${missingEn.join(', ')}.` : '';
            const extraMissingZh =
                missingZh.length > 0 ? ` 同时请补全正值字段：${missingZh.join('、')}。` : '';
            return {
                kind: 'thin-film-incompatible-source',
                missingFieldsEn: ['Total dipole moment m [emu]', ...missingEn],
                missingFieldsZh: ['薄膜样品总磁矩 m [emu]', ...missingZh],
                message: {
                    en: `Thin-Film Volume (A \u00d7 t) computes saturation magnetization from total SQUID/VSM moment via M_s = m / (A \u00b7 t), so Measured Quantity must be Total dipole moment m [emu] (or a direct volume unit). Currently selected "${srcLabel.en}" requires unit-cell or mass density; switch Measured Quantity to Total dipole moment m [emu], or switch mode to From XRD Unit Cell.${extraMissingEn}`,
                    zh: `“薄膜面积\u00d7厚度 (A \u00d7 t)”模式按 M_s = m / (A \u00b7 t) 由样品总磁矩归一化体积，要求“实验测量输入源”选择“薄膜样品总磁矩 m [emu]”（或直接体积磁化单位）。当前所选“${srcLabel.zh}”无法仅凭宏观面积与厚度换算体积磁化：请将测量输入源切换为“薄膜样品总磁矩 m [emu]”，或改用“由 XRD 晶胞推算”模式。${extraMissingZh}`,
                },
            };
        }
    } else if (convMode === 'unit-cell') {
        if (parseOptPositive(zFuDraft) === undefined) {
            missingEn.push('Formula Units Z_fu (> 0)');
            missingZh.push('单胞化学式数 Z_fu (> 0)');
        }
        if (parseOptPositive(vUcA3Draft) === undefined) {
            missingEn.push('Unit-Cell Volume V_uc (\u00c5\u00b3 > 0)');
            missingZh.push('晶胞体积 V_uc (\u00c5\u00b3 > 0)');
        }
        if (!DIRECT_VOLUME_SOURCES.has(magSource)) {
            if (magSource === 'M_mass_emu_g' && cleanFormula.length === 0) {
                missingEn.push('Chemical Formula (IUPAC)');
                missingZh.push('化学式 (IUPAC)');
            }
            if (magSource === 'mu_atom_bohr' && parseOptPositive(nMagDraft) === undefined) {
                missingEn.push('Magnetic Atoms / f.u. (> 0)');
                missingZh.push('每化学式磁性原子数 (> 0)');
            }
        }
    } else if (convMode === 'mass-density') {
        if (parseOptPositive(rhoDraft) === undefined) {
            missingEn.push('Direct Mass Density \u03c1 (g/cm\u00b3 > 0)');
            missingZh.push('质量密度 \u03c1 (g/cm\u00b3 > 0)');
        }
        if (!DIRECT_VOLUME_SOURCES.has(magSource)) {
            if (
                (magSource === 'mu_atom_bohr' ||
                    magSource === 'mu_fu_bohr' ||
                    magSource === 'M_mol_emu_mol') &&
                cleanFormula.length === 0
            ) {
                missingEn.push('Chemical Formula (IUPAC)');
                missingZh.push('化学式 (IUPAC)');
            }
            if (magSource === 'mu_atom_bohr' && parseOptPositive(nMagDraft) === undefined) {
                missingEn.push('Magnetic Atoms / f.u. (> 0)');
                missingZh.push('每化学式磁性原子数 (> 0)');
            }
        }
    }

    if (missingEn.length === 0) {
        if (magSource === 'mu_atom_bohr' && parseOptPositive(nMagDraft) === undefined) {
            missingEn.push('Magnetic Atoms / f.u. (> 0)');
            missingZh.push('每化学式磁性原子数 (> 0)');
        } else if (cleanFormula.length === 0) {
            missingEn.push('Chemical Formula (IUPAC)');
            missingZh.push('化学式 (IUPAC)');
        }
    }

    const listEn = missingEn.length > 0 ? missingEn.join(', ') : 'positive geometry/density inputs';
    const listZh = missingZh.length > 0 ? missingZh.join('、') : '当前换算模式所需的正值参数';
    return {
        kind: 'missing-required-fields',
        missingFieldsEn: missingEn,
        missingFieldsZh: missingZh,
        message: {
            en: `Enter positive values (> 0) for required ${
                convMode === 'thin-film'
                    ? 'Thin-Film (A \u00d7 t)'
                    : convMode === 'mass-density'
                      ? 'Mass-Density'
                      : 'XRD Unit-Cell'
            } field(s): ${listEn}.`,
            zh: `请补全当前“${
                convMode === 'thin-film'
                    ? '薄膜面积\u00d7厚度 (A \u00d7 t)'
                    : convMode === 'mass-density'
                      ? '直接输入质量密度'
                      : '由 XRD 晶胞推算'
            }”模式缺失或非正值的必填字段：${listZh}。`,
        },
    };
}

function SquidInputCell(props: {
    readonly id: string;
    readonly infoId?: DerivedInfoId;
    readonly labelEn: string;
    readonly labelZh: string;
    readonly symbolBadge?: string;
    readonly unit?: string;
    readonly value: string;
    readonly placeholder?: string;
    readonly inputMode?: 'text' | 'decimal';
    readonly highlighted?: boolean;
    readonly headerAccessory?: ComponentChildren;
    readonly inputAddon?: ComponentChildren;
    readonly onInput: (val: string) => void;
}): JSX.Element {
    return (
        <div
            class={`p-2.5 flex flex-col justify-between gap-1.5 min-w-0 bg-background ${
                props.highlighted ? 'cf-target-highlight' : ''
            }`}
        >
            <div class="flex items-start justify-between gap-2 min-w-0">
                <div class="min-w-0 flex-1 leading-snug">
                    <label for={props.id} class="cf-label text-text-muted cursor-pointer">
                        <Bi en={props.labelEn} zh={props.labelZh} />
                    </label>
                    {props.symbolBadge || props.infoId !== undefined ? (
                        <span class="inline-flex items-center gap-1 whitespace-nowrap align-middle ml-1">
                            {props.symbolBadge ? (
                                <span class="cf-label text-text-muted">
                                    (<MathSym symbol={props.symbolBadge} />)
                                </span>
                            ) : null}
                            {props.infoId !== undefined ? (
                                <StandaloneInfoPopover
                                    infoId={props.infoId}
                                    symbolForAria={props.labelEn}
                                />
                            ) : null}
                        </span>
                    ) : null}
                </div>
                {props.unit || props.headerAccessory ? (
                    <span class="inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap pt-0.5">
                        {props.headerAccessory}
                        {props.unit ? (
                            <ChemUnit unit={props.unit} className="text-text-muted text-xs" />
                        ) : null}
                    </span>
                ) : null}
            </div>
            {props.inputAddon ? (
                <div class="flex items-stretch w-full h-8 min-w-0 border border-border rounded bg-background overflow-hidden focus-within:border-accent">
                    <input
                        id={props.id}
                        type="text"
                        inputMode={props.inputMode ?? 'decimal'}
                        value={props.value}
                        placeholder={props.placeholder}
                        onInput={(e) => props.onInput((e.currentTarget as HTMLInputElement).value)}
                        class="cf-input flex-1 min-w-0 border-0 bg-transparent px-2.5 py-1 text-foreground focus:outline-none"
                    />
                    <span class="inline-flex items-center border-l border-border bg-surface px-2 shrink-0 whitespace-nowrap">
                        {props.inputAddon}
                    </span>
                </div>
            ) : (
                <input
                    id={props.id}
                    type="text"
                    inputMode={props.inputMode ?? 'decimal'}
                    value={props.value}
                    placeholder={props.placeholder}
                    onInput={(e) => props.onInput((e.currentTarget as HTMLInputElement).value)}
                    class="cf-input w-full h-8 min-w-0 border border-border rounded bg-background px-2.5 py-1 text-foreground focus:border-accent focus:outline-none"
                />
            )}
        </div>
    );
}

export function SubLabSquidConverter(props: SubLabSquidConverterProps): JSX.Element {
    const { store, disclosureMode, onReturnToCore, onSwitchToLatticeMs, focusRequest } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const locale = localeSignal.value;

    const coreThicknessSi = store.fields.t.siValue.value;
    const coreThickNmText =
        coreThicknessSi !== null && Number.isFinite(coreThicknessSi) && coreThicknessSi > 0
            ? String(Number((coreThicknessSi * 1e9).toPrecision(5)))
            : '12.0';

    const [formulaDraft, setFormulaDraft] = useState('Fe3GaTe2');
    const [nMagDraft, setNMagDraft] = useState('3');
    const [convMode, setConvMode] = useState<ExperimentalConversionMode>('unit-cell');
    const [rhoDraft, setRhoDraft] = useState('6.82');
    const [expRhoCrossCheckDraft, setExpRhoCrossCheckDraft] = useState('');
    const [zFuDraft, setZFuDraft] = useState('2');
    const [vUcA3Draft, setVUcA3Draft] = useState('238.5');
    const [areaMm2Draft, setAreaMm2Draft] = useState('4.0');
    const [isThickSyncedToCore, setIsThickSyncedToCore] = useState(true);
    const [thickNmManualDraft, setThickNmManualDraft] = useState(coreThickNmText);
    const thickNmDraft = isThickSyncedToCore ? coreThickNmText : thickNmManualDraft;
    const setThickNmDraft = (nextVal: string): void => {
        setIsThickSyncedToCore(false);
        setThickNmManualDraft(nextVal);
    };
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
        setConvMode('unit-cell');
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

    useEffect(() => {
        let cancelled = false;
        setAppliedFeedback(null);
        setSquidBusy(true);

        const runLive = async (): Promise<void> => {
            try {
                const cleanFormula = formulaDraft.trim();
                let parsedFormulaNow: ParsedFormulaResult | null = null;
                if (cleanFormula) {
                    parsedFormulaNow = await parseChemicalFormulaAsync(cleanFormula);
                    if (!cancelled) setFormulaRes(parsedFormulaNow);
                } else if (!cancelled) {
                    setFormulaRes(null);
                }

                const magVal = parseOptNonNegative(magValueDraft);
                if (magVal === undefined) {
                    if (!cancelled) setSquidOut(null);
                    return;
                }

                const nMag = parseOptPositive(nMagDraft);
                const rho = parseOptPositive(rhoDraft);
                const expRhoCheck = parseOptPositive(expRhoCrossCheckDraft);
                const zFu = parseOptPositive(zFuDraft);
                const vUcA3 = parseOptPositive(vUcA3Draft);
                const areaMm2 = parseOptPositive(areaMm2Draft);
                const thickNm = parseOptPositive(thickNmDraft);
                const layers = parseOptPositive(layerCountDraft);
                const monoNm = parseOptPositive(monoNmDraft);
                const effUseVdw = isAdvanced && useVdwLayers;
                const skipInvalidOptionalThinFilmFormula =
                    convMode === 'thin-film' &&
                    (magSource === 'm_total_emu' || DIRECT_VOLUME_SOURCES.has(magSource)) &&
                    parsedFormulaNow !== null &&
                    !parsedFormulaNow.valid;

                const input: ExperimentalMagnetizationInput = {
                    mode: convMode,
                    ...(cleanFormula && !skipInvalidOptionalThinFilmFormula
                        ? { formula: cleanFormula }
                        : {}),
                    ...(nMag !== undefined ? { n_mag: nMag } : {}),
                    ...(convMode === 'mass-density' && rho !== undefined ? { rho_g_cm3: rho } : {}),
                    ...((convMode === 'unit-cell' || (convMode === 'mass-density' && isAdvanced)) &&
                    zFu !== undefined &&
                    vUcA3 !== undefined
                        ? { Z_fu: zFu, V_uc_A3: vUcA3 }
                        : {}),
                    ...(convMode === 'unit-cell' && isAdvanced && expRhoCheck !== undefined
                        ? { rho_g_cm3: expRhoCheck }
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
                if (!cancelled) {
                    setSquidOut(out);
                }
            } finally {
                if (!cancelled) {
                    setSquidBusy(false);
                }
            }
        };

        void runLive();
        return () => {
            cancelled = true;
        };
    }, [
        formulaDraft,
        nMagDraft,
        convMode,
        rhoDraft,
        expRhoCrossCheckDraft,
        zFuDraft,
        vUcA3Draft,
        areaMm2Draft,
        thickNmDraft,
        useVdwLayers,
        layerCountDraft,
        monoNmDraft,
        magSource,
        magValueDraft,
        isAdvanced,
    ]);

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

    // Keep crystallographic rho_XRD and optional measured-density cross-check live even when magnetic value draft is empty.
    const fallbackWm =
        formulaRes?.valid &&
        formulaRes.molarMass_g_mol.status === 'ok' &&
        formulaRes.molarMass_g_mol.value !== null
            ? formulaRes.molarMass_g_mol.value
            : null;
    const fallbackZfu = parseOptPositive(zFuDraft);
    const fallbackVucA3 = parseOptPositive(vUcA3Draft);
    const fallbackRhoXrd =
        (convMode === 'unit-cell' || (convMode === 'mass-density' && isAdvanced)) &&
        fallbackWm !== null &&
        fallbackZfu !== undefined &&
        fallbackVucA3 !== undefined
            ? (fallbackZfu * fallbackWm) / (0.602214076 * fallbackVucA3)
            : null;

    const resolvedRhoXrd =
        squidOut?.rho_xrd_g_cm3?.status === 'ok' && squidOut.rho_xrd_g_cm3.value !== null
            ? squidOut.rho_xrd_g_cm3.value
            : fallbackRhoXrd !== null && Number.isFinite(fallbackRhoXrd) && fallbackRhoXrd > 0
              ? fallbackRhoXrd
              : null;

    const fallbackRhoExp =
        convMode === 'unit-cell' && isAdvanced
            ? parseOptPositive(expRhoCrossCheckDraft)
            : convMode === 'mass-density'
              ? parseOptPositive(rhoDraft)
              : undefined;

    const resolvedRhoExp =
        squidOut?.rho_exp_g_cm3?.status === 'ok' && squidOut.rho_exp_g_cm3.value !== null
            ? squidOut.rho_exp_g_cm3.value
            : (fallbackRhoExp ?? null);

    const resolvedDensityRelDiff =
        squidOut?.densityDiscrepancyRelative?.status === 'ok' &&
        squidOut.densityDiscrepancyRelative.value !== null
            ? squidOut.densityDiscrepancyRelative.value
            : resolvedRhoXrd !== null && resolvedRhoExp !== null && resolvedRhoXrd > 0
              ? Math.abs(resolvedRhoExp - resolvedRhoXrd) / resolvedRhoXrd
              : null;

    const resolvedDensityMismatch =
        squidOut !== null
            ? squidOut.densityDiscrepancyWarning
            : resolvedDensityRelDiff !== null && resolvedDensityRelDiff > 0.02;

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
                            data-squid-mode={cm}
                            aria-pressed={convMode === cm ? 'true' : 'false'}
                            onClick={() => setConvMode(cm)}
                            class={convMode === cm ? BTN_SMALL_PRIMARY : BTN_SMALL}
                        >
                            {CONV_MODE_NODE[cm]}
                        </button>
                    ))}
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
                                en="Starting from DFT Heisenberg exchange, DMI vectors, and site magnetic moments ("
                                zh="若从第一性原理 Heisenberg 交换耦合、DMI 矢量与格点磁矩 ("
                            />
                            <MathSym symbol="J_ij" />, <MathSym symbol="d_ij" />,{' '}
                            <MathSym symbol="mu_s" />
                            <Bi
                                en=") on a 2D/3D spin lattice?"
                                zh=") 映射全套连续微磁参数："
                            />
                        </span>
                        <button
                            type="button"
                            data-action="crosslink-to-lattice-ms"
                            onClick={onSwitchToLatticeMs}
                            class={BTN_JUMP}
                        >
                            <Bi en="DFT Spin-Lattice Mapping " zh="切换至第一性原理晶格映射 " />
                            {'\u2192'}
                        </button>
                    </div>
                ) : null}

                <div
                    class={`border border-border rounded grid grid-cols-1 ${
                        convMode === 'mass-density' && !isAdvanced
                            ? 'sm:grid-cols-3'
                            : 'sm:grid-cols-2 xl:grid-cols-4'
                    } gap-px bg-border overflow-hidden`}
                >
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
                                    symbolBadge="t"
                                    unit="nm"
                                    inputAddon={
                                        isThickSyncedToCore ? (
                                            <span
                                                data-squid-thick-sync="synced"
                                                class="text-[10.5px] text-accent font-medium"
                                            >
                                                <Bi en="Core t ✓" zh="联动 t ✓" />
                                            </span>
                                        ) : (
                                            <button
                                                type="button"
                                                data-action="squid-sync-core-t"
                                                onClick={() => {
                                                    setIsThickSyncedToCore(true);
                                                    setThickNmManualDraft(coreThickNmText);
                                                }}
                                                class="text-[10.5px] text-accent underline cursor-pointer hover:opacity-80"
                                            >
                                                <Bi en="Sync Core t" zh="同步 t" />
                                            </button>
                                        )
                                    }
                                    value={thickNmDraft}
                                    onInput={setThickNmDraft}
                                />
                            )}
                        </>
                    ) : convMode === 'mass-density' ? (
                        <>
                            <SquidInputCell
                                id="cf-sq-rho"
                                infoId="in_sq_rho"
                                labelEn="Direct Mass Density"
                                labelZh="质量密度"
                                symbolBadge="rho"
                                unit="g/cm^3"
                                value={rhoDraft}
                                onInput={setRhoDraft}
                            />
                            {isAdvanced ? (
                                <SquidInputCell
                                    id="cf-sq-vuc"
                                    infoId="in_V_uc"
                                    labelEn="Optional Cell Vol. (XRD Check)"
                                    labelZh="可选晶胞体积（XRD 核验）"
                                    symbolBadge="V_uc"
                                    unit="Å^3"
                                    value={vUcA3Draft}
                                    onInput={setVUcA3Draft}
                                />
                            ) : null}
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

                {convMode === 'thin-film' ? (
                    <div
                        data-squid-thin-film-guide
                        class="rounded border border-border border-l-2 border-l-accent bg-surface px-3 py-2 text-xs leading-snug text-foreground"
                    >
                        <strong class="text-accent">
                            <Bi
                                en="Thin-Film Volume Mode (A × t): "
                                zh="薄膜面积×厚度模式 (A × t) 换算原理："
                            />
                        </strong>
                        <MathSym symbol="M_s" /> = <em>m</em> / (<em>A</em> {'\u00b7'} <em>t</em>){' '}
                        <Bi
                            en="(1 emu = 10⁻³ A·m²). Divides measured total SQUID/VSM dipole moment m [emu] by macroscopic film volume V = A [mm²] × t [nm] without requiring crystal cell parameters."
                            zh="（1 emu = 10⁻³ A·m²）。由 SQUID / VSM 测得的薄膜样品总磁矩 m [emu] 除以宏观体积 V = A [mm²] × t [nm] 直接求得饱和磁化强度，无需晶胞体积或质量密度。"
                        />
                    </div>
                ) : null}

                <div
                    class={`border border-border rounded grid grid-cols-1 ${
                        isAdvanced ? 'md:grid-cols-3' : 'sm:grid-cols-2'
                    } gap-px bg-border overflow-hidden items-stretch`}
                >
                    <div class="p-2.5 flex flex-col justify-between gap-1.5 min-w-0 bg-background">
                        <div class="flex items-start justify-between gap-2 min-w-0">
                            <div class="min-w-0 flex-1 leading-snug">
                                <label
                                    for="cf-sq-src"
                                    class="cf-label text-text-muted cursor-pointer"
                                >
                                    <Bi en="Measured Quantity" zh="实验测量输入源" />
                                </label>
                                <span class="inline-flex items-center whitespace-nowrap align-middle ml-1">
                                    <StandaloneInfoPopover
                                        infoId="in_sq_source"
                                        symbolForAria="Measured experimental quantity"
                                    />
                                </span>
                            </div>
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

                    {convMode === 'unit-cell' && isAdvanced ? (
                        <SquidInputCell
                            id="cf-sq-rho"
                            infoId="in_sq_rho"
                            labelEn="Optional Exp. Density (XRD Check)"
                            labelZh="可选实测密度（XRD 核验）"
                            symbolBadge="rho_exp"
                            unit="g/cm^3"
                            placeholder={pickBilingual(
                                biCopy('Optional (e.g. 7.13)', '选填，如 7.13'),
                                locale,
                            )}
                            value={expRhoCrossCheckDraft}
                            onInput={setExpRhoCrossCheckDraft}
                        />
                    ) : convMode === 'mass-density' && isAdvanced ? (
                        <SquidInputCell
                            id="cf-sq-zfu"
                            infoId="in_Z_fu"
                            labelEn="Optional Formula Units (XRD Check)"
                            labelZh="可选单胞化学式数（XRD 核验）"
                            symbolBadge="Z_fu"
                            value={zFuDraft}
                            onInput={setZFuDraft}
                        />
                    ) : convMode === 'thin-film' && isAdvanced ? (
                        <div class="p-2.5 flex flex-col justify-between gap-1.5 text-xs bg-background min-w-0">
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
                                <div class="flex items-center gap-1.5 min-w-0">
                                    <input
                                        type="text"
                                        value={monoNmDraft}
                                        onInput={(e) =>
                                            setMonoNmDraft(
                                                (e.currentTarget as HTMLInputElement).value,
                                            )
                                        }
                                        aria-label={pickBilingual(
                                            biCopy(
                                                'Monolayer thickness in nm',
                                                '单原子层厚度 (nm)',
                                            ),
                                            locale,
                                        )}
                                        class="cf-input w-full h-8 border border-border rounded px-2.5 py-1 text-xs"
                                    />
                                    <span class="text-text-muted shrink-0 whitespace-nowrap">
                                        nm/layer
                                    </span>
                                </div>
                            ) : (
                                <span class="text-[11px] text-text-muted leading-snug">
                                    <Bi
                                        en="Enable for exfoliated 2D flakes (layer count × monolayer thickness)."
                                        zh="剥离二维薄片可勾选按“层数 × 单层厚度”计算。"
                                    />
                                </span>
                            )}
                        </div>
                    ) : null}
                </div>

                {formulaRes?.valid ||
                resolvedRhoXrd !== null ||
                (convMode === 'unit-cell' &&
                    isAdvanced &&
                    expRhoCrossCheckDraft.trim().length > 0) ? (
                    <div class="space-y-1.5">
                        <div class="text-xs cf-tabular text-text-muted flex items-center gap-4 flex-wrap">
                            {formulaRes?.valid ? (
                                <span>
                                    <Bi en="IUPAC Molar Mass: " zh="IUPAC 摩尔质量: " />
                                    <strong class="text-foreground">
                                        {formatScalarReadout(
                                            formulaRes.molarMass_g_mol.value,
                                            5,
                                        )}{' '}
                                        g/mol
                                    </strong>
                                </span>
                            ) : null}
                            {resolvedRhoXrd !== null ? (
                                <span>
                                    <Bi
                                        en="Derived XRD Crystal Density "
                                        zh="由 XRD 晶胞推算的理论密度 "
                                    />
                                    (<MathSym symbol="rho_XRD" />):{' '}
                                    <strong class="text-foreground">
                                        {formatScalarReadout(resolvedRhoXrd, 4)}{' '}
                                        <ChemUnit unit="g/cm^3" />
                                    </strong>
                                </span>
                            ) : null}
                            {resolvedDensityRelDiff !== null ? (
                                <span
                                    data-squid-density-check
                                    data-density-mismatch={
                                        resolvedDensityMismatch ? 'true' : 'false'
                                    }
                                    class="inline-flex items-center gap-1.5 flex-wrap"
                                >
                                    <span>
                                        |<MathSym symbol="rho_exp" /> {'\u2212'}{' '}
                                        <MathSym symbol="rho_XRD" />| /{' '}
                                        <MathSym symbol="rho_XRD" /> ={' '}
                                        <strong class="text-foreground">
                                            {formatScalarReadout(
                                                resolvedDensityRelDiff * 100,
                                                3,
                                            )}
                                            %
                                        </strong>
                                    </span>
                                    <FinalPill
                                        tone={resolvedDensityMismatch ? 'warn' : 'ok'}
                                    >
                                        {resolvedDensityMismatch ? (
                                            <Bi
                                                en="> 2% Density Mismatch"
                                                zh="密度偏差 > 2%"
                                            />
                                        ) : (
                                            <Bi en="≤ 2% XRD Match" zh="≤ 2% 吻合" />
                                        )}
                                    </FinalPill>
                                </span>
                            ) : convMode === 'unit-cell' &&
                              isAdvanced &&
                              expRhoCrossCheckDraft.trim().length > 0 &&
                              parseOptPositive(expRhoCrossCheckDraft) === undefined ? (
                                <span
                                    role="alert"
                                    data-squid-density-invalid
                                    class="text-foreground font-medium"
                                >
                                    <Bi
                                        en="Enter a positive density (> 0 g/cm³) for XRD cross-check."
                                        zh="请输入大于 0 的实测密度 (g/cm³) 以交叉核验 XRD 理论密度。"
                                    />
                                </span>
                            ) : null}
                        </div>

                        {resolvedDensityMismatch &&
                        resolvedRhoExp !== null &&
                        resolvedRhoXrd !== null &&
                        resolvedDensityRelDiff !== null ? (
                            <div
                                role="status"
                                data-squid-density-warning
                                class="border border-dashed border-accent rounded bg-surface px-3 py-2 text-xs cf-sublabel text-foreground leading-snug"
                            >
                                <Bi
                                    en={`Measured density (${formatScalarReadout(resolvedRhoExp, 4)} g/cm\u00b3) deviates from crystallographic XRD density (${formatScalarReadout(resolvedRhoXrd, 4)} g/cm\u00b3) by ${formatScalarReadout(resolvedDensityRelDiff * 100, 3)}% (> 2% threshold). Check sample porosity, off-stoichiometry / vacancy fraction, or unit-cell Z_fu and V_uc conventions.`}
                                    zh={`实测质量密度（${formatScalarReadout(resolvedRhoExp, 4)} g/cm\u00b3）与 XRD 理论晶胞密度（${formatScalarReadout(resolvedRhoXrd, 4)} g/cm\u00b3）相对偏差达 ${formatScalarReadout(resolvedDensityRelDiff * 100, 3)}%（超出 2% 容差阈值）。请核查样品孔隙率、非整比缺位组分或单胞化学式数 Z_fu 与晶胞体积 V_uc 约定。`}
                                />
                            </div>
                        ) : null}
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
                                        en="Apply to Core & Return →"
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
                                <Bi
                                    en="Apply to Core (Stay on Page)"
                                    zh="填入主计算器（留在本页）"
                                />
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
                    (() => {
                        const issue = describeSquidConversionIssue({
                            convMode,
                            magSource,
                            magValueDraft,
                            formulaDraft,
                            formulaValid: formulaRes ? formulaRes.valid : null,
                            formulaReason: formulaRes?.molarMass_g_mol.reason ?? null,
                            nMagDraft,
                            zFuDraft,
                            vUcA3Draft,
                            rhoDraft,
                            areaMm2Draft,
                            thickNmDraft,
                            useVdwLayers,
                            isAdvanced,
                            layerCountDraft,
                            monoNmDraft,
                        });
                        return (
                            <div
                                role="alert"
                                data-squid-error
                                data-squid-issue-kind={issue.kind}
                                class="border border-dashed border-accent rounded bg-surface px-3 py-2.5 flex items-center justify-between gap-2.5 flex-wrap text-xs text-foreground"
                            >
                                <div class="space-y-1 min-w-0 flex-1">
                                    <RichBiProse text={biCopy(issue.message.en, issue.message.zh)} />
                                </div>
                                <div class="flex items-center gap-1.5 flex-wrap shrink-0">
                                    {issue.kind === 'mtotal-requires-thin-film' ? (
                                        <button
                                            type="button"
                                            data-action="squid-switch-thin-film"
                                            onClick={() => {
                                                setConvMode('thin-film');
                                            }}
                                            class={BTN_SMALL_PRIMARY}
                                        >
                                            <Bi
                                                en="Switch to Thin Film (A × t)"
                                                zh="切换至薄膜面积×厚度模式"
                                            />
                                        </button>
                                    ) : null}
                                    {issue.kind === 'thin-film-incompatible-source' ? (
                                        <>
                                            <button
                                                type="button"
                                                data-action="squid-use-mtotal"
                                                onClick={() => {
                                                    setMagSource('m_total_emu');
                                                }}
                                                class={BTN_SMALL_PRIMARY}
                                            >
                                                <Bi
                                                    en="Use Total Moment m [emu]"
                                                    zh="改用样品总磁矩 m [emu]"
                                                />
                                            </button>
                                            <button
                                                type="button"
                                                data-action="squid-switch-unit-cell"
                                                onClick={() => {
                                                    setConvMode('unit-cell');
                                                }}
                                                class={BTN_SMALL}
                                            >
                                                <Bi
                                                    en="Switch to XRD Unit Cell"
                                                    zh="改用 XRD 晶胞模式"
                                                />
                                            </button>
                                        </>
                                    ) : null}
                                </div>
                            </div>
                        );
                    })()
                ) : null}
            </div>
        </section>
    );
}
