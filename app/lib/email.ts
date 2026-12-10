import { sealEmailHtml } from "@/lib/secret-email";
import { createTransport, type Transporter } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import type SMTPPool from "nodemailer/lib/smtp-pool";
import { randomUUID } from "crypto";
import { convert } from "html-to-text";
import { prisma } from "@/lib/prisma";
import { enqueue } from "@/lib/job-queue";
import { getMailConfig, type SenderRole } from "@/lib/mail/config";
import { resolveSenderRole } from "@/lib/mail/senders";

// ─── SMTP transport (nodemailer) ─────────────────────────────────────────────
// Every setting comes from lib/mail/config.ts, so swapping SMTP providers is an
// environment change and never a code change. One transporter is reused for the
// whole process: pooled connections avoid a fresh TCP+TLS handshake per message,
// which matters most on campaign fan-out where the cron sends a batch per run.

let transport: Transporter | null = null;

/** Drops the cached transporter so the next send rebuilds it from current env. */
export function resetTransport(): void {
  if (transport) transport.close?.();
  transport = null;
}

/**
 * Opens a connection and authenticates without sending anything.
 * Backs the admin diagnostics endpoint — the fastest way to tell a credential
 * problem apart from a template problem after a provider switch.
 */
export async function verifyTransport(): Promise<{ ok: boolean; error?: string }> {
  try {
    await getTransport().verify();
    return { ok: true };
  } catch (error) {
    const err = error as { code?: string; response?: string; message?: string };
    return {
      ok: false,
      error: `${err?.code ?? "ERROR"}: ${String(err?.response ?? err?.message ?? error).slice(0, 300)}`,
    };
  }
}

function getTransport(): Transporter {
  if (!transport) {
    const cfg = getMailConfig();

    const base: SMTPTransport.Options = {
      host: cfg.host,
      port: cfg.port,
      // secure:false on 587 is STARTTLS, not plaintext — nodemailer upgrades
      // automatically. requireTLS makes that upgrade mandatory, so credentials
      // are never offered over an unencrypted connection if a middlebox strips
      // the server's STARTTLS advertisement.
      secure: cfg.secure,
      requireTLS: cfg.requireTLS,
      tls: { minVersion: "TLSv1.2" },
      auth: { user: cfg.auth.user, pass: cfg.auth.pass },
      connectionTimeout: cfg.connectionTimeout,
      greetingTimeout: cfg.greetingTimeout,
      socketTimeout: cfg.socketTimeout,
    };

    // Pooling is opt-in, and rateDelta/rateLimit only mean anything with it on.
    transport = cfg.pool
      ? createTransport({
          ...base,
          pool: true,
          maxConnections: cfg.maxConnections,
          maxMessages: cfg.maxMessages,
          rateDelta: cfg.rateDelta,
          rateLimit: cfg.rateLimit,
        } as SMTPPool.Options)
      : createTransport(base);
  }
  return transport;
}

export async function isSuppressed(email: string): Promise<boolean> {
  const row = await prisma.emailSuppression.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { email: true },
  });
  return !!row;
}

// ─── Low-level send ───────────────────────────────────────────────────────────
// Shared by the immediate transactional path (sendEmail) and the retry-queue
// worker (lib/workers/email-worker.ts) — this is the only place that talks to
// the SMTP server, so suppression checks apply everywhere.

export interface RawSendOptions {
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
  stream?: "outbound" | "broadcast";
  headers?: Record<string, string>;
  tag?: string;
  /** Selects the sender identity via lib/mail/senders.ts. Falls back to `tag`. */
  templateKey?: string;
  /** Explicit sender identity, overriding templateKey-based routing. */
  sender?: SenderRole;
}

