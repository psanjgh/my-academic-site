/**
 * Sub-Module: Multiscale DFT / Atomistic-to-Continuum & Crystallographic Unit-Cell Mapper
 * (`src/components/calculator/final/SubLabMultiscale.tsx`).
 *
 * - Maps Heisenberg `J_ij`, Moriya `d_ij`, single-ion `k_u`, and site moment `mu_s`
 *   into continuum `{A_ex, D, K_u1, M_s}` across Honeycomb, Triangular, Square, and Cubic lattices.
 * - Includes direct Crystallographic Unit-Cell `Z_fu * mu_fu / V_uc -> M_s` mapping
 *   (accessible in both Basic and Advanced modes, with one-click cross-link back to SQUID/VSM).
 * - Supports direct focus/highlight deep-linking from Core `Convert ->` triggers on
 *   `A_ex`, `K_u1`, `D`, and `M_s`, plus disambiguated `Apply & Return to Core ->` vs
 *   `Apply & Stay Here` buttons.
 * - Zero `U+2014` em-dashes, zero raw ASCII math leaks.
 */

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Bi, biCopy } from '../../../utils/calculator/bi.ts';
import {
    runAtomisticToContinuumAsync,
    runUnitCellMagnetizationAsync,
} from '../../../utils/calculator/lazyEngines.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type { BilingualCopy } from '../../../utils/calculator/types.ts';
import { formatSiScientificNumber } from '../../../utils/calculator/units.ts';
import type {
    AtomisticConvention,
    AtomisticOutput,
    HoneycombLengthMode,
    LatticeType,
    QuantityResult,
} from '../../../utils/micromag/types.ts';
import {
    BTN_PRIMARY,
    BTN_SECONDARY,
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalKpiBox,
    StandaloneInfoPopover,
} from './FinalPrimitives.tsx';
import { ChemUnit, MathSym, type DerivedInfoId } from './MathTokens.tsx';
import type {
    FinalDisclosureMode,
    ParamConverterFocusRequest,
    ParamConverterFocusTarget,
} from './finalTypes.ts';

export interface SubLabMultiscaleProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly onReturnToCore?: () => void;
    readonly onSwitchToSquidMs?: () => void;
    readonly focusRequest?: ParamConverterFocusRequest | null;
}

const LATTICE_LABEL: Readonly<Record<LatticeType, BilingualCopy>> = Object.freeze({
    honeycomb: biCopy('Honeycomb (2D)', '蜂窝晶格'),
    triangular: biCopy('Triangular (2D)', '三角晶格'),
    square: biCopy('Square (2D)', '四方晶格'),
    cubic: biCopy('Simple Cubic (3D)', '简单立方'),
});

const MEV_TO_J = 1.602176634e-22;
const ANGSTROM_TO_M = 1e-10;
const ANGSTROM3_TO_M3 = 1e-30;

function parseFiniteDraft(raw: string, fallback: number): number {
    const n = Number(raw.trim());
    return Number.isFinite(n) ? n : fallback;
}

function MultiscaleScalarInput(props: {
    readonly id: string;
    readonly symbol: string;
    readonly infoId?: DerivedInfoId;
    readonly labelEn: string;
    readonly labelZh: string;
    readonly unit?: string;
    readonly value: string;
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
                    <label
                        for={props.id}
                        class="text-xs font-medium text-foreground cursor-pointer"
                    >
                        <MathSym symbol={props.symbol} /> ·{' '}
                        <Bi en={props.labelEn} zh={props.labelZh} />
                    </label>
                    {props.infoId !== undefined ? (
                        <StandaloneInfoPopover
                            infoId={props.infoId}
                            symbolForAria={props.symbol}
                        />
                    ) : null}
                </span>
                {props.unit ? <ChemUnit unit={props.unit} className="text-text-muted" /> : null}
            </div>
            <input
                id={props.id}
                type="text"
                inputMode="decimal"
                value={props.value}
                onInput={(e) => props.onInput((e.currentTarget as HTMLInputElement).value)}
                class="cf-input w-full min-w-0 border border-border rounded bg-background px-2.5 py-1 text-foreground focus:border-accent focus:outline-none"
            />
        </div>
    );
}

