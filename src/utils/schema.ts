/**
 * Build-time Schema.org JSON-LD `@graph` builders (`src/utils/schema.ts`).
 *
 * Emits a cohesive `@id`-linked entity graph across `WebSite`, `Person`,
 * `ProfilePage`, `WebApplication`, `ScholarlyArticle`, and `BreadcrumbList`.
 * Runs strictly during Astro SSG HTML generation (0 B client JavaScript).
 */

import { SITE, SOCIALS } from "../config";
import { ensureTrailingSlashPath } from "./url";

export function resolveSiteOrigin(site?: URL | string): string {
    const raw = site ? site.toString() : SITE.website;
    return raw.endsWith("/") ? raw.slice(0, -1) : raw;
}

export function buildCanonicalUrl(pathname: string, site?: URL | string): string {
    const origin = resolveSiteOrigin(site);
    const cleanPath = ensureTrailingSlashPath(pathname);
    return new URL(cleanPath, `${origin}/`).toString();
}

export function buildPersonEntity(site?: URL | string): Record<string, unknown> {
    const origin = resolveSiteOrigin(site);
    const sameAs = SOCIALS.filter((s) => s.isActive && /^https?:\/\//i.test(s.href)).map(
        (s) => s.href,
    );
    const orcidHref = SOCIALS.find(
        (s) => s.isActive && /^https?:\/\/orcid\.org\//i.test(s.href),
    )?.href;
    const orcidId = orcidHref?.replace(/^https?:\/\/orcid\.org\//i, "").replace(/\/$/, "");

    return {
        "@type": "Person",
        "@id": `${origin}/#person`,
        name: SITE.author,
        alternateName: SITE.authorZh || "蔡培煜",
        url: `${origin}/`,
        image: new URL(SITE.ogImage, `${origin}/`).toString(),
        jobTitle: "PhD Candidate in Condensed Matter Physics",
        affiliation: {
            "@type": "CollegeOrUniversity",
            name: "University of Edinburgh",
            url: "https://www.ed.ac.uk/",
        },
        ...(orcidId
            ? {
                  identifier: {
                      "@type": "PropertyValue",
                      propertyID: "ORCID",
                      value: orcidId,
                      url: `https://orcid.org/${orcidId}`,
                  },
              }
            : {}),
        knowsAbout: [
            "Computational Magnetism",
            "Micromagnetics",
            "MuMax3",
            "2D van der Waals Magnets",
            "Skyrmions",
            "Spintronics",
            "Lorentz Transmission Electron Microscopy",
        ],
        ...(sameAs.length > 0 ? { sameAs } : {}),
        description: SITE.desc,
    };
}

/**
 * Splits semicolon-delimited author strings from publication frontmatter and strips
 * equal-contribution / corresponding-author markers (`†`, `‡`, `*`) for clean
 * Schema.org `Person.name` and Highwire `citation_author` emission.
 */
export function parseScholarlyAuthors(
    rawAuthors: string | undefined,
    fallbackAuthor: string = SITE.author,
): string[] {
    if (!rawAuthors || !rawAuthors.trim()) {
        return [fallbackAuthor];
    }
    const cleaned = rawAuthors
        .split(";")
        .map((a) => a.replace(/[†‡*]/g, "").trim())
        .filter(Boolean);
    return cleaned.length > 0 ? cleaned : [fallbackAuthor];
}

/**
 * Extracts a clean periodical / journal title from formatted citation strings such as:
 * - `"Advanced Materials e20288 (2026) — Journal Cover"` -> `"Advanced Materials"`
 * - `"Advanced Electronic Materials 12(15), e70493 (2026)"` -> `"Advanced Electronic Materials"`
 * - `"ACS Nano 19, 28702–28718 (2025)"` (ASCII hyphen or Unicode en-dash) -> `"ACS Nano"`
 * - `"Physical Review B 112, L041401 (2026)"` -> `"Physical Review B"`
 * - `"2D Materials 13, 015004 (2026)"` -> `"2D Materials"`
 * Returns `undefined` for `arXiv` preprint strings so `citation_journal_title` is never
 * mispopulated with a preprint server identifier.
 */
export function cleanJournalTitle(rawJournal: string | undefined): string | undefined {
    if (!rawJournal) return undefined;
    const trimmedInput = rawJournal.trim();
    if (!trimmedInput || /^arxiv\b/i.test(trimmedInput)) {
        return undefined;
    }

    const cleaned = trimmedInput
        // Strip `(YYYY)` year block and any trailing cover / status note
        .replace(/\s*\(\d{4}\).*$/, "")
        // Strip trailing dash-separated notes when no `(YYYY)` was present
        .replace(/\s+[\u2013\u2014-]\s+.*$/, "")
        // Strip volume/issue + page range or article ID (supports ASCII `-` and Unicode `–` `\u2013`)
        .replace(/[,;:]?\s+\d[\d(),\s\u2013-]*[a-z]?\d+[a-z]?$/i, "")
        // Strip standalone electronic article IDs (e.g. `e20288` or `, e20288`)
        .replace(/[,;:]?\s+e\d+[a-z]?$/i, "")
        .replace(/[,;:]+$/, "")
        .trim();

    return cleaned || undefined;
}

/**
 * Extracts a clean DOI identifier (e.g. `"10.1002/adma.202520288"`) from a `doi.org` URL.
 */
export function extractDoiFromUrl(externalUrl: string | undefined): string | undefined {
    if (typeof externalUrl !== "string") return undefined;
    const match = externalUrl.trim().match(/^https?:\/\/(?:dx\.)?doi\.org\/(.+)$/i);
    return match && match[1] ? match[1].trim() : undefined;
}

export function buildWebSiteEntity(site?: URL | string): Record<string, unknown> {
    const origin = resolveSiteOrigin(site);
    const personId = `${origin}/#person`;
    return {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        url: `${origin}/`,
        name: SITE.title,
        inLanguage: ["en", "zh-CN"],
        author: { "@id": personId },
        publisher: { "@id": personId },
    };
}

export interface BreadcrumbCrumb {
    readonly name: string;
    readonly pathname: string;
}

export function buildBreadcrumbEntity(
    crumbs: readonly BreadcrumbCrumb[],
    pageUrl: string,
    site?: URL | string,
): Record<string, unknown> {
    return {
        "@type": "BreadcrumbList",
        "@id": `${pageUrl}#breadcrumb`,
        itemListElement: crumbs.map((crumb, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: crumb.name,
            item: buildCanonicalUrl(crumb.pathname, site),
        })),
    };
}

