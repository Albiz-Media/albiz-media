// A/B assignment (plan 9.3). Stable and stateless: hash(userId + experiment) % 100.
// Config lives in AdminSetting key `rec_experiments`:
//   [{ "name": "aa-home", "surfaces": ["home"], "on": true,
//      "variants": [{ "name": "control", "pct": 50 }, { "name": "test", "pct": 50 }] }]
// With no config (the default) nobody is assigned a variant and nothing changes.
import { prisma } from "@/lib/prisma";

export interface Experiment { name: string; surfaces: string[]; on: boolean; variants: { name: string; pct: number }[] }

/** FNV-1a 32-bit -> bucket 0..99. */
export function bucketFor(userId: number, experiment: string): number {
  let h = 0x811c9dc5;
  const s = `${userId}:${experiment}`;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h % 100;
}

/** Variant name for the user in this experiment, or null when outside the allocated percentages. */
export function assignVariant(userId: number, exp: Experiment): string | null {
  if (!exp.on || !exp.variants?.length) return null;
  const b = bucketFor(userId, exp.name);
  let acc = 0;
  for (const v of exp.variants) { acc += Math.max(0, v.pct); if (b < acc) return v.name; }
  return null;
}

let cache: { at: number; value: Experiment[] } | null = null;
async function loadExperiments(): Promise<Experiment[]> {
  if (cache && Date.now() - cache.at < 30_000) return cache.value;
  let value: Experiment[] = [];
  try {
    const row = await prisma.adminSetting.findUnique({ where: { key: "rec_experiments" } });
    if (row && Array.isArray(row.value)) value = (row.value as any[]).filter(e => e && typeof e.name === "string" && Array.isArray(e.variants) && Array.isArray(e.surfaces));
  } catch { value = []; }
  cache = { at: Date.now(), value };
  return value;
}

/** Variant label stored on a FeedSession ("<experiment>:<variant>"), or null. Never throws. */
export async function variantForSession(userId: number, surface: string): Promise<string | null> {
  try {
    for (const exp of await loadExperiments()) {
      if (!exp.surfaces.includes(surface)) continue;
      const v = assignVariant(userId, exp);
      if (v) return `${exp.name}:${v}`;
    }
  } catch { /* ignore */ }
  return null;
}
