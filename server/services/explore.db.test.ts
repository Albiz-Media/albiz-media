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

d("Explore and search routes (real Postgres)", () => {
  let prisma: any;
  let routes: Record<string, any>;
  const stamp = Date.now();
  const word = `zq${stamp}`; // every name, title and tag in this file carries it, so other data never matches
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
      explore: (await r("explore")).GET,
      suggest: (await r("search/suggest")).GET,
      stories: (await r("search/stories")).GET,
      people: (await r("search/people")).GET,
      tags: (await r("search/tags")).GET,
      tag: (await r("tags/[tag]")).GET,
    };
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.user.deleteMany({ where: { id: { in: made } } });
    await prisma.$disconnect();
  });

  async function call(route: string, o: { token?: string; params?: object; query?: string } = {}) {
    counter += 1;
    const request = new NextRequest(`https://albizmedia.com/api/test${o.query ? `?${o.query}` : ""}`, {
      method: route === "login" ? "POST" : "GET",
      headers: {
        "x-forwarded-for": `10.${(counter >> 8) % 250}.${counter % 250}.7`,
        "x-client-info": "app=Albiz; v=1.0.0; build=3; platform=ios; os=18.7; model=iPhone 15",
        ...(route === "login" ? { "content-type": "application/json" } : {}),
        ...(o.token ? { authorization: `Bearer ${o.token}` } : {}),
      },
      body: route === "login" ? JSON.stringify((o as any).body) : undefined,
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
        name: `Person ${n}`, handle: `p${stamp}${n}`, email: `p${n}_${stamp}@x.test`,
        password: await hashPassword(PASSWORD), title: "", avatar: "", emailVerified: new Date(), ...extra,
      },
    });
    made.push(user.id);
    return user;
  }

  async function signIn(email: string) {
    counter += 1;
    const answer = await call("login", { body: { email, password: PASSWORD, installationId: `install-${counter}-x` } } as any);
    return answer.data.session.accessToken as string;
  }

  async function story(userId: number, minutesAgo: number, extra: Record<string, unknown> = {}) {
    return prisma.post.create({
      data: {
        userId, type: "ARTICLE", date: "Dec 17th 2026", tags: [], status: "published", slug: `s-${stamp}-${++counter}`,
        title: `${word} story ${minutesAgo}`, description: "About it.", createdAt: new Date(Date.now() - minutesAgo * 60_000), ...extra,
      },
    });
  }

  it("searches stories and posts by title, text or tag, newest first, in pages, without hidden ones", async () => {
    const author = await makeUser({ role: "AUTHOR" });
    const blockedAuthor = await makeUser({ role: "AUTHOR" });
    const reader = await makeUser();
    const token = await signIn(reader.email);
    await prisma.blockedUser.create({ data: { blockerId: reader.id, blockedId: blockedAuthor.id } });

    for (const minutes of [50, 40, 30]) await story(author.id, minutes);
    await prisma.post.create({ data: { userId: author.id, type: "POST", date: "x", status: "published", tags: [`${word}tag`], content: "<p>plain words</p>", createdAt: new Date(Date.now() - 20 * 60_000) } });
    await story(author.id, 10, { flagged: true });
    await story(author.id, 11, { status: "draft" });
    await story(blockedAuthor.id, 12);

    const first = await call("stories", { token, query: `q=${word}&limit=2` });
    expect(first.status).toBe(200);
    expect(first.data.items).toHaveLength(2);
    expect(first.data.items[0]).toMatchObject({ kind: "post" }); // newest first: the tagged post
    expect(first.data.items[1].title).toBe(`${word} story 30`);
    const second = await call("stories", { token, query: `q=${word}&limit=2&cursor=${encodeURIComponent(first.data.nextCursor)}` });
    expect(second.data.items.map((i: any) => i.title)).toEqual([`${word} story 40`, `${word} story 50`]);
    expect(second.data.nextCursor).toBeNull();

    expect((await call("stories", { token, query: "q=a" })).code).toBe("VALIDATION_FAILED");
    expect((await call("stories", { token, query: `q=${word}&cursor=forged.cursor` })).code).toBe("VALIDATION_FAILED");
    // A % in the text is matched literally, not as "anything".
    expect((await call("stories", { token, query: "q=%25%25" })).data.items).toHaveLength(0);
    expect((await call("stories", {})).code).toBe("UNAUTHORIZED");
  });

  it("searches people: Individuals and Companies, roles, people I follow, paging, no one hidden", async () => {
    const reader = await makeUser();
    const token = await signIn(reader.email);
    const investor = await makeUser({ name: `${word} Ines`, role: "CIRCLE", title: "Angel Investor", followersCount: 30 });
    const ceo = await makeUser({ name: `${word} Omar`, role: "AUTHOR", title: "CEO at Nova", followersCount: 20 });
    const plain = await makeUser({ name: `${word} Lena`, role: "CIRCLE", title: "Designer", followersCount: 10 });
    const company = await makeUser({ name: `${word} Pay Ltd`, role: "CIRCLE", title: "", followersCount: 5 });
    const blocked = await makeUser({ name: `${word} Blocked`, role: "CIRCLE" });
    await makeUser({ name: `${word} Normal`, role: "NORMAL" });
    await prisma.circleUpgradeRequest.create({
      data: { userId: company.id, accountType: "COMPANY", status: "APPROVED", fullName: "Pay Ltd", professionalTitle: "Payments", location: "Dubai", reason: "test" },
    });
    await prisma.blockedUser.create({ data: { blockerId: blocked.id, blockedId: reader.id } });
    await prisma.userFollow.create({ data: { followerId: reader.id, followingId: ceo.id } });

    const people = await call("people", { token, query: `q=${word}` });
    expect(people.data.items.map((p: any) => p.id)).toEqual([investor.id, ceo.id, plain.id]); // by followers; no company, normal or blocked
    expect(people.data.total).toBe(3);
    expect(people.data.items[1]).toMatchObject({ following: true, company: false, role: "AUTHOR" });

    const companies = await call("people", { token, query: `q=${word}&kind=company` });
    expect(companies.data.items.map((p: any) => p.id)).toEqual([company.id]);
    expect(companies.data.items[0].company).toBe(true);
    // Role words describe a person, so they do not narrow companies.
    expect((await call("people", { token, query: `q=${word}&kind=company&role=ceo` })).data.total).toBe(1);

    expect((await call("people", { token, query: `q=${word}&role=investor` })).data.items.map((p: any) => p.id)).toEqual([investor.id]);
    expect((await call("people", { token, query: `q=${word}&role=ceo` })).data.items.map((p: any) => p.id)).toEqual([ceo.id]);
    expect((await call("people", { token, query: `q=${word}&role=other` })).data.items.map((p: any) => p.id)).toEqual([plain.id]);
    expect((await call("people", { token, query: `q=${word}&followed=true` })).data.items.map((p: any) => p.id)).toEqual([ceo.id]);
    expect((await call("people", { token, query: `q=${word}&role=investor&followed=true` })).data.total).toBe(0);

    const first = await call("people", { token, query: `q=${word}&limit=2` });
    expect(first.data.items).toHaveLength(2);
    const second = await call("people", { token, query: `q=${word}&limit=2&cursor=${encodeURIComponent(first.data.nextCursor)}` });
    expect(second.data.items.map((p: any) => p.id)).toEqual([plain.id]);
    expect(second.data.nextCursor).toBeNull();
    expect((await call("people", { token, query: "role=boss" })).code).toBe("VALIDATION_FAILED");
  });

  it("gives tags with counts, tag pages (Top and Latest, paging) and typing suggestions", async () => {
    const author = await makeUser({ role: "AUTHOR", name: `${word} Writer` });
    const hidden = await makeUser({ role: "AUTHOR" });
    const reader = await makeUser();
    const token = await signIn(reader.email);
    await prisma.blockedUser.create({ data: { blockerId: reader.id, blockedId: hidden.id } });
    const tag = `${word}fin`;
    const ids: number[] = [];
    for (const minutes of [30, 20, 10]) ids.push((await story(author.id, minutes, { tags: [tag.toUpperCase(), "other"] })).id);
    await story(hidden.id, 5, { tags: [tag] });
    await story(author.id, 4, { tags: [tag], flagged: true });
    // The middle one is trending hardest.
    await prisma.trendingScore.create({ data: { postId: ids[1], score: 99, velocity: 1, geoCluster: 0, socialProof: 0 } });

    const tags = await call("tags", { token, query: `q=%23${word}` });
    // The blocked author's post is not counted, so the number matches what the tag page shows.
    expect(tags.data.items.find((t: any) => t.tag === tag)).toEqual({ tag, posts: 3 });

    const latest = await call("tag", { token, params: { tag: `%23${tag}` }, query: "sort=latest&limit=2" });
    expect(latest.data).toMatchObject({ tag, posts: 3, people: 1 });
    expect(latest.data.items.map((i: any) => i.id)).toEqual([ids[2], ids[1]]);
    const latest2 = await call("tag", { token, params: { tag }, query: `sort=latest&limit=2&cursor=${encodeURIComponent(latest.data.nextCursor)}` });
    expect(latest2.data.items.map((i: any) => i.id)).toEqual([ids[0]]);
    expect(latest2.data.nextCursor).toBeNull();

    const top = await call("tag", { token, params: { tag }, query: "sort=top&limit=2" });
    expect(top.data.items.map((i: any) => i.id)).toEqual([ids[1], ids[2]]); // trending first, then newest
    const top2 = await call("tag", { token, params: { tag }, query: `sort=top&limit=2&cursor=${encodeURIComponent(top.data.nextCursor)}` });
    expect(top2.data.items.map((i: any) => i.id)).toEqual([ids[0]]);

    expect((await call("tag", { token, params: { tag: `nope${stamp}` }, query: "" })).data).toMatchObject({ posts: 0, people: 0, items: [], nextCursor: null });

    const typing = await call("suggest", { token, query: `q=${word}` });
    expect(typing.data.tags.find((t: any) => t.tag === tag)).toEqual({ tag, posts: 3 });
    expect(typing.data.phrases).toHaveLength(3);
    expect(typing.data.phrases[0]).toContain(word);
    // People matches include Companies (the badge shows in the list), and never exceed 4.
    expect(typing.data.people.length).toBeLessThanOrEqual(4);
    const byName = await call("suggest", { token, query: `q=${word}%20Writer` });
    expect(byName.data.people.map((p: any) => p.name)).toEqual([`${word} Writer`]);
  });

  it("builds the Explore tab: topics, trending now without hidden authors, people", async () => {
    const author = await makeUser({ role: "AUTHOR" });
    const hidden = await makeUser({ role: "AUTHOR" });
    const reader = await makeUser();
    const token = await signIn(reader.email);
    await prisma.blockedUser.create({ data: { blockerId: reader.id, blockedId: hidden.id } });
    const mine = await story(author.id, 1, { tags: [`${word}hot`] });
    const theirs = await story(hidden.id, 1, { tags: [`${word}hot`] });
    await prisma.trendingScore.createMany({ data: [mine, theirs].map((p) => ({ postId: p.id, score: 1e9, velocity: 1, geoCluster: 0, socialProof: 0 })) });

    const home = await call("explore", { token });
    expect(home.status).toBe(200);
    expect(Array.isArray(home.data.topics)).toBe(true);
    expect(Array.isArray(home.data.people)).toBe(true);
    const ids = home.data.trending.map((i: any) => i.id);
    expect(ids).toContain(mine.id);
    expect(ids).not.toContain(theirs.id);
    expect(home.data.trending.find((i: any) => i.id === mine.id)).toMatchObject({ kind: "article", author: { id: author.id } });
  });
});
