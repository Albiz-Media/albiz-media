import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/app/lib/auth";
import { canViewPost, viewerFromUser } from "@/lib/post-visibility";

function parseStat(s: string): number {
  if (!s) return 0;
  const c = s.replace(/,/g, "").trim().toLowerCase();
  if (c.endsWith("m")) return Math.round(parseFloat(c) * 1_000_000);
  if (c.endsWith("k")) return Math.round(parseFloat(c) * 1_000);
  return parseInt(c) || 0;
}

function formatStat(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(Math.max(0, n));
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const postId = Number(id);
    if (!postId) return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });

    // Shares may be anonymous (public article pages), so no sign-in is required.
    // Identity comes ONLY from the verified session: a userId in the request
    // body is ignored (it used to be trusted, letting callers forge shares as
    // any user). Old clients that still send body.userId keep working.
    const authUser = await getAuthUser(request).catch(() => null);
    const userId: number | null = authUser?.id ?? null;

    const rows = await prisma.$queryRaw<{ shares: string; userId: number; visibility: string }[]>`
      SELECT shares, "userId", visibility FROM "Post" WHERE id = ${postId} LIMIT 1
    `;
    if (!rows.length || !canViewPost(viewerFromUser(authUser), rows[0])) return NextResponse.json({ error: "Post not found" }, { status: 404 });

    // Increment the denormalised share count on Post
    const newCount = parseStat(rows[0].shares) + 1;
    const formatted = formatStat(newCount);
    await prisma.$executeRaw`UPDATE "Post" SET shares = ${formatted} WHERE id = ${postId}`;

    // Ranking counter: signed-in shares only (anonymous shares count publicly but
    // not toward ranking/trending). A first signed-in share keeps the history
    // already displayed, so existing posts do not lose ranking signal.
    if (userId) {
      const before = parseStat(rows[0].shares);
      await prisma.$executeRaw`
        UPDATE "Post"
        SET "sharesCount" = CASE WHEN "sharesCount" = 0 THEN ${before} + 1 ELSE "sharesCount" + 1 END
        WHERE id = ${postId}
      `;
    }

    // Record a timestamped share event for analytics
    await prisma.postShareEvent.create({
      data: { postId, userId },
    });

    return NextResponse.json({ shares: formatted });
  } catch (err: any) {
    console.error("[share]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
