import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ admin: null as unknown, notices: [] as { title: string; metadata?: Record<string, unknown> }[] }));
// The web cookie sign-in is never reached (the bridge answers getAuthUser first).
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/server/admin-auth/session", async () => (await import("@/server/admin-auth/test-support")).fakeAdminSession(() => h.admin));
vi.mock("@/lib/admin-notifier", () => ({ notifyAdmin: async (n: { title: string; metadata?: Record<string, unknown> }) => void h.notices.push(n) }));
vi.mock("@/lib/activity-logger", () => ({ logActivity: () => {} }));
vi.mock("@/lib/domain-service", () => ({ disableDomain: async () => {} }));
vi.mock("@/lib/blob-storage", () => ({ blobStorageService: { isAvailable: true, resolveMediaUrl: (v: string | null) => v || null, deleteFile: async () => {} } }));

// Refuses to run unless pointed at the disposable test database.
const d = /albiz_test/.test(process.env.DATABASE_URL || "") ? describe : describe.skip;

d("reporting an account (real Postgres)", () => {
  let prisma: any;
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
    routes = {
      login: (await import("../app/api/mobile/v1/auth/login/route")).POST,
      report: (await import("../app/api/mobile/v1/users/[id]/report/route")).POST,
      webReport: (await import("../app/api/user/report/route")).POST,
      adminList: (await import("../app/api/admin/user-reports/route")).GET,
      adminAct: (await import("../app/api/admin/user-reports/route")).PATCH,
    };
  });
  afterAll(async () => {
    if (!prisma) return;
    await prisma.userReport.deleteMany({ where: { OR: [{ reporterId: { in: made } }, { reportedUserId: { in: made } }] } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: made } } });
    await prisma.user.deleteMany({ where: { id: { in: made } } });
    await prisma.$disconnect();
  });
  beforeEach(() => {
    h.notices.length = 0;
    h.admin = null;
  });

  async function makeUser(extra: Record<string, unknown> = {}) {
    const { hashPassword } = await import("@/app/lib/auth-crypto");
    const n = ++counter;
    const user = await prisma.user.create({
      data: { name: `Person ${n}`, handle: `ur${stamp}${n}`, email: `ur${n}_${stamp}@x.test`, password: await hashPassword(PASSWORD), title: "", avatar: "", emailVerified: new Date(), ...extra },
    });
    made.push(user.id);
    return user;
  }

  function request(method: string, o: { token?: string; body?: unknown; query?: string } = {}) {
    counter += 1;
    return new NextRequest(`https://albizmedia.com/api/test${o.query ?? ""}`, {
      method,
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": `10.9.${counter % 250}.8`,
        "x-client-info": "app=Albiz; v=1.0.0; build=3; platform=ios; os=18.7; model=iPhone 15",
        ...(o.token ? { authorization: `Bearer ${o.token}` } : {}),
      },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    });
  }

  async function token(email: string) {
    const response = await routes.login(request("POST", { body: { email, password: PASSWORD, installationId: `install-${++counter}` } }), { params: Promise.resolve({}) });
    return (await response.json()).data.session.accessToken as string;
  }

  async function report(tok: string | undefined, id: number, body: unknown) {
    const response = await routes.report(request("POST", { token: tok, body }), { params: Promise.resolve({ id: String(id) }) });
    const json = await response.json();
    return { status: response.status, data: json.data, code: json.error?.code };
  }

  async function admin(method: "GET" | "PATCH", o: { body?: unknown; query?: string } = {}) {
    const handler = method === "GET" ? routes.adminList : routes.adminAct;
    const response = await handler(request(method, o));
    return { status: response.status, json: await response.json() };
  }

  it("reports an account from the phone, once per person: a second report updates the first, admins are told once", async () => {
    const [nina, fake] = [await makeUser(), await makeUser()];
    const tok = await token(nina.email);

    expect((await report(tok, fake.id, { reason: "Impersonation", details: "  Uses our logo  " })).data).toEqual({ done: true });
    expect((await report(tok, fake.id, { reason: "Fake account" })).data).toEqual({ done: true });

    const rows = await prisma.userReport.findMany({ where: { reportedUserId: fake.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ reporterId: nina.id, reason: "Fake account", description: null, status: "PENDING" });
    expect(h.notices.map((n) => n.title)).toEqual(["Account reported"]);
    expect(h.notices[0].metadata).toMatchObject({ reportedUserId: fake.id, reportedBy: nina.id, kind: "user" });
  });

  it("refuses your own account, unknown and deleted accounts, made-up reasons, and signed-out callers", async () => {
    const [me, gone] = [await makeUser(), await makeUser({ deletedAt: new Date() })];
    const tok = await token(me.email);
    expect((await report(tok, me.id, { reason: "Spam or scam" })).code).toBe("VALIDATION_FAILED");
    expect((await report(tok, 2_000_000_000, { reason: "Spam or scam" })).code).toBe("NOT_FOUND");
    expect((await report(tok, gone.id, { reason: "Spam or scam" })).code).toBe("NOT_FOUND");
    expect((await report(tok, gone.id, { reason: "Spam" })).code).toBe("VALIDATION_FAILED"); // a post reason, not a person one
    expect((await report(tok, gone.id, { reason: "Other", details: "x".repeat(501) })).code).toBe("VALIDATION_FAILED");
    expect((await report(undefined, gone.id, { reason: "Other" })).code).toBe("UNAUTHORIZED");
    expect(await prisma.userReport.count({ where: { reporterId: me.id } })).toBe(0);
    expect(h.notices).toHaveLength(0);
  });

  it("still lets you report someone you've blocked", async () => {
    const [me, them] = [await makeUser(), await makeUser()];
    await prisma.blockedUser.create({ data: { blockerId: me.id, blockedId: them.id } });
    expect((await report(await token(me.email), them.id, { reason: "Harassment" })).data).toEqual({ done: true });
  });

  it("the website route follows the same rules", async () => {
    const { callWebRoute, loadWebUser } = await import("@/server/http/web-bridge");
    const [me, them] = [await makeUser(), await makeUser()];
    const user = await loadWebUser(me.id);
    const send = (body: unknown) => callWebRoute(user, routes.webReport, { method: "POST", path: "/api/user/report", body });
    expect((await send({ reportedId: them.id, reason: "Spam or scam" })).status).toBe(200);
    expect((await send({ reportedId: me.id, reason: "Spam or scam" })).status).toBe(400);
    expect((await send({ reportedId: them.id, reason: "nope" })).status).toBe(400);
    expect((await send({ reportedId: "abc", reason: "Other" })).status).toBe(400);
  });

  it("admins see one card per account with counts per reason; Dismiss closes them; a new report reopens and alerts again", async () => {
    const [boss, target, a, b] = [await makeUser({ role: "ADMIN" }), await makeUser(), await makeUser(), await makeUser()];
    await report(await token(a.email), target.id, { reason: "Impersonation", details: "Not us" });
    await report(await token(b.email), target.id, { reason: "Impersonation" });

    h.admin = { id: a.id, role: "USER" };
    expect((await admin("GET")).status).toBe(401);
    h.admin = { ...boss, role: "ADMIN" };

    const list = await admin("GET", { query: "?limit=50" });
    const card = list.json.data.find((c: any) => c.user?.id === target.id);
    expect(card).toMatchObject({ reportCount: 2, reasons: [{ reason: "Impersonation", count: 2 }] });
    expect(card.reports.map((r: any) => r.reporter.id).sort()).toEqual([a.id, b.id].sort());

    expect((await admin("PATCH", { body: { userId: target.id, action: "nope" } })).status).toBe(400);
    expect((await admin("PATCH", { body: { userId: target.id, action: "dismiss" } })).json).toMatchObject({ success: true, closed: 2 });
    expect(await prisma.userReport.count({ where: { reportedUserId: target.id, status: "DISMISSED", resolvedBy: boss.id } })).toBe(2);
    expect((await admin("GET", { query: "?limit=50" })).json.data.some((c: any) => c.user?.id === target.id)).toBe(false);

    h.notices.length = 0;
    await report(await token(a.email), target.id, { reason: "Fake account" });
    expect(h.notices.map((n) => n.title)).toEqual(["Account reported"]);
    expect(await prisma.userReport.findFirst({ where: { reportedUserId: target.id, reporterId: a.id } })).toMatchObject({ status: "PENDING", resolvedBy: null });
  });

  it("Ban bans the account the usual way and marks its reports as acted on; admins can't be banned from here", async () => {
    const [boss, target, other, me] = [await makeUser({ role: "ADMIN" }), await makeUser(), await makeUser({ role: "ADMIN" }), await makeUser()];
    const targetToken = await token(target.email);
    await report(await token(me.email), target.id, { reason: "Spam or scam" });
    h.admin = { ...boss, role: "ADMIN" };

    expect((await admin("PATCH", { body: { userId: other.id, action: "ban" } })).status).toBe(400);
    expect((await admin("PATCH", { body: { userId: target.id, action: "ban", reason: "Spam account" } })).json).toMatchObject({ success: true, closed: 1 });
    expect(await prisma.user.findUnique({ where: { id: target.id }, select: { banned: true, banReason: true } })).toEqual({ banned: true, banReason: "Spam account" });
    expect(await prisma.userReport.findFirst({ where: { reportedUserId: target.id } })).toMatchObject({ status: "ACTION_TAKEN", resolution: "Spam account" });
    // Signed out everywhere: the phone is told the account is banned.
    expect((await report(targetToken, me.id, { reason: "Other" })).code).toBe("ACCOUNT_BANNED");
  });

  it("deleting either account removes its reports", async () => {
    const { purgeAccount } = await import("@/server/services/account-deletion");
    const [a, b, c] = [await makeUser(), await makeUser(), await makeUser()];
    await report(await token(a.email), b.id, { reason: "Harassment" });
    await report(await token(b.email), c.id, { reason: "Harassment" });
    await prisma.user.update({ where: { id: b.id }, data: { deactivatedAt: new Date(), deletionScheduledAt: new Date(Date.now() - 60_000) } });
    expect(await purgeAccount(b.id)).toBe(true);
    expect(await prisma.userReport.count({ where: { OR: [{ reporterId: b.id }, { reportedUserId: b.id }] } })).toBe(0);
  });
});
