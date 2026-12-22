/** Decode a base64url string (the form VAPID public keys come in) to bytes. */
export function b64urlToBytes(b64url: string): Uint8Array {
  const padding = "=".repeat((4 - (b64url.length % 4)) % 4);
  const raw = atob(b64url.replace(/-/g, "+").replace(/_/g, "/") + padding);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

/**
 * True when the browser's push subscription was made with `vapidKey`.
 *
 * A browser keeps one subscription per service worker, bound to the key it was made
 * with. Firebase reuses it even when the key changed (another Firebase project), and
 * Google's push service then refuses every message ("Permission denied by the third
 * party webpush service"). Comparing the keys keeps the subscription (and so the token)
 * across page loads, and replaces it only when the key really changed.
 *
 * A browser that hides `applicationServerKey` cannot prove a mismatch, so it counts as a
 * match; the caller retries once after unsubscribing if `getToken` then fails.
 */
export function subscriptionMatchesVapid(subscription: PushSubscription, vapidKey: string): boolean {
  const live = subscription.options?.applicationServerKey;
  if (!live) return true;
  const have = new Uint8Array(live);
  const wanted = b64urlToBytes(vapidKey);
  return have.length === wanted.length && have.every((byte, index) => byte === wanted[index]);
}

/** getToken fails with AbortError (code 20) or InvalidStateError when the key changed under a live subscription. */
export function isStaleSubscriptionError(error: unknown): boolean {
  const { name, code } = (error ?? {}) as { name?: unknown; code?: unknown };
  return name === "AbortError" || code === 20 || name === "InvalidStateError";
}
