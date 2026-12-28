/**
 * Specialized Lab 4: MuMax3 (`.mx3`) Script Audit & Stochastic Thermal Effects
 * (`src/components/calculator/final/LabMx3Thermal.tsx`).
 *
 * Pairs static `.mx3` discretization / thermal / spin-torque register diagnostics
 * and one-click 7-smooth mesh repair directly with Brownian thermal fluctuations,
 * Langevin `FixDt` + `SetSolver(2)` validation, Callen-Callen power-law scaling,
 * and surface/defect pinning modulation.
 * Zero `U+2014` em-dashes.
 */

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { biCopy } from '../../../utils/calculator/bi.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type { CalculatorFieldKey } from '../../../utils/calculator/types.ts';
import { LabSubTabStrip, type LabSubTabItem } from './FinalPrimitives.tsx';
import { SubLabMx3Audit } from './SubLabMx3Audit.tsx';
import { SubLabThermal } from './SubLabThermal.tsx';
import type {
    FinalDisclosureMode,
    Mx3ImportedState,
    Mx3ThermalSubTabId,
} from './finalTypes.ts';

export interface LabMx3ThermalProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly importedMx3State: Mx3ImportedState | null;
    readonly activeSubTab?: Mx3ThermalSubTabId;
    readonly onSelectSubTab?: (subTab: Mx3ThermalSubTabId) => void;
    readonly onJumpToField?: (fieldKey: CalculatorFieldKey) => void;
}

const MX3_THERMAL_SUBTABS: ReadonlyArray<LabSubTabItem<Mx3ThermalSubTabId>> = Object.freeze([
    {
        id: 'mx3-audit',
        indexLabel: '01',
        label: biCopy('MuMax3 (.mx3) Static Audit', 'MuMax3 (.mx3) 静态物理审计'),
        subtitle: biCopy(
            '19-code discretization, thermal & spin-torque register diagnostics',
            '19 类网格离散、随机热涨落与自旋力矩寄存器静态诊断与一键修复',
        ),
    },
    {
        id: 'thermal',
        indexLabel: '02',
        label: biCopy('Thermal Noise & Scaling', '随机热涨落与温度标度'),
        subtitle: biCopy(
            'Brown Langevin cell RMS field, thermal barrier & Callen-Callen scaling',
            '单网格 Brown 随机热场、热稳定因子与温度幂律标度',
        ),
    },
]);

export function LabMx3Thermal(props: LabMx3ThermalProps): JSX.Element {
    const { store, disclosureMode, importedMx3State, onJumpToField } = props;

    const [internalSubTab, setInternalSubTab] = useState<Mx3ThermalSubTabId>(
        props.activeSubTab ?? 'mx3-audit',
    );
    const currentSubTab: Mx3ThermalSubTabId = props.activeSubTab ?? internalSubTab;

    const handleSelectSubTab = (next: Mx3ThermalSubTabId): void => {
        setInternalSubTab(next);
        props.onSelectSubTab?.(next);
    };

    return (
        <div
            id="cf-panel-mx3-thermal"
            role="tabpanel"
            aria-labelledby="cf-tab-mx3-thermal"
            class="space-y-3.5 min-w-0"
        >
            <LabSubTabStrip
                ariaLabel="MuMax3 Static Audit and Thermal Effects Sub-Modules"
                items={MX3_THERMAL_SUBTABS}
                activeId={currentSubTab}
                onSelect={handleSelectSubTab}
            />

            {currentSubTab === 'mx3-audit' ? (
                <SubLabMx3Audit
                    store={store}
                    disclosureMode={disclosureMode}
                    importedMx3State={importedMx3State}
                    onJumpToField={onJumpToField}
                />
            ) : (
                <SubLabThermal store={store} disclosureMode={disclosureMode} />
            )}
        </div>
    );
}
