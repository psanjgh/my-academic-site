import rss from "@astrojs/rss";
import { getCollection } from "astro:content";
import { SITE, PAGES } from "../config";
import { toBaseHref } from "../utils/url";

export async function GET(context: any) {
    const posts = PAGES.blog.isActive !== false ? await getCollection("posts", ({ data }) => !data.draft) : [];
    const publications = PAGES.publications.isActive !== false ? await getCollection("publications", ({ data }) => !data.draft) : [];

    const items = [
        ...posts.map((post: any) => ({
            title: post.data.title,
            pubDate: post.data.date ? new Date(post.data.date) : new Date(),
            description: post.data.description,
            link: toBaseHref(`/posts/${post.id}/`),
        })),
        ...publications.map((pub: any) => ({
            title: `[Publication] ${pub.data.title}`,
            pubDate: pub.data.date ? new Date(pub.data.date) : new Date(),
            description: pub.data.description || `Published in ${pub.data.journal || 'Journal'}`,
            link: toBaseHref(`/publications/${pub.id}/`),
        })),
    ].sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime());

    return rss({
        title: SITE.title,
        description: SITE.desc,
        site: context.site || SITE.website,
        items,
    });
}
