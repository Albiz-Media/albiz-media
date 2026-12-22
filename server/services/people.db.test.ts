import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ uploads: [] as string[], reports: [] as { postId: number; reason: string; description?: string | null }[] }));

// The web cookie sign-in is never reached (the bridge answers getAuthUser first).
vi.mock("@/auth", () => ({ auth: async () => null }));
vi.mock("@/app/lib/email", () => ({ sendEmail: async () => {} }));
vi.mock("@/lib/circle-email-service", () => ({ sendLikeEmail: async () => {}, sendFollowEmail: async () => {} }));
vi.mock("@/lib/push-later", () => ({ pushLater: () => {} }));
vi.mock("@/lib/realtime-publish", () => ({ publishToUser: () => {}, publishToUsers: () => {} }));
vi.mock("@/lib/activity-logger", () => ({ logActivity: () => {} }));
vi.mock("@/lib/admin-notifier", () => ({ notifyAdmin: () => {} }));
vi.mock("@/lib/content-report", () => ({
  fileContentReport: async ({ post, reason, description }: { post: { id: number }; reason: string; description?: string | null }) =>
    void h.reports.push({ postId: post.id, reason, description }),
}));
// Never touches real storage: the local .env points at the live container.
vi.mock("@/lib/blob-storage", () => ({
  MAX_UPLOAD_SIZE: 30 * 1024 * 1024,
  MAX_VIDEO_UPLOAD_SIZE: 100 * 1024 * 1024,
  blobStorageService: {
    isAvailable: true,
    containerName: "test",
    generateBlobName: (name: string) => `blob-${name}`,
    uploadFile: async (_buffer: Buffer, blobName: string) => void h.uploads.push(blobName),
    getFileUrl: (blobName: string) => `https://test.blob.core.windows.net/test/${blobName}?sig=1`,
    extractBlobName: () => null,
    resolveMediaUrl: (value: string | null) => value || null,
    deleteFile: async () => {},
  },
}));

const d = /albiz_test/.test(process.env.DATABASE_URL || "") ? describe : describe.skip;

