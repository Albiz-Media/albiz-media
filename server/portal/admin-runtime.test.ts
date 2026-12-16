import { beforeEach, describe, expect, it, vi } from "vitest";
import path from "node:path";
import { NextRequest } from "next/server";
import { scanApp } from "./scan";
import { PUBLIC_BY_NATURE } from "./admin-routes";
import { SignJWT } from "jose";

/**
 * Calls EVERY method of EVERY route under /api/admin as a signed-out visitor, as a signed-in
 * ADMIN of the WEBSITE (the website session is not an admin session), and with broken admin
 * cookies (garbage, signed with another key, signed for another purpose). Each must be refused
 * (401 or 403) without touching the database. The route list comes from the files, so a new admin
 * route is covered the day it is added. Cookies with a good signature are covered with a real
 * database in server/admin-auth/admin-auth.db.test.ts.
 */

const { getAuthUserMock, dbTouched } = vi.hoisted(() => ({ getAuthUserMock: vi.fn(), dbTouched: vi.fn() }));

// Any use of the database before the guard has said yes is a failure.
vi.mock("@/lib/prisma", () => {
  const boom: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === "then" ? undefined : (dbTouched(String(prop)), boom)),
    apply: () => (dbTouched("call"), Promise.reject(new Error("database used before the admin guard"))),
  });
  return { prisma: boom, default: boom };
});
vi.mock("@/app/lib/auth", async () => {
  return {
    getAuthUser: getAuthUserMock,
    unauthorized: () => Response.json({ error: "Unauthorized" }, { status: 401 }),
    invalidateUserSessions: vi.fn(),
  };
});
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ allowed: true, resetAt: Date.now() + 1000 })) }));

const repoRoot = path.resolve(__dirname, "../..");
const modules: Record<string, () => Promise<unknown>> = {};
for (const route of scanApp(repoRoot).routes) {
  if (route.type === "api" && route.pattern.startsWith("/api/admin") && !PUBLIC_BY_NATURE[route.file]) {
    modules["/" + route.file] = () => import(/* @vite-ignore */ path.join(repoRoot, route.file));
  }
}
const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"] as const;
const params = new Proxy({}, { get: (_t, prop) => (prop === "then" ? undefined : "1") });
/**
 * Methods that do not yet refuse first. Each is listed in admin-guard.test.ts too and goes away
 * when its file is converted. They still must not touch the database or change anything.
 */
const ALSO_ACCEPTED: Record<string, number[]> = {
  "PATCH /app/api/admin/posts/route.ts": [400], // checks the body (postId) before the role; every changing branch then checks ADMIN. Track A's uncommitted file.
};
const NON_ADMIN = ["NORMAL", "CIRCLE", "AUTHOR", "EDITOR", "UPLOADER"];
/** Files that still use the website session (the mobile session's uncommitted files; see admin-guard.test.ts). */
const NOT_YET = new Set(["/app/api/admin/posts/route.ts", "/app/api/admin/content-reports/route.ts", "/app/api/admin/analytics/content/route.ts"]);
const COOKIE = "__Host-albiz-admin-session";
const ADMIN_KEY = "admin-runtime-test-key-that-is-long-enough-1";
const WEBSITE_ADMIN = { id: 7, role: "ADMIN", canPost: true, name: "x", handle: "x", email: "x@x", banned: false, sessionVersion: 1 };

async function brokenCookies(): Promise<Record<string, string>> {
  const sign = (key: string, audience: string) =>
    new SignJWT({ sid: "x", uid: 7, sv: 1 }).setProtectedHeader({ alg: "HS256" }).setIssuer("albiz-admin").setAudience(audience).setExpirationTime("1h").sign(new TextEncoder().encode(key));
  return {
    "a garbage cookie": "garbage",
    "a cookie signed with another key": await sign("some-other-key-that-is-long-enough-xxxxxx", "admin-session"),
    "a challenge token used as a session": await sign(ADMIN_KEY, "admin-challenge"),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ADMIN_AUTH_SECRET = ADMIN_KEY;
});

describe("every admin route refuses everyone who is not an admin", () => {
  it("finds the admin routes", () => {
    expect(Object.keys(modules).length).toBeGreaterThan(60);
  });

  it("answers 401/403 to signed-out visitors and every other role, on every method, before any database use", async () => {
    const failures: string[] = [];
    const broken = await brokenCookies();
    let calls = 0;
    for (const [file, load] of Object.entries(modules)) {
      let mod: Record<string, unknown>;
      try {
        mod = (await load()) as Record<string, unknown>;
      } catch (err) {
        failures.push(`${file}: cannot be loaded in the test (${(err as Error).message.slice(0, 120)})`);
        continue;
      }
      for (const method of METHODS) {
        const handler = mod[method] as ((req: NextRequest, ctx: unknown) => Promise<Response>) | undefined;
        if (typeof handler !== "function") continue;
        const callers: { name: string; website: unknown; cookie?: string; accepted: number[] }[] = [];
        if (NOT_YET.has(file)) {
          // still on the website session: signed-out and every non-admin role are refused
          callers.push({ name: "signed-out", website: null, accepted: [401] });
          for (const role of NON_ADMIN) callers.push({ name: role, website: { ...WEBSITE_ADMIN, role }, accepted: [401, 403] });
        } else {
          callers.push({ name: "signed-out", website: null, accepted: [401] });
          callers.push({ name: "an ADMIN of the website only", website: WEBSITE_ADMIN, accepted: [401] });
          for (const [name, cookie] of Object.entries(broken)) callers.push({ name, website: null, cookie, accepted: [401] });
        }
        for (const who of callers) {
          getAuthUserMock.mockResolvedValue(who.website);
          const init: RequestInit = method === "GET" || method === "HEAD" ? { method } : { method, headers: { "content-type": "application/json" }, body: "{}" };
          let status: number | string;
          try {
            const request = new NextRequest(`https://example.test${file.replace("/app", "").replace("/route.ts", "")}?id=1`, init as never);
            if (who.cookie) request.headers.set("cookie", `${COOKIE}=${who.cookie}`);
            const res = await handler(request, { params: Promise.resolve(params) });
            status = res.status;
          } catch (err) {
            status = `threw ${(err as Error).message.slice(0, 80)}`;
          }
          calls++;
          const expected = [...who.accepted, ...(ALSO_ACCEPTED[`${method} ${file}`] ?? [])];
          if (!expected.includes(status as number)) failures.push(`${method} ${file} as ${who.name}: got ${status}, wanted ${expected.join(" or ")}`);
        }
      }
    }
    expect(calls).toBeGreaterThan(500);
    expect(dbTouched).not.toHaveBeenCalled();
    expect(failures).toEqual([]);
  }, 60_000);
});
