import { describe, it, expect } from "vitest";
import { applyDiversityAdjustment, interleaveBySource } from "./diversity";
import { makePost } from "./testUtils";
import type { ScoredPost } from "./scorer";
import { MAX_POSTS_PER_AUTHOR_TOP, MAX_POSTS_PER_TAG_TOP } from "./signals";

const sp = (over: Parameters<typeof makePost>[0], score = 1): ScoredPost => ({ post: makePost(over), score });

describe("applyDiversityAdjustment (characterization)", () => {
  it("defers posts beyond the per-author cap to the end, keeping them", () => {
    const list = Array.from({ length: MAX_POSTS_PER_AUTHOR_TOP + 2 }, (_, i) => sp({ id: i + 1, userId: 1, tags: [`t${i}`] }));
    const other = sp({ id: 99, userId: 2, tags: ["x"] });
    const out = applyDiversityAdjustment([...list, other]);
    expect(out).toHaveLength(list.length + 1);
    expect(out.slice(0, MAX_POSTS_PER_AUTHOR_TOP + 1).map(s => s.post.id)).toEqual([1, 2, 99]);
    expect(out.slice(-2).map(s => s.post.id)).toEqual([3, 4]);
  });
  it("defers posts beyond the per-primary-tag cap", () => {
    const list = Array.from({ length: MAX_POSTS_PER_TAG_TOP + 1 }, (_, i) => sp({ id: i + 1, userId: i + 1, tags: ["same"] }));
    const out = applyDiversityAdjustment(list);
    expect(out.map(s => s.post.id)).toEqual(list.map(s => s.post.id)); // deferred one stays last
    expect(out[out.length - 1].post.id).toBe(MAX_POSTS_PER_TAG_TOP + 1);
  });
  it("is a permutation (never drops items)", () => {
    const list = Array.from({ length: 30 }, (_, i) => sp({ id: i + 1, userId: i % 3, tags: ["a"] }));
    expect(applyDiversityAdjustment(list).map(s => s.post.id).sort((a, b) => a - b)).toEqual(list.map(s => s.post.id).sort((a, b) => a - b));
  });
});

describe("interleaveBySource (characterization)", () => {
  it("returns the other group alone when one is empty", () => {
    const a = [sp({ id: 1, source: "in-network" })];
    const b = [sp({ id: 2, source: "out-of-network" })];
    expect(interleaveBySource(a)).toEqual(a);
    expect(interleaveBySource(b)).toEqual(b);
  });
  it("alternates 1:1 at the 0.5 target ratio and treats local as out-of-network", () => {
    const list = [
      sp({ id: 1, source: "in-network" }), sp({ id: 2, source: "in-network" }),
      sp({ id: 3, source: "out-of-network" }), sp({ id: 4, source: "local" }),
    ];
    expect(interleaveBySource(list).map(s => s.post.id)).toEqual([1, 3, 2, 4]);
  });
  it("appends the remainder when one side runs out", () => {
    const list = [
      sp({ id: 1, source: "in-network" }),
      sp({ id: 2, source: "out-of-network" }), sp({ id: 3, source: "out-of-network" }), sp({ id: 4, source: "out-of-network" }),
    ];
    expect(interleaveBySource(list).map(s => s.post.id)).toEqual([1, 2, 3, 4]);
  });
});
