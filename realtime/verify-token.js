const crypto = require("crypto");

function base64urlDecode(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
  return Buffer.from(padded + pad, "base64");
}

function base64url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/**
 * Verifies an HS256 JWT minted by lib/realtime-token.ts
 * (Next.js's POST /api/realtime/token). Deliberately re-implemented here
 * rather than imported — this server is an independently deployed process
 * (docs/websocket-architecture-comparison.md §5) with no build-time access
 * to the Next.js app's TypeScript sources.
 *
 * Returns the decoded payload on success, or null on any failure
 * (bad signature, malformed token, expired).
 */
function verifyRealtimeToken(token, secret) {
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, signatureB64] = parts;

  let expectedSignature;
  try {
    expectedSignature = base64url(
      crypto.createHmac("sha256", secret).update(`${headerB64}.${payloadB64}`).digest()
    );
  } catch {
    return null;
  }

  const a = Buffer.from(signatureB64);
  const b = Buffer.from(expectedSignature);
  // Constant-time compare to avoid a timing side-channel on the signature check.
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  let payload;
  try {
    payload = JSON.parse(base64urlDecode(payloadB64).toString("utf8"));
  } catch {
    return null;
  }

  if (typeof payload.exp !== "number" || payload.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }

  return payload;
}

module.exports = { verifyRealtimeToken };
