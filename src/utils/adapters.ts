import type {
    AnyContentEntry,
    ContentCollectionName,
    ListingItem,
    DetailItem,
} from "../types";

function formatDate(dateValue: string | Date | undefined): string | undefined {
    if (!dateValue) return undefined;
    const date = typeof dateValue === 'string' ? new Date(dateValue) : dateValue;
    if (isNaN(date.getTime())) return undefined;
    return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        timeZone: 'UTC',
    });
}

export function getListingItem(
    entry: AnyContentEntry,
    collectionName?: ContentCollectionName | string,
): ListingItem {
    const d = entry.data as Record<string, any>;
    const col = collectionName || entry.collection;

    let extraIcon = "Institution";
    let actionLabel = "View external ↗";

    if (col === "publications" || d.journal) {
        extraIcon = "Book";
        actionLabel = "Read Paper ↗";
    } else if (col === "talks" || d.event) {
        extraIcon = "Presentation";
        actionLabel = "View Slides ↗";
    } else if (col === "teaching" || d.institution) {
        extraIcon = "Institution";
        actionLabel = "Course Page ↗";
    }

    return {
        title: d.title,
        description: d.description,
        date: formatDate(d.date),
        authors: d.author || undefined,
        extraInput: d.journal || d.event || d.institution,
        extraIcon,
        actionLabel,
        tags: d.tags || [],
        externalUrl: d.external_url,
        image: d.image,
    };
}

const MATH_PATTERN = /(\$\$[\s\S]+?\$\$|\$(?!\s)[^$\n]+?(?<!\s)\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\])/;

export function hasLatexMath(body?: string): boolean {
    if (!body) return false;
    const sanitized = body
        .replace(/```[\s\S]*?```/g, "")
        .replace(/`[^`\n]*`/g, "")
        .replace(/\\\$/g, "");
    return MATH_PATTERN.test(sanitized);
}

export function getDetailItem(
    entry: AnyContentEntry,
    collection: ContentCollectionName,
): DetailItem {
    const listing = getListingItem(entry, collection);
    
    return {
        ...listing,
        backHref: collection === 'posts' ? '/posts' : `/${collection}`,
    };
}