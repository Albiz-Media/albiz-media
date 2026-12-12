import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { tooManyRequests } from "@/server/http/limit";
import { sendAccountCode } from "@/server/services/identity";

// For accounts that have no password (Google or Apple): emails the code that confirms deleting.
export const POST = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  const result = await sendAccountCode(userId);
  if (!result.sent) throw tooManyRequests(result.resetAt);
  return ok({ sent: true });
});
