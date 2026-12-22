import path from "node:path";
import { describe, expect, it } from "vitest";
import { decide, normalizePath, parsePortal } from "./gate";
import { METHODS, portalsForPattern, type ConcretePortal } from "./inventory";
import { scanApp } from "./scan";

const repoRoot = path.resolve(__dirname, "../..");
const allowed = (portal: Parameters<typeof decide>[0], method: string, p: string) => decide(portal, method, p).allow;

describe("parsePortal", () => {
  it("defaults to all, accepts the four names, and refuses anything else", () => {
    expect(parsePortal(undefined)).toBe("all");
    expect(parsePortal("")).toBe("all");
    expect(parsePortal("  ")).toBe("all");
    expect(parsePortal("web")).toBe("web");
    expect(parsePortal(" ADMIN ")).toBe("admin");
    expect(parsePortal("api")).toBe("api");
    expect(parsePortal("all")).toBe("all");
    expect(parsePortal("mobile")).toBe("invalid");
    expect(parsePortal("web,admin")).toBe("invalid");
  });

  it("an invalid portal serves nothing, not even the health check", () => {
    for (const p of ["/", "/api/health", "/admin", "/api/mobile/v1/config"]) {
      expect(decide("invalid", "GET", p)).toEqual({ allow: false, why: "invalid-portal" });
    }
  });
});

describe("portal all keeps today's behaviour", () => {
  it("serves every path and method without looking", () => {
    for (const p of ["/", "/admin", "/api/admin/x", "/api/mobile/v1/feed", "/whatever/odd//path", "/api/%61dmin"]) {
      expect(allowed("all", "GET", p)).toBe(true);
    }
    expect(allowed("all", "TRACE", "/")).toBe(true);
  });
});

describe("web portal (the website)", () => {
  it("serves website pages and APIs", () => {
    for (const [m, p] of [
      ["GET", "/"], ["GET", "/explore"], ["GET", "/jess"], ["GET", "/article/12"], ["GET", "/authors/create"],
      ["GET", "/api/posts"], ["POST", "/api/posts"], ["DELETE", "/api/posts"], ["GET", "/api/posts/5"],
      ["GET", "/api/posts/liked"], ["POST", "/api/auth/callback/credentials"], ["GET", "/api/auth/session"],
    ] as const) {
      expect(allowed("web", m, p), `${m} ${p}`).toBe(true);
    }
    expect(allowed("web", "POST", "/api/upload")).toBe(true);
  });

  it("does not serve admin pages, admin APIs or the phone API", () => {
    for (const p of ["/admin", "/admin/users", "/admin/", "/api/admin", "/api/admin/users", "/api/mobile/v1/feed", "/api/mobile/v1"]) {
      expect(decide("web", "GET", p)).toMatchObject({ allow: false, why: "not-on-this-portal" });
    }
  });

  it("serves machine routes it owns, and the shared health check", () => {
    for (const p of ["/api/health", "/api/cron", "/api/cron/daily", "/api/domain/resolve", "/api/internal/realtime/presence"]) {
      expect(allowed("web", "GET", p) || allowed("web", "POST", p), p).toBe(true);
    }
    expect(allowed("web", "POST", "/api/stripe/webhook")).toBe(true);
  });
});

describe("admin portal", () => {
  it("serves admin pages, admin APIs, shared APIs and sign-in", () => {
    for (const [m, p] of [
      ["GET", "/admin"], ["GET", "/admin/users"], ["GET", "/admin/"], ["POST", "/api/admin/anything"],
      ["POST", "/api/upload"], ["GET", "/api/input-tools"], ["GET", "/api/google-search"],
      ["GET", "/api/auth/session"], ["POST", "/api/auth/callback/credentials"], ["GET", "/api/health"],
    ] as const) {
      expect(allowed("admin", m, p), `${m} ${p}`).toBe(true);
    }
  });

  it("does not serve the website, user APIs, machine routes or the phone API", () => {
    for (const p of ["/", "/explore", "/jess", "/editor", "/api/posts", "/api/users/search", "/api/cron", "/api/domain/resolve", "/api/mobile/v1/feed", "/api/stripe/webhook"]) {
      expect(allowed("admin", "GET", p) || allowed("admin", "POST", p), p).toBe(false);
    }
  });
});

