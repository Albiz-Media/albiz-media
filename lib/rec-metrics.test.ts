import { describe, it, expect } from "vitest";
import { gini, topShare } from "./rec-metrics";
import { bucketFor, assignVariant } from "./rec-experiments";

describe("metric math", () => {
  it("gini of equal values is 0, of one-holder approaches 1", () => {
    expect(gini([5, 5, 5, 5])).toBeCloseTo(0, 5);
    expect(gini([0, 0, 0, 100])).toBeCloseTo(0.75, 5);
    expect(gini([])).toBe(0);
  });
  it("top share picks the largest fraction", () => {
    const r = topShare([50, 10, 10, 10, 10, 10, 10, 10, 10, 10], 0.1);
    expect(r.top).toBe(50);
    expect(r.total).toBe(140);
  });
});
describe("experiment assignment", () => {
  const exp = { name: "aa", surfaces: ["home"], on: true, variants: [{ name: "a", pct: 50 }, { name: "b", pct: 50 }] };
  it("is stable per user", () => {
    expect(assignVariant(42, exp)).toBe(assignVariant(42, exp));
    expect(bucketFor(42, "aa")).toBe(bucketFor(42, "aa"));
  });
  it("splits roughly evenly", () => {
    let a = 0;
    for (let i = 1; i <= 10000; i++) if (assignVariant(i, exp) === "a") a++;
    expect(a).toBeGreaterThan(4700); expect(a).toBeLessThan(5300);
  });
  it("respects off and partial allocation", () => {
    expect(assignVariant(1, { ...exp, on: false })).toBeNull();
    let n = 0;
    for (let i = 1; i <= 10000; i++) if (assignVariant(i, { ...exp, variants: [{ name: "a", pct: 10 }] })) n++;
    expect(n).toBeGreaterThan(850); expect(n).toBeLessThan(1150);
  });
  it("differs between experiments", () => {
    let same = 0;
    for (let i = 1; i <= 1000; i++) if (bucketFor(i, "x") === bucketFor(i, "y")) same++;
    expect(same).toBeLessThan(60);
  });
});
