import { createHmac } from "node:crypto";

/**
 * Settings of the admin sign-in. Everything here is read when needed (not at import), so one
 * image can start as the website, the admin or the phone API.
 */

export const ADMIN_COOKIE = "albiz-admin-session";
/** Browsers only accept this prefix on a Secure cookie with no Domain and Path=/, which is what we want. */
export const ADMIN_COOKIE_SECURE = "__Host-albiz-admin-session";

/** An admin session lasts at most this long from sign-in. There is no idle sign-out. */
export const SESSION_MS = 7 * 24 * 60 * 60_000;
/** Between the password and the emailed code. */
export const CHALLENGE_MS = 10 * 60_000;
/** `lastUsedAt` (shown in the session list) is written at most this often. */
export const TOUCH_EVERY_MS = 60_000;

/** Per address: wrong passwords, in total, that any one address may try in 15 minutes. */
export const MAX_PASSWORD_FAILURES_PER_IP = 30;
export const FAILURE_WINDOW_MS = 15 * 60_000;

/** The reset link works for this long, once. */
export const RESET_LINK_MS = 60 * 60_000;

/**
 * The address the admin lives at, for links in emails. On a separate admin host set `ADMIN_URL`
 * (for example https://admin.example.com); otherwise the website's address is used (one host).
 */
export function adminBaseUrl(): string {
  return (process.env.ADMIN_URL || process.env.NEXTAUTH_URL || "").replace(/\/+$/, "");
}

/**
 * The key that signs admin cookies. Production (and any container started as the admin portal)
 * must have its own `ADMIN_AUTH_SECRET`; without it nobody can sign in, which is the safe failure.
 * Only in development and tests is a key derived from `AUTH_SECRET` so a fresh checkout works.
 */
export function adminSecret(): Uint8Array {
  const own = process.env.ADMIN_AUTH_SECRET;
  if (own && own.length >= 32) return new TextEncoder().encode(own);

  const mustHaveOwn = process.env.NODE_ENV === "production" || process.env.PORTAL?.trim().toLowerCase() === "admin";
  if (!mustHaveOwn) {
    const base = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
    if (base) return createHmac("sha256", base).update("albiz-admin-session-dev-key").digest();
  }
  throw new Error("ADMIN_AUTH_SECRET is missing or shorter than 32 characters");
}

/** Whether to use the `__Host-` cookie: the request came over HTTPS. */
export function isSecureRequest(request: { headers: Headers; nextUrl?: { protocol: string } }): boolean {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (forwarded) return forwarded === "https";
  return request.nextUrl?.protocol === "https:";
}
