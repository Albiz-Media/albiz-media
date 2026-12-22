import { after } from "next/server";
import { sendPushToUser, type PushPayload } from "@/lib/fcm-send";

/**
 * Sends a push after the response is on its way, and never throws or waits.
 *
 * Request handlers use this instead of calling `sendPushToUser` without waiting:
 * on Vercel the work of a response that has ended can be cut off, while `after()`
 * keeps the function alive until it is done. Outside a request (a script, a
 * test) `after()` does not exist, so it runs straight away.
 *
 * This is the one place to change when pushes move to a worker process.
 */
export function pushLater(userId: number, payload: PushPayload): void {
  const run = async () => {
    try {
      await sendPushToUser(userId, payload);
    } catch (error) {
      console.error("[push] pushLater failed:", error);
    }
  };
  try {
    after(run);
  } catch {
    void run();
  }
}
