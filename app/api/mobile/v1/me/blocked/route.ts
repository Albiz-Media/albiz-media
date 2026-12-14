import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { readQuery } from "@/server/http/validate";
import { PeopleListQuerySchema } from "@/server/schemas/people";
import { listBlocked } from "@/server/services/safety";

// Settings > Privacy > Blocked accounts: newest first, with the total for the row's count.
export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await listBlocked(userId, readQuery(request, PeopleListQuerySchema)));
});
