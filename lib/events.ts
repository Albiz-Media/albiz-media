// Phase 4: batched behaviour events. Validation is pure (unit tested); ingestion
// writes with the integrity rules from plan 5.1. userId always comes from the session.
import { prisma } from "@/lib/prisma";
import { getExcludedAuthorIds } from "@/lib/eligibility";

export const MAX_BATCH = 50;
const DAY_MS = 24 * 3600_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

/** Per-user daily caps (plan 5.1; tune later). Kept in the DB so Redis is not required. */
export const DAILY_CAPS = { impression: 2000, engagement: 200, playback: 500, activity: 300 } as const;
export type CapKind = keyof typeof DAILY_CAPS;

export type ValidEvent =
  | { type: "post_impression"; cap: "impression"; eventId: string | null; at: Date; surface: string | null; feedSessionId: string | null; position: number | null; postId: number }
  | { type: "post_dwell"; cap: "impression"; eventId: string | null; at: Date; surface: string | null; feedSessionId: string | null; postId: number; seconds: number }
  | { type: "post_scroll_past"; cap: "impression"; eventId: string | null; at: Date; surface: string | null; feedSessionId: string | null; postId: number }
  | { type: "post_open" | "post_profile_click"; cap: "engagement"; eventId: string | null; at: Date; surface: string | null; feedSessionId: string | null; postId: number }
  | { type: "video_playback"; cap: "playback"; at: Date; feedSessionId: string | null; shortId: number; playbackId: string; action: string; watchedMs: number; durationMs: number; completed: boolean; loopCount: number }
  | { type: "profile_visit"; cap: "activity"; at: Date; targetUserId: number }
  | { type: "search"; cap: "activity"; at: Date; query: string };

const int = (v: unknown) => (typeof v === "number" || typeof v === "string") && Number.isInteger(Number(v)) ? Number(v) : null;
const pos = (v: unknown) => { const n = int(v); return n !== null && n > 0 ? n : null; };
const str = (v: unknown, max: number) => typeof v === "string" && v.length > 0 ? v.slice(0, max) : null;

/** occurredAt is clamped to the previous 24 h and never the future (R-05). */
export function clampTime(v: unknown, now: number): Date {
  const t = typeof v === "string" || typeof v === "number" ? new Date(v).getTime() : NaN;
  if (!Number.isFinite(t)) return new Date(now);
  return new Date(Math.min(now, Math.max(now - DAY_MS, t)));
}

/** Returns a cleaned event or null (invalid items are skipped, never fatal). */
export function validateEvent(raw: any, now = Date.now()): ValidEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const at = clampTime(raw.occurredAt, now);
  const eventId = typeof raw.eventId === "string" && ID_RE.test(raw.eventId) ? raw.eventId : null;
  const surface = str(raw.surface, 30);
  const feedSessionId = typeof raw.feedSessionId === "string" && UUID_RE.test(raw.feedSessionId) ? raw.feedSessionId : null;
  const postId = pos(raw.postId);
  switch (raw.type) {
    case "post_impression": {
      if (!postId) return null;
      const p = pos(raw.position);
      return { type: "post_impression", cap: "impression", eventId, at, surface, feedSessionId, position: p && p <= 10000 ? p : null, postId };
    }
    case "post_dwell": {
      const s = Number(raw.seconds);
      if (!postId || !Number.isFinite(s) || s < 2) return null; // <2 s is noise
      return { type: "post_dwell", cap: "impression", eventId, at, surface, feedSessionId, postId, seconds: Math.min(600, s) };
    }
    case "post_scroll_past":
      return postId ? { type: "post_scroll_past", cap: "impression", eventId, at, surface, feedSessionId, postId } : null;
    case "post_open":
    case "post_profile_click":
      return postId ? { type: raw.type, cap: "engagement", eventId, at, surface, feedSessionId, postId } : null;
    case "video_playback": {
      const shortId = pos(raw.shortId);
      const playbackId = typeof raw.playbackId === "string" && ID_RE.test(raw.playbackId) ? raw.playbackId : null;
      if (!shortId || !playbackId) return null;
      const action = ["view", "watch", "complete", "skip"].includes(raw.action) ? raw.action : "watch";
      const watchedMs = Math.min(6 * 3600_000, Math.max(0, int(raw.watchedMs) ?? 0));
      const durationMs = Math.min(6 * 3600_000, Math.max(0, int(raw.durationMs) ?? 0));
      return { type: "video_playback", cap: "playback", at, feedSessionId, shortId, playbackId, action,
        watchedMs, durationMs, completed: raw.completed === true, loopCount: Math.min(20, Math.max(0, int(raw.loopCount) ?? 0)) };
    }
    case "profile_visit": {
      const t = pos(raw.targetUserId);
      return t ? { type: "profile_visit", cap: "activity", at, targetUserId: t } : null;
    }
    case "search": {
      const q = typeof raw.query === "string" ? raw.query.trim().replace(/\s+/g, " ").slice(0, 100) : "";
      return q.length >= 2 ? { type: "search", cap: "activity", at, query: q } : null;
    }
    default:
      return null;
  }
}

