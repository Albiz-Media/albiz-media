import { z } from "./zod";

/** The events the live connection sends. Each is only a signal: the app refetches the part it changed. */
export const LIVE_EVENTS = ["notification:new", "notification:read", "profile:counts"] as const;

export const RealtimeTicketSchema = z
  .object({
    enabled: z.boolean().openapi({ description: "False when live updates are switched off on this server: do not connect, try again on the next app open." }),
    url: z.string().nullable().openapi({ description: "WebSocket address to open, e.g. wss://albizmedia.com/ws." }),
    token: z.string().nullable().openapi({
      description:
        'Send it as the first frame, {"type":"auth","payload":{"token":…}}, within 5 s. Valid for one connection attempt.',
    }),
    expiresInSeconds: z.number().int().openapi({ description: "The token's lifetime; ask for a new one for every (re)connect." }),
    events: z
      .array(z.enum(LIVE_EVENTS))
      .openapi({
        description:
          'Frames arrive as {"type":"event","event":…}. notification:new / notification:read: the bell number changed. profile:counts: your Followers or Following number changed. Unknown events must be ignored.',
      }),
  })
  .openapi("RealtimeTicket");
