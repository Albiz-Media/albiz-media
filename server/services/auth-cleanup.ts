import { prisma } from "@/lib/prisma";
import { removeStaleTokens } from "@/server/services/push-devices";

// The daily job that removes what sign-in and push leave behind.

const DAY_MS = 24 * 60 * 60_000;

/** How long an ended or expired sign-in is kept (so "signed out" can still be explained). */
export const SESSION_KEEP_DAYS = 30;

export type AuthCleanupResult = { codes: number; refreshTokens: number; sessions: number; pushTokens: number };

export async function cleanupAuthData(now = new Date()): Promise<AuthCleanupResult> {
  const dayAgo = new Date(now.getTime() - DAY_MS);
  const sessionCutoff = new Date(now.getTime() - SESSION_KEEP_DAYS * DAY_MS);

  const codes = await prisma.authCode.deleteMany({ where: { expiresAt: { lt: dayAgo } } });
  const refreshTokens = await prisma.mobileRefreshToken.deleteMany({ where: { expiresAt: { lt: dayAgo } } });
  // Deleting a session also deletes its refresh tokens and push tokens (cascade).
  const sessions = await prisma.userSession.deleteMany({
    where: { OR: [{ revokedAt: { lt: sessionCutoff } }, { expiresAt: { lt: sessionCutoff } }] },
  });
  const pushTokens = await removeStaleTokens(now);

  const result = {
    codes: codes.count,
    refreshTokens: refreshTokens.count,
    sessions: sessions.count,
    pushTokens,
  };
  console.log(`[MAINTENANCE] auth cleanup: ${JSON.stringify(result)}`);
  return result;
}
