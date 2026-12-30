/**
 * Public Read-Only Stage 3A Headless Foundation Entry Contract
 * (`src/utils/calculator/index.ts`).
 *
 * Consumed as frozen/read-only by Stage 3B competing Preact + `@preact/signals`
 * UI prototypes on `/calculator`.
 *
 * Bundle Splitting (`Split B`) Invariants:
 * 1. Zero runtime barrel imports from `src/utils/micromag/index.ts` or `presets.ts`.
 * 2. Synchronous initial physics imports strictly limited to `constants.ts`, `types.ts`,
 *    `units.ts`, `demag.ts`, and `core.ts`.
 * 3. Secondary Stage 1 and all Stage 2 kernels lazy-loaded via direct-path dynamic `import()`.
 * 4. `skyrmionVariational.ts` + `bessel.ts` run strictly inside `skyrmion.worker.ts`
 *    (`new Worker(new URL('./skyrmion.worker.ts', import.meta.url), { type: 'module' })`).
 */

// 0. Canonical Reactive `@preact/signals-core` Primitives (Single Deduplicated Copy)
export {
    batch,
    computed,
    effect,
    signal,
    untracked,
    type ReadonlySignal,
    type Signal,
} from '@preact/signals-core';

// 1. Core Contracts, Design Tokens & Bilingual Light-DOM Helpers
export {
    DESIGN_CONTRACT,
    type BilingualCopy,
    type BrowserRuntimeHandle,
    type CalculatorFieldKey,
    type CalculatorLocale,
    type CalculatorThemeMode,
    type ChiralityPreview,
    type CycloidHandedness,
    type DmiSignConventionMode,
    type FieldInputAttributes,
    type FieldInputMode,
    type FieldParseErrorCode,
    type FieldValidationError,
    type NeelChiralityDirection,
    type ParsedFieldResult,
    type PrimarySignedCalculatorFieldKey,
    type StaleResultGuard,
    type StructuredSiPreview,
    type UnitDisplayPart,
    type UnitSystemMode,
} from './types.ts';

export {
    Bi,
    SiPreviewText,
    UnitLabel,
    biCopy,
    pickBilingual,
    tokenizeUnitDisplay,
    type BiProps,
    type BiWrapperTag,
    type SiPreviewProps,
    type UnitLabelProps,
} from './bi.ts';

// 2. Unit System, Multi-Format Parser, Zero-Drift Formatter & Focus-Safe Field Controller
export {
    CALCULATOR_FIELD_SPECS,
    PRIMARY_SIGNED_CALCULATOR_FIELDS,
    buildStructuredSiPreview,
    convertFromSi,
    convertToSi,
    createNumericFieldController,
    estimateSingleFrameOvfSizes,
    flipDraftStringSign,
    formatByteCount,
    formatDisplayNumber,
    formatLog10AsSiScientific,
    formatSiScientificNumber,
    formatUnitOptionLabel,
    getFieldInputAttributes,
    isDimensionlessFieldSpec,
    normalizeNumericInputString,
    parseFieldInput,
    resolveFieldDisplayUnit,
    syncFieldsAfterUnitSwitch,
    type CalculatorFieldSpec,
    type CreateNumericFieldOptions,
    type FieldDomainRule,
    type FieldMutationSource,
    type NumericFieldController,
    type SetSiValueOptions,
    type SingleFrameOvfSizeEstimate,
    type UnitDimensionCategory,
    type UnitScaleEntry,
} from './units.ts';

// 3. Transparent Mesh Health, Thick-Flake Caveat & DMI Chirality / Spintronics Guards
export {
    MAX_INTERACTIVE_TOPOLOGY_AXIS,
    WALL_ANGLE_RATIO_THRESHOLD,
    WALL_ANGLE_TARGET_DEG,
    clampInteractiveTopologyGrid,
    evaluateThickFlake1DCaveat,
    evaluateTransparentMeshHealth,
    type ClampedTopologyGridResult,
    type ThickFlake1DCaveat,
    type TransparentMeshHealth,
    type WallAngleSamplingStatus,
} from './meshHealth.ts';

export {
    computeNeelChiralityPreview,
    evaluateSotThicknessMismatch,
    evaluateZhangLiGFactorMismatch,
    resolveMuMax3Dind,
    type SotThicknessMismatchWarning,
    type ZhangLiGFactorMismatchWarning,
} from './chirality.ts';

