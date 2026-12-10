import { mobileRoute } from "@/server/http/handler";
import { ok } from "@/server/http/respond";
import { getAppConfig } from "@/server/services/app-config";

// Open to old builds on purpose: it is how they learn that they must update.
export const GET = mobileRoute(async () => ok(await getAppConfig()), { allowOldBuilds: true });
