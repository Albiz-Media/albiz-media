import { hashResetToken } from "@/lib/reset-token";
import { NextRequest, NextResponse } from "next/server";
import { generateToken } from "@/app/lib/auth-crypto";
import { sendEmail } from "@/app/lib/email";
import { verifyEmailTemplate } from "@/app/lib/email-templates";
import { rateLimit } from "@/lib/rate-limit";
import { extractIp } from "@/lib/audit";
import { createAccount } from "@/server/services/accounts";

export async function POST(request: NextRequest) {
  const ip = extractIp(request) ?? "unknown";
  const ipLimit = await rateLimit(`signup:ip:${ip}`, 5, 15 * 60_000);
  if (!ipLimit.allowed) {
    return NextResponse.json({ error: "Too many signup attempts. Try again later." }, {
      status: 429,
      headers: { "Retry-After": String(Math.ceil((ipLimit.resetAt - Date.now()) / 1000)) },
    });
  }

  try {
    const { name, email: rawEmail, password } = await request.json();
    const email = rawEmail?.trim().toLowerCase() ?? "";

    if (!name?.trim() || !email || !password?.trim()) {
      return NextResponse.json({ error: "All fields are required" }, { status: 400 });
    }

    const token = generateToken();
    const result = await createAccount({
      name,
      email,
      password,
      verification: {
        tokenHash: hashResetToken(token), // only the email holds the code
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24h
      },
    });
    if (result.status === "banned") {
      return NextResponse.json({ error: "Your account email is banned, try another email" }, { status: 403 });
    }
    if (result.status === "taken") {
      return NextResponse.json({ error: "An account with that email already exists" }, { status: 409 });
    }
    if (result.status === "weak_password") {
      return NextResponse.json({ error: result.message }, { status: 400 });
    }

    // Try to send email but don't block signup if it fails (sendEmail already
    // falls back to a retried queue job on failure — this catch only guards
    // against the EmailLog write itself failing).
    try {
      const { subject, html } = verifyEmailTemplate({ name: name.trim(), token });
      await sendEmail({ to: email, subject, html, templateKey: "verify-email" });
    } catch (emailError: any) {
      console.error("[SIGNUP] Email service failed:", emailError.message || emailError);
      // We return success anyway because the user account was created in the database.
      // This prevents the "Connection error" on frontend when SMTP credentials are invalid.
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("[SIGNUP ERROR]:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
