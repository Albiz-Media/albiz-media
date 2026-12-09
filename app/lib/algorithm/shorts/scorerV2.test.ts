import { describe, it, expect } from "vitest";
import { computeShortScoreV2, bucketBaselines, type ShortsContextV2, type ShortStats } from "./scorerV2";
import { DEFAULT_REC_CONFIG as cfg } from "@/lib/rec-config";

const now = Date.now();
const mk = (id: number, over: any = {}) => ({ id, userId: 100 + id, title: "t", tags: [], countryCode: null, contentScope: "global", views: 0, likes: 0, shares: 0, comments: 0,
  publishedAt: new Date(now - 3600_000 * 30), createdAt: new Date(now - 3600_000 * 30), source: "x", creatorIsNew: false, ...over }) as any;
const st = (o: Partial<ShortStats> = {}): ShortStats => ({ impressions: 200, likes: 8, comments: 2, shares: 2, saves: 2, completions: 60, skips: 50, watchPctSum: 80, watchCount: 200, ...o });
const ctx = (o: Partial<ShortsContextV2> = {}): ShortsContextV2 => ({ followingIds: new Set(), authorAff: new Map(), topicAff: new Map(), formatAff: new Map(), videoLenAff: new Map(),
  declaredTopics: new Set(), meaningfulEvents: 0, stats: new Map(), durationMs: new Map(), authors: new Map(), recentlySeen: new Set(), recentlyFinished: new Set(), notInterested: new Set(), now, ...o });
const score = (s: any, c: ShortsContextV2) => computeShortScoreV2(s, c, cfg, bucketBaselines(c.stats, c.durationMs, cfg.shorts)).score;

describe("shorts v2", () => {
  it("followed beats unfollowed", () => { expect(score(mk(1), ctx({ followingIds: new Set([101]) }))).toBeGreaterThan(score(mk(1), ctx())); });
  it("high completion beats low completion", () => {
    const c = ctx({ stats: new Map([[1, st({ completions: 150, watchPctSum: 160 })], [2, st({ completions: 10, watchPctSum: 40, skips: 140 })]]) });
    expect(score(mk(1), c)).toBeGreaterThan(score(mk(2), c));
  });
  it("recently finished / not interested are pushed down", () => {
    const base = score(mk(1), ctx());
    expect(score(mk(1), ctx({ recentlyFinished: new Set([1]) }))).toBeLessThan(base * 0.2);
    expect(score(mk(1), ctx({ notInterested: new Set([1]) }))).toBeLessThan(base * 0.1);
  });
  it("fresher beats older", () => { expect(score(mk(1, { publishedAt: new Date(now - 3600_000) }), ctx())).toBeGreaterThan(score(mk(1), ctx())); });
  it("is finite with no stats", () => { expect(Number.isFinite(score(mk(1), ctx()))).toBe(true); });
});
