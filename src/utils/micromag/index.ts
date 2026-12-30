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
    ExchangeCflInput,
    ExchangeCflOutput,
    ExchangeUnit,
    FftWindowInput,
    FftWindowOutput,
    FieldUnit,
    FmrGeometry,
    GammaConfig,
    GammaMode,
    HoneycombLengthMode,
    LatticeLengthMode,
    LatticeType,
    LocalDefectInput,
    LocalDefectOutput,
    MagnetizationUnit,
    MaterialPreset,
    MaterialPresetId,
    MeshDiagnosticsInput,
    MeshDiagnosticsOutput,
    MtjSlonczewskiInput,
    MtjSlonczewskiOutput,
    Mx3CodegenInput,
    Mx3CodegenOutput,
    Mx3SotMode,
    OrbitalTorqueInput,
    OrbitalTorqueOutput,
    PeriodicSpiralWinding,
    PrismDimensions,
    QuantityResult,
    QuantityStatus,
    ResolutionGrade,
    RetentionStabilityRegime,
    SevenSmoothCheck,
    SingleDomainStabilityInput,
    SingleDomainStabilityOutput,
    SkyrmionThieleInput,
    SkyrmionThieleOutput,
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

export {
    computeDynamics,
    computeExchangeCflAdvisory,
    computeFftWindowDiagnostics,
} from './dynamics.ts';

export {
    checkSpintronicsRegisterConflict,
    computeMtjSlonczewski,
    computeOrbitalTorque,
    computeSkyrmionThieleDynamics,
    computeSot,
    computeZhangLi,
} from './spintronics.ts';

export {
    MUMAX3_THERMAL_SOLVER_NOTE,
    computeCallenCallenScaling,
    computeLocalDefectModulation,
    computeSingleDomainThermalStability,
    computeSurfaceAnisotropy,
    computeThermalFluctuations,
} from './thermal.ts';

export {
    computeUnitCellMagnetization,
    convertAtomisticToContinuum,
} from './multiscale.ts';

export { generateMx3Script } from './codegen.ts';

export {
    FEATURED_MATERIALS_EXPLORER_PRESETS,
    FEATURED_MATERIALS_EXPLORER_PRESET_IDS,
    FEATURED_MATERIALS_EXPLORER_PRESET_LIST,
    MATERIAL_PRESETS,
    MATERIAL_PRESET_LIST,
    MATERIALS_EXPLORER_PRESETS,
    MATERIALS_EXPLORER_PRESET_LIST,
    MATERIALS_EXPLORER_REGIMES,
    MATERIALS_EXPLORER_REGIME_IDS,
    MATERIALS_EXPLORER_REGIME_LIST,
    TOTAL_MATERIALS_EXPLORER_PRESET_COUNT,
    buildFeaturedPresetPatch,
    buildPartialPresetPatch,
    evaluateMaterialsExplorerParameters,
    evaluateMaterialsExplorerPreset,
    getFeaturedMaterialsExplorerPreset,
    getMaterialPreset,
    getMaterialsExplorerPreset,
    getMaterialsExplorerPresetsByRegime,
    getMaterialsExplorerRegime,
    isFeaturedMaterialsExplorerPresetId,
    resolvePresetCoreStaticInput,
    resolvePresetMx3MaterialInput,
    type FeaturedMaterialsExplorerPresetId,
} from './presets.ts';

export type {
    BilingualText,
    CoreStaticResolutionOptions,
    CoreStaticResolutionResult,
    MaterialsExplorerCaveat,
    MaterialsExplorerCaveatKind,
    MaterialsExplorerChiralRegime,
    MaterialsExplorerCitation,
    MaterialsExplorerCompleteness,
    MaterialsExplorerDmiSignConvention,
    MaterialsExplorerDmiType,
    MaterialsExplorerEasyAxisRegime,
    MaterialsExplorerEvaluationOutput,
    MaterialsExplorerMaterialSystem,
    MaterialsExplorerMeshProvenance,
    MaterialsExplorerMeshRecommendation,
    MaterialsExplorerParameterKey,
    MaterialsExplorerParameterProvenanceMap,
    MaterialsExplorerParameters,
    MaterialsExplorerPreset,
    MaterialsExplorerPresetId,
    MaterialsExplorerPresetTier,
    MaterialsExplorerRegimeGroup,
    MaterialsExplorerRegimeId,
    MaterialsExplorerSourceDataset,
    Mx3AssumedDefaultTag,
    Mx3MaterialResolutionOptions,
    Mx3MaterialResolutionResult,
    Mx3MissingFieldTag,
    ParameterProvenance,
    ParameterSourceKind,
    PartialPresetCalculatorPatch,
    PartialPresetFieldKey,
    PartialPresetMixedStateNotice,
    PartialPresetPatchOptions,
    PartialPresetPatchResult,
    PartialPresetSolverFieldKey,
} from './materialsExplorer.ts';

