import { createHmac } from "crypto";

export interface RealtimeTokenPayload {
  userId: number;
  role: string;
  sessionVersion: number;
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

const HEADER = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));

/**
 * Mints a short-lived HS256 JWT for the realtime WS server, signed with its
 * own dedicated secret (SOCKET_AUTH_SECRET) rather than NextAuth's internal
 * JWE session cookie — the WS server is a separate process that has no
 * reason to understand NextAuth's encoding (docs/websocket-architecture-comparison.md §5).
 */
export function signRealtimeToken(
  payload: RealtimeTokenPayload,
  ttlSeconds = 60
): string {
  const secret = process.env.SOCKET_AUTH_SECRET;
  if (!secret) {
    throw new Error("SOCKET_AUTH_SECRET is not configured");
  }

  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const body = base64url(JSON.stringify({ ...payload, exp }));
  const signingInput = `${HEADER}.${body}`;
  const signature = base64url(createHmac("sha256", secret).update(signingInput).digest());

  return `${signingInput}.${signature}`;
}