/** Trims events to what is left of today's cap per kind. Pure. */
export function applyCaps<T extends { cap: CapKind }>(events: T[], used: Partial<Record<CapKind, number>>): T[] {
  const left: Record<string, number> = {};
  for (const k of Object.keys(DAILY_CAPS) as CapKind[]) left[k] = Math.max(0, DAILY_CAPS[k] - (used[k] ?? 0));
  return events.filter(e => (left[e.cap] > 0 ? (left[e.cap]--, true) : false));
}

export interface IngestResult { received: number; accepted: number; rejected: number }

export async function ingestEvents(userId: number, rawEvents: unknown[], device: string): Promise<IngestResult> {
  const now = Date.now();
  const valid = rawEvents.slice(0, MAX_BATCH).map(e => validateEvent(e, now)).filter((e): e is ValidEvent => e !== null);
  const received = rawEvents.length;
  if (valid.length === 0) return { received, accepted: 0, rejected: received };

  // The user switched personalization off: record nothing.
  const pref = await prisma.$queryRaw<{ on: boolean }[]>`SELECT "personalizationEnabled" AS on FROM "UserRecPrefs" WHERE "userId" = ${userId}`;
  if (pref.length && pref[0].on === false) return { received, accepted: 0, rejected: received };

  // Daily caps (DB-backed; per user, per kind).
  const day = new Date(now).toISOString().slice(0, 10);
  const usedRows = await prisma.$queryRaw<{ kind: string; n: number }[]>`
    SELECT kind, n FROM "UserEventDailyCount" WHERE "userId" = ${userId} AND day = ${day}::date`;
  const used: Partial<Record<CapKind, number>> = {};
  for (const r of usedRows) used[r.kind as CapKind] = r.n;
  const capped = applyCaps(valid, used);

  // Eligibility + ownership data for post events. Fail closed: if the block/mute
  // lookup fails, post events are rejected.
  const postIds = [...new Set(capped.flatMap(e => ("postId" in e ? [e.postId] : [])))];
  const posts = new Map<number, number>();
  let excluded: Set<number> | null = null;
  if (postIds.length) {
    const rows = await prisma.$queryRaw<{ id: number; userId: number }[]>`SELECT id, "userId" FROM "Post" WHERE id = ANY(${postIds}::int[])`;
    for (const r of rows) posts.set(r.id, r.userId);
    excluded = await getExcludedAuthorIds(userId).catch(() => null);
  }
  // Feed sessions: feed-surface impressions must reference the viewer's own session containing the item.
  const sessionIds = [...new Set(capped.flatMap(e => ("feedSessionId" in e && e.feedSessionId ? [e.feedSessionId] : [])))];
  const sessions = new Map<string, Set<number>>();
  if (sessionIds.length) {
    const rows = await prisma.$queryRaw<{ id: string; itemIds: number[] }[]>`
      SELECT id::text AS id, "itemIds" FROM "FeedSession" WHERE id = ANY(${sessionIds}::uuid[]) AND "userId" = ${userId}`;
    for (const r of rows) sessions.set(r.id, new Set(r.itemIds));
  }

  const counted: Partial<Record<CapKind, number>> = {};
  let accepted = 0;
  for (const e of capped) {
    try {
      if ("postId" in e) {
        const owner = posts.get(e.postId);
        if (owner === undefined || owner === userId) continue;           // unknown post / author self-action
        if (!excluded || excluded.has(owner)) continue;                  // blocked, muted, or lookup failed
        const sid = e.feedSessionId && sessions.has(e.feedSessionId) && sessions.get(e.feedSessionId)!.has(e.postId) ? e.feedSessionId : null;
        if (e.type === "post_impression") {
          const ins = await prisma.$queryRaw<{ id: number }[]>`
            INSERT INTO "PostImpression" ("userId","postId","seenAt",position,"sessionId",device)
            VALUES (${userId}, ${e.postId}, ${e.at}, ${e.position}, ${sid}, ${device})
            ON CONFLICT ("userId","postId") DO NOTHING RETURNING id`;
          if (!ins.length) continue;                                     // already counted
          await bumpPostViews(e.postId);
        } else {
          const action = e.type === "post_dwell" ? "dwell" : e.type === "post_scroll_past" ? "scroll_past" : e.type === "post_open" ? "open" : "profile_click";
          const value = e.type === "post_dwell" ? e.seconds : 1;
          const w = await prisma.$executeRaw`
            INSERT INTO "PostEngagement" ("userId","postId",action,value,"createdAt","eventId","feedSessionId",surface)
            VALUES (${userId}, ${e.postId}, ${action}, ${value}, ${e.at}, ${e.eventId}, ${sid}, ${e.surface})
            ON CONFLICT ("eventId") DO NOTHING`;
          if (!w) continue;                                              // duplicate eventId
        }
      } else if (e.type === "video_playback") {
        const sid = e.feedSessionId && sessions.has(e.feedSessionId) && sessions.get(e.feedSessionId)!.has(e.shortId) ? e.feedSessionId : null;
        const prior = (e.action === "view" || e.action === "complete")
          ? Number((await prisma.$queryRaw<{ c: bigint }[]>`SELECT COUNT(*)::bigint AS c FROM "ShortWatchEvent" WHERE "shortId" = ${e.shortId} AND "userId" = ${userId} AND action IN ('view','complete')`)[0]?.c ?? 0)
          : 1;
        const pct = e.durationMs > 0 ? Math.min(1, e.watchedMs / e.durationMs) : 0;
        const done = e.completed || pct >= 0.9;
        const fast = e.action === "skip" && e.watchedMs < 2000;
        const ins = await prisma.$queryRaw<{ id: number; ins: boolean }[]>`
          INSERT INTO "ShortWatchEvent" ("shortId","userId",action,"watchedMs","durationMs","watchPct",completed,"loopCount","fastSkip","createdAt","playbackId","feedSessionId")
          VALUES (${e.shortId}, ${userId}, ${e.action}, ${e.watchedMs}, ${e.durationMs}, ${pct}, ${done}, ${e.loopCount}, ${fast}, ${e.at}, ${e.playbackId}, ${sid})
          ON CONFLICT ("playbackId") DO UPDATE SET
            "watchedMs" = GREATEST("ShortWatchEvent"."watchedMs", EXCLUDED."watchedMs"),
            "durationMs" = GREATEST("ShortWatchEvent"."durationMs", EXCLUDED."durationMs"),
            "watchPct" = GREATEST("ShortWatchEvent"."watchPct", EXCLUDED."watchPct"),
            "loopCount" = GREATEST("ShortWatchEvent"."loopCount", EXCLUDED."loopCount"),
            completed = "ShortWatchEvent".completed OR EXCLUDED.completed,
            "fastSkip" = "ShortWatchEvent"."fastSkip" AND EXCLUDED."fastSkip"
          WHERE "ShortWatchEvent"."userId" = EXCLUDED."userId"
          RETURNING id, (xmax = 0) AS ins`;
        if (!ins.length) continue;                                       // playbackId belongs to someone else
        if (ins[0].ins && prior === 0) await prisma.$executeRaw`UPDATE "Short" SET views = views + 1 WHERE id = ${e.shortId}`.catch(() => {});
      } else if (e.type === "profile_visit") {
        if (e.targetUserId === userId) continue;
        // once per target per 30 min
        const r = await prisma.$executeRaw`
          INSERT INTO "UserActivityEvent" ("userId",type,"targetUserId","targetType","createdAt")
          SELECT ${userId}, 'profile_visit', ${e.targetUserId}, 'user', ${e.at}
          WHERE EXISTS (SELECT 1 FROM "User" WHERE id = ${e.targetUserId})
            AND NOT EXISTS (SELECT 1 FROM "UserActivityEvent" WHERE "userId" = ${userId} AND type = 'profile_visit' AND "targetUserId" = ${e.targetUserId} AND "createdAt" > NOW() - INTERVAL '30 minutes')`;
        if (!r) continue;
      } else if (e.type === "search") {
        // same query again within 10 min is one search, not two
        const w = await prisma.$executeRaw`
          INSERT INTO "UserActivityEvent" ("userId",type,query,"createdAt")
          SELECT ${userId}, 'search', ${e.query}, ${e.at}
          WHERE NOT EXISTS (SELECT 1 FROM "UserActivityEvent" WHERE "userId" = ${userId} AND type = 'search' AND query = ${e.query} AND "createdAt" > NOW() - INTERVAL '10 minutes')`;
        if (!w) continue;
      }
      accepted++;
      counted[e.cap] = (counted[e.cap] ?? 0) + 1;
    } catch (err) {
      console.error("[events] item failed:", (err as Error).message);
    }
  }

  for (const [kind, n] of Object.entries(counted)) {
    await prisma.$executeRaw`
      INSERT INTO "UserEventDailyCount" ("userId", day, kind, n) VALUES (${userId}, ${day}::date, ${kind}, ${n})
      ON CONFLICT ("userId", day, kind) DO UPDATE SET n = "UserEventDailyCount".n + EXCLUDED.n`.catch(() => {});
  }
  return { received, accepted, rejected: received - accepted };
}

function fmt(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, "") + "k";
  return String(Math.max(0, n));
}
function parse(s: string): number {
  const c = (s ?? "").replace(/,/g, "").trim().toLowerCase();
  if (c.endsWith("m")) return Math.round(parseFloat(c) * 1_000_000);
  if (c.endsWith("k")) return Math.round(parseFloat(c) * 1_000);
  return parseInt(c) || 0;
}
/** Same atomic view bump as the legacy impression route (shared uniqueness prevents double counting). */
async function bumpPostViews(postId: number) {
  const r = await prisma.$queryRaw<{ views: string }[]>`SELECT views FROM "Post" WHERE id = ${postId}`;
  if (!r.length) return;
  const cur = parse(r[0].views);
  const b = await prisma.$queryRaw<{ n: number }[]>`UPDATE "Post" SET "viewsCount" = GREATEST("viewsCount", ${cur}) + 1 WHERE id = ${postId} RETURNING "viewsCount" AS n`;
  await prisma.$executeRaw`UPDATE "Post" SET views = ${fmt(b[0]?.n ?? cur + 1)} WHERE id = ${postId}`;
}
