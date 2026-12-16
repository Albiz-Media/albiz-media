/**
 * Route inventory: which part of Albiz every page, API route and public file belongs to.
 *
 * One app, one image, several containers. A container's PORTAL setting (web | admin | api | all)
 * decides which routes it answers; everything else is a 404. The gate (`gate.ts`) reads this table,
 * so a route that is not listed here is never served by a split container. The test
 * `inventory.test.ts` walks `app/` and `public/` and fails when this table and the files disagree.
 *
 * Kinds
 *   web       website pages and APIs                      -> PORTAL=web
 *   admin     admin pages and APIs                         -> PORTAL=admin
 *   mobile    the phone API (`/api/mobile/v1/**`)          -> PORTAL=api
 *   shared    used by the website AND the admin            -> PORTAL=web and admin (needs a reason)
 *   internal  called by machines (cron, realtime, health)  -> the portals listed (needs a reason)
 * `all` (the default, and what Vercel uses) answers everything, as before the split.
 *
 * Admin and mobile routes are classified by their folder, so a new admin route or a new mobile
 * route needs no entry here. Every other route needs one entry, with its exported methods.
 * Keys are route patterns: route groups like `(main)` are removed, `[x]` is one segment.
 */

export const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;
export type Method = (typeof METHODS)[number];

/** A container's PORTAL setting. `all` answers every portal's routes. */
export type Portal = "web" | "admin" | "api" | "all";
/** The portals a route can belong to (everything except `all`). */
export type ConcretePortal = Exclude<Portal, "all">;
export type RouteKind = "web" | "admin" | "mobile" | "shared" | "internal";

export type RouteEntry = {
  kind: RouteKind;
  /** Exported HTTP methods. Required for API routes, absent for pages (pages answer GET and HEAD only). */
  methods?: Method[];
  /** Required for `internal`; `shared` defaults to web + admin. */
  portals?: ConcretePortal[];
  /** Required for `shared` and `internal`: why this route is allowed on more than one portal. */
  reason?: string;
};

/** Folders that are classified as a whole. A new route inside needs no entry. */
export const PREFIX_RULES: { prefix: string; kind: "admin" | "mobile" }[] = [
  { prefix: "/admin", kind: "admin" },
  { prefix: "/api/admin", kind: "admin" },
  { prefix: "/api/mobile/v1", kind: "mobile" },
];

/** Portals each kind is served by when the entry does not list its own. */
export const DEFAULT_PORTALS: Record<RouteKind, ConcretePortal[]> = {
  web: ["web"],
  admin: ["admin"],
  mobile: ["api"],
  shared: ["web", "admin"],
  internal: [],
};

