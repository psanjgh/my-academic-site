/**
 * Lightweight i18n dictionary for UI text.
 * For bio and CV content, bilingual text is embedded directly in the Markdown
 * and toggled via CSS (html[lang] selectors).
 */

export const UI = {
  "nav.about": { en: "About", zh: "关于" },
  "nav.publications": { en: "Publications", zh: "学术论文" },
  "nav.talks": { en: "Talks", zh: "学术报告" },
  "nav.teaching": { en: "Teaching", zh: "教学" },
  "nav.projects": { en: "Code", zh: "代码" },
  "nav.posts": { en: "Blog", zh: "博客" },
  "nav.cv": { en: "CV", zh: "简历" },
  "nav.tags": { en: "Tags", zh: "标签" },
} as const;
