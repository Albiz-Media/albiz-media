import { blobStorageService } from "@/lib/blob-storage";
import { loadPostViewer, visiblePostsWhere } from "@/lib/post-visibility";
import { prisma } from "@/lib/prisma";
import { afterKeyset, decodeCursor, encodeCursor } from "@/server/http/cursor";
import { ApiError } from "@/server/http/errors";
import type { FeedPage } from "@/server/schemas/content";
import type { MyOverview, PersonProfile } from "@/server/schemas/people";
import { loadWebPosts, toFeedItems } from "./content-mapping";
import { SETUP_TOPICS } from "./getting-started";
import { mergeSettings } from "./notification-settings";
import { privacyCounts } from "./safety";

/**
 * Profiles: yours and other people's, and the stories and posts on them. Visibility follows the
 * website's single rule (lib/eligibility): a block in either direction hides the person; banned
 * and deactivated accounts are gone. Muting does not hide a profile you open on purpose.
 */

const NOT_AVAILABLE = "This account isn't available.";

const profileSelect = {
  id: true,
  name: true,
  handle: true,
  avatar: true,
  coverPhoto: true,
  title: true,
  bio: true,
  location: true,
  website: true,
  verified: true,
  isPremium: true,
  role: true,
  createdAt: true,
  banned: true,
  deactivatedAt: true,
  followersCount: true,
  followingCountInt: true,
} as const;

/** A person by number or username, as the viewer may see them. */
export async function getPerson(viewerId: number, key: string): Promise<PersonProfile> {
  const where = /^\d+$/.test(key) ? { id: Number(key) } : { handle: key.toLowerCase() };
  const user = await prisma.user.findUnique({ where, select: profileSelect });
  const isMe = user?.id === viewerId;
  if (!user || (!isMe && (user.banned || user.deactivatedAt))) throw new ApiError("NOT_FOUND", NOT_AVAILABLE);

  const [blocks, following, followsYou, muted, stories, posts, followedBy] = await Promise.all([
    isMe
      ? Promise.resolve([])
      : prisma.blockedUser.findMany({
          where: { OR: [{ blockerId: viewerId, blockedId: user.id }, { blockerId: user.id, blockedId: viewerId }] },
          select: { blockerId: true },
        }),
    isMe ? null : prisma.userFollow.findUnique({ where: { followerId_followingId: { followerId: viewerId, followingId: user.id } }, select: { id: true } }),
    isMe ? null : prisma.userFollow.findUnique({ where: { followerId_followingId: { followerId: user.id, followingId: viewerId } }, select: { id: true } }),
    isMe ? null : prisma.userMute.findUnique({ where: { userId_mutedId: { userId: viewerId, mutedId: user.id } }, select: { id: true } }),
    prisma.post.count({ where: { userId: user.id, type: "ARTICLE", status: "published", flagged: false } }),
    prisma.post.count({ where: { userId: user.id, type: "POST", status: "published", flagged: false } }),
    isMe ? null : followedByLine(viewerId, user.id),
  ]);
  // They blocked you: as if they were not there. You blocked them: still not shown (unblock
  // from Settings), the same as the website's feed.
  if (blocks.length > 0) throw new ApiError("NOT_FOUND", NOT_AVAILABLE);

  return {
    id: user.id,
    name: user.name,
    handle: user.handle,
    avatarUrl: blobStorageService.resolveMediaUrl(user.avatar) || null,
    coverUrl: blobStorageService.resolveMediaUrl(user.coverPhoto) || null,
    title: user.title?.trim() || null,
    bio: user.bio?.trim() || null,
    location: user.location?.trim() || null,
    website: user.website?.trim() || null,
    verified: user.verified,
    isPremium: user.isPremium,
    role: String(user.role),
    joinedAt: user.createdAt.toISOString(),
    counts: { followers: user.followersCount, following: user.followingCountInt, stories, posts },
    viewer: { isMe, following: !!following, followsYou: !!followsYou, muted: !!muted, blocked: false },
    followedBy,
  };
}

/** The people the viewer follows who also follow [personId]: up to 3 faces and the full count. */
async function followedByLine(viewerId: number, personId: number): Promise<PersonProfile["followedBy"]> {
  const where = {
    followingId: personId,
    follower: { banned: { not: true as const }, deactivatedAt: null, followersRel: { some: { followerId: viewerId } } },
  };
  const [rows, total] = await Promise.all([
    prisma.userFollow.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 3,
      select: { follower: { select: { id: true, name: true, avatar: true } } },
    }),
    prisma.userFollow.count({ where }),
  ]);
  if (total === 0) return null;
  return {
    total,
    people: rows.map(({ follower }) => ({
      id: follower.id,
      name: follower.name,
      avatarUrl: blobStorageService.resolveMediaUrl(follower.avatar) || null,
    })),
  };
}

/** A person's published stories (articles) or Circle posts, newest first, in pages. */
export async function personContent(
  viewerId: number,
  key: string,
  options: { kind: "article" | "post"; cursor?: string; limit: number },
): Promise<FeedPage> {
  // Same visibility as the profile itself; also turns a username into the id.
  const personId = (await getPerson(viewerId, key)).id;
  const after = decodeCursor(options.cursor);
  const viewer = await loadPostViewer(viewerId);
  const rows = await prisma.post.findMany({
    where: {
      AND: [visiblePostsWhere(viewer)],
      userId: personId,
      type: options.kind === "article" ? "ARTICLE" : "POST",
      status: "published",
      flagged: false,
      ...afterKeyset(after),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: options.limit + 1,
    select: { id: true, createdAt: true },
  });
  const page = rows.slice(0, options.limit);
  const items = await toFeedItems(viewerId, await loadWebPosts(page.map((row) => row.id)));
  const last = page[page.length - 1];
  return { items, nextCursor: rows.length > options.limit && last ? encodeCursor({ at: last.createdAt, id: last.id }) : null };
}

const SETUP_TOPIC_LABELS = new Map(SETUP_TOPICS.map((topic) => [topic.id, topic.label]));

/** A picked topic's name; topics picked on the website before the fixed list keep their own word. */
function topicLabel(id: string): string {
  return SETUP_TOPIC_LABELS.get(id) ?? id.charAt(0).toUpperCase() + id.slice(1);
}

/** Everything the You tab shows in one call. */
export async function myOverview(userId: number): Promise<MyOverview> {
  const [profile, savedCount, folderCount, interests, security, lists] = await Promise.all([
    getPerson(userId, String(userId)),
    prisma.savedPost.count({ where: { userId } }),
    prisma.userCollection.count({ where: { userId } }),
    prisma.userInterest.findMany({ where: { userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { name: true } }),
    prisma.user.findUnique({ where: { id: userId }, select: { twoFactorEnabled: true, notificationPrefs: true } }),
    privacyCounts(userId),
  ]);
  const { push } = mergeSettings(security?.notificationPrefs);
  return {
    profile,
    savedCount,
    folderCount,
    interests: interests.map((row) => ({ id: row.name, label: topicLabel(row.name) })),
    twoFactorEnabled: security?.twoFactorEnabled ?? false,
    mutedCount: lists.muted,
    blockedCount: lists.blocked,
    push: { posts: push.posts, stories: push.stories },
  };
}
