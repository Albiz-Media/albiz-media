import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { idParam } from "@/server/http/validate";
import { setFollow } from "@/server/services/social";

// PUT follows, DELETE unfollows. Both are safe to repeat.
export const PUT = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await setFollow(userId, idParam(params.id, "This account"), true));
});

export const DELETE = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await setFollow(userId, idParam(params.id, "This account"), false));
});
