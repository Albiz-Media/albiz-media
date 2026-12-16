import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import net from "node:net";
import Redis from "ioredis";

/**
 * Step 6 of the admin/user split: the admin and website containers are separate processes, so
 * anything they must agree on has to live in Redis. This runs the REAL modules twice (each load
 * gets its own module-level memory, exactly like two containers) against one real redis-server
 * started on a spare port. It never touches a Redis that is already running on this machine.
 */

const hasRedisServer = spawnSync("redis-server", ["--version"]).status === 0;
if (!hasRedisServer) console.warn("[shared-state test] redis-server is not installed: these tests are skipped");

let server: ChildProcess;
let url = "";

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
    s.on("error", reject);
  });
}

async function waitReady(redisUrl: string) {
  for (let i = 0; i < 50; i++) {
    const probe = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 0, enableOfflineQueue: false });
    probe.on("error", () => {}); // "not up yet" is expected while it starts
    try {
      await probe.connect();
      await probe.ping();
      probe.disconnect();
      return;
    } catch {
      probe.disconnect();
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error("redis-server did not start");
}

/** A fresh copy of every module = one more "container" with its own memory and its own connection. */
async function container() {
  vi.resetModules();
  const [lockout, throttle, rate, cache, domain, redis] = await Promise.all([
    import("@/server/admin-auth/lockout"),
    import("@/lib/login-throttle"),
    import("@/lib/rate-limit"),
    import("@/lib/cache"),
    import("@/lib/domain-cache"),
    import("@/lib/redis"),
  ]);
  return { lockout, throttle, rate, cache, domain, redis };
}

const unique = () => `t${Date.now()}${Math.random().toString(36).slice(2, 8)}`;

