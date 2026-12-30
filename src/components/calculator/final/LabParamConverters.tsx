/**
 * Specialized Lab 1: Parameter Converters & Multiscale Lattice Mapping
 * (`src/components/calculator/final/LabParamConverters.tsx`).
 *
 * Placed FIRST among Specialized Labs so experimentalists (SQUID/VSM magnetometry)
 * and first-principles researchers (DFT / atomistic spin Hamiltonians & CIF crystal
 * cells) can convert raw data into SI continuum inputs `{M_s, A_ex, K_u1, D}` before
 * running 1D/2D solvers or exporting `.mx3` scripts.
 * Zero `U+2014` em-dashes.
 */

import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { biCopy } from '../../../utils/calculator/bi.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import { LabSubTabStrip, type LabSubTabItem } from './FinalPrimitives.tsx';
import { SubLabMultiscale } from './SubLabMultiscale.tsx';
import { SubLabSquidConverter } from './SubLabSquidConverter.tsx';
import type {
    FinalDisclosureMode,
    ParamConverterFocusRequest,
    ParamConvertersSubTabId,
} from './finalTypes.ts';

export interface LabParamConvertersProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly activeSubTab?: ParamConvertersSubTabId;
    readonly onSelectSubTab?: (subTab: ParamConvertersSubTabId) => void;
    readonly onReturnToCore?: () => void;
    readonly focusRequest?: ParamConverterFocusRequest | null;
    readonly onRequestFocusTarget?: (req: ParamConverterFocusRequest) => void;
}

const PARAM_CONVERTER_SUBTABS: ReadonlyArray<LabSubTabItem<ParamConvertersSubTabId>> =
    Object.freeze([
        {
            id: 'squid-converter',
            indexLabel: '01',
            label: biCopy(
                'SQUID / VSM Magnetometry Converter',
                'SQUID / VSM 实验磁矩换算',
            ),
            subtitle: biCopy(
                '118-element IUPAC formula & experimental moment to SI magnetization',
                '118 元素化学式解析与实验磁矩至 SI 饱和磁化强度精确换算',
            ),
        },
        {
            id: 'multiscale',
            indexLabel: '02',
            label: biCopy(
                'DFT & Crystal Lattice Mapping',
                '第一性原理与晶格参数映射',
            ),
            subtitle: biCopy(
                'Heisenberg J, DMI d & site moment to continuum parameters',
                '晶格交换常数、DMI 矢量与格点磁矩至连续微磁参数映射',
            ),
        },
    ]);

export function LabParamConverters(props: LabParamConvertersProps): JSX.Element {
    const { store, disclosureMode, onReturnToCore, focusRequest, onRequestFocusTarget } = props;

    const [internalSubTab, setInternalSubTab] = useState<ParamConvertersSubTabId>(
        props.activeSubTab ?? 'squid-converter',
    );
    useEffect(() => {
        if (props.activeSubTab) {
            setInternalSubTab(props.activeSubTab);
        }
    }, [props.activeSubTab]);
    const currentSubTab: ParamConvertersSubTabId = props.activeSubTab ?? internalSubTab;

    const handleSelectSubTab = (next: ParamConvertersSubTabId): void => {
        setInternalSubTab(next);
        props.onSelectSubTab?.(next);
    };

    const handleCrossLinkToLatticeMs = (): void => {
        handleSelectSubTab('multiscale');
        onRequestFocusTarget?.({
            target: 'lattice-ms',
            seq: (focusRequest?.seq ?? 0) + 1,
        });
    };

    const handleCrossLinkToSquidMs = (): void => {
        handleSelectSubTab('squid-converter');
        onRequestFocusTarget?.({
            target: 'squid-ms',
            seq: (focusRequest?.seq ?? 0) + 1,
        });
    };

    return (
        <div
            id="cf-panel-param-converters"
            role="tabpanel"
            aria-labelledby="cf-tab-param-converters"
            class="space-y-3.5 min-w-0"
        >
            <LabSubTabStrip
                ariaLabel="Parameter Converters and Lattice Mapping Sub-Modules"
                items={PARAM_CONVERTER_SUBTABS}
                activeId={currentSubTab}
                onSelect={handleSelectSubTab}
            />

            {currentSubTab === 'squid-converter' ? (
                <SubLabSquidConverter
                    store={store}
                    disclosureMode={disclosureMode}
                    onReturnToCore={onReturnToCore}
                    onSwitchToLatticeMs={handleCrossLinkToLatticeMs}
                    focusRequest={focusRequest}
                />
            ) : (
                <SubLabMultiscale
                    store={store}
                    disclosureMode={disclosureMode}
                    onReturnToCore={onReturnToCore}
                    onSwitchToSquidMs={handleCrossLinkToSquidMs}
                    focusRequest={focusRequest}
                />
            )}
        </div>
    );
}
