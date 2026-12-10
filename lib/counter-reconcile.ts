// Nightly safety net: re-derive post/short counters from the state tables so
// any drift (crash mid-request, legacy writers) self-heals. Only rows whose
// stored values differ are touched. Views are NOT reconciled (no source rows).
import { prisma } from "@/lib/prisma";

const fmt = (col: string) => `CASE
  WHEN ${col} >= 1000000 THEN regexp_replace(to_char(${col} / 1000000.0, 'FM999990.0'), '\.0$', '') || 'M'
  WHEN ${col} >= 1000    THEN regexp_replace(to_char(${col} / 1000.0,    'FM999990.0'), '\.0$', '') || 'k'
  ELSE ${col}::text END`;

// Walk each table in id ranges so no single statement scans (or locks) every row.
export const RECONCILE_BATCH = 5000;

async function inBatches(table: "Post" | "Short" | "User", sql: string): Promise<number> {
  const [r] = await prisma.$queryRawUnsafe<{ max: number | null }[]>(`SELECT max(id)::int AS max FROM "${table}"`);
  let changed = 0;
  for (let from = 0; from < (r?.max ?? 0); from += RECONCILE_BATCH) {
    changed += await prisma.$executeRawUnsafe(sql, from, from + RECONCILE_BATCH);
  }
  return changed;
}

export async function reconcileCountersJob(): Promise<{ posts: number; shorts: number; users: number }> {
  const posts = await inBatches("Post", `
    UPDATE "Post" p SET
      likes = ${fmt("r.lk")}, "likesCount" = r.lk,
      comments = ${fmt("r.cm")}, "commentsCount" = r.cm,
      shares = ${fmt("r.sh")}, "sharesCount" = r.sh_in
    FROM (
      SELECT p2.id,
        (SELECT count(*) FROM "PostLike"       WHERE "postId" = p2.id)::int AS lk,
        (SELECT count(*) FROM "PostComment"    WHERE "postId" = p2.id)::int AS cm,
        (SELECT count(*) FROM "PostShareEvent" WHERE "postId" = p2.id)::int AS sh,
        (SELECT count(*) FROM "PostShareEvent" WHERE "postId" = p2.id AND "userId" IS NOT NULL)::int AS sh_in
      FROM "Post" p2 WHERE p2.id > $1::int AND p2.id <= $2::int) r
    WHERE r.id = p.id AND (
      p.likes IS DISTINCT FROM ${fmt("r.lk")} OR p."likesCount" <> r.lk OR
      p.comments IS DISTINCT FROM ${fmt("r.cm")} OR p."commentsCount" <> r.cm OR
      p.shares IS DISTINCT FROM ${fmt("r.sh")} OR p."sharesCount" <> r.sh_in)`);
  const shorts = await inBatches("Short", `
    UPDATE "Short" s SET likes = r.lk, comments = r.cm
    FROM (
      SELECT s2.id,
        (SELECT count(*) FROM "ShortLike"    WHERE "shortId" = s2.id)::int AS lk,
        (SELECT count(*) FROM "ShortComment" WHERE "shortId" = s2.id)::int AS cm
      FROM "Short" s2 WHERE s2.id > $1::int AND s2.id <= $2::int) r
    WHERE r.id = s.id AND (s.likes <> r.lk OR s.comments <> r.cm)`);
  const users = await inBatches("User", `
    UPDATE "User" u SET
      "followersCount" = r.fr, followers = ${fmt("r.fr")},
      "followingCountInt" = r.fg, "followingCount" = ${fmt("r.fg")}
    FROM (
      SELECT u2.id,
        (SELECT count(*) FROM "UserFollow" WHERE "followingId" = u2.id)::int AS fr,
        (SELECT count(*) FROM "UserFollow" WHERE "followerId" = u2.id)::int AS fg
      FROM "User" u2 WHERE u2.id > $1::int AND u2.id <= $2::int) r
    WHERE r.id = u.id AND (u."followersCount" <> r.fr OR u."followingCountInt" <> r.fg)`);
  if (posts || shorts || users) console.log(`[reconcile-counters] fixed posts=${posts} shorts=${shorts} users=${users}`);
  return { posts, shorts, users };
}
