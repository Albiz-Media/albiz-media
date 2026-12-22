import { Prisma } from "@prisma/client";
import { canViewPost, loadPostViewer } from "@/lib/post-visibility";
import { blobStorageService } from "@/lib/blob-storage";
import { prisma } from "@/lib/prisma";
import { publishToUser } from "@/lib/realtime-publish";
import { htmlToText } from "@/server/content/article-blocks";
import { decodeCursor, encodeCursor } from "@/server/http/cursor";
import type { Author } from "@/server/schemas/content";
import type { MarkNotificationsReadRequest, NoticeKind, NotificationItem, NotificationsPage } from "@/server/schemas/notifications";

/**
 * The person's notifications as the app shows them. One query decides which rows there are and
 * how they group (`grouped` below); the list, the unread number, the iPhone icon's badge and "mark
 * as read" all use it, so they can never disagree.
 *
 * - Grouping is the website's (app/api/notifications): likes, new posts, mentions and 24-hour
 *   stories by post; a follow or a chat message once per person.
 * - Left out: people blocked in either direction, accounts that are gone, new posts of people you
 *   muted, and anything about a post that can't be opened any more.
 * - A row is unread when its newest part is.
 */

/** Plenty for "99+" and for scrolling back; keeps the query small for someone who never reads them. */
const WINDOW = 1000;
const PEOPLE_SHOWN = 2;

const PERSON_TYPES = Prisma.sql`('FOLLOW','LIKE','COMMENT','COMMENT_LIKE','MENTION','LIKE_STORY','STORY_QUESTION_RESPONSE','NEW_POST','NEW_STORY','MESSAGE')`;

/** A NEW_POST with a message is the editors' ("New article for review"), not a follower's. */
const FROM_ALBIZ = Prisma.sql`(n.type::text NOT IN ${PERSON_TYPES} OR (n.type = 'NEW_POST' AND n.message IS NOT NULL))`;

/** A mention in a 24-hour story keeps that story's number in "postId". */
const STORY_MENTION = Prisma.sql`(n.type = 'MENTION' AND n.message ILIKE '%story%')`;

function grouped(userId: number) {
  return Prisma.sql`
    WITH mine AS (
      SELECT n.id, n."userId", n.unread,
        -- Text dates (both formats the website writes) first; "5:57 PM" has no day, so the column.
        date_trunc('milliseconds', CASE
          WHEN n.time ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[ T][0-9]{2}:[0-9]{2}' THEN n.time::timestamptz
          ELSE n."happenedAt" AT TIME ZONE 'UTC'
        END) AS at,
        CASE
          WHEN ${FROM_ALBIZ} THEN 'one:' || n.id
          WHEN n.type IN ('FOLLOW','MESSAGE') THEN n.type::text || ':person:' || n."userId"
          WHEN n."postId" IS NULL THEN 'one:' || n.id
          WHEN n.type = 'COMMENT_LIKE' THEN 'COMMENT_LIKE:' || COALESCE(n."commentId", n.id)
          WHEN ${STORY_MENTION} THEN 'MENTION:story:' || n."postId"
          WHEN n.type IN ('LIKE','NEW_POST','MENTION','LIKE_STORY','NEW_STORY') THEN n.type::text || ':' || n."postId"
          ELSE 'one:' || n.id
        END AS key
      FROM (SELECT * FROM "Notification" WHERE "recipientId" = ${userId} ORDER BY id DESC LIMIT ${WINDOW}) n
      JOIN "User" u ON u.id = n."userId"
      LEFT JOIN "Post" p ON p.id = n."postId"
      WHERE ${FROM_ALBIZ} OR (
        u.banned = false AND u."deactivatedAt" IS NULL AND u."deletedAt" IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM "BlockedUser" b
          WHERE (b."blockerId" = ${userId} AND b."blockedId" = n."userId") OR (b."blockerId" = n."userId" AND b."blockedId" = ${userId})
        )
        AND NOT (n.type IN ('NEW_POST','NEW_STORY') AND EXISTS (
          SELECT 1 FROM "UserMute" m WHERE m."userId" = ${userId} AND m."mutedId" = n."userId"
        ))
        AND (
          n."postId" IS NULL OR n.type NOT IN ('LIKE','COMMENT','COMMENT_LIKE','MENTION','NEW_POST') OR ${STORY_MENTION}
          OR (p.status = 'published' AND p.flagged = false)
        )
        -- A heart on a comment that has since been deleted has nothing left to show.
        AND (n.type <> 'COMMENT_LIKE' OR EXISTS (SELECT 1 FROM "PostComment" pc WHERE pc.id = n."commentId"))
        -- The same for a comment, reply or mention whose comment was deleted (Notification.commentId has no foreign key).
        AND (n."commentId" IS NULL OR EXISTS (SELECT 1 FROM "PostComment" pc2 WHERE pc2.id = n."commentId"))
      )
    ),
    grouped AS (
      SELECT key,
        (array_agg(id ORDER BY at DESC NULLS LAST, id DESC))[1] AS id,
        (array_agg(unread ORDER BY at DESC NULLS LAST, id DESC))[1] AS unread,
        (array_agg("userId" ORDER BY at DESC NULLS LAST, id DESC))[1:${PEOPLE_SHOWN}] AS people,
        count(DISTINCT "userId")::int AS people_count,
        max(at) AS at,
        COALESCE(max(at), 'epoch') AS sort_at
      FROM mine GROUP BY key
    )`;
}

