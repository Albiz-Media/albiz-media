import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { ApiError } from "@/server/http/errors";
import { revokeSession } from "@/server/services/session-list";

// To sign out this device, use /auth/logout.
export const DELETE = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId, sessionId } = await requireMobileUser(request);
  if (params.id === sessionId) throw new ApiError("VALIDATION_FAILED", "Use sign out for this device.");
  if (!(await revokeSession(userId, params.id))) throw new ApiError("NOT_FOUND", "That session was not found.");
  return ok({ done: true });
});
