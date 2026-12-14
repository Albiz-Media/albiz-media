import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { listTopics } from "@/server/services/getting-started";

// The topics a person can pick in getting started.
export const GET = mobileRoute(async ({ request }) => {
  await requireMobileUser(request);
  return ok(await listTopics());
});
