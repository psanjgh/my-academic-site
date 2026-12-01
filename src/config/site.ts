import type { SiteConfig, ThemeConfig, SettingsConfig, UmamiAnalyticsConfig, AnalyticsConfig } from "../types";

export const SITE: SiteConfig = {
    website: "https://peiyucai.com",
    author: "PeiYu Cai",
    desc: "PeiYu Cai is a University of Edinburgh PhD researcher specializing in computational magnetism, 2D van der Waals spintronics, and skyrmion dynamics.",
    title: "PeiYu Cai | Academic Portfolio",
    ogImage: "ogImage.jpg",
    favicon: "/favicon.svg",
    lang: "en",
    twitterCard: "summary",
    verification: {
        google: "b5hHB0OZs694Q5cXDGtyvP9ZxBD8a-Q6LKr5KHpquRk",
        bing: "3B9C5301A5EF4E636BA7E8FB07F11AB4",
    },
};

export const THEME_CONFIG: ThemeConfig = {
    lightAndDark: true,
    themeLight: "light_default",
    themeDark: "dark_notepad",
};

export const SETTINGS: SettingsConfig = {
    showRSSInFooter: false,
};

const umami: UmamiAnalyticsConfig = {
    websiteId: "", // e.g., 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'
    src: "https://cloud.umami.is/script.js", // Default Umami cloud script URL
}

export const ANALYTICS: AnalyticsConfig = {
    // Google Analytics 4 Measurement ID (e.g., 'G-XXXXXXXXXX')
    ga4Id: "G-18Z4J607QE",
    // Umami Analytics configuration
    umami: umami
};
