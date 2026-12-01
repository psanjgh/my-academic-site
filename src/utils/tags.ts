import { getCollection } from 'astro:content';
import { PAGES } from '../config';
import type { AnyContentEntry, ContentCollectionName } from '../types';

async function getActiveCollections(): Promise<Record<ContentCollectionName, AnyContentEntry[]>> {
    const collections: Record<ContentCollectionName, AnyContentEntry[]> = {
        publications: [],
        talks: [],
        projects: [],
        posts: [],
        teaching: [],
    };
    const map: Record<ContentCollectionName, keyof typeof PAGES> = {
        publications: 'publications',
        talks: 'talks',
        projects: 'projects',
        posts: 'blog',
        teaching: 'teaching',
    };

    for (const [col, pageKey] of Object.entries(map) as [ContentCollectionName, keyof typeof PAGES][]) {
        if (PAGES[pageKey]?.isActive !== false) {
            try {
                collections[col] = await getCollection(col, ({ data }) => !data.draft);
            } catch {
                collections[col] = [];
            }
        }
    }
    return collections;
}

export function slugifyTag(tag: string): string {
    return tag
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-');
}

export async function getAllTags() {
    const { publications, talks, projects, posts, teaching }
        = await getActiveCollections();

    const allEntries = [...publications, ...talks, ...projects, ...posts, ...teaching];
    const tags: Record<string, { name: string; count: number }> = {};

    allEntries.forEach(entry => {
        const entryTags = (entry.data as any).tags || [];
        entryTags.forEach((tag: string) => {
            const slug = slugifyTag(tag);
            const display = tag.trim().toLowerCase();
            if (slug) {
                if (!tags[slug]) {
                    tags[slug] = { name: display, count: 0 };
                }
                tags[slug].count += 1;
            }
        });
    });

    return Object.entries(tags)
        .map(([slug, { name, count }]) => ({ name, slug, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export async function getContentByTag(tag: string): Promise<AnyContentEntry[]> {
    const targetSlug = slugifyTag(tag);

    const { publications, talks, projects, posts, teaching }
        = await getActiveCollections();

    const filterFn = (entry: AnyContentEntry) => {
        const entryTags = entry.data.tags || [];
        return entryTags.some((t: string) => slugifyTag(t) === targetSlug);
    };

    return [
        ...publications.filter(filterFn),
        ...talks.filter(filterFn),
        ...projects.filter(filterFn),
        ...posts.filter(filterFn),
        ...teaching.filter(filterFn),
    ].sort((a, b) => {
        const dateA = new Date(a.data.date || 0);
        const dateB = new Date(b.data.date || 0);
        return dateB.getTime() - dateA.getTime();
    });
}
