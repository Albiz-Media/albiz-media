import { describe, it, expect } from "vitest";
import { computeXScore } from "./scorer";
import { computeScore } from "./computeScore";
import { makePost, makeCtx, hoursAgo } from "./testUtils";

// Direction/invariant tests only; exact numbers are intentionally not pinned
// because weights will move into RecConfig (plan 7.0) with v1 frozen.
describe("computeXScore (characterization)", () => {
  it("returns a finite positive score and a reason", () => {
    const r = computeXScore(makePost(), makeCtx(), "for-you");
    expect(Number.isFinite(r.score)).toBe(true);
    expect(r.score).toBeGreaterThan(0);
    expect(typeof r.reason).toBe("string");
  });
  it("newer beats older, all else equal", () => {
    const n = computeXScore(makePost({ createdAt: hoursAgo(1) }), makeCtx(), "for-you").score;
    const o = computeXScore(makePost({ createdAt: hoursAgo(200) }), makeCtx(), "for-you").score;
    expect(n).toBeGreaterThan(o);
  });
  it("more likes beat fewer", () => {
    const hi = computeXScore(makePost({ likesCount: 500 }), makeCtx(), "for-you").score;
    const lo = computeXScore(makePost({ likesCount: 0 }), makeCtx(), "for-you").score;
    expect(hi).toBeGreaterThan(lo);
  });
  it("already-seen posts are penalised, not removed (0.3x)", () => {
    const p = makePost({ id: 4242 });
    const fresh = computeXScore(p, makeCtx({ seenPostIds: new Set() }), "for-you").score;
    const seen = computeXScore(p, makeCtx({ seenPostIds: new Set([4242]) }), "for-you").score;
    expect(seen / fresh).toBeCloseTo(0.3, 5);
  });
  it("same-country posts outscore foreign ones", () => {
    const home = computeXScore(makePost({ countryCode: "IN" }), makeCtx({ userCountryCode: "IN" }), "for-you").score;
    const away = computeXScore(makePost({ countryCode: "US" }), makeCtx({ userCountryCode: "IN" }), "for-you").score;
    expect(home).toBeGreaterThan(away);
  });
  it("followed authors outscore strangers in for-you", () => {
    const p = makePost({ userId: 7 });
    const f = computeXScore(p, makeCtx({ followingIds: new Set([7]) }), "for-you").score;
    const s = computeXScore(p, makeCtx(), "for-you").score;
    expect(f).toBeGreaterThan(s);
  });
});

describe("computeScore (characterization)", () => {
  it("trending ignores personalization (followed author gets no relationship lift)", () => {
    const p = makePost({ userId: 7 });
    const withFollow = computeScore(p, { userContext: makeCtx({ followingIds: new Set([7]) }) }, "trending").score;
    const without = computeScore(p, { userContext: makeCtx() }, "trending").score;
    expect(withFollow).toBeCloseTo(without, 6);
  });
  it("unknown mode falls back to for-you", () => {
    const p = makePost({ createdAt: hoursAgo(2) });
    const ctx = { userContext: makeCtx({ userCountryCode: "IN" }) };
    expect(computeScore(p, ctx, "does-not-exist" as any).score).toBeCloseTo(computeScore(p, ctx, "for-you").score, 6); // clock moves between calls
  });
  it("following mode lifts authors with strong history", () => {
    const p = makePost({ userId: 7, createdAt: hoursAgo(2) });
    const authorHistory = new Map([[7, { like: 1000 }]]);
    const base = computeScore(p, { userContext: makeCtx() }, "following").score;
    const boosted = computeScore(p, { userContext: makeCtx({ authorHistory }) }, "following").score;
    expect(boosted).toBeGreaterThan(base);
  });
});
