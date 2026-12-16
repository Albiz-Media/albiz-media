import path from "node:path";
import { describe, expect, it } from "vitest";
import { apiCallsIn, reachableFiles } from "./callers";
import { decide } from "./gate";
import { METHODS } from "./inventory";

const repoRoot = path.resolve(__dirname, "../..");

const servedOn = (portal: "web" | "admin" | "api", url: string) => METHODS.some((m) => decide(portal, m, url).allow);

/** URLs written in shared code that are not calls the page itself makes. Each needs a reason. */
const NOT_REAL_CALLS: Record<string, string> = {
  "app/lib/tracker.ts /api/events":
    "app/lib/api.ts probes this once when the module loads (also on admin pages). On the admin portal it answers 404, the tracker reads that as 'off' and stays off. Harmless.",
  // TEMPORARY: another session's uncommitted file; its calls go to the aliases until it is updated, then delete these three.
  "app/admin/approvals/page.tsx /api/circle-upgrade": "temporary alias, see above",
  "app/admin/approvals/page.tsx /api/circle-upgrade/zz-param/approve": "temporary alias, see above",
  "app/admin/approvals/page.tsx /api/circle-upgrade/zz-param/reject": "temporary alias, see above",
};

const ADMIN_ROOTS = ["app/admin", "app/layout.tsx"];
const WEBSITE_ROOTS = [
  "app/(main)", "app/article", "app/auth", "app/author", "app/authors", "app/editor", "app/p", "app/uploader", "app/layout.tsx",
];

describe("admin pages only call what the admin portal serves", () => {
  const files = reachableFiles(repoRoot, ADMIN_ROOTS);
  const calls = apiCallsIn(repoRoot, files).filter((c) => !NOT_REAL_CALLS[`${c.file} ${c.url}`]);

  it("finds the admin code and some calls (guards against a broken scan)", () => {
    expect(files.some((f) => f === "app/admin/layout.tsx")).toBe(true);
    expect(calls.filter((c) => c.url.startsWith("/api/admin/")).length).toBeGreaterThan(20);
  });

  it("every API URL in them is served on the admin portal", () => {
    const bad = calls.filter((c) => !servedOn("admin", c.url)).map((c) => `${c.file}: ${c.url}`);
    expect([...new Set(bad)]).toEqual([]);
  });
});

describe("app/lib/api.ts (URLs built from a base, so the scan above cannot see them)", () => {
  it("the admin pages use only its getAdmin* methods, which all call /api/admin/analytics/*", async () => {
    const fs = await import("node:fs");
    const files = reachableFiles(repoRoot, ["app/admin"]).filter((f) => f.startsWith("app/admin/"));
    const used = new Set<string>();
    for (const f of files) {
      for (const m of fs.readFileSync(path.join(repoRoot, f), "utf8").matchAll(/\bapi\.([A-Za-z]+)/g)) used.add(m[1]);
    }
    expect([...used].filter((name) => !name.startsWith("getAdmin"))).toEqual([]);
    const source = fs.readFileSync(path.join(repoRoot, "app/lib/api.ts"), "utf8");
    for (const name of used) {
      const body = source.slice(source.indexOf(`${name}:`), source.indexOf(`${name}:`) + 700);
      expect(body, name).toContain("/admin/analytics/");
    }
  });
});

describe("website pages never call admin APIs, and never import admin code", () => {
  const files = reachableFiles(repoRoot, WEBSITE_ROOTS);
  const calls = apiCallsIn(repoRoot, files);

  it("imports nothing from app/admin", () => {
    expect(files.filter((f) => f.startsWith("app/admin/"))).toEqual([]);
  });

  it("calls no /api/admin or /api/mobile URL", () => {
    const bad = calls.filter((c) => c.url.startsWith("/api/admin") || c.url.startsWith("/api/mobile")).map((c) => `${c.file}: ${c.url}`);
    expect([...new Set(bad)]).toEqual([]);
  });

  it("every API URL in them is served on the web portal", () => {
    const bad = calls.filter((c) => !servedOn("web", c.url)).map((c) => `${c.file}: ${c.url}`);
    expect([...new Set(bad)]).toEqual([]);
  });
});

describe("the old paths are gone from the code", () => {
  const OLD = [
    "/api/analytics/visitors",
    "/api/circle-upgrade/zz-param/approve",
    "/api/circle-upgrade/zz-param/reject",
  ];
  it("no source file calls a moved admin path", () => {
    const all = reachableFiles(repoRoot, ["app", "components", "lib"]);
    const bad = apiCallsIn(repoRoot, all)
      .filter((c) => !c.file.startsWith("app/api/") && OLD.includes(c.url))
      // app/admin/approvals/page.tsx: another session's uncommitted work still uses the temporary aliases.
      .filter((c) => c.file !== "app/admin/approvals/page.tsx")
      .map((c) => `${c.file}: ${c.url}`);
    expect(bad).toEqual([]);
  });
});
