import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { ApiError } from "@/server/http/errors";
import { limit } from "@/server/http/limit";
import { readJson } from "@/server/http/validate";
import { CodeRequestSchema } from "@/server/schemas/auth";
import { confirmEnable } from "@/server/services/two-factor-settings";

export const POST = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`2fa-confirm:${userId}`, 5, 15 * 60_000);
  const { code } = await readJson(request, CodeRequestSchema);
  if (!(await confirmEnable(userId, code))) throw new ApiError("CODE_INVALID", "The code is wrong or has expired.");
  return ok({ done: true });
});
