import { PERSON_REPORT_REASONS, REPORT_REASONS } from "@/lib/report-reasons";
import { AuthorSchema, FeedPageSchema, TopicSchema } from "./content";
import { z } from "./zod";

// Batch 2 of the mobile app: profiles (yours and others'), editing yours, the saved library,
// mute and block. Flat objects, like Batch 1, so every generated client reads them.

const dateTime = z.string().openapi({ format: "date-time" });

export const PersonCountsSchema = z
  .object({
    followers: z.number().int(),
    following: z.number().int(),
    stories: z.number().int().openapi({ description: "Published articles." }),
    posts: z.number().int().openapi({ description: "Published Circle posts." }),
  })
  .openapi("PersonCounts");

export const PersonViewerSchema = z
  .object({
    isMe: z.boolean(),
    following: z.boolean(),
    followsYou: z.boolean(),
    muted: z.boolean(),
    blocked: z.boolean(),
  })
  .openapi("PersonViewer");

/** "Followed by Mei, Priya and 3 others you follow": people the viewer follows who follow this person. */
export const FollowedBySchema = z
  .object({
    total: z.number().int().openapi({ description: "How many of the people you follow also follow this person." }),
    people: z
      .array(z.object({ id: z.number().int(), name: z.string(), avatarUrl: z.string().nullable() }))
      .openapi({ description: "Up to 3 of them, newest follow first." }),
  })
  .openapi("FollowedBy");

export const PersonProfileSchema = z
  .object({
    id: z.number().int(),
    name: z.string(),
    handle: z.string(),
    avatarUrl: z.string().nullable(),
    coverUrl: z.string().nullable(),
    title: z.string().nullable().openapi({ description: "Headline, e.g. Marketing Manager." }),
    bio: z.string().nullable(),
    location: z.string().nullable(),
    website: z.string().nullable(),
    verified: z.boolean(),
    isPremium: z.boolean(),
    role: z.string(),
    joinedAt: dateTime,
    counts: PersonCountsSchema,
    viewer: PersonViewerSchema,
    followedBy: FollowedBySchema.nullable().openapi({ description: "On someone else's profile when you follow people who follow them; otherwise null." }),
  })
  .openapi("PersonProfile");

export const MyOverviewSchema = z
  .object({
    profile: PersonProfileSchema,
    savedCount: z.number().int(),
    folderCount: z.number().int(),
    interests: z.array(TopicSchema).openapi({ description: "Topics the person picked, in the order picked." }),
    twoFactorEnabled: z.boolean(),
    mutedCount: z.number().int().openapi({ description: "People muted (the Muted list's total)." }),
    blockedCount: z.number().int().openapi({ description: "People blocked (the Blocked list's total)." }),
    push: z
      .object({ posts: z.boolean(), stories: z.boolean() })
      .openapi({ description: "The push switches the app shows. Whether this phone allows push is the phone's own setting." }),
  })
  .openapi("MyOverview");

export const PersonContentQuerySchema = z.object({
  kind: z.enum(["article", "post"]).default("article").openapi({ description: "article: Stories tab. post: Posts tab." }),
  cursor: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(15),
});

export const SavedItemsQuerySchema = z.object({
  folder: z
    .string()
    .regex(/^(all|quick|\d{1,9})$/)
    .default("all")
    .openapi({ description: "all, quick (Quick Save) or a folder id." }),
  kind: z.enum(["all", "article", "post"]).default("all"),
  cursor: z.string().max(512).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(20),
});

export const PersonContentPageSchema = FeedPageSchema;

/** Usernames: 3-30 of a-z, 0-9 and _, stored lowercase (the website's rule, made strict). */
export const HANDLE_PATTERN = /^[a-z0-9_]{3,30}$/;

export const HandleAvailabilitySchema = z
  .object({
    available: z.boolean(),
    reason: z.enum(["invalid", "reserved", "taken"]).nullable().openapi({ description: "Why not, when not available." }),
  })
  .openapi("HandleAvailability");

const optionalText = (max: number, label: string) =>
  z.string().trim().max(max, `${label}: use ${max} characters or fewer.`).optional();

export const UpdateProfileFieldsSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(100, "Name: use 100 characters or fewer.").optional(),
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .regex(HANDLE_PATTERN, "Use 3 to 30 letters, numbers or _.")
    .optional(),
  title: optionalText(80, "Headline"),
  bio: optionalText(160, "Bio"),
  location: optionalText(80, "Location"),
  website: optionalText(200, "Website"),
});

/** Albiz is for people aged 13 and over (approved getting-started design). */
export const MINIMUM_AGE = 13;

/** PATCH /me: getting started (birth year, gender) and Edit profile; only the fields sent change. */
export const UpdateMeRequestSchema = z
  .object({
    birthYear: z
      .number()
      .int()
      .min(1900, "Pick a year after 1900.")
      .refine((year) => year <= new Date().getUTCFullYear() - MINIMUM_AGE, `You must be ${MINIMUM_AGE} or older to use Albiz.`)
      .optional(),
    gender: z.enum(["male", "female", "unspecified"]).optional().openapi({ description: "'unspecified' is 'Prefer not to say'." }),
    ...UpdateProfileFieldsSchema.shape,
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), { message: "Send at least one field." })
  .openapi("UpdateMeRequest");

export const PhotoKindSchema = z.enum(["avatar", "cover"]);

export const PhotoUploadSchema = z
  .object({ file: z.string().openapi({ type: "string", format: "binary", description: "JPEG, PNG or WebP." }) })
  .openapi("PhotoUpload");

export const PhotoResultSchema = z.object({ url: z.string().nullable() }).openapi("PhotoResult");

export const MuteStateSchema = z.object({ muted: z.boolean() }).openapi("MuteState");

/** Settings > Privacy: the people you muted or blocked, newest first. */
export const PeopleListQuerySchema = z.object({
  cursor: z.string().max(512).optional().openapi({ description: "nextCursor from the page before; leave out for the first page." }),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const PeoplePageSchema = z
  .object({
    items: z.array(AuthorSchema),
    nextCursor: z.string().nullable().openapi({ description: "Pass it back for the next page; null at the end." }),
    total: z.number().int().openapi({ description: "How many people the whole list holds (every page gives it)." }),
  })
  .openapi("PeoplePage");
/** A person's followers or following: 30 a page, newest first. */
export const FollowListQuerySchema = z.object({
  cursor: z.string().max(512).optional().openapi({ description: "nextCursor from the page before; leave out for the first page." }),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});

export const BlockStateSchema = z.object({ blocked: z.boolean() }).openapi("BlockState");

export const ReportReasonSchema = z.enum(REPORT_REASONS);

export const ReportRequestSchema = z
  .object({
    reason: ReportReasonSchema.openapi({ description: "The website's report reasons (the same list its report dialog shows)." }),
    details: z
      .string()
      .trim()
      .max(500)
      .optional()
      .openapi({ description: "What the person saw, in their own words. Optional, at most 500 letters." }),
  })
  .openapi("ReportRequest");

export const PersonReportRequestSchema = z
  .object({
    reason: z.enum(PERSON_REPORT_REASONS).openapi({ description: "Why the account itself is reported (not one post): the same list the website shows." }),
    details: z
      .string()
      .trim()
      .max(500)
      .optional()
      .openapi({ description: "What the person saw, in their own words. Optional, at most 500 letters." }),
  })
  .openapi("PersonReportRequest");

export type PersonProfile = z.infer<typeof PersonProfileSchema>;
export type PeoplePage = z.infer<typeof PeoplePageSchema>;
export type MyOverview = z.infer<typeof MyOverviewSchema>;
