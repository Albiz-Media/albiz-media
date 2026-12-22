#!/usr/bin/env node
// Standalone WebSocket server — docs/websocket-architecture-comparison.md.
// Independent process: Vercel's serverless functions cannot hold a
// persistent connection, so this runs and deploys separately from the
// Next.js app (see that doc's §10 for the still-open hosting decision).
// For local dev, start it directly: `node realtime/server.js`.
//
// Phase 1: connections, the auth-frame handshake (§5), heartbeat.
// Phase 2 adds: POST /internal/publish, so Next.js can relay one event
// (today: the typing indicator) to a user's open connection(s) after an
// existing write already committed (§7). No conversation-room join/
// broadcast exists — this app's conversations are 1:1, so delivering to
// the recipient's own user:{userId} room (populated on auth) is sufficient.
// Phase 4 adds: the reverse direction — on auth success and on close, this
// server calls back into Next.js (POST /api/internal/realtime/presence) so
// the connection's own lifecycle also touches lastSeenAt, in addition to
// (not instead of) the existing client-driven presence heartbeat.

require("dotenv").config();
const http = require("http");
const { WebSocketServer } = require("ws");
const { verifyRealtimeToken } = require("./verify-token");
const logger = require("./logger");

const PORT = parseInt(process.env.REALTIME_PORT || "3001", 10);
const SECRET = process.env.SOCKET_AUTH_SECRET;
const INTERNAL_SECRET = process.env.REALTIME_INTERNAL_SECRET;
const APP_URL = process.env.APP_URL || "http://localhost:3000";
const AUTH_TIMEOUT_MS = 5000;
const HEARTBEAT_INTERVAL_MS = 30000;

