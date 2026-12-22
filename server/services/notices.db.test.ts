import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The web cookie sign-in is never reached (the bridge answers getAuthUser first).
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/app/lib/email", () => ({ sendEmail: async () => {} }));
vi.mock("@/lib/circle-email-service", () => ({ sendCommentEmail: async () => {}, sendMentionEmail: async () => {}, sendFollowEmail: async () => {} }));
vi.mock("@/lib/push-later", () => ({ pushLater: () => {} }));
vi.mock("@/lib/realtime-publish", () => ({ publishToUser: () => {}, publishToUsers: () => {} }));
vi.mock("@/lib/activity-logger", () => ({ logActivity: () => {} }));
vi.mock("@/lib/admin-notifier", () => ({ notifyAdmin: () => {} }));

const d = /albiz_test/.test(process.env.DATABASE_URL || "") ? describe : describe.skip;

d("the Notifications list, its number and marking read (real Postgres)", () => {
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
      list: (await r("notifications")).GET,
      unread: (await r("notifications/unread")).GET,
      read: (await r("notifications/read")).POST,
    };
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.user.deleteMany({ where: { id: { in: made } } });
    await prisma.$disconnect();
  });

  async function call(route: string, method: string, token?: string, options: { body?: unknown; query?: string } = {}) {
    counter += 1;
    const request = new NextRequest(`https://albizmedia.com/api/test${options.query ?? ""}`, {
      method,
      headers: {
        "x-forwarded-for": `10.9.${counter % 250}.7`,
        "x-client-info": "app=Albiz; v=1.0.0; build=3; platform=ios; os=18.7; model=iPhone 15",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const response = await routes[route](request, { params: Promise.resolve({}) });
    const json = await response.json();
    return { status: response.status, data: json.data, code: json.error?.code };
  }

  async function makeUser(name = "Test Person", extra = {}) {
    const { hashPassword } = await import("@/app/lib/auth-crypto");
    const n = ++counter;
    const user = await prisma.user.create({
      data: { name, handle: `n${stamp}${n}`, email: `n${n}_${stamp}@x.test`, password: await hashPassword(PASSWORD), title: "", avatar: "", emailVerified: new Date(), ...extra },
    });
    made.push(user.id);
    return user;
  }
  const signIn = async (user: any) =>
    (await call("login", "POST", undefined, { body: { email: user.email, password: PASSWORD, installationId: "install-aaaa" } })).data.session.accessToken as string;
  const makePost = (userId: number, extra = {}) =>
    prisma.post.create({ data: { userId, type: "ARTICLE", content: "<p>Body</p>", title: "Open banking", date: "Dec 15th 2026", tags: [], status: "published", ...extra } });
  const notify = (data: any) => prisma.notification.create({ data: { group: "TODAY", unread: true, time: new Date().toISOString(), ...data } });
  const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const page = async (token: string, query = "") => (await call("list", "GET", token, { query })).data;

  it("puts several likes of one post in one row, newest people first, and counts it once", async () => {
    const [me, ravi, nina, sara] = [await makeUser("Me"), await makeUser("Ravi"), await makeUser("Nina"), await makeUser("Sara")];
    const token = await signIn(me);
    const post = await makePost(me.id);
    await notify({ type: "LIKE", userId: ravi.id, recipientId: me.id, postId: post.id, time: at(30) });
    await notify({ type: "LIKE", userId: nina.id, recipientId: me.id, postId: post.id, time: at(20) });
    await notify({ type: "LIKE", userId: sara.id, recipientId: me.id, postId: post.id, time: at(10) });
    await notify({ type: "FOLLOW", userId: nina.id, recipientId: me.id, time: at(5) });

    const data = await page(token);
    expect(data.items.map((i: any) => i.kind)).toEqual(["follow", "like"]);
    expect(data.items[1]).toMatchObject({ peopleCount: 3, preview: "Open banking", postId: post.id, postKind: "article", unread: true });
    expect(data.items[1].people.map((p: any) => p.name)).toEqual(["Sara", "Nina"]);
    expect(data.unread).toBe(2);
    expect((await call("unread", "GET", token)).data).toEqual({ unread: 2 });
  });

  it("leaves out blocked people, new posts of muted people, gone accounts and posts that can't be opened", async () => {
    const me = await makeUser("Me");
    const token = await signIn(me);
    const [blocked, blocker, muted, banned, fine] = [await makeUser("Blocked"), await makeUser("Blocker"), await makeUser("Muted"), await makeUser("Banned", { banned: true }), await makeUser("Fine")];
    await prisma.blockedUser.createMany({ data: [{ blockerId: me.id, blockedId: blocked.id }, { blockerId: blocker.id, blockedId: me.id }] });
    await prisma.userMute.create({ data: { userId: me.id, mutedId: muted.id } });
    const [theirs, hidden, flagged] = [await makePost(muted.id), await makePost(fine.id, { status: "archived" }), await makePost(fine.id, { flagged: true })];
    await notify({ type: "FOLLOW", userId: blocked.id, recipientId: me.id });
    await notify({ type: "FOLLOW", userId: blocker.id, recipientId: me.id });
    await notify({ type: "FOLLOW", userId: banned.id, recipientId: me.id });
    await notify({ type: "NEW_POST", userId: muted.id, recipientId: me.id, postId: theirs.id });
    await notify({ type: "NEW_POST", userId: fine.id, recipientId: me.id, postId: hidden.id });
    await notify({ type: "NEW_POST", userId: fine.id, recipientId: me.id, postId: flagged.id });
    await notify({ type: "NEW_POST", userId: fine.id, recipientId: me.id, postId: 2_000_000_000 });
    expect(await page(token)).toMatchObject({ items: [], unread: 0 });
    // Muting hides their new posts, not what they do to you.
    await notify({ type: "FOLLOW", userId: muted.id, recipientId: me.id });
    expect((await page(token)).items.map((i: any) => i.people[0].name)).toEqual(["Muted"]);
  });

  it("never names the person at Albiz, and knows the editors' messages from a new post", async () => {
    const [me, admin] = [await makeUser("Me"), await makeUser("Secret Admin")];
    const token = await signIn(me);
    const [live, waiting] = [await makePost(me.id, { title: "Live one" }), await makePost(me.id, { title: "Waiting one", status: "approved" })];
    await notify({ type: "POST_REMOVED", userId: admin.id, recipientId: me.id, postPreview: "<p>Old post</p>", message: "It broke a rule.", time: at(4) });
    await notify({ type: "NEW_POST", userId: admin.id, recipientId: me.id, postId: live.id, message: 'Your article "Live one" has been published', time: at(3) });
    await notify({ type: "NEW_POST", userId: admin.id, recipientId: me.id, postId: waiting.id, message: 'Your article "Waiting one" has been approved', time: at(2) });
    await notify({ type: "VERIFICATION_APPROVED", userId: me.id, recipientId: me.id, message: "Your account has been verified.", time: at(1) });
    const data = await page(token);
    expect(JSON.stringify(data)).not.toContain("Secret Admin");
    expect(data.items.map((i: any) => [i.kind, i.postId, i.people.length])).toEqual([
      ["verified", null, 0],
      ["notice", null, 0],
      ["published", live.id, 0],
      ["removed", null, 0],
    ]);
    expect(data.items[3]).toMatchObject({ preview: "Old post", message: "It broke a rule." });
  });

  it("opens nothing for a mention in a 24-hour story, even when a post has the same number", async () => {
    const [me, ravi] = [await makeUser("Me"), await makeUser("Ravi")];
    const token = await signIn(me);
    const post = await makePost(ravi.id);
    await notify({ type: "MENTION", userId: ravi.id, recipientId: me.id, postId: post.id, message: "mentioned you in their story" });
    const data = await page(token);
    expect(data.items[0]).toMatchObject({ kind: "story_mention", postId: null, preview: null });
  });

  it("reads the day from either text format, from the column when the text has none, and puts undated ones last", async () => {
    const [me, ravi] = [await makeUser("Me"), await makeUser("Ravi")];
    const token = await signIn(me);
    const make = (message: string, time: string) => notify({ type: "SCHEDULED_ALERT", userId: ravi.id, recipientId: me.id, message, time });
    const old = await make("undated", "5:57 PM");
    await prisma.$executeRaw`UPDATE "Notification" SET "happenedAt" = NULL WHERE id = ${old.id}`;
    const column = await make("column", "6:10 PM");
    await prisma.$executeRaw`UPDATE "Notification" SET "happenedAt" = '2026-01-03 10:00:00' WHERE id = ${column.id}`;
    await make("iso", "2026-01-02T10:00:00.000Z");
    await make("sql", "2026-01-04 10:00:00.123456+00");
    const items = (await page(token)).items;
    expect(items.map((i: any) => [i.message, i.at])).toEqual([
      ["sql", "2026-01-04T10:00:00.123Z"],
      ["column", "2026-01-03T10:00:00.000Z"],
      ["iso", "2026-01-02T10:00:00.000Z"],
      ["undated", null],
    ]);
  });

  it("the database fills the new column, and raising a row again moves it", async () => {
    const [me, ravi] = [await makeUser("Me"), await makeUser("Ravi")];
    await prisma.$executeRaw`INSERT INTO "Notification" (type, "userId", "recipientId", time, "group", unread) VALUES ('FOLLOW', ${ravi.id}, ${me.id}, NOW(), 'TODAY', true)`;
    const raw = await prisma.notification.findFirst({ where: { recipientId: me.id } });
    expect(Math.abs(Date.now() - raw.happenedAt.getTime())).toBeLessThan(60_000);

    const post = await makePost(me.id);
    const where = { type_userId_recipientId_postId: { type: "NEW_POST", userId: ravi.id, recipientId: me.id, postId: post.id } };
    const create = { type: "NEW_POST", userId: ravi.id, recipientId: me.id, postId: post.id, time: "9:00 AM", message: "under review", group: "TODAY", unread: true };
    const row = await notify(create);
    await prisma.$executeRaw`UPDATE "Notification" SET "happenedAt" = '2026-01-01 00:00:00' WHERE id = ${row.id}`;
    await prisma.notification.upsert({ where, update: { time: "9:30 AM", unread: true, message: "approved" }, create });
    expect((await prisma.notification.findUnique({ where })).happenedAt.getFullYear()).toBe(new Date().getFullYear());
  });

  it("pages without repeating or skipping a row, also when several have the same time", async () => {
    const me = await makeUser("Me");
    const token = await signIn(me);
    const same = "2026-02-01T10:00:00.000Z";
    for (let i = 0; i < 9; i++) await notify({ type: "SCHEDULED_ALERT", userId: me.id, recipientId: me.id, message: `n${i}`, time: i < 5 ? same : "7:00 PM", unread: i % 2 === 0 });
    await prisma.$executeRaw`UPDATE "Notification" SET "happenedAt" = NULL WHERE "recipientId" = ${me.id}`;
    const seen: string[] = [];
    let cursor: string | null = "";
    while (cursor !== null) {
      const data: any = await page(token, `?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      seen.push(...data.items.map((i: any) => i.message));
      cursor = data.nextCursor;
    }
    expect(seen).toEqual(["n4", "n3", "n2", "n1", "n0", "n8", "n7", "n6", "n5"]);
    const unread = await page(token, "?filter=unread");
    expect(unread.items.map((i: any) => i.message)).toEqual(["n4", "n2", "n0", "n8", "n6"]);
    expect(unread.unread).toBe(5);
  });

  it("marks a row with everything grouped in it, the row of a push, then all; nobody else's", async () => {
    const [me, ravi, nina] = [await makeUser("Me"), await makeUser("Ravi"), await makeUser("Nina")];
    const token = await signIn(me);
    const post = await makePost(me.id);
    await notify({ type: "LIKE", userId: ravi.id, recipientId: me.id, postId: post.id, time: at(9) });
    await notify({ type: "LIKE", userId: nina.id, recipientId: me.id, postId: post.id, time: at(8) });
    await notify({ type: "FOLLOW", userId: ravi.id, recipientId: me.id, time: at(7) });
    await notify({ type: "POST_REMOVED", userId: nina.id, recipientId: me.id, message: "Why", time: at(6) });
    await notify({ type: "SCHEDULED_ALERT", userId: nina.id, recipientId: me.id, message: "Alert", time: at(5) });
    const other = await notify({ type: "FOLLOW", userId: ravi.id, recipientId: nina.id });
    const before = await prisma.notification.findMany({ where: { recipientId: me.id }, orderBy: { id: "asc" } });

    const like = (await page(token)).items.find((i: any) => i.kind === "like");
    expect((await call("read", "POST", token, { body: { ids: [like.id, other.id] } })).data).toEqual({ unread: 3 });
    expect(await prisma.notification.count({ where: { recipientId: me.id, type: "LIKE", unread: true } })).toBe(0);
    expect((await call("read", "POST", token, { body: { push: { kind: "FOLLOW", entityId: String(ravi.id) } } })).data).toEqual({ unread: 2 });
    expect((await call("read", "POST", token, { body: { push: { kind: "POST_REMOVED", entityId: "77" } } })).data).toEqual({ unread: 1 });
    // A campaign has no row: nothing changes, and it is not an error.
    expect((await call("read", "POST", token, { body: { push: { kind: "CAMPAIGN", entityId: "x" } } })).data).toEqual({ unread: 1 });
    expect((await call("read", "POST", token, { body: { all: true } })).data).toEqual({ unread: 0 });
    expect((await prisma.notification.findUnique({ where: { id: other.id } })).unread).toBe(true);
    // Reading does not change when it happened.
    const after = await prisma.notification.findMany({ where: { recipientId: me.id }, orderBy: { id: "asc" } });
    expect(after.map((n: any) => n.happenedAt)).toEqual(before.map((n: any) => n.happenedAt));
  });

  it("refuses a request that names nothing or two things, and a signed-out one", async () => {
    const token = await signIn(await makeUser());
    expect((await call("read", "POST", token, { body: {} })).code).toBe("VALIDATION_FAILED");
    expect((await call("read", "POST", token, { body: { all: true, ids: [1] } })).code).toBe("VALIDATION_FAILED");
    expect((await call("list", "GET", token, { query: "?cursor=nope" })).code).toBe("VALIDATION_FAILED");
    expect((await call("list", "GET")).status).toBe(401);
  });

  it("a comment on the website says which post it is on, and a second one lifts the same row", async () => {
    const [me, ravi] = [await makeUser("Me"), await makeUser("Ravi")];
    const token = await signIn(me);
    const post = await makePost(me.id);
    const { callWebRoute, loadWebUser } = await import("@/server/http/web-bridge");
    const { POST } = await import("@/app/api/posts/[id]/comments/route");
    const comment = async (text: string) =>
      callWebRoute(await loadWebUser(ravi.id), POST, { method: "POST", path: `/api/posts/${post.id}/comments`, params: { id: String(post.id) }, body: { text } });
    expect((await comment("Great read")).status).toBe(200);
    expect((await page(token)).items).toMatchObject([{ kind: "comment", postId: post.id, unread: true }]);
    await call("read", "POST", token, { body: { all: true } });
    await comment("One more thing");
    const data = await page(token);
    expect(data.items).toHaveLength(1);
    expect(data.unread).toBe(1);
  });
  it("drops a reply, comment or mention whose comment was deleted, from the list and the number", async () => {
    const [me, ravi] = [await makeUser("Me"), await makeUser("Ravi")];
    const token = await signIn(me);
    const post = await makePost(me.id);
    const mine = await prisma.postComment.create({ data: { postId: post.id, userId: me.id, text: "My question" } });
    const reply = await prisma.postComment.create({ data: { postId: post.id, userId: ravi.id, parentId: mine.id, text: "My answer" } });
    await notify({ type: "COMMENT", userId: ravi.id, recipientId: me.id, postId: post.id, commentId: reply.id, message: "replied to your comment" });
    const before = await page(token);
    expect(before.items).toMatchObject([{ kind: "reply", commentText: "My answer", repliedTo: "My question" }]);
    expect(before.unread).toBe(1);
    // Deleting the comment takes its replies with it (the notice has no foreign key, so it must be hidden).
    await prisma.postComment.delete({ where: { id: mine.id } });
    const after = await page(token);
    expect(after.items).toHaveLength(0);
    expect(after.unread).toBe(0);
  });
});
