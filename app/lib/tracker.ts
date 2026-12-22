// Platform-neutral behaviour-event tracker (plan 5.1). In-memory queue persisted to
// storage, flushed every 10 s, at 20 events, and when the page is hidden. Safe by design:
// it stays OFF until the server says `batch_events` is enabled, so callers keep using the
// legacy endpoints in the meantime, and every failure is swallowed.
// Expo reuse: pass a custom `storage` and `send` via configureTracker().

export type TrackedEvent = { type: string; [k: string]: unknown };
interface Storage { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

const KEY = "albiz_event_queue_v1";
const FLUSH_MS = 10_000, FLUSH_AT = 20, MAX_QUEUE = 500, BATCH = 50, DAY = 24 * 3600_000;

let storage: Storage | null = null;
let endpoint = "/api/events";
let enabled: boolean | null = null; // null = unknown yet
let queue: TrackedEvent[] = [];
let timer: ReturnType<typeof setInterval> | null = null;
let started = false;
let sending = false;

const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`);
export const newId = uid;

export function configureTracker(opts: { storage?: Storage; endpoint?: string }) {
  if (opts.storage) storage = opts.storage;
  if (opts.endpoint) endpoint = opts.endpoint;
}

function load() {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return;
    const now = Date.now();
    // stale items past the server's 24 h clamp are dropped
    const items: TrackedEvent[] = JSON.parse(raw).filter((e: any) => typeof e?.occurredAt !== "number" || now - e.occurredAt < DAY);
    queue = items.concat(queue).slice(-MAX_QUEUE);
  } catch { /* ignore */ }
}
function persist() {
  try { queue.length ? storage?.setItem(KEY, JSON.stringify(queue)) : storage?.removeItem(KEY); } catch { /* ignore */ }
}

/** True once the server has confirmed batch tracking is on. Starts the probe on first call. */
export function trackerEnabled(): boolean {
  if (typeof window === "undefined") return false;
  if (!started) start();
  return enabled === true;
}

function start() {
  started = true;
  // The admin is not reader behaviour, and on the separate admin address /api/events does not
  // exist (it answers 404). Stay off there instead of probing it on every page.
  if (window.location.pathname === "/admin" || window.location.pathname.startsWith("/admin/")) { enabled = false; return; }
  if (!storage) { try { storage = window.localStorage; } catch { storage = null; } }
  load();
  fetch(endpoint, { credentials: "same-origin" })
    .then(r => (r.ok ? r.json() : { enabled: false }))
    .then(j => { enabled = !!j?.enabled; if (enabled) { activate(); } else { queue = []; persist(); } })
    .catch(() => { enabled = false; });
}

function activate() {
  if (timer) return;
  timer = setInterval(() => { void flush(); }, FLUSH_MS);
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") void flush(true); });
  }
  window.addEventListener("pagehide", () => { void flush(true); });
  if (queue.length) void flush();
}

export function track(event: TrackedEvent): boolean {
  if (!trackerEnabled()) return false;
  queue.push({ eventId: uid(), occurredAt: Date.now(), ...event });
  if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
  persist();
  if (queue.length >= FLUSH_AT) void flush();
  return true;
}

export async function flush(unloading = false): Promise<void> {
  if (!enabled || sending || queue.length === 0) return;
  const batch = queue.slice(0, BATCH);
  sending = true;
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      keepalive: unloading,
      body: JSON.stringify({ events: batch.map(e => ({ ...e, occurredAt: typeof e.occurredAt === "number" ? new Date(e.occurredAt).toISOString() : e.occurredAt })) }),
    });
    if (res.status === 404) { enabled = false; queue = []; }            // flag switched off
    else if (res.status === 401 || res.ok || res.status === 413 || res.status === 400) queue = queue.slice(batch.length); // done or unfixable
    // 429 / 5xx: keep the batch and retry on the next tick
  } catch { /* offline: keep queue */ }
  finally { sending = false; persist(); }
}
