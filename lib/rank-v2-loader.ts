// Loads what the v2 home scorer needs for one viewer and one batch of candidate posts
// (plan 7.1): inferred profile rows, per-item stats, not-interested marks. Read-only.
import { prisma } from "@/lib/prisma";
import type { ContextV2, AffRow, StatsRow } from "@/app/lib/algorithm/scorerV2";
import { topicForTag } from "@/app/lib/algorithm/taxonomy";

export async function loadContextV2(a: {
  userId: number; postIds: number[]; followingIds: Set<number>; userTags: string[];
  userCountryCode?: string | null; localMode?: boolean; seenPostIds: Set<number>; authors: Map<number, any>;
}): Promise<ContextV2> {
  const [aff, stats, ni] = await Promise.all([
    prisma.$queryRaw<{ kind: string; key: string; shortScore: number; longScore: number; negScore: number; evidence: number }[]>`
      SELECT kind, key, "shortScore", "longScore", "negScore", evidence FROM "UserAffinity" WHERE "userId" = ${a.userId}`.catch(() => []),
    a.postIds.length ? prisma.$queryRaw<(StatsRow & { contentId: number })[]>`
      SELECT "contentId", impressions, likes, comments, shares, saves FROM "ContentStats"
      WHERE "contentType" = 'post' AND "contentId" = ANY(${a.postIds}::int[])`.catch(() => []) : Promise.resolve([]),
    a.postIds.length ? prisma.$queryRaw<{ postId: number }[]>`
      SELECT DISTINCT "postId" FROM "PostEngagement" WHERE "userId" = ${a.userId} AND action = 'not_interested' AND "postId" = ANY(${a.postIds}::int[])`.catch(() => []) : Promise.resolve([]),
  ]);
  const authorAff = new Map<number, AffRow>(), topicAff = new Map<string, AffRow>(), formatAff = new Map<string, AffRow>();
  let meaningful = 0;
  for (const r of aff) {
    const row = { shortScore: r.shortScore, longScore: r.longScore, negScore: r.negScore, evidence: r.evidence };
    if (r.kind === "author") authorAff.set(Number(r.key), row);
    else if (r.kind === "topic") topicAff.set(r.key, row);
    else if (r.kind === "format") { formatAff.set(r.key, row); meaningful += r.evidence; }
  }
  const declared = new Set<string>();
  for (const t of a.userTags) { const id = topicForTag(t); if (id) declared.add(id); }
  return {
    followingIds: a.followingIds, userCountryCode: a.userCountryCode, localMode: a.localMode,
    authorAff, topicAff, formatAff, declaredTopics: declared, meaningfulEvents: meaningful,
    stats: new Map(stats.map(s => [s.contentId, s])), authors: a.authors,
    seenPostIds: a.seenPostIds, notInterestedPostIds: new Set(ni.map(r => r.postId)),
  };
}

import type { ShortsContextV2, ShortStats } from "@/app/lib/algorithm/shorts/scorerV2";

export async function loadShortsContextV2(a: {
  userId: number; shortIds: number[]; followingIds: Set<number>; userTags: string[];
  userCountryCode?: string | null; recentlySeen: Set<number>; authors: Map<number, any>;
}): Promise<ShortsContextV2> {
  const ids = a.shortIds;
  const [aff, stats, dur, fin, ni] = await Promise.all([
    prisma.$queryRaw<{ kind: string; key: string; shortScore: number; longScore: number; negScore: number; evidence: number }[]>`
      SELECT kind, key, "shortScore", "longScore", "negScore", evidence FROM "UserAffinity" WHERE "userId" = ${a.userId}`.catch(() => []),
    ids.length ? prisma.$queryRaw<(ShortStats & { contentId: number })[]>`
      SELECT "contentId", impressions, likes, comments, shares, saves, completions, skips, "watchPctSum", "watchCount" FROM "ContentStats"
      WHERE "contentType" = 'short' AND "contentId" = ANY(${ids}::int[])`.catch(() => []) : Promise.resolve([]),
    ids.length ? prisma.$queryRaw<{ shortId: number; d: number }[]>`
      SELECT "shortId", max("durationMs")::int AS d FROM "ShortWatchEvent" WHERE "shortId" = ANY(${ids}::int[]) AND "durationMs" > 0 GROUP BY 1`.catch(() => []) : Promise.resolve([]),
    ids.length ? prisma.$queryRaw<{ shortId: number }[]>`
      SELECT DISTINCT "shortId" FROM "ShortWatchEvent" WHERE "userId" = ${a.userId} AND "createdAt" > NOW() - INTERVAL '7 days'
        AND "shortId" = ANY(${ids}::int[]) AND (action IN ('complete','skip') OR completed OR "fastSkip")`.catch(() => []) : Promise.resolve([]),
    ids.length ? prisma.$queryRaw<{ shortId: number }[]>`
      SELECT DISTINCT "shortId" FROM "ShortWatchEvent" WHERE "userId" = ${a.userId} AND action = 'not_interested' AND "shortId" = ANY(${ids}::int[])`.catch(() => []) : Promise.resolve([]),
  ]);
  const authorAff = new Map<number, AffRow>(), topicAff = new Map<string, AffRow>(), formatAff = new Map<string, AffRow>(), videoLenAff = new Map<string, AffRow>();
  let meaningful = 0;
  for (const r of aff) {
    const row = { shortScore: r.shortScore, longScore: r.longScore, negScore: r.negScore, evidence: r.evidence };
    if (r.kind === "author") authorAff.set(Number(r.key), row);
    else if (r.kind === "topic") topicAff.set(r.key, row);
    else if (r.kind === "format") { formatAff.set(r.key, row); meaningful += r.evidence; }
    else if (r.kind === "video_len") videoLenAff.set(r.key, row);
  }
  const declared = new Set<string>();
  for (const t of a.userTags) { const id = topicForTag(t); if (id) declared.add(id); }
  return {
    followingIds: a.followingIds, userCountryCode: a.userCountryCode, authorAff, topicAff, formatAff, videoLenAff,
    declaredTopics: declared, meaningfulEvents: meaningful, stats: new Map(stats.map(s => [s.contentId, s])),
    durationMs: new Map(dur.map(d => [d.shortId, d.d])), authors: a.authors, recentlySeen: a.recentlySeen,
    recentlyFinished: new Set(fin.map(r => r.shortId)), notInterested: new Set(ni.map(r => r.shortId)),
  };
}
