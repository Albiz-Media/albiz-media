import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findInventoryProblems } from "./inventory-check";
import { ROUTES, portalsForPattern } from "./inventory";
import { exportedMethods, routePatternFromFile, scanApp, type AppScan } from "./scan";

const repoRoot = path.resolve(__dirname, "../..");

describe("route inventory matches the app", () => {
  it("every page, API route and public file is classified, and nothing stale is listed", () => {
    const problems = findInventoryProblems(scanApp(repoRoot));
    expect(problems).toEqual([]);
  });

  it("finds the route files at all (guards against scanning the wrong folder)", () => {
    const scan = scanApp(repoRoot);
    expect(scan.routes.length).toBeGreaterThan(150);
    expect(scan.routes.some((r) => r.pattern === "/api/mobile/v1/config")).toBe(true);
    expect(scan.routes.some((r) => r.pattern === "/api/auth/[...nextauth]")).toBe(true);
  });
});

describe("the checker really complains", () => {
  const base = (): AppScan => ({
    routes: [
      { pattern: "/", file: "app/(main)/page.tsx", type: "page", methods: [] },
      { pattern: "/api/ping", file: "app/api/ping/route.ts", type: "api", methods: ["GET"] },
    ],
    publicFiles: [],
    publicFolders: [],
    oddFiles: [],
  });
  const inventory = {
    "/": { kind: "web" as const },
    "/api/ping": { kind: "web" as const, methods: ["GET" as const] },
  };

  it("passes on a consistent tree", () => {
    expect(findInventoryProblems(base(), inventory, {})).toEqual([]);
  });

  it("fails when a new route is not listed", () => {
    const scan = base();
    scan.routes.push({ pattern: "/api/new-thing", file: "app/api/new-thing/route.ts", type: "api", methods: ["GET", "DELETE"] });
    const problems = findInventoryProblems(scan, inventory, {});
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("/api/new-thing");
    expect(problems[0]).toContain("GET, DELETE");
  });

  it("fails when a listed route has been deleted", () => {
    const scan = base();
    scan.routes.pop();
    expect(findInventoryProblems(scan, inventory, {})[0]).toContain("no page or route file has it any more");
  });

  it("fails when a route gains a method nobody classified", () => {
    const scan = base();
    scan.routes[1].methods = ["GET", "POST"];
    expect(findInventoryProblems(scan, inventory, {})[0]).toContain("exports [GET, POST] but the inventory says [GET]");
  });

  it("does not need an entry for admin or mobile folders, and refuses one", () => {
    const scan = base();
    scan.routes.push({ pattern: "/api/admin/things", file: "app/api/admin/things/route.ts", type: "api", methods: ["GET"] });
    scan.routes.push({ pattern: "/api/mobile/v1/x", file: "app/api/mobile/v1/x/route.ts", type: "api", methods: ["POST"] });
    expect(findInventoryProblems(scan, inventory, {})).toEqual([]);
    const withEntry = { ...inventory, "/api/admin/things": { kind: "admin" as const, methods: ["GET" as const] } };
    expect(findInventoryProblems(scan, withEntry, {}).join(" ")).toContain("inside a classified folder");
  });

  it("does not let a mobile route outside /api/mobile/v1 slip through", () => {
    const scan = base();
    scan.routes.push({ pattern: "/api/mobile/v2/x", file: "app/api/mobile/v2/x/route.ts", type: "api", methods: ["GET"] });
    expect(findInventoryProblems(scan, inventory, {})[0]).toContain("/api/mobile/v2/x");
  });

  it("requires a reason for shared and internal routes, and portals for internal", () => {
    const scan = base();
    const bad = {
      ...inventory,
      "/api/ping": { kind: "shared" as const, methods: ["GET" as const] },
    };
    expect(findInventoryProblems(scan, bad, {}).join(" ")).toContain("has no reason");
    const internal = { ...inventory, "/api/ping": { kind: "internal" as const, methods: ["GET" as const], reason: "cron" } };
    expect(findInventoryProblems(scan, internal, {}).join(" ")).toContain("must list the portals");
  });

  it("fails on unclassified public files, folders and unusual route files", () => {
    const scan = base();
    scan.publicFiles = ["/secret.txt"];
    scan.publicFolders = ["/private/"];
    scan.oddFiles = ["app/sitemap.ts", "app/foo/page.jsx"];
    const text = findInventoryProblems(scan, inventory, {}).join("\n");
    expect(text).toContain("/secret.txt");
    expect(text).toContain("public/private/");
    expect(text).toContain("app/sitemap.ts");
    expect(text).toContain("app/foo/page.jsx");
  });

  it("flags a page that lists methods and an API route that lists none", () => {
    const scan = base();
    const bad = { "/": { kind: "web" as const, methods: ["GET" as const] }, "/api/ping": { kind: "web" as const } };
    const text = findInventoryProblems(scan, bad, {}).join("\n");
    expect(text).toContain("is a page, so it must not list methods");
    expect(text).toContain("must list its methods");
  });
});

