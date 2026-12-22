import { mobileRoute } from "@/server/http/handler";
import { limitByIp } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readJson } from "@/server/http/validate";
import { RefreshRequestSchema } from "@/server/schemas/auth";
import { logout } from "@/server/services/mobile-auth";

// Open to old builds: an outdated app must still be able to sign out.
export const POST = mobileRoute(
  async ({ request }) => {
    await limitByIp(request, "mobile-logout", 100, 15 * 60_000);
    const { refreshToken } = await readJson(request, RefreshRequestSchema);
    await logout(refreshToken);
    return ok({ done: true });
  },
  { allowOldBuilds: true },
);
