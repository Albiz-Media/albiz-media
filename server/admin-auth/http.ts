import { NextResponse, type NextRequest } from "next/server";
import { clearedCookie, sessionCookie } from "./cookie";
import { isSecureRequest } from "./config";
import { isSameOrigin } from "./origin";
import type { IssuedAdminSession } from "./session";

/** Small helpers for the admin sign-in routes. */

export const noStore = { "cache-control": "no-store" };

export function reply(body: unknown, status = 200, cookie?: string) {
  const headers = new Headers(noStore);
  if (cookie) headers.append("set-cookie", cookie);
  return NextResponse.json(body, { status, headers });
}

export const withSession = (request: NextRequest, session: IssuedAdminSession) =>
  sessionCookie(session.token, isSecureRequest(request), session.maxAgeSeconds);

export const withoutSession = (request: NextRequest) => clearedCookie(isSecureRequest(request));

/** The caller's address and browser, for the session list and for throttling. */
export function sourceOf(request: NextRequest) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return { userAgent: request.headers.get("user-agent"), ip: forwarded || request.headers.get("x-real-ip") || null };
}

/** Reads a JSON body of the sign-in routes: small, an object, or null. */
export async function readBody(request: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const text = await request.text();
    if (text.length > 4096) return null;
    const body = JSON.parse(text);
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

export const crossOrigin = (request: NextRequest) => (isSameOrigin(request) ? null : reply({ error: "Forbidden" }, 403));

const REFUSAL_TEXT = {
  invalid: "That did not work. Check what you typed and try again.",
  throttled: "Too many tries. Wait a few minutes, then try again.",
} as const;

export const refusal = (reason: "invalid" | "throttled") =>
  reply({ error: REFUSAL_TEXT[reason], reason }, reason === "throttled" ? 429 : 401);

/** A wrong password: how many tries are left before the next pause (or the pause that just began). */
export const wrongPassword = (triesLeft: number, pausedUntil: number | null) =>
  pausedUntil
    ? paused(pausedUntil)
    : reply({ error: "Incorrect email or password.", reason: "invalid", triesLeft }, 401);

/** Sign-in is paused for this email until `pausedUntil` (ms since 1970). */
export function paused(pausedUntil: number) {
  const retryAfterSeconds = Math.max(1, Math.ceil((pausedUntil - Date.now()) / 1000));
  const response = reply({ error: "Sign-in is paused for this email.", reason: "paused", pausedUntil, retryAfterSeconds }, 429);
  response.headers.set("retry-after", String(retryAfterSeconds));
  return response;
}
