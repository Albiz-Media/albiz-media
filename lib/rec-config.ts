// RecConfig (plan 7.0): every weight, cap and half-life used by ranking v2 in one place.
// Defaults live in code; an optional override is read from AdminSetting key `rec_config`,
// validated against min/max clamps (invalid values are ignored and logged), cached 60 s.
// v1 is untouched: it keeps using its own constants in app/lib/algorithm/signals.ts.
import { prisma } from "@/lib/prisma";

export const DEFAULT_REC_CONFIG = {
  quality: { priorLike: 0.05, priorComment: 0.01, priorShare: 0.01, priorSave: 0.01, wLike: 1, wComment: 3, wShare: 3, wSave: 3, k: 20, min: 0.7, max: 1.8, slope: 0.25 },
  affinity: { authorDiv: 10, authorCap: 0.6, topicDiv: 10, topicCap: 0.5, formatDiv: 20, formatCap: 0.2, declaredTopicBoost: 0.3, min: 0.4, max: 2.0 },
  relationship: { followed: 1.5 },
  freshness: { halfLifeHours: 72, boostHours: 6, boostMax: 1.5, floor: 0.05 },
  geo: { max: 1.5, localMax: 2.0 },
  // Q11 default: product of status multipliers capped at 1.3; premium has its own switch (1 = on, unchanged from today).
  status: { cap: 1.3, premiumEnabled: 1, premium: 1.05, verified: 1.15, authorRole: 1.1, circleRole: 1.05, followersScale: 0.05, followersMax: 0.4 },
  penalties: { seen: 0.3, notInterested: 0.05 },
  // Shorts v2 (plan 7.3): completion/watch % are judged against the baseline of the same duration bucket.
  shorts: { priorCompletion: 0.3, priorWatchPct: 0.4, priorSkip: 0.25, priorLike: 0.04, priorShare: 0.01, priorSave: 0.01, priorComment: 0.01, k: 20,
    wCompletion: 0.3, wWatchPct: 0.2, wSkip: 0.15, wEngage: 0.15, min: 0.6, max: 1.8, followed: 1.5, halfLifeHours: 48, boostHours: 12, boostMax: 1.6,
    recentlyFinished: 0.1, seen: 0.3, newCreatorBoost: 1.15, exploreBelowImpressions: 100 },
};
export type RecConfig = typeof DEFAULT_REC_CONFIG;

// [min, max] for every tunable number; anything outside is rejected.
export const REC_LIMITS: Record<string, Record<string, [number, number]>> = {
  quality: { priorLike: [0.001, 0.5], priorComment: [0.001, 0.3], priorShare: [0.001, 0.3], priorSave: [0.001, 0.3], wLike: [0, 10], wComment: [0, 10], wShare: [0, 10], wSave: [0, 10], k: [1, 200], min: [0.2, 1], max: [1, 3], slope: [0, 1] },
  affinity: { authorDiv: [1, 100], authorCap: [0, 1.5], topicDiv: [1, 100], topicCap: [0, 1.5], formatDiv: [1, 100], formatCap: [0, 0.5], declaredTopicBoost: [0, 1], min: [0.1, 1], max: [1, 4] },
  relationship: { followed: [1, 3] },
  freshness: { halfLifeHours: [6, 720], boostHours: [0, 48], boostMax: [1, 3], floor: [0, 0.5] },
  geo: { max: [1, 3], localMax: [1, 4] },
  status: { cap: [1, 2], premiumEnabled: [0, 1], premium: [1, 1.5], verified: [1, 1.5], authorRole: [1, 1.5], circleRole: [1, 1.5], followersScale: [0, 0.2], followersMax: [0, 1] },
  penalties: { seen: [0.05, 1], notInterested: [0, 1] },
  shorts: { priorCompletion: [0.01, 0.9], priorWatchPct: [0.05, 0.95], priorSkip: [0.01, 0.9], priorLike: [0.001, 0.5], priorShare: [0.001, 0.3], priorSave: [0.001, 0.3], priorComment: [0.001, 0.3], k: [1, 200],
    wCompletion: [0, 1], wWatchPct: [0, 1], wSkip: [0, 1], wEngage: [0, 1], min: [0.2, 1], max: [1, 3], followed: [1, 3], halfLifeHours: [6, 720], boostHours: [0, 48], boostMax: [1, 3],
    recentlyFinished: [0.01, 1], seen: [0.05, 1], newCreatorBoost: [1, 2], exploreBelowImpressions: [10, 1000] },
};

/** Applies an override onto the defaults, ignoring unknown or out-of-range values. Pure. */
export function applyOverride(raw: unknown, onReject: (msg: string) => void = () => {}): RecConfig {
  const cfg: RecConfig = JSON.parse(JSON.stringify(DEFAULT_REC_CONFIG));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return cfg;
  for (const [group, vals] of Object.entries(raw as Record<string, unknown>)) {
    const lim = REC_LIMITS[group];
    if (!lim || !vals || typeof vals !== "object") { onReject(`unknown group ${group}`); continue; }
    for (const [key, v] of Object.entries(vals as Record<string, unknown>)) {
      const range = lim[key];
      if (!range || typeof v !== "number" || !Number.isFinite(v) || v < range[0] || v > range[1]) { onReject(`rejected ${group}.${key}`); continue; }
      (cfg as any)[group][key] = v;
    }
  }
  return cfg;
}

/** Short stable hash of the effective config, stored on every FeedSession. */
export function configVersionOf(cfg: RecConfig): string {
  const s = JSON.stringify(cfg);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return "c" + h.toString(16).padStart(8, "0");
}

let cache: { at: number; cfg: RecConfig } | null = null;
export async function getRecConfig(): Promise<RecConfig> {
  if (cache && Date.now() - cache.at < 60_000) return cache.cfg;
  let cfg = DEFAULT_REC_CONFIG;
  try {
    const row = await prisma.adminSetting.findUnique({ where: { key: "rec_config" } });
    cfg = applyOverride(row?.value, m => console.warn("[rec-config]", m));
  } catch { cfg = DEFAULT_REC_CONFIG; }
  cache = { at: Date.now(), cfg };
  return cfg;
}

/** Drop the in-process cache (after an admin change; other instances pick it up within 60 s). */
export function resetRecConfigCache(): void { cache = null; }

/** Strict validation for admin writes: returns only accepted values plus every rejection (unlike getRecConfig, which ignores silently). */
export function validateOverride(raw: unknown): { clean: Record<string, Record<string, number>>; errors: string[] } {
  const clean: Record<string, Record<string, number>> = {}, errors: string[] = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { clean, errors: ["override must be an object"] };
  for (const [group, vals] of Object.entries(raw as Record<string, unknown>)) {
    const lim = REC_LIMITS[group];
    if (!lim || !vals || typeof vals !== "object" || Array.isArray(vals)) { errors.push(`unknown group ${group}`); continue; }
    for (const [key, v] of Object.entries(vals as Record<string, unknown>)) {
      const range = lim[key];
      if (!range) { errors.push(`unknown setting ${group}.${key}`); continue; }
      if (typeof v !== "number" || !Number.isFinite(v) || v < range[0] || v > range[1]) { errors.push(`${group}.${key} must be a number between ${range[0]} and ${range[1]}`); continue; }
      (clean[group] ??= {})[key] = v;
    }
  }
  return { clean, errors };
}
