import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ findUnique: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: h.findUnique, update: h.update } } }));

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

  it("updates only the keys that were sent and saves the whole set", async () => {
    h.findUnique.mockResolvedValue({ notificationPrefs: { push: { posts: false } } });
    h.update.mockResolvedValue({});
    const next = await updateNotificationSettings(1, { push: { likes: false } });
    expect(next.push).toMatchObject({ posts: false, likes: false, messages: true });
    expect(h.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { notificationPrefs: next } });
  });
});
