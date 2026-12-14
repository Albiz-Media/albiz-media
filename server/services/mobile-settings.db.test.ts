import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ mail: [] as { to: string; subject: string; html: string }[], activity: [] as string[] }));
vi.mock("@/app/lib/email", () => ({ sendEmail: async (message: any) => void h.mail.push(message) }));
vi.mock("@/lib/activity-logger", () => ({ logActivity: (entry: { eventType: string }) => void h.activity.push(entry.eventType) }));
vi.mock("@/lib/admin-notifier", () => ({ notifyAdmin: () => {} }));
// Never touches real storage: the local .env points at the live container.
vi.mock("@/lib/blob-storage", () => ({
  blobStorageService: { isAvailable: true, resolveMediaUrl: (value: string | null) => value || null, deleteFile: async () => {} },
}));

// Refuses to run unless pointed at the disposable test database.
const d = /albiz_test/.test(process.env.DATABASE_URL || "") ? describe : describe.skip;

d("Settings: muted and blocked lists, deactivating, changing the password (real Postgres)", () => {
  let prisma: any, sessions: typeof import("@/server/auth/sessions"), people: typeof import("./people");
  let routes: Record<string, any>;
  const stamp = Date.now();
  let counter = 0;
  const made: number[] = [];
  const PASSWORD = "Mango-River-Test-84";
  const NEW_PASSWORD = "Copper-Lantern-Walk-27";

  beforeAll(async () => {
    process.env.AUTH_CODE_SECRET = "test-secret";
    process.env.MOBILE_AUTH_SECRET = "test-mobile-secret-that-is-long-enough";
    process.env.PASSWORD_BREACH_CHECK = "off";
    ({ prisma } = await import("@/lib/prisma"));
    sessions = await import("@/server/auth/sessions");
    people = await import("./people");
    const r = (p: string) => import(`../../app/api/mobile/v1/${p}/route`);
    routes = {
      login: (await r("auth/login")).POST,
      refresh: (await r("auth/refresh")).POST,
      me: await r("me"),
      deleteCode: (await r("me/delete-code")).POST,
      muted: (await r("me/muted")).GET,
      blocked: (await r("me/blocked")).GET,
      deactivate: (await r("me/deactivate")).POST,
      password: (await r("me/password")).POST,
    };
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.auditLog.deleteMany({ where: { actorId: { in: made } } });
    await prisma.user.deleteMany({ where: { id: { in: made } } });
    await prisma.$disconnect();
  });
  beforeEach(() => {
    h.mail.length = 0;
    h.activity.length = 0;
  });

  async function call(route: string, method: string, o: { body?: unknown; token?: string; query?: string } = {}) {
    counter += 1;
    const request = new NextRequest(`https://albizmedia.com/api/test${o.query ? `?${o.query}` : ""}`, {
      method,
      headers: {
        "x-forwarded-for": `10.${(counter >> 8) % 250}.${counter % 250}.6`,
        "x-client-info": "app=Albiz; v=1.0.0; build=3; platform=ios; os=18.7; model=iPhone 15",
        ...(o.token ? { authorization: `Bearer ${o.token}` } : {}),
      },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    });
    const handler = typeof routes[route] === "function" ? routes[route] : routes[route][method];
    const response = await handler(request, { params: Promise.resolve({}) });
    const json = await response.json();
    return { status: response.status, data: json.data, code: json.error?.code, fields: json.error?.fields, json };
  }

  async function makeUser(extra: Record<string, unknown> = {}) {
    const { hashPassword } = await import("@/app/lib/auth-crypto");
    const n = ++counter;
    const user = await prisma.user.create({
      data: {
        name: `Person ${n}`, handle: `st${stamp}${n}`, email: `st${n}_${stamp}@x.test`,
        password: await hashPassword(PASSWORD), title: "", avatar: "", emailVerified: new Date(), ...extra,
      },
    });
    made.push(user.id);
    return user;
  }
  const signIn = (email: string, installationId = `install-${++counter}-s`, password = PASSWORD) =>
    call("login", "POST", { body: { email, password, installationId } });
  const sessionOf = async (email: string, installationId?: string) => (await signIn(email, installationId)).data.session;
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

  describe("muted and blocked people", () => {
    it("lists the people you muted, newest first, in pages, with the total on every page", async () => {
      const me = await makeUser();
      const [a, b, c] = [await makeUser({ title: "  Editor  ", verified: true }), await makeUser(), await makeUser()];
      const erased = await makeUser({ deletedAt: new Date(), deactivatedAt: new Date() });
      const someoneElse = await makeUser();
      await prisma.userMute.createMany({
        data: [
          { userId: me.id, mutedId: a.id, createdAt: minutesAgo(30) },
          { userId: me.id, mutedId: b.id, createdAt: minutesAgo(10) },
          { userId: me.id, mutedId: c.id, createdAt: minutesAgo(20) },
          { userId: me.id, mutedId: erased.id, createdAt: minutesAgo(5) },
          { userId: someoneElse.id, mutedId: a.id },
        ],
      });
      await prisma.blockedUser.create({ data: { blockerId: me.id, blockedId: c.id } }); // not a mute
      const token = (await sessionOf(me.email)).accessToken;

      const first = await call("muted", "GET", { token, query: "limit=2" });
      expect(first.status).toBe(200);
      expect(first.data.items.map((p: any) => p.id)).toEqual([b.id, c.id]);
      expect(first.data.total).toBe(3);
      expect(typeof first.data.nextCursor).toBe("string");

      const second = await call("muted", "GET", { token, query: `limit=2&cursor=${encodeURIComponent(first.data.nextCursor)}` });
      expect(second.data.items).toEqual([
        { id: a.id, name: a.name, handle: a.handle, avatarUrl: null, title: "Editor", verified: true, isPremium: false },
      ]);
      expect(second.data).toMatchObject({ nextCursor: null, total: 3 });

      expect((await call("muted", "GET", { token, query: "cursor=made-up.cursor" })).code).toBe("VALIDATION_FAILED");
      expect((await call("muted", "GET", { token, query: "limit=0" })).code).toBe("VALIDATION_FAILED");
      expect((await call("muted", "GET")).code).toBe("UNAUTHORIZED");
    });

    it("lists the people you blocked, not the ones who blocked you, and none when there are none", async () => {
      const me = await makeUser();
      const [a, b] = [await makeUser(), await makeUser()];
      const blocksMe = await makeUser();
      const erased = await makeUser({ deletedAt: new Date(), deactivatedAt: new Date() });
      await prisma.blockedUser.createMany({
        data: [
          { blockerId: me.id, blockedId: a.id, createdAt: minutesAgo(10) },
          { blockerId: me.id, blockedId: b.id, createdAt: minutesAgo(1) },
          { blockerId: me.id, blockedId: erased.id },
          { blockerId: blocksMe.id, blockedId: me.id },
        ],
      });
      const token = (await sessionOf(me.email)).accessToken;

      const list = await call("blocked", "GET", { token });
      expect(list.data.items.map((p: any) => p.id)).toEqual([b.id, a.id]);
      expect(list.data).toMatchObject({ nextCursor: null, total: 2 });

      const loner = await makeUser();
      const empty = await call("blocked", "GET", { token: (await sessionOf(loner.email)).accessToken });
      expect(empty.data).toEqual({ items: [], nextCursor: null, total: 0 });
      expect((await call("muted", "GET", { token: (await sessionOf(loner.email)).accessToken })).data.total).toBe(0);
    });
  });

  describe("deactivating", () => {
    it("needs the right password, then hides the account and ends every sign-in", async () => {
      const user = await makeUser();
      const viewer = await makeUser();
      const phone = await sessionOf(user.email, "install-aaaa");
      const tablet = await sessionOf(user.email, "install-bbbb");
      const browser = await sessions.createWebSession({ userId: user.id, sessionVersion: user.sessionVersion });
      await prisma.pushToken.create({ data: { userId: user.id, token: `t${stamp}${"x".repeat(30)}`, platform: "ios" } });

      const wrong = await call("deactivate", "POST", { token: phone.accessToken, body: { password: "wrong-wrong-wrong" } });
      expect([wrong.status, wrong.code, wrong.json.error.message]).toEqual([401, "INVALID_CREDENTIALS", "Wrong password."]);
      expect((await prisma.user.findUnique({ where: { id: user.id } })).deactivatedAt).toBeNull();

      const done = await call("deactivate", "POST", { token: phone.accessToken, body: { password: PASSWORD } });
      expect(done.status).toBe(200);
      expect(done.data).toEqual({ done: true });

      const row = await prisma.user.findUnique({ where: { id: user.id } });
      expect(row.deactivatedAt).not.toBeNull();
      expect(row.email).toMatch(new RegExp(`^deactivated_\\d+_${user.id}@temp\\.com$`));
      expect(row.originalEmail).toBe(user.email);
      expect(row.reactivationDate).toBeNull();
      expect(row.deletionScheduledAt).toBeNull();
      expect(row.deletedAt).toBeNull();
      expect(row.sessionVersion).toBe(user.sessionVersion + 1);
      expect(await prisma.userSession.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
      expect(await prisma.userSession.count({ where: { userId: user.id, revokedReason: "DEACTIVATED" } })).toBe(3);
      expect(await prisma.pushToken.count({ where: { userId: user.id } })).toBe(0);
      expect(h.activity).toContain("DEACTIVATE");

      // Signed out everywhere, and hidden from other people.
      expect((await call("me", "GET", { token: phone.accessToken })).code).toBe("SESSION_EXPIRED");
      expect((await call("me", "GET", { token: tablet.accessToken })).code).toBe("SESSION_EXPIRED");
      expect((await call("refresh", "POST", { body: { refreshToken: tablet.refreshToken } })).code).toBe("SESSION_EXPIRED");
      expect(await sessions.webSessionHasVersion(browser, row.sessionVersion)).toBe(false);
      await expect(people.getPerson(viewer.id, String(user.id))).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("is undone by signing in again with the real address", async () => {
      const user = await makeUser();
      const phone = await sessionOf(user.email);
      await call("deactivate", "POST", { token: phone.accessToken, body: { password: PASSWORD } });

      const back = await signIn(user.email);
      expect(back.status).toBe(200);
      expect(back.data.session.user.email).toBe(user.email);
      expect(back.data.session.deletionCancelled).toBe(false);

      const row = await prisma.user.findUnique({ where: { id: user.id } });
      expect(row).toMatchObject({ email: user.email, originalEmail: null, deactivatedAt: null, reactivationDate: null });
      expect((await call("me", "GET", { token: back.data.session.accessToken })).status).toBe(200);
      expect(h.activity).toContain("REACTIVATE");
    });

    it("asks accounts without a password for the emailed code", async () => {
      const social = await makeUser({ password: "" });
      const created = await sessions.createMobileSession({
        userId: social.id, sessionVersion: social.sessionVersion, installationId: "install-gggg",
        platform: "ios", client: null, ip: null,
      });
      const { signAccessToken } = await import("@/server/auth/tokens");
      const token = (await signAccessToken({ userId: social.id, sessionId: created.sessionId, sessionVersion: social.sessionVersion })).token;

      const wrong = await call("deactivate", "POST", { token, body: { code: "123456" } });
      expect([wrong.code, wrong.json.error.message]).toEqual(["INVALID_CREDENTIALS", "The code is wrong or has expired."]);
      expect((await call("deleteCode", "POST", { token })).data).toEqual({ sent: true });
      const code = h.mail.at(-1)!.subject.match(/^(\d{6}) /)![1];
      expect((await call("deactivate", "POST", { token, body: { code } })).data).toEqual({ done: true });
      expect((await prisma.user.findUnique({ where: { id: social.id } })).originalEmail).toBe(social.email);
    });

    it("lets staff deactivate their own account, as the website does", async () => {
      const admin = await makeUser({ role: "ADMIN" });
      const phone = await sessionOf(admin.email);
      expect((await call("deactivate", "POST", { token: phone.accessToken, body: { password: PASSWORD } })).data).toEqual({ done: true });
    });
  });

  describe("changing the password", () => {
    it("names the field that is wrong", async () => {
      const user = await makeUser();
      const { accessToken: token } = await sessionOf(user.email);
      const send = (body: unknown) => call("password", "POST", { token, body });

      const wrong = await send({ currentPassword: "wrong-wrong-wrong", newPassword: NEW_PASSWORD });
      expect([wrong.status, wrong.code]).toEqual([401, "INVALID_CREDENTIALS"]);
      expect(wrong.fields).toEqual({ currentPassword: "That's not your current password." });

      const same = await send({ currentPassword: PASSWORD, newPassword: PASSWORD });
      expect([same.status, same.code]).toEqual([400, "VALIDATION_FAILED"]);
      expect(same.fields).toEqual({ newPassword: "Choose a new password, not the one you use now." });

      expect((await send({ currentPassword: PASSWORD, newPassword: "short" })).fields).toEqual({ newPassword: "Password must be at least 8 characters" });
      expect((await send({ currentPassword: PASSWORD, newPassword: "Password123" })).fields).toEqual({ newPassword: "That password is too common. Please choose another." });
      expect((await send({ newPassword: NEW_PASSWORD })).fields).toHaveProperty("currentPassword");

      // Nothing changed, and nobody was signed out.
      expect((await signIn(user.email)).status).toBe(200);
      expect((await call("me", "GET", { token })).status).toBe(200);
    });

    it("saves it, keeps this phone signed in and signs out every other phone and browser", async () => {
      const user = await makeUser({ resetPasswordToken: "pending-reset", resetPasswordTokenExpiry: new Date(Date.now() + 3_600_000) });
      const phone = await sessionOf(user.email, "install-aaaa");
      const tablet = await sessionOf(user.email, "install-bbbb");
      const browser = await sessions.createWebSession({ userId: user.id, sessionVersion: user.sessionVersion });

      const done = await call("password", "POST", { token: phone.accessToken, body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD } });
      expect(done.status).toBe(200);
      expect(done.data).toEqual({ done: true });

      const row = await prisma.user.findUnique({ where: { id: user.id } });
      expect(row.sessionVersion).toBe(user.sessionVersion + 1);
      expect([row.resetPasswordToken, row.resetPasswordTokenExpiry]).toEqual([null, null]);

      // This phone: its access token is out of date (UNAUTHORIZED), one refresh gives a working one.
      expect((await call("me", "GET", { token: phone.accessToken })).code).toBe("UNAUTHORIZED");
      const renewed = await call("refresh", "POST", { body: { refreshToken: phone.refreshToken } });
      expect(renewed.status).toBe(200);
      expect((await call("me", "GET", { token: renewed.data.accessToken })).status).toBe(200);

      // Every other sign-in has ended, the browser's included.
      expect((await call("me", "GET", { token: tablet.accessToken })).code).toBe("SESSION_EXPIRED");
      expect((await call("refresh", "POST", { body: { refreshToken: tablet.refreshToken } })).code).toBe("SESSION_EXPIRED");
      expect(await sessions.webSessionHasVersion(browser, row.sessionVersion)).toBe(false);
      expect(await prisma.userSession.count({ where: { userId: user.id, revokedAt: null } })).toBe(1);

      // Only the new password signs in now.
      expect((await signIn(user.email, undefined, PASSWORD)).code).toBe("INVALID_CREDENTIALS");
      expect((await signIn(user.email, undefined, NEW_PASSWORD)).status).toBe(200);

      const log = await prisma.auditLog.findFirst({ where: { action: "AUTH_PASSWORD_CHANGE", actorId: user.id } });
      expect(log.meta).toEqual({ via: "mobile_settings" });
    });

    it("refuses accounts without a password", async () => {
      const social = await makeUser({ password: "" });
      const created = await sessions.createMobileSession({
        userId: social.id, sessionVersion: social.sessionVersion, installationId: "install-hhhh",
        platform: "ios", client: null, ip: null,
      });
      const { signAccessToken } = await import("@/server/auth/tokens");
      const token = (await signAccessToken({ userId: social.id, sessionId: created.sessionId, sessionVersion: social.sessionVersion })).token;
      const answer = await call("password", "POST", { token, body: { currentPassword: "anything", newPassword: NEW_PASSWORD } });
      expect([answer.status, answer.code]).toEqual([403, "FORBIDDEN"]);
    });
  });
});
