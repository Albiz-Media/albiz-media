import { prisma } from "@/lib/prisma";
import { articleBlocks } from "@/server/content/article-blocks";
import { ApiError } from "@/server/http/errors";
import { callWebRoute, loadWebUser, throwIfWebFailed } from "@/server/http/web-bridge";
import type { Article, FeedPage } from "@/server/schemas/content";
import { toFeedItems } from "./content-mapping";

/**
 * The mobile feed IS the website's feed: same ranking, sessions, experiments, trending injection,
 * seen-tracking. This only calls it as the signed-in person and adds what the app needs per item.
 */
export async function getFeedPage(
  userId: number,
  options: { chip: string; cursor?: string | null; limit?: number; requestKey?: string | null },
): Promise<FeedPage> {
  const user = await loadWebUser(userId);
  const answer = await callWebRoute(user, (await import("@/app/api/feed/route")).GET, {
    path: "/api/feed",
    query: { mode: options.chip, cursor: options.cursor ?? "0", limit: options.limit ?? 20, rk: options.requestKey },
  });
  throwIfWebFailed(answer);
  const items = await toFeedItems(userId, answer.json?.posts ?? []);
  const next = answer.json?.hasMore && answer.json?.nextCursor != null ? String(answer.json.nextCursor) : null;
  return { items, nextCursor: next };
}

const NOT_FOUND = "This story isn't here any more. It may have been removed, or the link is wrong.";

/** One story or post, by number or by its link name (slug), with its body as clean blocks. */
export async function getArticle(userId: number, key: string): Promise<Article> {
  const id = /^\d+$/.test(key)
    ? Number(key)
    : (await prisma.post.findUnique({ where: { slug: key }, select: { id: true } }))?.id;
  if (!id) throw new ApiError("NOT_FOUND", NOT_FOUND);

  // The website's single-post path applies the feed's own rules: published, not flagged,
  // author not banned, blocked or muted.
  const user = await loadWebUser(userId);
  const answer = await callWebRoute(user, (await import("@/app/api/feed/route")).GET, { path: "/api/feed", query: { postId: id } });
  throwIfWebFailed(answer, { notFound: NOT_FOUND });
  const post = answer.json?.posts?.[0];
  if (!post) throw new ApiError("NOT_FOUND", NOT_FOUND);

  const [item] = await toFeedItems(userId, [post]);
  if (!item) throw new ApiError("NOT_FOUND", NOT_FOUND);

  const section = await prisma.post.findUnique({ where: { id }, select: { section: { select: { name: true } } } });
  const paragraphs: string[] = post.articleContent?.paragraphs ?? [];
  const blocks = articleBlocks(paragraphs.length ? paragraphs : [post.content ?? ""]);
  return { ...item, section: section?.section?.name ?? null, blocks };
}
