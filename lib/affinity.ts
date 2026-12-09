// Pure scoring functions for user intelligence (plan 6.2-6.5). No database access.
import { topicsForTags } from "@/app/lib/algorithm/taxonomy";

/** Signal weights (plan 6.2). Dwell, replay etc. are computed by the helpers below. */
export const WEIGHTS = {
  follow_from_content: 5, comment: 3, share: 3, save: 3, like: 1, video_complete: 1.5, replay: 1,
  profile_visit: 0.5, scroll_past: -0.1, fast_skip: -0.5, not_interested: -4, unfollow: -5, show_less: -8, report: -10,
} as const;

export const SHORT_HALF_LIFE_DAYS = 7;
export const LONG_HALF_LIFE_DAYS = 45;
export const LIMITS = { author: 100, topic: 60, format: 4, video_len: 3 } as const;
export const WEAK_EVENTS_PER_AUTHOR_PER_DAY = 20;

export type AffinityKind = keyof typeof LIMITS;
export interface AffEvent {
  weight: number;
  at: number; // ms
  author?: number | null;
  topics?: { topicId: string; weight: number }[];
  format?: string | null;
  videoLen?: string | null;
}
export interface AffinityRow { kind: AffinityKind; key: string; shortScore: number; longScore: number; negScore: number; evidence: number }

export const decay = (ageDays: number, halfLife: number) => Math.pow(0.5, Math.max(0, ageDays) / halfLife);

/** Dwell weight grows from 0.2 (2 s) to 1 (60 s+). */
export const dwellWeight = (seconds: number) => Math.min(1, Math.max(0.2, 0.2 + (Math.min(seconds, 60) / 60) * 0.8));

export function videoLenBucket(durationMs: number): string | null {
  if (!durationMs || durationMs <= 0) return null;
  return durationMs < 15_000 ? "lt15" : durationMs <= 60_000 ? "15to60" : "gt60";
}
export function postFormat(p: { type?: string | null; title?: string | null; image?: string | null }): string {
  if (p.type && /article/i.test(p.type)) return "article";
  if (p.title) return "article";
  return p.image ? "image" : "text";
}
export function topicsFromTags(tags: string[] | null | undefined) { return topicsForTags(tags ?? [], 3); }

/** Plan 6.3: recompute one user's rows from raw events. Events before `resetAt` are ignored. */
export function buildAffinity(events: AffEvent[], now: number, opts: { resetAt?: number | null; removed?: Set<string> } = {}): AffinityRow[] {
  const acc = new Map<string, AffinityRow>();
  const weakCount = new Map<string, number>(); // `${author}|${day}` -> n
  const bump = (kind: AffinityKind, key: string, w: number, ageDays: number) => {
    if (opts.removed?.has(`${kind}:${key}`)) return;
    const id = `${kind}|${key}`;
    const r = acc.get(id) ?? { kind, key, shortScore: 0, longScore: 0, negScore: 0, evidence: 0 };
    if (w > 0) { r.shortScore += w * decay(ageDays, SHORT_HALF_LIFE_DAYS); r.longScore += w * decay(ageDays, LONG_HALF_LIFE_DAYS); }
    else if (w < 0) r.negScore += -w * decay(ageDays, LONG_HALF_LIFE_DAYS);
    r.evidence += 1;
    acc.set(id, r);
  };
  for (const e of events) {
    if (opts.resetAt && e.at < opts.resetAt) continue;
    if (e.at > now + 60_000) continue;
    const ageDays = (now - e.at) / 86_400_000;
    // Only the first N weak events per author per day count (limits gaming).
    if (Math.abs(e.weight) < 1 && e.author != null) {
      const k = `${e.author}|${Math.floor(e.at / 86_400_000)}`;
      const n = (weakCount.get(k) ?? 0) + 1;
      weakCount.set(k, n);
      if (n > WEAK_EVENTS_PER_AUTHOR_PER_DAY) continue;
    }
    if (e.author != null) bump("author", String(e.author), e.weight, ageDays);
    for (const t of e.topics ?? []) bump("topic", t.topicId, e.weight * t.weight, ageDays);
    if (e.format) bump("format", e.format, e.weight, ageDays);
    if (e.videoLen) bump("video_len", e.videoLen, e.weight, ageDays);
  }
  // Bounds: keep the strongest rows per kind (R-18).
  const out: AffinityRow[] = [];
  for (const kind of Object.keys(LIMITS) as AffinityKind[]) {
    const rows = [...acc.values()].filter(r => r.kind === kind)
      .sort((a, b) => (b.shortScore + b.longScore + b.negScore) - (a.shortScore + a.longScore + a.negScore))
      .slice(0, LIMITS[kind]);
    out.push(...rows);
  }
  return out;
}

/** Plan 6.4: 0.6·short + 0.4·long − negative, with explicit overrides always winning. */
export function interestScore(r: Pick<AffinityRow, "shortScore" | "longScore" | "negScore">, override?: "less" | null): number {
  if (override === "less") return -1;
  // A single weak negative never suppresses: negatives only count once there is real evidence.
  const neg = Math.min(r.negScore, 8);
  return 0.6 * r.shortScore + 0.4 * r.longScore - neg;
}

/** Plan 6.5: how much of the ranking to personalise, by number of meaningful events. */
export const personalWeight = (meaningfulEvents: number, k = 20) => meaningfulEvents <= 0 ? 0 : meaningfulEvents / (meaningfulEvents + k);
export const stageFor = (n: number): "new" | "warming" | "established" => (n <= 0 ? "new" : n < 20 ? "warming" : "established");

/** Smoothed rate (actions + k·prior) / (impressions + k) (plan 6.2, R-17). */
export const smoothedRate = (actions: number, impressions: number, prior: number, k = 20) => (actions + k * prior) / (impressions + k);

/** Q10 default: no behavioural profiling of users who may be minors (birth year known and under 18). */
export function mayProfile(birthYear: number | null | undefined, now = new Date()): boolean {
  if (!birthYear) return true;
  return now.getUTCFullYear() - birthYear >= 18;
}
