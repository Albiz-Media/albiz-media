import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { readQuery } from "@/server/http/validate";
import { FeedQuerySchema } from "@/server/schemas/content";
import { getFeedPage } from "@/server/services/feed";

// The website's ranked feed, one page at a time, with this person's likes, saves and follows.
export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  const query = readQuery(request, FeedQuerySchema);
  return ok(await getFeedPage(userId, query));
});
