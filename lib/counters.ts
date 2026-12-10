// Atomic +n / -n counter updates (plan Phase 8): no COUNT(*) scan per write, so cost stays flat on viral content.
// Only call after a row was really inserted or deleted. The nightly reconcile-counters job repairs any drift.
import { prisma } from "@/lib/prisma";
import { sqlFmt } from "@/lib/follow-counts";

/** Returns the new display string, e.g. "1.2k". */
export async function bumpPostLikes(postId: number, delta: number): Promise<string> {
  const n = `GREATEST(0, "likesCount" + $1::int)`;
  const rows = await prisma.$queryRawUnsafe<{ likes: string }[]>(
    `UPDATE "Post" SET "likesCount" = ${n}, likes = ${sqlFmt(n)} WHERE id = $2::int RETURNING likes`, delta, postId);
  return rows[0]?.likes ?? "0";
}

export async function bumpShortCounter(shortId: number, column: "likes" | "comments", delta: number): Promise<number> {
  const rows = await prisma.$queryRawUnsafe<{ n: number }[]>(
    `UPDATE "Short" SET ${column} = GREATEST(0, ${column} + $1::int) WHERE id = $2::int RETURNING ${column} AS n`, delta, shortId);
  return Number(rows[0]?.n ?? 0);
}
