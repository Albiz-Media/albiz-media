// Stories row ordering (plan 7.4). Order only — every visible author is still listed.
//   unviewed first → followed → author affinity → newest story. Stories inside a group stay oldest-first.
import { prisma } from "@/lib/prisma";
import { interestScore } from "@/lib/affinity";

export interface StoryGroupLike { user: { id: number }; stories: { id: number; createdAt: string }[] }
export interface StoryOrderCtx { viewerId: number; viewedStoryIds: Set<number>; followingIds: Set<number>; authorAffinity: Map<number, number> }

export function orderStoryGroups<T extends StoryGroupLike>(groups: T[], ctx: StoryOrderCtx): (T & { hasUnviewed: boolean })[] {
  const rows = groups.map(g => ({
    g: { ...g, hasUnviewed: g.stories.some(s => !ctx.viewedStoryIds.has(s.id)) },
    followed: ctx.followingIds.has(g.user.id) ? 1 : 0,
    aff: ctx.authorAffinity.get(g.user.id) ?? 0,
    newest: Math.max(...g.stories.map(s => new Date(s.createdAt).getTime())),
  }));
  rows.sort((a, b) =>
    Number(b.g.hasUnviewed) - Number(a.g.hasUnviewed) || b.followed - a.followed || b.aff - a.aff || b.newest - a.newest || a.g.user.id - b.g.user.id);
  return rows.map(r => r.g);
}

export async function loadStoryOrderCtx(viewerId: number, storyIds: number[], authorIds: number[]): Promise<StoryOrderCtx> {
  const [views, follows, aff] = await Promise.all([
    storyIds.length ? prisma.storyView.findMany({ where: { userId: viewerId, storyId: { in: storyIds } }, select: { storyId: true } }) : [],
    authorIds.length ? prisma.userFollow.findMany({ where: { followerId: viewerId, followingId: { in: authorIds } }, select: { followingId: true } }) : [],
    authorIds.length ? prisma.$queryRaw<{ key: string; shortScore: number; longScore: number; negScore: number }[]>`
      SELECT key, "shortScore", "longScore", "negScore" FROM "UserAffinity" WHERE "userId" = ${viewerId} AND kind = 'author'`.catch(() => []) : [],
  ]);
  return {
    viewerId,
    viewedStoryIds: new Set(views.map(v => v.storyId)),
    followingIds: new Set(follows.map(f => f.followingId)),
    authorAffinity: new Map(aff.map(r => [Number(r.key), interestScore(r)])),
  };
}