describe("api portal (the phone API)", () => {
  it("serves only /api/mobile/v1, the health check and uploaded files", () => {
    expect(allowed("api", "GET", "/api/mobile/v1/config")).toBe(true);
    expect(allowed("api", "POST", "/api/mobile/v1/auth/sign-in")).toBe(true);
    expect(allowed("api", "GET", "/api/health")).toBe(true);
    expect(allowed("api", "GET", "/uploads/posts/a.jpg")).toBe(true);
  });

  it("refuses the website, admin, shared routes and sign-in cookies", () => {
    for (const p of ["/", "/admin", "/api/admin/users", "/api/posts", "/api/upload", "/api/auth/session", "/api/cron", "/_next/static/a.js", "/favicon.ico"]) {
      expect(allowed("api", "GET", p), p).toBe(false);
    }
  });
});

describe("tricky paths", () => {
  const paths = [
    "//admin", "/admin//users", "/api//admin/users", "/admin/../api/posts", "/api/admin/./users", "/api/admin/%2e%2e/posts",
    "/api/admin%2fusers", "/api/admin%5Cusers", "/admin%00", "/api/admin/%E0%A4%A", "admin", "", "/admin//", "/api/posts%0a",
  ];

  it("refuses odd paths on every split portal", () => {
    for (const portal of ["web", "admin", "api"] as const) {
      for (const p of paths) {
        const d = decide(portal, "GET", p);
        expect(d.allow, `${portal} ${JSON.stringify(p)}`).toBe(false);
      }
    }
  });

  it("decodes before matching, like Next.js does", () => {
    expect(allowed("web", "GET", "/api/%61dmin/users")).toBe(false);
    expect(allowed("admin", "GET", "/api/%61dmin/users")).toBe(true);
    expect(allowed("web", "GET", "/%61dmin")).toBe(false);
    expect(allowed("admin", "GET", "/%61dmin")).toBe(true);
    expect(allowed("web", "GET", "/api/%70osts")).toBe(true);
  });

  it("ignores one trailing slash and nothing else", () => {
    expect(allowed("web", "GET", "/explore/")).toBe(true);
    expect(allowed("web", "GET", "/explore//")).toBe(false);
    expect(normalizePath("/")).toEqual([]);
    expect(normalizePath("/a/b/")).toEqual(["a", "b"]);
  });

  it("case matters, as it does in Next.js", () => {
    expect(allowed("admin", "GET", "/ADMIN/users")).toBe(false);
    expect(allowed("web", "GET", "/API/posts")).toBe(false);
    expect(allowed("web", "GET", "/Api/admin/users")).toBe(false);
  });

  it("refuses unknown paths, even deep ones", () => {
    expect(decide("web", "GET", "/api/nothing-here")).toMatchObject({ allow: false, why: "unknown-route" });
    expect(decide("web", "GET", "/a/b/c/d")).toMatchObject({ allow: false, why: "unknown-route" });
    expect(decide("web", "GET", "/api/auth")).toMatchObject({ allow: false, why: "unknown-route" });
  });

  it("a fixed segment beats a dynamic one, a dynamic one beats a catch-all", () => {
    expect(decide("web", "GET", "/api/posts/liked")).toMatchObject({ allow: true, pattern: "/api/posts/liked" });
    expect(decide("web", "GET", "/api/posts/77")).toMatchObject({ allow: true, pattern: "/api/posts/[id]" });
    expect(decide("web", "GET", "/api/auth/signout")).toMatchObject({ allow: true, pattern: "/api/auth/[...nextauth]" });
    expect(decide("web", "POST", "/api/auth/login")).toMatchObject({ allow: true, pattern: "/api/auth/login" });
    expect(decide("web", "GET", "/explore/suggested")).toMatchObject({ allow: true, pattern: "/explore/suggested" });
    expect(decide("web", "GET", "/explore")).toMatchObject({ allow: true, pattern: "/explore" });
  });
});

describe("methods", () => {
  it("allows only the methods a route exports, plus HEAD for GET and OPTIONS", () => {
    expect(allowed("web", "GET", "/api/posts")).toBe(true);
    expect(allowed("web", "HEAD", "/api/posts")).toBe(true);
    expect(allowed("web", "OPTIONS", "/api/posts")).toBe(true);
    expect(allowed("web", "PATCH", "/api/posts")).toBe(false);
    expect(allowed("web", "PATCH", "/api/health")).toBe(false);
    expect(allowed("web", "HEAD", "/api/account/code")).toBe(false); // POST only
    expect(allowed("web", "POST", "/api/account/code")).toBe(true);
  });

  it("pages answer GET and HEAD only, files only GET, HEAD and OPTIONS", () => {
    expect(allowed("web", "POST", "/")).toBe(false);
    expect(allowed("web", "HEAD", "/")).toBe(true);
    expect(allowed("web", "POST", "/favicon.ico")).toBe(false);
    expect(allowed("web", "GET", "/favicon.ico")).toBe(true);
  });

  it("refuses unknown and lower-case methods", () => {
    for (const m of ["TRACE", "CONNECT", "PROPFIND", "get", "Get", "", "BREW"]) {
      expect(decide("web", m, "/").allow, m).toBe(false);
    }
    expect(decide("web", "TRACE", "/")).toMatchObject({ why: "unknown-method" });
  });
});

