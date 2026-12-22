import { comparePassword } from "@/app/lib/auth-crypto";
import { clearAttempts, countAttempt, undoAttempt } from "@/lib/login-throttle";
import { prisma } from "@/lib/prisma";
import { checkSignInCode, sendSignInCode } from "@/server/auth/two-factor";
import { FAILURE_WINDOW_MS, CHALLENGE_MS, MAX_PASSWORD_FAILURES_PER_IP } from "./config";
import { clearPause, takeAttempt } from "./lockout";
import { createAdminSession, type IssuedAdminSession } from "./session";
import { signChallengeToken, verifyChallengeToken } from "./token";

/**
 * The admin sign-in, in steps: password -> (emailed code, only for admins who turned two-step on,
 * like the website) -> session.
 * Every refusal for a wrong email, wrong password, wrong role, unverified or banned account is the
 * same "invalid" (with the same "tries left" count for any typed email), so the form cannot be
 * used to find out who is an admin. After 5, 10, 15 and 20 wrong passwords the email is paused.
 */

export type Source = { userAgent: string | null; ip: string | null };

export type SignInResult =
  /** `triesLeft`: wrong passwords left before the next pause. `pausedUntil`: when the pause ends (ms). */
  | { kind: "refused"; reason: "invalid"; triesLeft: number; pausedUntil: number | null }
  | { kind: "refused"; reason: "paused"; pausedUntil: number }
  | { kind: "refused"; reason: "throttled" }
  | { kind: "code"; challenge: string; emailSent: boolean; maskedEmail: string }
  | { kind: "session"; session: IssuedAdminSession };

export type CodeResult =
  | { kind: "refused"; reason: "invalid" | "throttled" }
  | { kind: "session"; session: IssuedAdminSession };

// The same cost as a real comparison, so an unknown email takes as long as a wrong password.
const DUMMY_HASH = `${"00".repeat(64)}.${"00".repeat(16)}`;

export function maskEmail(email: string): string {
  const [name, domain] = email.split("@");
  if (!domain) return "your email";
  return `${name.slice(0, 1)}${"*".repeat(Math.max(2, Math.min(name.length - 1, 6)))}@${domain}`;
}

export async function signInWithPassword(input: { email: unknown; password: unknown } & Source): Promise<SignInResult> {
  if (typeof input.email !== "string" || typeof input.password !== "string" || !input.email || !input.password || input.password.length > 1024) {
    return { kind: "refused", reason: "invalid", triesLeft: 0, pausedUntil: null };
  }
  const email = input.email.trim().toLowerCase();
  const ipKey = input.ip ? `admin-password:ip:${input.ip}` : null;
  if (ipKey && (await countAttempt(ipKey, FAILURE_WINDOW_MS)) > MAX_PASSWORD_FAILURES_PER_IP) return { kind: "refused", reason: "throttled" };

  const attempt = await takeAttempt(email);
  if (!attempt.allowed) {
    if (ipKey) await undoAttempt(ipKey);
    return { kind: "refused", reason: "paused", pausedUntil: attempt.pausedUntil };
  }

  const user = await prisma.user.findUnique({ where: { email } });
  const passwordOk = await comparePassword(input.password, user?.password || DUMMY_HASH);
  if (!user || !passwordOk || user.role !== "ADMIN" || user.banned || !user.emailVerified) {
    return { kind: "refused", reason: "invalid", triesLeft: attempt.triesLeft, pausedUntil: attempt.pausedUntil };
  }

  await clearPause(email);
  if (ipKey) await undoAttempt(ipKey);

  if (user.twoFactorEnabled) {
    const sent = await sendSignInCode(user);
    const challenge = await signChallengeToken({ uid: user.id }, CHALLENGE_MS);
    return { kind: "code", challenge, emailSent: sent.sent, maskedEmail: maskEmail(user.email) };
  }

  const session = await createAdminSession({ userId: user.id, sessionVersion: user.sessionVersion, ...input });
  return { kind: "session", session };
}

/** Sends the code again for a challenge that is still valid. */
export async function resendSignInCode(challenge: unknown): Promise<{ kind: "refused"; reason: "invalid" | "throttled" } | { kind: "sent"; emailSent: boolean }> {
  const claims = typeof challenge === "string" ? await verifyChallengeToken(challenge) : null;
  if (!claims) return { kind: "refused", reason: "invalid" };
  const user = await prisma.user.findUnique({ where: { id: claims.uid } });
  if (!user || user.role !== "ADMIN" || user.banned || !user.twoFactorEnabled) return { kind: "refused", reason: "invalid" };
  const sent = await sendSignInCode(user);
  return { kind: "sent", emailSent: sent.sent };
}

export async function signInWithCode(input: { challenge: unknown; code: unknown } & Source): Promise<CodeResult> {
  const claims = typeof input.challenge === "string" ? await verifyChallengeToken(input.challenge) : null;
  if (!claims || typeof input.code !== "string" || !/^\d{6}$/.test(input.code.trim())) return { kind: "refused", reason: "invalid" };

  // On top of the 5 guesses each emailed code allows: 10 wrong tries per admin in 15 minutes.
  const key = `admin-code:${claims.uid}`;
  if ((await countAttempt(key, FAILURE_WINDOW_MS)) > 10) return { kind: "refused", reason: "throttled" };

  const user = await prisma.user.findUnique({ where: { id: claims.uid } });
  if (!user || user.role !== "ADMIN" || user.banned || !user.twoFactorEnabled) return { kind: "refused", reason: "invalid" };
  if (!(await checkSignInCode(user.id, input.code.trim(), { consume: true }))) return { kind: "refused", reason: "invalid" };

  await clearAttempts(key);
  const session = await createAdminSession({ userId: user.id, sessionVersion: user.sessionVersion, ...input });
  return { kind: "session", session };
}
