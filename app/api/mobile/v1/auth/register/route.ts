import { mobileRoute } from "@/server/http/handler";
import { limitByIp } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readJson } from "@/server/http/validate";
import { RegisterRequestSchema } from "@/server/schemas/auth";
import { register } from "@/server/services/mobile-auth";

export const POST = mobileRoute(async ({ request }) => {
  await limitByIp(request, "signup", 5, 15 * 60_000);
  const body = await readJson(request, RegisterRequestSchema);
  return ok(await register(body), { status: 201 });
});
