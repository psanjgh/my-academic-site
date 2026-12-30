# AGENTS.md

## Environment & Shell
- OS: Windows (Native PowerShell)
- Shell Syntax: Use native PowerShell commands or cross-platform npm scripts; avoid Unix-specific shell chaining (e.g., `&&` in older PowerShell sessions) or POSIX-only binaries.
- Node.js Requirement: >= 22.23.4

## Commands
- `npm run dev` - Start development server
- `npm run build` - Production build
- `npm run preview` - Preview production build
- `npm run typecheck` - Run `astro check` type diagnostics
- `node --test` - Run native Node.js TypeScript unit and bundle-architecture tests (`src/utils/micromag/__tests__/` and `src/utils/calculator/__tests__/`)

## Architecture
- **Barrel Files:** `src/config/index.ts`, `src/types/index.ts` (always maintain clean exports when adding new types or config objects).
- **Content:** `src/content/` - Singleton entries: `bio.md`, `cv.md`; Subdirectories: `publications/`, `projects/`, `talks/`, `teaching/` (validated in `src/content.config.ts` with `draft` support).
- **Config:** `src/config/` - `site.ts` (`SITE` incl. `verification`, `THEME_CONFIG`, `ANALYTICS`), `pages.ts` (`PAGES`, `PAGES_ZH`), `navigation.ts` (`NAV_LINKS`), `social.ts` (`SOCIALS`, `SOCIAL_ICONS`), `themes.ts` (`THEMES`).
- **Types:** `src/types/` - `content.ts` (`ContentCollectionName`, `AnyContentEntry`), `display.ts` (`ListingItem`, `DetailItem`), `config.ts`, `themes.ts`.
- **Calculator & Physics Modules:** `src/pages/calculator.astro` mounts `src/components/calculator/final/CalcFinalApp.tsx` (`calc-final.css`), backed by headless state/exporters/worker bridges in `src/utils/calculator/` and pure-TS SI physics kernels in `src/utils/micromag/` (`skyrmion.worker.ts` runs `skyrmionVariational.ts` + `bessel.ts` off the main thread).
- **SEO, Schema & Public Assets:** `src/utils/schema.ts` builds `@id`-linked Schema.org JSON-LD graphs and scholarly citation metadata at build time; static crawler/citation metadata lives in `public/robots.txt`, `public/llms.txt`, and root `CITATION.cff` (mirrored byte-for-byte to `public/CITATION.cff`).
- **Styles & i18n:** `src/styles/global.css` (theme colors and base styles), `src/styles/i18n.css` (`en` / `zh-CN` visibility toggle), `src/components/calculator/final/calc-final.css` (`.cf-root`-scoped calculator tokens), `src/i18n/translations.ts` (UI dictionary).
- **Assets:** `src/assets/icons.ts` (`src/assets/icons/*.svg` central icon mappings) and `src/assets/images/` (images optimized via `astro:assets`).

## Key Constraints & Coding Standards
- **Visual Design Reference:** Read `DESIGN-GUIDE.md` only when modifying visual styles, themes, or layout components.
- **No `<style>` in `.astro` files:** Use Tailwind utility classes directly in templates or maintain shared styles in `src/styles/global.css` (calculator island styles stay scoped under `.cf-root` in `src/components/calculator/final/calc-final.css`).
- **Tailwind v4 Cascade Layers:** All base element and component rules in `src/styles/global.css` MUST stay inside `@layer base` or `@layer components` (never add unlayered element or spacing utility overrides).
- **Static First & View Transitions:** Default to pure HTML/CSS with lightweight `<script>` tags rather than external UI framework islands; preserve `data-theme` and `lang` on `ev.newDocument.documentElement` in `astro:before-swap` for `<ClientRouter />`. Scoped exception: `@astrojs/preact` (`client:load` with `preact` + `@preact/signals`) is authorized exclusively on the `/calculator` route, preserving `0 KB` UI framework or calculator JS across all other static routes.
- **Calculator Bundle Splitting & Web Worker Isolation:** Never use runtime barrel imports from `src/utils/micromag/index.ts` or `src/utils/micromag/presets.ts` (`import type` is permitted under `verbatimModuleSyntax: true`); import synchronous Stage 1 physics modules (`constants.ts`, `types.ts`, `units.ts`, `demag.ts`, `core.ts`) by direct file path, lazy-load secondary and Stage 2 kernels (`materialsExplorer.ts`, `diagnostics.ts`, `experiment.ts`, `topology.ts`, `ovfPost.ts`, `codegen.ts`, specialized lab views) via dynamic `import()`, and run `skyrmionVariational.ts` + `bessel.ts` exclusively inside a standalone Vite ES Web Worker (`skyrmion.worker.ts`, never `?worker&inline`).
- **Two-Column Layout:** Maintain the structural split: Left sidebar (sticky profile) and Right main container (scrollable `<main>` content).
- **Theme Configuration:** All appearance changes must reference `THEME_CONFIG` in `src/config/site.ts`.
- **Tool Usage & Inspection:** Use internal workspace search and file reading tools to inspect repository code. Do not run terminal discovery cmdlets (`Get-ChildItem`, `Select-String`, `Get-Content`, `dir`) purely to read or search files; reserve terminal execution strictly for project scripts (`npm run build`, `npm run typecheck`, `npm run dev`, `node --test`).

## Content Authoring Rules
- Inspect existing `.md` files and `src/content.config.ts` (`src/types/content.ts`) to mirror frontmatter fields and ISO `YYYY-MM-DD` date formatting before creating new entries.
- Keep author strings compatible with `src/utils/adapters.ts` (`PeiYu Cai` / `PeiYu Cai†`), store CV/bio Chinese translations in frontmatter `*_zh` fields (never hardcoded JS lookup maps), and format chemical/symmetry subscripts as plain ASCII in titles/frontmatter, semantic HTML `<sub>`/`<sup>` on math-free pages (`bio.md`, `cv.md`, `calculator.astro`) to avoid loading KaTeX, or KaTeX `$...$` in math-enabled publication prose (never Unicode subscripts).
- Never run `git commit` or destructive git commands; present generated content for user verification.

## Build & Tech Stack Notes
- Hosted on **Cloudflare Pages** (Node 24, build command: `npm run typecheck && npm run build`, read-only CI in `.github/workflows/ci.yml`); security headers, redirects, and asset exclusions live in `public/_headers`, `public/_redirects`, and `public/.assetsignore`.
- Tailwind CSS v4 is bundled via `@tailwindcss/vite` (no `tailwind.config.js` exists).
- LaTeX math is rendered at build time using `remark-math` and `rehype-katex`; KaTeX stylesheet is loaded conditionally via `BaseLayout`'s `hasMath` prop.
- Analytics provider: GA4 (`ga4Id`), configured in `src/config/site.ts` with query/hash parameters stripped from `page_location`, `page_path`, and same-origin `page_referrer` (plus pre-`gtag.js` native `history.replaceState` on permalink updates) so shareable `/calculator/` permalinks never transmit user parameters.
