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
import { Bi, biCopy, pickBilingual } from '../../../utils/calculator/bi.ts';
import {
    runAtomisticToContinuumAsync,
} from '../../../utils/calculator/lazyEngines.ts';
import { localeSignal } from '../../../utils/calculator/runtime.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type { BilingualCopy } from '../../../utils/calculator/types.ts';
import type {
    AtomisticConvention,
    AtomisticOutput,
    LatticeLengthMode,
    LatticeType,
} from '../../../utils/micromag/types.ts';
import {
    BTN_JUMP,
    BTN_PRIMARY,
    BTN_SECONDARY,
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalKpiBox,
    StandaloneInfoPopover,
} from './FinalPrimitives.tsx';
import { ChemUnit, MathSym, type DerivedInfoId } from './MathTokens.tsx';
import {
    formatScalarReadout,
    type FinalDisclosureMode,
    type ParamConverterFocusRequest,
    type ParamConverterFocusTarget,
} from './finalTypes.ts';

export interface SubLabMultiscaleProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly onReturnToCore?: () => void;
    readonly onSwitchToSquidMs?: () => void;
    readonly focusRequest?: ParamConverterFocusRequest | null;
}

const BASIC_LATTICES: ReadonlyArray<LatticeType> = Object.freeze([
    'honeycomb',
    'triangular',
    'square',
    'cubic',
]);

const ADVANCED_EXTRA_LATTICES: ReadonlyArray<LatticeType> = Object.freeze([
    'bcc',
    'fcc',
    'hexagonal',
]);

const ALL_LATTICES: ReadonlyArray<LatticeType> = Object.freeze([
    ...BASIC_LATTICES,
    ...ADVANCED_EXTRA_LATTICES,
]);

const LATTICE_LABEL: Readonly<Record<LatticeType, BilingualCopy>> = Object.freeze({
    honeycomb: biCopy('Honeycomb (2D)', '蜂窝晶格 (2D)'),
    triangular: biCopy('Triangular (2D)', '三角晶格 (2D)'),
    square: biCopy('Square (2D)', '正方晶格 (2D)'),
    cubic: biCopy('Simple Cubic (3D)', '简单立方 SC (3D)'),
    bcc: biCopy('BCC (3D)', '体心立方 BCC (3D)'),
    fcc: biCopy('FCC (3D)', '面心立方 FCC (3D)'),
    hexagonal: biCopy('Hexagonal / HCP (3D)', '六方密排 / 层状六方 HCP (3D)'),
});

function isCubic3DLattice(lat: LatticeType): boolean {
    return lat === 'cubic' || lat === 'bcc' || lat === 'fcc';
}

/**
 * Isolates optional 3D HCP `c/2` override draft (`''` = ideal close-packed `t_z = sqrt(2/3) * a_0`)
 * from 2D layered `t_z` draft (`'8.15'` Å) so switching between 2D vdW lattices and 3D HCP never
 * cross-contaminates `c/a` or breaks 2D evaluation upon switching back.
 */
export function resolveActiveMultiscaleTzDraft(
    lattice: LatticeType,
    tz2dAngDraft: string,
    hcpHalfCAngDraft: string,
): {
    readonly activeDraft: string;
    readonly requiresExplicitTz: boolean;
    readonly explicitTzMeters: number | undefined;
    readonly tzValid: boolean;
} {
    if (isCubic3DLattice(lattice)) {
        return {
            activeDraft: '',
            requiresExplicitTz: false,
            explicitTzMeters: undefined,
            tzValid: true,
        };
    }
    const isHcp = lattice === 'hexagonal';
    const activeDraft = isHcp ? hcpHalfCAngDraft : tz2dAngDraft;
    const trimmed = activeDraft.trim();
    const parsedAng = trimmed === '' ? NaN : parseFiniteDraft(trimmed, NaN);
    const requiresExplicitTz = !isHcp;
    const tzValid = requiresExplicitTz ? parsedAng > 0 : trimmed === '' || parsedAng > 0;
    const explicitTzMeters = parsedAng > 0 ? parsedAng * ANGSTROM_TO_M : undefined;
    return {
        activeDraft,
        requiresExplicitTz,
        explicitTzMeters,
        tzValid,
    };
}

