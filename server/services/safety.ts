import { blobStorageService } from "@/lib/blob-storage";
import { prisma } from "@/lib/prisma";
import { afterKeyset, decodeCursor, encodeCursor } from "@/server/http/cursor";
import { ApiError } from "@/server/http/errors";
import { callWebRoute, loadWebUser, throwIfWebFailed } from "@/server/http/web-bridge";
import type { Author } from "@/server/schemas/content";
import type { PeoplePage } from "@/server/schemas/people";

/**
 * Mute, block, report and "not interested", through the website's routes (`/api/user/mute`,
 * `/api/block`, `/api/posts/[id]/report`, `/api/posts/[id]/not-interested`), so the effects are
 * the website's: blocking also unfollows both ways and recounts followers; a report goes to the
 * editors' queue; not interested keeps the post out of this person's feeds. All safe to repeat.
 */

async function assertOther(userId: number, otherId: number): Promise<void> {
  if (otherId === userId) throw new ApiError("VALIDATION_FAILED", "You can't do this to your own account.");
  const exists = await prisma.user.findUnique({ where: { id: otherId }, select: { id: true } });
  if (!exists) throw new ApiError("NOT_FOUND", "This account isn't available.");
}

export async function setMute(userId: number, otherId: number, on: boolean): Promise<{ muted: boolean }> {
  await assertOther(userId, otherId);
  const user = await loadWebUser(userId);
  const route = await import("@/app/api/user/mute/route");
  const answer = await callWebRoute(user, on ? route.POST : route.DELETE, { method: on ? "POST" : "DELETE", path: "/api/user/mute", body: { mutedId: otherId } });
  throwIfWebFailed(answer);
  return { muted: on };
}

export async function setBlock(userId: number, otherId: number, on: boolean): Promise<{ blocked: boolean }> {
  await assertOther(userId, otherId);
  const user = await loadWebUser(userId);
  const route = await import("@/app/api/block/route");
  const answer = await callWebRoute(user, on ? route.POST : route.DELETE, { method: on ? "POST" : "DELETE", path: "/api/block", body: { blockedId: otherId } });
  throwIfWebFailed(answer);
  return { blocked: on };
}

/**
 * Reports a story or post to the editors, with the website's reasons and optional details. A
 * second report of the same post updates the first (the editors are told once).
 */
export async function reportPost(userId: number, postId: number, reason: string, details?: string): Promise<{ done: true }> {
  const user = await loadWebUser(userId);
  const answer = await callWebRoute(user, (await import("@/app/api/posts/[id]/report/route")).POST, {
    method: "POST",
    path: `/api/posts/${postId}/report`,
    params: { id: String(postId) },
    body: { reason, description: details || undefined },
  });
  throwIfWebFailed(answer, { notFound: "This post isn't here any more." });
  return { done: true };
}

/**
 * Reports a whole account (fake, impersonating, spam, ...) to the Albiz team, through the website's
 * `/api/user/report` (same limit as post reports). A second report of the same person updates the
 * first (the admins are told once).
 */
export async function reportPerson(userId: number, otherId: number, reason: string, details?: string): Promise<{ done: true }> {
  await assertOther(userId, otherId);
  const user = await loadWebUser(userId);
  const answer = await callWebRoute(user, (await import("@/app/api/user/report/route")).POST, {
    method: "POST",
    path: "/api/user/report",
    body: { reportedId: otherId, reason, description: details || undefined },
  });
  throwIfWebFailed(answer, { notFound: "This account isn't available." });
  return { done: true };
}

/** Shows fewer stories like this one, and keeps this one out of the person's feeds. */
export async function notInterested(userId: number, postId: number): Promise<{ done: true }> {
  const user = await loadWebUser(userId);
  const answer = await callWebRoute(user, (await import("@/app/api/posts/[id]/not-interested/route")).POST, {
    method: "POST",
    path: `/api/posts/${postId}/not-interested`,
    params: { id: String(postId) },
  });
  throwIfWebFailed(answer, { notFound: "This post isn't here any more." });
  return { done: true };
}

// ─── Settings > Privacy: who you muted and blocked ───────────────────────────

const personSelect = { id: true, name: true, handle: true, avatar: true, title: true, verified: true, isPremium: true } as const;

type PersonRow = { id: number; name: string; handle: string; avatar: string; title: string | null; verified: boolean; isPremium: boolean };

const personOf = (user: PersonRow): Author => ({
  id: user.id,
  name: user.name,
  handle: user.handle,
  avatarUrl: blobStorageService.resolveMediaUrl(user.avatar) || null,
  title: user.title?.trim() || null,
  verified: user.verified,
  isPremium: user.isPremium,
});

type ListOptions = { cursor?: string; limit: number };

function pageOf(rows: { id: number; createdAt: Date; person: PersonRow }[], options: ListOptions, total: number): PeoplePage {
  const page = rows.slice(0, options.limit);
  const last = page[page.length - 1];
  return {
    items: page.map((row) => personOf(row.person)),
    nextCursor: rows.length > options.limit && last ? encodeCursor({ at: last.createdAt, id: last.id }) : null,
    total,
  };
}

const mutedWhere = (userId: number) => ({ userId, muted: { deletedAt: null } });
const blockedWhere = (userId: number) => ({ blockerId: userId, blocked: { deletedAt: null } });

/** How many people are on each list (the same numbers the lists give as their total). */
export async function privacyCounts(userId: number): Promise<{ muted: number; blocked: number }> {
  const [muted, blocked] = await Promise.all([
    prisma.userMute.count({ where: mutedWhere(userId) }),
    prisma.blockedUser.count({ where: blockedWhere(userId) }),
  ]);
  return { muted, blocked };
}

/** The people this person muted, newest first. Erased accounts are left out. */
export async function listMuted(userId: number, options: ListOptions): Promise<PeoplePage> {
  const where = mutedWhere(userId);
  const [rows, total] = await Promise.all([
    prisma.userMute.findMany({
      where: { ...where, ...afterKeyset(decodeCursor(options.cursor)) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: options.limit + 1,
      select: { id: true, createdAt: true, muted: { select: personSelect } },
    }),
    prisma.userMute.count({ where }),
  ]);
  return pageOf(rows.map((row) => ({ ...row, person: row.muted })), options, total);
}

/** The people this person blocked, newest first. Erased accounts are left out. */
export async function listBlocked(userId: number, options: ListOptions): Promise<PeoplePage> {
  const where = blockedWhere(userId);
  const [rows, total] = await Promise.all([
    prisma.blockedUser.findMany({
      where: { ...where, ...afterKeyset(decodeCursor(options.cursor)) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: options.limit + 1,
      select: { id: true, createdAt: true, blocked: { select: personSelect } },
    }),
    prisma.blockedUser.count({ where }),
  ]);
  return pageOf(rows.map((row) => ({ ...row, person: row.blocked })), options, total);
}
