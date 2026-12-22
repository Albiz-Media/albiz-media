import { prisma } from "@/lib/prisma";
import { signRealtimeToken } from "@/lib/realtime-token";
import { LIVE_EVENTS } from "@/server/schemas/realtime";

/** Long enough to open the socket and send the auth frame, short enough that a leaked one is useless. */
export const TICKET_TTL_SECONDS = 60;

/**
 * Where the phone opens the live connection.
 *
 * Production sets REALTIME_PUBLIC_URL (wss://albizmedia.com/ws, the nginx /ws location). Locally the
 * phone reaches this computer by its network name, so the address is built from the host the request
 * came to, on REALTIME_PORT. Never from a request header in production, where the host is not trusted.
 */
export function realtimePublicUrl(request: Request): string | null {
  const configured = process.env.REALTIME_PUBLIC_URL?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") return null;
  // Development only: the Host header names the address the phone used (Next may rewrite request.url).
  const hostHeader = request.headers.get("host") ?? new URL(request.url).host;
  const host = new URL(`http://${hostHeader}`).hostname || "localhost";
  return `ws://${host}:${process.env.REALTIME_PORT || 3001}`;
}

/** A one-connection pass to the live server, or `enabled: false` when live updates are off. */
export async function realtimeTicket(userId: number, request: Request) {
  const off = { enabled: false, url: null, token: null, expiresInSeconds: 0, events: [...LIVE_EVENTS] };
  if (process.env.REALTIME_ENABLED !== "true" || !process.env.SOCKET_AUTH_SECRET) return off;
  const url = realtimePublicUrl(request);
  if (!url) return off;

  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { role: true, sessionVersion: true } });
  const token = signRealtimeToken({ userId, role: user.role, sessionVersion: user.sessionVersion }, TICKET_TTL_SECONDS);
  return { enabled: true, url, token, expiresInSeconds: TICKET_TTL_SECONDS, events: [...LIVE_EVENTS] };
}
