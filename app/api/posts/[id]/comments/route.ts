import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { sendCommentEmail, sendMentionEmail } from "@/lib/circle-email-service";
import { pushLater } from "@/lib/push-later";
import { rateLimit } from "@/lib/rate-limit";
import { checkCommentAbuse } from "@/lib/abuse-detection";
import { blobStorageService } from "@/lib/blob-storage";
import { publishToUser } from "@/lib/realtime-publish";
import { bumpCommentCount } from "@/lib/comment-count";
import { commentRows } from "@/server/services/comments";
import { isPostVisibleTo, viewerFromUser } from "@/lib/post-visibility";

// Get comments for a post — supports cursor-based pagination.
// Two shapes, same endpoint:
//   ?parentId absent  → top-level comments (parentId IS NULL), newest first,
//                        each annotated with its replyCount.
//   ?parentId=<id>    → replies to that top-level comment, oldest first
//                        (thread reading order), one level deep only.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const postId = Number(id);
    if (!postId) return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });

    const cursorParam = request.nextUrl.searchParams.get("cursor");
    const limitParam = request.nextUrl.searchParams.get("limit");
    const parentIdParam = request.nextUrl.searchParams.get("parentId");
    const cursor = cursorParam ? Number(cursorParam) : null;
    const limit = Math.min(Math.max(1, parseInt(limitParam ?? "20", 10) || 20), 50);
    const parentId = parentIdParam ? Number(parentIdParam) : null;

    // People blocked either way with the reader, and accounts that are gone, are left out
    // (the app's list is the same query).
    const viewer = await getAuthUser(request).catch(() => null);
    if (!(await isPostVisibleTo(viewerFromUser(viewer), postId))) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }
    const { rows, hasMore } = await commentRows(viewer?.id ?? null, postId, { parentId, afterId: cursor, limit });
    const nextCursor = hasMore ? rows[rows.length - 1].id : null;

    const comments = rows.map((c) => ({
      id: c.id,
      text: c.text,
      userId: c.userId,
      createdAt: c.createdAt,
      parentId: c.parentId,
      name: c.name,
      handle: c.handle,
      avatar: blobStorageService.resolveMediaUrl(c.avatar),
      verified: c.verified,
      replyCount: parentId ? undefined : Number(c.replyCount ?? 0),
      likes: Number(c.likeCount ?? 0),
      liked: c.liked,
    }));

    // Return object with pagination metadata; comments array kept at root for backward compat
    return NextResponse.json({ comments, nextCursor, hasMore });
  } catch (err: any) {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// Add a comment
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();

  const commentLimit = await rateLimit(`comment:${authUser.id}`, 30, 60 * 1000);
  if (!commentLimit.allowed) {
    return NextResponse.json(commentLimit.error, {
      status: 429,
      headers: { 'Retry-After': String(Math.ceil((commentLimit.resetAt - Date.now()) / 1000)) },
    });
  }

  const commentAbuse = await checkCommentAbuse(authUser.id);
  if (commentAbuse.blocked) {
    return NextResponse.json({ error: commentAbuse.reason }, {
      status: 429,
      headers: { 'Retry-After': String(Math.ceil((commentAbuse.retryAfterMs ?? 60_000) / 1000)) },
    });
  }

  try {
    const { id } = await params;
    const postId = Number(id);
    if (!postId) return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });

    if (!(await isPostVisibleTo(viewerFromUser(authUser), postId))) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const body = await request.json();
    const text = body.text?.trim()?.slice(0, 2000);
    const userId = authUser.id;
    if (!text) return NextResponse.json({ error: "Missing text" }, { status: 400 });

    // Instagram-style one-level nesting: a reply always attaches to the
    // original top-level comment, even if the client is "replying to a
    // reply" — flatten here so the thread never grows past one level deep.
    let parentId: number | null = null;
    // Who wrote the comment (or reply) being answered: they are told about the reply.
    let parentOwnerId: number | null = null;
    const requestedParentId = Number(body.parentId) || null;
    if (requestedParentId) {
      const parentRows = await prisma.$queryRaw<{ id: number; postId: number; parentId: number | null; userId: number }[]>`
        SELECT id, "postId", "parentId", "userId" FROM "PostComment" WHERE id = ${requestedParentId} LIMIT 1
      `;
      const parentComment = parentRows[0];
      if (!parentComment || parentComment.postId !== postId) {
        return NextResponse.json({ error: "Parent comment not found" }, { status: 404 });
      }
      parentId = parentComment.parentId ?? parentComment.id;
      parentOwnerId = parentComment.userId;
    }

    // Insert comment
    const inserted = await prisma.$queryRaw<{ id: number }[]>`
      INSERT INTO "PostComment" ("postId", "userId", "text", "parentId", "createdAt")
      VALUES (${postId}, ${userId}, ${text.trim()}, ${parentId}, NOW())
      RETURNING id
    `;
    const commentId = inserted[0].id;
    // X-algorithm: record comment engagement signal
    prisma.$executeRaw`INSERT INTO "PostEngagement" ("userId", "postId", action, "createdAt") VALUES (${userId}, ${postId}, 'comment', NOW())`.catch(() => {});

    try {
      await notifyAboutComment({ postId, commentId, commenterId: userId, text: text.trim(), parentOwnerId: parentOwnerId });
    } catch (notifErr) {
      console.error("Error creating comment notification:", notifErr);
    }

    // Update the post's comment count from the real number of comments
    // (authoritative; replies count, as before) — both the display string and the integer.
    await bumpCommentCount(postId, 1);

    // Fetch the newly created comment with user info
    const newComment = await prisma.$queryRaw<any[]>`
      SELECT c.id, c.text, c."userId", c."createdAt", c."parentId",
             u.name, u.handle, u.avatar, u.verified
      FROM "PostComment" c
      JOIN "User" u ON u.id = c."userId"
      WHERE c.id = ${commentId}
    `;

    const created = newComment[0];
    return NextResponse.json(created ? { ...created, replyCount: created.parentId ? undefined : 0, likes: 0, liked: false } : { success: true });
  } catch (err: any) {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// Delete a comment
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();
  try {
    const { id } = await params;
    const postId = Number(id);
    const { commentId } = await request.json();
    if (!commentId) return NextResponse.json({ error: "Missing commentId" }, { status: 400 });

    const owned = await prisma.$queryRaw<{ id: number; postId: number }[]>`
      SELECT id, "postId" FROM "PostComment" WHERE id = ${commentId} AND "userId" = ${authUser.id}
    `;
    if (!owned.length) {
      return NextResponse.json({ success: false, error: "Comment not found" }, { status: 404 });
    }

    // Deleting a top-level comment cascades to its replies (one level deep),
    // so the post's comment counter must drop by the true removed total —
    // not always by 1.
    const replyRows = await prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*)::bigint AS count FROM "PostComment" WHERE "parentId" = ${commentId}
    `;
    const removedCount = 1 + Number(replyRows[0]?.count ?? 0);

    await prisma.$executeRaw`DELETE FROM "PostComment" WHERE id = ${commentId} AND "userId" = ${authUser.id}`;

    // Update the post's comment count from the real number of comments left
    await bumpCommentCount(owned[0].postId, -removedCount); // the comment's own post, not the URL id

    return NextResponse.json({ success: true, removedCount });
  } catch (err: any) {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

const REPLY_MESSAGE = "replied to your comment";

async function blockedBetween(a: number, b: number): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ n: number }[]>`
    SELECT 1 AS n FROM "BlockedUser" WHERE ("blockerId" = ${a} AND "blockedId" = ${b}) OR ("blockerId" = ${b} AND "blockedId" = ${a}) LIMIT 1`;
  return rows.length > 0;
}

/**
 * Tells the right people about a new comment: the post's owner (a comment, or a reply to their own
 * comment), whoever wrote the comment being answered (a reply), and anyone @mentioned, even on the
 * commenter's own post. Each gets a notification that names the comment, a push, and an email if
 * they asked for it. Never people blocked either way with the commenter, or the commenter.
 */
async function notifyAboutComment(input: { postId: number; commentId: number; commenterId: number; text: string; parentOwnerId: number | null }) {
  const { postId, commentId, commenterId, text, parentOwnerId } = input;
  const postRows = await prisma.$queryRaw<any[]>`SELECT "userId" as "ownerId", title, content, image FROM "Post" WHERE id = ${postId} LIMIT 1`;
  const post = postRows[0];
  if (!post) return;
  const ownerId: number = post.ownerId;
  const plainContent = (post.content || "").replace(/<[^>]*>?/gm, "").replace(/&nbsp;/g, " ").trim();
  const postPreview = post.title || plainContent.substring(0, 100) || "";
  const postImage = post.image || "";

  const commenter = await prisma.user.findUnique({ where: { id: commenterId }, select: { name: true, handle: true } });
  if (!commenter) return;

  const told = new Set<number>([commenterId]);

  // 1. The post's owner. When the comment answers their own comment, say so.
  if (ownerId !== commenterId && !(await blockedBetween(ownerId, commenterId))) {
    told.add(ownerId);
    const message = parentOwnerId === ownerId ? REPLY_MESSAGE : null;
    await notifyOne({ recipientId: ownerId, commenterId, commenter, postId, commentId, postPreview, postImage, text, message, emailAbout: { postPreview } });
  }

  // 2. Whoever wrote the comment that was answered (when that is not the owner, who was told above).
  if (parentOwnerId && !told.has(parentOwnerId) && !(await blockedBetween(parentOwnerId, commenterId))) {
    told.add(parentOwnerId);
    await notifyOne({ recipientId: parentOwnerId, commenterId, commenter, postId, commentId, postPreview, postImage, text, message: REPLY_MESSAGE, emailAbout: { postPreview } });
  }

  // 3. People @mentioned, as before: a mention is its own notification, even for the owner or the person answered.
  const matches = text.match(/(?<=^|\s)@([a-zA-Z0-9_.-]+)/g) || [];
  const extractedHandles: string[] = Array.from(new Set(matches.map((m: string) => m.substring(1))));
  if (extractedHandles.length === 0) return;
  const mentionedUsers = await prisma.user.findMany({
    where: { handle: { in: extractedHandles }, id: { not: commenterId } },
    select: { id: true, email: true, name: true, notificationPrefs: true },
  });
  const contentSnippet = text.length > 100 ? text.substring(0, 100) + "..." : text;
  for (const mUser of mentionedUsers) {
    if (await blockedBetween(mUser.id, commenterId)) continue;
    const prefs = mUser.notificationPrefs as any;
    if ((prefs?.email?.mentions ?? false) && mUser.email) {
      sendMentionEmail({
        recipientEmail: mUser.email,
        recipientName: mUser.name,
        authorName: commenter.name,
        authorHandle: commenter.handle,
        contentSnippet,
        postUrlPath: `/#post-${postId}`,
      }).catch(() => {});
    }
    if (prefs?.push?.mentions ?? true) {
      await prisma.$executeRaw`
        INSERT INTO "Notification" (type, "userId", "recipientId", time, "group", unread, "postPreview", "postId", "commentId", "message")
        VALUES ('MENTION', ${commenterId}, ${mUser.id}, NOW(), 'TODAY', true, ${contentSnippet.substring(0, 50)}, ${postId}, ${commentId}, 'mentioned you in a comment')
        ON CONFLICT (type, "userId", "recipientId", "postId") DO UPDATE SET time = NOW(), unread = true, "commentId" = ${commentId}
      `.catch(() => {});
      publishToUser(mUser.id, "notification:new", {});
      pushLater(mUser.id, {
        kind: "MENTION",
        entityId: postId,
        title: `${commenter.name} mentioned you`,
        body: contentSnippet,
        url: `/?post=${postId}`,
      });
    }
  }
}

