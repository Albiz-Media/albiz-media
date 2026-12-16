import { requireAdminSession } from "@/app/lib/auth-guards";
import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { getMailConfig } from "@/lib/mail/config";
import { verifyTransport } from "@/app/lib/email";

// GET /api/admin/email/diagnostics
//
// Proves the SMTP provider is reachable and the credentials authenticate —
// without sending mail. Use this first after any provider or credential
// change; only then send a test through /api/admin/email-templates.
//
// Credentials are never returned: the username is masked and the password is
// reported as a boolean.

function maskUser(user: string): string {
  if (user.length <= 6) return "***";
  return `${user.slice(0, 4)}***${user.slice(-4)}`;
}

export async function GET(req: NextRequest) {
  const guard = await requireAdminSession(req);
  if (guard.error) return guard.error;
  const user = guard.user;

  // Read-only on purpose: resetting the cached transporter here could close a
  // pooled connection mid-campaign. Env changes are picked up on restart.
  let cfg;
  try {
    cfg = getMailConfig();
  } catch (error) {
    // The validation error lists every missing/invalid key at once — it is the
    // most useful thing this endpoint can return, so pass it through verbatim.
    return NextResponse.json(
      { ok: false, stage: "config", error: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    );
  }

  const verify = await verifyTransport();

  return NextResponse.json(
    {
      ok: verify.ok,
      stage: verify.ok ? "ready" : "connection",
      config: {
        host: cfg.host,
        port: cfg.port,
        secure: cfg.secure,
        requireTLS: cfg.requireTLS,
        pool: cfg.pool,
        maxConnections: cfg.maxConnections,
        maxMessages: cfg.maxMessages,
        rateLimit: `${cfg.rateLimit} per ${cfg.rateDelta}ms`,
        user: maskUser(cfg.auth.user),
        passwordSet: cfg.auth.pass.length > 0,
        senders: {
          system: `${cfg.senders.system.name} <${cfg.senders.system.email}>`,
          brand: `${cfg.senders.brand.name} <${cfg.senders.brand.email}>`,
          support: `${cfg.senders.support.name} <${cfg.senders.support.email}>`,
        },
        replyTo: cfg.replyTo ?? null,
        unsubscribeMailto: cfg.unsubscribeMailto,
        allowedSenders: cfg.allowedSenders,
      },
      verify,
    },
    { status: verify.ok ? 200 : 502 }
  );
}
