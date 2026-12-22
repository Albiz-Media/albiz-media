import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/app/lib/email";
import { signUpCodeTemplate, welcomeTemplate } from "@/app/lib/email-templates";
import { logActivity } from "@/lib/activity-logger";
import { checkLoginAbuse } from "@/lib/abuse-detection";
import { blobStorageService } from "@/lib/blob-storage";
import { rateLimit } from "@/lib/rate-limit";
import { checkCode, issueCode } from "@/server/auth/codes";
import { createMobileSession, endSessionByRefreshToken, rotateRefreshToken } from "@/server/auth/sessions";
import { signAccessToken, signChallengeToken, verifyChallengeToken } from "@/server/auth/tokens";
import { checkSignInCode, sendSignInCode } from "@/server/auth/two-factor";
import type { ClientInfo, Platform } from "@/server/http/client-info";
import { ApiError } from "@/server/http/errors";
import { limit, tooManyRequests } from "@/server/http/limit";
import type { AuthSession, LoginResponse, Profile } from "@/server/schemas/auth";
import { checkPassword, createAccount, findUserByEmail, reactivate, realEmail } from "./accounts";

export type DeviceContext = { client: ClientInfo | null; ip: string | null };
type Device = DeviceContext & { installationId: string };

const sessionExpired = () => new ApiError("SESSION_EXPIRED", "Your session has ended. Please sign in again.");
const banned = () => new ApiError("ACCOUNT_BANNED", "This account is suspended.");
const badCode = () => new ApiError("CODE_INVALID", "The code is wrong or has expired.");

/** The sessions list needs to know what kind of phone it is. */
function platformOf(client: ClientInfo | null): Platform {
  if (client?.platform) return client.platform;
  throw new ApiError("VALIDATION_FAILED", "Send the X-Client-Info header with platform=ios or android.");
}

// ─── Profile ─────────────────────────────────────────────────────────────────

export async function getProfile(userId: number): Promise<Profile> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw sessionExpired();
  return {
    id: user.id,
    name: user.name,
    handle: user.handle,
    email: user.email,
    avatarUrl: (user.avatar && blobStorageService.resolveMediaUrl(user.avatar)) || null,
    title: user.title,
    bio: user.bio,
    role: user.role,
    verified: user.verified,
    isPremium: user.isPremium,
    canPost: user.canPost,
    twoFactorEnabled: user.twoFactorEnabled,
    createdAt: user.createdAt.toISOString(),
    birthYear: user.birthYear ?? null,
    gender: user.gender === "male" || user.gender === "female" ? user.gender : null,
  };
}

async function tokens(
  session: { userId: number; sessionId: string; sessionVersion: number },
  refresh: { token: string; expiresAt: Date },
  deletionCancelled = false,
): Promise<AuthSession> {
  const access = await signAccessToken(session);
  return {
    accessToken: access.token,
    accessTokenExpiresAt: access.expiresAt.toISOString(),
    refreshToken: refresh.token,
    refreshTokenExpiresAt: refresh.expiresAt.toISOString(),
    user: await getProfile(session.userId),
    deletionCancelled,
  };
}

type SignedIn = {
  id: number;
  sessionVersion: number;
  name: string;
  handle: string;
  avatar: string;
  deletionCancelled?: boolean;
};

async function startSession(user: SignedIn, device: Device): Promise<AuthSession> {
  const { sessionId, refresh } = await createMobileSession({
    userId: user.id,
    sessionVersion: user.sessionVersion,
    installationId: device.installationId,
    platform: platformOf(device.client),
    client: device.client,
    ip: device.ip,
  });
  logActivity({
    eventType: "SIGNIN",
    userId: user.id,
    userName: user.name,
    handle: user.handle,
    avatar: user.avatar || undefined,
  });
  return tokens({ userId: user.id, sessionId, sessionVersion: user.sessionVersion }, refresh, user.deletionCancelled);
}

// ─── Sign-up ─────────────────────────────────────────────────────────────────

/** At most 3 codes in 10 minutes per account. Silent when over: nothing is revealed. */
async function sendSignUpCode(user: { id: number; name: string; email: string }): Promise<void> {
  if (!(await rateLimit(`signup-code:${user.id}`, 3, 10 * 60_000)).allowed) return;
  const code = await issueCode(user.id, "SIGN_UP");
  const { subject, html } = signUpCodeTemplate({ name: user.name, code });
  await sendEmail({ to: user.email, subject, html, templateKey: "verify-email-code" });
}

