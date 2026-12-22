import { NextResponse, type NextRequest } from "next/server";
import { overLimit } from "@/lib/api-guard";
import { isSameOrigin } from "./origin";
import { loadAdminSession, type AdminSession, type AdminUser } from "./session";

/**
 * The admin guard that reads the ADMIN COOKIE (never the website's session, never a phone token).
 * `requireAdminSession` in app/lib/auth-guards.ts is this function.
 */

export type AdminGuardResult =
  | { user: AdminUser; session: AdminSession; error: null }
  | { user: null; session: null; error: NextResponse };

const refuse = (status: number, error: string): AdminGuardResult => ({ user: null, session: null, error: NextResponse.json({ error }, { status }) });

export async function requireAdminCookie(
  request: NextRequest,
  options: { limit?: { name: string; perMinute: number } } = {},
): Promise<AdminGuardResult> {
  if (!isSameOrigin(request)) return refuse(403, "Forbidden");
  const session = await loadAdminSession(request);
  if (!session) return refuse(401, "Unauthorized");
  if (options.limit) {
    const tooMany = await overLimit(`${options.limit.name}:user:${session.user.id}`, options.limit.perMinute);
    if (tooMany) return { user: null, session: null, error: tooMany };
  }
  return { user: session.user, session, error: null };
}
