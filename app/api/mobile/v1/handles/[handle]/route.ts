import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { handleAvailability } from "@/server/services/profile-edit";

// Whether a username can be yours (checked as the person types in Edit profile).
export const GET = mobileRoute<{ handle: string }>(async ({ request, params }) => {
  const { userId } = await requireMobileUser(request);
  await limit(`handle-check:${userId}`, 60, 60_000);
  return ok(await handleAvailability(decodeURIComponent(params.handle), userId));
});
