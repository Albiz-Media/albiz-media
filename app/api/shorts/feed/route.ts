import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthUser } from "@/app/lib/auth";
import { buildShortSummary } from "@/lib/shorts-response";

import { encodeCursor, decodeCursor, getBlockedIds, getMutedIds, getUserFollowingIds, getUserInterestTags, getUserCountryCode } from "@/app/lib/algorithm/shared";
import { getFollowingShorts, getInterestShorts, getCollaborativeShorts, getLocalShorts, mapRow as mapShortRow, type CandidateShort } from "@/app/lib/algorithm/shorts/candidates";
import { computeShortsScore, loadCreatorAffinity, ShortsUserContext } from "@/app/lib/algorithm/shorts/scorer";
import { applyPreScoringShortFilters } from "@/app/lib/algorithm/shorts/filters";
import { applyShortsDiversity, interleaveShortsBySource, applyExplorationJitter } from "@/app/lib/algorithm/shorts/diversity";
import { SHORTS_SEEN_WINDOW_HOURS } from "@/app/lib/algorithm/shorts/signals";
import { isRecFlagEnabled } from "@/lib/rec-flags";
import { rateLimit } from "@/lib/rate-limit";
import { variantForSession } from "@/lib/rec-experiments";
import { getRecConfig, configVersionOf } from "@/lib/rec-config";
import { bucketBaselines, computeShortScoreV2 } from "@/app/lib/algorithm/shorts/scorerV2";
import { loadShortsContextV2 } from "@/lib/rank-v2-loader";
import {
  parseCursor, encodeSessionCursor, isCursorFresh, slicePage, createFirstSession, createContinuation,
  getSession, getChainItemIds, getEligibleShortIds, getRecentSessionItemIds,
  MAX_ITEMS_PER_SESSION, MAX_SNAPSHOTS_PER_CHAIN, type FeedSessionRow,
} from "@/lib/feed-session";

// ── Recently seen IDs (soft penalty, not hard exclusion) ──────────────────────

async function getRecentlySeenIds(userId: number): Promise<Set<number>> {
  try {
    const rows = await prisma.$queryRaw<{ shortId: number }[]>`
      SELECT DISTINCT "shortId"
      FROM "ShortWatchEvent"
      WHERE "userId" = ${userId}
        AND action   IN ('view','complete')
        AND "createdAt" > NOW() - make_interval(hours => ${SHORTS_SEEN_WINDOW_HOURS})
    `;
    return new Set(rows.map(r => Number(r.shortId)));
  } catch { return new Set(); }
}

// ── Creator metadata batch lookup ─────────────────────────────────────────────

interface CreatorData {
  id: number;
  name: string;
  handle: string;
  avatar: string | null;
  verified: boolean;
  isPremium: boolean;
  role: string;
  countryCode: string | null;
  followers: string;
}

async function loadCreatorData(userIds: number[]): Promise<Map<number, CreatorData>> {
  if (userIds.length === 0) return new Map();
  try {
    const rows = await prisma.$queryRaw<CreatorData[]>`
      SELECT id, name, handle, avatar, verified, "isPremium", role, country, "countryCode", followers
      FROM "User"
      WHERE id = ANY(${userIds}::int[])
        AND (banned = false OR banned IS NULL)
        AND "deactivatedAt" IS NULL
    `;
    return new Map(rows.map(r => [Number(r.id), r]));
  } catch { return new Map(); }
}

// ── Liked / saved status for the current page (bulk lookup) ──────────────────

async function getLikedSavedSets(userId: number | null, shortIds: number[]): Promise<{ liked: Set<number>; saved: Set<number> }> {
  if (!userId || shortIds.length === 0) return { liked: new Set(), saved: new Set() };
  try {
    const [likedRows, savedRows] = await Promise.all([
      prisma.$queryRaw<{ shortId: number }[]>`
        SELECT "shortId" FROM "ShortLike" WHERE "userId" = ${userId} AND "shortId" = ANY(${shortIds}::int[])
      `,
      prisma.$queryRaw<{ shortId: number }[]>`
        SELECT "shortId" FROM "SavedShort" WHERE "userId" = ${userId} AND "shortId" = ANY(${shortIds}::int[])
      `,
    ]);
    return {
      liked: new Set(likedRows.map(r => Number(r.shortId))),
      saved: new Set(savedRows.map(r => Number(r.shortId))),
    };
  } catch {
    return { liked: new Set(), saved: new Set() };
  }
}

