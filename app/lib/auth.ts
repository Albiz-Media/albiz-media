import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/auth";
import { endAllSessions } from "@/server/auth/sessions";
import { bridgedWebUser } from "@/server/http/web-bridge";

export async function getAuthUser(request?: NextRequest) {
  // A mobile route calling this website handler for a person it has already checked
  // (server/http/web-bridge.ts). Only server code can set this; it never comes from a request.
  const bridged = bridgedWebUser();
  if (bridged) return bridged;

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
