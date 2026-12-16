import {
  ASSET_PREFIXES,
  PREFIX_RULES,
  PUBLIC_FILES,
  ROUTES,
  prefixKind,
  type RouteEntry,
} from "./inventory";
import type { AppScan } from "./scan";

/**
 * Compares the inventory with what is really in the app. Returns plain sentences, one per problem;
 * an empty list means the inventory is complete and consistent. Pure: the test feeds it the real
 * scan, and a made-up scan to prove it complains.
 */
export function findInventoryProblems(
  scan: AppScan,
  routes: Record<string, RouteEntry> = ROUTES,
  publicFiles: Record<string, unknown> = PUBLIC_FILES,
): string[] {
  const problems: string[] = [];
  const scanned = new Map(scan.routes.map((r) => [r.pattern, r]));

  // 1. Every route in the app is classified, by folder or by an entry.
  for (const route of scan.routes) {
    const byFolder = prefixKind(route.pattern);
    const entry = routes[route.pattern];
    if (byFolder && entry) {
      problems.push(`${route.pattern} is inside a classified folder, so it must not also have an entry (remove it from ROUTES).`);
    } else if (!byFolder && !entry) {
      problems.push(
        `${route.pattern} (${route.file}) is not in the route inventory. Add it to ROUTES in server/portal/inventory.ts` +
          (route.type === "api" ? ` with methods [${route.methods.join(", ")}].` : "."),
      );
    }
  }

  // 2. Every entry points at a real route, with the same type and methods.
  for (const [pattern, entry] of Object.entries(routes)) {
    const route = scanned.get(pattern);
    if (!route) {
      problems.push(`${pattern} is in the inventory but no page or route file has it any more (remove it).`);
      continue;
    }
    if (route.type === "page") {
      if (entry.methods) problems.push(`${pattern} is a page, so it must not list methods.`);
    } else {
      if (!entry.methods) problems.push(`${pattern} is an API route, so it must list its methods (${route.methods.join(", ")}).`);
      else if ([...entry.methods].sort().join(",") !== [...route.methods].sort().join(",")) {
        problems.push(`${pattern} exports [${route.methods.join(", ")}] but the inventory says [${entry.methods.join(", ")}].`);
      }
    }
    if (entry.kind === "admin" || entry.kind === "mobile") {
      problems.push(`${pattern} is listed as ${entry.kind}; admin and mobile routes are classified by their folder, so remove the entry.`);
    }
    if ((entry.kind === "shared" || entry.kind === "internal") && !entry.reason?.trim()) {
      problems.push(`${pattern} is ${entry.kind} but has no reason.`);
    }
    if (entry.kind === "internal" && !entry.portals?.length) {
      problems.push(`${pattern} is internal, so it must list the portals that call it.`);
    }
    if (entry.kind !== "shared" && entry.kind !== "internal" && entry.portals) {
      problems.push(`${pattern} lists portals but is ${entry.kind}; only shared and internal routes may.`);
    }
    if (entry.portals && new Set(entry.portals).size !== entry.portals.length) {
      problems.push(`${pattern} lists a portal twice.`);
    }
  }

  // 3. Every API route that is classified by folder only exports known methods (typos would be invisible).
  for (const route of scan.routes) {
    if (route.type === "api" && prefixKind(route.pattern) && route.methods.length === 0) {
      problems.push(`${route.file} exports no HTTP method (is it a re-export the scanner cannot read?).`);
    }
  }

  // 4. Public files: every file is classified, every classified file exists, folders are known.
  const known = new Set(Object.keys(publicFiles));
  for (const file of scan.publicFiles) {
    if (!known.has(file)) problems.push(`${file} is in public/ (or is an app icon) but not in PUBLIC_FILES.`);
  }
  for (const file of known) {
    if (!scan.publicFiles.includes(file)) problems.push(`${file} is in PUBLIC_FILES but the file no longer exists.`);
  }
  const prefixes = new Set(ASSET_PREFIXES.map((p) => p.prefix));
  for (const folder of scan.publicFolders) {
    if (!prefixes.has(folder)) problems.push(`The folder public${folder} is not in ASSET_PREFIXES.`);
  }

  // 5. Files Next turns into URLs in a way the inventory cannot see.
  for (const file of scan.oddFiles) {
    problems.push(`${file} creates a URL (or a route written the unusual way) that the inventory does not know. Use page.tsx / route.ts, or extend the scanner.`);
  }

  // 6. The folder rules themselves stay sane.
  for (const rule of PREFIX_RULES) {
    if (!rule.prefix.startsWith("/") || rule.prefix.endsWith("/")) problems.push(`Prefix rule "${rule.prefix}" must start with / and not end with /.`);
  }

  return problems;
}
