// @ts-check
import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { SITE, PAGES } from './src/config';

// https://astro.build/config
export default defineConfig({
  markdown: {
    processor: unified({
      remarkPlugins: [remarkMath],
      rehypePlugins: [rehypeKatex],
    }),
  },
  build: {
    inlineStylesheets: 'auto'
  },
  vite: {
    plugins: [tailwindcss()],
  },
  
  // Site URL
  site: SITE.website, 
  
  // Base path (use '/' for root)
  base: '/', 
  
  // Force static output
  output: 'static',

  integrations: [
    sitemap({
      filter: (page) => {
        const pathname = new URL(page).pathname;
        if (PAGES.tags.isActive === false && (pathname === '/tags' || pathname.startsWith('/tags/'))) return false;
        if (PAGES.projects.isActive === false && (pathname === '/projects' || pathname.startsWith('/projects/'))) return false;
        if (PAGES.blog.isActive === false && (pathname === '/posts' || pathname.startsWith('/posts/'))) return false;
        if (PAGES.publications.isActive === false && (pathname === '/publications' || pathname.startsWith('/publications/'))) return false;
        if (PAGES.talks.isActive === false && (pathname === '/talks' || pathname.startsWith('/talks/'))) return false;
        if (PAGES.teaching.isActive === false && (pathname === '/teaching' || pathname.startsWith('/teaching/'))) return false;
        if (PAGES.cv.isActive === false && (pathname === '/cv' || pathname.startsWith('/cv/'))) return false;
        return true;
      },
    }),
  ],
});