import { refreshArticleMedia } from "@/lib/article-media";
import { NextRequest, NextResponse } from "next/server";
import { viewerFromUser, visiblePostsSql } from "@/lib/post-visibility";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/app/lib/auth";
import { blobStorageService } from "@/lib/blob-storage";

function resolveImage(image: string | null): string | null {
  return blobStorageService.resolveMediaUrl(image);
}

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const q     = (searchParams.get("q") ?? "").trim();
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "20"), 50);
  const offset = Math.max(parseInt(searchParams.get("offset") ?? "0"), 0);

  if (q.length < 2) {
    return NextResponse.json({ posts: [], hasMore: false, total: 0 });
  }

  const authUser = await getAuthUser(req);
  const userId   = authUser?.id || 0;

  const pattern = `%${q}%`;

  let excludeFragment = Prisma.sql``;
  if (userId) {
    const [blockRows, muteRows] = await Promise.all([
      prisma.$queryRaw<{ uid: number }[]>`
        SELECT "blockedId" AS uid FROM "BlockedUser" WHERE "blockerId" = ${userId}
        UNION
        SELECT "blockerId" AS uid FROM "BlockedUser" WHERE "blockedId" = ${userId}
      `.catch(() => []),
      prisma.$queryRaw<{ mutedId: number }[]>`
        SELECT "mutedId" FROM "UserMute" WHERE "userId" = ${userId}
      `.catch(() => []),
    ]);
    const excludeIds = [...new Set([
      ...blockRows.map(r => r.uid),
      ...muteRows.map(r => r.mutedId),
    ])];
    if (excludeIds.length > 0) {
      excludeFragment = Prisma.sql`AND p."userId" != ALL(${excludeIds}::int[])`;
    }
  }

  const rows = await prisma.$queryRaw<any[]>`
    SELECT p.id, p."userId", p.type, p.content, p.title, p.description,
           p.date, p.time, p.image, p.tags, p.slug,
           p.views, p.likes, p.comments, p.shares,
           p."likesCount", p."commentsCount", p."sharesCount", p."viewsCount",
           p."countryCode", p."contentScope", p."createdAt"
    FROM "Post" p
    JOIN "User" u ON u.id = p."userId"
    WHERE (p.status = 'published' OR p.status IS NULL)
      AND u.banned = false
      AND u."deactivatedAt" IS NULL
      ${excludeFragment}
      ${visiblePostsSql(viewerFromUser(authUser))}
      AND (
        p.content ILIKE ${pattern}
        OR p.title ILIKE ${pattern}
        OR array_to_string(p.tags, ' ') ILIKE ${pattern}
      )
    ORDER BY p."createdAt" DESC
    LIMIT ${limit + 1}
    OFFSET ${offset}
  `;

  const hasMore = rows.length > limit;
  const posts   = rows.slice(0, limit);

  const userIds        = [...new Set(posts.map(p => p.userId))];
  const articlePostIds = posts.filter(p => (p.type ?? "").toLowerCase() === "article").map(p => p.id);

  const [users, articleRows] = await Promise.all([
    userIds.length > 0
      ? prisma.$queryRaw<any[]>`
          SELECT id, name, handle, avatar, title, verified, "isPremium", role, followers, "hasStory"
          FROM "User" WHERE id = ANY(${userIds}::int[])
        `
      : Promise.resolve([]),
    articlePostIds.length > 0
      ? prisma.$queryRaw<any[]>`
          SELECT "postId", paragraphs FROM "ArticleContent"
          WHERE "postId" = ANY(${articlePostIds}::int[])
        `
      : Promise.resolve([]),
  ]);

  const userMap    = new Map(users.map((u: any) => [u.id, { ...u, avatar: resolveImage(u.avatar) }]));
  const articleMap = new Map((articleRows as any[]).map((a: any) => [a.postId, a.paragraphs]));

  const enriched = posts.map(post => ({
    id:           post.id,
    userId:       post.userId,
    type:         (post.type ?? "post").toLowerCase(),
    content:      post.content,
    title:        post.title,
    description:  post.description,
    date:         post.date,
    time:         post.time,
    image:        resolveImage(post.image),
    tags:         post.tags ?? [],
    slug:         post.slug ?? null,
    countryCode:  post.countryCode ?? null,
    contentScope: post.contentScope ?? "GLOBAL",
    stats: { views: post.views, likes: post.likes, comments: post.comments, shares: post.shares },
    articleContent: articleMap.has(post.id) ? { paragraphs: refreshArticleMedia(articleMap.get(post.id)) } : undefined,
    user: userMap.get(post.userId) ?? null,
  }));

  return NextResponse.json({
    posts:   enriched,
    hasMore,
    total:   enriched.length,
  });
}
