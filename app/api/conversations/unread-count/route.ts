import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { rateLimit } from "@/lib/rate-limit";

// Lightweight companion to GET /api/conversations: that route returns full
// conversation + message payloads and is only polled while /messages is
// mounted (see app/lib/useChat.ts), so there was nothing cheap for the rest
// of the app (e.g. the global nav) to poll for an unread-messages badge.
// This just sums the already-maintained per-conversation unreadCount column.
export async function GET(req: NextRequest) {
  const authUser = await getAuthUser(req);
  if (!authUser) return unauthorized();

  const pollLimit = await rateLimit(`conversations-unread-count:${authUser.id}`, 120, 60_000);
  if (!pollLimit.allowed) {
    return NextResponse.json(pollLimit.error, {
      status: 429,
      headers: { "Retry-After": String(Math.ceil((pollLimit.resetAt - Date.now()) / 1000)) },
    });
  }

  const result = await prisma.conversation.aggregate({
    where: { participantId: authUser.id },
    _sum: { unreadCount: true },
  });

  return NextResponse.json({ count: result._sum.unreadCount ?? 0 });
}
