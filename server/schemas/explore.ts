import { AuthorSchema, FeedItemSchema, FeedPageSchema, SuggestedPersonSchema } from "./content";
import { z } from "./zod";

// Explore and search (mobile v1). Flat objects, like the other batches.

export const TagHitSchema = z
  .object({
    tag: z.string().openapi({ description: "Lowercase, without the #." }),
    posts: z.number().int().openapi({ description: "Published stories and posts that carry it." }),
  })
  .openapi("TagHit");

export const ExploreHomeSchema = z
  .object({
    topics: z.array(TagHitSchema).openapi({ description: "Trending #tags, hottest first (up to 10)." }),
    trending: z.array(FeedItemSchema).openapi({ description: "Trending now: the website's ranking, local first then global (up to 12)." }),
    people: z.array(SuggestedPersonSchema).openapi({ description: "People worth following (up to 10)." }),
  })
  .openapi("ExploreHome");

/** What the person typed. At least 2 letters; leading # is ignored for tags. */
const searchText = z.string().trim().min(2, "Type at least 2 letters.").max(80, "Use 80 characters or fewer.");

export const SearchSuggestQuerySchema = z.object({ q: searchText });

/** A person in search: who they are, how many follow them, and whether the viewer follows. */
export const PersonHitSchema = AuthorSchema.extend({
  role: z.string().openapi({ description: "CIRCLE or AUTHOR." }),
  company: z.boolean().openapi({ description: "An approved Company account (the small Company badge)." }),
  followers: z.number().int(),
  following: z.boolean(),
}).openapi("PersonHit");

export const SearchSuggestionsSchema = z
  .object({
    tags: z.array(TagHitSchema).openapi({ description: "Up to 5 tags that start with the text." }),
    people: z.array(PersonHitSchema).openapi({ description: "Up to 4 people whose name or username matches." }),
    phrases: z.array(z.string()).openapi({ description: "Up to 3 story titles that contain the text." }),
  })
  .openapi("SearchSuggestions");

export const SearchStoriesQuerySchema = z.object({
  q: searchText,
  cursor: z.string().max(512).optional().openapi({ description: "nextCursor from the page before; leave out for the first page." }),
  limit: z.coerce.number().int().min(1).max(30).default(20),
});

export const PEOPLE_ROLES = ["any", "investor", "entrepreneur", "ceo", "other"] as const;

export const SearchPeopleQuerySchema = z.object({
  q: z.string().trim().max(80, "Use 80 characters or fewer.").optional().openapi({ description: "Leave out to browse everyone." }),
  kind: z.enum(["individual", "company"]).default("individual").openapi({ description: "Individuals (Circle and Author accounts) or approved Company accounts." }),
  role: z
    .enum(PEOPLE_ROLES)
    .default("any")
    .openapi({ description: "Words in the person's title (investor, entrepreneur, ceo), or other = none of them. Individuals only." }),
  followed: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true")
    .openapi({ type: "string", enum: ["true", "false"], description: "true: only people the viewer already follows." }),
  cursor: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(20),
});

export const PersonHitPageSchema = z
  .object({
    items: z.array(PersonHitSchema),
    nextCursor: z.string().nullable(),
    total: z.number().int().openapi({ description: "How many people match in all (every page gives it)." }),
  })
  .openapi("PersonHitPage");

export const SearchTagsQuerySchema = z.object({ q: searchText });

export const TagHitsSchema = z.object({ items: z.array(TagHitSchema) }).openapi("TagHits");

export const TagPageQuerySchema = z.object({
  sort: z.enum(["top", "latest"]).default("top").openapi({ description: "top: the trending rank. latest: newest first." }),
  cursor: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(18),
});

export const TagPageSchema = FeedPageSchema.extend({
  tag: z.string(),
  posts: z.number().int().openapi({ description: "All published stories and posts with the tag." }),
  people: z.number().int().openapi({ description: "Different people who used it in the last 7 days." }),
}).openapi("TagPage");

export type TagHit = z.infer<typeof TagHitSchema>;
export type ExploreHome = z.infer<typeof ExploreHomeSchema>;
export type PersonHit = z.infer<typeof PersonHitSchema>;
export type PersonHitPage = z.infer<typeof PersonHitPageSchema>;
export type SearchSuggestions = z.infer<typeof SearchSuggestionsSchema>;
export type TagPage = z.infer<typeof TagPageSchema>;
export type SearchPeopleQuery = z.infer<typeof SearchPeopleQuerySchema>;