export function buildHomeStructuredData(site?: URL | string): Record<string, unknown> {
    const origin = resolveSiteOrigin(site);
    return {
        "@context": "https://schema.org",
        "@graph": [
            buildWebSiteEntity(site),
            buildPersonEntity(site),
            {
                "@type": "ProfilePage",
                "@id": `${origin}/#profilepage`,
                url: `${origin}/`,
                name: SITE.title,
                inLanguage: ["en", "zh-CN"],
                isPartOf: { "@id": `${origin}/#website` },
                mainEntity: { "@id": `${origin}/#person` },
            },
        ],
    };
}

export function buildSectionPageStructuredData(params: {
    readonly title: string;
    readonly description?: string;
    readonly pathname: string;
    readonly site?: URL | string;
}): Record<string, unknown> {
    const origin = resolveSiteOrigin(params.site);
    const pageUrl = buildCanonicalUrl(params.pathname, params.site);
    return {
        "@context": "https://schema.org",
        "@graph": [
            buildWebSiteEntity(params.site),
            buildPersonEntity(params.site),
            {
                "@type": "WebPage",
                "@id": `${pageUrl}#webpage`,
                url: pageUrl,
                name: params.title,
                ...(params.description ? { description: params.description } : {}),
                inLanguage: ["en", "zh-CN"],
                isPartOf: { "@id": `${origin}/#website` },
                about: { "@id": `${origin}/#person` },
                breadcrumb: { "@id": `${pageUrl}#breadcrumb` },
            },
            buildBreadcrumbEntity(
                [
                    { name: "Home", pathname: "/" },
                    { name: params.title, pathname: params.pathname },
                ],
                pageUrl,
                params.site,
            ),
        ],
    };
}

export function buildCalculatorStructuredData(params: {
    readonly name: string;
    readonly alternateName: string;
    readonly description: string;
    readonly softwareVersion: string;
    readonly site?: URL | string;
}): Record<string, unknown> {
    const origin = resolveSiteOrigin(params.site);
    const calcUrl = buildCanonicalUrl("/calculator/", params.site);
    return {
        "@context": "https://schema.org",
        "@graph": [
            buildWebSiteEntity(params.site),
            buildPersonEntity(params.site),
            {
                "@type": "WebApplication",
                "@id": `${calcUrl}#app`,
                name: params.name,
                alternateName: params.alternateName,
                url: calcUrl,
                applicationCategory: "ScienceApplication",
                operatingSystem: "Any",
                browserRequirements: "Modern web browser with JavaScript and ES Web Worker support",
                isAccessibleForFree: true,
                offers: {
                    "@type": "Offer",
                    price: "0",
                    priceCurrency: "USD",
                },
                license: "https://opensource.org/licenses/MIT",
                softwareVersion: params.softwareVersion,
                inLanguage: ["en", "zh-CN"],
                description: params.description,
                author: { "@id": `${origin}/#person` },
                creator: { "@id": `${origin}/#person` },
                isPartOf: { "@id": `${origin}/#website` },
                featureList: [
                    "Micromagnetic characteristic length scales, effective anisotropy, quality factor Q, critical DMI Dc, and chiral stability kappa",
                    "33 single-source literature material presets with DOI provenance across Permalloy, Pt/Co, YIG, Fe3GaTe2, and Fe3GeTe2",
                    "MuMax3 7-smooth cuFFT finite-difference grid diagnostics, neighbor spin-angle checks, and one-click Guided Mesh Repair",
                    "Bidirectional SQUID/VSM magnetometry unit conversion (emu/g, emu/cm^3, mu_B/f.u., A/m, T, G) with 118-element IUPAC molar-mass parser",
                    "Atomistic Heisenberg exchange, DMI, and single-ion anisotropy to continuum micromagnetic parameter mapping",
                    "Web-Worker-isolated finite-thickness axisymmetric skyrmion variational solver with nonlocal Hankel magnetostatics",
                    "2D topological spin-texture visualizer, discrete Berg-Luscher topological charge Q_BL, and tilted Fresnel Lorentz TEM contrast simulator",
                    "Kittel ferromagnetic resonance (FMR), spin-orbit torque (SOT), bulk Zhang-Li spin-transfer torque (STT), and Thiele skyrmion drift calculator",
                    "100% browser-local MuMax3 .mx3 static audit, zero-upload OVF 1.0/2.0 text/binary converter, and .mx3/Markdown/LaTeX/JSON/SVG/PNG exporters",
                ],
            },
            buildBreadcrumbEntity(
                [
                    { name: "Home", pathname: "/" },
                    { name: params.name, pathname: "/calculator/" },
                ],
                calcUrl,
                params.site,
            ),
        ],
    };
}
