import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  mail: [] as { to: string; subject: string; html: string }[],
  deleted: [] as string[],
  deleteError: null as null | { statusCode: number },
}));
vi.mock("@/app/lib/email", () => ({ sendEmail: async (message: any) => void h.mail.push(message) }));
vi.mock("@/lib/activity-logger", () => ({ logActivity: () => {} }));
vi.mock("@/lib/admin-notifier", () => ({ notifyAdmin: () => {} }));
// Never touches real storage: the local .env points at the live container.
vi.mock("@/lib/blob-storage", () => ({
  blobStorageService: {
    isAvailable: true,
    extractBlobName: (url: string) => new URL(url).pathname.split("/").slice(2).join("/"),
    resolveMediaUrl: (value: string | null) => value,
    deleteFile: async (name: string) => {
      if (h.deleteError) throw h.deleteError;
      h.deleted.push(name);
    },
  },
}));

// Refuses to run unless pointed at the disposable test database.
const d = /albiz_test/.test(process.env.DATABASE_URL || "") ? describe : describe.skip;

d("sessions list, deleting an account and its erasure (real Postgres)", () => {
  let prisma: any, sessions: typeof import("@/server/auth/sessions"), deletion: typeof import("./account-deletion");
  let list: typeof import("./session-list");
  let routes: Record<string, any>;
  const stamp = Date.now();
  let counter = 0;
  const made: number[] = [];
  const PASSWORD = "Mango-River-Test-84";

  beforeAll(async () => {
    process.env.AUTH_CODE_SECRET = "test-secret";
    process.env.MOBILE_AUTH_SECRET = "test-mobile-secret-that-is-long-enough";
    process.env.PASSWORD_BREACH_CHECK = "off";
    ({ prisma } = await import("@/lib/prisma"));
    sessions = await import("@/server/auth/sessions");
    deletion = await import("./account-deletion");
    list = await import("./session-list");
    routes = {
      login: (await import("../../app/api/mobile/v1/auth/login/route")).POST,
      refresh: (await import("../../app/api/mobile/v1/auth/refresh/route")).POST,
      me: (await import("../../app/api/mobile/v1/me/route")),
      deleteCode: (await import("../../app/api/mobile/v1/me/delete-code/route")).POST,
      sessions: (await import("../../app/api/mobile/v1/me/sessions/route")).GET,
      session: (await import("../../app/api/mobile/v1/me/sessions/[id]/route")).DELETE,
      revokeAll: (await import("../../app/api/mobile/v1/me/sessions/revoke-all/route")).POST,
      enable2fa: (await import("../../app/api/mobile/v1/me/2fa/enable/route")).POST,
      confirm2fa: (await import("../../app/api/mobile/v1/me/2fa/confirm/route")).POST,
      disable2fa: (await import("../../app/api/mobile/v1/me/2fa/disable/route")).POST,
    };
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.message.deleteMany({ where: { senderId: { in: made } } });
    await prisma.user.deleteMany({ where: { id: { in: made } } });
    await prisma.$disconnect();
  });
  beforeEach(() => {
    h.mail.length = 0;
    h.deleted.length = 0;
    h.deleteError = null;
  });

  async function call(route: string, method: string, body?: unknown, headers: Record<string, string> = {}, params = {}) {
    counter += 1;
    const request = new NextRequest("https://albizmedia.com/api/test", {
      method,
      headers: {
        "x-forwarded-for": `10.${(counter >> 8) % 250}.${counter % 250}.2`,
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

  async function makeUser(extra: Record<string, unknown> = {}) {
    const { hashPassword } = await import("@/app/lib/auth-crypto");
    const n = ++counter;
    const user = await prisma.user.create({
      data: {
        name: "Test Person", handle: `a${stamp}${n}`, email: `a${n}_${stamp}@x.test`,
        password: await hashPassword(PASSWORD), title: "", avatar: "", emailVerified: new Date(), ...extra,
      },
    });
    made.push(user.id);
    return user;
  }
  const signIn = (email: string, installationId = "install-0001", password = PASSWORD) =>
    call("login", "POST", { email, password, installationId });
  const lastCode = () => h.mail.at(-1)!.subject.match(/^(\d{6}) /)![1];

  describe("active sessions", () => {
    it("lists devices, puts this one first, and signs another out", async () => {
      const user = await makeUser();
      const phone = (await signIn(user.email, "install-aaaa")).data.session;
      const tablet = (await signIn(user.email, "install-bbbb")).data.session;

      const seen = (await call("sessions", "GET", undefined, as(phone.accessToken))).data;
      expect(seen).toHaveLength(2);
      expect(seen[0]).toMatchObject({ current: true, platform: "ios", deviceModel: "iPhone 15", appVersion: "1.0.0" });
      expect(seen[1].current).toBe(false);

      const other = seen[1].id;
      expect((await call("session", "DELETE", undefined, as(phone.accessToken), { id: other })).data).toEqual({ done: true });
      expect((await call("me", "GET", undefined, as(tablet.accessToken))).code).toBe("SESSION_EXPIRED");
      expect((await call("sessions", "GET", undefined, as(phone.accessToken))).data).toHaveLength(1);
      expect((await call("session", "DELETE", undefined, as(phone.accessToken), { id: other })).code).toBe("NOT_FOUND");
      expect((await call("session", "DELETE", undefined, as(phone.accessToken), { id: seen[0].id })).code).toBe("VALIDATION_FAILED");
    });

    it("does not touch the sessions of another person", async () => {
      const mine = await makeUser();
      const theirs = await makeUser();
      const me = (await signIn(mine.email)).data.session;
      const them = (await signIn(theirs.email)).data.session;
      const theirId = (await call("sessions", "GET", undefined, as(them.accessToken))).data[0].id;
      expect((await call("session", "DELETE", undefined, as(me.accessToken), { id: theirId })).code).toBe("NOT_FOUND");
      expect((await call("sessions", "GET", undefined, as(them.accessToken))).data).toHaveLength(1);
    });

    it("signs out all others but keeps this phone signed in", async () => {
      const user = await makeUser();
      const phone = (await signIn(user.email, "install-aaaa")).data.session;
      const tablet = (await signIn(user.email, "install-bbbb")).data.session;
      const browser = await sessions.createWebSession({ userId: user.id, sessionVersion: user.sessionVersion, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0 Safari/537.36" });

      expect((await call("revokeAll", "POST", undefined, as(phone.accessToken))).data).toEqual({ done: true });

      // The old access token is out of date; a refresh gives a working one.
      expect((await call("me", "GET", undefined, as(phone.accessToken))).code).toBe("UNAUTHORIZED");
      const renewed = await call("refresh", "POST", { refreshToken: phone.refreshToken });
      expect(renewed.status).toBe(200);
      expect((await call("me", "GET", undefined, as(renewed.data.accessToken))).status).toBe(200);

      expect((await call("me", "GET", undefined, as(tablet.accessToken))).code).toBe("SESSION_EXPIRED");
      expect((await call("refresh", "POST", { refreshToken: tablet.refreshToken })).code).toBe("SESSION_EXPIRED");
      expect(await sessions.webSessionHasVersion(browser, user.sessionVersion + 1)).toBe(false);
      expect((await call("sessions", "GET", undefined, as(renewed.data.accessToken))).data).toHaveLength(1);
    });

    it("keeps the web browser that asked, and refuses an old cookie to take the new version (bug 43)", async () => {
      const user = await makeUser();
      const current = await sessions.createWebSession({ userId: user.id, sessionVersion: user.sessionVersion });
      await sessions.createWebSession({ userId: user.id, sessionVersion: user.sessionVersion });

      expect(await list.revokeOtherSessions(user.id, current)).toEqual({ keptCurrent: true });
      const version = (await prisma.user.findUnique({ where: { id: user.id } })).sessionVersion;
      expect(version).toBe(user.sessionVersion + 1);
      expect(await sessions.webSessionHasVersion(current, version)).toBe(true); // may update()

      // A cookie from before sessions were recorded has no id, so it cannot take the new version.
      expect(await sessions.webSessionHasVersion(undefined, version)).toBe(false);
      // Neither can a recorded session that was ended, nor one issued for an older version.
      await sessions.endSession(current, "LOGOUT");
      expect(await sessions.webSessionHasVersion(current, version)).toBe(false);
      const stale = await sessions.createWebSession({ userId: user.id, sessionVersion: user.sessionVersion });
      expect(await sessions.webSessionHasVersion(stale, version)).toBe(false);
    });

    it("cannot keep a current browser that has no record, and says so", async () => {
      const user = await makeUser();
      expect(await list.revokeOtherSessions(user.id, null)).toEqual({ keptCurrent: false });
    });
  });

  describe("two-factor settings", () => {
    it("switches on with the emailed code and off with the password", async () => {
      const user = await makeUser();
      const { accessToken } = (await signIn(user.email)).data.session;
      expect((await call("enable2fa", "POST", undefined, as(accessToken))).data).toEqual({ sent: true });
      const code = lastCode();
      expect((await call("confirm2fa", "POST", { code: code === "000000" ? "111111" : "000000" }, as(accessToken))).code).toBe("CODE_INVALID");
      expect((await call("confirm2fa", "POST", { code }, as(accessToken))).data).toEqual({ done: true });
      expect((await call("enable2fa", "POST", undefined, as(accessToken))).code).toBe("VALIDATION_FAILED");

      expect((await call("disable2fa", "POST", { password: "wrong-wrong-wrong" }, as(accessToken))).code).toBe("INVALID_CREDENTIALS");
      expect((await call("disable2fa", "POST", { password: PASSWORD }, as(accessToken))).data).toEqual({ done: true });
      expect((await prisma.user.findUnique({ where: { id: user.id } })).twoFactorEnabled).toBe(false);
    });
  });

  describe("deleting the account", () => {
    it("needs the right password, then hides the account and ends every sign-in", async () => {
      const user = await makeUser();
      const phone = (await signIn(user.email, "install-aaaa")).data.session;
      await signIn(user.email, "install-bbbb");

      expect((await call("me", "DELETE", { password: "wrong-wrong-wrong" }, as(phone.accessToken))).code).toBe("INVALID_CREDENTIALS");
      expect((await prisma.user.findUnique({ where: { id: user.id } })).deactivatedAt).toBeNull();

      const result = await call("me", "DELETE", { password: PASSWORD, reason: "Not using anymore" }, as(phone.accessToken));
      expect(result.status).toBe(200);
      const days = (new Date(result.data.deletionAt).getTime() - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(29.9);
      expect(days).toBeLessThan(30.1);

      const row = await prisma.user.findUnique({ where: { id: user.id } });
      expect(row.deactivatedAt).not.toBeNull();
      expect(row.email).toBe(user.email); // kept, so signing in finds it
      expect(row.deletedAt).toBeNull();
      expect(row.sessionVersion).toBe(user.sessionVersion + 1);
      expect(await prisma.userSession.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
      expect((await call("me", "GET", undefined, as(phone.accessToken))).code).toBe("SESSION_EXPIRED");
      expect(h.mail.at(-1)!.subject).toMatch(/will be deleted on/);
    });

    it("is cancelled by signing in, and the app is told", async () => {
      const user = await makeUser();
      const phone = (await signIn(user.email)).data.session;
      await call("me", "DELETE", { password: PASSWORD }, as(phone.accessToken));

      const back = await signIn(user.email, "install-cccc");
      expect(back.data.session.deletionCancelled).toBe(true);
      const row = await prisma.user.findUnique({ where: { id: user.id } });
      expect([row.deactivatedAt, row.deletionScheduledAt]).toEqual([null, null]);
      expect((await signIn(user.email, "install-dddd")).data.session.deletionCancelled).toBe(false);
    });

    it("asks accounts without a password for an emailed code", async () => {
      const social = await makeUser({ password: "" });
      const created = await sessions.createMobileSession({
        userId: social.id, sessionVersion: social.sessionVersion, installationId: "install-gggg",
        platform: "ios", client: null, ip: null,
      });
      const { signAccessToken } = await import("@/server/auth/tokens");
      const token = (await signAccessToken({ userId: social.id, sessionId: created.sessionId, sessionVersion: social.sessionVersion })).token;

      expect((await call("me", "DELETE", { code: "123456" }, as(token))).code).toBe("INVALID_CREDENTIALS");
      expect((await call("deleteCode", "POST", undefined, as(token))).data).toEqual({ sent: true });
      const code = lastCode();
      const done = await call("me", "DELETE", { code }, as(token));
      expect(done.status).toBe(200);
      expect((await call("me", "DELETE", { code }, as(token))).code).toBe("SESSION_EXPIRED"); // and the code was single use
    });

    it("does not let admin, editor or uploader accounts delete themselves", async () => {
      for (const role of ["ADMIN", "EDITOR", "UPLOADER"]) {
        const user = await makeUser({ role });
        const phone = (await signIn(user.email)).data.session;
        expect((await call("me", "DELETE", { password: PASSWORD }, as(phone.accessToken))).code).toBe("FORBIDDEN");
        expect((await prisma.user.findUnique({ where: { id: user.id } })).deactivatedAt).toBeNull();
      }
    });
  });

  describe("erasing after the wait", () => {
    async function content(owner: any, other: any) {
      const post = await prisma.post.create({ data: { userId: owner.id, type: "POST", date: "today", content: "mine" } });
      const theirPost = await prisma.post.create({ data: { userId: other.id, type: "POST", date: "today", content: "theirs" } });
      await prisma.postComment.create({ data: { postId: post.id, userId: other.id, text: "on mine" } });
      await prisma.postComment.create({ data: { postId: theirPost.id, userId: owner.id, text: "by me" } });
      await prisma.postLike.create({ data: { postId: theirPost.id, userId: owner.id } });
      await prisma.savedPost.create({ data: { postId: theirPost.id, userId: owner.id } });
      await prisma.userFollow.createMany({ data: [{ followerId: owner.id, followingId: other.id }, { followerId: other.id, followingId: owner.id }] });
      await prisma.story.create({ data: { userId: owner.id, imageUrl: "x", expiresAt: new Date(Date.now() + 86_400_000) } });
      await prisma.short.create({ data: { userId: owner.id, title: "s", videoUrl: `users/${owner.id}/videos/v.mp4`, thumbnailUrl: `users/${owner.id}/posts/t.jpg` } });
      await prisma.activityLog.create({ data: { eventType: "SIGNIN", userId: owner.id, userName: "Test Person", handle: owner.handle } });

      // One chat, stored once for each person.
      const mine = await prisma.conversation.create({ data: { participantId: owner.id, userId: other.id, lastMessage: "hi", time: "10:00" } });
      const theirs = await prisma.conversation.create({ data: { participantId: other.id, userId: owner.id, lastMessage: "hi", time: "10:00" } });
      const attachment = `users/${owner.id}/messages/kept.png`;
      for (const [conversationId, fromMe] of [[mine.id, true], [theirs.id, false]] as const) {
        await prisma.message.create({ data: { conversationId, fromMe, text: "hello", time: "10:00", senderId: owner.id, attachmentUrl: attachment } });
      }
      await prisma.message.create({ data: { conversationId: theirs.id, fromMe: true, text: "reply", time: "10:01", senderId: other.id } });
      await prisma.message.create({ data: { conversationId: mine.id, fromMe: false, text: "reply", time: "10:01", senderId: other.id } });
      return { post, theirPost, theirs, attachment };
    }

    async function waiting(owner: any) {
      await prisma.user.update({
        where: { id: owner.id },
        data: { deactivatedAt: new Date(), deletionScheduledAt: new Date(Date.now() - 60_000), role: "NORMAL" },
      });
    }

    it("empties the account, removes what it did, and keeps what others still see", async () => {
      const owner = await makeUser({ bio: "about me", location: "Dubai", customDomain: `d${stamp}.example.com`, twoFactorEnabled: true, publicKey: "KEY" });
      const other = await makeUser();
      const kept = await content(owner, other);
      await prisma.blobInfo.create({ data: { blobName: `users/${owner.id}/posts/a.jpg`, container: "c", filename: "my-private-name.jpg", contentType: "image/jpeg", size: 1, source: "posts", uploadedBy: owner.id } });
      await prisma.user.update({ where: { id: owner.id }, data: { avatar: "users/424242/avatar/not-mine.png" } }); // someone else's folder
      await waiting(owner);

      expect(await deletion.purgeAccount(owner.id)).toBe(true);

      const row = await prisma.user.findUnique({ where: { id: owner.id } });
      expect(row).toMatchObject({
        name: "Albiz user", handle: `deleted-${owner.id}`, email: `deleted-${owner.id}@deleted.invalid`,
        password: "", avatar: "", bio: null, location: null, customDomain: null, twoFactorEnabled: false, role: "NORMAL",
        deletionScheduledAt: null, publicKey: "KEY",
      });
      expect(row.deletedAt).not.toBeNull();
      expect(row.deactivatedAt).not.toBeNull(); // stays hidden

      // Gone: own content with what hangs on it, own activity on others' content, relationships.
      expect(await prisma.post.count({ where: { userId: owner.id } })).toBe(0);
      expect(await prisma.postComment.count({ where: { postId: kept.post.id } })).toBe(0);
      expect(await prisma.postComment.count({ where: { userId: owner.id } })).toBe(0);
      expect(await prisma.postLike.count({ where: { userId: owner.id } })).toBe(0);
      expect(await prisma.savedPost.count({ where: { userId: owner.id } })).toBe(0);
      expect(await prisma.userFollow.count({ where: { OR: [{ followerId: owner.id }, { followingId: owner.id }] } })).toBe(0);
      expect(await prisma.story.count({ where: { userId: owner.id } })).toBe(0);
      expect(await prisma.short.count({ where: { userId: owner.id } })).toBe(0);
      expect(await prisma.userSession.count({ where: { userId: owner.id } })).toBe(0);

      // The other person's own content is untouched.
      expect(await prisma.post.count({ where: { id: kept.theirPost.id } })).toBe(1);

      // The chat: own copy gone; the other copy keeps what was sent, now from "Albiz user".
      expect(await prisma.conversation.count({ where: { participantId: owner.id } })).toBe(0);
      const theirCopy = await prisma.message.findMany({ where: { conversationId: kept.theirs.id }, orderBy: { id: "asc" } });
      expect(theirCopy.map((m: any) => [m.text, m.senderId])).toEqual([["hello", owner.id], ["reply", other.id]]);
      expect(theirCopy[0].attachmentUrl).toBe(kept.attachment);

      // The log stays, without the name.
      const log = await prisma.activityLog.findFirst({ where: { userId: owner.id } });
      expect(log).toMatchObject({ userName: "Albiz user", handle: null });

      // Files are queued, only from folders this person owns.
      const job = await prisma.job.findFirst({ where: { type: "delete-account-files", payload: { path: ["userId"], equals: owner.id } } });
      expect([...job.payload.files].sort()).toEqual(
        [`users/${owner.id}/posts/a.jpg`, `users/${owner.id}/posts/t.jpg`, `users/${owner.id}/videos/v.mp4`].sort(),
      );
      expect(job.payload.files).not.toContain("users/424242/avatar/not-mine.png");

      // Signing in with the old details no longer works.
      expect((await signIn(owner.email)).code).toBe("INVALID_CREDENTIALS");
    });

    it("leaves an account alone that is not due, signed in again, or staff", async () => {
      const early = await makeUser();
      await prisma.user.update({ where: { id: early.id }, data: { deactivatedAt: new Date(), deletionScheduledAt: new Date(Date.now() + 86_400_000) } });
      expect(await deletion.purgeAccount(early.id)).toBe(false);

      const back = await makeUser();
      await waiting(back);
      await prisma.user.update({ where: { id: back.id }, data: { deactivatedAt: null, deletionScheduledAt: null } }); // signed in
      expect(await deletion.purgeAccount(back.id)).toBe(false);

      const staff = await makeUser();
      await waiting(staff);
      await prisma.user.update({ where: { id: staff.id }, data: { role: "ADMIN" } });
      await deletion.purgeDueAccounts(1000);
      expect((await prisma.user.findUnique({ where: { id: staff.id } })).deletedAt).toBeNull();
      expect((await prisma.user.findUnique({ where: { id: early.id } })).name).toBe("Test Person");
    });

    it("erases each due account once, and a second run does nothing", async () => {
      const owner = await makeUser();
      await waiting(owner);
      expect(await deletion.purgeDueAccounts(1000)).toBeGreaterThanOrEqual(1);
      expect(await deletion.purgeAccount(owner.id)).toBe(false);
    });
  });

  describe("removing the files", () => {
    const files = (userId: number) => [`users/${userId}/posts/a.jpg`, `users/${userId}/messages/kept.png`, `users/${userId}/posts/gone.jpg`];

    it("deletes them, but not one that another person still shows", async () => {
      const owner = await makeUser();
      const other = await makeUser();
      const chat = await prisma.conversation.create({ data: { participantId: other.id, userId: owner.id, lastMessage: "x", time: "1" } });
      await prisma.message.create({ data: { conversationId: chat.id, fromMe: false, text: "p", time: "1", senderId: owner.id, attachmentUrl: files(owner.id)[1] } });
      for (const blobName of files(owner.id)) {
        await prisma.blobInfo.create({ data: { blobName, container: "c", filename: "secret.jpg", contentType: "image/jpeg", size: 1, source: "posts", uploadedBy: owner.id } });
      }

      await deletion.deleteAccountFiles({ userId: owner.id, files: files(owner.id) });

      expect(h.deleted.sort()).toEqual([files(owner.id)[0], files(owner.id)[2]].sort());
      const rows = await prisma.blobInfo.findMany({ where: { uploadedBy: owner.id }, orderBy: { blobName: "asc" } });
      expect(rows.filter((r: any) => r.deletedAt).map((r: any) => r.filename)).toEqual(["deleted", "deleted"]);
    });

    it("treats a file that is already gone as done, and retries other failures", async () => {
      const owner = await makeUser();
      h.deleteError = { statusCode: 404 };
      await expect(deletion.deleteAccountFiles({ userId: owner.id, files: [`users/${owner.id}/posts/x.jpg`] })).resolves.toBeUndefined();
      h.deleteError = { statusCode: 500 };
      await expect(deletion.deleteAccountFiles({ userId: owner.id, files: [`users/${owner.id}/posts/y.jpg`] })).rejects.toThrow(/could not be deleted/);
    });
  });
});
