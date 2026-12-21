import { rateLimit } from "@/lib/rate-limit";
import { REPORT_REASONS } from "@/lib/report-reasons";
import { fileContentReport } from "@/lib/content-report";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { canViewPost, viewerFromUser } from "@/lib/post-visibility";

const VALID_REASONS = REPORT_REASONS;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();

  const limit = await rateLimit(`report:${authUser.id}`, 10, 10 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many reports. Try again later." }, { status: 429 });
  }

  const { id } = await params;
  const postId = parseInt(id);
  if (isNaN(postId)) return NextResponse.json({ error: "Invalid post ID" }, { status: 400 });

  const { reason, description } = await request.json();
  if (!reason || !VALID_REASONS.includes(reason as any)) {
    return NextResponse.json({ error: "A valid reason is required" }, { status: 400 });
  }

  // Verify post exists
  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: { id: true, title: true, userId: true, visibility: true },
  });
  if (!post || !canViewPost(viewerFromUser(authUser), post)) return NextResponse.json({ error: "Post not found" }, { status: 404 });

  // Don't allow reporting your own content
  if (post.userId === authUser.id) {
    return NextResponse.json({ error: "You cannot report your own content" }, { status: 400 });
  }

  await fileContentReport({
    post,
    reporterId: authUser.id,
    reason,
    description: typeof description === "string" ? description.trim().slice(0, 500) || null : null,
  });

  return NextResponse.json({ success: true });
}