import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { idParam } from "@/server/http/validate";
import { setMute } from "@/server/services/safety";

// Mute: their posts leave your feed; they are not told. PUT turns it on, DELETE off; both safe to repeat.
export const PUT = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`mute:${userId}`, 60, 60_000);
  return ok(await setMute(userId, idParam(params.id, "This account"), true));
});

export const DELETE = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`mute:${userId}`, 60, 60_000);
  return ok(await setMute(userId, idParam(params.id, "This account"), false));
});
