/**
 * SSR-Safe Browser Lifecycle Runtime (`src/utils/calculator/runtime.ts`).
 *
 * Guarantees zero top-level access to `window`, `document`, `localStorage`,
 * `location`, `MutationObserver`, or `Worker` during Astro Node prerendering.
 *
 * Watches `<html lang="..." data-theme="...">` via `MutationObserver` to drive
 * reactive `locale` (`'en' | 'zh-CN'`) and `theme` (`'light' | 'dark'`) signals,
 * manages the in-page `wideView` toggle (`max-w-6xl` default -> `max-w-[90rem]`),
 * and automatically cleans up on `astro:before-swap` for `0 px` `<ClientRouter />`
 * View Transition parity.
 */

import { batch, effect, signal, type Signal } from '@preact/signals-core';
import {
    DESIGN_CONTRACT,
    type BrowserRuntimeHandle,
    type CalculatorLocale,
    type CalculatorThemeMode,
} from './types.ts';

export interface ElementClassListLike {
    contains(token: string): boolean;
    add(...tokens: string[]): void;
    remove(...tokens: string[]): void;
}

export interface HtmlElementLike {
    getAttribute(name: string): string | null;
    setAttribute(name: string, value: string): void;
    removeAttribute(name: string): void;
    readonly classList?: ElementClassListLike;
}

export interface DocumentLike {
    readonly documentElement: HtmlElementLike;
    querySelector?(selector: string): HtmlElementLike | null;
    addEventListener(type: string, listener: () => void): void;
    removeEventListener(type: string, listener: () => void): void;
}

export interface MutationObserverLike {
    observe(
        target: HtmlElementLike,
        options: { attributes: boolean; attributeFilter: string[] },
    ): void;
    disconnect(): void;
}

export type MutationObserverFactory = (callback: () => void) => MutationObserverLike;

export interface MountBrowserRuntimeOptions {
    readonly documentRef?: DocumentLike | null;
    readonly observerFactory?: MutationObserverFactory | null;
    /**
     * When true (default), syncs `wideView` onto `<html data-calculator-wide="true">`
     * and toggles `max-w-6xl` <-> `max-w-[90rem]` on the `BaseLayout.astro` shell container,
     * restoring `max-w-6xl` on `dispose()` / `astro:before-swap`.
     */
    readonly syncLayoutShellWidth?: boolean;
    /** Optional cleanup callbacks (e.g., terminating active Web Workers) invoked on `dispose()`. */
    readonly onDisposeCallbacks?: readonly (() => void)[];
}

function parseHtmlLocale(rawLang: string | null): CalculatorLocale {
    if (rawLang && rawLang.toLowerCase().startsWith('zh')) {
        return 'zh-CN';
    }
    return 'en';
}

function parseHtmlTheme(rawTheme: string | null): CalculatorThemeMode {
    return rawTheme === 'dark' ? 'dark' : 'light';
}

/** Shared singleton reactive signals for simple single-island Stage 3B consumption. */
export const localeSignal: Signal<CalculatorLocale> = signal<CalculatorLocale>('en');
export const themeSignal: Signal<CalculatorThemeMode> = signal<CalculatorThemeMode>('light');
export const wideViewSignal: Signal<boolean> = signal<boolean>(false);

/**
 * Creates an isolated browser runtime controller (useful for unit testing or custom stores)
 * or binds onto provided target signals.
 */
