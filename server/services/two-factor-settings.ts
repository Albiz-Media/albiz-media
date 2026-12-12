import { comparePassword } from "@/app/lib/auth-crypto";
import { prisma } from "@/lib/prisma";
import { clearCodes } from "@/server/auth/codes";
import { checkEnableCode, sendEnableCode } from "@/server/auth/two-factor";
import { checkAccountCode } from "./identity";

// Switching two-factor on and off, for the app. The web routes use the same checks.

export async function startEnable(userId: number): Promise<"sent" | "already_on"> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.twoFactorEnabled) return "already_on";
  await sendEnableCode(user);
  return "sent";
}

export async function confirmEnable(userId: number, code: string): Promise<boolean> {
  if (!(await checkEnableCode(userId, code))) return false;
  await prisma.user.update({ where: { id: userId }, data: { twoFactorEnabled: true } });
  return true;
}

/** Needs the password, or an emailed code for accounts that have none. */
export async function disable(userId: number, proof: { password?: string; code?: string }): Promise<boolean> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { password: true } });
  const proven = user.password
    ? !!proof.password && (await comparePassword(proof.password, user.password))
    : await checkAccountCode(userId, proof.code);
  if (!proven) return false;
  await prisma.user.update({ where: { id: userId }, data: { twoFactorEnabled: false } });
  await clearCodes(userId);
  return true;
}
