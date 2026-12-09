import { prisma } from "@/lib/prisma";

// Single source of truth for "which authors must this viewer never see".
// Blocks are bidirectional (either side blocking hides both ways); mutes are
// one-directional (the viewer's own mutes).

/** Pure: merge the pieces into one exclusion set (viewer is always included). */
export function buildExcludedAuthorIds(
  viewerId: number,
  ...sets: Iterable<number>[]
): Set<number> {
  const out = new Set<number>([viewerId]);
  for (const s of sets) for (const id of s) out.add(id);
  return out;
}

/**
 * Loads blocked (both directions) and muted author ids for a viewer.
 * FAILS CLOSED: throws if the lookup fails, so callers must decide to skip the
 * content rather than serve it unfiltered.
 */
export async function getExcludedAuthorIds(viewerId: number): Promise<Set<number>> {
  const results = await Promise.allSettled([
    prisma.$queryRaw<{ uid: number }[]>`
      SELECT "blockedId" AS uid FROM "BlockedUser" WHERE "blockerId" = ${viewerId}
      UNION
      SELECT "blockerId" AS uid FROM "BlockedUser" WHERE "blockedId" = ${viewerId}
    `,
    prisma.$queryRaw<{ uid: number }[]>`
      SELECT "mutedId" AS uid FROM "UserMute" WHERE "userId" = ${viewerId}
    `,
  ]);
  const [blocks, mutes] = results;
  if (blocks.status === "rejected") throw blocks.reason;
  if (mutes.status === "rejected") throw mutes.reason;
  return buildExcludedAuthorIds(
    viewerId,
    blocks.value.map(r => r.uid),
    mutes.value.map(r => r.uid)
  );
}

/**
 * Like getExcludedAuthorIds but WITHOUT the viewer, for surfaces where a user
 * may still see their own content (explore, profile lists, search). Fails closed.
 */
export async function getHiddenAuthorIds(viewerId: number): Promise<Set<number>> {
  const s = await getExcludedAuthorIds(viewerId);
  s.delete(viewerId);
  return s;
}
