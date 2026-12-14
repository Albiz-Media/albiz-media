import { prisma } from "@/lib/prisma";
import { ApiError } from "@/server/http/errors";
import { callWebRoute, loadWebUser, throwIfWebFailed } from "@/server/http/web-bridge";

/**
 * Likes and follows go through the website's routes, so the rate limits, abuse checks,
 * notifications, pushes, emails, counters and ranking signals are exactly the website's.
 * The answers are idempotent: liking twice leaves one like.
 */

export async function setLike(userId: number, postId: number, liked: boolean): Promise<{ liked: boolean; likes: number }> {
  const user = await loadWebUser(userId);
  const answer = await callWebRoute(user, (await import("@/app/api/posts/[id]/like/route")).POST, {
    method: "POST",
    path: `/api/posts/${postId}/like`,
    params: { id: String(postId) },
    body: { action: liked ? "like" : "unlike" },
  });
  throwIfWebFailed(answer, { notFound: "This post isn't here any more." });
  const post = await prisma.post.findUnique({ where: { id: postId }, select: { likesCount: true } });
  // The website skips liking one's own post; the answer says so.
  return { liked: answer.json?.skipped ? false : liked, likes: post?.likesCount ?? 0 };
}

export async function setFollow(userId: number, otherId: number, follow: boolean): Promise<{ following: boolean; followers: number }> {
  if (otherId === userId) throw new ApiError("VALIDATION_FAILED", "You can't follow yourself.");
  const exists = await prisma.user.findFirst({ where: { id: otherId, banned: false, deactivatedAt: null }, select: { id: true } });
  if (!exists) throw new ApiError("NOT_FOUND", "This account isn't here any more.");

  const user = await loadWebUser(userId);
  const answer = follow
    ? await callWebRoute(user, (await import("@/app/api/follow/route")).POST, { method: "POST", path: "/api/follow", body: { followingId: otherId } })
    : await callWebRoute(user, (await import("@/app/api/follow/route")).DELETE, { method: "DELETE", path: "/api/follow", query: { followingId: otherId } });
  throwIfWebFailed(answer);

  const [row, counted] = await Promise.all([
    prisma.userFollow.findUnique({ where: { followerId_followingId: { followerId: userId, followingId: otherId } }, select: { id: true } }),
    prisma.user.findUnique({ where: { id: otherId }, select: { followersCount: true } }),
  ]);
  return { following: !!row, followers: counted?.followersCount ?? 0 };
}