describe("files", () => {
  it("serves the app's own scripts to the web and admin portals only", () => {
    expect(allowed("web", "GET", "/_next/static/chunks/a.js")).toBe(true);
    expect(allowed("admin", "GET", "/_next/image")).toBe(true);
    expect(allowed("api", "GET", "/_next/static/chunks/a.js")).toBe(false);
  });

  it("serves uploaded files to all three", () => {
    for (const portal of ["web", "admin", "api"] as const) expect(allowed(portal, "GET", "/uploads/avatar/a.png")).toBe(true);
  });

  it("only in development: Next.js dev URLs", () => {
    // (on the web portal that single segment is also a valid profile handle, so use the phone API)
    expect(decide("api", "GET", "/__nextjs_original-stack-frames", { development: true }).allow).toBe(false);
    expect(decide("web", "GET", "/__nextjs_original-stack-frames", { development: true }).allow).toBe(true);
    expect(decide("api", "GET", "/__nextjs_original-stack-frames").allow).toBe(false);
  });

  it("does not let a path trick reach a file or folder rule", () => {
    expect(allowed("api", "GET", "/uploads")).toBe(false); // no such route on this portal
    expect(allowed("api", "GET", "/uploads/../admin")).toBe(false);
    expect(allowed("web", "GET", "/_next/../admin")).toBe(false);
  });
});

/** Fills `[id]` with a value that is not the name of any fixed route. */
function instantiate(pattern: string): string {
  return pattern
    .replace(/\[\[\.\.\.[^\]]+\]\]/g, "zz/yy")
    .replace(/\[\.\.\.[^\]]+\]/g, "zz/yy")
    .replace(/\[[^\]]+\]/g, "zz-param");
}

describe("every real route goes through the gate as the inventory says", () => {
  const scan = scanApp(repoRoot);
  const portals: ConcretePortal[] = ["web", "admin", "api"];

  it("serves each route on exactly the portals the inventory lists, for each exported method", () => {
    const problems: string[] = [];
    for (const route of scan.routes) {
      const url = instantiate(route.pattern);
      const methods = route.type === "page" ? ["GET"] : route.methods.length ? route.methods : ["GET"];
      for (const portal of portals) {
        const expected = portalsForPattern(route.pattern).includes(portal);
        for (const method of methods) {
          const decision = decide(portal, method, url);
          if (decision.allow !== expected) problems.push(`${portal} ${method} ${url}: expected ${expected ? "served" : "404"}, got ${decision.allow ? "served" : "404 (" + (decision as { why: string }).why + ")"}`);
          // The gate must have picked the very route Next.js would, or the answer proves nothing.
          if (decision.allow && !route.pattern.startsWith("/admin") && !route.pattern.startsWith("/api/admin") && !route.pattern.startsWith("/api/mobile/v1") && decision.pattern !== route.pattern) {
            problems.push(`${portal} ${method} ${url}: matched ${decision.pattern} instead of ${route.pattern}`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it("refuses every method a route does not export", () => {
    const problems: string[] = [];
    for (const route of scan.routes) {
      if (route.type !== "api" || route.pattern.startsWith("/api/admin") || route.pattern.startsWith("/api/mobile/v1")) continue;
      const url = instantiate(route.pattern);
      const portal = portalsForPattern(route.pattern)[0];
      for (const method of METHODS) {
        const exported = route.methods.includes(method) || (method === "HEAD" && route.methods.includes("GET")) || method === "OPTIONS";
        if (decide(portal, method, url).allow !== exported) problems.push(`${portal} ${method} ${url}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("serves every public file on the portals PUBLIC_FILES lists", () => {
    expect(scan.publicFiles.length).toBeGreaterThan(5);
    for (const file of scan.publicFiles) {
      expect(allowed("web", "GET", file), file).toBe(true);
      expect(allowed("api", "GET", file), file).toBe(false);
    }
  });
});
