import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PUBLIC_BY_NATURE } from "./admin-routes";
import { METHODS } from "./inventory";
import { scanApp } from "./scan";

/**
 * Every exported method of every route under /api/admin must call `requireAdminSession` before it
 * does anything else (no database call, no body read, no other await except the route params).
 * This is read from the source, so a new route or a new method cannot skip the guard.
 */

const repoRoot = path.resolve(__dirname, "../..");

/** Files that must still be converted. Each entry needs a reason and is removed when done. */
const NOT_YET: Record<string, string> = {
  "app/api/admin/posts/route.ts": "Track A has uncommitted edits in this file; convert after they commit.",
  "app/api/admin/content-reports/route.ts": "Track A has uncommitted edits in this file; convert after they commit.",
  "app/api/admin/analytics/content/route.ts": "Track A has uncommitted edits in this file; convert after they commit.",
};

function bodyOf(source: string, method: string): string | null {
  const declaration = new RegExp(`export\\s+(?:async\\s+)?function\\s+${method}\\s*\\(`).exec(source);
  if (!declaration) return null;
  const open = source.indexOf("{", source.indexOf(")", declaration.index));
  if (open < 0) return null;
  // The first statements are all that matter; take up to the first 2,500 characters of the body.
  return source.slice(open + 1, open + 2500);
}

function problemWith(file: string, method: string, source: string, marker = "requireAdminSession("): string | null {
  const body = bodyOf(source, method);
  if (body === null) return `${file} ${method}: exported in a form this test cannot read (use \`export async function ${method}\`).`;
  const at = body.indexOf(marker);
  if (at < 0) return `${file} ${method}: does not call ${marker.replace("(", "")}.`;
  // Drop the start of the guard statement itself (`const guard = await `).
  const before = body.slice(0, at).replace(/(?:(?:const|let)\s+[^=;]*=\s*)?(?:await\s+)?$/, "");
  const stripped = before.replace(/await\s+(?:ctx\.|context\.)?params\b/g, "").replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
  if (/\bawait\b|prisma|fetch\(|\.json\(|formData\(|\.text\(/.test(stripped)) {
    return `${file} ${method}: does work before the guard (the guard must come first).`;
  }
  return null;
}

describe("every admin API method starts with the one admin guard", () => {
  const scan = scanApp(repoRoot);
  const adminRoutes = scan.routes.filter((r) => r.type === "api" && r.pattern.startsWith("/api/admin"));

  it("finds the admin routes", () => {
    expect(adminRoutes.length).toBeGreaterThan(60);
  });

  it("each method calls requireAdminSession first", () => {
    const problems: string[] = [];
    for (const route of adminRoutes) {
      if (NOT_YET[route.file] || PUBLIC_BY_NATURE[route.file]) continue;
      const source = fs.readFileSync(path.join(repoRoot, route.file), "utf8");
      for (const method of route.methods) {
        if (!(METHODS as readonly string[]).includes(method)) continue;
        const p = problemWith(route.file, method, source);
        if (p) problems.push(p);
      }
    }
    expect(problems).toEqual([]);
  });

  it("the public sign-in routes exist, say why they are public, and are the only ones", () => {
    for (const [file, reason] of Object.entries(PUBLIC_BY_NATURE)) {
      const route = adminRoutes.find((r) => r.file === file);
      expect(route, file).toBeTruthy();
      expect(reason.length).toBeGreaterThan(10);
      expect(fs.readFileSync(path.join(repoRoot, file), "utf8"), file).toMatch(/PUBLIC BY NATURE/);
    }
    const underAuth = adminRoutes.filter((r) => r.pattern.startsWith("/api/admin/auth/")).map((r) => r.file);
    expect(underAuth.filter((f) => !PUBLIC_BY_NATURE[f])).toEqual([]);
  });

  it("the not-yet list only names admin routes that exist, and has a reason", () => {
    for (const [file, reason] of Object.entries(NOT_YET)) {
      expect(adminRoutes.some((r) => r.file === file), file).toBe(true);
      expect(reason.length).toBeGreaterThan(10);
    }
  });

  it("the checker itself notices a missing guard, a late guard and a database call before it", () => {
    const ok = "export async function GET(req) {\n const guard = await requireAdminSession(req);\n if (guard.error) return guard.error;\n}";
    expect(problemWith("f", "GET", ok)).toBeNull();
    expect(problemWith("f", "GET", "export async function GET(req) {\n const { id } = await params;\n const guard = await requireAdminSession(req);\n}")).toBeNull();
    expect(problemWith("f", "GET", "export async function GET(req) {\n return Response.json({});\n}")).toContain("does not call");
    expect(problemWith("f", "GET", "export async function GET(req) {\n const u = await prisma.user.findMany();\n const guard = await requireAdminSession(req);\n}")).toContain("before the guard");
    expect(problemWith("f", "GET", "export async function GET(req) {\n const b = await req.json();\n const guard = await requireAdminSession(req);\n}")).toContain("before the guard");
    expect(problemWith("f", "POST", ok)).toContain("cannot read");
  });
});
