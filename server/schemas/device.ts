import { z } from "./zod";

// Push registration and the push/email switches, for the phone app.

const installationId = z
  .string()
  .regex(/^[A-Za-z0-9._-]{8,64}$/, "Not a valid installation id")
  .openapi({ description: "The same id the app sends at sign-in." });

export const RegisterDeviceRequestSchema = z
  .object({
    token: z.string().min(20).max(1024).openapi({ description: "The Firebase (FCM) token of this install." }),
    platform: z.enum(["ios", "android"]),
    installationId,
    appVersion: z.string().trim().max(32).optional().openapi({ example: "1.0.0" }),
  })
  .openapi("RegisterDeviceRequest");

/** The website and the Capacitor app register through /api/user/device with this. */
export const WebDeviceRequestSchema = RegisterDeviceRequestSchema.extend({
  platform: z.enum(["web", "ios", "android"]).default("web"),
  installationId: installationId.optional(),
});

export const RemoveDeviceRequestSchema = z
  .object({
    token: z.string().min(20).max(1024).optional(),
    installationId: installationId.optional(),
  })
  .openapi("RemoveDeviceRequest", {
    description: "Send the token or the installation id. With neither, this sign-in's tokens are removed.",
  });

const flags = <K extends string>(keys: readonly K[]) =>
  z.object(Object.fromEntries(keys.map((key) => [key, z.boolean()])) as Record<K, z.ZodBoolean>);

export const PUSH_KEYS = ["posts", "stories", "comments", "likes", "follows", "mentions", "messages", "circlePosts"] as const;
export const EMAIL_KEYS = [
  "posts", "stories", "comments", "likes", "follows", "mentions",
  "circleUpdates", "circleApproved", "circleDeclined", "marketing",
] as const;

export const NotificationSettingsSchema = z
  .object({ push: flags(PUSH_KEYS), email: flags(EMAIL_KEYS) })
  .openapi("NotificationSettings");

/** Only the switches that are sent change. */
export const UpdateNotificationSettingsRequestSchema = z
  .object({
    push: flags(PUSH_KEYS).partial().strict().optional(),
    email: flags(EMAIL_KEYS).partial().strict().optional(),
  })
  .strict()
  .openapi("UpdateNotificationSettingsRequest");

export type NotificationSettings = z.infer<typeof NotificationSettingsSchema>;
export type NotificationSettingsUpdate = z.infer<typeof UpdateNotificationSettingsRequestSchema>;
