import type { PageConfig, PagesConfig } from "../types";

const pages: Record<string, PageConfig> = {
    home: {
        title: "About Me",
        subtitle: "",
        isActive: true,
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
    cv: {
        title: "Curriculum Vitae",
        subtitle: "Academic and professional history.",
        description: "Curriculum vitae of PeiYu Cai covering physics education, research and teaching appointments, HPC and micromagnetic simulation skills, and awards.",
        isActive: true,
    },
    calculator: {
        title: "Micromagnetic & MuMax3 Calculator",
        subtitle: "Characteristic scales, 7-smooth mesh, chiral solvers & OVF tools",
        description: "Interactive micromagnetic and MuMax3 simulation calculator by PeiYu Cai: characteristic scales, 33 literature presets, 7-smooth cuFFT mesh diagnostics, finite-thickness skyrmion variational solver, tilted Fresnel L-TEM, and zero-upload OVF format converter.",
        isActive: true,
    },
};

// Chinese translations (kept separate so PagesConfig type stays unchanged)
export const PAGES_ZH: Record<string, { title: string; subtitle: string; description?: string }> = {
    home: { title: "关于我", subtitle: "" },
    publications: { title: "学术论文", subtitle: "同行评审研究论文与学术发表。" },
    talks: { title: "学术报告与讲座", subtitle: "受邀报告、研讨会与学术会议演讲。" },
    projects: { title: "代码与项目", subtitle: "开源贡献与技术实验。" },
    teaching: { title: "教学活动", subtitle: "课程教学与教育实践。" },
    cv: { title: "个人简历", subtitle: "学术背景与职业经历。" },
    calculator: {
        title: "微磁学与 MuMax3 仿真计算器",
        subtitle: "特征尺度、7-Smooth 网格诊断、手性自旋织构求解与本地 OVF 格式转换",
        description: "蔡沛宇 (PeiYu Cai) 开发的交互式微磁学与 MuMax3 仿真计算器：涵盖微磁特征尺度、33 组文献材料预设、cuFFT 7-Smooth 网格诊断、有限厚度斯格明子变分求解、倾角 Fresnel L-TEM 像模拟及零上传纯浏览器端 OVF 格式转换。",
    },
};

export const PAGES: PagesConfig = pages;