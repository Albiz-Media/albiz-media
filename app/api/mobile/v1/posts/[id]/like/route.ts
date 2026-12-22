import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { idParam } from "@/server/http/validate";
import { setLike } from "@/server/services/social";

// PUT likes, DELETE takes the like back. Both are safe to repeat.
export const PUT = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await setLike(userId, idParam(params.id, "This post"), true));
});

export const DELETE = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await setLike(userId, idParam(params.id, "This post"), false));
});
