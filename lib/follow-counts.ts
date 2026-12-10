import { prisma } from "@/lib/prisma";

// Keeps User.followers / followingCount (text shown on profiles) and
// followersCount / followingCountInt (numbers) equal to the REAL number of rows
// in UserFollow. It recounts instead of incrementing, so a repeated or
// concurrent call can never drift the numbers.

type Db = Pick<typeof prisma, "$queryRaw" | "$executeRaw">;

/** Same display style the app already uses for counters: 999, 1.2k, 3.4M. */
export function formatCount(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(Math.max(0, n));
}

/** Recounts and stores the numbers for the given users. Returns how many were updated. */
export async function recountFollowCounts(userIds: number[], db: Db = prisma): Promise<number> {
  const ids = Array.from(new Set(userIds.filter(n => Number.isInteger(n) && n > 0)));
  if (ids.length === 0) return 0;
  const rows = await db.$queryRaw<{ id: number; followers: number; following: number }[]>`
    SELECT u.id,
      (SELECT count(*) FROM "UserFollow" f WHERE f."followingId" = u.id)::int AS followers,
      (SELECT count(*) FROM "UserFollow" f WHERE f."followerId"  = u.id)::int AS following
    FROM "User" u WHERE u.id = ANY(${ids}::int[])
  `;
  for (const r of rows) {
    await db.$executeRaw`
      UPDATE "User"
      SET "followersCount" = ${r.followers}, followers = ${formatCount(r.followers)},
          "followingCountInt" = ${r.following}, "followingCount" = ${formatCount(r.following)}
      WHERE id = ${r.id}
    `;
  }
  return rows.length;
}

/** For request handlers: never lets a counting problem break the user's action. */
export async function recountFollowCountsSafe(userIds: number[]): Promise<void> {
  try {
    await recountFollowCounts(userIds);
  } catch (err) {
    console.error("[follow-counts] recount failed:", err);
  }
}

// SQL twin of formatCount, so a counter can be bumped in one atomic UPDATE.
export const sqlFmt = (e: string) => `CASE
  WHEN ${e} >= 1000000 THEN regexp_replace(to_char((${e}) / 1000000.0, 'FM999990.0'), '\.0$', '') || 'M'
  WHEN ${e} >= 1000    THEN regexp_replace(to_char((${e}) / 1000.0,    'FM999990.0'), '\.0$', '') || 'k'
  ELSE (${e})::text END`;

/**
 * Atomic +1 / -1 for one follow or unfollow (no COUNT(*) scan, so it stays cheap for
 * huge accounts). Only call it when a row was really inserted/deleted. Any drift is
 * repaired by the nightly reconcile job. Never throws.
 */
export async function applyFollowDelta(followerId: number, followingId: number, delta: 1 | -1): Promise<void> {
  try {
    const f = `GREATEST(0, "followersCount" + ${delta})`;
    const g = `GREATEST(0, "followingCountInt" + ${delta})`;
    await prisma.$executeRawUnsafe(
      `UPDATE "User" SET "followersCount" = ${f}, followers = ${sqlFmt(f)} WHERE id = $1`, followingId);
    await prisma.$executeRawUnsafe(
      `UPDATE "User" SET "followingCountInt" = ${g}, "followingCount" = ${sqlFmt(g)} WHERE id = $1`, followerId);
  } catch (err) {
    console.error("[follow-counts] delta failed:", err);
  }
}
