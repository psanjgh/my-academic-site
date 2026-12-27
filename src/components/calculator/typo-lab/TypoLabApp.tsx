import '@preact/signals';
import type { ComponentType, JSX } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
    Bi,
    biCopy,
    createCalculatorStore,
    loadMaterialsExplorerCatalogAsync,
    localeSignal,
    mountBrowserRuntime,
    pickBilingual,
    type MaterialsExplorerCatalogSnapshot,
} from '../../../utils/calculator/index.ts';
import {
    cleanupPreviewFontLinks,
    ensurePreviewThemeFontsLoaded,
    type TypoFontLoadState,
} from './fontLoader.ts';
import { TYPO_THEME_BY_ID } from './themes/registry.ts';
import {
    TYPO_THEME_IDS,
    parseTypoThemeParam,
    type TypoThemeId,
} from './themes/types.ts';
import { TypoHeaderBar } from './TypoHeaderBar.tsx';
import type { TypoMaterialsModalProps } from './TypoMaterialsModal.tsx';
import type { TypoDisclosureMode } from './TypoSharedControls.tsx';
import { TypoTwoColumnBody } from './TypoTwoColumnBody.tsx';

function syncThemeQueryParam(themeId: TypoThemeId): void {
    if (typeof window === 'undefined' || typeof window.history === 'undefined') {
        return;
    }
    const url = new URL(window.location.href);
    if (url.searchParams.get('theme') === themeId) {
        return;
    }
    url.searchParams.set('theme', themeId);
    const nextRelative = `${url.pathname}${url.search}${url.hash}`;
    // Preserve Astro `<ClientRouter />` `history.state` invariant
    window.history.replaceState(window.history.state, '', nextRelative);
}

