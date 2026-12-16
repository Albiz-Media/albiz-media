import { NextRequest } from "next/server";
import { loadAdminSession, endAdminSession } from "@/server/admin-auth/session";
import { crossOrigin, reply, withoutSession } from "@/server/admin-auth/http";

// PUBLIC BY NATURE: ends the session the cookie names (if it is a live one) and clears the cookie.
export async function POST(request: NextRequest) {
  const blocked = crossOrigin(request);
  if (blocked) return blocked;
  const session = await loadAdminSession(request);
  if (session) await endAdminSession(session.sessionId);
  return reply({ ok: true }, 200, withoutSession(request));
}
