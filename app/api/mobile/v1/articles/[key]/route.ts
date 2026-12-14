import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { getArticle } from "@/server/services/feed";

// One story (or Circle post) by number or link name, with its body as clean blocks.
export const GET = mobileRoute<{ key: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await getArticle(userId, params.key));
});