export function createBrowserRuntime(
    targetSignals?: {
        locale?: Signal<CalculatorLocale>;
        theme?: Signal<CalculatorThemeMode>;
        wideView?: Signal<boolean>;
    },
): {
    readonly locale: Signal<CalculatorLocale>;
    readonly theme: Signal<CalculatorThemeMode>;
    readonly wideView: Signal<boolean>;
    mount(options?: MountBrowserRuntimeOptions): BrowserRuntimeHandle;
} {
    const locale = targetSignals?.locale ?? signal<CalculatorLocale>('en');
    const theme = targetSignals?.theme ?? signal<CalculatorThemeMode>('light');
    const wideView = targetSignals?.wideView ?? signal<boolean>(false);
    const isMountedSig = signal<boolean>(false);

    let activeDispose: (() => void) | null = null;

    function mount(options?: MountBrowserRuntimeOptions): BrowserRuntimeHandle {
        if (activeDispose !== null) {
            activeDispose();
        }

        const doc: DocumentLike | null =
            options?.documentRef !== undefined
                ? options.documentRef
                : typeof document !== 'undefined'
                  ? (document as unknown as DocumentLike)
                  : null;

        if (doc === null || !doc.documentElement) {
            isMountedSig.value = false;
            return {
                locale,
                theme,
                wideView,
                isMounted: isMountedSig,
                dispose(): void {
                    // SSR no-op
                },
            };
        }

        const rootEl = doc.documentElement;
        const syncFromDom = (): void => {
            const nextLocale = parseHtmlLocale(rootEl.getAttribute('lang'));
            const nextTheme = parseHtmlTheme(rootEl.getAttribute('data-theme'));
            batch(() => {
                if (locale.value !== nextLocale) {
                    locale.value = nextLocale;
                }
                if (theme.value !== nextTheme) {
                    theme.value = nextTheme;
                }
            });
        };

        // Initial synchronous read on client mount
        syncFromDom();

        const obsFactory: MutationObserverFactory | null =
            options?.observerFactory !== undefined
                ? options.observerFactory
                : typeof MutationObserver !== 'undefined'
                  ? (cb) => new MutationObserver(cb) as unknown as MutationObserverLike
                  : null;

        const observer = obsFactory !== null ? obsFactory(syncFromDom) : null;
        observer?.observe(rootEl, {
            attributes: true,
            attributeFilter: ['lang', 'data-theme'],
        });

        const shouldSyncShell = options?.syncLayoutShellWidth !== false;
        const SHELL_MARKER_ATTR = 'data-calculator-shell';
        let trackedShellEl: HtmlElementLike | null = null;

        const resolveShellElement = (): HtmlElementLike | null => {
            if (trackedShellEl !== null) {
                return trackedShellEl;
            }
            if (typeof doc.querySelector !== 'function') {
                return null;
            }
            const found =
                doc.querySelector(`[${SHELL_MARKER_ATTR}]`) ??
                doc.querySelector(`.${DESIGN_CONTRACT.defaultContainerMaxWidthClass}`);
            if (found !== null) {
                found.setAttribute(SHELL_MARKER_ATTR, 'true');
                trackedShellEl = found;
            }
            return trackedShellEl;
        };

        const applyShellWidth = (isWide: boolean): void => {
            if (!shouldSyncShell) {
                return;
            }
            const shellEl = isWide ? resolveShellElement() : trackedShellEl ?? resolveShellElement();
            if (isWide) {
                rootEl.setAttribute(DESIGN_CONTRACT.wideViewHtmlAttribute, 'true');
                if (shellEl?.classList) {
                    shellEl.classList.remove(DESIGN_CONTRACT.defaultContainerMaxWidthClass);
                    shellEl.classList.add(DESIGN_CONTRACT.wideViewContainerMaxWidthClass);
                }
            } else {
                rootEl.removeAttribute(DESIGN_CONTRACT.wideViewHtmlAttribute);
                if (shellEl?.classList) {
                    shellEl.classList.remove(DESIGN_CONTRACT.wideViewContainerMaxWidthClass);
                    shellEl.classList.add(DESIGN_CONTRACT.defaultContainerMaxWidthClass);
                }
            }
        };

        const disposeWideEffect = effect(() => {
            applyShellWidth(wideView.value);
        });

        let disposed = false;

        // `astro:after-preparation` fires synchronously right BEFORE Astro's `router.js`
        // invokes `document.startViewTransition(...)` to capture the outgoing old-page
        // screenshot, whereas `astro:before-swap` runs inside the transition callback
        // AFTER screenshot capture. Resetting `wideView` here prevents any outgoing
        // `max-w-[90rem]` -> `max-w-6xl` snapshot jump during View Transitions.
        const onAfterPreparation = (): void => {
            if (disposed) {
                return;
            }
            if (wideView.value !== false) {
                wideView.value = false;
            }
            applyShellWidth(false);
        };

        const dispose = (): void => {
            if (disposed) {
                return;
            }
            disposed = true;
            activeDispose = null;
            observer?.disconnect();
            disposeWideEffect();
            if (wideView.value !== false) {
                wideView.value = false;
            }
            // Always restore `max-w-6xl` before page swap to guarantee 0 px View Transition jump
            applyShellWidth(false);
            doc.removeEventListener('astro:after-preparation', onAfterPreparation);
            doc.removeEventListener('astro:before-swap', dispose);
            isMountedSig.value = false;
            if (options?.onDisposeCallbacks) {
                for (const fn of options.onDisposeCallbacks) {
                    fn();
                }
            }
        };

        doc.addEventListener('astro:after-preparation', onAfterPreparation);
        doc.addEventListener('astro:before-swap', dispose);
        activeDispose = dispose;
        isMountedSig.value = true;

        return {
            locale,
            theme,
            wideView,
            isMounted: isMountedSig,
            dispose,
        };
    }

    return {
        locale,
        theme,
        wideView,
        mount,
    };
}

const singletonRuntime = createBrowserRuntime({
    locale: localeSignal,
    theme: themeSignal,
    wideView: wideViewSignal,
});

/**
 * Mounts the shared Stage 3A browser runtime watching `<html lang data-theme>` and
 * managing `<ClientRouter />` `astro:before-swap` cleanup. Safe to call in SSR (no-op).
 */
export function mountBrowserRuntime(
    options?: MountBrowserRuntimeOptions,
): BrowserRuntimeHandle {
    return singletonRuntime.mount(options);
}
