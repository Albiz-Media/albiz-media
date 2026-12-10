import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: { adminSetting: { upsert: vi.fn() } } }));

import { STALL_AFTER_SECONDS, describeCron, finishCronRun } from "./cron-heartbeat";

const NOW = Date.parse("2026-01-01T12:00:00Z");
const row = (secondsAgo: number, ok = true) => ({
  key: "cron_last_run",
  value: { at: new Date(NOW - secondsAgo * 1000).toISOString(), ok },
});

describe("describeCron", () => {
  it("is off while the scheduler is not enabled, whatever the last run was", () => {
    expect(describeCron([row(10_000)], false, NOW).status).toBe("off");
  });

  it("is never when enabled and nothing has run", () => {
    expect(describeCron([], true, NOW)).toEqual({ status: "never", minute: null, daily: null });
  });

  it("is ok up to the limit and stalled after it", () => {
    expect(describeCron([row(STALL_AFTER_SECONDS)], true, NOW).status).toBe("ok");
    expect(describeCron([row(STALL_AFTER_SECONDS + 1)], true, NOW).status).toBe("stalled");
  });

  it("reports the age and result of the last run", () => {
    expect(describeCron([row(42, false)], true, NOW).minute).toEqual({ ageSeconds: 42, ok: false });
  });

  it("ignores a row it cannot read", () => {
    expect(describeCron([{ key: "cron_last_run", value: "junk" }], true, NOW).status).toBe("never");
  });
});

describe("finishCronRun", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const pingedUrls = async (ok: boolean, url: string) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("HEALTHCHECK_PING_URL", url);
    await finishCronRun("minute", ok);
    return fetchMock.mock.calls.map((call) => call[0]);
  };

  it("pings the monitor, with /fail after a failed run", async () => {
    expect(await pingedUrls(true, "https://ping.test/abc")).toEqual(["https://ping.test/abc"]);
    expect(await pingedUrls(false, "https://ping.test/abc/")).toEqual(["https://ping.test/abc/fail"]);
  });

  it("pings nothing when no monitor is set", async () => {
    expect(await pingedUrls(true, "")).toEqual([]);
  });
});
