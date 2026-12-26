# PeiYu Cai | Academic Portfolio

Personal academic website and research portfolio of **PeiYu Cai** (PhD Candidate in Condensed Matter Physics at the University of Edinburgh), available at [https://peiyucai.com](https://peiyucai.com).

The site presents bilingual (`en` / `zh-CN`) academic biographical notes, peer-reviewed publications, conference talks, teaching experience, and a curriculum vitae focused on computational magnetism and two-dimensional van der Waals spintronics.

## Tech Stack

- **Framework**: [Astro 7](https://astro.build/) (`output: "static"`, Content Layer `glob` collections with Zod validation, and `<ClientRouter />` View Transitions)
- **Styling**: [Tailwind CSS v4](https://tailwindcss.com/) via `@tailwindcss/vite`, paired with CSS custom-property light and dark themes (`src/styles/global.css`)
- **Typography**: Self-hosted `Inter` (with `400` body preload) and `JetBrains Mono` (`@fontsource/inter`, `@fontsource/jetbrains-mono`)
- **Mathematics**: Build-time LaTeX rendering with `remark-math` and `rehype-katex`, with conditional KaTeX stylesheet loading on pages containing math expressions
- **SEO & Metadata**: `@astrojs/sitemap`, canonical URLs, Open Graph / Twitter metadata, and Schema.org JSON-LD (`Person` and `ScholarlyArticle`)
- **Type Checking**: TypeScript (`astro/tsconfigs/strict`) and `@astrojs/check`

## Directory Structure

```text
.
├── .github/
│   ├── dependabot.yml       # Automated dependency and GitHub Actions update checks
│   └── workflows/ci.yml     # Read-only typecheck and production build verification
├── public/                  # Static root assets (favicon, ogImage, robots.txt, Cloudflare _headers, _redirects & .assetsignore)
├── src/
│   ├── assets/              # Central SVG icon loader (icons.ts, icons/*.svg) and optimized portrait image
│   ├── components/          # Structural layout components (layout/) and reusable UI primitives (ui/)
│   ├── config/              # Site metadata, section toggles, navigation, social links, and theme palettes
│   ├── content/             # Markdown singletons (bio.md, cv.md) and collections (publications, talks, teaching, projects)
│   ├── i18n/                # Bilingual English / Simplified Chinese UI label dictionary
│   ├── layouts/             # BaseLayout, BaseListing, and BaseDetail page templates
│   ├── pages/               # File-based Astro routes
│   ├── styles/              # Layered Tailwind v4 design tokens (global.css) and locale visibility rules (i18n.css)
│   ├── types/               # TypeScript interfaces and CollectionEntry-derived types
│   ├── utils/               # Content adapters, LaTeX math detection, 404 response, theme, and URL helpers
│   └── content.config.ts    # Content Layer glob loaders and Zod frontmatter schemas
├── LICENSE                  # Dual-boundary MIT code license and personal content copyright notice
├── astro.config.mjs         # Astro, unified Markdown/KaTeX, Tailwind v4 Vite plugin, and sitemap configuration
├── package.json             # Project scripts, dependencies, and Node.js engine constraint
└── tsconfig.json            # Strict Astro TypeScript configuration
```

## Local Development & Build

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

# Build static production output into dist/
npm run build

# Preview the production build locally
npm run preview
```

## Deployment & Continuous Integration

- **Production Hosting**: Deployed as a static site on **Cloudflare Pages** from the `main` branch using the build command `npm run typecheck && npm run build` and output directory `dist`. Security headers, redirect rules, and asset exclusions are configured in `public/_headers`, `public/_redirects`, and `public/.assetsignore`.
- **GitHub Actions CI**: `.github/workflows/ci.yml` runs read-only verification (`npm ci`, `npm run typecheck`, and `npm run build` on Node.js 24) on pushes to `main` and pull requests. It performs no deployment steps so it never conflicts with Cloudflare Pages builds.

## Acknowledgments

The site architecture is adapted from [Academic Portfolio Astro](https://github.com/rubzip/academic-portfolio-astro) by Rubén Gijón.

## License & Content Copyright

This repository separates open-source code licensing from personal content ownership (see [`LICENSE`](./LICENSE) for full terms).

- **Source Code & Layout Scripts**: All Astro components, layouts, stylesheets, TypeScript utilities, and build configurations are licensed under the **MIT License**.
- **Personal Content & Media**: All biographical text, curriculum vitae records, publication notes, talk abstracts, and teaching descriptions under `src/content/`, together with personal photographs (`src/assets/images/peiyu.jpg` and `public/ogImage.jpg`), are **Copyright (c) 2026 PeiYu Cai. All rights reserved.** They may not be reproduced, redistributed, or repurposed without prior written permission.
