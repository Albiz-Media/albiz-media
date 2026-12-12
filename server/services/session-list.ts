import { prisma } from "@/lib/prisma";
import { endSession } from "@/server/auth/sessions";

// The "Active sessions" list, shared by the web and mobile routes.

export type ActiveSession = {
  id: string;
  current: boolean;
  platform: string;
  browser: string | null;
  os: string | null;
  deviceModel: string | null;
  appVersion: string | null;
  lastActiveAt: string;
  createdAt: string;
};

async function sessionVersionOf(userId: number): Promise<number> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { sessionVersion: true } });
  return user.sessionVersion;
}

export async function listSessions(userId: number, currentId: string | null): Promise<ActiveSession[]> {
  const rows = await prisma.userSession.findMany({
    where: {
      userId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
      sessionVersion: await sessionVersionOf(userId),
    },
    orderBy: { lastUsedAt: "desc" },
    take: 50,
  });
  return rows
    .map((row) => ({
      id: row.id,
      current: row.id === currentId,
      platform: row.platform,
      browser: row.browser,
      os: row.osVersion,
      deviceModel: row.deviceModel,
      appVersion: row.appVersion,
      lastActiveAt: row.lastUsedAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
    }))
    .sort((a, b) => Number(b.current) - Number(a.current));
}

/** Signs one other device out. False when it is not a live session of this user. */
export async function revokeSession(userId: number, sessionId: string): Promise<boolean> {
  const own = await prisma.userSession.findFirst({
    where: { id: sessionId, userId, revokedAt: null },
    select: { id: true },
  });
  if (!own) return false;
  await endSession(own.id, "USER_REVOKED"); // also removes that device's push tokens
  return true;
}

/**
 * Signs out every device but the current one. The session version goes up too,
 * which ends browser sign-ins from before sessions were recorded. A current
 * sign-in without a record cannot be kept: `keptCurrent` is then false.
 */
export async function revokeOtherSessions(userId: number, currentId: string | null) {
  const current = currentId
    ? await prisma.userSession.findFirst({ where: { id: currentId, userId, revokedAt: null }, select: { id: true } })
    : null;

  const { sessionVersion } = await prisma.user.update({
    where: { id: userId },
    data: { sessionVersion: { increment: 1 } },
    select: { sessionVersion: true },
  });
  if (current) {
    await prisma.userSession.update({ where: { id: current.id }, data: { sessionVersion } });
  }
  await prisma.userSession.updateMany({
    where: { userId, revokedAt: null, ...(current ? { id: { not: current.id } } : {}) },
    data: { revokedAt: new Date(), revokedReason: "USER_REVOKED" },
  });
  // Pushes stop on every device but this one. Tokens from before sign-ins were
  // recorded have no session and are dropped too; the browser registers again.
  await prisma.pushToken.deleteMany({
    where: { userId, ...(current ? { OR: [{ sessionId: null }, { sessionId: { not: current.id } }] } : {}) },
  });
  return { keptCurrent: current !== null };
}
