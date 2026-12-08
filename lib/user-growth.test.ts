import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const queryRaw = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: queryRaw } }));

import { buildUserGrowthData, getDailySignups } from "./user-growth";

beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 11, 8, 15, 0) }));
afterEach(() => vi.useRealTimers());

describe("user growth chart", () => {
  it("turns database days into local calendar days", async () => {
    queryRaw.mockResolvedValue([{ day: "2026-12-06", count: 3 }]);
    expect(await getDailySignups()).toEqual([{ day: new Date(2026, 11, 6), count: 3 }]);
  });

  it("adds up day by day, keeping quiet days", () => {
    const result = buildUserGrowthData([
      { day: new Date(2026, 11, 5), count: 2 },
      { day: new Date(2026, 11, 7), count: 5 },
    ]);
    expect(result.granularity).toBe("day");
    expect(result.points).toEqual([
      { date: "5 Dec", value: 2 },
      { date: "6 Dec", value: 2 },
      { date: "7 Dec", value: 7 },
      { date: "8 Dec", value: 7 },
    ]);
  });

  it("switches to weeks for a long history and is empty with no users", () => {
    const long = buildUserGrowthData([{ day: new Date(2026, 7, 1), count: 1 }]);
    expect(long.granularity).toBe("week");
    expect(long.points.at(-1)?.value).toBe(1);
    expect(buildUserGrowthData([])).toEqual({ points: [], granularity: "day" });
  });
});
