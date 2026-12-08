/**
 * Sending alerts to followers without holding up publishing, and without
 * starting every send at the same moment.
 */
import { after } from "next/server";

export const PUSH_BATCH_SIZE = 50;
export const EMAIL_BATCH_SIZE = 10;

/** Runs the work once the response has gone; the server stays alive for it. */
export function runAfterResponse(label: string, work: () => Promise<unknown>): void {
  const safely = async () => {
    try {
      await work();
    } catch (err) {
      console.error(`${label} follower alerts failed:`, err);
    }
  };
  try {
    after(safely);
  } catch {
    // Not inside a request (tests, scripts): start it now instead
    void safely();
  }
}

/** Sends to everyone, a group at a time. One failure does not stop the rest. */
export async function sendInBatches<T>(
  label: string,
  recipients: T[],
  batchSize: number,
  send: (recipient: T) => Promise<unknown>,
): Promise<void> {
  let failed = 0;
  for (let i = 0; i < recipients.length; i += batchSize) {
    const results = await Promise.allSettled(recipients.slice(i, i + batchSize).map(async (r) => send(r)));
    failed += results.filter((r) => r.status === "rejected").length;
  }
  if (failed) console.error(`${label}: ${failed} of ${recipients.length} sends failed`);
}
