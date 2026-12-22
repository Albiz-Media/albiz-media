import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { prisma } from "@/lib/prisma";

// Six-digit codes sent by email. Only a keyed hash is stored, each user has one
// live code per purpose, and a code survives 5 wrong guesses at most.

export type CodePurpose = "TWO_FACTOR_SIGN_IN" | "TWO_FACTOR_ENABLE" | "SIGN_UP" | "ACCOUNT_ACTION";

export const CODE_LIFETIME_MS = 10 * 60_000;
export const MAX_WRONG_CODES = 5;

function hashCode(userId: number, purpose: CodePurpose, code: string): string {
  const secret = process.env.AUTH_CODE_SECRET;
  if (!secret) throw new Error("AUTH_CODE_SECRET is not configured");
  return createHmac("sha256", secret).update(`${userId}:${purpose}:${code}`).digest("hex");
}

/** Stores a new code, replacing the previous one, and returns it to be sent. */
export async function issueCode(userId: number, purpose: CodePurpose): Promise<string> {
  const code = String(randomInt(100000, 1000000));
  const data = {
    codeHash: hashCode(userId, purpose, code),
    expiresAt: new Date(Date.now() + CODE_LIFETIME_MS),
    attempts: 0,
  };
  await prisma.authCode.upsert({
    where: { userId_purpose: { userId, purpose } },
    create: { userId, purpose, ...data },
    update: data,
  });
  return code;
}

/**
 * `consume: true` uses the code up, so it works once. `consume: false` only
 * checks it, for a first step that is followed by the real sign-in.
 */
export async function checkCode(
  userId: number,
  purpose: CodePurpose,
  submitted: unknown,
  { consume }: { consume: boolean },
): Promise<boolean> {
  const owner = { userId, purpose };

  // Take a guess before comparing, so parallel requests cannot get extra ones.
  const claimed = await prisma.authCode.updateMany({
    where: { ...owner, expiresAt: { gt: new Date() }, attempts: { lt: MAX_WRONG_CODES } },
    data: { attempts: { increment: 1 } },
  });
  if (claimed.count === 0) return false;

  const row = await prisma.authCode.findUnique({ where: { userId_purpose: owner } });
  if (!row) return false;

  const expected = Buffer.from(row.codeHash, "hex");
  const given = Buffer.from(hashCode(userId, purpose, String(submitted)), "hex");
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    await prisma.authCode.deleteMany({ where: { ...owner, attempts: { gte: MAX_WRONG_CODES } } });
    return false;
  }

  if (consume) {
    // Only one request can delete the row.
    const used = await prisma.authCode.deleteMany({ where: { id: row.id, codeHash: row.codeHash } });
    return used.count === 1;
  }

  // A right code does not count as a guess.
  await prisma.authCode.updateMany({
    where: { id: row.id, attempts: { gt: 0 } },
    data: { attempts: { decrement: 1 } },
  });
  return true;
}

export async function clearCodes(userId: number): Promise<void> {
  await prisma.authCode.deleteMany({ where: { userId } });
}
