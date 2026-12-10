import { hashResetToken } from "@/lib/reset-token";
import { validateNewPassword } from "@/lib/password-breach";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword, generateToken } from "@/app/lib/auth-crypto";
import { sendEmail } from "@/app/lib/email";
import { verifyEmailTemplate } from "@/app/lib/email-templates";
import { logActivity } from "@/lib/activity-logger";
import { notifyAdmin } from "@/lib/admin-notifier";
import { rateLimit } from "@/lib/rate-limit";
import { extractIp } from "@/lib/audit";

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

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      if (existing.banned) {
        return NextResponse.json({ error: "Your account email is banned, try another email" }, { status: 403 });
      }
      return NextResponse.json({ error: "An account with that email already exists" }, { status: 409 });
    }

    const handle = email
      .split("@")[0]
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "")
      .slice(0, 20);

    // Ensure unique handle
    let finalHandle = handle || "user";
    const taken = await prisma.user.findUnique({ where: { handle: finalHandle } });
    if (taken) finalHandle = `${finalHandle}${Date.now() % 10000}`;

    const passwordProblem = await validateNewPassword(password);
    if (passwordProblem) {
      return NextResponse.json({ error: passwordProblem }, { status: 400 });
    }

    const hashed = await hashPassword(password);
    const token = generateToken();
    const expiry = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h

    const created = await prisma.user.create({
      data: {
        name: name.trim(),
        email,
        handle: finalHandle,
        password: hashed,
        title: "",
        avatar: "",
        verificationToken: hashResetToken(token), // only the email holds the code
        verificationTokenExpiry: expiry,
      },
      select: { id: true },
    });
    const newId = created.id;

    // Log signup activity
    logActivity({ eventType: "SIGNUP", userId: newId, userName: name.trim(), handle: finalHandle });

    // Notify admin
    notifyAdmin({
      type: "NEW_USER",
      title: "New user registered",
      message: `${name.trim()} (@${finalHandle}) joined Albiz Media`,
      metadata: { userId: newId, email, handle: finalHandle },
    });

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
