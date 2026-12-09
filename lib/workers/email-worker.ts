import { openEmailHtml } from "@/lib/secret-email";
import { prisma } from "@/lib/prisma";
import { sendViaSMTP } from "@/app/lib/email";
import type { JobPayloads } from "@/lib/job-queue";

// Shared low-level send — used by both processEmailJob and campaign-email-worker.
// templateKey is optional and only selects the sender identity (see
// lib/mail/senders.ts); omitting it falls back to the default sender.
export async function sendRawEmail(
  to: string,
  subject: string,
  html: string,
  stream: "outbound" | "broadcast" = "outbound",
  headers?: Record<string, string>,
  templateKey?: string
): Promise<void> {
  await sendViaSMTP({ to, subject, html, stream, headers, templateKey, tag: templateKey });
}

export async function processEmailJob(
  payload: JobPayloads["send-email"]
): Promise<void> {
  // The job payload already carries templateKey — forwarding it is what lets
  // queued mail (circle notifications, editorial, alerts) pick its sender.
  await sendRawEmail(payload.to, payload.subject, openEmailHtml(payload.html), "outbound", undefined, payload.templateKey);

  if (payload.logId) {
    await prisma.emailLog
      .update({ where: { id: payload.logId }, data: { status: "sent", sentAt: new Date() } })
      .catch(() => {});
  }

  const redacted = payload.to.replace(/^(.{2}).*@/, "$1***@");
  console.log(`[EMAIL] Sent to ${redacted} — ${payload.subject}`);
}

export async function handleEmailJobFailure(
  payload: JobPayloads["send-email"],
  error: string
): Promise<void> {
  if (payload.logId) {
    await prisma.emailLog
      .update({ where: { id: payload.logId }, data: { status: "failed", error: error.slice(0, 1000) } })
      .catch(() => {});
  }
}
