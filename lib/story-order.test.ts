import { describe, it, expect } from "vitest";
import { orderStoryGroups } from "./story-order";
const g = (id: number, ids: number[], t: number) => ({ user: { id }, stories: ids.map((s, i) => ({ id: s, createdAt: new Date(t + i * 1000).toISOString() })) });
const ctx = (o: any = {}) => ({ viewerId: 1, viewedStoryIds: new Set<number>(), followingIds: new Set<number>(), authorAffinity: new Map<number, number>(), ...o });
describe("orderStoryGroups", () => {
  it("unviewed before fully viewed, nobody dropped", () => {
    const out = orderStoryGroups([g(2, [20], 5000), g(3, [30], 1000)], ctx({ viewedStoryIds: new Set([20]) }));
    expect(out.map(x => x.user.id)).toEqual([3, 2]);
  });
  it("followed, then affinity, then recency", () => {
    const groups = [g(2, [20], 9000), g(3, [30], 1000), g(4, [40], 5000), g(5, [50], 3000)];
    const out = orderStoryGroups(groups, ctx({ followingIds: new Set([3]), authorAffinity: new Map([[5, 2]]) }));
    expect(out.map(x => x.user.id)).toEqual([3, 5, 2, 4]);
  });
  it("keeps story order inside a group", () => {
    expect(orderStoryGroups([g(2, [21, 22, 23], 0)], ctx())[0].stories.map(s => s.id)).toEqual([21, 22, 23]);
  });
});
