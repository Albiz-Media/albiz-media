import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/app/lib/email", () => ({ sendEmail: async () => {} }));
vi.mock("@/lib/circle-email-service", () => ({ sendLikeEmail: async () => {}, sendFollowEmail: async () => {} }));
vi.mock("@/lib/push-later", () => ({ pushLater: () => {} }));
vi.mock("@/lib/realtime-publish", () => ({ publishToUser: () => {}, publishToUsers: () => {} }));
vi.mock("@/lib/activity-logger", () => ({ logActivity: () => {} }));
vi.mock("@/lib/admin-notifier", () => ({ notifyAdmin: () => {} }));
vi.mock("@/lib/blob-storage", () => ({
  MAX_UPLOAD_SIZE: 30 * 1024 * 1024,
  MAX_VIDEO_UPLOAD_SIZE: 100 * 1024 * 1024,
  blobStorageService: { isAvailable: true, resolveMediaUrl: (value: string | null) => value || null },
}));

const d = /albiz_test/.test(process.env.DATABASE_URL || "") ? describe : describe.skip;

d("Followers and following lists, and the Followed-by line (real Postgres)", () => {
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
    const r = (p: string) => import(`../../app/api/mobile/v1/${p}/route`);
    routes = {
      login: (await r("auth/login")).POST,
      followers: (await r("users/[id]/followers")).GET,
      following: (await r("users/[id]/following")).GET,
      person: (await r("users/[id]")).GET,
    };
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.user.deleteMany({ where: { id: { in: made } } });
    await prisma.$disconnect();
  });

  async function call(route: string, o: { token?: string; params?: object; query?: string; body?: object } = {}) {
    counter += 1;
    const post = route === "login";
    const request = new NextRequest(`https://albizmedia.com/api/test${o.query ? `?${o.query}` : ""}`, {
      method: post ? "POST" : "GET",
      headers: {
        "x-forwarded-for": `10.${(counter >> 8) % 250}.${counter % 250}.9`,
        "x-client-info": "app=Albiz; v=1.0.0; build=3; platform=ios; os=18.7; model=iPhone 15",
        ...(post ? { "content-type": "application/json" } : {}),
        ...(o.token ? { authorization: `Bearer ${o.token}` } : {}),
      },
      body: post ? JSON.stringify(o.body) : undefined,
    });
    const response = await routes[route](request, { params: Promise.resolve(o.params ?? {}) });
    const json = await response.json();
    return { status: response.status, data: json.data, code: json.error?.code };
  }

  async function makeUser(extra: Record<string, unknown> = {}) {
    const { hashPassword } = await import("@/app/lib/auth-crypto");
    const n = ++counter;
    const user = await prisma.user.create({
      data: {
        name: `Person ${n}`, handle: `f${stamp}${n}`, email: `f${n}_${stamp}@x.test`,
        password: await hashPassword(PASSWORD), title: "", avatar: "", emailVerified: new Date(), role: "CIRCLE", ...extra,
      },
    });
    made.push(user.id);
    return user;
  }

  async function signIn(email: string) {
    counter += 1;
    const answer = await call("login", { body: { email, password: PASSWORD, installationId: `install-${counter}-x` } });
    return answer.data.session.accessToken as string;
  }

  const follow = (followerId: number, followingId: number, minutesAgo: number) =>
    prisma.userFollow.create({ data: { followerId, followingId, createdAt: new Date(Date.now() - minutesAgo * 60_000) } });

  it("lists followers and following newest first, in pages, with the viewer's own follow flag", async () => {
    const star = await makeUser();
    const viewer = await makeUser();
    const [a, b, c] = [await makeUser(), await makeUser(), await makeUser()];
    await follow(a.id, star.id, 30);
    await follow(b.id, star.id, 20);
    await follow(c.id, star.id, 10);
    await follow(star.id, a.id, 5);
    await follow(viewer.id, b.id, 5);
    const token = await signIn(viewer.email);

    const first = await call("followers", { token, params: { id: String(star.id) }, query: "limit=2" });
    expect(first.status).toBe(200);
    expect(first.data.items.map((p: any) => p.id)).toEqual([c.id, b.id]);
    expect(first.data.total).toBe(3);
    expect(first.data.nextCursor).toBeTruthy();
    expect(first.data.items.find((p: any) => p.id === b.id).following).toBe(true);
    expect(first.data.items.find((p: any) => p.id === c.id).following).toBe(false);

    const second = await call("followers", { token, params: { id: String(star.id) }, query: `limit=2&cursor=${encodeURIComponent(first.data.nextCursor)}` });
    expect(second.data.items.map((p: any) => p.id)).toEqual([a.id]);
    expect(second.data.nextCursor).toBeNull();

    const following = await call("following", { token, params: { id: String(star.id) } });
    expect(following.data.items.map((p: any) => p.id)).toEqual([a.id]);
  });

  it("leaves out banned, deactivated, blocked and the viewer; a blocked person's own list is not available", async () => {
    const star = await makeUser();
    const viewer = await makeUser();
    const banned = await makeUser({ banned: true });
    const gone = await makeUser({ deactivatedAt: new Date() });
    const blocked = await makeUser();
    const blocker = await makeUser();
    const normal = await makeUser();
    for (const [i, u] of [banned, gone, blocked, blocker, normal, viewer].entries()) await follow(u.id, star.id, 60 - i);
    await prisma.blockedUser.create({ data: { blockerId: viewer.id, blockedId: blocked.id } });
    await prisma.blockedUser.create({ data: { blockerId: blocker.id, blockedId: viewer.id } });
    const token = await signIn(viewer.email);

    const list = await call("followers", { token, params: { id: String(star.id) } });
    expect(list.data.items.map((p: any) => p.id)).toEqual([normal.id]);
    expect(list.data.total).toBe(1);

    const hidden = await call("followers", { token, params: { id: String(blocker.id) } });
    expect(hidden.status).toBe(404);
    const stranger = await call("followers", { params: { id: String(star.id) } });
    expect(stranger.status).toBe(401);
  });

  it("marks approved company accounts", async () => {
    const star = await makeUser();
    const viewer = await makeUser();
    const firm = await makeUser();
    await prisma.circleUpgradeRequest.create({
      data: { userId: firm.id, accountType: "COMPANY", status: "APPROVED", fullName: "Firm", professionalTitle: "x", location: "x", reason: "x", company: "Firm" },
    });
    await follow(firm.id, star.id, 3);
    const token = await signIn(viewer.email);
    const list = await call("followers", { token, params: { id: String(star.id) } });
    expect(list.data.items[0]).toMatchObject({ id: firm.id, company: true });
  });

  it("gives the Followed-by line: people you follow who follow them", async () => {
    const star = await makeUser();
    const viewer = await makeUser();
    const friends = [await makeUser(), await makeUser(), await makeUser(), await makeUser()];
    const stranger = await makeUser();
    for (const [i, f] of friends.entries()) {
      await follow(viewer.id, f.id, 50);
      await follow(f.id, star.id, 40 - i);
    }
    await follow(stranger.id, star.id, 1);
    const token = await signIn(viewer.email);

    const other = await call("person", { token, params: { id: String(star.id) } });
    expect(other.data.followedBy.total).toBe(4);
    expect(other.data.followedBy.people.map((p: any) => p.id)).toEqual([friends[3].id, friends[2].id, friends[1].id]);

    const none = await call("person", { token, params: { id: String(stranger.id) } });
    expect(none.data.followedBy).toBeNull();
    const me = await call("person", { token, params: { id: String(viewer.id) } });
    expect(me.data.followedBy).toBeNull();
  });
});
