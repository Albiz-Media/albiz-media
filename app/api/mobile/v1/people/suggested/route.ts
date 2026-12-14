import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { suggestedPeople } from "@/server/services/getting-started";

// People worth following (the website's ranking), without the ones already followed.
export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await suggestedPeople(userId));
});
