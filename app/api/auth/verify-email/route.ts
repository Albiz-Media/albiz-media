import { hashResetToken, HASH_PREFIX } from "@/lib/reset-token";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/app/lib/email";
import { welcomeTemplate } from "@/app/lib/email-templates";
import { createAutoLoginToken } from "@/app/lib/auth-crypto";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");

  if (!token) {
    return NextResponse.json({ error: "Token is required" }, { status: 400 });
  }

  // Codes are stored hashed. Links sent before that still match as they are, but a
  // stored hash is never accepted as a code.
  const accepted = token.startsWith(HASH_PREFIX) ? [] : [hashResetToken(token), token];
  const user = await prisma.user.findFirst({ where: { verificationToken: { in: accepted } } });

  if (!user) {
    return NextResponse.json({ error: "Invalid or expired verification link" }, { status: 400 });
  }

  // If already verified, return success (idempotent — handles email client prefetch & duplicate clicks)
  // No auto-login token for repeat clicks — user should sign in normally
  if (user.emailVerified) {
    return NextResponse.json({ success: true, name: user.name, alreadyVerified: true });
  }

  if (user.verificationTokenExpiry && user.verificationTokenExpiry < new Date()) {
    return NextResponse.json({ error: "Verification link has expired" }, { status: 400 });
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerified: new Date(),
      // Keep verificationToken so the same link remains valid until expiry.
      // Email clients (Gmail, Outlook safety scanners) often prefetch links;
      // nulling the token here would cause "Link expired" on the user's actual click.
    },
  });

  // Send welcome email (non-blocking)
  const { subject, html } = welcomeTemplate({ name: user.name });
  sendEmail({ to: user.email, subject, html, templateKey: "welcome" }).catch(() => {});

  // Generate a short-lived auto-login token so the user is signed in immediately
  const autoLoginToken = createAutoLoginToken(user.id);

  return NextResponse.json({ success: true, name: user.name, autoLoginToken });
}