d("Batch 2 mobile routes: profiles, edit, saved library, mute, block, report (real Postgres)", () => {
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
      me: await r("me"),
      overview: (await r("me/overview")).GET,
      person: (await r("users/[id]")).GET,
      content: (await r("users/[id]/content")).GET,
      handle: (await r("handles/[handle]")).GET,
      photo: await r("me/photo"),
      cover: await r("me/cover"),
      mute: await r("users/[id]/mute"),
      block: await r("users/[id]/block"),
      report: (await r("posts/[id]/report")).POST,
      notInterested: (await r("posts/[id]/not-interested")).POST,
      save: await r("saved/[postId]"),
      folders: await r("saved/folders"),
      items: (await r("saved/items")).GET,
      follow: await r("users/[id]/follow"),
    };
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.user.deleteMany({ where: { id: { in: made } } });
    await prisma.$disconnect();
  });

  beforeEach(() => {
    h.uploads.length = 0;
    h.reports.length = 0;
  });

  async function call(route: string, method: string, o: { body?: unknown; form?: FormData; token?: string; params?: object; query?: string } = {}) {
    counter += 1;
    const request = new NextRequest(`https://albizmedia.com/api/test${o.query ? `?${o.query}` : ""}`, {
      method,
      headers: {
        "x-forwarded-for": `10.${(counter >> 8) % 250}.${counter % 250}.4`,
        "x-client-info": "app=Albiz; v=1.0.0; build=3; platform=ios; os=18.7; model=iPhone 15",
        ...(o.body !== undefined ? { "content-type": "application/json" } : {}),
        ...(o.token ? { authorization: `Bearer ${o.token}` } : {}),
      },
      body: o.form ?? (o.body === undefined ? undefined : JSON.stringify(o.body)),
    });
    const handler = typeof routes[route] === "function" ? routes[route] : routes[route][method];
    const response = await handler(request, { params: Promise.resolve(o.params ?? {}) });
    const json = await response.json();
    return { status: response.status, data: json.data, code: json.error?.code, json };
  }

  async function makeUser(extra: Record<string, unknown> = {}) {
    const { hashPassword } = await import("@/app/lib/auth-crypto");
    const n = ++counter;
    const user = await prisma.user.create({
      data: {
        name: `Person ${n}`, handle: `p${stamp}${n}`, email: `p${n}_${stamp}@x.test`,
        password: await hashPassword(PASSWORD), title: "", avatar: "", emailVerified: new Date(), ...extra,
      },
    });
    made.push(user.id);
    return user;
  }

  const tokenOf = async (email: string) =>
    (await call("login", "POST", { body: { email, password: PASSWORD, installationId: `install-${counter}-p` } })).data.session.accessToken as string;

  async function post(userId: number, type: "ARTICLE" | "POST", minutesAgo: number, extra: Record<string, unknown> = {}) {
    return prisma.post.create({
      data: {
        userId, type, date: "Dec 14th 2026", tags: [], status: "published", createdAt: new Date(Date.now() - minutesAgo * 60_000),
        ...(type === "ARTICLE" ? { title: `Story ${minutesAgo}`, slug: `s-${stamp}-${++counter}`, description: "About it." } : { content: `<p>Post ${minutesAgo} #tech</p>` }),
        ...extra,
      },
    });
  }

  it("shows a profile by username or number, with counts and this person's relation", async () => {
    const author = await makeUser({ role: "AUTHOR", title: "Author", bio: "Writes about money.", location: "Dubai", website: "https://ravi.test" });
    const reader = await makeUser();
    const token = await tokenOf(reader.email);
    await post(author.id, "ARTICLE", 5);
    await post(author.id, "POST", 4);
    await post(author.id, "ARTICLE", 3, { status: "draft" });
    await call("follow", "PUT", { token, params: { id: String(author.id) } });

    const byHandle = await call("person", "GET", { token, params: { id: author.handle.toUpperCase() } });
    expect(byHandle.status).toBe(200);
    expect(byHandle.data).toMatchObject({
      id: author.id, handle: author.handle, title: "Author", bio: "Writes about money.", location: "Dubai", website: "https://ravi.test",
      counts: { followers: 1, following: 0, stories: 1, posts: 1 },
      viewer: { isMe: false, following: true, followsYou: false, muted: false, blocked: false },
    });
    expect((await call("person", "GET", { token, params: { id: String(author.id) } })).data.id).toBe(author.id);
    expect((await call("person", "GET", { token, params: { id: "no_such_person_x" } })).code).toBe("NOT_FOUND");
    expect((await call("person", "GET", { token, params: { id: String(reader.id) } })).data.viewer.isMe).toBe(true);
  });

  it("lists a person's stories and posts separately, newest first, in pages", async () => {
    const author = await makeUser({ role: "AUTHOR" });
    const reader = await makeUser();
    const token = await tokenOf(reader.email);
    for (const minutes of [50, 40, 30]) await post(author.id, "ARTICLE", minutes);
    await post(author.id, "POST", 20);
    await post(author.id, "ARTICLE", 10, { flagged: true });

    const first = await call("content", "GET", { token, params: { id: String(author.id) }, query: "kind=article&limit=2" });
    expect(first.data.items.map((i: any) => i.title)).toEqual(["Story 30", "Story 40"]);
    expect(typeof first.data.nextCursor).toBe("string");
    const second = await call("content", "GET", { token, params: { id: String(author.id) }, query: `kind=article&limit=2&cursor=${encodeURIComponent(first.data.nextCursor)}` });
    expect(second.data.items.map((i: any) => i.title)).toEqual(["Story 50"]);
    expect(second.data.nextCursor).toBeNull();

    const posts = await call("content", "GET", { token, params: { id: author.handle }, query: "kind=post" });
    expect(posts.data.items).toHaveLength(1);
    expect(posts.data.items[0]).toMatchObject({ kind: "post", text: "Post 20 #tech" });
    expect((await call("content", "GET", { token, params: { id: String(author.id) }, query: "cursor=forged.cursor" })).code).toBe("VALIDATION_FAILED");
  });

  it("edits the profile: fields, username rules, website check; only what is sent changes", async () => {
    const me = await makeUser({ title: "Old title", bio: "Old bio" });
    const other = await makeUser();
    const token = await tokenOf(me.email);
    await prisma.userInterest.create({ data: { userId: me.id, name: "tech" } });

    const handle = `maya_${counter}`;
    const done = await call("me", "PATCH", { token, body: { name: "Maya Profile", handle: handle.toUpperCase(), title: "Marketing Manager", location: "Dubai" } });
    expect(done.status).toBe(200);
    expect(done.data).toMatchObject({ name: "Maya Profile", handle, title: "Marketing Manager" });
    const after = await prisma.user.findUnique({ where: { id: me.id }, include: { interests: true } });
    expect(after.bio).toBe("Old bio"); // not sent, not changed
    expect(after.location).toBe("Dubai");
    expect(after.interests.map((i: any) => i.name)).toEqual(["tech"]); // the website's full save would have erased this

    expect((await call("me", "PATCH", { token, body: { bio: "" } })).status).toBe(200);
    expect((await prisma.user.findUnique({ where: { id: me.id } })).bio).toBeNull();

    const taken = await call("me", "PATCH", { token, body: { handle: other.handle } });
    expect(taken.code).toBe("VALIDATION_FAILED");
    expect(taken.json.error.fields.handle).toBe("This username is taken.");
    expect((await call("me", "PATCH", { token, body: { handle: "explore" } })).json.error.fields.handle).toBe("This username is not available.");
    expect((await call("me", "PATCH", { token, body: { handle: "a b" } })).code).toBe("VALIDATION_FAILED");
    expect((await call("me", "PATCH", { token, body: { website: "javascript:alert(1)" } })).code).toBe("VALIDATION_FAILED");
    expect((await call("me", "PATCH", { token, body: { website: "maya.design" } })).status).toBe(200);
    expect((await prisma.user.findUnique({ where: { id: me.id } })).website).toBe("https://maya.design/");

    expect((await call("handle", "GET", { token, params: { handle: other.handle } })).data).toEqual({ available: false, reason: "taken" });
    expect((await call("handle", "GET", { token, params: { handle } })).data).toEqual({ available: true, reason: null });
  });

  it("uploads and removes the photo and cover (storage is a stand-in)", async () => {
    const me = await makeUser();
    const token = await tokenOf(me.email);
    const form = () => {
      const f = new FormData();
      f.set("file", new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])], "me.jpg", { type: "image/jpeg" }));
      return f;
    };
    const photo = await call("photo", "PUT", { token, form: form() });
    expect(photo.status).toBe(200);
    expect(photo.data.url).toContain(`users/${me.id}/avatar/blob-me.jpg`);
    expect(h.uploads).toEqual([`users/${me.id}/avatar/blob-me.jpg`]);
    expect((await prisma.user.findUnique({ where: { id: me.id } })).avatar).toContain("avatar/blob-me.jpg");

    expect((await call("cover", "PUT", { token, form: form() })).data.url).toContain("/cover/");
    expect((await call("person", "GET", { token, params: { id: String(me.id) } })).data.coverUrl).toContain("/cover/");

    const wrongType = new FormData();
    wrongType.set("file", new File(["hello"], "notes.txt", { type: "text/plain" }));
    expect((await call("photo", "PUT", { token, form: wrongType })).code).toBe("VALIDATION_FAILED");

    expect((await call("photo", "DELETE", { token })).data).toEqual({ url: null });
    expect((await call("cover", "DELETE", { token })).data).toEqual({ url: null });
    const cleared = await prisma.user.findUnique({ where: { id: me.id } });
    expect([cleared.avatar, cleared.coverPhoto]).toEqual(["", null]);
  });

  it("mute keeps the profile visible; block hides it both ways and ends follows", async () => {
    const author = await makeUser();
    const reader = await makeUser();
    const readerToken = await tokenOf(reader.email);
    const authorToken = await tokenOf(author.email);
    await call("follow", "PUT", { token: readerToken, params: { id: String(author.id) } });
    await call("follow", "PUT", { token: authorToken, params: { id: String(reader.id) } });

    expect((await call("mute", "PUT", { token: readerToken, params: { id: String(author.id) } })).data).toEqual({ muted: true });
    expect((await call("person", "GET", { token: readerToken, params: { id: String(author.id) } })).data.viewer.muted).toBe(true);
    expect((await call("mute", "DELETE", { token: readerToken, params: { id: String(author.id) } })).data).toEqual({ muted: false });

    expect((await call("block", "PUT", { token: readerToken, params: { id: String(author.id) } })).data).toEqual({ blocked: true });
    expect((await call("person", "GET", { token: readerToken, params: { id: String(author.id) } })).code).toBe("NOT_FOUND");
    expect((await call("person", "GET", { token: authorToken, params: { id: String(reader.id) } })).code).toBe("NOT_FOUND");
    expect(await prisma.userFollow.count({ where: { OR: [{ followerId: reader.id }, { followingId: reader.id }] } })).toBe(0);
    expect((await call("block", "DELETE", { token: readerToken, params: { id: String(author.id) } })).data).toEqual({ blocked: false });
    expect((await call("person", "GET", { token: readerToken, params: { id: String(author.id) } })).status).toBe(200);
    expect((await call("block", "PUT", { token: readerToken, params: { id: String(reader.id) } })).code).toBe("VALIDATION_FAILED");
  });

  it("reports a post to the editors with the website's reasons and optional details; not your own", async () => {
    const author = await makeUser();
    const reader = await makeUser();
    const token = await tokenOf(reader.email);
    const p = await post(author.id, "POST", 1);
    expect((await call("report", "POST", { token, params: { id: String(p.id) }, body: { reason: "Spam" } })).data).toEqual({ done: true });
    expect((await call("report", "POST", { token, params: { id: String(p.id) }, body: { reason: "Hate speech", details: "  Insults a group.  " } })).data).toEqual({ done: true });
    expect(h.reports).toEqual([
      { postId: p.id, reason: "Spam", description: null },
      { postId: p.id, reason: "Hate speech", description: "Insults a group." },
    ]);
    // The old app spellings and made-up reasons are refused, as are details over 500 letters.
    for (const body of [{ reason: "Made up" }, { reason: "Inappropriate Content" }, { reason: "Other", details: "x".repeat(501) }]) {
      expect((await call("report", "POST", { token, params: { id: String(p.id) }, body })).code).toBe("VALIDATION_FAILED");
    }
    expect((await call("report", "POST", { token, params: { id: "999999999" }, body: { reason: "Spam" } })).code).toBe("NOT_FOUND");
    const own = await post(reader.id, "POST", 1);
    expect((await call("report", "POST", { token, params: { id: String(own.id) }, body: { reason: "Spam" } })).code).toBe("VALIDATION_FAILED");
    expect(h.reports).toHaveLength(2);
  });

  it("not interested is recorded for this person and keeps the post out of their feeds", async () => {
    const author = await makeUser();
    const reader = await makeUser();
    const token = await tokenOf(reader.email);
    const p = await post(author.id, "ARTICLE", 1);
    expect((await call("notInterested", "POST", { token, params: { id: String(p.id) } })).data).toEqual({ done: true });
    expect(await prisma.postEngagement.count({ where: { userId: reader.id, postId: p.id, action: "not_interested" } })).toBe(1);
    expect(await prisma.postImpression.count({ where: { userId: reader.id, postId: p.id } })).toBe(1);
    // Again is fine; an unknown post is a clean NOT_FOUND.
    expect((await call("notInterested", "POST", { token, params: { id: String(p.id) } })).data).toEqual({ done: true });
    expect((await call("notInterested", "POST", { token, params: { id: "999999999" } })).code).toBe("NOT_FOUND");
  });

  it("the saved library filters by folder and kind, pages, and leaves out blocked authors", async () => {
    const author = await makeUser({ role: "AUTHOR" });
    const blockedAuthor = await makeUser();
    const me = await makeUser();
    const token = await tokenOf(me.email);
    const a1 = await post(author.id, "ARTICLE", 30);
    const a2 = await post(author.id, "ARTICLE", 20);
    const p1 = await post(author.id, "POST", 10);
    const hidden = await post(blockedAuthor.id, "ARTICLE", 5);
    const folder = (await call("folders", "POST", { token, body: { name: "Fintech" } })).data;
    for (const [p, folderId] of [[a1, null], [a2, folder.id], [p1, null], [hidden, null]] as const) {
      await call("save", "PUT", { token, params: { postId: String(p.id) }, body: { folderId } });
    }
    await call("block", "PUT", { token, params: { id: String(blockedAuthor.id) } });

    const all = await call("items", "GET", { token });
    expect(all.data.items.map((i: any) => i.id)).toEqual([p1.id, a2.id, a1.id]);
    expect((await call("items", "GET", { token, query: "folder=quick" })).data.items.map((i: any) => i.id)).toEqual([p1.id, a1.id]);
    expect((await call("items", "GET", { token, query: `folder=${folder.id}` })).data.items.map((i: any) => i.id)).toEqual([a2.id]);
    expect((await call("items", "GET", { token, query: "kind=post" })).data.items.map((i: any) => i.id)).toEqual([p1.id]);
    const page1 = await call("items", "GET", { token, query: "limit=2" });
    expect(page1.data.items).toHaveLength(2);
    const page2 = await call("items", "GET", { token, query: `limit=2&cursor=${encodeURIComponent(page1.data.nextCursor)}` });
    expect(page2.data.items.map((i: any) => i.id)).toEqual([a1.id]);
    expect((await call("items", "GET", { token, query: "folder=999999999" })).code).toBe("NOT_FOUND");

    await prisma.userInterest.createMany({ data: [{ userId: me.id, name: "ai" }, { userId: me.id, name: "crypto" }] });
    const overview = (await call("overview", "GET", { token })).data;
    expect(overview).toMatchObject({
      savedCount: 4, folderCount: 1, twoFactorEnabled: false, mutedCount: 0, blockedCount: 1,
      push: { posts: true, stories: true }, profile: { id: me.id, viewer: { isMe: true } },
    });
    // The Quick settings numbers follow mute and the push switches; an erased account is not counted.
    await call("mute", "PUT", { token, params: { id: String(author.id) } });
    await prisma.user.update({ where: { id: me.id }, data: { notificationPrefs: { push: { posts: false }, language: "en" } } });
    await prisma.user.update({ where: { id: blockedAuthor.id }, data: { deletedAt: new Date() } });
    expect((await call("overview", "GET", { token })).data).toMatchObject({ mutedCount: 1, blockedCount: 0, push: { posts: false, stories: true } });
    // Topic names come with the ids; a topic from before the fixed list keeps its own word.
    expect(overview.interests).toEqual([{ id: "ai", label: "AI" }, { id: "crypto", label: "Crypto" }]);
  });
});