export const ROUTES: Record<string, RouteEntry> = {
  "/[handle]": { kind: "web" },
  "/analytics": { kind: "web" },
  "/circle": { kind: "web" },
  "/delete-account": { kind: "web" },
  "/explore": { kind: "web" },
  "/explore/suggested": { kind: "web" },
  "/hashtag/[tag]": { kind: "web" },
  "/messages": { kind: "web" },
  "/notifications": { kind: "web" },
  "/": { kind: "web" },
  "/posts/[id]": { kind: "web" },
  "/profile": { kind: "web" },
  "/saved": { kind: "web" },
  "/settings": { kind: "web" },
  "/shorts": { kind: "web" },
  "/api/account/code": { kind: "web", methods: ["POST"] },
  "/api/account": { kind: "web", methods: ["DELETE", "GET"] },
  "/api/account/sessions/[id]": { kind: "web", methods: ["DELETE"] },
  "/api/account/sessions/revoke-others": { kind: "web", methods: ["POST"] },
  "/api/account/sessions": { kind: "web", methods: ["GET"] },
  "/api/ads/event": { kind: "web", methods: ["POST"] },
  "/api/ads/serve": { kind: "web", methods: ["GET"] },
  "/api/alerts/[id]": { kind: "web", methods: ["DELETE", "PATCH"] },
  "/api/alerts": { kind: "web", methods: ["GET", "POST"] },
  "/api/analytics/audience": { kind: "web", methods: ["GET"] },
  "/api/analytics/posts/[id]": { kind: "web", methods: ["GET"] },
  "/api/analytics/reach": { kind: "web", methods: ["GET"] },
  "/api/analytics": { kind: "web", methods: ["GET"] },
  "/api/analytics/visit": { kind: "web", methods: ["POST"] },
  "/api/auth/2fa/confirm": { kind: "web", methods: ["POST"] },
  "/api/auth/2fa/disable": { kind: "web", methods: ["POST"] },
  "/api/auth/2fa/enable": { kind: "web", methods: ["POST"] },
  "/api/auth/2fa/status": { kind: "web", methods: ["GET"] },
  "/api/auth/[...nextauth]": { kind: "shared", methods: ["GET", "POST"], reason: "NextAuth: the website sign-in, and the admin sign-in until step 5 gives the admin its own cookie" },
  "/api/auth/accept-invite": { kind: "web", methods: ["GET", "POST"] },
  "/api/auth/check-session-verification": { kind: "web", methods: ["GET"] },
  "/api/auth/forgot-password": { kind: "web", methods: ["POST"] },
  "/api/auth/login": { kind: "web", methods: ["POST"] },
  "/api/auth/resend-verification": { kind: "web", methods: ["POST"] },
  "/api/auth/reset-password": { kind: "web", methods: ["POST"] },
  "/api/auth/signup": { kind: "web", methods: ["POST"] },
  "/api/auth/verify-email": { kind: "web", methods: ["GET"] },
  "/api/auth/verify-password": { kind: "web", methods: ["POST"] },
  "/api/author/ai": { kind: "web", methods: ["POST"] },
  "/api/author/analytics": { kind: "web", methods: ["GET"] },
  "/api/author/stats": { kind: "web", methods: ["GET"] },
  "/api/author/suggestions": { kind: "web", methods: ["GET", "PATCH"] },
  "/api/blob/delete": { kind: "web", methods: ["DELETE"] },
  "/api/blob/download": { kind: "web", methods: ["GET"] },
  "/api/blob/retrieve": { kind: "web", methods: ["POST"] },
  "/api/block": { kind: "web", methods: ["DELETE", "GET", "POST"] },
  // TEMPORARY aliases (see the comment inside each file): delete with the files once app/admin/approvals/page.tsx uses /api/admin/circle-upgrades.
  // Shared only because app/admin/approvals/page.tsx still calls these old addresses; without it the
  // Approvals screen would get 404s on the admin container. They forward to the admin routes, which
  // check the admin cookie. Make them `web` again (or delete them) when that page is switched over.
  "/api/circle-upgrade/[id]/approve": { kind: "shared", methods: ["POST"], reason: "TEMPORARY alias used by the Approvals screen (see above)" },
  "/api/circle-upgrade/[id]/reject": { kind: "shared", methods: ["POST"], reason: "TEMPORARY alias used by the Approvals screen (see above)" },
  "/api/circle-upgrade": { kind: "shared", methods: ["GET", "POST"], reason: "TEMPORARY: GET is the Approvals screen's list; POST is the website's upgrade request" },
  "/api/circle-upgrade/status": { kind: "web", methods: ["GET"] },
  "/api/circle/feed": { kind: "web", methods: ["GET"] },
  "/api/circle/members": { kind: "web", methods: ["GET"] },
  "/api/circle/posts": { kind: "web", methods: ["GET"] },
  "/api/conversations/[id]/clear": { kind: "web", methods: ["POST"] },
  "/api/conversations/[id]/messages": { kind: "web", methods: ["GET"] },
  "/api/conversations/[id]/mute": { kind: "web", methods: ["PATCH"] },
  "/api/conversations": { kind: "web", methods: ["GET", "PATCH", "POST", "PUT"] },
  "/api/conversations/search": { kind: "web", methods: ["GET"] },
  "/api/conversations/typing": { kind: "web", methods: ["POST"] },
  "/api/conversations/unread-count": { kind: "web", methods: ["GET"] },
  "/api/cron/daily": { kind: "internal", portals: ["web"], methods: ["GET"], reason: "called by the cron container with CRON_SECRET" },
  "/api/cron": { kind: "internal", portals: ["web"], methods: ["GET"], reason: "called by the cron container with CRON_SECRET" },
  "/api/domain/add": { kind: "web", methods: ["POST"] },
  "/api/domain/resolve": { kind: "internal", portals: ["web"], methods: ["GET"], reason: "the website proxy asks it who owns a custom domain" },
  "/api/domain": { kind: "web", methods: ["DELETE", "GET", "PATCH"] },
  "/api/domain/verify": { kind: "web", methods: ["POST"] },
  "/api/editor/activity": { kind: "web", methods: ["GET"] },
  "/api/editor/analytics": { kind: "web", methods: ["GET"] },
  "/api/editor/article/[postId]/note/[noteId]": { kind: "web", methods: ["PATCH"] },
  "/api/editor/article/[postId]/publish": { kind: "web", methods: ["POST"] },
  "/api/editor/article/[postId]/review": { kind: "web", methods: ["POST"] },
  "/api/editor/article/[postId]": { kind: "web", methods: ["GET"] },
  "/api/editor/article/[postId]/schedule": { kind: "web", methods: ["POST"] },
  "/api/editor/article/[postId]/unschedule": { kind: "web", methods: ["POST"] },
  "/api/editor/by-section": { kind: "web", methods: ["GET"] },
  "/api/editor/preferences": { kind: "web", methods: ["GET", "PUT"] },
  "/api/editor/queue": { kind: "web", methods: ["GET"] },
  "/api/editor/sections": { kind: "web", methods: ["GET"] },
  "/api/editor/templates/[id]": { kind: "web", methods: ["DELETE"] },
  "/api/editor/templates": { kind: "web", methods: ["GET", "POST"] },
  "/api/email/unsubscribe": { kind: "web", methods: ["GET", "POST"] },
  "/api/events": { kind: "web", methods: ["GET", "POST"] },
  "/api/explore/trending": { kind: "web", methods: ["GET"] },
  "/api/explore/users": { kind: "web", methods: ["GET"] },
  "/api/feed": { kind: "web", methods: ["GET"] },
  "/api/follow/[userId]/list": { kind: "web", methods: ["GET"] },
  "/api/follow/[userId]": { kind: "web", methods: ["GET"] },
  "/api/follow": { kind: "web", methods: ["DELETE", "POST"] },
  "/api/geo/detect": { kind: "web", methods: ["GET", "POST"] },
  "/api/google-search": { kind: "shared", methods: ["GET"], reason: "web search helper used by the admin and the website editors" },
  "/api/hashtag/[tag]": { kind: "web", methods: ["GET"] },
  "/api/hashtag/search": { kind: "web", methods: ["GET"] },
  "/api/health": { kind: "internal", portals: ["web", "admin", "api"], methods: ["GET"], reason: "container health check; every portal must answer it" },
  "/api/input-tools": { kind: "shared", methods: ["GET"], reason: "typing-tools lookup used by the admin and the website editors" },
  "/api/interests": { kind: "web", methods: ["DELETE", "GET", "POST"] },
  "/api/internal/realtime/presence": { kind: "internal", portals: ["web"], methods: ["POST"], reason: "called by the realtime server with REALTIME_INTERNAL_SECRET" },
  "/api/locale": { kind: "web", methods: ["GET"] },
  "/api/messages/[id]": { kind: "web", methods: ["DELETE", "PATCH"] },
  "/api/messages/[id]/save": { kind: "web", methods: ["DELETE", "POST"] },
  "/api/messages/saved": { kind: "web", methods: ["GET"] },
  "/api/messages/search": { kind: "web", methods: ["GET"] },
  "/api/music/categories": { kind: "web", methods: ["GET"] },
  "/api/music/search": { kind: "web", methods: ["GET"] },
  "/api/notifications": { kind: "web", methods: ["GET", "PATCH"] },
  "/api/places/autocomplete": { kind: "web", methods: ["GET"] },
  "/api/places/details": { kind: "web", methods: ["GET"] },
  "/api/posts/[id]/comments": { kind: "web", methods: ["DELETE", "GET", "POST"] },
  "/api/posts/[id]/impression": { kind: "web", methods: ["POST"] },
  "/api/posts/[id]/like": { kind: "web", methods: ["POST"] },
  "/api/posts/[id]/not-interested": { kind: "web", methods: ["POST"] },
  "/api/posts/[id]/report": { kind: "web", methods: ["POST"] },
  "/api/posts/[id]": { kind: "web", methods: ["GET"] },
  "/api/posts/[id]/share": { kind: "web", methods: ["POST"] },
  "/api/posts/liked": { kind: "web", methods: ["GET"] },
  "/api/posts/report": { kind: "web", methods: ["POST"] },
  "/api/posts": { kind: "web", methods: ["DELETE", "GET", "POST", "PUT"] },
  "/api/push-sw": { kind: "web", methods: ["GET"] },
  "/api/realtime/token": { kind: "web", methods: ["POST"] },
  "/api/rec/affinity": { kind: "web", methods: ["DELETE", "GET"] },
  "/api/rec/feedback": { kind: "web", methods: ["DELETE", "GET", "POST"] },
  "/api/rec/prefs": { kind: "web", methods: ["GET", "PUT"] },
  "/api/sections": { kind: "web", methods: ["GET"] },
  "/api/search/posts": { kind: "web", methods: ["GET"] },
  "/api/settings/language-region": { kind: "web", methods: ["GET", "POST"] },
  "/api/settings/notifications": { kind: "web", methods: ["GET", "POST"] },
  "/api/settings": { kind: "web", methods: ["GET"] },
  "/api/shorts/[id]/comments": { kind: "web", methods: ["DELETE", "GET", "POST"] },
  "/api/shorts/[id]/like": { kind: "web", methods: ["POST"] },
  "/api/shorts/[id]": { kind: "web", methods: ["DELETE", "GET", "PATCH"] },
  "/api/shorts/[id]/submit": { kind: "web", methods: ["POST"] },
  "/api/shorts/[id]/watch": { kind: "web", methods: ["POST"] },
  "/api/shorts/feed": { kind: "web", methods: ["GET"] },
  "/api/shorts": { kind: "web", methods: ["GET", "POST"] },
  "/api/social/avatar": { kind: "web", methods: ["GET"] },
  "/api/social/callback/[platform]": { kind: "web", methods: ["GET"] },
  "/api/social/connect/[platform]": { kind: "web", methods: ["GET"] },
  "/api/social/connections": { kind: "web", methods: ["DELETE", "GET"] },
  "/api/social/messages": { kind: "web", methods: ["GET", "PATCH"] },
  "/api/social/threads/[id]/messages": { kind: "web", methods: ["GET", "POST"] },
  "/api/social/threads": { kind: "web", methods: ["GET", "POST"] },
  "/api/social/webhook/[platform]": { kind: "internal", portals: ["web"], methods: ["GET", "POST"], reason: "called by social platforms; checks their signature" },
  "/api/stories/[storyId]/insights": { kind: "web", methods: ["GET"] },
  "/api/stories/[storyId]/poll-results": { kind: "web", methods: ["GET"] },
  "/api/stories/[storyId]/poll-vote": { kind: "web", methods: ["POST"] },
  "/api/stories/[storyId]/question-response": { kind: "web", methods: ["GET", "POST"] },
  "/api/stories": { kind: "web", methods: ["DELETE", "GET", "PATCH", "POST", "PUT"] },
  "/api/stripe/webhook": { kind: "internal", portals: ["web"], methods: ["POST"], reason: "called by Stripe; checks its signature" },
  "/api/topics": { kind: "web", methods: ["GET"] },
  "/api/translate": { kind: "web", methods: ["POST"] },
  "/api/trending": { kind: "web", methods: ["GET"] },
  "/api/upload": { kind: "shared", methods: ["POST"], reason: "admin news, ads, authors and uploader screens and the website editors upload media through one route" },
  "/api/uploader/analytics": { kind: "web", methods: ["GET"] },
  "/api/user/circle-welcome": { kind: "web", methods: ["PATCH"] },
  "/api/user/collections": { kind: "web", methods: ["DELETE", "GET", "POST"] },
  "/api/user/device": { kind: "web", methods: ["DELETE", "GET", "POST"] },
  "/api/user/mute": { kind: "web", methods: ["DELETE", "GET", "POST"] },
  "/api/user/profile": { kind: "web", methods: ["PATCH"] },
  "/api/user/saved": { kind: "web", methods: ["DELETE", "GET", "POST"] },
  "/api/users/[handle]": { kind: "web", methods: ["GET", "PATCH", "PUT"] },
  "/api/users/avatar": { kind: "web", methods: ["PUT"] },
  "/api/users/check-handle": { kind: "web", methods: ["GET"] },
  "/api/users/circle": { kind: "web", methods: ["GET"] },
  "/api/users/deactivate": { kind: "web", methods: ["POST"] },
  "/api/users/presence": { kind: "web", methods: ["POST"] },
  "/api/users/profile-analytics": { kind: "web", methods: ["GET"] },
  "/api/users/profile-social": { kind: "web", methods: ["GET"] },
  "/api/users": { kind: "web", methods: ["GET"] },
  "/api/users/search": { kind: "web", methods: ["GET"] },
  "/api/users/stats": { kind: "web", methods: ["GET"] },
  "/api/users/suggested": { kind: "web", methods: ["GET"] },
  "/api/verification-request": { kind: "web", methods: ["GET", "POST"] },
  "/article/[id]": { kind: "web" },
  "/auth/accept-invite": { kind: "web" },
  "/auth/reset-password": { kind: "web" },
  "/auth/verify-email": { kind: "web" },
  "/author/[username]": { kind: "web" },
  "/authors/analytics": { kind: "web" },
  "/authors/create": { kind: "web" },
  "/authors/drafts": { kind: "web" },
  "/authors/my-articles": { kind: "web" },
  "/authors": { kind: "web" },
  "/authors/settings": { kind: "web" },
  "/editor/activity": { kind: "web" },
  "/editor/analytics": { kind: "web" },
  "/editor": { kind: "web" },
  "/editor/queue": { kind: "web" },
  "/editor/review/[postId]": { kind: "web" },
  "/editor/settings": { kind: "web" },
  "/p/[handle]": { kind: "web" },
  "/uploader/analytics": { kind: "web" },
  "/uploader/create": { kind: "web" },
  "/uploader/my-shorts": { kind: "web" },
  "/uploader": { kind: "web" },
  "/uploader/settings": { kind: "web" },
};

