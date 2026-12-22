import { NextRequest, NextResponse } from "next/server";
import { logActivity } from "@/lib/activity-logger";
import { checkLoginAbuse } from "@/lib/abuse-detection";
import { extractIp } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { blobStorageService } from "@/lib/blob-storage";
import { noteDeletionCancelled } from "@/app/lib/web-notice";
import { checkSignInCode, sendSignInCode } from "@/server/auth/two-factor";
import { checkPassword, reactivate, realEmail } from "@/server/services/accounts";

export async function POST(request: NextRequest) {
  const ip = extractIp(request) ?? "unknown";

  // Hard rate limit: 10 attempts per IP per 15 minutes
  const ipLimit = await rateLimit(`login:ip:${ip}`, 10, 15 * 60_000);
  if (!ipLimit.allowed) {
    return NextResponse.json({ error: "Too many login attempts. Try again later." }, {
      status: 429,
      headers: { 'Retry-After': String(Math.ceil((ipLimit.resetAt - Date.now()) / 1000)) },
    });
  }

  const { email, password, name, twoFactorCode } = await request.json();

  if (!email?.trim() || !password?.trim()) {
    return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
  }
  if (password.length < 6) {
    return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
  }

  const normalizedEmail = email.trim().toLowerCase();

  // Abuse detection: blocks credential stuffing campaigns per IP + email combo
  const abuse = await checkLoginAbuse(ip, normalizedEmail);
  if (abuse.blocked) {
    return NextResponse.json({ error: abuse.reason }, {
      status: 429,
      headers: { 'Retry-After': String(Math.ceil((abuse.retryAfterMs ?? 15 * 60_000) / 1000)) },
    });
  }
  const result = await checkPassword(normalizedEmail, password);

  if (result.status !== "not_found") {
    if (result.status === "wrong_password") {
      return NextResponse.json({ error: "Invalid password" }, { status: 401 });
    }

    if (result.status === "banned") {
      return NextResponse.json({ error: "Your account email is banned, try another email" }, { status: 403 });
    }

    let user = result.user;

    // Check if email is verified
    if (!user.emailVerified) {
      return NextResponse.json({ 
        error: "Your account is not verified. Please check your email and verify your account to sign in.",
        requiresVerification: true,
        email: realEmail(user)
      }, { status: 403 });
    }

    // Two-factor authentication gate
    if (user.twoFactorEnabled) {
      if (!twoFactorCode) {
        const sending = await sendSignInCode({ ...user, email: realEmail(user) });
        if (!sending.sent) {
          return NextResponse.json({ error: "Too many code requests. Try again later." }, {
            status: 429,
            headers: { 'Retry-After': String(Math.ceil((sending.resetAt - Date.now()) / 1000)) },
          });
        }
        return NextResponse.json({ requires2FA: true, email: realEmail(user) });
      }

      const verifyLimit = await rateLimit(`2fa-verify:${user.id}`, 5, 15 * 60_000);
      if (!verifyLimit.allowed) {
        return NextResponse.json(verifyLimit.error, {
          status: 429,
          headers: { 'Retry-After': String(Math.ceil((verifyLimit.resetAt - Date.now()) / 1000)) },
        });
      }

      // Checked but not used up: auth.ts uses it up when the client signs in next.
      if (!(await checkSignInCode(user.id, twoFactorCode, { consume: false }))) {
        return NextResponse.json({ error: "Invalid or expired code" }, { status: 401 });
      }
    }

    // Every step passed: signing in ends a deactivation
    const returning = await reactivate(user);
    if (returning.deletionCancelled) await noteDeletionCancelled();
    user = returning;

    // Log sign-in
    logActivity({ eventType: "SIGNIN", userId: user.id, userName: user.name, handle: user.handle, avatar: user.avatar || undefined });

    return NextResponse.json({
      id: user.id,
      name: user.name,
      email: user.email,
      handle: user.handle,
      role: user.role,
      avatar: blobStorageService.resolveMediaUrl(user.avatar),
      title: user.title,
      verified: user.verified,
      isPremium: user.isPremium,
      canPost: user.canPost,
      created: false,
    });
  }

  // User doesn't exist - return error
  return NextResponse.json({ error: "No account found with this email. Please sign up first." }, { status: 404 });
}
