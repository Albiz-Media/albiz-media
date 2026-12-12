import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { listSessions } from "@/server/services/session-list";

export const GET = mobileRoute(async ({ request }) => {
  const { userId, sessionId } = await requireMobileUser(request);
  return ok(await listSessions(userId, sessionId));
});
