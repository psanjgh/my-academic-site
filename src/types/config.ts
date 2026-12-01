export interface SiteVerificationConfig {
    google?: string;
    bing?: string;
}

export interface SiteConfig {
    website: string;
    author: string;
    desc: string;
    title: string;
    ogImage: string;
    favicon: string;
    lang: string;
    twitterCard?: "summary" | "summary_large_image";
    verification?: SiteVerificationConfig;
}

export interface ThemeConfig {
    lightAndDark: boolean;
    themeLight: string;
    themeDark: string;
}

export interface SettingsConfig {
    showRSSInFooter: boolean;
}

export interface UmamiAnalyticsConfig {
    websiteId: string;
    src: string;
}

export interface AnalyticsConfig {
    ga4Id?: string;
    umami?: UmamiAnalyticsConfig;
}

export interface NavLink {
    href: string;
    label: string;
    isActive: boolean;
}

export interface SocialLink {
    name: string;
    href: string;
    linkTitle: string;
    isActive: boolean;
}

export interface PageConfig {
    title: string;
    subtitle: string;
    description?: string;
    isActive: boolean;
}

export type PagesConfig = Record<string, PageConfig>;