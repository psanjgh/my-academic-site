import type { PageConfig, PagesConfig } from "../types";

const pages: Record<string, PageConfig> = {
    home: {
        title: "About Me",
        subtitle: "",
        description: "PeiYu Cai is a University of Edinburgh PhD researcher specializing in computational magnetism, 2D van der Waals spintronics, and skyrmion dynamics.",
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
        description: "Free browser-local MuMax3 & micromagnetic calculator: exchange length, DMI, 7-smooth cuFFT mesh audit, SQUID emu/g converter, skyrmion solver & OVF tools.",
        isActive: true,
    },
};

// Chinese translations (kept separate so PagesConfig type stays unchanged)
export const PAGES_ZH: Record<string, { title: string; subtitle: string; description?: string }> = {
    home: {
        title: "关于我",
        subtitle: "",
        description: "蔡培煜，英国爱丁堡大学凝聚态物理学博士研究生，专注于计算磁学、二维范德瓦尔斯自旋电子学与斯格明子动力学研究。",
    },
    publications: {
        title: "学术论文",
        subtitle: "同行评审研究论文与学术发表。",
        description: "蔡培煜发表的同行评审学术论文，涵盖二维范德瓦尔斯磁性材料与拓扑自旋动力学研究。",
    },
    talks: {
        title: "学术报告与讲座",
        subtitle: "受邀报告、研讨会与学术会议演讲。",
        description: "蔡培煜在 MMM 2026、INTERMAG 2026、IEEE ATC-ATG 2025 与 VAMPIRE Workshop 等国际学术会议上的口头报告与海报展示。",
    },
    projects: { title: "代码与项目", subtitle: "开源贡献与技术实验。" },
    teaching: {
        title: "教学活动",
        subtitle: "课程教学与教育实践。",
        description: "蔡培煜在英国爱丁堡大学与美国中佛罗里达大学本科物理课程及计算物理实验课中的教学经历。",
    },
    cv: {
        title: "个人简历",
        subtitle: "学术背景与职业经历。",
        description: "蔡培煜的学术简历，包含教育背景、科研与助教经历、高性能计算与微磁学模拟技能及获奖情况。",
    },
    calculator: {
        title: "微磁学与 MuMax3 仿真计算器",
        subtitle: "特征尺度、7-Smooth 网格诊断、手性自旋织构求解与本地 OVF 格式转换",
        description: "纯浏览器端微磁学与 MuMax3 仿真计算器：集成交换长度、DMI、cuFFT 7-Smooth 网格诊断、SQUID 磁矩换算、有限厚度斯格明子变分求解、FMR 与本地 OVF 转换。",
    },
};

export const PAGES: PagesConfig = pages;