/** The number on the bell and on the iPhone's app icon. */
export async function unreadNotices(userId: number): Promise<number> {
  const rows = await prisma.$queryRaw<{ n: number }[]>`${grouped(userId)} SELECT count(*)::int AS n FROM grouped WHERE unread`;
  return rows[0]?.n ?? 0;
}

type GroupRow = { id: number; unread: boolean; people: number[]; people_count: number; at: Date | null; sort_at: Date };

export async function listNotices(
  userId: number,
  options: { filter: "all" | "unread"; cursor?: string; limit: number },
): Promise<NotificationsPage> {
  const after = decodeCursor(options.cursor);
  const [rows, unread] = await Promise.all([
    prisma.$queryRaw<GroupRow[]>`${grouped(userId)}
      SELECT id, unread, people, people_count, at, sort_at FROM grouped
      WHERE true
        ${options.filter === "unread" ? Prisma.sql`AND unread` : Prisma.empty}
        ${after ? Prisma.sql`AND (sort_at, id) < (${after.at.toISOString()}::timestamptz, ${after.id})` : Prisma.empty}
      ORDER BY sort_at DESC, id DESC
      LIMIT ${options.limit + 1}`,
    unreadNotices(userId),
  ]);
  const page = rows.slice(0, options.limit);
  const last = page[page.length - 1];
  return {
    items: await toItems(userId, page),
    nextCursor: rows.length > options.limit && last ? encodeCursor({ at: last.sort_at, id: last.id }) : null,
    unread,
  };
}

const personSelect = { id: true, name: true, handle: true, avatar: true, title: true, verified: true, isPremium: true } as const;

