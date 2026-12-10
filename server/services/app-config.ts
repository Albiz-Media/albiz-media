import { prisma } from "@/lib/prisma";
import type { ClientInfo } from "@/server/http/client-info";
import { ApiError } from "@/server/http/errors";
import { PlatformReleaseSchema, type AppConfig } from "@/server/schemas/app-config";

// Release rules live in the AdminSetting row "mobile_app_config", so they can
// change without a deploy. Example value (every field is optional):
//   { "ios": { "minSupportedBuild": 3, "latestBuild": 5, "storeUrl": "https://..." } }
// A missing or broken value, or a database problem, never blocks the app.

const SETTING_KEY = "mobile_app_config";
const CACHE_MS = 60_000;

export const DEFAULT_APP_CONFIG: AppConfig = {
  ios: { minSupportedBuild: 0, latestBuild: 0, storeUrl: null },
  android: {
    minSupportedBuild: 0,
    latestBuild: 0,
    storeUrl: "https://play.google.com/store/apps/details?id=com.albizmedia.app",
  },
};

let cache: { at: number; value: AppConfig } | null = null;

function platformRelease(stored: unknown, fallback: AppConfig["ios"]): AppConfig["ios"] {
  const result = PlatformReleaseSchema.partial().safeParse(stored ?? {});
  return result.success ? { ...fallback, ...result.data } : fallback;
}

export async function getAppConfig(): Promise<AppConfig> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  try {
    const row = await prisma.adminSetting.findUnique({ where: { key: SETTING_KEY } });
    const stored = (row?.value ?? {}) as { ios?: unknown; android?: unknown };
    const value: AppConfig = {
      ios: platformRelease(stored.ios, DEFAULT_APP_CONFIG.ios),
      android: platformRelease(stored.android, DEFAULT_APP_CONFIG.android),
    };
    cache = { at: Date.now(), value };
    return value;
  } catch (error) {
    console.error("[mobile-api] could not read the app config", error);
    return cache?.value ?? DEFAULT_APP_CONFIG;
  }
}

/** Refuses app builds older than the minimum, with HTTP 426. */
export async function assertSupportedBuild(client: ClientInfo | null): Promise<void> {
  if (!client?.platform || client.build === null) return;
  const config = await getAppConfig();
  if (client.build < config[client.platform].minSupportedBuild) {
    throw new ApiError("UPGRADE_REQUIRED", "Please update the app to continue.");
  }
}

/** Test helper: drop the in-process cache. */
export function _resetAppConfigCache(): void {
  cache = null;
}
