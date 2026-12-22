import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readQuery } from "@/server/http/validate";
import { TagPageQuerySchema } from "@/server/schemas/explore";
import { tagPage } from "@/server/services/explore";

// One #tag: how many stories and posts use it, and them in pages, Top (trending rank) or Latest.
export const GET = mobileRoute<{ tag: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  const query = readQuery(request, TagPageQuerySchema);
  await limit(`tag-page:${userId}`, 120, 60_000);
  return ok(await tagPage(userId, decodeURIComponent(params.tag), query));
});
