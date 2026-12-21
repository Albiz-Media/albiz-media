import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Who may see a feed post. The one rule every place that lists or opens posts uses:
 *
 *   - "public" posts: everyone, signed in or not.
 *   - "circle" posts: verified Circle members and admins (the same audience as Circle
 *     stories), plus the author, who always sees their own posts.
 *
 * Articles are always "public". A post nobody may see is answered with "not found", never
 * "forbidden", so its existence does not leak.
 *
 * `lib/post-visibility.inventory.test.ts` scans the code: a new query that reads posts must use
 * a helper from this file or be listed there with the reason it needs none.
 */

export const POST_VISIBILITIES = ["public", "circle"] as const;
export type PostVisibility = (typeof POST_VISIBILITIES)[number];

export function normalizeVisibility(value: unknown): PostVisibility {
  return value === "circle" ? "circle" : "public";
}

/** Reads a client value; undefined when it was not sent (an edit that leaves it alone). */
export function readVisibilityInput(
  value: unknown,
): { ok: true; visibility: PostVisibility | undefined } | { ok: false; error: string } {
  if (value === undefined || value === null) return { ok: true, visibility: undefined };
  if (value === "public" || value === "circle") return { ok: true, visibility: value };
  return { ok: false, error: "visibility must be \"public\" or \"circle\"" };
}

export type PostViewer = {
  /** null for a signed-out visitor */
  id: number | null;
  /** Circle members and admins see Circle-only posts. */
  seesCircle: boolean;
};

export const ANONYMOUS_VIEWER: PostViewer = { id: null, seesCircle: false };

export function roleSeesCircle(role: string | null | undefined): boolean {
  return role === "CIRCLE" || role === "ADMIN";
}

/** For routes that already hold the signed-in user with a fresh role (getAuthUser). */
export function viewerFromUser(user: { id: number; role?: string | null } | null | undefined): PostViewer {
  if (!user) return ANONYMOUS_VIEWER;
  return { id: user.id, seesCircle: roleSeesCircle(user.role) };
}

/** For routes that only have an id (mobile tokens): reads the role now, so a change applies at once. */
export async function loadPostViewer(userId: number | null | undefined): Promise<PostViewer> {
  if (!userId) return ANONYMOUS_VIEWER;
  const rows = await prisma.$queryRaw<{ role: string | null }[]>`
    SELECT role::text AS role FROM "User" WHERE id = ${userId} LIMIT 1
  `;
  return { id: userId, seesCircle: roleSeesCircle(rows[0]?.role) };
}

/** Single post check (detail page, like, comment, share, save, report). */
export function canViewPost(
  viewer: PostViewer,
  post: { userId: number; visibility?: string | null },
): boolean {
  if (normalizeVisibility(post.visibility) === "public") return true;
  if (viewer.seesCircle) return true;
  return viewer.id !== null && viewer.id === post.userId;
}

/**
 * Prisma filter. Combine with AND so it never replaces an OR the query already has:
 *   where: { AND: [existingWhere, visiblePostsWhere(viewer)] }
 */
export function visiblePostsWhere(viewer: PostViewer): Prisma.PostWhereInput {
  if (viewer.seesCircle) return {};
  if (viewer.id === null) return { visibility: "public" };
  return { OR: [{ visibility: "public" }, { userId: viewer.id }] };
}

/**
 * Raw SQL condition, starting with AND, for a query that reads "Post" under `alias`
 * (default `p`). Use `alias = '"Post"'` when the table has no alias.
 */
export function visiblePostsSql(viewer: PostViewer, alias = "p"): Prisma.Sql {
  if (viewer.seesCircle) return Prisma.empty;
  if (!/^(?:[a-z_][a-z0-9_]*|"Post")$/i.test(alias)) throw new Error(`bad alias ${alias}`);
  const col = Prisma.raw(alias);
  if (viewer.id === null) return Prisma.sql` AND ${col}.visibility = 'public'`;
  return Prisma.sql` AND (${col}.visibility = 'public' OR ${col}."userId" = ${viewer.id})`;
}

/** Public, shared lists (trending, topic counts, sitemaps, public pages): public posts only. */
export const PUBLIC_ONLY_SQL = (alias = "p"): Prisma.Sql => visiblePostsSql(ANONYMOUS_VIEWER, alias);

/**
 * Single post by id: false when it does not exist or the viewer may not see it. Routes that
 * act on one post (like, comment, share, save, report) call this first and answer 404.
 */
export async function isPostVisibleTo(viewer: PostViewer, postId: number): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ userId: number; visibility: string | null }[]>`
    SELECT "userId", visibility FROM "Post" WHERE id = ${postId} LIMIT 1
  `;
  return rows.length > 0 && canViewPost(viewer, rows[0]);
}

/**
 * Raw SQL condition (starting with AND) when only the viewer's id is at hand: the role is read
 * inside the query, so nothing has to be loaded first. `viewerId` null or 0 = signed out.
 */
export function visibleToViewerIdSql(viewerId: number | null | undefined, alias = "p"): Prisma.Sql {
  if (!viewerId) return visiblePostsSql(ANONYMOUS_VIEWER, alias);
  if (!/^(?:[a-z_][a-z0-9_]*|"Post")$/i.test(alias)) throw new Error(`bad alias ${alias}`);
  const col = Prisma.raw(alias);
  return Prisma.sql` AND (${col}.visibility = 'public' OR ${col}."userId" = ${viewerId}
    OR EXISTS (SELECT 1 FROM "User" pv WHERE pv.id = ${viewerId} AND pv.role IN ('CIRCLE', 'ADMIN')))`;
}

/**
 * Removes posts the viewer may not see from a list that was built elsewhere (ranking pools,
 * caches, id lists). One small query, skipped for Circle members and admins. Order is kept.
 */
export async function dropHiddenPosts<T>(
  viewer: PostViewer,
  items: T[],
  idOf: (item: T) => number = (item) => (item as { id: number }).id,
): Promise<T[]> {
  if (viewer.seesCircle || items.length === 0) return items;
  const ids = [...new Set(items.map(idOf))];
  const rows = await prisma.$queryRaw<{ id: number; userId: number }[]>`
    SELECT id, "userId" FROM "Post" WHERE id = ANY(${ids}::int[]) AND visibility <> 'public'
  `;
  const hidden = new Set(rows.filter((r) => r.userId !== viewer.id).map((r) => r.id));
  return hidden.size === 0 ? items : items.filter((item) => !hidden.has(idOf(item)));
}
