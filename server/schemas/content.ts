import { z } from "./zod";

// Batch 1 of the mobile app: feed, article reader, saving, likes, follows, getting started.
// Objects are flat (optional fields rather than unions) so every generated client can read them.

const dateTime = z.string().openapi({ format: "date-time" });

export const AuthorSchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    handle: z.string(),
    avatarUrl: z.string().nullable(),
    title: z.string().nullable().openapi({ description: "What they do, e.g. Marketing Manager." }),
    verified: z.boolean(),
    isPremium: z.boolean(),
  })
  .openapi("Author");

export const ViewerStateSchema = z
  .object({
    liked: z.boolean(),
    saved: z.boolean(),
    savedFolderId: z.number().int().nullable().openapi({ description: "Null when saved to Quick Save (or not saved)." }),
    followsAuthor: z.boolean(),
    isOwn: z.boolean().openapi({ description: "The signed-in person wrote it (no Follow, no Like)." }),
  })
  .openapi("ViewerState");

export const ContentStatsSchema = z
  .object({ likes: z.number().int(), comments: z.number().int(), shares: z.number().int(), views: z.number().int() })
  .openapi("ContentStats");

export const FeedChipSchema = z.enum(["for-you", "following", "trending", "local", "news", "ai", "technology"]).openapi("FeedChip");

export const FeedQuerySchema = z.object({
  chip: FeedChipSchema.default("for-you"),
  cursor: z.string().max(512).optional().openapi({ description: "nextCursor from the page before; leave out for the first page." }),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  requestKey: z
    .string()
    .regex(/^[A-Za-z0-9._-]{8,64}$/)
    .optional()
    .openapi({ description: "A new random key per first-page load. A retry with the same key gets the same page." }),
});

export const PostMediaSchema = z
  .object({
    url: z.string(),
    kind: z.enum(["image", "video"]),
  })
  .openapi("PostMedia");

export const FeedItemSchema = z
  .object({
    id: z.number().int(),
    kind: z.enum(["article", "post"]).openapi({ description: "article: a story with its own page. post: a Circle post." }),
    slug: z.string().nullable(),
    title: z.string().nullable(),
    summary: z.string().nullable(),
    text: z.string().nullable().openapi({ description: "A Circle post's words, as plain text with #hashtags." }),
    imageUrl: z.string().nullable().openapi({ description: "The cover: the first item of media for a post, the header picture for an article." }),
    media: z
      .array(PostMediaSchema)
      .openapi({ description: "A post's photos and videos in order, up to 10 (the first is imageUrl). Empty for articles and text-only posts." }),
    visibility: z
      .enum(["public", "circle"])
      .openapi({ description: "circle: only Circle members (and the author) can see it. The app shows a Circle tag." }),
    topic: z.string().nullable().openapi({ description: "The label above the title, e.g. Finance." }),
    tags: z.array(z.string()),
    publishedAt: dateTime,
    readMinutes: z.number().int().nullable(),
    reason: z.string().nullable().openapi({ description: "Why it is in the feed, e.g. 'Trending right now'." }),
    author: AuthorSchema,
    stats: ContentStatsSchema,
    viewer: ViewerStateSchema,
  })
  .openapi("FeedItem");

export const FeedPageSchema = z
  .object({
    items: z.array(FeedItemSchema),
    nextCursor: z.string().nullable().openapi({ description: "Pass it back for the next page; null at the end." }),
  })
  .openapi("FeedPage");

export const SpanSchema = z
  .object({
    text: z.string(),
    bold: z.boolean().optional(),
    italic: z.boolean().optional(),
    underline: z.boolean().optional(),
    code: z.boolean().optional(),
    link: z.string().optional(),
  })
  .openapi("Span");

export const ArticleBlockSchema = z
  .object({
    type: z.enum(["paragraph", "heading", "quote", "list", "image", "video", "embed", "divider"]),
    level: z.number().int().optional().openapi({ description: "heading: 2 or 3." }),
    ordered: z.boolean().optional().openapi({ description: "list: numbered or not." }),
    spans: z.array(SpanSchema).optional().openapi({ description: "paragraph, heading, quote." }),
    items: z.array(z.array(SpanSchema)).optional().openapi({ description: "list: one span list per item." }),
    url: z.string().optional().openapi({ description: "image, video, embed." }),
    caption: z.string().nullable().optional(),
    alt: z.string().nullable().optional(),
  })
  .openapi("ArticleBlock");

export const ArticleSchema = FeedItemSchema.extend({
  section: z.string().nullable(),
  blocks: z.array(ArticleBlockSchema),
}).openapi("Article");

// ─── Saving ──────────────────────────────────────────────────────────────────

export const SaveFolderSchema = z
  .object({
    id: z.number().int().nullable().openapi({ description: "Null is Quick Save, the default list." }),
    name: z.string(),
    count: z.number().int(),
    coverUrls: z.array(z.string()).openapi({ description: "Up to three pictures of what is inside." }),
  })
  .openapi("SaveFolder");

export const SaveFoldersSchema = z.array(SaveFolderSchema).openapi("SaveFolders");

export const CreateFolderRequestSchema = z
  .object({ name: z.string().trim().min(1, "Give the folder a name.").max(40, "Use 40 characters or fewer.") })
  .openapi("CreateFolderRequest");

export const SaveRequestSchema = z
  .object({ folderId: z.number().int().positive().nullable().openapi({ description: "Null saves to Quick Save." }) })
  .openapi("SaveRequest");

export const SavedStateSchema = z
  .object({ saved: z.boolean(), folderId: z.number().int().nullable() })
  .openapi("SavedState");

// ─── Likes and follows ───────────────────────────────────────────────────────

export const LikeStateSchema = z.object({ liked: z.boolean(), likes: z.number().int() }).openapi("LikeState");

export const FollowStateSchema = z.object({ following: z.boolean(), followers: z.number().int() }).openapi("FollowState");

// ─── Getting started ─────────────────────────────────────────────────────────

export const TopicSchema = z.object({ id: z.string(), label: z.string() }).openapi("Topic");

export const TopicsSchema = z.array(TopicSchema).openapi("Topics");

export const InterestsSchema = z.object({ topics: z.array(z.string()) }).openapi("Interests");

export const UpdateInterestsRequestSchema = z
  .object({ topics: z.array(z.string().min(1).max(40)).max(30, "Pick 30 topics or fewer.") })
  .openapi("UpdateInterestsRequest");

export const SuggestedPersonSchema = AuthorSchema.extend({
  followers: z.number().int(),
  following: z.boolean(),
}).openapi("SuggestedPerson");

export const SuggestedPeopleSchema = z.array(SuggestedPersonSchema).openapi("SuggestedPeople");

export type FeedItem = z.infer<typeof FeedItemSchema>;
export type FeedPage = z.infer<typeof FeedPageSchema>;
export type Article = z.infer<typeof ArticleSchema>;
export type Author = z.infer<typeof AuthorSchema>;
export type ViewerState = z.infer<typeof ViewerStateSchema>;
export type SaveFolder = z.infer<typeof SaveFolderSchema>;
export type SuggestedPerson = z.infer<typeof SuggestedPersonSchema>;
