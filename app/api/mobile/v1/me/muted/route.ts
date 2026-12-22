import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { readQuery } from "@/server/http/validate";
import { PeopleListQuerySchema } from "@/server/schemas/people";
import { listMuted } from "@/server/services/safety";

// Settings > Privacy > Muted accounts: newest first, with the total for the row's count.
export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await listMuted(userId, readQuery(request, PeopleListQuerySchema)));
});
