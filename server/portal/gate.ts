import {
  ASSET_PREFIXES,
  DEFAULT_PORTALS,
  METHODS,
  PREFIX_RULES,
  PUBLIC_FILES,
  ROUTES,
  type ConcretePortal,
  type Method,
  type Portal,
  type RouteKind,
} from "./inventory";

/**
 * The PORTAL gate: given the container's portal, the HTTP method and the request path, answer
 * "serve it" or "404". Pure and fast (no files, no database), so `proxy.ts` can call it on every
 * request, and the tests can run every route through it.
 *
 * Rules
 *  - `all` (also an unset PORTAL) serves everything: today's behaviour, nothing is inspected.
 *  - A split portal serves only what the inventory lists for it. Unlisted, odd or wrongly
 *    spelled paths and unknown methods are 404. There is no "log only" mode.
 *  - An unknown PORTAL value serves nothing at all (it fails closed, loudly: health checks fail).
 *  - The path is decoded the way Next.js decodes it before it picks a route, so `/api/%61dmin`
 *    cannot reach what `/api/admin` is not allowed to reach. Encoded slashes, dot segments,
 *    empty segments and control characters are refused outright.
 */

export type GateDecision =
  | { allow: true; pattern: string; kind: RouteKind | "asset" }
  | { allow: false; why: "invalid-portal" | "malformed-path" | "unknown-method" | "not-on-this-portal" | "unknown-route" | "method-not-allowed" };

const KNOWN_METHODS = new Set<string>(METHODS);
const PORTAL_VALUES = new Set(["web", "admin", "api", "all"]);

/** Reads the PORTAL setting. Unset or empty means `all`; anything unknown is `invalid`. */
export function parsePortal(value: string | undefined | null): Portal | "invalid" {
  const clean = (value ?? "").trim().toLowerCase();
  if (clean === "") return "all";
  return PORTAL_VALUES.has(clean) ? (clean as Portal) : "invalid";
}

/** Splits and decodes a request path; null when it is malformed or dangerous. */
export function normalizePath(rawPath: string): string[] | null {
  if (!rawPath.startsWith("/")) return null;
  let trimmed = rawPath;
  // One trailing slash is the same page (Next redirects it); more than one is odd.
  if (trimmed.length > 1 && trimmed.endsWith("/")) trimmed = trimmed.slice(0, -1);
  if (trimmed === "/") return [];
  const segments: string[] = [];
  for (const raw of trimmed.slice(1).split("/")) {
    if (raw === "") return null; // `//` or a doubled trailing slash
    let decoded: string;
    try {
      decoded = decodeURIComponent(raw);
    } catch {
      return null; // broken percent-encoding
    }
    if (decoded === "." || decoded === "..") return null;
    if (decoded.includes("/") || decoded.includes("\\")) return null;
    for (let i = 0; i < decoded.length; i++) {
      const code = decoded.charCodeAt(i);
      if (code < 0x20 || code === 0x7f) return null;
    }
    segments.push(decoded);
  }
  return segments;
}

type Leaf = { pattern: string; kind: RouteKind; portals: ConcretePortal[]; methods: Method[] | null; isPage: boolean };
type Node = {
  statics: Map<string, Node>;
  dynamic?: Node;
  catchAll?: Leaf;
  optionalCatchAll?: Leaf;
  leaf?: Leaf;
};

function emptyNode(): Node {
  return { statics: new Map() };
}

