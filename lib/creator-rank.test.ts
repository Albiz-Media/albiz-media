import { describe, it, expect } from "vitest";
import { rerankCreators } from "./creator-rank";
const c = (id: number, score: number, followers = 5000) => ({ id, score, followers });
const sig = (o: any = {}) => ({ recentlyUnfollowed: new Set<number>(), showFewer: new Set<number>(), authorAffinity: new Map<number, number>(), lastPostAt: new Map<number, number>(), now: 1e12, ...o });
describe("rerankCreators", () => {
  it("drops recently unfollowed and show-fewer when enough others exist", () => {
    const out = rerankCreators([c(1, 9), c(2, 8), c(3, 7)], sig({ recentlyUnfollowed: new Set([1]), showFewer: new Set([2]) }), 1);
    expect(out.map(x => x.id)).toEqual([3]);
  });
  it("never shrinks the list; show-fewer is never refilled", () => {
    const out = rerankCreators([c(1, 9), c(2, 8)], sig({ recentlyUnfollowed: new Set([1]), showFewer: new Set([2]) }), 2);
    expect(out.map(x => x.id)).toEqual([1]);
  });
  it("learned affinity lifts a creator", () => {
    const out = rerankCreators([c(1, 10), c(2, 9.5)], sig({ authorAffinity: new Map([[2, 5]]) }), 2);
    expect(out[0].id).toBe(2);
  });
  it("reserves every 5th slot for a small creator", () => {
    const cs = [...[1, 2, 3, 4, 5, 6].map(i => c(i, 100 - i)), c(99, 1, 50)];
    const out = rerankCreators(cs, sig(), 5);
    expect(out[4].id).toBe(99); expect(new Set(out.map(x => x.id)).size).toBe(5);
  });
});
