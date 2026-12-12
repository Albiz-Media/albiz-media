import { sendPushToUser } from "@/lib/fcm-send";
import type { JobPayloads } from "@/lib/job-queue";

export async function processPushJob(
  payload: JobPayloads["send-push"]
): Promise<void> {
  const result = await sendPushToUser(payload.userId, {
    kind: payload.kind ?? "CAMPAIGN",
    entityId: payload.entityId,
    title: payload.title,
    body:  payload.body,
    url:   payload.url,
    icon:  payload.icon,
    image: payload.image,
  });

  // Throwing makes the queue try again. Only when no device got the push at all:
  // a retry would send a second copy to the devices that already have it.
  if (result.error || (result.sent === 0 && result.retryable > 0)) {
    throw new Error(result.error ?? `Push to user ${payload.userId} failed for a temporary reason`);
  }
}
