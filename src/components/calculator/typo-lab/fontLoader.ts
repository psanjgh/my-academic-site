import type { TypoThemeMeta } from './themes/types.ts';

export type TypoFontLoadState = 'native-zero' | 'loading' | 'loaded' | 'error';

const FONT_LINK_ATTR = 'data-typo-lab-font';

function ensurePreconnectLinks(doc: Document): void {
    if (!doc.head.querySelector(`link[${FONT_LINK_ATTR}="preconnect-api"]`)) {
        const apiLink = doc.createElement('link');
        apiLink.rel = 'preconnect';
        apiLink.href = 'https://fonts.googleapis.com';
        apiLink.setAttribute(FONT_LINK_ATTR, 'preconnect-api');
        doc.head.appendChild(apiLink);
    }
    if (!doc.head.querySelector(`link[${FONT_LINK_ATTR}="preconnect-gstatic"]`)) {
        const gstaticLink = doc.createElement('link');
        gstaticLink.rel = 'preconnect';
        gstaticLink.href = 'https://fonts.gstatic.com';
        gstaticLink.crossOrigin = 'anonymous';
        gstaticLink.setAttribute(FONT_LINK_ATTR, 'preconnect-gstatic');
        doc.head.appendChild(gstaticLink);
    }
}

function loadSingleStylesheet(doc: Document, url: string, themeId: string): Promise<void> {
    const existing = Array.from(
        doc.head.querySelectorAll<HTMLLinkElement>(`link[${FONT_LINK_ATTR}]`),
    ).find((el) => el.rel === 'stylesheet' && el.href === url);

    if (existing) {
        if (existing.dataset.typoFontReady === 'true') {
            return Promise.resolve();
        }
        if (existing.dataset.typoFontReady === 'error') {
            return Promise.reject(new Error(`Failed to load preview font stylesheet: ${url}`));
        }
    }

    return new Promise<void>((resolve, reject) => {
        const link = existing ?? doc.createElement('link');
        const onLoad = (): void => {
            link.dataset.typoFontReady = 'true';
            cleanup();
            resolve();
        };
        const onError = (): void => {
            link.dataset.typoFontReady = 'error';
            cleanup();
            reject(new Error(`Failed to load preview font stylesheet: ${url}`));
        };
        const cleanup = (): void => {
            link.removeEventListener('load', onLoad);
            link.removeEventListener('error', onError);
        };

        link.addEventListener('load', onLoad);
        link.addEventListener('error', onError);

        if (!existing) {
            link.rel = 'stylesheet';
            link.href = url;
            link.setAttribute(FONT_LINK_ATTR, themeId);
            doc.head.appendChild(link);
        } else if (existing.sheet) {
            existing.dataset.typoFontReady = 'true';
            cleanup();
            resolve();
        }
    });
}

/**
 * Injects preview Google Fonts `<link>` tags client-side ONLY when a webfont theme (`T1`..`T4`)
 * is active on `/dev-tools/calc-typo`, triggers `document.fonts.load(...)` for each expected
 * family so `document.fonts.check(...)` resolves deterministically, and performs zero external
 * requests when `T5` (`googleFontsUrls.length === 0`) is loaded directly.
 */
export async function ensurePreviewThemeFontsLoaded(
    meta: TypoThemeMeta,
): Promise<TypoFontLoadState> {
    if (typeof document === 'undefined') {
        return meta.googleFontsUrls.length === 0 ? 'native-zero' : 'loading';
    }

    if (meta.googleFontsUrls.length === 0) {
        return 'native-zero';
    }

    ensurePreconnectLinks(document);

    try {
        await Promise.all(
            meta.googleFontsUrls.map((url) => loadSingleStylesheet(document, url, meta.id)),
        );

        if (typeof document.fonts !== 'undefined' && typeof document.fonts.load === 'function') {
            const probes: Promise<FontFace[]>[] = [];
            for (const fam of meta.expectedWebfonts) {
                const quoted = `"${fam}"`;
                probes.push(document.fonts.load(`400 14px ${quoted}`, '0123456789Ms'));
                probes.push(document.fonts.load(`500 14px ${quoted}`, '0123456789Ms'));
                if (fam === 'Noto Sans SC') {
                    probes.push(document.fonts.load(`400 14px ${quoted}`, '微磁学参数'));
                    probes.push(document.fonts.load(`500 14px ${quoted}`, '微磁学参数'));
                }
                if (fam.includes('Serif') || fam.includes('Sans')) {
                    probes.push(document.fonts.load(`italic 400 14px ${quoted}`, 'MsAKD'));
                }
            }
            await Promise.all(probes);
            await document.fonts.ready;
        }

        return 'loaded';
    } catch {
        return 'error';
    }
}

/**
 * Removes all dynamically injected preview font `<link>` tags on unmount / page navigation
 * so zero preview stylesheets remain in `document.head` outside `/dev-tools/calc-typo`.
 */
export function cleanupPreviewFontLinks(): void {
    if (typeof document === 'undefined') return;
    const links = document.head.querySelectorAll(`link[${FONT_LINK_ATTR}]`);
    links.forEach((node) => {
        node.parentNode?.removeChild(node);
    });
}