async function toItems(userId: number, rows: GroupRow[]): Promise<NotificationItem[]> {
  if (rows.length === 0) return [];
  const notices = await prisma.notification.findMany({ where: { id: { in: rows.map((row) => row.id) } } });
  const noticeById = new Map(notices.map((notice) => [notice.id, notice]));
  const peopleIds = [...new Set(rows.flatMap((row) => row.people))];
  const postIds = [...new Set(notices.flatMap((notice) => (notice.postId === null ? [] : [notice.postId])))];

  const commentIds = [...new Set(notices.flatMap((notice) => (notice.commentId === null ? [] : [notice.commentId])))];
  const [users, follows, posts, comments] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: peopleIds } }, select: personSelect }),
    prisma.userFollow.findMany({ where: { followerId: userId, followingId: { in: peopleIds } }, select: { followingId: true } }),
    prisma.post.findMany({ where: { id: { in: postIds } }, select: { id: true, userId: true, type: true, title: true, content: true, image: true, status: true, visibility: true } }),
    commentIds.length === 0
      ? []
      : prisma.postComment.findMany({ where: { id: { in: commentIds } }, select: { id: true, text: true, parentId: true } }),
  ]);
  // A reply shows the comment it answers, so the one level of parents is fetched too.
  const parentIds = [...new Set(comments.flatMap((comment) => (comment.parentId === null ? [] : [comment.parentId])))];
  const parents = parentIds.length === 0 ? [] : await prisma.postComment.findMany({ where: { id: { in: parentIds } }, select: { id: true, text: true } });
  const commentById = new Map(comments.map((comment) => [comment.id, comment]));
  const parentTextById = new Map(parents.map((parent) => [parent.id, parent.text]));
  const userById = new Map<number, Author>(
    users.map((user) => [
      user.id,
      {
        id: user.id,
        name: user.name,
        handle: user.handle,
        avatarUrl: blobStorageService.resolveMediaUrl(user.avatar) || null,
        title: user.title?.trim() || null,
        verified: user.verified,
        isPremium: user.isPremium,
      },
    ]),
  );
  const following = new Set(follows.map((row) => row.followingId));
  // A post the reader may no longer see (Circle-only, lib/post-visibility) shows no text or
  // picture and does not open.
  const viewer = await loadPostViewer(userId);
  const hiddenPostIds = new Set(posts.filter((post) => !canViewPost(viewer, post)).map((post) => post.id));
  const postById = new Map(posts.filter((post) => !hiddenPostIds.has(post.id)).map((post) => [post.id, post]));

  return rows.flatMap((row) => {
    const notice = noticeById.get(row.id);
    if (!notice) return []; // deleted a moment ago
    const isStory = STORY_TYPES.has(notice.type) || (notice.type === "MENTION" && /story/i.test(notice.message ?? ""));
    const post = notice.postId === null || isStory ? undefined : postById.get(notice.postId);
    const postHidden = !isStory && notice.postId !== null && hiddenPostIds.has(notice.postId);
    const isArticle = post?.type === "ARTICLE";
    const mine = post?.userId === userId;
    const kind = kindOf(notice.type, notice.message, { isArticle, isStory, mine });
    const fromAlbiz = ALBIZ_KINDS.has(kind);
    const opens = !!post && post.status === "published" && (!fromAlbiz || kind === "published");
    const aboutComment = opens && COMMENT_KINDS.has(kind) && notice.commentId !== null ? commentById.get(notice.commentId) : undefined;
    return [
      {
        id: notice.id,
        kind,
        // Never who at Albiz did it.
        people: fromAlbiz ? [] : row.people.flatMap((id) => userById.get(id) ?? []),
        peopleCount: fromAlbiz ? 0 : row.people_count,
        preview: postHidden ? null : previewOf(post?.title) ?? previewOf(post?.content) ?? previewOf(notice.postPreview),
        message: notice.message?.trim() || null,
        postId: opens ? post.id : null,
        postKind: opens ? (isArticle ? "article" : "post") : null,
        commentId: opens && COMMENT_KINDS.has(kind) ? notice.commentId : null,
        commentText: aboutComment?.text ?? null,
        repliedTo: kind === "reply" && aboutComment?.parentId ? (parentTextById.get(aboutComment.parentId) ?? null) : null,
        imageUrl: postHidden ? null : blobStorageService.resolveMediaUrl(post?.image || notice.postImage) || null,
        at: row.at?.toISOString() ?? null,
        unread: row.unread,
        following: kind === "follow" && following.has(notice.userId),
      } satisfies NotificationItem,
    ];
  });
}

/** Kinds that are about one comment: the app shows that comment first and in the row's detail. */
const COMMENT_KINDS = new Set<NoticeKind>(["comment", "reply", "mention", "comment_like"]);

const STORY_TYPES = new Set(["NEW_STORY", "LIKE_STORY", "STORY_QUESTION_RESPONSE"]);

const ALBIZ_KINDS = new Set<NoticeKind>([
  "circle_welcome", "circle_pending", "circle_rejected", "verified", "not_verified", "removed", "published", "notice",
]);