export {
    ANGSTROM3_TO_M3,
    AVOGADRO_NA,
    EMU_CM3_TO_A_M,
    EMU_TO_A_M2,
    IUPAC_ATOMIC_WEIGHTS,
    IUPAC_ELEMENT_SYMBOLS,
    MOLAR_BOHR_MAGNETON_EMU_MOL,
    XRD_DENSITY_DISCREPANCY_THRESHOLD,
    convertExperimentalMagnetization,
    parseChemicalFormula,
} from './experiment.ts';

export type {
    ElementMassEntry,
    ExperimentalConversionMode,
    ExperimentalMagneticInputSource,
    ExperimentalMagnetizationInput,
    ExperimentalMagnetizationOutput,
    ExperimentalWarningCode,
    ExperimentalWarningItem,
    IupacElementSymbol,
    ParsedFormulaResult,
} from './experiment.ts';

export {
    evaluateMx3Arithmetic,
    parseMx3Script,
} from './mx3Parser.ts';

export type {
    Mx3ArithmeticEvalResult,
    Mx3BooleanEntry,
    Mx3CellSizeEntry,
    Mx3DefRegionRecord,
    Mx3DynamicExcitationEntry,
    Mx3ExtractedParameters,
    Mx3FixedLayerPosition,
    Mx3FixedLayerPositionEntry,
    Mx3GridEntry,
    Mx3ParseResult,
    Mx3PbcEntry,
    Mx3ScalarEntry,
    Mx3SetRegionRecord,
    Mx3SkipReason,
    Mx3SkippedKind,
    Mx3SkippedStatement,
    Mx3VariableRecord,
    Mx3VectorEntry,
} from './mx3Parser.ts';

export {
    analyzeMx3Diagnostics,
    analyzeMx3Script,
    computeGuidedMeshAdvisor,
    formatMx3CellStep,
} from './diagnostics.ts';

export type {
    GuidedMeshAdvisorInput,
    GuidedMeshAdvisorResult,
    GuidedMeshSnapshot,
    GuidedMeshSuggestion,
    Mx3DiagnosticCode,
    Mx3DiagnosticItem,
    Mx3DiagnosticSeverity,
    Mx3DiagnosticsOptions,
    Mx3DiagnosticsReport,
} from './diagnostics.ts';

export {
    MAX_LTEM_TILT_DEG,
    analyzeTopologicalTexture,
    buildTopologyMx3Hint,
    classifyLtemFresnelVisibility,
    classifySpinTextureKind,
    classifyTiltedLtemFresnelVisibility,
    computeAnalyticalTopologicalCharge,
    computeBergLuscherSolidAngle,
    computeBergLuscherTopologicalCharge,
    computeTiltedFresnelPhaseGradientGrid,
    evaluateTopologicalSpinTexture,
    sampleSpinTextureGrid,
} from './topology.ts';

export type {
    BergLuscherDiscretizationResult,
    BergLuscherFieldInput,
    BergLuscherHealthStatus,
    LtemContrastPattern,
    LtemFresnelVisibility,
    LtemVisibilityLevel,
    SpinTextureKind,
    SpinTexturePointSample,
    SpinTextureSampledGrid,
    SpinVector3D,
    TiltedFresnelFieldResult,
    TiltedFresnelLtemOptions,
    TopologyAnalyticalChargeResult,
    TopologyAnsatzInput,
    TopologyEvaluationInput,
    TopologyEvaluationOutput,
    TopologyGeometryMode,
    TopologyGridConfig,
    TopologyMx3Hint,
    TopologyPolarity,
    TopologyWindingMode,
} from './topology.ts';

export {
    besselJ0,
    besselJ0J1Into,
    besselJ1,
} from './bessel.ts';

export {
    evaluateSkyrmionEnergy,
    nextCufftSmooth,
    sampleRadialProfile,
    solveSkyrmionVariational,
} from './skyrmionVariational.ts';

export type {
    CorePolarity,
    EnergyBarrier,
    EnergyBreakdown,
    EnergyLandscapePoint,
    HelicityMode,
    MicromagneticDiagnostics,
    Mx3Advisor,
    QuadratureTier,
    RadialProfileSample,
    SkyrmionBranchSolution,
    SkyrmionEnergyBreakdown,
    SkyrmionInputSI,
    SkyrmionMx3Advisor,
    SkyrmionSolverResult,
    SkyrmionSolverStatus,
    SkyrmionWarningCode,
    SolverStatus,
    WarningCode,
} from './skyrmionVariational.ts';
