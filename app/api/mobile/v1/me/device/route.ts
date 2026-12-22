import { requireMobileUser } from "@/server/auth/require-mobile-user";
import { mobileRoute } from "@/server/http/handler";
import { limit } from "@/server/http/limit";
import { ok } from "@/server/http/respond";
import { readJson } from "@/server/http/validate";
import { RegisterDeviceRequestSchema, RemoveDeviceRequestSchema } from "@/server/schemas/device";
import { registerDevice, removeDevice } from "@/server/services/push-devices";

// The app calls this each time it opens and whenever Firebase gives it a new token.
export const PUT = mobileRoute(async ({ request }) => {
  const { userId, sessionId } = await requireMobileUser(request);
  await limit(`device:${userId}`, 60, 60 * 60_000);
  const body = await readJson(request, RegisterDeviceRequestSchema);
  await registerDevice({ userId, sessionId, ...body });
  return ok({ done: true });
});

// The app calls this when the person signs out.
export const DELETE = mobileRoute(async ({ request }) => {
  const { userId, sessionId } = await requireMobileUser(request);
  const body = await readJson(request, RemoveDeviceRequestSchema);
  await removeDevice({ userId, sessionId, ...body });
  return ok({ done: true });
});
