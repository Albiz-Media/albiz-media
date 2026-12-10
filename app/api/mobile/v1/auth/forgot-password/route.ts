import { mobileRoute } from "@/server/http/handler";
import { limitByIp } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readJson } from "@/server/http/validate";
import { EmailRequestSchema } from "@/server/schemas/auth";
import { requestPasswordReset } from "@/server/services/accounts";

export const POST = mobileRoute(async ({ request }) => {
  await limitByIp(request, "forgot-password", 5, 15 * 60_000);
  const { email } = await readJson(request, EmailRequestSchema);
  await requestPasswordReset(email); // the link opens the web reset page
  return ok({ sent: true });
});
