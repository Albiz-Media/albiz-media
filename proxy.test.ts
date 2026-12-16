import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { getTokenMock } = vi.hoisted(() => ({ getTokenMock: vi.fn() }));
vi.mock("next-auth/jwt", () => ({ getToken: getTokenMock }));

import proxy, { config } from "@/proxy";

const call = (path: string, method = "GET", host = "albizmedia.com") =>
  proxy(new NextRequest(`https://${host}${path}`, { method, headers: { host } }));
const passes = (res: Response) => res.headers.get("x-middleware-next") === "1";
const redirectsTo = (res: Response) => (res.status >= 300 && res.status < 400 ? res.headers.get("location") : null);

let saved: string | undefined;
beforeEach(() => {
  saved = process.env.PORTAL;
  delete process.env.PORTAL;
  getTokenMock.mockResolvedValue(null);
});
afterEach(() => {
  if (saved === undefined) delete process.env.PORTAL;
  else process.env.PORTAL = saved;
  vi.clearAllMocks();
});

describe("PORTAL unset or all: exactly today's behaviour", () => {
  it("passes pages and APIs through, and keeps the role redirects", async () => {
    for (const mode of [undefined, "", "all"]) {
      if (mode === undefined) delete process.env.PORTAL;
      else process.env.PORTAL = mode;
      expect(passes(await call("/")), `${mode} /`).toBe(true);
      expect(passes(await call("/api/posts")), `${mode} /api/posts`).toBe(true);
      expect(passes(await call("/api/admin/users")), `${mode} /api/admin/users`).toBe(true);
      expect(passes(await call("/api/mobile/v1/config")), `${mode} mobile`).toBe(true);
      expect(passes(await call("/admin")), `${mode} /admin signed out`).toBe(true);
    }
    getTokenMock.mockResolvedValue({ role: "NORMAL" });
    expect(redirectsTo(await call("/admin"))).toBe("https://albizmedia.com/");
    expect(redirectsTo(await call("/settings"))).toBeNull();
  });

  it("does not even read the session for an API call", async () => {
    await call("/api/posts");
    expect(getTokenMock).not.toHaveBeenCalled();
  });
});

describe("PORTAL is read at request time (one image, many containers)", () => {
  it("the same loaded module answers differently when the variable changes", async () => {
    process.env.PORTAL = "web";
    expect((await call("/api/admin/users")).status).toBe(404);
    process.env.PORTAL = "admin";
    expect(passes(await call("/api/admin/users"))).toBe(true);
    expect((await call("/api/posts")).status).toBe(404);
    process.env.PORTAL = "all";
    expect(passes(await call("/api/posts"))).toBe(true);
  });
});

describe("split portals answer 404 for what is not theirs", () => {
  it("web", async () => {
    process.env.PORTAL = "web";
    expect(passes(await call("/"))).toBe(true);
    expect(passes(await call("/api/posts"))).toBe(true);
    for (const p of ["/admin", "/admin/users", "/api/admin/users", "/api/mobile/v1/config", "/api//admin", "/api/%61dmin/users"]) {
      const res = await call(p);
      expect(res.status, p).toBe(404);
    }
  });

  it("admin", async () => {
    process.env.PORTAL = "admin";
    getTokenMock.mockResolvedValue({ role: "ADMIN" });
    expect(passes(await call("/admin", "GET", "admin.albizmedia.com"))).toBe(true);
    expect(passes(await call("/api/admin/users", "GET", "admin.albizmedia.com"))).toBe(true);
    for (const p of ["/", "/explore", "/someone", "/api/posts", "/api/mobile/v1/config", "/editor"]) {
      expect((await call(p, "GET", "admin.albizmedia.com")).status, p).toBe(404);
    }
  });

  it("admin never looks a custom domain up, even on an unknown host", async () => {
    process.env.PORTAL = "admin";
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(passes(await call("/admin", "GET", "admin.example-unknown.test"))).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("api", async () => {
    process.env.PORTAL = "api";
    expect(passes(await call("/api/mobile/v1/config", "GET", "api.albizmedia.com"))).toBe(true);
    expect(passes(await call("/api/health", "GET", "api.albizmedia.com"))).toBe(true);
    for (const p of ["/", "/admin", "/api/admin/users", "/api/posts", "/api/auth/session"]) {
      expect((await call(p, "GET", "api.albizmedia.com")).status, p).toBe(404);
    }
  });

  it("answers JSON for API paths and plain text for pages, and says nothing about what exists", async () => {
    process.env.PORTAL = "web";
    const api = await call("/api/admin/users");
    expect(api.headers.get("content-type")).toContain("application/json");
    expect(await api.json()).toEqual({ error: "Not found" });
    const page = await call("/admin");
    expect(await page.text()).toBe("Not found");
    expect(page.headers.get("cache-control")).toBe("no-store");
  });

  it("an unknown PORTAL value serves nothing, not even health", async () => {
    process.env.PORTAL = "mobile";
    for (const p of ["/", "/api/health", "/api/mobile/v1/config", "/admin"]) {
      expect((await call(p)).status, p).toBe(404);
    }
  });

  it("refuses a method the route does not export, on a split portal only", async () => {
    process.env.PORTAL = "web";
    expect((await call("/api/health", "PATCH")).status).toBe(404);
    expect(passes(await call("/api/health", "GET"))).toBe(true);
    process.env.PORTAL = "all";
    expect(passes(await call("/api/health", "PATCH"))).toBe(true);
  });
});

describe("matcher", () => {
  it("lets /api through to the proxy and leaves Next's static files out", () => {
    const pattern = new RegExp("^" + config.matcher[0] + "$");
    expect(pattern.test("/api/posts")).toBe(true);
    expect(pattern.test("/api/admin/users")).toBe(true);
    expect(pattern.test("/admin")).toBe(true);
    expect(pattern.test("/_next/static/chunks/a.js")).toBe(false);
    expect(pattern.test("/_next/image")).toBe(false);
    expect(pattern.test("/favicon.ico")).toBe(false);
  });
});
