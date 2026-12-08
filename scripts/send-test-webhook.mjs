// Sends a correctly signed test message to the social webhook, for hand testing.
//
//   node --env-file=.env scripts/send-test-webhook.mjs <platform> [payload.json] [baseUrl]
//
// platform: whatsapp | instagram | facebook | messenger | twitter
// Without a payload file, a sample text message is sent. The app saves it like a
// real one, so only point this at a test database.
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

const [platform, payloadFile, baseUrl = "http://localhost:3000"] = process.argv.slice(2);
const id = `test-${Date.now()}`;
const text = "Test message";

const dm = { entry: [{ id: "test-page", messaging: [{ sender: { id: "test-sender" }, recipient: { id: "test-page" }, message: { mid: id, text } }] }] };
const samples = {
  instagram: dm,
  facebook: dm,
  messenger: dm,
  whatsapp: { entry: [{ changes: [{ field: "messages", value: { messages: [{ id, from: "15550000000", type: "text", text: { body: text } }] } }] }] },
  twitter: { direct_message_events: [{ type: "message_create", id, message_create: { sender_id: "test-sender", message_data: { text } } }] },
};

if (!samples[platform]) {
  console.error(`Usage: node --env-file=.env scripts/send-test-webhook.mjs <${Object.keys(samples).join("|")}> [payload.json] [baseUrl]`);
  process.exit(1);
}

const twitter = platform === "twitter";
const secret = twitter
  ? process.env.TWITTER_CLIENT_SECRET
  : (platform === "instagram" && process.env.INSTAGRAM_APP_SECRET) || process.env.META_APP_SECRET;
if (!secret) {
  console.error(`No secret set for ${platform}. Add it to .env first.`);
  process.exit(1);
}

const body = payloadFile ? readFileSync(payloadFile, "utf8") : JSON.stringify(samples[platform]);
const signature = "sha256=" + createHmac("sha256", secret).update(body).digest(twitter ? "base64" : "hex");

const res = await fetch(`${baseUrl}/api/social/webhook/${platform}`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    [twitter ? "x-twitter-webhooks-signature" : "x-hub-signature-256"]: signature,
  },
  body,
});
console.log(res.status, await res.text());
