import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  tokens: [] as { id: number; token: string; platform: string }[],
  unread: 0,
  findMany: vi.fn(),
  count: vi.fn(),
  deleteMany: vi.fn(),
  sendEach: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    pushToken: { findMany: h.findMany, deleteMany: h.deleteMany },
    notification: { count: h.count },
  },
}));
vi.mock("firebase-admin/app", () => ({
  initializeApp: vi.fn(),
  getApps: () => [{}],
  cert: (value: unknown) => value,
}));
vi.mock("firebase-admin/messaging", () => ({ getMessaging: () => ({ sendEachForMulticast: h.sendEach }) }));

import { ANDROID_CHANNELS, buildMessage, pushEnv, sendPushToUser } from "./fcm-send";

const ok = { success: true };
const fail = (code: string) => ({ success: false, error: { code } });
const payload = { title: "Hi", body: "There", kind: "LIKE" as const, entityId: 5, url: "/p/5" };

beforeEach(() => {
  vi.clearAllMocks();
  process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ project_id: "demo" });
  process.env.APP_URL = "https://albiz.test";
  h.tokens = [{ id: 1, token: "t-android", platform: "android" }];
  h.unread = 3;
  h.findMany.mockImplementation(async () => h.tokens);
  h.count.mockImplementation(async () => h.unread);
  h.deleteMany.mockResolvedValue({ count: 0 });
  h.sendEach.mockImplementation(async ({ tokens }: { tokens: string[] }) => ({ responses: tokens.map(() => ok) }));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("buildMessage", () => {
  it("keeps the fields the website reads and adds kind and entityId for the app", () => {
    const m = buildMessage(payload, 0, 5);
    expect(m.data).toMatchObject({ type: "DATA_ONLY", url: "https://albiz.test/p/5", kind: "LIKE", entityId: "5", title: "Hi", body: "There" });
    expect(m.webpush.fcmOptions.link).toBe("https://albiz.test/p/5");
  });

  it("sends chat messages on the high priority channel and the rest on the general one", () => {
    const chat = buildMessage({ ...payload, kind: "MESSAGE", entityId: 9 }, 0, 5);
    expect(chat.android).toMatchObject({ priority: "high", notification: { channelId: ANDROID_CHANNELS.messages } });
    expect(chat.apns.headers["apns-priority"]).toBe("10");
    expect(chat.apns.payload.aps["thread-id"]).toBe("message-9");

    const like = buildMessage(payload, 0, 5);
    expect(like.android).toMatchObject({ priority: "normal", notification: { channelId: ANDROID_CHANNELS.general } });
    expect(like.apns.headers["apns-priority"]).toBe("5");
  });

  it("puts the badge and sound in the iPhone block", () => {
    expect(buildMessage(payload, 7, 5).apns.payload.aps).toMatchObject({ badge: 7, sound: "default" });
  });
});

describe("push environment and recipient", () => {
  const saved = { PUSH_ENV: process.env.PUSH_ENV, NODE_ENV: process.env.NODE_ENV };
  afterEach(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete (process.env as Record<string, string | undefined>)[k];
      else (process.env as Record<string, string | undefined>)[k] = v;
    }
  });
  const setEnv = (k: string, v: string | undefined) => {
    if (v === undefined) delete (process.env as Record<string, string | undefined>)[k];
    else (process.env as Record<string, string | undefined>)[k] = v;
  };

  it("stamps the environment and the recipient on every push", () => {
    setEnv("PUSH_ENV", "staging");
    expect(buildMessage(payload, 0, 42).data).toMatchObject({ env: "staging", userId: "42" });
  });

  it("uses PUSH_ENV when valid, otherwise prod for a production build and dev elsewhere", () => {
    setEnv("PUSH_ENV", "prod");
    expect(pushEnv()).toBe("prod");
    setEnv("PUSH_ENV", "nonsense");
    setEnv("NODE_ENV", "production");
    expect(pushEnv()).toBe("prod");
    setEnv("PUSH_ENV", undefined);
    setEnv("NODE_ENV", "development");
    expect(pushEnv()).toBe("dev");
  });
});

