import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { signRealtimeToken } from "@/lib/realtime-token";

const TOKEN_TTL_SECONDS = 60;

// Kill switch (docs/websocket-architecture-comparison.md §13.1): with
// REALTIME_ENABLED unset/false this endpoint behaves as if it doesn't
// exist, so flag-off behavior stays byte-for-byte identical to today.
export async function POST(req: NextRequest) {
  if (process.env.REALTIME_ENABLED !== "true") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const authUser = await getAuthUser(req);
  if (!authUser) return unauthorized();

  try {
    const token = signRealtimeToken(
      {
        userId: authUser.id,
        role: authUser.role,
        sessionVersion: authUser.sessionVersion,
      },
      TOKEN_TTL_SECONDS
    );
    return NextResponse.json({ token, expiresInSeconds: TOKEN_TTL_SECONDS });
  } catch (err) {
    console.error("[realtime/token] Failed to mint token:", err);
    return NextResponse.json({ error: "Realtime not configured" }, { status: 503 });
  }
}
