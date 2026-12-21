import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { blobStorageService } from "@/lib/blob-storage";
import { isSafeMediaReference } from "@/lib/url-validation";

/**
 * Photos and videos per feed post. Mainstream limits: X 4, LinkedIn 9 in the app (20 via its
 * API), Instagram 20 (10 until 2024). 10 suits a business feed and keeps a post quick to load.
 */
export const MAX_POST_MEDIA = 10;

export type PostMediaKind = "image" | "video";
export type PostMediaItem = { url: string; kind: PostMediaKind };

const VIDEO_URL = /\.(mp4|mov|webm|m4v|ogg)(\?|#|$)/i;

export function mediaKind(url: string): PostMediaKind {
  return VIDEO_URL.test(url) ? "video" : "image";
}

/**
 * Reads the media list a client sent. `media` (an ordered list of uploaded URLs) wins; an old
 * client that only sends `image` gets a list of one. Returns undefined when neither was sent,
 * so an edit that does not touch media leaves it alone.
 */
export function readMediaInput(
  body: { media?: unknown; image?: unknown },
): { ok: true; urls: string[] | undefined } | { ok: false; error: string } {
  if (body.media !== undefined) {
    if (!Array.isArray(body.media)) return { ok: false, error: "media must be a list of URLs" };
    const urls = body.media.filter((u): u is string => typeof u === "string" && u.trim() !== "").map((u) => u.trim());
    if (urls.length !== body.media.length) return { ok: false, error: "media must be a list of URLs" };
    if (urls.length > MAX_POST_MEDIA) return { ok: false, error: `A post can have up to ${MAX_POST_MEDIA} photos or videos` };
    if (new Set(urls).size !== urls.length) return { ok: false, error: "The same photo was added twice" };
    if (urls.some((u) => !isSafeMediaReference(u))) return { ok: false, error: "Image must be a valid public http(s) URL" };
    return { ok: true, urls };
  }
  if (body.image !== undefined) {
    if (body.image === null || body.image === "") return { ok: true, urls: [] };
    if (typeof body.image !== "string" || !isSafeMediaReference(body.image)) {
      return { ok: false, error: "Image must be a valid public http(s) URL" };
    }
    return { ok: true, urls: [body.image] };
  }
  return { ok: true, urls: undefined };
}

/**
 * Statements that replace a post's media list, for one `prisma.$transaction([...])`.
 * Raw SQL on purpose, like the rest of this area: it works even when a long-running server
 * still holds a Prisma client generated before the PostMedia table existed.
 */
export function replacePostMediaQueries(postId: number, urls: string[]): Prisma.PrismaPromise<number>[] {
  const del = prisma.$executeRaw`DELETE FROM "PostMedia" WHERE "postId" = ${postId}`;
  if (!urls.length) return [del];
  const values = urls.map((url, position) => Prisma.sql`(${postId}, ${url}, ${mediaKind(url)}, ${position})`);
  return [del, prisma.$executeRaw`INSERT INTO "PostMedia" ("postId", "url", "kind", "position") VALUES ${Prisma.join(values)}`];
}

/** Media of many posts at once, URLs resolved for the browser, in post order. */
export async function loadPostMedia(postIds: number[]): Promise<Map<number, PostMediaItem[]>> {
  const out = new Map<number, PostMediaItem[]>();
  if (!postIds.length) return out;
  const rows = await prisma.$queryRaw<{ postId: number; url: string; kind: string }[]>`
    SELECT "postId", url, kind FROM "PostMedia"
    WHERE "postId" IN (${Prisma.join(postIds)})
    ORDER BY "postId", position
  `;
  for (const r of rows) {
    const url = blobStorageService.resolveMediaUrl(r.url);
    if (!url) continue;
    const list = out.get(r.postId) ?? [];
    list.push({ url, kind: r.kind === "video" ? "video" : "image" });
    out.set(r.postId, list);
  }
  return out;
}
