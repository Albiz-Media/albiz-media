import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { idParam } from "@/server/http/validate";
import { notInterested } from "@/server/services/safety";

// "Not interested": fewer stories like this one, and this one leaves the person's feeds.
export const POST = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await notInterested(userId, idParam(params.id, "This post")));
});
