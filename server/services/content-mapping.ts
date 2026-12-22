import { refreshArticleMedia } from "@/lib/article-media";
import { loadPostViewer, visiblePostsWhere } from "@/lib/post-visibility";
import { blobStorageService } from "@/lib/blob-storage";
import { loadPostMedia, mediaKind } from "@/lib/post-media";
import { prisma } from "@/lib/prisma";
import { articleBlocks, htmlToText, readMinutes } from "@/server/content/article-blocks";
import type { Author, FeedItem } from "@/server/schemas/content";

/**
 * Turns posts as the website's feed returns them (`enrichWithUsers` in app/api/feed/route.ts) into
 * the typed mobile `FeedItem`, and adds what only this person knows: liked, saved (and where),
 * follows the author. One query per kind for the whole page, never one per item.
 */

export type WebPost = {
  id: number;
  userId: number;
  type: string;
  content: string | null;
  title: string | null;
  description: string | null;
  image: string | null;
  tags: string[] | null;
  slug: string | null;
  reason: string | null;
  articleContent?: { paragraphs: string[] };
  user: {
    id: number;
    name: string;
    handle: string;
    avatar: string | null;
    title: string | null;
    verified: boolean;
    isPremium: boolean;
  } | null;
};

export function authorOf(user: NonNullable<WebPost["user"]>): Author {
  return {
    id: user.id,
    name: user.name,
    handle: user.handle,
    avatarUrl: user.avatar || null,
    title: user.title?.trim() || null,
    verified: !!user.verified,
    isPremium: !!user.isPremium,
  };
}

/** "technology" → "Technology", "ai_ml" → "Ai ml": the label above a story when it has no section. */
function labelOfTag(tag: string): string {
  const words = tag.replace(/^#+/, "").replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
}

export async function toFeedItems(viewerId: number, posts: WebPost[]): Promise<FeedItem[]> {
  const visible = posts.filter((post) => post.user);
  if (visible.length === 0) return [];
  const ids = visible.map((post) => post.id);
  const authorIds = [...new Set(visible.map((post) => post.user!.id))];

  // Posts the viewer may not see (Circle-only, lib/post-visibility) get no row below and are
  // left out: every app list passes through here, whatever built it.
  const viewer = await loadPostViewer(viewerId);
  const [likes, saves, follows, rows, mediaByPost] = await Promise.all([
    prisma.postLike.findMany({ where: { userId: viewerId, postId: { in: ids } }, select: { postId: true } }),
    prisma.savedPost.findMany({ where: { userId: viewerId, postId: { in: ids } }, select: { postId: true, collectionId: true } }),
    prisma.userFollow.findMany({ where: { followerId: viewerId, followingId: { in: authorIds } }, select: { followingId: true } }),
    prisma.post.findMany({
      where: { AND: [{ id: { in: ids } }, visiblePostsWhere(viewer)] },
      select: {
        id: true,
        createdAt: true,
        likesCount: true,
        commentsCount: true,
        sharesCount: true,
        viewsCount: true,
        visibility: true,
        section: { select: { name: true } },
      },
    }),
    loadPostMedia(ids),
  ]);
  const liked = new Set(likes.map((row) => row.postId));
  const saved = new Map(saves.map((row) => [row.postId, row.collectionId]));
  const following = new Set(follows.map((row) => row.followingId));
  const facts = new Map(rows.map((row) => [row.id, row]));

  return visible.flatMap((post) => {
    const fact = facts.get(post.id);
    if (!fact) return [];
    const author = authorOf(post.user!);
    const kind = post.type?.toLowerCase() === "article" ? "article" : "post";
    const paragraphs = post.articleContent?.paragraphs ?? [];
    const tags = (post.tags ?? []).filter(Boolean);
    return [
      {
        id: post.id,
        kind,
        slug: post.slug ?? null,
        title: post.title?.trim() || null,
        summary: kind === "article" ? post.description?.trim() || null : null,
        text: kind === "post" ? htmlToText(post.content) || null : null,
        imageUrl: post.image || null,
        // Posts made before the photo list existed only have the cover: a list of one.
        media: kind === "post" ? mediaByPost.get(post.id) ?? (post.image ? [{ url: post.image, kind: mediaKind(post.image) }] : []) : [],
        visibility: fact.visibility === "circle" ? "circle" : "public",
        topic: kind === "article" ? fact.section?.name ?? (tags[0] ? labelOfTag(tags[0]) : null) : null,
        tags,
        publishedAt: fact.createdAt.toISOString(),
        readMinutes: kind === "article" ? readMinutes(articleBlocks(paragraphs.length ? paragraphs : [post.content ?? post.description ?? ""])) : null,
        reason: post.reason ?? null,
        author,
        stats: { likes: fact.likesCount, comments: fact.commentsCount, shares: fact.sharesCount, views: fact.viewsCount },
        viewer: {
          liked: liked.has(post.id),
          saved: saved.has(post.id),
          savedFolderId: saved.get(post.id) ?? null,
          followsAuthor: following.has(author.id),
          isOwn: author.id === viewerId,
        },
      } satisfies FeedItem,
    ];
  });
}

/**
 * Posts by id, in the same shape as the website's feed returns them, in the order asked.
 * For lists the feed does not cover (a person's stories and posts, saved items). Callers decide
 * who may see what before calling this.
 */
export async function loadWebPosts(ids: number[]): Promise<WebPost[]> {
  if (ids.length === 0) return [];
  const rows = await prisma.post.findMany({
    where: { id: { in: ids } },
    include: {
      articleContent: { select: { paragraphs: true } },
      user: { select: { id: true, name: true, handle: true, avatar: true, title: true, verified: true, isPremium: true } },
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const p = byId.get(id);
    if (!p) return [];
    return [
      {
        id: p.id,
        userId: p.userId,
        type: p.type.toLowerCase(),
        content: p.content,
        title: p.title,
        description: p.description,
        image: blobStorageService.resolveMediaUrl(p.image) ?? null,
        tags: p.tags,
        slug: p.slug,
        reason: null,
        articleContent: p.articleContent ? { paragraphs: refreshArticleMedia(p.articleContent.paragraphs) } : undefined,
        user: { ...p.user, avatar: blobStorageService.resolveMediaUrl(p.user.avatar) ?? null },
      },
    ];
  });
}