// ── Record impressions (fire-and-forget) ──────────────────────────────────────

function recordImpressions(shortIds: number[], userId: number | null, sessionId: string | null): void {
  if (shortIds.length === 0) return;
  const now = new Date();
  for (const id of shortIds) {
    prisma.$executeRaw`
      INSERT INTO "ShortWatchEvent" ("shortId", "userId", "sessionId", "action", "createdAt")
      VALUES (${id}, ${userId}, ${sessionId}, 'view', ${now})
    `.catch(() => {});
  }
}

// ── paged Shorts feed (flag `feed_session_v2`) ───────────────────────────────
// Same snapshot approach as the home feed. Skips recordImpressions(): serving a
// Short must not count as a view (it also stopped the real view from counting).
// Returns null to use the classic path; throws are caught by the caller.

type RankedShort = { short: CandidateShort; score: number; reason: string };

async function loadShortsByIds(ids: number[]): Promise<Map<number, CandidateShort>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.$queryRaw<any[]>`
    SELECT s.* FROM "Short" s WHERE s.id = ANY(${ids}::int[])
  `;
  return new Map(rows.map(r => [r.id, mapShortRow(r, "interest")]));
}

async function serveShortsV2(a: {
  userId: number;
  limit: number;
  rawCursor: string | null;
  requestKey: string | null;
  rank: (isFirst: boolean, excludeIds: Set<number>) => Promise<{ scored: RankedShort[]; creatorMap: Map<number, CreatorData>; cold: boolean }>;
  algoVersion?: string;
  configVersion?: string;
}): Promise<NextResponse | null> {
  const { userId, limit, rank } = a;
  const mode = "for-you";
  const surface = "shorts";

  const rl = await rateLimit(`shorts-session:${userId}`, 30, 60 * 1000);
  if (!rl.allowed) return null;

  const parsed = parseCursor(a.rawCursor);
  let session: FeedSessionRow | null = null;
  let offset = 0;
  let recovered = false;
  const memory = new Map<number, CandidateShort>();
  const creators = new Map<number, CreatorData>();
  const scoreOf = new Map<number, number>();

  if (parsed.kind === "session" && isCursorFresh(parsed.cursor.t)) {
    session = await getSession(parsed.cursor.c, parsed.cursor.s, userId);
    offset = parsed.cursor.o;
    if (!session || session.mode !== mode || session.surface !== surface) { session = null; offset = 0; recovered = true; }
  } else if (parsed.kind !== "none") {
    recovered = true;
  }

  const buildLog = (items: RankedShort[]) => ({
    top: items.slice(0, 20).map(s => ({ id: s.short.id, score: Math.round(s.score * 1000) / 1000, source: s.short.source, reason: s.reason })),
    r: Object.fromEntries(items.slice(0, MAX_ITEMS_PER_SESSION).filter(s => s.reason).map(s => [s.short.id, s.reason])),
  });
  const remember = (r: { scored: RankedShort[]; creatorMap: Map<number, CreatorData> }) => {
    r.scored.forEach(s => { memory.set(s.short.id, s.short); scoreOf.set(s.short.id, s.score); });
    r.creatorMap.forEach((v, k) => creators.set(k, v));
  };

  if (!session) {
    const recent = await getRecentSessionItemIds(userId, mode, surface);
    let first = await rank(true, recovered ? recent : new Set());
    if (recovered && first.scored.length === 0 && recent.size > 0) first = await rank(true, new Set());
    if (first.cold) return null; // nothing personalised: classic path serves the trending fallback
    let items = first.scored;
    if (!recovered && recent.size > 0) {
      const fresh = items.filter(s => !recent.has(s.short.id));
      if (fresh.length >= limit) items = [...fresh, ...items.filter(s => recent.has(s.short.id))];
    }
    remember(first);
    session = await createFirstSession({
      userId, mode, surface, algoVersion: a.algoVersion ?? "v1", configVersion: a.configVersion ?? "v1",
      variant: await variantForSession(userId, surface),
      itemIds: items.map(s => s.short.id),
      log: buildLog(items),
      requestKey: recovered ? null : a.requestKey,
    });
    offset = 0;
  }

  const eligible = await getEligibleShortIds(session.itemIds.slice(offset), userId);
  const slice = slicePage(session.itemIds, offset, limit, eligible);

  let nextCursor: string | null;
  let hasMore: boolean;
  const now = Math.floor(Date.now() / 1000);
  if (!slice.exhausted) {
    nextCursor = encodeSessionCursor({ c: session.chainId, s: session.seq, o: slice.nextOffset, t: now });
    hasMore = true;
  } else {
    let next: FeedSessionRow | null = null;
    if (session.seq < MAX_SNAPSHOTS_PER_CHAIN) {
      const exclude = await getChainItemIds(session.chainId, session.seq);
      const more = await rank(false, exclude);
      const fresh = more.scored.filter(s => !exclude.has(s.short.id));
      if (!more.cold && fresh.length > 0) {
        remember({ scored: fresh, creatorMap: more.creatorMap });
        next = await createContinuation(session, fresh.map(s => s.short.id), buildLog(fresh));
      }
    }
    hasMore = !!next;
    nextCursor = next ? encodeSessionCursor({ c: next.chainId, s: next.seq, o: 0, t: now }) : null;
  }

  const missing = slice.ids.filter(id => !memory.has(id));
  const loaded = await loadShortsByIds(missing);
  const pageShorts = slice.ids.map(id => memory.get(id) ?? loaded.get(id)).filter((x): x is CandidateShort => !!x);

  const needCreators = [...new Set(pageShorts.map(s => s.userId))].filter(id => !creators.has(id));
  if (needCreators.length > 0) (await loadCreatorData(needCreators)).forEach((v, k) => creators.set(k, v));
  const { liked, saved } = await getLikedSavedSets(userId, pageShorts.map(s => s.id));

  const reasons = ((session.log as any)?.r ?? {}) as Record<string, string>;
  const base = (session.seq - 1) * MAX_ITEMS_PER_SESSION;
  const shorts = pageShorts.map(short =>
    buildShortResponse(short, creators.get(short.userId) ?? null, reasons[String(short.id)] ?? "Suggested for you",
      scoreOf.get(short.id) ?? 0, base + session!.itemIds.indexOf(short.id) + 1,
      { liked: liked.has(short.id), saved: saved.has(short.id) })
  );

  return NextResponse.json({
    shorts, nextCursor, hasMore, total: session.itemIds.length,
    feedV2: true,
    ...(recovered ? { session: "recovered" } : {}),
  });
}

