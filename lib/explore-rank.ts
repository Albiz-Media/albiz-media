// Explore "Trending Now" personalization (plan 7.5). Re-orders the SAME candidate pool the route already fetched.
// Quality-heavy (trending rank) × light affinity; max 1 per author; topic spread; ~30% outside known topics.
import { prisma } from "@/lib/prisma";
import { topicsForTags } from "@/app/lib/algorithm/taxonomy";
import { interestScore } from "@/lib/affinity";

export interface ExploreRow { id: number; userId: number; tags?: string[] | null }
export interface ExploreCtx { topicAffinity: Map<string, number>; authorAffinity: Map<number, number>; seen: Set<number>; own: number }

export const OUTSIDE_SHARE = 0.3;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** rows arrive ordered by trending score (best first). */
export function rerankExplore<T extends ExploreRow>(rows: T[], ctx: ExploreCtx, limit: number): T[] {
  const n = rows.length;
  const scored = rows.map((r, i) => {
    const topics = topicsForTags(r.tags ?? [], 2).map(t => t.topicId);
    const aff = topics.reduce((m, t) => Math.max(m, ctx.topicAffinity.get(t) ?? 0), 0);
    const author = ctx.authorAffinity.get(r.userId) ?? 0;
    const quality = 1 - i / Math.max(n, 1);               // trending rank, 1 → 0
    const score = quality * clamp(1 + 0.08 * aff + 0.05 * author, 0.7, 1.5) * (ctx.seen.has(r.id) ? 0.3 : 1) * (r.userId === ctx.own ? 0.5 : 1);
    return { r, topics, known: topics.some(t => (ctx.topicAffinity.get(t) ?? 0) > 0), score };
  }).sort((a, b) => b.score - a.score);

  const outsideTarget = Math.round(limit * OUTSIDE_SHARE);
  const out: typeof scored = [], usedAuthors = new Set<number>(), topicCount = new Map<string, number>();
  const take = (pred: (x: typeof scored[number]) => boolean, max: number, relax = false) => {
    // greedy: highest score first, with a per-topic repetition discount
    while (out.length < limit && max > 0) {
      let best = -1, bestV = -Infinity;
      scored.forEach((x, i) => {
        if (!x || (!relax && usedAuthors.has(x.r.userId)) || !pred(x)) return;
        const rep = x.topics.reduce((m, t) => Math.max(m, topicCount.get(t) ?? 0), 0);
        const v = x.score * Math.pow(0.8, rep);
        if (v > bestV) { bestV = v; best = i; }
      });
      if (best < 0) break;
      const x = scored[best]; (scored as any)[best] = null;
      usedAuthors.add(x.r.userId); x.topics.forEach(t => topicCount.set(t, (topicCount.get(t) ?? 0) + 1));
      out.push(x); max--;
    }
  };
  // Known-topic items first up to the non-outside share, then outside-topic items, then anything left.
  take(x => x.known, limit - outsideTarget);
  take(x => !x.known, outsideTarget);
  take(() => true, limit);
  take(() => true, limit, true); // too few distinct authors: fill with repeats rather than shrink the grid
  // Spread the outside items through the list instead of leaving them all at the end.
  const known = out.filter(x => x.known), outside = out.filter(x => !x.known), mixed: typeof out = [];
  const every = outside.length ? Math.max(1, Math.floor(out.length / (outside.length + 1))) : 0;
  let ki = 0, oi = 0;
  while (ki < known.length || oi < outside.length) {
    if (oi < outside.length && every && (mixed.length + 1) % (every + 1) === 0) mixed.push(outside[oi++]);
    else if (ki < known.length) mixed.push(known[ki++]);
    else mixed.push(outside[oi++]);
  }
  return mixed.map(x => x.r);
}

export async function loadExploreCtx(viewerId: number, postIds: number[]): Promise<ExploreCtx> {
  const [aff, seen] = await Promise.all([
    prisma.$queryRaw<{ kind: string; key: string; shortScore: number; longScore: number; negScore: number }[]>`
      SELECT kind, key, "shortScore", "longScore", "negScore" FROM "UserAffinity" WHERE "userId" = ${viewerId} AND kind IN ('topic','author')`.catch(() => []),
    postIds.length ? prisma.$queryRaw<{ postId: number }[]>`
      SELECT DISTINCT "postId" FROM "PostImpression" WHERE "userId" = ${viewerId} AND "seenAt" > NOW() - INTERVAL '7 days' AND "postId" = ANY(${postIds}::int[])`.catch(() => []) : [],
  ]);
  const topicAffinity = new Map<string, number>(), authorAffinity = new Map<number, number>();
  for (const r of aff) (r.kind === "topic" ? topicAffinity.set(r.key, interestScore(r)) : authorAffinity.set(Number(r.key), interestScore(r)));
  return { topicAffinity, authorAffinity, seen: new Set(seen.map(s => s.postId)), own: viewerId };
}