describe("sendPushToUser", () => {
  it("skips quietly when Firebase is not set up", async () => {
    delete process.env.FIREBASE_SERVICE_ACCOUNT;
    const r = await sendPushToUser(1, payload);
    expect(r.skipped).toBe("not-configured");
    expect(h.findMany).not.toHaveBeenCalled();
  });

  it("skips when the user has no device", async () => {
    h.tokens = [];
    const r = await sendPushToUser(1, payload);
    expect(r).toMatchObject({ tokens: 0, sent: 0, skipped: "no-tokens" });
    expect(h.sendEach).not.toHaveBeenCalled();
  });

  it("counts unread notifications for the badge only when an iPhone is registered", async () => {
    await sendPushToUser(1, payload);
    expect(h.count).not.toHaveBeenCalled();

    h.tokens = [{ id: 2, token: "t-ios", platform: "ios" }];
    await sendPushToUser(1, payload);
    expect(h.count).toHaveBeenCalledWith({ where: { recipientId: 1, unread: true } });
    expect(h.sendEach.mock.calls.at(-1)![0].apns.payload.aps.badge).toBe(3);
  });

  it("deletes dead tokens and still counts the devices that worked", async () => {
    h.tokens = [
      { id: 1, token: "good", platform: "android" },
      { id: 2, token: "dead", platform: "ios" },
      { id: 3, token: "dead2", platform: "web" },
    ];
    h.sendEach.mockResolvedValue({
      responses: [ok, fail("messaging/registration-token-not-registered"), fail("messaging/invalid-registration-token")],
    });
    const r = await sendPushToUser(1, payload);
    expect(r).toMatchObject({ tokens: 3, sent: 1, failed: 2, removed: 2, retryable: 0 });
    expect(h.deleteMany).toHaveBeenCalledWith({ where: { id: { in: [2, 3] } } });
  });

  it("treats a browser subscription made with another key as dead, not as a temporary error", async () => {
    h.tokens = [{ id: 5, token: "web", platform: "web" }];
    h.sendEach.mockResolvedValue({
      responses: [{
        success: false,
        error: { code: "messaging/unknown-error", message: "Permission denied by the third party webpush service. THIRD_PARTY_PERMISSION_DENIED" },
      }],
    });
    const r = await sendPushToUser(1, payload, { retryDelayMs: 0 });
    expect(h.sendEach).toHaveBeenCalledTimes(1); // not retried
    expect(r).toMatchObject({ sent: 0, failed: 1, removed: 1, retryable: 0 });
    expect(h.deleteMany).toHaveBeenCalledWith({ where: { id: { in: [5] } } });
  });

  it("does not delete a token for other failures and does not retry them", async () => {
    h.sendEach.mockResolvedValue({ responses: [fail("messaging/mismatched-credential")] });
    const r = await sendPushToUser(1, payload);
    expect(r).toMatchObject({ sent: 0, failed: 1, removed: 0, retryable: 0 });
    expect(h.deleteMany).not.toHaveBeenCalled();
    expect(h.sendEach).toHaveBeenCalledTimes(1);
  });

  it("explains a mismatched Firebase project in the log", async () => {
    h.sendEach.mockResolvedValue({ responses: [fail("messaging/mismatched-credential")] });
    await sendPushToUser(1, payload);
    const logged = (console.error as any).mock.calls.map((c: unknown[]) => c.join(" ")).join("\n");
    expect(logged).toContain("another Firebase project");
  });

  it("tries a temporary failure once more, only for the failed device", async () => {
    h.tokens = [
      { id: 1, token: "a", platform: "android" },
      { id: 2, token: "b", platform: "android" },
    ];
    h.sendEach
      .mockResolvedValueOnce({ responses: [ok, fail("messaging/server-unavailable")] })
      .mockResolvedValueOnce({ responses: [ok] });
    const r = await sendPushToUser(1, payload, { retryDelayMs: 0 });
    expect(h.sendEach).toHaveBeenCalledTimes(2);
    expect(h.sendEach.mock.calls[1][0].tokens).toEqual(["b"]);
    expect(r).toMatchObject({ sent: 2, failed: 0, retryable: 0 });
  });

  it("reports a failure that stays temporary as retryable", async () => {
    h.sendEach.mockResolvedValue({ responses: [fail("messaging/internal-error")] });
    const r = await sendPushToUser(1, payload, { retryDelayMs: 0 });
    expect(h.sendEach).toHaveBeenCalledTimes(2);
    expect(r).toMatchObject({ sent: 0, failed: 1, retryable: 1 });
  });

  it("never throws: a database error comes back as result.error", async () => {
    h.findMany.mockRejectedValue(new Error("db down"));
    const r = await sendPushToUser(1, payload);
    expect(r.error).toBe("db down");
  });

  it("never writes the token or the message text to the log", async () => {
    h.tokens = [{ id: 1, token: "SECRET-TOKEN-VALUE", platform: "android" }];
    h.sendEach.mockResolvedValue({ responses: [fail("messaging/third-party-auth-error")] });
    await sendPushToUser(1, { ...payload, body: "PRIVATE-TEXT" });
    const all = [...(console.log as any).mock.calls, ...(console.error as any).mock.calls].map((c: unknown[]) => c.join(" ")).join("\n");
    expect(all).not.toContain("SECRET-TOKEN-VALUE");
    expect(all).not.toContain("PRIVATE-TEXT");
  });
});
