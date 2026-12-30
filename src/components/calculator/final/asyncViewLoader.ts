/**
 * Race-Safe, Deduplicated & Retryable Lazy Chunk Registry for `/dev-tools/calc-final`
 * (`src/components/calculator/final/asyncViewLoader.ts`).
 *
 * Eliminates the Stage 4-R1 mid-load tab-switch deadlock permanently:
 * 1. Readiness is tracked per view key (`getResolved(key)`), never via a shared mutable
 *    `tabLoading` boolean that could stay stuck `true` when switching from an in-flight
 *    tab back to an already-loaded tab.
 * 2. Every completed `import()` commits into `resolved` regardless of whether the user
 *    navigated away mid-flight, making subsequent returns instantaneous (`0 ms`).
 * 3. Concurrent requests for the same view share a single deduplicated in-flight `Promise`.
 * 4. Transient network/chunk errors evict the failed in-flight entry, record a per-view
 *    error message, and recover cleanly on `retry(key)` without a page refresh.
 * 5. `warm(key)` pre-warms a chunk on `pointerenter`/`focus` intent without polluting UI
 *    error state or eagerly downloading chunks on initial page load.
 */

import type { ComponentType } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { CoreAdvancedDrawersProps } from './CoreAdvancedDrawers.tsx';
import type { FinalMaterialsModalProps } from './FinalMaterialsModal.tsx';
import type { LabDynamicsSpintronicsProps } from './LabDynamicsSpintronics.tsx';
import type { LabExportsCompareProps } from './LabExportsCompare.tsx';
import type { LabMx3ThermalProps } from './LabMx3Thermal.tsx';
import type { LabParamConvertersProps } from './LabParamConverters.tsx';
import type { LabPlotsSolversProps } from './LabPlotsSolvers.tsx';
import type { DerivedEquationCardProps } from './MathSemantics.tsx';
import type { SubLabOvfPostProps } from './SubLabOvfPost.tsx';
import type { SubLabTopology2DProps } from './SubLabTopology2D.tsx';

export type AsyncChunkLoaderMap<TMap extends Record<string, unknown>> = {
    readonly [K in keyof TMap]: () => Promise<TMap[K]>;
};

export interface AsyncChunkRegistry<TMap extends Record<string, unknown>> {
    getVersion(): number;
    getResolved<K extends keyof TMap>(key: K): TMap[K] | undefined;
    getError<K extends keyof TMap>(key: K): string | null;
    isLoading<K extends keyof TMap>(key: K): boolean;
    load<K extends keyof TMap>(key: K): Promise<TMap[K]>;
    retry<K extends keyof TMap>(key: K): Promise<TMap[K]>;
    warm<K extends keyof TMap>(key: K): void;
    subscribe(listener: () => void): () => void;
}

