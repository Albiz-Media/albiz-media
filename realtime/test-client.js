#!/usr/bin/env node
// Manual validation client for the realtime server's Phase 1 handshake.
// Run against a running `node realtime/server.js`:
//   node realtime/test-client.js              -> happy path, expect an "ack"
//   node realtime/test-client.js --bad-token  -> expect close code 4003
//   node realtime/test-client.js --no-auth    -> expect close code 4002
//   node realtime/test-client.js --no-frame   -> expect close code 4001 after ~5s
//   node realtime/test-client.js --listen [userId]
//     -> authenticates as `userId` (default 1) and stays connected, logging
//        any further "event" frames — use to manually validate
//        POST /internal/publish delivery.

require("dotenv").config();
const WebSocket = require("ws");
const crypto = require("crypto");

const URL = process.env.REALTIME_TEST_URL || `ws://localhost:${process.env.REALTIME_PORT || 3001}`;
const SECRET = process.env.SOCKET_AUTH_SECRET;
const mode = process.argv[2] || "--happy";

function base64url(input) {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function signTestToken({ userId = 1, role = "USER", sessionVersion = 1 } = {}, ttlSeconds = 60) {
  if (!SECRET) throw new Error("SOCKET_AUTH_SECRET not set in .env");
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = base64url(JSON.stringify({ userId, role, sessionVersion, exp }));
  const signature = base64url(crypto.createHmac("sha256", SECRET).update(`${header}.${payload}`).digest());
  return `${header}.${payload}.${signature}`;
}

const ws = new WebSocket(URL);

ws.on("open", () => {
  console.log(`[test-client] connected to ${URL}, mode=${mode}`);

  if (mode === "--no-frame") {
    console.log("[test-client] sending nothing — waiting for the server's auth timeout...");
    return;
  }

  if (mode === "--no-auth") {
    ws.send(JSON.stringify({ type: "ping" }));
    console.log("[test-client] sent a non-auth frame first — expecting the server to close the connection");
    return;
  }

  const userId = mode === "--listen" ? parseInt(process.argv[3] || "1", 10) : 1;
  const token = mode === "--bad-token" ? "not-a-real-token" : signTestToken({ userId });
  ws.send(JSON.stringify({ type: "auth", payload: { token } }));
  console.log(`[test-client] sent auth frame (userId=${userId})`);
});

ws.on("message", (raw) => {
  console.log("[test-client] received:", raw.toString());
  const msg = JSON.parse(raw.toString());
  if (msg.type === "ack" && msg.event === "auth" && mode !== "--listen") {
    // Happy-path validation ends here — close cleanly so this script can be
    // chained/scripted instead of hanging on an open connection.
    ws.close(1000, "validation complete");
  }
});

ws.on("close", (code, reason) => {
  console.log(`[test-client] closed — code=${code} reason=${reason.toString() || "(none)"}`);
  process.exit(0);
});

ws.on("error", (err) => {
  console.error("[test-client] error:", err.message);
  process.exit(1);
});
