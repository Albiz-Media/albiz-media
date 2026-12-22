import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readQuery } from "@/server/http/validate";
import { SearchSuggestQuerySchema } from "@/server/schemas/explore";
import { searchSuggestions } from "@/server/services/explore";

// The list under the search field while typing: tags, people and story titles.
export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  const { q } = readQuery(request, SearchSuggestQuerySchema);
  await limit(`search-suggest:${userId}`, 120, 60_000);
  return ok(await searchSuggestions(userId, q));
});
