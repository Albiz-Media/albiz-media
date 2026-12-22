import { extractIp } from "@/lib/extract-ip";
import { mobileRoute } from "@/server/http/handler";
import { limitByIp } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readJson } from "@/server/http/validate";
import { RefreshRequestSchema } from "@/server/schemas/auth";
import { refresh } from "@/server/services/mobile-auth";

export const POST = mobileRoute(async ({ request, client }) => {
  // Generous: many phones can share one address on a mobile network.
  await limitByIp(request, "mobile-refresh", 300, 15 * 60_000);
  const { refreshToken } = await readJson(request, RefreshRequestSchema);
  return ok(await refresh(refreshToken, { client, ip: extractIp(request) }));
});
