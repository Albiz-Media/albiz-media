import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { getPerson } from "@/server/services/people";

// A person's profile, by number or username, as the signed-in person may see it.
export const GET = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await getPerson(userId, params.id));
});
