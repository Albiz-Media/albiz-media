import type { NotificationType } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// Sends a push to every device of one user (browsers, the Capacitor app and the
// Flutter app). Request handlers use `pushLater` (lib/push-later.ts); workers call
// `sendPushToUser` and await it.

/** What the push is about. The app uses it, with `entityId`, to open the right screen. */
export type PushKind = NotificationType | "WORKFLOW" | "CAMPAIGN";

export type PushPayload = {
  title: string;
  body: string;
  kind: PushKind;
  /** Post, story, short or user id; for a chat message, the sender's user id. */
  entityId?: number | string;
  /** Where the website opens. */
  url?: string;
  icon?: string;
  image?: string;
};

export type PushResult = {
  tokens: number;
  sent: number;
  /** Tokens Firebase said are dead; they were deleted. */
  removed: number;
  failed: number;
  /** Failed for a temporary reason (Firebase busy). A job may try again. */
  retryable: number;
  skipped?: "not-configured" | "no-tokens";
  /** An unexpected error (database, Firebase start-up). Never thrown: callers must not break. */
  error?: string;
};

/** The Android channel ids. The Flutter app creates channels with exactly these ids. */
export const ANDROID_CHANNELS = { messages: "messages", general: "general" } as const;

/** Most users have a few devices; this protects the 500-per-call limit. */
const MAX_TOKENS_PER_USER = 100;
const RETRY_DELAY_MS = 1000;

/**
 * Firebase reports a browser whose push subscription was made with another key as a vague
 * `messaging/unknown-error` whose text says "third party webpush service". It can never
 * work again (the browser must subscribe again, which it does on its next visit), so it
 * is treated like a dead token and must not be retried.
 */
const STALE_WEB_SUBSCRIPTION = "albiz/stale-web-subscription";

const DEAD_TOKEN_CODES = new Set([
  "messaging/invalid-registration-token",
  "messaging/registration-token-not-registered",
  STALE_WEB_SUBSCRIPTION,
]);

/** Firebase or the network had a problem that may pass. */
const TRANSIENT_CODES = new Set([
  "messaging/internal-error",
  "messaging/server-unavailable",
  "messaging/unknown-error",
  "messaging/message-rate-exceeded",
  "messaging/device-message-rate-exceeded",
  "app/network-error",
  "app/network-timeout",
]);

// ─── Which environment sent it ───────────────────────────────────────────────

export const PUSH_ENVS = ["dev", "staging", "prod"] as const;
export type PushEnv = (typeof PUSH_ENVS)[number];

/**
 * Stamped on every push (`env`). A phone or browser built for another environment
 * drops it. Set `PUSH_ENV` on each deployment; without it, a production build is
 * "prod" and everything else (local development) is "dev".
 */
export function pushEnv(): PushEnv {
  const value = process.env.PUSH_ENV;
  if ((PUSH_ENVS as readonly string[]).includes(value ?? "")) return value as PushEnv;
  return process.env.NODE_ENV === "production" ? "prod" : "dev";
}

// ─── Firebase ────────────────────────────────────────────────────────────────

let projectId: string | null = null;

async function getAdminMessaging() {
  const { initializeApp, getApps, cert } = await import("firebase-admin/app");
  const { getMessaging } = await import("firebase-admin/messaging");

  if (getApps().length === 0) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) return null;
    try {
      const account = JSON.parse(raw);
      initializeApp({ credential: cert(account) });
      projectId = typeof account.project_id === "string" ? account.project_id : null;
    } catch (error) {
      console.error("[push] FIREBASE_SERVICE_ACCOUNT is not a valid service account:", (error as Error).message);
      return null;
    }
  }
  return getMessaging();
}

// ─── The message ─────────────────────────────────────────────────────────────

const toAbsolute = (path: string | undefined, appUrl: string) => {
  if (!path) return undefined;
  if (path.startsWith("http")) return path;
  return `${appUrl}${path.startsWith("/") ? "" : "/"}${path}`;
};

/**
 * One message for every platform. Firebase uses the block that fits the device:
 * `apns` for iPhone (sound, badge), `android` (channel, priority), `webpush`.
 * The `type: "DATA_ONLY"` and `url` fields stay because the website reads them.
 */
export function buildMessage(payload: PushPayload, badge: number, recipientId: number) {
  const appUrl = process.env.APP_URL || process.env.NEXTAUTH_URL || "http://localhost:3000";
  const title = payload.title || "Notification";
  const body = payload.body || "";
  const link = toAbsolute(payload.url || "/", appUrl) as string;
  const icon = toAbsolute(payload.icon || "/favicon.ico", appUrl) as string;
  const image = toAbsolute(payload.image, appUrl);
  const entityId = payload.entityId === undefined ? "" : String(payload.entityId);
  const isMessage = payload.kind === "MESSAGE";

  return {
    notification: { title, body, imageUrl: image },
    data: {
      title,
      body,
      url: link,
      icon,
      image: image ?? "",
      type: "DATA_ONLY",
      kind: payload.kind,
      entityId,
      // Lets a device check the push is for this build and for the signed-in person.
      env: pushEnv(),
      userId: String(recipientId),
    },
    android: {
      priority: isMessage ? ("high" as const) : ("normal" as const),
      notification: {
        channelId: isMessage ? ANDROID_CHANNELS.messages : ANDROID_CHANNELS.general,
        ...(image ? { imageUrl: image } : {}),
      },
    },
    apns: {
      headers: { "apns-priority": isMessage ? "10" : "5" },
      payload: {
        aps: {
          sound: "default",
          badge,
          // Chats from one person stack together on the lock screen.
          "thread-id": isMessage && entityId ? `message-${entityId}` : payload.kind.toLowerCase(),
        },
      },
      ...(image ? { fcmOptions: { imageUrl: image } } : {}),
    },
    webpush: {
      fcmOptions: { link },
      notification: { icon },
    },
  };
}

