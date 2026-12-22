import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { revokeOtherSessions } from "@/server/services/session-list";

export const POST = mobileRoute(async ({ request }) => {
  const { userId, sessionId } = await requireMobileUser(request);
  await revokeOtherSessions(userId, sessionId);
  return ok({ done: true });
});
