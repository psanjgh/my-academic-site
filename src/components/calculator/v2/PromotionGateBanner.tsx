import type { JSX } from 'preact';
import {
    Bi,
    type CalculatorStore,
} from '../../../utils/calculator/index.ts';
import { collectAssumedDefaultTags, getMonoBadgeClass } from './formatters.ts';

export interface PromotionGateBannerProps {
    readonly store: CalculatorStore;
}

/**
 * Explicit Zero-Assumption Promotion Gate (`store.promotionReadiness` + `store.confirmAssumptions`).
 * Surfaces immediately inline in both Basic and Advanced modes whenever an unconfirmed
 * assumption or missing/invalid core prerequisite blocks promotion.
 */
export function PromotionGateBanner({ store }: PromotionGateBannerProps): JSX.Element | null {
    const coreGate = store.promotionReadiness.coreStatics.value;
    const mx3Gate = store.promotionReadiness.mx3Codegen.value;
    const skGate = store.promotionReadiness.skyrmionSolver.value;
    const assumedTags = collectAssumedDefaultTags(store);

    const allReady = coreGate.ready && mx3Gate.ready && skGate.ready;
    if (allReady && assumedTags.length === 0) {
        return null;
    }

    const needsZeroD =
        coreGate.unconfirmedZeroFields.includes('D') ||
        mx3Gate.unconfirmedZeroFields.includes('D') ||
        skGate.unconfirmedZeroFields.includes('D');
    const needsZeroAlpha = coreGate.unconfirmedZeroFields.includes('alpha');
    const needsGammaFallback = mx3Gate.requiresFallbackGammaConfirmation;
    const needsMagSign =
        mx3Gate.requiresMagnitudeSignConfirmation ||
        skGate.requiresMagnitudeSignConfirmation ||
        store.chiralityPreview.value.requiresExplicitSignConfirmation;

    return (
        <div
            role="region"
            aria-label="Zero-Assumption Solver Promotion Gate"
            class={
                allReady
                    ? 'border border-dashed border-accent rounded bg-background p-3 space-y-2'
                    : 'border-2 border-foreground rounded bg-background p-3 space-y-2.5'
            }
        >
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                    <span class={getMonoBadgeClass(allReady ? 'warn' : 'fail')}>
                        {allReady ? '[ASSUMED]' : '[GATE]'}
                    </span>
                    <strong class="text-xs font-bold text-foreground">
                        <Bi
                            en="Zero-Assumption Promotion Gate"
                            zh="零隐式假设求解准入网关"
                        />
                    </strong>
                </div>

                <div class="flex flex-wrap items-center gap-1">
                    <span class={getMonoBadgeClass(coreGate.ready ? 'ok' : 'fail')}>
                        1D: {coreGate.ready ? 'READY' : 'HOLD'}
                    </span>
                    <span class={getMonoBadgeClass(mx3Gate.ready ? 'ok' : 'fail')}>
                        .mx3: {mx3Gate.ready ? 'READY' : 'HOLD'}
                    </span>
                    <span class={getMonoBadgeClass(skGate.ready ? 'ok' : 'fail')}>
                        Skyrmion: {skGate.ready ? 'READY' : 'HOLD'}
                    </span>
                </div>
            </div>

            {!coreGate.ready && coreGate.prompt && (
                <div class="text-xs text-foreground">
                    <span class="font-mono font-semibold mr-1">[1D Statics]</span>
                    <Bi text={coreGate.prompt} />
                </div>
            )}
            {!mx3Gate.ready && mx3Gate.prompt && (
                <div class="text-xs text-foreground">
                    <span class="font-mono font-semibold mr-1">[.mx3 Codegen]</span>
                    <Bi text={mx3Gate.prompt} />
                </div>
            )}
            {!skGate.ready && skGate.prompt && (
                <div class="text-xs text-foreground">
                    <span class="font-mono font-semibold mr-1">[Skyrmion]</span>
                    <Bi text={skGate.prompt} />
                </div>
            )}

            {(needsZeroD || needsZeroAlpha || needsGammaFallback || needsMagSign) && (
                <div class="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-border">
                    {needsZeroD && (
                        <button
                            type="button"
                            onClick={() => store.confirmAssumptions({ assumeZeroDmi: true })}
                            class="bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold"
                        >
                            <Bi en="Confirm Assume D = 0" zh="显式确认按 D = 0 处理" />
                        </button>
                    )}

                    {needsZeroAlpha && (
                        <button
                            type="button"
                            onClick={() => store.confirmAssumptions({ assumeZeroAlpha: true })}
                            class="bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold"
                        >
                            <Bi
                                en="Confirm alpha = 0 (1D Statics Only)"
                                zh="确认 alpha = 0（仅限一维静磁）"
                            />
                        </button>
                    )}

                    {needsGammaFallback && (
                        <>
                            <button
                                type="button"
                                onClick={() =>
                                    store.confirmAssumptions({ fallbackGammaMode: 'mumax3' })
                                }
                                class="bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold"
                            >
                                <Bi
                                    en="Use MuMax3 GammaLL Fallback"
                                    zh="采用 MuMax3 默认旋磁比回退"
                                />
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    store.confirmAssumptions({ fallbackGammaMode: 'codata' })
                                }
                                class="border border-border rounded bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-accent hover:text-accent"
                            >
                                <Bi
                                    en="Use CODATA GammaLL Fallback"
                                    zh="采用 CODATA 旋磁比回退"
                                />
                            </button>
                        </>
                    )}

                    {needsMagSign && (
                        <>
                            <button
                                type="button"
                                onClick={() => store.confirmAssumptions({ magnitudeSign: 1 })}
                                class="bg-accent text-background border border-accent rounded px-2.5 py-1 text-xs font-semibold"
                            >
                                <Bi en="Confirm +|D| Sign" zh="确认 +|D| 手性正号" />
                            </button>
                            <button
                                type="button"
                                onClick={() => store.confirmAssumptions({ magnitudeSign: -1 })}
                                class="border border-border rounded bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:border-accent hover:text-accent"
                            >
                                <Bi en="Confirm -|D| Sign" zh="确认 -|D| 手性负号" />
                            </button>
                        </>
                    )}
                </div>
            )}

            {assumedTags.length > 0 && (
                <div class="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-border text-[11px]">
                    <div class="flex flex-wrap items-center gap-1.5 font-mono text-text-muted">
                        <span>
                            <Bi en="Confirmed assumptions:" zh="已确认显式假设:" />
                        </span>
                        {assumedTags.map((tag) => (
                            <span key={tag} class={getMonoBadgeClass('warn')}>
                                {tag}
                            </span>
                        ))}
                    </div>
                    <button
                        type="button"
                        onClick={() =>
                            store.confirmAssumptions({
                                assumeZeroDmi: false,
                                assumeZeroAlpha: false,
                                fallbackGammaMode: null,
                                magnitudeSign: null,
                            })
                        }
                        class="border border-border rounded bg-background px-2 py-0.5 text-[11px] font-mono text-foreground hover:border-accent hover:text-accent"
                    >
                        <Bi en="Revoke Assumptions" zh="撤销显式假设" />
                    </button>
                </div>
            )}
        </div>
    );
}
