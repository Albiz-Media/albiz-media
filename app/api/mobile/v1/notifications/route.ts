import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { readQuery } from "@/server/http/validate";
import { NotificationsQuerySchema } from "@/server/schemas/notifications";
import { listNotices } from "@/server/services/notices";

// The Notifications page: all of them or the unread ones, newest first, with the bell's number.
export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await listNotices(userId, readQuery(request, NotificationsQuerySchema)));
});