const TARGET_TO_INPUT_ID: Readonly<Partial<Record<ParamConverterFocusTarget, string>>> =
    Object.freeze({
        'lattice-aex': 'cf-at-j',
        'lattice-d': 'cf-at-d',
        'lattice-dind': 'cf-at-d',
        'lattice-dbulk': 'cf-at-d',
        'lattice-ku1': 'cf-at-ku',
        'lattice-ms': 'cf-uc-mu',
    });

export function SubLabMultiscale(props: SubLabMultiscaleProps): JSX.Element {
    const { store, disclosureMode, onReturnToCore, onSwitchToSquidMs, focusRequest } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const f = store.fields;

    const [lattice, setLattice] = useState<LatticeType>('honeycomb');
    const [convention, setConvention] = useState<AtomisticConvention>('half-sum');
    const [honeycombMode, setHoneycombMode] = useState<HoneycombLengthMode>('lattice');
    const [jMevDraft, setJMevDraft] = useState('15.0');
    const [dMevDraft, setDMevDraft] = useState('0.8');
    const [kuMevDraft, setKuMevDraft] = useState('0.35');
    const [muSBohrDraft, setMuSBohrDraft] = useState('2.0');
    const [aAngDraft, setAAngDraft] = useState('4.02');
    const [tzAngDraft, setTzAngDraft] = useState('8.15');
    const [dmiTarget, setDmiTarget] = useState<'D_ind' | 'D_bulk'>(() => {
        if (focusRequest?.target === 'lattice-dbulk') return 'D_bulk';
        if (focusRequest?.target === 'lattice-dind') return 'D_ind';
        const db = f.D_bulk.siValue.value;
        const di = f.D_ind.siValue.value;
        return db !== null && db !== 0 && (di === null || di === 0) ? 'D_bulk' : 'D_ind';
    });
    const [appliedAtomTarget, setAppliedAtomTarget] = useState<'D_ind' | 'D_bulk' | null>(null);

    const [zFuDraft, setZFuDraft] = useState('2');
    const [muFuDraft, setMuFuDraft] = useState('4.8');
    const [vUcA3Draft, setVUcA3Draft] = useState('238.5');
    const [ucMsResult, setUcMsResult] = useState<QuantityResult | null>(null);
    const [appliedUcSi, setAppliedUcSi] = useState<string | null>(null);

    const [atomOut, setAtomOut] = useState<AtomisticOutput | null>(null);
    const [activeHighlightTarget, setActiveHighlightTarget] =
        useState<ParamConverterFocusTarget | null>(null);

    useEffect(() => {
        if (!focusRequest || focusRequest.seq <= 0) return;
        if (focusRequest.target === 'lattice-dbulk') {
            setDmiTarget('D_bulk');
        } else if (focusRequest.target === 'lattice-dind') {
            setDmiTarget('D_ind');
        }
        const targetId = TARGET_TO_INPUT_ID[focusRequest.target];
        if (!targetId) return;
        setActiveHighlightTarget(focusRequest.target);
        const timer = setTimeout(() => setActiveHighlightTarget(null), 1800);
        if (typeof document !== 'undefined') {
            requestAnimationFrame(() => {
                const el = document.getElementById(targetId) as HTMLInputElement | null;
                if (el) {
                    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                    el.focus();
                }
            });
        }
        return () => clearTimeout(timer);
    }, [focusRequest?.seq, focusRequest?.target]);

    useEffect(() => {
        let cancelled = false;
        setAppliedAtomTarget(null);
        setAppliedUcSi(null);
        const jMev = parseFiniteDraft(jMevDraft, NaN);
        const dMev = parseFiniteDraft(dMevDraft, 0);
        const kuMev = parseFiniteDraft(kuMevDraft, 0);
        const muS = parseFiniteDraft(muSBohrDraft, NaN);
        const aAng = parseFiniteDraft(aAngDraft, NaN);
        const tzAng = parseFiniteDraft(tzAngDraft, NaN);

        if (Number.isFinite(jMev) && Number.isFinite(muS) && muS >= 0 && aAng > 0) {
            void runAtomisticToContinuumAsync({
                lattice,
                convention,
                J_J: jMev * MEV_TO_J,
                d_J: dMev * MEV_TO_J,
                k_u_J: kuMev * MEV_TO_J,
                mu_s_bohr: muS,
                a: aAng * ANGSTROM_TO_M,
                ...(lattice !== 'cubic' && tzAng > 0 ? { t_z: tzAng * ANGSTROM_TO_M } : {}),
                ...(lattice === 'honeycomb' ? { honeycombLengthMode: honeycombMode } : {}),
            })
                .then((res) => {
                    if (!cancelled) setAtomOut(res);
                })
                .catch(() => {});
        } else {
            setAtomOut(null);
        }

        const zFu = parseFiniteDraft(zFuDraft, 0);
        const muFu = parseFiniteDraft(muFuDraft, -1);
        const vUcA3 = parseFiniteDraft(vUcA3Draft, 0);
        if (zFu > 0 && muFu >= 0 && vUcA3 > 0) {
            void runUnitCellMagnetizationAsync({
                Z_fu: zFu,
                mu_fu: muFu,
                V_uc: vUcA3 * ANGSTROM3_TO_M3,
            })
                .then((res) => {
                    if (!cancelled) setUcMsResult(res);
                })
                .catch(() => {});
        } else {
            setUcMsResult(null);
        }

        return () => {
            cancelled = true;
        };
    }, [
        lattice,
        convention,
        honeycombMode,
        jMevDraft,
        dMevDraft,
        kuMevDraft,
        muSBohrDraft,
        aAngDraft,
        tzAngDraft,
        zFuDraft,
        muFuDraft,
        vUcA3Draft,
    ]);

    const applyMappedAtomisticToStore = (): boolean => {
        if (!atomOut || !atomOut.valid) return false;
        let wrote = false;
        if (
            atomOut.A_ex.status === 'ok' &&
            atomOut.A_ex.value !== null &&
            atomOut.A_ex.value > 0
        ) {
            f.A_ex.setSiValue(atomOut.A_ex.value, { displaySignificantDigits: 5 });
            wrote = true;
        }
        if (atomOut.D.status === 'ok' && atomOut.D.value !== null) {
            if (dmiTarget === 'D_bulk') {
                f.D_bulk.setSiValue(atomOut.D.value, { displaySignificantDigits: 5 });
                if (atomOut.D.value !== 0 && (f.D_ind.siValue.value ?? 0) !== 0) {
                    f.D_ind.setSiValue(0);
                }
            } else {
                f.D_ind.setSiValue(atomOut.D.value, { displaySignificantDigits: 5 });
                if (atomOut.D.value !== 0 && (f.D_bulk.siValue.value ?? 0) !== 0) {
                    f.D_bulk.setSiValue(0);
                }
            }
            wrote = true;
        }
        if (atomOut.K_u1.status === 'ok' && atomOut.K_u1.value !== null) {
            f.K_u1.setSiValue(atomOut.K_u1.value, { displaySignificantDigits: 5 });
            wrote = true;
        }
        if (atomOut.M_s.status === 'ok' && atomOut.M_s.value !== null && atomOut.M_s.value > 0) {
            f.M_s.setSiValue(atomOut.M_s.value, { displaySignificantDigits: 5 });
            wrote = true;
        }
        if (wrote) {
            setAppliedAtomTarget(dmiTarget);
        }
        return wrote;
    };

    const applyUnitCellMsToStore = (): boolean => {
        const val = ucMsResult?.status === 'ok' ? ucMsResult.value : null;
        if (val === null || !Number.isFinite(val) || val <= 0) return false;
        f.M_s.setSiValue(val, { displaySignificantDigits: 5 });
        setAppliedUcSi(`${formatSiScientificNumber(val, 5)} A/m`);
        return true;
    };

    return (
        <section
            id="cf-subpanel-multiscale"
            role="tabpanel"
            aria-labelledby="cf-subtab-multiscale"
            class="border border-border rounded bg-background overflow-hidden min-w-0"
        >
            <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                <div>
                    <h2 class="cf-section-title m-0 text-foreground">
                        <Bi
                            en="Multiscale DFT / Atomistic-to-Continuum & Crystal Lattice Bridge"
                            zh="第一性原理 / 原子级自旋哈密顿量与晶胞磁矩映射"
                        />
                    </h2>
                    <div class="cf-sublabel text-text-muted">
                        <Bi en="Maps Heisenberg " zh="将晶格 Heisenberg 交换 " />
                        <MathSym symbol="J_ij" />
                        <Bi en=", DM vector " zh="、DM 矢量 " />
                        <MathSym symbol="d_ij" />
                        <Bi en=", single-ion " zh="、单格点各向异性 " />
                        <MathSym symbol="k_u" />
                        <Bi en=" & crystal moment into continuum " zh=" 与晶胞磁矩换算为连续介质 " />
                        <MathSym symbol="A_ex" />, <MathSym symbol="D" />,{' '}
                        <MathSym symbol="K_u1" />, <MathSym symbol="M_s" />.
                    </div>
                </div>

                <div class="flex items-center gap-1.5 flex-wrap">
                    {(isAdvanced
                        ? (['honeycomb', 'triangular', 'square', 'cubic'] as ReadonlyArray<LatticeType>)
                        : (['honeycomb', 'triangular', 'cubic'] as ReadonlyArray<LatticeType>)
                    ).map((lat) => (
                        <button
                            key={lat}
                            type="button"
                            aria-pressed={lattice === lat ? 'true' : 'false'}
                            onClick={() => setLattice(lat)}
                            class={lattice === lat ? BTN_SMALL_PRIMARY : BTN_SMALL}
                        >
                            <Bi text={LATTICE_LABEL[lat]} />
                        </button>
                    ))}
                    {isAdvanced ? (
                        <>
                            <button
                                type="button"
                                onClick={() =>
                                    setConvention(
                                        convention === 'half-sum' ? 'double-sum' : 'half-sum',
                                    )
                                }
                                class={BTN_SMALL}
                            >
                                {convention === 'half-sum' ? (
                                    <>
                                        1/2 {'\u2211'} <MathSym symbol="J_ij" />{' '}
                                        <Bi en="(pair once)" zh="(单计键)" />
                                    </>
                                ) : (
                                    <>
                                        {'\u2211'} <MathSym symbol="J_ij" />{' '}
                                        <Bi en="(double sum)" zh="(双计键)" />
                                    </>
                                )}
                            </button>
                            {lattice === 'honeycomb' ? (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setHoneycombMode(
                                            honeycombMode === 'lattice' ? 'bond' : 'lattice',
                                        )
                                    }
                                    class={BTN_SMALL}
                                >
                                    {honeycombMode === 'lattice' ? (
                                        <>
                                            <MathSym symbol="a" />{' '}
                                            <Bi en="= lattice" zh="= 晶格常数" />
                                        </>
                                    ) : (
                                        <>
                                            <MathSym symbol="a" />{' '}
                                            <Bi en="= NN bond" zh="= 近邻键长" />
                                        </>
                                    )}
                                </button>
                            ) : null}
                        </>
                    ) : null}
                    <div
                        role="group"
                        aria-label="Continuum DMI target symmetry"
                        class="inline-flex items-stretch h-7 border border-border rounded overflow-hidden bg-background text-xs"
                    >
                        <button
                            type="button"
                            data-multiscale-dmi-target="D_ind"
                            aria-pressed={dmiTarget === 'D_ind' ? 'true' : 'false'}
                            onClick={() => {
                                setDmiTarget('D_ind');
                                setAppliedAtomTarget(null);
                            }}
                            class={`cf-seg-btn px-2 text-xs cursor-pointer ${
                                dmiTarget === 'D_ind'
                                    ? 'bg-accent text-background'
                                    : 'bg-background text-foreground hover:text-accent'
                            }`}
                        >
                            <MathSym symbol="D_ind" />
                        </button>
                        <button
                            type="button"
                            data-multiscale-dmi-target="D_bulk"
                            aria-pressed={dmiTarget === 'D_bulk' ? 'true' : 'false'}
                            onClick={() => {
                                setDmiTarget('D_bulk');
                                setAppliedAtomTarget(null);
                            }}
                            class={`cf-seg-btn px-2 text-xs border-l border-border cursor-pointer ${
                                dmiTarget === 'D_bulk'
                                    ? 'bg-accent text-background'
                                    : 'bg-background text-foreground hover:text-accent'
                            }`}
                        >
                            <MathSym symbol="D_bulk" />
                        </button>
                    </div>
                    <StandaloneInfoPopover
                        infoId="in_atom_conv"
                        symbolForAria="Atomistic Heisenberg lattice and summation convention"
                    />
                </div>
            </div>

            <div class="p-3.5 space-y-3.5">
                {/* Frictionless Dual-M_s Cross-Link Banner back to SQUID / VSM Magnetometry */}
                {onSwitchToSquidMs ? (
                    <div
                        data-ms-crosslink="to-squid"
                        class="border border-border rounded bg-surface px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs"
                    >
                        <span class="cf-sublabel text-text-muted">
                            <Bi
                                en={'Starting from experimental SQUID / VSM magnetometry (emu, emu/g, emu/mol, 4\u03c0'}
                                zh={'若从实验 SQUID / VSM 磁强计测量数据 (emu, emu/g, emu/mol, 4\u03c0'}
                            />
                            <MathSym symbol="M_s" />
                            <Bi en=" [G])?" zh=" [G]) 出发换算饱和磁化强度：" />
                        </span>
                        <button
                            type="button"
                            data-action="crosslink-to-squid-ms"
                            onClick={onSwitchToSquidMs}
                            class={BTN_SMALL}
                        >
                            <Bi en="SQUID / VSM Magnetometry " zh="切换至 SQUID / VSM 磁矩换算 " />
                            <MathSym symbol="M_s" /> {'\u2192'}
                        </button>
                    </div>
                ) : null}

                <div class="border border-border rounded grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
                    <MultiscaleScalarInput
                        id="cf-at-j"
                        symbol="J_ij"
                        infoId="in_J_ij"
                        labelEn="Exchange Coupling"
                        labelZh="最近邻交换"
                        unit="meV"
                        highlighted={activeHighlightTarget === 'lattice-aex'}
                        value={jMevDraft}
                        onInput={setJMevDraft}
                    />
                    <MultiscaleScalarInput
                        id="cf-at-d"
                        symbol="d_ij"
                        infoId="in_d_ij"
                        labelEn="Bond DMI Vector"
                        labelZh="键合 DMI 幅值"
                        unit="meV"
                        highlighted={
                            activeHighlightTarget === 'lattice-d' ||
                            activeHighlightTarget === 'lattice-dind' ||
                            activeHighlightTarget === 'lattice-dbulk'
                        }
                        value={dMevDraft}
                        onInput={setDMevDraft}
                    />
                    <MultiscaleScalarInput
                        id="cf-at-ku"
                        symbol="k_u"
                        infoId="in_k_u"
                        labelEn="Single-Ion Anisotropy"
                        labelZh="单格点各向异性"
                        unit="meV"
                        highlighted={activeHighlightTarget === 'lattice-ku1'}
                        value={kuMevDraft}
                        onInput={setKuMevDraft}
                    />
                </div>
                <div class="border border-border rounded grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
                    <MultiscaleScalarInput
                        id="cf-at-mus"
                        symbol="mu_s"
                        infoId="in_mu_s"
                        labelEn="Site Moment"
                        labelZh="格点磁矩"
                        unit="uB"
                        highlighted={activeHighlightTarget === 'lattice-ms'}
                        value={muSBohrDraft}
                        onInput={setMuSBohrDraft}
                    />
                    <MultiscaleScalarInput
                        id="cf-at-a"
                        symbol="a"
                        infoId="in_a_lat"
                        labelEn="Lattice Constant"
                        labelZh="面内晶格常数"
                        unit="angstrom"
                        value={aAngDraft}
                        onInput={setAAngDraft}
                    />
                    <MultiscaleScalarInput
                        id="cf-at-tz"
                        symbol="t_z"
                        infoId="in_t_z"
                        labelEn="Layer Spacing"
                        labelZh="层间有效厚度"
                        unit="angstrom"
                        value={tzAngDraft}
                        onInput={setTzAngDraft}
                    />
                </div>

                {atomOut?.valid ? (
                    <div class="space-y-2.5">
                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            <FinalKpiBox
                                symbol="A_ex"
                                infoId="A_ex_atom"
                                label={biCopy('Continuum Exchange', '连续交换刚度')}
                                quantity={atomOut.A_ex}
                                siUnit="J/m"
                                engUnit="pJ/m"
                                store={store}
                                showSiCopy={isAdvanced}
                            />
                            <FinalKpiBox
                                symbol="D"
                                infoId="D_atom"
                                label={biCopy('Continuum DMI', '连续 DMI 常数')}
                                quantity={atomOut.D}
                                siUnit="J/m^2"
                                engUnit="mJ/m^2"
                                store={store}
                                showSiCopy={isAdvanced}
                            />
                            <FinalKpiBox
                                symbol="K_u1"
                                infoId="K_u1_atom"
                                label={biCopy('Continuum Anisotropy', '连续单轴各向异性')}
                                quantity={atomOut.K_u1}
                                siUnit="J/m^3"
                                engUnit="kJ/m^3"
                                store={store}
                                showSiCopy={isAdvanced}
                            />
                            <FinalKpiBox
                                symbol="M_s"
                                infoId="M_s_atom"
                                label={biCopy('Continuum Magnetization', '连续饱和磁化强度')}
                                quantity={atomOut.M_s}
                                siUnit="A/m"
                                engUnit="kA/m"
                                store={store}
                                showSiCopy={isAdvanced}
                            />
                        </div>
                        <div class="flex items-center gap-2 flex-wrap">
                            {onReturnToCore ? (
                                <button
                                    type="button"
                                    data-action="apply-atomistic-return"
                                    onClick={() => {
                                        if (applyMappedAtomisticToStore()) {
                                            onReturnToCore();
                                        }
                                    }}
                                    class={BTN_PRIMARY}
                                >
                                    <Bi
                                        en="Apply Mapped & Return to Core →"
                                        zh="填入主计算器并返回 →"
                                    />
                                </button>
                            ) : null}
                            <button
                                type="button"
                                data-action="apply-atomistic-stay"
                                onClick={() => {
                                    applyMappedAtomisticToStore();
                                }}
                                class={BTN_SECONDARY}
                            >
                                <Bi en="Apply & Stay Here" zh="仅填入（留在本页）" />
                            </button>
                            {appliedAtomTarget !== null ? (
                                <span
                                    role="status"
                                    data-atomistic-applied-pill
                                    class="inline-flex items-center gap-1 rounded border border-accent bg-surface px-2.5 py-1 text-xs text-accent font-medium"
                                >
                                    <span>{'\u2713'}</span>
                                    <Bi en="Applied " zh="已填入 " />
                                    <MathSym symbol="A_ex" />,{' '}
                                    <MathSym symbol={appliedAtomTarget} />,{' '}
                                    <MathSym symbol="K_u1" />, <MathSym symbol="M_s" />
                                </span>
                            ) : null}
                        </div>
                    </div>
                ) : (
                    <div
                        role="status"
                        data-multiscale-validation
                        class="border border-dashed border-accent rounded bg-surface px-3 py-2 text-xs text-foreground"
                    >
                        <Bi
                            en="Enter finite exchange coupling, non-negative site moment, and positive lattice constant (plus positive layer spacing on 2D lattices) to evaluate continuum parameters."
                            zh="请输入有效的交换耦合常数、非负格点磁矩与正值晶格常数（二维晶格需同时提供正值层间有效厚度）以计算连续微磁参数。"
                        />
                    </div>
                )}

                {/* Direct Crystallographic Unit-Cell Magnetization (Z_fu * mu_fu / V_uc -> M_s) */}
                <div class="border border-border rounded bg-background overflow-hidden min-w-0">
                    <div class="px-3 py-2 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap text-xs">
                        <span class="font-medium text-foreground">
                            <Bi
                                en="Direct Crystallographic Unit-Cell Magnetization ("
                                zh="晶体学晶胞磁矩直接换算 ("
                            />
                            <MathSym symbol="Z_fu" /> · <MathSym symbol="mu_fu" /> /{' '}
                            <MathSym symbol="V_uc" /> {'\u2192'} <MathSym symbol="M_s" />)
                        </span>
                        <div class="flex items-center gap-1.5 flex-wrap">
                            {onReturnToCore ? (
                                <button
                                    type="button"
                                    data-action="apply-unitcell-ms-return"
                                    disabled={
                                        ucMsResult?.status !== 'ok' || ucMsResult.value === null
                                    }
                                    onClick={() => {
                                        if (applyUnitCellMsToStore()) {
                                            onReturnToCore();
                                        }
                                    }}
                                    class={BTN_SMALL_PRIMARY}
                                >
                                    <Bi en="Apply " zh="填入 " />
                                    <MathSym symbol="M_s" />
                                    <Bi en=" & Return →" zh=" 并返回 →" />
                                </button>
                            ) : null}
                            <button
                                type="button"
                                data-action="apply-unitcell-ms-stay"
                                disabled={ucMsResult?.status !== 'ok' || ucMsResult.value === null}
                                onClick={() => {
                                    applyUnitCellMsToStore();
                                }}
                                class={BTN_SMALL}
                            >
                                <Bi en="Apply Only" zh="仅填入" />
                            </button>
                            {appliedUcSi ? (
                                <span class="cf-code text-[11px] text-accent">
                                    {'\u2713'} {appliedUcSi}
                                </span>
                            ) : null}
                        </div>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border items-center">
                        <MultiscaleScalarInput
                            id="cf-uc-z"
                            symbol="Z_fu"
                            infoId="in_Z_fu"
                            labelEn="Formula Units / Cell"
                            labelZh="单胞化学式数"
                            value={zFuDraft}
                            onInput={setZFuDraft}
                        />
                        <MultiscaleScalarInput
                            id="cf-uc-mu"
                            symbol="mu_fu"
                            infoId="in_mu_fu"
                            labelEn="Moment / f.u."
                            labelZh="每化学式磁矩"
                            unit="uB"
                            highlighted={activeHighlightTarget === 'lattice-ms'}
                            value={muFuDraft}
                            onInput={setMuFuDraft}
                        />
                        <MultiscaleScalarInput
                            id="cf-uc-v"
                            symbol="V_uc"
                            infoId="in_V_uc"
                            labelEn="Unit-Cell Volume"
                            labelZh="晶胞体积"
                            unit="Å^3"
                            value={vUcA3Draft}
                            onInput={setVUcA3Draft}
                        />
                        <div class="p-2.5">
                            <FinalKpiBox
                                symbol="M_s"
                                infoId="M_s_uc"
                                label={biCopy('Unit-Cell Magnetization', '晶胞换算饱和磁化')}
                                quantity={ucMsResult}
                                siUnit="A/m"
                                engUnit="kA/m"
                                store={store}
                            />
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
