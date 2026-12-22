import { extractIp } from "@/lib/extract-ip";
import { mobileRoute } from "@/server/http/handler";
import { limitByIp } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readJson } from "@/server/http/validate";
import { LoginRequestSchema } from "@/server/schemas/auth";
import { login } from "@/server/services/mobile-auth";

export const POST = mobileRoute(async ({ request, client }) => {
  await limitByIp(request, "login", 10, 15 * 60_000);
  const { installationId, ...body } = await readJson(request, LoginRequestSchema);
  return ok(await login(body, { installationId, client, ip: extractIp(request) }));
});
