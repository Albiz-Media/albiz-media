// Home feed scorer v2 (plan 7.1), beside v1. Pure: everything it needs is passed in.
//   score = quality × affinity × relationship × freshness × geo × status × penalties
// Every multiplier is capped, so the product stays within a known range (v1 could compound
// to ~90x and swamp quality). Behind flag `ranking_v2_home`; v1 is untouched.
import type { CandidatePost } from "./candidates";
import type { RecConfig } from "@/lib/rec-config";
import { countryFactor } from "./geo";
import { topicsForTags, getTopic } from "./taxonomy";
import { interestScore, personalWeight, postFormat } from "@/lib/affinity";

export interface AffRow { shortScore: number; longScore: number; negScore: number; evidence: number }
export interface StatsRow { impressions: number; likes: number; comments: number; shares: number; saves: number }
export interface AuthorInfo { followers?: string | null; isPremium?: boolean | null; verified?: boolean | null; role?: string | null }

export interface ContextV2 {
  followingIds: Set<number>;
  userCountryCode?: string | null;
  localMode?: boolean;
  authorAff: Map<number, AffRow>;
  topicAff: Map<string, AffRow>;
  formatAff: Map<string, AffRow>;
  declaredTopics: Set<string>;          // canonical topic ids from the user's declared interests
  meaningfulEvents: number;             // sum of evidence, for the cold-start blend
  stats: Map<number, StatsRow>;
  authors: Map<number, AuthorInfo>;
  seenPostIds: Set<number>;
  notInterestedPostIds: Set<number>;
  now?: number;
}

export interface ScoredV2 { post: CandidatePost; score: number; reason: string; factors: Record<string, number> }

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
function parseStat(s: string): number {
  if (!s) return 0;
  const c = s.replace(/,/g, "").trim().toLowerCase();
  if (c.endsWith("m")) return Math.round(parseFloat(c) * 1_000_000);
  if (c.endsWith("k")) return Math.round(parseFloat(c) * 1_000);
  return parseInt(c) || 0;
}
const smooth = (actions: number, imps: number, prior: number, k: number) => (actions + k * prior) / (imps + k);

export function qualityFactor(post: CandidatePost, stats: StatsRow | undefined, c: RecConfig["quality"]): number {
  // Prefer ContentStats (distinct users); fall back to the post's own counters over views.
  const imps = stats ? stats.impressions : Math.max(post.viewsCount > 0 ? post.viewsCount : parseStat(post.views), 0);
  const likes = stats ? stats.likes : (post.likesCount > 0 ? post.likesCount : parseStat(post.likes));
  const comments = stats ? stats.comments : (post.commentsCount > 0 ? post.commentsCount : parseStat(post.comments));
  const shares = stats ? stats.shares : (post.sharesCount > 0 ? post.sharesCount : parseStat(post.shares));
  const saves = stats ? stats.saves : 0;
  const wsum = c.wLike + c.wComment + c.wShare + c.wSave || 1;
  const rate = (c.wLike * smooth(likes, imps, c.priorLike, c.k) + c.wComment * smooth(comments, imps, c.priorComment, c.k)
              + c.wShare * smooth(shares, imps, c.priorShare, c.k) + c.wSave * smooth(saves, imps, c.priorSave, c.k)) / wsum;
  const prior = (c.wLike * c.priorLike + c.wComment * c.priorComment + c.wShare * c.priorShare + c.wSave * c.priorSave) / wsum;
  return clamp(1 + ((rate - prior) / prior) * c.slope, c.min, c.max);
}

