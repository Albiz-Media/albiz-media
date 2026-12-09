import { describe, it, expect } from "vitest";
import { computeScoreV2, statusFactor, qualityFactor, freshnessFactor, maxCompound, ContextV2 } from "./scorerV2";
import { DEFAULT_REC_CONFIG as C, applyOverride, configVersionOf } from "@/lib/rec-config";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const post = (o: any = {}): any => ({
  id: 1, userId: 10, type: "post", content: "x", title: null, description: null, date: "", time: null, image: null, tags: [],
  views: "0", likes: "0", comments: "0", shares: "0", likesCount: 0, commentsCount: 0, sharesCount: 0, viewsCount: 0,
  createdAt: new Date(NOW - 3600_000 * 24), source: "out-of-network", countryCode: null, contentScope: null, ...o,
});
const ctx = (o: Partial<ContextV2> = {}): ContextV2 => ({
  followingIds: new Set(), userCountryCode: null, authorAff: new Map(), topicAff: new Map(), formatAff: new Map(),
  declaredTopics: new Set(), meaningfulEvents: 0, stats: new Map(), authors: new Map(), seenPostIds: new Set(),
  notInterestedPostIds: new Set(), now: NOW, ...o,
});
const aff = (s: number, l = s, n = 0) => ({ shortScore: s, longScore: l, negScore: n, evidence: 10 });
const S = (p: any, c: ContextV2) => computeScoreV2(p, c, C).score;

describe("scorer v2 direction tests", () => {
  it("followed author ranks above identical non-followed", () => {
    expect(S(post(), ctx({ followingIds: new Set([10]) }))).toBeGreaterThan(S(post(), ctx()));
  });
  it("positive author/topic affinity raises, negative lowers", () => {
    const base = S(post({ tags: ["football"] }), ctx({ meaningfulEvents: 50 }));
    const up = S(post({ tags: ["football"] }), ctx({ meaningfulEvents: 50, authorAff: new Map([[10, aff(8)]]), topicAff: new Map([["sports", aff(8)]]) }));
    const down = S(post({ tags: ["football"] }), ctx({ meaningfulEvents: 50, authorAff: new Map([[10, aff(0, 0, 8)]]) }));
    expect(up).toBeGreaterThan(base); expect(down).toBeLessThan(base);
  });
  it("cold start: no history means affinity is neutral; declared topic gives a small boost", () => {
    const neutral = computeScoreV2(post({ tags: ["football"] }), ctx(), C).factors.affinity;
    expect(neutral).toBe(1);
    const declared = computeScoreV2(post({ tags: ["football"] }), ctx({ declaredTopics: new Set(["sports"]) }), C).factors.affinity;
    expect(declared).toBeGreaterThan(1);
  });
  it("quality: higher smoothed engagement raises, tiny samples barely move", () => {
    const stats = (i: number, l: number) => ({ impressions: i, likes: l, comments: 0, shares: 0, saves: 0 });
    expect(qualityFactor(post(), stats(1000, 300), C.quality)).toBeGreaterThan(qualityFactor(post(), stats(1000, 10), C.quality));
    expect(Math.abs(qualityFactor(post(), stats(2, 2), C.quality) - 1)).toBeLessThan(0.3);
  });
  it("freshness decays and boosts very new posts", () => {
    expect(freshnessFactor(post({ createdAt: new Date(NOW - 3600_000) }), NOW, C.freshness)).toBeGreaterThan(freshnessFactor(post({ createdAt: new Date(NOW - 7 * 86400_000) }), NOW, C.freshness));
  });
  it("seen and not-interested penalties", () => {
    expect(S(post(), ctx({ seenPostIds: new Set([1]) }))).toBeLessThan(S(post(), ctx()));
    expect(S(post(), ctx({ notInterestedPostIds: new Set([1]) }))).toBeLessThan(S(post(), ctx({ seenPostIds: new Set([1]) })));
  });
});

describe("status cap and premium switch (Q11)", () => {
  const big = { followers: "1M", isPremium: true, verified: true, role: "AUTHOR" };
  it("product is capped at 1.3", () => { expect(statusFactor(big, C.status)).toBeLessThanOrEqual(1.3 + 1e-9); });
  it("premium alone has its own switch", () => {
    const on = statusFactor({ isPremium: true }, C.status);
    const off = statusFactor({ isPremium: true }, { ...C.status, premiumEnabled: 0 });
    expect(on).toBeGreaterThan(off);
    expect(off).toBe(1 + 0 );
  });
});

describe("bounds and config", () => {
  it("total multiplier range is far below v1's ~90x", () => { expect(maxCompound(C)).toBeLessThan(40); });
  it("override accepts valid, rejects out-of-range and unknown", () => {
    const rejected: string[] = [];
    const c = applyOverride({ status: { cap: 1.2, premium: 99 }, nope: { x: 1 }, geo: { max: "a" } }, m => rejected.push(m));
    expect(c.status.cap).toBe(1.2);
    expect(c.status.premium).toBe(C.status.premium);
    expect(rejected.length).toBe(3);
  });
  it("config version changes with config and is stable otherwise", () => {
    expect(configVersionOf(C)).toBe(configVersionOf(applyOverride({})));
    expect(configVersionOf(C)).not.toBe(configVersionOf(applyOverride({ status: { cap: 1.2 } })));
  });
});