// ─── Sending ─────────────────────────────────────────────────────────────────

type Tokens = { id: number; token: string; platform: string }[];

export async function sendPushToUser(
  userId: number,
  payload: PushPayload,
  options: { retryDelayMs?: number } = {},
): Promise<PushResult> {
  const result: PushResult = { tokens: 0, sent: 0, removed: 0, failed: 0, retryable: 0 };

  if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
    console.warn("[push] Skipped: FIREBASE_SERVICE_ACCOUNT is not set.");
    return { ...result, skipped: "not-configured" };
  }

  try {
    const tokens: Tokens = await prisma.pushToken.findMany({
      where: { userId },
      select: { id: true, token: true, platform: true },
      orderBy: { lastSeenAt: "desc" },
      take: MAX_TOKENS_PER_USER,
    });
    result.tokens = tokens.length;
    if (tokens.length === 0) return { ...result, skipped: "no-tokens" };

    const messaging = await getAdminMessaging();
    if (!messaging) return { ...result, skipped: "not-configured" };

    // The badge is the unread count the bell shows. Only iPhones use it.
    const badge = tokens.some((t) => t.platform === "ios")
      ? await prisma.notification.count({ where: { recipientId: userId, unread: true } })
      : 0;
    const message = buildMessage(payload, badge, userId);

    const send = (list: Tokens) => messaging.sendEachForMulticast({ tokens: list.map((t) => t.token), ...message });
    const codeOf = (r: { success: boolean; error?: { code?: string; message?: string } }) => {
      if (r.success) return null;
      const code = r.error?.code ?? "unknown";
      return code === "messaging/unknown-error" && /THIRD_PARTY_PERMISSION_DENIED|third party webpush/i.test(r.error?.message ?? "")
        ? STALE_WEB_SUBSCRIPTION
        : code;
    };

    // First try, to everyone.
    let outcomes = (await send(tokens)).responses.map(codeOf);
    // One more try, only for devices that failed for a temporary reason.
    const again = tokens.filter((_, i) => outcomes[i] && TRANSIENT_CODES.has(outcomes[i] as string));
    const retried = new Map<number, string | null>();
    if (again.length > 0) {
      await new Promise((resolve) => setTimeout(resolve, options.retryDelayMs ?? RETRY_DELAY_MS));
      const second = (await send(again)).responses.map(codeOf);
      again.forEach((t, i) => retried.set(t.id, second[i]));
    }
    outcomes = tokens.map((t, i) => (retried.has(t.id) ? retried.get(t.id) ?? null : outcomes[i]));

    const dead: number[] = [];
    const failures = new Map<string, number>();
    outcomes.forEach((code, i) => {
      if (!code) {
        result.sent++;
        return;
      }
      result.failed++;
      if (DEAD_TOKEN_CODES.has(code)) dead.push(tokens[i].id);
      else if (TRANSIENT_CODES.has(code)) result.retryable++;
      failures.set(code, (failures.get(code) ?? 0) + 1);
    });

    if (dead.length > 0) {
      await prisma.pushToken.deleteMany({ where: { id: { in: dead } } });
      result.removed = dead.length;
    }

    // One line per send; never the token or the message text.
    console.log(`[push] user=${userId} kind=${payload.kind} tokens=${result.tokens} sent=${result.sent} removed=${result.removed} failed=${result.failed}`);
    for (const [code, count] of failures) {
      if (code === STALE_WEB_SUBSCRIPTION) {
        console.warn(`[push] ${count} browser(s) removed: their push subscription was made with another web push key (VAPID) or Firebase project. They subscribe again on their next visit.`);
        continue;
      }
      if (DEAD_TOKEN_CODES.has(code)) continue; // expected; the token is gone
      console.error(`[push] ${count} device(s) failed: ${code}${hint(code)}`);
    }
    return result;
  } catch (error) {
    console.error("[push] send error:", error);
    return { ...result, error: (error as Error).message };
  }
}

function hint(code: string): string {
  if (code === "messaging/mismatched-credential") {
    return ` (the token comes from another Firebase project than this server's${projectId ? `: ${projectId}` : ""}; the app and the server must use the same one)`;
  }
  if (code === "messaging/third-party-auth-error") return " (the iPhone key (APNs) is missing or wrong in Firebase)";
  if (code === "messaging/invalid-argument") return " (the message was refused; check its fields)";
  return "";
}