describe("scanner + checker on a real (temporary) folder", () => {
  it("fails for a new unlisted route file and for an unlisted public file", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "albiz-inventory-"));
    try {
      const write = (file: string, text: string) => {
        fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
        fs.writeFileSync(path.join(dir, file), text);
      };
      write("app/(main)/page.tsx", "export default function P() { return null }");
      write("app/api/ping/route.ts", "export async function GET() {}");
      write("app/api/surprise/[id]/route.ts", "export async function DELETE() {}");
      write("public/leak.txt", "x");
      const inventory = {
        "/": { kind: "web" as const },
        "/api/ping": { kind: "web" as const, methods: ["GET" as const] },
      };
      const problems = findInventoryProblems(scanApp(dir), inventory, {});
      expect(problems.some((p) => p.includes("/api/surprise/[id]") && p.includes("DELETE"))).toBe(true);
      expect(problems.some((p) => p.includes("/leak.txt"))).toBe(true);
      expect(problems).toHaveLength(2);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("scanner helpers", () => {
  it("builds patterns without route groups", () => {
    expect(routePatternFromFile("app/(main)/page.tsx")).toBe("/");
    expect(routePatternFromFile("app/(main)/hashtag/[tag]/page.tsx")).toBe("/hashtag/[tag]");
    expect(routePatternFromFile("app/api/auth/[...nextauth]/route.ts")).toBe("/api/auth/[...nextauth]");
  });

  it("reads every export form Next accepts", () => {
    expect(exportedMethods("export async function GET() {}\nexport function POST() {}")).toEqual(["GET", "POST"]);
    expect(exportedMethods("export const DELETE = async () => {}; export let PUT = x;")).toEqual(["PUT", "DELETE"]);
    expect(exportedMethods("export const { GET, POST } = handlers;")).toEqual(["GET", "POST"]);
    expect(exportedMethods("export { handler as PATCH, other };")).toEqual(["PATCH"]);
    expect(exportedMethods("export const dynamic = 'force-dynamic'; export const runtime = 'nodejs';")).toEqual([]);
  });
});

describe("portalsForPattern", () => {
  it("answers by folder and by entry", () => {
    expect(portalsForPattern("/api/admin/users")).toEqual(["admin"]);
    expect(portalsForPattern("/api/mobile/v1/feed")).toEqual(["api"]);
    expect(portalsForPattern("/api/posts")).toEqual(["web"]);
    expect(portalsForPattern("/api/upload")).toEqual(["web", "admin"]);
    expect(portalsForPattern("/api/health")).toEqual(["web", "admin", "api"]);
    expect(portalsForPattern("/api/nope")).toEqual([]);
  });

  it("never lets the mobile API and the admin share a route by accident", () => {
    for (const [pattern, entry] of Object.entries(ROUTES)) {
      if (entry.kind === "web") expect(portalsForPattern(pattern), pattern).toEqual(["web"]);
    }
  });
});
