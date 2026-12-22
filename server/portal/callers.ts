import fs from "node:fs";
import path from "node:path";

/**
 * Finds which `/api/...` URLs a set of pages can call, by following their imports. Used by the
 * tests to prove the admin pages only call what the admin portal serves, and the website pages
 * never call admin APIs. Reads source files; the running server never imports this.
 */

const EXTENSIONS = [".tsx", ".ts", ".jsx", ".js"];
const IMPORT = /(?:import|export)\s[^'"`]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g;
const API_URL = /['"`](\/api\/[A-Za-z0-9_\-/.[\]${}]*)/g;

function resolveImport(repoRoot: string, fromFile: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(repoRoot, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(fromFile), spec);
  else return null; // a package
  const candidates = [base, ...EXTENSIONS.map((e) => base + e), ...EXTENSIONS.map((e) => path.join(base, "index" + e))];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (EXTENSIONS.some((e) => entry.name.endsWith(e)) && !/\.test\.[tj]sx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** Every source file reachable from the roots (files or folders), by imports. Tests are skipped. */
export function reachableFiles(repoRoot: string, roots: string[]): string[] {
  const seen = new Set<string>();
  const queue: string[] = [];
  for (const root of roots) {
    const full = path.join(repoRoot, root);
    if (!fs.existsSync(full)) continue;
    if (fs.statSync(full).isDirectory()) queue.push(...walkFiles(full));
    else queue.push(full);
  }
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = fs.readFileSync(file, "utf8");
    for (const m of source.matchAll(IMPORT)) {
      const spec = m[1] ?? m[2] ?? m[3];
      const resolved = spec && resolveImport(repoRoot, file, spec);
      // Server-only code (API routes) is not part of a page's browser code.
      if (resolved && !resolved.includes(`${path.sep}app${path.sep}api${path.sep}`) && !seen.has(resolved)) queue.push(resolved);
    }
  }
  return [...seen].map((f) => path.relative(repoRoot, f).replace(/\\/g, "/")).sort();
}

export type ApiCall = { file: string; url: string };

/** `/api/...` URLs written in the given files, with `${...}` filled in and query strings removed. */
export function apiCallsIn(repoRoot: string, files: string[]): ApiCall[] {
  const calls: ApiCall[] = [];
  for (const file of files) {
    const source = fs.readFileSync(path.join(repoRoot, file), "utf8");
    for (const m of source.matchAll(API_URL)) {
      // `${x}` after a slash is a path segment; glued to a word (`/api/shorts${query}`) it is a query string.
      let url = m[1].replace(/(?<=\/)\$\{[^}]*\}/g, "zz-param").replace(/\$\{[^}]*\}/g, "").split("?")[0].replace(/\/+$/, "");
      if (url === "/api" || url === "") continue;
      calls.push({ file, url });
    }
  }
  return calls;
}
