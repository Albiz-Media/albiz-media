import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { rateLimit } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  const authUser = await getAuthUser(req);
  if (!authUser) return unauthorized();

  // RT-5: the client pings this every 15s (chat-mounted) / 5min (global);
  // 30/min gives generous headroom over that while still bounding abuse.
  const pingLimit = await rateLimit(`presence-ping:${authUser.id}`, 30, 60_000);
  if (!pingLimit.allowed) {
    return NextResponse.json(pingLimit.error, {
      status: 429,
      headers: { "Retry-After": String(Math.ceil((pingLimit.resetAt - Date.now()) / 1000)) },
    });
  }

  const { userId, publicKey } = await req.json();
  if (!userId || authUser.id !== userId) {
    return NextResponse.json({ error: "Missing or invalid userId" }, { status: 400 });
  }

  try {
    const data: Record<string, unknown> = { lastSeenAt: new Date() };
    if (publicKey) data.publicKey = publicKey;

    await prisma.user.update({
      where: { id: authUser.id },
      data,
    });
    // One row per user per day (retention history). Best effort; never affects presence.
    await prisma.$executeRaw`INSERT INTO "UserActiveDay" ("userId", day) VALUES (${authUser.id}, (NOW() AT TIME ZONE 'UTC')::date) ON CONFLICT DO NOTHING`.catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("Presence error:", e.message);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
