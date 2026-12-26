import type { CollectionEntry } from "astro:content";

export type ContentCollectionName =
    | "publications"
    | "talks"
    | "projects"
    | "teaching";

export type AnyContentEntry = CollectionEntry<ContentCollectionName>;
