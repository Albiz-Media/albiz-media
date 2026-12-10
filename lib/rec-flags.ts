import { prisma } from "@/lib/prisma";

// Feature flags for the recommendation work. Nothing reads these yet; every
// flag defaults to OFF so adding this module changes no behaviour.
//
// Resolution order: env var REC_FLAG_<NAME> ("1"/"true"/"0"/"false")
//   -> AdminSetting row key "rec_flags" (JSON object { name: boolean })
//   -> default (false).
// A database failure never throws: it falls back to the default, so a flag
// lookup can never break a request.

export const REC_FLAG_NAMES = [
  "feed_session_v2",
  "batch_events",
  "canonical_topics",
  "ranking_v2_home",
  "ranking_v2_shorts",
] as const;

export type RecFlag = (typeof REC_FLAG_NAMES)[number];

const SETTING_KEY = "rec_flags";
const CACHE_MS = 30_000;

let cache: { at: number; value: Record<string, boolean> } | null = null;

function parseEnv(name: RecFlag): boolean | null {
  const raw = process.env[`REC_FLAG_${name.toUpperCase()}`];
  if (raw === undefined) return null;
  const v = raw.trim().toLowerCase();
  if (v === "1" || v === "true") return true;
  if (v === "0" || v === "false") return false;
  return null;
}

async function loadStored(): Promise<Record<string, boolean>> {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_MS) return cache.value;
  let value: Record<string, boolean> = {};
  try {
    const row = await prisma.adminSetting.findUnique({ where: { key: SETTING_KEY } });
    if (row && row.value && typeof row.value === "object" && !Array.isArray(row.value)) {
      for (const [k, v] of Object.entries(row.value as Record<string, unknown>)) {
        if (typeof v === "boolean") value[k] = v;
      }
    }
  } catch {
    value = {};
  }
  cache = { at: now, value };
  return value;
}

export async function isRecFlagEnabled(name: RecFlag): Promise<boolean> {
  const fromEnv = parseEnv(name);
  if (fromEnv !== null) return fromEnv;
  const stored = await loadStored();
  return stored[name] ?? false;
}

/** Test helper: drop the in-process cache. */
export function _resetRecFlagCache(): void {
  cache = null;
}
