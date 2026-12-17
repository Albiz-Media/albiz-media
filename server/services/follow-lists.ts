import { blobStorageService } from "@/lib/blob-storage";
import { prisma } from "@/lib/prisma";
import { afterKeyset, decodeCursor, encodeCursor } from "@/server/http/cursor";
import type { PersonHit, PersonHitPage } from "@/server/schemas/explore";
import { getPerson } from "./people";

/**
 * A person's Followers and Following lists, newest first. Anyone signed in may see anyone's lists
 * (Albiz has no private accounts, like the website). The person themselves follows the profile's
 * own visibility rule (getPerson: blocked, banned and deactivated accounts are "not available").
 * In the list, banned, deactivated and blocked (either direction) accounts are left out, and so is
 * the viewer, so the total can be lower than the count on the profile.
 */

type Direction = "followers" | "following";

export async function followList(
  viewerId: number,
  key: string,
  direction: Direction,
  options: { cursor?: string; limit: number },
): Promise<PersonHitPage> {
  const personId = (await getPerson(viewerId, key)).id;
  const after = decodeCursor(options.cursor);

  const blocks = await prisma.blockedUser.findMany({
    where: { OR: [{ blockerId: viewerId }, { blockedId: viewerId }] },
    select: { blockerId: true, blockedId: true },
  });
  const excluded = [viewerId, ...blocks.map((row) => (row.blockerId === viewerId ? row.blockedId : row.blockerId))];

  // "followers": rows that point at the person, the listed user is the follower. "following": the opposite.
  const side = direction === "followers" ? "follower" : "following";
  const where = {
    ...(direction === "followers" ? { followingId: personId } : { followerId: personId }),
    [side]: { banned: { not: true as const }, deactivatedAt: null, id: { notIn: excluded } },
  };

  const [rows, total] = await Promise.all([
    prisma.userFollow.findMany({
      where: { ...where, ...afterKeyset(after) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: options.limit + 1,
      select: {
        id: true,
        createdAt: true,
        follower: { select: personSelect },
        following: { select: personSelect },
      },
    }),
    prisma.userFollow.count({ where }),
  ]);

  const page = rows.slice(0, options.limit);
  const people = page.map((row) => row[side]);
  const ids = people.map((person) => person.id);
  const [followed, companyRows] = await Promise.all([
    prisma.userFollow.findMany({ where: { followerId: viewerId, followingId: { in: ids } }, select: { followingId: true } }),
    prisma.circleUpgradeRequest.findMany({ where: { accountType: "COMPANY", status: "APPROVED", userId: { in: ids } }, select: { userId: true } }),
  ]);
  const viewerFollows = new Set(followed.map((row) => row.followingId));
  const companies = new Set(companyRows.map((row) => row.userId));

  const items: PersonHit[] = people.map((person) => ({
    id: person.id,
    name: person.name,
    handle: person.handle,
    avatarUrl: blobStorageService.resolveMediaUrl(person.avatar) || null,
    title: person.title?.trim() || null,
    verified: person.verified,
    isPremium: person.isPremium,
    role: String(person.role),
    company: person.role === "CIRCLE" && companies.has(person.id),
    followers: person.followersCount,
    following: viewerFollows.has(person.id),
  }));
  const last = page[page.length - 1];
  return { items, nextCursor: rows.length > options.limit && last ? encodeCursor({ at: last.createdAt, id: last.id }) : null, total };
}

const personSelect = {
  id: true,
  name: true,
  handle: true,
  avatar: true,
  title: true,
  verified: true,
  isPremium: true,
  role: true,
  followersCount: true,
} as const;
