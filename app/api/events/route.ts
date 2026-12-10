import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/app/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { isRecFlagEnabled } from "@/lib/rec-flags";
import { ingestEvents, MAX_BATCH } from "@/lib/events";

// Lets the client tracker learn (cheaply, no auth needed) whether batching is on.
export async function GET() {
  const enabled = await isRecFlagEnabled("batch_events").catch(() => false);
  return NextResponse.json({ enabled }, { headers: { "Cache-Control": "private, max-age=30" } });
}

// Batched behaviour events (Phase 4). Signed-in only. Behind flag `batch_events`;
// while the flag is off this endpoint reports 404 and old endpoints are unaffected.
export async function POST(req: NextRequest) {
  if (!(await isRecFlagEnabled("batch_events"))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const user = await getAuthUser(req).catch(() => null);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rl = await rateLimit(`events:${user.id}`, 30, 60_000);
  if (!rl.allowed) return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(Math.ceil((rl.resetAt - Date.now()) / 1000)) } });

  const body = await req.json().catch(() => null);
  const events = Array.isArray(body?.events) ? body.events : null;
  if (!events) return NextResponse.json({ error: "events array required" }, { status: 400 });
  if (events.length > MAX_BATCH) return NextResponse.json({ error: `At most ${MAX_BATCH} events per request` }, { status: 413 });

  const ua = req.headers.get("user-agent") || "";
  const device = /Mobile|Android|iPhone/i.test(ua) ? "Mobile" : /Tablet|iPad/i.test(ua) ? "Tablet" : "Desktop";
  try {
    const result = await ingestEvents(user.id, events, device);
    return NextResponse.json(result, { status: 202 });
  } catch (err) {
    console.error("[api/events]", err);
    return NextResponse.json({ error: "Failed to record events" }, { status: 500 });
  }
}
