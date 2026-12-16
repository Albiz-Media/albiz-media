import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { extractIp } from "./lib/extract-ip";
import { decide, parsePortal } from "./server/portal/gate";

// Known app domains — requests from these are normal app traffic
const APP_HOSTS = new Set([
  ...(process.env.NEXT_PUBLIC_ALLOWED_DOMAINS?.split(",") || process.env.ALLOWED_DOMAINS?.split(",") || ["localhost", "localhost:3000", "albizmedia.com", "www.albizmedia.com"]),
]);

export default async function proxy(request: NextRequest) {
  const host = request.headers.get("host") || "";
  const hostname = host.split(":")[0];
  const path = request.nextUrl.pathname;

  // PORTAL gate: one image, several containers. PORTAL (web | admin | api | all) is read here, at
  // request time, so the same image can be started as any of them. `all` (also unset) answers
  // everything exactly as before. See server/portal/ for the route inventory and the rules.
  const portal = parsePortal(process.env.PORTAL);
  if (portal !== "all") {
    const decision = decide(portal, request.method, path, { development: process.env.NODE_ENV === "development" });
    if (!decision.allow) return portalNotFound(path);
  }

  // API routes check their own caller; the page rules below (roles, custom domains) are for pages.
  // The matcher has to let /api through because the gate above must see it.
  if (path === "/api" || path.startsWith("/api/")) return NextResponse.next();
  // Read the session directly from the JWT cookie instead of wrapping this
  // in NextAuth's `auth()` HOC — that HOC calls next-auth's internal
  // `reqWithEnvURL`, which destructures `req.nextUrl.href` whenever
  // AUTH_URL/NEXTAUTH_URL is set (it is, here). `getToken` never touches
  // `nextUrl`, only `request.headers`, so it can't hit that crash.
  //
  // Derive `secureCookie` from AUTH_URL/NEXTAUTH_URL (same logic NextAuth
  // uses when SETTING the cookie) instead of the request protocol — otherwise
  // localhost requests (http:) look for the wrong cookie name and salt.
  const useSecureCookie = (process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? request.nextUrl.href).startsWith("https");
  const token = (await getToken({
    req: request,
    secret: process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET,
    secureCookie: useSecureCookie,
  })) as any;
  const role = token?.role;

  // 1. Enforce Admin Routes
  if (path.startsWith("/admin")) {
    // Allow signed-out visitors to reach the admin layout's sign-in form.
    // Authenticated non-admin users still cannot enter admin pages.
    if (role !== "ADMIN" && token) return NextResponse.redirect(new URL("/", request.url));
  }

  // 2. Enforce Author Routes
  if (path.startsWith("/authors")) {
    if (role !== "AUTHOR" && role !== "ADMIN") return NextResponse.redirect(new URL("/", request.url));
  }

  // 2b. Enforce Editor Routes
  if (path.startsWith("/editor")) {
    if (role !== "EDITOR" && role !== "ADMIN") return NextResponse.redirect(new URL("/", request.url));
  }

  // 2c. "/uploaders" (plural) has no page of its own — send it to the real destination
  // instead of letting it fall through to the [handle] profile lookup.
  if (path === "/uploaders" || path.startsWith("/uploaders/")) {
    if (role === "ADMIN") return NextResponse.redirect(new URL("/admin/uploaders", request.url));
    return NextResponse.redirect(new URL("/uploader", request.url));
  }

  // 2d. Enforce Uploader Routes
  if (path.startsWith("/uploader")) {
    if (role !== "UPLOADER" && role !== "ADMIN") return NextResponse.redirect(new URL("/", request.url));
  }

  // 3. Enforce Protected User Routes
  const protectedUserRoutes = ["/settings", "/saved", "/messages", "/notifications"];
  if (protectedUserRoutes.some(route => path.startsWith(route))) {
    if (!token) return NextResponse.redirect(new URL("/?auth=login", request.url));
  }

  // Check for query parameter testing (local development only — this used to
  // run in production too, and a crafted `?domain=` value could ride a
  // same-origin redirect to an arbitrary internal path via `..` segment
  // collapsing once reassigned onto url.pathname).
  const testDomain = process.env.NODE_ENV === "development" ? request.nextUrl.searchParams.get("domain") : null;
  if (testDomain && (APP_HOSTS.has(host) || APP_HOSTS.has(hostname))) {
    // For testing: extract handle from domain name (e.g., "abhina.com" -> "abhina")
    const handle = testDomain.replace(/^www\./, "").replace(/\..*$/, "");
    if (handle) {
      const url = request.nextUrl.clone();
      url.pathname = `/p/${handle}`;
      url.searchParams.delete("domain");
      url.searchParams.delete("_customDomain");
      return NextResponse.redirect(url);
    }
  }

  if (APP_HOSTS.has(host) || APP_HOSTS.has(hostname)) {
    return NextResponse.next();
  }

  // The admin and phone-API containers never serve a customer's custom domain.
  if (portal === "admin" || portal === "api") return NextResponse.next();

  // Custom domain detected — look up which user owns it
  try {
    const port = request.nextUrl.port || "3000";
    const baseUrl = process.env.APP_URL || `http://localhost:${port}`;
    // Forward the real visitor IP so /api/domain/resolve's rate limiter keys
    // on the actual caller instead of collapsing every custom-domain visitor
    // platform-wide onto a single "unknown" bucket.
    const clientIp = extractIp(request);
    const res = await fetch(`${baseUrl}/api/domain/resolve?domain=${encodeURIComponent(hostname)}`, {
      headers: clientIp ? { "x-forwarded-for": clientIp } : undefined,
    });
    if (res.ok) {
      const { handle } = await res.json();
      if (handle) {
        const url = request.nextUrl.clone();
        if (token) {
          url.pathname = "/";
          return NextResponse.rewrite(url);
        } else {
          url.pathname = `/p/${handle}`;
          return NextResponse.rewrite(url);
        }
      }
    }
  } catch {
    // Fall through to normal routing on error
  }

  return NextResponse.next();
}

/** A plain 404 that gives nothing away about what exists on the other portals. */
function portalNotFound(path: string) {
  const headers = { "cache-control": "no-store" };
  if (path === "/api" || path.startsWith("/api/")) return NextResponse.json({ error: "Not found" }, { status: 404, headers });
  return new NextResponse("Not found", { status: 404, headers: { ...headers, "content-type": "text/plain; charset=utf-8" } });
}

export const config = {
  // Pages AND /api (the PORTAL gate must see both). Next's own static files and the favicon are
  // left out for speed; nginx keeps them off the phone-API host.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