// Fire-and-forget: touches lastSeenAt for userId via the Next.js app.
// Never throws, never awaited by callers — a failure here just means this
// particular presence touch is missed; the client's own heartbeat (15s/
// 5min, unchanged) still keeps lastSeenAt current regardless.
function touchPresence(userId) {
  if (!INTERNAL_SECRET) return;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);
  fetch(`${APP_URL}/api/internal/realtime/presence`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${INTERNAL_SECRET}` },
    body: JSON.stringify({ userId }),
    signal: controller.signal,
  })
    .catch(() => {})
    .finally(() => clearTimeout(timeout));
}

if (!SECRET) {
  logger.error("SOCKET_AUTH_SECRET is not set — refusing to start, no connection could ever authenticate.");
  process.exit(1);
}
if (!INTERNAL_SECRET) {
  logger.warn("REALTIME_INTERNAL_SECRET is not set — /internal/publish will reject every request.");
}

// user:{userId} -> Set<WebSocket>. Populated on successful auth, read by
// deliverToUser() below for /internal/publish.
const userRooms = new Map();

function addToUserRoom(userId, ws) {
  let set = userRooms.get(userId);
  if (!set) {
    set = new Set();
    userRooms.set(userId, set);
  }
  set.add(ws);
}

function removeFromUserRoom(userId, ws) {
  const set = userRooms.get(userId);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) userRooms.delete(userId);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) {
        reject(new Error("body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

// Delivers `event`/`payload` to every currently-connected socket for
// `userId`. Returns the number of sockets it was sent to (0 just means the
// user has no open connection right now — not an error; Next.js's caller
// treats that identically to a delivery failure and relies on the poll).
function deliverToUser(userId, event, payload) {
  const set = userRooms.get(userId);
  if (!set || set.size === 0) return 0;
  const frame = JSON.stringify({ type: "event", event, payload });
  let delivered = 0;
  for (const socket of set) {
    if (socket.readyState === socket.OPEN) {
      socket.send(frame);
      delivered += 1;
    }
  }
  return delivered;
}

const server = http.createServer(async (req, res) => {
  if (req.url === "/healthz") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", connections: wss.clients.size }));
    return;
  }

  // Server-to-server only: Next.js calls this after an existing write
  // already committed, to relay the event to any open connection for the
  // target user (docs/websocket-architecture-comparison.md §7). Never
  // trusted without the shared secret.
  if (req.url === "/internal/publish" && req.method === "POST") {
    const auth = req.headers.authorization;
    if (!INTERNAL_SECRET || auth !== `Bearer ${INTERNAL_SECRET}`) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }

    try {
      const body = await readJsonBody(req);
      // One person ({ userId }) or many at once ({ userIds }, e.g. every follower of a new post).
      const ids = body && Array.isArray(body.userIds) ? body.userIds : body ? [body.userId] : [];
      const valid = ids.length > 0 && ids.length <= 1000 && ids.every((id) => Number.isInteger(id));
      if (!valid || typeof body.event !== "string") {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Expected { userId: number | userIds: number[] (max 1000), event: string, payload? }" }));
        return;
      }
      let delivered = 0;
      for (const id of ids) delivered += deliverToUser(id, body.event, body.payload);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ delivered }));
    } catch (err) {
      logger.warn("Malformed /internal/publish request", { error: err instanceof Error ? err.message : String(err) });
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Malformed body" }));
    }
    return;
  }

  // Server-to-server only: lets Next.js ask "which of these userIds have an
  // open, authenticated connection right now" — true online presence,
  // sourced from this server's own live connection state rather than a
  // lastSeenAt timestamp. Read-only, in-memory, no Postgres involved.
  if (req.url && req.url.startsWith("/internal/presence") && req.method === "GET") {
    const auth = req.headers.authorization;
    if (!INTERNAL_SECRET || auth !== `Bearer ${INTERNAL_SECRET}`) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }

    const url = new URL(req.url, "http://internal");
    const ids = (url.searchParams.get("userIds") || "")
      .split(",")
      .map((s) => parseInt(s, 10))
      .filter((n) => Number.isInteger(n));

    const online = ids.filter((id) => {
      const set = userRooms.get(id);
      return !!set && set.size > 0;
    });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ online }));
    return;
  }

  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({ server });

wss.on("connection", (ws) => {
  ws.isAuthenticated = false;
  ws.isAlive = true;

  const authTimer = setTimeout(() => {
    if (!ws.isAuthenticated) {
      logger.warn("Closing connection — no valid auth frame within timeout", { timeoutMs: AUTH_TIMEOUT_MS });
      ws.close(4001, "auth timeout");
    }
  }, AUTH_TIMEOUT_MS);

  ws.on("pong", () => {
    ws.isAlive = true;
  });

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      logger.warn("Dropped malformed (non-JSON) frame");
      return; // malformed frame — ignore, don't crash the connection
    }

    if (!ws.isAuthenticated) {
      if (msg.type !== "auth") {
        logger.warn("Closing connection — non-auth frame sent before authentication", { type: msg.type });
        clearTimeout(authTimer);
        ws.close(4002, "not authenticated");
        return;
      }

      const payload = verifyRealtimeToken(msg.payload && msg.payload.token, SECRET);
      if (!payload) {
        logger.warn("Closing connection — invalid/expired auth token");
        clearTimeout(authTimer);
        ws.close(4003, "invalid token");
        return;
      }

      ws.isAuthenticated = true;
      ws.userId = payload.userId;
      clearTimeout(authTimer);
      addToUserRoom(payload.userId, ws);
      logger.info("Connection authenticated", { userId: payload.userId });
      touchPresence(payload.userId);
      ws.send(JSON.stringify({ type: "ack", event: "auth" }));
      return;
    }

    // The phone's liveness check: a half-open connection behind mobile NAT never closes on its own,
    // so the app pings and reconnects when no pong comes back.
    if (msg.type === "ping") {
      ws.send(JSON.stringify({ type: "pong" }));
      return;
    }

    // Clients don't send anything else yet — all delivery in this phase is
    // server-initiated via /internal/publish, not client-sent frames.
    logger.info("Received unexpected message on authenticated connection", { type: msg.type });
  });

  ws.on("close", () => {
    clearTimeout(authTimer);
    if (ws.userId != null) {
      removeFromUserRoom(ws.userId, ws);
      touchPresence(ws.userId);
    }
    logger.info("Connection closed", { userId: ws.userId });
  });

  ws.on("error", (err) => {
    logger.error("Connection error", { userId: ws.userId, error: err });
  });
});

// Terminate any connection that misses two consecutive pongs.
const heartbeatInterval = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      logger.warn("Terminating connection — missed heartbeat", { userId: ws.userId });
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, HEARTBEAT_INTERVAL_MS);

wss.on("close", () => clearInterval(heartbeatInterval));

server.listen(PORT, () => {
  logger.info("Realtime WS server listening", { port: PORT });
});

process.on("SIGTERM", () => {
  logger.info("SIGTERM received, shutting down");
  server.close(() => process.exit(0));
});
