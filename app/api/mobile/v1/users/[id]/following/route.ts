import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { readQuery } from "@/server/http/validate";
import { followList } from "@/server/services/follow-lists";
import { FollowListQuerySchema } from "@/server/schemas/people";

// following of a person, newest first, 30 a page. Each row says whether you follow them.
export const GET = mobileRoute<{ id: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await followList(userId, params.id, "following", readQuery(request, FollowListQuerySchema)));
});