export async function register(input: { name: string; email: string; password: string }) {
  const result = await createAccount(input);
  if (result.status === "banned") throw banned();
  if (result.status === "taken") {
    throw new ApiError("EMAIL_TAKEN", "An account with that email already exists.");
  }
  if (result.status === "weak_password") {
    throw new ApiError("VALIDATION_FAILED", result.message, { fields: { password: result.message } });
  }
  // The account exists now; if the email fails the app can ask for another code.
  await sendSignUpCode(result.user).catch((error) => console.error("[mobile-api] sign-up code not sent:", error));
  return { email: result.user.email };
}

export async function resendSignUpCode(email: string): Promise<void> {
  const user = await findUserByEmail(email);
  if (user && !user.emailVerified) await sendSignUpCode(user);
}

export async function verifyEmail(input: { email: string; code: string }, device: Device): Promise<AuthSession> {
  platformOf(device.client); // before the code is used up
  const account = await findUserByEmail(input.email);
  // A code never signs in to an account that is already verified.
  if (!account || account.emailVerified) throw badCode();
  if (!(await checkCode(account.id, "SIGN_UP", input.code, { consume: true }))) throw badCode();

  const user = await prisma.user.update({
    where: { id: account.id },
    data: { emailVerified: new Date(), verificationToken: null, verificationTokenExpiry: null },
  });
  if (user.banned) throw banned();

  const { subject, html } = welcomeTemplate({ name: user.name });
  sendEmail({ to: user.email, subject, html, templateKey: "welcome" }).catch(() => {});

  return startSession(user, device);
}

// ─── Sign-in ─────────────────────────────────────────────────────────────────

export async function login(
  input: { email: string; password: string },
  device: Device,
): Promise<LoginResponse> {
  platformOf(device.client);
  const abuse = await checkLoginAbuse(device.ip ?? "unknown", input.email.toLowerCase());
  if (abuse.blocked) throw tooManyRequests(Date.now() + (abuse.retryAfterMs ?? 15 * 60_000));

  const result = await checkPassword(input.email, input.password);
  if (result.status === "banned") throw banned();
  if (result.status !== "ok") {
    // One answer for both, so addresses cannot be tested.
    throw new ApiError("INVALID_CREDENTIALS", "Wrong email or password.");
  }
  let user = result.user;
  if (!user.emailVerified) {
    throw new ApiError("EMAIL_NOT_VERIFIED", "Please verify your email address first.");
  }

  if (user.twoFactorEnabled) {
    const sending = await sendSignInCode({ ...user, email: realEmail(user) });
    if (!sending.sent) throw tooManyRequests(sending.resetAt);
    return {
      twoFactorRequired: true,
      challengeToken: await signChallengeToken(user.id, user.sessionVersion),
      email: realEmail(user),
      session: null,
    };
  }

  const session = await startSession(await reactivate(user), device);
  return { twoFactorRequired: false, challengeToken: null, email: null, session };
}

/** The account a challenge token was issued for, if it still holds. */
async function challenged(challengeToken: string) {
  const claims = await verifyChallengeToken(challengeToken);
  const user = claims && (await prisma.user.findUnique({ where: { id: claims.userId } }));
  // A password change since the first step cancels it.
  if (!user || user.sessionVersion !== claims.sessionVersion) throw sessionExpired();
  if (user.banned) throw banned();
  return user;
}

export async function verifyTwoFactor(
  input: { challengeToken: string; code: string },
  device: Device,
): Promise<AuthSession> {
  platformOf(device.client);
  const user = await challenged(input.challengeToken);
  await limit(`2fa-verify:${user.id}`, 5, 15 * 60_000);
  if (!(await checkSignInCode(user.id, input.code, { consume: true }))) throw badCode();
  return startSession(await reactivate(user), device);
}

export async function resendTwoFactor(challengeToken: string): Promise<void> {
  const user = await challenged(challengeToken);
  const sending = await sendSignInCode({ ...user, email: realEmail(user) });
  if (!sending.sent) throw tooManyRequests(sending.resetAt);
}

// ─── Staying signed in ───────────────────────────────────────────────────────

export async function refresh(refreshToken: string, context: DeviceContext): Promise<AuthSession> {
  const rotated = await rotateRefreshToken(refreshToken, context);
  if (!rotated) throw sessionExpired();
  if (rotated.banned) throw banned();
  return tokens(rotated, rotated.refresh);
}

export const logout = endSessionByRefreshToken;
