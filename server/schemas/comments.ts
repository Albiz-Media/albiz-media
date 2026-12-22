import { AuthorSchema } from "./content";
import { z } from "./zod";

// Comments on stories and Circle posts. Replies are one level deep, as on the website.

export const COMMENT_MAX_LENGTH = 2000;

export const CommentSchema = z
  .object({
    id: z.number().int(),
    postId: z.number().int(),
    parentId: z.number().int().nullable().openapi({ description: "The comment this is a reply to; null for a comment on the story itself." }),
    text: z.string(),
    createdAt: z.string().openapi({ format: "date-time" }),
    author: AuthorSchema,
    replyCount: z.number().int().openapi({ description: "Replies under it that this person can see. Always 0 for a reply." }),
    isOwn: z.boolean().openapi({ description: "The signed-in person wrote it (Delete instead of Report)." }),
    likes: z.number().int().openapi({ description: "Hearts on it, counted from the rows." }),
    liked: z.boolean().openapi({ description: "The signed-in person has hearted it." }),
  })
  .openapi("Comment");

export const CommentsQuerySchema = z.object({
  parentId: z.coerce.number().int().positive().optional().openapi({
    description: "Leave out for the comments on the story (newest first). A comment's id gives its replies (oldest first).",
  }),
  focus: z.coerce.number().int().positive().optional().openapi({
    description: "First page only, comments on the story only: a comment (or reply) to bring to the top, e.g. the one a notification was about. If it is a reply, its comment comes first.",
  }),
  cursor: z.string().max(512).optional().openapi({ description: "nextCursor from the page before; leave out for the first page." }),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const CommentsPageSchema = z
  .object({
    items: z.array(CommentSchema),
    nextCursor: z.string().nullable().openapi({ description: "Pass it back for the next page; null at the end." }),
    total: z.number().int().openapi({ description: "Comments and replies on the story, the number the comment bubble shows." }),
    focusId: z.number().int().nullable().openapi({ description: "The focus comment, when it was found. A reply's own comment is items[0]." }),
  })
  .openapi("CommentsPage");

export const CommentLikeStateSchema = z
  .object({
    liked: z.boolean(),
    likes: z.number().int().openapi({ description: "Hearts on the comment now." }),
  })
  .openapi("CommentLikeState");

export const AddCommentRequestSchema = z
  .object({
    text: z.string().trim().min(1, "Write something first.").max(COMMENT_MAX_LENGTH, `Use ${COMMENT_MAX_LENGTH} characters or fewer.`),
    parentId: z.number().int().positive().optional().openapi({ description: "A comment (or reply) to answer. A reply to a reply lands under the same comment." }),
  })
  .openapi("AddCommentRequest");

export const AddedCommentSchema = z
  .object({ comment: CommentSchema, total: z.number().int().openapi({ description: "Comments and replies on the story now." }) })
  .openapi("AddedComment");

export const RemovedCommentSchema = z
  .object({
    removed: z.number().int().openapi({ description: "The comment and the replies under it." }),
    total: z.number().int().openapi({ description: "Comments and replies on the story now." }),
  })
  .openapi("RemovedComment");

export type Comment = z.infer<typeof CommentSchema>;
export type CommentsPage = z.infer<typeof CommentsPageSchema>;
export type CommentsQuery = z.infer<typeof CommentsQuerySchema>;
export type AddCommentRequest = z.infer<typeof AddCommentRequestSchema>;
