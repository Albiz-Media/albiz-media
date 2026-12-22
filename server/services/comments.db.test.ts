import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The web cookie sign-in is never reached (the bridge answers getAuthUser first).
vi.mock("@/auth", () => ({ auth: async () => null }));
// Admin routes read the admin cookie session; here "the admin" is the user the bridge is acting as.
vi.mock("@/server/admin-auth/session", async () => {
  const { fakeAdminSession } = await import("@/server/admin-auth/test-support");
  const { bridgedWebUser } = await import("@/server/http/web-bridge");
  return fakeAdminSession(() => bridgedWebUser());
});
vi.mock("@/app/lib/email", () => ({ sendEmail: async () => {} }));
vi.mock("@/lib/circle-email-service", () => ({ sendCommentEmail: async () => {}, sendMentionEmail: async () => {}, sendFollowEmail: async () => {} }));
vi.mock("@/lib/push-later", () => ({ pushLater: () => {} }));
vi.mock("@/lib/realtime-publish", () => ({ publishToUser: () => {}, publishToUsers: () => {} }));
vi.mock("@/lib/activity-logger", () => ({ logActivity: () => {} }));
vi.mock("@/lib/admin-notifier", () => ({ notifyAdmin: () => {} }));

const d = /albiz_test/.test(process.env.DATABASE_URL || "") ? describe : describe.skip;

