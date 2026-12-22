import { comparePassword, hashPassword } from "@/app/lib/auth-crypto";
import { writeAuditLog } from "@/lib/audit";
import { validateNewPassword } from "@/lib/password-breach";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/server/http/errors";
import { revokeOtherSessions } from "./session-list";

// Settings > Change password, for the app. Errors name the field the app shows them under.
// There is no "your password was changed" email template yet, so none is sent.

const WRONG_CURRENT = "That's not your current password.";
const SAME_AS_NOW = "Choose a new password, not the one you use now.";

const fieldError = (code: "INVALID_CREDENTIALS" | "VALIDATION_FAILED", field: string, message: string) =>
  new ApiError(code, message, { fields: { [field]: message } });

/**
 * Saves the new password, keeps this sign-in and ends every other one, phones and browsers
 * alike (see revokeOtherSessions). This phone's access token is then out of date: the next
 * call answers UNAUTHORIZED and one refresh gives a working one, as after "sign out other devices".
 */
export async function changePassword(
  userId: number,
  sessionId: string,
  input: { currentPassword: string; newPassword: string },
  context: { ip?: string | null } = {},
): Promise<void> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, password: true } });
  if (!user.password) {
    throw new ApiError("FORBIDDEN", "This account signs in with Google or Apple, so it has no password to change.");
  }
  if (!(await comparePassword(input.currentPassword, user.password))) {
    throw fieldError("INVALID_CREDENTIALS", "currentPassword", WRONG_CURRENT);
  }
  if (input.newPassword === input.currentPassword) throw fieldError("VALIDATION_FAILED", "newPassword", SAME_AS_NOW);
  const problem = await validateNewPassword(input.newPassword);
  if (problem) throw fieldError("VALIDATION_FAILED", "newPassword", problem);

  // Only over the password just checked: of two changes at the same moment, one wins.
  const { count } = await prisma.user.updateMany({
    where: { id: userId, password: user.password },
    data: {
      password: await hashPassword(input.newPassword),
      // A reset link emailed earlier must not undo this.
      resetPasswordToken: null,
      resetPasswordTokenExpiry: null,
    },
  });
  if (count === 0) throw fieldError("INVALID_CREDENTIALS", "currentPassword", WRONG_CURRENT);

  await revokeOtherSessions(userId, sessionId);
  await writeAuditLog({
    action: "AUTH_PASSWORD_CHANGE",
    actorId: userId,
    targetId: userId,
    targetType: "user",
    meta: { via: "mobile_settings" },
    ip: context.ip ?? null,
  });
}
