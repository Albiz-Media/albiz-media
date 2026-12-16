import { prisma } from "@/lib/prisma";

export function formatCommentCount(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(Math.max(0, n));
}

/** Atomic comment-counter change (no COUNT(*) scan); nightly reconcile repairs drift. */
export async function bumpCommentCount(postId: number, delta: number) {
  try {
    const rows = await prisma.$queryRaw<{ n: number }[]>`
      UPDATE "Post" SET "commentsCount" = GREATEST(0, "commentsCount" + ${delta}) WHERE id = ${postId} RETURNING "commentsCount" AS n`;
    const n = rows[0]?.n ?? 0;
    await prisma.$executeRaw`UPDATE "Post" SET comments = ${formatCommentCount(n)} WHERE id = ${postId}`;
  } catch (err) {
    console.error("[comments] count update failed:", err);
  }
}
