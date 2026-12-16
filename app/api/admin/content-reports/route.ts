import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { pushLater } from "@/lib/push-later";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { logActivity } from "@/lib/activity-logger";
import { bumpCommentCount } from "@/lib/comment-count";

export async function GET(request: NextRequest) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();
  if (authUser.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { searchParams } = new URL(request.url);
  const status = (searchParams.get("status") || "PENDING").toUpperCase();
  const page = Math.max(1, parseInt(searchParams.get("page") || "1"));
  const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") || "15")));
  const offset = (page - 1) * limit;

  const reportFilter: any = {};
  if (status !== "ALL") reportFilter.status = status;

  // One entry per reported post, and one per reported comment (a comment is judged on its own:
  // removing it must never remove the post it is under).
  const groups = await prisma.contentReport.groupBy({
    by: ["postId", "commentId"],
    where: reportFilter,
    _max: { createdAt: true },
    orderBy: [{ _max: { createdAt: "desc" } }, { postId: "desc" }],
  });
  const total = groups.length;
  const pageGroups = groups.slice(offset, offset + limit);

  const reports = pageGroups.length
    ? await prisma.contentReport.findMany({
        where: { ...reportFilter, OR: pageGroups.map((g) => ({ postId: g.postId, commentId: g.commentId })) },
        include: {
          reporter: { select: { id: true, name: true, handle: true, avatar: true } },
          resolver: { select: { id: true, name: true, handle: true } },
          comment: { select: { id: true, text: true, parentId: true, createdAt: true, user: { select: { id: true, name: true, handle: true, avatar: true } } } },
        },
        orderBy: { createdAt: "desc" },
      })
    : [];
  const posts = await prisma.post.findMany({
    where: { id: { in: [...new Set(pageGroups.map((g) => g.postId))] } },
    include: { user: { select: { id: true, name: true, handle: true, avatar: true } } },
  });
  const postById = new Map(posts.map((p) => [p.id, p]));

  const data = pageGroups.map((g) => {
    const mine = reports.filter((r) => r.postId === g.postId && r.commentId === g.commentId);
    return {
      postId: g.postId,
      commentId: g.commentId,
      post: postById.get(g.postId) ?? null,
      comment: mine[0]?.comment ?? null,
      reportCount: mine.length,
      reasons: [...new Set(mine.map((r) => r.reason))],
      reports: mine.map(({ comment, ...report }) => report),
      latestReportedAt: mine[0]?.createdAt ?? null,
    };
  });

  return NextResponse.json({
    success: true,
    data,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}

export async function PATCH(request: NextRequest) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();
  if (authUser.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { postId, commentId, action, reason } = await request.json();
  if (!postId || !action) return NextResponse.json({ error: "postId and action are required" }, { status: 400 });
  if (!["dismiss", "remove"].includes(action)) return NextResponse.json({ error: "Invalid action" }, { status: 400 });

  const now = new Date();
  const numPostId = Number(postId);

  // A reported comment: dismissing clears its reports, removing deletes the comment (and its
  // replies) and tells its author. The post itself is never touched.
  if (commentId) {
    const numCommentId = Number(commentId);
    if (action === "dismiss") {
      await prisma.contentReport.updateMany({
        where: { postId: numPostId, commentId: numCommentId, status: "PENDING" },
        data: { status: "DISMISSED", resolvedBy: authUser.id, resolvedAt: now, resolution: reason || "Comment reviewed and found compliant" },
      });
      logActivity({ eventType: "CONTENT_MODERATED", userId: authUser.id, meta: `dismissed reports on comment #${numCommentId}` });
      return NextResponse.json({ success: true });
    }

    const comment = await prisma.postComment.findFirst({ where: { id: numCommentId, postId: numPostId }, select: { id: true, userId: true, text: true } });
    if (!comment) return NextResponse.json({ error: "Comment not found" }, { status: 404 });
    const removed = 1 + (await prisma.postComment.count({ where: { parentId: comment.id } }));
    await prisma.postComment.delete({ where: { id: comment.id } }); // its replies and reports go with it
    await bumpCommentCount(numPostId, -removed);

    const why = reason || "Your comment was removed for violating community guidelines.";
    try {
      await prisma.notification.create({
        data: { type: "POST_REMOVED", userId: comment.userId, recipientId: comment.userId, time: now.toISOString(), group: "TODAY", unread: true, postPreview: comment.text.slice(0, 100), message: why },
      });
    } catch {}
    pushLater(comment.userId, { kind: "POST_REMOVED", entityId: numPostId, title: "Comment removed", body: why, url: "/" });
    logActivity({ eventType: "CONTENT_MODERATED", userId: authUser.id, meta: `removed comment #${numCommentId} on post #${numPostId}` });
    return NextResponse.json({ success: true });
  }

  if (action === "dismiss") {
    await prisma.contentReport.updateMany({
      where: { postId: numPostId, commentId: null, status: "PENDING" },
      data: {
        status: "DISMISSED",
        resolvedBy: authUser.id,
        resolvedAt: now,
        resolution: reason || "Content reviewed and found compliant",
      },
    });

    await prisma.post.update({
      where: { id: numPostId },
      data: { flagged: false, flagReason: null },
    });

    logActivity({
      eventType: "CONTENT_MODERATED",
      userId: authUser.id,
      meta: `dismissed all reports on post #${numPostId}`,
    });

  } else {
    const post = await prisma.post.findUnique({
      where: { id: numPostId },
      select: { id: true, title: true, content: true, userId: true },
    });
    if (!post) return NextResponse.json({ error: "Post not found" }, { status: 404 });

    await prisma.post.delete({ where: { id: numPostId } });

    if (post.userId) {
      try {
        await prisma.notification.create({
          data: {
            type: "POST_REMOVED",
            userId: post.userId,
            recipientId: post.userId,
            time: now.toISOString(),
            group: "TODAY",
            unread: true,
            message: reason || "Your post was removed for violating community guidelines.",
          },
        });
      } catch {}

      pushLater(post.userId, {
        kind: "POST_REMOVED",
        entityId: post.id,
        title: "Post removed",
        body: reason || "Your post was removed for violating community guidelines.",
        url: "/",
      });
    }

    const postTitle = post.title || post.content?.slice(0, 60) || "Untitled";
    logActivity({
      eventType: "CONTENT_MODERATED",
      userId: authUser.id,
      meta: `removed post #${numPostId} "${postTitle.slice(0, 60)}"`,
    });
  }

  return NextResponse.json({ success: true });
}