// Interest/geo metadata for Shorts (plan D7/D9). Pure helpers; no DB access.

const HASHTAG_RE = /(?:^|[^\p{L}\p{N}_&/])#([\p{L}\p{N}_]{2,40})/gu;

/** Lower-cased, de-duplicated hashtags found in the given texts (max 10). */
export function extractTags(...texts: Array<string | null | undefined>): string[] {
  const out: string[] = [];
  for (const t of texts) {
    if (!t) continue;
    for (const m of t.matchAll(HASHTAG_RE)) {
      const tag = m[1].toLowerCase();
      if (!out.includes(tag)) out.push(tag);
      if (out.length >= 10) return out;
    }
  }
  return out;
}

/** Cleans a client-supplied tag list; returns null if the input isn't an array. */
export function sanitizeTags(input: unknown): string[] | null {
  if (!Array.isArray(input)) return null;
  const out: string[] = [];
  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const tag = raw.trim().replace(/^#/, "").toLowerCase();
    if (!/^[\p{L}\p{N}_]{2,40}$/u.test(tag)) continue;
    if (!out.includes(tag)) out.push(tag);
    if (out.length >= 10) break;
  }
  return out;
}

/** Valid ISO-3166 alpha-2 shape, upper-cased; otherwise null. */
export function normalizeCountry(code: unknown): string | null {
  if (typeof code !== "string") return null;
  const c = code.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : null;
}
