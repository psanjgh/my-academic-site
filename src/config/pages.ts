import type { PageConfig, PagesConfig } from "../types";

const pages: Record<string, PageConfig> = {
    home: {
        title: "About Me",
        subtitle: "",
        isActive: true,
    },
    blog: {
        title: "Blog",
        subtitle: "Thoughts on physics, philosophy, and music.",
        isActive: false,
    },
    publications: {
        title: "Publications",
        subtitle: "A collection of research papers and scientific articles.",
        description: "Peer-reviewed publications by PeiYu Cai: 9 articles in Nature Communications, Advanced Materials, and ACS Nano on 2D magnets and spin dynamics.",
        isActive: true,
    },
    talks: {
        title: "Talks & Presentations",
        subtitle: "Public lectures, colloquia, and conference presentations.",
        description: "Conference oral presentations, posters, and invited workshops by PeiYu Cai, including MMM 2026, INTERMAG 2026, IEEE ATC-ATG 2025, and VAMPIRE Workshop.",
        isActive: true,
    },
    projects: {
        title: "Code & Projects",
        subtitle: "Open source contributions and technological experiments.",
        isActive: false,
    },
    teaching: {
        title: "Teaching",
        subtitle: "Academic courses and educational materials.",
        description: "Physics workshop teaching and learning assistant experience by PeiYu Cai across undergraduate courses at the University of Edinburgh and UCF.",
        isActive: true,
    },
    tags: {
        title: "Tags",
        subtitle: "Explore content by topic.",
        isActive: false,
    },
    cv: {
        title: "Curriculum Vitae",
        subtitle: "Academic and professional history.",
        description: "Curriculum vitae of PeiYu Cai covering physics education, research and teaching appointments, HPC and micromagnetic simulation skills, and awards.",
        isActive: true,
    },
};

// Chinese translations (kept separate so PagesConfig type stays unchanged)
export const PAGES_ZH: Record<string, { title: string; subtitle: string }> = {
    home: { title: "关于我", subtitle: "" },
    blog: { title: "博客", subtitle: "关于物理、哲学与音乐的思考。" },
    publications: { title: "学术论文", subtitle: "同行评审研究论文与学术发表。" },
    talks: { title: "学术报告与讲座", subtitle: "受邀报告、研讨会与学术会议演讲。" },
    projects: { title: "代码与项目", subtitle: "开源贡献与技术实验。" },
    teaching: { title: "教学活动", subtitle: "课程教学与教育实践。" },
    tags: { title: "标签", subtitle: "按主题浏览内容。" },
    cv: { title: "个人简历", subtitle: "学术背景与职业经历。" },
};

export const PAGES: PagesConfig = pages;