// ── Route handler ─────────────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const authUser = await getAuthUser(req).catch(() => null);
  const userId   = authUser?.id ?? null;

  const { searchParams } = req.nextUrl;
  const rawCursor  = searchParams.get("cursor");
  const limit      = Math.min(parseInt(searchParams.get("limit") ?? "20"), 50);
  const offset     = decodeCursor(rawCursor);
  const isFirstPage = offset === 0;

  // ── Phase 1: User context (all in parallel) ─────────────────────────────────
  const [blockedIds, mutedIds, followingIds, userTags, userCountryCode, creatorAffinity, recentlySeenIds] =
    await Promise.all([
      userId ? getBlockedIds(userId)       : Promise.resolve(new Set<number>()),
      userId ? getMutedIds(userId)         : Promise.resolve(new Set<number>()),
      userId ? getUserFollowingIds(userId) : Promise.resolve([] as number[]),
      userId ? getUserInterestTags(userId) : Promise.resolve([] as string[]),
      userId ? getUserCountryCode(userId)  : Promise.resolve(null as string | null),
      userId ? loadCreatorAffinity(userId) : Promise.resolve(new Map<number, number>()),
      userId ? getRecentlySeenIds(userId)  : Promise.resolve(new Set<number>()),
    ]);

  const followingIdSet = new Set(followingIds);

  // Ranking v2 for Shorts (plan 7.3): off by default; any failure uses v1.
  const useRankV2 = !!userId && await isRecFlagEnabled("ranking_v2_shorts").catch(() => false);
  const recCfg = useRankV2 ? await getRecConfig() : null;
  const rankVersions = useRankV2 && recCfg ? { algoVersion: "v2", configVersion: configVersionOf(recCfg) } : {};

  // The ranking pipeline, unchanged, as a function so the paged (v2) path can reuse it.
  const rank = async (isFirst: boolean, excludeIds: Set<number>) => {
    // ── Phase 2: Candidate pools (all in parallel) ─────────────────────────────
    const [followingPool, interestPool, collabPool, localPool] = await Promise.all([
      getFollowingShorts(followingIds, new Set()),
      getInterestShorts(userTags, followingIds, new Set()),
      userId
        ? getCollaborativeShorts(userId, new Set())
        : Promise.resolve([]),
      userCountryCode
        ? getLocalShorts(userCountryCode, followingIds, new Set())
        : Promise.resolve([]),
    ]);

    // ── Phase 3: Merge + pre-scoring filter ────────────────────────────────────
    const mergedAll = [...followingPool, ...interestPool, ...collabPool, ...localPool];
    // Ids to leave out (already served in this session chain). Empty for the classic path.
    const merged   = excludeIds.size > 0 ? mergedAll.filter(s => !excludeIds.has(s.id)) : mergedAll;
    const filtered = applyPreScoringShortFilters(merged, {
      userId,
      blockedIds,
      mutedIds,
      seenIds: new Set(), // Shorts are rewatchable — no hard exclusion of seen IDs
    });

    // ── Phase 4: Creator metadata ──────────────────────────────────────────────
    const uniqueCreatorIds = [...new Set(filtered.map(s => s.userId))];
    const creatorMap       = await loadCreatorData(uniqueCreatorIds);

    const creatorMeta = new Map(
      [...creatorMap.entries()].map(([id, c]) => [
        id,
        { verified: c.verified, isPremium: c.isPremium, role: c.role, followers: c.followers },
      ])
    );

    // ── Phase 5: Score, sort, diversity, interleave ────────────────────────────
    const ctx: ShortsUserContext = {
      userId,
      followingIds:           followingIdSet,
      userTags,
      creatorAffinity,
      totalShortInteractions: recentlySeenIds.size,
      userCountryCode,
      recentlySeenIds,
      creatorMeta,
    };

    const cold = filtered.length === 0; // no personalized candidates at all

    let scored = filtered.map(s => computeShortsScore(s, ctx));
    if (useRankV2 && recCfg && userId) {
      try {
        const ctx2 = await loadShortsContextV2({
          userId, shortIds: filtered.map(s => s.id), followingIds: followingIdSet, userTags, userCountryCode,
          recentlySeen: recentlySeenIds, authors: creatorMeta,
        });
        const base = bucketBaselines(ctx2.stats, ctx2.durationMs, recCfg.shorts);
        scored = filtered.map(s => { const r = computeShortScoreV2(s, ctx2, recCfg, base); return { short: s, score: r.score, reason: r.reason }; });
      } catch (err: any) {
        console.error("[shorts ranking v2] using v1:", err?.message); // scored stays as v1
      }
    }
    scored     = applyExplorationJitter(scored, isFirst);
    scored.sort((a, b) => b.score - a.score);
    scored = applyShortsDiversity(scored);
    scored = interleaveShortsBySource(scored);
    return { scored, creatorMap, cold };
  };

  if (userId && (await isRecFlagEnabled("feed_session_v2"))) {
    try {
      const v2 = await serveShortsV2({ userId, limit, rawCursor, requestKey: searchParams.get("rk"), rank, ...rankVersions });
      if (v2) return v2;
    } catch (err: any) {
      console.error("[shorts v2] falling back to classic path:", err?.message);
    }
  }

  const { scored: scoredRaw, creatorMap, cold } = await rank(isFirstPage, new Set());
  // Cold-start fallback — no personalized candidates at all
  if (cold) {
    return serveTrending(req, userId, limit, new Set([...blockedIds, ...mutedIds]));
  }
  let scored = scoredRaw;

  // ── Pagination ─────────────────────────────────────────────────────────────
  const total      = scored.length;
  const page       = scored.slice(offset, offset + limit);
  const hasMore    = offset + limit < total;
  const nextCursor = hasMore ? encodeCursor(offset + limit) : null;

  // Enrich page — creatorMap already populated from Phase 4
  const pageCreatorIds = [...new Set(page.map(s => s.short.userId))];
  const missing = pageCreatorIds.filter(id => !creatorMap.has(id));
  if (missing.length > 0) {
    const extra = await loadCreatorData(missing);
    extra.forEach((v, k) => creatorMap.set(k, v));
  }

  const { liked: likedSet, saved: savedSet } = await getLikedSavedSets(userId, page.map(({ short }) => short.id));

  const shorts = page.map(({ short, score, reason }, idx) =>
    buildShortResponse(short, creatorMap.get(short.userId) ?? null, reason, score, offset + idx + 1, {
      liked: likedSet.has(short.id),
      saved: savedSet.has(short.id),
    })
  );

  // Fire-and-forget impression recording
  const sessionId = req.cookies.get("session_id")?.value ?? null;
  recordImpressions(shorts.map((s: any) => s.id), userId, sessionId);

  return NextResponse.json({ shorts, nextCursor, hasMore, total });
}

