import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { readQuery } from "@/server/http/validate";
import { SavedItemsQuerySchema } from "@/server/schemas/people";
import { listSaved } from "@/server/services/saved";

// The saved library: newest saved first, by folder (all, quick, or an id) and kind.
export const GET = mobileRoute(async ({ request }) => {
  const { userId } = await requireMobileUser(request);
  return ok(await listSaved(userId, readQuery(request, SavedItemsQuerySchema)));
});