export default function TypoLabApp(): JSX.Element {
    const [store] = useState(() => createCalculatorStore());
    const [activeTheme, setActiveTheme] = useState<TypoThemeId>('t1');
    const [urlHydrated, setUrlHydrated] = useState(false);
    const [fontStatus, setFontStatus] = useState<TypoFontLoadState>('loading');
    const [specOpen, setSpecOpen] = useState(true);
    const [disclosureMode, setDisclosureMode] = useState<TypoDisclosureMode>('basic');
    const [materialsModalOpen, setMaterialsModalOpen] = useState(false);

    const [MaterialsModalComp, setMaterialsModalComp] =
        useState<ComponentType<TypoMaterialsModalProps> | null>(null);
    const modalRequestedRef = useRef(false);

    const [catalog, setCatalog] = useState<MaterialsExplorerCatalogSnapshot | null>(null);
    const [catalogLoading, setCatalogLoading] = useState(false);
    const [catalogError, setCatalogError] = useState<string | null>(null);
    const catalogRequestedRef = useRef(false);

    const requestLoadCatalog = useCallback((): void => {
        if (catalogRequestedRef.current) return;
        catalogRequestedRef.current = true;
        setCatalogLoading(true);
        setCatalogError(null);
        void loadMaterialsExplorerCatalogAsync()
            .then((snap) => {
                setCatalog(snap);
            })
            .catch((err: unknown) => {
                catalogRequestedRef.current = false;
                setCatalogError(
                    err instanceof Error ? err.message : 'Failed to load Materials Explorer chunk.',
                );
            })
            .finally(() => {
                setCatalogLoading(false);
            });
    }, []);

    const handleOpenMaterialsModal = useCallback((): void => {
        if (!modalRequestedRef.current) {
            modalRequestedRef.current = true;
            void import('./TypoMaterialsModal.tsx').then((m) => {
                setMaterialsModalComp(() => m.TypoMaterialsModal);
            });
        }
        requestLoadCatalog();
        setMaterialsModalOpen(true);
    }, [requestLoadCatalog]);

    const handleCloseMaterialsModal = useCallback((): void => {
        setMaterialsModalOpen(false);
        setTimeout(() => {
            if (typeof document !== 'undefined') {
                const trigger = document.getElementById('typo-preset-trigger');
                if (trigger && typeof trigger.focus === 'function') {
                    trigger.focus({ preventScroll: true });
                }
            }
        }, 0);
    }, []);

    const handleSelectTheme = useCallback((nextTheme: TypoThemeId): void => {
        setActiveTheme(nextTheme);
        syncThemeQueryParam(nextTheme);
    }, []);

    // Load client-only preview webfonts only after URL ?theme= has hydrated on client
    useEffect(() => {
        if (!urlHydrated) {
            return;
        }
        let cancelled = false;
        const meta = TYPO_THEME_BY_ID[activeTheme];
        setFontStatus(meta.googleFontsUrls.length === 0 ? 'native-zero' : 'loading');
        void ensurePreviewThemeFontsLoaded(meta).then((status) => {
            if (!cancelled) {
                setFontStatus(status);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [activeTheme, urlHydrated]);

    const modalOpenRef = useRef(materialsModalOpen);
    modalOpenRef.current = materialsModalOpen;

    // Lifecycle mount: browser runtime, URL hydration (`?theme=t1..t5` + calculator permalink), shortcuts & cleanup
    useEffect(() => {
        const runtime = mountBrowserRuntime({
            onDisposeCallbacks: [
                () => store.dispose(),
                () => cleanupPreviewFontLinks(),
            ],
        });
        store.snapshots.hydrateFromStorage();

        if (typeof window !== 'undefined') {
            const urlTheme = parseTypoThemeParam(
                new URLSearchParams(window.location.search).get('theme'),
            );
            const resolvedTheme: TypoThemeId = urlTheme ?? 't1';
            setActiveTheme(resolvedTheme);
            setUrlHydrated(true);
            syncThemeQueryParam(resolvedTheme);
            void store.hydratePermalinkAsync(window.location.search);
        }

        const onPopState = (): void => {
            if (typeof window === 'undefined') return;
            const popped = parseTypoThemeParam(
                new URLSearchParams(window.location.search).get('theme'),
            );
            if (popped) {
                setActiveTheme(popped);
            }
        };

        const onGlobalKeyDown = (ev: KeyboardEvent): void => {
            if (ev.key === 'Escape' && modalOpenRef.current) {
                ev.preventDefault();
                handleCloseMaterialsModal();
                return;
            }
            if (ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
                const idx = Number(ev.key);
                if (idx >= 1 && idx <= TYPO_THEME_IDS.length) {
                    const target = TYPO_THEME_IDS[idx - 1];
                    if (target) {
                        ev.preventDefault();
                        handleSelectTheme(target);
                    }
                }
            }
        };

        if (typeof window !== 'undefined') {
            window.addEventListener('popstate', onPopState);
            window.addEventListener('keydown', onGlobalKeyDown);
        }

        return () => {
            if (typeof window !== 'undefined') {
                window.removeEventListener('popstate', onPopState);
                window.removeEventListener('keydown', onGlobalKeyDown);
            }
            cleanupPreviewFontLinks();
            runtime.dispose();
            store.dispose();
        };
    }, [store, handleSelectTheme, handleCloseMaterialsModal]);

    const activeMeta = TYPO_THEME_BY_ID[activeTheme];

    return (
        <div
            data-typo-theme={activeTheme}
            data-typo-fonts-status={fontStatus}
            class="typo-lab-root space-y-3 min-w-0"
        >
            <TypoHeaderBar
                store={store}
                activeTheme={activeTheme}
                activeThemeMeta={activeMeta}
                fontStatus={fontStatus}
                specOpen={specOpen}
                disclosureMode={disclosureMode}
                materialsModalOpen={materialsModalOpen}
                onSelectTheme={handleSelectTheme}
                onToggleSpec={() => setSpecOpen((prev) => !prev)}
                onSetDisclosureMode={setDisclosureMode}
                onOpenMaterialsModal={handleOpenMaterialsModal}
            />

            <TypoTwoColumnBody
                store={store}
                disclosureMode={disclosureMode}
                onSetDisclosureMode={setDisclosureMode}
                onOpenMaterialsModal={handleOpenMaterialsModal}
            />

            {materialsModalOpen ? (
                MaterialsModalComp ? (
                    <MaterialsModalComp
                        open={materialsModalOpen}
                        onClose={handleCloseMaterialsModal}
                        store={store}
                        catalog={catalog}
                        catalogLoading={catalogLoading}
                        catalogError={catalogError}
                        onRequestLoadCatalog={requestLoadCatalog}
                    />
                ) : (
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label={pickBilingual(
                            biCopy('Materials Explorer', '文献材料预设库'),
                            localeSignal.value,
                        )}
                        onClick={(e) => {
                            if (e.target === e.currentTarget) {
                                handleCloseMaterialsModal();
                            }
                        }}
                        style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}
                        class="fixed inset-0 z-50 flex items-center justify-center p-4"
                    >
                        <div class="w-full max-w-xl border border-foreground rounded bg-background p-3 flex items-center justify-between gap-2 text-xs text-foreground">
                            <span>
                                <Bi
                                    en="Loading Materials Explorer (33 presets)..."
                                    zh="正在加载文献材料预设库（33 项）..."
                                />
                            </span>
                            <button
                                type="button"
                                onClick={handleCloseMaterialsModal}
                                class="typo-btn border border-foreground rounded bg-background px-2.5 py-0.5 hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                            >
                                <Bi en="Close" zh="关闭" />
                            </button>
                        </div>
                    </div>
                )
            ) : null}
        </div>
    );
}
