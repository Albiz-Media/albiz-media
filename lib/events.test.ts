import { describe, it, expect } from "vitest";
import { validateEvent, clampTime, applyCaps, DAILY_CAPS } from "./events";

const NOW = Date.parse("2026-12-10T12:00:00Z");
describe("events validation", () => {
  it("clamps time to the last 24h and never the future", () => {
    expect(clampTime("2026-12-12T00:00:00Z", NOW).getTime()).toBe(NOW);
    expect(clampTime("2026-12-01T00:00:00Z", NOW).getTime()).toBe(NOW - 86400000);
    expect(clampTime("garbage", NOW).getTime()).toBe(NOW);
  });
  it("skips invalid items", () => {
    expect(validateEvent(null)).toBeNull();
    expect(validateEvent({ type: "nope" })).toBeNull();
    expect(validateEvent({ type: "post_impression" })).toBeNull();
    expect(validateEvent({ type: "post_dwell", postId: 3, seconds: 1 })).toBeNull();
    expect(validateEvent({ type: "search", query: "a" })).toBeNull();
    expect(validateEvent({ type: "video_playback", shortId: 1 })).toBeNull();
  });
  it("cleans values", () => {
    const e: any = validateEvent({ type: "post_dwell", postId: 3, seconds: 99999, eventId: "bad id!" }, NOW);
    expect(e.seconds).toBe(600);
    expect(e.eventId).toBeNull();
    const v: any = validateEvent({ type: "video_playback", shortId: 2, playbackId: "abcd1234efgh", action: "hack", watchedMs: -5, loopCount: 99 }, NOW);
    expect(v.action).toBe("watch");
    expect(v.watchedMs).toBe(0);
    expect(v.loopCount).toBe(20);
    const s: any = validateEvent({ type: "search", query: "  hello   world " }, NOW);
    expect(s.query).toBe("hello world");
  });
  it("only keeps a feedSessionId that is a uuid", () => {
    const a: any = validateEvent({ type: "post_impression", postId: 1, feedSessionId: "x" }, NOW);
    expect(a.feedSessionId).toBeNull();
    const b: any = validateEvent({ type: "post_impression", postId: 1, feedSessionId: "123e4567-e89b-12d3-a456-426614174000" }, NOW);
    expect(b.feedSessionId).not.toBeNull();
  });
  it("applies daily caps per kind", () => {
    const evs = Array.from({ length: 5 }, () => ({ cap: "engagement" as const }));
    expect(applyCaps(evs, { engagement: DAILY_CAPS.engagement - 2 })).toHaveLength(2);
    expect(applyCaps(evs, { engagement: DAILY_CAPS.engagement })).toHaveLength(0);
    expect(applyCaps(evs, {})).toHaveLength(5);
  });
});
