import { Prisma } from "@prisma/client";
import { blobStorageService } from "@/lib/blob-storage";
import { fileContentReport } from "@/lib/content-report";
import { formatCommentCount } from "@/lib/comment-count";
import { prisma } from "@/lib/prisma";
import { pushLater } from "@/lib/push-later";
import { rateLimit } from "@/lib/rate-limit";
import { publishToUser } from "@/lib/realtime-publish";
import { htmlToText } from "@/server/content/article-blocks";
import { decodeCursor, encodeCursor } from "@/server/http/cursor";
import { ApiError } from "@/server/http/errors";
import { callWebRoute, loadWebUser, throwIfWebFailed } from "@/server/http/web-bridge";
import type { AddCommentRequest, Comment, CommentsPage, CommentsQuery } from "@/server/schemas/comments";
import { loadPostViewer, visiblePostsWhere } from "@/lib/post-visibility";

/**
 * Comments on stories and Circle posts for the app.
 *
 * Writing and deleting go through the website's route (`/api/posts/[id]/comments`), so the limits,
 * abuse checks, notifications, pushes, emails, counters and ranking signals are exactly the
 * website's. Reading is here (and shared with the website's list) because both must hide the same
 * people: anyone blocked in either direction, and accounts that are banned, deactivated or erased.
 *
 * Replies are one level deep: a reply to a reply lands under the same comment (the website does the
 * same). The first-level list is newest first, a comment's replies oldest first, both by keyset.
 */

const GONE = "This isn't here any more. It may have been removed.";

export type CommentRow = {
  id: number;
  postId: number;
  parentId: number | null;
  text: string;
  createdAt: Date;
  userId: number;
  name: string;
  handle: string;
  avatar: string | null;
  title: string | null;
  verified: boolean;
  isPremium: boolean;
  replyCount: number;
  likeCount: number;
  liked: boolean;
};

/** The author is someone the viewer may see: not blocked either way, not banned, deactivated or erased. */
function visibleAuthor(viewerId: number | null, alias = "u") {
  const u = Prisma.raw(`"${alias}"`);
  return Prisma.sql`(${u}.banned = false AND ${u}."deactivatedAt" IS NULL AND ${u}."deletedAt" IS NULL
    ${viewerId === null ? Prisma.empty : Prisma.sql`AND NOT EXISTS (
      SELECT 1 FROM "BlockedUser" b
      WHERE (b."blockerId" = ${viewerId} AND b."blockedId" = ${u}.id) OR (b."blockerId" = ${u}.id AND b."blockedId" = ${viewerId})
    )`})`;
}

const columns = (viewerId: number | null) => Prisma.sql`
  c.id, c."postId", c."parentId", c.text, c."createdAt", c."userId",
  u.name, u.handle, u.avatar, u.title, u.verified, u."isPremium",
  (SELECT count(*)::int FROM "PostComment" r JOIN "User" ru ON ru.id = r."userId"
    WHERE r."parentId" = c.id AND ${visibleAuthor(viewerId, "ru")}) AS "replyCount",
  (SELECT count(*)::int FROM "CommentLike" l WHERE l."commentId" = c.id) AS "likeCount",
  ${viewerId === null ? Prisma.sql`false` : Prisma.sql`EXISTS (SELECT 1 FROM "CommentLike" l WHERE l."commentId" = c.id AND l."userId" = ${viewerId})`} AS liked`;

type ListOptions = { parentId?: number | null; afterId?: number | null; limit: number; exceptId?: number };

/**
 * One page of rows (comments newest first, replies oldest first, by id), plus whether another page
 * exists. Shared by the app and the website, which keep their own cursor formats on top of it.
 */
