/**
 * fetch() that gives up: an outside service that stops answering must not hold
 * a request or a background job open. The limit covers reading the body too.
 */

export const QUICK_TIMEOUT_MS = 5_000; // suggestions, search, pictures
export const DEFAULT_TIMEOUT_MS = 10_000; // sign-in, account connection, messaging
export const DOWNLOAD_TIMEOUT_MS = 60_000; // attachment downloads

export function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
}

export function isTimeout(error: unknown): boolean {
  return (error as { name?: unknown } | null)?.name === "TimeoutError";
}