d("comments in the app (real Postgres)", () => {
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
      list: (await r("posts/[id]/comments")).GET,
      add: (await r("posts/[id]/comments")).POST,
      remove: (await r("comments/[id]")).DELETE,
      report: (await r("comments/[id]/report")).POST,
      like: (await r("comments/[id]/like")).PUT,
      unlike: (await r("comments/[id]/like")).DELETE,
      notices: (await r("notifications")).GET,
    };
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.contentReport.deleteMany({ where: { reporterId: { in: made } } });
    await prisma.user.deleteMany({ where: { id: { in: made } } });
    await prisma.$disconnect();
  });

  async function call(route: string, method: string, token: string | undefined, options: { id?: number; body?: unknown; query?: string } = {}) {
    counter += 1;
    const request = new NextRequest(`https://albizmedia.com/api/test${options.query ?? ""}`, {
      method,
      headers: {
        "x-forwarded-for": `10.8.${counter % 250}.7`,
        "x-client-info": "app=Albiz; v=1.0.0; build=3; platform=ios; os=18.7; model=iPhone 15",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const response = await routes[route](request, { params: Promise.resolve({ id: String(options.id ?? 0) }) });
    const json = await response.json();
    return { status: response.status, data: json.data, code: json.error?.code, message: json.error?.message };
  }

  async function makeUser(name = "Test Person", extra = {}) {
    const { hashPassword } = await import("@/app/lib/auth-crypto");
    const n = ++counter;
    const user = await prisma.user.create({
      data: { name, handle: `c${stamp}${n}`, email: `c${n}_${stamp}@x.test`, password: await hashPassword(PASSWORD), title: "", avatar: "", emailVerified: new Date(), ...extra },
    });
    made.push(user.id);
    return user;
  }
  const signIn = async (user: any) =>
    (await call("login", "POST", undefined, { body: { email: user.email, password: PASSWORD, installationId: "install-aaaa" } })).data.session.accessToken as string;
  const makePost = (userId: number, extra = {}) =>
    prisma.post.create({ data: { userId, type: "ARTICLE", content: "<p>Body</p>", title: "Open banking", date: "Dec 15th 2026", tags: [], status: "published", ...extra } });
  const write = (token: string, postId: number, text: string, parentId?: number) => call("add", "POST", token, { id: postId, body: { text, parentId } });
  const read = (token: string, postId: number, query = "") => call("list", "GET", token, { id: postId, query });
  const notices = async (token: string) => (await call("notices", "GET", token)).data.items as any[];

  it("writes a comment, shows it first with who wrote it, and counts it", async () => {
    const [author, reader] = [await makeUser("Author"), await makeUser("Reader")];
    const [authorToken, token] = [await signIn(author), await signIn(reader)];
    const post = await makePost(author.id);

    const first = await write(token, post.id, "  First!  ");
    expect(first.status).toBe(201);
    expect(first.data.total).toBe(1);
    expect(first.data.comment).toMatchObject({ postId: post.id, parentId: null, text: "First!", replyCount: 0, isOwn: true, author: { id: reader.id, name: "Reader" } });
    await write(authorToken, post.id, "Thanks");

    const mine = await read(token, post.id);
    expect(mine.data.items.map((c: any) => [c.text, c.isOwn])).toEqual([["Thanks", false], ["First!", true]]);
    expect(mine.data).toMatchObject({ total: 2, nextCursor: null, focusId: null });
    expect((await prisma.post.findUnique({ where: { id: post.id } })).comments).toBe("2");
  });

  it("shows the real number of comments even when the stored counter has drifted, and repairs it", async () => {
    const [author, reader] = [await makeUser("Author"), await makeUser("Reader")];
    const token = await signIn(reader);
    const post = await makePost(author.id);
    await prisma.post.update({ where: { id: post.id }, data: { commentsCount: 5, comments: "5" } });

    expect((await read(token, post.id)).data).toMatchObject({ total: 0, items: [] });
    expect((await prisma.post.findUnique({ where: { id: post.id } })).commentsCount).toBe(0);

    await prisma.post.update({ where: { id: post.id }, data: { commentsCount: 1, comments: "1" } });
    const first = await write(token, post.id, "Only one");
    expect(first.data.total).toBe(1);
    expect((await call("remove", "DELETE", token, { id: first.data.comment.id })).data).toMatchObject({ total: 0 });
  });

  it("refuses empty, too long, unknown and unavailable posts, and signed-out people", async () => {
    const [author, reader, blocked] = [await makeUser("Author"), await makeUser("Reader"), await makeUser("Blocked")];
    const token = await signIn(reader);
    const post = await makePost(author.id);
    expect((await write(token, post.id, "   ")).code).toBe("VALIDATION_FAILED");
    expect((await write(token, post.id, "x".repeat(2001))).code).toBe("VALIDATION_FAILED");
    expect((await write(token, post.id, "x".repeat(2000))).status).toBe(201);
    expect((await write(token, 2_000_000_000, "Hi")).code).toBe("NOT_FOUND");
    expect((await write(token, (await makePost(author.id, { status: "archived" })).id, "Hi")).code).toBe("NOT_FOUND");
    expect((await write(token, (await makePost(author.id, { flagged: true })).id, "Hi")).code).toBe("NOT_FOUND");
    expect((await read(token, 2_000_000_000)).code).toBe("NOT_FOUND");
    expect((await call("list", "GET", undefined, { id: post.id })).status).toBe(401);
    // Blocked either way with the story's author: it is not there for them.
    await prisma.blockedUser.create({ data: { blockerId: author.id, blockedId: blocked.id } });
    expect((await write(await signIn(blocked), post.id, "Hi")).code).toBe("NOT_FOUND");
    expect((await read(await signIn(blocked), post.id)).code).toBe("NOT_FOUND");
  });

  it("keeps replies one level deep, oldest first, and pages both lists", async () => {
    const [author, a, b] = [await makeUser("Author"), await makeUser("Ann"), await makeUser("Ben")];
    const [aToken, bToken] = [await signIn(a), await signIn(b)];
    const post = await makePost(author.id);
    const top = (await write(aToken, post.id, "Top")).data.comment;
    const r1 = (await write(bToken, post.id, "Reply 1", top.id)).data.comment;
    const r2 = (await write(aToken, post.id, "@ben reply to a reply", r1.id)).data.comment;
    await write(bToken, post.id, "Reply 3", top.id);
    expect([r1.parentId, r2.parentId]).toEqual([top.id, top.id]);
    expect((await write(aToken, post.id, "Lost", 2_000_000_000)).code).toBe("NOT_FOUND");

    expect((await read(bToken, post.id)).data.items[0]).toMatchObject({ id: top.id, replyCount: 3 });
    const firstPage = await read(bToken, post.id, `?parentId=${top.id}&limit=2`);
    expect(firstPage.data.items.map((c: any) => c.text)).toEqual(["Reply 1", "@ben reply to a reply"]);
    expect(firstPage.data.items[0].replyCount).toBe(0);
    const secondPage = await read(bToken, post.id, `?parentId=${top.id}&limit=2&cursor=${encodeURIComponent(firstPage.data.nextCursor)}`);
    expect(secondPage.data.items.map((c: any) => c.text)).toEqual(["Reply 3"]);
    expect(secondPage.data.nextCursor).toBeNull();
    // A reply has no replies of its own to open.
    expect((await read(bToken, post.id, `?parentId=${r1.id}`)).code).toBe("NOT_FOUND");

    const many = await makePost(author.id);
    for (let i = 1; i <= 5; i++) await write(aToken, many.id, `Comment ${i}`);
    const p1 = await read(bToken, many.id, "?limit=2");
    expect(p1.data.items.map((c: any) => c.text)).toEqual(["Comment 5", "Comment 4"]);
    const p2 = await read(bToken, many.id, `?limit=2&cursor=${encodeURIComponent(p1.data.nextCursor)}`);
    expect(p2.data.items.map((c: any) => c.text)).toEqual(["Comment 3", "Comment 2"]);
    const p3 = await read(bToken, many.id, `?limit=2&cursor=${encodeURIComponent(p2.data.nextCursor)}`);
    expect(p3.data.items.map((c: any) => c.text)).toEqual(["Comment 1"]);
    expect(p3.data.nextCursor).toBeNull();
    expect((await read(bToken, many.id, "?cursor=forged.value")).code).toBe("VALIDATION_FAILED");
  });

  it("brings the focus comment to the top, or its comment when it is a reply", async () => {
    const [author, a] = [await makeUser("Author"), await makeUser("Ann")];
    const token = await signIn(a);
    const post = await makePost(author.id);
    const old = (await write(token, post.id, "Old one")).data.comment;
    const reply = (await write(token, post.id, "A reply", old.id)).data.comment;
    for (let i = 1; i <= 3; i++) await write(token, post.id, `New ${i}`);

    const onTop = await read(token, post.id, `?focus=${old.id}&limit=2`);
    expect(onTop.data.items.map((c: any) => c.text)).toEqual(["Old one", "New 3", "New 2"]);
    expect(onTop.data.focusId).toBe(old.id);
    const viaReply = await read(token, post.id, `?focus=${reply.id}`);
    expect(viaReply.data.items.map((c: any) => c.text)).toEqual(["Old one", "New 3", "New 2", "New 1"]);
    expect(viaReply.data.focusId).toBe(reply.id);
    // A comment of another story, or one that is gone, is simply not focused.
    const other = (await write(token, (await makePost(author.id)).id, "Elsewhere")).data.comment;
    expect((await read(token, post.id, `?focus=${other.id}`)).data.focusId).toBeNull();
    expect((await read(token, post.id, "?focus=2000000000")).data.items[0].text).toBe("New 3");
  });

  it("hides people blocked either way, and accounts that are gone, from the list and the reply count", async () => {
    const [author, me, blocked, blocker, banned, fine] = [await makeUser("Author"), await makeUser("Me"), await makeUser("Blocked"), await makeUser("Blocker"), await makeUser("Banned"), await makeUser("Fine")];
    const post = await makePost(author.id);
    const top = (await write(await signIn(fine), post.id, "Top")).data.comment;
    await write(await signIn(blocked), post.id, "From blocked");
    await write(await signIn(blocked), post.id, "Reply from blocked", top.id);
    await write(await signIn(blocker), post.id, "From blocker");
    await write(await signIn(banned), post.id, "From banned");
    await write(await signIn(fine), post.id, "Reply from fine", top.id);
    await prisma.blockedUser.createMany({ data: [{ blockerId: me.id, blockedId: blocked.id }, { blockerId: blocker.id, blockedId: me.id }] });
    await prisma.user.update({ where: { id: banned.id }, data: { banned: true } });

    const token = await signIn(me);
    const list = await read(token, post.id);
    expect(list.data.items.map((c: any) => c.text)).toEqual(["Top"]);
    expect(list.data.items[0].replyCount).toBe(1);
    expect((await read(token, post.id, `?parentId=${top.id}`)).data.items.map((c: any) => c.text)).toEqual(["Reply from fine"]);
    // Someone else still sees them (the blocking is only between those two).
    expect((await read(await signIn(fine), post.id)).data.items.map((c: any) => c.text)).toContain("From blocked");
  });

  it("tells the story's author, the person answered and anyone @mentioned, with the comment named", async () => {
    const [author, ann, ben, cara, dan] = [await makeUser("Author"), await makeUser("Ann"), await makeUser("Ben"), await makeUser("Cara"), await makeUser("Dan")];
    const [annToken, benToken, authorToken] = [await signIn(ann), await signIn(ben), await signIn(author)];
    const post = await makePost(author.id);

    const top = (await write(annToken, post.id, "Great read")).data.comment;
    let authorNotices = await notices(authorToken);
    expect(authorNotices[0]).toMatchObject({ kind: "comment", commentId: top.id, postId: post.id });

    // Ben answers Ann: she hears about the reply; the author hears about a comment.
    const reply = (await write(benToken, post.id, "Agreed", top.id)).data.comment;
    expect((await notices(annToken))[0]).toMatchObject({ kind: "reply", commentId: reply.id, postId: post.id, people: [{ name: "Ben" }] });
    expect((await notices(authorToken))[0]).toMatchObject({ kind: "comment", commentId: reply.id });
    // Ann answering her own comment's reply does not tell herself.
    await write(annToken, post.id, "Thanks", top.id);
    expect((await notices(annToken)).map((n: any) => n.kind)).toEqual(["reply"]);

    // The author answers Ann's comment: one notice for her, none for the author's own action.
    await write(authorToken, post.id, `Thank you @${cara.handle} and @${author.handle}`, top.id);
    expect((await notices(annToken)).map((n: any) => [n.kind, n.people[0].name])).toEqual([["reply", "Author"], ["reply", "Ben"]]);
    // @mention on the author's own post: Cara hears about it, nobody mentions themselves.
    expect((await notices(await signIn(cara)))[0]).toMatchObject({ kind: "mention", message: "mentioned you in a comment", postId: post.id });
    expect((await notices(authorToken)).some((n: any) => n.kind === "mention")).toBe(false);

    // Blocked people are not told.
    await prisma.blockedUser.create({ data: { blockerId: dan.id, blockedId: ann.id } });
    await write(annToken, post.id, `Hi @${dan.handle}`, reply.id);
    expect(await notices(await signIn(dan))).toEqual([]);
  });

  it("tells the story's author with 'replied to your comment' when they are the one answered", async () => {
    const [author, ann] = [await makeUser("Author"), await makeUser("Ann")];
    const [authorToken, annToken] = [await signIn(author), await signIn(ann)];
    const post = await makePost(author.id);
    const mine = (await write(authorToken, post.id, "My own first comment")).data.comment;
    await write(annToken, post.id, "Nice", mine.id);
    const first = (await notices(authorToken))[0];
    expect(first.kind).toBe("reply");
    expect(first.people[0].name).toBe("Ann");
  });

  it("deletes only your own comment, with its replies, and fixes the count", async () => {
    const [author, ann, ben] = [await makeUser("Author"), await makeUser("Ann"), await makeUser("Ben")];
    const [annToken, benToken] = [await signIn(ann), await signIn(ben)];
    const post = await makePost(author.id);
    const top = (await write(annToken, post.id, "Top")).data.comment;
    const reply = (await write(benToken, post.id, "Reply", top.id)).data.comment;
    await write(annToken, post.id, "Other");

    expect((await call("remove", "DELETE", benToken, { id: top.id })).code).toBe("NOT_FOUND");
    expect((await call("remove", "DELETE", annToken, { id: 2_000_000_000 })).code).toBe("NOT_FOUND");
    expect((await call("remove", "DELETE", annToken, { id: top.id })).data).toEqual({ removed: 2, total: 1 });
    expect((await call("remove", "DELETE", annToken, { id: top.id })).code).toBe("NOT_FOUND");
    expect(await prisma.postComment.count({ where: { id: reply.id } })).toBe(0);
    expect((await read(benToken, post.id)).data).toMatchObject({ total: 1 });
  });

  it("reports one comment with the website's reasons, once per person, never your own", async () => {
    const [author, ann, ben] = [await makeUser("Author"), await makeUser("Ann"), await makeUser("Ben")];
    const [annToken, benToken] = [await signIn(ann), await signIn(ben)];
    const post = await makePost(author.id);
    const top = (await write(annToken, post.id, "Rude words")).data.comment;
    const other = (await write(annToken, post.id, "Fine words")).data.comment;

    expect((await call("report", "POST", benToken, { id: top.id, body: { reason: "not a reason" } })).code).toBe("VALIDATION_FAILED");
    expect((await call("report", "POST", annToken, { id: top.id, body: { reason: "Spam" } })).code).toBe("VALIDATION_FAILED");
    expect((await call("report", "POST", benToken, { id: 2_000_000_000, body: { reason: "Spam" } })).code).toBe("NOT_FOUND");
    expect((await call("report", "POST", benToken, { id: top.id, body: { reason: "Spam", details: "  Insults  " } })).data).toEqual({ done: true });
    expect((await call("report", "POST", benToken, { id: top.id, body: { reason: "Harassment" } })).data).toEqual({ done: true });
    expect((await call("report", "POST", benToken, { id: other.id, body: { reason: "Spam" } })).data).toEqual({ done: true });

    const rows = await prisma.contentReport.findMany({ where: { postId: post.id, reporterId: ben.id }, orderBy: { commentId: "asc" } });
    expect(rows.map((r: any) => [r.commentId, r.reason, r.status])).toEqual([[top.id, "Harassment", "PENDING"], [other.id, "Spam", "PENDING"]]);
    expect(rows[0].description).toBeNull();
    // The post can be reported on its own too, once.
    const { fileContentReport } = await import("@/lib/content-report");
    await fileContentReport({ post: { id: post.id, title: "x" }, reporterId: ben.id, reason: "Spam" });
    await fileContentReport({ post: { id: post.id, title: "x" }, reporterId: ben.id, reason: "Harassment" });
    expect(await prisma.contentReport.count({ where: { postId: post.id, reporterId: ben.id } })).toBe(3);
    // The comment going away takes its reports with it.
    await call("remove", "DELETE", annToken, { id: top.id });
    expect(await prisma.contentReport.count({ where: { postId: post.id, reporterId: ben.id } })).toBe(2);
  });

  it("gives the editors one entry per reported comment, and removing it leaves the story alone", async () => {
    const { callWebRoute, loadWebUser } = await import("@/server/http/web-bridge");
    const adminRoute = await import("../../app/api/admin/content-reports/route");
    const [author, ann, ben, admin] = [await makeUser("Author"), await makeUser("Ann"), await makeUser("Ben"), await makeUser("Admin", { role: "ADMIN" })];
    const [annToken, benToken] = [await signIn(ann), await signIn(ben)];
    const post = await makePost(author.id, { title: "Reported story" });
    const rude = (await write(annToken, post.id, "Rude words")).data.comment;
    await write(benToken, post.id, "A reply", rude.id);
    const fine = (await write(annToken, post.id, "Fine words")).data.comment;
    await call("report", "POST", benToken, { id: rude.id, body: { reason: "Harassment" } });
    await call("report", "POST", benToken, { id: fine.id, body: { reason: "Spam" } });
    const { fileContentReport } = await import("@/lib/content-report");
    await fileContentReport({ post: { id: post.id, title: "Reported story" }, reporterId: ben.id, reason: "Spam" });

    const as = await loadWebUser(admin.id);
    const queue = async () => (await callWebRoute(as, adminRoute.GET, { path: "/api/admin/content-reports", query: { status: "PENDING", limit: 50 } })).json;
    const ours = (list: any) => list.data.filter((i: any) => i.postId === post.id);
    expect(ours(await queue()).map((i: any) => [i.commentId === null ? "post" : i.comment.text, i.reportCount]).sort()).toEqual([["Fine words", 1], ["Rude words", 1], ["post", 1]]);

    const patch = (body: object) => callWebRoute(as, adminRoute.PATCH, { method: "PATCH", path: "/api/admin/content-reports", body });
    // Dismissing the post's own report leaves the comment reports; dismissing a comment's leaves the others.
    expect((await patch({ postId: post.id, action: "dismiss" })).status).toBe(200);
    expect((await patch({ postId: post.id, commentId: fine.id, action: "dismiss" })).status).toBe(200);
    expect(ours(await queue()).map((i: any) => i.comment?.text)).toEqual(["Rude words"]);
    // Removing the comment deletes it and its reply, fixes the count, tells its author, keeps the story.
    expect((await patch({ postId: post.id, commentId: rude.id, action: "remove", reason: "Insults" })).status).toBe(200);
    expect(await prisma.post.findUnique({ where: { id: post.id }, select: { commentsCount: true } })).toEqual({ commentsCount: 1 });
    expect(ours(await queue())).toEqual([]);
    expect((await notices(annToken)).find((n: any) => n.kind === "removed")).toMatchObject({ message: "Insults" });
    expect((await read(annToken, post.id)).data.items.map((c: any) => c.text)).toEqual(["Fine words"]);
  });

  it("hearts a comment or reply, counts the hearts from the rows, and is safe to repeat", async () => {
    const [author, ann, ben] = [await makeUser("Author"), await makeUser("Ann"), await makeUser("Ben")];
    const [annToken, benToken] = [await signIn(ann), await signIn(ben)];
    const post = await makePost(author.id);
    const top = (await write(annToken, post.id, "Nice story")).data.comment;
    const reply = (await write(benToken, post.id, "Agreed", top.id)).data.comment;
    expect(top).toMatchObject({ likes: 0, liked: false });

    expect((await call("like", "PUT", benToken, { id: top.id })).data).toEqual({ liked: true, likes: 1 });
    expect((await call("like", "PUT", benToken, { id: top.id })).data).toEqual({ liked: true, likes: 1 });
    expect((await call("like", "PUT", annToken, { id: top.id })).data).toEqual({ liked: true, likes: 2 });
    expect((await call("like", "PUT", annToken, { id: reply.id })).data).toEqual({ liked: true, likes: 1 });

    // Each reader sees the total and whether they hearted it, in the list and in the replies.
    const asBen = (await read(benToken, post.id)).data.items[0];
    expect(asBen).toMatchObject({ id: top.id, likes: 2, liked: true });
    const asAuthor = (await read(await signIn(author), post.id)).data.items[0];
    expect(asAuthor).toMatchObject({ likes: 2, liked: false });
    const replies = (await read(annToken, post.id, `?parentId=${top.id}`)).data.items;
    expect(replies[0]).toMatchObject({ id: reply.id, likes: 1, liked: true });

    expect((await call("unlike", "DELETE", benToken, { id: top.id })).data).toEqual({ liked: false, likes: 1 });
    expect((await call("unlike", "DELETE", benToken, { id: top.id })).data).toEqual({ liked: false, likes: 1 });
    expect((await read(benToken, post.id)).data.items[0]).toMatchObject({ likes: 1, liked: false });

    // The hearts go when the comment goes.
    await call("remove", "DELETE", annToken, { id: top.id });
    expect(await prisma.commentLike.count({ where: { commentId: { in: [top.id, reply.id] } } })).toBe(0);
  });

  it("won't heart a comment the person can't see, or one that isn't there", async () => {
    const [author, ann, ben] = [await makeUser("Author"), await makeUser("Ann"), await makeUser("Ben")];
    const [annToken, benToken] = [await signIn(ann), await signIn(ben)];
    const post = await makePost(author.id);
    const top = (await write(annToken, post.id, "Hello")).data.comment;
    await prisma.blockedUser.create({ data: { blockerId: ben.id, blockedId: ann.id } });
    expect((await call("like", "PUT", benToken, { id: top.id })).code).toBe("NOT_FOUND");
    expect((await call("like", "PUT", benToken, { id: 999999999 })).code).toBe("NOT_FOUND");
    expect(await prisma.commentLike.count({ where: { commentId: top.id } })).toBe(0);
  });

  it("hearts on the website too: same list fields, same service, same block rule", async () => {
    const { callWebRoute, loadWebUser } = await import("@/server/http/web-bridge");
    const webList = (await import("../../app/api/posts/[id]/comments/route")).GET;
    const webLike = await import("../../app/api/comments/[id]/like/route");
    const [author, ann, ben] = [await makeUser("Author"), await makeUser("Ann"), await makeUser("Ben")];
    const [annToken, benToken] = [await signIn(ann), await signIn(ben)];
    const post = await makePost(author.id);
    const top = (await write(annToken, post.id, "Nice story")).data.comment;
    const reply = (await write(benToken, post.id, "Agreed", top.id)).data.comment;
    const [asAnn, asBen] = [await loadWebUser(ann.id), await loadWebUser(ben.id)];
    const heart = (user: any, id: number, method: "PUT" | "DELETE") =>
      callWebRoute(user, webLike[method], { method, path: `/api/comments/${id}/like`, params: { id: String(id) } });
    const list = (user: any, query: Record<string, string> = {}) =>
      callWebRoute(user, webList, { path: `/api/posts/${post.id}/comments`, query, params: { id: String(post.id) } });

    // The list carries likes and liked on comments and replies, for the reader asking.
    expect((await list(asBen)).json.comments[0]).toMatchObject({ id: top.id, likes: 0, liked: false });
    expect((await heart(asBen, top.id, "PUT")).json).toEqual({ liked: true, likes: 1 });
    expect((await heart(asBen, top.id, "PUT")).json).toEqual({ liked: true, likes: 1 });
    expect((await heart(asAnn, reply.id, "PUT")).json).toEqual({ liked: true, likes: 1 });
    expect((await list(asBen)).json.comments[0]).toMatchObject({ likes: 1, liked: true });
    expect((await list(asAnn)).json.comments[0]).toMatchObject({ likes: 1, liked: false });
    expect((await list(asAnn, { parentId: String(top.id) })).json.comments[0]).toMatchObject({ id: reply.id, likes: 1, liked: true });
    // The app sees the same hearts: one table, one count.
    expect((await read(annToken, post.id)).data.items[0]).toMatchObject({ likes: 1, liked: false });

    expect((await heart(asBen, top.id, "DELETE")).json).toEqual({ liked: false, likes: 0 });
    // Not found, blocked and signed-out answers.
    expect((await heart(asBen, 999999999, "PUT")).status).toBe(404);
    await prisma.blockedUser.create({ data: { blockerId: ben.id, blockedId: ann.id } });
    expect((await heart(asBen, top.id, "PUT")).status).toBe(404);
    const signedOut = await webLike.PUT(new NextRequest("https://albizmedia.com/api/comments/1/like", { method: "PUT" }), { params: Promise.resolve({ id: "1" }) });
    expect(signedOut.status).toBe(401);
  });

  it("tells the writer when someone hearts their comment: one row per comment, grouped, quiet when it should be", async () => {
    const [author, ann, ben, cy] = [await makeUser("Author"), await makeUser("Ann"), await makeUser("Ben"), await makeUser("Cy")];
    const [annToken, benToken, cyToken] = [await signIn(ann), await signIn(ben), await signIn(cy)];
    const post = await makePost(author.id);
    const top = (await write(annToken, post.id, "Nice story, really well put")).data.comment;
    const other = (await write(annToken, post.id, "A second thought")).data.comment;
    const mine = async () => (await call("notices", "GET", annToken, { query: "?filter=all" })).data.items.filter((i: any) => i.kind === "comment_like");

    // Your own heart tells no one.
    await call("like", "PUT", annToken, { id: top.id });
    expect(await mine()).toHaveLength(0);

    // Ben's heart: one row, with the comment's words and the comment to show first.
    await call("like", "PUT", benToken, { id: top.id });
    let rows = await mine();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "comment_like", peopleCount: 1, postId: post.id, commentId: top.id, commentText: "Nice story, really well put", unread: true });
    expect(rows[0].people[0].id).toBe(ben.id);

    // Taking it back and giving it again does not raise it a second time.
    await prisma.$executeRaw`UPDATE "Notification" SET unread = false WHERE "recipientId" = ${ann.id}`;
    await call("unlike", "DELETE", benToken, { id: top.id });
    await call("like", "PUT", benToken, { id: top.id });
    rows = await mine();
    expect(rows).toHaveLength(1);
    expect(rows[0].unread).toBe(false);

    // A second person on the same comment joins the same row and raises it.
    await call("like", "PUT", cyToken, { id: top.id });
    rows = await mine();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ peopleCount: 2, unread: true });

    // The Likes switch is respected.
    await prisma.user.update({ where: { id: ann.id }, data: { notificationPrefs: { push: { likes: false } } } });
    await call("like", "PUT", benToken, { id: other.id });
    expect((await mine()).filter((i: any) => i.commentId === other.id)).toHaveLength(0);

    // A comment that is gone takes its hearts' rows with it.
    await call("remove", "DELETE", annToken, { id: top.id });
    expect(await mine()).toHaveLength(0);
  });

  it("stops a flood with the website's limit and a wait time", async () => {
    const [author, flood] = [await makeUser("Author"), await makeUser("Flood")];
    const token = await signIn(flood);
    const post = await makePost(author.id);
    let last: any;
    for (let i = 0; i < 31; i++) last = await write(token, post.id, `Spam ${i}`);
    expect(last.code).toBe("RATE_LIMITED");
  });
});
