import { describe, it, expect } from "vitest";
import { buildAffinity, decay, dwellWeight, interestScore, personalWeight, stageFor, smoothedRate, mayProfile, videoLenBucket, postFormat, WEIGHTS, WEAK_EVENTS_PER_AUTHOR_PER_DAY } from "./affinity";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const DAY = 86_400_000;
const ev = (o: any) => ({ weight: 1, at: NOW, ...o });

describe("affinity math", () => {
  it("decays by half-life", () => {
    expect(decay(7, 7)).toBeCloseTo(0.5, 5);
    expect(decay(0, 7)).toBe(1);
  });
  it("short score fades faster than long score", () => {
    const rows = buildAffinity([ev({ weight: 3, at: NOW - 14 * DAY, author: 1 })], NOW);
    const r = rows.find(x => x.kind === "author")!;
    expect(r.shortScore).toBeCloseTo(3 * 0.25, 3);
    expect(r.longScore).toBeGreaterThan(r.shortScore);
  });
  it("is idempotent (recompute from raw gives the same rows)", () => {
    const events = [ev({ author: 1, weight: 3, topics: [{ topicId: "tech", weight: 1 }] }), ev({ author: 2, weight: -4 })];
    expect(buildAffinity(events, NOW)).toEqual(buildAffinity(events, NOW));
  });
  it("keeps negatives separate from positives", () => {
    const rows = buildAffinity([ev({ author: 1, weight: 3 }), ev({ author: 1, weight: WEIGHTS.not_interested })], NOW);
    const r = rows.find(x => x.kind === "author")!;
    expect(r.shortScore).toBeGreaterThan(0);
    expect(r.negScore).toBeGreaterThan(0);
  });
  it("ignores events before resetAt and caps weak events per author per day", () => {
    const old = ev({ author: 1, weight: 3, at: NOW - 2 * DAY });
    expect(buildAffinity([old], NOW, { resetAt: NOW - DAY })).toEqual([]);
    const weak = Array.from({ length: 50 }, () => ev({ author: 9, weight: 0.5 }));
    const r = buildAffinity(weak, NOW).find(x => x.kind === "author")!;
    expect(r.evidence).toBe(WEAK_EVENTS_PER_AUTHOR_PER_DAY);
  });
  it("skips removed rows and respects bounds", () => {
    const events = Array.from({ length: 150 }, (_, i) => ev({ author: i + 1, weight: 1 }));
    expect(buildAffinity(events, NOW).filter(r => r.kind === "author")).toHaveLength(100);
    expect(buildAffinity([ev({ author: 5 })], NOW, { removed: new Set(["author:5"]) })).toEqual([]);
  });
  it("blend: explicit override wins; single weak negative does not suppress", () => {
    expect(interestScore({ shortScore: 5, longScore: 5, negScore: 0 }, "less")).toBe(-1);
    expect(interestScore({ shortScore: 5, longScore: 5, negScore: 0.1 })).toBeGreaterThan(4);
  });
  it("cold start mix and stages", () => {
    expect(personalWeight(0)).toBe(0);
    expect(personalWeight(20)).toBeCloseTo(0.5, 5);
    expect(stageFor(0)).toBe("new"); expect(stageFor(5)).toBe("warming"); expect(stageFor(20)).toBe("established");
  });
  it("helpers", () => {
    expect(dwellWeight(2)).toBeCloseTo(0.23, 1); expect(dwellWeight(600)).toBe(1);
    expect(videoLenBucket(10000)).toBe("lt15"); expect(videoLenBucket(30000)).toBe("15to60"); expect(videoLenBucket(90000)).toBe("gt60"); expect(videoLenBucket(0)).toBeNull();
    expect(postFormat({ image: "x" })).toBe("image"); expect(postFormat({ title: "t" })).toBe("article"); expect(postFormat({})).toBe("text");
    expect(smoothedRate(0, 0, 0.1)).toBeCloseTo(0.1, 5);
    expect(mayProfile(null)).toBe(true); expect(mayProfile(2015, new Date("2026-01-01"))).toBe(false); expect(mayProfile(1990)).toBe(true);
  });
});
