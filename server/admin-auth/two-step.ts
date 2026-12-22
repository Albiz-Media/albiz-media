import { NextRequest } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { confirmEnable, disable, startEnable } from "@/server/services/two-factor-settings";
import { reply, sourceOf } from "./http";

/**
 * The admin's own "turn two-step verification on / off" (the Account & security screen).
 * It is the same engine the website settings and the phone app use (server/services/two-factor-settings.ts);
 * only the guard (the admin cookie) and the answers are the admin's. Each step is limited per admin.
 */

const LIMIT = 5;
const WINDOW_MS = 15 * 60_000;

async function limited(name: string, userId: number) {
  const result = await rateLimit(`admin-2fa-${name}:${userId}`, LIMIT, WINDOW_MS);
  if (result.allowed) return null;
  const retryAfterSeconds = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
  const response = reply({ error: "Too many tries. Wait a few minutes, then try again.", reason: "throttled", retryAfterSeconds }, 429);
  response.headers.set("retry-after", String(retryAfterSeconds));
  return response;
}

export async function sendEnableCodeFor(userId: number) {
  const blocked = await limited("send", userId);
  if (blocked) return blocked;
  const result = await startEnable(userId);
  if (result === "already_on") return reply({ error: "Two-step verification is already on.", reason: "already_on" }, 409);
  return reply({ sent: true });
}

export async function confirmEnableFor(userId: number, code: unknown, request: NextRequest) {
  const blocked = await limited("confirm", userId);
  if (blocked) return blocked;
  if (typeof code !== "string" || !/^\d{6}$/.test(code.trim())) {
    return reply({ error: "Enter the 6-digit code.", reason: "invalid" }, 400);
  }
  if (!(await confirmEnable(userId, code.trim()))) {
    return reply({ error: "That code didn't work. Check the newest email, or ask for a new code.", reason: "invalid" }, 400);
  }
  await writeAuditLog({ action: "AUTH_2FA_ENABLE", actorId: userId, targetId: userId, targetType: "user", ip: sourceOf(request).ip });
  return reply({ enabled: true });
}

export async function disableFor(userId: number, password: unknown, request: NextRequest) {
  const blocked = await limited("disable", userId);
  if (blocked) return blocked;
  if (typeof password !== "string" || !password) return reply({ error: "Enter your password.", reason: "invalid" }, 400);
  if (!(await disable(userId, { password }))) {
    return reply({ error: "That password is not right.", reason: "invalid" }, 400);
  }
  await writeAuditLog({ action: "AUTH_2FA_DISABLE", actorId: userId, targetId: userId, targetType: "user", ip: sourceOf(request).ip });
  return reply({ enabled: false });
}
