import { generateToken, hashPassword } from "@/app/lib/auth-crypto";
import { sendEmail } from "@/app/lib/email";
import { adminResetPasswordTemplate } from "@/app/lib/email-templates";
import { writeAuditLog } from "@/lib/audit";
import { validateNewPassword } from "@/lib/password-breach";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { hashResetToken } from "@/lib/reset-token";
import { endAllSessions } from "@/server/auth/sessions";
import { adminBaseUrl, RESET_LINK_MS } from "./config";
import { clearPause } from "./lockout";

/**
 * The admin's own "forgot password", on the admin address. Same engine as the website's reset
 * (a one-hour, one-time link of which only the hash is stored, the website's password rules and
 * breach check, every old session ended, an audit line), with three differences: only ADMIN
 * accounts get a link, the link opens the admin address, and a successful reset also lifts the
 * wrong-password pause for that email (the reset proves the person owns the mailbox).
 */

/**
 * Emails a reset link when `email` belongs to a live ADMIN account, and does nothing otherwise.
 * It must be called AFTER the answer has been sent, so the time it takes (sending an email) tells
 * the caller nothing about the address.
 */
export async function requestAdminPasswordReset(email: unknown): Promise<void> {
  if (typeof email !== "string") return;
  const address = email.trim().toLowerCase();
  if (!address || address.length > 254) return;

  // A few links per address per hour, so the form cannot be used to flood someone's mailbox.
  const limit = await rateLimit(`admin-forgot:email:${address}`, 3, 60 * 60_000);
  if (!limit.allowed) return;

  const user = await prisma.user.findUnique({ where: { email: address } });
  if (!user || user.role !== "ADMIN" || user.banned) return;

  const token = generateToken();
  await prisma.user.update({
    where: { id: user.id },
    data: { resetPasswordToken: hashResetToken(token), resetPasswordTokenExpiry: new Date(Date.now() + RESET_LINK_MS) },
  });
  const { subject, html } = adminResetPasswordTemplate({ name: user.name, url: `${adminBaseUrl()}/admin/reset-password?token=${token}` });
  await sendEmail({ to: user.email, subject, html, templateKey: "admin-reset-password" });
}

async function findByLink(token: unknown) {
  if (typeof token !== "string" || !token || token.length > 256) return null;
  const user = await prisma.user.findFirst({ where: { resetPasswordToken: hashResetToken(token) } });
  if (!user || user.role !== "ADMIN" || user.banned) return null;
  if (!user.resetPasswordTokenExpiry || user.resetPasswordTokenExpiry.getTime() <= Date.now()) return null;
  return user;
}

/** Whether the link is still good (so the page can show "expired" before anyone types a password). */
export async function isResetLinkValid(token: unknown): Promise<boolean> {
  return (await findByLink(token)) !== null;
}

export type ResetResult =
  | { kind: "done" }
  /** Expired, used, unknown, or not an admin's link: one answer for all of them. */
  | { kind: "refused"; reason: "link" }
  /** The link is still good; the password was not accepted. */
  | { kind: "refused"; reason: "password"; message: string };

export async function resetAdminPassword(input: { token: unknown; password: unknown }): Promise<ResetResult> {
  const user = await findByLink(input.token);
  if (!user) return { kind: "refused", reason: "link" };

  const problem = await validateNewPassword(input.password);
  if (problem) return { kind: "refused", reason: "password", message: problem };

  const hashed = await hashPassword(input.password as string);
  // The link is used up in the same statement that changes the password: two tabs cannot both win.
  const changed = await prisma.user.updateMany({
    where: { id: user.id, resetPasswordToken: hashResetToken(input.token as string) },
    data: { password: hashed, resetPasswordToken: null, resetPasswordTokenExpiry: null, sessionVersion: { increment: 1 } },
  });
  if (changed.count !== 1) return { kind: "refused", reason: "link" };

  await endAllSessions(user.id, "PASSWORD_RESET");
  await clearPause(user.email);
  writeAuditLog({ action: "AUTH_PASSWORD_CHANGE", actorId: user.id, targetId: user.id, targetType: "user", meta: { via: "admin_reset_token" } });
  return { kind: "done" };
}
