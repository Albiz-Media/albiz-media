import { createHash, randomBytes } from "crypto";
import { SignJWT, jwtVerify, type JWTPayload } from "jose";

// Signed tokens of the mobile API. They are refused everywhere else: web routes
// only read the cookie, and these are signed with their own secret.

export const ACCESS_TOKEN_MS = 15 * 60_000;
export const CHALLENGE_TOKEN_MS = 10 * 60_000;

const ISSUER = "albiz";
// Different audiences, so one kind of token is never accepted as the other.
const ACCESS = "albiz-mobile";
const CHALLENGE = "albiz-mobile-2fa";

function key(): Uint8Array {
  const secret = process.env.MOBILE_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("MOBILE_AUTH_SECRET is not configured (32 characters or more)");
  }
  return new TextEncoder().encode(secret);
}

async function sign(claims: JWTPayload, userId: number, audience: string, lifetimeMs: number) {
  const expiresAt = new Date(Date.now() + lifetimeMs);
  const token = await new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(userId))
    .setIssuer(ISSUER)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(key());
  return { token, expiresAt };
}

/** The claims of a token that is genuine, current and of this kind, else null. */
async function verify(token: string, audience: string) {
  const secret = key(); // outside the try: a missing secret is not a bad token
  try {
    const { payload } = await jwtVerify(token, secret, { issuer: ISSUER, audience, algorithms: ["HS256"] });
    const userId = Number(payload.sub);
    return Number.isInteger(userId) ? { payload, userId } : null;
  } catch {
    return null;
  }
}

export type AccessClaims = { userId: number; sessionId: string; sessionVersion: number };

export function signAccessToken({ userId, sessionId, sessionVersion }: AccessClaims) {
  return sign({ sid: sessionId, sv: sessionVersion }, userId, ACCESS, ACCESS_TOKEN_MS);
}

export async function verifyAccessToken(token: string): Promise<AccessClaims | null> {
  const result = await verify(token, ACCESS);
  const { sid, sv } = result?.payload ?? {};
  if (!result || typeof sid !== "string" || typeof sv !== "number") return null;
  return { userId: result.userId, sessionId: sid, sessionVersion: sv };
}

/** Proof that the password step was passed, for the two-factor step. */
export async function signChallengeToken(userId: number, sessionVersion: number): Promise<string> {
  const { token } = await sign({ sv: sessionVersion }, userId, CHALLENGE, CHALLENGE_TOKEN_MS);
  return token;
}

export async function verifyChallengeToken(token: string) {
  const result = await verify(token, CHALLENGE);
  const sv = result?.payload.sv;
  if (!result || typeof sv !== "number") return null;
  return { userId: result.userId, sessionVersion: sv };
}

/** A refresh token is a long random string. Only its hash is stored. */
export const newRefreshToken = () => randomBytes(32).toString("base64url");
export const hashRefreshToken = (token: string) => createHash("sha256").update(token).digest("hex");
