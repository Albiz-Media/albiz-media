import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ mail: [] as { to: string; subject: string; html: string }[], web: null as any }));
vi.mock("@/app/lib/email", () => ({ sendEmail: async (message: any) => void h.mail.push(message) }));
vi.mock("@/auth", () => ({ auth: async () => h.web }));

// Refuses to run unless pointed at the disposable test database.
const d = /albiz_test/.test(process.env.DATABASE_URL || "") ? describe : describe.skip;

d("admin account: turning two-step verification on and off (real Postgres)", () => {
  let prisma: any;
  let routes: Record<string, any>;
  const stamp = Date.now();
  let counter = 0;
  const PASSWORD = "Mango-River-Test-84";
  const COOKIE = "__Host-albiz-admin-session";
  const ORIGIN = "https://admin.albiz.test";

  beforeAll(async () => {
    process.env.AUTH_CODE_SECRET = "test-secret";
    process.env.ADMIN_AUTH_SECRET = "admin-test-secret-that-is-long-enough-123";
    ({ prisma } = await import("@/lib/prisma"));
    routes = {
      signIn: (await import("../../app/api/admin/auth/sign-in/route")).POST,
      code: (await import("../../app/api/admin/auth/code/route")).POST,
      state: (await import("../../app/api/admin/auth/session/route")).GET,
      send: (await import("../../app/api/admin/account/two-step/send/route")).POST,
      confirm: (await import("../../app/api/admin/account/two-step/confirm/route")).POST,
      disable: (await import("../../app/api/admin/account/two-step/disable/route")).POST,
    };
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.auditLog.deleteMany({ where: { actor: { email: { contains: `${stamp}` } } } });
    await prisma.user.deleteMany({ where: { email: { contains: `${stamp}` } } });
    await prisma.$disconnect();
  });
  beforeEach(() => {
    h.mail.length = 0;
    h.web = null;
  });

  async function makeUser(extra: Record<string, unknown> = {}) {
    const { hashPassword } = await import("@/app/lib/auth-crypto");
    const n = ++counter;
    return prisma.user.create({
      data: {
        name: "Admin Test", handle: `t${stamp}${n}`, email: `t${n}_${stamp}@x.test`, password: await hashPassword(PASSWORD),
        title: "", avatar: "", emailVerified: new Date(), role: "ADMIN", ...extra,
      },
    });
  }
  function req(path: string, init: { method?: string; body?: unknown; cookie?: string | null; headers?: Record<string, string> } = {}) {
    counter += 1;
    return new NextRequest(`${ORIGIN}${path}`, {
      method: init.method ?? "POST",
      headers: {
        host: "admin.albiz.test", origin: ORIGIN, "x-forwarded-proto": "https",
        "x-forwarded-for": `10.${(counter >> 8) % 250}.${counter % 250}.9`,
        "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0 Safari/537.36",
        ...(init.cookie ? { cookie: init.cookie } : {}),
        ...init.headers,
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  }
  const cookieFrom = (res: Response) => {
    const m = res.headers.get("set-cookie")?.match(new RegExp(`${COOKIE}=([^;]*)`));
    return m && m[1] ? `${COOKIE}=${m[1]}` : null;
  };
  const lastCode = () => h.mail.at(-1)!.subject.match(/(\d{6})/)![1];
  const wrong = (code: string) => (code === "000000" ? "111111" : "000000");

  /** A signed-in admin whose two-step is off. */
  async function admin(extra: Record<string, unknown> = {}) {
    const user = await makeUser(extra);
    const res = await routes.signIn(req("/api/admin/auth/sign-in", { body: { email: user.email, password: PASSWORD } }));
    return { user, cookie: cookieFrom(res)! };
  }
  const call = (name: string, cookie: string | null, body?: unknown, headers?: Record<string, string>) =>
    routes[name](req(`/api/admin/account/two-step/${name}`, { cookie, body, headers }));
  const twoFactor = async (id: number) => (await prisma.user.findUnique({ where: { id } })).twoFactorEnabled;

  it("turns on with the emailed code, shows up in the session state, and the next sign-in asks for a code", async () => {
    const { user, cookie } = await admin();
    expect(await twoFactor(user.id)).toBe(false);

    const sent = await call("send", cookie);
    expect(sent.status).toBe(200);
    expect(h.mail).toHaveLength(1);
    expect(h.mail[0].to).toBe(user.email);

    const done = await call("confirm", cookie, { code: lastCode() });
    expect(done.status).toBe(200);
    expect(await done.json()).toEqual({ enabled: true });
    expect(await twoFactor(user.id)).toBe(true);

    const state = await (await routes.state(req("/api/admin/auth/session", { method: "GET", cookie }))).json();
    expect(state.user.twoFactorEnabled).toBe(true);

    const next = await (await routes.signIn(req("/api/admin/auth/sign-in", { body: { email: user.email, password: PASSWORD } }))).json();
    expect(next.next).toBe("code");

    const audit = await prisma.auditLog.findFirst({ where: { action: "AUTH_2FA_ENABLE", actorId: user.id } });
    expect(audit).toBeTruthy();
  });

  it("a wrong code does not turn it on, and a code works only once", async () => {
    const { user, cookie } = await admin();
    await call("send", cookie);
    const good = lastCode();
    const bad = await call("confirm", cookie, { code: wrong(good) });
    expect(bad.status).toBe(400);
    expect((await bad.json()).reason).toBe("invalid");
    expect(await twoFactor(user.id)).toBe(false);

    expect((await call("confirm", cookie, { code: good })).status).toBe(200);
    await prisma.user.update({ where: { id: user.id }, data: { twoFactorEnabled: false } });
    expect((await call("confirm", cookie, { code: good })).status).toBe(400);
    expect(await twoFactor(user.id)).toBe(false);
  });

  it("refuses a malformed or missing code before checking anything", async () => {
    const { cookie } = await admin();
    for (const body of [undefined, {}, { code: "12" }, { code: 123456 }, { code: "abcdef" }, { code: ["123456"] }]) {
      expect((await call("confirm", cookie, body)).status).toBe(400);
    }
  });

  it("limits wrong codes to 5 in 15 minutes", async () => {
    const { user, cookie } = await admin();
    await call("send", cookie);
    const bad = wrong(lastCode());
    for (let i = 0; i < 5; i++) expect((await call("confirm", cookie, { code: bad })).status).toBe(400);
    const sixth = await call("confirm", cookie, { code: bad });
    expect(sixth.status).toBe(429);
    expect(sixth.headers.get("retry-after")).toBeTruthy();
    expect(await twoFactor(user.id)).toBe(false);
  });

  it("limits how many codes can be emailed", async () => {
    const { cookie } = await admin();
    for (let i = 0; i < 5; i++) expect((await call("send", cookie)).status).toBe(200);
    expect((await call("send", cookie)).status).toBe(429);
    expect(h.mail).toHaveLength(5);
  });

  it("says so, and sends nothing, when two-step is already on", async () => {
    const { user, cookie } = await admin();
    await prisma.user.update({ where: { id: user.id }, data: { twoFactorEnabled: true } });
    const res = await call("send", cookie);
    expect(res.status).toBe(409);
    expect((await res.json()).reason).toBe("already_on");
    expect(h.mail).toHaveLength(0);
  });

  it("turns off only with the right password", async () => {
    const { user, cookie } = await admin();
    await prisma.user.update({ where: { id: user.id }, data: { twoFactorEnabled: true } });

    for (const body of [undefined, {}, { password: "" }, { password: 12345 }]) expect((await call("disable", cookie, body)).status).toBe(400);
    const wrongPassword = await call("disable", cookie, { password: "Not-The-Password-1" });
    expect(wrongPassword.status).toBe(400);
    expect(await twoFactor(user.id)).toBe(true);

    const ok = await call("disable", cookie, { password: PASSWORD });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ enabled: false });
    expect(await twoFactor(user.id)).toBe(false);
    expect(await prisma.auditLog.findFirst({ where: { action: "AUTH_2FA_DISABLE", actorId: user.id } })).toBeTruthy();

    const next = await (await routes.signIn(req("/api/admin/auth/sign-in", { body: { email: user.email, password: PASSWORD } }))).json();
    expect(next).toEqual({ next: "done" });
  });

  it("limits wrong passwords on the turn-off step", async () => {
    const { user, cookie } = await admin();
    await prisma.user.update({ where: { id: user.id }, data: { twoFactorEnabled: true } });
    for (let i = 0; i < 5; i++) expect((await call("disable", cookie, { password: "Wrong-Password-1" })).status).toBe(400);
    expect((await call("disable", cookie, { password: PASSWORD })).status).toBe(429);
    expect(await twoFactor(user.id)).toBe(true);
  });

  it("works only for a signed-in admin on the admin's own origin", async () => {
    const { user, cookie } = await admin();
    for (const name of ["send", "confirm", "disable"]) {
      expect((await call(name, null, { code: "123456", password: PASSWORD })).status, name).toBe(401);
      expect((await call(name, cookie, { code: "123456", password: PASSWORD }, { origin: "https://evil.example" })).status, name).toBe(403);
    }
    // a website session is not an admin session
    h.web = { user: { id: String(user.id), role: "ADMIN" } };
    expect((await call("send", null)).status).toBe(401);
    expect(h.mail).toHaveLength(0);
    expect(await twoFactor(user.id)).toBe(false);
  });

  it("changes only the signed-in admin's own account", async () => {
    const { cookie } = await admin();
    const other = await makeUser();
    await call("send", cookie);
    await call("confirm", cookie, { code: lastCode(), userId: other.id });
    expect(await twoFactor(other.id)).toBe(false);
  });
});
