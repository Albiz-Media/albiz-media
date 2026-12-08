import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";

// Server-to-server only: the realtime WS server calls this on a connection's
// auth success and on its close, so the connection's own lifecycle becomes
// an additional lastSeenAt touch — "presence-via-connection-state"
// (docs/websocket-architecture-comparison.md §12 Phase 4) — on top of, not
// instead of, the existing client-driven POST /api/users/presence heartbeat
// (kept exactly as-is, including its 15s/5min cadence, per RT-8).
export async function POST(req: NextRequest) {
  const secret = process.env.REALTIME_INTERNAL_SECRET;
  const auth = req.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { userId } = await req.json();
  if (typeof userId !== "number") {
    return NextResponse.json({ error: "Missing or invalid userId" }, { status: 400 });
  }

  const limit = await rateLimit(`realtime-presence-touch:${userId}`, 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(limit.error, { status: 429 });
  }

  try {
    await prisma.user.update({
      where: { id: userId },
      data: { lastSeenAt: new Date() },
    });
    return NextResponse.json({ ok: true });
  } catch {
    // Most likely a userId that no longer exists — not actionable here.
    return NextResponse.json({ ok: true });
  }
}
