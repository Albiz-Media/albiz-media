import { NextRequest, NextResponse } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Who is signed in for the next call; the handlers read it through getAuthUser.
let signedIn: { id: number; role: string; canPost: boolean; name: string } | null = null;
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/app/lib/auth", () => ({
  getAuthUser: async () => signedIn,
  unauthorized: () => NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
}));
const pushes: Array<{ userId: number; kind: string }> = [];
vi.mock("@/lib/fcm-send", () => ({ sendPushToUser: async (userId: number, p: { kind: string }) => { pushes.push({ userId, kind: p.kind }); } }));
vi.mock("@/lib/push-later", () => ({ pushLater: (userId: number, p: { kind: string }) => { pushes.push({ userId, kind: p.kind }); } }));
vi.mock("@/lib/circle-email-service", () => ({ sendNewPostEmail: async () => {}, sendMentionEmail: async () => {} }));
vi.mock("@/lib/realtime-publish", () => ({ publishToUser: () => {}, publishToUsers: () => {} }));
vi.mock("@/lib/activity-logger", () => ({ logActivity: () => {} }));
vi.mock("@/lib/admin-notifier", () => ({ notifyAdmin: () => {} }));

const d = /albiz_test/.test(process.env.DATABASE_URL || "") ? describe : describe.skip;

d("publishing a saved draft, and posts with several photos (real Postgres)", () => {
  let prisma: any;
  let h: typeof import("@/lib/posts-handlers");
  const stamp = Date.now();
  const made: number[] = [];
  let author: any, follower: any, mentioned: any;
  const pic = (n: number) => `https://cdn.example.com/posts/${stamp}-${n}.jpg`;

  const req = (method: string, body: unknown) =>
    new NextRequest("http://localhost/api/posts", { method, body: JSON.stringify(body), headers: { "content-type": "application/json" } });
  const as = (u: any) => { signedIn = { id: u.id, role: u.role, canPost: false, name: u.name }; };
  const settle = () => new Promise((r) => setTimeout(r, 300));
  const notices = (postId: number) =>
    prisma.notification.findMany({ where: { postId }, select: { type: true, recipientId: true } });

  const makeUser = async (tag: string, role: string) => {
    const u = await prisma.user.create({
      data: { name: `Pub ${tag}`, handle: `pub_${tag}_${stamp}`, email: `pub_${tag}_${stamp}@example.test`, password: "x", title: "", avatar: "", role },
    });
    made.push(u.id);
    return u;
  };

  beforeAll(async () => {
    ({ prisma } = await import("@/lib/prisma"));
    h = await import("@/lib/posts-handlers");
    author = await makeUser("author", "CIRCLE");
    follower = await makeUser("follower", "NORMAL");
    mentioned = await makeUser("mentioned", "NORMAL");
    await prisma.userFollow.create({ data: { followerId: follower.id, followingId: author.id } });
  });

  beforeEach(() => { pushes.length = 0; });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.notification.deleteMany({ where: { userId: { in: made } } });
    await prisma.post.deleteMany({ where: { userId: { in: made } } });
    await prisma.userFollow.deleteMany({ where: { followerId: { in: made } } });
    await prisma.user.deleteMany({ where: { id: { in: made } } });
    await prisma.$disconnect();
  });

  it("saving a draft notifies nobody; publishing it notifies like a new post and takes the publish time", async () => {
    as(author);
    const created = await (await h.createPost(req("POST", {
      type: "post", status: "draft", content: `Launch day @${mentioned.handle}`, media: [pic(1)],
    }))).json();
    await settle();
    expect(await notices(created.id)).toEqual([]);
    expect(pushes).toEqual([]);

    // The draft is a few days old by the time it goes out.
    const old = new Date(Date.now() - 3 * 24 * 3600 * 1000);
    await prisma.post.update({ where: { id: created.id }, data: { createdAt: old, date: "Dec 1st 2026" } });

    const res = await h.updatePost(req("PUT", { postId: created.id, status: "published", content: `Launch day @${mentioned.handle}` }), { admin: false });
    expect(res.status).toBe(200);
    await settle();

    const post = await prisma.post.findUnique({ where: { id: created.id } });
    expect(post.status).toBe("published");
    expect(post.createdAt.getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect(post.date).not.toBe("Dec 1st 2026");

    const rows = await notices(created.id);
    expect(rows).toEqual(expect.arrayContaining([
      { type: "NEW_POST", recipientId: follower.id },
      { type: "MENTION", recipientId: mentioned.id },
    ]));
    expect(pushes).toEqual(expect.arrayContaining([
      { userId: follower.id, kind: "NEW_POST" },
      { userId: mentioned.id, kind: "MENTION" },
    ]));
  });

  it("editing a post that is already live does not notify again or move its time", async () => {
    as(author);
    const created = await (await h.createPost(req("POST", { type: "post", content: "Already live" }))).json();
    await settle();
    const before = await prisma.post.findUnique({ where: { id: created.id } });
    pushes.length = 0;
    await h.updatePost(req("PUT", { postId: created.id, status: "published", content: "Already live, edited" }), { admin: false });
    await settle();
    const after = await prisma.post.findUnique({ where: { id: created.id } });
    expect(after.createdAt.getTime()).toBe(before.createdAt.getTime());
    expect(pushes).toEqual([]);
  });

  it("keeps several photos in order, mirrors the first as the cover, and replaces the list on edit", async () => {
    as(author);
    const created = await (await h.createPost(req("POST", { type: "post", content: "Album", media: [pic(1), pic(2), pic(3)] }))).json();
    const media = async () => (await prisma.postMedia.findMany({ where: { postId: created.id }, orderBy: { position: "asc" } })).map((m: any) => m.url);
    expect(await media()).toEqual([pic(1), pic(2), pic(3)]);
    expect((await prisma.post.findUnique({ where: { id: created.id } })).image).toBe(pic(1));

    await h.updatePost(req("PUT", { postId: created.id, media: [pic(3), pic(1)] }), { admin: false });
    expect(await media()).toEqual([pic(3), pic(1)]);
    expect((await prisma.post.findUnique({ where: { id: created.id } })).image).toBe(pic(3));

    // An old client that only sends `image` still works and leaves one item.
    await h.updatePost(req("PUT", { postId: created.id, image: pic(2) }), { admin: false });
    expect(await media()).toEqual([pic(2)]);

    // The drafts and profile lists return the media in order.
    const draft = await (await h.createPost(req("POST", { type: "post", status: "draft", content: "d", media: [pic(4), pic(5)] }))).json();
    const list = await (await h.listPosts(new NextRequest(`http://localhost/api/posts?status=drafts&userId=${author.id}`), { admin: false })).json();
    expect(list.find((p: any) => p.id === draft.id).media.map((m: any) => m.url)).toEqual([pic(4), pic(5)]);
  });

  it("refuses more than 10 items, duplicates and unsafe URLs", async () => {
    as(author);
    const eleven = Array.from({ length: 11 }, (_, i) => pic(100 + i));
    expect((await h.createPost(req("POST", { type: "post", content: "x", media: eleven }))).status).toBe(400);
    expect((await h.createPost(req("POST", { type: "post", content: "x", media: [pic(1), pic(1)] }))).status).toBe(400);
    expect((await h.createPost(req("POST", { type: "post", content: "x", media: ["javascript:alert(1)"] }))).status).toBe(400);
  });
});
