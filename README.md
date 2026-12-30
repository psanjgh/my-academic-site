# PeiYu Cai | Academic Portfolio & Micromagnetic Calculator

Personal academic website, research portfolio, and open-source micromagnetic simulation workspace of **PeiYu Cai** (PhD Candidate in Condensed Matter Physics at the University of Edinburgh), available at [https://peiyucai.com](https://peiyucai.com).

- **Academic Portfolio (`/` and section routes)**: Bilingual (`en` / `zh-CN`) biographical notes, peer-reviewed publications, conference talks, teaching records, and curriculum vitae focused on computational magnetism and two-dimensional van der Waals spintronics.
- **Micromagnetic & MuMax3 Calculator ([https://peiyucai.com/calculator](https://peiyucai.com/calculator/))**: Browser-local scientific workspace covering SI characteristic length scales, 33 single-source literature presets with DOI provenance, MuMax3 7-smooth cuFFT mesh diagnostics, bidirectional SQUID/VSM magnetometry and atomistic-to-continuum converters, a Web-Worker-isolated finite-thickness axisymmetric skyrmion variational solver, 2D topological spin-texture and tilted Fresnel Lorentz TEM contrast simulation, Kittel FMR and spin-torque tools, 19-code static `.mx3` script auditing, and zero-upload OVF 1.0/2.0 format conversion.

## Tech Stack

- **Framework**: [Astro 7](https://astro.build/) (`output: "static"`, Content Layer `glob` collections with Zod validation, and `<ClientRouter />` View Transitions)
- **Route-Scoped Interactive Island**: `@astrojs/preact` (`preact` + `@preact/signals`) mounted strictly on `/calculator/`, preserving `0 KB` Preact and calculator JavaScript across all non-calculator static routes
- **Concurrency & Code Splitting**: Dedicated Vite ES Web Worker (`skyrmion.worker.ts`) isolating nonlocal Hankel quadrature off the main thread, paired with dynamic `import()` chunk splitting for heavy physics catalogs, parsers, and specialized workspace modules
- **Styling**: [Tailwind CSS v4](https://tailwindcss.com/) via `@tailwindcss/vite`, CSS custom-property light and dark themes (`src/styles/global.css`), and route-scoped calculator styles (`src/components/calculator/final/calc-final.css`)
- **Typography**: Self-hosted `Inter` (with `400` body preload) and `JetBrains Mono` (`@fontsource/inter`, `@fontsource/jetbrains-mono`)
- **Mathematics**: Build-time LaTeX rendering with `remark-math` and `rehype-katex` and conditional KaTeX stylesheet loading (`hasMath`) on math-enabled content routes
- **Discoverability & Citability**: `@astrojs/sitemap`, canonical URLs, Open Graph / Twitter Card metadata, `@id`-linked Schema.org JSON-LD (`WebSite`, `Person`, `ProfilePage`, `WebApplication`, `ScholarlyArticle`, `BreadcrumbList`), Highwire `citation_*` scholarly meta tags, `public/llms.txt`, and `CITATION.cff`
- **Verification**: TypeScript (`astro/tsconfigs/strict`), `@astrojs/check`, and native Node.js TypeScript test suites (`node --test`)

## Directory Structure

```text
.
├── .github/
│   ├── dependabot.yml       # Automated dependency and GitHub Actions update checks
│   └── workflows/ci.yml     # Read-only typecheck and production build verification
├── public/                  # Static root assets (favicon, ogImage, robots.txt, llms.txt, CITATION.cff, Cloudflare _headers, _redirects & .assetsignore)
├── src/
│   ├── assets/              # Central SVG icon loader (icons.ts, icons/*.svg) and optimized portrait image
│   ├── components/
│   │   ├── calculator/final/# Route-scoped Preact calculator island, lazy lab tabs, SVG/Canvas views & calc-final.css
│   │   ├── layout/          # Structural layout components (LeftSidebar, Navbar, RightMain, Footer)
│   │   └── ui/              # Reusable static UI primitives (BaseItemCard, Timeline, Tag, BackLink, Icon)
│   ├── config/              # Site metadata, section toggles, navigation, social links, and theme palettes
│   ├── content/             # Markdown singletons (bio.md, cv.md) and collections (publications, talks, teaching, projects)
│   ├── i18n/                # Bilingual English / Simplified Chinese UI label dictionary
│   ├── layouts/             # BaseLayout, BaseListing, and BaseDetail page templates
│   ├── pages/               # File-based Astro routes (including calculator.astro)
│   ├── styles/              # Layered Tailwind v4 design tokens (global.css) and locale visibility rules (i18n.css)
│   ├── types/               # TypeScript interfaces and CollectionEntry-derived types
│   ├── utils/
│   │   ├── calculator/      # Headless Signals store, unit parser, permalink codec, ES Web Worker bridge, SVG/OVF exporters & tests
│   │   ├── micromag/        # Pure-TS SI micromagnetic physics engine, 33-preset catalog, .mx3 parser, skyrmion solver, topology & tests
│   │   └── *.ts             # Content adapters, Schema.org @graph builders (schema.ts), 404 response, theme, and URL helpers
│   └── content.config.ts    # Content Layer glob loaders and Zod frontmatter schemas
├── CITATION.cff             # Citation File Format (v1.2.0) metadata for academic software citation
├── LICENSE                  # Dual-boundary MIT code license and personal content copyright notice
├── astro.config.mjs         # Astro, unified Markdown/KaTeX, Preact, Vite ES worker, Tailwind v4, and sitemap configuration
├── package.json             # Project scripts, dependencies, and Node.js engine constraint
└── tsconfig.json            # Strict Astro TypeScript configuration
```

## Local Development & Verification

### Prerequisites

- **Node.js** `>= 22.23.4`
- **npm** (uses `package-lock.json`)

### Commands

```bash
# Install dependencies from lockfile
npm ci

# Start local development server (http://localhost:4321)
npm run dev

# Run Astro and TypeScript diagnostics
npm run typecheck

# Run physics engine and calculator unit/architecture tests
node --test

# Build static production output into dist/
npm run build

# Preview the production build locally
npm run preview
```

## Academic Citation

If you use the [Micromagnetic & MuMax3 Calculator](https://peiyucai.com/calculator/) or software modules from this repository in academic publications or teaching, please cite it using the metadata in [`CITATION.cff`](./CITATION.cff) (served directly at `https://peiyucai.com/CITATION.cff`, or via the BibTeX snippet on `/calculator/`), alongside the primary literature DOIs for any referenced material presets.

## Deployment & Continuous Integration

- **Production Hosting**: Deployed as a static site on **Cloudflare Pages** from the `main` branch using the build command `npm run typecheck && npm run build` and output directory `dist`. Security headers, redirect rules, crawler indexes, and asset exclusions are configured in `public/_headers`, `public/_redirects`, `public/robots.txt`, `public/llms.txt`, and `public/.assetsignore`.
- **GitHub Actions CI**: `.github/workflows/ci.yml` runs read-only verification (`npm ci`, `npm run typecheck`, and `npm run build` on Node.js 24) on pushes to `main` and pull requests. It performs no deployment steps so it never conflicts with Cloudflare Pages builds.

## Acknowledgments

The portfolio shell architecture is adapted from [Academic Portfolio Astro](https://github.com/rubzip/academic-portfolio-astro) by Rubén Gijón.

## License & Content Copyright

This repository separates open-source code licensing from personal content ownership (see [`LICENSE`](./LICENSE) for full terms).

- **Source Code & Layout Scripts**: All Astro components, layouts, stylesheets, Preact calculator modules, TypeScript physics utilities, and build configurations are licensed under the **MIT License**.
- **Personal Content & Media**: All biographical text, curriculum vitae records, publication notes, talk abstracts, and teaching descriptions under `src/content/`, together with personal photographs (`src/assets/images/peiyu.jpg` and `public/ogImage.jpg`), are **Copyright (c) 2026-2027 PeiYu Cai. All rights reserved.** They may not be reproduced, redistributed, or repurposed without prior written permission.
