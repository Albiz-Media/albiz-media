import { sendEmail } from "@/app/lib/email";
import { twoFactorCodeTemplate } from "@/app/lib/email-templates";
import { rateLimit } from "@/lib/rate-limit";
import { checkCode, issueCode, type CodePurpose } from "./codes";

// The one two-factor check, used by web and mobile sign-in.

type Recipient = { id: number; name: string; email: string };

const SEND_LIMIT = 3;
const SEND_WINDOW_MS = 10 * 60_000;

async function emailCode(user: Recipient, purpose: CodePurpose): Promise<void> {
  const code = await issueCode(user.id, purpose);
  const { subject, html } = twoFactorCodeTemplate({ name: user.name, code });
  await sendEmail({ to: user.email, subject, html, templateKey: "2fa-code" });
}

/** Emails a sign-in code, at most 3 times in 10 minutes per user. */
export async function sendSignInCode(
  user: Recipient,
): Promise<{ sent: true } | { sent: false; resetAt: number }> {
  const limit = await rateLimit(`2fa-send:${user.id}`, SEND_LIMIT, SEND_WINDOW_MS);
  if (!limit.allowed) return { sent: false, resetAt: limit.resetAt };
  await emailCode(user, "TWO_FACTOR_SIGN_IN");
  return { sent: true };
}

export function checkSignInCode(userId: number, code: unknown, options: { consume: boolean }) {
  return checkCode(userId, "TWO_FACTOR_SIGN_IN", code, options);
}

/** Emails the code that switches two-factor on. The caller limits how often. */
export function sendEnableCode(user: Recipient) {
  return emailCode(user, "TWO_FACTOR_ENABLE");
}

export function checkEnableCode(userId: number, code: unknown) {
  return checkCode(userId, "TWO_FACTOR_ENABLE", code, { consume: true });
}
