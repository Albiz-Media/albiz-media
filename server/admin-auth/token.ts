import { SignJWT, jwtVerify } from "jose";
import { adminSecret } from "./config";

/**
 * The two signed values of the admin sign-in. Both are JWTs signed with the admin key and carry a
 * different audience, so the one can never be used as the other, and neither is a website
 * (NextAuth) or phone token: those are signed with other keys and have other audiences.
 */

const ISSUER = "albiz-admin";

export type SessionClaims = {
  /** The UserSession row. */
  sid: string;
  /** The user. */
  uid: number;
  /** The user's sessionVersion when the session started. */
  sv: number;
};

export type ChallengeClaims = { uid: number };

async function sign(claims: Record<string, unknown>, audience: string, ttlMs: number): Promise<string> {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(Math.floor((Date.now() + ttlMs) / 1000))
    .sign(adminSecret());
}

async function verify(token: string, audience: string) {
  try {
    const { payload } = await jwtVerify(token, adminSecret(), { issuer: ISSUER, audience, algorithms: ["HS256"] });
    return payload;
  } catch {
    return null; // wrong key, expired, wrong audience, not a JWT, no key configured
  }
}

export const signSessionToken = (claims: SessionClaims, ttlMs: number) => sign(claims, "admin-session", ttlMs);
export const signChallengeToken = (claims: ChallengeClaims, ttlMs: number) => sign(claims, "admin-challenge", ttlMs);

export async function verifySessionToken(token: string): Promise<SessionClaims | null> {
  const p = await verify(token, "admin-session");
  if (!p || typeof p.sid !== "string" || typeof p.uid !== "number" || typeof p.sv !== "number") return null;
  return { sid: p.sid, uid: p.uid, sv: p.sv };
}

export async function verifyChallengeToken(token: string): Promise<ChallengeClaims | null> {
  const p = await verify(token, "admin-challenge");
  return p && typeof p.uid === "number" ? { uid: p.uid } : null;
}
