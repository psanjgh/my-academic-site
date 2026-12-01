import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'zod';

const publications = defineCollection({
    loader: glob({ pattern: "**/*.md", base: "./src/content/publications" }),
    schema: z.object({
        title: z.string(),
        author: z.string().optional(),
        date: z.string().optional(),
        journal: z.string().optional(),
        external_url: z.url().optional(),
        image: z.string().optional(),
        description: z.string().optional(),
        tags: z.array(z.string()).optional(),
        draft: z.boolean().default(false),
    }),
});

const talks = defineCollection({
    loader: glob({ pattern: "**/*.md", base: "./src/content/talks" }),
    schema: z.object({
        title: z.string(),
        date: z.string().optional(),
        event: z.string().optional(),
        external_url: z.url().optional(),
        description: z.string().optional(),
        tags: z.array(z.string()).optional(),
        image: z.string().optional(),
        draft: z.boolean().default(false),
    }),
});

const posts = defineCollection({
    loader: glob({ pattern: "**/*.md", base: "./src/content/posts" }),
    schema: z.object({
        title: z.string(),
        date: z.string().optional(),
        description: z.string().optional(),
        author: z.string().optional(),
        tags: z.array(z.string()).optional(),
        external_url: z.url().optional(),
        image: z.string().optional(),
        draft: z.boolean().default(false),
    }),
});

const teaching = defineCollection({
    loader: glob({ pattern: "**/*.md", base: "./src/content/teaching" }),
    schema: z.object({
        title: z.string(),
        date: z.string().optional(),
        institution: z.string().optional(),
        description: z.string().optional(),
        tags: z.array(z.string()).optional(),
        external_url: z.url().optional(),
        image: z.string().optional(),
        draft: z.boolean().default(false),
    }),
});

const bio = defineCollection({
    loader: glob({ pattern: "bio.md", base: "./src/content" }),
    schema: ({ image }) => z.object({
        name: z.string(),
        avatar: image(),
        shortBio: z.string().optional(),
        shortBio_zh: z.string().optional(),
        institution: z.string().optional(),
    }),
});

const projects = defineCollection({
    loader: glob({ pattern: "**/*.md", base: "./src/content/projects" }),
    schema: z.object({
        title: z.string(),
        date: z.string().optional(),
        description: z.string().optional(),
        tags: z.array(z.string()).optional(),
        external_url: z.url().optional(),
        image: z.string().optional(),
        draft: z.boolean().default(false),
    }),
});

const cv = defineCollection({
    loader: glob({ pattern: "cv.md", base: "./src/content" }),
    schema: z.object({
        name: z.string(),
        title: z.string(),
        experience: z.array(z.object({
            role: z.string(),
            role_zh: z.string().optional(),
            institution: z.string(),
            institution_zh: z.string().optional(),
            period: z.string(),
            period_zh: z.string().optional(),
            description: z.string(),
            description_zh: z.string().optional(),
        })).optional(),
        education: z.array(z.object({
            degree: z.string(),
            degree_zh: z.string().optional(),
            institution: z.string(),
            institution_zh: z.string().optional(),
            period: z.string(),
            period_zh: z.string().optional(),
            thesis: z.string().optional(),
            thesis_zh: z.string().optional(),
            description: z.string().optional(),
            description_zh: z.string().optional(),
        })).optional(),
        awards: z.array(z.object({
            title: z.string(),
            title_zh: z.string().optional(),
            from: z.string(),
            from_zh: z.string().optional(),
            year: z.string(),
            detail: z.string(),
            detail_zh: z.string().optional(),
        })).optional(),
    }),
});

export const collections = {
    'publications': publications,
    'talks': talks,
    'posts': posts,
    'bio': bio,
    'projects': projects,
    'cv': cv,
    'teaching': teaching,
};
