// Suggested creators v2 (plan 7.6): refines the existing heuristic's scores — never changes who is eligible.
// Removes recently-unfollowed / "show fewer" creators, boosts learned affinity and recent activity,
// and reserves ~1 in 5 slots for small creators. If filtering leaves too few, it refills so the list never shrinks.
import { prisma } from "@/lib/prisma";
import { interestScore } from "@/lib/affinity";

export interface CreatorCand { id: number; score: number; followers: number }
export interface CreatorSignals { recentlyUnfollowed: Set<number>; showFewer: Set<number>; authorAffinity: Map<number, number>; lastPostAt: Map<number, number>; now?: number }

export const SMALL_CREATOR_FOLLOWERS = 1000;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function rerankCreators<T extends CreatorCand>(cands: T[], sig: CreatorSignals, limit: number): T[] {
  const now = sig.now ?? Date.now();
  const adj = cands.map(c => {
    const aff = sig.authorAffinity.get(c.id) ?? 0;
    const last = sig.lastPostAt.get(c.id);
    const days = last ? (now - last) / 86_400_000 : Infinity;
    const activity = days <= 14 ? 1.1 : days <= 90 ? 1 : 0.8;
    return { c, s: c.score * clamp(1 + 0.04 * aff, 0.8, 1.4) * activity, blocked: sig.recentlyUnfollowed.has(c.id) || sig.showFewer.has(c.id) };
  }).sort((a, b) => b.s - a.s);

  const allowed = adj.filter(x => !x.blocked);
  const pool = allowed.length >= limit ? allowed : [...allowed, ...adj.filter(x => x.blocked && !sig.showFewer.has(x.c.id))]; // never refill "show fewer"
  const out: typeof pool = [];
  const small = pool.filter(x => x.c.followers < SMALL_CREATOR_FOLLOWERS);
  // every 5th slot (positions 4, 9, …) goes to the best small creator not yet placed, if any
  let si = 0;
  const used = new Set<number>();
  while (out.length < Math.min(limit, pool.length)) {
    const slot = out.length;
    let pick: (typeof pool)[number] | undefined;
    if ((slot + 1) % 5 === 0) { while (si < small.length && used.has(small[si].c.id)) si++; pick = small[si]; }
    if (!pick) pick = pool.find(x => !used.has(x.c.id));
    if (!pick) break;
    used.add(pick.c.id); out.push(pick);
  }
  return out.map(x => x.c);
}

export async function loadCreatorSignals(viewerId: number, ids: number[]): Promise<CreatorSignals> {
  const [unf, less, aff, last] = await Promise.all([
    prisma.$queryRaw<{ followingId: number }[]>`SELECT DISTINCT "followingId" FROM "UserUnfollowEvent" WHERE "followerId" = ${viewerId} AND "createdAt" > NOW() - INTERVAL '90 days'`.catch(() => []),
    prisma.$queryRaw<{ key: string }[]>`SELECT key FROM "UserPreferenceOverride" WHERE "userId" = ${viewerId} AND kind = 'author' AND direction = 'less' AND ("expiresAt" IS NULL OR "expiresAt" > NOW())`.catch(() => []),
    prisma.$queryRaw<{ key: string; shortScore: number; longScore: number; negScore: number }[]>`SELECT key, "shortScore", "longScore", "negScore" FROM "UserAffinity" WHERE "userId" = ${viewerId} AND kind = 'author'`.catch(() => []),
    ids.length ? prisma.$queryRaw<{ userId: number; t: Date }[]>`SELECT "userId", max("createdAt") AS t FROM "Post" WHERE "userId" = ANY(${ids}::int[]) AND (status = 'published' OR status IS NULL) GROUP BY 1`.catch(() => []) : [],
  ]);
  return {
    recentlyUnfollowed: new Set(unf.map(r => r.followingId)),
    showFewer: new Set(less.map(r => Number(r.key))),
    authorAffinity: new Map(aff.map(r => [Number(r.key), interestScore(r)])),
    lastPostAt: new Map(last.map(r => [r.userId, new Date(r.t).getTime()])),
  };
}