async function notifyOne(input: {
  recipientId: number;
  commenterId: number;
  commenter: { name: string; handle: string };
  postId: number;
  commentId: number;
  postPreview: string;
  postImage: string;
  text: string;
  message: string | null;
  emailAbout: { postPreview: string };
}) {
  const { recipientId, commenterId, commenter, postId, commentId, postPreview, postImage, text, message } = input;
  const recipient = await prisma.user.findUnique({ where: { id: recipientId }, select: { name: true, email: true, notificationPrefs: true } });
  const prefs = recipient?.notificationPrefs as any;

  const pushEnabled = prefs?.push?.comments ?? true;
  if (pushEnabled) {
    await prisma.$executeRaw`
      INSERT INTO "Notification" (type, "userId", "recipientId", time, "group", unread, "postPreview", "postImage", "postId", "commentId", "message")
      VALUES ('COMMENT', ${commenterId}, ${recipientId}, NOW(), 'TODAY', true, ${postPreview}, ${postImage}, ${postId}, ${commentId}, ${message})
      ON CONFLICT (type, "userId", "recipientId", "postId") DO UPDATE SET time = NOW(), unread = true, "postPreview" = ${postPreview}, "commentId" = ${commentId}, "message" = ${message}
    `;
    publishToUser(recipientId, "notification:new", {});
    pushLater(recipientId, {
      kind: "COMMENT",
      entityId: postId,
      title: `${commenter.name} ${message ?? "commented on your post"}`,
      body: text.substring(0, 100),
      url: `/posts/${postId}`,
    });
  }

  const emailEnabled = prefs?.email?.comments ?? false;
  if (emailEnabled && recipient?.email) {
    sendCommentEmail({
      recipientEmail: recipient.email,
      recipientName: recipient.name,
      commenterName: commenter.name,
      commenterHandle: commenter.handle,
      commentText: text,
      postPreview,
      postId,
    }).catch(() => {});
  }
}
