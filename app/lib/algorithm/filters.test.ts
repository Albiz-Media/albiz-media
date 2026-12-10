import { describe, it, expect } from "vitest";
import { applyPreScoringFilters } from "./filters";
import { makePost, hoursAgo } from "./testUtils";

const base = {
  seenPostIds: new Set<number>(),
  blockedUserIds: new Set<number>(),
  mutedUserIds: new Set<number>(),
  currentUserId: 1,
};

describe("applyPreScoringFilters (characterization)", () => {
  it("drops duplicate post ids, keeping the first", () => {
    const a = makePost({ id: 10, userId: 2 });
    const dup = makePost({ id: 10, userId: 3 });
    expect(applyPreScoringFilters([a, dup], base)).toEqual([a]);
  });
  it("hard-excludes seen posts", () => {
    const p = makePost({ id: 11, userId: 2 });
    expect(applyPreScoringFilters([p], { ...base, seenPostIds: new Set([11]) })).toEqual([]);
  });
  it("excludes the viewer's own posts", () => {
    expect(applyPreScoringFilters([makePost({ userId: 1 })], base)).toEqual([]);
  });
  it("excludes blocked and muted authors", () => {
    const b = makePost({ userId: 5 });
    const m = makePost({ userId: 6 });
    const ok = makePost({ userId: 7 });
    const out = applyPreScoringFilters([b, m, ok], {
      ...base,
      blockedUserIds: new Set([5]),
      mutedUserIds: new Set([6]),
    });
    expect(out).toEqual([ok]);
  });
  it("applies age filter only when maxAgeHours is given", () => {
    const old = makePost({ userId: 2, createdAt: hoursAgo(100) });
    const fresh = makePost({ userId: 3, createdAt: hoursAgo(1) });
    expect(applyPreScoringFilters([old, fresh], base)).toHaveLength(2);
    expect(applyPreScoringFilters([old, fresh], { ...base, maxAgeHours: 48 })).toEqual([fresh]);
  });
  it("preserves input order", () => {
    const ps = [makePost({ userId: 2 }), makePost({ userId: 3 }), makePost({ userId: 4 })];
    expect(applyPreScoringFilters(ps, base)).toEqual(ps);
  });
});
