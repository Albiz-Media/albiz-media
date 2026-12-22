import { extractIp } from "@/lib/extract-ip";
import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readJson } from "@/server/http/validate";
import { ChangePasswordRequestSchema } from "@/server/schemas/auth";
import { changePassword } from "@/server/services/password-change";

// Keeps this phone signed in and signs out every other device. Errors name the field:
// currentPassword (INVALID_CREDENTIALS) or newPassword (VALIDATION_FAILED).
export const POST = mobileRoute(async ({ request }) => {
  const { userId, sessionId } = await requireMobileUser(request);
  await limit(`password-change:${userId}`, 10, 15 * 60_000);
  const body = await readJson(request, ChangePasswordRequestSchema);
  await changePassword(userId, sessionId, body, { ip: extractIp(request) });
  return ok({ done: true });
});