// 4. Split B Lazy Engine Loaders & Domain Runners
export {
    analyzeInteractiveTopologyAsync,
    analyzeMx3ScriptAsync,
    applyGuidedMeshRepairToScript,
    buildMaterialsPresetPatchAsync,
    checkSpintronicsConflictAsync,
    convertExperimentalMagnetizationAsync,
    evaluateMaterialsParametersAsync,
    evaluateMaterialsPresetAsync,
    loadCodegenModule,
    loadDiagnosticsModule,
    loadDynamicsModule,
    loadExperimentModule,
    loadFeaturedMaterialsCatalogAsync,
    loadFeaturedMaterialsExplorerModule,
    loadMaterialsExplorerCatalogAsync,
    loadMaterialsExplorerModule,
    loadMultiscaleModule,
    loadMx3ParserModule,
    loadOvfPostModule,
    loadSpintronicsModule,
    loadThermalModule,
    loadTopologyModule,
    parseChemicalFormulaAsync,
    parseMx3ScriptAsync,
    resolveExplorerCoreStaticAsync,
    resolveExplorerMx3MaterialAsync,
    runAtomisticToContinuumAsync,
    runCallenCallenAsync,
    runDynamicsAsync,
    runExchangeCflAdvisoryAsync,
    runFftWindowDiagnosticsAsync,
    runGuidedMeshAdvisorAsync,
    runLocalDefectModulationAsync,
    runMtjSlonczewskiAsync,
    runMx3CodegenAsync,
    runOrbitalTorqueAsync,
    runSingleDomainStabilityAsync,
    runSkyrmionThieleAsync,
    runSotAsync,
    runSurfaceAnisotropyAsync,
    runThermalFluctuationsAsync,
    runUnitCellMagnetizationAsync,
    runZhangLiAsync,
    type FeaturedMaterialsExplorerCatalogSnapshot,
    type InteractiveTopologyResult,
    type MaterialsExplorerCatalogSnapshot,
    type Mx3GuidedRepairResult,
} from './lazyEngines.ts';

// 5. Skyrmion Variational Web Worker Client & Protocol Types
export {
    createSkyrmionWorkerClient,
    type CreateSkyrmionWorkerClientOptions,
    type SkyrmionClientStatus,
    type SkyrmionSolveOutcome,
    type SkyrmionWorkerClient,
    type WorkerPortLike,
} from './skyrmionWorkerClient.ts';

export type {
    SkyrmionWorkerErrorResponse,
    SkyrmionWorkerRequest,
    SkyrmionWorkerResponse,
    SkyrmionWorkerSolveRequest,
    SkyrmionWorkerSuccessResponse,
} from './skyrmionWorkerProtocol.ts';

// 6. Browser Runtime, Permalinks, A/B Snapshots & Exporters
export {
    createBrowserRuntime,
    localeSignal,
    mountBrowserRuntime,
    themeSignal,
    wideViewSignal,
    type DocumentLike,
    type ElementClassListLike,
    type HtmlElementLike,
    type MountBrowserRuntimeOptions,
    type MutationObserverFactory,
    type MutationObserverLike,
} from './runtime.ts';

export {
    PERMALINK_NULL_SENTINEL,
    PERMALINK_SCHEMA_VERSION,
    decodePermalinkQuery,
    encodePermalinkQuery,
    writePermalinkToHistory,
    type DecodedPermalinkResult,
    type HistoryLike,
    type LocationLike,
    type PermalinkMagnitudeSignState,
    type PermalinkPayload,
} from './permalink.ts';

export {
    AB_COMPARISON_INPUT_KEYS,
    AB_COMPARISON_OUTPUT_KEYS,
    SNAPSHOT_STORAGE_KEY,
    computeAbPairComparison,
    computeQuantityDelta,
    computeSnapshotComparison,
    createSnapshotManager,
    evaluateAbColumnStatics,
    type AbColumnParameters,
    type AbComparisonInputKey,
    type AbComparisonOutputKey,
    type AbPairComparisonResult,
    type CalculatorPinnedSnapshot,
    type QuantityDeltaDirection,
    type QuantityDeltaResult,
    type SnapshotComparisonReport,
    type SnapshotManager,
    type SnapshotSlotId,
    type StorageLike,
} from './snapshots.ts';

export {
    downloadBlobSafe,
    escapeLatexText,
    formatJsonExport,
    formatLatexExport,
    formatMarkdownExport,
    formatMx3ExportAsync,
    sanitizeDownloadFilename,
    serializePublicationSvg,
    type CalculatorExportBundleInput,
    type DownloadAnchorLike,
    type DownloadDomAdapters,
    type ExportMx3ScriptOptions,
    type ExportMx3ScriptResult,
    type ExportParameterRow,
} from './exporters.ts';

