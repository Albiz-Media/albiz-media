import { z } from "./zod";

export const PlatformReleaseSchema = z
  .object({
    minSupportedBuild: z.number().int().min(0).openapi({ description: "Older builds must update." }),
    latestBuild: z.number().int().min(0).openapi({ description: "Older builds may update." }),
    storeUrl: z.url().nullable(),
  })
  .openapi("PlatformRelease");

export const AppConfigSchema = z
  .object({ ios: PlatformReleaseSchema, android: PlatformReleaseSchema })
  .openapi("AppConfig");

export type AppConfig = z.infer<typeof AppConfigSchema>;
