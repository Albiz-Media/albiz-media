import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { idParam } from "@/server/http/validate";
import { setBlock } from "@/server/services/safety";

// Block: neither of you sees the other; both follows end. PUT turns it on, DELETE off; both safe to repeat.
export const PUT = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`block:${userId}`, 60, 60_000);
  return ok(await setBlock(userId, idParam(params.id, "This account"), true));
});

export const DELETE = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`block:${userId}`, 60, 60_000);
  return ok(await setBlock(userId, idParam(params.id, "This account"), false));
});
