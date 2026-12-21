import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { getHiddenAuthorIds } from "@/lib/eligibility";
import { visibleToViewerIdSql } from "@/lib/post-visibility";

// Ranked feed snapshots (plan F1). NOT wired into any route yet: nothing
// imports this module until task 2.3 (behind the `feed_session_v2` flag).

export const MAX_ITEMS_PER_SESSION = 200;
export const MAX_SNAPSHOTS_PER_CHAIN = 5;
export const CURSOR_VALID_MS = 2 * 60 * 60 * 1000; // "cursor valid until"

// ── Cursor ────────────────────────────────────────────────────────────────

export interface SessionCursor {
  c: string; // chainId
  s: number; // seq within the chain
  o: number; // offset into that snapshot
  t: number; // issued at (epoch seconds)
}

export type ParsedCursor =
  | { kind: "none" }                       // first page
  | { kind: "session"; cursor: SessionCursor }
  | { kind: "legacy"; offset: number };    // old integer / {o,t} cursors

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeSessionCursor(c: SessionCursor): string {
  return Buffer.from(JSON.stringify(c)).toString("base64url");
}

/** Never throws. Unknown/garbage input is treated as a first page. */
export function parseCursor(raw: string | null | undefined): ParsedCursor {
  if (!raw || raw === "0") return { kind: "none" };
  const asInt = parseInt(raw, 10);
  if (!isNaN(asInt) && String(asInt) === raw) {
    return asInt > 0 ? { kind: "legacy", offset: asInt } : { kind: "none" };
  }
  try {
    const d = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (d && typeof d.c === "string" && UUID_RE.test(d.c) && Number.isInteger(d.s) && d.s >= 1
        && Number.isInteger(d.o) && d.o >= 0) {
      return { kind: "session", cursor: { c: d.c, s: d.s, o: d.o, t: Number(d.t) || 0 } };
    }
    if (d && Number.isInteger(d.o)) {
      return d.o > 0 ? { kind: "legacy", offset: d.o } : { kind: "none" };
    }
  } catch { /* fall through */ }
  return { kind: "none" };
}

// ── Pure paging (no I/O: easy to test) ─────────────────────────────────────

export interface PageSlice {
  ids: number[];        // the page, in snapshot order
  nextOffset: number;   // where the next page starts in this snapshot
  exhausted: boolean;   // nothing left in this snapshot after this page
}

/**
 * Takes the next `limit` ids from `itemIds` starting at `offset`, skipping any
 * id not in `eligible` and filling from further down. Never returns duplicates.
 */
