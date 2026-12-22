import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { realtimeTicket } from "@/server/services/realtime";

// A pass for the live connection (bell and profile numbers while the app is open). Asked before every
// (re)connect; the limit leaves room for a phone on a flaky network.
export const POST = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`realtime-token:${userId}`, 60, 60_000);
  return ok(await realtimeTicket(userId, request));
});
