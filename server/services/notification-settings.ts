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

export async function updateNotificationSettings(
  userId: number,
  update: NotificationSettingsUpdate,
): Promise<NotificationSettings> {
  const current = await getNotificationSettings(userId);
  const next: NotificationSettings = {
    push: { ...current.push, ...update.push },
    email: { ...current.email, ...update.email },
  };
  await prisma.user.update({ where: { id: userId }, data: { notificationPrefs: next } });
  return next;
}
