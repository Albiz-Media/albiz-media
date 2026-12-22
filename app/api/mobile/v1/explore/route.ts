import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { exploreHome } from "@/server/services/explore";

// The Explore tab in one call: trending topics, the trending-now posts and people to follow.
export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`explore:${userId}`, 60, 60_000);
  return ok(await exploreHome(userId));
});
