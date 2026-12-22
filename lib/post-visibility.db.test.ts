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
vi.mock("@/lib/circle-email-service", () => ({ sendNewPostEmail: async () => {}, sendMentionEmail: async () => {}, sendLikeEmail: async () => {} }));
vi.mock("@/lib/realtime-publish", () => ({ publishToUser: () => {}, publishToUsers: () => {} }));
vi.mock("@/lib/activity-logger", () => ({ logActivity: () => {} }));
vi.mock("@/lib/admin-notifier", () => ({ notifyAdmin: () => {} }));

const d = /albiz_test/.test(process.env.DATABASE_URL || "") ? describe : describe.skip;

d("Circle-only posts (real Postgres)", () => {
  let prisma: any;
  let h: typeof import("@/lib/posts-handlers");
  const stamp = Date.now();
  const made: number[] = [];
  let author: any, circleFan: any, normalFan: any, normalMentioned: any, circlePost: number, publicPost: number;

  const req = (url: string, method = "GET", body?: unknown) =>
    new NextRequest(`http://localhost${url}`, { method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });
  const as = (u: any | null) => { signedIn = u ? { id: u.id, role: u.role, canPost: false, name: u.name } : null; };
  const settle = () => new Promise((r) => setTimeout(r, 300));
  const params = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

  const makeUser = async (tag: string, role: string) => {
    const u = await prisma.user.create({
      data: { name: `Vis ${tag}`, handle: `vis_${tag}_${stamp}`, email: `vis_${tag}_${stamp}@example.test`, password: "x", title: "", avatar: "", role },
    });
    made.push(u.id);
    return u;
  };

  beforeAll(async () => {
    ({ prisma } = await import("@/lib/prisma"));
    h = await import("@/lib/posts-handlers");
    author = await makeUser("author", "CIRCLE");
    circleFan = await makeUser("circlefan", "CIRCLE");
    normalFan = await makeUser("normalfan", "NORMAL");
    normalMentioned = await makeUser("mention", "NORMAL");
    for (const f of [circleFan, normalFan]) await prisma.userFollow.create({ data: { followerId: f.id, followingId: author.id } });

    as(author);
    circlePost = (await (await h.createPost(req("/api/posts", "POST", {
      type: "post", status: "published", visibility: "circle", content: `Members only @${normalMentioned.handle} #vis${stamp}`,
    }))).json()).id;
    publicPost = (await (await h.createPost(req("/api/posts", "POST", { type: "post", status: "published", content: `Hello all #vis${stamp}` }))).json()).id;
    await settle();
  });

  beforeEach(() => { pushes.length = 0; });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.notification.deleteMany({ where: { OR: [{ userId: { in: made } }, { recipientId: { in: made } }] } });
    await prisma.post.deleteMany({ where: { userId: { in: made } } });
    await prisma.userFollow.deleteMany({ where: { followerId: { in: made } } });
    await prisma.user.deleteMany({ where: { id: { in: made } } });
    await prisma.$disconnect();
  });

  it("stores the choice, and refuses an unknown value", async () => {
    expect((await prisma.post.findUnique({ where: { id: circlePost } })).visibility).toBe("circle");
    expect((await prisma.post.findUnique({ where: { id: publicPost } })).visibility).toBe("public");
    as(author);
    expect((await h.createPost(req("/api/posts", "POST", { type: "post", content: "x", visibility: "friends" }))).status).toBe(400);
  });

  it("announces a Circle-only post to Circle followers only, and skips non-Circle mentions", async () => {
    const rows = await prisma.notification.findMany({ where: { postId: circlePost }, select: { type: true, recipientId: true } });
    expect(rows).toEqual([{ type: "NEW_POST", recipientId: circleFan.id }]);
  });

  it("profile lists: the author and Circle members see it, others and visitors do not", async () => {
    const ids = async (who: any | null) => {
      as(who);
      const list = await (await h.listPosts(req(`/api/posts?userId=${author.id}`), { admin: false })).json();
      return list.map((p: any) => p.id);
    };
    expect(await ids(author)).toEqual(expect.arrayContaining([circlePost, publicPost]));
    expect(await ids(circleFan)).toEqual(expect.arrayContaining([circlePost, publicPost]));
    expect(await ids(normalFan)).toEqual([publicPost]);
    expect(await ids(null)).toEqual([publicPost]);
    // Asking by id (the Saved page) does not get around it.
    as(normalFan);
    const byIds = await (await h.listPosts(req(`/api/posts?ids=${circlePost},${publicPost}`), { admin: false })).json();
    expect(byIds.map((p: any) => p.id)).toEqual([publicPost]);
  });

  it("single-post actions answer 'not found' to people who may not see it", async () => {
    const detail = (await import("@/app/api/posts/[id]/route")).GET;
    const comments = await import("@/app/api/posts/[id]/comments/route");
    const like = (await import("@/app/api/posts/[id]/like/route")).POST;

    as(normalFan);
    expect((await detail(req(`/api/posts/${circlePost}`), params(circlePost))).status).toBe(404);
    expect((await comments.GET(req(`/api/posts/${circlePost}/comments`), params(circlePost))).status).toBe(404);
    expect((await comments.POST(req(`/api/posts/${circlePost}/comments`, "POST", { text: "hi" }), params(circlePost))).status).toBe(404);
    expect((await like(req(`/api/posts/${circlePost}/like`, "POST", { action: "like" }), params(circlePost))).status).toBe(404);

    as(circleFan);
    expect((await detail(req(`/api/posts/${circlePost}`), params(circlePost))).status).toBe(200);
    expect((await comments.GET(req(`/api/posts/${circlePost}/comments`), params(circlePost))).status).toBe(200);
  });

  it("hashtag page and post search leave it out for others", async () => {
    const tag = (await import("@/app/api/hashtag/[tag]/route")).GET;
    const tagIds = async () => (await (await tag(req(`/api/hashtag/vis${stamp}`), { params: Promise.resolve({ tag: `vis${stamp}` }) })).json()).posts.map((p: any) => p.id);
    as(normalFan);
    expect(await tagIds()).toEqual([publicPost]);
    as(circleFan);
    expect((await tagIds()).sort()).toEqual([circlePost, publicPost].sort());
  });

  it("the mobile app's lists drop it too (toFeedItems and the profile list)", async () => {
    const { personContent } = await import("@/server/services/people");
    const forNormal = await personContent(normalFan.id, String(author.id), { kind: "post", limit: 20 });
    expect(forNormal.items.map((i: any) => i.id)).toEqual([publicPost]);
    const forCircle = await personContent(circleFan.id, String(author.id), { kind: "post", limit: 20 });
    expect(forCircle.items.map((i: any) => i.id).sort()).toEqual([circlePost, publicPost].sort());
  });

  it("the mobile app gets the photo list in order and the Circle tag", async () => {
    as(author);
    const urls = [1, 2, 3].map((n) => `https://example.com/vis-${stamp}-${n}.jpg`);
    const id = (await (await h.createPost(req("/api/posts", "POST", {
      type: "post", status: "published", visibility: "circle", content: "Three photos", media: urls,
    }))).json()).id;
    const { personContent } = await import("@/server/services/people");
    const items = (await personContent(circleFan.id, String(author.id), { kind: "post", limit: 20 })).items as any[];
    const three = items.find((i) => i.id === id);
    expect(three.visibility).toBe("circle");
    expect(three.media).toEqual(urls.map((url) => ({ url, kind: "image" })));
    expect(three.imageUrl).toBe(urls[0]);
    const plain = items.find((i) => i.id === publicPost);
    expect(plain.visibility).toBe("public");
    expect(plain.media).toEqual([]);
  });

  it("the owner can switch a post to public", async () => {
    as(author);
    expect((await h.updatePost(req("/api/posts", "PUT", { postId: circlePost, visibility: "public" }), { admin: false })).status).toBe(200);
    as(normalFan);
    const list = await (await h.listPosts(req(`/api/posts?userId=${author.id}`), { admin: false })).json();
    expect(list.map((p: any) => p.id)).toEqual(expect.arrayContaining([circlePost, publicPost]));
  });
});
