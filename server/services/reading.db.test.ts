import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The web cookie sign-in is never reached: the bridge answers getAuthUser first. Stubbed only
// because next-auth cannot be imported in the test runner.
vi.mock("@/auth", () => ({ auth: async () => null }));
// Side effects of the website routes that these calls reach: no real mail, push or storage.
vi.mock("@/app/lib/email", () => ({ sendEmail: async () => {} }));
vi.mock("@/lib/circle-email-service", () => ({ sendLikeEmail: async () => {}, sendFollowEmail: async () => {} }));
vi.mock("@/lib/push-later", () => ({ pushLater: () => {} }));
vi.mock("@/lib/realtime-publish", () => ({ publishToUser: () => {}, publishToUsers: () => {} }));
vi.mock("@/lib/activity-logger", () => ({ logActivity: () => {} }));
vi.mock("@/lib/admin-notifier", () => ({ notifyAdmin: () => {} }));
// Never touches real storage: the local .env points at the live container.
vi.mock("@/lib/blob-storage", () => ({
  blobStorageService: {
    isAvailable: false,
    extractBlobName: () => null,
    resolveMediaUrl: (value: string | null) => value || null,
    deleteFile: async () => {},
  },
}));

// Refuses to run unless pointed at the disposable test database.
const d = /albiz_test/.test(process.env.DATABASE_URL || "") ? describe : describe.skip;

