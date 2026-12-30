/**
 * Two-Tier Reactive Headless Calculator Store (`src/utils/calculator/store.ts`).
 *
 * Wraps `createCalculatorStoreCore` (`./storeCore.ts`) with the synchronous Stage 3A
 * 1D SVG plot builders (`./chartsSvg.ts`) so `createCalculatorStore()` preserves 100%
 * synchronous backward compatibility across `v1..v5`, `calc-typo`, and unit tests.
 */

import {
    buildCallenCallenPlot,
    buildDomainWallPlot,
    buildKittelFmrPlot,
    buildSkyrmionEnergyPlot,
    buildSkyrmionRadialProfilePlot,
    buildStonerWohlfarthPlot,
} from './chartsSvg.ts';
import {
    DEFAULT_CALCULATOR_FIELDS_SI,
    computeDeterministicSignature,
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
} from './storeCore.ts';

export const DEFAULT_SVG_PLOT_BUILDERS: StoreSvgPlotBuilders = Object.freeze({
    buildDomainWallPlot,
    buildKittelFmrPlot,
    buildStonerWohlfarthPlot,
    buildCallenCallenPlot,
    buildSkyrmionEnergyPlot,
    buildSkyrmionRadialProfilePlot,
});

export function createCalculatorStore(options?: CreateCalculatorStoreOptions): CalculatorStore {
    return createCalculatorStoreCore({
        ...options,
        plotBuilders: options?.plotBuilders ?? DEFAULT_SVG_PLOT_BUILDERS,
    });
}

export {
    DEFAULT_CALCULATOR_FIELDS_SI,
    computeDeterministicSignature,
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
};
