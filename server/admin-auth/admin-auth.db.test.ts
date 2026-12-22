import { NextRequest } from "next/server";
import { SignJWT } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ mail: [] as { to: string; subject: string; html: string }[], web: null as any, later: [] as Promise<unknown>[] }));
vi.mock("@/app/lib/email", () => ({ sendEmail: async (message: any) => void h.mail.push(message) }));
vi.mock("@/auth", () => ({ auth: async () => h.web }));
// `after()` only works inside a real request; here the work is collected so a test can wait for it.
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (work: () => unknown) => void h.later.push(Promise.resolve(work())) }));

// Refuses to run unless pointed at the disposable test database.
const d = /albiz_test/.test(process.env.DATABASE_URL || "") ? describe : describe.skip;

d("admin sign-in, cookie and sessions (real Postgres)", () => {
  let prisma: any;
  let routes: Record<string, any>;
  let guard: typeof import("./guard");
  let session: typeof import("./session");
  let config: typeof import("./config");
  const stamp = Date.now();
  let counter = 0;
  const PASSWORD = "Mango-River-Test-84";
  const COOKIE = "__Host-albiz-admin-session";
  const ORIGIN = "https://admin.albiz.test";

  beforeAll(async () => {
    process.env.AUTH_CODE_SECRET = "test-secret";
    process.env.ADMIN_AUTH_SECRET = "admin-test-secret-that-is-long-enough-123";
    ({ prisma } = await import("@/lib/prisma"));
    guard = await import("./guard");
    session = await import("./session");
    config = await import("./config");
    routes = {
      signIn: (await import("../../app/api/admin/auth/sign-in/route")).POST,
      code: (await import("../../app/api/admin/auth/code/route")).POST,
      resend: (await import("../../app/api/admin/auth/resend/route")).POST,
      signOut: (await import("../../app/api/admin/auth/sign-out/route")).POST,
      state: (await import("../../app/api/admin/auth/session/route")).GET,
      forgot: (await import("../../app/api/admin/auth/forgot-password/route")).POST,
      reset: (await import("../../app/api/admin/auth/reset-password/route")).POST,
    };
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.user.deleteMany({ where: { email: { contains: `${stamp}` } } });
    await prisma.$disconnect();
  });
  beforeEach(() => {
    h.mail.length = 0;
    h.web = null;
    h.later.length = 0;
  });

  async function makeUser(extra: Record<string, unknown> = {}) {
    const { hashPassword } = await import("@/app/lib/auth-crypto");
    const n = ++counter;
    return prisma.user.create({
      data: {
        name: "Admin Test", handle: `a${stamp}${n}`, email: `a${n}_${stamp}@x.test`, password: await hashPassword(PASSWORD),
        title: "", avatar: "", emailVerified: new Date(), role: "ADMIN", ...extra,
      },
    });
  }

  /** Every call comes from its own address, so one test cannot use up another's limits. */
  function req(path: string, init: { method?: string; body?: unknown; cookie?: string | null; headers?: Record<string, string>; ip?: string } = {}) {
    const method = init.method ?? "POST";
    counter += 1;
    return new NextRequest(`${ORIGIN}${path}`, {
      method,
      headers: {
        host: "admin.albiz.test",
        origin: ORIGIN,
        "x-forwarded-proto": "https",
        "x-forwarded-for": init.ip ?? `10.${(counter >> 8) % 250}.${counter % 250}.7`,
        "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0 Safari/537.36",
        ...(init.cookie ? { cookie: init.cookie } : {}),
        ...init.headers,
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  }
  const cookieFrom = (res: Response) => {
    const raw = res.headers.get("set-cookie");
    const m = raw?.match(new RegExp(`${COOKIE}=([^;]*)`));
    return m && m[1] ? `${COOKIE}=${m[1]}` : null;
  };
  const lastCode = () => h.mail.at(-1)!.subject.match(/^(\d{6}) /)![1];
  const wrong = (code: string) => (code === "000000" ? "111111" : "000000");
  const signIn = (email: string, password = PASSWORD, ip?: string) => routes.signIn(req("/api/admin/auth/sign-in", { body: { email, password }, ip }));

  /** An admin with two-step on, fully signed in. */
  async function fullSession(extra: Record<string, unknown> = {}) {
    const user = await makeUser({ twoFactorEnabled: true, ...extra });
    const first = await (await signIn(user.email)).json();
    const res = await routes.code(req("/api/admin/auth/code", { body: { challenge: first.challenge, code: lastCode() } }));
    expect(res.status).toBe(200);
    return { user, cookie: cookieFrom(res)! };
  }
  const check = (cookie: string | null) => guard.requireAdminCookie(req("/api/admin/x", { method: "GET", cookie }));
  const settled = () => Promise.all(h.later.splice(0));

  describe("password step", () => {
    it("an admin with two-step on gets a code by email and no session yet", async () => {
      const user = await makeUser({ twoFactorEnabled: true });
      const res = await signIn(user.email);
      const body = await res.json();
      expect(res.status).toBe(200);
      expect(body).toMatchObject({ next: "code", emailSent: true });
      expect(body.maskedEmail).toMatch(/^a\*+@x\.test$/);
      expect(cookieFrom(res)).toBeNull();
      expect(h.mail).toHaveLength(1);
      expect(h.mail[0].to).toBe(user.email);
    });

    it("every kind of wrong answers the same: unknown email, wrong password, not an admin, banned, unverified", async () => {
      const admin = await makeUser();
      const editor = await makeUser({ role: "EDITOR" });
      const banned = await makeUser({ banned: true });
      const unverified = await makeUser({ emailVerified: null });
      const attempts = [
        signIn(`nobody_${stamp}@x.test`),
        signIn(admin.email, "wrong-password"),
        signIn(editor.email),
        signIn(banned.email),
        signIn(unverified.email),
      ];
      const answers = await Promise.all((await Promise.all(attempts)).map(async (r) => ({ status: r.status, body: await r.json(), cookie: cookieFrom(r) })));
      for (const a of answers) {
        expect(a.status).toBe(401);
        expect(a.cookie).toBeNull();
      }
      expect(new Set(answers.map((a) => JSON.stringify(a.body))).size).toBe(1);
      expect(h.mail).toHaveLength(0);
    });

    it("refuses malformed bodies", async () => {
      for (const body of [undefined, {}, { email: 5, password: "x" }, { email: "a@b.c", password: "x".repeat(2000) }]) {
        const res = await routes.signIn(req("/api/admin/auth/sign-in", { body }));
        expect(res.status).toBe(401);
      }
    });

    it("counts the tries left, then pauses after the 5th wrong password, even from other addresses", async () => {
      const admin = await makeUser();
      const left: unknown[] = [];
      for (let i = 0; i < 4; i++) left.push((await (await signIn(admin.email, "wrong", `172.16.${i}.1`)).json()).triesLeft);
      expect(left).toEqual([4, 3, 2, 1]);

      const fifth = await signIn(admin.email, "wrong", "172.16.50.1");
      const body = await fifth.json();
      expect(fifth.status).toBe(429);
      expect(body).toMatchObject({ reason: "paused" });
      expect(body.retryAfterSeconds).toBeGreaterThan(290);
      expect(body.retryAfterSeconds).toBeLessThanOrEqual(300);
      expect(fifth.headers.get("retry-after")).toBe(String(body.retryAfterSeconds));
      expect(body.pausedUntil).toBeGreaterThan(Date.now());

      // paused: even the right password waits, and it makes no session and sends no code
      const right = await signIn(admin.email, PASSWORD, "172.16.99.1");
      expect(right.status).toBe(429);
      expect(cookieFrom(right)).toBeNull();
    });

    it("a paused email does not stop other emails", async () => {
      const a = await makeUser();
      const b = await makeUser();
      for (let i = 0; i < 5; i++) await signIn(a.email, "wrong");
      expect((await signIn(a.email)).status).toBe(429);
      expect((await signIn(b.email)).status).toBe(200);
    });

    it("pauses an email that is not an admin's in exactly the same way (nothing to learn from it)", async () => {
      const ghost = `nobody_${stamp}_${++counter}@x.test`;
      const bodies: unknown[] = [];
      for (let i = 0; i < 5; i++) bodies.push(await (await signIn(ghost, "wrong")).json());
      expect(bodies.slice(0, 4).map((b: any) => b.triesLeft)).toEqual([4, 3, 2, 1]);
      expect((bodies[4] as any).reason).toBe("paused");
    });

    it("a correct password clears the count", async () => {
      const admin = await makeUser();
      for (let i = 0; i < 3; i++) await signIn(admin.email, "wrong");
      expect((await signIn(admin.email)).status).toBe(200);
      expect((await (await signIn(admin.email, "wrong")).json()).triesLeft).toBe(4);
    });

    it("limits one address that tries many emails", async () => {
      let last = 0;
      for (let i = 0; i < 32; i++) last = (await signIn(`many_${i}_${stamp}@x.test`, "wrong", "172.31.0.9")).status;
      expect(last).toBe(429);
    });
  });

  describe("code step", () => {
    it("a wrong code is refused, the right one makes a full session", async () => {
      const user = await makeUser({ twoFactorEnabled: true });
      const { challenge } = await (await signIn(user.email)).json();
      const code = lastCode();
      const bad = await routes.code(req("/api/admin/auth/code", { body: { challenge, code: wrong(code) } }));
      expect(bad.status).toBe(401);
      expect(cookieFrom(bad)).toBeNull();
      const good = await routes.code(req("/api/admin/auth/code", { body: { challenge, code } }));
      expect(good.status).toBe(200);
      const cookie = cookieFrom(good)!;
      expect(cookie).toBeTruthy();
      const raw = good.headers.get("set-cookie")!;
      expect(raw).toMatch(/HttpOnly/);
      expect(raw).toMatch(/SameSite=Strict/);
      expect(raw).toMatch(/Secure/);
      expect(raw).toMatch(/Path=\//);
      expect(raw).not.toMatch(/Domain=/i);
      expect((await check(cookie)).error).toBeNull();
    });

    it("a code works once", async () => {
      const user = await makeUser({ twoFactorEnabled: true });
      const { challenge } = await (await signIn(user.email)).json();
      const code = lastCode();
      expect((await routes.code(req("/api/admin/auth/code", { body: { challenge, code } }))).status).toBe(200);
      expect((await routes.code(req("/api/admin/auth/code", { body: { challenge, code } }))).status).toBe(401);
    });

    it("a forged, expired or other-purpose challenge is refused", async () => {
      const user = await makeUser({ twoFactorEnabled: true });
      await signIn(user.email);
      const code = lastCode();
      const sign = (secret: string, audience: string, exp: number) =>
        new SignJWT({ uid: user.id }).setProtectedHeader({ alg: "HS256" }).setIssuer("albiz-admin").setAudience(audience).setExpirationTime(exp).sign(new TextEncoder().encode(secret));
      const now = Math.floor(Date.now() / 1000);
      const tokens = [
        await sign("some-other-secret-that-is-long-enough-xx", "admin-challenge", now + 600),
        await sign(process.env.ADMIN_AUTH_SECRET!, "admin-challenge", now - 10),
        await sign(process.env.ADMIN_AUTH_SECRET!, "admin-session", now + 600), // a session token is not a challenge
        "garbage",
      ];
      for (const challenge of tokens) {
        expect((await routes.code(req("/api/admin/auth/code", { body: { challenge, code } }))).status).toBe(401);
      }
    });

    it("limits wrong codes", async () => {
      const user = await makeUser({ twoFactorEnabled: true });
      const { challenge } = await (await signIn(user.email)).json();
      const code = lastCode();
      const statuses: number[] = [];
      for (let i = 0; i < 13; i++) statuses.push((await routes.code(req("/api/admin/auth/code", { body: { challenge, code: wrong(code) } }))).status);
      expect(statuses.at(-1)).toBe(429);
      expect((await routes.code(req("/api/admin/auth/code", { body: { challenge, code } }))).status).toBe(429);
    });

    it("can send the code again, at most 3 times", async () => {
      const user = await makeUser({ twoFactorEnabled: true });
      const { challenge } = await (await signIn(user.email)).json();
      const sent: boolean[] = [];
      for (let i = 0; i < 4; i++) sent.push((await (await routes.resend(req("/api/admin/auth/resend", { body: { challenge } }))).json()).emailSent);
      expect(sent).toEqual([true, true, false, false]); // the sign-in itself was the first of 3
      expect((await routes.resend(req("/api/admin/auth/resend", { body: { challenge: "nope" } }))).status).toBe(401);
    });
  });

  describe("an admin who has not turned on two-step verification (like users: optional)", () => {
    it("goes straight in with the password and gets a full session for 7 days", async () => {
      const user = await makeUser();
      const res = await signIn(user.email);
      expect(await res.json()).toEqual({ next: "done" });
      expect(h.mail).toHaveLength(0);
      const cookie = cookieFrom(res)!;
      expect((await check(cookie)).error).toBeNull();
      expect(res.headers.get("set-cookie")).toMatch(/Max-Age=604800/);
      const row = await prisma.userSession.findFirst({ where: { userId: user.id, platform: "admin" } });
      expect(row.expiresAt.getTime() - Date.now()).toBeGreaterThan(6.9 * 24 * 3600_000);
      const state = await (await routes.state(req("/api/admin/auth/session", { method: "GET", cookie }))).json();
      expect(state).toMatchObject({ state: "signed-in", user: { email: user.email, twoFactorEnabled: false } });
    });

    it("an admin who turned it on is still asked for the code", async () => {
      const protectedAdmin = await makeUser({ twoFactorEnabled: true });
      expect((await (await signIn(protectedAdmin.email)).json()).next).toBe("code");
    });
  });

  describe("forgot password, on the admin address", () => {
    const forgot = (email: unknown, ip?: string) => routes.forgot(req("/api/admin/auth/forgot-password", { body: { email }, ip }));
    const resetCall = (body: unknown, ip?: string) => routes.reset(req("/api/admin/auth/reset-password", { body, ip }));
    const linkTokenOf = (mail: { html: string }) => mail.html.match(/\/admin\/reset-password\?token=([0-9a-f]{64})/)![1];
    const NEW_PASSWORD = "Violet-Harbor-Quiet-51";

    async function requestLink(email: string) {
      const res = await forgot(email);
      await settled();
      return res;
    }

    it("emails an admin a link on the admin address and answers the same as for anyone else", async () => {
      const admin = await makeUser();
      const stranger = await makeUser({ role: "NORMAL" });
      const answers = [];
      for (const email of [admin.email, stranger.email, `nobody_${stamp}@x.test`]) {
        const res = await requestLink(email);
        answers.push({ status: res.status, body: await res.json() });
      }
      expect(new Set(answers.map((a) => JSON.stringify(a))).size).toBe(1);
      expect(answers[0]).toEqual({ status: 200, body: { success: true } });
      expect(h.mail).toHaveLength(1); // only the admin got one
      expect(h.mail[0].to).toBe(admin.email);
      expect(h.mail[0].subject).toBe("Reset your Albiz admin password");
      expect(h.mail[0].html).toContain("/admin/reset-password?token=");
      expect(h.mail[0].html).not.toContain("/auth/reset-password");
    });

    it("stores only the hash of the link", async () => {
      const admin = await makeUser();
      await requestLink(admin.email);
      const token = linkTokenOf(h.mail[0]);
      const row = await prisma.user.findUnique({ where: { id: admin.id } });
      expect(row.resetPasswordToken).toMatch(/^sha256:/);
      expect(row.resetPasswordToken).not.toContain(token);
      expect(row.resetPasswordTokenExpiry.getTime() - Date.now()).toBeGreaterThan(55 * 60_000);
    });

    it("sends no link to a banned admin, and no more than 3 an hour to one address", async () => {
      const banned = await makeUser({ banned: true });
      await requestLink(banned.email);
      expect(h.mail).toHaveLength(0);
      const admin = await makeUser();
      for (let i = 0; i < 5; i++) await requestLink(admin.email);
      expect(h.mail).toHaveLength(3);
    });

    it("limits one address to 5 requests in 15 minutes and refuses empty or foreign-origin requests", async () => {
      const results: number[] = [];
      for (let i = 0; i < 6; i++) results.push((await forgot(`x${i}_${stamp}@x.test`, "172.30.0.5")).status);
      expect(results).toEqual([200, 200, 200, 200, 200, 429]);
      expect((await forgot("")).status).toBe(400);
      expect((await forgot(7)).status).toBe(400);
      const foreign = await routes.forgot(req("/api/admin/auth/forgot-password", { body: { email: "a@b.c" }, headers: { origin: "https://www.albiz.test" } }));
      expect(foreign.status).toBe(403);
    });

    it("the link says whether it is good, without a password", async () => {
      const admin = await makeUser();
      await requestLink(admin.email);
      const token = linkTokenOf(h.mail[0]);
      expect(await (await resetCall({ token })).json()).toEqual({ valid: true });
      const bad = await resetCall({ token: "0".repeat(64) });
      expect(bad.status).toBe(400);
      expect((await bad.json()).reason).toBe("link");
      expect((await resetCall({ token: { $ne: "x" } })).status).toBe(400);
      expect((await resetCall({})).status).toBe(400);
    });

    it("sets the new password, ends every session, lifts the pause and uses the link up", async () => {
      const admin = await makeUser();
      const { cookie } = await (async () => { const r = await signIn(admin.email); return { cookie: cookieFrom(r)! }; })();
      expect((await check(cookie)).error).toBeNull();
      for (let i = 0; i < 5; i++) await signIn(admin.email, "wrong"); // paused now
      expect((await signIn(admin.email)).status).toBe(429);

      await requestLink(admin.email);
      const token = linkTokenOf(h.mail[0]);
      const res = await resetCall({ token, password: NEW_PASSWORD });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ success: true });

      expect((await check(cookie)).error?.status).toBe(401); // old session ended
      expect((await signIn(admin.email, PASSWORD)).status).toBe(401); // old password no longer works
      const fresh = await signIn(admin.email, NEW_PASSWORD);
      expect(fresh.status).toBe(200); // no pause left
      expect(cookieFrom(fresh)).toBeTruthy();

      const again = await resetCall({ token, password: "Another-Fine-Password-77" });
      expect(again.status).toBe(400);
      expect((await again.json()).reason).toBe("link");
      const row = await prisma.user.findUnique({ where: { id: admin.id } });
      expect(row.resetPasswordToken).toBeNull();
      const audit = await prisma.auditLog.findFirst({ where: { actorId: admin.id, action: "AUTH_PASSWORD_CHANGE" } });
      expect(audit).toBeTruthy();
    });

    it("rejects a weak or common password but keeps the link usable", async () => {
      const admin = await makeUser();
      await requestLink(admin.email);
      const token = linkTokenOf(h.mail[0]);
      for (const password of ["short", "password123", 12345678, ""]) {
        const res = await resetCall({ token, password });
        expect(res.status, String(password)).toBe(400);
      }
      expect((await (await resetCall({ token, password: "short" })).json()).reason).toBe("password");
      expect((await resetCall({ token, password: NEW_PASSWORD })).status).toBe(200);
    });

    it("refuses an expired link, and a link that belongs to a non-admin", async () => {
      const admin = await makeUser();
      await requestLink(admin.email);
      const token = linkTokenOf(h.mail[0]);
      await prisma.user.update({ where: { id: admin.id }, data: { resetPasswordTokenExpiry: new Date(Date.now() - 1000) } });
      const expired = await resetCall({ token, password: NEW_PASSWORD });
      expect(expired.status).toBe(400);
      expect((await expired.json()).reason).toBe("link");

      // a website reset link of a normal user cannot be used here
      const { hashResetToken } = await import("@/lib/reset-token");
      const normal = await makeUser({ role: "NORMAL", resetPasswordToken: hashResetToken("a".repeat(64)), resetPasswordTokenExpiry: new Date(Date.now() + 600_000) });
      const res = await resetCall({ token: "a".repeat(64), password: NEW_PASSWORD });
      expect(res.status).toBe(400);
      expect((await res.json()).reason).toBe("link");
      expect((await prisma.user.findUnique({ where: { id: normal.id } })).sessionVersion).toBe(1);
    });

    it("two tabs cannot both use one link", async () => {
      const admin = await makeUser();
      await requestLink(admin.email);
      const token = linkTokenOf(h.mail[0]);
      const results = await Promise.all([resetCall({ token, password: NEW_PASSWORD }), resetCall({ token, password: "Second-Tab-Password-33" })]);
      expect(results.map((r: Response) => r.status).sort()).toEqual([200, 400]);
    });

    it("limits tries per address and refuses a foreign origin", async () => {
      const codes: number[] = [];
      for (let i = 0; i < 22; i++) codes.push((await resetCall({ token: "0".repeat(64), password: NEW_PASSWORD }, "172.30.0.6")).status);
      expect(codes.at(-1)).toBe(429);
      const foreign = await routes.reset(req("/api/admin/auth/reset-password", { body: { token: "x" }, headers: { origin: "https://www.albiz.test" } }));
      expect(foreign.status).toBe(403);
    });
  });

  describe("what the cookie is worth", () => {
    it("is checked against the database on every request", async () => {
      const { user, cookie } = await fullSession();
      expect((await check(cookie)).error).toBeNull();

      // ended session
      const row = await prisma.userSession.findFirst({ where: { userId: user.id, platform: "admin" } });
      await prisma.userSession.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
      expect((await check(cookie)).error?.status).toBe(401);
    });

    it("stops when the account changes: demoted, banned, password or session version changed", async () => {
      for (const change of [{ role: "EDITOR" }, { banned: true }, { sessionVersion: { increment: 1 } }]) {
        const { user, cookie } = await fullSession();
        expect((await check(cookie)).error).toBeNull();
        await prisma.user.update({ where: { id: user.id }, data: change });
        expect((await check(cookie)).error?.status, JSON.stringify(change)).toBe(401);
      }
    });

    it("stops when the 7 days have run out, but not when the admin was simply away", async () => {
      const a = await fullSession();
      const rowA = await prisma.userSession.findFirst({ where: { userId: a.user.id, platform: "admin" } });
      await prisma.userSession.update({ where: { id: rowA.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      expect((await check(a.cookie)).error?.status).toBe(401);

      const b = await fullSession();
      const rowB = await prisma.userSession.findFirst({ where: { userId: b.user.id, platform: "admin" } });
      await prisma.userSession.update({ where: { id: rowB.id }, data: { lastUsedAt: new Date(Date.now() - 3 * 24 * 3600_000) } }); // away for 3 days: no idle sign-out
      expect((await check(b.cookie)).error).toBeNull();
    });

    it("keeps `lastUsedAt` fresh while the admin works", async () => {
      const { user, cookie } = await fullSession();
      const row = await prisma.userSession.findFirst({ where: { userId: user.id, platform: "admin" } });
      await prisma.userSession.update({ where: { id: row.id }, data: { lastUsedAt: new Date(Date.now() - 10 * 60_000) } });
      await check(cookie);
      const after = await prisma.userSession.findUnique({ where: { id: row.id } });
      expect(Date.now() - after.lastUsedAt.getTime()).toBeLessThan(30_000);
    });

    it("rejects forged cookies: another key, a website token, no signature, a changed session id", async () => {
      const { user, cookie } = await fullSession();
      const real = cookie.split("=")[1];
      const forged = await new SignJWT({ sid: "x", uid: user.id, sv: 1, stage: "full" })
        .setProtectedHeader({ alg: "HS256" }).setIssuer("albiz-admin").setAudience("admin-session").setExpirationTime("1h")
        .sign(new TextEncoder().encode("some-other-secret-that-is-long-enough-xx"));
      const unsigned = [real.split(".")[0], real.split(".")[1], ""].join(".");
      const tampered = real.split(".").map((p, i) => (i === 1 ? Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, "base64url").toString()), uid: user.id + 1 })).toString("base64url") : p)).join(".");
      for (const value of [forged, unsigned, tampered, "garbage", "a.b.c"]) {
        expect((await check(`${COOKIE}=${value}`)).error?.status, value.slice(0, 20)).toBe(401);
      }
    });

    it("a session token for ANOTHER user's session row is refused", async () => {
      const a = await fullSession();
      const b = await fullSession();
      const rowB = await prisma.userSession.findFirst({ where: { userId: b.user.id, platform: "admin" } });
      const crossed = await new SignJWT({ sid: rowB.id, uid: a.user.id, sv: 1, stage: "full" })
        .setProtectedHeader({ alg: "HS256" }).setIssuer("albiz-admin").setAudience("admin-session").setExpirationTime("1h")
        .sign(new TextEncoder().encode(process.env.ADMIN_AUTH_SECRET!));
      expect((await check(`${COOKIE}=${crossed}`)).error?.status).toBe(401);
    });

    it("is not accepted from a plain (non-__Host-) cookie over HTTPS", async () => {
      const { cookie } = await fullSession();
      const plain = cookie.replace("__Host-", "");
      expect((await check(plain)).error?.status).toBe(401);
    });

    it("works over plain http locally with the plain cookie name", async () => {
      const user = await makeUser({ twoFactorEnabled: true });
      const local = (path: string, body: unknown, cookie?: string) =>
        new NextRequest(`http://localhost:3000${path}`, { method: "POST", headers: { host: "localhost:3000", origin: "http://localhost:3000", ...(cookie ? { cookie } : {}), "x-forwarded-for": "10.9.9.9" }, body: JSON.stringify(body) });
      const first = await (await routes.signIn(local("/api/admin/auth/sign-in", { email: user.email, password: PASSWORD }))).json();
      const res = await routes.code(local("/api/admin/auth/code", { challenge: first.challenge, code: lastCode() }));
      const raw = res.headers.get("set-cookie")!;
      expect(raw).toMatch(/^albiz-admin-session=/);
      expect(raw).not.toMatch(/Secure/);
      const value = raw.split(";")[0];
      const ok = await guard.requireAdminCookie(new NextRequest("http://localhost:3000/api/admin/x", { headers: { host: "localhost:3000", cookie: value } }));
      expect(ok.error).toBeNull();
    });

    it("the website's session is NOT an admin session, even for an ADMIN", async () => {
      const user = await makeUser({ twoFactorEnabled: true });
      h.web = { user: { id: String(user.id), role: "ADMIN", sessionVersion: 1 } };
      expect((await check(null)).error?.status).toBe(401);
    });

    it("per-admin call limits apply when asked for", async () => {
      const { cookie } = await fullSession();
      const limited = { name: `t${stamp}`, perMinute: 2 };
      const run = () => guard.requireAdminCookie(req("/api/admin/x", { method: "GET", cookie }), { limit: limited });
      expect((await run()).error).toBeNull();
      expect((await run()).error).toBeNull();
      expect((await run()).error?.status).toBe(429);
    });
  });

  describe("state, sign-out and where requests come from", () => {
    it("reports signed-out, then signed-in with the person, and sign-out ends it at once", async () => {
      expect(await (await routes.state(req("/api/admin/auth/session", { method: "GET" }))).json()).toMatchObject({ state: "signed-out" });
      const { user, cookie } = await fullSession();
      expect(await (await routes.state(req("/api/admin/auth/session", { method: "GET", cookie }))).json()).toMatchObject({ state: "signed-in", user: { id: user.id, email: user.email } });
      const out = await routes.signOut(req("/api/admin/auth/sign-out", { cookie }));
      expect(out.status).toBe(200);
      expect(out.headers.get("set-cookie")).toMatch(/Max-Age=0/);
      expect((await check(cookie)).error?.status).toBe(401);
      expect(await (await routes.state(req("/api/admin/auth/session", { method: "GET", cookie }))).json()).toMatchObject({ state: "signed-out" });
    });

    it("shows up in the account's session list as an admin session and ends with 'sign out everywhere'", async () => {
      const { user, cookie } = await fullSession();
      const { listSessions } = await import("@/server/services/session-list");
      const list = await listSessions(user.id, null);
      expect(list.some((s) => s.platform === "admin")).toBe(true);
      const { endAllSessions } = await import("@/server/auth/sessions");
      await endAllSessions(user.id, "FORCED");
      expect((await check(cookie)).error?.status).toBe(401);
    });

    it("refuses changes that come from another origin, or from a browser page that is not ours", async () => {
      const { cookie } = await fullSession();
      const post = (headers: Record<string, string>) => guard.requireAdminCookie(req("/api/admin/x", { method: "POST", cookie, headers }));
      expect((await post({ origin: "https://www.albiz.test" })).error?.status).toBe(403);
      expect((await post({ origin: "https://admin.albiz.test.evil.com" })).error?.status).toBe(403);
      expect((await post({ origin: "null" })).error?.status).toBe(403);
      expect((await post({ origin: ORIGIN })).error).toBeNull();
      const noOrigin = (site?: string) => {
        const r = req("/api/admin/x", { method: "POST", cookie, headers: site ? { "sec-fetch-site": site } : {} });
        r.headers.delete("origin");
        return guard.requireAdminCookie(r);
      };
      expect((await noOrigin("same-site")).error?.status).toBe(403);
      expect((await noOrigin("cross-site")).error?.status).toBe(403);
      expect((await noOrigin("same-origin")).error).toBeNull();
      expect((await noOrigin()).error).toBeNull(); // a script or curl: no victim cookie rides along
      // reading is never blocked by origin
      expect((await guard.requireAdminCookie(req("/api/admin/x", { method: "GET", cookie, headers: { origin: "https://www.albiz.test" } }))).error).toBeNull();
    });

    it("the sign-in routes refuse a foreign origin too", async () => {
      const user = await makeUser();
      const res = await routes.signIn(req("/api/admin/auth/sign-in", { body: { email: user.email, password: PASSWORD }, headers: { origin: "https://www.albiz.test" } }));
      expect(res.status).toBe(403);
    });
  });

  describe("the website routes the admin screens share (upload, editors) accept the admin cookie", () => {
    const asUser = async (cookie: string | null, init: { method?: string; headers?: Record<string, string> } = {}) => {
      const { getAuthUser } = await import("@/app/lib/auth");
      return getAuthUser(req("/api/upload", { method: init.method ?? "POST", cookie, headers: init.headers }));
    };

    it("gives the signed-in admin, and nobody for a missing, ended or foreign-origin request", async () => {
      const { user, cookie } = await fullSession();
      expect((await asUser(cookie))?.id).toBe(user.id);
      expect(await asUser(null)).toBeNull();
      expect(await asUser(cookie, { headers: { origin: "https://www.albiz.test" } })).toBeNull();
      expect((await asUser(cookie, { method: "GET", headers: { origin: "https://www.albiz.test" } }))?.id).toBe(user.id); // reading is not blocked

      await prisma.user.update({ where: { id: user.id }, data: { role: "EDITOR" } });
      expect(await asUser(cookie)).toBeNull(); // demoted at once
    });

    it("the website and phone-API containers ignore the admin cookie; the admin and unsplit ones accept it", async () => {
      const { user, cookie } = await fullSession();
      const saved = process.env.PORTAL;
      try {
        for (const portal of ["web", "api"]) {
          process.env.PORTAL = portal;
          expect(await asUser(cookie), portal).toBeNull();
        }
        for (const portal of ["admin", "all", undefined]) {
          if (portal === undefined) delete process.env.PORTAL;
          else process.env.PORTAL = portal;
          expect((await asUser(cookie))?.id, String(portal)).toBe(user.id);
        }
      } finally {
        if (saved === undefined) delete process.env.PORTAL;
        else process.env.PORTAL = saved;
      }
    });

    it("a website session still works as before", async () => {
      const user = await makeUser({ twoFactorEnabled: true });
      h.web = { user: { id: String(user.id), role: "ADMIN", sessionVersion: user.sessionVersion } };
      expect((await asUser(null))?.id).toBe(user.id);
    });
  });

  it("without any admin key configured nobody can sign in or use a cookie (production-like)", async () => {
    const saved = { s: process.env.ADMIN_AUTH_SECRET, n: process.env.PORTAL };
    delete process.env.ADMIN_AUTH_SECRET;
    process.env.PORTAL = "admin";
    try {
      expect(() => config.adminSecret()).toThrow();
      const user = await makeUser({ twoFactorEnabled: true });
      await expect(signIn(user.email).then((r: Response) => r.json())).rejects.toThrow();
    } finally {
      process.env.ADMIN_AUTH_SECRET = saved.s;
      if (saved.n === undefined) delete process.env.PORTAL;
      else process.env.PORTAL = saved.n;
    }
  });
});