export function createAsyncChunkRegistry<TMap extends Record<string, unknown>>(
    loaders: AsyncChunkLoaderMap<TMap>,
): AsyncChunkRegistry<TMap> {
    const resolved = new Map<keyof TMap, unknown>();
    const inFlight = new Map<keyof TMap, Promise<unknown>>();
    const inFlightIsDemand = new Map<keyof TMap, boolean>();
    const errors = new Map<keyof TMap, string>();
    const listeners = new Set<() => void>();
    let version = 0;

    const notify = (): void => {
        version += 1;
        for (const fn of Array.from(listeners)) {
            fn();
        }
    };

    const startLoad = <K extends keyof TMap>(key: K, isDemand: boolean): Promise<TMap[K]> => {
        if (resolved.has(key)) {
            return Promise.resolve(resolved.get(key) as TMap[K]);
        }

        if (isDemand && errors.has(key)) {
            errors.delete(key);
            notify();
        }

        const existing = inFlight.get(key);
        if (existing !== undefined) {
            if (isDemand && !inFlightIsDemand.get(key)) {
                inFlightIsDemand.set(key, true);
            }
            return existing as Promise<TMap[K]>;
        }

        inFlightIsDemand.set(key, isDemand);
        let promise: Promise<TMap[K]>;
        try {
            promise = Promise.resolve(loaders[key]());
        } catch (syncErr: unknown) {
            promise = Promise.reject(syncErr);
        }

        const tracked = promise.then(
            (mod) => {
                inFlight.delete(key);
                inFlightIsDemand.delete(key);
                errors.delete(key);
                resolved.set(key, mod);
                notify();
                return mod;
            },
            (err: unknown) => {
                const shouldRecordError = inFlightIsDemand.get(key) === true;
                inFlight.delete(key);
                inFlightIsDemand.delete(key);
                if (shouldRecordError) {
                    const msg = err instanceof Error ? err.message : String(err);
                    errors.set(key, msg || 'Chunk load failed');
                }
                notify();
                throw err;
            },
        );

        inFlight.set(key, tracked);
        if (isDemand) {
            notify();
        }
        return tracked;
    };

    return {
        getVersion(): number {
            return version;
        },

        getResolved<K extends keyof TMap>(key: K): TMap[K] | undefined {
            return resolved.get(key) as TMap[K] | undefined;
        },

        getError<K extends keyof TMap>(key: K): string | null {
            return errors.get(key) ?? null;
        },

        isLoading<K extends keyof TMap>(key: K): boolean {
            return !resolved.has(key) && inFlight.has(key);
        },

        load<K extends keyof TMap>(key: K): Promise<TMap[K]> {
            return startLoad(key, true);
        },

        retry<K extends keyof TMap>(key: K): Promise<TMap[K]> {
            errors.delete(key);
            return startLoad(key, true);
        },

        warm<K extends keyof TMap>(key: K): void {
            if (resolved.has(key) || inFlight.has(key)) {
                return;
            }
            void startLoad(key, false).catch(() => {
                // Silent background warm: active `load(key)` will retry cleanly on demand.
            });
        },

        subscribe(listener: () => void): () => void {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
    };
}

export interface FinalAsyncViewMap {
    readonly [key: string]: unknown;
    readonly 'param-converters': ComponentType<LabParamConvertersProps>;
    readonly 'plots-solvers': ComponentType<LabPlotsSolversProps>;
    readonly 'dynamics-spintronics': ComponentType<LabDynamicsSpintronicsProps>;
    readonly 'mx3-thermal': ComponentType<LabMx3ThermalProps>;
    readonly 'exports-compare': ComponentType<LabExportsCompareProps>;
    readonly 'topology-2d': ComponentType<SubLabTopology2DProps>;
    readonly 'ovf-post': ComponentType<SubLabOvfPostProps>;
    readonly 'materials-modal': ComponentType<FinalMaterialsModalProps>;
    readonly 'core-advanced-drawers': ComponentType<CoreAdvancedDrawersProps>;
    readonly 'info-popover': ComponentType<DerivedEquationCardProps>;
}

export type FinalAsyncViewKey = keyof FinalAsyncViewMap & string;

export const finalAsyncViews = createAsyncChunkRegistry<FinalAsyncViewMap>({
    'param-converters': () =>
        import('./LabParamConverters.tsx').then((m) => m.LabParamConverters),
    'plots-solvers': () => import('./LabPlotsSolvers.tsx').then((m) => m.LabPlotsSolvers),
    'dynamics-spintronics': () =>
        import('./LabDynamicsSpintronics.tsx').then((m) => m.LabDynamicsSpintronics),
    'mx3-thermal': () => import('./LabMx3Thermal.tsx').then((m) => m.LabMx3Thermal),
    'exports-compare': () =>
        import('./LabExportsCompare.tsx').then((m) => m.LabExportsCompare),
    'topology-2d': () => import('./SubLabTopology2D.tsx').then((m) => m.SubLabTopology2D),
    'ovf-post': () => import('./SubLabOvfPost.tsx').then((m) => m.SubLabOvfPost),
    'materials-modal': () =>
        import('./FinalMaterialsModal.tsx').then((m) => m.FinalMaterialsModal),
    'core-advanced-drawers': () =>
        import('./CoreAdvancedDrawers.tsx').then((m) => m.CoreAdvancedDrawers),
    'info-popover': () => import('./MathSemantics.tsx').then((m) => m.DerivedEquationCard),
});

/**
 * Tear-free Preact subscription hook for `finalAsyncViews`.
 * Re-reads `finalAsyncViews.getVersion()` immediately when `useEffect` mounts so a chunk
 * pre-warmed on `pointerenter`/`focus` that resolves during the render-to-`useEffect` gap
 * never misses its completion re-render (verified on Firefox & WebKit).
 */
export function useFinalAsyncViewsVersion(): number {
    const [ver, setVer] = useState(() => finalAsyncViews.getVersion());
    useEffect(() => {
        setVer(finalAsyncViews.getVersion());
        return finalAsyncViews.subscribe(() => {
            setVer(finalAsyncViews.getVersion());
        });
    }, []);
    return ver;
}
