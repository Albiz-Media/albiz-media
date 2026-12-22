import type { NextRequest } from "next/server";
import { ADMIN_COOKIE, ADMIN_COOKIE_SECURE, isSecureRequest } from "./config";

/**
 * The admin cookie: host-only (no Domain, so `admin.example.com` never shares it with the
 * website), HttpOnly, SameSite=Strict, and `__Host-` prefixed over HTTPS.
 */

export function cookieName(secure: boolean): string {
  return secure ? ADMIN_COOKIE_SECURE : ADMIN_COOKIE;
}

export function sessionCookie(value: string, secure: boolean, maxAgeSeconds: number): string {
  return [
    `${cookieName(secure)}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

export function clearedCookie(secure: boolean): string {
  return sessionCookie("", secure, 0);
}

/** The admin cookie's value. Over HTTPS only the `__Host-` cookie counts, so a planted plain one is ignored. */
export function readAdminCookie(request: NextRequest): string | null {
  const secure = isSecureRequest(request);
  return request.cookies.get(cookieName(secure))?.value || null;
}
