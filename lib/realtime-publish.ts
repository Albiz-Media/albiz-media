const DEFAULT_URL = () => `http://localhost:${process.env.REALTIME_PORT || 3001}`;

/**
 * Fire-and-forget publish to the realtime WS server. Never throws and never
 * blocks the caller beyond a short timeout — a publish failure must never
 * affect the HTTP response or the DB write that already committed
 * (docs/websocket-architecture-comparison.md §13.1). Callers should NOT
 * await this.
 */
export function publishToUser(userId: number, event: string, payload: unknown): void {
  // Kill switch: identical to today whenever realtime isn't turned on.
  if (process.env.REALTIME_ENABLED !== "true") return;

  const secret = process.env.REALTIME_INTERNAL_SECRET;
  if (!secret) return; // not configured — no-op, same as today

  const url = `${process.env.REALTIME_INTERNAL_URL || DEFAULT_URL()}/internal/publish`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);

  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
    body: JSON.stringify({ userId, event, payload }),
    signal: controller.signal,
  })
    .catch(() => {}) // WS server down/unreachable — recipient falls back to the poll, same as today
    .finally(() => clearTimeout(timeout));
}

/** Most user ids sent in one publish request (keeps each request small). */
const PUBLISH_BATCH = 1000;

/**
 * The same signal to many people at once (e.g. every follower who got a "new post" row), in a few
 * requests instead of one per person. Fire-and-forget like [publishToUser].
 */
export function publishToUsers(userIds: number[], event: string, payload: unknown): void {
  if (process.env.REALTIME_ENABLED !== "true") return;
  const secret = process.env.REALTIME_INTERNAL_SECRET;
  if (!secret || userIds.length === 0) return;

  const url = `${process.env.REALTIME_INTERNAL_URL || DEFAULT_URL()}/internal/publish`;
  for (let start = 0; start < userIds.length; start += PUBLISH_BATCH) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
      body: JSON.stringify({ userIds: userIds.slice(start, start + PUBLISH_BATCH), event, payload }),
      signal: controller.signal,
    })
      .catch(() => {})
      .finally(() => clearTimeout(timeout));
  }
}

/**
 * Asks the realtime WS server which of `userIds` currently have an open,
 * authenticated connection — true server-tracked online presence, separate
 * from the `lastSeenAt` DB timestamp. Fails open to `null` (meaning "unknown,
 * fall back to the timestamp heuristic") on any error, timeout, or when the
 * feature isn't enabled — callers must never treat `null` as "offline".
 */
export async function getOnlineUserIds(userIds: number[]): Promise<Set<number> | null> {
  if (process.env.REALTIME_ENABLED !== "true") return null;
  if (userIds.length === 0) return new Set();

  const secret = process.env.REALTIME_INTERNAL_SECRET;
  if (!secret) return null;

  const url = `${process.env.REALTIME_INTERNAL_URL || DEFAULT_URL()}/internal/presence?userIds=${userIds.join(",")}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${secret}` },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const body = await res.json();
    if (!Array.isArray(body.online)) return null;
    return new Set(body.online);
  } catch {
    return null; // WS server down/unreachable — caller falls back to the timestamp heuristic
  } finally {
    clearTimeout(timeout);
  }
}