function kindOf(type: string, message: string | null, about: { isArticle: boolean; isStory: boolean; mine: boolean }): NoticeKind {
  switch (type) {
    case "LIKE":
      return "like";
    case "COMMENT":
      return message === "replied to your comment" ? "reply" : "comment";
    case "MENTION":
      return about.isStory ? "story_mention" : "mention";
    case "COMMENT_LIKE":
      return "comment_like";
    case "FOLLOW":
      return "follow";
    case "MESSAGE":
      return "message";
    case "NEW_STORY":
      return "new_story";
    case "LIKE_STORY":
      return "liked_story";
    case "STORY_QUESTION_RESPONSE":
      return "story_answer";
    case "NEW_POST":
      if (message === null) return about.isArticle ? "new_article" : "new_post";
      // The editors' messages use this type too; "has been published" is the one with a page.
      return about.mine && message.includes("has been published") ? "published" : "notice";
    case "ARTICLE_PUBLISHED":
      return "published";
    case "CIRCLE_WELCOME":
      return "circle_welcome";
    case "CIRCLE_PENDING":
      return "circle_pending";
    case "CIRCLE_REJECTED":
      return "circle_rejected";
    case "VERIFICATION_APPROVED":
      return "verified";
    case "VERIFICATION_REJECTED":
      return "not_verified";
    case "POST_REMOVED":
      return "removed";
    default: // schedules, alerts, Shorts decisions, and types newer than this file
      return "notice";
  }
}

function previewOf(text: string | null | undefined): string | null {
  const plain = htmlToText(text ?? "").replace(/\s+/g, " ").trim();
  if (!plain) return null;
  return plain.length > 140 ? `${plain.slice(0, 139).trimEnd()}…` : plain;
}

/**
 * Marks rows read and answers with what is left. Raw SQL on purpose: Prisma's update would also
 * move `happenedAt` to now.
 */
export async function markNoticesRead(userId: number, what: MarkNotificationsReadRequest): Promise<{ unread: number }> {
  if (what.all) {
    await prisma.$executeRaw`UPDATE "Notification" SET unread = false WHERE "recipientId" = ${userId} AND unread`;
  } else {
    const picked = what.ids ? Prisma.sql`id = ANY(${what.ids}::int[])` : await ofPush(userId, what.push!);
    if (picked) {
      await prisma.$executeRaw`${grouped(userId)}
        UPDATE "Notification" SET unread = false
        WHERE "recipientId" = ${userId} AND unread
          AND id IN (SELECT id FROM mine WHERE key IN (SELECT key FROM mine WHERE ${picked}))`;
    }
  }
  // The person's open website tabs clear their number too, as when it is done on the website.
  publishToUser(userId, "notification:read", {});
  return { unread: await unreadNotices(userId) };
}

/** Which row a push was about, from the push's own kind and entity (see lib/fcm-send.ts). */
async function ofPush(userId: number, push: { kind: string; entityId?: string }) {
  const id = /^\d{1,9}$/.test(push.entityId ?? "") ? Number(push.entityId) : null;
  const where = (() => {
    switch (push.kind) {
      case "FOLLOW":
      case "MESSAGE":
        return id === null ? null : { type: push.kind, userId: id };
      case "LIKE":
      case "COMMENT":
      case "COMMENT_LIKE":
      case "MENTION":
      case "NEW_STORY":
      case "LIKE_STORY":
      case "STORY_QUESTION_RESPONSE":
      case "ARTICLE_SCHEDULED":
      case "ARTICLE_UNSCHEDULED":
        return id === null ? null : { type: push.kind, postId: id };
      case "NEW_POST":
        return id === null ? null : { type: push.kind, postId: id, message: null };
      case "ARTICLE_PUBLISHED":
        return id === null ? null : { type: { in: ["ARTICLE_PUBLISHED", "NEW_POST"] }, postId: id, message: { not: null } };
      case "SHORT_APPROVED":
      case "SHORT_REJECTED":
      case "SHORT_PUBLISHED":
      case "SHORT_UNPUBLISHED":
        return id === null ? null : { type: push.kind, shortId: id };
      case "VERIFICATION_APPROVED":
      case "VERIFICATION_REJECTED":
      case "POST_REMOVED":
      case "SCHEDULED_ALERT":
        return { type: push.kind };
      default: // a campaign, or a message to an editor's desk: no row of its own to find
        return null;
    }
  })();
  if (!where) return null;
  const row = await prisma.notification.findFirst({
    where: { recipientId: userId, ...where } as Prisma.NotificationWhereInput,
    orderBy: { id: "desc" },
    select: { id: true },
  });
  return row && Prisma.sql`id = ${row.id}`;
}
