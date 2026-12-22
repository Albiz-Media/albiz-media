import Redis from "ioredis";

// RT-4 fix: `connectionFailed` used to be a permanent latch — once any
// connection error fired, getRedis() returned null forever (only a process
// restart cleared it), even though the failed client had already been
// discarded. RETRY_COOLDOWN_MS bounds that: after a failure, we wait this
// long and then let getRedis() build a fresh client and try again.
const RETRY_COOLDOWN_MS = 10_000;

let client: Redis | null = null;
let connecting: Promise<void> | null = null;
let connectionFailed = false;
let retryAfter = 0;
/** How long the first command after a start waits for the connection before using memory. */
const READY_WAIT_MS = 2000;

function createRedisClient(): Redis | null {
  const url = process.env.REDIS_URL;
  if (!url) return null;

  const instance = new Redis(url, {
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    lazyConnect: true,
    enableOfflineQueue: false,
  });

  instance.on("error", (err: Error) => {
    if (!connectionFailed) {
      console.warn("[redis] connection error — falling back to in-memory stores:", err.message);
    }
    connectionFailed = true;
    retryAfter = Date.now() + RETRY_COOLDOWN_MS;
  });

  instance.on("connect", () => {
    connectionFailed = false;
    retryAfter = 0;
    console.log("[redis] connected");
  });

  return instance;
}

export function getRedis(): Redis | null {
  if (connectionFailed) {
    if (Date.now() < retryAfter) return null;
    // Cooldown elapsed — drop the stale client and try again from scratch.
    client?.disconnect();
    client = null;
    connecting = null;
    connectionFailed = false;
  }

  if (!client) {
    client = createRedisClient();
    if (client) {
      connecting = client.connect().then(
        () => undefined,
        () => {
          connectionFailed = true;
          retryAfter = Date.now() + RETRY_COOLDOWN_MS;
          client = null;
        },
      );
    }
  }
  return connectionFailed ? null : client;
}

/**
 * Like getRedis(), but waits (at most 2 s) for a connection that is still starting. The client
 * has no offline queue, so a plain getRedis() right after a container starts hands back a client
 * that is not connected yet; that command would fail and quietly use this container's memory,
 * and the count would be split between Redis and memory. Use this where the answer must be
 * shared (pauses, throttles, rate limits, caches the admin writes).
 */
export async function readyRedis(): Promise<Redis | null> {
  const r = getRedis();
  if (!r) return null;
  if (r.status !== "ready" && connecting) {
    await Promise.race([connecting, new Promise((resolve) => setTimeout(resolve, READY_WAIT_MS))]);
  }
  return !connectionFailed && r.status === "ready" ? r : null;
}

export async function redisGet(key: string): Promise<string | null> {
  try {
    const r = await readyRedis();
    if (!r) return null;
    return await r.get(key);
  } catch {
    return null;
  }
}

export async function redisSet(key: string, value: string, ttlSeconds?: number): Promise<void> {
  try {
    const r = await readyRedis();
    if (!r) return;
    if (ttlSeconds) {
      await r.set(key, value, "EX", ttlSeconds);
    } else {
      await r.set(key, value);
    }
  } catch {}
}

export async function redisDel(...keys: string[]): Promise<void> {
  try {
    const r = await readyRedis();
    if (!r) return;
    await r.del(...keys);
  } catch {}
}

export async function redisIncr(key: string): Promise<number | null> {
  try {
    const r = await readyRedis();
    if (!r) return null;
    return await r.incr(key);
  } catch {
    return null;
  }
}

export async function redisExpire(key: string, ttlSeconds: number): Promise<void> {
  try {
    const r = await readyRedis();
    if (!r) return;
    await r.expire(key, ttlSeconds);
  } catch {}
}

export async function redisTTL(key: string): Promise<number> {
  try {
    const r = await readyRedis();
    if (!r) return -2;
    return await r.ttl(key);
  } catch {
    return -2;
  }
}

export const isRedisAvailable = () => !!getRedis() && !connectionFailed;
