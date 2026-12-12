import { prisma } from "@/lib/prisma";
import { ApiError } from "@/server/http/errors";
import { verifyAccessToken } from "./tokens";

/**
 * The signed-in user of a mobile request, checked against the database every
 * time, so a ban or an ended session applies at once.
 *
 * `UNAUTHORIZED` tells the app to refresh its tokens, `SESSION_EXPIRED` that it
 * has to sign in again.
 */
export async function requireMobileUser(request: Request): Promise<{ userId: number; sessionId: string }> {
  const [scheme, token] = (request.headers.get("authorization") ?? "").split(" ");
  const claims = scheme?.toLowerCase() === "bearer" && token ? await verifyAccessToken(token) : null;
  if (!claims) throw new ApiError("UNAUTHORIZED", "Please sign in.");

  const session = await prisma.userSession.findUnique({
    where: { id: claims.sessionId },
    select: {
      userId: true,
      revokedAt: true,
      expiresAt: true,
      sessionVersion: true,
      user: { select: { banned: true, deactivatedAt: true, sessionVersion: true } },
    },
  });
  if (session?.user.banned) throw new ApiError("ACCOUNT_BANNED", "This account is suspended.");
  if (
    !session ||
    session.userId !== claims.userId ||
    session.revokedAt ||
    session.expiresAt <= new Date() ||
    session.user.deactivatedAt ||
    session.user.sessionVersion !== session.sessionVersion
  ) {
    throw new ApiError("SESSION_EXPIRED", "Your session has ended. Please sign in again.");
  }
  // The session lives on but this token is out of date, e.g. after "sign out other devices".
  if (claims.sessionVersion !== session.sessionVersion) {
    throw new ApiError("UNAUTHORIZED", "Please sign in.");
  }

  return { userId: claims.userId, sessionId: claims.sessionId };
}
