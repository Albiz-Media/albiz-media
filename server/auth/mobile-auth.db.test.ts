import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ mail: [] as { to: string; subject: string; html: string }[], webSession: null as any }));
vi.mock("@/app/lib/email", () => ({ sendEmail: async (message: any) => void h.mail.push(message) }));
vi.mock("@/lib/activity-logger", () => ({ logActivity: () => {} }));
vi.mock("@/lib/admin-notifier", () => ({ notifyAdmin: () => {} }));
vi.mock("@/auth", () => ({ auth: async () => h.webSession }));

// Refuses to run unless pointed at the disposable test database.
const d = /albiz_test/.test(process.env.DATABASE_URL || "") ? describe : describe.skip;

d("mobile sign-in and sessions (real Postgres)", () => {
  let prisma: any, sessions: typeof import("./sessions"), webAuth: typeof import("@/app/lib/auth");
  let routes: Record<string, any>;
  const stamp = Date.now();
  let counter = 0;
  const PASSWORD = "Mango-River-Test-84";

  beforeAll(async () => {
    process.env.AUTH_CODE_SECRET = "test-secret";
    process.env.MOBILE_AUTH_SECRET = "test-mobile-secret-that-is-long-enough";
    process.env.PASSWORD_BREACH_CHECK = "off";
    ({ prisma } = await import("@/lib/prisma"));
    sessions = await import("./sessions");
    webAuth = await import("@/app/lib/auth");
    routes = {
      register: (await import("../../app/api/mobile/v1/auth/register/route")).POST,
      verifyEmail: (await import("../../app/api/mobile/v1/auth/verify-email/route")).POST,
      resendCode: (await import("../../app/api/mobile/v1/auth/resend-code/route")).POST,
      login: (await import("../../app/api/mobile/v1/auth/login/route")).POST,
      verify2fa: (await import("../../app/api/mobile/v1/auth/2fa/verify/route")).POST,
      resend2fa: (await import("../../app/api/mobile/v1/auth/2fa/resend/route")).POST,
      refresh: (await import("../../app/api/mobile/v1/auth/refresh/route")).POST,
      logout: (await import("../../app/api/mobile/v1/auth/logout/route")).POST,
      forgot: (await import("../../app/api/mobile/v1/auth/forgot-password/route")).POST,
      me: (await import("../../app/api/mobile/v1/me/route")).GET,
      webLogin: (await import("../../app/api/auth/login/route")).POST,
      webReset: (await import("../../app/api/auth/reset-password/route")).POST,
    };
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.user.deleteMany({ where: { OR: [{ email: { contains: `${stamp}` } }, { originalEmail: { contains: `${stamp}` } }] } });
    await prisma.$disconnect();
  });
  beforeEach(() => {
    h.mail.length = 0;
    h.webSession = null;
  });

  // Every call gets its own address, so one test cannot use up another's limits.
  async function call(route: string, body?: unknown, headers: Record<string, string> = {}) {
    counter += 1;
    const request = new NextRequest("https://albizmedia.com/api/test", {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "x-forwarded-for": `10.${(counter >> 8) % 250}.${counter % 250}.1`,
        "x-client-info": "app=Albiz; v=1.0.0; build=3; platform=ios; os=18.7; model=iPhone 15",
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const response = await routes[route](request, { params: Promise.resolve({}) });
    const json = await response.json();
    return { status: response.status, headers: response.headers, data: json.data, code: json.error?.code, json };
  }
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const me = (accessToken: string) => call("me", undefined, bearer(accessToken));
  const lastCode = () => h.mail.at(-1)!.subject.match(/^(\d{6}) /)![1];
  const wrongFor = (code: string) => (code === "000000" ? "111111" : "000000");

  async function makeUser(extra: Record<string, unknown> = {}) {
    const { hashPassword } = await import("@/app/lib/auth-crypto");
    const n = ++counter;
    return prisma.user.create({
      data: {
        name: "Test", handle: `t${stamp}${n}`, email: `t${n}_${stamp}@x.test`,
        password: await hashPassword(PASSWORD), title: "", avatar: "", emailVerified: new Date(), ...extra,
      },
    });
  }
  const signIn = (email: string, password = PASSWORD, installationId = "install-0001") =>
    call("login", { email, password, installationId });
  const sessionOf = async (userId: number) =>
    prisma.userSession.findFirst({ where: { userId }, orderBy: { createdAt: "desc" } });

  describe("sign-up", () => {
    it("registers, emails a code, and signs in once it is confirmed", async () => {
      const email = `new_${stamp}@x.test`;
      const registered = await call("register", { name: "New Person", email: ` ${email.toUpperCase()} `, password: PASSWORD });
      expect(registered.status).toBe(201);
      expect(registered.data).toEqual({ email });
      expect(h.mail.at(-1)!.to).toBe(email);
      const code = lastCode();

      expect((await signIn(email)).code).toBe("EMAIL_NOT_VERIFIED");
      expect((await call("verifyEmail", { email, code: wrongFor(code), installationId: "install-0001" })).code).toBe("CODE_INVALID");
      const verified = await call("verifyEmail", { email, code, installationId: "install-0001" });
      expect(verified.status).toBe(200);
      expect(verified.data.user.email).toBe(email);
      expect((await me(verified.data.accessToken)).data.name).toBe("New Person");

      const again = await call("register", { name: "New Person", email, password: PASSWORD });
      expect([again.status, again.code]).toEqual([409, "EMAIL_TAKEN"]);
      expect((await call("verifyEmail", { email, code, installationId: "install-0001" })).code).toBe("CODE_INVALID");
    });

    it("resends a code, and says the same thing for an unknown address", async () => {
      const user = await makeUser({ emailVerified: null });
      expect((await call("resendCode", { email: user.email })).data).toEqual({ sent: true });
      expect(h.mail).toHaveLength(1);
      expect((await call("resendCode", { email: `nobody_${stamp}@x.test` })).data).toEqual({ sent: true });
      expect(h.mail).toHaveLength(1);
    });

    it("names a weak password", async () => {
      const result = await call("register", { name: "A", email: `weak_${stamp}@x.test`, password: "short" });
      expect(result.status).toBe(400);
      expect(result.json.error.fields).toHaveProperty("password");
    });
  });

  describe("sign-in", () => {
    it("gives one answer for a wrong password, an unknown address and a Google-only account", async () => {
      const user = await makeUser();
      const social = await makeUser({ password: "" });
      for (const attempt of [signIn(user.email, "nope-nope-nope"), signIn(`no_${stamp}@x.test`), signIn(social.email)]) {
        const result = await attempt;
        expect([result.status, result.code]).toEqual([401, "INVALID_CREDENTIALS"]);
      }
      expect((await call("forgot", { email: social.email })).data).toEqual({ sent: true });
      expect(h.mail.at(-1)!.to).toBe(social.email);
    });

    it("stops repeated guesses at one account", async () => {
      const user = await makeUser();
      for (let i = 0; i < 10; i++) await signIn(user.email, "nope-nope-nope");
      const blocked = await signIn(user.email);
      expect([blocked.status, blocked.code]).toEqual([429, "RATE_LIMITED"]);
      expect(blocked.headers.get("Retry-After")).toBeTruthy();
    });

    it("refuses a banned account", async () => {
      const user = await makeUser({ banned: true });
      expect((await signIn(user.email)).code).toBe("ACCOUNT_BANNED");
    });

    it("needs to know the platform", async () => {
      const user = await makeUser();
      const result = await call("login", { email: user.email, password: PASSWORD, installationId: "install-0001" }, { "x-client-info": "" });
      expect(result.code).toBe("VALIDATION_FAILED");
    });

    it("records the phone, and replaces the session of the same install", async () => {
      const user = await makeUser();
      const first = await signIn(user.email);
      const second = await signIn(user.email);
      const other = await signIn(user.email, PASSWORD, "install-0002");
      expect((await me(first.data.session.accessToken)).code).toBe("SESSION_EXPIRED");
      expect((await me(second.data.session.accessToken)).status).toBe(200);
      expect((await me(other.data.session.accessToken)).status).toBe(200);
      expect(await sessionOf(user.id)).toMatchObject({
        platform: "ios", deviceModel: "iPhone 15", osVersion: "18.7", appVersion: "1.0.0", build: 3,
      });
    });

    const deactivated = async (extra: Record<string, unknown> = {}) => {
      const n = ++counter;
      const email = `gone${n}_${stamp}@x.test`;
      return makeUser({
        email: `deactivated_${n}_${stamp}@temp.com`, originalEmail: email, deactivatedAt: new Date(), ...extra,
      });
    };

    it("brings a deactivated account back", async () => {
      const user = await deactivated();
      const result = await signIn(user.originalEmail);
      expect(result.data.session.user.email).toBe(user.originalEmail);
      expect((await prisma.user.findUnique({ where: { id: user.id } })).deactivatedAt).toBeNull();
    });

    // Bug 36: the password alone must not bring it back when two-factor is on.
    it.each([["app", "login"], ["web", "webLogin"]])(
      "keeps it deactivated until the %s two-factor code is given",
      async (_label, route) => {
        const user = await deactivated({ twoFactorEnabled: true });
        const email = user.originalEmail;
        const stored = () => prisma.user.findUnique({ where: { id: user.id } });
        const body = { email, password: PASSWORD, installationId: "install-0001" };

        const first = await call(route, body);
        expect(first.status).toBe(200);
        expect(h.mail.at(-1)!.to).toBe(email); // not the placeholder address
        expect((await stored()).deactivatedAt).not.toBeNull();

        const second =
          route === "login"
            ? await call("verify2fa", { challengeToken: first.data.challengeToken, code: lastCode(), installationId: "install-0001" })
            : await call(route, { ...body, twoFactorCode: lastCode() });
        expect(second.status).toBe(200);
        expect(await stored()).toMatchObject({ email, originalEmail: null, deactivatedAt: null });
      },
    );
  });

  describe("two-factor", () => {
    it("signs in only with the right code, once", async () => {
      const user = await makeUser({ twoFactorEnabled: true });
      const first = await signIn(user.email);
      expect(first.data).toMatchObject({ twoFactorRequired: true, email: user.email, session: null });
      const { challengeToken } = first.data;
      const code = lastCode();
      const verify = (value: string) => call("verify2fa", { challengeToken, code: value, installationId: "install-0001" });

      expect((await me(challengeToken)).code).toBe("UNAUTHORIZED");
      expect((await verify(wrongFor(code))).code).toBe("CODE_INVALID");
      expect((await verify(code)).data.accessToken).toBeTruthy();
      expect((await verify(code)).code).toBe("CODE_INVALID");
    });

    it("limits how many codes are sent", async () => {
      const user = await makeUser({ twoFactorEnabled: true });
      const { challengeToken } = (await signIn(user.email)).data;
      expect((await call("resend2fa", { challengeToken })).data).toEqual({ sent: true });
      expect((await call("resend2fa", { challengeToken })).data).toEqual({ sent: true });
      expect((await call("resend2fa", { challengeToken })).code).toBe("RATE_LIMITED");
    });

    it("is cancelled by a password change after the first step", async () => {
      const user = await makeUser({ twoFactorEnabled: true });
      const { challengeToken } = (await signIn(user.email)).data;
      await prisma.user.update({ where: { id: user.id }, data: { sessionVersion: { increment: 1 } } });
      const result = await call("verify2fa", { challengeToken, code: lastCode(), installationId: "install-0001" });
      expect(result.code).toBe("SESSION_EXPIRED");
    });
  });

  describe("staying signed in", () => {
    const signedIn = async () => {
      const user = await makeUser();
      return { user, ...(await signIn(user.email)).data.session };
    };
    const refresh = (refreshToken: string) => call("refresh", { refreshToken });
    // Pretend the 30 seconds have passed.
    const age = (userId: number) =>
      prisma.mobileRefreshToken.updateMany({
        where: { session: { userId }, usedAt: { not: null } },
        data: { usedAt: new Date(Date.now() - 31_000) },
      });

    it("swaps the refresh token for a new pair", async () => {
      const { refreshToken } = await signedIn();
      const next = await refresh(refreshToken);
      expect(next.status).toBe(200);
      expect(next.data.refreshToken).not.toBe(refreshToken);
      expect((await me(next.data.accessToken)).status).toBe(200);
      expect((await refresh(next.data.refreshToken)).status).toBe(200);
    });

    it("allows two at once and a repeat within 30 seconds", async () => {
      const { refreshToken } = await signedIn();
      const both = await Promise.all([refresh(refreshToken), refresh(refreshToken)]);
      expect(both.map((r) => r.status)).toEqual([200, 200]);
      expect((await refresh(refreshToken)).status).toBe(200);
    });

    it("ends the session when an old token comes back later", async () => {
      const { user, refreshToken } = await signedIn();
      const next = (await refresh(refreshToken)).data;
      await age(user.id);
      expect((await refresh(refreshToken)).code).toBe("SESSION_EXPIRED");
      expect((await refresh(next.refreshToken)).code).toBe("SESSION_EXPIRED");
      expect((await me(next.accessToken)).code).toBe("SESSION_EXPIRED");
      expect((await sessionOf(user.id)).revokedReason).toBe("REFRESH_REUSE");
    });

    it("refuses an expired or unknown token", async () => {
      const { user, refreshToken } = await signedIn();
      await prisma.mobileRefreshToken.updateMany({ where: { session: { userId: user.id } }, data: { expiresAt: new Date(Date.now() - 1000) } });
      expect((await refresh(refreshToken)).code).toBe("SESSION_EXPIRED");
      expect((await refresh("x".repeat(43))).code).toBe("SESSION_EXPIRED");
    });

    it("logout ends the session, and can be sent again", async () => {
      const { accessToken, refreshToken } = await signedIn();
      expect((await call("logout", { refreshToken })).data).toEqual({ done: true });
      expect((await call("logout", { refreshToken })).data).toEqual({ done: true });
      expect((await me(accessToken)).code).toBe("SESSION_EXPIRED");
      expect((await refresh(refreshToken)).code).toBe("SESSION_EXPIRED");
    });

    it("applies a ban at once", async () => {
      const { user, accessToken, refreshToken } = await signedIn();
      await prisma.user.update({ where: { id: user.id }, data: { banned: true } });
      expect((await me(accessToken)).code).toBe("ACCOUNT_BANNED");
      expect((await refresh(refreshToken)).code).toBe("ACCOUNT_BANNED");
    });

    it.each([
      ["a forced sign-out", (id: number) => webAuth.invalidateUserSessions(id)],
      ["deactivation", (id: number) => sessions.endAllSessions(id, "DEACTIVATED")],
    ])("ends every session on %s, and removes push tokens", async (_label, end) => {
      const { user, accessToken, refreshToken } = await signedIn();
      await prisma.pushToken.create({ data: { userId: user.id, token: `push-${user.id}` } });
      await end(user.id);
      expect((await me(accessToken)).code).toBe("SESSION_EXPIRED");
      expect((await refresh(refreshToken)).code).toBe("SESSION_EXPIRED");
      expect(await prisma.pushToken.count({ where: { userId: user.id } })).toBe(0);
    });

    it("ends every session on a password reset", async () => {
      const { user, accessToken } = await signedIn();
      await call("forgot", { email: user.email });
      const token = h.mail.at(-1)!.html.match(/token=([0-9a-f]+)/)![1];
      expect((await call("webReset", { token, password: "Another-Long-Pass-91" })).status).toBe(200);
      expect((await me(accessToken)).code).toBe("SESSION_EXPIRED");
      expect((await sessionOf(user.id)).revokedReason).toBe("PASSWORD_RESET");
    });

    it("never takes a web cookie", async () => {
      const result = await call("me", undefined, { cookie: "authjs.session-token=anything" });
      expect(result.code).toBe("UNAUTHORIZED");
    });
  });

  describe("web sessions", () => {
    const AGENT = "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/140.0 Safari/537.36";
    const as = (user: any, sessionId?: string) => {
      h.webSession = { user: { id: String(user.id), sessionVersion: user.sessionVersion, sessionId } };
    };

    it("is refused on the next request once ended", async () => {
      const user = await makeUser();
      const sessionId = await sessions.createWebSession({ userId: user.id, sessionVersion: 1, userAgent: AGENT, ip: "1.2.3.4" });
      expect(await sessionOf(user.id)).toMatchObject({ platform: "web", browser: "Chrome", osVersion: "Windows", ip: "1.2.3.4" });

      as(user, sessionId);
      expect((await webAuth.getAuthUser())?.id).toBe(user.id);
      await sessions.endSession(sessionId, "USER_REVOKED");
      expect(await webAuth.getAuthUser()).toBeNull();
      expect(await sessions.isWebSessionLive(sessionId)).toBe(false);
    });

    it("refuses another person's session id", async () => {
      const [user, other] = [await makeUser(), await makeUser()];
      const sessionId = await sessions.createWebSession({ userId: other.id, sessionVersion: 1 });
      as(user, sessionId);
      expect(await webAuth.getAuthUser()).toBeNull();
    });

    it("keeps sign-ins from before sessions were recorded", async () => {
      const user = await makeUser();
      as(user);
      expect((await webAuth.getAuthUser())?.id).toBe(user.id);
    });
  });
});
