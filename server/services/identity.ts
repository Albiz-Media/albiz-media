import { comparePassword } from "@/app/lib/auth-crypto";
import { sendEmail } from "@/app/lib/email";
import { accountCodeTemplate } from "@/app/lib/email-templates";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { checkCode, issueCode } from "@/server/auth/codes";
import { realEmail } from "./accounts";

// "Is it really you?" before deactivating or deleting. Accounts with a password
// give the password; Google and Apple accounts have none, so we email a code.

export type Proof = { password?: string | null; code?: string | null };

/** At most 3 codes in 10 minutes per account. */
export async function sendAccountCode(userId: number): Promise<{ sent: true } | { sent: false; resetAt: number }> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, name: true, email: true, originalEmail: true },
  });
  const limit = await rateLimit(`account-code:${userId}`, 3, 10 * 60_000);
  if (!limit.allowed) return { sent: false, resetAt: limit.resetAt };
  const code = await issueCode(user.id, "ACCOUNT_ACTION");
  const { subject, html } = accountCodeTemplate({ name: user.name, code });
  await sendEmail({ to: realEmail(user), subject, html, templateKey: "account-code" });
  return { sent: true };
}

export function checkAccountCode(userId: number, code: string | null | undefined): Promise<boolean> {
  return code ? checkCode(userId, "ACCOUNT_ACTION", code, { consume: true }) : Promise.resolve(false);
}

export async function confirmIdentity(
  user: { id: number; password: string },
  proof: Proof,
): Promise<boolean> {
  if (!user.password) return checkAccountCode(user.id, proof.code);
  return !!proof.password && comparePassword(proof.password, user.password);
}