export async function commentRows(viewerId: number | null, postId: number, options: ListOptions) {
  const replies = !!options.parentId;
  const op = replies ? Prisma.raw(">") : Prisma.raw("<");
  const order = replies ? Prisma.raw("ASC") : Prisma.raw("DESC");
  const rows = await prisma.$queryRaw<CommentRow[]>`
    SELECT ${columns(viewerId)}
    FROM "PostComment" c JOIN "User" u ON u.id = c."userId"
    WHERE c."postId" = ${postId}
      AND ${replies ? Prisma.sql`c."parentId" = ${options.parentId}` : Prisma.sql`c."parentId" IS NULL`}
      AND ${visibleAuthor(viewerId)}
      ${options.exceptId ? Prisma.sql`AND c.id <> ${options.exceptId}` : Prisma.empty}
      ${options.afterId ? Prisma.sql`AND c.id ${op} ${options.afterId}` : Prisma.empty}
    ORDER BY c.id ${order}
    LIMIT ${options.limit + 1}`;
  return { rows: rows.slice(0, options.limit), hasMore: rows.length > options.limit };
}

async function commentRow(viewerId: number | null, id: number): Promise<CommentRow | null> {
  const rows = await prisma.$queryRaw<CommentRow[]>`
    SELECT ${columns(viewerId)}
    FROM "PostComment" c JOIN "User" u ON u.id = c."userId"
    WHERE c.id = ${id} AND ${visibleAuthor(viewerId)}`;
  return rows[0] ?? null;
}

export function toComment(viewerId: number, row: CommentRow): Comment {
  return {
    id: row.id,
    postId: row.postId,
    parentId: row.parentId,
    text: row.text,
    createdAt: row.createdAt.toISOString(),
    author: {
      id: row.userId,
      name: row.name,
      handle: row.handle,
      avatarUrl: blobStorageService.resolveMediaUrl(row.avatar) || null,
      title: row.title?.trim() || null,
      verified: row.verified,
      isPremium: row.isPremium,
    },
    replyCount: row.parentId ? 0 : row.replyCount,
    isOwn: row.userId === viewerId,
    likes: row.likeCount,
    liked: row.liked,
  };
}

/**
 * The story or post as a place for comments: published, not flagged, visible to the viewer (a
 * Circle-only post needs a Circle member), its author still here and not blocked either way with
 * the viewer (the feed's own rules).
 */
async function commentable(viewerId: number, postId: number) {
  const viewer = await loadPostViewer(viewerId);
  const post = await prisma.post.findFirst({
    where: {
      AND: [visiblePostsWhere(viewer)],
      id: postId,
      status: "published",
      flagged: false,
      user: { banned: false, deactivatedAt: null, deletedAt: null },
      NOT: { user: { OR: [{ blockedByUsersRel: { some: { blockerId: viewerId } } }, { blockedUsersRel: { some: { blockedId: viewerId } } }] } },
    },
    select: { id: true, userId: true, title: true, commentsCount: true },
  });
  if (!post) throw new ApiError("NOT_FOUND", GONE);
  return post;
}

/**
 * The real number of comments (and replies) on a post: counted from the rows, not trusted from
 * the stored counter. If the counter has drifted (old data, a crash mid-request) it is repaired
 * here, so the number the app shows always matches the comments it can list.
 */
async function totalOf(postId: number): Promise<number> {
  const [real, stored] = await Promise.all([
    prisma.postComment.count({ where: { postId } }),
    prisma.post.findUnique({ where: { id: postId }, select: { commentsCount: true } }),
  ]);
  if (stored && stored.commentsCount !== real) {
    await prisma.$executeRaw`UPDATE "Post" SET "commentsCount" = ${real}, comments = ${formatCommentCount(real)} WHERE id = ${postId}`;
  }
  return real;
}

