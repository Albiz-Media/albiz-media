// ─── Mail configuration (provider-agnostic) ──────────────────────────────────
// Single source of truth for every SMTP setting. Parsed once, validated once,
// and shared by the transport (app/lib/email.ts) and the admin diagnostics
// endpoint. Nothing else in the codebase reads SMTP_* directly.
//
// Why a separate module: switching SMTP providers must be an environment
// change, never a code change. Everything a provider can dictate — host, port,
// TLS mode, which From addresses it will accept — lives here behind one typed
// object, so a future provider swap touches .env only.
//
// Validation is deliberately lazy (first getMailConfig() call, not module
// import). An invalid mail config must never stop a route from booting; it
// surfaces as a send failure that the existing retry queue already handles.

export type SenderRole = "system" | "brand" | "support";

export interface MailSender {
  /** Display name shown in the recipient's inbox. */
  name: string;
  /** Envelope + header From address. Must be allowed by the provider. */
  email: string;
}

export interface MailConfig {
  host: string;
  port: number;
  /** true = implicit TLS (465). false = STARTTLS upgrade on a plain port (587). */
  secure: boolean;
  /** Abort rather than send unencrypted if STARTTLS is unavailable. */
  requireTLS: boolean;
  auth: { user: string; pass: string };
  pool: boolean;
  maxConnections: number;
  maxMessages: number;
  rateDelta: number;
  rateLimit: number;
  connectionTimeout: number;
  greetingTimeout: number;
  socketTimeout: number;
  /** Per-role sender identities. See lib/mail/senders.ts for the routing table. */
  senders: Record<SenderRole, MailSender>;
  /** Default Reply-To applied when a caller doesn't pass one. */
  replyTo?: string;
  /** mailto: target for the List-Unsubscribe fallback header. */
  unsubscribeMailto: string;
  /** Addresses the provider will accept in a visible From header. Empty = unchecked. */
  allowedSenders: string[];
}

function str(key: string): string | undefined {
  const raw = process.env[key];
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  return trimmed === "" ? undefined : trimmed;
}

function bool(key: string, fallback: boolean): boolean {
  const raw = str(key)?.toLowerCase();
  if (raw === undefined) return fallback;
  return raw === "true" || raw === "1" || raw === "yes";
}

