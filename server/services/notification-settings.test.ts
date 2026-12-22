import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ findUnique: vi.fn(), queryRaw: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: h.findUnique }, $queryRaw: h.queryRaw } }));

import { DEFAULT_NOTIFICATION_SETTINGS, getNotificationSettings, mergeSettings, updateNotificationSettings } from "./notification-settings";

beforeEach(() => vi.clearAllMocks());

describe("mergeSettings", () => {
  it("returns the defaults for nothing or garbage", () => {
    for (const bad of [null, undefined, "x", 5, []]) expect(mergeSettings(bad)).toEqual(DEFAULT_NOTIFICATION_SETTINGS);
  });
  it("keeps stored booleans, ignores unknown keys and non-boolean values", () => {
    const merged = mergeSettings({ push: { likes: false, messages: "no", hacker: true }, email: { marketing: false } });
    expect(merged.push.likes).toBe(false);
    expect(merged.push.messages).toBe(true);
    expect(merged.push).not.toHaveProperty("hacker");
    expect(merged.email.marketing).toBe(false);
  });
});

describe("notification settings storage", () => {
  it("reads the stored value over the defaults", async () => {
    h.findUnique.mockResolvedValue({ notificationPrefs: { push: { posts: false } } });
    const s = await getNotificationSettings(1);
    expect(s.push.posts).toBe(false);
    expect(s.push.likes).toBe(true);
  });

  it("sends only the switches that changed, in one statement, and answers from what was stored", async () => {
    h.queryRaw.mockResolvedValue([{ notificationPrefs: { language: "ar", push: { posts: false, likes: false } } }]);
    const next = await updateNotificationSettings(1, { push: { likes: false } });

    expect(h.queryRaw).toHaveBeenCalledTimes(1);
    const [sql, ...values] = h.queryRaw.mock.calls[0];
    expect(sql.join("?")).toMatch(/UPDATE "User"/);
    expect(values).toEqual([JSON.stringify({ likes: false }), "{}", 1]); // push, email, user
    expect(next.push).toMatchObject({ posts: false, likes: false, messages: true });
    expect(next).not.toHaveProperty("language");
  });

  it("fails when the user is gone", async () => {
    h.queryRaw.mockResolvedValue([]);
    await expect(updateNotificationSettings(9, { email: { marketing: false } })).rejects.toThrow(/not found/);
  });
});
