import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const findUnique = vi.fn();
vi.mock("@/lib/prisma", () => ({ prisma: { adminSetting: { findUnique: (...a: unknown[]) => findUnique(...a) } } }));

import { isRecFlagEnabled, _resetRecFlagCache } from "./rec-flags";

beforeEach(() => {
  findUnique.mockReset();
  _resetRecFlagCache();
  delete process.env.REC_FLAG_FEED_SESSION_V2;
});
afterEach(() => {
  delete process.env.REC_FLAG_FEED_SESSION_V2;
});

describe("isRecFlagEnabled", () => {
  it("defaults to false when nothing is stored", async () => {
    findUnique.mockResolvedValue(null);
    expect(await isRecFlagEnabled("feed_session_v2")).toBe(false);
  });
  it("reads the stored setting", async () => {
    findUnique.mockResolvedValue({ value: { feed_session_v2: true, batch_events: "yes" } });
    expect(await isRecFlagEnabled("feed_session_v2")).toBe(true);
    expect(await isRecFlagEnabled("batch_events")).toBe(false); // non-boolean ignored
  });
  it("env override wins over the database and skips the lookup", async () => {
    process.env.REC_FLAG_FEED_SESSION_V2 = "true";
    findUnique.mockResolvedValue({ value: { feed_session_v2: false } });
    expect(await isRecFlagEnabled("feed_session_v2")).toBe(true);
    expect(findUnique).not.toHaveBeenCalled();
  });
  it("falls back to false when the database fails", async () => {
    findUnique.mockRejectedValue(new Error("db down"));
    expect(await isRecFlagEnabled("feed_session_v2")).toBe(false);
  });
  it("caches the lookup", async () => {
    findUnique.mockResolvedValue({ value: {} });
    await isRecFlagEnabled("feed_session_v2");
    await isRecFlagEnabled("batch_events");
    expect(findUnique).toHaveBeenCalledTimes(1);
  });
});
