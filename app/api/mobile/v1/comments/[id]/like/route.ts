import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { idParam } from "@/server/http/validate";
import { setCommentLike } from "@/server/services/comments";

// PUT hearts a comment or reply, DELETE takes the heart back. Both are safe to repeat.
export const PUT = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await setCommentLike(userId, idParam(params.id, "This comment"), true));
});

export const DELETE = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await setCommentLike(userId, idParam(params.id, "This comment"), false));
});
