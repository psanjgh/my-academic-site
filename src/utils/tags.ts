import { getCollection } from 'astro:content';
import { PAGES } from '../config';

async function getActiveCollections() {
    const collections: Record<string, any[]> = {};
    const map: Record<string, keyof typeof PAGES> = {
        publications: 'publications',
        talks: 'talks',
        projects: 'projects',
        posts: 'blog',
        teaching: 'teaching',
    };

    for (const [col, pageKey] of Object.entries(map)) {
        if ((PAGES as any)[pageKey]?.isActive !== false) {
            try {
                collections[col] = await getCollection(col as any);
            } catch {
                collections[col] = [];
            }
        } else {
            collections[col] = [];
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

export async function getContentByTag(tag: string) {
    const targetSlug = slugifyTag(tag);

    const { publications, talks, projects, posts, teaching }
        = await getActiveCollections();

    const filterFn = (entry: any) => {
        const entryTags = (entry.data as any).tags || [];
        return entryTags.some((t: string) => slugifyTag(t) === targetSlug);
    };

    return [
        ...publications.filter(filterFn).map(e => ({ ...e, collection: 'publications' })),
        ...talks.filter(filterFn).map(e => ({ ...e, collection: 'talks' })),
        ...projects.filter(filterFn).map(e => ({ ...e, collection: 'projects' })),
        ...posts.filter(filterFn).map(e => ({ ...e, collection: 'posts' })),
        ...teaching.filter(filterFn).map(e => ({ ...e, collection: 'teaching' })),
    ].sort((a, b) => {
        const dateA = new Date((a.data as any).date || 0);
        const dateB = new Date((b.data as any).date || 0);
        return dateB.getTime() - dateA.getTime();
    });
}