describe.skipIf(!hasRedisServer)("two containers sharing one Redis", () => {
  let admin: Awaited<ReturnType<typeof container>>;
  let website: Awaited<ReturnType<typeof container>>;

  beforeAll(async () => {
    const port = await freePort();
    url = `redis://127.0.0.1:${port}`;
    server = spawn("redis-server", ["--port", String(port), "--bind", "127.0.0.1", "--save", "", "--appendonly", "no"], { stdio: "ignore" });
    await waitReady(url);
    process.env.REDIS_URL = url;
    admin = await container();
    website = await container();
    expect(admin.redis).not.toBe(website.redis); // really two separate module instances
  }, 20000);

  afterAll(() => {
    admin?.redis.getRedis()?.disconnect();
    website?.redis.getRedis()?.disconnect();
    server?.kill();
    delete process.env.REDIS_URL;
  });

  describe("the admin wrong-password pause", () => {
    it("a pause started in one container holds in the other", async () => {
      const email = `${unique()}@example.com`;
      for (let i = 1; i <= 4; i++) {
        const a = await admin.lockout.takeAttempt(email);
        expect(a).toMatchObject({ allowed: true, failures: i, triesLeft: 5 - i });
      }
      const fifth = await website.lockout.takeAttempt(email); // the count carries over
      expect(fifth).toMatchObject({ allowed: true, failures: 5, triesLeft: 5 });
      expect(fifth.allowed && fifth.pausedUntil).toBeGreaterThan(Date.now() + 4.9 * 60_000);

      const refused = await admin.lockout.takeAttempt(email);
      expect(refused.allowed).toBe(false);
      expect(await website.lockout.currentPause(email)).not.toBeNull();
    });

    it("clearing it in one container (reset or correct sign-in) clears it in the other", async () => {
      const email = `${unique()}@example.com`;
      for (let i = 0; i < 5; i++) await admin.lockout.takeAttempt(email);
      expect((await website.lockout.takeAttempt(email)).allowed).toBe(false);
      await website.lockout.clearPause(email);
      expect(await admin.lockout.currentPause(email)).toBeNull();
      expect(await admin.lockout.takeAttempt(email)).toMatchObject({ allowed: true, failures: 1 });
    });

    it("a burst of parallel guesses across both containers gets exactly 5 tries before the pause", async () => {
      const email = `${unique()}@example.com`;
      const results = await Promise.all(
        Array.from({ length: 30 }, (_, i) => (i % 2 ? admin : website).lockout.takeAttempt(email)),
      );
      expect(results.filter((r) => r.allowed)).toHaveLength(5);
    });

    it("grows the pause step by step: 5, 15, 30, then 60 minutes", async () => {
      const email = `${unique()}@example.com`;
      const redis = admin.redis.getRedis()!;
      const key = `admin-pause:${email}`;
      const minutes: number[] = [];
      for (let round = 0; round < 5; round++) {
        await redis.del(`${key}:until`); // let the pause end, keep the count
        let last = await admin.lockout.takeAttempt(email);
        for (let i = 1; i < 5; i++) last = await admin.lockout.takeAttempt(email);
        expect(last.allowed).toBe(true);
        if (last.allowed && last.pausedUntil) minutes.push(Math.round((last.pausedUntil - Date.now()) / 60_000));
      }
      expect(minutes).toEqual([5, 15, 30, 60, 60]);
    });

    it("a count that sat for 24 hours is gone (the key has an expiry)", async () => {
      const email = `${unique()}@example.com`;
      await admin.lockout.takeAttempt(email);
      const ttl = await admin.redis.getRedis()!.pttl(`admin-pause:${email}`);
      expect(ttl).toBeGreaterThan(23.9 * 3_600_000);
      expect(ttl).toBeLessThanOrEqual(24 * 3_600_000);
    });
  });

  describe("other shared counters and caches", () => {
    it("website sign-in throttle counts across containers", async () => {
      const key = unique();
      expect(await admin.throttle.countAttempt(key, 60_000)).toBe(1);
      expect(await website.throttle.countAttempt(key, 60_000)).toBe(2);
      await admin.throttle.undoAttempt(key);
      expect(await website.throttle.countAttempt(key, 60_000)).toBe(2);
      await website.throttle.clearAttempts(key);
      expect(await admin.throttle.countAttempt(key, 60_000)).toBe(1);
    });

    it("rate limit is one budget for both containers", async () => {
      const key = unique();
      const out = [];
      for (let i = 0; i < 6; i++) out.push((await (i % 2 ? admin : website).rate.checkRateLimit(key, 5, 60_000)).allowed);
      expect(out).toEqual([true, true, true, true, true, false]);
    });

    it("something the admin writes to the cache is read by the website, and an invalidation reaches it", async () => {
      const key = `settings:${unique()}`;
      await admin.cache.cacheSet(key, { banner: "hello" }, 60);
      expect(await website.cache.cacheGet(key)).toEqual({ banner: "hello" });
      await admin.cache.cacheInvalidate(key);
      expect(await website.cache.cacheGet(key)).toBeNull();
    });

    it("a domain the admin removes stops resolving on the website at once, even if the website cached it", async () => {
      const domain = `${unique()}.example.org`;
      await website.domain.setCachedDomainResolution(domain, "janedoe"); // website cached it earlier
      expect(await website.domain.getCachedDomainResolution(domain)).toEqual({ handle: "janedoe" });
      await admin.domain.invalidateDomainCache(domain); // admin removes the domain
      expect(await website.domain.getCachedDomainResolution(domain)).toBeNull();
    });
  });
});

describe("Redis is down", () => {
  it("falls back to this container's memory, keeps counting, and says so in the log", async () => {
    const port = await freePort(); // nothing listens here
    process.env.REDIS_URL = `redis://127.0.0.1:${port}`;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const c = await container();
      const email = `${unique()}@example.com`;
      for (let i = 1; i <= 4; i++) expect(await c.lockout.takeAttempt(email)).toMatchObject({ allowed: true, failures: i });
      const fifth = await c.lockout.takeAttempt(email);
      expect(fifth).toMatchObject({ allowed: true, failures: 5 });
      expect((await c.lockout.takeAttempt(email)).allowed).toBe(false);
      expect(await c.lockout.currentPause(email)).not.toBeNull();
      expect(await c.rate.checkRateLimit(unique(), 1, 1000)).toMatchObject({ allowed: true });
      await vi.waitFor(() => expect(warn.mock.calls.flat().join(" ")).toContain("falling back to in-memory"));
      c.redis.getRedis()?.disconnect();
    } finally {
      warn.mockRestore();
      delete process.env.REDIS_URL;
    }
  });
});