export async function listComments(viewerId: number, postId: number, query: CommentsQuery): Promise<CommentsPage> {
  const post = await commentable(viewerId, postId);

  if (query.parentId) {
    const parent = await commentRow(viewerId, query.parentId);
    if (!parent || parent.postId !== postId || parent.parentId !== null) throw new ApiError("NOT_FOUND", GONE);
    const { rows, hasMore } = await commentRows(viewerId, postId, { parentId: query.parentId, afterId: decodeCursor(query.cursor)?.id, limit: query.limit });
    const last = rows[rows.length - 1];
    return {
      items: rows.map((row) => toComment(viewerId, row)),
      nextCursor: hasMore && last ? encodeCursor({ at: last.createdAt, id: last.id }) : null,
      total: await totalOf(postId),
      focusId: null,
    };
  }

  // A notification about a comment (or a reply) opens the comments with that one on top.
  let top: CommentRow | null = null;
  let focusId: number | null = null;
  if (query.focus && !query.cursor) {
    const focus = await commentRow(viewerId, query.focus);
    if (focus && focus.postId === postId) {
      top = focus.parentId ? await commentRow(viewerId, focus.parentId) : focus;
      if (top && top.postId === postId) focusId = focus.id;
      else top = null;
    }
  }

  const { rows, hasMore } = await commentRows(viewerId, postId, { afterId: decodeCursor(query.cursor)?.id, limit: query.limit, exceptId: top?.id });
  const last = rows[rows.length - 1];
  return {
    items: [...(top ? [top] : []), ...rows].map((row) => toComment(viewerId, row)),
    nextCursor: hasMore && last ? encodeCursor({ at: last.createdAt, id: last.id }) : null,
    total: await totalOf(postId),
    focusId,
  };
}

export async function addComment(viewerId: number, postId: number, body: AddCommentRequest): Promise<{ comment: Comment; total: number }> {
  await commentable(viewerId, postId);
  if (body.parentId) {
    const parent = await commentRow(viewerId, body.parentId);
    if (!parent || parent.postId !== postId) throw new ApiError("NOT_FOUND", "The comment you are answering isn't here any more.");
  }

  const user = await loadWebUser(viewerId);
  const answer = await callWebRoute(user, (await import("@/app/api/posts/[id]/comments/route")).POST, {
    method: "POST",
    path: `/api/posts/${postId}/comments`,
    params: { id: String(postId) },
    body: { text: body.text, parentId: body.parentId },
  });
  throwIfWebFailed(answer, { notFound: GONE });

  const created = Number(answer.json?.id);
  const row = Number.isSafeInteger(created) ? await commentRow(viewerId, created) : null;
  if (!row) throw new Error(`Comment was saved but could not be read back: ${JSON.stringify(answer.json)?.slice(0, 200)}`);
  return { comment: toComment(viewerId, row), total: await totalOf(postId) };
}

/** Deletes the person's own comment, with the replies under it. Anyone else's is "not here". */
export async function deleteComment(viewerId: number, commentId: number): Promise<{ removed: number; total: number }> {
  const own = await prisma.postComment.findFirst({ where: { id: commentId, userId: viewerId }, select: { postId: true } });
  if (!own) throw new ApiError("NOT_FOUND", GONE);

  const user = await loadWebUser(viewerId);
  const answer = await callWebRoute(user, (await import("@/app/api/posts/[id]/comments/route")).DELETE, {
    method: "DELETE",
    path: `/api/posts/${own.postId}/comments`,
    params: { id: String(own.postId) },
    body: { commentId },
  });
  throwIfWebFailed(answer, { notFound: GONE });
  return { removed: Number(answer.json?.removedCount ?? 1), total: await totalOf(own.postId) };
}

/** Reports one comment to the editors (same reasons and limit as reporting a post). */
export async function reportComment(viewerId: number, commentId: number, reason: string, details?: string): Promise<{ done: true }> {
  const limit = await rateLimit(`report:${viewerId}`, 10, 10 * 60 * 1000);
  if (!limit.allowed) {
    throw new ApiError("RATE_LIMITED", "Too many reports. Please try again later.", {
      headers: { "Retry-After": String(Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000))) },
    });
  }
  const row = await commentRow(viewerId, commentId);
  if (!row) throw new ApiError("NOT_FOUND", GONE);
  if (row.userId === viewerId) throw new ApiError("VALIDATION_FAILED", "You can't report your own comment.");
  const post = await commentable(viewerId, row.postId);

  await fileContentReport({
    post: { id: post.id, title: post.title },
    reporterId: viewerId,
    reason,
    description: details?.trim().slice(0, 500) || null,
    comment: { id: row.id, text: row.text },
  });
  return { done: true };
}