const MEV_TO_J = 1.602176634e-22;
const ANGSTROM_TO_M = 1e-10;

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
    readonly placeholder?: string;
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
                placeholder={props.placeholder}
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
        'lattice-ms': 'cf-at-mus',
    });

export function SubLabMultiscale(props: SubLabMultiscaleProps): JSX.Element {
    const { store, disclosureMode, onReturnToCore, onSwitchToSquidMs, focusRequest } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const locale = localeSignal.value;
    const f = store.fields;

    const [lattice, setLattice] = useState<LatticeType>('honeycomb');
    const [convention, setConvention] = useState<AtomisticConvention>('half-sum');
    const [lengthMode, setLengthMode] = useState<LatticeLengthMode>('lattice');
    const [jMevDraft, setJMevDraft] = useState('15.0');
    const [dMevDraft, setDMevDraft] = useState('0.8');
    const [kuMevDraft, setKuMevDraft] = useState('0.35');
    const [muSBohrDraft, setMuSBohrDraft] = useState('2.0');
    const [aAngDraft, setAAngDraft] = useState('4.02');
    const [tz2dAngDraft, setTz2dAngDraft] = useState('8.15');
    const [hcpHalfCAngDraft, setHcpHalfCAngDraft] = useState('');
    const [dmiTarget, setDmiTarget] = useState<'D_ind' | 'D_bulk'>(() => {
        if (focusRequest?.target === 'lattice-dbulk') return 'D_bulk';
        if (focusRequest?.target === 'lattice-dind') return 'D_ind';
        const db = f.D_bulk.siValue.value;
        const di = f.D_ind.siValue.value;
        return db !== null && db !== 0 && (di === null || di === 0) ? 'D_bulk' : 'D_ind';
    });
    const [appliedAtomTarget, setAppliedAtomTarget] = useState<'D_ind' | 'D_bulk' | null>(null);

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
        const jMev = parseFiniteDraft(jMevDraft, NaN);
        const dMev = parseFiniteDraft(dMevDraft, 0);
        const kuMev = parseFiniteDraft(kuMevDraft, 0);
        const muS = parseFiniteDraft(muSBohrDraft, NaN);
        const aAng = parseFiniteDraft(aAngDraft, NaN);
        const tzState = resolveActiveMultiscaleTzDraft(lattice, tz2dAngDraft, hcpHalfCAngDraft);

        if (
            Number.isFinite(jMev) &&
            Number.isFinite(muS) &&
            muS >= 0 &&
            aAng > 0 &&
            tzState.tzValid
        ) {
            void runAtomisticToContinuumAsync({
                lattice,
                convention,
                lengthMode,
                J_J: jMev * MEV_TO_J,
                d_J: dMev * MEV_TO_J,
                k_u_J: kuMev * MEV_TO_J,
                mu_s_bohr: muS,
                a: aAng * ANGSTROM_TO_M,
                ...(tzState.explicitTzMeters !== undefined
                    ? { t_z: tzState.explicitTzMeters }
                    : {}),
                ...(lattice === 'honeycomb' ? { honeycombLengthMode: lengthMode } : {}),
            })
                .then((res) => {
                    if (!cancelled) setAtomOut(res);
                })
                .catch(() => {});
        } else {
            setAtomOut(null);
        }

        return () => {
            cancelled = true;
        };
    }, [
        lattice,
        convention,
        lengthMode,
        jMevDraft,
        dMevDraft,
        kuMevDraft,
        muSBohrDraft,
        aAngDraft,
        tz2dAngDraft,
        hcpHalfCAngDraft,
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
                store.setActiveDmiSymmetry('bulk');
                f.D_bulk.setSiValue(atomOut.D.value, { displaySignificantDigits: 5 });
                f.D_ind.setSiValue(0);
            } else {
                store.setActiveDmiSymmetry('interfacial');
                f.D_ind.setSiValue(atomOut.D.value, { displaySignificantDigits: 5 });
                f.D_bulk.setSiValue(0);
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

    const visibleLattices: ReadonlyArray<LatticeType> = isAdvanced
        ? ALL_LATTICES
        : BASIC_LATTICES.includes(lattice)
          ? BASIC_LATTICES
          : [...BASIC_LATTICES, lattice];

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
                <span class="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[11px] text-text-muted">
                    <Bi
                        en="Live Preview (Core Unchanged Until Applied)"
                        zh="实时计算预览（点击下方填入按钮前不会改动主计算器）"
                    />
                </span>
            </div>

            <div class="p-3.5 space-y-3.5">
                {/* Authoritative Single-Source Cross-Link to SQUID / VSM & XRD Unit-Cell Magnetization */}
                {onSwitchToSquidMs ? (
                    <div
                        data-ms-crosslink="to-squid"
                        class="border border-border rounded bg-surface px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs"
                    >
                        <span class="cf-sublabel text-text-muted">
                            <Bi
                                en={'Need direct XRD / CIF unit-cell magnetization ('}
                                zh={'若需由 XRD / CIF 晶体学晶胞参数 ('}
                            />
                            <MathSym symbol="Z_fu" /> · <MathSym symbol="mu_fu" /> /{' '}
                            <MathSym symbol="V_uc" />
                            <Bi
                                en={') or SQUID / VSM magnetometry (emu/g, emu/mol, \u03bc'}
                                zh={') 或 SQUID / VSM 实验磁矩 (emu/g, emu/mol, \u03bc'}
                            />
                            <sub>B</sub>/f.u.) {'\u2192'} <MathSym symbol="M_s" />?
                        </span>
                        <button
                            type="button"
                            data-action="crosslink-to-squid-ms"
                            onClick={onSwitchToSquidMs}
                            class={BTN_JUMP}
                        >
                            <Bi
                                en="Open XRD Unit-Cell & SQUID/VSM "
                                zh="前往 XRD 晶胞与 SQUID/VSM 换算 "
                            />
                            <MathSym symbol="M_s" /> {'\u2192'}
                        </button>
                    </div>
                ) : null}

                {/* Visually Separated Sub-Section 1: Crystal Lattice Geometry vs Sub-Section 2: Conventions */}
                <div class="border border-border rounded bg-surface p-3 space-y-3">
                    <div data-lattice-geometry-group class="space-y-1.5">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <span class="cf-label text-foreground font-semibold inline-flex items-center gap-1.5">
                                <Bi
                                    en="1. Crystal Lattice Geometry"
                                    zh="1. 晶格几何构型选择"
                                />
                                <StandaloneInfoPopover
                                    infoId="in_lattice_geom"
                                    symbolForAria="Crystal lattice geometry"
                                />
                            </span>
                            <span class="text-[11px] text-text-muted cf-tabular">
                                {atomOut?.a_0?.status === 'ok' &&
                                atomOut.a_0.value !== null &&
                                atomOut.r_nn.status === 'ok' &&
                                atomOut.r_nn.value !== null ? (
                                    <>
                                        <MathSym symbol="a_0" /> ={' '}
                                        {formatScalarReadout(atomOut.a_0.value / ANGSTROM_TO_M, 4)}{' '}
                                        Å {' · '}
                                        <MathSym symbol="d_nn" /> ={' '}
                                        {formatScalarReadout(atomOut.r_nn.value / ANGSTROM_TO_M, 4)}{' '}
                                        Å
                                    </>
                                ) : null}
                            </span>
                        </div>
                        <div
                            role="group"
                            aria-label="Crystal lattice geometry"
                            class="flex items-center gap-1.5 flex-wrap"
                        >
                            {visibleLattices.map((lat) => (
                                <button
                                    key={lat}
                                    type="button"
                                    data-lattice-type={lat}
                                    aria-pressed={lattice === lat ? 'true' : 'false'}
                                    onClick={() => setLattice(lat)}
                                    class={lattice === lat ? BTN_SMALL_PRIMARY : BTN_SMALL}
                                >
                                    <Bi text={LATTICE_LABEL[lat]} />
                                </button>
                            ))}
                            {!isAdvanced ? (
                                <span class="cf-sublabel text-[11px] text-text-muted ml-1">
                                    <Bi
                                        en="(Switch to Advanced Mode for BCC, FCC & HCP)"
                                        zh="（切换至“高级模式”可展开 BCC、FCC 与六方 HCP 晶格）"
                                    />
                                </span>
                            ) : null}
                        </div>
                    </div>

                    <div
                        data-lattice-convention-group
                        class="pt-2.5 border-t border-border space-y-2"
                    >
                        <div class="flex items-center justify-between gap-3 flex-wrap">
                            <span class="text-xs font-semibold text-foreground">
                                <Bi
                                    en="2. Hamiltonian Summation, Length Basis & Target Symmetry"
                                    zh="2. 哈密顿量求和、长度基准与目标对称性"
                                />
                            </span>

                            <div class="flex items-center gap-2.5 flex-wrap">
                                {/* Length parameter meaning: Lattice Constant a_0 vs NN Bond Length d_nn */}
                                <div class="inline-flex items-center gap-1">
                                    <div
                                        role="group"
                                        aria-label="Length parameter convention"
                                        class="inline-flex items-stretch h-7 border border-border rounded overflow-hidden bg-background text-xs"
                                    >
                                        <button
                                            type="button"
                                            data-length-mode="lattice"
                                            aria-pressed={
                                                lengthMode === 'lattice' ? 'true' : 'false'
                                            }
                                            onClick={() => setLengthMode('lattice')}
                                            class={`cf-seg-btn px-2 text-xs cursor-pointer ${
                                                lengthMode === 'lattice'
                                                    ? 'bg-accent text-background font-semibold'
                                                    : 'bg-background text-foreground hover:text-accent'
                                            }`}
                                        >
                                            <Bi en="Lattice Constant " zh="晶格常数 " />
                                            <MathSym symbol="a_0" />
                                        </button>
                                        <button
                                            type="button"
                                            data-length-mode="bond"
                                            aria-pressed={lengthMode === 'bond' ? 'true' : 'false'}
                                            onClick={() => setLengthMode('bond')}
                                            class={`cf-seg-btn px-2 text-xs border-l border-border cursor-pointer ${
                                                lengthMode === 'bond'
                                                    ? 'bg-accent text-background font-semibold'
                                                    : 'bg-background text-foreground hover:text-accent'
                                            }`}
                                        >
                                            <Bi en="NN Bond Length " zh="最近邻键长 " />
                                            <MathSym symbol="d_nn" />
                                        </button>
                                    </div>
                                    <StandaloneInfoPopover
                                        infoId="in_len_mode"
                                        symbolForAria="Lattice constant a0 versus nearest-neighbor bond length dnn"
                                    />
                                </div>

                                {/* Heisenberg summation convention with single unified (i) popover */}
                                <div class="inline-flex items-center gap-1 flex-wrap">
                                    <div
                                        role="group"
                                        aria-label="Heisenberg bond summation convention"
                                        class="inline-flex items-stretch h-7 border border-border rounded overflow-hidden bg-background text-xs"
                                    >
                                        <button
                                            type="button"
                                            data-sum-convention="half-sum"
                                            aria-pressed={
                                                convention === 'half-sum' ? 'true' : 'false'
                                            }
                                            onClick={() => setConvention('half-sum')}
                                            class={`cf-seg-btn px-2 text-xs cursor-pointer ${
                                                convention === 'half-sum'
                                                    ? 'bg-accent text-background font-semibold'
                                                    : 'bg-background text-foreground hover:text-accent'
                                            }`}
                                        >
                                            1/2 {'\u2211'} <MathSym symbol="J_ij" />{' '}
                                            <Bi en="(single bond)" zh="(单计键)" />
                                        </button>
                                        <button
                                            type="button"
                                            data-sum-convention="double-sum"
                                            aria-pressed={
                                                convention === 'double-sum' ? 'true' : 'false'
                                            }
                                            onClick={() => setConvention('double-sum')}
                                            class={`cf-seg-btn px-2 text-xs border-l border-border cursor-pointer ${
                                                convention === 'double-sum'
                                                    ? 'bg-accent text-background font-semibold'
                                                    : 'bg-background text-foreground hover:text-accent'
                                            }`}
                                        >
                                            {'\u2211'} <MathSym symbol="J_ij" />{' '}
                                            <Bi en="(double sum)" zh="(双计键)" />
                                        </button>
                                    </div>
                                    <StandaloneInfoPopover
                                        infoId="in_atom_conv"
                                        symbolForAria="Heisenberg bond summation convention"
                                    />
                                </div>

                                {/* Continuum DMI target symmetry with each (i) popover strictly outside its button */}
                                <div
                                    role="group"
                                    aria-label="Continuum DMI target symmetry"
                                    data-dmi-target-info
                                    class="inline-flex items-center gap-2 flex-wrap text-xs"
                                >
                                    <span class="inline-flex items-center gap-1">
                                        <button
                                            type="button"
                                            data-multiscale-dmi-target="D_ind"
                                            aria-pressed={dmiTarget === 'D_ind' ? 'true' : 'false'}
                                            onClick={() => {
                                                setDmiTarget('D_ind');
                                                setAppliedAtomTarget(null);
                                            }}
                                            class={`cf-seg-btn h-7 px-2.5 rounded border text-xs cursor-pointer ${
                                                dmiTarget === 'D_ind'
                                                    ? 'border-accent bg-accent text-background font-semibold'
                                                    : 'border-border bg-background text-foreground hover:text-accent hover:border-accent'
                                            }`}
                                        >
                                            <Bi en="Target " zh="写入 " />
                                            <MathSym symbol="D_ind" />
                                        </button>
                                        <StandaloneInfoPopover
                                            infoId="in_D_ind"
                                            symbolForAria="Interfacial DMI D_ind"
                                        />
                                    </span>
                                    <span class="inline-flex items-center gap-1">
                                        <button
                                            type="button"
                                            data-multiscale-dmi-target="D_bulk"
                                            aria-pressed={dmiTarget === 'D_bulk' ? 'true' : 'false'}
                                            onClick={() => {
                                                setDmiTarget('D_bulk');
                                                setAppliedAtomTarget(null);
                                            }}
                                            class={`cf-seg-btn h-7 px-2.5 rounded border text-xs cursor-pointer ${
                                                dmiTarget === 'D_bulk'
                                                    ? 'border-accent bg-accent text-background font-semibold'
                                                    : 'border-border bg-background text-foreground hover:text-accent hover:border-accent'
                                            }`}
                                        >
                                            <Bi en="Target " zh="写入 " />
                                            <MathSym symbol="D_bulk" />
                                        </button>
                                        <StandaloneInfoPopover
                                            infoId="in_D_bulk"
                                            symbolForAria="Bulk DMI D_bulk"
                                        />
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Explicit Inline Explanation of a_0 vs d_nn Beneath Length-Convention Toggle */}
                        <div
                            data-len-mode-inline-note
                            class="rounded border border-border bg-background px-2.5 py-1.5 text-[11.5px] cf-sublabel text-text-muted leading-snug"
                        >
                            <strong class="text-foreground">
                                <MathSym symbol="a_0" /> <Bi en="vs" zh="与" />{' '}
                                <MathSym symbol="d_nn" />
                                <Bi en=": " zh=" 基准区别：" />
                            </strong>
                            <Bi
                                en="Bravais lattice constant "
                                zh="晶格常数 "
                            />
                            <MathSym symbol="a_0" />
                            <Bi
                                en=" is the conventional CIF / XRD unit-cell repeat length, whereas "
                                zh=" 为 CIF / XRD 惯用晶胞边长，最近邻键长 "
                            />
                            <MathSym symbol="d_nn" />
                            <Bi
                                en=" is the shortest magnetic spin-spin bond distance ("
                                zh=" 为相邻磁性原子间的实空间最短键距（当前晶格几何换算："
                            />
                            {lattice === 'honeycomb' ? (
                                <>
                                    <Bi en="Honeycomb: " zh="蜂窝晶格 " />
                                    <MathSym symbol="a_0" /> = {'\u221a3\u00b7'}
                                    <MathSym symbol="d_nn" />
                                </>
                            ) : lattice === 'bcc' ? (
                                <>
                                    <Bi en="BCC: " zh="体心立方 " />
                                    <MathSym symbol="a_0" /> = {'(2/\u221a3)\u00b7'}
                                    <MathSym symbol="d_nn" />
                                </>
                            ) : lattice === 'fcc' ? (
                                <>
                                    <Bi en="FCC: " zh="面心立方 " />
                                    <MathSym symbol="a_0" /> = {'\u221a2\u00b7'}
                                    <MathSym symbol="d_nn" />
                                </>
                            ) : (
                                <>
                                    <MathSym symbol="a_0" /> = <MathSym symbol="d_nn" />
                                </>
                            )}
                            <Bi en=")." zh="）。" />
                        </div>
                    </div>
                </div>

                {/* Highlighted Active J_ij Convention Entry Guidance Banner */}
                <div
                    data-jij-convention-hint={convention}
                    class="rounded border border-border border-l-2 border-l-accent bg-surface px-3 py-2 text-xs leading-snug"
                >
                    {convention === 'half-sum' ? (
                        <div class="text-foreground">
                            <strong class="text-accent">
                                <Bi
                                    en="Active Coupling Input Rule ("
                                    zh="当前交换常数输入规则（"
                                />
                                1/2 {'\u2211'} <MathSym symbol="J_ij" />
                                <Bi
                                    en=", Single-Counted Bond): "
                                    zh=" 单计键，如 VAMPIRE / Spirit）："
                                />
                            </strong>
                            <Bi
                                en="Enter the full undirected pair coupling per bond (each bond contributes "
                                zh="请输入每根无向最近邻键的完整交换能量系数（单根键能量为 "
                            />
                            {'\u2212'}
                            <MathSym symbol="J_ij" />{' '}
                            <MathSym symbol="S_i" />
                            {'\u00b7'}
                            <MathSym symbol="S_j" />
                            <Bi
                                en=", positive = ferromagnetic). If your DFT fit reports ordered-pair couplings without the 1/2 prefactor, switch to "
                                zh="，正值代表铁磁耦合）。若第一性原理拟合采用不含 1/2 的有向双计求和，请切换为“"
                            />
                            {'\u2211'} <MathSym symbol="J_ij" />
                            <Bi en=" (double sum)." zh=" (双计键)”。" />
                        </div>
                    ) : (
                        <div class="text-foreground">
                            <strong class="text-accent">
                                <Bi
                                    en="Active Coupling Input Rule ("
                                    zh="当前交换常数输入规则（"
                                />
                                {'\u2211'} <MathSym symbol="J_ij" />
                                <Bi
                                    en=", Double-Counted Ordered Pairs): "
                                    zh=" 双计键，如 UppASD / LKAG）："
                                />
                            </strong>
                            <Bi
                                en="Enter the directed ordered-pair parameter where both (i,j) and (j,i) are summed without 1/2 (each bond contributes "
                                zh="请输入不含 1/2 因子的有向键对参数（对 (i,j) 与 (j,i) 分别求和，每根无向键总能量为 "
                            />
                            {'\u22122'}
                            <MathSym symbol="J_ij" />{' '}
                            <MathSym symbol="S_i" />
                            {'\u00b7'}
                            <MathSym symbol="S_j" />
                            <Bi
                                en=", yielding 2× continuum stiffness relative to "
                                zh="，映射出的连续交换刚度与 DMI 为 "
                            />
                            1/2 {'\u2211'} <MathSym symbol="J_ij" />
                            <Bi en=")." zh=" 单计键约定的 2 倍）。" />
                        </div>
                    )}
                </div>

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
                        symbol={lengthMode === 'lattice' ? 'a_0' : 'd_nn'}
                        infoId="in_a_lat"
                        labelEn={
                            lengthMode === 'lattice'
                                ? 'Lattice Constant'
                                : 'NN Bond Length'
                        }
                        labelZh={
                            lengthMode === 'lattice' ? '晶格常数' : '最近邻键长'
                        }
                        unit="angstrom"
                        value={aAngDraft}
                        onInput={setAAngDraft}
                    />
                    {isCubic3DLattice(lattice) ? (
                        <div class="p-2.5 space-y-1 min-w-0 bg-surface">
                            <div class="text-xs font-medium text-foreground">
                                <Bi
                                    en="3D Cubic Volume Normalization"
                                    zh="三维立方晶胞自动体积归一化"
                                />
                            </div>
                            <div class="text-[11px] text-text-muted cf-tabular">
                                {lattice === 'cubic' ? (
                                    <>
                                        z = 6 · V/spin = <MathSym symbol="a_0" />³ (
                                        <MathSym symbol="a_0" /> = <MathSym symbol="d_nn" />)
                                    </>
                                ) : lattice === 'bcc' ? (
                                    <>
                                        z = 8 · V/spin = <MathSym symbol="a_0" />³/2 (
                                        <MathSym symbol="a_0" /> = (2/√3)
                                        <MathSym symbol="d_nn" />)
                                    </>
                                ) : (
                                    <>
                                        z = 12 · V/spin = <MathSym symbol="a_0" />³/4 (
                                        <MathSym symbol="a_0" /> = √2
                                        <MathSym symbol="d_nn" />)
                                    </>
                                )}
                            </div>
                        </div>
                    ) : (
                        <MultiscaleScalarInput
                            id="cf-at-tz"
                            symbol="t_z"
                            infoId="in_t_z"
                            labelEn={
                                lattice === 'hexagonal'
                                    ? 'Layer Spacing c/2 (blank = ideal HCP)'
                                    : 'Layer Spacing'
                            }
                            labelZh={
                                lattice === 'hexagonal'
                                    ? '层间距 c/2（留空按理想 HCP）'
                                    : '层间有效厚度'
                            }
                            unit="angstrom"
                            placeholder={
                                lattice === 'hexagonal'
                                    ? (() => {
                                          const parsedA = parseFiniteDraft(aAngDraft, NaN);
                                          const idealHalfC =
                                              parsedA > 0
                                                  ? formatScalarReadout(
                                                        Math.sqrt(2 / 3) * parsedA,
                                                        4,
                                                    )
                                                  : null;
                                          return pickBilingual(
                                              biCopy(
                                                  idealHalfC
                                                      ? `Ideal HCP: ${idealHalfC} (= \u221a(2/3)a\u2080)`
                                                      : 'Ideal HCP \u221a(2/3)a\u2080',
                                                  idealHalfC
                                                      ? `\u7406\u60f3\u5bc6\u6392: ${idealHalfC} (= \u221a(2/3)a\u2080)`
                                                      : '\u7406\u60f3\u5bc6\u6392 \u221a(2/3)a\u2080',
                                              ),
                                              locale,
                                          );
                                      })()
                                    : undefined
                            }
                            value={lattice === 'hexagonal' ? hcpHalfCAngDraft : tz2dAngDraft}
                            onInput={
                                lattice === 'hexagonal' ? setHcpHalfCAngDraft : setTz2dAngDraft
                            }
                        />
                    )}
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
                                        en="Apply to Core & Return →"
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
                                <Bi
                                    en="Apply to Core (Stay on Page)"
                                    zh="填入主计算器（留在本页）"
                                />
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
            </div>
        </section>
    );
}
