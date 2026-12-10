import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser, unauthorized } from "@/app/lib/auth";

// PATCH /api/conversations/[id]/mute — toggle mute for the caller's own view
// of this conversation only. Unlike encryptionEnabled (shared, mirrored to
// both participants' rows), muting is a personal preference and must never
// touch the other participant's conversation row.
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authUser = await getAuthUser(req);
  if (!authUser) return unauthorized();

  const { id } = await params;
  const conversationId = Number(id);

  const { muted } = await req.json();
  if (typeof muted !== "boolean") {
    return NextResponse.json({ error: "Missing muted" }, { status: 400 });
  }

  // Verify the user owns this conversation (IDOR fix)
  const conv = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: { participantId: true },
  });
  if (!conv || conv.participantId !== authUser.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await prisma.conversation.update({
    where: { id: conversationId },
    data: { muted },
  });

  return NextResponse.json({ ok: true, muted });
}
