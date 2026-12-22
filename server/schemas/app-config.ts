import { z } from "./zod";

/** Icons the app knows for a "What's new" line; anything else shows a sparkle. */
export const WHATS_NEW_ICONS = ["sparkle", "speed", "heart", "shield", "chat", "bell", "search", "photo"] as const;

export const WhatsNewItemSchema = z
  .object({
    title: z.string().min(1).max(40).openapi({ description: 'Short bold line, e.g. "Faster feed".' }),
    detail: z.string().max(60).nullable().openapi({ description: 'One quiet line under it, e.g. "Stories load as you scroll".' }),
    icon: z.enum(WHATS_NEW_ICONS).openapi({ description: "Icon shown next to the line." }),
  })
  .openapi("WhatsNewItem");

export const PlatformReleaseSchema = z
  .object({
    minSupportedBuild: z.number().int().min(0).openapi({ description: "Older builds must update." }),
    latestBuild: z.number().int().min(0).openapi({ description: "Older builds may update." }),
    storeUrl: z.url().nullable(),
    latestVersion: z
      .string()
      .max(20)
      .nullable()
      .openapi({ description: 'Version name of the latest build, e.g. "1.4", shown as "New in version 1.4".' }),
    whatsNew: z.array(WhatsNewItemSchema).max(3).openapi({ description: "Up to 3 lines shown on the update screens; empty hides the list." }),
  })
  .openapi("PlatformRelease");

export const AppConfigSchema = z
  .object({ ios: PlatformReleaseSchema, android: PlatformReleaseSchema })
  .openapi("AppConfig");

export type AppConfig = z.infer<typeof AppConfigSchema>;
export type PlatformRelease = z.infer<typeof PlatformReleaseSchema>;
export type WhatsNewItem = z.infer<typeof WhatsNewItemSchema>;
