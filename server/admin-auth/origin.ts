import type { NextRequest } from "next/server";

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Browsers attach the admin cookie to any request from a page on the same *site*, which includes
 * the public website (www.example.com) when the admin is admin.example.com. The cookie's
 * SameSite=Strict does not stop that. So every request that changes something must come from the
 * admin's own origin: a present `Origin` has to match this host; with no `Origin`, a browser's
 * `Sec-Fetch-Site` must say same-origin (non-browser clients send neither and carry no victim cookie).
 */
export function isSameOrigin(request: NextRequest): boolean {
  return isSameOriginHeaders(request.headers, request.method);
}

/** The same check from bare headers. Pass method `null` when it is not known: it is then treated as a changing request. */
export function isSameOriginHeaders(headers: Pick<Headers, "get">, method: string | null): boolean {
  if (method && SAFE.has(method)) return true;

  const host = headers.get("x-forwarded-host")?.split(",")[0]?.trim() || headers.get("host");
  const origin = headers.get("origin");
  if (origin) {
    try {
      return !!host && new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  const fetchSite = headers.get("sec-fetch-site");
  return !fetchSite || fetchSite === "same-origin" || fetchSite === "none";
}
