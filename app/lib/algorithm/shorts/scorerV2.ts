// Shorts scorer v2 (plan 7.3), beside v1. Pure. Behind flag `ranking_v2_shorts`.
//   score = quality × affinity × relationship × freshness × geo × status × penalties × explore
// quality uses completion rate and watch % NORMALIZED BY DURATION BUCKET (a 6 s clip is not
// automatically better than a 90 s one), minus fast-skip rate, plus smoothed likes/shares/saves.
import type { CandidateShort } from "./candidates";
import type { RecConfig } from "@/lib/rec-config";
import { countryFactor } from "../geo";
import { topicsForTags, getTopic } from "../taxonomy";
import { interestScore, personalWeight, videoLenBucket } from "@/lib/affinity";
import { statusFactor, type AffRow, type AuthorInfo } from "../scorerV2";

export interface ShortStats { impressions: number; likes: number; comments: number; shares: number; saves: number; completions: number; skips: number; watchPctSum: number; watchCount: number }
export interface ShortsContextV2 {
  followingIds: Set<number>;
  userCountryCode?: string | null;
  authorAff: Map<number, AffRow>;
  topicAff: Map<string, AffRow>;
  formatAff: Map<string, AffRow>;
  videoLenAff: Map<string, AffRow>;
  declaredTopics: Set<string>;
  meaningfulEvents: number;
  stats: Map<number, ShortStats>;
  durationMs: Map<number, number>;           // max observed duration per short
  authors: Map<number, AuthorInfo>;
  recentlySeen: Set<number>;                 // last 24 h
  recentlyFinished: Set<number>;             // completed or fast-skipped in the last 7 days
  notInterested: Set<number>;
  now?: number;
}
export interface ScoredShortV2 { short: CandidateShort; score: number; reason: string; factors: Record<string, number> }

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const smooth = (a: number, n: number, prior: number, k: number) => (a + k * prior) / (n + k);

/** Mean completion / watch% / skip per duration bucket across the candidate set (weighted by plays). */
export function bucketBaselines(stats: Map<number, ShortStats>, durationMs: Map<number, number>, c: RecConfig["shorts"]) {
  const acc = new Map<string, { n: number; done: number; pct: number; skip: number }>();
  for (const [id, s] of stats) {
    if (s.watchCount <= 0) continue;
    const b = videoLenBucket(durationMs.get(id) ?? 0) ?? "unknown";
    const a = acc.get(b) ?? { n: 0, done: 0, pct: 0, skip: 0 };
    a.n += s.watchCount; a.done += s.completions; a.pct += s.watchPctSum; a.skip += s.skips;
    acc.set(b, a);
  }
  const out = new Map<string, { completion: number; watchPct: number; skip: number }>();
  for (const [b, a] of acc) out.set(b, { completion: smooth(a.done, a.n, c.priorCompletion, c.k), watchPct: smooth(a.pct, a.n, c.priorWatchPct, c.k), skip: smooth(a.skip, a.n, c.priorSkip, c.k) });
  return out;
}

export function shortQuality(s: CandidateShort, st: ShortStats | undefined, bucket: string, base: Map<string, { completion: number; watchPct: number; skip: number }>, c: RecConfig["shorts"]): number {
  if (!st) return 1;
  const b = base.get(bucket) ?? { completion: c.priorCompletion, watchPct: c.priorWatchPct, skip: c.priorSkip };
  const comp = smooth(st.completions, st.watchCount, c.priorCompletion, c.k) / b.completion;
  const pct = smooth(st.watchPctSum, st.watchCount, c.priorWatchPct, c.k) / b.watchPct;
  const skip = smooth(st.skips, st.watchCount, c.priorSkip, c.k) / b.skip;
  const imps = Math.max(st.impressions, 0);
  const prior = c.priorLike + 3 * c.priorShare + 3 * c.priorSave + 2 * c.priorComment;
  const rate = smooth(st.likes, imps, c.priorLike, c.k) + 3 * smooth(st.shares, imps, c.priorShare, c.k) + 3 * smooth(st.saves, imps, c.priorSave, c.k) + 2 * smooth(st.comments, imps, c.priorComment, c.k);
  const engage = rate / prior;
  return clamp(1 + c.wCompletion * (comp - 1) + c.wWatchPct * (pct - 1) - c.wSkip * (skip - 1) + c.wEngage * (engage - 1), c.min, c.max);
}

