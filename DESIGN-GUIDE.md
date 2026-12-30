# DESIGN-GUIDE.md

## Design Philosophy

Core aesthetic principles are **clean, minimal, and content-first**. The design never competes with the content; every element exists to serve readability.

Inspired by [AstroPaper](https://github.com/satnaing/astro-paper).

---

## Unified CSS Class System

All styles are defined in `src/styles/global.css`. No inline `<style>` allowed in components.

### Typography Classes
| Class | Description |
|-------|-------------|
| `title-md` | Subsection (1.1rem, 700) |
| `body` | Body text (0.95rem, 1.65 line-height) |
| `body-sm` | Small text (0.85rem) |
| `body-xs` | Tiny text (0.75rem) |

### Layout Classes
| Class | Description |
|-------|-------------|
| `container-narrow` | Max-width 800px |
| `page-header` / `page-title` / `page-subtitle` | Page header block, 1.5rem 800-weight heading, and muted subtitle |
| `section` / `section-title` | Section wrapper and 1.2rem 700-weight heading |
| `item-list` | Vertical card stack (`gap: 2rem`) |

### Component Classes
| Class | Description |
|-------|-------------|
| `card` | List item container |
| `card-title` | Title link with hover effect |
| `card-meta` | Metadata row with opacity |
| `card-fields` | Stacked metadata fields with icons |
| `card-desc` | Description with 2-line clamp |
| `card-link` | External link button |
| `tag` | Minimal accent-colored badge |
| `btn-icon` | Icon-only circular button |
| `social-link` | Social icon links |
| `link` | Text link with underline |
| `back-link` | Muted back-navigation link |

### Layout Section Classes
| Class | Description |
|-------|-------------|
| `skip-link` | Off-screen keyboard skip-to-content link revealed on focus |
| `sidebar` | 280px sticky profile sidebar |
| `sidebar-avatar` | 160px circular avatar (112px tablet, 80px mobile) |
| `sidebar-name` | Name heading (`<p>`) |
| `sidebar-info` | Institution/info text |
| `sidebar-bio` | Short bio text |
| `navbar` | Top navigation bar |
| `nav-links` | Nav link list |
| `nav-link` | Nav link with active indicator |
| `nav-tool-item` / `nav-tool-pill` | Left-divider container and 1px accent-bordered pill for the `/calculator/` navbar tool link |
| `main-content` | Right content area wrapper |
| `main-body` | Content padding container (`<main>`) |
| `footer` | Site footer |

### Prose Classes
| Class | Description |
|-------|-------------|
| `prose` | Main content wrapper |
| `prose h1/h2/h3` | Heading styles |
| `prose p` | Paragraph styling |
| `prose ul/ol` | List styling with accent markers |
| `prose code` | Inline code styling |
| `prose pre` | Code block with border |
| `prose img` | Image styling |
| `prose blockquote` | Quote styling |
| `prose hr` | Horizontal divider |

---

## Layout

### 2-Column Structure (Primary)
- **Left Sidebar:** Sticky profile with name, institution, social links, short bio. Width 280px desktop.
- **Right Main:** Scrollable `<main>` content area. Max-width 800px for optimal reading line length.
- **Responsive:** Sidebar collapses to top header on mobile/tablet.

### Spacing (Compact)
- Vertical whitespace between sections: 2rem
- Items in lists separated by 2rem gaps
- Paragraphs use tighter line-height (1.65-1.7)

---

## Color

### Principles (AstroPaper-inspired)
- **Monochromatic base:** Let content breathe. No competing colors.
- **Accent = function:** Use accent only for hover states, active links, and subtle highlights.
- **One accent color per theme:** Never use multiple accent colors together.

### Theme System
- Themes configured in `src/config/themes.ts` - unified `THEMES` object with `isDark` flag
- Each theme defines 6 tokens: `background`, `foreground`, `accent`, `muted`, `border`, `surface`
- Theme resolution is centralized in `src/utils/theme.ts` (`resolveThemes`, `themeToCSSVars`)
- Theme custom properties (`--lightBg`, `--darkBg`, etc.) are injected once on `<html style={...}>` in `src/layouts/BaseLayout.astro` and mapped to `:root` / `[data-theme="dark"]` inside `src/styles/global.css`
- Users select active light/dark themes via `src/config/site.ts` (`THEME_CONFIG.themeLight`, `THEME_CONFIG.themeDark`)

### Contrast (non-negotiable)
- Primary body text (`foreground` on `background`) must pass **`>= 7:1` (WCAG AAA)** in both light and dark modes.
- UI `accent` and `muted` tokens must pass **`>= 4.5:1` (WCAG AA)** against `background` in both light and dark modes.

---

## Typography

### Font Stack
- **UI/Body/Headings/Tags/Metadata:** Inter (Latin subset via `@fontsource/inter`, `400` weight preloaded in `BaseLayout.astro`)
- **Inline & Block Code:** JetBrains Mono (Latin subset via `@fontsource/jetbrains-mono`)
- Self-hosted via Fontsource packages (no external font requests)

### Hierarchy
- **Page title (`h1` / `.page-title`):** 1.5rem, font-weight 800, letter-spacing -0.02em, line-height 1.2
- **Section heading (`h2` / `.section-title` / `.prose h2`):** 1.25rem base (`1.2rem` in sections/prose), font-weight 700 (bottom border added locally on `/cv/` via `border-b border-border`)
- **Body text:** 0.95rem (1rem in `.prose`), line-height 1.65-1.7, opacity 0.92

---

## UI Components

### Flat Design
- **NO drop shadows.** Ever.
- **NO glassmorphism.**
- NO heavy gradients.
- Separation = 1px solid border OR subtle background variation.
- **Subtle border-radius:** 0.25rem on cards and code blocks

### Links
- Underline with 4px offset.
- Hover: color shifts to accent, full opacity.
- Transition: 0.2s ease.

### Buttons
- Flat, no shadows.
- Hover: subtle border/color change.
- Icon buttons use 50% border-radius.

### Icons
- Outline style (Lucide/Tabler style).
- stroke-width: 1.5px.
- Sizes: 24px (standard).

### Route-Scoped Calculator Conventions (`/calculator/`)
- **Strict CSS Isolation:** Calculator-specific styles live in `src/components/calculator/final/calc-final.css` and are scoped strictly under `.cf-root` (and `.cf-page-shell` / `.cf-reference-notes` for locale toggling and static reference cards) so `0 KB` of calculator CSS loads on non-calculator pages.
- **3-Tier Flat Surface Hierarchy:** Preserves the zero-shadow 1px-border aesthetic via `--cf-card-bg` (elevated inputs/cards) and `--cf-well-bg` (recessed headers/decks) paired with `var(--background)` across both light and dark themes at WCAG AA/AAA contrast.
- **Scientific & Numeric Typography:** Live numeric inputs, KPI readouts, and A/B deltas enforce `tabular-nums lining-nums` (`.cf-input`, `.cf-kpi-value`, `.cf-tabular`, `.cf-delta`); mathematical symbols use 1.05x screen-hinted serif italic `<var>` tokens (`.cf-math-var`); `.mx3` scripts use `JetBrains Mono` inside zero-horizontal-scroll soft-wrapped logical-line grids (`.cf-mx3-softwrap-shell`).
- **Optional Wide Shell:** `[data-calculator-shell="true"]` defaults to `max-w-6xl` and expands cleanly when Wide Layout is toggled on `/calculator/`, restoring `max-w-6xl` on `astro:before-swap` for zero-jump View Transitions.

---

## Accessibility

- **Focus rings:** Visible dashed outline for keyboard navigation.
- **Reduced motion:** Respect `prefers-reduced-motion` media query.
- **Alt text:** Required for all images.
- **Semantic landmarks & language tags:** `<main>` wraps primary page content; `.lang-en` and `.lang-zh` blocks carry explicit `lang="en"` and `lang="zh-CN"` attributes.

---

## Implementation Notes

- **Cloudflare Pages Deployment:** Build command `npm run typecheck && npm run build`; security headers, redirects, and asset exclusions live in `public/_headers`, `public/_redirects`, and `public/.assetsignore`.
- **No `<style>` in `.astro` files.** All styles live in `src/styles/global.css` or via Tailwind utility classes.
- **Tailwind v4 & Cascade Layers:** Bundled via `@tailwindcss/vite` (no `tailwind.config.js`). Custom rules in `src/styles/global.css` are scoped inside `@layer base` and `@layer components` so `@layer utilities` always takes precedence cleanly.
- Use CSS variables (e.g., `var(--foreground)`, `var(--accent)`) for theming.

---

## Directory Overview

```
public/              Static root files (favicon, ogImage, robots.txt, llms.txt, CITATION.cff, _headers, _redirects, .assetsignore)
CITATION.cff         Citation File Format metadata for academic software citation
src/
├── assets/          Central SVG icon registry (icons.ts) & astro:assets images
├── components/
│   ├── calculator/  Route-scoped Preact calculator views & .cf-root stylesheet (final/calc-final.css)
│   ├── layout/      Layout sections (LeftSidebar, Navbar, RightMain, Footer)
│   └── ui/          Reusable static UI primitives
├── config/          Site, theme, navigation, page, and social configuration (barrel-exported)
├── content/         Markdown singletons (bio.md, cv.md) & content collections
├── i18n/            Bilingual UI label dictionary
├── layouts/         BaseLayout, BaseListing, and BaseDetail page shells
├── pages/           Astro file-based routes (including calculator.astro)
├── styles/          Layered Tailwind v4 design system (global.css) & language toggle (i18n.css)
├── types/           TypeScript interfaces & CollectionEntry-derived types (barrel-exported)
└── utils/           Pure-TS micromag physics (micromag/), headless calculator store/worker (calculator/), Schema.org builders (schema.ts), adapters, theme, and URL utilities
```
