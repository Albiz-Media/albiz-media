import fs from "node:fs";
import path from "node:path";
import { METHODS, type Method } from "./inventory";

/**
 * Reads the app folder and reports what is really there. Used by the tests (and by the route
 * checks of later steps); the running server never imports this file.
 */

export type ScannedRoute = {
  /** Route pattern, e.g. `/api/posts/[id]`. Route groups like `(main)` are removed. */
  pattern: string;
  /** Repo-relative file, e.g. `app/api/posts/[id]/route.ts`. */
  file: string;
  type: "page" | "api";
  /** Exported HTTP methods (API routes only). */
  methods: Method[];
};

export type AppScan = {
  routes: ScannedRoute[];
  /** URLs of the files in `public/` (top level) and the special `app/favicon.ico` / `app/icon.*`. */
  publicFiles: string[];
  /** Folders inside `public/`, as URL prefixes (e.g. `/uploads/`). */
  publicFolders: string[];
  /** Files that look like a route or a metadata route but are not the exact `page.tsx` / `route.ts` form. */
  oddFiles: string[];
};

const ROUTE_FILE = /^(page|route)\.tsx?$/;
/** Next.js file conventions that create URLs of their own. */
const METADATA_FILE = /^(sitemap|robots|manifest|opengraph-image|twitter-image|apple-icon|icon)(\d*)\.[a-z0-9]+$/i;
const ODD_ROUTE_FILE = /^(page|route|default)\.(jsx?|mdx?|mjs|cjs)$/;

export function routePatternFromFile(file: string): string {
  const segments = file
    .replace(/\\/g, "/")
    .replace(/^app\//, "")
    .split("/")
    .slice(0, -1)
    .filter((s) => !(s.startsWith("(") && s.endsWith(")")));
  return "/" + segments.join("/");
}

/** The HTTP methods a route file exports, in every form Next accepts. */
export function exportedMethods(source: string): Method[] {
  const found = new Set<Method>();
  const add = (name: string) => {
    if ((METHODS as readonly string[]).includes(name)) found.add(name as Method);
  };
  for (const m of source.matchAll(/export\s+(?:async\s+)?function\s+([A-Z]+)\b/g)) add(m[1]);
  for (const m of source.matchAll(/export\s+(?:const|let|var)\s+([A-Z]+)\b/g)) add(m[1]);
  for (const m of source.matchAll(/export\s+(?:const|let|var)\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(",")) add(part.split(":")[0].trim());
  }
  for (const m of source.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(",")) {
      const [from, to] = part.split(/\s+as\s+/).map((s) => s.trim());
      add(to ?? from);
    }
  }
  return [...found].sort((a, b) => METHODS.indexOf(a) - METHODS.indexOf(b));
}

function walk(dir: string, visit: (absolute: string, name: string) => void) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(absolute, visit);
    else visit(absolute, entry.name);
  }
}

export function scanApp(repoRoot: string): AppScan {
  const routes: ScannedRoute[] = [];
  const oddFiles: string[] = [];
  const publicFiles: string[] = [];
  const publicFolders: string[] = [];

  const appDir = path.join(repoRoot, "app");
  walk(appDir, (absolute, name) => {
    const file = path.relative(repoRoot, absolute).replace(/\\/g, "/");
    if (ROUTE_FILE.test(name)) {
      const type = name.startsWith("page") ? "page" : "api";
      const methods = type === "api" ? exportedMethods(fs.readFileSync(absolute, "utf8")) : [];
      routes.push({ pattern: routePatternFromFile(file), file, type, methods });
      return;
    }
    const isRootMetadata = path.dirname(file) === "app" && /^(favicon\.ico|icon\d*\.[a-z]+)$/i.test(name);
    if (isRootMetadata) {
      publicFiles.push("/" + name);
      return;
    }
    if (ODD_ROUTE_FILE.test(name) || METADATA_FILE.test(name)) oddFiles.push(file);
  });

  const publicDir = path.join(repoRoot, "public");
  if (fs.existsSync(publicDir)) {
    for (const entry of fs.readdirSync(publicDir, { withFileTypes: true })) {
      if (entry.isDirectory()) publicFolders.push(`/${entry.name}/`);
      else publicFiles.push("/" + entry.name);
    }
  }

  routes.sort((a, b) => a.pattern.localeCompare(b.pattern));
  return { routes, publicFiles: [...new Set(publicFiles)].sort(), publicFolders: publicFolders.sort(), oddFiles: oddFiles.sort() };
}
