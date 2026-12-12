import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { listSessions } from "@/server/services/session-list";

export async function GET(request: NextRequest) {
  const authUser = await getAuthUser(request);
  if (!authUser) return unauthorized();
  return NextResponse.json(await listSessions(authUser.id, authUser.liveSessionId ?? null));
}
