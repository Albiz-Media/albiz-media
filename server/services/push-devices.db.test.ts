import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/app/lib/email", () => ({ sendEmail: async () => {} }));
vi.mock("@/lib/activity-logger", () => ({ logActivity: () => {} }));
vi.mock("@/lib/admin-notifier", () => ({ notifyAdmin: () => {} }));

// Refuses to run unless pointed at the disposable test database.
const d = /albiz_test/.test(process.env.DATABASE_URL || "") ? describe : describe.skip;

d("push devices and notification settings (real Postgres)", () => {
  let prisma: any, sessions: typeof import("@/server/auth/sessions"), devices: typeof import("./push-devices");
  let cleanup: typeof import("./auth-cleanup");
  let routes: Record<string, any>;
  const stamp = Date.now();
  let counter = 0;
  const made: number[] = [];
  const PASSWORD = "Mango-River-Test-84";
  const TOKEN = (n: string) => `fcm-token-${stamp}-${n}-`.padEnd(40, "x");

  beforeAll(async () => {
    process.env.AUTH_CODE_SECRET = "test-secret";
    process.env.MOBILE_AUTH_SECRET = "test-mobile-secret-that-is-long-enough";
    process.env.PASSWORD_BREACH_CHECK = "off";
    ({ prisma } = await import("@/lib/prisma"));
    sessions = await import("@/server/auth/sessions");
    devices = await import("./push-devices");
    cleanup = await import("./auth-cleanup");
    routes = {
      login: (await import("../../app/api/mobile/v1/auth/login/route")).POST,
      device: await import("../../app/api/mobile/v1/me/device/route"),
      settings: await import("../../app/api/mobile/v1/me/notification-settings/route"),
      session: (await import("../../app/api/mobile/v1/me/sessions/[id]/route")).DELETE,
      sessionsList: (await import("../../app/api/mobile/v1/me/sessions/route")).GET,
      revokeAll: (await import("../../app/api/mobile/v1/me/sessions/revoke-all/route")).POST,
    };
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.user.deleteMany({ where: { id: { in: made } } });
    await prisma.$disconnect();
  });

  async function call(route: string, method: string, body?: unknown, headers: Record<string, string> = {}, params = {}) {
    counter += 1;
    const request = new NextRequest("https://albizmedia.com/api/test", {
      method,
      headers: {
        "x-forwarded-for": `10.${(counter >> 8) % 250}.${counter % 250}.7`,
        "x-client-info": "app=Albiz; v=1.0.0; build=3; platform=ios; os=18.7; model=iPhone 15",
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const handler = typeof routes[route] === "function" ? routes[route] : routes[route][method];
    const response = await handler(request, { params: Promise.resolve(params) });
    const json = await response.json();
    return { status: response.status, data: json.data, code: json.error?.code, json };
  }
  const as = (token: string) => ({ authorization: `Bearer ${token}` });

  async function makeUser() {
    const { hashPassword } = await import("@/app/lib/auth-crypto");
    const n = ++counter;
    const user = await prisma.user.create({
      data: {
        name: "Test Person", handle: `p${stamp}${n}`, email: `p${n}_${stamp}@x.test`,
        password: await hashPassword(PASSWORD), title: "", avatar: "", emailVerified: new Date(),
      },
    });
    made.push(user.id);
    return user;
  }
  const signIn = async (email: string, installationId: string) =>
    (await call("login", "POST", { email, password: PASSWORD, installationId })).data.session;
  const tokensOf = async (userId: number) =>
    (await prisma.pushToken.findMany({ where: { userId }, orderBy: { id: "asc" } })).map((t: any) => t.token);
  const register = (session: any, token: string, installationId: string, platform = "ios") =>
    call("device", "PUT", { token, platform, installationId, appVersion: "1.0.0" }, as(session.accessToken));

  describe("registering a device", () => {
    it("saves the token with its platform and sign-in", async () => {
      const user = await makeUser();
      const phone = await signIn(user.email, "install-aaaa");
      expect((await register(phone, TOKEN("a"), "install-aaaa")).data).toEqual({ done: true });
      const row = await prisma.pushToken.findUnique({ where: { token: TOKEN("a") } });
      expect(row).toMatchObject({ userId: user.id, platform: "ios", installationId: "install-aaaa", appVersion: "1.0.0" });
      expect(row.sessionId).toBeTruthy();
    });

    it("is safe to repeat and only refreshes lastSeenAt", async () => {
      const user = await makeUser();
      const phone = await signIn(user.email, "install-aaaa");
      await register(phone, TOKEN("b"), "install-aaaa");
      const first = await prisma.pushToken.findUnique({ where: { token: TOKEN("b") } });
      await new Promise((r) => setTimeout(r, 15));
      await register(phone, TOKEN("b"), "install-aaaa");
      const second = await prisma.pushToken.findUnique({ where: { token: TOKEN("b") } });
      expect(await tokensOf(user.id)).toHaveLength(1);
      expect(second.lastSeenAt.getTime()).toBeGreaterThan(first.lastSeenAt.getTime());
    });

    it("a new token from the same install replaces the old one", async () => {
      const user = await makeUser();
      const phone = await signIn(user.email, "install-aaaa");
      await register(phone, TOKEN("old"), "install-aaaa");
      await register(phone, TOKEN("new"), "install-aaaa");
      expect(await tokensOf(user.id)).toEqual([TOKEN("new")]);
    });

    it("keeps one token for each different install", async () => {
      const user = await makeUser();
      const phone = await signIn(user.email, "install-aaaa");
      const tablet = await signIn(user.email, "install-bbbb");
      await register(phone, TOKEN("p"), "install-aaaa");
      await register(tablet, TOKEN("t"), "install-bbbb", "android");
      expect(await tokensOf(user.id)).toHaveLength(2);
    });

    it("moves a token to the person who signs in on that phone", async () => {
      const first = await makeUser();
      const second = await makeUser();
      await register(await signIn(first.email, "install-aaaa"), TOKEN("shared"), "install-aaaa");
      await register(await signIn(second.email, "install-aaaa"), TOKEN("shared"), "install-aaaa");
      expect(await tokensOf(first.id)).toEqual([]);
      expect(await tokensOf(second.id)).toEqual([TOKEN("shared")]);
    });

    it("rejects a bad body and a missing sign-in", async () => {
      const user = await makeUser();
      const phone = await signIn(user.email, "install-aaaa");
      expect((await call("device", "PUT", { token: "short", platform: "ios", installationId: "install-aaaa" }, as(phone.accessToken))).code).toBe("VALIDATION_FAILED");
      expect((await call("device", "PUT", { token: TOKEN("z"), platform: "windows", installationId: "install-aaaa" }, as(phone.accessToken))).code).toBe("VALIDATION_FAILED");
      expect((await call("device", "PUT", { token: TOKEN("z"), platform: "ios", installationId: "install-aaaa" })).status).toBe(401);
    });
  });

  describe("removing a device", () => {
    it("DELETE with a token removes only that token", async () => {
      const user = await makeUser();
      const phone = await signIn(user.email, "install-aaaa");
      const tablet = await signIn(user.email, "install-bbbb");
      await register(phone, TOKEN("p"), "install-aaaa");
      await register(tablet, TOKEN("t"), "install-bbbb", "android");
      await call("device", "DELETE", { token: TOKEN("p") }, as(phone.accessToken));
      expect(await tokensOf(user.id)).toEqual([TOKEN("t")]);
    });

    it("DELETE with no body removes the tokens of this sign-in only", async () => {
      const user = await makeUser();
      const phone = await signIn(user.email, "install-aaaa");
      const tablet = await signIn(user.email, "install-bbbb");
      await register(phone, TOKEN("p"), "install-aaaa");
      await register(tablet, TOKEN("t"), "install-bbbb", "android");
      await call("device", "DELETE", {}, as(phone.accessToken));
      expect(await tokensOf(user.id)).toEqual([TOKEN("t")]);
    });

    it("never removes another person's token", async () => {
      const mine = await makeUser();
      const theirs = await makeUser();
      const me = await signIn(mine.email, "install-aaaa");
      const them = await signIn(theirs.email, "install-bbbb");
      await register(them, TOKEN("theirs"), "install-bbbb");
      await call("device", "DELETE", { token: TOKEN("theirs") }, as(me.accessToken));
      await call("device", "DELETE", { installationId: "install-bbbb" }, as(me.accessToken));
      expect(await tokensOf(theirs.id)).toEqual([TOKEN("theirs")]);
    });
  });

  describe("signing out stops pushes only for the device that left", () => {
    it("signing out one device keeps the other devices' tokens", async () => {
      const user = await makeUser();
      const phone = await signIn(user.email, "install-aaaa");
      const tablet = await signIn(user.email, "install-bbbb");
      await register(phone, TOKEN("p"), "install-aaaa");
      await register(tablet, TOKEN("t"), "install-bbbb", "android");
      const rows = (await call("sessionsList", "GET", undefined, as(phone.accessToken))).data;
      const tabletId = rows.find((r: any) => !r.current).id;
      await call("session", "DELETE", undefined, as(phone.accessToken), { id: tabletId });
      expect(await tokensOf(user.id)).toEqual([TOKEN("p")]);
    });

    it("sign out of all others keeps this device's token", async () => {
      const user = await makeUser();
      const phone = await signIn(user.email, "install-aaaa");
      const tablet = await signIn(user.email, "install-bbbb");
      await register(phone, TOKEN("p"), "install-aaaa");
      await register(tablet, TOKEN("t"), "install-bbbb", "android");
      await prisma.pushToken.create({ data: { userId: user.id, token: TOKEN("old-browser"), platform: "web" } }); // no sign-in recorded
      await call("revokeAll", "POST", undefined, as(phone.accessToken));
      expect(await tokensOf(user.id)).toEqual([TOKEN("p")]);
    });

    it("ending every session (password reset) removes every token", async () => {
      const user = await makeUser();
      const phone = await signIn(user.email, "install-aaaa");
      await register(phone, TOKEN("p"), "install-aaaa");
      await sessions.endAllSessions(user.id, "PASSWORD_RESET");
      expect(await tokensOf(user.id)).toEqual([]);
    });

    it("ending a web sign-in removes the tokens of that browser", async () => {
      const user = await makeUser();
      const web = await sessions.createWebSession({ userId: user.id, sessionVersion: user.sessionVersion, userAgent: "Mozilla/5.0 Chrome/120.0" });
      await devices.registerDevice({ userId: user.id, sessionId: web, token: TOKEN("web"), platform: "web" });
      await devices.registerDevice({ userId: user.id, sessionId: null, token: TOKEN("other"), platform: "web" });
      await sessions.endSession(web, "LOGOUT");
      expect(await tokensOf(user.id)).toEqual([TOKEN("other")]);
    });
  });

  describe("daily cleanup", () => {
    it("removes tokens not seen for 60 days and keeps the rest", async () => {
      const user = await makeUser();
      const old = new Date(Date.now() - 61 * 24 * 60 * 60_000);
      await prisma.pushToken.create({ data: { userId: user.id, token: TOKEN("stale"), platform: "android", lastSeenAt: old } });
      await prisma.pushToken.create({ data: { userId: user.id, token: TOKEN("fresh"), platform: "android" } });
      expect(await devices.removeStaleTokens(new Date())).toBeGreaterThanOrEqual(1);
      expect(await tokensOf(user.id)).toEqual([TOKEN("fresh")]);
    });

    it("deletes old ended sessions together with their tokens, keeps recent ones", async () => {
      const user = await makeUser();
      const longAgo = new Date(Date.now() - 40 * 24 * 60 * 60_000);
      const oldId = await sessions.createWebSession({ userId: user.id, sessionVersion: user.sessionVersion, userAgent: "Chrome" });
      const recentId = await sessions.createWebSession({ userId: user.id, sessionVersion: user.sessionVersion, userAgent: "Chrome" });
      await prisma.userSession.update({ where: { id: oldId }, data: { revokedAt: longAgo } });
      await prisma.userSession.update({ where: { id: recentId }, data: { revokedAt: new Date() } });
      await devices.registerDevice({ userId: user.id, sessionId: oldId, token: TOKEN("o"), platform: "web" });
      const result = await cleanup.cleanupAuthData(new Date());
      expect(result.sessions).toBeGreaterThanOrEqual(1);
      expect(await prisma.userSession.findUnique({ where: { id: oldId } })).toBeNull();
      expect(await prisma.userSession.findUnique({ where: { id: recentId } })).not.toBeNull();
      expect(await tokensOf(user.id)).toEqual([]);
    });
  });

  describe("notification settings", () => {
    it("returns the defaults, then only the changed switches", async () => {
      const user = await makeUser();
      const phone = await signIn(user.email, "install-aaaa");
      const before = (await call("settings", "GET", undefined, as(phone.accessToken))).data;
      expect(before.push.messages).toBe(true);
      const after = (await call("settings", "PATCH", { push: { likes: false } }, as(phone.accessToken))).data;
      expect(after.push).toMatchObject({ likes: false, messages: true });
      expect((await call("settings", "GET", undefined, as(phone.accessToken))).data.push.likes).toBe(false);
      expect((await prisma.user.findUnique({ where: { id: user.id } })).notificationPrefs.push.likes).toBe(false);
    });

    it("refuses unknown switches and wrong types", async () => {
      const user = await makeUser();
      const phone = await signIn(user.email, "install-aaaa");
      expect((await call("settings", "PATCH", { push: { hacker: true } }, as(phone.accessToken))).code).toBe("VALIDATION_FAILED");
      expect((await call("settings", "PATCH", { push: { likes: "no" } }, as(phone.accessToken))).code).toBe("VALIDATION_FAILED");
    });
  });
});
