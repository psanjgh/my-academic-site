/**
 * Specialized Lab 4: MuMax3 (`.mx3`) Script Audit, Browser-Local OVF Converter &
 * Stochastic Thermal Effects (`src/components/calculator/final/LabMx3Thermal.tsx`).
 *
 * Pairs static `.mx3` discretization / thermal / spin-torque register diagnostics
 * and one-click 7-smooth mesh repair with lazy-loaded OVF 1.0/2.0 format conversion &
 * 2D dual-colormap slice inspection, plus Brownian thermal fluctuations and interface
 * thickness scaling.
 * Zero `U+2014` em-dashes.
 */

import type { JSX } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Bi, biCopy } from '../../../utils/calculator/bi.ts';
import type { CalculatorStore } from '../../../utils/calculator/storeCore.ts';
import type { CalculatorFieldKey } from '../../../utils/calculator/types.ts';
import {
    BTN_SMALL_PRIMARY,
    LabSubTabStrip,
    type LabSubTabItem,
} from './FinalPrimitives.tsx';
import { SubLabMx3Audit } from './SubLabMx3Audit.tsx';
import type { ImportedOvfPayload } from './SubLabOvfPost.tsx';
import { SubLabThermal } from './SubLabThermal.tsx';
import { finalAsyncViews, useFinalAsyncViewsVersion } from './asyncViewLoader.ts';
import type {
    FinalDisclosureMode,
    Mx3ImportedState,
    Mx3ThermalSubTabId,
} from './finalTypes.ts';

export interface LabMx3ThermalProps {
    readonly store: CalculatorStore;
    readonly disclosureMode: FinalDisclosureMode;
    readonly importedMx3State: Mx3ImportedState | null;
    readonly importedOvf?: ImportedOvfPayload | null;
    readonly activeSubTab?: Mx3ThermalSubTabId;
    readonly onSelectSubTab?: (subTab: Mx3ThermalSubTabId) => void;
    readonly onJumpToField?: (fieldKey: CalculatorFieldKey) => void;
    readonly onNavigateExports?: () => void;
}

export function LabMx3Thermal(props: LabMx3ThermalProps): JSX.Element {
    const {
        store,
        disclosureMode,
        importedMx3State,
        importedOvf,
        onJumpToField,
        onNavigateExports,
    } = props;

    const [internalSubTab, setInternalSubTab] = useState<Mx3ThermalSubTabId>(
        props.activeSubTab ?? 'mx3-audit',
    );
    useEffect(() => {
        if (props.activeSubTab) {
            setInternalSubTab(props.activeSubTab);
        }
    }, [props.activeSubTab]);
    const currentSubTab: Mx3ThermalSubTabId = props.activeSubTab ?? internalSubTab;

    useFinalAsyncViewsVersion();

    const handleSelectSubTab = (next: Mx3ThermalSubTabId): void => {
        if (next === 'ovf-post') {
            void finalAsyncViews.load('ovf-post').catch(() => {});
        }
        setInternalSubTab(next);
        props.onSelectSubTab?.(next);
    };

    useEffect(() => {
        if (currentSubTab !== 'ovf-post') return;
        if (
            !finalAsyncViews.getResolved('ovf-post') &&
            !finalAsyncViews.isLoading('ovf-post') &&
            finalAsyncViews.getError('ovf-post') === null
        ) {
            void finalAsyncViews.load('ovf-post').catch(() => {});
        }
    }, [currentSubTab]);

    const subTabItems = useMemo<ReadonlyArray<LabSubTabItem<Mx3ThermalSubTabId>>>(
        () => [
            {
                id: 'mx3-audit',
                indexLabel: '01',
                label: biCopy('MuMax3 (.mx3) Static Audit', 'MuMax3 (.mx3) 静态审计与修复'),
                subtitle: biCopy(
                    '19-code discretization, thermal & spin-torque register diagnostics',
                    '19 类网格离散、有限温度求解器与自旋力矩寄存器诊断及原地修复',
                ),
            },
            {
                id: 'ovf-post',
                indexLabel: '02',
                label: biCopy(
                    'OVF Converter & Slice Inspector',
                    'OVF 格式转换与二维切片检视',
                ),
                subtitle: biCopy(
                    'Zero-upload OVF2/OVF1/Text/VTK converter, topological charge & 2D slice',
                    '纯浏览器端 OVF2/OVF1/Text/VTK 转换、拓扑荷统计与双色图切片检视',
                ),
                onWarm: () => finalAsyncViews.warm('ovf-post'),
            },
            {
                id: 'thermal',
                indexLabel: '03',
                label: biCopy(
                    'Thermal Noise & Interface Scaling',
                    '随机热涨落与界面厚度标度',
                ),
                subtitle: biCopy(
                    'Brown Langevin RMS field, Callen-Callen & interface thickness scaling',
                    '单网格 Brown 随机热场、温度幂律标度与界面各向异性/DMI 厚度换算',
                ),
            },
        ],
        [],
    );

    const OvfPostSubMod = finalAsyncViews.getResolved('ovf-post');
    const ovfLoadErr = finalAsyncViews.getError('ovf-post');

    return (
        <div
            id="cf-panel-mx3-thermal"
            role="tabpanel"
            aria-labelledby="cf-tab-mx3-thermal"
            class="space-y-3.5 min-w-0"
        >
            <LabSubTabStrip
                ariaLabel="MuMax3 Static Audit, OVF Post-Processing, and Thermal Sub-Modules"
                items={subTabItems}
                activeId={currentSubTab}
                onSelect={handleSelectSubTab}
            />

            {currentSubTab === 'mx3-audit' ? (
                <SubLabMx3Audit
                    store={store}
                    disclosureMode={disclosureMode}
                    importedMx3State={importedMx3State}
                    onJumpToField={onJumpToField}
                    onNavigateExports={onNavigateExports}
                />
            ) : currentSubTab === 'ovf-post' ? (
                OvfPostSubMod ? (
                    <OvfPostSubMod
                        store={store}
                        disclosureMode={disclosureMode}
                        importedOvf={importedOvf}
                    />
                ) : ovfLoadErr !== null ? (
                    <div
                        role="status"
                        data-sublab-load-error="ovf-post"
                        class="border-2 border-foreground rounded bg-background p-4 flex items-center justify-between gap-2 flex-wrap text-xs"
                    >
                        <span class="text-foreground font-medium">
                            <Bi
                                en="Failed to load OVF Converter & 2D Slice Inspector module."
                                zh="加载 OVF 格式转换与二维切片检视模块失败。"
                            />
                        </span>
                        <button
                            type="button"
                            onClick={() => {
                                void finalAsyncViews.retry('ovf-post').catch(() => {});
                            }}
                            class={BTN_SMALL_PRIMARY}
                        >
                            <Bi en="Retry Load" zh="重试加载" />
                        </button>
                    </div>
                ) : (
                    <div
                        role="status"
                        aria-busy="true"
                        class="border border-border rounded bg-background p-6 text-center text-xs text-text-muted cf-skeleton-pulse"
                    >
                        <Bi
                            en="Loading browser-local OVF converter & 2D slice inspector..."
                            zh="正在按需加载浏览器端 OVF 格式转换与二维切片检视模块..."
                        />
                    </div>
                )
            ) : (
                <SubLabThermal store={store} disclosureMode={disclosureMode} />
            )}
        </div>
    );
}