d("Batch 1 mobile routes: feed, article, like, save, follow, getting started (real Postgres)", () => {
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
    const r = (path: string) => import(`../../app/api/mobile/v1/${path}/route`);
    routes = {
      login: (await r("auth/login")).POST,
      me: await r("me"),
      feed: await r("feed"),
      article: await r("articles/[key]"),
      like: await r("posts/[id]/like"),
      folders: await r("saved/folders"),
      save: await r("saved/[postId]"),
      follow: await r("users/[id]/follow"),
      topics: await r("topics"),
      interests: await r("me/interests"),
      suggested: await r("people/suggested"),
    };
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.user.deleteMany({ where: { id: { in: made } } });
    await prisma.$disconnect();
  });

  async function call(route: string, method: string, options: { body?: unknown; token?: string; params?: object; query?: string } = {}) {
    counter += 1;
    const request = new NextRequest(`https://albizmedia.com/api/test${options.query ? `?${options.query}` : ""}`, {
      method,
      headers: {
        "x-forwarded-for": `10.${(counter >> 8) % 250}.${counter % 250}.3`,
        "x-client-info": "app=Albiz; v=1.0.0; build=3; platform=ios; os=18.7; model=iPhone 15",
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const handler = typeof routes[route] === "function" ? routes[route] : routes[route][method];
    const response = await handler(request, { params: Promise.resolve(options.params ?? {}) });
    const json = await response.json();
    return { status: response.status, data: json.data, code: json.error?.code, json };
  }

  async function makeUser(extra: Record<string, unknown> = {}) {
    const { hashPassword } = await import("@/app/lib/auth-crypto");
    const n = ++counter;
    const user = await prisma.user.create({
      data: {
        name: `Person ${n}`, handle: `r${stamp}${n}`, email: `r${n}_${stamp}@x.test`,
        password: await hashPassword(PASSWORD), title: "", avatar: "", emailVerified: new Date(), ...extra,
      },
    });
    made.push(user.id);
    return user;
  }

  async function tokenOf(email: string) {
    const result = await call("login", "POST", { body: { email, password: PASSWORD, installationId: `install-${counter}-x` } });
    return result.data.session.accessToken as string;
  }

  async function makeArticle(authorId: number) {
    const slug = `fintech-${stamp}-${++counter}`;
    const post = await prisma.post.create({
      data: {
        userId: authorId, type: "ARTICLE", title: "Fintech trends in the UAE", description: "Digital payments are growing.",
        date: "Dec 8th 2026", tags: ["finance"], slug, status: "published",
        articleContent: {
          create: {
            paragraphs: [
              '<p><span style="font-family: monospace">Digital payments are growing quickly in the UAE.</span></p>',
              "<h2>What changed</h2><p>Wallets <strong>and</strong> transfers.</p>",
            ],
          },
        },
      },
    });
    return post;
  }

  it("needs a signed-in person", async () => {
    expect((await call("feed", "GET")).code).toBe("UNAUTHORIZED");
    expect((await call("folders", "GET")).code).toBe("UNAUTHORIZED");
  });

  it("reads a story by link name or number, as clean blocks, with this person's state", async () => {
    const author = await makeUser({ role: "AUTHOR", title: "Author" });
    const reader = await makeUser();
    const token = await tokenOf(reader.email);
    const post = await makeArticle(author.id);

    const bySlug = await call("article", "GET", { token, params: { key: post.slug } });
    expect(bySlug.status).toBe(200);
    expect(bySlug.data).toMatchObject({
      id: post.id,
      kind: "article",
      slug: post.slug,
      title: "Fintech trends in the UAE",
      summary: "Digital payments are growing.",
      topic: "Finance",
      readMinutes: 1,
      author: { id: author.id, title: "Author" },
      viewer: { liked: false, saved: false, savedFolderId: null, followsAuthor: false, isOwn: false },
    });
    expect(bySlug.data.blocks).toEqual([
      { type: "paragraph", spans: [{ text: "Digital payments are growing quickly in the UAE." }] },
      { type: "heading", level: 2, spans: [{ text: "What changed" }] },
      { type: "paragraph", spans: [{ text: "Wallets " }, { text: "and", bold: true }, { text: " transfers." }] },
    ]);
    expect((await call("article", "GET", { token, params: { key: String(post.id) } })).data.id).toBe(post.id);
    expect((await call("article", "GET", { token, params: { key: "no-such-story" } })).code).toBe("NOT_FOUND");

    // A story that is not published is not served.
    await prisma.post.update({ where: { id: post.id }, data: { status: "draft" } });
    expect((await call("article", "GET", { token, params: { key: post.slug } })).code).toBe("NOT_FOUND");
  });

  it("likes and unlikes, safe to repeat; the like shows on the story", async () => {
    const author = await makeUser({ role: "AUTHOR" });
    const reader = await makeUser();
    const token = await tokenOf(reader.email);
    const post = await makeArticle(author.id);

    expect((await call("like", "PUT", { token, params: { id: String(post.id) } })).data).toEqual({ liked: true, likes: 1 });
    expect((await call("like", "PUT", { token, params: { id: String(post.id) } })).data).toEqual({ liked: true, likes: 1 });
    expect((await call("article", "GET", { token, params: { key: post.slug } })).data.viewer.liked).toBe(true);
    expect((await call("like", "DELETE", { token, params: { id: String(post.id) } })).data).toEqual({ liked: false, likes: 0 });
    expect((await call("like", "PUT", { token, params: { id: "999999999" } })).code).toBe("NOT_FOUND");
    expect((await call("like", "PUT", { token, params: { id: "abc" } })).code).toBe("NOT_FOUND");
  });

  it("saves to Quick Save, makes a folder, moves the story there, then unsaves", async () => {
    const author = await makeUser({ role: "AUTHOR" });
    const reader = await makeUser();
    const token = await tokenOf(reader.email);
    const post = await makeArticle(author.id);
    const id = String(post.id);

    expect((await call("folders", "GET", { token })).data).toEqual([{ id: null, name: "Quick Save", count: 0, coverUrls: [] }]);
    expect((await call("save", "PUT", { token, params: { postId: id }, body: { folderId: null } })).data).toEqual({ saved: true, folderId: null });
    expect((await call("save", "PUT", { token, params: { postId: id }, body: { folderId: null } })).data).toEqual({ saved: true, folderId: null });
    expect((await call("folders", "GET", { token })).data[0]).toMatchObject({ id: null, count: 1 });

    const folder = await call("folders", "POST", { token, body: { name: "Fintech" } });
    expect(folder.status).toBe(201);
    expect(folder.data).toMatchObject({ name: "Fintech", count: 0 });
    expect((await call("folders", "POST", { token, body: { name: "Fintech" } })).code).toBe("VALIDATION_FAILED");
    expect((await call("folders", "POST", { token, body: { name: "  " } })).code).toBe("VALIDATION_FAILED");

    const moved = await call("save", "PUT", { token, params: { postId: id }, body: { folderId: folder.data.id } });
    expect(moved.data).toEqual({ saved: true, folderId: folder.data.id });
    const folders = (await call("folders", "GET", { token })).data;
    expect(folders.map((f: any) => [f.name, f.count])).toEqual([["Quick Save", 0], ["Fintech", 1]]);
    expect((await call("article", "GET", { token, params: { key: post.slug } })).data.viewer).toMatchObject({ saved: true, savedFolderId: folder.data.id });

    // Someone else's folder is not usable.
    const other = await makeUser();
    const otherToken = await tokenOf(other.email);
    expect((await call("save", "PUT", { token: otherToken, params: { postId: id }, body: { folderId: folder.data.id } })).code).toBe("NOT_FOUND");

    expect((await call("save", "DELETE", { token, params: { postId: id } })).data).toEqual({ saved: false, folderId: null });
    expect((await call("save", "DELETE", { token, params: { postId: id } })).data).toEqual({ saved: false, folderId: null });
    expect((await call("folders", "GET", { token })).data[1]).toMatchObject({ name: "Fintech", count: 0 });
  });

  it("follows and unfollows, safe to repeat; never yourself", async () => {
    const author = await makeUser({ role: "AUTHOR" });
    const reader = await makeUser();
    const token = await tokenOf(reader.email);
    const post = await makeArticle(author.id);

    expect((await call("follow", "PUT", { token, params: { id: String(author.id) } })).data).toEqual({ following: true, followers: 1 });
    expect((await call("follow", "PUT", { token, params: { id: String(author.id) } })).data.following).toBe(true);
    expect((await call("article", "GET", { token, params: { key: post.slug } })).data.viewer.followsAuthor).toBe(true);
    expect((await call("follow", "DELETE", { token, params: { id: String(author.id) } })).data).toEqual({ following: false, followers: 0 });
    expect((await call("follow", "PUT", { token, params: { id: String(reader.id) } })).code).toBe("VALIDATION_FAILED");
    expect((await call("follow", "PUT", { token, params: { id: "999999999" } })).code).toBe("NOT_FOUND");
  });

  it("serves a feed page per chip, with the items in the mobile shape", async () => {
    const author = await makeUser({ role: "AUTHOR" });
    const reader = await makeUser();
    const token = await tokenOf(reader.email);
    const post = await makeArticle(author.id);
    await call("follow", "PUT", { token, params: { id: String(author.id) } });

    const following = await call("feed", "GET", { token, query: "chip=following&limit=10" });
    expect(following.status).toBe(200);
    expect(Array.isArray(following.data.items)).toBe(true);
    const mine = following.data.items.find((item: any) => item.id === post.id);
    expect(mine).toMatchObject({ kind: "article", slug: post.slug, author: { id: author.id }, viewer: { followsAuthor: true } });
    expect(typeof mine.publishedAt).toBe("string");
    expect(following.data.nextCursor === null || typeof following.data.nextCursor === "string").toBe(true);

    for (const chip of ["for-you", "trending", "news", "ai", "technology", "local"]) {
      const page = await call("feed", "GET", { token, query: `chip=${chip}` });
      expect(page.status, chip).toBe(200);
    }
    expect((await call("feed", "GET", { token, query: "chip=nonsense" })).code).toBe("VALIDATION_FAILED");
    expect((await call("feed", "GET", { token, query: "limit=500" })).code).toBe("VALIDATION_FAILED");
  });

  it("getting started: topics, interests, people, birth year (13+) and gender", async () => {
    const reader = await makeUser();
    const token = await tokenOf(reader.email);
    const list = (await call("topics", "GET", { token })).data;
    expect(list).toHaveLength(12);
    expect(list).toContainEqual({ id: "tech", label: "Technology" });

    expect((await call("interests", "GET", { token })).data).toEqual({ topics: [] });
    const saved = await call("interests", "PUT", { token, body: { topics: ["ai", "not-a-topic", "business", "ai"] } });
    expect(saved.data).toEqual({ topics: ["ai", "business"] });
    expect((await call("interests", "PUT", { token, body: { topics: [] } })).data).toEqual({ topics: [] });

    const author = await makeUser({ role: "AUTHOR", title: "Author" });
    const people = (await call("suggested", "GET", { token })).data;
    expect(Array.isArray(people)).toBe(true);
    const found = people.find((p: any) => p.id === author.id);
    if (found) expect(found).toMatchObject({ handle: author.handle, following: false });
    expect(people.some((p: any) => p.id === reader.id)).toBe(false);

    const year = new Date().getUTCFullYear();
    const tooYoung = await call("me", "PATCH", { token, body: { birthYear: year - 12 } });
    expect(tooYoung.code).toBe("VALIDATION_FAILED");
    expect(tooYoung.json.error.fields.birthYear).toBe("You must be 13 or older to use Albiz.");
    expect((await call("me", "PATCH", { token, body: {} })).code).toBe("VALIDATION_FAILED");

    const done = await call("me", "PATCH", { token, body: { birthYear: 1994, gender: "female" } });
    expect(done.data).toMatchObject({ id: reader.id, birthYear: 1994, gender: "female" });
    expect((await call("me", "PATCH", { token, body: { gender: "unspecified" } })).data).toMatchObject({ birthYear: 1994, gender: null });
    expect((await call("me", "GET", { token })).data).toMatchObject({ birthYear: 1994, gender: null });
  });
});
