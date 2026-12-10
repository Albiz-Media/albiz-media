import { extractIp } from "@/lib/extract-ip";
import { rateLimit } from "@/lib/rate-limit";
import { ApiError } from "./errors";

export function tooManyRequests(resetAt: number): ApiError {
  const seconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
  return new ApiError("RATE_LIMITED", "Too many attempts. Please try again later.", {
    headers: { "Retry-After": String(seconds) },
  });
}

/** Throws once `key` is used more than `max` times in the window. */
export async function limit(key: string, max: number, windowMs: number): Promise<void> {
  const result = await rateLimit(key, max, windowMs);
  if (!result.allowed) throw tooManyRequests(result.resetAt);
}

/** Same keys as the web routes where both exist, so the two share one allowance. */
export function limitByIp(request: Request, name: string, max: number, windowMs: number): Promise<void> {
  return limit(`${name}:ip:${extractIp(request) ?? "unknown"}`, max, windowMs);
}