/**
 * Hearts or un-hearts a comment or reply. Safe to repeat. The number is counted from the rows, so
 * it always matches what people did. Comments the person can't see (blocked either way, removed
 * accounts, a post that is gone) are "not here", the same as reading them.
 */
export async function setCommentLike(viewerId: number, commentId: number, liked: boolean): Promise<{ liked: boolean; likes: number }> {
  const limit = await rateLimit(`comment-like:${viewerId}`, 120, 60 * 1000);
  if (!limit.allowed) {
    throw new ApiError("RATE_LIMITED", "You're doing that too fast. Please try again in a moment.", {
      headers: { "Retry-After": String(Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000))) },
    });
  }
  const row = await commentRow(viewerId, commentId);
  if (!row) throw new ApiError("NOT_FOUND", GONE);
  await commentable(viewerId, row.postId);

  if (liked) {
    // A new heart only: a repeated tap (or a heart given back after taking it away) tells no one again.
    const added = await prisma.commentLike.createMany({ data: [{ commentId, userId: viewerId }], skipDuplicates: true });
    if (added.count > 0 && row.userId !== viewerId) {
      await notifyAboutHeart({ ownerId: row.userId, likerId: viewerId, commentId, postId: row.postId, text: row.text });
    }
  } else {
    await prisma.commentLike.deleteMany({ where: { commentId, userId: viewerId } });
  }
  return { liked, likes: await prisma.commentLike.count({ where: { commentId } }) };
}

/**
 * Tells the comment's writer that someone hearted it: a row in their notifications that opens the
 * post with that comment first, and a push. Follows the writer's "Likes" switch, like likes on a
 * post. Never an email. Never for hearting your own comment (the caller checks), and never when
 * the two are blocked (reading the comment already failed then).
 *
 * Several hearts on one comment group into one row in the list. One person hearting several of
 * the writer's comments on the same post keeps a single row that points at the latest one (the
 * table allows one row per person and post), and it is raised again only for a different comment.
 */
async function notifyAboutHeart(input: { ownerId: number; likerId: number; commentId: number; postId: number; text: string }) {
  const { ownerId, likerId, commentId, postId, text } = input;
  try {
    const [owner, liker, post] = await Promise.all([
      prisma.user.findUnique({ where: { id: ownerId }, select: { notificationPrefs: true } }),
      prisma.user.findUnique({ where: { id: likerId }, select: { name: true } }),
      prisma.post.findUnique({ where: { id: postId }, select: { title: true, content: true, image: true } }),
    ]);
    if (!owner || !liker || !post) return;
    const prefs = owner.notificationPrefs as { push?: { likes?: boolean } } | null;
    if (!(prefs?.push?.likes ?? true)) return;

    const plain = htmlToText(post.content ?? "").replace(/\s+/g, " ").trim();
    const postPreview = post.title || plain.substring(0, 100) || "";
    const postImage = post.image || "";
    await prisma.$executeRaw`
      INSERT INTO "Notification" (type, "userId", "recipientId", time, "group", unread, "postPreview", "postImage", "postId", "commentId")
      VALUES ('COMMENT_LIKE', ${likerId}, ${ownerId}, NOW(), 'TODAY', true, ${postPreview}, ${postImage}, ${postId}, ${commentId})
      ON CONFLICT (type, "userId", "recipientId", "postId")
      DO UPDATE SET time = NOW(), "happenedAt" = NOW(), unread = true, "commentId" = ${commentId}
      WHERE "Notification"."commentId" IS DISTINCT FROM ${commentId}`;
    publishToUser(ownerId, "notification:new", {});
    pushLater(ownerId, {
      kind: "COMMENT_LIKE",
      entityId: postId,
      title: `${liker.name} liked your comment`,
      body: text.replace(/\s+/g, " ").trim().substring(0, 100),
      url: `/posts/${postId}`,
    });
  } catch (error) {
    // The heart itself is saved; a notice that could not be written must not undo it.
    console.error("[comments] heart notice failed:", error);
  }
}