function buildTrie(): Node {
  const root = emptyNode();
  for (const [pattern, entry] of Object.entries(ROUTES)) {
    const leaf: Leaf = {
      pattern,
      kind: entry.kind,
      portals: entry.portals ?? DEFAULT_PORTALS[entry.kind],
      methods: entry.methods ?? null,
      isPage: !entry.methods,
    };
    let node = root;
    const segments = pattern === "/" ? [] : pattern.slice(1).split("/");
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (/^\[\[\.\.\.[^\]]+\]\]$/.test(seg)) {
        node.optionalCatchAll = leaf;
        break;
      }
      if (/^\[\.\.\.[^\]]+\]$/.test(seg)) {
        node.catchAll = leaf;
        break;
      }
      if (/^\[[^\]]+\]$/.test(seg)) {
        node = node.dynamic ??= emptyNode();
      } else {
        let next = node.statics.get(seg);
        if (!next) node.statics.set(seg, (next = emptyNode()));
        node = next;
      }
      if (i === segments.length - 1) node.leaf = leaf;
    }
    if (segments.length === 0) root.leaf = leaf;
  }
  return root;
}

const TRIE = buildTrie();

/** Same order Next.js uses: a fixed segment beats `[x]`, which beats `[...x]`. */
function matchNode(node: Node, segments: string[], index: number): Leaf | null {
  if (index === segments.length) return node.leaf ?? node.optionalCatchAll ?? null;
  const fixed = node.statics.get(segments[index]);
  if (fixed) {
    const found = matchNode(fixed, segments, index + 1);
    if (found) return found;
  }
  if (node.dynamic) {
    const found = matchNode(node.dynamic, segments, index + 1);
    if (found) return found;
  }
  return node.catchAll ?? node.optionalCatchAll ?? null;
}

function startsWithSegments(segments: string[], prefix: string): boolean {
  const parts = prefix.slice(1).split("/");
  return parts.length <= segments.length && parts.every((p, i) => segments[i] === p);
}

export type GateOptions = {
  /** `next dev` serves a few extra internal URLs (`/__nextjs_*`). Never true in production. */
  development?: boolean;
};

export function decide(portal: Portal | "invalid", method: string, rawPath: string, options: GateOptions = {}): GateDecision {
  if (portal === "invalid") return { allow: false, why: "invalid-portal" };
  if (portal === "all") return { allow: true, pattern: rawPath, kind: "web" };

  if (!KNOWN_METHODS.has(method)) return { allow: false, why: "unknown-method" };
  const segments = normalizePath(rawPath);
  if (!segments) return { allow: false, why: "malformed-path" };
  const path = "/" + segments.join("/");

  // 1. Files: only GET, HEAD and OPTIONS.
  const publicFile = PUBLIC_FILES[path];
  const assetPrefix = ASSET_PREFIXES.find((a) => path.startsWith(a.prefix));
  const devInternal = options.development === true && segments.length > 0 && segments[0].startsWith("__nextjs");
  if (publicFile || assetPrefix || devInternal) {
    const portals = publicFile ?? assetPrefix?.portals ?? ["web", "admin"];
    if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") return { allow: false, why: "method-not-allowed" };
    return portals.includes(portal) ? { allow: true, pattern: path, kind: "asset" } : { allow: false, why: "not-on-this-portal" };
  }

  // 2. Whole folders: admin and the phone API. Next.js answers 404 for unknown paths inside.
  for (const rule of PREFIX_RULES) {
    if (startsWithSegments(segments, rule.prefix)) {
      const portals = DEFAULT_PORTALS[rule.kind];
      return portals.includes(portal)
        ? { allow: true, pattern: rule.prefix, kind: rule.kind }
        : { allow: false, why: "not-on-this-portal" };
    }
  }

  // 3. Everything else must be in the inventory, with that method.
  const leaf = matchNode(TRIE, segments, 0);
  if (!leaf) return { allow: false, why: "unknown-route" };
  if (!leaf.portals.includes(portal)) return { allow: false, why: "not-on-this-portal" };
  if (method !== "OPTIONS") {
    const allowed = leaf.isPage ? ["GET", "HEAD"] : [...leaf.methods!, ...(leaf.methods!.includes("GET") ? ["HEAD"] : [])];
    if (!allowed.includes(method)) return { allow: false, why: "method-not-allowed" };
  }
  return { allow: true, pattern: leaf.pattern, kind: leaf.kind };
}
