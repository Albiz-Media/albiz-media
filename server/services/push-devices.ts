import { prisma } from "@/lib/prisma";

// Push tokens: who owns them, which device they are on, and when they go.
// Web and mobile routes both use this, so the rules are the same.

export type DevicePlatform = "web" | "android" | "ios";

export type DeviceInput = {
  userId: number;
  /** The sign-in this device used. Null for a browser from before sign-ins were recorded. */
  sessionId: string | null;
  token: string;
  platform: DevicePlatform;
  installationId?: string | null;
  appVersion?: string | null;
};

/** A token not seen for this long is dropped by the daily job. The app registers again when it opens. */
export const STALE_TOKEN_DAYS = 60;

/**
 * Saves a token for a device. Safe to call on every app start.
 * - The same token moves to the signed-in user (a shared browser, a phone passed on).
 * - A new token from the same install replaces the old one, because Firebase changes tokens now and then.
 */
export async function registerDevice(input: DeviceInput): Promise<void> {
  const installationId = input.installationId ?? null;
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    if (installationId) {
      await tx.pushToken.deleteMany({
        where: { userId: input.userId, installationId, token: { not: input.token } },
      });
    }
    await tx.pushToken.upsert({
      where: { token: input.token },
      create: {
        userId: input.userId,
        token: input.token,
        platform: input.platform,
        installationId,
        appVersion: input.appVersion ?? null,
        sessionId: input.sessionId,
        lastSeenAt: now,
      },
      update: {
        userId: input.userId,
        platform: input.platform,
        installationId,
        appVersion: input.appVersion ?? null,
        sessionId: input.sessionId,
        lastSeenAt: now,
      },
    });
  });
}

/**
 * Stops pushes to one device. Only the user's own tokens are touched.
 * With neither a token nor an installation id, it removes the tokens of this sign-in.
 */
export async function removeDevice(input: {
  userId: number;
  sessionId: string | null;
  token?: string | null;
  installationId?: string | null;
}): Promise<number> {
  const where = input.token
    ? { userId: input.userId, token: input.token }
    : input.installationId
      ? { userId: input.userId, installationId: input.installationId }
      : input.sessionId
        ? { userId: input.userId, sessionId: input.sessionId }
        : null;
  if (!where) return 0;
  const { count } = await prisma.pushToken.deleteMany({ where });
  return count;
}

/** Called when a sign-in ends: that device must stop getting this account's pushes. */
export async function removeSessionTokens(sessionIds: string[]): Promise<void> {
  if (sessionIds.length === 0) return;
  await prisma.pushToken.deleteMany({ where: { sessionId: { in: sessionIds } } });
}

/** Daily cleanup. Returns how many tokens were removed. */
export async function removeStaleTokens(now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - STALE_TOKEN_DAYS * 24 * 60 * 60_000);
  const { count } = await prisma.pushToken.deleteMany({ where: { lastSeenAt: { lt: before } } });
  return count;
}
