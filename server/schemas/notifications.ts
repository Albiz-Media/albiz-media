import { AuthorSchema } from "./content";
import { z } from "./zod";

// The Notifications list: one row per thing that happened (several likes of one post are one row).

/**
 * Sent as plain text, not as an enum in the contract: an app that does not know a newer kind
 * shows it as a notice from Albiz instead of failing to read the whole page.
 */
export const NOTICE_KINDS = [
  "like", "comment", "reply", "comment_like", "mention", "new_article", "new_post", "follow", "message",
  "new_story", "liked_story", "story_answer", "story_mention",
  "circle_welcome", "circle_pending", "circle_rejected", "verified", "not_verified", "removed", "published", "notice",
] as const;

export type NoticeKind = (typeof NOTICE_KINDS)[number];

export const NotificationItemSchema = z
  .object({
    id: z.number().int(),
    kind: z.string().openapi({ description: `One of: ${NOTICE_KINDS.join(", ")}. Treat one you don't know as notice.`, example: "like" }),
    people: z.array(AuthorSchema).openapi({ description: "Who did it, newest first, at most two. Empty for a notice from Albiz." }),
    peopleCount: z.number().int().openapi({ description: "How many people in all." }),
    preview: z.string().nullable().openapi({ description: "The title or first words of the post it is about." }),
    message: z.string().nullable().openapi({ description: "A sentence of its own: where you were mentioned, why a post was removed." }),
    postId: z.number().int().nullable().openapi({ description: "The article or post a tap opens; null when there is none." }),
    postKind: z.string().nullable().openapi({ description: "article or post, with postId." }),
    commentId: z.number().int().nullable().openapi({ description: "kind comment, reply, comment_like or mention in a comment: the comment itself, to show first in the comments." }),
    commentText: z.string().nullable().openapi({ description: "Those kinds: the words of that comment, for the row's detail. For comment_like it is your own comment. Null when there is none." }),
    repliedTo: z.string().nullable().openapi({ description: "kind reply: the words of the comment that was answered. Null otherwise." }),
    imageUrl: z.string().nullable(),
    at: z.string().nullable().openapi({ format: "date-time", description: "Null for a few old ones that were saved without a day." }),
    unread: z.boolean(),
    following: z.boolean().openapi({ description: "kind follow: whether you follow them too." }),
  })
  .openapi("NotificationItem");

export const NotificationsQuerySchema = z.object({
  filter: z.enum(["all", "unread"]).default("all"),
  cursor: z.string().max(512).optional().openapi({ description: "nextCursor from the page before; leave out for the first page." }),
  limit: z.coerce.number().int().min(1).max(50).default(25),
});

export const UnreadCountSchema = z
  .object({ unread: z.number().int().openapi({ description: "Unread rows of the list: the number on the bell and on the app icon." }) })
  .openapi("UnreadCount");

export const NotificationsPageSchema = z
  .object({
    items: z.array(NotificationItemSchema),
    nextCursor: z.string().nullable().openapi({ description: "Pass it back for the next page; null at the end." }),
    unread: z.number().int().openapi({ description: "Unread rows of the whole list (every page gives it)." }),
  })
  .openapi("NotificationsPage");

export const MarkNotificationsReadRequestSchema = z
  .object({
    all: z.literal(true).optional().openapi({ description: "Everything." }),
    ids: z.array(z.number().int().positive()).min(1).max(100).optional().openapi({ description: "These rows, with everything grouped in them." }),
    push: z
      .object({ kind: z.string().min(1).max(60), entityId: z.string().max(60).optional() })
      .optional()
      .openapi({ description: "The row a tapped push was about: the push's own kind and entityId." }),
  })
  .refine((body) => [body.all, body.ids, body.push].filter((value) => value !== undefined).length === 1, { message: "Send one of all, ids or push." })
  .openapi("MarkNotificationsReadRequest");

export type NotificationItem = z.infer<typeof NotificationItemSchema>;
export type NotificationsPage = z.infer<typeof NotificationsPageSchema>;
export type MarkNotificationsReadRequest = z.infer<typeof MarkNotificationsReadRequestSchema>;
