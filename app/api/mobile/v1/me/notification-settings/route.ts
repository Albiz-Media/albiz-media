import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { readJson } from "@/server/http/validate";
import { UpdateNotificationSettingsRequestSchema } from "@/server/schemas/device";
import { getNotificationSettings, updateNotificationSettings } from "@/server/services/notification-settings";

export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await getNotificationSettings(userId));
});

// Only the switches in the body change.
export const PATCH = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  const update = await readJson(request, UpdateNotificationSettingsRequestSchema);
  return ok(await updateNotificationSettings(userId, update));
});
