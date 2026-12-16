import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { describeUserAgent } from "@/server/auth/user-agent";
import { endSession } from "@/server/auth/sessions";
import { SESSION_MS, TOUCH_EVERY_MS } from "./config";
import { readAdminCookie } from "./cookie";
import { signSessionToken, verifySessionToken } from "./token";

/**
 * Admin sessions. Each one is a `UserSession` row with platform "admin", so it shows in the
 * account's session list, ends with "sign out everywhere" or a password change, and is checked
 * against the database on EVERY admin request (the cookie alone is never enough).
 */

export type IssuedAdminSession = { token: string; maxAgeSeconds: number; sessionId: string };

export type AdminUser = {
  id: number;
  role: string;
  canPost: boolean;
  banned: boolean;
  handle: string;
  name: string;
  email: string;
  sessionVersion: number;
  twoFactorEnabled: boolean;
};

export type AdminSession = { user: AdminUser; sessionId: string };

export async function createAdminSession(input: {
  userId: number;
  sessionVersion: number;
  userAgent?: string | null;
  ip?: string | null;
}): Promise<IssuedAdminSession> {
  const lifetime = SESSION_MS;
  const { browser, os } = describeUserAgent(input.userAgent);
  const row = await prisma.userSession.create({
    data: {
      userId: input.userId,
      sessionVersion: input.sessionVersion,
      platform: "admin",
      browser,
      osVersion: os,
      ip: input.ip ?? null,
      expiresAt: new Date(Date.now() + lifetime),
    },
    select: { id: true },
  });
  const token = await signSessionToken({ sid: row.id, uid: input.userId, sv: input.sessionVersion }, lifetime);
  return { token, maxAgeSeconds: Math.floor(lifetime / 1000), sessionId: row.id };
}

export function endAdminSession(sessionId: string) {
  return endSession(sessionId, "LOGOUT");
}

type Row = AdminUser & {
  sid: string;
  platform: string;
  expiresAt: Date;
  lastUsedAt: Date;
  revokedAt: Date | null;
};

/**
 * The admin behind this request, or null. Null for: no cookie, a forged or expired cookie, an
 * ended or expired session, a non-admin, a banned user, and a changed session version.
 */
export async function loadAdminSession(request: NextRequest): Promise<AdminSession | null> {
  const cookie = readAdminCookie(request);
  return cookie ? loadAdminSessionFromCookie(cookie) : null;
}

/** Same, from the cookie's value (for code that has no NextRequest, like `getAuthUser()`). */
export async function loadAdminSessionFromCookie(cookie: string): Promise<AdminSession | null> {
  const claims = await verifySessionToken(cookie);
  if (!claims) return null;

  const rows = await prisma.$queryRaw<Row[]>`
    SELECT u.id, u.role, u."canPost", u.banned, u.handle, u.name, u.email, u."sessionVersion", u."twoFactorEnabled",
           s.id AS sid, s.platform, s."expiresAt", s."lastUsedAt", s."revokedAt"
    FROM "UserSession" s
    JOIN "User" u ON u.id = s."userId"
    WHERE s.id = ${claims.sid}
  `;
  const row = rows[0];
  if (!row) return null;
  const now = Date.now();
  if (row.platform !== "admin" || row.id !== claims.uid) return null;
  if (row.revokedAt || row.expiresAt.getTime() <= now) return null;
  if (row.role !== "ADMIN" || row.banned) return null;
  if (row.sessionVersion !== claims.sv) return null;

  if (now - row.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
    await prisma.userSession.updateMany({ where: { id: row.sid, revokedAt: null }, data: { lastUsedAt: new Date(now) } }).catch(() => {});
  }
  const { sid, platform: _platform, expiresAt: _expiresAt, lastUsedAt: _lastUsedAt, revokedAt: _revokedAt, ...user } = row;
  return { user, sessionId: sid };
}
