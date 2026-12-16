import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { endAllSessions } from "@/server/auth/sessions";
import { bridgedWebUser } from "@/server/http/web-bridge";
import { cookieName } from "@/server/admin-auth/cookie";
import { isSecureRequest } from "@/server/admin-auth/config";
import { isSameOriginHeaders } from "@/server/admin-auth/origin";
import { loadAdminSessionFromCookie } from "@/server/admin-auth/session";
import { cookies, headers } from "next/headers";

/**
 * An admin signed in with the ADMIN COOKIE, for the website routes the admin screens share
 * (upload, search helpers, the editors). Same powers as an ADMIN website session, no more: the
 * session is checked against the database, and a request that changes something must come from
 * the admin's own origin. Null for everyone else, and without touching the database when there
 * is no admin cookie at all.
 */
async function adminCookieUser(request?: NextRequest) {
  // The website and phone-API containers never honour it: a request that carries the admin
  // cookie to them (only by hand, because the cookie belongs to the admin's own host) gets no
  // admin powers there. An unsplit app (PORTAL unset or all) still does, as before.
  const portal = process.env.PORTAL?.trim().toLowerCase();
  if (portal === "web" || portal === "api") return null;
  try {
    const requestHeaders = request ? request.headers : await headers();
    const secure = isSecureRequest({ headers: requestHeaders, nextUrl: request?.nextUrl });
    const cookie = request ? request.cookies.get(cookieName(secure))?.value : (await cookies()).get(cookieName(secure))?.value;
    if (!cookie) return null;
    if (!isSameOriginHeaders(requestHeaders, request ? request.method : null)) return null;
    return (await loadAdminSessionFromCookie(cookie))?.user ?? null;
  } catch {
    return null; // no request in scope (a test or a background job)
  }
}

export async function getAuthUser(request?: NextRequest) {
  // A mobile route calling this website handler for a person it has already checked
  // (server/http/web-bridge.ts). Only server code can set this; it never comes from a request.
  const bridged = bridgedWebUser();
  if (bridged) return bridged;

  return (await websiteUser()) ?? (await adminCookieUser(request));
}

async function websiteUser() {
  try {
    const session = await auth();
    if (!session?.user) return null;

    const userId = parseInt((session.user as any).id);
    if (isNaN(userId)) return null;

    // The session row is read with the user, so an ended session is refused at once.
    // Sign-ins from before sessions were recorded have no id and are not affected.
    const sessionId: string | null = (session.user as any).sessionId ?? null;
    const users = await prisma.$queryRaw<any[]>`
      SELECT u.id, u.role, u."canPost", u.banned, u.handle, u.name, u.email, u."sessionVersion",
             s.id AS "liveSessionId"
      FROM "User" u
      LEFT JOIN "UserSession" s ON s.id = ${sessionId} AND s."userId" = u.id AND s."revokedAt" IS NULL
      WHERE u.id = ${userId}
    `;

    const user = users[0];
    if (!user || user.banned) return null;
    if (sessionId && !user.liveSessionId) return null;

    // Invalidate sessions whose version no longer matches the DB.
    // This fires when a password is changed, a ban is applied, or an admin
    // forces a logout by incrementing sessionVersion.
    const tokenVersion = (session.user as any).sessionVersion ?? 1;
    if (tokenVersion !== user.sessionVersion) return null;

    return user;
  } catch (error) {
    console.error("Auth - Error getting user:", error);
    return null;
  }
}

export function unauthorized() {
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}

/** Increment sessionVersion to immediately invalidate all existing JWTs for a user. */
export async function invalidateUserSessions(userId: number): Promise<void> {
  await prisma.$executeRaw`
    UPDATE "User" SET "sessionVersion" = "sessionVersion" + 1 WHERE id = ${userId}
  `;
  await endAllSessions(userId, "FORCED");
}
