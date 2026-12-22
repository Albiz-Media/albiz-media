/**
 * Counts failed sign-in attempts. An attempt is counted before it is checked
 * (so a burst of parallel guesses cannot slip through) and taken back when it
 * turns out to be correct.
 *
 * The window starts at the first counted attempt and is not extended by later
 * ones. Uses Redis when available, otherwise per-process memory.
 */

import { readyRedis } from "./redis";

const memory = new Map<string, { count: number; expiresAt: number }>();
const PREFIX = "signin:";

function memoryEntry(key: string, windowMs: number) {
  const now = Date.now();
  for (const [k, v] of memory) if (v.expiresAt <= now) memory.delete(k);
  let entry = memory.get(key);
  if (!entry) memory.set(key, (entry = { count: 0, expiresAt: now + windowMs }));
  return entry;
}

/** Records an attempt and returns how many are now counted in the window. */
export async function countAttempt(key: string, windowMs: number): Promise<number> {
  try {
    const redis = await readyRedis();
    if (redis) {
      const res = await redis.multi().set(PREFIX + key, 0, "PX", windowMs, "NX").incr(PREFIX + key).exec();
      const count = res?.[1]?.[1];
      if (typeof count === "number") return count;
    }
  } catch {}
  return ++memoryEntry(key, windowMs).count;
}

/** Takes back one counted attempt. */
export async function undoAttempt(key: string): Promise<void> {
  const entry = memory.get(key);
  if (entry && --entry.count <= 0) memory.delete(key);
  try {
    const redis = await readyRedis();
    if (redis && (await redis.decr(PREFIX + key)) <= 0) await redis.del(PREFIX + key);
  } catch {}
}

export async function clearAttempts(key: string): Promise<void> {
  memory.delete(key);
  try {
    await (await readyRedis())?.del(PREFIX + key);
  } catch {}
}
