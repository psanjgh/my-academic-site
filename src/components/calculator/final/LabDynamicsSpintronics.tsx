/**
 * Specialized Lab 2: On-Demand Kittel FMR Dynamics & Spin-Torque Spintronics
 * (`src/components/calculator/final/LabDynamicsSpintronics.tsx`).
 *
 * Splits `fmr-dynamics` and `spintronics` into independent selectable sub-modules so
 * dynamics/FFT and SOT/Zhang-Li kernels execute strictly on demand, with clear
 * `Basic | Advanced` differentiation and unified 3-section `(i)` info popovers.
 * Zero `U+2014` em-dashes.
 */

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { Bi, biCopy } from '../../../utils/calculator/bi.ts';
import {
    checkSpintronicsConflictAsync,
    runDynamicsAsync,
    runExchangeCflAdvisoryAsync,
    runFftWindowDiagnosticsAsync,
    runMtjSlonczewskiAsync,
    runOrbitalTorqueAsync,
    runSkyrmionThieleAsync,
    runSotAsync,
    runZhangLiAsync,
} from '../../../utils/calculator/lazyEngines.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type { BilingualCopy } from '../../../utils/calculator/types.ts';
import {
    convertFromSi,
    formatSiScientificNumber,
} from '../../../utils/calculator/units.ts';
import type {
    CorePolarity,
    SkyrmionBranchSolution,
} from '../../../utils/micromag/skyrmionVariational.ts';
import type {
    DynamicsOutput,
    ExchangeCflOutput,
    FftWindowOutput,
    FmrGeometry,
    GammaConfig,
    MtjSlonczewskiOutput,
    OrbitalTorqueOutput,
    SkyrmionThieleOutput,
    SotOutput,
    SpintronicsConflictCheck,
    Vector3Tuple,
    ZhangLiOutput,
} from '../../../utils/micromag/types.ts';
import {
    BTN_JUMP,
    BTN_PRIMARY,
    BTN_SMALL,
    BTN_SMALL_PRIMARY,
    FinalCopyButton,
    FinalInputRow,
    FinalKpiBox,
    FinalPill,
    LabSubTabStrip,
    SoftWrapLogicalCodeView,
    StandaloneInfoPopover,
    splitLogicalCodeLines,
    type LabSubTabItem,
} from './FinalPrimitives.tsx';
import { ChemUnit, MathSym, RichBiProse } from './MathTokens.tsx';
import {
    formatScalarReadout,
    type DynamicsSubTabId,
    type FinalDisclosureMode,
} from './finalTypes.ts';

interface ThieleProfileUiCache {
    isManual: boolean;
    rDraft: string;
    wDraft: string;
    syncedBranch: SkyrmionBranchSolution | null;
    syncedCommittedSig: string | null;
}

const thieleProfileUiCacheByStore = new WeakMap<CalculatorStore, ThieleProfileUiCache>();

function getOrInitThieleProfileUiCache(
    store: CalculatorStore,
    skActiveBranch: SkyrmionBranchSolution | null,
    skIsStale: boolean,
    skCommittedSig: string | null,
): ThieleProfileUiCache {
    const existing = thieleProfileUiCacheByStore.get(store);
    if (existing) {
        return existing;
    }
    const dEff = store.coreStatics.value?.Delta_eff.value;
    const defaultW =
        dEff !== null && dEff !== undefined && Number.isFinite(dEff) && dEff > 0
            ? formatScalarReadout(Math.min(15, Math.max(1.5, 2 * dEff * 1e9)), 3)
            : '6';
    const created: ThieleProfileUiCache = {
        isManual: false,
        rDraft: skActiveBranch ? formatScalarReadout(skActiveBranch.R_Sk * 1e9, 4) : '15',
        wDraft: skActiveBranch ? formatScalarReadout(skActiveBranch.w * 1e9, 4) : defaultW,
        syncedBranch: skActiveBranch,
        syncedCommittedSig: skCommittedSig ?? (!skIsStale && skActiveBranch ? '__fresh__' : null),
    };
    thieleProfileUiCacheByStore.set(store, created);
    return created;
}

export function computeInitialThieleProfileState(
    store: CalculatorStore,
    skActiveBranch: SkyrmionBranchSolution | null,
    skIsStale: boolean,
    skCommittedSig: string | null,
): {
    readonly cache: ThieleProfileUiCache;
    readonly isManual: boolean;
    readonly rDraft: string;
    readonly wDraft: string;
} {
    const cache = getOrInitThieleProfileUiCache(
        store,
        skActiveBranch,
        skIsStale,
        skCommittedSig,
    );
    if (skActiveBranch === null) {
        return {
            cache,
            isManual: cache.syncedBranch !== null ? false : cache.isManual,
            rDraft: cache.rDraft,
            wDraft: cache.wDraft,
        };
    }
    if (
        !skIsStale &&
        (cache.syncedBranch !== skActiveBranch || cache.syncedCommittedSig !== skCommittedSig)
    ) {
        return {
            cache,
            isManual: false,
            rDraft: formatScalarReadout(skActiveBranch.R_Sk * 1e9, 4),
            wDraft: formatScalarReadout(skActiveBranch.w * 1e9, 4),
        };
    }
    if (skIsStale && !cache.isManual && cache.syncedBranch !== skActiveBranch) {
        return {
            cache,
            isManual: false,
            rDraft: formatScalarReadout(skActiveBranch.R_Sk * 1e9, 4),
            wDraft: formatScalarReadout(skActiveBranch.w * 1e9, 4),
        };
    }
    return {
        cache,
        isManual: cache.isManual,
        rDraft: cache.rDraft,
        wDraft: cache.wDraft,
    };
}

export interface LabDynamicsSpintronicsProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly activeSubTab?: DynamicsSubTabId;
    readonly onSelectSubTab?: (subTab: DynamicsSubTabId) => void;
    readonly onJumpToKittelPlot?: () => void;
    readonly onJumpToSkyrmionSolver?: () => void;
    readonly initialMtjOut?: MtjSlonczewskiOutput | null;
    readonly initialThieleOut?: SkyrmionThieleOutput | null;
}

/**
 * Returns `true` iff at least one torque channel that actually drives
 * `computeSkyrmionThieleDynamics` (`SOT` or bulk `Zhang-Li`) is enabled.
 * Perpendicular `MTJ STT` and experimental `OT` do not feed the Thiele kernel.
 */
export function hasActiveThieleDrivingTorque(params: {
    readonly enableSot: boolean;
    readonly enableZhangLi: boolean;
}): boolean {
    return params.enableSot || params.enableZhangLi;
}

export function resolveThieleEffectiveGammaH(params: {
    readonly activeDmiSymmetry: 'interfacial' | 'bulk';
    readonly dBulkVal: number;
    readonly skPolarity: CorePolarity;
    readonly skHelicityMode: 'neel' | 'bloch' | 'free';
    readonly eqNeelHelicityRad: number | null;
    readonly showStaleThieleWarning: boolean;
    readonly skActiveBranch: SkyrmionBranchSolution | null;
}): number {
    if (params.showStaleThieleWarning && params.skActiveBranch !== null) {
        return params.skActiveBranch.gamma_h;
    }
    if (params.activeDmiSymmetry === 'bulk') {
        return params.dBulkVal === 0
            ? Math.PI / 2
            : (-Math.sign(params.skPolarity * params.dBulkVal) * Math.PI) / 2;
    }
    if (params.skHelicityMode === 'bloch' && params.eqNeelHelicityRad === null) {
        return Math.PI / 2;
    }
    return params.eqNeelHelicityRad ?? 0;
}

const DOUBLE_SOLITON_ASINH_1 = Math.asinh(1);

export interface ResolvedThieleProfileParams {
    readonly valid: boolean;
    readonly domainViolated: boolean;
    readonly cMeters: number;
    readonly wMeters: number;
    readonly minRadiusForWidthMeters: number;
    readonly maxWidthForRadiusMeters: number;
}

/**
 * Exact 360-degree double-soliton inverse mapping `(R_Sk, w) -> (c, w)` matching
 * `skyrmionVariational.ts` (`R_Sk = (w / 2) * asinh(cosh(2c / w))`, feasible iff
 * `R_Sk >= (w / 2) * asinh(1)` <=> `w <= 2 * R_Sk / asinh(1)`).
 */
export function resolveThieleProfileFromRadiusAndWidth(
    rSkMeters: number,
    wMeters: number,
): ResolvedThieleProfileParams {
    if (
        !Number.isFinite(rSkMeters) ||
        !Number.isFinite(wMeters) ||
        rSkMeters <= 0 ||
        wMeters <= 0
    ) {
        return {
            valid: false,
            domainViolated: false,
            cMeters: 0,
            wMeters: 0,
            minRadiusForWidthMeters:
                Number.isFinite(wMeters) && wMeters > 0
                    ? 0.5 * wMeters * DOUBLE_SOLITON_ASINH_1
                    : 0,
            maxWidthForRadiusMeters:
                Number.isFinite(rSkMeters) && rSkMeters > 0
                    ? (2 * rSkMeters) / DOUBLE_SOLITON_ASINH_1
                    : 0,
        };
    }
    const hw = 0.5 * wMeters;
    const minRadiusForWidthMeters = hw * DOUBLE_SOLITON_ASINH_1;
    const maxWidthForRadiusMeters = (2 * rSkMeters) / DOUBLE_SOLITON_ASINH_1;
    if (!Number.isFinite(hw) || hw <= 0) {
        return {
            valid: false,
            domainViolated: false,
            cMeters: 0,
            wMeters: 0,
            minRadiusForWidthMeters,
            maxWidthForRadiusMeters,
        };
    }
    const x = rSkMeters / hw;
    if (x > 20) {
        return {
            valid: true,
            domainViolated: false,
            cMeters: rSkMeters,
            wMeters,
            minRadiusForWidthMeters,
            maxWidthForRadiusMeters,
        };
    }
    if (Math.abs(x - DOUBLE_SOLITON_ASINH_1) <= 2e-15) {
        return {
            valid: true,
            domainViolated: false,
            cMeters: 0,
            wMeters,
            minRadiusForWidthMeters,
            maxWidthForRadiusMeters,
        };
    }
    const sh = Math.sinh(x);
    if (sh < 1) {
        if (1 - sh <= 1e-12) {
            return {
                valid: true,
                domainViolated: false,
                cMeters: 0,
                wMeters,
                minRadiusForWidthMeters,
                maxWidthForRadiusMeters,
            };
        }
        return {
            valid: false,
            domainViolated: true,
            cMeters: 0,
            wMeters,
            minRadiusForWidthMeters,
            maxWidthForRadiusMeters,
        };
    }
    return {
        valid: true,
        domainViolated: false,
        cMeters: hw * Math.acosh(sh),
        wMeters,
        minRadiusForWidthMeters,
        maxWidthForRadiusMeters,
    };
}

const DYNAMICS_SUBTABS: ReadonlyArray<LabSubTabItem<DynamicsSubTabId>> = Object.freeze([
    {
        id: 'spintronics',
        indexLabel: '01',
        label: biCopy('SOT, MTJ STT & Spin Torques', 'SOT、MTJ 隧道结与自旋力矩'),
        subtitle: biCopy(
            'Interfacial SOT, perpendicular MTJ Slonczewski STT, bulk Zhang-Li & experimental OT',
            '界面 SOT、垂直 MTJ Slonczewski 力矩、体相 Zhang-Li 与实验性轨道力矩',
        ),
    },
    {
        id: 'fmr-dynamics',
        indexLabel: '02',
        label: biCopy('Kittel FMR & Spin Waves', 'Kittel 铁磁共振与自旋波'),
        subtitle: biCopy(
            'OOP/IP resonance frequency, Gilbert linewidth, exchange CFL & sinc-FFT sampling',
            '面外/面内饱和铁磁共振、洛伦兹线宽、交换 CFL 时间步上限与 FFT 采样诊断',
        ),
    },
]);

type CurrentHelperIUnit = 'uA' | 'mA' | 'A';
type CurrentHelperWUnit = 'nm' | 'um' | 'm';
type CurrentHelperTUnit = 'angstrom' | 'nm' | 'um' | 'm';

const I_UNIT_SCALE: Readonly<Record<CurrentHelperIUnit, number>> = Object.freeze({
    uA: 1e-6,
    mA: 1e-3,
    A: 1,
});

const W_UNIT_SCALE: Readonly<Record<CurrentHelperWUnit, number>> = Object.freeze({
    nm: 1e-9,
    um: 1e-6,
    m: 1,
});

const T_UNIT_SCALE: Readonly<Record<CurrentHelperTUnit, number>> = Object.freeze({
    angstrom: 1e-10,
    nm: 1e-9,
    um: 1e-6,
    m: 1,
});

const FMR_GEOM_LABEL: Readonly<Record<FmrGeometry, BilingualCopy>> = Object.freeze({
    OOP: biCopy('OOP (Normal)', '面外 (OOP)'),
    IP: biCopy('IP (In-Plane)', '面内 (IP)'),
    ellipsoid: biCopy('3D Ellipsoid', '三轴椭球'),
});

