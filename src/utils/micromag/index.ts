/**
 * Clean public barrel export for the standalone micromagnetic and MuMax3
 * calculation engine (`src/utils/micromag/`).
 */

export {
    DEFAULT_GAMMA_CONFIG,
    E_CHARGE,
    GAMMA_LL_CODATA,
    GAMMA_LL_MUMAX3,
    G_ELECTRON_CODATA,
    HBAR,
    H_PLANCK,
    K_BOLTZMANN,
    MU_0,
    MU_BOHR,
    PHI_0,
    PHYSICAL_CONSTANTS,
    resolveEffectiveGFactor,
    resolveGammaLL,
} from './constants.ts';

export {
    invalidResult,
    isFiniteNumber,
    isNonNegativeFinite,
    isNonNegativeInteger,
    isPositiveFinite,
    isPositiveInteger,
    naResult,
    normalizeZero,
    okResult,
} from './types.ts';

export type {
    AnisotropyUnit,
    AtomisticConvention,
    AtomisticInput,
    AtomisticOutput,
    CallenCallenInput,
    CallenCallenOutput,
    ChiralRegime,
    ControllingScaleName,
    CoreStaticInput,
    CoreStaticOutput,
    CurrentDensityUnit,
    DemagFactorsResult,
    DemagMode,
    DynamicsInput,
    DynamicsOutput,
    EasyAxisRegime,
    ExchangeUnit,
    FftWindowInput,
    FftWindowOutput,
    FieldUnit,
    FmrGeometry,
    GammaConfig,
    GammaMode,
    HoneycombLengthMode,
    LatticeType,
    LocalDefectInput,
    LocalDefectOutput,
    MagnetizationUnit,
    MaterialPreset,
    MaterialPresetId,
    MeshDiagnosticsInput,
    MeshDiagnosticsOutput,
    Mx3CodegenInput,
    Mx3CodegenOutput,
    Mx3SotMode,
    PeriodicSpiralWinding,
    PrismDimensions,
    QuantityResult,
    QuantityStatus,
    ResolutionGrade,
    SevenSmoothCheck,
    SotInput,
    SotOutput,
    SpintronicsConflictCheck,
    SpintronicsConflictInput,
    SurfaceAnisotropyInput,
    SurfaceAnisotropyOutput,
    SurfaceEnergyUnit,
    ThermalInput,
    ThermalOutput,
    UnitCellMagnetizationInput,
    Vector3Tuple,
    ZhangLiInput,
    ZhangLiOutput,
} from './types.ts';

export {
    ANISOTROPY_TO_SI,
    CURRENT_DENSITY_TO_SI,
    EXCHANGE_TO_SI,
    FIELD_TO_SI,
    MAGNETIZATION_TO_SI,
    SURFACE_ENERGY_TO_SI,
    convertAnisotropy,
    convertCurrentDensity,
    convertExchange,
    convertField,
    convertMagnetization,
    convertSurfaceEnergy,
    fromSIBase,
    toSIBase,
    type AnySupportedUnit,
} from './units.ts';

export { computeAharoniPrism, computeDemagFactors } from './demag.ts';

export {
    IN_PLANE_PMA_NA_REASON,
    checkSevenSmooth,
    computeCoreStatics,
    computeMeshDiagnostics,
    computeStonerWohlfarthField,
    isSevenSmooth,
    resolveEffectiveDmiMagnitude,
} from './core.ts';

export { computeDynamics, computeFftWindowDiagnostics } from './dynamics.ts';

export {
    checkSpintronicsRegisterConflict,
    computeSot,
    computeZhangLi,
} from './spintronics.ts';

export {
    MUMAX3_THERMAL_SOLVER_NOTE,
    computeCallenCallenScaling,
    computeLocalDefectModulation,
    computeSurfaceAnisotropy,
    computeThermalFluctuations,
} from './thermal.ts';

export {
    computeUnitCellMagnetization,
    convertAtomisticToContinuum,
} from './multiscale.ts';

export { generateMx3Script } from './codegen.ts';

export {
    MATERIAL_PRESETS,
    MATERIAL_PRESET_LIST,
    getMaterialPreset,
} from './presets.ts';
