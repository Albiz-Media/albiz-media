import { extractIp } from "@/lib/extract-ip";
import { mobileRoute } from "@/server/http/handler";
import { limitByIp } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readJson } from "@/server/http/validate";
import { TwoFactorRequestSchema } from "@/server/schemas/auth";
import { verifyTwoFactor } from "@/server/services/mobile-auth";

export const POST = mobileRoute(async ({ request, client }) => {
  await limitByIp(request, "verify-code", 20, 15 * 60_000);
  const { installationId, ...body } = await readJson(request, TwoFactorRequestSchema);
  return ok(await verifyTwoFactor(body, { installationId, client, ip: extractIp(request) }));
});