export async function sendViaSMTP(opts: RawSendOptions): Promise<void> {
  if (await isSuppressed(opts.to)) {
    console.warn(`[EMAIL] Skipped send — recipient is on the suppression list`);
    return;
  }

  const cfg = getMailConfig();
  const role =
    opts.sender ??
    resolveSenderRole({ templateKey: opts.templateKey ?? opts.tag, stream: opts.stream });
  const sender = cfg.senders[role];
  const fromDomain = sender.email.split("@")[1] || "albiz.com";
  const text = convert(opts.html, { wordwrap: 130 });

  // Local development: EMAIL_MODE=console prints the message instead of sending
  // it. Ignored in production, so a stray variable can never swallow real mail.
  if (process.env.EMAIL_MODE === "console" && process.env.NODE_ENV !== "production") {
    const links = new Set(
      [...opts.html.matchAll(/href=["'](https?:[^"']+)["']/g)].map((m) => m[1].replace(/&amp;/g, "&")),
    );
    console.log(
      [
        "",
        "──────────────── EMAIL (not sent) ────────────────",
        `To:      ${opts.to}`,
        `From:    ${sender.name} <${sender.email}>`,
        `Subject: ${opts.subject}`,
        "",
        text,
        "",
        "Links:",
        ...[...links].map((link) => `  ${link}`),
        "──────────────────────────────────────────────────",
      ].join("\n"),
    );
    return;
  }

  // Domain-aligned Message-ID improves deliverability by matching SPF/DKIM domain
  const messageId = `<${randomUUID()}@${fromDomain}>`;

  // Build headers for deliverability
  const headers: Record<string, string> = {
    "Message-ID": messageId,
    // List-Unsubscribe signals legitimacy to spam filters even for transactional mail
    "List-Unsubscribe": `<mailto:${cfg.unsubscribeMailto}?subject=unsubscribe>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    // Prevent vacation auto-replies from bouncing back
    "X-Auto-Response-Suppress": "OOF, AutoReply",
    ...(opts.tag ? { "X-Tag": opts.tag } : {}),
    ...(opts.stream ? { "X-Message-Stream": opts.stream } : {}),
    // Caller headers last — the campaign worker's one-click List-Unsubscribe
    // must override the mailto fallback above.
    ...(opts.headers || {}),
  };

  try {
    const info = await getTransport().sendMail({
      from: `${sender.name} <${sender.email}>`,
      to: opts.to,
      subject: opts.subject,
      html: opts.html,
      text,
      replyTo: opts.replyTo ?? cfg.replyTo,
      headers,
      // Pin the envelope sender (Return-Path) to the same address as the
      // visible From so SPF/DKIM/DMARC all align on one domain and bounces
      // come back to an address the provider accepts.
      envelope: { from: sender.email, to: opts.to },
    });

    console.log(`[EMAIL SUCCESS] Sent to recipient. MessageID: ${info.messageId}`);
  } catch (error) {
    // Surface the SMTP reply verbatim — a rejected From address or a bad
    // credential is a specific code/response, and without it every provider
    // problem looks like a generic failure in EmailLog.error.
    const err = error as { code?: string; responseCode?: number; response?: string };
    console.error(
      `[EMAIL ERROR] SMTP rejected the message as "${role}" sender` +
        ` (code=${err?.code ?? "unknown"} status=${err?.responseCode ?? "-"}):` +
        ` ${String(err?.response ?? (error as Error)?.message ?? "").slice(0, 300)}`
    );
    throw error;
  }
}

// ─── Transactional send (signup/verify/reset/2FA/invite) ─────────────────────
// Creates an EmailLog row up front, attempts delivery immediately for low
// latency, and — only if that immediate attempt fails — falls back to the
// job queue so the per-minute cron retries it with backoff. Never throws:
// callers already treat email delivery as best-effort and must not block
// the surrounding request (e.g. account creation) on SMTP errors.

export interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  templateKey: string;
  replyTo?: string;
}

export async function sendEmail({ to, subject, html, templateKey, replyTo }: SendEmailOptions): Promise<void> {
  const log = await prisma.emailLog
    .create({ data: { to, subject, templateKey, status: "queued" }, select: { id: true } })
    .catch(() => null);

  try {
    await sendViaSMTP({ to, subject, html, replyTo, stream: "outbound", tag: templateKey, templateKey });
    if (log) {
      await prisma.emailLog
        .update({ where: { id: log.id }, data: { status: "sent", sentAt: new Date() } })
        .catch(() => {});
    }
  } catch (error) {
    console.error(`[EMAIL ERROR] Immediate send failed for "${templateKey}", queuing retry:`, error);
    if (log) {
      await enqueue("send-email", { to, subject, html: sealEmailHtml(html, templateKey), templateKey, logId: log.id }).catch(() => {});
    } else {
      throw error;
    }
  }
}
