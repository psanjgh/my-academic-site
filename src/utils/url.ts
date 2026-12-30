/**
 * URL utility functions for consistent base URL and trailing-slash resolution across components.
 */

const FILE_EXTENSION_PATH_RE = /\/[^/]+\.[a-z][a-z0-9]{0,7}$/i;
const EXTERNAL_OR_SCHEME_RE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

/**
 * Normalizes a site pathname so directory routes always carry a trailing slash
 * (matching Astro static directory output and `@astrojs/sitemap`), while mapping
 * Astro's `/404` SSG pathname to `/404.html` and leaving explicit file paths
 * (e.g. `/404.html`, `/favicon.svg`, `/llms.txt`, `/CITATION.cff`) untouched.
 */
export function ensureTrailingSlashPath(pathname: string): string {
    if (!pathname || pathname === "/") return "/";
    if (pathname === "/404") return "/404.html";
    if (pathname.endsWith("/") || FILE_EXTENSION_PATH_RE.test(pathname)) {
        return pathname;
    }
    return `${pathname}/`;
}

/** Returns the base URL with a trailing slash, e.g. "/" or "/my-base/" */
export function getBaseUrl(baseOverride?: string): string {
    const envBase = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL;
    const raw = baseOverride ?? envBase ?? "/";
    return raw.endsWith("/") ? raw : `${raw}/`;
}

/** Returns the base URL without a trailing slash, e.g. "" or "/my-base" */
export function getBasePath(baseOverride?: string): string {
    const url = getBaseUrl(baseOverride);
    return url.endsWith("/") ? url.slice(0, -1) : url;
}

/**
 * Resolves a site-relative href against the configured base URL with canonical
 * trailing-slash formatting on internal directory routes.
 * @example toBaseHref("/calculator") returns "/calculator/" when base is "/"
 * @example toBaseHref("/posts") returns "/my-base/posts/" when base is "/my-base/"
 * @example toBaseHref("/") returns "/my-base/" when base is "/my-base/"
 */
export function toBaseHref(href: string, baseOverride?: string): string {
    if (!href) return getBaseUrl(baseOverride);
    if (href.startsWith("#") || href.startsWith("?") || EXTERNAL_OR_SCHEME_RE.test(href)) {
        return href;
    }

    const baseUrl = getBaseUrl(baseOverride);
    const basePath = getBasePath(baseOverride);
    if (href === "/") return baseUrl;

    const suffixIdx = href.search(/[?#]/);
    const rawPath = suffixIdx === -1 ? href : href.slice(0, suffixIdx);
    const suffix = suffixIdx === -1 ? "" : href.slice(suffixIdx);
    const leadingSlashPath = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
    if (leadingSlashPath === "/") {
        return `${baseUrl}${suffix}`;
    }
    const normalizedPath = ensureTrailingSlashPath(leadingSlashPath);
    return `${basePath}${normalizedPath}${suffix}`;
}

/**
 * Resolves the favicon path to an absolute URL.
 * Handles both external (http/https) and relative paths.
 */
export function resolveFaviconHref(favicon: string, baseOverride?: string): string {
    if (EXTERNAL_OR_SCHEME_RE.test(favicon)) return favicon;
    const baseUrl = getBaseUrl(baseOverride);
    return `${baseUrl}${favicon.replace(/^\//, "")}`;
}
