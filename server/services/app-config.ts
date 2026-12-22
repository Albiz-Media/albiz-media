import { prisma } from "@/lib/prisma";
import type { ClientInfo } from "@/server/http/client-info";
import { ApiError } from "@/server/http/errors";
import {
  PlatformReleaseSchema,
  WHATS_NEW_ICONS,
  type AppConfig,
  type PlatformRelease,
  type WhatsNewItem,
} from "@/server/schemas/app-config";

// Release rules live in the AdminSetting row "mobile_app_config", so they can
// change without a deploy. Example value (every field is optional):
//   { "ios": { "minSupportedBuild": 3, "latestBuild": 5, "storeUrl": "https://...",
//              "latestVersion": "1.4",
//              "whatsNew": [{ "title": "Faster feed", "detail": "Stories load as you scroll", "icon": "speed" }] } }
// Each field is read on its own, so one bad field (say a 4th "What's new" line) never drops the
// others. A missing or broken value, or a database problem, never blocks the app.

const SETTING_KEY = "mobile_app_config";
const CACHE_MS = 60_000;

export const DEFAULT_APP_CONFIG: AppConfig = {
  ios: { minSupportedBuild: 0, latestBuild: 0, storeUrl: null, latestVersion: null, whatsNew: [] },
  android: {
    minSupportedBuild: 0,
    latestBuild: 0,
    storeUrl: "https://play.google.com/store/apps/details?id=com.albizmedia.app",
    latestVersion: null,
    whatsNew: [],
  },
};

let cache: { at: number; value: AppConfig } | null = null;

const FIELDS = PlatformReleaseSchema.shape;
const ICONS = new Set<string>(WHATS_NEW_ICONS);

/** Keeps the readable lines (first 3), trimmed; an unknown icon becomes the sparkle. */
function whatsNewFrom(stored: unknown): WhatsNewItem[] {
  if (!Array.isArray(stored)) return [];
  const lines: WhatsNewItem[] = [];
  for (const raw of stored) {
    if (lines.length === 3) break;
    if (!raw || typeof raw !== "object") continue;
    const item = raw as { title?: unknown; detail?: unknown; icon?: unknown };
    const title = typeof item.title === "string" ? item.title.trim() : "";
    if (!title || title.length > 40) continue;
    const detail = typeof item.detail === "string" && item.detail.trim() ? item.detail.trim().slice(0, 60) : null;
    const icon = typeof item.icon === "string" && ICONS.has(item.icon) ? (item.icon as WhatsNewItem["icon"]) : "sparkle";
    lines.push({ title, detail, icon });
  }
  return lines;
}

function platformRelease(stored: unknown, fallback: PlatformRelease): PlatformRelease {
  const value = stored && typeof stored === "object" ? (stored as Record<string, unknown>) : {};
  function field<K extends "minSupportedBuild" | "latestBuild" | "storeUrl" | "latestVersion">(key: K): PlatformRelease[K] {
    if (!(key in value)) return fallback[key];
    const result = FIELDS[key].safeParse(value[key]);
    return result.success ? (result.data as PlatformRelease[K]) : fallback[key];
  }
  return {
    minSupportedBuild: field("minSupportedBuild"),
    latestBuild: field("latestBuild"),
    storeUrl: field("storeUrl"),
    latestVersion: field("latestVersion"),
    whatsNew: "whatsNew" in value ? whatsNewFrom(value.whatsNew) : fallback.whatsNew,
  };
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