function affinity(s: CandidateShort, bucket: string, ctx: ShortsContextV2, c: RecConfig["affinity"]) {
  const a = ctx.authorAff.get(s.userId);
  const authorTerm = a ? clamp(interestScore(a) / c.authorDiv, -c.authorCap, c.authorCap) : 0;
  const topics = topicsForTags(s.tags ?? [], 3);
  let topicTerm = 0, topTopic: string | null = null, top = 0;
  for (const t of topics) {
    const row = ctx.topicAff.get(t.topicId);
    const sc = row ? interestScore(row) * t.weight : 0;
    topicTerm += sc;
    if (sc > top) { top = sc; topTopic = t.topicId; }
    if (ctx.declaredTopics.has(t.topicId)) topicTerm += c.declaredTopicBoost * c.topicDiv * t.weight;
  }
  topicTerm = clamp(topicTerm / c.topicDiv, -c.topicCap, c.topicCap);
  const fmt = ctx.formatAff.get("short");
  const len = ctx.videoLenAff.get(bucket);
  const fTerm = (fmt ? clamp(interestScore(fmt) / c.formatDiv, -c.formatCap, c.formatCap) : 0) + (len ? clamp(interestScore(len) / c.formatDiv, -c.formatCap, c.formatCap) : 0);
  const raw = 1 + authorTerm + topicTerm + fTerm;
  const p = personalWeight(ctx.meaningfulEvents);
  const declared = topics.some(t => ctx.declaredTopics.has(t.topicId));
  const blended = ctx.meaningfulEvents > 0 ? 1 + p * (raw - 1) : declared ? 1 + topicTerm : 1;
  return { value: clamp(blended, c.min, c.max), topTopic, authorLiked: authorTerm > 0.15 };
}

export function computeShortScoreV2(s: CandidateShort, ctx: ShortsContextV2, cfg: RecConfig, base: ReturnType<typeof bucketBaselines>): ScoredShortV2 {
  const c = cfg.shorts, now = ctx.now ?? Date.now();
  const bucket = videoLenBucket(ctx.durationMs.get(s.id) ?? 0) ?? "unknown";
  const st = ctx.stats.get(s.id);
  const quality = shortQuality(s, st, bucket, base, c);
  const aff = affinity(s, bucket, ctx, cfg.affinity);
  const followed = ctx.followingIds.has(s.userId);
  const relationship = followed ? c.followed : 1;
  const hours = Math.max((now - new Date(s.publishedAt ?? s.createdAt).getTime()) / 3_600_000, 0);
  const freshness = Math.max(cfg.freshness.floor, Math.pow(0.5, hours / c.halfLifeHours) * (hours < c.boostHours ? 1 + (c.boostMax - 1) * (1 - hours / c.boostHours) : 1));
  const geo = clamp(countryFactor(s, ctx.userCountryCode, 1), 1, cfg.geo.max);
  const status = statusFactor(ctx.authors.get(s.userId), cfg.status);
  const penalty = (ctx.notInterested.has(s.id) ? cfg.penalties.notInterested : 1)
    * (ctx.recentlyFinished.has(s.id) ? c.recentlyFinished : ctx.recentlySeen.has(s.id) ? c.seen : 1);
  const explore = s.creatorIsNew && (st?.impressions ?? 0) < c.exploreBelowImpressions ? c.newCreatorBoost : 1;
  const score = quality * aff.value * relationship * freshness * geo * status * penalty * explore;
  let reason = "Suggested for you";
  if (followed) reason = "From someone you follow";
  else if (aff.authorLiked) reason = "From a creator you often watch";
  else if (aff.topTopic && getTopic(aff.topTopic)) reason = `Because you like ${getTopic(aff.topTopic)!.label}`;
  return { short: s, score, reason, factors: { quality, affinity: aff.value, relationship, freshness, geo, status, penalty, explore } };
}