export function LabDynamicsSpintronics(props: LabDynamicsSpintronicsProps): JSX.Element {
    const { store, disclosureMode } = props;
    const isAdvanced = disclosureMode === 'advanced';
    const f = store.fields;

    const [internalSubTab, setInternalSubTab] = useState<DynamicsSubTabId>(
        props.activeSubTab ?? 'spintronics',
    );
    useEffect(() => {
        if (props.activeSubTab) {
            setInternalSubTab(props.activeSubTab);
        }
    }, [props.activeSubTab]);
    const currentSubTab: DynamicsSubTabId = props.activeSubTab ?? internalSubTab;

    const handleSelectSubTab = (next: DynamicsSubTabId): void => {
        setInternalSubTab(next);
        props.onSelectSubTab?.(next);
    };

    const [fmrGeometry, setFmrGeometry] = useState<FmrGeometry>('OOP');
    const [dynOut, setDynOut] = useState<DynamicsOutput | null>(null);
    const [fftOut, setFftOut] = useState<FftWindowOutput | null>(null);
    const [cflOut, setCflOut] = useState<ExchangeCflOutput | null>(null);
    const [sotOut, setSotOut] = useState<SotOutput | null>(null);
    const [mtjOut, setMtjOut] = useState<MtjSlonczewskiOutput | null>(
        () => props.initialMtjOut ?? null,
    );
    const [zlOut, setZlOut] = useState<ZhangLiOutput | null>(null);
    const [otOut, setOtOut] = useState<OrbitalTorqueOutput | null>(null);
    const [thieleState, setThieleState] = useState<{
        readonly output: SkyrmionThieleOutput;
        readonly forSot: boolean;
        readonly forZl: boolean;
    } | null>(() =>
        props.initialThieleOut
            ? {
                  output: props.initialThieleOut,
                  forSot: store.enableSot.value,
                  forZl: store.enableZhangLi.value,
              }
            : null,
    );
    const thieleOut = thieleState?.output ?? null;
    const [conflictOut, setConflictOut] = useState<SpintronicsConflictCheck | null>(null);

    // Rigid-skyrmion Thiele profile state: auto-consumes solved Module 02 equilibrium (c, w, gamma_h)
    // strictly when fresh (`!skyrmionStaleGuard.isStale`), falling back to editable (R_Sk, w) [nm] when stale or unsolved.
    const skActiveBranch = store.skyrmionWorker.activeBranch.value;
    const skIsStale = store.skyrmionStaleGuard.isStale.value;
    const skChangedKeys = store.skyrmionStaleGuard.changedKeys.value;
    const skCommittedSig = store.skyrmionStaleGuard.committedSignature.value;
    const hasFreshSolvedBranch = skActiveBranch !== null && !skIsStale;
    const skPolarity = store.skyrmionPolarity.value;
    const skHelicityMode = store.skyrmionHelicityMode.value;
    const initThieleUi = computeInitialThieleProfileState(
        store,
        skActiveBranch,
        skIsStale,
        skCommittedSig,
    );
    const thieleUiCache = initThieleUi.cache;
    const [isManualThieleProfile, setIsManualThieleProfileState] = useState(
        () => initThieleUi.isManual,
    );
    const [thieleRnmDraft, setThieleRnmDraftState] = useState(() => initThieleUi.rDraft);
    const [thieleWnmDraft, setThieleWnmDraftState] = useState(() => initThieleUi.wDraft);

    const setIsManualThieleProfile = (next: boolean): void => {
        thieleUiCache.isManual = next;
        setIsManualThieleProfileState(next);
    };
    const setThieleRnmDraft = (next: string): void => {
        thieleUiCache.rDraft = next;
        setThieleRnmDraftState(next);
    };
    const setThieleWnmDraft = (next: string): void => {
        thieleUiCache.wDraft = next;
        setThieleWnmDraftState(next);
    };

    // Whenever Module 02 produces or switches a solved Skyrmion equilibrium branch, sync Preact state & cache cleanly
    useEffect(() => {
        if (!skActiveBranch) {
            if (thieleUiCache.syncedBranch !== null) {
                thieleUiCache.syncedBranch = null;
                thieleUiCache.syncedCommittedSig = null;
                setIsManualThieleProfile(false);
            }
            return;
        }
        if (!skIsStale) {
            if (
                thieleUiCache.isManual &&
                thieleUiCache.syncedBranch === skActiveBranch &&
                thieleUiCache.syncedCommittedSig === skCommittedSig
            ) {
                return;
            }
            const nextR = formatScalarReadout(skActiveBranch.R_Sk * 1e9, 4);
            const nextW = formatScalarReadout(skActiveBranch.w * 1e9, 4);
            thieleUiCache.syncedBranch = skActiveBranch;
            thieleUiCache.syncedCommittedSig = skCommittedSig;
            setIsManualThieleProfile(false);
            setThieleRnmDraft(nextR);
            setThieleWnmDraft(nextW);
            return;
        }
        if (!thieleUiCache.isManual && thieleUiCache.syncedBranch !== skActiveBranch) {
            const nextR = formatScalarReadout(skActiveBranch.R_Sk * 1e9, 4);
            const nextW = formatScalarReadout(skActiveBranch.w * 1e9, 4);
            thieleUiCache.syncedBranch = skActiveBranch;
            if (thieleUiCache.syncedCommittedSig === null) {
                thieleUiCache.syncedCommittedSig = skCommittedSig;
            }
            setThieleRnmDraft(nextR);
            setThieleWnmDraft(nextW);
        }
    }, [skActiveBranch, skIsStale, skCommittedSig]);
    const showStaleThieleWarning =
        skActiveBranch !== null && skIsStale && !isManualThieleProfile;

    // Standalone I / (w * t) -> J_c channel current converter state (t synced to Core t by default)
    const [jcHelperOpen, setJcHelperOpen] = useState(false);
    const [iDraft, setIDraft] = useState('0.5');
    const [iUnit, setIUnit] = useState<CurrentHelperIUnit>('mA');
    const [wDraft, setWDraft] = useState('5.0');
    const [wUnit, setWUnit] = useState<CurrentHelperWUnit>('um');
    const [isTChanSynced, setIsTChanSynced] = useState(true);
    const [tChanManualDraft, setTChanManualDraft] = useState('2.0');
    const [tChanUnit, setTChanUnit] = useState<CurrentHelperTUnit>('nm');

    // MTJ Slonczewski STT drafts synced to store signals
    const mtjLambdaStoreVal = store.mtjLambda.value;
    const mtjEpsStoreVal = store.mtjEpsilonPrime.value;
    const [mtjLambdaDraft, setMtjLambdaDraft] = useState(() => String(mtjLambdaStoreVal));
    const [mtjEpsDraft, setMtjEpsDraft] = useState(() => String(mtjEpsStoreVal));

    useEffect(() => {
        const cur = Number(mtjLambdaDraft.trim());
        if (!Number.isFinite(cur) || cur !== mtjLambdaStoreVal) {
            setMtjLambdaDraft(String(mtjLambdaStoreVal));
        }
    }, [mtjLambdaStoreVal]);

    useEffect(() => {
        const cur = Number(mtjEpsDraft.trim());
        if (!Number.isFinite(cur) || cur !== mtjEpsStoreVal) {
            setMtjEpsDraft(String(mtjEpsStoreVal));
        }
    }, [mtjEpsStoreVal]);

    // Advanced Experimental Orbital Torque (OT) parameter state synced to store signals
    const otThetaStoreVal = store.otThetaOh.value;
    const otTintStoreVal = store.otTint.value;
    const otEtaLsStoreVal = store.otEtaLs.value;
    const otEtaFlStoreVal = store.otEtaFl.value;
    const [thetaOhDraft, setThetaOhDraft] = useState(() => String(otThetaStoreVal));
    const [tIntDraft, setTIntDraft] = useState(() => String(otTintStoreVal));
    const [etaLsDraft, setEtaLsDraft] = useState(() => String(otEtaLsStoreVal));
    const [etaFlOtDraft, setEtaFlOtDraft] = useState(() => String(otEtaFlStoreVal));

    useEffect(() => {
        const cur = Number(thetaOhDraft.trim());
        if (!Number.isFinite(cur) || cur !== otThetaStoreVal) {
            setThetaOhDraft(String(otThetaStoreVal));
        }
    }, [otThetaStoreVal]);

    useEffect(() => {
        const cur = Number(tIntDraft.trim());
        if (!Number.isFinite(cur) || cur !== otTintStoreVal) {
            setTIntDraft(String(otTintStoreVal));
        }
    }, [otTintStoreVal]);

    useEffect(() => {
        const cur = Number(etaLsDraft.trim());
        if (!Number.isFinite(cur) || cur !== otEtaLsStoreVal) {
            setEtaLsDraft(String(otEtaLsStoreVal));
        }
    }, [otEtaLsStoreVal]);

    useEffect(() => {
        const cur = Number(etaFlOtDraft.trim());
        if (!Number.isFinite(cur) || cur !== otEtaFlStoreVal) {
            setEtaFlOtDraft(String(otEtaFlStoreVal));
        }
    }, [otEtaFlStoreVal]);

    const ms = f.M_s.siValue.value;
    const aex = f.A_ex.siValue.value;
    const ku1 = f.K_u1.siValue.value;
    const alpha = f.alpha.siValue.value;
    const gFac = f.g_factor.siValue.value;
    const gammaMode = store.gammaMode.value;
    const fallbackGamma = store.confirmedFallbackGamma.value;
    const demagMode = store.demagMode.value;
    const lx = f.Lx.siValue.value;
    const ly = f.Ly.siValue.value;
    const lz = f.Lz.siValue.value;

    const bExt = f.B_ext.siValue.value;
    const deltaB0 = f.Delta_B0.siValue.value;
    const bRf = f.B_rf.siValue.value;
    const fMax = f.f_max.siValue.value;
    const dtSample = f.dt_sample.siValue.value;
    const tTotal = f.T_total.siValue.value;
    const t0 = f.t_0.siValue.value;

    const enSot = store.enableSot.value;
    const enMtj = store.enableMtj.value;
    const enZl = store.enableZhangLi.value;
    const enOt = store.enableOt.value;
    const showThielePanel =
        isAdvanced &&
        hasActiveThieleDrivingTorque({
            enableSot: enSot,
            enableZhangLi: enZl,
        });
    const showSotThieleReadouts = enSot && thieleState?.forSot === true;
    const showZlThieleReadouts = enZl && thieleState?.forZl === true;
    const mtjPos = store.mtjFixedLayerPos.value;
    const mtjVec = store.mtjFixedLayerVec.value;
    const thetaSh = f.theta_SH.siValue.value;
    const etaFl = f.eta_FL.siValue.value;
    const jCurr = f.J.siValue.value;
    const tFm = f.t_FM.siValue.value;
    const tCore = f.t.siValue.value;
    const nx = f.Nx.siValue.value;
    const ny = f.Ny.siValue.value;
    const nz = f.Nz.siValue.value;
    const dx = f.dx.siValue.value;
    const dy = f.dy.siValue.value;
    const dz = f.dz.siValue.value;
    const fixDt = f.dt.siValue.value;
    const pol = f.Pol.siValue.value;
    const xi = f.xi.siValue.value;

    const sotWarn = store.sotThicknessWarning.value;
    const zlWarn = store.zhangLiGFactorWarning.value;
    const staticsLive = store.coreStatics.value;
    const bKeffLive = staticsLive?.B_Keff.value ?? null;
    const demagNx = staticsLive?.demag.Nx.value ?? null;
    const demagNy = staticsLive?.demag.Ny.value ?? null;
    const demagNz = staticsLive?.demag.Nz.value ?? null;
    const activeDmiSymmetry = store.activeDmiSymmetry.value;
    const rawDbulkVal = f.D_bulk.siValue.value ?? 0;
    const dBulkVal =
        rawDbulkVal !== 0 &&
        store.dmiSignState.value === 'magnitude-only' &&
        store.magnitudeSignConfirmed.value
            ? Math.abs(rawDbulkVal) * store.magnitudeSignChoice.value
            : rawDbulkVal;
    const eqNeelHelicityRad = store.chiralityPreview.value.equilibriumHelicityRad;

    const usingSolvedThieleBranch = hasFreshSolvedBranch && !isManualThieleProfile;
    const parsedManualRnm = Number(thieleRnmDraft.trim());
    const parsedManualWnm = Number(thieleWnmDraft.trim());
    const manualThieleProfile = resolveThieleProfileFromRadiusAndWidth(
        parsedManualRnm * 1e-9,
        parsedManualWnm * 1e-9,
    );

    const effectiveFmrGeom: FmrGeometry =
        !isAdvanced && fmrGeometry === 'ellipsoid' ? 'OOP' : fmrGeometry;

    // On-demand execution: FMR dynamics & FFT diagnostics run ONLY when `fmr-dynamics` is active
    useEffect(() => {
        if (currentSubTab !== 'fmr-dynamics') return;
        let cancelled = false;
        const resolvedGamma: GammaConfig | undefined =
            gammaMode === 'g-factor'
                ? gFac !== null && gFac > 0
                    ? { mode: 'g-factor', g: gFac }
                    : fallbackGamma !== null
                      ? { mode: fallbackGamma }
                      : undefined
                : { mode: gammaMode };

        if (ms !== null && aex !== null && ku1 !== null && bExt !== null && alpha !== null) {
            void runDynamicsAsync({
                M_s: ms,
                A_ex: aex,
                K_u1: ku1,
                B_ext: bExt,
                alpha,
                geometry: effectiveFmrGeom,
                demagMode,
                ...(demagMode === 'aharoni-prism' && lx !== null && ly !== null && lz !== null
                    ? { dimensions: { Lx: lx, Ly: ly, Lz: lz } }
                    : {}),
                ...(effectiveFmrGeom === 'ellipsoid' &&
                demagNx !== null &&
                demagNy !== null &&
                demagNz !== null
                    ? { ellipsoidDemag: { Nx: demagNx, Ny: demagNy, Nz: demagNz } }
                    : {}),
                ...(resolvedGamma !== undefined ? { gamma: resolvedGamma } : {}),
                ...(deltaB0 !== null ? { Delta_B0: deltaB0 } : {}),
            }).then((res) => {
                if (!cancelled) setDynOut(res);
            });
        } else {
            setDynOut(null);
        }

        if (isAdvanced && dtSample !== null && tTotal !== null && fMax !== null) {
            void runFftWindowDiagnosticsAsync({
                dt_sample: dtSample,
                T_total: tTotal,
                f_max: fMax,
                ...(bRf !== null ? { B_rf: bRf } : {}),
                ...(bKeffLive !== null ? { B_Keff: bKeffLive } : {}),
                ...(bExt !== null ? { B_static: bExt } : {}),
                ...(t0 !== null ? { t_0: t0 } : {}),
            }).then((res) => {
                if (!cancelled) setFftOut(res);
            });
        } else if (!isAdvanced) {
            setFftOut(null);
        }

        if (
            isAdvanced &&
            ms !== null &&
            aex !== null &&
            dx !== null &&
            dy !== null &&
            dz !== null
        ) {
            const netBeff =
                bExt !== null && bKeffLive !== null
                    ? Math.abs(bExt + bKeffLive)
                    : bExt !== null
                      ? Math.abs(bExt)
                      : bKeffLive !== null
                        ? Math.abs(bKeffLive)
                        : undefined;
            void runExchangeCflAdvisoryAsync({
                M_s: ms,
                A_ex: aex,
                dx,
                dy,
                dz,
                ...(nx !== null ? { Nx: Math.round(nx) } : {}),
                ...(ny !== null ? { Ny: Math.round(ny) } : {}),
                ...(nz !== null ? { Nz: Math.round(nz) } : {}),
                ...(alpha !== null ? { alpha } : {}),
                ...(resolvedGamma !== undefined ? { gamma: resolvedGamma } : {}),
                ...(netBeff !== undefined ? { B_eff: netBeff } : {}),
                ...(fixDt !== null && fixDt > 0 ? { fixDt } : {}),
            }).then((res) => {
                if (!cancelled) setCflOut(res);
            });
        } else {
            setCflOut(null);
        }

        return () => {
            cancelled = true;
        };
    }, [
        currentSubTab,
        isAdvanced,
        ms,
        aex,
        ku1,
        alpha,
        gFac,
        gammaMode,
        fallbackGamma,
        demagMode,
        lx,
        ly,
        lz,
        nx,
        ny,
        nz,
        dx,
        dy,
        dz,
        fixDt,
        bExt,
        deltaB0,
        effectiveFmrGeom,
        dtSample,
        tTotal,
        fMax,
        bRf,
        t0,
        bKeffLive,
        demagNx,
        demagNy,
        demagNz,
    ]);

    // On-demand execution: SOT, MTJ, Zhang-Li & Experimental OT kernels run ONLY when `spintronics` is active
    useEffect(() => {
        if (currentSubTab !== 'spintronics') return;
        let cancelled = false;

        void checkSpintronicsConflictAsync({
            enableSlonczewski: enSot || enMtj,
            enableZhangLi: enZl,
        }).then((res) => {
            if (!cancelled) setConflictOut(res);
        });

        const effTfm = tFm ?? tCore ?? (nz !== null && dz !== null ? nz * dz : null);
        if (enSot && ms !== null && effTfm !== null && jCurr !== null && thetaSh !== null) {
            void runSotAsync({
                M_s: ms,
                t_FM: effTfm,
                J: jCurr,
                theta_SH: thetaSh,
                ...(etaFl !== null ? { eta_FL: etaFl } : {}),
                ...(alpha !== null ? { alpha } : {}),
                enableZhangLi: enZl,
            }).then((res) => {
                if (!cancelled) setSotOut(res);
            });
        } else {
            setSotOut(null);
        }

        const parsedLambda = Number(mtjLambdaDraft.trim());
        const parsedEps = Number(mtjEpsDraft.trim());
        if (
            enMtj &&
            ms !== null &&
            effTfm !== null &&
            jCurr !== null &&
            pol !== null &&
            Number.isFinite(parsedLambda) &&
            parsedLambda > 0 &&
            Number.isFinite(parsedEps)
        ) {
            const netBeffZ =
                bKeffLive !== null ? bKeffLive + (bExt ?? 0) : (bExt ?? undefined);
            void runMtjSlonczewskiAsync({
                M_s: ms,
                t_FM: effTfm,
                J_z: jCurr,
                Pol: pol,
                Lambda: parsedLambda,
                EpsilonPrime: parsedEps,
                p_vec: mtjVec,
                fixedLayerPosition: mtjPos,
                ...(alpha !== null ? { alpha } : {}),
                ...(netBeffZ !== undefined ? { B_eff_z: netBeffZ } : {}),
            }).then((res) => {
                if (!cancelled) setMtjOut(res);
            });
        } else {
            setMtjOut(null);
        }

        const resolvedGamma: GammaConfig | undefined =
            gammaMode === 'g-factor'
                ? gFac !== null && gFac > 0
                    ? { mode: 'g-factor', g: gFac }
                    : fallbackGamma !== null
                      ? { mode: fallbackGamma }
                      : undefined
                : { mode: gammaMode };

        if (isAdvanced && enZl && ms !== null && jCurr !== null && pol !== null) {
            void runZhangLiAsync({
                M_s: ms,
                J: jCurr,
                Pol: pol,
                ...(xi !== null ? { xi } : {}),
                ...(alpha !== null ? { alpha } : {}),
                ...(resolvedGamma !== undefined ? { gamma: resolvedGamma } : {}),
                enableSlonczewski: enSot || enMtj,
            }).then((res) => {
                if (!cancelled) setZlOut(res);
            });
        } else {
            setZlOut(null);
        }

        const thOh = Number(thetaOhDraft.trim());
        const tInt = Number(tIntDraft.trim());
        const etaLs = Number(etaLsDraft.trim());
        const etaFlOt = Number(etaFlOtDraft.trim());
        if (
            isAdvanced &&
            enOt &&
            ms !== null &&
            effTfm !== null &&
            jCurr !== null &&
            Number.isFinite(thOh) &&
            Number.isFinite(tInt) &&
            Number.isFinite(etaLs)
        ) {
            void runOrbitalTorqueAsync({
                M_s: ms,
                t_FM: effTfm,
                J: jCurr,
                theta_OH: thOh,
                T_int: tInt,
                eta_LS: etaLs,
                ...(Number.isFinite(etaFlOt) ? { eta_FL_OT: etaFlOt } : {}),
                ...(enSot && thetaSh !== null ? { theta_SH: thetaSh } : {}),
            }).then((res) => {
                if (!cancelled) setOtOut(res);
            });
        } else {
            setOtOut(null);
        }

        // Rigid-skyrmion Thiele Hall angle & steady-state velocity (Advanced Mode in 01 Spin Torques,
        // gated strictly on active Thiele-driving torques: SOT and/or Zhang-Li)
        if (showThielePanel) {
            const effectiveManualOrStaleGammaH = resolveThieleEffectiveGammaH({
                activeDmiSymmetry,
                dBulkVal,
                skPolarity,
                skHelicityMode,
                eqNeelHelicityRad,
                showStaleThieleWarning,
                skActiveBranch,
            });
            const activeProfile = usingSolvedThieleBranch
                ? {
                      valid: true,
                      c: skActiveBranch.c,
                      w: skActiveBranch.w,
                      gamma_h: skActiveBranch.gamma_h,
                  }
                : manualThieleProfile.valid
                  ? {
                        valid: true,
                        c: manualThieleProfile.cMeters,
                        w: manualThieleProfile.wMeters,
                        gamma_h: effectiveManualOrStaleGammaH,
                    }
                  : null;

            if (activeProfile !== null) {
                void (async () => {
                    let bDlSot: number | undefined;
                    if (
                        enSot &&
                        ms !== null &&
                        ms > 0 &&
                        effTfm !== null &&
                        effTfm > 0 &&
                        jCurr !== null &&
                        thetaSh !== null
                    ) {
                        const sotRes = await runSotAsync({
                            M_s: ms,
                            t_FM: effTfm,
                            J: jCurr,
                            theta_SH: thetaSh,
                        });
                        if (sotRes.valid && sotRes.B_DL.value !== null) {
                            bDlSot = sotRes.B_DL.value;
                        }
                    }

                    let uLlgStt: number | undefined;
                    if (enZl && ms !== null && ms > 0 && jCurr !== null && pol !== null) {
                        const zlRes = await runZhangLiAsync({
                            M_s: ms,
                            J: jCurr,
                            Pol: pol,
                            xi: xi ?? 0,
                            ...(resolvedGamma !== undefined ? { gamma: resolvedGamma } : {}),
                        });
                        if (zlRes.valid && zlRes.u_LLG.value !== null) {
                            uLlgStt = zlRes.u_LLG.value;
                        }
                    }

                    const thiele = await runSkyrmionThieleAsync({
                        c: activeProfile.c,
                        w: activeProfile.w,
                        polarity: skPolarity,
                        gamma_h: activeProfile.gamma_h,
                        alpha: Math.max(0, alpha ?? 0),
                        ...(resolvedGamma !== undefined ? { gamma: resolvedGamma } : {}),
                        ...(enSot && bDlSot !== undefined ? { B_DL_sot: bDlSot } : {}),
                        ...(enZl && uLlgStt !== undefined ? { u_LLG_stt: uLlgStt } : {}),
                        ...(enZl ? { xi_stt: xi ?? 0 } : {}),
                    });
                    if (!cancelled) {
                        setThieleState(
                            thiele.valid
                                ? { output: thiele, forSot: enSot, forZl: enZl }
                                : null,
                        );
                    }
                })().catch(() => {
                    if (!cancelled) setThieleState(null);
                });
            } else {
                setThieleState(null);
            }
        } else {
            setThieleState(null);
        }

        return () => {
            cancelled = true;
        };
    }, [
        currentSubTab,
        isAdvanced,
        enSot,
        enMtj,
        enZl,
        enOt,
        mtjLambdaDraft,
        mtjEpsDraft,
        mtjPos,
        mtjVec,
        ms,
        alpha,
        thetaSh,
        etaFl,
        jCurr,
        tFm,
        tCore,
        nz,
        dz,
        pol,
        xi,
        bExt,
        bKeffLive,
        gammaMode,
        gFac,
        fallbackGamma,
        thetaOhDraft,
        tIntDraft,
        etaLsDraft,
        etaFlOtDraft,
        usingSolvedThieleBranch,
        showStaleThieleWarning,
        skActiveBranch,
        skPolarity,
        skHelicityMode,
        manualThieleProfile.valid,
        manualThieleProfile.cMeters,
        manualThieleProfile.wMeters,
        activeDmiSymmetry,
        dBulkVal,
        eqNeelHelicityRad,
    ]);

    const coreEffectiveThicknessSi =
        tCore !== null && Number.isFinite(tCore) && tCore > 0
            ? tCore
            : nz !== null && dz !== null && Number.isFinite(nz * dz) && nz * dz > 0
              ? nz * dz
              : null;
    const syncedTChanText =
        coreEffectiveThicknessSi !== null
            ? String(Number((coreEffectiveThicknessSi / T_UNIT_SCALE[tChanUnit]).toPrecision(5)))
            : tChanManualDraft;
    const tChanDraft =
        isTChanSynced && coreEffectiveThicknessSi !== null ? syncedTChanText : tChanManualDraft;

    const parsedI = Number(iDraft.trim());
    const parsedW = Number(wDraft.trim());
    const parsedTChan = Number(tChanDraft.trim());
    const computedHelperJSi =
        Number.isFinite(parsedI) &&
        Number.isFinite(parsedW) &&
        parsedW > 0 &&
        Number.isFinite(parsedTChan) &&
        parsedTChan > 0
            ? (parsedI * I_UNIT_SCALE[iUnit]) /
              (parsedW * W_UNIT_SCALE[wUnit] * parsedTChan * T_UNIT_SCALE[tChanUnit])
            : null;
    const activeJUnit = f.J.displayUnit.value;
    const computedHelperJInActiveUnit =
        computedHelperJSi !== null ? convertFromSi(computedHelperJSi, activeJUnit) : null;

    const visibleGeoms: readonly FmrGeometry[] = isAdvanced
        ? ['OOP', 'IP', 'ellipsoid']
        : ['OOP', 'IP'];

    return (
        <div
            id="cf-panel-dynamics-spintronics"
            role="tabpanel"
            aria-labelledby="cf-tab-dynamics-spintronics"
            class="space-y-3.5 min-w-0"
        >
            <LabSubTabStrip
                ariaLabel="Dynamics and Spintronics Sub-Modules"
                items={DYNAMICS_SUBTABS}
                activeId={currentSubTab}
                onSelect={handleSelectSubTab}
            />

            {/* ==============================================================
                SUB-MODULE 1: Kittel FMR Dynamics & Sinc-FFT Window
               ============================================================== */}
            {currentSubTab === 'fmr-dynamics' ? (
                <section
                    id="cf-subpanel-fmr-dynamics"
                    role="tabpanel"
                    aria-labelledby="cf-subtab-fmr-dynamics"
                    class="border border-border rounded bg-background overflow-hidden min-w-0"
                >
                    <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                        <div>
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi
                                    en="Kittel FMR Dispersion, Linewidth & Precession Scales"
                                    zh="Kittel 铁磁共振频率、阻尼线宽与进动特征时间"
                                />
                            </h2>
                            <div class="cf-sublabel text-text-muted">
                                <Bi
                                    en="Evaluates saturated OOP/IP resonance frequencies, Lorentzian linewidths, and Larmor precession period."
                                    zh="计算面外/面内饱和铁磁共振频率、洛伦兹线宽及 Larmor 进动周期（高级模式解锁 FFT 脉冲采样诊断）。"
                                />
                            </div>
                        </div>

                        <div class="flex items-center gap-1.5 flex-wrap">
                            {visibleGeoms.map((geom) => (
                                <button
                                    key={geom}
                                    type="button"
                                    aria-pressed={effectiveFmrGeom === geom ? 'true' : 'false'}
                                    onClick={() => setFmrGeometry(geom)}
                                    class={
                                        effectiveFmrGeom === geom ? BTN_SMALL_PRIMARY : BTN_SMALL
                                    }
                                >
                                    <Bi text={FMR_GEOM_LABEL[geom]} />
                                </button>
                            ))}
                            <StandaloneInfoPopover
                                infoId="in_fmr_geom"
                                symbolForAria="FMR saturation geometry"
                            />
                        </div>
                    </div>

                    <div class="p-3.5 space-y-3.5">
                        {props.onJumpToKittelPlot ? (
                            <div
                                data-fmr-kittel-crosslink
                                class="border border-border rounded bg-surface px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-xs"
                            >
                                <span class="cf-sublabel text-text-muted">
                                    <Bi
                                        en="Inspect the full field-swept Kittel FMR dispersion curve "
                                        zh="查看面外 (OOP) 与面内 (IP) 全磁场扫描 Kittel FMR 共振频散曲线 "
                                    />
                                    <var class="cf-math-base">f</var>(<MathSym symbol="B_ext" />)
                                    <Bi en=" for OOP & IP branches:" zh="：" />
                                </span>
                                <button
                                    type="button"
                                    data-action="jump-fmr-to-kittel-plot"
                                    onClick={props.onJumpToKittelPlot}
                                    class={BTN_JUMP}
                                >
                                    <Bi
                                        en="Open Kittel FMR Dispersion Curve →"
                                        zh="前往 Kittel FMR 频散曲线 →"
                                    />
                                </button>
                            </div>
                        ) : null}

                        <div class="border border-border rounded divide-y divide-border overflow-hidden">
                            <FinalInputRow
                                store={store}
                                fieldKey="B_ext"
                                showSiPreview={isAdvanced}
                            />
                            <FinalInputRow store={store} fieldKey="alpha" />
                            {isAdvanced ? (
                                <FinalInputRow
                                    store={store}
                                    fieldKey="Delta_B0"
                                    showSiPreview
                                />
                            ) : null}
                        </div>

                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            <FinalKpiBox
                                symbol="f_OOP"
                                infoId="f_OOP"
                                label={biCopy('OOP Kittel FMR', '面外饱和 FMR')}
                                quantity={dynOut?.f_FMR_OOP}
                                siUnit="Hz"
                                engUnit="GHz"
                                store={store}
                                showSiCopy={isAdvanced}
                            />
                            <FinalKpiBox
                                symbol="f_IP"
                                infoId="f_IP"
                                label={biCopy('IP Kittel FMR', '面内饱和 FMR')}
                                quantity={dynOut?.f_FMR_IP}
                                siUnit="Hz"
                                engUnit="GHz"
                                store={store}
                                showSiCopy={isAdvanced}
                            />
                            <FinalKpiBox
                                symbol="dB_FWHM"
                                infoId="dB_FWHM"
                                label={biCopy('FWHM Linewidth', '半高全宽线宽')}
                                quantity={dynOut?.Delta_B_FWHM}
                                siUnit="T"
                                engUnit="mT"
                                store={store}
                                showSiCopy={isAdvanced}
                            />
                            <FinalKpiBox
                                symbol="T_Larmor"
                                infoId="T_Larmor"
                                label={biCopy('Larmor Period', '进动周期')}
                                quantity={dynOut?.T_Larmor}
                                siUnit="s"
                                engUnit="ps"
                                store={store}
                                showSiCopy={isAdvanced}
                            />
                            {isAdvanced ? (
                                <>
                                    <FinalKpiBox
                                        symbol="dB_pp"
                                        infoId="dB_pp"
                                        label={biCopy('Peak-to-Peak \u0394B', '微分峰峰线宽')}
                                        quantity={dynOut?.Delta_B_pp}
                                        siUnit="T"
                                        engUnit="mT"
                                        store={store}
                                        showSiCopy
                                    />
                                    <FinalKpiBox
                                        symbol="tau_rel"
                                        infoId="tau_rel"
                                        label={biCopy('Relaxation Time', '阻尼弛豫时间')}
                                        quantity={dynOut?.tau_rel}
                                        siUnit="s"
                                        engUnit="ns"
                                        store={store}
                                        showSiCopy
                                    />
                                    <FinalKpiBox
                                        symbol="D_sw"
                                        infoId="D_sw"
                                        label={biCopy('SW Stiffness', '自旋波刚度')}
                                        quantity={
                                            store.unitSystem.value === 'si'
                                                ? dynOut?.D_sw_E_SI
                                                : dynOut?.D_sw_meV_A2
                                        }
                                        siUnit={
                                            store.unitSystem.value === 'si' ? 'J*m^2' : 'meV*A^2'
                                        }
                                        store={store}
                                    />
                                    <FinalKpiBox
                                        symbol="mu_DW"
                                        infoId="mu_DW"
                                        label={biCopy('Wall Mobility', '畴壁迁移率')}
                                        quantity={dynOut?.mu_DW}
                                        siUnit="m/(s*T)"
                                        store={store}
                                    />
                                </>
                            ) : null}
                        </div>

                        {/* Advanced Only: Exchange CFL Timestep Ceiling & Larmor Period Advisory */}
                        {isAdvanced && cflOut?.valid ? (
                            <div
                                data-exchange-cfl-advisory
                                class="border border-border rounded bg-surface p-3 space-y-2 text-xs"
                            >
                                <div class="flex items-center justify-between gap-2 flex-wrap">
                                    <span class="font-semibold text-foreground inline-flex items-center gap-1.5">
                                        <Bi
                                            en="Exchange Spin-Wave CFL Timestep Ceiling & Larmor Precession Advisory"
                                            zh="交换自旋波显式 CFL 时间步长上限与 Larmor 进动周期参考"
                                        />
                                        <StandaloneInfoPopover
                                            infoId="dt_CFL"
                                            symbolForAria="dt_CFL"
                                        />
                                    </span>
                                    <FinalPill tone={cflOut.fixDtExceedsCfl ? 'fail' : 'ok'}>
                                        {cflOut.fixDtExceedsCfl ? (
                                            <span>
                                                <code class="cf-code">FixDt</code> &gt;{' '}
                                                <MathSym symbol="dt_CFL" />{' '}
                                                <Bi en="Risk" zh="超上限" />
                                            </span>
                                        ) : (
                                            <Bi en="RK45 Adaptive / CFL Reference" zh="时间步尺度参考" />
                                        )}
                                    </FinalPill>
                                </div>
                                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                                    <FinalKpiBox
                                        symbol="dt_CFL"
                                        infoId="dt_CFL"
                                        label={biCopy('Exchange CFL Ceiling', '交换显式 CFL 上限')}
                                        quantity={cflOut.dt_CFL}
                                        siUnit="s"
                                        engUnit="fs"
                                        store={store}
                                    />
                                    <FinalKpiBox
                                        symbol="dt"
                                        infoId="dt_CFL"
                                        label={biCopy('Safe Heun FixDt (0.5×)', '推荐定步长上限 (0.5×)')}
                                        quantity={cflOut.dt_Heun_safe}
                                        siUnit="s"
                                        engUnit="fs"
                                        store={store}
                                    />
                                    <FinalKpiBox
                                        symbol="B_ex,max"
                                        infoId="dt_CFL"
                                        label={biCopy('Nyquist Exchange Field', '最高频交换恢复场')}
                                        quantity={cflOut.B_ex_max}
                                        siUnit="T"
                                        store={store}
                                    />
                                    <FinalKpiBox
                                        symbol="T_Larmor"
                                        infoId="T_Larmor"
                                        label={biCopy('Larmor Period', '均匀进动周期')}
                                        quantity={cflOut.T_Larmor}
                                        siUnit="s"
                                        engUnit="ps"
                                        store={store}
                                    />
                                </div>
                                <div class="text-[11.5px] text-text-muted leading-snug">
                                    <Bi en="Zero-T MuMax3 RK45 (" zh="零温默认自适应 RK45 (" />
                                    <code class="cf-code">FixDt = 0</code>
                                    <Bi
                                        en=") adapts step size automatically, though refining "
                                        zh=") 会自动调节步长（但加密网格 "
                                    />
                                    <MathSym symbol="dx" />
                                    <Bi
                                        en=" shrinks internal RK steps proportional to "
                                        zh=" 会使内部积分步长按 "
                                    />
                                    <MathSym symbol="dx" />
                                    <sup>2</sup>
                                    <Bi
                                        en=". Fixed-step thermal Heun "
                                        zh=" 急剧缩短）；开启定步长随机热涨落 Heun "
                                    />
                                    <code class="cf-code">SetSolver(2)</code>
                                    <Bi en=" MUST keep " zh=" 时，" />
                                    <code class="cf-code">FixDt</code>
                                    <Bi en=" below " zh=" 必须低于 " />
                                    <MathSym symbol="dt_CFL" />
                                    <Bi en=" (recommended ≤ 0.5 " zh="（常规建议 ≤ 0.5 " />
                                    <MathSym symbol="dt_CFL" />
                                    <Bi
                                        en="; use ≤ 0.1 to 0.2 "
                                        zh="；极低阻尼 α ≤ 0.01 时建议更保守地取 ≤ 0.1 至 0.2 "
                                    />
                                    <MathSym symbol="dt_CFL" />
                                    <Bi en=" when α ≤ 0.01)." zh="）。" />
                                </div>
                            </div>
                        ) : null}

                        {/* Advanced Only: Sinc-Pulse Ring-Down & FFT Sampling Diagnostics */}
                        {isAdvanced ? (
                            <div class="border border-border rounded bg-background overflow-hidden min-w-0">
                                <div class="px-3 py-2 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                                    <span class="cf-section-title text-xs text-foreground">
                                        <Bi
                                            en="Sinc-Pulse Ring-Down & FFT Sampling Diagnostics"
                                            zh="Sinc 脉冲激发与 FFT 频谱采样窗口诊断"
                                        />
                                    </span>
                                    {fftOut?.valid ? (
                                        <FinalPill tone={fftOut.aliasingWarning ? 'fail' : 'ok'}>
                                            {fftOut.aliasingWarning ? (
                                                <Bi en="Aliasing Risk" zh="频谱混叠警告" />
                                            ) : (
                                                <Bi en="Nyquist OK" zh="满足 Nyquist" />
                                            )}
                                        </FinalPill>
                                    ) : null}
                                </div>
                                <div class="p-3 space-y-3">
                                    <div class="border border-border rounded divide-y divide-border overflow-hidden">
                                        <FinalInputRow store={store} fieldKey="f_max" />
                                        <FinalInputRow store={store} fieldKey="dt_sample" />
                                        <FinalInputRow store={store} fieldKey="T_total" />
                                        <FinalInputRow store={store} fieldKey="t_0" />
                                        <FinalInputRow store={store} fieldKey="B_rf" />
                                    </div>
                                    {fftOut?.valid ? (
                                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                            <FinalKpiBox
                                                symbol="f_Nyq"
                                                infoId="f_Nyq"
                                                label={biCopy('Nyquist Cutoff', 'Nyquist 截止频率')}
                                                quantity={fftOut.f_Nyquist}
                                                siUnit="Hz"
                                                engUnit="GHz"
                                                store={store}
                                            />
                                            <FinalKpiBox
                                                symbol="df_FFT"
                                                infoId="df_FFT"
                                                label={biCopy(
                                                    'Frequency Resolution',
                                                    'FFT 频率分辨率',
                                                )}
                                                quantity={fftOut.df_res}
                                                siUnit="Hz"
                                                engUnit="MHz"
                                                store={store}
                                            />
                                            <FinalKpiBox
                                                symbol="N_samp"
                                                infoId="N_samp"
                                                label={biCopy('Total Time Samples', '总采样帧数')}
                                                quantity={fftOut.N_samples}
                                                siUnit=""
                                                store={store}
                                            />
                                        </div>
                                    ) : null}
                                </div>
                            </div>
                        ) : null}
                    </div>
                </section>
            ) : null}

            {/* ==============================================================
                SUB-MODULE 2: Interfacial SOT, MTJ Slonczewski STT, Zhang-Li & Experimental OT
               ============================================================== */}
            {currentSubTab === 'spintronics' ? (
                <section
                    id="cf-subpanel-spintronics"
                    role="tabpanel"
                    aria-labelledby="cf-subtab-spintronics"
                    class="border border-border rounded bg-background overflow-hidden min-w-0"
                >
                    <div class="px-3.5 py-2.5 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap">
                        <div>
                            <h2 class="cf-section-title m-0 text-foreground">
                                <Bi
                                    en="Interfacial SOT, Perpendicular MTJ Slonczewski STT & Spin-Torque Channels"
                                    zh="界面自旋轨道力矩 (SOT)、垂直 MTJ Slonczewski 自旋转移力矩 (STT) 与高级通道"
                                />
                            </h2>
                            <div class="cf-sublabel text-text-muted">
                                <Bi
                                    en="Basic covers SOT (with active FM thickness "
                                    zh="基础模式覆盖界面 SOT（含活性层厚度 "
                                />
                                <MathSym symbol="t_FM" />
                                <Bi
                                    en=") and asymmetric MTJ STT (Λ ≠ 1); Advanced unlocks bulk Zhang-Li STT and Experimental Orbital Torque."
                                    zh="）与非对称垂直 MTJ 隧道结力矩 (Λ ≠ 1)；高级模式解锁体相 Zhang-Li 与实验性轨道力矩 (OT)。"
                                />
                            </div>
                        </div>

                        <div
                            role="group"
                            aria-label="Spin-torque channel switches"
                            class="flex items-center gap-2 flex-wrap"
                        >
                            <span class="inline-flex items-center gap-1">
                                <button
                                    type="button"
                                    data-action="toggle-sot"
                                    aria-pressed={enSot ? 'true' : 'false'}
                                    onClick={() => {
                                        store.enableSot.value = !enSot;
                                    }}
                                    class={enSot ? BTN_SMALL_PRIMARY : BTN_SMALL}
                                >
                                    <Bi
                                        en={enSot ? 'SOT: On' : 'SOT: Off'}
                                        zh={enSot ? 'SOT: 开' : 'SOT: 关'}
                                    />
                                </button>
                                <StandaloneInfoPopover
                                    infoId="in_torque_sot"
                                    symbolForAria="Interfacial SOT switch"
                                />
                            </span>
                            <span class="inline-flex items-center gap-1">
                                <button
                                    type="button"
                                    data-action="toggle-mtj"
                                    aria-pressed={enMtj ? 'true' : 'false'}
                                    onClick={() => {
                                        store.enableMtj.value = !enMtj;
                                    }}
                                    class={enMtj ? BTN_SMALL_PRIMARY : BTN_SMALL}
                                >
                                    <Bi
                                        en={enMtj ? 'MTJ STT: On' : 'MTJ STT: Off'}
                                        zh={enMtj ? 'MTJ STT: 开' : 'MTJ STT: 关'}
                                    />
                                </button>
                                <StandaloneInfoPopover
                                    infoId="in_torque_mtj"
                                    symbolForAria="MTJ Slonczewski STT switch"
                                />
                            </span>
                            {isAdvanced ? (
                                <span class="inline-flex items-center gap-1">
                                    <button
                                        type="button"
                                        data-action="toggle-zhang-li"
                                        aria-pressed={enZl ? 'true' : 'false'}
                                        onClick={() => {
                                            store.enableZhangLi.value = !enZl;
                                        }}
                                        class={enZl ? BTN_SMALL_PRIMARY : BTN_SMALL}
                                    >
                                        <Bi
                                            en={enZl ? 'Zhang-Li: On' : 'Zhang-Li: Off'}
                                            zh={enZl ? 'Zhang-Li: 开' : 'Zhang-Li: 关'}
                                        />
                                    </button>
                                    <StandaloneInfoPopover
                                        infoId="in_torque_zl"
                                        symbolForAria="Bulk Zhang-Li STT switch"
                                    />
                                </span>
                            ) : null}
                        </div>
                    </div>

                    <div class="p-3.5 space-y-3">
                        {/* Charge Current Density J_c (SI A/m^2 default + A/cm^2 + MA/cm^2) */}
                        <div class="border border-border rounded overflow-hidden">
                            <FinalInputRow
                                store={store}
                                fieldKey="J"
                                showSiPreview={isAdvanced}
                            />
                        </div>

                        {/* Standalone Helper Card: I / (w * t) -> J_c Converter (NOT disguised as a mode toggle pill) */}
                        <div
                            data-jc-helper-card
                            class="border border-border rounded bg-surface overflow-hidden text-xs"
                        >
                            <div class="px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
                                <span class="text-foreground font-medium">
                                    <Bi
                                        en="Channel Current-to-Density Helper: "
                                        zh="通道总电流转电流密度辅助换算: "
                                    />
                                    <MathSym symbol="J" /> = <var class="cf-math-base">I</var> / (
                                    <var class="cf-math-base">w</var> ·{' '}
                                    <var class="cf-math-base">t</var>)
                                </span>
                                <button
                                    type="button"
                                    data-action="toggle-jc-helper"
                                    aria-expanded={jcHelperOpen ? 'true' : 'false'}
                                    onClick={() => setJcHelperOpen(!jcHelperOpen)}
                                    class={jcHelperOpen ? BTN_SMALL_PRIMARY : BTN_SMALL}
                                >
                                    <Bi
                                        en={jcHelperOpen ? 'Hide I/(w·t) Helper' : 'Open I/(w·t) Helper'}
                                        zh={jcHelperOpen ? '收起 I/(w·t) 换算' : '展开 I/(w·t) 换算'}
                                    />
                                </button>
                            </div>
                            {jcHelperOpen ? (
                                <div
                                    data-jc-helper
                                    class="p-3 border-t border-border bg-background space-y-2.5"
                                >
                                    <div class="flex items-center justify-between gap-2 flex-wrap">
                                        <span class="text-text-muted">
                                            <Bi
                                                en="Convert applied strip current I across bar width w and conducting thickness t:"
                                                zh="由施加的器件总电流 I、导电条宽度 w 与有效导电层厚度 t 实时换算电流密度："
                                            />
                                        </span>
                                        <div class="flex items-center gap-1.5 flex-wrap">
                                            <FinalPill
                                                tone={
                                                    isTChanSynced &&
                                                    coreEffectiveThicknessSi !== null
                                                        ? 'ok'
                                                        : 'warn'
                                                }
                                            >
                                                <span
                                                    data-jc-t-sync-state={
                                                        isTChanSynced &&
                                                        coreEffectiveThicknessSi !== null
                                                            ? 'synced'
                                                            : 'manual'
                                                    }
                                                >
                                                    {isTChanSynced &&
                                                    coreEffectiveThicknessSi !== null ? (
                                                        <Bi
                                                            en="Synced to Core t ✓"
                                                            zh="已联动主计算器 t ✓"
                                                        />
                                                    ) : (
                                                        <Bi
                                                            en="Manual Thickness Override"
                                                            zh="手动覆盖厚度"
                                                        />
                                                    )}
                                                </span>
                                            </FinalPill>
                                            <button
                                                type="button"
                                                data-action="sync-core-t-to-jc"
                                                disabled={coreEffectiveThicknessSi === null}
                                                onClick={() => {
                                                    if (coreEffectiveThicknessSi !== null) {
                                                        setIsTChanSynced(true);
                                                        setTChanManualDraft(
                                                            String(
                                                                Number(
                                                                    (
                                                                        coreEffectiveThicknessSi /
                                                                        T_UNIT_SCALE[tChanUnit]
                                                                    ).toPrecision(5),
                                                                ),
                                                            ),
                                                        );
                                                    }
                                                }}
                                                class={BTN_SMALL}
                                            >
                                                <Bi
                                                    en={
                                                        isTChanSynced
                                                            ? 'Re-Sync Core t'
                                                            : 'Sync Core Thickness t'
                                                    }
                                                    zh={
                                                        isTChanSynced
                                                            ? '重新同步主计算器 t'
                                                            : '恢复同步主计算器厚度 t'
                                                    }
                                                />
                                            </button>
                                        </div>
                                    </div>
                                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                        <div class="border border-border rounded bg-surface p-2 space-y-1">
                                            <label
                                                for="cf-jch-i"
                                                class="cf-label text-text-muted block"
                                            >
                                                <Bi en="Current " zh="施加总电流 " />
                                                (<var class="cf-math-base">I</var>)
                                            </label>
                                            <div class="flex items-center gap-1.5">
                                                <input
                                                    id="cf-jch-i"
                                                    type="text"
                                                    inputMode="decimal"
                                                    value={iDraft}
                                                    onInput={(e) =>
                                                        setIDraft(
                                                            (
                                                                e.currentTarget as HTMLInputElement
                                                            ).value,
                                                        )
                                                    }
                                                    class="cf-input flex-1 min-w-0 border border-border rounded px-2 py-1 text-xs"
                                                />
                                                <select
                                                    aria-label="Current I unit"
                                                    value={iUnit}
                                                    onChange={(e) =>
                                                        setIUnit(
                                                            (
                                                                e.currentTarget as HTMLSelectElement
                                                            ).value as CurrentHelperIUnit,
                                                        )
                                                    }
                                                    class="cf-select h-7 border border-border rounded pl-1.5 pr-1 text-xs cursor-pointer"
                                                >
                                                    <option value="uA">{'\u03bc'}A</option>
                                                    <option value="mA">mA</option>
                                                    <option value="A">A</option>
                                                </select>
                                            </div>
                                        </div>
                                        <div class="border border-border rounded bg-surface p-2 space-y-1">
                                            <label
                                                for="cf-jch-w"
                                                class="cf-label text-text-muted block"
                                            >
                                                <Bi en="Conductive Strip Width " zh="导电条宽度 " />
                                                (<var class="cf-math-base">w</var>)
                                            </label>
                                            <div class="flex items-center gap-1.5">
                                                <input
                                                    id="cf-jch-w"
                                                    type="text"
                                                    inputMode="decimal"
                                                    value={wDraft}
                                                    onInput={(e) =>
                                                        setWDraft(
                                                            (
                                                                e.currentTarget as HTMLInputElement
                                                            ).value,
                                                        )
                                                    }
                                                    class="cf-input flex-1 min-w-0 border border-border rounded px-2 py-1 text-xs"
                                                />
                                                <select
                                                    aria-label="Channel width w unit"
                                                    data-jc-width-unit
                                                    value={wUnit}
                                                    onChange={(e) =>
                                                        setWUnit(
                                                            (
                                                                e.currentTarget as HTMLSelectElement
                                                            ).value as CurrentHelperWUnit,
                                                        )
                                                    }
                                                    class="cf-select h-7 border border-border rounded pl-1.5 pr-1 text-xs cursor-pointer"
                                                >
                                                    <option value="nm">nm</option>
                                                    <option value="um">{'\u03bc'}m</option>
                                                    <option value="m">m (SI)</option>
                                                </select>
                                            </div>
                                        </div>
                                        <div class="border border-border rounded bg-surface p-2 space-y-1">
                                            <label
                                                for="cf-jch-t"
                                                class="cf-label text-text-muted block"
                                            >
                                                <Bi
                                                    en="Conducting Thickness "
                                                    zh="导电层有效厚度 "
                                                />
                                                (<var class="cf-math-base">t</var>)
                                            </label>
                                            <div class="flex items-center gap-1.5">
                                                <input
                                                    id="cf-jch-t"
                                                    type="text"
                                                    inputMode="decimal"
                                                    value={tChanDraft}
                                                    onInput={(e) => {
                                                        const nextText = (
                                                            e.currentTarget as HTMLInputElement
                                                        ).value;
                                                        setIsTChanSynced(false);
                                                        setTChanManualDraft(nextText);
                                                    }}
                                                    class="cf-input flex-1 min-w-0 border border-border rounded px-2 py-1 text-xs"
                                                />
                                                <select
                                                    aria-label="Channel thickness t unit"
                                                    value={tChanUnit}
                                                    onChange={(e) => {
                                                        const nextUnit = (
                                                            e.currentTarget as HTMLSelectElement
                                                        ).value as CurrentHelperTUnit;
                                                        if (!isTChanSynced) {
                                                            const curNum = Number(
                                                                tChanDraft.trim(),
                                                            );
                                                            if (
                                                                Number.isFinite(curNum) &&
                                                                curNum > 0
                                                            ) {
                                                                const siM =
                                                                    curNum *
                                                                    T_UNIT_SCALE[tChanUnit];
                                                                setTChanManualDraft(
                                                                    String(
                                                                        Number(
                                                                            (
                                                                                siM /
                                                                                T_UNIT_SCALE[
                                                                                    nextUnit
                                                                                ]
                                                                            ).toPrecision(5),
                                                                        ),
                                                                    ),
                                                                );
                                                            }
                                                        }
                                                        setTChanUnit(nextUnit);
                                                    }}
                                                    class="cf-select h-7 border border-border rounded pl-1.5 pr-1 text-xs cursor-pointer"
                                                >
                                                    <option value="angstrom">Å</option>
                                                    <option value="nm">nm</option>
                                                    <option value="um">{'\u03bc'}m</option>
                                                    <option value="m">m (SI)</option>
                                                </select>
                                            </div>
                                        </div>
                                    </div>
                                    <div class="flex items-center justify-end gap-2.5 flex-wrap pt-2 border-t border-border">
                                        <div
                                            data-jc-computed-readout
                                            class="inline-flex items-baseline gap-1.5 flex-wrap cf-tabular text-foreground"
                                        >
                                            {computedHelperJSi !== null &&
                                            computedHelperJInActiveUnit !== null ? (
                                                <>
                                                    <MathSym
                                                        symbol="J"
                                                        className="text-[13.5px] text-foreground"
                                                    />
                                                    <span class="text-text-muted text-sm">=</span>
                                                    <output class="cf-kpi-value text-foreground">
                                                        {activeJUnit === 'A/m^2'
                                                            ? formatSiScientificNumber(
                                                                  computedHelperJSi,
                                                                  5,
                                                              )
                                                            : formatScalarReadout(
                                                                  computedHelperJInActiveUnit,
                                                                  5,
                                                              )}
                                                    </output>
                                                    <ChemUnit
                                                        unit={activeJUnit}
                                                        className="text-[13px] text-text-muted"
                                                    />
                                                    {activeJUnit !== 'A/m^2' ? (
                                                        <span class="cf-code text-xs text-text-muted">
                                                            (= {formatSiScientificNumber(computedHelperJSi, 4)} A/m²)
                                                        </span>
                                                    ) : null}
                                                </>
                                            ) : (
                                                <span class="text-xs text-text-muted">
                                                    <Bi
                                                        en="Enter finite current I and positive width w, thickness t."
                                                        zh="请输入有限电流 I 与正值通道宽度 w、厚度 t。"
                                                    />
                                                </span>
                                            )}
                                        </div>
                                        <button
                                            type="button"
                                            data-action="apply-iwt-to-j"
                                            disabled={computedHelperJSi === null}
                                            onClick={() => {
                                                if (computedHelperJSi !== null) {
                                                    f.J.setSiValue(computedHelperJSi, {
                                                        displaySignificantDigits: 5,
                                                    });
                                                }
                                            }}
                                            class={BTN_PRIMARY}
                                        >
                                            <Bi en="Apply to " zh="填入 " />
                                            <MathSym symbol="J" />
                                        </button>
                                    </div>
                                </div>
                            ) : null}
                        </div>

                        {!enSot && !enMtj && !(isAdvanced && enZl) ? (
                            <div class="border border-dashed border-border rounded p-4 text-xs text-text-muted text-center">
                                <Bi
                                    en="Enable 'SOT: On' or 'MTJ STT: On' (or 'Zhang-Li: On' in Advanced Mode) in this module header to evaluate spin-torque effective fields and include them in exported .mx3 scripts."
                                    zh="开启本模块标题栏中的“SOT: 开”或“MTJ STT: 开”（或在高级模式下开启“Zhang-Li: 开”）以计算自旋力矩有效场，并自动写入导出的 .mx3 脚本。"
                                />
                            </div>
                        ) : (
                            <>
                                {(conflictOut?.hasConflict && isAdvanced && enZl) ||
                                (enSot && enMtj) ? (
                                    <div class="border border-dashed border-accent rounded p-2.5 text-xs cf-sublabel text-foreground">
                                        <Bi
                                            en="Multi-channel torque decoupling active: exported .mx3 scripts automatically emit interfacial SOT via decoupled AddFieldTerm custom fields so global Slonczewski / Zhang-Li registers never collide."
                                            zh="多力矩通道自动解耦已生效：导出的 .mx3 脚本将自动通过 AddFieldTerm 自定义有效场注入界面 SOT，保留全局原生寄存器给 MTJ 或 Zhang-Li。"
                                        />
                                    </div>
                                ) : null}

                                {sotWarn.triggered && sotWarn.message ? (
                                    <div class="border border-dashed border-accent rounded p-2.5 text-xs cf-sublabel text-foreground">
                                        <RichBiProse text={sotWarn.message} />
                                    </div>
                                ) : null}

                                {isAdvanced && enZl && zlWarn.triggered && zlWarn.message ? (
                                    <div class="border border-dashed border-accent rounded p-2.5 text-xs cf-sublabel text-foreground">
                                        <RichBiProse text={zlWarn.message} />
                                    </div>
                                ) : null}

                                {/* 1. Interfacial SOT Block (t_FM promoted to Basic Mode!) */}
                                {enSot ? (
                                    <div
                                        data-sot-section
                                        class="border border-border rounded bg-background overflow-hidden space-y-0"
                                    >
                                        <div class="px-3 py-1.5 bg-surface border-b border-border text-xs font-semibold text-foreground">
                                            <Bi
                                                en="Interfacial Spin-Orbit Torque (SOT)"
                                                zh="界面自旋轨道力矩 (SOT)"
                                            />
                                        </div>
                                        <div class="divide-y divide-border">
                                            <FinalInputRow store={store} fieldKey="theta_SH" />
                                            <FinalInputRow
                                                store={store}
                                                fieldKey="t_FM"
                                                showSiPreview={isAdvanced}
                                            />
                                            {isAdvanced ? (
                                                <FinalInputRow store={store} fieldKey="eta_FL" />
                                            ) : null}
                                        </div>
                                        {sotOut?.valid ? (
                                            <div class="p-3 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                                <FinalKpiBox
                                                    symbol="B_DL"
                                                    infoId="B_DL"
                                                    label={biCopy(
                                                        'SOT Damping-Like Field',
                                                        'SOT 类阻尼有效场',
                                                    )}
                                                    quantity={sotOut.B_DL}
                                                    siUnit="T"
                                                    engUnit="mT"
                                                    store={store}
                                                    showSiCopy={isAdvanced}
                                                />
                                                <FinalKpiBox
                                                    symbol="B_FL"
                                                    infoId="B_FL"
                                                    label={biCopy(
                                                        'SOT Field-Like Field',
                                                        'SOT 类场有效场',
                                                    )}
                                                    quantity={sotOut.B_FL}
                                                    siUnit="T"
                                                    engUnit="mT"
                                                    store={store}
                                                    showSiCopy={isAdvanced}
                                                />
                                            </div>
                                        ) : null}
                                    </div>
                                ) : null}

                                {/* 2. Dedicated Perpendicular MTJ Slonczewski STT Block (Basic Mode, Lambda != 1) */}
                                {enMtj ? (
                                    <div
                                        data-mtj-section
                                        class="border border-border rounded bg-background overflow-hidden min-w-0"
                                    >
                                        <div class="px-3 py-2 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap text-xs">
                                            <span class="font-semibold text-foreground">
                                                <Bi
                                                    en="Perpendicular MTJ Slonczewski STT (Asymmetric Λ ≠ 1)"
                                                    zh="垂直磁隧道结 (MTJ) Slonczewski 自旋转移力矩 (非对称 Λ ≠ 1)"
                                                />
                                            </span>
                                            {mtjOut?.valid ? (
                                                <FinalPill tone="accent">
                                                    <MathSym symbol="Lambda" />
                                                    <sup>2</sup> ={' '}
                                                    {formatScalarReadout(
                                                        mtjOut.asymmetryRatio.value,
                                                        4,
                                                    )}
                                                    {'× '}
                                                    <Bi en="AP/P Asymmetry" zh="AP/P 非对称比" />
                                                </FinalPill>
                                            ) : null}
                                        </div>

                                        <div class="divide-y divide-border">
                                            <FinalInputRow store={store} fieldKey="Pol" />
                                            {!enSot ? (
                                                <FinalInputRow
                                                    store={store}
                                                    fieldKey="t_FM"
                                                    showSiPreview={isAdvanced}
                                                />
                                            ) : null}
                                            <div class="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-border">
                                                <div class="p-2.5 space-y-1 bg-background">
                                                    <div class="flex items-center justify-between gap-1 text-xs">
                                                        <label
                                                            for="cf-mtj-lambda"
                                                            class="font-medium text-foreground cursor-pointer"
                                                        >
                                                            <MathSym symbol="Lambda" /> ·{' '}
                                                            <Bi
                                                                en="Slonczewski Asymmetry (> 0)"
                                                                zh="Slonczewski 非对称参数 (> 0)"
                                                            />
                                                        </label>
                                                        <StandaloneInfoPopover
                                                            infoId="in_mtj_lambda"
                                                            symbolForAria="MTJ Lambda"
                                                        />
                                                    </div>
                                                    <input
                                                        id="cf-mtj-lambda"
                                                        data-mtj-input="lambda"
                                                        type="text"
                                                        inputMode="decimal"
                                                        value={mtjLambdaDraft}
                                                        onInput={(e) => {
                                                            const raw = (
                                                                e.currentTarget as HTMLInputElement
                                                            ).value;
                                                            setMtjLambdaDraft(raw);
                                                            const n = Number(raw.trim());
                                                            if (Number.isFinite(n) && n > 0) {
                                                                store.mtjLambda.value = n;
                                                            }
                                                        }}
                                                        class="cf-input w-full border border-border rounded px-2 py-1 text-xs"
                                                    />
                                                </div>

                                                <div class="p-2.5 space-y-1 bg-background">
                                                    <div class="flex items-center justify-between gap-1 text-xs">
                                                        <label
                                                            for="cf-mtj-eps"
                                                            class="font-medium text-foreground cursor-pointer"
                                                        >
                                                            <MathSym symbol="eps_prime" /> ·{' '}
                                                            <Bi
                                                                en="Secondary Field-Like ε′"
                                                                zh="次级类场力矩系数 ε′"
                                                            />
                                                        </label>
                                                        <StandaloneInfoPopover
                                                            infoId="in_mtj_eps_prime"
                                                            symbolForAria="MTJ EpsilonPrime"
                                                        />
                                                    </div>
                                                    <input
                                                        id="cf-mtj-eps"
                                                        data-mtj-input="epsilon-prime"
                                                        type="text"
                                                        inputMode="decimal"
                                                        value={mtjEpsDraft}
                                                        onInput={(e) => {
                                                            const raw = (
                                                                e.currentTarget as HTMLInputElement
                                                            ).value;
                                                            setMtjEpsDraft(raw);
                                                            const n = Number(raw.trim());
                                                            if (Number.isFinite(n)) {
                                                                store.mtjEpsilonPrime.value = n;
                                                            }
                                                        }}
                                                        class="cf-input w-full border border-border rounded px-2 py-1 text-xs"
                                                    />
                                                </div>
                                            </div>

                                            <div class="px-3 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap text-xs">
                                                <div class="flex items-center gap-1.5 flex-wrap">
                                                    <span class="text-text-muted">
                                                        <Bi
                                                            en="Reference Layer p:"
                                                            zh="固定参考层极化方向 p:"
                                                        />
                                                    </span>
                                                    {(
                                                        [
                                                            {
                                                                id: '+z',
                                                                vec: [0, 0, 1] as Vector3Tuple,
                                                                en: '+z (p-MTJ)',
                                                                zh: '+z (垂直 p-MTJ)',
                                                            },
                                                            {
                                                                id: '-z',
                                                                vec: [0, 0, -1] as Vector3Tuple,
                                                                en: '−z (p-MTJ)',
                                                                zh: '−z (垂直 p-MTJ)',
                                                            },
                                                            {
                                                                id: '+x',
                                                                vec: [1, 0, 0] as Vector3Tuple,
                                                                en: '+x (IP-MTJ)',
                                                                zh: '+x (面内 MTJ)',
                                                            },
                                                        ] as const
                                                    ).map((opt) => {
                                                        const active =
                                                            mtjVec[0] === opt.vec[0] &&
                                                            mtjVec[1] === opt.vec[1] &&
                                                            mtjVec[2] === opt.vec[2];
                                                        return (
                                                            <button
                                                                key={opt.id}
                                                                type="button"
                                                                data-mtj-pvec={opt.id}
                                                                aria-pressed={
                                                                    active ? 'true' : 'false'
                                                                }
                                                                onClick={() => {
                                                                    store.mtjFixedLayerVec.value =
                                                                        opt.vec;
                                                                }}
                                                                class={
                                                                    active
                                                                        ? BTN_SMALL_PRIMARY
                                                                        : BTN_SMALL
                                                                }
                                                            >
                                                                <Bi en={opt.en} zh={opt.zh} />
                                                            </button>
                                                        );
                                                    })}
                                                </div>

                                                <div class="flex items-center gap-1.5 flex-wrap">
                                                    <span class="text-text-muted">
                                                        <Bi
                                                            en="Fixed-Layer Position (vs Free Layer):"
                                                            zh="固定参考层叠层位置（相对自由层）:"
                                                        />
                                                    </span>
                                                    {(
                                                        [
                                                            {
                                                                pos: 'TOP' as const,
                                                                en: 'Top (Above Free)',
                                                                zh: '顶层 (自由层上方)',
                                                            },
                                                            {
                                                                pos: 'BOTTOM' as const,
                                                                en: 'Bottom (Below Free)',
                                                                zh: '底层 (自由层下方)',
                                                            },
                                                        ] as const
                                                    ).map((item) => (
                                                        <button
                                                            key={item.pos}
                                                            type="button"
                                                            data-mtj-pos={item.pos}
                                                            aria-pressed={
                                                                mtjPos === item.pos
                                                                    ? 'true'
                                                                    : 'false'
                                                            }
                                                            onClick={() => {
                                                                store.mtjFixedLayerPos.value =
                                                                    item.pos;
                                                            }}
                                                            class={
                                                                mtjPos === item.pos
                                                                    ? BTN_SMALL_PRIMARY
                                                                    : BTN_SMALL
                                                            }
                                                        >
                                                            <Bi en={item.en} zh={item.zh} />
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>

                                        {mtjOut?.valid ? (
                                            <div class="p-3 border-t border-border space-y-2.5">
                                                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                                                    <FinalKpiBox
                                                        symbol="B_DL_MTJ"
                                                        infoId="B_DL_MTJ"
                                                        label={biCopy(
                                                            'MTJ Orthogonal (θ = 90°)',
                                                            'MTJ 正交类阻尼场 (90°)',
                                                        )}
                                                        quantity={mtjOut.B_DL_90}
                                                        siUnit="T"
                                                        engUnit="mT"
                                                        store={store}
                                                        showSiCopy={isAdvanced}
                                                    />
                                                    <FinalKpiBox
                                                        symbol="B_DL"
                                                        infoId="B_DL_MTJ"
                                                        label={biCopy(
                                                            'AP State Limit (180°)',
                                                            '反平行态极限 (180°)',
                                                        )}
                                                        quantity={mtjOut.B_DL_AP}
                                                        siUnit="T"
                                                        engUnit="mT"
                                                        store={store}
                                                    />
                                                    <FinalKpiBox
                                                        symbol="B_FL"
                                                        infoId="in_mtj_eps_prime"
                                                        label={biCopy(
                                                            'MTJ Field-Like',
                                                            'MTJ 次级类场有效场',
                                                        )}
                                                        quantity={mtjOut.B_FL}
                                                        siUnit="T"
                                                        engUnit="mT"
                                                        store={store}
                                                    />
                                                    <FinalKpiBox
                                                        symbol="J_c0"
                                                        infoId="B_DL_MTJ"
                                                        label={biCopy(
                                                            'Macrospin Threshold (P → AP)',
                                                            '一致翻转阈值 (P→AP)',
                                                        )}
                                                        quantity={mtjOut.J_c0_P_to_AP}
                                                        siUnit="A/m^2"
                                                        store={store}
                                                    />
                                                </div>

                                                <div
                                                    data-mtj-mx3-snippet
                                                    class="border border-border rounded bg-background p-2.5 space-y-1.5 text-xs min-w-0"
                                                >
                                                    <div class="flex items-center justify-between gap-2 flex-wrap">
                                                        <span class="font-medium text-foreground">
                                                            <Bi
                                                                en="MuMax3 Native Asymmetric MTJ Slonczewski Snippet"
                                                                zh="MuMax3 原生非对称 MTJ Slonczewski 脚本片段"
                                                            />
                                                        </span>
                                                        <FinalCopyButton
                                                            copyText={mtjOut.mx3Snippet}
                                                        />
                                                    </div>
                                                    <SoftWrapLogicalCodeView
                                                        code={mtjOut.mx3Snippet}
                                                        maxHeightClass="max-h-[300px]"
                                                        headerNote={
                                                            <Bi
                                                                en={`${splitLogicalCodeLines(mtjOut.mx3Snippet).length} logical \\n lines · soft-wrapped (continuations indented, no line number)`}
                                                                zh={`共 ${splitLogicalCodeLines(mtjOut.mx3Snippet).length} 个真实 \\n 物理行 · 自动折行（续行悬挂缩进且不标行号）`}
                                                            />
                                                        }
                                                    />
                                                </div>
                                            </div>
                                        ) : null}
                                    </div>
                                ) : null}

                                {/* 3. Bulk Intralayer Zhang-Li STT Block (Advanced Mode Only) */}
                                {isAdvanced && enZl ? (
                                    <div
                                        data-zhangli-section
                                        class="border border-border rounded bg-background overflow-hidden min-w-0"
                                    >
                                        <div class="px-3 py-1.5 bg-surface border-b border-border text-xs font-semibold text-foreground">
                                            <Bi
                                                en="Bulk Intralayer Zhang-Li Spin-Transfer Torque (Advanced)"
                                                zh="体相层内 Zhang-Li 自旋转移力矩（高级模式）"
                                            />
                                        </div>
                                        <div class="divide-y divide-border">
                                            {!enMtj ? (
                                                <FinalInputRow store={store} fieldKey="Pol" />
                                            ) : null}
                                            <FinalInputRow store={store} fieldKey="xi" />
                                        </div>
                                        {zlOut?.valid ? (
                                            <div class="p-3 border-t border-border grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                                <FinalKpiBox
                                                    symbol="u_LLG"
                                                    infoId="u_LLG"
                                                    label={biCopy(
                                                        'Standard LLG Drift Velocity',
                                                        '标准 LLG 自旋漂移速度',
                                                    )}
                                                    quantity={zlOut.u_LLG}
                                                    siUnit="m/s"
                                                    store={store}
                                                    showSiCopy
                                                />
                                                <FinalKpiBox
                                                    symbol="u_mx3"
                                                    infoId="u_LLG"
                                                    label={biCopy(
                                                        'MuMax3 Explicit Drift (g = 2)',
                                                        'MuMax3 显式漂移速度 (g = 2)',
                                                    )}
                                                    quantity={zlOut.u_mx3}
                                                    siUnit="m/s"
                                                    store={store}
                                                />
                                            </div>
                                        ) : null}
                                    </div>
                                ) : null}
                            </>
                        )}

                        {/* Advanced Only: Rigid-Skyrmion Thiele Hall Angle & Steady-State Velocity (gated on active SOT / Zhang-Li) */}
                        {showThielePanel ? (
                            <div
                                id="cf-skyrmion-thiele"
                                data-skyrmion-thiele
                                data-thiele-channels={
                                    enSot && enZl ? 'sot,zhang-li' : enSot ? 'sot' : 'zhang-li'
                                }
                                data-thiele-profile-source={
                                    usingSolvedThieleBranch ? 'solved' : 'editable'
                                }
                                class="border border-border rounded bg-background overflow-hidden min-w-0"
                            >
                                <div class="px-3 py-2 bg-surface border-b border-border flex items-center justify-between gap-2 flex-wrap text-xs">
                                    <div class="flex items-center gap-2 flex-wrap">
                                        <span class="font-semibold text-foreground inline-flex items-center gap-1.5">
                                            <Bi
                                                en="Rigid-Skyrmion Thiele Hall Angle & Steady-State Velocity"
                                                zh="刚性斯格明子 Thiele 霍尔偏转角与稳态驱动速度"
                                            />
                                            <StandaloneInfoPopover
                                                infoId="D_xx_Thiele"
                                                symbolForAria="Thiele dissipation D_xx and gyroconstant G"
                                            />
                                        </span>
                                        <FinalPill tone="accent">
                                            {enSot && enZl ? (
                                                <Bi
                                                    en="Active: SOT + Zhang-Li"
                                                    zh="当前通道: SOT + Zhang-Li"
                                                />
                                            ) : enSot ? (
                                                <Bi en="Active: SOT" zh="当前通道: SOT" />
                                            ) : (
                                                <Bi
                                                    en="Active: Zhang-Li"
                                                    zh="当前通道: Zhang-Li"
                                                />
                                            )}
                                        </FinalPill>
                                        <FinalPill
                                            tone={
                                                usingSolvedThieleBranch
                                                    ? 'ok'
                                                    : showStaleThieleWarning
                                                      ? 'warn'
                                                      : 'muted'
                                            }
                                        >
                                            {usingSolvedThieleBranch ? (
                                                <Bi
                                                    en="Solved Equilibrium Synced ✓"
                                                    zh="已联动变分平衡解 ✓"
                                                />
                                            ) : showStaleThieleWarning ? (
                                                <Bi
                                                    en="Stale Solve · Editable Profile"
                                                    zh="参数已变更 · 需重求变分解"
                                                />
                                            ) : isManualThieleProfile ? (
                                                <Bi
                                                    en="Manual Profile Override"
                                                    zh="手动覆盖剖面参数"
                                                />
                                            ) : (
                                                <Bi
                                                    en="Editable Profile (Unsolved)"
                                                    zh="手动估算剖面（未运行变分求解）"
                                                />
                                            )}
                                        </FinalPill>
                                    </div>
                                    {thieleOut?.valid ? (
                                        <span class="cf-tabular text-text-muted">
                                            <MathSym symbol="Q" /> ={' '}
                                            <strong class="text-foreground">
                                                {thieleOut.Q_top.value === 1 ? '+1' : '\u22121'}
                                            </strong>{' '}
                                            · <var class="cf-math-base">G</var> ={' '}
                                            <strong class="text-foreground">
                                                {formatScalarReadout(thieleOut.G_gyro.value, 4)}
                                            </strong>{' '}
                                            · <MathSym symbol="D_xx" /> ={' '}
                                            <strong class="text-foreground">
                                                {formatScalarReadout(thieleOut.D_xx.value, 4)}
                                            </strong>
                                        </span>
                                    ) : null}
                                </div>

                                <div class="p-3 space-y-2.5 text-xs">
                                    {showStaleThieleWarning ? (
                                        <div
                                            role="status"
                                            data-thiele-stale-warning
                                            data-thiele-changed-keys={skChangedKeys.join(',')}
                                            class="border border-dashed border-accent rounded bg-surface px-3 py-2 flex items-center justify-between gap-2.5 flex-wrap text-xs"
                                        >
                                            <div class="space-y-0.5 min-w-0 flex-1">
                                                <div class="font-medium text-foreground flex items-center gap-1 flex-wrap">
                                                    <Bi
                                                        en="Solved Skyrmion snapshot is stale"
                                                        zh="先前求得的斯格明子平衡剖面已过期"
                                                    />
                                                    <span>:</span>
                                                    <span class="text-accent inline-flex items-center gap-1 flex-wrap">
                                                        <Bi
                                                            en="parameters changed ("
                                                            zh="上游参数已变更 ("
                                                        />
                                                        {skChangedKeys.map((key, idx) => (
                                                            <span key={key}>
                                                                {idx > 0 ? ', ' : ''}
                                                                <MathSym symbol={key} />
                                                            </span>
                                                        ))}
                                                        <span>)</span>
                                                    </span>
                                                </div>
                                                <div class="cf-sublabel text-text-muted">
                                                    <Bi en="Displayed (" zh="当前显示的 (" />
                                                    <MathSym symbol="R_Sk" />,{' '}
                                                    <MathSym symbol="w" />
                                                    <Bi
                                                        en=") was computed under previous parameters. Re-solve in Module 02 for updated equilibrium, or switch to manual ("
                                                        zh=") 来自变更前的模块 02 求解快照；请返回模块 02 重新求解平衡态，或切换为手动 ("
                                                    />
                                                    <MathSym symbol="R_Sk" />,{' '}
                                                    <MathSym symbol="w" />
                                                    <Bi en=") input." zh=") 输入。" />
                                                </div>
                                            </div>
                                            <div class="flex items-center gap-1.5 flex-wrap shrink-0">
                                                {props.onJumpToSkyrmionSolver ? (
                                                    <button
                                                        type="button"
                                                        data-action="thiele-re-solve-skyrmion"
                                                        onClick={props.onJumpToSkyrmionSolver}
                                                        class={BTN_SMALL_PRIMARY}
                                                    >
                                                        <Bi
                                                            en="Re-Solve in Module 02 →"
                                                            zh="返回模块 02 重新求解 →"
                                                        />
                                                    </button>
                                                ) : null}
                                                <button
                                                    type="button"
                                                    data-action="thiele-switch-manual-profile"
                                                    onClick={() => setIsManualThieleProfile(true)}
                                                    class={BTN_SMALL}
                                                >
                                                    <Bi en="Use Manual (" zh="切换为手动 (" />
                                                    <MathSym symbol="R_Sk" />,{' '}
                                                    <MathSym symbol="w" />)
                                                </button>
                                            </div>
                                        </div>
                                    ) : null}

                                    {/* Editable / Solved (R_Sk, w, p) Profile Bar + One-Click Jump to Module 02 */}
                                    <div class="border border-border rounded bg-surface p-2.5 space-y-2">
                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                            <span class="cf-sublabel text-text-muted">
                                                {usingSolvedThieleBranch ? (
                                                    <>
                                                        <Bi
                                                            en="Using exact solved 360° variational profile ("
                                                            zh="当前直接采用模块 02 求得的精确 360° 变分平衡剖面 ("
                                                        />
                                                        <var class="cf-math-base">c</var>,{' '}
                                                        <MathSym symbol="w" />,{' '}
                                                        <MathSym symbol="gamma_h" />
                                                        <Bi
                                                            en=") from Module 02. Edit "
                                                            zh=")；亦可直接修改下方 "
                                                        />
                                                        <MathSym symbol="R_Sk" />
                                                        <Bi en=" or " zh=" 或 " />
                                                        <MathSym symbol="w" />
                                                        <Bi
                                                            en=" below for quick what-if checks:"
                                                            zh=" 进行试算："
                                                        />
                                                    </>
                                                ) : (
                                                    <>
                                                        <Bi
                                                            en="Evaluating 360° double-soliton quadrature on editable ("
                                                            zh="当前基于可编辑 ("
                                                        />
                                                        <MathSym symbol="R_Sk" />,{' '}
                                                        <MathSym symbol="w" />
                                                        <Bi
                                                            en="); solve Module 02 for exact non-local dipolar equilibrium:"
                                                            zh=") 积分 360° 双孤子 Thiele 耗散核；如需含非局域偶极核的精确平衡解："
                                                        />
                                                    </>
                                                )}
                                            </span>
                                            <div class="flex items-center gap-1.5 flex-wrap">
                                                {hasFreshSolvedBranch && isManualThieleProfile ? (
                                                    <button
                                                        type="button"
                                                        data-action="resync-solved-thiele-profile"
                                                        onClick={() => {
                                                            setIsManualThieleProfile(false);
                                                            setThieleRnmDraft(
                                                                formatScalarReadout(
                                                                    skActiveBranch.R_Sk * 1e9,
                                                                    4,
                                                                ),
                                                            );
                                                            setThieleWnmDraft(
                                                                formatScalarReadout(
                                                                    skActiveBranch.w * 1e9,
                                                                    4,
                                                                ),
                                                            );
                                                        }}
                                                        class={BTN_SMALL}
                                                    >
                                                        <Bi
                                                            en="Re-Sync Solved ("
                                                            zh="恢复变分解 ("
                                                        />
                                                        <MathSym symbol="R_Sk" />,{' '}
                                                        <MathSym symbol="w" />)
                                                    </button>
                                                ) : null}
                                                {props.onJumpToSkyrmionSolver ? (
                                                    <button
                                                        type="button"
                                                        data-action="jump-thiele-to-skyrmion-solver"
                                                        onClick={props.onJumpToSkyrmionSolver}
                                                        class={BTN_JUMP}
                                                    >
                                                        <Bi
                                                            en="Skyrmion Variational Solver →"
                                                            zh="前往斯格明子变分求解器 →"
                                                        />
                                                    </button>
                                                ) : null}
                                            </div>
                                        </div>

                                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                            <div class="border border-border rounded bg-background px-2.5 py-1.5 flex items-center justify-between gap-2">
                                                <label
                                                    for="cf-thiele-rsk"
                                                    class="cf-label text-foreground whitespace-nowrap cursor-pointer"
                                                >
                                                    <MathSym symbol="R_Sk" />{' '}
                                                    <span class="text-text-muted">
                                                        (<Bi en="Radius" zh="半径" />)
                                                    </span>
                                                </label>
                                                <div class="flex items-center gap-1 min-w-0">
                                                    <input
                                                        id="cf-thiele-rsk"
                                                        data-thiele-input="R_Sk"
                                                        type="text"
                                                        inputMode="decimal"
                                                        value={thieleRnmDraft}
                                                        onInput={(e) => {
                                                            setIsManualThieleProfile(true);
                                                            setThieleRnmDraft(
                                                                (
                                                                    e.currentTarget as HTMLInputElement
                                                                ).value,
                                                            );
                                                        }}
                                                        class="cf-input w-20 border border-border rounded px-2 py-0.5 text-right text-xs"
                                                    />
                                                    <ChemUnit
                                                        unit="nm"
                                                        className="text-text-muted text-[11px]"
                                                    />
                                                </div>
                                            </div>

                                            <div class="border border-border rounded bg-background px-2.5 py-1.5 flex items-center justify-between gap-2">
                                                <label
                                                    for="cf-thiele-w"
                                                    class="cf-label text-foreground whitespace-nowrap cursor-pointer"
                                                >
                                                    <MathSym symbol="w" />{' '}
                                                    <span class="text-text-muted">
                                                        (<Bi en="Wall Width" zh="壁宽" />)
                                                    </span>
                                                </label>
                                                <div class="flex items-center gap-1 min-w-0">
                                                    <input
                                                        id="cf-thiele-w"
                                                        data-thiele-input="w"
                                                        type="text"
                                                        inputMode="decimal"
                                                        value={thieleWnmDraft}
                                                        onInput={(e) => {
                                                            setIsManualThieleProfile(true);
                                                            setThieleWnmDraft(
                                                                (
                                                                    e.currentTarget as HTMLInputElement
                                                                ).value,
                                                            );
                                                        }}
                                                        class="cf-input w-20 border border-border rounded px-2 py-0.5 text-right text-xs"
                                                    />
                                                    <ChemUnit
                                                        unit="nm"
                                                        className="text-text-muted text-[11px]"
                                                    />
                                                </div>
                                            </div>

                                            <div class="border border-border rounded bg-background px-2.5 py-1.5 flex items-center justify-between gap-2">
                                                <span class="cf-label text-foreground whitespace-nowrap">
                                                    <Bi en="Core " zh="核心极性 " />
                                                    <var class="cf-math-base">p</var>
                                                </span>
                                                <div class="inline-flex items-center gap-1">
                                                    {(
                                                        [-1, 1] as ReadonlyArray<CorePolarity>
                                                    ).map((pOpt) => (
                                                        <button
                                                            key={pOpt}
                                                            type="button"
                                                            data-thiele-polarity={
                                                                pOpt === 1 ? '+1' : '-1'
                                                            }
                                                            aria-pressed={
                                                                skPolarity === pOpt
                                                                    ? 'true'
                                                                    : 'false'
                                                            }
                                                            onClick={() => {
                                                                store.skyrmionPolarity.value =
                                                                    pOpt;
                                                            }}
                                                            class={
                                                                skPolarity === pOpt
                                                                    ? BTN_SMALL_PRIMARY
                                                                    : BTN_SMALL
                                                            }
                                                        >
                                                            {pOpt === 1 ? '+1' : '\u22121'}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>

                                        {!usingSolvedThieleBranch &&
                                        !manualThieleProfile.valid ? (
                                            <div
                                                role="alert"
                                                class="text-[11.5px] text-foreground font-medium"
                                            >
                                                {manualThieleProfile.domainViolated ? (
                                                    <>
                                                        <Bi
                                                            en="360° double-soliton constraint requires "
                                                            zh="360° 双孤子几何约束要求壁宽 "
                                                        />
                                                        <MathSym symbol="w" /> {'\u2264'} 2·
                                                        <MathSym symbol="R_Sk" /> / asinh(1) (
                                                        {formatScalarReadout(
                                                            manualThieleProfile.maxWidthForRadiusMeters *
                                                                1e9,
                                                            3,
                                                        )}{' '}
                                                        nm <Bi en="at " zh="，当前 " />
                                                        <MathSym symbol="R_Sk" /> ={' '}
                                                        {thieleRnmDraft} nm).
                                                    </>
                                                ) : (
                                                    <>
                                                        <Bi
                                                            en="Enter positive finite "
                                                            zh="请输入正值有限半径 "
                                                        />
                                                        <MathSym symbol="R_Sk" /> &gt; 0
                                                        <Bi en=" and " zh=" 与壁宽 " />
                                                        <MathSym symbol="w" /> &gt; 0 [nm].
                                                    </>
                                                )}
                                            </div>
                                        ) : null}
                                    </div>

                                    {thieleState?.output.valid &&
                                    (showSotThieleReadouts || showZlThieleReadouts) ? (
                                        <div
                                            data-thiele-readouts
                                            class={
                                                showSotThieleReadouts && showZlThieleReadouts
                                                    ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5'
                                                    : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'
                                            }
                                        >
                                            {showSotThieleReadouts ? (
                                                <>
                                                    <FinalKpiBox
                                                        symbol="theta_SkH_SOT"
                                                        infoId="theta_SkH_SOT"
                                                        label={biCopy(
                                                            'SOT Skyrmion Hall Angle',
                                                            'SOT 斯格明子霍尔角',
                                                        )}
                                                        quantity={
                                                            thieleState.output.theta_SkH_SOT_deg
                                                        }
                                                        siUnit="deg"
                                                        store={store}
                                                    />
                                                    <FinalKpiBox
                                                        symbol="v_SOT"
                                                        infoId="theta_SkH_SOT"
                                                        label={biCopy(
                                                            'SOT Steady-State Speed',
                                                            'SOT 稳态漂移速率',
                                                        )}
                                                        quantity={thieleState.output.v_SOT_mag}
                                                        siUnit="m/s"
                                                        store={store}
                                                    />
                                                </>
                                            ) : null}
                                            {showZlThieleReadouts ? (
                                                <>
                                                    <FinalKpiBox
                                                        symbol="theta_SkH_STT"
                                                        infoId="theta_SkH_STT"
                                                        label={biCopy(
                                                            'Zhang-Li STT Hall Angle',
                                                            'Zhang-Li 斯格明子霍尔角',
                                                        )}
                                                        quantity={
                                                            thieleState.output.theta_SkH_STT_deg
                                                        }
                                                        siUnit="deg"
                                                        store={store}
                                                    />
                                                    <FinalKpiBox
                                                        symbol="v_STT"
                                                        infoId="theta_SkH_STT"
                                                        label={biCopy(
                                                            'Zhang-Li Steady-State Speed',
                                                            'Zhang-Li 稳态漂移速率',
                                                        )}
                                                        quantity={thieleState.output.v_STT_mag}
                                                        siUnit="m/s"
                                                        store={store}
                                                    />
                                                </>
                                            ) : null}
                                        </div>
                                    ) : null}

                                    <div class="flex items-center justify-between gap-2 flex-wrap text-[11.5px] text-text-muted leading-snug">
                                        <span>
                                            {enSot && enZl ? (
                                                <>
                                                    <Bi
                                                        en="Driven directly by active SOT and Zhang-Li parameters "
                                                        zh="直接耦合本页已开启的 SOT 与 Zhang-Li 驱动参数 "
                                                    />
                                                    <MathSym symbol="J" />,{' '}
                                                    <MathSym symbol="theta_SH" />,{' '}
                                                    <MathSym symbol="t_FM" />,{' '}
                                                    <MathSym symbol="Pol" />,{' '}
                                                    <MathSym symbol="xi" />,{' '}
                                                    <MathSym symbol="alpha" />
                                                    <Bi
                                                        en=". At the Galilean compensation point "
                                                        zh="；在伽利略不变性补偿点 "
                                                    />
                                                    <MathSym symbol="xi" /> ={' '}
                                                    <MathSym symbol="alpha" />
                                                    <Bi
                                                        en=", Zhang-Li transverse deflection vanishes identically ("
                                                        zh=" 处，Zhang-Li 横向偏转严格归零 ("
                                                    />
                                                    <MathSym symbol="theta_SkH_STT" /> = 0°).
                                                </>
                                            ) : enSot ? (
                                                <>
                                                    <Bi
                                                        en="Driven directly by active SOT parameters "
                                                        zh="直接耦合本页已开启的 SOT 驱动参数 "
                                                    />
                                                    <MathSym symbol="J" />,{' '}
                                                    <MathSym symbol="theta_SH" />,{' '}
                                                    <MathSym symbol="t_FM" />,{' '}
                                                    <MathSym symbol="alpha" />
                                                    <Bi
                                                        en=". Enable Zhang-Li above to evaluate bulk STT Hall deflection alongside SOT."
                                                        zh="；如需同步评估体相自旋转移力矩的霍尔偏转，可开启上方 Zhang-Li 通道。"
                                                    />
                                                </>
                                            ) : (
                                                <>
                                                    <Bi
                                                        en="Driven directly by active Zhang-Li parameters "
                                                        zh="直接耦合本页已开启的 Zhang-Li 驱动参数 "
                                                    />
                                                    <MathSym symbol="J" />,{' '}
                                                    <MathSym symbol="Pol" />,{' '}
                                                    <MathSym symbol="xi" />,{' '}
                                                    <MathSym symbol="alpha" />
                                                    <Bi
                                                        en=". At the Galilean compensation point "
                                                        zh="；在伽利略不变性补偿点 "
                                                    />
                                                    <MathSym symbol="xi" /> ={' '}
                                                    <MathSym symbol="alpha" />
                                                    <Bi
                                                        en=", Zhang-Li transverse deflection vanishes identically ("
                                                        zh=" 处，Zhang-Li 横向偏转严格归零 ("
                                                    />
                                                    <MathSym symbol="theta_SkH_STT" /> = 0°).
                                                </>
                                            )}
                                        </span>
                                        {!enSot || !enZl ? (
                                            <span class="inline-flex items-center gap-1.5 shrink-0">
                                                {!enSot ? (
                                                    <button
                                                        type="button"
                                                        data-action="thiele-reveal-sot"
                                                        onClick={() => {
                                                            store.enableSot.value = true;
                                                        }}
                                                        class={BTN_SMALL}
                                                    >
                                                        <Bi en="Enable SOT " zh="开启 SOT " />
                                                        <MathSym symbol="theta_SH" /> /{' '}
                                                        <MathSym symbol="t_FM" />
                                                    </button>
                                                ) : null}
                                                {!enZl ? (
                                                    <button
                                                        type="button"
                                                        data-action="thiele-reveal-zl"
                                                        onClick={() => {
                                                            store.enableZhangLi.value = true;
                                                        }}
                                                        class={BTN_SMALL}
                                                    >
                                                        <Bi
                                                            en="Enable Zhang-Li (Pol / ξ)"
                                                            zh="开启 Zhang-Li (Pol / ξ)"
                                                        />
                                                    </button>
                                                ) : null}
                                            </span>
                                        ) : null}
                                    </div>
                                </div>
                            </div>
                        ) : null}

                        {/* Advanced Only: Orbital Torque (OT) Calculator (Badged Experimental, Collapsed/Disabled by Default) */}
                        {isAdvanced ? (
                            <div
                                data-ot-section
                                data-ot-enabled={enOt ? 'true' : 'false'}
                                class="border border-border rounded bg-background overflow-hidden min-w-0"
                            >
                                <div class="px-3 py-2 bg-surface flex items-center justify-between gap-2 flex-wrap">
                                    <div class="flex items-center gap-2 flex-wrap">
                                        <span class="cf-section-title text-xs text-foreground">
                                            <Bi
                                                en="Orbital Torque (OT) & Orbital Hall Channel"
                                                zh="轨道力矩 (OT) 与轻金属/氧化物轨道霍尔通道"
                                            />
                                        </span>
                                        <FinalPill tone="warn">
                                            <Bi en="Experimental" zh="实验性模型" />
                                        </FinalPill>
                                    </div>
                                    <div class="flex items-center gap-2 flex-wrap">
                                        {enOt && enSot && otOut?.xi_DL_total.status === 'ok' ? (
                                            <FinalPill tone="accent">
                                                <Bi en="Net SOT + OT: " zh="SOT + OT 总效率: " />
                                                {formatScalarReadout(otOut.xi_DL_total.value, 4)}
                                            </FinalPill>
                                        ) : null}
                                        <span class="inline-flex items-center gap-1">
                                            <button
                                                type="button"
                                                data-action="toggle-ot"
                                                aria-pressed={enOt ? 'true' : 'false'}
                                                aria-expanded={enOt ? 'true' : 'false'}
                                                onClick={() => {
                                                    store.enableOt.value = !enOt;
                                                }}
                                                class={enOt ? BTN_SMALL_PRIMARY : BTN_SMALL}
                                            >
                                                <Bi
                                                    en={enOt ? 'OT: On' : 'OT: Off'}
                                                    zh={enOt ? 'OT: 开' : 'OT: 关'}
                                                />
                                            </button>
                                            <StandaloneInfoPopover
                                                infoId="in_torque_ot"
                                                symbolForAria="Orbital Torque OT switch"
                                            />
                                        </span>
                                    </div>
                                </div>

                                {enOt ? (
                                    <div class="p-3 border-t border-border space-y-3">
                                        <div class="cf-sublabel text-text-muted">
                                            <MathSym symbol="xi_OT" /> ={' '}
                                            <MathSym symbol="theta_OH" /> ·{' '}
                                            <MathSym symbol="T_int" /> ·{' '}
                                            <MathSym symbol="eta_LS" />
                                            <Bi
                                                en=" (phenomenological orbital-Hall + transmission + FM L-S conversion model)"
                                                zh="（唯象三步轨道霍尔产生、界面透射与铁磁轨-自旋转换模型）"
                                            />
                                        </div>

                                        <div class="border border-border rounded grid grid-cols-1 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
                                            <div class="p-2.5 space-y-1 bg-background">
                                                <div class="flex items-center justify-between gap-1 text-xs">
                                                    <label
                                                        for="cf-ot-theta-oh"
                                                        class="font-medium text-foreground cursor-pointer"
                                                    >
                                                        <MathSym symbol="theta_OH" /> ·{' '}
                                                        <Bi en="Orbital Hall" zh="轨道霍尔效率" />
                                                    </label>
                                                    <StandaloneInfoPopover
                                                        infoId="in_theta_OH"
                                                        symbolForAria="theta_OH"
                                                    />
                                                </div>
                                                <input
                                                    id="cf-ot-theta-oh"
                                                    type="text"
                                                    inputMode="decimal"
                                                    value={thetaOhDraft}
                                                    onInput={(e) => {
                                                        const raw = (
                                                            e.currentTarget as HTMLInputElement
                                                        ).value;
                                                        setThetaOhDraft(raw);
                                                        const n = Number(raw.trim());
                                                        if (Number.isFinite(n)) {
                                                            store.otThetaOh.value = n;
                                                        }
                                                    }}
                                                    class="cf-input w-full border border-border rounded px-2 py-1 text-xs"
                                                />
                                            </div>

                                            <div class="p-2.5 space-y-1 bg-background">
                                                <div class="flex items-center justify-between gap-1 text-xs">
                                                    <label
                                                        for="cf-ot-tint"
                                                        class="font-medium text-foreground cursor-pointer"
                                                    >
                                                        <MathSym symbol="T_int" /> ·{' '}
                                                        <Bi en="Transmission" zh="界面轨道透射" />
                                                    </label>
                                                    <StandaloneInfoPopover
                                                        infoId="in_T_int"
                                                        symbolForAria="T_int"
                                                    />
                                                </div>
                                                <input
                                                    id="cf-ot-tint"
                                                    type="text"
                                                    inputMode="decimal"
                                                    value={tIntDraft}
                                                    onInput={(e) => {
                                                        const raw = (
                                                            e.currentTarget as HTMLInputElement
                                                        ).value;
                                                        setTIntDraft(raw);
                                                        const n = Number(raw.trim());
                                                        if (
                                                            Number.isFinite(n) &&
                                                            n >= 0 &&
                                                            n <= 1
                                                        ) {
                                                            store.otTint.value = n;
                                                        }
                                                    }}
                                                    class="cf-input w-full border border-border rounded px-2 py-1 text-xs"
                                                />
                                            </div>

                                            <div class="p-2.5 space-y-1 bg-background">
                                                <div class="flex items-center justify-between gap-1 text-xs">
                                                    <label
                                                        for="cf-ot-etals"
                                                        class="font-medium text-foreground cursor-pointer"
                                                    >
                                                        <MathSym symbol="eta_LS" /> ·{' '}
                                                        <Bi en="FM L-S Conv." zh="铁磁轨-自旋转换" />
                                                    </label>
                                                    <StandaloneInfoPopover
                                                        infoId="in_eta_LS"
                                                        symbolForAria="eta_LS"
                                                    />
                                                </div>
                                                <input
                                                    id="cf-ot-etals"
                                                    type="text"
                                                    inputMode="decimal"
                                                    value={etaLsDraft}
                                                    onInput={(e) => {
                                                        const raw = (
                                                            e.currentTarget as HTMLInputElement
                                                        ).value;
                                                        setEtaLsDraft(raw);
                                                        const n = Number(raw.trim());
                                                        if (Number.isFinite(n)) {
                                                            store.otEtaLs.value = n;
                                                        }
                                                    }}
                                                    class="cf-input w-full border border-border rounded px-2 py-1 text-xs"
                                                />
                                            </div>

                                            <div class="p-2.5 space-y-1 bg-background">
                                                <div class="flex items-center justify-between gap-1 text-xs">
                                                    <label
                                                        for="cf-ot-etafl"
                                                        class="font-medium text-foreground cursor-pointer"
                                                    >
                                                        <MathSym symbol="eta_FL_OT" /> ·{' '}
                                                        <Bi en="FL / DL Ratio" zh="类场/类阻尼比" />
                                                    </label>
                                                </div>
                                                <input
                                                    id="cf-ot-etafl"
                                                    type="text"
                                                    inputMode="decimal"
                                                    value={etaFlOtDraft}
                                                    onInput={(e) => {
                                                        const raw = (
                                                            e.currentTarget as HTMLInputElement
                                                        ).value;
                                                        setEtaFlOtDraft(raw);
                                                        const n = Number(raw.trim());
                                                        if (Number.isFinite(n)) {
                                                            store.otEtaFl.value = n;
                                                        }
                                                    }}
                                                    class="cf-input w-full border border-border rounded px-2 py-1 text-xs"
                                                />
                                            </div>
                                        </div>

                                        {otOut?.valid ? (
                                            <>
                                                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                                    <FinalKpiBox
                                                        symbol="xi_OT"
                                                        infoId="xi_OT"
                                                        label={biCopy(
                                                            'Effective OT Efficiency',
                                                            '有效轨道力矩效率',
                                                        )}
                                                        quantity={otOut.xi_OT}
                                                        siUnit=""
                                                        store={store}
                                                    />
                                                    <FinalKpiBox
                                                        symbol="B_DL_OT"
                                                        infoId="B_DL_OT"
                                                        label={biCopy(
                                                            'Orbital Damping-Like Field',
                                                            '轨道类阻尼有效场',
                                                        )}
                                                        quantity={otOut.B_DL_OT}
                                                        siUnit="T"
                                                        engUnit="mT"
                                                        store={store}
                                                        showSiCopy
                                                    />
                                                    <FinalKpiBox
                                                        symbol="B_FL_OT"
                                                        infoId="B_FL_OT"
                                                        label={biCopy(
                                                            'Orbital Field-Like Field',
                                                            '轨道类场有效场',
                                                        )}
                                                        quantity={otOut.B_FL_OT}
                                                        siUnit="T"
                                                        engUnit="mT"
                                                        store={store}
                                                        showSiCopy
                                                    />
                                                </div>

                                                {otOut.mx3CustomFieldSnippet ? (
                                                    <div class="border border-border rounded bg-background p-2.5 space-y-1.5 text-xs">
                                                        <div class="flex items-center justify-between gap-2 flex-wrap">
                                                            <span class="font-medium text-foreground">
                                                                <Bi
                                                                    en="MuMax3 Non-Double-Counting Orbital-Torque Snippet ("
                                                                    zh="MuMax3 防双重计入轨道力矩有效场脚本 ("
                                                                />
                                                                <code class="cf-code">
                                                                    RemoveCustomFields
                                                                </code>{' '}
                                                                +{' '}
                                                                <code class="cf-code">
                                                                    AddFieldTerm
                                                                </code>
                                                                )
                                                            </span>
                                                            <FinalCopyButton
                                                                copyText={
                                                                    otOut.mx3CustomFieldSnippet
                                                                }
                                                            />
                                                        </div>
                                                        <pre class="cf-code m-0 p-2 border border-border rounded bg-surface overflow-x-auto max-h-[160px]">
                                                            {otOut.mx3CustomFieldSnippet}
                                                        </pre>
                                                    </div>
                                                ) : null}
                                            </>
                                        ) : null}
                                    </div>
                                ) : null}
                            </div>
                        ) : null}
                    </div>
                </section>
            ) : null}
        </div>
    );
}
