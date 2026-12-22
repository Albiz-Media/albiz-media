import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { ApiError } from "@/server/http/errors";
import { limit } from "@/server/http/limit";
import { readJson } from "@/server/http/validate";
import { DisableTwoFactorRequestSchema } from "@/server/schemas/auth";
import { disable } from "@/server/services/two-factor-settings";

export const POST = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`2fa-disable:${userId}`, 5, 15 * 60_000);
  const proof = await readJson(request, DisableTwoFactorRequestSchema);
  if (!(await disable(userId, proof))) throw new ApiError("INVALID_CREDENTIALS", "Wrong password or code.");
  return ok({ done: true });
});
