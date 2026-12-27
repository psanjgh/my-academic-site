import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import {
    Bi,
    UnitLabel,
    biCopy,
    convertFromSi,
    formatDisplayNumber,
    localeSignal,
    pickBilingual,
    type BilingualCopy,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import type {
    ChiralRegime,
    EasyAxisRegime,
    QuantityResult,
} from '../../../utils/micromag/types.ts';
import {
    ConsoleBadge,
    type BadgeTone,
    type ConsoleBankId,
    type ConsoleDisclosureMode,
} from './consoleShared.tsx';

export interface BankTabDescriptor {
    readonly id: ConsoleBankId;
    readonly index: number;
    readonly code: string;
    readonly group: 'core' | 'labs';
    readonly label: BilingualCopy;
}

export const CONSOLE_BANKS: readonly BankTabDescriptor[] = Object.freeze([
    {
        id: 'statics',
        index: 1,
        code: 'B1',
        group: 'core',
        label: biCopy('Core & Mesh', '静磁与网格'),
    },
    {
        id: 'secondary',
        index: 2,
        code: 'B2',
        group: 'labs',
        label: biCopy('Dynamics', '动力学/自旋'),
    },
    {
        id: 'visuals',
        index: 3,
        code: 'B3',
        group: 'labs',
        label: biCopy('Plots & Sk', '图表/斯格明子'),
    },
    {
        id: 'mx3-squid',
        index: 4,
        code: 'B4',
        group: 'labs',
        label: biCopy('.mx3 & SQUID', '.mx3/磁强计'),
    },
    {
        id: 'materials-exports',
        index: 5,
        code: 'B5',
        group: 'labs',
        label: biCopy('Presets & Out', '材料库/导出'),
    },
]);

export interface ConsoleCommandHeaderProps {
    readonly store: CalculatorStore;
    readonly activeBank: ConsoleBankId;
    readonly disclosureMode: ConsoleDisclosureMode;
    readonly materialsModalOpen: boolean;
    readonly cmdHelpOpen: boolean;
    readonly cmdFeedback: BilingualCopy | null;
    readonly onOpenMaterialsModal: () => void;
    readonly onToggleCmdHelp: () => void;
    readonly onSetCmdFeedback: (msg: BilingualCopy | null) => void;
    readonly onSetDisclosureMode: (mode: ConsoleDisclosureMode) => void;
    readonly onSelectBank: (bank: ConsoleBankId, fromUserInteraction: boolean) => void;
    readonly onPrefetchBank?: (bank: ConsoleBankId) => void;
    readonly onExecuteCommand: (rawCmd: string) => BilingualCopy;
}

function gradeTone(grade: string | undefined): BadgeTone {
    if (grade === 'pass') return 'ok';
    if (grade === 'warn' || grade === 'refinement-advisory') return 'warn';
    if (grade === 'fail' || grade === 'undersampled' || grade === 'invalid') return 'fail';
    return 'muted';
}

interface TelemetryKpiCellProps {
    readonly label: BilingualCopy;
    readonly quantity: QuantityResult | null | undefined;
    readonly siUnit: string;
    readonly engUnit?: string;
    readonly isEng: boolean;
}

function formatCompactHeaderRegime(
    easyAxis: EasyAxisRegime,
    chiral: ChiralRegime,
): BilingualCopy {
    const axisEn =
        easyAxis === 'perpendicular'
            ? 'PMA'
            : easyAxis === 'in-plane'
              ? 'In-Plane'
              : easyAxis === 'compensated'
                ? 'Compensated'
                : 'Invalid';
    const axisZh =
        easyAxis === 'perpendicular'
            ? '垂直 PMA'
            : easyAxis === 'in-plane'
              ? '面内易轴'
              : easyAxis === 'compensated'
                ? '退磁补偿'
                : '无效';

    if (chiral === 'spontaneous-chiral-stripe') {
        return biCopy(`${axisEn} / Stripe`, `${axisZh} / 条纹螺旋`);
    }
    if (chiral === 'metastable-chiral-pma') {
        return biCopy(`${axisEn} / Metastable`, `${axisZh} / 亚稳手性`);
    }
    if (chiral === 'achiral-pma') {
        return biCopy(`${axisEn} / Achiral`, `${axisZh} / 无手性`);
    }
    return biCopy(axisEn, axisZh);
}

function TelemetryKpiCell(props: TelemetryKpiCellProps): JSX.Element {
    const { label, quantity, siUnit, engUnit, isEng } = props;
    const activeUnit = isEng && engUnit !== undefined ? engUnit : siUnit;

    if (!quantity || quantity.status !== 'ok' || quantity.value === null) {
        return (
            <div class="px-2 py-1.5 min-w-0 bg-background">
                <div class="text-[11px] text-text-muted leading-tight break-words">
                    <Bi text={label} />
                </div>
                <div class="mt-0.5 font-mono text-xs font-semibold tabular-nums text-text-muted">
                    --
                </div>
            </div>
        );
    }

    const scaled =
        activeUnit && activeUnit !== siUnit
            ? (convertFromSi(quantity.value, activeUnit) ?? quantity.value)
            : quantity.value;
    const numStr = formatDisplayNumber(Number(scaled.toPrecision(4)));

    return (
        <div class="px-2 py-1.5 min-w-0 bg-background">
            <div class="text-[11px] text-text-muted leading-tight break-words">
                <Bi text={label} />
            </div>
            <div class="mt-0.5 flex items-baseline gap-1 flex-wrap">
                <span class="font-mono text-xs font-bold tabular-nums text-foreground">
                    {numStr}
                </span>
                {activeUnit ? (
                    <UnitLabel unit={activeUnit} className="font-mono text-[11px] text-text-muted" />
                ) : null}
            </div>
        </div>
    );
}

export function ConsoleCommandHeader(props: ConsoleCommandHeaderProps): JSX.Element {
    const {
        store,
        activeBank,
        disclosureMode,
        materialsModalOpen,
        cmdHelpOpen,
        cmdFeedback,
        onOpenMaterialsModal,
        onToggleCmdHelp,
        onSetCmdFeedback,
        onSetDisclosureMode,
        onSelectBank,
        onPrefetchBank,
        onExecuteCommand,
    } = props;
    const statics = store.coreStatics.value;
    const mh = store.meshHealth.value;
    const unitMode = store.unitSystem.value;
    const isEng = unitMode === 'engineering';
    const isWide = store.wideView.value;
    const invalidCount = store.invalidDraftFields.value.length;
    const locale = localeSignal.value;

    const [cmdInput, setCmdInput] = useState('');

    const handleCmdSubmit = (e: Event): void => {
        e.preventDefault();
        const trimmed = cmdInput.trim();
        if (!trimmed) return;
        const msg = onExecuteCommand(trimmed);
        onSetCmdFeedback(msg);
        setCmdInput('');
    };

    const focusAndSelectTab = (nextIdx: number): void => {
        const nextBank = CONSOLE_BANKS[nextIdx];
        if (!nextBank) return;
        onSelectBank(nextBank.id, true);
        if (typeof document !== 'undefined') {
            const el = document.getElementById(`v5-tab-${nextBank.id}`);
            if (el && typeof el.focus === 'function') {
                el.focus();
            }
        }
    };

    const handleTabKeyDown = (e: KeyboardEvent, idx: number): void => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            const delta = e.key === 'ArrowRight' ? 1 : -1;
            const nextIdx = (idx + delta + CONSOLE_BANKS.length) % CONSOLE_BANKS.length;
            focusAndSelectTab(nextIdx);
            return;
        }
        if (e.key === 'Home') {
            e.preventDefault();
            focusAndSelectTab(0);
            return;
        }
        if (e.key === 'End') {
            e.preventDefault();
            focusAndSelectTab(CONSOLE_BANKS.length - 1);
        }
    };

    const presetId = store.singleSourcePresetId.value;
    const loadedPreset = store.lastLoadedPreset.value;
    const carriedCount = store.carriedOverFields.value.length;

    const coreBank = CONSOLE_BANKS[0];
    const labBanks = CONSOLE_BANKS.slice(1);

    return (
        <section
            aria-label={pickBilingual(
                biCopy('Instrument Console Control & Bank Bar', '仪器控制台控制与寄存器组切换栏'),
                locale,
            )}
            class="border border-border rounded bg-background divide-y divide-border"
        >
            {/* Row 1: Level-0 Utility Bar (Materials Explorer Modal, ENG/SI, BASIC/ADV, WIDE) + Quick CMD> */}
            <div class="px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap bg-background">
                <div class="flex items-center gap-1.5 flex-wrap min-w-0">
                    <button
                        id="v5-preset-trigger"
                        type="button"
                        aria-haspopup="dialog"
                        aria-expanded={materialsModalOpen ? 'true' : 'false'}
                        onClick={onOpenMaterialsModal}
                        class="inline-flex items-center gap-1.5 min-w-0 max-w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        <span class="text-text-muted shrink-0">
                            <Bi en="Materials (33):" zh="材料库 (33):" />
                        </span>
                        <span class="font-bold break-words">
                            {presetId !== null && loadedPreset ? (
                                loadedPreset.formula
                            ) : presetId !== null ? (
                                presetId
                            ) : carriedCount > 0 ? (
                                <Bi en="Overlay" zh="叠载" />
                            ) : (
                                'Pt/Co'
                            )}
                        </span>
                    </button>

                    {/* Segmented Unit Switch (ENG / SI) */}
                    <div
                        role="group"
                        aria-label={pickBilingual(
                            biCopy('Unit system switch', '单位制切换'),
                            locale,
                        )}
                        class="inline-flex items-center rounded border border-border overflow-hidden font-mono text-xs"
                    >
                        <button
                            type="button"
                            aria-pressed={isEng ? 'true' : 'false'}
                            onClick={() => store.setUnitSystem('engineering')}
                            class={`px-2 py-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent cursor-pointer ${
                                isEng
                                    ? 'bg-accent text-background font-bold'
                                    : 'bg-background text-foreground hover:text-accent'
                            }`}
                        >
                            <Bi en="ENG" zh="工程" />
                        </button>
                        <button
                            type="button"
                            aria-pressed={!isEng ? 'true' : 'false'}
                            onClick={() => store.setUnitSystem('si')}
                            class={`border-l border-border px-2 py-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent cursor-pointer ${
                                !isEng
                                    ? 'bg-accent text-background font-bold'
                                    : 'bg-background text-foreground hover:text-accent'
                            }`}
                        >
                            SI
                        </button>
                    </div>

                    {/* Explicit Basic / Advanced Disclosure Switch (Default: BASIC) */}
                    <div
                        role="group"
                        aria-label={pickBilingual(
                            biCopy('Console disclosure level', '控制台信息展开级别'),
                            locale,
                        )}
                        class="inline-flex items-center rounded border border-border overflow-hidden font-mono text-xs"
                    >
                        <button
                            type="button"
                            aria-pressed={disclosureMode === 'basic' ? 'true' : 'false'}
                            onClick={() => onSetDisclosureMode('basic')}
                            class={`px-2 py-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent cursor-pointer ${
                                disclosureMode === 'basic'
                                    ? 'bg-accent text-background font-bold'
                                    : 'bg-background text-foreground hover:text-accent'
                            }`}
                        >
                            <Bi en="BASIC" zh="常用" />
                        </button>
                        <button
                            type="button"
                            aria-pressed={disclosureMode === 'advanced' ? 'true' : 'false'}
                            onClick={() => onSetDisclosureMode('advanced')}
                            class={`border-l border-border px-2 py-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent cursor-pointer ${
                                disclosureMode === 'advanced'
                                    ? 'bg-accent text-background font-bold'
                                    : 'bg-background text-foreground hover:text-accent'
                            }`}
                        >
                            <Bi en="ADV" zh="高级" />
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={() => {
                            store.wideView.value = !store.wideView.value;
                        }}
                        aria-pressed={isWide ? 'true' : 'false'}
                        class={`rounded border px-2 py-1 font-mono text-xs font-semibold focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                            isWide
                                ? 'bg-accent text-background border-accent'
                                : 'bg-background text-foreground border-border hover:border-accent hover:text-accent'
                        }`}
                    >
                        <Bi
                            en={isWide ? 'WIDE: ON' : 'WIDE'}
                            zh={isWide ? '宽屏: 开' : '宽屏'}
                        />
                    </button>
                </div>

                <form
                    onSubmit={handleCmdSubmit}
                    class="flex items-center gap-1 flex-1 sm:flex-initial min-w-[13.5rem]"
                >
                    <label
                        htmlFor="v5-cli-input"
                        class="font-mono text-xs font-bold text-accent shrink-0"
                    >
                        CMD&gt;
                    </label>
                    <input
                        id="v5-cli-input"
                        type="text"
                        value={cmdInput}
                        onInput={(e) => setCmdInput((e.currentTarget as HTMLInputElement).value)}
                        placeholder={pickBilingual(
                            biCopy(':b1..b5 :si :adv :sk (/)', ':b1..b5 :si :adv :sk (按 / 聚焦)'),
                            locale,
                        )}
                        aria-label={pickBilingual(
                            biCopy('Console quick command input (press / to focus)', '控制台快捷命令输入 (按 / 聚焦)'),
                            locale,
                        )}
                        class="flex-1 min-w-[7rem] sm:w-40 rounded border border-border bg-background px-2 py-1 font-mono text-xs text-foreground focus-visible:outline-2 focus-visible:outline-accent"
                    />
                    <button
                        type="submit"
                        class="shrink-0 border border-border rounded bg-surface px-2 py-1 font-mono text-xs font-semibold text-foreground hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        <Bi en="RUN" zh="执行" />
                    </button>
                    <button
                        type="button"
                        onClick={onToggleCmdHelp}
                        aria-expanded={cmdHelpOpen ? 'true' : 'false'}
                        aria-label={pickBilingual(
                            biCopy('Toggle command & keyboard shortcut reference', '查看控制台命令与快捷键说明'),
                            locale,
                        )}
                        class={`shrink-0 border rounded px-1.5 py-1 font-mono text-xs font-bold focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                            cmdHelpOpen
                                ? 'bg-accent text-background border-accent'
                                : 'bg-background text-foreground border-border hover:border-accent hover:text-accent'
                        }`}
                    >
                        [?]
                    </button>
                </form>
            </div>

            {/* Row 2: Grouped Bank Switcher (CORE [B1] vs LABS [B2..B5]) */}
            <div class="px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap bg-background">
                <div
                    role="tablist"
                    aria-label={pickBilingual(
                        biCopy('Console Register Banks (Alt+1..5)', '控制台寄存器组 (Alt+1..5)'),
                        locale,
                    )}
                    class="flex items-center gap-1 flex-wrap min-w-0"
                >
                    <span class="font-mono text-[10px] font-bold uppercase tracking-wider text-text-muted px-0.5">
                        <Bi en="CORE" zh="核心" />
                    </span>
                    {coreBank ? (
                        <button
                            id={`v5-tab-${coreBank.id}`}
                            type="button"
                            role="tab"
                            aria-selected={activeBank === coreBank.id ? 'true' : 'false'}
                            aria-controls={`v5-panel-${coreBank.id}`}
                            tabIndex={activeBank === coreBank.id ? 0 : -1}
                            onKeyDown={(e) => handleTabKeyDown(e as unknown as KeyboardEvent, 0)}
                            onClick={() => onSelectBank(coreBank.id, true)}
                            class={`rounded border px-2 py-1 font-mono text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                activeBank === coreBank.id
                                    ? 'bg-accent text-background border-accent font-bold'
                                    : 'bg-background text-foreground border-border hover:border-accent hover:text-accent'
                            }`}
                        >
                            <span class="mr-1">[{coreBank.code}]</span>
                            <Bi text={coreBank.label} />
                        </button>
                    ) : null}

                    <span
                        aria-hidden="true"
                        class="hidden sm:inline-block h-4 w-px bg-border mx-1"
                    />

                    <span class="font-mono text-[10px] font-bold uppercase tracking-wider text-text-muted px-0.5">
                        <Bi en="LABS" zh="专项" />
                    </span>
                    {labBanks.map((bank) => {
                        const idx = bank.index - 1;
                        const isActive = activeBank === bank.id;
                        return (
                            <button
                                key={bank.id}
                                id={`v5-tab-${bank.id}`}
                                type="button"
                                role="tab"
                                aria-selected={isActive ? 'true' : 'false'}
                                aria-controls={`v5-panel-${bank.id}`}
                                tabIndex={isActive ? 0 : -1}
                                onMouseEnter={() => onPrefetchBank?.(bank.id)}
                                onFocus={() => onPrefetchBank?.(bank.id)}
                                onKeyDown={(e) =>
                                    handleTabKeyDown(e as unknown as KeyboardEvent, idx)
                                }
                                onClick={() => onSelectBank(bank.id, true)}
                                class={`rounded border px-2 py-1 font-mono text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-accent cursor-pointer ${
                                    isActive
                                        ? 'bg-accent text-background border-accent font-bold'
                                        : 'bg-background text-foreground border-border hover:border-accent hover:text-accent'
                                }`}
                            >
                                <span class="mr-1">[{bank.code}]</span>
                                <Bi text={bank.label} />
                            </button>
                        );
                    })}
                </div>

                {invalidCount > 0 ? (
                    <ConsoleBadge
                        prefix={`ERR:${invalidCount} DRAFT`}
                        label={<Bi en="Tier-2 Commit Frozen" zh="提交已冻结" />}
                        tone="fail"
                    />
                ) : null}
            </div>

            {/* Row 3: Cross-Bank Context Strip (rendered ONLY in [B2..B5] so [B1] has zero duplicate KPIs) */}
            {activeBank !== 'statics' ? (
                <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-x divide-y lg:divide-y-0 divide-border bg-background">
                    <TelemetryKpiCell
                        label={biCopy('Exchange l_ex', '交换长度 l_ex')}
                        quantity={statics?.l_ex}
                        siUnit="m"
                        engUnit="nm"
                        isEng={isEng}
                    />
                    <TelemetryKpiCell
                        label={biCopy('Wall delta_DW', '畴壁宽 delta_DW')}
                        quantity={statics?.delta_DW}
                        siUnit="m"
                        engUnit="nm"
                        isEng={isEng}
                    />
                    <TelemetryKpiCell
                        label={biCopy('Quality Q', '品质因数 Q')}
                        quantity={statics?.Q}
                        siUnit=""
                        isEng={isEng}
                    />
                    <TelemetryKpiCell
                        label={biCopy('Chiral kappa', '手性参量 kappa')}
                        quantity={statics?.kappa}
                        siUnit=""
                        isEng={isEng}
                    />
                    <div class="px-2 py-1.5 min-w-0 bg-background">
                        <div class="text-[11px] text-text-muted leading-tight">
                            <Bi en="Regime" zh="磁相分类" />
                        </div>
                        <div class="mt-0.5 font-mono text-xs font-bold text-foreground leading-snug break-words">
                            {statics?.valid ? (
                                <Bi
                                    text={formatCompactHeaderRegime(
                                        statics.easyAxisRegime,
                                        statics.chiralRegime,
                                    )}
                                />
                            ) : (
                                'PAUSED'
                            )}
                        </div>
                    </div>
                    <div class="px-2 py-1.5 min-w-0 bg-background">
                        <div class="text-[11px] text-text-muted leading-tight">
                            <Bi en="Mesh Health" zh="网格健康度" />
                        </div>
                        <div class="mt-0.5">
                            <ConsoleBadge
                                prefix={mh?.valid ? mh.activeGrade.toUpperCase() : 'NA'}
                                tone={gradeTone(mh?.activeGrade)}
                            />
                        </div>
                    </div>
                </div>
            ) : null}

            {/* Optional Quick Keyboard & Command Reference Strip (dismissible via [X] or Escape) */}
            {cmdHelpOpen ? (
                <div class="px-2.5 py-2 bg-background font-mono text-[11px] flex items-start justify-between gap-2">
                    <div class="space-y-1 min-w-0 text-foreground">
                        <div class="break-words">
                            <strong class="text-accent">
                                <Bi en="[KEYS]" zh="[快捷键]" />
                            </strong>{' '}
                            <Bi
                                en="Alt+1..5 switch banks | / focus CMD> | Up/Down (Shift 10x) step register in unit | Esc close modal/help"
                                zh="Alt+1..5 切换寄存器组 | / 聚焦命令栏 | 上/下方向键 (Shift 10倍) 步进数值 | Esc 关闭弹窗/说明"
                            />
                        </div>
                        <div class="text-text-muted break-words">
                            <strong class="text-foreground">
                                <Bi en="[CMD>]" zh="[命令]" />
                            </strong>{' '}
                            :b1..:b5, :presets, :basic, :adv, :si, :eng, :wide, :pin a, :pin b,
                            :plot, :topo, :sk, :reset, :empty
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onToggleCmdHelp}
                        aria-label={pickBilingual(biCopy('Close shortcut help', '关闭快捷键说明'), locale)}
                        class="shrink-0 border border-border rounded bg-background px-1.5 py-0.5 text-[10px] text-foreground hover:border-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        [X]
                    </button>
                </div>
            ) : null}

            {cmdFeedback !== null ? (
                <div class="px-2.5 py-1.5 bg-background font-mono text-xs text-text-muted flex items-center justify-between gap-2">
                    <span class="min-w-0 break-words">
                        [CLI] <Bi text={cmdFeedback} />
                    </span>
                    <button
                        type="button"
                        onClick={() => onSetCmdFeedback(null)}
                        aria-label={pickBilingual(biCopy('Dismiss CLI notice', '关闭命令提示'), locale)}
                        class="shrink-0 border border-border rounded bg-background px-1.5 py-0.5 text-[10px] text-foreground hover:border-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        [X]
                    </button>
                </div>
            ) : null}
        </section>
    );
}