// 7. Zero-Library Pure-TS 1D SVG Plot Engine & HiDPI Canvas 2D Spin/L-TEM Painters
export {
    CSS_VAR_SVG_PALETTE,
    PUBLICATION_DARK_SVG_PALETTE,
    PUBLICATION_LIGHT_SVG_PALETTE,
    buildCallenCallenPlot,
    buildDomainWallPlot,
    buildKittelFmrPlot,
    buildSkyrmionEnergyPlot,
    buildSkyrmionRadialProfilePlot,
    buildStonerWohlfarthAstroidPlot,
    buildStonerWohlfarthPlot,
    computeAxisMinorTickPositions,
    computePlotAnnotationPlacements,
    escapeXml,
    renderSvgPlotToString,
    resolveSeriesColor,
    wrapSvgHeaderText,
    type CallenCallenPlotInput,
    type DomainWallPlotInput,
    type KittelFmrPlotInput,
    type RenderSvgStringOptions,
    type ResolvedSvgPalette,
    type SkyrmionEnergyPlotInput,
    type SkyrmionEnergyPlotUnit,
    type SkyrmionRadialProfilePlotInput,
    type StonerWohlfarthPlotInput,
    type SvgAnnotationLayout,
    type SvgAxisTick,
    type SvgDashStyle,
    type SvgGridline,
    type SvgPlacedLabel,
    type SvgPlotBox,
    type SvgPlotDocument,
    type SvgPlotMarker,
    type SvgPlotSeries,
    type SvgPoint2D,
    type SvgReferenceLine,
    type SvgStrokeToken,
} from './chartsSvg.ts';

export {
    MAX_CANVAS_LTEM_TILT_DEG,
    THESIS_BURD_STOPS,
    computeFresnelLtemRgbaBuffer,
    computeHslColorWheelRgbaBuffer,
    computeHslColorWheelSectors,
    computeQuiverArrows,
    computeSpinTextureRgbaBuffer,
    mzToBurdRgb,
    paintFresnelLtemCanvas,
    paintSpinTextureCanvas,
    spinToRgb,
    type Canvas2DContextLike,
    type CanvasBlitMode,
    type CanvasElementLike,
    type FresnelLtemBufferOptions,
    type FresnelLtemRgbaResult,
    type HslColorWheelSector,
    type ImageDataLike,
    type OffscreenBlitContext2DLike,
    type OffscreenBlitSurfaceLike,
    type PaintCanvasMetrics,
    type PaintCanvasOptions,
    type QuiverArrowSegment,
    type RgbTuple,
    type RgbaImageBuffer,
    type SpinColormapMode,
} from './canvas2d.ts';

export type {
    FailedOvfParse,
    HelicityClassId,
    OvfExportFormat,
    OvfHeaderMetadata,
    OvfMagnetizationStatistics,
    OvfSliceMode,
    OvfSourceRepresentation,
    OvfTopologyDiagnostics,
    ParseOvfOptions,
    ParseOvfResult,
    ParsedOvfFrame,
} from './ovfPost.ts';

// 8. Two-Tier Reactive `@preact/signals-core` Headless Store
export {
    DEFAULT_CALCULATOR_FIELDS_SI,
    DEFAULT_SVG_PLOT_BUILDERS,
    computeDeterministicSignature,
    createCalculatorStore,
    createCalculatorStoreCore,
    createStaleResultGuard,
    type ActiveDmiSymmetry,
    type CalculatorStore,
    type CommittedTier2Plots,
    type CreateCalculatorStoreOptions,
    type DemagOverrideMode,
    type PromotionReadinessTarget,
    type SolverPromotionReadiness,
    type StoreSvgPlotBuilders,
} from './store.ts';

// 9. Reserved Architecture-Only HPC Throughput & GPU Working-Set Extension Contract (Zero UI Surface)
export {
    computeMuMax3DemagFftPadding,
    getRegisteredHpcEstimatorProvider,
    registerHpcEstimatorProvider,
    type HpcActivePhysicsWorkload,
    type HpcBackendVendor,
    type HpcCacheResidenceRegime,
    type HpcDemagPaddingDescriptor,
    type HpcEstimationResult,
    type HpcFftPrimeRadixTier,
    type HpcGpuArchitectureProfile,
    type HpcPerformanceEstimatorProvider,
    type HpcScaleCeilingAdvisory,
    type HpcScaleCeilingCode,
    type HpcSolverStepperId,
    type HpcThroughputQuantileEstimate,
    type HpcWorkingSetTierBreakdown,
} from './hpcExtension.ts';
