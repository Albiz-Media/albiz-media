import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readQuery } from "@/server/http/validate";
import { SearchTagsQuerySchema } from "@/server/schemas/explore";
import { searchTags } from "@/server/services/explore";

// #tags that start with the words, most used first, with their post counts.
export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  const { q } = readQuery(request, SearchTagsQuerySchema);
  await limit(`search:${userId}`, 60, 60_000);
  return ok(await searchTags(userId, q));
});