// ── Trending fallback (cold start / unauthenticated) ──────────────────────────

async function serveTrending(_req: NextRequest, userId: number | null, limit: number, excludedAuthorIds: Set<number> = new Set()) {
  try {
    const excludeArr = Array.from(excludedAuthorIds);
    const rows = await prisma.$queryRaw<any[]>`
      SELECT s.id, s.title, s."thumbnailUrl", s."videoUrl",
             s.views, s.likes, s.shares, s.comments, s.tags,
             s."publishedAt", s."createdAt",
             u.id AS "u_id", u.name AS "u_name", u.handle AS "u_handle",
             u.avatar AS "u_avatar", u.verified AS "u_verified",
             u."isPremium" AS "u_isPremium", u."countryCode" AS "u_countryCode",
             u.followers AS "u_followers"
      FROM "Short" s
      JOIN "User" u ON u.id = s."userId"
        AND u.banned = false AND u."deactivatedAt" IS NULL
      WHERE s.status  = 'published'
        AND s.flagged = false
        AND COALESCE(s."publishedAt", s."createdAt") > NOW() - INTERVAL '7 days'
        AND NOT (s."userId" = ANY(${excludeArr}::int[]))
      ORDER BY (s.likes + s.shares * 2) DESC,
               COALESCE(s."publishedAt", s."createdAt") DESC
      LIMIT ${limit}
    `;
    const { liked: likedSet, saved: savedSet } = await getLikedSavedSets(userId, rows.map(r => r.id));
    const shorts = rows.map(r =>
      buildShortResponse(
        { ...r, userId: r.u_id },
        {
          id:          r.u_id,
          name:        r.u_name,
          handle:      r.u_handle,
          avatar:      r.u_avatar,
          verified:    r.u_verified ?? false,
          isPremium:   r.u_isPremium ?? false,
          role:        "USER",
          countryCode: r.u_countryCode,
          followers:   r.u_followers ?? "0",
        },
        "Trending",
        0,
        0,
        { liked: likedSet.has(r.id), saved: savedSet.has(r.id) },
      )
    );
    return NextResponse.json({ shorts, nextCursor: null, hasMore: false, total: shorts.length });
  } catch {
    return NextResponse.json({ shorts: [], nextCursor: null, hasMore: false, total: 0 });
  }
}

// ── Response shape ────────────────────────────────────────────────────────────
// Backward-compatible with the existing mapShort() on the frontend.

function buildShortResponse(
  short: any,
  creator: CreatorData | null,
  reason: string,
  score: number,
  rank = 0,
  status: { liked?: boolean; saved?: boolean } = {},
) {
  return {
    ...buildShortSummary(short, creator, status),
    // Extended fields (ignored by existing mapShort, available for future use)
    reason,
    score: Math.round(score * 10000) / 10000,
    rank,
    tags: short.tags ?? [],
  };
}