export function affinityFactor(post: CandidatePost, ctx: ContextV2, c: RecConfig["affinity"]): { value: number; topTopic: string | null; authorLiked: boolean } {
  const a = ctx.authorAff.get(post.userId);
  const authorTerm = a ? clamp(interestScore(a) / c.authorDiv, -c.authorCap, c.authorCap) : 0;
  const topics = topicsForTags(post.tags ?? [], 3);
  let topicTerm = 0, topTopic: string | null = null, topScore = 0;
  for (const t of topics) {
    const row = ctx.topicAff.get(t.topicId);
    const s = row ? interestScore(row) * t.weight : 0;
    topicTerm += s;
    if (s > topScore) { topScore = s; topTopic = t.topicId; }
    if (ctx.declaredTopics.has(t.topicId)) { topicTerm += c.declaredTopicBoost * c.topicDiv * t.weight; if (!topTopic && topScore <= 0) topTopic = t.topicId; }
  }
  topicTerm = clamp(topicTerm / c.topicDiv, -c.topicCap, c.topicCap);
  const f = ctx.formatAff.get(postFormat(post));
  const formatTerm = f ? clamp(interestScore(f) / c.formatDiv, -c.formatCap, c.formatCap) : 0;
  const raw = 1 + authorTerm + topicTerm + formatTerm;
  // New / warming users: blend toward neutral by how little we know (plan 6.5).
  const p = personalWeight(ctx.meaningfulEvents);
  const declaredOnly = ctx.declaredTopics.size > 0 && topics.some(t => ctx.declaredTopics.has(t.topicId));
  const blended = ctx.meaningfulEvents > 0 ? 1 + p * (raw - 1) : declaredOnly ? 1 + topicTerm : 1;
  return { value: clamp(blended, c.min, c.max), topTopic, authorLiked: authorTerm > 0.15 };
}

export function freshnessFactor(post: CandidatePost, now: number, c: RecConfig["freshness"]): number {
  const hours = Math.max((now - new Date(post.createdAt).getTime()) / 3_600_000, 0);
  const decay = Math.pow(0.5, hours / c.halfLifeHours);
  const boost = hours < c.boostHours ? 1 + (c.boostMax - 1) * (1 - hours / c.boostHours) : 1;
  return Math.max(c.floor, decay * boost);
}

export function statusFactor(author: AuthorInfo | undefined, c: RecConfig["status"]): number {
  if (!author) return 1;
  const followers = parseStat(author.followers ?? "0");
  let a = 1 + Math.min(c.followersMax, Math.log10(Math.max(followers, 1)) * c.followersScale);
  if (author.isPremium && c.premiumEnabled) a *= c.premium;
  if (author.verified) a *= c.verified;
  if (author.role === "AUTHOR") a *= c.authorRole;
  if (author.role === "CIRCLE") a *= c.circleRole;
  return Math.min(a, c.cap); // Q11: the combined status boost is capped
}

export function computeScoreV2(post: CandidatePost, ctx: ContextV2, cfg: RecConfig): ScoredV2 {
  const now = ctx.now ?? Date.now();
  const quality = qualityFactor(post, ctx.stats.get(post.id), cfg.quality);
  const aff = affinityFactor(post, ctx, cfg.affinity);
  const followed = ctx.followingIds.has(post.userId);
  const relationship = followed ? cfg.relationship.followed : 1;
  const freshness = freshnessFactor(post, now, cfg.freshness);
  const geo = clamp(countryFactor(post, ctx.userCountryCode, ctx.localMode ? 2 : 1), 1, ctx.localMode ? cfg.geo.localMax : cfg.geo.max);
  const status = statusFactor(ctx.authors.get(post.userId), cfg.status);
  const penalty = (ctx.notInterestedPostIds.has(post.id) ? cfg.penalties.notInterested : 1) * (ctx.seenPostIds.has(post.id) ? cfg.penalties.seen : 1);
  const score = quality * aff.value * relationship * freshness * geo * status * penalty;
  const factors = { quality, affinity: aff.value, relationship, freshness, geo, status, penalty };
  let reason = "Suggested for you";
  if (followed) reason = "From someone you follow";
  else if (aff.authorLiked) reason = "From a creator you often engage with";
  else if (aff.topTopic && getTopic(aff.topTopic)) reason = `Because you like ${getTopic(aff.topTopic)!.label}`;
  else if (geo > 1.2) reason = "Popular in your country";
  return { post, score, reason, factors };
}

/** Upper bound of the product of all multipliers (for tests and documentation). */
export function maxCompound(cfg: RecConfig): number {
  return cfg.quality.max * cfg.affinity.max * cfg.relationship.followed * cfg.freshness.boostMax * cfg.geo.localMax * cfg.status.cap;
}
