import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readQuery } from "@/server/http/validate";
import { SearchPeopleQuerySchema } from "@/server/schemas/explore";
import { searchPeople } from "@/server/services/explore";

// People by name or username, with the Individuals / Companies switch and the role and "people I follow" filters.
export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  const query = readQuery(request, SearchPeopleQuerySchema);
  await limit(`search:${userId}`, 60, 60_000);
  return ok(await searchPeople(userId, query));
});
