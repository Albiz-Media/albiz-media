import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { extractIp } from "@/lib/audit";
import { requestPasswordReset } from "@/server/services/accounts";

export async function POST(request: NextRequest) {
  const ip = extractIp(request) ?? "unknown";
  const ipLimit = await rateLimit(`forgot-password:ip:${ip}`, 5, 15 * 60_000);
  if (!ipLimit.allowed) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, {
      status: 429,
      headers: { "Retry-After": String(Math.ceil((ipLimit.resetAt - Date.now()) / 1000)) },
    });
  }

  const { email } = await request.json();

  if (typeof email !== "string" || !email.trim()) {
    return NextResponse.json({ error: "Email is required" }, { status: 400 });
  }

  // Always return success to avoid user enumeration
  await requestPasswordReset(email);

  return NextResponse.json({ success: true });
}