function int(key: string, fallback: number): number {
  const raw = str(key);
  if (raw === undefined) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function list(key: string): string[] {
  return (str(key) ?? "")
    .split(",")
    .map(entry => entry.trim().toLowerCase())
    .filter(Boolean);
}

let cached: MailConfig | null = null;

/** Clears the memoised config. Used by tests and the diagnostics endpoint. */
export function resetMailConfig(): void {
  cached = null;
}

/**
 * Parses and validates the SMTP environment.
 *
 * Throws a single error listing every problem at once — a half-configured
 * provider should tell you all of what's missing, not one key per attempt.
 */
export function getMailConfig(): MailConfig {
  if (cached) return cached;

  const errors: string[] = [];

  const host = str("SMTP_HOST");
  if (!host) errors.push("SMTP_HOST is not set");

  // NIA_MAIL_* are honoured as fallbacks because that is how the provider's
  // own setup snippet names them — a config pasted straight from their docs
  // works without renaming anything. SMTP_* stays canonical.
  const user = str("SMTP_USER") ?? str("NIA_MAIL_USER");
  if (!user) errors.push("SMTP_USER is not set");

  const pass = str("SMTP_PASS") ?? str("NIA_MAIL_PASSWORD");
  if (!pass) errors.push("SMTP_PASS is not set (or NIA_MAIL_PASSWORD)");

  // 465 stays the default so an environment that sets neither SMTP_PORT nor
  // SMTP_SECURE behaves exactly as it did before this module existed.
  const port = int("SMTP_PORT", 465);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push(`SMTP_PORT must be a port number between 1 and 65535 (got "${process.env.SMTP_PORT}")`);
  }

  // An explicit value always wins. Otherwise the port decides: implicit TLS is
  // the norm on 465, STARTTLS everywhere else. (The old code defaulted this to
  // true regardless of port, which silently broke any 587 setup that forgot to
  // set SMTP_SECURE=false.)
  const secure = bool("SMTP_SECURE", port === 465);

  // Left off by default so an existing relay that doesn't advertise STARTTLS
  // (a local mail catcher, say) keeps working exactly as before. Every real
  // environment sets it to true — see .env.example.
  const requireTLS = bool("SMTP_REQUIRE_TLS", false);

  const defaultFrom = str("SMTP_FROM");
  if (!defaultFrom) errors.push("SMTP_FROM is not set");

  const defaultName = str("SMTP_FROM_NAME") ?? "Albiz";

  // Each role falls back to SMTP_FROM, so an environment that sets only the
  // original two variables behaves byte-for-byte as it did before this layer
  // existed. Per-role addresses are opt-in.
  const senders: Record<SenderRole, MailSender> = {
    system: {
      email: (str("SMTP_FROM_SYSTEM") ?? defaultFrom ?? "").toLowerCase(),
      name: str("SMTP_FROM_NAME_SYSTEM") ?? defaultName,
    },
    brand: {
      email: (str("SMTP_FROM_BRAND") ?? defaultFrom ?? "").toLowerCase(),
      name: str("SMTP_FROM_NAME_BRAND") ?? defaultName,
    },
    support: {
      email: (str("SMTP_FROM_SUPPORT") ?? defaultFrom ?? "").toLowerCase(),
      name: str("SMTP_FROM_NAME_SUPPORT") ?? defaultName,
    },
  };

  const allowedSenders = list("SMTP_ALLOWED_SENDERS");

  // Providers that pin sending to verified addresses check the *visible* From
  // header, not just the envelope, and reject the whole message otherwise.
  // Catching that here turns a per-message 550 into one boot-time error.
  if (allowedSenders.length > 0) {
    for (const [role, sender] of Object.entries(senders) as [SenderRole, MailSender][]) {
      if (sender.email && !allowedSenders.includes(sender.email)) {
        errors.push(
          `sender "${role}" is ${sender.email}, which is not in SMTP_ALLOWED_SENDERS ` +
            `(${allowedSenders.join(", ")}) — the provider will reject every message sent from it`
        );
      }
    }
  }

  const replyTo = str("SMTP_REPLY_TO")?.toLowerCase();
  const fromDomain = (defaultFrom ?? "").split("@")[1] || "albizmedia.com";
  const unsubscribeMailto =
    str("SMTP_UNSUBSCRIBE_MAILTO")?.toLowerCase() ?? replyTo ?? `unsubscribe@${fromDomain}`;

  if (errors.length > 0) {
    throw new Error(
      `[MAIL CONFIG] Email is not configured correctly:\n  - ${errors.join("\n  - ")}`
    );
  }

  cached = {
    host: host!,
    port,
    secure,
    requireTLS,
    auth: { user: user!, pass: pass! },
    // Off by default. Pooling is a clear win on a long-running server, but on
    // serverless a container that resumes after a freeze can hold a dead
    // socket, turning the first send of an invocation into a retry. Opt in
    // where the runtime justifies it.
    pool: bool("SMTP_POOL", false),
    maxConnections: int("SMTP_MAX_CONNECTIONS", 3),
    maxMessages: int("SMTP_MAX_MESSAGES", 50),
    rateDelta: int("SMTP_RATE_DELTA", 1000),
    rateLimit: int("SMTP_RATE_LIMIT", 5),
    connectionTimeout: int("SMTP_CONNECTION_TIMEOUT", 10_000),
    greetingTimeout: int("SMTP_GREETING_TIMEOUT", 10_000),
    socketTimeout: int("SMTP_SOCKET_TIMEOUT", 20_000),
    senders,
    replyTo,
    unsubscribeMailto,
    allowedSenders,
  };

  return cached;
}