/**
 * Files in `public/` (and the special `app/favicon.ico`, `app/icon.svg`), by URL.
 * The folder `uploads/` is a prefix rule below because users' files land in it.
 */
export const PUBLIC_FILES: Record<string, ConcretePortal[]> = {
  "/favicon.ico": ["web", "admin"],
  "/icon.svg": ["web", "admin"],
  "/Jess-profile.jpg": ["web", "admin"],
  "/file.svg": ["web", "admin"],
  "/globe.svg": ["web", "admin"],
  "/logo-email.png": ["web", "admin"],
  "/logo.svg": ["web", "admin"],
  "/manifest.webmanifest": ["web", "admin"],
  "/next.svg": ["web", "admin"],
  "/site.webmanifest": ["web", "admin"],
  "/vercel.svg": ["web", "admin"],
  "/window.svg": ["web", "admin"],
};

/**
 * Folders served as files. `/_next/` is the app's own scripts and images; `/uploads/` is the
 * local-disk copy of uploaded media (used when no Azure storage is configured), which the phone
 * API must also be able to hand out.
 */
export const ASSET_PREFIXES: { prefix: string; portals: ConcretePortal[] }[] = [
  { prefix: "/_next/", portals: ["web", "admin"] },
  { prefix: "/uploads/", portals: ["web", "admin", "api"] },
];

/** The folder of the entry that classifies `pattern`, if it is covered by a prefix rule. */
export function prefixKind(pattern: string): "admin" | "mobile" | null {
  for (const rule of PREFIX_RULES) {
    if (pattern === rule.prefix || pattern.startsWith(rule.prefix + "/")) return rule.kind;
  }
  return null;
}

/** Portals that serve a route pattern; empty when the route is not in the inventory. */
export function portalsForPattern(pattern: string): ConcretePortal[] {
  const entry = ROUTES[pattern];
  if (entry) return entry.portals ?? DEFAULT_PORTALS[entry.kind];
  const kind = prefixKind(pattern);
  return kind ? DEFAULT_PORTALS[kind] : [];
}
