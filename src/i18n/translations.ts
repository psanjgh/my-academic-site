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
  "nav.cv": { en: "CV", zh: "简历" },
  "nav.calculator": { en: "Micromag Calc", zh: "微磁计算器" },
  "back.publications": { en: "Go back to publications", zh: "返回学术论文" },
  "back.talks": { en: "Go back to talks", zh: "返回学术报告" },
  "back.teaching": { en: "Go back to teaching", zh: "返回教学活动" },
  "back.projects": { en: "Go back to projects", zh: "返回代码与项目" },
  "action.external": { en: "View external", zh: "查看外部链接" },
  "action.readPaper": { en: "Read Paper ↗", zh: "阅读论文 ↗" },
  "action.viewSlides": { en: "View Slides ↗", zh: "查看报告 ↗" },
  "action.coursePage": { en: "Course Page ↗", zh: "课程页面 ↗" },
  "action.viewExternal": { en: "View external ↗", zh: "查看外部链接 ↗" },
} as const;
