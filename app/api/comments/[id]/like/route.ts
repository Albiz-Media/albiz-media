import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { ApiError } from "@/server/http/errors";
import { setCommentLike } from "@/server/services/comments";

// Website hearts for post comments and replies. The app's route calls the same service, so the
// limits, the block rules and the count are identical. Both methods are safe to repeat.
async function setLike(request: NextRequest, params: Promise<{ id: string }>, liked: boolean) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();
  const commentId = Number((await params).id);
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return NextResponse.json({ error: "Invalid comment ID" }, { status: 400 });
  }
  try {
    return NextResponse.json(await setCommentLike(authUser.id, commentId, liked));
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status, headers: err.headers });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return setLike(request, params, true);
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return setLike(request, params, false);
}
