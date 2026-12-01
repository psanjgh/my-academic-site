import type { CollectionEntry } from "astro:content";

export type ContentCollectionName =
    | "publications"
    | "talks"
    | "projects"
    | "posts"
    | "teaching";

export type AnyContentEntry = CollectionEntry<ContentCollectionName>;

export type Bio = CollectionEntry<"bio">["data"];

export type CV = CollectionEntry<"cv">["data"];
export type ExperienceItem = NonNullable<CV["experience"]>[number];
export type EducationItem = NonNullable<CV["education"]>[number];
export type AwardItem = NonNullable<CV["awards"]>[number];

export type Post = CollectionEntry<"posts">["data"];
export type Project = CollectionEntry<"projects">["data"];
export type Publication = CollectionEntry<"publications">["data"];
export type Talk = CollectionEntry<"talks">["data"];
export type Teaching = CollectionEntry<"teaching">["data"];
