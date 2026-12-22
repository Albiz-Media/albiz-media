/**
 * Shared checks for API routes: who may call, and how often.
 * Each returns a ready response to send back, or null to carry on.
 */

import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/app/lib/auth";
import { extractIp } from "@/lib/extract-ip";
import { rateLimit } from "@/lib/rate-limit";

const ONE_MINUTE = 60_000;

/** A ready 429 when `key` has used up its calls this minute, otherwise null. */
export async function overLimit(key: string, perMinute: number): Promise<NextResponse | null> {
  const limit = await rateLimit(key, perMinute, ONE_MINUTE);
  if (limit.allowed) return null;
  return NextResponse.json(
    { error: "Too many requests. Please slow down." },
    { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000))) } },
  );
}

/** Signed-in users only (optionally one role), limited per user. */
export async function guardSignedIn(
  request: NextRequest,
  name: string,
  perMinute: number,
  role?: "ADMIN",
): Promise<NextResponse | null> {
  const user = await getAuthUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (role && user.role !== role) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return overLimit(`${name}:user:${user.id}`, perMinute);
}

/** For routes visitors must reach: limited per network address. */
export async function guardPublic(request: Request, name: string, perMinute: number): Promise<NextResponse | null> {
  const ip = extractIp(request);
  // With no address, one shared counter would throttle everyone together
  return ip ? overLimit(`${name}:ip:${ip}`, perMinute) : null;
}
