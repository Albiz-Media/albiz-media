import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { limit } from "@/server/http/limit";
import { ApiError } from "@/server/http/errors";
import { startEnable } from "@/server/services/two-factor-settings";

export const POST = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`2fa-enable:${userId}`, 5, 15 * 60_000);
  if ((await startEnable(userId)) === "already_on") {
    throw new ApiError("VALIDATION_FAILED", "Two-factor authentication is already on.");
  }
  return ok({ sent: true });
});
