import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { unreadNotices } from "@/server/services/notices";

// The number on the bell and on the app icon.
export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  return ok({ unread: await unreadNotices(userId) });
});
