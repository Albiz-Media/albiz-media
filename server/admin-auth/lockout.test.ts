import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearPause, currentPause, pauseAfter, takeAttempt } from "./lockout";

// No REDIS_URL in the unit tests: this is the in-memory path. Redis uses the same rules in one atomic script.
const MIN = 60_000;

describe("the pause after wrong passwords", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-16T10:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("steps up: 5 -> 5 min, 10 -> 15 min, 15 -> 30 min, 20 and later -> 60 min", () => {
    expect([0, 1, 4, 6, 9].map(pauseAfter)).toEqual([0, 0, 0, 0, 0]);
    expect([5, 10, 15, 20, 25, 100].map((n) => pauseAfter(n) / MIN)).toEqual([5, 15, 30, 60, 60, 60]);
  });

  it("counts down the tries left, then pauses on the 5th", async () => {
    const left: number[] = [];
    for (let i = 0; i < 4; i++) {
      const a = await takeAttempt("count@x.test");
      expect(a.allowed).toBe(true);
      if (a.allowed) {
        expect(a.pausedUntil).toBeNull();
        left.push(a.triesLeft);
      }
    }
    expect(left).toEqual([4, 3, 2, 1]);
    const fifth = await takeAttempt("count@x.test");
    expect(fifth).toMatchObject({ allowed: true, failures: 5, pausedUntil: Date.now() + 5 * MIN });
  });

  it("refuses without counting while paused, so hammering does not lengthen it", async () => {
    for (let i = 0; i < 5; i++) await takeAttempt("hammer@x.test");
    const until = Date.now() + 5 * MIN;
    for (let i = 0; i < 20; i++) {
      vi.advanceTimersByTime(1000);
      expect(await takeAttempt("hammer@x.test")).toEqual({ allowed: false, pausedUntil: until });
    }
    expect(await currentPause("hammer@x.test")).toBe(until);
  });

  it("opens by itself when the time is up, and the next pause is longer", async () => {
    for (let i = 0; i < 5; i++) await takeAttempt("grow@x.test");
    vi.advanceTimersByTime(5 * MIN + 1);
    expect(await currentPause("grow@x.test")).toBeNull();
    const sixth = await takeAttempt("grow@x.test");
    expect(sixth).toMatchObject({ allowed: true, failures: 6, triesLeft: 4, pausedUntil: null });
    for (let i = 0; i < 3; i++) await takeAttempt("grow@x.test");
    const tenth = await takeAttempt("grow@x.test");
    expect(tenth).toMatchObject({ allowed: true, failures: 10, pausedUntil: Date.now() + 15 * MIN });
  });

  it("reaches 60 minutes at the 20th and stays there", async () => {
    const lengths: Record<number, number> = {};
    for (let i = 1; i <= 25; i++) {
      const at = Date.now();
      const a = await takeAttempt("max@x.test");
      if (a.allowed && a.pausedUntil) {
        lengths[i] = (a.pausedUntil - at) / MIN;
        vi.advanceTimersByTime(61 * MIN);
      }
    }
    expect(lengths).toEqual({ 5: 5, 10: 15, 15: 30, 20: 60, 25: 60 });
  });

  it("forgets everything after 24 hours without a wrong password", async () => {
    for (let i = 0; i < 3; i++) await takeAttempt("day@x.test");
    vi.advanceTimersByTime(24 * 60 * MIN + 1);
    expect(await takeAttempt("day@x.test")).toMatchObject({ allowed: true, failures: 1, triesLeft: 4 });
  });

  it("is cleared by `clearPause` (a correct sign-in or a password reset)", async () => {
    for (let i = 0; i < 5; i++) await takeAttempt("clear@x.test");
    expect(await currentPause("clear@x.test")).not.toBeNull();
    await clearPause("clear@x.test");
    expect(await currentPause("clear@x.test")).toBeNull();
    expect(await takeAttempt("clear@x.test")).toMatchObject({ allowed: true, failures: 1 });
  });

  it("treats the email without regard to case or spaces, and keeps emails apart", async () => {
    for (let i = 0; i < 5; i++) await takeAttempt(i % 2 ? "  Case@X.test " : "case@x.test");
    expect((await takeAttempt("CASE@x.test")).allowed).toBe(false);
    expect((await takeAttempt("other@x.test")).allowed).toBe(true);
  });

  it("a burst of parallel guesses cannot get past the pause", async () => {
    const results = await Promise.all(Array.from({ length: 30 }, () => takeAttempt("burst@x.test")));
    expect(results.filter((r) => r.allowed)).toHaveLength(5);
  });
});
