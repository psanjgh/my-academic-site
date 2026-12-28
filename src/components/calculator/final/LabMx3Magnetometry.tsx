/**
 * Backward-Compatible Thin SSR Wrapper (`src/components/calculator/final/LabMx3Magnetometry.tsx`).
 *
 * Delegates directly to `SubLabMx3Audit` and `SubLabSquidConverter` without duplicating logic;
 * active runtime routing in `CalcFinalApp` uses `LabParamConverters` and `LabMx3Thermal`.
 * Zero `U+2014` em-dashes.
 */

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import { biCopy } from '../../../utils/calculator/bi.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type { CalculatorFieldKey } from '../../../utils/calculator/types.ts';
import { LabSubTabStrip, type LabSubTabItem } from './FinalPrimitives.tsx';
import { SubLabMx3Audit } from './SubLabMx3Audit.tsx';
import { SubLabSquidConverter } from './SubLabSquidConverter.tsx';
import type {
    FinalDisclosureMode,
    Mx3ImportedState,
    Mx3SubTabId,
} from './finalTypes.ts';

export interface LabMx3MagnetometryProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly importedMx3State: Mx3ImportedState | null;
    readonly activeSubTab?: Mx3SubTabId;
    readonly onSelectSubTab?: (subTab: Mx3SubTabId) => void;
    readonly onReturnToCore?: () => void;
    readonly onJumpToField?: (fieldKey: CalculatorFieldKey) => void;
}

const LEGACY_MX3_SUBTABS: ReadonlyArray<LabSubTabItem<Mx3SubTabId>> = Object.freeze([
    {
        id: 'mx3-audit',
        indexLabel: '01',
        label: biCopy('MuMax3 (.mx3) Static Audit', 'MuMax3 (.mx3) 静态物理审计'),
    },
    {
        id: 'squid-converter',
        indexLabel: '02',
        label: biCopy('SQUID / VSM Magnetometry Converter', 'SQUID / VSM 实验磁矩换算'),
    },
]);

export function LabMx3Magnetometry(props: LabMx3MagnetometryProps): JSX.Element {
    const [internalSubTab, setInternalSubTab] = useState<Mx3SubTabId>(
        props.activeSubTab ?? 'mx3-audit',
    );
    const currentSubTab: Mx3SubTabId = props.activeSubTab ?? internalSubTab;

    return (
        <div class="space-y-3.5 min-w-0">
            <LabSubTabStrip
                ariaLabel="MuMax3 Audit and SQUID Magnetometry Sub-Modules"
                items={LEGACY_MX3_SUBTABS}
                activeId={currentSubTab}
                onSelect={(next) => {
                    setInternalSubTab(next);
                    props.onSelectSubTab?.(next);
                }}
            />
            {currentSubTab === 'mx3-audit' ? (
                <SubLabMx3Audit
                    store={props.store}
                    disclosureMode={props.disclosureMode}
                    importedMx3State={props.importedMx3State}
                    onJumpToField={props.onJumpToField}
                />
            ) : (
                <SubLabSquidConverter
                    store={props.store}
                    disclosureMode={props.disclosureMode}
                    onReturnToCore={props.onReturnToCore}
                />
            )}
        </div>
    );
}
