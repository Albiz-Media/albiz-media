import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readJson } from "@/server/http/validate";
import { MarkNotificationsReadRequestSchema } from "@/server/schemas/notifications";
import { markNoticesRead } from "@/server/services/notices";

// Marks some or all notifications read; answers with the number left. Safe to repeat.
export const POST = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`notifications-read:${userId}`, 120, 60_000);
  return ok(await markNoticesRead(userId, await readJson(request, MarkNotificationsReadRequestSchema)));
});
