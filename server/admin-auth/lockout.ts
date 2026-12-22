import { readyRedis } from "@/lib/redis";

/**
 * The pause after wrong passwords. Counted by the typed email (so it says nothing about which
 * emails are admins) and it grows in steps:
 *
 *   5 wrong in a row  -> 5 minutes      15 wrong -> 30 minutes
 *   10 wrong          -> 15 minutes     20 or more -> 60 minutes (the longest)
 *
 * The count is cleared by a correct sign-in, a successful password reset, or 24 hours with no
 * wrong password. While paused, tries are refused without being counted, so hammering the form
 * cannot lengthen the pause. An attempt is counted before it is checked, and the whole step is
 * one atomic operation, so a burst of parallel guesses cannot slip past a pause.
 */

export const TRIES_PER_STEP = 5;
export const COUNT_TTL_MS = 24 * 60 * 60_000;
const MINUTE = 60_000;
/** Pause after the 5th, 10th, 15th and 20th (and every later 5th) wrong password. */
const PAUSE_STEPS_MS = [5 * MINUTE, 15 * MINUTE, 30 * MINUTE, 60 * MINUTE];

export function pauseAfter(failures: number): number {
  if (failures <= 0 || failures % TRIES_PER_STEP !== 0) return 0;
  return PAUSE_STEPS_MS[Math.min(failures / TRIES_PER_STEP, PAUSE_STEPS_MS.length) - 1];
}

export type Attempt =
  | { allowed: false; pausedUntil: number }
  /** `failures` includes this attempt; it stays counted unless `forgive` is called. */
  | { allowed: true; failures: number; triesLeft: number; pausedUntil: number | null };

const memory = new Map<string, { failures: number; countExpires: number; pausedUntil: number; pauseExpires: number }>();

function sweep(now: number) {
  for (const [k, v] of memory) if (v.countExpires <= now && v.pauseExpires <= now) memory.delete(k);
}

const keyOf = (email: string) => `admin-pause:${email.trim().toLowerCase()}`;

// One atomic step: refuse while paused, otherwise count the attempt and start a pause on every 5th.
const SCRIPT = `
local paused = tonumber(redis.call('GET', KEYS[2]) or '0')
local now = tonumber(ARGV[1])
if paused > now then return {0, paused, 0} end
local n = redis.call('INCR', KEYS[1])
redis.call('PEXPIRE', KEYS[1], ARGV[2])
local pauseMs = 0
if n % 5 == 0 then
  local step = math.min(n / 5, 4)
  pauseMs = tonumber(ARGV[2 + step])
  redis.call('SET', KEYS[2], now + pauseMs, 'PX', pauseMs)
end
return {1, n, pauseMs}
`;

/** Counts one password attempt for this email, or says it is paused. Call before checking the password. */
export async function takeAttempt(email: string): Promise<Attempt> {
  const key = keyOf(email);
  const now = Date.now();
  try {
    const redis = await readyRedis();
    if (redis) {
      const [ok, a, b] = (await redis.eval(SCRIPT, 2, key, `${key}:until`, now, COUNT_TTL_MS, ...PAUSE_STEPS_MS)) as [number, number, number];
      if (!ok) return { allowed: false, pausedUntil: a };
      return { allowed: true, failures: a, triesLeft: TRIES_PER_STEP - (a % TRIES_PER_STEP), pausedUntil: b ? now + b : null };
    }
  } catch {
    // Redis down: use this process's memory instead.
  }
  sweep(now);
  const entry = memory.get(key) ?? { failures: 0, countExpires: 0, pausedUntil: 0, pauseExpires: 0 };
  if (entry.pausedUntil > now) return { allowed: false, pausedUntil: entry.pausedUntil };
  entry.failures += 1;
  entry.countExpires = now + COUNT_TTL_MS;
  const pause = pauseAfter(entry.failures);
  if (pause) {
    entry.pausedUntil = now + pause;
    entry.pauseExpires = now + pause;
  }
  memory.set(key, entry);
  return { allowed: true, failures: entry.failures, triesLeft: TRIES_PER_STEP - (entry.failures % TRIES_PER_STEP), pausedUntil: pause ? now + pause : null };
}

/** The pause for this email right now, without counting anything (null = not paused). */
export async function currentPause(email: string): Promise<number | null> {
  const key = keyOf(email);
  const now = Date.now();
  try {
    const redis = await readyRedis();
    if (redis) {
      const until = Number(await redis.get(`${key}:until`));
      return until > now ? until : null;
    }
  } catch {}
  const entry = memory.get(key);
  return entry && entry.pausedUntil > now ? entry.pausedUntil : null;
}

/** Forgets the wrong tries and any pause: after a correct sign-in or a successful password reset. */
export async function clearPause(email: string): Promise<void> {
  const key = keyOf(email);
  memory.delete(key);
  try {
    await (await readyRedis())?.del(key, `${key}:until`);
  } catch {}
}
