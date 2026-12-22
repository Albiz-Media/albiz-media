import { rateLimit } from "@/lib/rate-limit";
import { fileContentReport } from "@/lib/content-report";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { canViewPost, viewerFromUser } from "@/lib/post-visibility";

/**
 * This endpoint previously only flipped Post.flagged/flagReason directly and
 * never wrote a ContentReport row, no self-report guard, no dedupe, so it
 * was invisible to the admin content-reports queue (audit finding M-6). It
 * now shares lib/content-report.ts with /api/posts/[id]/report.
 */
export async function POST(request: NextRequest) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();

  const limit = await rateLimit(`report:${authUser.id}`, 10, 10 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many reports. Try again later." }, { status: 429 });
  }

  try {
    const { postId, reason } = await request.json();

    if (!postId) {
      return NextResponse.json({ error: "postId is required" }, { status: 400 });
    }

    const post = await prisma.post.findUnique({
      where: { id: Number(postId) },
      select: { id: true, title: true, userId: true, visibility: true },
    });

    if (!post || !canViewPost(viewerFromUser(authUser), post)) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    if (post.userId === authUser.id) {
      return NextResponse.json({ error: "You cannot report your own content" }, { status: 400 });
    }

    const reportReason = (reason || "Other").toString().slice(0, 200);

    await fileContentReport({ post, reporterId: authUser.id, reason: reportReason });

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[posts/report]", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
