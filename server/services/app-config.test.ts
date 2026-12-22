import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ findUnique: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { adminSetting: { findUnique: h.findUnique } } }));

import { _resetAppConfigCache, DEFAULT_APP_CONFIG, getAppConfig } from "./app-config";

beforeEach(() => {
  vi.clearAllMocks();
  _resetAppConfigCache();
});

const stored = (value: unknown) => h.findUnique.mockResolvedValue({ key: "mobile_app_config", value });

describe("getAppConfig", () => {
  it("returns the defaults when nothing is stored or the database fails", async () => {
    h.findUnique.mockResolvedValue(null);
    expect(await getAppConfig()).toEqual(DEFAULT_APP_CONFIG);
    _resetAppConfigCache();
    h.findUnique.mockRejectedValue(new Error("down"));
    expect(await getAppConfig()).toEqual(DEFAULT_APP_CONFIG);
  });

  it("reads the version name and the What's new lines", async () => {
    stored({
      ios: {
        minSupportedBuild: 3,
        latestBuild: 5,
        latestVersion: "1.4",
        whatsNew: [
          { title: "Faster feed", detail: "Stories load as you scroll", icon: "speed" },
          { title: "  Like comments ", icon: "heart" },
        ],
      },
    });
    const config = await getAppConfig();
    expect(config.ios).toEqual({
      minSupportedBuild: 3,
      latestBuild: 5,
      storeUrl: null,
      latestVersion: "1.4",
      whatsNew: [
        { title: "Faster feed", detail: "Stories load as you scroll", icon: "speed" },
        { title: "Like comments", detail: null, icon: "heart" },
      ],
    });
    expect(config.android).toEqual(DEFAULT_APP_CONFIG.android);
  });

  it("keeps 3 lines at most, skips unreadable ones and turns unknown icons into the sparkle", async () => {
    stored({
      android: {
        whatsNew: [{ title: "" }, "text", { title: "A", icon: "rocket" }, { title: "B" }, { title: "C" }, { title: "D" }],
      },
    });
    const { android } = await getAppConfig();
    expect(android.whatsNew.map((l) => l.title)).toEqual(["A", "B", "C"]);
    expect(android.whatsNew[0].icon).toBe("sparkle");
  });

  it("a bad field never drops the others (the minimum build still applies)", async () => {
    stored({ ios: { minSupportedBuild: 7, latestBuild: "nine", storeUrl: "not a url", whatsNew: "oops" } });
    const { ios } = await getAppConfig();
    expect(ios.minSupportedBuild).toBe(7);
    expect(ios.latestBuild).toBe(0);
    expect(ios.storeUrl).toBeNull();
    expect(ios.whatsNew).toEqual([]);
  });
});
