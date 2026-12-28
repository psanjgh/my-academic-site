/**
 * Backward-Compatible Thin SSR Wrapper (`src/components/calculator/final/LabThermalMultiscale.tsx`).
 *
 * Delegates directly to `SubLabThermal` and `SubLabMultiscale` without duplicating logic;
 * active runtime routing in `CalcFinalApp` uses `LabParamConverters` and `LabMx3Thermal`.
 * Zero `U+2014` em-dashes.
 */

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { biCopy } from '../../../utils/calculator/bi.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import { LabSubTabStrip, type LabSubTabItem } from './FinalPrimitives.tsx';
import { SubLabMultiscale } from './SubLabMultiscale.tsx';
import { SubLabThermal } from './SubLabThermal.tsx';
import type { FinalDisclosureMode, ThermalSubTabId } from './finalTypes.ts';

export interface LabThermalMultiscaleProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly activeSubTab?: ThermalSubTabId;
    readonly onSelectSubTab?: (subTab: ThermalSubTabId) => void;
}

const LEGACY_THERMAL_SUBTABS: ReadonlyArray<LabSubTabItem<ThermalSubTabId>> = Object.freeze([
    {
        id: 'thermal',
        indexLabel: '01',
        label: biCopy('Thermal Noise & Scaling', '随机热涨落与温度标度'),
    },
    {
        id: 'multiscale',
        indexLabel: '02',
        label: biCopy('DFT & Crystal Lattice Mapping', '第一性原理与晶格参数映射'),
    },
]);

export function LabThermalMultiscale(props: LabThermalMultiscaleProps): JSX.Element {
    const [internalSubTab, setInternalSubTab] = useState<ThermalSubTabId>(
        props.activeSubTab ?? 'thermal',
    );
    const currentSubTab: ThermalSubTabId = props.activeSubTab ?? internalSubTab;

    return (
        <div class="space-y-3.5 min-w-0">
            <LabSubTabStrip
                ariaLabel="Thermal and Multiscale Sub-Modules"
                items={LEGACY_THERMAL_SUBTABS}
                activeId={currentSubTab}
                onSelect={(next) => {
                    setInternalSubTab(next);
                    props.onSelectSubTab?.(next);
                }}
            />
            {currentSubTab === 'thermal' ? (
                <SubLabThermal store={props.store} disclosureMode={props.disclosureMode} />
            ) : (
                <SubLabMultiscale store={props.store} disclosureMode={props.disclosureMode} />
            )}
        </div>
    );
}
