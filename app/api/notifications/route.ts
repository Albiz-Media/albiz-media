import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { blobStorageService } from "@/lib/blob-storage";
import { rateLimit } from "@/lib/rate-limit";
import { publishToUser } from "@/lib/realtime-publish";

export async function GET(request: NextRequest) {
  const authUser = await getAuthUser(request);
  // ?count=unread answers the nav badge with a number instead of the list
  const countOnly = request.nextUrl.searchParams.get("count") === "unread";
  if (!authUser) return NextResponse.json(countOnly ? { unread: 0 } : []);

  // RT-5: the client polls this every 30s; 60/min gives generous headroom
  // over that while still bounding a client that ignores the poll cadence.
  const pollLimit = await rateLimit(`notifications-poll:${authUser.id}`, 60, 60_000);
  if (!pollLimit.allowed) {
    return NextResponse.json(pollLimit.error, {
      status: 429,
      headers: { "Retry-After": String(Math.ceil((pollLimit.resetAt - Date.now()) / 1000)) },
    });
  }

  const recipientId = authUser.id;

  const page = Math.max(0, parseInt(request.nextUrl.searchParams.get("page") ?? "0", 10) || 0);
  const take = 50;

  // Fetch a wider window so we can group actor-flood notifications (e.g. 50
  // different users liking the same post) into one row with an actorCount.
  const FETCH_MULTIPLIER = 5;
  const rawNotifications = await prisma.notification.findMany({
    where: { recipientId },
    orderBy: { id: 'desc' },
    take: take * FETCH_MULTIPLIER,
    skip: page * take,
    ...(countOnly ? { select: { id: true, type: true, postId: true, commentId: true, unread: true } } : {}),
  });

  // The comments these rows are about. A row whose comment has been deleted has nothing left to
  // show, so it is dropped here (before grouping and counting), the same as in the app's list.
  const aboutIds = [...new Set(rawNotifications.flatMap((n) => (n.commentId ? [n.commentId] : [])))];
  const aboutComments = aboutIds.length
    ? await prisma.postComment.findMany({ where: { id: { in: aboutIds } }, select: { id: true, text: true, parentId: true } })
    : [];
  const aboutById = new Map(aboutComments.map((c) => [c.id, c]));
  const liveNotifications = rawNotifications.filter((n) => !n.commentId || aboutById.has(n.commentId));

  // Group by (type, postId) for types that generate actor floods.
  // Keep the most-recent row per group and annotate with actorCount.
  const GROUPABLE_TYPES = new Set(["LIKE", "NEW_POST", "MENTION", "LIKE_STORY", "NEW_STORY"]);
  const groupKey = (n: any) =>
    // Hearts on a comment group per comment, so "Ravi and 2 others liked your comment" is about one comment.
    n.type === "COMMENT_LIKE" && n.commentId ? `COMMENT_LIKE:${n.commentId}`
    : GROUPABLE_TYPES.has(n.type) ? `${n.type}:${n.postId ?? ""}` : `single:${n.id}`;

  const seen = new Map<string, { notif: any; count: number }>();
  for (const n of liveNotifications) {
    const k = groupKey(n);
    const entry = seen.get(k);
    if (!entry) {
      seen.set(k, { notif: n, count: 1 });
    } else {
      entry.count += 1;
    }
  }

  const grouped = Array.from(seen.values())
    .sort((a, b) => b.notif.id - a.notif.id)
    .slice(0, take);

  // Same grouping as the list, so the badge matches the unread rows on screen
  if (countOnly) {
    return NextResponse.json({ unread: grouped.filter(({ notif }) => notif.unread).length });
  }

  // Send each sender's details with the notification, so the screen does not
  // need the member list. Only what the row shows is read.
  const senderIds = [...new Set(grouped.map(({ notif: n }) => n.userId).filter((id) => typeof id === "number"))];
  const senders = senderIds.length
    ? await prisma.user.findMany({
        where: { id: { in: senderIds } },
        select: { id: true, name: true, handle: true, avatar: true, verified: true, hasStory: true, role: true },
      })
    : [];
  const senderById = new Map(
    senders.map((u) => [u.id, { ...u, avatar: blobStorageService.resolveMediaUrl(u.avatar) }]),
  );

  // The comment a reply answers, so the "More" detail can show both.
  const parentIds = [...new Set(aboutComments.flatMap((c) => (c.parentId ? [c.parentId] : [])))];
  const parentTexts = new Map(
    (parentIds.length ? await prisma.postComment.findMany({ where: { id: { in: parentIds } }, select: { id: true, text: true } }) : []).map((c) => [c.id, c.text]),
  );

  const transformed = grouped.flatMap(({ notif: n, count }) => {
    // A heart on a comment that has since been deleted has nothing left to show.
    if (n.type === "COMMENT_LIKE" && !aboutById.has(n.commentId)) return [];
    return [{
    id: n.id,
    type: n.type.toLowerCase(),
    userId: n.userId,
    user: senderById.get(n.userId) ?? null,
    time: n.time,
    group: n.group,
    unread: n.unread,
    postPreview: n.postPreview,
    postImage: blobStorageService.resolveMediaUrl(n.postImage),
    postId: n.postId,
    message: n.message,
    commentId: n.commentId ?? null,
    commentText: n.commentId ? (aboutById.get(n.commentId)?.text ?? null) : null,
    // Only a reply answers another comment; a plain comment on the story has no parent.
    repliedTo: n.commentId && aboutById.get(n.commentId)?.parentId ? (parentTexts.get(aboutById.get(n.commentId)!.parentId!) ?? null) : null,
    actorCount: count,
  }];
  });

  return NextResponse.json(transformed);
}

export async function PATCH(request: NextRequest) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();
  try {
    const body = await request.json();
    const userId = authUser.id;

    if (body.action === "mark_all_read") {
      if (!userId) return NextResponse.json({ error: "Missing user" }, { status: 400 });
      await prisma.$executeRaw`UPDATE "Notification" SET unread = false WHERE "recipientId" = ${userId} AND unread = true`;
    } else if (body.ids?.length) {
      const ids = body.ids as number[];
      // Scoped to the caller's own notifications — a raw id list must never
      // let a user flip another user's notification state.
      await prisma.$executeRaw`UPDATE "Notification" SET unread = false WHERE id = ANY(${ids}::int[]) AND "recipientId" = ${userId}`;
    } else {
      return NextResponse.json({ error: "Provide action or ids" }, { status: 400 });
    }

    // Realtime nudge so this user's other open tabs/devices clear their
    // badge immediately instead of waiting for their next poll tick.
    publishToUser(userId, "notification:read", {});

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
