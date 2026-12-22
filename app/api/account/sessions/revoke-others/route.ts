import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { revokeOtherSessions } from "@/server/services/session-list";

/** After this the browser must call `update()` to take over the new session version. */
export async function POST(request: NextRequest) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();
  return NextResponse.json(await revokeOtherSessions(authUser.id, authUser.liveSessionId ?? null));
}
