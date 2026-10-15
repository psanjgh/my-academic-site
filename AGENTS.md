# AGENTS.md

## Environment & Shell
- OS: Windows (Native PowerShell)
- Shell Syntax: Use native PowerShell commands or cross-platform npm scripts; avoid Unix-specific shell chaining (e.g., `&&` in older PowerShell sessions) or POSIX-only binaries.
- Node.js Requirement: >= 22.12.0

## Commands
- `npm run dev` - Start development server
- `npm run build` - Production build
- `npm run preview` - Preview production build
- `npm run typecheck` - Run `astro check` type diagnostics

## Architecture
- **Barrel Files:** `src/config/index.ts`, `src/types/index.ts` (always maintain clean exports when adding new types or config objects).
- **Content:** `src/content/` - Subdirectories: `posts/`, `publications/`, `projects/`, `talks/`, `teaching/`.
- **Config:** `src/config/` - `site.ts` (SITE, THEME_CONFIG, SETTINGS, ANALYTICS), `pages.ts` (PAGES), `navigation.ts` (NAV_LINKS), `social.ts` (SOCIALS), `themes.ts`.
- **Types:** `src/types/` - `content.ts` (Bio, CVItem, etc.), `display.ts` (ListingItem, DetailItem), `config.ts`, `themes.ts`.
- **Styles:** `src/styles/global.css` - Theme colors and base styles.
- **Assets:** `src/assets/icons.ts` - Central icon mappings.

## Key Constraints & Coding Standards
- **No `<style>` in `.astro` files:** Use Tailwind utility classes directly in templates or maintain shared styles in `src/styles/global.css`.
- **Static First:** Default to pure HTML/CSS. Use standard `<script>` tags for lightweight interactions (e.g., theme toggle) rather than importing external UI framework islands.
- **Two-Column Layout:** Maintain the structural split: Left sidebar (sticky profile) and Right main container (scrollable content).
- **Theme Configuration:** All appearance changes must reference `THEME_CONFIG` in `src/config/site.ts`.
- **Tool Usage & Inspection:** Use internal workspace search and file reading tools to inspect repository code. Do not run terminal discovery cmdlets (`Get-ChildItem`, `Select-String`, `Get-Content`, `dir`) purely to read or search files; reserve terminal execution strictly for project scripts (`npm run build`, `npm run typecheck`, `npm run dev`).

## Content Authoring Rules
- Inspect existing `.md` files and `src/types/content.ts` to mirror frontmatter fields and date formatting before creating new entries.
- Never run `git commit` or destructive git commands; present generated content for user verification.

## Build & Tech Stack Notes
- Tailwind CSS v4 is bundled via `@tailwindcss/vite` (no `tailwind.config.js` exists).
- LaTeX math is rendered at build time using `remark-math` and `rehype-katex`.
- Analytics providers: GA4 (`ga4Id`) and Umami (`umami.websiteId`), configured in `src/config/site.ts`.