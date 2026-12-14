import { prisma } from "@/lib/prisma";
import { ApiError } from "@/server/http/errors";
import { callWebRoute, loadWebUser, throwIfWebFailed } from "@/server/http/web-bridge";

/**
 * Mute, block and report, through the website's routes (`/api/user/mute`, `/api/block`,
 * `/api/posts/report`), so the effects are the website's: blocking also unfollows both ways and
 * recounts followers; a report goes to the editors' queue. All safe to repeat.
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

/** Reports a story or post to the editors. A second report of the same post is accepted quietly. */
export async function reportPost(userId: number, postId: number, reason: string): Promise<{ done: true }> {
  const user = await loadWebUser(userId);
  const answer = await callWebRoute(user, (await import("@/app/api/posts/report/route")).POST, {
    method: "POST",
    path: "/api/posts/report",
    body: { postId, reason },
  });
  if (answer.status === 409) return { done: true };
  throwIfWebFailed(answer, { notFound: "This post isn't here any more." });
  return { done: true };
}
