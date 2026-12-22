import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { myOverview } from "@/server/services/people";

// Everything the You tab shows: your profile, saved and folder counts, topics, two-step state.
export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await myOverview(userId));
});
