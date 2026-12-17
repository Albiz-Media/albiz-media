import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readQuery } from "@/server/http/validate";
import { SearchStoriesQuerySchema } from "@/server/schemas/explore";
import { searchStories } from "@/server/services/explore";

// Stories and Circle posts that match the words, newest first, in pages.
export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  const query = readQuery(request, SearchStoriesQuerySchema);
  await limit(`search:${userId}`, 60, 60_000);
  return ok(await searchStories(userId, query));
});