export function slicePage(itemIds: number[], offset: number, limit: number, eligible: Set<number>): PageSlice {
  const ids: number[] = [];
  const seen = new Set<number>();
  let i = Math.max(0, offset);
  for (; i < itemIds.length && ids.length < limit; i++) {
    const id = itemIds[i];
    if (seen.has(id) || !eligible.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return { ids, nextOffset: i, exhausted: i >= itemIds.length };
}

/** Whether a session cursor is still within its validity window. */
export function isCursorFresh(issuedAtSeconds: number, nowMs = Date.now()): boolean {
  return nowMs - issuedAtSeconds * 1000 <= CURSOR_VALID_MS;
}

// ── Persistence ────────────────────────────────────────────────────────────

export interface FeedSessionRow {
  id: string;
  userId: number;
  chainId: string;
  seq: number;
  mode: string;
  surface: string;
  algoVersion: string;
  configVersion: string;
  variant: string | null;
  itemIds: number[];
  log: unknown;
  requestKey: string | null;
  createdAt: Date;
  expiresAt: Date;
}

export interface NewSessionInput {
  userId: number;
  mode: string;
  surface: string;
  algoVersion: string;
  configVersion: string;
  variant?: string | null;
  itemIds: number[];
  log?: unknown;
  requestKey?: string | null;
}

function clampItems(ids: number[]): number[] {
  return Array.from(new Set(ids)).slice(0, MAX_ITEMS_PER_SESSION);
}

/**
 * Page 1: INSERT ... ON CONFLICT DO NOTHING. If the same (user, mode, surface,
 * requestKey) already exists, the existing session is returned instead, so a
 * retried or doubled request never creates a second snapshot.
 */
export async function createFirstSession(input: NewSessionInput): Promise<FeedSessionRow> {
  const chainId = randomUUID();
  const items = clampItems(input.itemIds);
  const expiresAt = new Date(Date.now() + CURSOR_VALID_MS);
  const inserted = await prisma.$queryRaw<FeedSessionRow[]>`
    INSERT INTO "FeedSession" ("userId","chainId","seq","mode","surface","algoVersion","configVersion","variant","itemIds","log","requestKey","expiresAt")
    VALUES (${input.userId}, ${chainId}::uuid, 1, ${input.mode}, ${input.surface}, ${input.algoVersion}, ${input.configVersion},
            ${input.variant ?? null}, ${items}::int[], ${JSON.stringify(input.log ?? {})}::jsonb, ${input.requestKey ?? null}, ${expiresAt})
    ON CONFLICT DO NOTHING
    RETURNING *
  `;
  if (inserted.length > 0) return inserted[0];
  // Conflict on requestKey: serve the session that won.
  const existing = await prisma.$queryRaw<FeedSessionRow[]>`
    SELECT * FROM "FeedSession"
    WHERE "userId" = ${input.userId} AND mode = ${input.mode} AND surface = ${input.surface}
      AND "requestKey" = ${input.requestKey ?? null}
    LIMIT 1
  `;
  if (existing.length === 0) throw new Error("FeedSession insert conflicted but no existing row found");
  return existing[0];
}

/**
 * Continuation (seq N+1) of a chain. Returns null when the chain cap is
 * reached (caller then reports hasMore=false). Two parallel callers create
 * exactly one row: the loser reads the winner's.
 */
export async function createContinuation(
  prev: Pick<FeedSessionRow, "userId" | "chainId" | "seq" | "mode" | "surface" | "algoVersion" | "configVersion" | "variant">,
  itemIds: number[],
  log: unknown = {}
): Promise<FeedSessionRow | null> {
  const seq = prev.seq + 1;
  if (seq > MAX_SNAPSHOTS_PER_CHAIN) return null;
  const items = clampItems(itemIds);
  const expiresAt = new Date(Date.now() + CURSOR_VALID_MS);
  const inserted = await prisma.$queryRaw<FeedSessionRow[]>`
    INSERT INTO "FeedSession" ("userId","chainId","seq","mode","surface","algoVersion","configVersion","variant","itemIds","log","expiresAt")
    VALUES (${prev.userId}, ${prev.chainId}::uuid, ${seq}, ${prev.mode}, ${prev.surface}, ${prev.algoVersion}, ${prev.configVersion},
            ${prev.variant}, ${items}::int[], ${JSON.stringify(log ?? {})}::jsonb, ${expiresAt})
    ON CONFLICT ("chainId","seq") DO NOTHING
    RETURNING *
  `;
  if (inserted.length > 0) return inserted[0];
  return getSession(prev.chainId, seq);
}

/** Reads a session. Only returns it if it belongs to `userId` (if given). */
export async function getSession(chainId: string, seq: number, userId?: number): Promise<FeedSessionRow | null> {
  if (!UUID_RE.test(chainId)) return null;
  const rows = await prisma.$queryRaw<FeedSessionRow[]>`
    SELECT * FROM "FeedSession" WHERE "chainId" = ${chainId}::uuid AND seq = ${seq} LIMIT 1
  `;
  const row = rows[0] ?? null;
  if (row && userId !== undefined && row.userId !== userId) return null;
  return row;
}

/** Union of itemIds for seq 1..upToSeq: what a continuation must exclude. */
export async function getChainItemIds(chainId: string, upToSeq: number): Promise<Set<number>> {
  if (!UUID_RE.test(chainId)) return new Set();
  const rows = await prisma.$queryRaw<{ id: number }[]>`
    SELECT DISTINCT unnest("itemIds") AS id FROM "FeedSession"
    WHERE "chainId" = ${chainId}::uuid AND seq <= ${upToSeq}
  `;
  return new Set(rows.map(r => r.id));
}

/**
 * Read-time eligibility for a slice of post ids: still published, not flagged,
 * author not banned/deactivated, author not blocked/muted by the viewer, and visible to the
 * viewer (Circle-only posts, lib/post-visibility).
 * FAILS CLOSED (throws) if the lookup fails.
 */
export async function getEligiblePostIds(postIds: number[], viewerId: number): Promise<Set<number>> {
  if (postIds.length === 0) return new Set();
  const [rows, hidden] = await Promise.all([
    prisma.$queryRaw<{ id: number; userId: number }[]>`
      SELECT p.id, p."userId"
      FROM "Post" p
      JOIN "User" u ON u.id = p."userId" AND u.banned = false AND u."deactivatedAt" IS NULL
      WHERE p.id = ANY(${postIds}::int[])
        AND (p.status = 'published' OR p.status IS NULL)
        AND p.flagged = false
        ${visibleToViewerIdSql(viewerId)}
    `,
    getHiddenAuthorIds(viewerId),
  ]);
  return new Set(rows.filter(r => !hidden.has(r.userId)).map(r => r.id));
}

/** Deletes sessions older than `days`, in chunks. Returns rows deleted. */
export async function pruneFeedSessions(days = 30, batch = 5000): Promise<number> {
  const n = await prisma.$executeRaw`
    DELETE FROM "FeedSession"
    WHERE id IN (
      SELECT id FROM "FeedSession"
      WHERE "createdAt" < NOW() - make_interval(days => ${days})
      LIMIT ${batch}
    )
  `;
  return Number(n);
}

/** Ids this user was served in their sessions over the last `hours` (for recovery / mild demotion). */
export async function getRecentSessionItemIds(userId: number, mode: string, surface: string, hours = 2): Promise<Set<number>> {
  const rows = await prisma.$queryRaw<{ id: number }[]>`
    SELECT DISTINCT unnest("itemIds") AS id FROM "FeedSession"
    WHERE "userId" = ${userId} AND mode = ${mode} AND surface = ${surface}
      AND "createdAt" > NOW() - make_interval(hours => ${hours})
  `;
  return new Set(rows.map(r => r.id));
}

/** Shorts version of getEligiblePostIds. FAILS CLOSED (throws) if a lookup fails. */
export async function getEligibleShortIds(shortIds: number[], viewerId: number): Promise<Set<number>> {
  if (shortIds.length === 0) return new Set();
  const [rows, hidden] = await Promise.all([
    prisma.$queryRaw<{ id: number; userId: number }[]>`
      SELECT s.id, s."userId"
      FROM "Short" s
      JOIN "User" u ON u.id = s."userId" AND u.banned = false AND u."deactivatedAt" IS NULL
      WHERE s.id = ANY(${shortIds}::int[])
        AND s.status = 'published'
        AND s.flagged = false
    `,
    getHiddenAuthorIds(viewerId),
  ]);
  return new Set(rows.filter(r => !hidden.has(r.userId)).map(r => r.id));
}

/** Job body: prune in chunks, within a time budget (the job runner allows ~40s). */
export async function pruneFeedSessionsJob(retentionDays = 30): Promise<number> {
  const BATCH = 5000;
  const deadline = Date.now() + 20_000;
  let total = 0;
  for (let i = 0; i < 20 && Date.now() < deadline; i++) {
    const n = await pruneFeedSessions(retentionDays, BATCH);
    total += n;
    if (n < BATCH) break;
  }
  console.log(`[MAINTENANCE] FeedSession rows pruned: ${total}`);
  return total;
}
