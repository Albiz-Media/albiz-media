import { prisma } from "@/lib/prisma";
import type { ClientInfo, Platform } from "@/server/http/client-info";
import { hashRefreshToken, newRefreshToken } from "./tokens";
import { removeSessionTokens } from "@/server/services/push-devices";
import { describeUserAgent } from "./user-agent";

// One row per sign-in, for browsers and phones alike. Ending a row signs that
// device out on its next request.

export const SESSION_MS = 30 * 24 * 60 * 60_000;
/** A phone on a weak network may send the same refresh token again this soon. */
export const REUSE_GRACE_MS = 30_000;

export type EndReason =
  | "LOGOUT"
  | "REPLACED"
  | "REFRESH_REUSE"
  | "PASSWORD_RESET"
  | "DEACTIVATED"
  | "FORCED"
  | "USER_REVOKED"
  | "DELETION_REQUESTED";

const expiry = () => new Date(Date.now() + SESSION_MS);

// ─── Ending ──────────────────────────────────────────────────────────────────

export async function endSession(sessionId: string, reason: EndReason): Promise<void> {
  await prisma.userSession.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: reason },
  });
  await removeSessionTokens([sessionId]); // that device stops getting this account's pushes
}

/** Signs the user out everywhere and stops pushes to their devices. */
export async function endAllSessions(userId: number, reason: EndReason): Promise<void> {
  await prisma.userSession.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: reason },
  });
  await prisma.pushToken.deleteMany({ where: { userId } });
}

// ─── Browsers ────────────────────────────────────────────────────────────────

export async function createWebSession(input: {
  userId: number;
  sessionVersion: number;
  userAgent?: string | null;
  ip?: string | null;
}): Promise<string> {
  const { browser, os } = describeUserAgent(input.userAgent);
  const session = await prisma.userSession.create({
    data: {
      userId: input.userId,
      sessionVersion: input.sessionVersion,
      platform: "web",
      browser,
      osVersion: os,
      ip: input.ip ?? null,
      expiresAt: expiry(),
    },
    select: { id: true },
  });
  return session.id;
}

// The web sign-in is read many times per page, so a live answer is kept briefly.
// API calls do not rely on this: getAuthUser reads the row every time.
const CHECK_EVERY_MS = 30_000;
const TOUCH_EVERY_MS = 5 * 60_000;
const checked = new Map<string, number>();

/** Whether this sign-in is still live and was issued for that session version. */
export async function webSessionHasVersion(sessionId: string | undefined, sessionVersion: number) {
  if (!sessionId) return false;
  const session = await prisma.userSession.findFirst({
    where: { id: sessionId, revokedAt: null, sessionVersion },
    select: { id: true },
  });
  return session !== null;
}

/** False once the session was ended. Also keeps `lastUsedAt` roughly current. */
export async function isWebSessionLive(sessionId: string): Promise<boolean> {
  const now = Date.now();
  if (now - (checked.get(sessionId) ?? 0) < CHECK_EVERY_MS) return true;

  try {
    const session = await prisma.userSession.findUnique({
      where: { id: sessionId },
      select: { revokedAt: true, lastUsedAt: true },
    });
    if (!session || session.revokedAt) {
      checked.delete(sessionId);
      return false;
    }
    if (now - session.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
      await prisma.userSession.updateMany({
        where: { id: sessionId, revokedAt: null },
        data: { lastUsedAt: new Date(), expiresAt: expiry() },
      });
    }
    if (checked.size > 10_000) checked.clear();
    checked.set(sessionId, now);
    return true;
  } catch (error) {
    // A database hiccup must not sign everybody out.
    console.error("[sessions] could not check a web session:", error);
    return true;
  }
}

// ─── Phones ──────────────────────────────────────────────────────────────────

export type IssuedRefreshToken = { token: string; expiresAt: Date };

async function issueRefreshToken(sessionId: string): Promise<IssuedRefreshToken> {
  const token = newRefreshToken();
  const expiresAt = expiry();
  await prisma.mobileRefreshToken.create({
    data: { sessionId, tokenHash: hashRefreshToken(token), expiresAt },
  });
  return { token, expiresAt };
}

const describeClient = (client: ClientInfo | null) => ({
  deviceModel: client?.model ?? null,
  osVersion: client?.os ?? null,
  appVersion: client?.version ?? null,
  build: client?.build ?? null,
});

export async function createMobileSession(input: {
  userId: number;
  sessionVersion: number;
  installationId: string;
  platform: Platform;
  client: ClientInfo | null;
  ip: string | null;
}) {
  const { userId, installationId } = input;
  // One live session per installed app: signing in again replaces it.
  await prisma.userSession.updateMany({
    where: { userId, installationId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: "REPLACED" },
  });
  const session = await prisma.userSession.create({
    data: {
      userId,
      installationId,
      platform: input.platform,
      sessionVersion: input.sessionVersion,
      ip: input.ip,
      expiresAt: expiry(),
      ...describeClient(input.client),
    },
    select: { id: true },
  });
  return { sessionId: session.id, refresh: await issueRefreshToken(session.id) };
}

/**
 * Swaps a refresh token for a new one. Each works once; sending a used one again
 * after the short grace means it was copied, so the whole session ends.
 */
export async function rotateRefreshToken(
  token: string,
  context: { client: ClientInfo | null; ip: string | null },
) {
  const row = await prisma.mobileRefreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(token) },
    include: {
      session: {
        include: { user: { select: { banned: true, deactivatedAt: true, sessionVersion: true } } },
      },
    },
  });
  if (!row) return null;

  const { session } = row;
  const { user } = session;
  const dead =
    session.revokedAt !== null ||
    row.expiresAt <= new Date() ||
    user.deactivatedAt !== null ||
    user.sessionVersion !== session.sessionVersion;
  if (user.banned) return { banned: true as const };
  if (dead) return null;

  if (row.usedAt && Date.now() - row.usedAt.getTime() > REUSE_GRACE_MS) {
    await endSession(session.id, "REFRESH_REUSE");
    return null;
  }
  if (!row.usedAt) {
    // Two requests at once both pass: the second falls inside the grace.
    await prisma.mobileRefreshToken.updateMany({
      where: { id: row.id, usedAt: null },
      data: { usedAt: new Date() },
    });
  }

  await prisma.userSession.update({
    where: { id: session.id },
    data: {
      lastUsedAt: new Date(),
      expiresAt: expiry(),
      ...(context.ip ? { ip: context.ip } : {}),
      // The app may have been updated since it signed in.
      ...(context.client ? describeClient(context.client) : {}),
    },
  });

  return {
    banned: false as const,
    userId: session.userId,
    sessionId: session.id,
    sessionVersion: session.sessionVersion,
    refresh: await issueRefreshToken(session.id),
  };
}

/** Logout. Works with a used or expired token too: it only ends a session. */
export async function endSessionByRefreshToken(token: string): Promise<void> {
  const row = await prisma.mobileRefreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(token) },
    select: { sessionId: true },
  });
  if (row) await endSession(row.sessionId, "LOGOUT");
}
