// Home feed mix (plan 7.2), used only with ranking_v2_home on the for-you feed. Pure.
// Input is already ranked best-first. Output keeps that order as far as these rules allow:
//   ~followedShare of items from followed authors · max 2 per author in any 10 · max 3 per topic in 20 ·
//   no more than 3 of one format in a row · 1 explore slot in 10 · unseen items first, seen items after
//   (the first seen item marks "You're all caught up").
import { postFormat } from "@/lib/affinity";
import { topicsForTags } from "@/app/lib/algorithm/taxonomy";

export interface MixItem { post: { id: number; userId: number; tags: string[]; type: string; title: string | null; image: string | null }; score: number; reason?: string }
export interface MixCtx { followingIds: Set<number>; seenIds: Set<number>; followedShare: number; exploreIds: Set<number> }
export const EXPLORE_EVERY = 10, MAX_PER_AUTHOR_10 = 2, MAX_PER_TOPIC_20 = 3, MAX_FORMAT_RUN = 3;
export const EXPLORE_REASON = "Something new for you";

export function followedShareFor(followedEvents: number, otherEvents: number): number {
  const n = followedEvents + otherEvents;
  if (n < 10) return 0.5;                                           // not enough evidence: plan default
  return Math.min(0.7, Math.max(0.3, followedEvents / n));          // 30–70% by the viewer's own engagement
}

const topicOf = (p: MixItem["post"]) => topicsForTags(p.tags ?? [], 1)[0]?.topicId ?? "__none__";

export function mixHome<T extends MixItem>(ranked: T[], ctx: MixCtx): { items: T[]; caughtUpId: number | null } {
  const unseen = ranked.filter(r => !ctx.seenIds.has(r.post.id));
  const seen = ranked.filter(r => ctx.seenIds.has(r.post.id));
  const pool = [...unseen];
  const out: T[] = [];
  const followed = (r: T) => ctx.followingIds.has(r.post.userId);
  const fmt = (r: T) => postFormat(r.post);
  // level 0 = all rules; 1 drops the format-run rule; 2 also drops the topic cap; the author cap is relaxed last
  const ok = (r: T, level = 0) => {
    const last10 = out.slice(-10), last20 = out.slice(-20);
    if (level < 3 && last10.filter(x => x.post.userId === r.post.userId).length >= MAX_PER_AUTHOR_10) return false;
    const t = topicOf(r.post);
    if (level < 2 && t !== "__none__" && last20.filter(x => topicOf(x.post) === t).length >= MAX_PER_TOPIC_20) return false;
    const f = fmt(r), tail = out.slice(-MAX_FORMAT_RUN);
    if (level < 1 && tail.length === MAX_FORMAT_RUN && tail.every(x => fmt(x) === f)) return false;
    return true;
  };
  const take = (i: number) => { out.push(pool.splice(i, 1)[0]); };
  let followedCount = 0;
  while (pool.length) {
    const slot = out.length;
    // explore slot: every 10th position, best-ranked eligible low-impression item from someone not followed
    if ((slot + 1) % EXPLORE_EVERY === 0) {
      const i = pool.findIndex(r => ctx.exploreIds.has(r.post.id) && !followed(r) && ok(r, 1));
      if (i >= 0) { pool[i] = { ...pool[i], reason: EXPLORE_REASON }; take(i); continue; }
    }
    const wantFollowed = slot === 0 ? true : followedCount / slot < ctx.followedShare;
    let i = -1;
    for (let level = 0; level <= 3 && i < 0; level++) {
      i = pool.findIndex(r => followed(r) === wantFollowed && ok(r, level));   // rules first, share preference within a level
      if (i < 0) i = pool.findIndex(r => ok(r, level));
    }
    if (i < 0) i = 0;
    if (followed(pool[i])) followedCount++;
    take(i);
  }
  const items = [...out, ...seen];
  return { items, caughtUpId: out.length > 0 && seen.length > 0 ? seen[0].post.id : null };
}
