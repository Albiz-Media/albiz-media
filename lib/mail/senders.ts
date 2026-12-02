// ─── Sender routing ──────────────────────────────────────────────────────────
// Maps each email the platform sends to one of three sender identities.
// Keyed off templateKey, which every send path already threads through
// (sendEmail, enqueueEmail → send-email job, campaign worker) — so routing
// needed no changes at any call site.
//
//   system  (no-reply@)  machine-generated mail where a reply is meaningless:
//                        verification, password reset, 2FA, engagement alerts.
//   brand   (hello@)     engagement-sensitive mail read before the subject
//                        line: welcome, broadcasts/campaigns.
//   support (support@)   mail a human effectively sent, where the recipient
//                        will often reply: invites, approvals, rejections,
//                        editorial decisions.
//
// Every role still carries Reply-To (see SMTP_REPLY_TO), so a reply to a
// no-reply address reaches a person rather than bouncing.

import type { SenderRole } from "@/lib/mail/config";

/** Exact templateKey → role. */
const EXACT: Record<string, SenderRole> = {
  // ── Account & auth ──
  "verify-email": "system",
  "reset-password": "system",
  "2fa-code": "system",
  invite: "support",
  welcome: "brand",

  // ── Engagement notifications ──
  "new-post": "system",
  "new-story": "system",
  "story-like": "system",
  "new-follow": "system",
  "new-like": "system",
  "new-comment": "system",
  mention: "system",

  // ── Scheduling & alerts ──
  "article-published": "system",
  "scheduled-alert": "system",

  // ── Editorial / membership decisions ──
  "editor-assignment": "support",
  "circle-update": "brand",

  // ── Admin tooling ──
  "admin-test": "system",
};

/** templateKey prefix → role, for keys built at runtime (`editorial-${type}`). */
const PREFIXES: [string, SenderRole][] = [
  ["circle-upgrade-", "support"],
  ["editorial-", "support"],
  ["short-", "support"],
];

/**
 * Resolves which sender identity a message should go out as.
 *
 * Unknown template keys fall back to "system", which resolves to SMTP_FROM
 * unless SMTP_FROM_SYSTEM overrides it — so a template added later can never
 * fail to send because nobody updated this table.
 */
export function resolveSenderRole(opts: {
  templateKey?: string;
  stream?: "outbound" | "broadcast";
}): SenderRole {
  const key = opts.templateKey?.trim().toLowerCase();

  if (key) {
    const exact = EXACT[key];
    if (exact) return exact;

    for (const [prefix, role] of PREFIXES) {
      if (key.startsWith(prefix)) return role;
    }
  }

  // Campaigns carry a stream but no templateKey — broadcast is brand mail.
  if (opts.stream === "broadcast") return "brand";

  return "system";
}
