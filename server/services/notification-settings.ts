import { prisma } from "@/lib/prisma";
import {
  EMAIL_KEYS,
  PUSH_KEYS,
  type NotificationSettings,
  type NotificationSettingsUpdate,
} from "@/server/schemas/device";

// The push and email switches of one user. Stored as JSON on the user, read by
// every route that decides whether to notify, so web and phone share one set.

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  push: { posts: true, stories: true, comments: true, likes: true, follows: true, mentions: true, messages: true, circlePosts: true },
  email: {
    posts: false, stories: false, comments: false, likes: false, follows: true, mentions: false,
    circleUpdates: true, circleApproved: true, circleDeclined: true, marketing: true,
  },
};

const isFlag = (value: unknown): value is boolean => typeof value === "boolean";

/** Stored values over the defaults. Unknown keys and non-boolean values are ignored. */
export function mergeSettings(stored: unknown): NotificationSettings {
  const source = (stored && typeof stored === "object" ? stored : {}) as Record<string, Record<string, unknown> | undefined>;
  const pick = <K extends string>(keys: readonly K[], defaults: Record<K, boolean>, from: Record<string, unknown> | undefined) =>
    Object.fromEntries(keys.map((key) => [key, isFlag(from?.[key]) ? from[key] : defaults[key]])) as Record<K, boolean>;
  return {
    push: pick(PUSH_KEYS, DEFAULT_NOTIFICATION_SETTINGS.push, source.push),
    email: pick(EMAIL_KEYS, DEFAULT_NOTIFICATION_SETTINGS.email, source.email),
  };
}

export async function getNotificationSettings(userId: number): Promise<NotificationSettings> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { notificationPrefs: true } });
  return mergeSettings(user?.notificationPrefs);
}

/**
 * Changes only the switches that were sent. The same JSON also holds other settings (language,
 * time zone, currency from the web's Language & region tab), so every other key is kept. One
 * statement, so two saves at the same moment both land. A stored value that is not an object
 * counts as empty (jsonb `||` would turn it into an array).
 */
export async function updateNotificationSettings(
  userId: number,
  update: NotificationSettingsUpdate,
): Promise<NotificationSettings> {
  const push = JSON.stringify(update.push ?? {});
  const email = JSON.stringify(update.email ?? {});
  const rows = await prisma.$queryRaw<{ notificationPrefs: unknown }[]>`
    UPDATE "User"
    SET "notificationPrefs" =
      (CASE WHEN jsonb_typeof("notificationPrefs") = 'object' THEN "notificationPrefs" ELSE '{}'::jsonb END)
      || jsonb_build_object(
        'push',
        (CASE WHEN jsonb_typeof("notificationPrefs" -> 'push') = 'object' THEN "notificationPrefs" -> 'push' ELSE '{}'::jsonb END)
          || ${push}::jsonb,
        'email',
        (CASE WHEN jsonb_typeof("notificationPrefs" -> 'email') = 'object' THEN "notificationPrefs" -> 'email' ELSE '{}'::jsonb END)
          || ${email}::jsonb
      )
    WHERE id = ${userId}
    RETURNING "notificationPrefs"
  `;
  if (rows.length === 0) throw new Error(`User ${userId} not found`);
  return mergeSettings(rows[0].notificationPrefs);
}
