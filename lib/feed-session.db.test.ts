import { describe, it, expect, beforeAll, afterAll } from "vitest";

// Refuses to run unless pointed at the disposable test database.
const url = process.env.DATABASE_URL || "";
const isTestDb = /albiz_test/.test(url);
const d = isTestDb ? describe : describe.skip;

d("feed-session (real Postgres)", () => {
  let prisma: any, fs: typeof import("./feed-session");
  let userId: number;

  beforeAll(async () => {
    ({ prisma } = await import("@/lib/prisma"));
    fs = await import("./feed-session");
    const u = await prisma.user.create({
      data: { name: "DB Test", handle: `dbtest${Date.now()}`, email: `dbtest${Date.now()}@x.test`, password: "x", title: "t", avatar: "" },
    });
    userId = u.id;
  });
  afterAll(async () => {
    if (prisma) { await prisma.user.delete({ where: { id: userId } }).catch(() => {}); await prisma.$disconnect(); }
  });

  const base = () => ({ userId, mode: "for-you", surface: "home", algoVersion: "v1", configVersion: "c1" });

  it("creates a first session with items clamped to 200 and de-duplicated", async () => {
    const ids = Array.from({ length: 300 }, (_, i) => i + 1).concat([1, 2, 3]);
    const s = await fs.createFirstSession({ ...base(), itemIds: ids });
    expect(s.seq).toBe(1);
    expect(s.itemIds.length).toBe(200);
    expect(new Set(s.itemIds).size).toBe(200);
  });

  it("same requestKey returns the same session (idempotent)", async () => {
    const a = await fs.createFirstSession({ ...base(), itemIds: [1, 2, 3], requestKey: "k1" });
    const b = await fs.createFirstSession({ ...base(), itemIds: [9, 9, 9], requestKey: "k1" });
    expect(b.id).toBe(a.id);
    expect(b.itemIds).toEqual([1, 2, 3]);
  });

  it("parallel requests with one requestKey create exactly one row", async () => {
    const res = await Promise.all(
      Array.from({ length: 5 }, () => fs.createFirstSession({ ...base(), itemIds: [5, 6], requestKey: "par" }))
    );
    expect(new Set(res.map(r => r.id)).size).toBe(1);
    const n = await prisma.feedSession.count({ where: { userId, requestKey: "par" } });
    expect(n).toBe(1);
  });

  it("requests without a requestKey each create their own session", async () => {
    const a = await fs.createFirstSession({ ...base(), surface: "nokey", itemIds: [1] });
    const b = await fs.createFirstSession({ ...base(), surface: "nokey", itemIds: [1] });
    expect(a.id).not.toBe(b.id);
  });

  it("parallel continuations create exactly one next seq; chain caps at 5", async () => {
    const first = await fs.createFirstSession({ ...base(), surface: "chain", itemIds: [1, 2], requestKey: "chain" });
    const par = await Promise.all(Array.from({ length: 4 }, () => fs.createContinuation(first, [3, 4])));
    expect(new Set(par.map(p => p!.id)).size).toBe(1);
    expect(par[0]!.seq).toBe(2);

    let cur = par[0]!;
    for (let s = 3; s <= 5; s++) cur = (await fs.createContinuation(cur, [s * 10]))!;
    expect(cur.seq).toBe(5);
    expect(await fs.createContinuation(cur, [99])).toBeNull();

    const seen = await fs.getChainItemIds(first.chainId, 5);
    expect([...seen].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 30, 40, 50].sort((a, b) => a - b));
  });

  it("getSession only returns a session to its owner", async () => {
    const s = await fs.createFirstSession({ ...base(), surface: "own", itemIds: [1] });
    expect((await fs.getSession(s.chainId, 1, userId))?.id).toBe(s.id);
    expect(await fs.getSession(s.chainId, 1, userId + 99999)).toBeNull();
    expect(await fs.getSession("not-a-uuid", 1)).toBeNull();
  });

  it("prune removes only old rows", async () => {
    const s = await fs.createFirstSession({ ...base(), surface: "prune", itemIds: [1] });
    await prisma.$executeRaw`UPDATE "FeedSession" SET "createdAt" = NOW() - INTERVAL '40 days' WHERE id = ${s.id}::uuid`;
    const n = await fs.pruneFeedSessions(30, 1000);
    expect(n).toBeGreaterThanOrEqual(1);
    expect(await prisma.feedSession.count({ where: { id: s.id } })).toBe(0);
  });
});
